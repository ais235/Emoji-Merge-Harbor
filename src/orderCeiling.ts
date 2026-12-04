/**
 * Потолок заказов по цепочке (этап 1, шаг 5 плана docs/plan-dolgaya-igra.md).
 *
 * Раньше окно ступеней заказа было одно на всю игру: снизу — по уровню игрока, сверху —
 * по уровню игрока и по общему `maxSeenItemLevel`. Слил чайник 6-й ступени — и заказы по
 * только что пришедшей цепочке овощей просили 6-ю, хотя её генератор новенький. А потолок
 * по уровню игрока кончался на 6-й ступени к 15-му уровню и дальше не рос: на долгую игру
 * с цепочками по 12 ступеней его не хватает.
 *
 * Теперь у каждой цепочки своё окно:
 *   потолок = средняя выдача её генератора + разрыв;
 *   разрыв  = 2…4 ступени, растёт по купленной мебели всех зон (та же формула, что в таблице
 *             прогрессии, `scripts/progression-plan.ts` берёт её отсюда);
 *   потолок дробный: 3,4 — заказы просят до 3-й ступени, а 40% заказов уже 4-ю. Новая ступень
 *             входит постепенно, по мере обставки, а не скачком, удваивающим цену заказа;
 *   сверху    — не выше «собирал в этой цепочке» + 1 (стимул слить, а не донести готовое)
 *             и не выше предпоследней ступени (последняя — для коллекции);
 *   снизу     — 2 и не ниже того, что генератор цепочки выдаёт тапом (`minOrderTierForGeneratorLevel`).
 */
import { HUB_ZONES, roomFurnitureProgress } from "./progressionData";
import { generatorLevelOf, generatorLevelStats, minOrderTierForGeneratorLevel } from "./generators";
import {
  ALL_ITEMS,
  COBWEB_UNKNOWN_ITEM_ID,
  itemIsGenerator,
  itemIsMergeable,
  type GridCell,
  type ItemId,
  type ProgressionState,
} from "./types";

/** Зон в основной истории (таблица прогрессии). */
export const STORY_ZONES = 25;

/**
 * Самая низкая ступень, которую вообще можно просить: первую генератор даёт тапом. Пока минимум
 * был единицей, независимая проверка 4 декабря 2026 прошла три минуты игры нового игрока —
 * 399 тапов, 0 слияний, 23 заказа сдано: слияние в merge-игре было необязательным.
 */
export const ORDER_MIN_TIER = 2;

/**
 * Разрыв «потолок заказа − выдача генератора» в точке истории `z` (1…25, дробное).
 * От 2 до 4 ступеней, в начале растёт быстрее. Предмет стоит 2^разрыв нажатий — от 4 до 16
 * энергии, а не сотни: длину игре дают число заказов и рост генераторов, а не экспонента цены.
 */
export function orderTierGap(z: number): number {
  const t = Math.min(1, Math.max(0, (z - 1) / (STORY_ZONES - 1)));
  return 2 + 2 * Math.sqrt(t);
}

/**
 * Точка истории по купленной мебели: 1 + сумма долей обставки всех зон. Новый игрок — 1,0;
 * обставил зал целиком — 2,0; зал и половину кухни — 2,5.
 */
export function storyZoneProgress(purchasedUpgrades: readonly string[]): number {
  let z = 1;
  for (const hz of HUB_ZONES) {
    const p = roomFurnitureProgress(hz.id, purchasedUpgrades as string[]);
    if (p.total > 0) z += p.bought / p.total;
  }
  return Math.min(STORY_ZONES, z);
}

/** Дробный потолок цепочки: средняя выдача генератора плюс разрыв точки истории. */
export function chainOrderCeiling(genLevel: number, zoneProgress: number): number {
  return generatorLevelStats(genLevel).avgTier + orderTierGap(zoneProgress);
}

export type ChainOrderWindowInput = {
  genLevel: number;
  /** Число предметов цепочки, которые можно сливать (без генератора). */
  chainLength: number;
  /** Самая высокая ступень цепочки, которую игрок уже собирал или видит на поле. */
  seenTier: number;
  zoneProgress: number;
  /**
   * Бросок 0…1 за дробную часть потолка. Без броска (подсчёт слотов, замена повторов)
   * верхняя неполная ступень входит в окно целиком: пул шире, а реже её просит сам бросок.
   */
  roll?: number;
};

export function chainOrderWindow(w: ChainOrderWindowInput): { min: number; max: number; ceiling: number } {
  const ceiling = chainOrderCeiling(w.genLevel, w.zoneProgress);
  const whole = Math.floor(ceiling);
  const frac = ceiling - whole;
  const partial = frac > 1e-9 && (w.roll === undefined || w.roll < frac) ? 1 : 0;
  const top = Math.max(ORDER_MIN_TIER, w.chainLength - 1);
  const max = Math.min(whole + partial, Math.max(1, w.seenTier) + 1, top);
  const min = Math.max(ORDER_MIN_TIER, minOrderTierForGeneratorLevel(w.genLevel));
  return { min, max: Math.max(min, max), ceiling };
}

/** Уровень генератора каждой цепочки на поле; несколько генераторов одной цепочки — по сильнейшему. */
export function chainGeneratorLevels(grid: GridCell[]): Map<string, number> {
  const m = new Map<string, number>();
  for (const c of grid) {
    if (c.cellType !== "generator" || !c.item) continue;
    const d = ALL_ITEMS[c.item];
    if (!d || !itemIsGenerator(d)) continue;
    m.set(d.spawnsChainId, Math.max(m.get(d.spawnsChainId) ?? 0, generatorLevelOf(c)));
  }
  return m;
}

/**
 * Самая высокая ступень каждой цепочки, которую игрок собирал (коллекция) или видит сейчас
 * (поле, паутина с известным предметом). Коллекция помнит и то, что уже сдано в заказы.
 */
export function chainSeenTiers(
  collectedItems: Partial<Record<ItemId, boolean>> | undefined,
  grid: GridCell[]
): Map<string, number> {
  const m = new Map<string, number>();
  const note = (id: ItemId, lv: number) => {
    const d = ALL_ITEMS[id];
    if (!d || !itemIsMergeable(d)) return;
    m.set(d.chain, Math.max(m.get(d.chain) ?? 1, lv));
  };
  for (const [id, got] of Object.entries(collectedItems ?? {})) {
    const d = ALL_ITEMS[id];
    if (got && d && itemIsMergeable(d)) note(id, d.level);
  }
  for (const c of grid) {
    if (!c.item) continue;
    if (c.cellType === "item") {
      const d = ALL_ITEMS[c.item];
      if (d && itemIsMergeable(d)) note(c.item, d.level);
    } else if (c.cellType === "cobweb" && c.item !== COBWEB_UNKNOWN_ITEM_ID) {
      note(c.item, Math.max(1, c.itemLevel));
    }
  }
  return m;
}

/** То, что подбор заказа берёт из прогресса игрока. */
export type OrderProgress = Pick<ProgressionState, "level" | "purchasedUpgrades" | "collectedItems">;
