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

/**
 * Окно уровней предметов для заказов.
 *
 * Прошлые границы (min 1/2/3, max 2/3/4/5) на уровнях 3–4 и 7–9 схлопывались в **один** уровень:
 * вместе с ограничением «одна цепочка» пул сводился к 1–2 предметам, и три карточки заказов
 * либо просили одно и то же, либо их просто не из чего было собрать.
 * Окно всегда шире одного уровня; сверху его всё равно ограничивает `maxSeenItemLevel + 1`.
 */

/**
 * Минимум — 2, а не 1, с самого первого заказа.
 *
 * Пока минимум был единицей, заказы до 5 уровня просили предметы, которые генератор выдаёт
 * прямым тапом, и слияние в merge-игре становилось необязательным: независимая проверка
 * 4 декабря 2026 прошла три минуты живой игрой нового игрока — 399 тапов, 0 слияний,
 * 23 заказа сдано. Обучение при этом доходило до конца, ни разу не соединив два предмета.
 *
 * Единицу нельзя просить ни на каком уровне: предмет первой ступени даётся без игры.
 * Генератор иногда выдаёт сразу вторую ступень (12%) и третью (3%) — это удача, которая
 * ускоряет заказ, а не способ пройти игру мимо механики.
 */
export function playerTierMinOrderItemLevel(playerLevel: number): number {
  if (playerLevel < 15) return 2;
  return 3;
}

/**
 * Потолок поднят на старте с 2 до 3 вместе с минимумом: при окне [2, 2] пул сводился
 * к одному предмету, а слотов заказов не бывает больше, чем предметов в пуле, —
 * игрок видел одну карточку до третьего уровня. Теперь первый заказ один (пока
 * `maxSeenItemLevel` равен единице, потолок режется до 2), а после первого слияния
 * окно становится [2, 3] и карточек снова две.
 */
export function playerTierMaxOrderItemLevel(playerLevel: number): number {
  if (playerLevel < 6) return 3;
  if (playerLevel < 10) return 4;
  if (playerLevel < 15) return 5;
  return 6;
}

/**
 * Итоговое окно уровней для заказа — с учётом «видел на поле».
 *
 * Раньше этот расчёт жил в `App.tsx` внутри `sessionOrderCandidatePool`, и зажим
 * `Math.min(orderMinLevel, orderMaxLevel)` мог молча опустить минимум до единицы, если
 * потолок оказывался ниже минимума. Проверить это было нечем: функция не экспортировалась,
 * а тесты смотрели только на границы по уровню игрока. Теперь расчёт один и под тестом.
 *
 * Верхняя граница — на ступень выше максимума «видел на поле»: это и есть стимул слить,
 * а не донести готовое.
 */
export function orderItemLevelWindow(
  playerLevel: number,
  maxSeenItemLevel: number
): { min: number; max: number } {
  const tierMax = playerTierMaxOrderItemLevel(playerLevel);
  const max = Math.min(Math.max(1, maxSeenItemLevel) + 1, tierMax);
  const min = Math.min(playerTierMinOrderItemLevel(playerLevel), max);
  return { min, max: Math.max(min, max) };
}

/** Сколько цепочек из активных на поле участвуют в пуле заказов. */
export function playerTierOrderChainSliceCount(playerLevel: number, activeChainCount: number): number {
  if (activeChainCount <= 1) return 1;
  if (playerLevel < 5) return 1;
  if (playerLevel < 10) return Math.min(2, activeChainCount);
  if (playerLevel < 15) return Math.min(3, activeChainCount);
  return activeChainCount;
}
