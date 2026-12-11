import {
  ROOM_GENERATOR_DEFS,
  ROOM_MERGE_CHAINS,
  ZONE_TO_GENERATOR_ID,
  ZONE_TO_MERGE_CHAIN_ID,
} from "./roomMergeCatalog";
import { ZONE_PACKS } from "./content/zones";

export type ItemId = string;

export type ItemRarity = "common" | "rare" | "epic";

/** Редкость ступени цепочки: низ / середина / верх. Для одной ступени (ключ) — epic. */
import type { EndlessState } from "./endless";
import { t } from "./i18n";
export function rarityForMergeableLevel(level: number, chainItemCount: number): ItemRarity {
  if (chainItemCount <= 1) return "epic";
  if (level <= 2) return "common";
  if (level <= 5) return "rare";
  return "epic";
}

/** Ссылка на предмет в ячейке сетки (совпадает с id из ALL_ITEMS). */
export type Item = ItemId;

/**
 * Тип клетки поля (Merge Hotel Empire).
 * - box — закрытый ящик; hint_box — ящик-намёк на границе зоны; cobweb — предмет под паутиной.
 */
export type CellType = "empty" | "item" | "generator" | "box" | "hint_box" | "cobweb";

/** Открытые клетки: ходы, генератор, выдача заказов только с `item`. */
export function isOpenCellType(t: CellType): boolean {
  return t === "empty" || t === "item" || t === "generator";
}

/** Закрытый ящик или ящик-намёк (открываются зональной прогрессией). */
export function isSealedFieldCellType(t: CellType): boolean {
  return t === "box" || t === "hint_box";
}

/** Нельзя положить предмет / обменять (ящик). Паутина обрабатывается отдельно при слиянии. */
export function isBlockedCellType(t: CellType): boolean {
  return t === "box" || t === "hint_box";
}

export interface GridCell {
  cellType: CellType;
  item: Item | null;
  /** Уровень предмета (для cobweb — видимый уровень под паутиной; для empty/box — 0). */
  itemLevel: number;
  /** Цепочка слияния (`ITEM_CHAINS`), для генератора — `spawnsChainId`. */
  chainId: string | null;
  /** Содержимое закрытого ящика (скрыто до открытия). Для `box` и `hint_box`. */
  boxItem: Item | null;
  boxItemLevel: number;
  boxChainId: string | null;
  /** Ящик при открытии превращается в генератор (`boxGeneratorId`), а не в cobweb. */
  boxIsGenerator: boolean;
  /** Id предмета-генератора из `ALL_ITEMS` (как у стартовой клетки). */
  boxGeneratorId: string | null;
  /**
   * Устарело: заряды генератора убраны 06.12.2026 (см. gameBalance.ts). Поля остались,
   * чтобы старые сохранения читались без миграции; игра их не читает.
   */
  charges?: number;
  chargesAt?: number;
  /** Генератор: уровень (`src/generators.ts`). Нет поля — первый уровень. */
  genLevel?: number;
  /**
   * Предмет прилетел в пузыре. Пока пузырь не лопнут тапом, предмет нельзя ни
   * выделить, ни перетащить, ни слить — он только обещает награду.
   */
  bubbled?: boolean;
}

export function isSealedFieldCell(cell: GridCell): boolean {
  return isSealedFieldCellType(cell.cellType);
}

export function isCobwebUnknownPlaceholder(cell: GridCell): boolean {
  return cell.cellType === "cobweb" && cell.item === COBWEB_UNKNOWN_ITEM_ID;
}

/** Предмет «есть на поле» для заказа: свободная клетка или тот же предмет под паутиной (виден игроку). */
export function gridCellSuppliesItemForOrder(cell: GridCell, itemId: ItemId): boolean {
  if (cell.item !== itemId) return false;
  // Пока пузырь не лопнут, предмета у игрока как бы нет.
  if (cell.bubbled) return false;
  if (cell.cellType === "item") return true;
  if (cell.cellType === "cobweb" && !isCobwebUnknownPlaceholder(cell)) return true;
  return false;
}

/** Одновременно активных заказов на экране миниигры. */
export const MAX_ACTIVE_ORDERS = 3;

/** Навигация без роутера */
/** `menu` — только кнопки; `hub` — уровень, реконструкция, задания, комнаты. */
export type AppScreen = "menu" | "hub" | "room" | "game" | "daily" | "collection";

/** id зоны (комнаты) — из пакетов зон `src/content/zones`. */
export type ActiveZone = string;

/** Все зоны по порядку таблицы прогрессии. */
export const ALL_ACTIVE_ZONES: ActiveZone[] = ZONE_PACKS.map((p) => p.id);

/** Отображаемые названия комнат на экране миниигры и в UI */
export const ZONE_NAMES: Record<ActiveZone, string> = Object.fromEntries(
  ZONE_PACKS.map((p) => [p.id, p.name]),
);

export function isActiveZone(x: unknown): x is ActiveZone {
  return typeof x === "string" && (ALL_ACTIVE_ZONES as string[]).includes(x);
}

/** Id зоны в `Upgrade.zone` и в `ProgressionState.unlockedZones` (кроме `meta`). */
export type ProgressZoneId = string;

const PROGRESS_ID: Record<string, string> = Object.fromEntries(
  ZONE_PACKS.map((p) => [p.id, p.progressId ?? p.id]),
);
const ZONE_BY_PROGRESS_ID: Record<string, string> = Object.fromEntries(
  ZONE_PACKS.map((p) => [p.progressId ?? p.id, p.id]),
);

/** Соответствие экрана комнаты и поля Upgrade.zone / unlockedZones */
export function progressZoneId(z: ActiveZone): ProgressZoneId {
  return PROGRESS_ID[z] ?? z;
}

/** Обратное к `progressZoneId`: зона по id из сохранения; неизвестный id — null. */
export function activeZoneFromProgressId(id: string): ActiveZone | null {
  return ZONE_BY_PROGRESS_ID[id] ?? null;
}

/** Обычный предмет цепочки слияний. */
export interface MergeableItemDefinition {
  id: ItemId;
  name: string;
  emoji: string;
  level: number;
  chain: string;
  xpReward: number;
  coinReward: number;
  rarity: ItemRarity;
  /** Короткая реплика при первом открытии в коллекции. */
  description?: string;
  isGenerator?: false;
}

/** Генератор: по клику создаёт предмет 1 уровня выбранной цепочки; не сливается. */
export interface GeneratorItemDefinition {
  id: ItemId;
  name: string;
  emoji: string;
  chain: string;
  xpReward: number;
  coinReward: number;
  rarity: ItemRarity;
  isGenerator: true;
  /** id цепочки из ITEM_CHAINS — спавнится items[0]. */
  spawnsChainId: string;
}

/** Ресурс на поле: один клик — начисление и исчезновение. */
export interface ResourcePickupItemDefinition {
  id: ItemId;
  name: string;
  emoji: string;
  chain: string;
  xpReward: number;
  coinReward: number;
  rarity: ItemRarity;
  isResourcePickup: true;
  grantsCoins: number;
  grantsEnergy: number;
}

export type ItemDefinition = MergeableItemDefinition | GeneratorItemDefinition | ResourcePickupItemDefinition;

export function itemIsGenerator(def: ItemDefinition): def is GeneratorItemDefinition {
  return "isGenerator" in def && def.isGenerator === true;
}

export function itemIsResourcePickup(def: ItemDefinition): def is ResourcePickupItemDefinition {
  return "isResourcePickup" in def && def.isResourcePickup === true;
}

/** Обычный предмет цепочки: не генератор и не подбираемый ресурс (есть `level`). */
export function itemIsMergeable(def: ItemDefinition): def is MergeableItemDefinition {
  return !itemIsGenerator(def) && !itemIsResourcePickup(def) && "level" in def;
}

/** Подбираемые награды на клетке. */
export const COIN_PICKUP_ITEM_ID = "coin_item";
export const ENERGY_PICKUP_ITEM_ID = "energy_item";

/** Шанс генератора выдать ресурс вместо предмета 1 уровня. */
export const GENERATOR_RESOURCE_DROP_CHANCE = 0.07;

/** Паутина-заглушка: цепочка ещё без генератора; `boxChainId` / `boxItemLevel` — заложенный лут. */
export const COBWEB_UNKNOWN_ITEM_ID = "cobweb_unknown";

export interface ItemChain {
  id: string;
  name: string;
  items: ItemDefinition[];
}

export interface OrderRequirement {
  itemId: ItemId;
  count: number;
  /** Опционально: минимальный уровень (для id с уровнем в цепочке совпадает с ALL_ITEMS). */
  itemLevel?: number;
}

/** Пул портретов заказчиков (`public/avatars/customer_*.webp`). */
export const ORDER_CUSTOMER_AVATAR_PATHS = [
  "/avatars/customer_cook_f.webp",
  "/avatars/customer_police.webp",
  "/avatars/customer_business.webp",
  "/avatars/customer_scientist_f.webp",
  "/avatars/customer_artist.webp",
  "/avatars/customer_medic.webp",
  "/avatars/customer_teacher.webp",
  "/avatars/customer_student.webp",
  "/avatars/customer_farmer.webp",
  "/avatars/customer_mechanic.webp",
  "/avatars/customer_pilot.webp",
  "/avatars/customer_firefighter.webp",
] as const;

/** Миграция старых сохранений: эмодзи заказчика → тот же персонаж в PNG. */
const LEGACY_CUSTOMER_EMOJI_TO_AVATAR: Record<string, string> = {
  "👨": "/avatars/customer_student.webp",
  "👩‍🍳": "/avatars/customer_cook_f.webp",
  "👮": "/avatars/customer_police.webp",
  "🧑‍💼": "/avatars/customer_business.webp",
  "👩‍🔬": "/avatars/customer_scientist_f.webp",
  "🧑‍🎨": "/avatars/customer_artist.webp",
  "👨‍⚕️": "/avatars/customer_medic.webp",
  "🧑‍🏫": "/avatars/customer_teacher.webp",
  "🧑‍⚕️": "/avatars/customer_medic.webp",
  "🧑‍🎓": "/avatars/customer_student.webp",
  "🧑‍🌾": "/avatars/customer_farmer.webp",
  "🧑‍🔧": "/avatars/customer_mechanic.webp",
  "🧑‍✈️": "/avatars/customer_pilot.webp",
  "🧑‍🚒": "/avatars/customer_firefighter.webp",
};

/** Детерминированный портрет по id заказа (если в сохранении нет `customerAvatar`). */
export function customerAvatarForOrderId(orderId: string): string {
  let h = 0;
  for (let i = 0; i < orderId.length; i++) {
    h = (Math.imul(31, h) + orderId.charCodeAt(i)) | 0;
  }
  const u = h >>> 0;
  return ORDER_CUSTOMER_AVATAR_PATHS[u % ORDER_CUSTOMER_AVATAR_PATHS.length]!;
}

/** Итоговый URL портрета для карточки заказа (новые сохранения + миграция с эмодзи). */
export function resolveOrderCustomerAvatar(order: Pick<Order, "id" | "customerAvatar" | "customerEmoji">): string {
  const direct = order.customerAvatar?.trim();
  if (direct && direct.startsWith("/avatars/")) return direct;
  const legacyEmoji = order.customerEmoji?.trim();
  if (legacyEmoji?.startsWith("/avatars/")) return legacyEmoji;
  if (legacyEmoji && LEGACY_CUSTOMER_EMOJI_TO_AVATAR[legacyEmoji]) {
    return LEGACY_CUSTOMER_EMOJI_TO_AVATAR[legacyEmoji]!;
  }
  return customerAvatarForOrderId(order.id);
}

export interface Order {
  id: string;
  /** Стабильный id экземпляра заказа в сессии (для React key и сдачи по нужной карточке). */
  instanceId: string;
  requirements: OrderRequirement[];
  /** Сдано по одному предмету; ключи — itemId из requirements. */
  delivered: Partial<Record<ItemId, number>>;
  rewardCoins: number;
  rewardXp: number;
  /** Путь к PNG заказчика в `public/avatars`. */
  customerAvatar?: string;
  /** @deprecated Старые сохранения — эмодзи; при загрузке маппится в PNG. */
  customerEmoji?: string;
}

export function orderRemainingForItem(order: Order, itemId: ItemId): number {
  const req = order.requirements.find((r) => r.itemId === itemId);
  if (!req) return 0;
  const done = order.delivered[itemId] ?? 0;
  return Math.max(0, req.count - done);
}

export function orderIsFulfilled(order: Order): boolean {
  return order.requirements.every((r) => orderRemainingForItem(order, r.itemId) === 0);
}

/**
 * Сколько клеток с данным предметом учитываются для заказов:
 * обычный предмет и тот же предмет под паутиной (эмодзи виден, но клетка не `item`).
 */
export function countOpenItemCellsForId(grid: GridCell[], itemId: ItemId): number {
  let n = 0;
  for (const c of grid) {
    if (gridCellSuppliesItemForOrder(c, itemId)) n += 1;
  }
  return n;
}

/** Суммарный остаток по id по всем активным заказам. */
export function unmetOrderDemandForItemId(orders: Order[], itemId: ItemId): number {
  return orders.reduce((sum, o) => sum + orderRemainingForItem(o, itemId), 0);
}

/** Зелёная галочка на клетке: по всем заказам хватает открытых предметов этого id. */
export function itemCellShowsOrderReadyCheck(orders: Order[], grid: GridCell[], cellItemId: ItemId): boolean {
  const demand = unmetOrderDemandForItemId(orders, cellItemId);
  if (demand <= 0) return false;
  return countOpenItemCellsForId(grid, cellItemId) >= demand;
}

/** Оставшееся количество по строке заказа (если один и тот же itemId не повторяется в requirements — как у нас при генерации). */
function orderRemainingForRequirementLine(order: Order, req: OrderRequirement): number {
  return Math.max(0, req.count - (order.delivered[req.itemId] ?? 0));
}

/** Сколько клеток с предметом для заказа остаётся после резервирования под заказы левее в списке. */
function availableOpenItemCountAfterEarlierOrders(
  grid: GridCell[],
  orders: Order[],
  orderIndex: number,
  itemId: ItemId
): number {
  let avail = countOpenItemCellsForId(grid, itemId);
  for (let oi = 0; oi < orderIndex; oi++) {
    const o = orders[oi];
    if (!o) continue;
    // Резервируем только под заказы слева, которые реально можно отдать целиком с поля.
    // Иначе один неполный заказ «съедает» предмет по itemId и блокирует следующие карточки,
    // пока не появится дубликат предмета.
    if (!orderAllRemainingSatisfiedFromGrid(grid, orders, oi)) continue;
    const need = orderRemainingForItem(o, itemId);
    if (need <= 0) continue;
    avail -= need;
  }
  return avail;
}

/** Слот заказа «на поле есть нужное количество» с учётом заказов левее в списке. */
export function orderReqLineSatisfiedOnGrid(
  grid: GridCell[],
  orders: Order[],
  orderIndex: number,
  order: Order,
  req: OrderRequirement
): boolean {
  const rem = orderRemainingForRequirementLine(order, req);
  if (rem <= 0) return true;

  let avail = availableOpenItemCountAfterEarlierOrders(grid, orders, orderIndex, req.itemId);
  const ri = order.requirements.indexOf(req);
  for (let j = 0; j < ri; j++) {
    const q = order.requirements[j];
    if (q.itemId !== req.itemId) continue;
    const rj = orderRemainingForRequirementLine(order, q);
    avail -= rj;
  }
  return avail >= rem;
}

/** Все незакрытые строки заказа можно снять с поля с учётом приоритета заказов выше в списке. */
export function orderAllRemainingSatisfiedFromGrid(grid: GridCell[], orders: Order[], orderIndex: number): boolean {
  const order = orders[orderIndex];
  if (!order) return false;
  for (const r of order.requirements) {
    if (!orderReqLineSatisfiedOnGrid(grid, orders, orderIndex, order, r)) return false;
  }
  return true;
}

/** Индексы клеток для полной сдачи заказа (слева направо); `forbidden` — клетки, уже занятые заказами слева. */
function collectIndicesForFullOrderDeliveryWithForbidden(
  grid: GridCell[],
  order: Order,
  forbidden: Set<number>
): number[] {
  const indices: number[] = [];
  const used = new Set<number>(forbidden);

  for (const r of order.requirements) {
    let need = orderRemainingForRequirementLine(order, r);
    for (let i = 0; i < grid.length && need > 0; i++) {
      if (used.has(i)) continue;
      if (gridCellSuppliesItemForOrder(grid[i], r.itemId)) {
        indices.push(i);
        used.add(i);
        need -= 1;
      }
    }
    if (need > 0) return [];
  }
  return indices;
}

/** Индексы клеток для полной сдачи заказа с учётом приоритета заказов выше в списке. */
export function collectIndicesForFullOrderDelivery(grid: GridCell[], orders: Order[], orderIndex: number): number[] {
  const order = orders[orderIndex];
  if (!order) return [];

  const forbidden = new Set<number>();
  for (let oi = 0; oi < orderIndex; oi++) {
    const o = orders[oi];
    if (!o) continue;
    const part = collectIndicesForFullOrderDeliveryWithForbidden(grid, o, forbidden);
    for (const i of part) forbidden.add(i);
  }

  return collectIndicesForFullOrderDeliveryWithForbidden(grid, order, forbidden);
}

/** Заказ можно выполнить одним нажатием «Отдать». */
export function orderCanDeliverFromGrid(grid: GridCell[], orders: Order[], orderIndex: number): boolean {
  return orderAllRemainingSatisfiedFromGrid(grid, orders, orderIndex);
}

/** Короткая анимация «+N 💰» у заказа или у клетки слияния (награда за очистку). */
export type CoinFlyState =
  | { source: "order"; orderId: string; amount: number }
  | { source: "clean"; cellIndex: number; amount: number };

export type UpgradeZoneId = ProgressZoneId | "meta";

export interface Upgrade {
  id: string;
  name: string;
  zone: UpgradeZoneId;
  cost: number;
  requiredLevel: number;
  /**
   * Каждый тип обязан иметь потребителя в геймплее:
   * - `visual` — слой интерьера в комнате;
   * - `energy_max` — потолок энергии (`INITIAL_ENERGY + energy_max`);
   * - `income_bonus` — множитель монет за заказ;
   * - `bonus_chance` — шанс удвоить монеты за заказ;
   * - `box_loot_chance` — шанс бонусных монет при открытии ящика;
   * - `free_spawn_chance` — шанс не потратить энергию на спавн с генератора.
   */
  effectType:
    | "visual"
    | "energy_max"
    | "income_bonus"
    | "bonus_chance"
    | "box_loot_chance"
    | "free_spawn_chance";
  effectValue: number;
  description: string;
}

export interface LevelConfig {
  level: number;
  xpRequired: number;
  unlocks: string[];
  newFeatures: string[];
  availableUpgrades: string[];
}

/** Прогресс цепочки «Реконструкция кафе» (см. `reconstruction.ts`). */
export interface ReconstructionState {
  stageIndex: number;
  ordersForStage: number;
  itemsDelivered: Partial<Record<ItemId, number>>;
}

export interface ProgressionState {
  level: number;
  xp: number;
  coins: number;
  unlockedZones: string[];
  purchasedUpgrades: string[];
  reconstruction: ReconstructionState;
  /** Коллекция: предметы из ITEM_CHAINS, впервые появившиеся у игрока. */
  collectedItems: Partial<Record<ItemId, boolean>>;
  /** Полнота цепочки уже награждена (монеты в progression, энергия начислялась в момент выдачи). */
  collectionChainRewardsClaimed: Partial<Record<string, boolean>>;
  /** Всего выполненных заказов миниигры (награды каждые 5 / 20; не сбрасывается). */
  totalOrdersCompleted: number;
  /** Макс. уровень mergeable-предмета, который игрок уже «видел» на поле (для недостижимых заказов). */
  maxSeenItemLevel: number;
  /** Бесконечный режим после последней комнаты (src/endless.ts); в старых сохранениях нет. */
  endless?: EndlessState;
}

/** Прогресс зонального открытия поля (очереди, слияния для зоны 1, заказы для зон 2–3). */
export interface FieldProgressState {
  unlockQueues: {
    zone_1: number[];
    zone_2: number[];
    zone_3: number[];
  };
  zone1MergeProgress: number;
  /** Выполненных заказов миниигры (счётчик для открытия зон 2 и 3). */
  ordersForFieldProgress: number;
}

/** Игровая сцена (поле, энергия, заказы). coins / level / xp — только в ProgressionState. */
export interface GameState {
  grid: GridCell[];
  energy: number;
  maxEnergy: number;
  /** Время последнего +1 энергии по таймеру (для отображения «до следующей»). */
  lastEnergyRegenAt: number;
  orders: Order[];
  isFirstLaunch: boolean;
  /** Комната, с которой открыта текущая сессия поля (генератор и лут с грязи). */
  playZone: ActiveZone;
  /** Очереди открытия ящиков по зонам и накопленные слияния для темпа. */
  fieldProgress: FieldProgressState;
  /** Склад: предметы, убранные с поля (`src/storage.ts`). Нет поля — пустой. */
  storage?: ItemId[];
  /** Слотов склада; нет поля — стартовые 2. */
  storageSlots?: number;
}

const ROOM_ITEM_CHAINS_MAP: Record<string, ItemChain> = Object.fromEntries(
  Object.values(ROOM_MERGE_CHAINS).map((c) => [
    c.id,
    {
      id: c.id,
      name: c.name,
      items: c.items.map((it): MergeableItemDefinition => ({ ...it })),
    },
  ])
);

export const ITEM_CHAINS: Record<string, ItemChain> = {
  ...ROOM_ITEM_CHAINS_MAP,
};

const GENERATOR_ID_TO_PLAY_ZONE: Record<string, ActiveZone> = (() => {
  const m: Record<string, ActiveZone> = {
  };
  (Object.keys(ZONE_TO_GENERATOR_ID) as ActiveZone[]).forEach((z) => {
    // Зона без своей цепочки делит генератор с прошлой: генератор принадлежит той, что его принесла.
    const g = ZONE_TO_GENERATOR_ID[z];
    if (g && !(g in m)) m[g] = z;
  });
  return m;
})();

export function mergeChainIdForZone(z: ActiveZone): string {
  return ZONE_TO_MERGE_CHAIN_ID[z];
}

export function generatorItemIdForZone(z: ActiveZone): string {
  return ZONE_TO_GENERATOR_ID[z];
}

export function activeZoneFromGeneratorItemId(itemId: string): ActiveZone | null {
  const z = GENERATOR_ID_TO_PLAY_ZONE[itemId];
  return z ?? null;
}

const ALL_ITEMS_FROM_CHAINS: Record<ItemId, ItemDefinition> = Object.values(ITEM_CHAINS).reduce(
  (acc, chain) => {
    chain.items.forEach((item) => {
      acc[item.id] = item;
    });
    return acc;
  },
  {} as Record<ItemId, ItemDefinition>
);

const ROOM_ZONE_GENERATORS: Record<ItemId, GeneratorItemDefinition> = Object.fromEntries(
  Object.values(ROOM_GENERATOR_DEFS).map((g) => [
    g.id,
    {
      id: g.id,
      name: g.name,
      emoji: g.emoji,
      chain: "generator",
      isGenerator: true as const,
      spawnsChainId: g.spawnsChainId,
      xpReward: 0,
      coinReward: 0,
      rarity: "common" as const,
    },
  ])
);

/** Генераторы комнат. */
const GENERATOR_ITEMS: Record<ItemId, ItemDefinition> = {
  ...ROOM_ZONE_GENERATORS,
};

const META_GRID_ITEMS: Record<ItemId, MergeableItemDefinition> = {
  [COBWEB_UNKNOWN_ITEM_ID]: {
    id: COBWEB_UNKNOWN_ITEM_ID,
    name: t("Скрытый предмет"),
    emoji: "❓",
    level: 1,
    chain: "meta_cobweb",
    xpReward: 0,
    coinReward: 0,
    rarity: "common",
  },
};

const RESOURCE_PICKUP_ITEMS: Record<ItemId, ItemDefinition> = {
  [COIN_PICKUP_ITEM_ID]: {
    id: COIN_PICKUP_ITEM_ID,
    name: t("Монеты"),
    emoji: "🪙",
    chain: "resource",
    isResourcePickup: true,
    grantsCoins: 12,
    grantsEnergy: 0,
    xpReward: 0,
    coinReward: 0,
    rarity: "common",
  },
  [ENERGY_PICKUP_ITEM_ID]: {
    id: ENERGY_PICKUP_ITEM_ID,
    name: t("Энергия"),
    emoji: "⚡",
    chain: "resource",
    isResourcePickup: true,
    grantsCoins: 0,
    grantsEnergy: 8,
    xpReward: 0,
    coinReward: 0,
    rarity: "common",
  },
};

export const ALL_ITEMS: Record<ItemId, ItemDefinition> = {
  ...ALL_ITEMS_FROM_CHAINS,
  ...GENERATOR_ITEMS,
  ...RESOURCE_PICKUP_ITEMS,
  ...META_GRID_ITEMS,
};

/** Цепочки слияний по генераторам на сетке (`spawnsChainId`). */
export function chainsFromGridGenerators(grid: GridCell[]): ItemChain[] {
  const seen = new Set<string>();
  const out: ItemChain[] = [];
  for (const c of grid) {
    if (c.cellType !== "generator" || !c.item) continue;
    const d = ALL_ITEMS[c.item];
    if (!d || !itemIsGenerator(d)) continue;
    const chId = d.spawnsChainId;
    if (!chId) continue;
    const chain = ITEM_CHAINS[chId];
    if (!chain) continue;
    if (!seen.has(chain.id)) {
      seen.add(chain.id);
      out.push(chain);
    }
  }
  return out;
}

/** Id цепочек (`spawnsChainId`), для которых на поле уже стоит генератор. */
export function activeSpawnsChainIdsFromGrid(grid: GridCell[]): Set<string> {
  const s = new Set<string>();
  for (const c of grid) {
    if (c.cellType !== "generator" || !c.item) continue;
    const d = ALL_ITEMS[c.item];
    if (d && itemIsGenerator(d) && d.spawnsChainId) s.add(d.spawnsChainId);
  }
  return s;
}

