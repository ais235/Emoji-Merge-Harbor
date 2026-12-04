/**
 * Уровни генераторов (этап 1, шаг 4 плана docs/plan-dolgaya-igra.md).
 *
 * Уровень живёт в клетке генератора (`GridCell.genLevel`), картинка та же. От уровня зависят:
 * - средняя ступень выдачи: 1 + (уровень − 1) / 2, как в таблице прогрессии
 *   (scripts/progression-plan.ts, `generatorLevel`). Дробная часть — шанс ступени повыше:
 *   средняя 2,5 = вторая ступень, с шансом 50% третья;
 * - заряды и скорость их восстановления;
 * - нижняя ступень заказов по этой цепочке: заказ не просит то, что генератор выдаёт
 *   прямым тапом, иначе слияние снова становится необязательным.
 *
 * Повышение — за монеты, и не выше потолка по уровню игрока: генератор не должен обгонять
 * таблицу прогрессии.
 */

import {
  GENERATOR_CHARGE_REGEN_MS,
  GENERATOR_MAX_CHARGES,
  GENERATOR_TIER2_CHANCE,
  GENERATOR_TIER3_CHANCE,
} from "./gameBalance";
import { ALL_ITEMS, ITEM_CHAINS, itemIsGenerator, type GridCell } from "./types";

/** Верх уровня генератора: столько даёт таблица прогрессии к последней зоне. */
export const GENERATOR_MAX_LEVEL = 13;

/** С какого уровня игрока открываются улучшения (зона 3 таблицы, «уровни генераторов»). */
export const GENERATOR_UPGRADES_FROM_PLAYER_LEVEL = 9;

/** Уровень генератора в клетке. Старое сохранение и новая клетка уровня не знают — это 1. */
export function generatorLevelOf(cell: Pick<GridCell, "genLevel">): number {
  const raw = cell.genLevel;
  if (typeof raw !== "number" || !Number.isFinite(raw)) return 1;
  return Math.min(GENERATOR_MAX_LEVEL, Math.max(1, Math.floor(raw)));
}

export interface GeneratorLevelStats {
  level: number;
  /** Средняя ступень выдачи без учёта удачи. */
  avgTier: number;
  /** Ступень, которую генератор выдаёт всегда. */
  baseTier: number;
  /** Шанс выдать ступень на одну выше базовой. */
  upChance: number;
  /** Шанс удачи: сразу на две ступени выше базовой. */
  luckyChance: number;
  maxCharges: number;
  regenMs: number;
}

export function generatorLevelStats(level: number): GeneratorLevelStats {
  const L = Math.min(GENERATOR_MAX_LEVEL, Math.max(1, Math.floor(level)));
  const avgTier = 1 + (L - 1) / 2;
  const baseTier = Math.floor(avgTier);
  const frac = avgTier - baseTier;
  return {
    level: L,
    avgTier,
    baseTier,
    // На целой средней ступени остаётся прежняя удача первого уровня (12% на ступень выше),
    // на половинной — каждая вторая выдача на ступень выше.
    upChance: frac > 0 ? frac : GENERATOR_TIER2_CHANCE,
    luckyChance: GENERATOR_TIER3_CHANCE,
    maxCharges: GENERATOR_MAX_CHARGES + 2 * (L - 1),
    regenMs: Math.max(12_000, GENERATOR_CHARGE_REGEN_MS - 1000 * (L - 1)),
  };
}

/**
 * Ступень, которую выдаст тап. `seenCap` — самая высокая ступень, которую игрок уже видел:
 * удача выше неё не поднимается (генератор не показывает предмет раньше, чем до него
 * дойдёт цепочка слияний), но базовая ступень уровня держится всегда.
 */
export function rollGeneratorTier(
  level: number,
  chainLength: number,
  seenCap: number,
  rnd: () => number = Math.random
): { tier: number; lucky: boolean } {
  const s = generatorLevelStats(level);
  const r = rnd();
  let tier = s.baseTier;
  if (r < s.luckyChance) tier += 2;
  else if (r < s.luckyChance + s.upChance) tier += 1;
  tier = Math.max(1, Math.min(tier, chainLength, Math.max(seenCap, s.baseTier)));
  // Пузырь — только на настоящей удаче: выше того, что уровень обещает и так.
  return { tier, lucky: tier > Math.ceil(s.avgTier) };
}

/**
 * Нижняя ступень заказа по цепочке генератора этого уровня: на одну выше того, что генератор
 * обычно выдаёт сам. На первом уровне — вторая ступень, как и было.
 */
export function minOrderTierForGeneratorLevel(level: number): number {
  return Math.ceil(generatorLevelStats(level).avgTier) + 1;
}

/**
 * Потолок уровня по длине цепочки: заказы этой цепочки должны оставаться хотя бы на
 * предпоследней ступени, иначе просить у игрока по ней становится нечего.
 */
export function maxGeneratorLevelForChain(chainLength: number): number {
  let L = 1;
  while (L < GENERATOR_MAX_LEVEL && minOrderTierForGeneratorLevel(L + 1) <= chainLength - 1) L++;
  return L;
}

/** Потолок уровня по уровню игрока: +1 каждые 8 уровней с девятого (2 зоны таблицы). */
export function maxGeneratorLevelForPlayer(playerLevel: number): number {
  if (playerLevel < GENERATOR_UPGRADES_FROM_PLAYER_LEVEL) return 1;
  return Math.min(GENERATOR_MAX_LEVEL, 1 + Math.floor((playerLevel - 1) / 8));
}

/** Цена перехода с `level` на `level + 1`. */
export function generatorUpgradeCost(level: number): number {
  return Math.round((200 * Math.pow(1.4, Math.max(0, level - 1))) / 10) * 10;
}

export type GeneratorUpgradeCheck =
  | { ok: true; cost: number; nextLevel: number }
  | { ok: false; reason: "max" | "player_level" | "coins"; cost: number | null; needPlayerLevel?: number };

export function checkGeneratorUpgrade(
  level: number,
  chainLength: number,
  playerLevel: number,
  coins: number
): GeneratorUpgradeCheck {
  const L = Math.min(GENERATOR_MAX_LEVEL, Math.max(1, Math.floor(level)));
  if (L >= maxGeneratorLevelForChain(chainLength)) return { ok: false, reason: "max", cost: null };
  const cost = generatorUpgradeCost(L);
  if (L >= maxGeneratorLevelForPlayer(playerLevel)) {
    const needPlayerLevel = Math.max(GENERATOR_UPGRADES_FROM_PLAYER_LEVEL, 8 * L + 1);
    return { ok: false, reason: "player_level", cost, needPlayerLevel };
  }
  if (coins < cost) return { ok: false, reason: "coins", cost };
  return { ok: true, cost, nextLevel: L + 1 };
}

/** Клетка генератора → длина его цепочки (0, если клетка не генератор). */
export function generatorChainLength(cell: GridCell): number {
  if (cell.cellType !== "generator" || !cell.item) return 0;
  const d = ALL_ITEMS[cell.item];
  return d && itemIsGenerator(d) ? (ITEM_CHAINS[d.spawnsChainId]?.items.length ?? 0) : 0;
}

/** Есть ли на поле генератор, который можно улучшить прямо сейчас (точка на кнопке). */
export function anyGeneratorUpgradeReady(grid: GridCell[], playerLevel: number, coins: number): boolean {
  return grid.some(
    (c) => c.cellType === "generator" && checkGeneratorUpgrade(generatorLevelOf(c), generatorChainLength(c), playerLevel, coins).ok
  );
}

/** Клетка после улучшения: уровень +1 и полные заряды нового уровня — награда за покупку. */
export function upgradedGeneratorCell(cell: GridCell, now: number = Date.now()): GridCell {
  const next = Math.min(GENERATOR_MAX_LEVEL, generatorLevelOf(cell) + 1);
  return { ...cell, genLevel: next, charges: generatorLevelStats(next).maxCharges, chargesAt: now };
}
