/**
 * SFX — синтез из `sounds.ts`. Файлов звуков в игре нет: раньше каждый звук сперва
 * запрашивал `sounds/<name>.mp3`, получал 404 и только потом играл синтез — в консоли
 * игрока висели ошибки. Если звуки-файлы появятся, загрузку возвращать вместе с ними.
 */

import { isSoundMuted, sounds } from "./sounds";

function playSynth(srcName: string): void {
  if (isSoundMuted()) return;
  switch (srcName) {
    case "merge_pop":
      sounds.merge();
      break;
    case "order_complete":
      sounds.orderComplete();
      break;
    case "coin_fly":
      break;
    case "generator_tap":
    case "box_open":
    case "coin_land":
    default:
      sounds.select();
  }
}

export function playSfx(srcName: string, _volume = 0.5): void {
  if (typeof window === "undefined") return;
  playSynth(srcName);
}
