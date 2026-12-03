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

/**
 * Заряды генератора. Раньше тап ограничивала только энергия: можно было сделать
 * 60 тапов подряд по одному генератору без единой паузы, и решение «куда тапнуть»
 * из игры исчезало. Заряды задают ритм: пачка быстрых тапов, генератор пустеет,
 * игрок переходит к другому, пока этот восстанавливается.
 *
 * 15 и 20 с подобраны так, чтобы заряды не стали второй стеной поверх энергии:
 * при девяти генераторах это 135 зарядов против 60 энергии — узким местом
 * остаётся энергия, как и было. На старте с одним генератором пачки в 15 тапов
 * хватает на всё обучение, дальше капает три тапа в минуту.
 */
export const GENERATOR_MAX_CHARGES = 15;
export const GENERATOR_CHARGE_REGEN_MS = 20 * 1000;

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

/** Смесь сложности заказов по уровню: к 15-му почти все заказы средние и сложные. */
export function pickOrderComplexity(playerLevel: number): OrderComplexity {
  const roll = Math.random();
  if (playerLevel < 5) return roll < 0.75 ? "simple" : "medium";
  if (playerLevel < 10) return roll < 0.55 ? "simple" : roll < 0.95 ? "medium" : "hard";
  if (playerLevel < 15) return roll < 0.35 ? "simple" : roll < 0.85 ? "medium" : "hard";
  return roll < 0.2 ? "simple" : roll < 0.7 ? "medium" : "hard";
}

/** Множители награды заказа по уровню игрока (монеты и опыт). */
export function orderRewardMultiplier(level: number): { coins: number; xp: number } {
  return { coins: 1 + Math.max(0, level - 15) * 0.014, xp: 1 + Math.max(0, level - 15) * 0.02 };
}
