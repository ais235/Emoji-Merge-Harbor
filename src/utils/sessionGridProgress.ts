/**
 * Уровень предметов «уже видел на поле» и вспомогательные константы для сессии (ящики с генератором).
 */

import type { GridCell, ProgressionState } from "../types";
import { ALL_ITEMS, COBWEB_UNKNOWN_ITEM_ID, itemIsMergeable } from "../types";

/** Максимальный уровень mergeable-предмета на видимых клетках (item / cobweb). */
export function computeMaxSeenMergeableLevelFromGrid(grid: GridCell[]): number {
  let maxL = 1;
  for (const c of grid) {
    if (c.cellType === "item" && c.item) {
      const d = ALL_ITEMS[c.item];
      if (d && itemIsMergeable(d)) maxL = Math.max(maxL, d.level);
    }
    if (c.cellType === "cobweb" && c.item && c.item !== COBWEB_UNKNOWN_ITEM_ID) {
      const lvl = c.itemLevel >= 1 ? c.itemLevel : 1;
      maxL = Math.max(maxL, lvl);
    }
  }
  return maxL;
}

export function bumpMaxSeenItemLevelFromGrid(prog: ProgressionState, grid: GridCell[]): ProgressionState {
  const fromGrid = computeMaxSeenMergeableLevelFromGrid(grid);
  const prev = typeof prog.maxSeenItemLevel === "number" && prog.maxSeenItemLevel >= 1 ? prog.maxSeenItemLevel : 1;
  return { ...prog, maxSeenItemLevel: Math.max(prev, fromGrid) };
}

/*
 * Окно ступеней заказа живёт в `src/orderCeiling.ts`: у каждой цепочки своё, по уровню её
 * генератора, купленной мебели и тому, что игрок в ней уже собирал. Здесь до 04.12.2026
 * было одно окно на всю игру по уровню игрока; его история — в git (`git log -S orderItemLevelWindow`).
 */

/** Сколько цепочек из активных на поле участвуют в пуле заказов. */
export function playerTierOrderChainSliceCount(playerLevel: number, activeChainCount: number): number {
  if (activeChainCount <= 1) return 1;
  if (playerLevel < 5) return 1;
  if (playerLevel < 10) return Math.min(2, activeChainCount);
  if (playerLevel < 15) return Math.min(3, activeChainCount);
  return activeChainCount;
}
