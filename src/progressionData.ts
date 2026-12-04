import type { ActiveZone, LevelConfig, Upgrade, UpgradeZoneId } from "./types";
import { progressZoneId } from "./types";
import { BOX_BONUS_LOOT_COINS } from "./gameBalance";
import { getRoomVisual } from "./story/roomData";
import { LEVELS_PER_ZONE, ZONES, tableXpForLevel, zoneUnlockLevel } from "./progressionTable";

/**
 * Зоны на хабе «Дом»: id экрана, отображение, уровень открытия (совпадает с `unlockedZones` через
 * progressZoneId). Порядок — строки таблицы прогрессии 1–9, уровень открытия берётся оттуда же:
 * по 4 уровня на зону (было 8–10, и девять комнат растягивались на 70 уровней вместо 36).
 */
export const HUB_ZONES: {
  id: ActiveZone;
  emoji: string;
  displayName: string;
  unlockLevel: number;
}[] = [
  { id: "hall", emoji: "🏠", displayName: "Основной зал", unlockLevel: zoneUnlockLevel(1) },
  { id: "kitchen", emoji: "🍳", displayName: "Кухня", unlockLevel: zoneUnlockLevel(2) },
  { id: "bedroom", emoji: "🛏️", displayName: "Спальня", unlockLevel: zoneUnlockLevel(3) },
  { id: "bathroom", emoji: "🛁", displayName: "Ванная", unlockLevel: zoneUnlockLevel(4) },
  { id: "terrace", emoji: "🌿", displayName: "Терраса", unlockLevel: zoneUnlockLevel(5) },
  { id: "office", emoji: "📚", displayName: "Кабинет", unlockLevel: zoneUnlockLevel(6) },
  { id: "lounge", emoji: "🍷", displayName: "Бар / лаунж", unlockLevel: zoneUnlockLevel(7) },
  { id: "secret", emoji: "🔮", displayName: "Тайная комната", unlockLevel: zoneUnlockLevel(8) },
  { id: "garden", emoji: "🏡", displayName: "Сад", unlockLevel: zoneUnlockLevel(9) },
];

function v(
  id: string,
  name: string,
  zone: Exclude<UpgradeZoneId, "meta">,
  cost: number,
  requiredLevel: number,
  description: string
): Upgrade {
  return {
    id,
    name,
    zone,
    cost,
    requiredLevel,
    effectType: "visual",
    effectValue: 0,
    description,
  };
}

/** Уровень → какие зоны прогрессии он открывает. Выводится из `HUB_ZONES`, второго списка нет. */
const UNLOCKS_BY_LEVEL: Partial<Record<number, string[]>> = (() => {
  const m: Partial<Record<number, string[]>> = {};
  for (const z of HUB_ZONES) (m[z.unlockLevel] ??= []).push(progressZoneId(z.id));
  return m;
})();

/** Все зоны, которые должны быть открыты при данном уровне (миграция старых сейвов и консистентность). */
export function mergeUnlockedZonesForLevel(level: number, existing: string[]): string[] {
  const set = new Set(existing);
  for (let l = 1; l <= level; l++) {
    const add = UNLOCKS_BY_LEVEL[l];
    if (add) add.forEach((z) => set.add(z));
  }
  return Array.from(set);
}

/**
 * Уровни игрока — по таблице прогрессии: 4 на зону, 100 на всю историю. Опыт до следующего
 * уровня = заказы зоны / 4 × опыт за заказ (`tableXpForLevel`). Уровни после девятой зоны ждут
 * зоны второго акта (этап 2 плана).
 */
export const LEVELS: LevelConfig[] = Array.from({ length: LEVELS_PER_ZONE * ZONES }, (_, i) => {
  const level = i + 1;
  const xpRequired = tableXpForLevel(level);
  const unlocks = UNLOCKS_BY_LEVEL[level] ?? [];

  let newFeatures: string[] = [];
  if (level === 1) newFeatures = ["basic_orders"];

  return {
    level,
    xpRequired,
    unlocks,
    newFeatures,
    availableUpgrades: [] as string[],
  };
});

/** Апгрейды комнат — только визуал на сцене; геймплейные бонусы — в `meta` внизу списка. */
const ROOM_UPGRADES: Upgrade[] = [
  // Hall 1–5
  v("chair_fix", "Стул", "hall", 50, 1, "Уютное место у стола"),
  v("table_fix", "Стол", "hall", 90, 3, "Как в прежние времена"),
  v("hall_window", "Шторы", "hall", 110, 3, "Уютный свет через ткань"),
  v("hall_light", "Свет", "hall", 70, 2, "Тёплый свет в зале"),
  v("hall_picture", "Картина", "hall", 80, 2, "Воспоминание на стене"),
  v("hall_rug", "Ковёр", "hall", 140, 4, "Мягко под ногами"),
  v("hall_vase", "Цветы в вазе", "hall", 120, 3, "Живое пятно цвета"),
  v("hall_clock", "Часы", "hall", 160, 4, "Тикают, как раньше"),

  // Kitchen 5–10
  v("kitchen_stove", "Плита", "kitchen", 140, 6, "Можно греть и готовить"),
  v("kitchen_shelves", "Полки", "kitchen", 90, 5, "Специи и суши"),
  v("kitchen_fridge", "Холодильник", "kitchen", 180, 7, "Продукты не испортятся"),
  v("kitchen_table", "Кухонный стол", "kitchen", 80, 5, "За столом — и завтрак, и разговоры"),
  v("kitchen_curtains", "Шторы", "kitchen", 150, 7, "Меньше солнца в глаза"),
  v("kitchen_sink", "Раковина", "kitchen", 210, 9, "Мытьё сразу у мойки — удобно"),
  v("kitchen_corner", "Кухонный уголок", "kitchen", 170, 7, "Уютный угол для чая и хлеба"),
  v("kitchen_cabinet", "Кухонный шкаф", "kitchen", 190, 8, "Всё с кухни спрячется за дверцами"),

  // Bedroom (7+)
  v("bedroom_bed", "Кровать", "bedroom", 270, 13, "Наконец-то выспаться"),
  v("bedroom_wardrobe", "Шкаф", "bedroom", 240, 12, "Одежда прячется красиво"),
  v("bedroom_lamp", "Лампа", "bedroom", 200, 10, "Тёплый свет у кровати"),
  v("bedroom_mirror", "Зеркало", "bedroom", 230, 11, "Отражение комнаты"),
  v("bedroom_rug", "Ковёр у кровати", "bedroom", 180, 10, "Мягко встать с утра"),
  v("bedroom_nightstand", "Тумбочка", "bedroom", 170, 9, "Книга и стакан воды"),
  v("bedroom_curtains", "Шторы", "bedroom", 220, 11, "Ночью темно и спокойно"),
  v("bedroom_painting", "Картина", "bedroom", 260, 12, "Характер спальни"),

  // Bathroom (8+)
  v("bathroom_bath", "Ванна", "bathroom", 350, 17, "Долгие ванны возвращаются"),
  v("bathroom_sink", "Раковина", "bathroom", 230, 16, "Чистота и порядок"),
  v("bathroom_toilet", "Туалет", "bathroom", 160, 14, "Удобство без походов в коридор"),
  v("bathroom_mirror", "Зеркало", "bathroom", 190, 15, "Утренний ритуал"),
  v("bathroom_rack", "Полка для банных", "bathroom", 210, 15, "Всё под рукой"),
  v("bathroom_mat", "Коврик", "bathroom", 130, 13, "Не скользит"),
  v("bathroom_washer", "Стиральная машина", "bathroom", 290, 16, "Стирать можно не выходя из комнаты"),
  v("bathroom_curtain", "Занавески", "bathroom", 180, 14, "Вода не брызгает наружу"),
  v("bathroom_plants", "Растения", "bathroom", 240, 16, "Зелень и влажность"),
  v("bathroom_laundry_basket", "Корзина для белья", "bathroom", 140, 14, "Грязное — отдельно, чистое — отдельно"),
  v("bathroom_light", "Подсветка", "bathroom", 220, 15, "Спокойный свет"),

  // Terrace 10–15
  v("terrace_umbrella", "Зонт", "terrace", 380, 19, "Тень в жаркий день"),
  v("terrace_plants", "Растения", "terrace", 280, 18, "Горшки и зелень"),
  v("terrace_chairs", "Стулья", "terrace", 340, 19, "Места для компании"),
  v("terrace_table", "Стол", "terrace", 410, 20, "Завтраки и вечера на свежем воздухе"),
  v("terrace_side_table", "Столик", "terrace", 230, 17, "Чай, книга, закат"),
  v("terrace_feeder", "Кормушка", "terrace", 240, 18, "Птицы заглянут"),
  v("terrace_bbq", "Барбекю гриль", "terrace", 450, 21, "Запах лета у дома"),
  v("terrace_chaise", "Кушетка", "terrace", 390, 20, "Удобно вытянуть ноги"),
  v("terrace_sunlounger", "Шезлонг", "terrace", 370, 19, "Солнце по расписанию"),

  // Office 12+
  v("office_rug", "Ковёр", "office", 270, 22, "Мягко у рабочего угла"),
  v("office_desk", "Стол", "office", 380, 24, "Рабочее место"),
  v("office_task_chair", "Кресло офисное", "office", 370, 24, "Сиденье на весь день"),
  v("office_computer", "Компьютер", "office", 480, 25, "Связь с миром на столе"),
  v("office_sofa", "Диван", "office", 420, 24, "Можно выдохнуть между делами"),
  v("office_coffee_table", "Кофейный столик", "office", 330, 23, "Чай и договоры в зоне отдыха"),
  v("office_chair", "Кресло обычное", "office", 350, 23, "Удобно присесть гостю"),
  v("office_globe", "Глобус", "office", 280, 22, "Планета на ладони"),
  v("office_cabinet", "Шкаф", "office", 340, 23, "Документы и книги под замком"),
  v("office_painting", "Картина", "office", 290, 22, "Характер кабинета на стене"),
  v("office_clock", "Настенные часы", "office", 260, 21, "Время под контролем"),

  // Lounge 14+
  v("lounge_bar", "Барная стойка", "lounge", 710, 28, "Центр вечера"),
  v("lounge_bottles", "Бутылки", "lounge", 510, 27, "Блестят на полке"),
  v("lounge_music", "Музыка", "lounge", 570, 27, "Колонки и настроение"),
  v("lounge_sofa", "Диван", "lounge", 800, 29, "Тонуть в подушках"),
  v("lounge_lights", "Подсветка бара", "lounge", 480, 26, "Мягкий контур"),
  v("lounge_stools", "Табуреты", "lounge", 420, 26, "У стойки хватает места"),
  v("lounge_sign", "Вывеска", "lounge", 380, 25, "Имя места на стене"),
  v("lounge_table", "Журнальный столик", "lounge", 610, 28, "Закуски и напитки"),

  // Secret 15–20
  v("secret_safe", "Сейф", "secret_room", 630, 31, "Того, что внутри, не видно"),
  v("secret_documents", "Документы", "secret_room", 480, 29, "Пожелтевшие страницы"),
  v("secret_map", "Карта", "secret_room", 560, 30, "Отметки и загадки"),
  v("secret_clock", "Старые часы", "secret_room", 570, 31, "Пыль на циферблате"),
  v("secret_curios", "Странные предметы", "secret_room", 700, 32, "Никто не объяснял"),
  v("secret_desk_lamp", "Лампа", "secret_room", 520, 30, "Свет в углу"),
  v("secret_chest", "Закрытый сундук", "secret_room", 950, 33, "Что там внутри?"),
  v("secret_tapestry", "Гобелен", "secret_room", 760, 32, "Сюжет из прошлого"),

  // Garden 18+
  v("garden_trees", "Деревья", "garden", 640, 35, "Тень и шелест"),
  v("garden_paths", "Дорожки", "garden", 550, 34, "Куда ни шаг — ровно"),
  v("garden_fountain", "Фонтан", "garden", 970, 35, "Вода и тишина"),
  v("garden_bench", "Скамейка", "garden", 450, 33, "Посидеть в тени"),
  v("garden_flowers", "Клумбы", "garden", 510, 34, "Цветёт по сезону"),
  v("garden_gate", "Калитка", "garden", 830, 35, "Вход в сад"),
  v("garden_statue", "Статуя", "garden", 1040, 36, "Хранитель аллеи"),
  v("garden_pond", "Пруд", "garden", 870, 35, "Отражение неба"),
];

function meta(
  id: string,
  name: string,
  cost: number,
  requiredLevel: number,
  effectType: Exclude<Upgrade["effectType"], "visual">,
  effectValue: number,
  description: string
): Upgrade {
  return { id, name, zone: "meta", cost, requiredLevel, effectType, effectValue, description };
}

const META_UPGRADES: Upgrade[] = [
  {
    id: "meta_gen_plus_charge_i",
    name: "Макс. энергия +10 (I)",
    zone: "meta",
    cost: 120,
    requiredLevel: 1,
    effectType: "energy_max",
    effectValue: 10,
    description:
      "Потолок энергии выше на 10: можно дольше играть без перерыва.",
  },
  {
    id: "meta_gen_plus_charge_ii",
    name: "Макс. энергия +15 (II)",
    zone: "meta",
    cost: 280,
    requiredLevel: 7,
    effectType: "energy_max",
    effectValue: 15,
    description: "Ещё +15 к максимуму энергии (складывается с первым уровнем).",
  },
  {
    id: "meta_gen_plus_charge_iii",
    name: "Макс. энергия +15 (III)",
    zone: "meta",
    cost: 560,
    requiredLevel: 12,
    effectType: "energy_max",
    effectValue: 15,
    description: "Ещё +15 к максимуму энергии.",
  },
  {
    id: "meta_dirty_drop_bonus_i",
    name: "Ящики: находки (I)",
    zone: "meta",
    cost: 150,
    requiredLevel: 1,
    effectType: "box_loot_chance",
    effectValue: 0.12,
    description: `Шанс 12%, что в открытом ящике найдётся ещё ${BOX_BONUS_LOOT_COINS} монет.`,
  },
  {
    id: "meta_dirty_drop_bonus_ii",
    name: "Ящики: находки (II)",
    zone: "meta",
    cost: 340,
    requiredLevel: 4,
    effectType: "box_loot_chance",
    effectValue: 0.13,
    description: "Ещё +13% к шансу найти монеты в ящике.",
  },
  {
    id: "meta_dirty_drop_bonus_iii",
    name: "Ящики: находки (III)",
    zone: "meta",
    cost: 680,
    requiredLevel: 6,
    effectType: "box_loot_chance",
    effectValue: 0.15,
    description: "Финальный бонус: ещё +15% к шансу находки.",
  },
  {
    id: "meta_free_spawn_i",
    name: "Генераторы: бесплатный спавн (I)",
    zone: "meta",
    cost: 180,
    requiredLevel: 1,
    effectType: "free_spawn_chance",
    effectValue: 0.08,
    description: "Шанс 8%, что генератор выдаст предмет и не потратит энергию.",
  },
  {
    id: "meta_free_spawn_ii",
    name: "Генераторы: бесплатный спавн (II)",
    zone: "meta",
    cost: 360,
    requiredLevel: 4,
    effectType: "free_spawn_chance",
    effectValue: 0.1,
    description: "Ещё +10% к бесплатному спавну.",
  },
  {
    id: "meta_free_spawn_iii",
    name: "Генераторы: бесплатный спавн (III)",
    zone: "meta",
    cost: 760,
    requiredLevel: 6,
    effectType: "free_spawn_chance",
    effectValue: 0.12,
    description: "Финальный бонус: ещё +12% к бесплатному спавну.",
  },
  {
    id: "meta_income_i",
    name: "Доход с заказов +10% (I)",
    zone: "meta",
    cost: 220,
    requiredLevel: 2,
    effectType: "income_bonus",
    effectValue: 0.1,
    description: "Каждый выполненный заказ приносит на 10% больше монет.",
  },
  {
    id: "meta_income_ii",
    name: "Доход с заказов +15% (II)",
    zone: "meta",
    cost: 480,
    requiredLevel: 5,
    effectType: "income_bonus",
    effectValue: 0.15,
    description: "Ещё +15% к монетам за заказ (складывается).",
  },
  {
    id: "meta_income_iii",
    name: "Доход с заказов +20% (III)",
    zone: "meta",
    cost: 900,
    requiredLevel: 7,
    effectType: "income_bonus",
    effectValue: 0.2,
    description: "Ещё +20% к монетам за заказ.",
  },
  {
    id: "meta_lucky_tip_i",
    name: "Щедрые гости (I)",
    zone: "meta",
    cost: 300,
    requiredLevel: 3,
    effectType: "bonus_chance",
    effectValue: 0.1,
    description: "Шанс 10%, что гость оставит чаевые и удвоит монеты за заказ.",
  },
  {
    id: "meta_lucky_tip_ii",
    name: "Щедрые гости (II)",
    zone: "meta",
    cost: 640,
    requiredLevel: 6,
    effectType: "bonus_chance",
    effectValue: 0.12,
    description: "Ещё +12% к шансу удвоить монеты за заказ.",
  },
  // Поздние ступени: каждая линия улучшений тянется до последней комнаты кафе, чтобы монетам
  // было куда уходить во второй половине. Цены — 0,6 от прежних: бот карьеры по дням показал,
  // что при старых к финалу кафе шесть ступеней на 23 тыс. оставались не по карману; теперь
  // магазин выкупается вместе с последней мебелью.
  meta("meta_gen_plus_charge_iv", "Макс. энергия +5 (IV)", 900, 16, "energy_max", 5, "Ещё +5 к максимуму энергии."),
  meta("meta_gen_plus_charge_v", "Макс. энергия +10 (V)", 1550, 22, "energy_max", 10, "Ещё +10 к максимуму энергии."),
  meta("meta_gen_plus_charge_vi", "Макс. энергия +10 (VI)", 2300, 28, "energy_max", 10, "Ещё +10 к максимуму энергии."),
  meta("meta_dirty_drop_bonus_iv", "Ящики: находки (IV)", 800, 14, "box_loot_chance", 0.05, "Ещё +5% к шансу находки в ящике."),
  meta("meta_dirty_drop_bonus_v", "Ящики: находки (V)", 1450, 20, "box_loot_chance", 0.05, "Ещё +5% к шансу находки в ящике."),
  meta("meta_dirty_drop_bonus_vi", "Ящики: находки (VI)", 2100, 26, "box_loot_chance", 0.05, "Ещё +5% к шансу находки в ящике."),
  meta("meta_free_spawn_iv", "Бесплатный спавн (IV)", 850, 15, "free_spawn_chance", 0.04, "Ещё +4% к шансу, что предмет появится без траты энергии."),
  meta("meta_free_spawn_v", "Бесплатный спавн (V)", 1500, 21, "free_spawn_chance", 0.04, "Ещё +4% к шансу бесплатного спавна."),
  meta("meta_free_spawn_vi", "Бесплатный спавн (VI)", 2150, 27, "free_spawn_chance", 0.04, "Ещё +4% к шансу бесплатного спавна."),
  meta("meta_income_iv", "Доход с заказов +15% (IV)", 1200, 18, "income_bonus", 0.15, "Ещё +15% к монетам за заказ."),
  meta("meta_income_v", "Доход с заказов +20% (V)", 1900, 24, "income_bonus", 0.2, "Ещё +20% к монетам за заказ."),
  meta("meta_income_vi", "Доход с заказов +25% (VI)", 2750, 30, "income_bonus", 0.25, "Ещё +25% к монетам за заказ."),
  meta("meta_lucky_tip_iii", "Щедрые гости (III)", 650, 11, "bonus_chance", 0.04, "Ещё +4% к шансу удвоить монеты за заказ."),
  meta("meta_lucky_tip_iv", "Щедрые гости (IV)", 1150, 17, "bonus_chance", 0.04, "Ещё +4% к шансу удвоить монеты за заказ."),
  meta("meta_lucky_tip_v", "Щедрые гости (V)", 1750, 23, "bonus_chance", 0.04, "Ещё +4% к шансу удвоить монеты за заказ."),
  meta("meta_lucky_tip_vi", "Щедрые гости (VI)", 2500, 29, "bonus_chance", 0.04, "Ещё +4% к шансу удвоить монеты за заказ."),
];

export const UPGRADES: Upgrade[] = [...ROOM_UPGRADES, ...META_UPGRADES];

/** Старые id апгрейдов → актуальные (миграция сохранений). */
const LEGACY_UPGRADE_ID_MAP: Record<string, string> = {
  kitchen_bar_stool: "kitchen_table",
  kitchen_hood: "kitchen_sink",
  bathroom_towels: "bathroom_toilet",
  terrace_furniture: "terrace_table",
  office_books: "office_cabinet",
  office_shelf: "office_cabinet",
  office_lamp: "office_coffee_table",
  office_art: "office_painting",
  meta_gen_plus_charge: "meta_gen_plus_charge_i",
  meta_dirty_drop_bonus: "meta_dirty_drop_bonus_i",
  meta_free_spawn: "meta_free_spawn_i",
};

const REMOVED_UPGRADE_IDS = new Set<string>([
  "kitchen_dishes",
  "terrace_railings",
  "terrace_lantern",
  "terrace_floor",
  "terrace_garlands",
]);

export function migrateLegacyUpgradeIds(purchased: string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const id of purchased) {
    if (REMOVED_UPGRADE_IDS.has(id)) continue;
    const mapped = LEGACY_UPGRADE_ID_MAP[id] ?? id;
    if (REMOVED_UPGRADE_IDS.has(mapped)) continue;
    if (!seen.has(mapped)) {
      seen.add(mapped);
      out.push(mapped);
    }
  }
  return out;
}

export const META_COIN_UPGRADES: string[] = META_UPGRADES.map((u) => u.id);

/** Куплено предметов интерьера комнаты / всего по сцене (слои) или по списку апгрейдов зоны. */
export function roomFurnitureProgress(
  zoneId: ActiveZone,
  purchasedUpgradeIds: string[]
): { bought: number; total: number } {
  const visual = getRoomVisual(zoneId);
  const layers = visual?.layers ?? [];
  if (layers.length > 0) {
    const bought = layers.filter((l) => purchasedUpgradeIds.includes(l.upgradeId)).length;
    return { bought, total: layers.length };
  }
  const pid = progressZoneId(zoneId);
  const list = UPGRADES.filter((u) => u.zone === pid);
  const bought = list.filter((u) => purchasedUpgradeIds.includes(u.id)).length;
  return { bought, total: list.length };
}

/**
 * Доля купленной мебели по всем комнатам (0…1). По ней хаб смешивает фасад
 * из запущенного в отреставрированный, а при 1 показывается финал.
 */
export function cafeRestoration(purchasedUpgradeIds: string[]): number {
  let bought = 0;
  let total = 0;
  for (const z of HUB_ZONES) {
    const p = roomFurnitureProgress(z.id, purchasedUpgradeIds);
    bought += p.bought;
    total += p.total;
  }
  return total > 0 ? bought / total : 0;
}
