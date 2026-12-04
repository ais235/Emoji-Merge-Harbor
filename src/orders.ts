/**
 * Заказы: подбор предметов, слоты, уникальность, награда, разбор из сохранения.
 *
 * Вынесено из App.tsx без изменения поведения (этап 1, шаг 2 плана docs/plan-dolgaya-igra.md).
 * Награда считается в одном месте — `orderReward`: раньше формула была скопирована в App.tsx
 * дважды и в бот карьеры, и правка в одной копии молча расходилась с другими.
 */
import { STARTER_CHAIN_ID, starterChainItemId } from "./roomMergeCatalog";
import {
  ALL_ITEMS,
  ITEM_CHAINS,
  MAX_ACTIVE_ORDERS,
  ORDER_CUSTOMER_AVATAR_PATHS,
  chainsFromGridGenerators,
  isCobwebUnknownPlaceholder,
  itemIsGenerator,
  itemIsMergeable,
  itemIsResourcePickup,
  mergeChainIdForZone,
  resolveOrderCustomerAvatar,
  type ActiveZone,
  type GridCell,
  type ItemChain,
  type ItemId,
  type MergeableItemDefinition,
  type Order,
  type OrderRequirement,
} from "./types";
import { EconomyManager } from "./progressionManager";
import { orderRewardMultiplier, pickOrderComplexity, type OrderComplexity } from "./gameBalance";
import { orderItemLevelWindow, playerTierOrderChainSliceCount } from "./utils/sessionGridProgress";
import { randomId } from "./utils/uid";
import { generatorLevelOf, minOrderTierForGeneratorLevel } from "./generators";

/**
 * Нижняя ступень заказа по каждой цепочке, у которой на поле есть генератор: на одну выше
 * того, что генератор выдаёт сам. Улучшенный генератор выдаёт ступени повыше, и заказ,
 * просящий их, сдавался бы без единого слияния. Несколько генераторов одной цепочки —
 * по самому сильному.
 */
export function chainMinOrderTiers(grid: GridCell[]): Map<string, number> {
  const m = new Map<string, number>();
  for (const c of grid) {
    if (c.cellType !== "generator" || !c.item) continue;
    const d = ALL_ITEMS[c.item];
    if (!d || !itemIsGenerator(d)) continue;
    const min = minOrderTierForGeneratorLevel(generatorLevelOf(c));
    m.set(d.spawnsChainId, Math.max(m.get(d.spawnsChainId) ?? 0, min));
  }
  return m;
}

/** Множитель награды за сложность заказа и число предметов в нём. */
export function orderRewardMult(complexity: OrderComplexity, totalUnits: number, slots: number): number {
  const complexityMult = complexity === "simple" ? 1 : complexity === "medium" ? 1.6 : 2.4;
  return complexityMult + 0.2 * (totalUnits - 1) + 0.1 * (slots - 1);
}

/**
 * Награда за заказ до бонусов улучшений (доход, шанс удвоения — их добавляет сдача заказа).
 * База случайна в пределах тира сложности (`EconomyManager.calculateOrderReward`).
 */
export function orderReward(
  complexity: OrderComplexity,
  requirements: Pick<OrderRequirement, "count">[],
  level: number
): { coins: number; xp: number } {
  const base = EconomyManager.calculateOrderReward(complexity);
  const totalUnits = requirements.reduce((s, q) => s + q.count, 0);
  const mult = orderRewardMult(complexity, totalUnits, requirements.length);
  const lv = orderRewardMultiplier(level);
  return { coins: Math.round(base.coins * mult * lv.coins), xp: Math.round(base.xp * mult * lv.xp) };
}

export function mergeableItemsInChain(chain: ItemChain): MergeableItemDefinition[] {
  return chain.items.filter(
    (it): it is MergeableItemDefinition =>
      !itemIsGenerator(it) && !itemIsResourcePickup(it) && "level" in it
  );
}


/**
 * Пул предметов, из которых можно собрать заказ текущей сессии.
 * Единственный источник правды для `buildRandomSessionOrder` и подсчёта слотов —
 * раньше этот расчёт был скопирован в две функции слово в слово.
 */
export function sessionOrderCandidatePool(
  level: number,
  maxSeenItemLevel: number,
  grid: GridCell[],
  zone: ActiveZone
): { ids: ItemId[]; chainsBase: ItemChain[]; allowedMinLevel: number; allowedMaxLevel: number } {
  const chainsFromGens = chainsFromGridGenerators(grid);
  const chainsBase =
    chainsFromGens.length > 0 ? chainsFromGens : [ITEM_CHAINS[mergeChainIdForZone(zone)] ?? ITEM_CHAINS[STARTER_CHAIN_ID]!];

  const { min: allowedMinLevel, max: allowedMaxLevel } = orderItemLevelWindow(level, maxSeenItemLevel);

  const spawnChainIds = new Set(chainsBase.map((c) => c.id));
  const candidateIds = new Set<ItemId>();
  const chainMin = chainMinOrderTiers(grid);
  const belowChainMin = (d: MergeableItemDefinition) => d.level < (chainMin.get(d.chain) ?? 0);

  const levelOnCell = (cell: GridCell, def: MergeableItemDefinition): number =>
    cell.cellType === "cobweb" ? Math.max(1, cell.itemLevel) : def.level;

  for (const c of grid) {
    if (c.cellType !== "item" && c.cellType !== "cobweb") continue;
    if (!c.item || isCobwebUnknownPlaceholder(c)) continue;
    const d = ALL_ITEMS[c.item];
    if (!d || !itemIsMergeable(d)) continue;
    const lv = levelOnCell(c, d);
    if (lv < allowedMinLevel || lv > allowedMaxLevel || belowChainMin(d)) continue;
    candidateIds.add(c.item);
  }

  for (const ch of chainsBase) {
    for (const it of mergeableItemsInChain(ch)) {
      if (it.level >= allowedMinLevel && it.level <= allowedMaxLevel && !belowChainMin(it)) candidateIds.add(it.id);
    }
  }

  const chainSlice = playerTierOrderChainSliceCount(level, chainsBase.length);
  const allowedChainIds = new Set(chainsBase.slice(0, Math.max(1, chainSlice)).map((c) => c.id));

  for (const id of [...candidateIds]) {
    const d = ALL_ITEMS[id];
    if (!d || !itemIsMergeable(d)) continue;
    const onGrid = grid.some((cell) => {
      if (cell.item !== id || (cell.cellType !== "item" && cell.cellType !== "cobweb")) return false;
      const lv = levelOnCell(cell, d);
      return lv >= allowedMinLevel && lv <= allowedMaxLevel;
    });
    const spawnable =
      d.level >= allowedMinLevel &&
      d.level <= allowedMaxLevel &&
      spawnChainIds.has(d.chain) &&
      allowedChainIds.has(d.chain);
    if (!onGrid && !spawnable) candidateIds.delete(id);
  }

  return { ids: [...candidateIds], chainsBase, allowedMinLevel, allowedMaxLevel };
}

/** Портрет, которого ещё нет среди активных заказов (иначе на экране два одинаковых гостя). */
export function pickCustomerAvatar(existing: Order[]): string {
  const used = new Set(existing.map((o) => resolveOrderCustomerAvatar(o)));
  const free = ORDER_CUSTOMER_AVATAR_PATHS.filter((p) => !used.has(p));
  const pool = free.length > 0 ? free : ORDER_CUSTOMER_AVATAR_PATHS;
  return pool[Math.floor(Math.random() * pool.length)]!;
}

export function buildRandomSessionOrder(
  level: number,
  maxSeenItemLevel: number,
  grid: GridCell[],
  zone: ActiveZone,
  orderId: string,
  existingOrders: Order[] = []
): Order {
  const { ids: candidateIds, chainsBase, allowedMinLevel, allowedMaxLevel } = sessionOrderCandidatePool(
    level,
    maxSeenItemLevel,
    grid,
    zone
  );

  const poolShuffled = [...candidateIds].sort(() => Math.random() - 0.5);
  const complexity = pickOrderComplexity(level);
  const requirements: OrderRequirement[] = [];
  const desiredSlots = complexity === "simple" ? 1 : complexity === "medium" ? (Math.random() < 0.68 ? 1 : 2) : Math.random() < 0.6 ? 2 : 3;

  for (const id of poolShuffled) {
    if (requirements.length >= desiredSlots) break;
    if (requirements.some((r) => r.itemId === id)) continue;
    const count = complexity === "hard" ? (Math.random() < 0.45 ? 2 : 1) : complexity === "medium" ? (Math.random() < 0.22 ? 2 : 1) : 1;
    requirements.push({ itemId: id, count });
  }

  if (requirements.length === 0) {
    for (const ch of chainsBase) {
      const chainMin = chainMinOrderTiers(grid).get(ch.id) ?? 0;
      const pool = mergeableItemsInChain(ch).filter(
        (x) => x.level >= Math.max(allowedMinLevel, chainMin) && x.level <= allowedMaxLevel
      );
      if (pool.length > 0) {
        const pick = pool[Math.floor(Math.random() * pool.length)]!;
        requirements.push({ itemId: pick.id, count: 1 });
        break;
      }
    }
  }
  if (requirements.length === 0) {
    const mergeables = mergeableItemsInChain(ITEM_CHAINS[STARTER_CHAIN_ID]!);
    const pick =
      mergeables.find((x) => x.level >= allowedMinLevel && x.level <= allowedMaxLevel) ??
      mergeables.filter((x) => x.level <= allowedMaxLevel).at(-1) ??
      mergeables[0];
    if (pick) requirements.push({ itemId: pick.id, count: 1 });
  }
  if (requirements.length === 0) {
    requirements.push({ itemId: starterChainItemId(1), count: 1 });
  }

  const { coins: rewardCoins, xp: rewardXp } = orderReward(complexity, requirements, level);
  const customerAvatar = pickCustomerAvatar(existingOrders);

  return {
    id: orderId,
    instanceId: randomId(),
    requirements,
    delivered: {},
    rewardCoins,
    rewardXp,
    customerAvatar,
  };
}

/**
 * Сколько заказов держать активными. Слотов не больше, чем различных предметов в пуле:
 * на 1 уровне пул — всего 2 предмета (ур. 1 и 2), и три карточки просили один и тот же чайник.
 */
export function activeOrderSlotsForPool(poolSize: number): number {
  return Math.max(1, Math.min(MAX_ACTIVE_ORDERS, poolSize));
}

export function activeOrderSlots(
  level: number,
  maxSeenItemLevel: number,
  grid: GridCell[],
  zone: ActiveZone
): number {
  return activeOrderSlotsForPool(
    eligibleMergeableItemIdsForSessionOrder(level, maxSeenItemLevel, grid, zone).length
  );
}

export function collectOrderItemIds(order: Order): Set<string> {
  const s = new Set<string>();
  for (const r of order.requirements) s.add(r.itemId);
  return s;
}

/** Один и тот же itemId не может быть в двух активных заказах одновременно. */
export function orderConflictsWithExisting(candidate: Order, existing: Order[]): boolean {
  const cIds = collectOrderItemIds(candidate);
  return existing.some((o) => {
    const oIds = collectOrderItemIds(o);
    for (const id of cIds) {
      if (oIds.has(id)) return true;
    }
    return false;
  });
}

export function eligibleMergeableItemIdsForSessionOrder(
  level: number,
  maxSeenItemLevel: number,
  grid: GridCell[],
  zone: ActiveZone
): ItemId[] {
  return sessionOrderCandidatePool(level, maxSeenItemLevel, grid, zone).ids;
}

export function patchOrderRewardsFromRequirements(order: Order, level: number): Order {
  const complexity: OrderComplexity =
    order.requirements.length >= 3 ? "hard" : order.requirements.length === 2 ? "medium" : "simple";
  const r = orderReward(complexity, order.requirements, level);
  return { ...order, rewardCoins: r.coins, rewardXp: r.xp };
}

export function forceUniqueOrderAgainstExisting(
  order: Order,
  existing: Order[],
  level: number,
  maxSeenItemLevel: number,
  grid: GridCell[],
  zone: ActiveZone
): Order {
  const used = new Set<string>();
  for (const o of existing) {
    for (const id of collectOrderItemIds(o)) used.add(id);
  }

  const pool = eligibleMergeableItemIdsForSessionOrder(level, maxSeenItemLevel, grid, zone).filter((id) => !used.has(id));
  const poolShuffled = [...pool].sort(() => Math.random() - 0.5);

  let pi = 0;
  const nextReq = order.requirements.map((r) => ({ ...r }));
  for (let i = 0; i < nextReq.length; i++) {
    const id = nextReq[i].itemId;
    if (!used.has(id)) {
      used.add(id);
      continue;
    }
    while (pi < poolShuffled.length && used.has(poolShuffled[pi]!)) pi += 1;
    const repl = poolShuffled[pi];
    if (!repl) break;
    nextReq[i] = { ...nextReq[i], itemId: repl };
    used.add(repl);
    pi += 1;
  }

  let next: Order = { ...order, requirements: nextReq };
  next = patchOrderRewardsFromRequirements(next, level);
  return next;
}

/** Починить уже сохранённые заказы: убрать пересечения itemId между активными заказами. */
export function repairActiveOrdersUniqueItemIds(
  orders: Order[],
  level: number,
  maxSeenItemLevel: number,
  grid: GridCell[],
  zone: ActiveZone
): Order[] {
  const out: Order[] = [];
  for (let i = 0; i < orders.length; i++) {
    let o = orders[i];
    if (!o) continue;
    const prev = out;
    if (orderConflictsWithExisting(o, prev)) {
      o = forceUniqueOrderAgainstExisting(o, prev, level, maxSeenItemLevel, grid, zone);
    }
    out.push(o);
  }
  return out;
}

export function buildUniqueRandomOrder(
  existing: Order[],
  level: number,
  maxSeenItemLevel: number,
  grid: GridCell[],
  zone: ActiveZone,
  orderId: string
): Order {
  let attempts = 0;
  let order = buildRandomSessionOrder(level, maxSeenItemLevel, grid, zone, orderId, existing);
  while (attempts < 22 && orderConflictsWithExisting(order, existing)) {
    attempts += 1;
    order = buildRandomSessionOrder(level, maxSeenItemLevel, grid, zone, `${orderId}_u${attempts}`, existing);
  }
  if (orderConflictsWithExisting(order, existing)) {
    order = forceUniqueOrderAgainstExisting(order, existing, level, maxSeenItemLevel, grid, zone);
  }
  return order;
}

export function createInitialOrders(
  grid: GridCell[],
  zone: ActiveZone,
  level: number,
  maxSeenItemLevel: number
): Order[] {
  const slots = activeOrderSlots(level, maxSeenItemLevel, grid, zone);
  const out: Order[] = [];
  let i = 0;
  while (out.length < slots) {
    out.push(buildUniqueRandomOrder(out, level, maxSeenItemLevel, grid, zone, `o${i + 1}`));
    i += 1;
    if (i > 20) break;
  }
  return out;
}

/**
 * Первые заказы нового игрока подведены под обучение: один просит предмет 2-го уровня
 * (его получают первым слиянием), второй — 1-го. Так первый заказ гарантированно
 * выполним за минуту, и первое же слияние сразу на что-то годится.
 * Предполагается, что на 1-м уровне активных заказов два (`activeOrderSlots`).
 */
export function createTutorialOrders(grid: GridCell[]): Order[] {
  const base = createInitialOrders(grid, "hall", 1, 1);
  const chain = mergeableItemsInChain(ITEM_CHAINS[STARTER_CHAIN_ID]!);
  const wanted = [chain[1]?.id, chain[0]?.id];
  // Монеты двух первых заказов вместе покрывают первую мебель (стул, 50).
  const coins = [30, 25];
  return base.map((o, i) => {
    const id = wanted[i];
    if (!id) return o;
    const patched = patchOrderRewardsFromRequirements({ ...o, requirements: [{ itemId: id, count: 1 }], delivered: {} }, 1);
    return { ...patched, rewardCoins: coins[i] ?? patched.rewardCoins };
  });
}

export function generateNewOrder(
  level: number,
  maxSeenItemLevel: number,
  grid: GridCell[],
  zone: ActiveZone,
  existingOrders: Order[]
): Order {
  return buildUniqueRandomOrder(
    existingOrders,
    level,
    maxSeenItemLevel,
    grid,
    zone,
    Math.random().toString(36).slice(2, 11)
  );
}

export function normalizeOrdersFromStorage(raw: unknown[]): Order[] {
  const out: Order[] = [];
  for (const o of raw) {
    const norm = normalizeOneOrder(o);
    if (norm) out.push(norm);
  }
  return out;
}

export function normalizeOneOrder(o: unknown): Order | null {
  if (!o || typeof o !== "object") return null;
  const r = o as Record<string, unknown>;
  const id = typeof r.id === "string" ? r.id : null;
  if (!id) return null;
  const rewardCoins = typeof r.rewardCoins === "number" ? r.rewardCoins : 15;
  const rewardXp = typeof r.rewardXp === "number" ? r.rewardXp : 10;

  let requirements: OrderRequirement[];
  if (Array.isArray(r.requirements)) {
    requirements = r.requirements
      .map((x) => {
        if (!x || typeof x !== "object") return null;
        const q = x as Record<string, unknown>;
        const itemId = typeof q.itemId === "string" ? q.itemId : null;
        const count = typeof q.count === "number" && q.count >= 1 ? Math.floor(q.count) : null;
        if (!itemId || !count) return null;
        const itemLevel =
          typeof q.itemLevel === "number" && q.itemLevel >= 1 ? Math.floor(q.itemLevel) : undefined;
        const req: OrderRequirement =
          itemLevel !== undefined ? { itemId, count, itemLevel } : { itemId, count };
        return req;
      })
      .filter((x): x is OrderRequirement => x !== null);
    if (requirements.length === 0) return null;
  } else if (typeof r.requiredItemId === "string") {
    requirements = [{ itemId: r.requiredItemId, count: 1 }];
  } else {
    return null;
  }

  {
    const deduped: OrderRequirement[] = [];
    const seen = new Set<string>();
    for (const req of requirements) {
      if (seen.has(req.itemId)) continue;
      seen.add(req.itemId);
      // Количество сохраняется. Раньше здесь стояло `count: 1` (с апреля, когда заказы были
      // поштучными): после перезагрузки заказ на две штуки просил одну, а платил за две.
      deduped.push({ ...req, count: Math.min(3, Math.max(1, req.count)) });
    }
    requirements = deduped.slice(0, 3);
  }
  if (requirements.length === 0) return null;

  let delivered: Partial<Record<string, number>> = {};
  if (r.delivered && typeof r.delivered === "object" && !Array.isArray(r.delivered)) {
    for (const [k, v] of Object.entries(r.delivered as Record<string, unknown>)) {
      if (typeof v === "number" && v >= 1) delivered[k] = Math.floor(v);
    }
  }

  for (const req of requirements) {
    const d = delivered[req.itemId] ?? 0;
    if (d > req.count) delivered[req.itemId] = req.count;
  }

  const instanceId =
    typeof r.instanceId === "string" && r.instanceId.length > 0 ? r.instanceId : randomId();

  const customerAvatarRaw =
    typeof r.customerAvatar === "string" && r.customerAvatar.trim().startsWith("/avatars/")
      ? // Портреты переехали из png в webp (0.10.1): старые сохранения хранят путь с .png.
        r.customerAvatar.trim().replace(/\.png$/, ".webp")
      : null;
  const customerEmojiRaw =
    typeof r.customerEmoji === "string" && r.customerEmoji.length > 0 ? r.customerEmoji : null;

  const customerAvatar = resolveOrderCustomerAvatar({
    id,
    customerAvatar: customerAvatarRaw ?? undefined,
    customerEmoji: customerEmojiRaw ?? undefined,
  });

  return {
    id,
    instanceId,
    requirements,
    delivered,
    rewardCoins,
    rewardXp,
    customerAvatar,
  };
}
