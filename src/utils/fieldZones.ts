/**
 * Зональная прогрессия поля (Manhattan от центра): очереди открытия.
 * Зона 1 — от слияний; зоны 2 и 3 — от выполненных заказов (без дедлока по генератору).
 */

import type { GridCell } from "../types";
import { isSealedFieldCell } from "../types";

import { t } from "../i18n";
export const FIELD_CONSTANTS = {
  ZONE_1_MERGES_PER_TILE: 2,
  /** Первое открытие клетки зоны 1 после стольких подходящих слияний (0 — сразу по кратности). */
  ZONE_1_UNLOCKS_AFTER_MERGES: 0,
  ZONE_2_ORDERS_PER_TILE: 3,
  /**
   * Было 8: при 32 клетках зоны 3 это 256 заказов до полного раскрытия поля — слишком длинный хвост.
   * 5 даёт ~160 заказов, из них 105 первых параллельно закрывают зону 2.
   */
  ZONE_3_ORDERS_PER_TILE: 5,
  HINT_BOX_COUNT_PER_ZONE: 3,
} as const;

export type FieldUnlockZoneId = "zone_1" | "zone_2" | "zone_3";

export type ZoneOpensVia = "start" | "merges" | "orders";

export interface FieldZoneEntry {
  id: FieldUnlockZoneId | "zone_0";
  name: string;
  distMin: number;
  distMax: number;
  opensVia: ZoneOpensVia;
  mergeMinLevel?: number;
  unlocksAfterMerges?: number;
  mergesPerTile?: number;
  ordersPerTile?: number;
}

export const FIELD_ZONES: FieldZoneEntry[] = [
  { id: "zone_0", name: t("Стартовая зона"), distMin: 0, distMax: 2, opensVia: "start" },
  {
    id: "zone_1",
    name: t("Ближняя зона"),
    distMin: 3,
    distMax: 4,
    opensVia: "merges",
    mergeMinLevel: 2,
    unlocksAfterMerges: FIELD_CONSTANTS.ZONE_1_UNLOCKS_AFTER_MERGES,
    mergesPerTile: FIELD_CONSTANTS.ZONE_1_MERGES_PER_TILE,
  },
  {
    id: "zone_2",
    name: t("Средняя зона"),
    distMin: 5,
    distMax: 6,
    opensVia: "orders",
    ordersPerTile: FIELD_CONSTANTS.ZONE_2_ORDERS_PER_TILE,
  },
  {
    id: "zone_3",
    // distMax с запасом покрывает самые дальние углы поля (для 9×12 манхэттен от центра = 10).
    // При distMax: 9 две угловые клетки не попадали ни в одну очередь и не открывались никогда.
    name: t("Дальняя зона"),
    distMin: 7,
    distMax: 12,
    opensVia: "orders",
    ordersPerTile: FIELD_CONSTANTS.ZONE_3_ORDERS_PER_TILE,
  },
];

export const UNLOCKABLE_FIELD_ZONE_IDS: FieldUnlockZoneId[] = ["zone_1", "zone_2", "zone_3"];

export function fieldZoneEntry(id: FieldUnlockZoneId | "zone_0"): FieldZoneEntry {
  const z = FIELD_ZONES.find((x) => x.id === id);
  if (!z) throw new Error(`Unknown field zone ${id}`);
  return z;
}

/** Параметры слияний только для зоны 1. */
export function mergeZone1Params(): {
  mergeMinLevel: number;
  unlocksAfterMerges: number;
  mergesPerTile: number;
  name: string;
} {
  const z = fieldZoneEntry("zone_1");
  if (z.opensVia !== "merges" || z.mergeMinLevel == null || z.mergesPerTile == null) {
    throw new Error("zone_1 must be merges zone");
  }
  return {
    mergeMinLevel: z.mergeMinLevel,
    unlocksAfterMerges: z.unlocksAfterMerges ?? 0,
    mergesPerTile: z.mergesPerTile,
    name: z.name,
  };
}

export function manhattanFromCenter(idx: number, centerIdx: number, width: number): number {
  const c = idx % width;
  const r = Math.floor(idx / width);
  const cc = centerIdx % width;
  const cr = Math.floor(centerIdx / width);
  return Math.abs(c - cc) + Math.abs(r - cr);
}

export function gridCenterIndex(width: number, height: number): number {
  const centerCol = Math.floor(width / 2);
  const centerRow = Math.floor(height / 2);
  return centerRow * width + centerCol;
}

export function indicesInManhattanZone(
  width: number,
  height: number,
  centerIdx: number,
  distMin: number,
  distMax: number
): number[] {
  const out: number[] = [];
  const n = width * height;
  for (let i = 0; i < n; i++) {
    const d = manhattanFromCenter(i, centerIdx, width);
    if (d >= distMin && d <= distMax) out.push(i);
  }
  return out;
}

export function buildUnlockQueueForZone(
  zoneId: FieldUnlockZoneId,
  grid: GridCell[],
  centerIdx: number,
  width: number
): number[] {
  const z = fieldZoneEntry(zoneId);
  return grid
    .map((cell, idx) => ({ cell, idx }))
    .filter(({ cell, idx }) => {
      const dist = manhattanFromCenter(idx, centerIdx, width);
      return dist >= z.distMin && dist <= z.distMax && isSealedFieldCell(cell);
    })
    .sort((a, b) => {
      const distA = manhattanFromCenter(a.idx, centerIdx, width);
      const distB = manhattanFromCenter(b.idx, centerIdx, width);
      if (distA !== distB) return distA - distB;
      return a.idx - b.idx;
    })
    .map(({ idx }) => idx);
}

export function buildAllUnlockQueues(
  grid: GridCell[],
  width: number,
  centerIdx: number
): Record<FieldUnlockZoneId, number[]> {
  return {
    zone_1: buildUnlockQueueForZone("zone_1", grid, centerIdx, width),
    zone_2: buildUnlockQueueForZone("zone_2", grid, centerIdx, width),
    zone_3: buildUnlockQueueForZone("zone_3", grid, centerIdx, width),
  };
}
