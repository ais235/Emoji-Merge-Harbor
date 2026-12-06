/**
 * Уровни генераторов (этап 1, шаг 4 плана docs/plan-dolgaya-igra.md).
 *
 * Уровень живёт в клетке генератора (`GridCell.genLevel`), картинка та же. От уровня зависят:
 * - средняя ступень выдачи: 1 + (уровень − 1) / 2, как в таблице прогрессии
 *   (`generatorLevelStats` в gameBalance.ts — по ней же цену заказа считает таблица). Дробная часть — шанс ступени повыше:
 *   средняя 2,5 = вторая ступень, с шансом 50% третья;
 * - заряды и скорость их восстановления;
 * - нижняя ступень заказов по этой цепочке: заказ не просит то, что генератор выдаёт
 *   прямым тапом, иначе слияние снова становится необязательным.
 *
 * Повышение — за монеты, и не выше потолка по уровню игрока: генератор не должен обгонять
 * таблицу прогрессии.
 */

// Числа уровней генератора живут в gameBalance.ts: их читает и таблица прогрессии, а этот модуль
// тянет за собой предметы и пакеты зон.
import {
  GENERATOR_MAX_LEVEL,
  GENERATOR_UPGRADES_FROM_PLAYER_LEVEL,
  generatorLevelStats,
  maxGeneratorLevelForChain,
  maxGeneratorLevelForPlayer,
} from "./gameBalance";
export {
  GENERATOR_MAX_LEVEL,
  GENERATOR_UPGRADES_FROM_PLAYER_LEVEL,
  generatorLevelStats,
  generatorTapYield,
  maxGeneratorLevelForChain,
  maxGeneratorLevelForPlayer,
  minOrderTierForGeneratorLevel,
  type GeneratorLevelStats,
} from "./gameBalance";
import { ALL_ITEMS, ITEM_CHAINS, itemIsGenerator, type GridCell } from "./types";

/** Уровень генератора в клетке. Старое сохранение и новая клетка уровня не знают — это 1. */
export function generatorLevelOf(cell: Pick<GridCell, "genLevel">): number {
  const raw = cell.genLevel;
  if (typeof raw !== "number" || !Number.isFinite(raw)) return 1;
  return Math.min(GENERATOR_MAX_LEVEL, Math.max(1, Math.floor(raw)));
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

export { generatorUpgradeCost } from "./gameBalance";
import { generatorUpgradeCost } from "./gameBalance";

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

/** Клетка после улучшения: уровень +1. */
export function upgradedGeneratorCell(cell: GridCell): GridCell {
  const next = Math.min(GENERATOR_MAX_LEVEL, generatorLevelOf(cell) + 1);
  return { ...cell, genLevel: next };
}
