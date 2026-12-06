/** Параметры энергии и наград (баланс миниигры). */

/**
 * Потолок энергии. Замер: при 30 сессия длилась ~2,4 минуты — вдвое короче жанровой нормы
 * (Gossip Harbor ~4,5 мин при потолке 100). База 60 + 40 из мета-апгрейдов = 100.
 */
export const ENERGY_MAX_DEFAULT = 60;
/** +1 энергии не чаще чем раз в этот интервал (мс). Жанровая норма — 1 за 2–3 минуты. */
export const ENERGY_REGEN_INTERVAL_MS = 2 * 60 * 1000;
export const ENERGY_ORDER_COMPLETE_BONUS = 2;
export const ENERGY_AD_REWARD = 15;
export const COINS_AD_REWARD = 60;
export const COINS_AD_COOLDOWN_MS = 2 * 60 * 1000;

/** Бонусные монеты за удачный ролл `box_loot_chance` при открытии ящика. */
export const BOX_BONUS_LOOT_COINS = 25;

/** Кулдаун награды «реклама → энергия» (как у монетной рекламы). */
export const ENERGY_AD_COOLDOWN_MS = 3 * 60 * 1000;

/*
 * Зарядов у генератора нет (убраны 06.12.2026). Они были вторым ограничением поверх
 * энергии: 15 тапов и заряд раз в 20 с считались под девять генераторов, а в начале
 * игры генератор один — и игрок с полной энергией упирался в «генератор отдыхает».
 * Отзыв: «полно энергии, а генератор отдыхает и я ничего не могу сделать — ухожу».
 * Ограничение одно — энергия, и её видно в шапке.
 */

/**
 * Смешанная выдача. Генератор, всегда выдающий первый уровень, — это кнопка
 * «положить на поле ещё один мусор»: результат известен заранее, удачи не бывает.
 * Изредка он выдаёт сразу второй или третий уровень, и тап перестаёт быть
 * предсказуемым.
 *
 * Выше того уровня, который игрок уже видел, не выпадает: иначе генератор
 * показал бы предмет раньше, чем до него дойдёт цепочка слияний, и обесценил бы её.
 */
export const GENERATOR_TIER2_CHANCE = 0.12;
export const GENERATOR_TIER3_CHANCE = 0.03;

export type OrderComplexity = "simple" | "medium" | "hard";

/** Доли сложности заказов по уровню: к 15-му почти все заказы средние и сложные, после 40-го и 70-го сложных больше. */
export function orderComplexityOdds(playerLevel: number): Record<OrderComplexity, number> {
  if (playerLevel < 5) return { simple: 0.75, medium: 0.25, hard: 0 };
  if (playerLevel < 10) return { simple: 0.55, medium: 0.4, hard: 0.05 };
  if (playerLevel < 15) return { simple: 0.35, medium: 0.5, hard: 0.15 };
  // Акты 2–3: заказы крупнее, а не чаще — иначе бесплатный спавн из магазина делает их копеечными.
  if (playerLevel < 40) return { simple: 0.2, medium: 0.5, hard: 0.3 };
  if (playerLevel < 70) return { simple: 0.1, medium: 0.45, hard: 0.45 };
  return { simple: 0.05, medium: 0.4, hard: 0.55 };
}

export function pickOrderComplexity(playerLevel: number): OrderComplexity {
  const o = orderComplexityOdds(playerLevel);
  const roll = Math.random();
  return roll < o.simple ? "simple" : roll < o.simple + o.medium ? "medium" : "hard";
}

/* Множитель награды по уровню живёт в `src/orders.ts` (`orderRewardMultiplier`): он считается от таблицы прогрессии. */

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

/** Предметов в среднем заказе на этом уровне — по долям сложности и форме заказа. */
export function expectedOrderUnits(playerLevel: number): number {
  const o = orderComplexityOdds(playerLevel);
  return (Object.keys(o) as OrderComplexity[]).reduce((s, c) => s + o[c] * ORDER_SHAPE[c].units, 0);
}

/** Цена перехода генератора с `level` на `level + 1` (здесь, а не в generators.ts, — её читает таблица прогрессии). */
export function generatorUpgradeCost(level: number): number {
  return Math.round((200 * Math.pow(1.4, Math.max(0, level - 1))) / 10) * 10;
}

// ── Уровни генератора ────────────────────────────────────────────────────────
// Здесь, а не в generators.ts: по ним таблица прогрессии считает цену заказа в энергии (06.12.2026).
// Раньше таблица брала свою гладкую выдачу (+0,25 ступени за зону), а игра поднимает генератор
// раз в 8 уровней — и в чётных зонах заказы выходили на ~20% дороже таблицы.

/** Верх уровня генератора: столько даёт таблица прогрессии к последней зоне. */
export const GENERATOR_MAX_LEVEL = 13;

/** С какого уровня игрока открываются улучшения (зона 3 таблицы, «уровни генераторов»). */
export const GENERATOR_UPGRADES_FROM_PLAYER_LEVEL = 9;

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
  };
}

/**
 * Единиц первой ступени за тап генератора уровня `level` в среднем: база, ступень выше, удача +2.
 * Предмет ступени L стоит 2^(L−1) единиц, значит тапов на него — 2^(L−1) / выдача.
 */
export function generatorTapYield(level: number): number {
  const g = generatorLevelStats(level);
  return (1 - g.upChance - g.luckyChance) * 2 ** (g.baseTier - 1) + g.upChance * 2 ** g.baseTier + g.luckyChance * 2 ** (g.baseTier + 1);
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

