/**
 * Заряды генератора — без таймера.
 *
 * Клетка хранит остаток и момент, на который он посчитан; сколько набежало,
 * считается при каждом обращении. Так ничего не тикает в фоне, и заряды
 * продолжают набегать, пока вкладка свёрнута, — а `requestAnimationFrame`
 * в скрытой вкладке не вызывается вовсе, так что таймер там бы встал.
 */

import { GENERATOR_CHARGE_REGEN_MS, GENERATOR_MAX_CHARGES } from "../gameBalance";
import type { GridCell } from "../types";

export interface GeneratorChargeState {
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
  const stored = cell.charges ?? GENERATOR_MAX_CHARGES;
  if (stored >= GENERATOR_MAX_CHARGES) return { charges: GENERATOR_MAX_CHARGES, nextInMs: 0 };

  const since = cell.chargesAt ?? now;
  const elapsed = Math.max(0, now - since);
  const gained = Math.floor(elapsed / GENERATOR_CHARGE_REGEN_MS);
  const charges = Math.min(GENERATOR_MAX_CHARGES, stored + gained);
  if (charges >= GENERATOR_MAX_CHARGES) return { charges: GENERATOR_MAX_CHARGES, nextInMs: 0 };

  return { charges, nextInMs: GENERATOR_CHARGE_REGEN_MS - (elapsed % GENERATOR_CHARGE_REGEN_MS) };
}

/**
 * Снять один заряд. Точка отсчёта сдвигается на целое число набежавших
 * интервалов, а не на `now`: иначе каждый тап обнулял бы недотикавший остаток,
 * и генератор восстанавливался бы тем медленнее, чем чаще по нему жмут.
 */
export function spendGeneratorCharge(cell: GridCell, now: number = Date.now()): GridCell {
  const stored = cell.charges ?? GENERATOR_MAX_CHARGES;
  const since = cell.chargesAt ?? now;
  const elapsed = Math.max(0, now - since);
  const gained = stored >= GENERATOR_MAX_CHARGES ? 0 : Math.floor(elapsed / GENERATOR_CHARGE_REGEN_MS);
  const current = Math.min(GENERATOR_MAX_CHARGES, stored + gained);
  if (current <= 0) return cell;

  const next = current - 1;
  // Полный генератор начинает отсчёт от момента первой траты; неполный
  // продолжает свой, сдвинутый на уже выданные заряды.
  const chargesAt =
    current >= GENERATOR_MAX_CHARGES ? now : since + gained * GENERATOR_CHARGE_REGEN_MS;

  return { ...cell, charges: next, chargesAt };
}

/** «0:20» для подписи под пустым генератором. */
export function formatChargeWait(ms: number): string {
  const total = Math.max(0, Math.ceil(ms / 1000));
  const m = Math.floor(total / 60);
  const s = total % 60;
  return m > 0 ? `${m}:${String(s).padStart(2, "0")}` : `${s} с`;
}
