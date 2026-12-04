/**
 * Склад и продажа предметов (этап 1, шаг 6 плана docs/plan-dolgaya-igra.md).
 *
 * Место на поле — главное напряжение жанра: тесно, предмет нужен «потом», а клетка — сейчас.
 * Склад убирает предмет с поля и возвращает его на свободную клетку; слоты докупаются за
 * монеты по растущей цене. Продажа отдаёт предмет за монеты — дёшево, чтобы она была выходом
 * из тесноты, а не способом заработать мимо заказов. Обе вещи — ещё и сток монет, которые
 * к концу каждой комнаты лежали без дела (бот карьеры: 2–3 тыс.).
 *
 * Открываются вместе с кухней, как в таблице прогрессии (зона 2: «склад на 2 слота, продажа
 * предмета»). Всё здесь чистое: App.tsx только применяет результат к состоянию.
 */
import { HUB_ZONES } from "./progressionData";
import {
  ALL_ITEMS,
  itemIsMergeable,
  type GameState,
  type GridCell,
  type ItemId,
} from "./types";
import { emptyGridCell, itemGridCell } from "./utils/gridCells";

/** С какого уровня игрока доступны склад и продажа — вместе с кухней. */
export const STORAGE_FROM_LEVEL = HUB_ZONES.find((z) => z.id === "kitchen")?.unlockLevel ?? 8;
export const STORAGE_START_SLOTS = 2;
export const STORAGE_MAX_SLOTS = 12;

export function storageUnlocked(playerLevel: number): boolean {
  return playerLevel >= STORAGE_FROM_LEVEL;
}

/** Склад и число слотов из состояния; старое состояние без полей — пустой склад на 2 слота. */
export function storageOf(state: Pick<GameState, "storage" | "storageSlots">): { items: ItemId[]; slots: number } {
  const slots = clampSlots(state.storageSlots);
  const items = (Array.isArray(state.storage) ? state.storage : []).filter((id) => typeof id === "string" && id in ALL_ITEMS);
  return { items, slots };
}

export function clampSlots(n: unknown): number {
  return typeof n === "number" && Number.isFinite(n)
    ? Math.min(STORAGE_MAX_SLOTS, Math.max(STORAGE_START_SLOTS, Math.floor(n)))
    : STORAGE_START_SLOTS;
}

/**
 * Цена следующего слота: 100 монет за третий, дальше ×1,6 (100, 160, 260, 410 … 6870 за
 * двенадцатый). Десять слотов вместе стоят около 18 тыс. — как мебель трёх-четырёх поздних комнат.
 */
export function storageSlotCost(currentSlots: number): number {
  const k = Math.max(0, currentSlots - STORAGE_START_SLOTS);
  return Math.round((100 * 1.6 ** k) / 10) * 10;
}

export type BuySlotCheck =
  | { ok: true; cost: number }
  | { ok: false; reason: "locked" | "max" | "coins"; cost: number };

export function checkBuyStorageSlot(slots: number, playerLevel: number, coins: number): BuySlotCheck {
  const cost = storageSlotCost(slots);
  if (!storageUnlocked(playerLevel)) return { ok: false, reason: "locked", cost };
  if (slots >= STORAGE_MAX_SLOTS) return { ok: false, reason: "max", cost };
  if (coins < cost) return { ok: false, reason: "coins", cost };
  return { ok: true, cost };
}

/** Что можно убрать на склад или продать: обычный предмет цепочки, не в пузыре. */
export function cellIsStorable(cell: GridCell | undefined): boolean {
  if (!cell || cell.cellType !== "item" || !cell.item || cell.bubbled) return false;
  const d = ALL_ITEMS[cell.item];
  return !!d && itemIsMergeable(d);
}

/**
 * Цена продажи: половина ступени в «единицах» — 2^(ступень − 2), не меньше 1 (1, 1, 2, 4, 8,
 * 16, 32). Предмет ступени L стоит 2^(L−1) нажатий на генератор, а заказ платит за него в
 * разы больше: продавать выгодно только то, что мешает.
 */
export function sellPrice(itemId: ItemId): number {
  const d = ALL_ITEMS[itemId];
  if (!d || !itemIsMergeable(d)) return 0;
  return Math.max(1, Math.floor(2 ** (d.level - 2)));
}

export type StorageOpResult =
  | { ok: true; grid: GridCell[]; storage: ItemId[]; coins?: number; placedAt?: number }
  | { ok: false; reason: "locked" | "not_storable" | "full" | "no_empty_cell" | "empty_slot" };

export function storeCell(grid: GridCell[], storage: ItemId[], slots: number, index: number, playerLevel: number): StorageOpResult {
  if (!storageUnlocked(playerLevel)) return { ok: false, reason: "locked" };
  const cell = grid[index];
  if (!cellIsStorable(cell)) return { ok: false, reason: "not_storable" };
  if (storage.length >= slots) return { ok: false, reason: "full" };
  const next = [...grid];
  next[index] = emptyGridCell();
  return { ok: true, grid: next, storage: [...storage, cell!.item!] };
}

/** Свободная клетка поближе к центру поля: там генераторы и всё, с чем предмет сольют. */
export function nearestEmptyCell(grid: GridCell[], width: number): number | null {
  const height = Math.ceil(grid.length / width);
  const cx = (width - 1) / 2, cy = (height - 1) / 2;
  let best: number | null = null, bestD = Infinity;
  grid.forEach((c, i) => {
    if (c.cellType !== "empty" || c.item) return;
    const d = Math.abs((i % width) - cx) + Math.abs(Math.floor(i / width) - cy);
    if (d < bestD) { bestD = d; best = i; }
  });
  return best;
}

export function takeFromStorage(grid: GridCell[], storage: ItemId[], slot: number, width: number): StorageOpResult {
  const id = storage[slot];
  if (!id) return { ok: false, reason: "empty_slot" };
  const at = nearestEmptyCell(grid, width);
  if (at == null) return { ok: false, reason: "no_empty_cell" };
  const next = [...grid];
  next[at] = itemGridCell(id);
  return { ok: true, grid: next, storage: storage.filter((_, i) => i !== slot), placedAt: at };
}

export function sellCell(grid: GridCell[], storage: ItemId[], index: number, playerLevel: number): StorageOpResult {
  if (!storageUnlocked(playerLevel)) return { ok: false, reason: "locked" };
  const cell = grid[index];
  if (!cellIsStorable(cell)) return { ok: false, reason: "not_storable" };
  const next = [...grid];
  next[index] = emptyGridCell();
  return { ok: true, grid: next, storage, coins: sellPrice(cell!.item!) };
}
