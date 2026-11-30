/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import type { ActiveZone } from "../types";

export type FurnitureLayer = {
  upgradeId: string;
  emoji: string;
  label: string;
  x: number;
  y: number;
  size: number;
  /** По умолчанию `/rooms/<zone>/<upgradeId>.webp` — см. `roomLayer`, `public/rooms/README.md` */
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

/** Спрайт: положите файл `public/rooms/<zone>/<upgradeId>.webp` — он подхватится без правок этого поля. */
function roomLayer(
  zoneId: ActiveZone,
  layer: Pick<FurnitureLayer, "upgradeId" | "emoji" | "label" | "x" | "y" | "size"> &
    Partial<Pick<FurnitureLayer, "imageSrc">>,
): FurnitureLayer {
  return {
    ...layer,
    imageSrc: layer.imageSrc ?? `/rooms/${zoneId}/${layer.upgradeId}.webp`,
  };
}

/**
 * upgradeId совпадают с progressionData.ts (UPGRADES).
 */
export const ROOM_VISUALS: RoomVisual[] = [
  {
    zoneId: "hall",
    bgColor: "#FFF8F0",
    bgEmoji: "🏠",
    bgImage: "/rooms/hall-bg.webp",
    layers: [
      roomLayer("hall", { upgradeId: "hall_rug", emoji: "🟫", label: "Ковёр", x: 52.83, y: 66.55, size: 119 }),
      roomLayer("hall", { upgradeId: "chair_fix", emoji: "🪑", label: "Стул", x: 43.4, y: 52.09, size: 30 }),
      roomLayer("hall", { upgradeId: "table_fix", emoji: "🍽️", label: "Стол", x: 35.55, y: 49.35, size: 63 }),
      roomLayer("hall", { upgradeId: "hall_window", emoji: "🎀", label: "Шторы", x: 67.55, y: 40.35, size: 70 }),
      roomLayer("hall", { upgradeId: "hall_light", emoji: "🕯️", label: "Свет", x: 77.34, y: 53.09, size: 26 }),
      roomLayer("hall", { upgradeId: "hall_picture", emoji: "🖼️", label: "Картина", x: 30.72, y: 38.35, size: 23 }),
      roomLayer("hall", { upgradeId: "hall_vase", emoji: "🏺", label: "Ваза", x: 37.65, y: 41.8, size: 25 }),
      roomLayer("hall", { upgradeId: "hall_clock", emoji: "🕰️", label: "Часы", x: 54.51, y: 27.07, size: 21 }),
    ],
  },
  {
    zoneId: "kitchen",
    bgColor: "#F0FFF4",
    bgEmoji: "🍳",
    bgImage: "/rooms/kitchen-bg.webp",
    layers: [
      /* Порядок: раньше в массиве = ниже по z. Слои перечислены в обратном порядке относительно предыдущей раскладки. */
      roomLayer("kitchen", { upgradeId: "kitchen_corner", emoji: "🛋️", label: "Кухонный уголок", x: 49.24, y: 41.55, size: 88 }),
      roomLayer("kitchen", { upgradeId: "kitchen_table", emoji: "🍽️", label: "Кухонный стол", x: 44.5, y: 67.45, size: 76 }),
      roomLayer("kitchen", { upgradeId: "kitchen_stove", emoji: "🔥", label: "Плита", x: 59.28, y: 43.45, size: 34 }),
      roomLayer("kitchen", { upgradeId: "kitchen_sink", emoji: "🚰", label: "Раковина", x: 66.26, y: 51, size: 66 }),
      roomLayer("kitchen", { upgradeId: "kitchen_fridge", emoji: "🧊", label: "Холодильник", x: 75.31, y: 51.27, size: 45 }),
      roomLayer("kitchen", { upgradeId: "kitchen_curtains", emoji: "🪟", label: "Шторы", x: 27.23, y: 38.36, size: 57 }),
      roomLayer("kitchen", { upgradeId: "kitchen_shelves", emoji: "🧂", label: "Полки", x: 41.31, y: 23.36, size: 32 }),
      roomLayer("kitchen", { upgradeId: "kitchen_cabinet", emoji: "🗄️", label: "Кухонный шкаф", x: 15.36, y: 55, size: 59 }),
    ],
  },
  {
    zoneId: "bedroom",
    bgColor: "#FAF5FF",
    bgEmoji: "🛏️",
    bgImage: "/rooms/bedroom-bg.webp",
    layers: [
      /* z: первый в массиве — самый дальний слой: шкаф → ковёр → зеркало → … → шторы */
      roomLayer("bedroom", {
        upgradeId: "bedroom_wardrobe",
        emoji: "🚪",
        label: "Шкаф",
        x: 53.83,
        y: 34.91,
        size: 49,
        imageSrc: "/rooms/bedroom/bedroom_wardrobe.webp",
      }),
      roomLayer("bedroom", {
        upgradeId: "bedroom_rug",
        emoji: "🟪",
        label: "Ковёр",
        x: 47.17,
        y: 78.45,
        size: 133,
        imageSrc: "/rooms/bedroom/bedroom_rug.webp",
      }),
      roomLayer("bedroom", {
        upgradeId: "bedroom_mirror",
        emoji: "🪞",
        label: "Зеркало",
        x: 63.07,
        y: 45.18,
        size: 32,
        imageSrc: "/rooms/bedroom/bedroom_mirror.webp",
      }),
      roomLayer("bedroom", {
        upgradeId: "bedroom_painting",
        emoji: "🖼️",
        label: "Картина",
        x: 77.19,
        y: 37,
        size: 28,
        imageSrc: "/rooms/bedroom/bedroom_painting.webp",
      }),
      roomLayer("bedroom", {
        upgradeId: "bedroom_bed",
        emoji: "🛏️",
        label: "Кровать",
        x: 69.22,
        y: 58.91,
        size: 94,
        imageSrc: "/rooms/bedroom/bedroom_bed.webp",
      }),
      roomLayer("bedroom", {
        upgradeId: "bedroom_nightstand",
        emoji: "🗄️",
        label: "Тумбочка",
        x: 83.99,
        y: 65.27,
        size: 26,
        imageSrc: "/rooms/bedroom/bedroom_nightstand.webp",
      }),
      roomLayer("bedroom", {
        upgradeId: "bedroom_lamp",
        emoji: "💡",
        label: "Лампа",
        x: 83.92,
        y: 56.45,
        size: 15,
        imageSrc: "/rooms/bedroom/bedroom_lamp.webp",
      }),
      roomLayer("bedroom", {
        upgradeId: "bedroom_curtains",
        emoji: "🎀",
        label: "Шторы",
        x: 30.94,
        y: 39.91,
        size: 63,
        imageSrc: "/rooms/bedroom/bedroom_curtains.webp",
      }),
    ],
  },
  {
    zoneId: "bathroom",
    bgColor: "#EFF6FF",
    bgEmoji: "🛁",
    bgImage: "/rooms/bathroom-bg.webp",
    layers: [
      /* z: свет → … → коврик (первый в массиве — самый дальний; список относительно прошлой версии развёрнут) */
      roomLayer("bathroom", {
        upgradeId: "bathroom_light",
        emoji: "💡",
        label: "Свет",
        x: 69.3,
        y: 28.36,
        size: 24,
        imageSrc: "/rooms/bathroom/bathroom_light.webp",
      }),
      roomLayer("bathroom", {
        upgradeId: "bathroom_mirror",
        emoji: "🪞",
        label: "Зеркало",
        x: 69.86,
        y: 36.36,
        size: 20,
        imageSrc: "/rooms/bathroom/bathroom_mirror.webp",
      }),
      roomLayer("bathroom", {
        upgradeId: "bathroom_sink",
        emoji: "🚰",
        label: "Раковина",
        x: 68.56,
        y: 51.27,
        size: 32,
        imageSrc: "/rooms/bathroom/bathroom_sink.webp",
      }),
      roomLayer("bathroom", {
        upgradeId: "bathroom_toilet",
        emoji: "🚽",
        label: "Туалет",
        x: 76.37,
        y: 56.73,
        size: 33,
        imageSrc: "/rooms/bathroom/bathroom_toilet.webp",
      }),
      roomLayer("bathroom", {
        upgradeId: "bathroom_rack",
        emoji: "🧴",
        label: "Полка",
        x: 83.3,
        y: 63.27,
        size: 30,
        imageSrc: "/rooms/bathroom/bathroom_rack.webp",
      }),
      roomLayer("bathroom", {
        upgradeId: "bathroom_bath",
        emoji: "🛁",
        label: "Ванна",
        x: 53.63,
        y: 41.09,
        size: 67,
        imageSrc: "/rooms/bathroom/bathroom_bath.webp",
      }),
      roomLayer("bathroom", {
        upgradeId: "bathroom_plants",
        emoji: "🪴",
        label: "Растения",
        x: 40.98,
        y: 49.09,
        size: 28,
        imageSrc: "/rooms/bathroom/bathroom_plants.webp",
      }),
      roomLayer("bathroom", {
        upgradeId: "bathroom_curtain",
        emoji: "🚿",
        label: "Занавески",
        x: 29.77,
        y: 40.18,
        size: 46,
        imageSrc: "/rooms/bathroom/bathroom_curtain.webp",
      }),
      roomLayer("bathroom", {
        upgradeId: "bathroom_laundry_basket",
        emoji: "🧺",
        label: "Корзина для белья",
        x: 24.37,
        y: 63.09,
        size: 24,
        imageSrc: "/rooms/bathroom/bathroom_laundry_basket.webp",
      }),
      roomLayer("bathroom", {
        upgradeId: "bathroom_washer",
        emoji: "🫧",
        label: "Стиральная машина",
        x: 17.03,
        y: 66,
        size: 37,
        imageSrc: "/rooms/bathroom/bathroom_washer.webp",
      }),
      roomLayer("bathroom", {
        upgradeId: "bathroom_mat",
        emoji: "⬜",
        label: "Коврик",
        x: 50.41,
        y: 74.18,
        size: 81,
        imageSrc: "/rooms/bathroom/bathroom_mat.webp",
      }),
    ],
  },
  {
    zoneId: "terrace",
    bgColor: "#F0FFF8",
    bgEmoji: "🌿",
    bgImage: "/rooms/terrace-bg.webp",
    layers: [
      /* z: раньше в массиве = ниже. Кушетка → кормушка → столик → шезлонг → гриль → зонт → растения → стулья → стол */
      roomLayer("terrace", {
        upgradeId: "terrace_chaise",
        emoji: "🛋️",
        label: "Кушетка",
        x: 48.74,
        y: 43.64,
        size: 81,
        imageSrc: "/rooms/terrace/terrace_chaise.webp",
      }),
      roomLayer("terrace", {
        upgradeId: "terrace_feeder",
        emoji: "🐦",
        label: "Кормушка",
        x: 83.4,
        y: 50.18,
        size: 25,
        imageSrc: "/rooms/terrace/terrace_feeder.webp",
      }),
      roomLayer("terrace", {
        upgradeId: "terrace_side_table",
        emoji: "🫖",
        label: "Столик",
        x: 36.32,
        y: 52.18,
        size: 22,
        imageSrc: "/rooms/terrace/terrace_side_table.webp",
      }),
      roomLayer("terrace", {
        upgradeId: "terrace_sunlounger",
        emoji: "🏖️",
        label: "Шезлонг",
        x: 73.4,
        y: 60.91,
        size: 56,
        imageSrc: "/rooms/terrace/terrace_sunlounger.webp",
      }),
      roomLayer("terrace", {
        upgradeId: "terrace_bbq",
        emoji: "🔥",
        label: "Барбекю гриль",
        x: 28,
        y: 56,
        size: 26,
        imageSrc: "/rooms/terrace/terrace_bbq.webp",
      }),
      roomLayer("terrace", {
        upgradeId: "terrace_umbrella",
        emoji: "☂️",
        label: "Зонт",
        x: 61.82,
        y: 53.63,
        size: 66,
        imageSrc: "/rooms/terrace/terrace_umbrella.webp",
      }),
      roomLayer("terrace", {
        upgradeId: "terrace_plants",
        emoji: "🌺",
        label: "Растения",
        x: 20.42,
        y: 65.82,
        size: 41,
        imageSrc: "/rooms/terrace/terrace_plants.webp",
      }),
      roomLayer("terrace", {
        upgradeId: "terrace_chairs",
        emoji: "🪑",
        label: "Стулья",
        x: 53.63,
        y: 65.27,
        size: 50,
        imageSrc: "/rooms/terrace/terrace_chairs.webp",
      }),
      roomLayer("terrace", {
        upgradeId: "terrace_table",
        emoji: "🍽️",
        label: "Стол",
        x: 50.65,
        y: 75.09,
        size: 72,
        imageSrc: "/rooms/terrace/terrace_table.webp",
      }),
    ],
  },
  {
    zoneId: "office",
    bgColor: "#F8FAFC",
    bgEmoji: "📚",
    bgImage: "/rooms/office-bg.webp",
    layers: [
      roomLayer("office", { upgradeId: "office_rug", emoji: "🟫", label: "Ковёр", x: 49.42, y: 67.64, size: 156 }),
      roomLayer("office", { upgradeId: "office_cabinet", emoji: "🗄️", label: "Шкаф", x: 80.31, y: 52.18, size: 46 }),
      roomLayer("office", { upgradeId: "office_painting", emoji: "🖼️", label: "Картина", x: 68.7, y: 32.64, size: 38 }),
      roomLayer("office", { upgradeId: "office_clock", emoji: "🕒", label: "Часы", x: 56.02, y: 22, size: 18 }),
      roomLayer("office", { upgradeId: "office_desk", emoji: "📋", label: "Стол", x: 42.84, y: 60.27, size: 64 }),
      roomLayer("office", { upgradeId: "office_computer", emoji: "💻", label: "Компьютер", x: 43.74, y: 51.82, size: 32 }),
      roomLayer("office", { upgradeId: "office_globe", emoji: "🌍", label: "Глобус", x: 50.77, y: 39.82, size: 30 }),
      roomLayer("office", { upgradeId: "office_task_chair", emoji: "💺", label: "Кресло офисное", x: 52.72, y: 65.18, size: 31 }),
      roomLayer("office", { upgradeId: "office_sofa", emoji: "🛋️", label: "Диван", x: 64.24, y: 49.91, size: 71 }),
      roomLayer("office", { upgradeId: "office_coffee_table", emoji: "☕", label: "Кофейный столик", x: 25.66, y: 63, size: 30 }),
      roomLayer("office", { upgradeId: "office_chair", emoji: "🪑", label: "Кресло обычное", x: 18.51, y: 68.18, size: 40 }),
    ],
  },
  {
    zoneId: "lounge",
    bgColor: "#1E1528",
    bgEmoji: "🍷",
    bgImage: "/rooms/lounge-bg.webp",
    layers: [
      // Сзади вперёд: порядок в массиве — порядок отрисовки.
      roomLayer("lounge", { upgradeId: "lounge_sign", emoji: "📜", label: "Вывеска", x: 74, y: 37, size: 44 }),
      roomLayer("lounge", { upgradeId: "lounge_bottles", emoji: "🍾", label: "Бутылки", x: 31, y: 44, size: 46 }),
      roomLayer("lounge", { upgradeId: "lounge_bar", emoji: "🥃", label: "Бар", x: 65, y: 52, size: 82 }),
      roomLayer("lounge", { upgradeId: "lounge_music", emoji: "🎵", label: "Музыка", x: 20, y: 57, size: 34 }),
      roomLayer("lounge", { upgradeId: "lounge_stools", emoji: "🪑", label: "Табуреты", x: 62, y: 63, size: 50 }),
      roomLayer("lounge", { upgradeId: "lounge_sofa", emoji: "🛋️", label: "Диван", x: 37, y: 66, size: 88 }),
      roomLayer("lounge", { upgradeId: "lounge_table", emoji: "☕", label: "Столик", x: 57, y: 74, size: 38 }),
      roomLayer("lounge", { upgradeId: "lounge_lights", emoji: "💡", label: "Свет", x: 50, y: 27, size: 52 }),
    ],
  },
  {
    zoneId: "secret",
    bgColor: "#F5F0FF",
    bgEmoji: "🔮",
    bgImage: "/rooms/secret-bg.webp",
    layers: [
      // Сзади вперёд: порядок в массиве — порядок отрисовки.
      roomLayer("secret", { upgradeId: "secret_tapestry", emoji: "🧵", label: "Гобелен", x: 44, y: 32, size: 32 }),
      roomLayer("secret", { upgradeId: "secret_map", emoji: "🗺️", label: "Карта", x: 72, y: 39, size: 48 }),
      roomLayer("secret", { upgradeId: "secret_clock", emoji: "🕰️", label: "Часы", x: 55, y: 43, size: 28 }),
      roomLayer("secret", { upgradeId: "secret_curios", emoji: "🧪", label: "Странное", x: 23, y: 55, size: 46 }),
      roomLayer("secret", { upgradeId: "secret_safe", emoji: "🗝️", label: "Сейф", x: 76, y: 57, size: 44 }),
      roomLayer("secret", { upgradeId: "secret_chest", emoji: "📦", label: "Сундук", x: 61, y: 70, size: 58 }),
      roomLayer("secret", { upgradeId: "secret_desk_lamp", emoji: "🔦", label: "Лампа", x: 64, y: 61, size: 22 }),
      roomLayer("secret", { upgradeId: "secret_documents", emoji: "📜", label: "Документы", x: 43, y: 73, size: 46 }),
    ],
  },
  {
    zoneId: "garden",
    bgColor: "#E8F5E9",
    bgEmoji: "🏡",
    bgImage: "/rooms/garden-bg.webp",
    layers: [
      // Сзади вперёд: порядок в массиве — порядок отрисовки.
      roomLayer("garden", { upgradeId: "garden_gate", emoji: "🚧", label: "Калитка", x: 74, y: 44, size: 38 }),
      roomLayer("garden", { upgradeId: "garden_trees", emoji: "🌳", label: "Деревья", x: 30, y: 47, size: 78 }),
      roomLayer("garden", { upgradeId: "garden_statue", emoji: "🗿", label: "Статуя", x: 43, y: 50, size: 28 }),
      roomLayer("garden", { upgradeId: "garden_fountain", emoji: "⛲", label: "Фонтан", x: 52, y: 58, size: 68 }),
      roomLayer("garden", { upgradeId: "garden_bench", emoji: "🪑", label: "Скамейка", x: 72, y: 59, size: 64 }),
      roomLayer("garden", { upgradeId: "garden_flowers", emoji: "🌸", label: "Цветы", x: 25, y: 65, size: 62 }),
      roomLayer("garden", { upgradeId: "garden_paths", emoji: "🛤️", label: "Дорожки", x: 47, y: 77, size: 54 }),
      roomLayer("garden", { upgradeId: "garden_pond", emoji: "💧", label: "Пруд", x: 68, y: 74, size: 64 }),
    ],
  },
];

export function getRoomVisual(zone: ActiveZone): RoomVisual | undefined {
  return ROOM_VISUALS.find((r) => r.zoneId === zone);
}
