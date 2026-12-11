/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

/**
 * Реплики персонажей на поле миниигры.
 * Использование: `getFieldLine("level_up", { level })` или
 * `getFieldLine("room_enter", { zone: "kitchen" })`.
 *
 * У реплики может быть диапазон уровней (`from`/`to`) — тогда она звучит только
 * в своём акте: кафе (1–36), улица (37–68), гавань (69–100). Без диапазона
 * реплика годится всегда. За игру заказов тысячи, поэтому пулы держим большими:
 * одна и та же фраза на каждый заказ читается как поломка, а не как характер.
 */

import { ZONE_PACKS } from "./content/zones";

import { translateDeep } from "./i18n";
export type FieldTrigger =
  | "level_up"
  | "no_moves"
  | "order_delivered"
  | "grey_merge_first"
  | "reconstruction_deliver"
  | "room_enter";

export type FieldNPC = "lena" | "tom";

export interface FieldLine {
  npc: FieldNPC;
  text: string;
  /** Реплика звучит с этого уровня включительно. */
  from?: number;
  /** Реплика звучит до этого уровня включительно. */
  to?: number;
}

/** Границы актов — для диапазонов реплик (25 зон по 4 уровня). */
export const ACT1_LAST_LEVEL = 36;
export const ACT2_LAST_LEVEL = 68;

const FIELD_LINES: Record<string, FieldLine[]> = translateDeep({
  level_up: [
    { npc: "lena", text: "Растём! Бабушка бы порадовалась." },
    { npc: "lena", text: "Ещё один шаг к настоящему кафе." },
    { npc: "lena", text: "Хорошая работа. Продолжаем!" },
    { npc: "lena", text: "Гостей всё больше — надо успевать." },
    {
      npc: "lena",
      text: "Кажется, я начинаю понимать, как она тут всё держала.",
      to: ACT1_LAST_LEVEL,
    },
    {
      npc: "lena",
      text: "Утром пахло корицей. Значит, всё идёт как надо.",
      to: ACT1_LAST_LEVEL,
    },
    {
      npc: "lena",
      text: "Нас уже знают на улице.",
      from: ACT1_LAST_LEVEL + 1,
      to: ACT2_LAST_LEVEL,
    },
    {
      npc: "lena",
      text: "Соседи заходят просто поздороваться.",
      from: ACT1_LAST_LEVEL + 1,
      to: ACT2_LAST_LEVEL,
    },
    {
      npc: "lena",
      text: "Ещё немного — и площадь не узнать.",
      from: ACT1_LAST_LEVEL + 1,
      to: ACT2_LAST_LEVEL,
    },
    {
      npc: "lena",
      text: "От гавани тянет солью и свежей краской.",
      from: ACT2_LAST_LEVEL + 1,
    },
    {
      npc: "lena",
      text: "Она бы не поверила, что мы дошли до самой воды.",
      from: ACT2_LAST_LEVEL + 1,
    },
    {
      npc: "lena",
      text: "Чем дальше, тем больше рядом людей.",
      from: ACT2_LAST_LEVEL + 1,
    },
  ],
  no_moves: [
    {
      npc: "lena",
      text: "Хм… кажется, нужно переставить вещи. Попробуем с другой стороны?",
    },
    { npc: "lena", text: "Так не сложить. Освободим место?" },
    { npc: "lena", text: "Тупик. Но вещи можно передвинуть — я подожду." },
  ],
  order_delivered: [
    { npc: "lena", text: "Свежо и вовремя!" },
    { npc: "lena", text: "Гость будет доволен." },
    { npc: "lena", text: "Именно то, что просили." },
    { npc: "lena", text: "Бабушка делала это лучше, но мы учимся." },
    { npc: "lena", text: "Готово. Следующий!" },
    { npc: "lena", text: "Тёплое, пока не остыло." },
    { npc: "lena", text: "Запомнила: ему всегда без сахара." },
    { npc: "lena", text: "Одним заказом ближе к вечеру." },
    {
      npc: "lena",
      text: "Первые дни страшно, а руки уже сами знают.",
      to: ACT1_LAST_LEVEL,
    },
    {
      npc: "lena",
      text: "Он придёт ещё — я вижу.",
      from: ACT1_LAST_LEVEL + 1,
    },
    {
      npc: "lena",
      text: "Передам, что заходить можно и без повода.",
      from: ACT1_LAST_LEVEL + 1,
    },
    {
      npc: "lena",
      text: "С воды приходят голодные. Успеваем.",
      from: ACT2_LAST_LEVEL + 1,
    },
    {
      npc: "lena",
      text: "Рыбакам всегда покрепче и побольше.",
      from: ACT2_LAST_LEVEL + 1,
    },
  ],
  grey_merge_first: [
    {
      npc: "lena",
      text: "Под паутиной что-то есть. Сложи такой же — и достанем.",
    },
  ],
  // Реплики Тома на сдачу предмета для восстановления. Звучат на хабе, где
  // стоит кнопка сдачи, а не на поле: панель реплик поля до хаба не достаёт.
  reconstruction_deliver: [
    { npc: "tom", text: "То что надо! Я как раз возился с этим участком." },
    { npc: "tom", text: "Отлично! Поставлю сюда — будет почти как новое." },
    {
      npc: "tom",
      text: "Знаешь, у меня в гараже ещё кое-что есть… потом расскажу.",
    },
    { npc: "tom", text: "Клади сюда. Руки помнят, куда что идёт." },
    { npc: "tom", text: "Бабушка твоя такие же носила. По одной, не торопясь." },
  ],
  // Реплики при входе в зону — из пакетов зон (`enterLines`).
  ...Object.fromEntries(ZONE_PACKS.map((p) => [`room_enter_${p.id}`, p.enterLines])),
});

function pickRandom<T>(arr: T[]): T {
  return arr[Math.floor(Math.random() * arr.length)]!;
}

export interface FieldLineOptions {
  /** Код зоны — нужен триггеру `room_enter`. */
  zone?: string;
  /** Текущий уровень игрока — отбирает реплики своего акта. */
  level?: number;
}

export function getFieldLine(
  trigger: FieldTrigger,
  opts: FieldLineOptions = {}
): FieldLine | null {
  const { zone, level } = opts;
  const key = trigger === "room_enter" && zone ? `room_enter_${zone}` : trigger;
  const pool = FIELD_LINES[key];
  if (!pool || pool.length === 0) return null;
  const fit =
    level === undefined
      ? pool
      : pool.filter(
          (l) => (l.from ?? 1) <= level && level <= (l.to ?? Number.MAX_SAFE_INTEGER)
        );
  // Если уровень выпал из всех диапазонов — лучше реплика не в такт, чем тишина.
  return pickRandom(fit.length > 0 ? fit : pool);
}

/** Для проверок: все реплики триггера, без случайности. */
export function fieldLinePool(trigger: FieldTrigger, zone?: string): FieldLine[] {
  const key = trigger === "room_enter" && zone ? `room_enter_${zone}` : trigger;
  return FIELD_LINES[key] ?? [];
}
