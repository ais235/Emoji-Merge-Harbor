/**
 * Имена событий игры → сэмплы `public/sfx` (src/utils/sounds.ts).
 * Имена событий исторические (были пути к mp3, которых не было), поэтому здесь
 * таблица соответствия, а не переименование по всему коду.
 */

import { playSample, type SfxName } from "./sounds";

const MAP: Record<string, SfxName> = {
  merge_pop: "merge",
  merge: "merge",
  pop: "merge",
  order_complete: "order",
  coin_fly: "whoosh",
  coin_land: "coin",
  generator_tap: "generator",
  box_open: "box",
  purchase: "purchase",
  select: "select",
  deny: "deny",
};

/** `rate` — высота: слияние звучит выше на каждой следующей ступени предмета. */
export function playSfx(srcName: string, volume = 0.5, rate = 1): void {
  if (typeof window === "undefined") return;
  playSample(MAP[srcName] ?? "select", volume, rate);
}
