/**
 * Заказы: подбор предметов, слоты, уникальность, награда, разбор из сохранения.
 *
 * Вынесено из App.tsx без изменения поведения (этап 1, шаг 2 плана docs/plan-dolgaya-igra.md).
 * Награда считается в одном месте — `orderReward`: раньше формула была скопирована в App.tsx
 * дважды и в бот карьеры, и правка в одной копии молча расходилась с другими.
 */
import { MAX_CHAIN_TIERS, STARTER_CHAIN_ID, starterChainItemId } from "./roomMergeCatalog";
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
import { orderComplexityOdds, pickOrderComplexity, type OrderComplexity } from "./gameBalance";
import { ORDER_REWARD_TIERS } from "./progressionManager";
import { tableRowForLevel, tableXpPerOrder } from "./progressionTable";
import { playerTierOrderChainSliceCount } from "./utils/sessionGridProgress";
import { randomId } from "./utils/uid";
import {
  chainGeneratorLevels,
  chainOrderWindow,
  chainSeenTiers,
  storyZoneProgress,
  type OrderProgress,
} from "./orderCeiling";

/**
 * Среднее число строк и предметов в заказе этой сложности — те же доли, что у
 * `buildRandomSessionOrder`: средний — 1 строка (68%) или 2, каждая на 2 штуки с шансом 22%;
 * сложный — 2 строки (60%) или 3, по 2 штуки с шансом 45%.
 */
export const ORDER_SHAPE: Record<OrderComplexity, { slots: number; units: number }> = {
  simple: { slots: 1, units: 1 },
  medium: { slots: 1.32, units: 1.32 * 1.22 },
  hard: { slots: 2.4, units: 2.4 * 1.45 },
};

/** Средняя базовая награда заказа на этом уровне — до множителя по таблице. */
export function expectedBaseOrderReward(level: number): { coins: number; xp: number } {
  const odds = orderComplexityOdds(level);
  let coins = 0, xp = 0;
  for (const c of ["simple", "medium", "hard"] as const) {
    const t = ORDER_REWARD_TIERS[c];
    const mean = (t.min + t.max) / 2;
    const m = orderRewardMult(c, ORDER_SHAPE[c].units, ORDER_SHAPE[c].slots);
    coins += odds[c] * mean * m;
    xp += odds[c] * (mean / t.xpDivisor) * m;
  }
  return { coins, xp };
}

/**
 * Множители награды по уровню: средний заказ приносит столько монет и опыта, сколько
 * записано в таблице прогрессии для зоны, где игрок сейчас (`src/progressionTable.ts`).
 * Раньше это была своя формула «+1,4% монет за уровень после 15-го», не связанная ни с ценой
 * мебели, ни с опытом до уровня: комнаты и уровни расходились, как придётся.
 */
export function orderRewardMultiplier(level: number): { coins: number; xp: number } {
  const e = expectedBaseOrderReward(level);
  return { coins: tableRowForLevel(level).coins / e.coins, xp: tableXpPerOrder(level) / e.xp };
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
 *
 * Окно ступеней у каждой цепочки своё (`src/orderCeiling.ts`). `roll` — бросок за дробную
 * часть потолков: заказ бросает его один раз, подсчёт слотов не бросает вовсе.
 */
export function sessionOrderCandidatePool(
  prog: OrderProgress,
  grid: GridCell[],
  zone: ActiveZone,
  roll?: number
): { ids: ItemId[]; chainsBase: ItemChain[]; windowFor: (chainId: string) => { min: number; max: number } } {
  const level = prog.level;
  const chainsFromGens = chainsFromGridGenerators(grid);
  const chainsBase =
    chainsFromGens.length > 0 ? chainsFromGens : [ITEM_CHAINS[mergeChainIdForZone(zone)] ?? ITEM_CHAINS[STARTER_CHAIN_ID]!];

  const genLevels = chainGeneratorLevels(grid);
  const seen = chainSeenTiers(prog.collectedItems, grid);
  const zoneProgress = storyZoneProgress(prog.purchasedUpgrades ?? []);
  const windows = new Map<string, { min: number; max: number }>();
  const windowFor = (chainId: string) => {
    let w = windows.get(chainId);
    if (!w) {
      const chain = ITEM_CHAINS[chainId];
      w = chainOrderWindow({
        genLevel: genLevels.get(chainId) ?? 1,
        chainLength: chain ? mergeableItemsInChain(chain).length : MAX_CHAIN_TIERS,
        seenTier: seen.get(chainId) ?? 1,
        zoneProgress,
        roll,
      });
      windows.set(chainId, w);
    }
    return w;
  };
  const inWindow = (chainId: string, lv: number) => {
    const w = windowFor(chainId);
    return lv >= w.min && lv <= w.max;
  };

  const spawnChainIds = new Set(chainsBase.map((c) => c.id));
  const candidateIds = new Set<ItemId>();

  const levelOnCell = (cell: GridCell, def: MergeableItemDefinition): number =>
    cell.cellType === "cobweb" ? Math.max(1, cell.itemLevel) : def.level;

  for (const c of grid) {
    if (c.cellType !== "item" && c.cellType !== "cobweb") continue;
    if (!c.item || isCobwebUnknownPlaceholder(c)) continue;
    const d = ALL_ITEMS[c.item];
    if (!d || !itemIsMergeable(d)) continue;
    if (!inWindow(d.chain, levelOnCell(c, d)) || !inWindow(d.chain, d.level)) continue;
    candidateIds.add(c.item);
  }

  for (const ch of chainsBase) {
    for (const it of mergeableItemsInChain(ch)) {
      if (inWindow(ch.id, it.level)) candidateIds.add(it.id);
    }
  }

  const chainSlice = playerTierOrderChainSliceCount(level, chainsBase.length);
  const allowedChainIds = new Set(chainsBase.slice(0, Math.max(1, chainSlice)).map((c) => c.id));

  for (const id of [...candidateIds]) {
    const d = ALL_ITEMS[id];
    if (!d || !itemIsMergeable(d)) continue;
    const onGrid = grid.some((cell) => {
      if (cell.item !== id || (cell.cellType !== "item" && cell.cellType !== "cobweb")) return false;
      return inWindow(d.chain, levelOnCell(cell, d));
    });
    const spawnable = inWindow(d.chain, d.level) && spawnChainIds.has(d.chain) && allowedChainIds.has(d.chain);
    if (!onGrid && !spawnable) candidateIds.delete(id);
  }

  return { ids: [...candidateIds], chainsBase, windowFor };
}

/** Портрет, которого ещё нет среди активных заказов (иначе на экране два одинаковых гостя). */
export function pickCustomerAvatar(existing: Order[]): string {
  const used = new Set(existing.map((o) => resolveOrderCustomerAvatar(o)));
  const free = ORDER_CUSTOMER_AVATAR_PATHS.filter((p) => !used.has(p));
  const pool = free.length > 0 ? free : ORDER_CUSTOMER_AVATAR_PATHS;
  return pool[Math.floor(Math.random() * pool.length)]!;
}

export function buildRandomSessionOrder(
  prog: OrderProgress,
  grid: GridCell[],
  zone: ActiveZone,
  orderId: string,
  existingOrders: Order[] = []
): Order {
  const level = prog.level;
  const { ids: candidateIds, chainsBase, windowFor } = sessionOrderCandidatePool(prog, grid, zone, Math.random());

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
      const w = windowFor(ch.id);
      const pool = mergeableItemsInChain(ch).filter((x) => x.level >= w.min && x.level <= w.max);
      if (pool.length > 0) {
        const pick = pool[Math.floor(Math.random() * pool.length)]!;
        requirements.push({ itemId: pick.id, count: 1 });
        break;
      }
    }
  }
  if (requirements.length === 0) {
    const mergeables = mergeableItemsInChain(ITEM_CHAINS[STARTER_CHAIN_ID]!);
    const w = windowFor(STARTER_CHAIN_ID);
    const pick =
      mergeables.find((x) => x.level >= w.min && x.level <= w.max) ??
      mergeables.filter((x) => x.level <= w.max).at(-1) ??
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
  prog: OrderProgress,
  grid: GridCell[],
  zone: ActiveZone
): number {
  return activeOrderSlotsForPool(
    eligibleMergeableItemIdsForSessionOrder(prog, grid, zone).length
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
  prog: OrderProgress,
  grid: GridCell[],
  zone: ActiveZone
): ItemId[] {
  return sessionOrderCandidatePool(prog, grid, zone).ids;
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
  prog: OrderProgress,
  grid: GridCell[],
  zone: ActiveZone
): Order {
  const used = new Set<string>();
  for (const o of existing) {
    for (const id of collectOrderItemIds(o)) used.add(id);
  }

  const pool = eligibleMergeableItemIdsForSessionOrder(prog, grid, zone).filter((id) => !used.has(id));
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
  next = patchOrderRewardsFromRequirements(next, prog.level);
  return next;
}

/** Починить уже сохранённые заказы: убрать пересечения itemId между активными заказами. */
export function repairActiveOrdersUniqueItemIds(
  orders: Order[],
  prog: OrderProgress,
  grid: GridCell[],
  zone: ActiveZone
): Order[] {
  const out: Order[] = [];
  for (let i = 0; i < orders.length; i++) {
    let o = orders[i];
    if (!o) continue;
    const prev = out;
    if (orderConflictsWithExisting(o, prev)) {
      o = forceUniqueOrderAgainstExisting(o, prev, prog, grid, zone);
    }
    out.push(o);
  }
  return out;
}

export function buildUniqueRandomOrder(
  existing: Order[],
  prog: OrderProgress,
  grid: GridCell[],
  zone: ActiveZone,
  orderId: string
): Order {
  let attempts = 0;
  let order = buildRandomSessionOrder(prog, grid, zone, orderId, existing);
  while (attempts < 22 && orderConflictsWithExisting(order, existing)) {
    attempts += 1;
    order = buildRandomSessionOrder(prog, grid, zone, `${orderId}_u${attempts}`, existing);
  }
  if (orderConflictsWithExisting(order, existing)) {
    order = forceUniqueOrderAgainstExisting(order, existing, prog, grid, zone);
  }
  return order;
}

export function createInitialOrders(
  grid: GridCell[],
  zone: ActiveZone,
  prog: OrderProgress
): Order[] {
  const slots = activeOrderSlots(prog, grid, zone);
  const out: Order[] = [];
  let i = 0;
  while (out.length < slots) {
    out.push(buildUniqueRandomOrder(out, prog, grid, zone, `o${i + 1}`));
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
  const base = createInitialOrders(grid, "hall", { level: 1, purchasedUpgrades: [], collectedItems: {} });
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
  prog: OrderProgress,
  grid: GridCell[],
  zone: ActiveZone,
  existingOrders: Order[]
): Order {
  return buildUniqueRandomOrder(
    existingOrders,
    prog,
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
