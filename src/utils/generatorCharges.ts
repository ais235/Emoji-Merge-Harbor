/**
 * Заряды генератора — без таймера.
 *
 * Клетка хранит остаток и момент, на который он посчитан; сколько набежало,
 * считается при каждом обращении. Так ничего не тикает в фоне, и заряды
 * продолжают набегать, пока вкладка свёрнута, — а `requestAnimationFrame`
 * в скрытой вкладке не вызывается вовсе, так что таймер там бы встал.
 */

import { generatorLevelOf, generatorLevelStats } from "../generators";
import type { GridCell } from "../types";

export interface GeneratorChargeState {
  /** Сколько зарядов вмещает генератор этого уровня. */
  max: number;
  /** Сколько тапов доступно прямо сейчас. */
  charges: number;
  /** Сколько миллисекунд до следующего заряда; 0, когда заряды полны. */
  nextInMs: number;
}

/**
 * Старое сохранение не знает про заряды: `charges === undefined` читается как
 * «полный», а не как «ноль». Иначе после обновления игра встретила бы игрока
 * пустыми генераторами, которых он не тратил.
 */
export function generatorCharges(cell: GridCell, now: number = Date.now()): GeneratorChargeState {
  const { maxCharges: cap, regenMs: regen } = generatorLevelStats(generatorLevelOf(cell));
  const stored = cell.charges ?? cap;
  if (stored >= cap) return { charges: cap, max: cap, nextInMs: 0 };

  const since = cell.chargesAt ?? now;
  const elapsed = Math.max(0, now - since);
  const gained = Math.floor(elapsed / regen);
  const charges = Math.min(cap, stored + gained);
  if (charges >= cap) return { charges: cap, max: cap, nextInMs: 0 };

  return { charges, max: cap, nextInMs: regen - (elapsed % regen) };
}

/**
 * Снять один заряд. Точка отсчёта сдвигается на целое число набежавших
 * интервалов, а не на `now`: иначе каждый тап обнулял бы недотикавший остаток,
 * и генератор восстанавливался бы тем медленнее, чем чаще по нему жмут.
 */
export function spendGeneratorCharge(cell: GridCell, now: number = Date.now()): GridCell {
  const { maxCharges: cap, regenMs: regen } = generatorLevelStats(generatorLevelOf(cell));
  const stored = cell.charges ?? cap;
  const since = cell.chargesAt ?? now;
  const elapsed = Math.max(0, now - since);
  const gained = stored >= cap ? 0 : Math.floor(elapsed / regen);
  const current = Math.min(cap, stored + gained);
  if (current <= 0) return cell;

  const next = current - 1;
  // Полный генератор начинает отсчёт от момента первой траты; неполный
  // продолжает свой, сдвинутый на уже выданные заряды.
  const chargesAt =
    current >= cap ? now : since + gained * regen;

  return { ...cell, charges: next, chargesAt };
}

/** «0:20» для подписи под пустым генератором. */
export function formatChargeWait(ms: number): string {
  const total = Math.max(0, Math.ceil(ms / 1000));
  const m = Math.floor(total / 60);
  const s = total % 60;
  return m > 0 ? `${m}:${String(s).padStart(2, "0")}` : `${s} с`;
}
