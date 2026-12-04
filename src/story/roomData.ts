/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import type { ActiveZone } from "../types";
import { ZONE_PACKS } from "../content/zones";

export type FurnitureLayer = {
  upgradeId: string;
  emoji: string;
  label: string;
  x: number;
  y: number;
  size: number;
  /** По умолчанию `/rooms/<zone>/<upgradeId>.webp` — см. `roomLayer`, `docs/assets/rooms.md` */
  imageSrc?: string;
};

export type RoomVisual = {
  zoneId: ActiveZone;
  bgColor: string;
  bgEmoji: string;
  /** Путь от корня сайта, например `/rooms/hall-bg.webp` (файл в `public/rooms/`) */
  bgImage?: string;
  layers: FurnitureLayer[];
};

/**
 * Сцены комнат — из пакетов зон: фон и слои мебели в порядке отрисовки (`z`).
 * Картинка слоя по умолчанию `/rooms/<zone>/<upgradeId>.webp`.
 */
export const ROOM_VISUALS: RoomVisual[] = ZONE_PACKS.map((p) => ({
  zoneId: p.id,
  bgColor: p.room.bgColor,
  bgEmoji: p.room.bgEmoji,
  bgImage: p.room.bgImage,
  layers: p.furniture
    .slice()
    .sort((a, b) => a.z - b.z)
    .map((f) => ({
      upgradeId: f.id,
      emoji: f.emoji,
      label: f.label,
      x: f.x,
      y: f.y,
      size: f.size,
      imageSrc: f.image ?? `/rooms/${p.id}/${f.id}.webp`,
    })),
}));

export function getRoomVisual(zone: ActiveZone): RoomVisual | undefined {
  return ROOM_VISUALS.find((r) => r.zoneId === zone);
}
