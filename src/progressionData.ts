import type { ActiveZone, LevelConfig, Upgrade, UpgradeZoneId } from "./types";
import { progressZoneId } from "./types";
import { BOX_BONUS_LOOT_COINS } from "./gameBalance";
import { getRoomVisual } from "./story/roomData";
import { ZONE_PACKS } from "./content/zones";
import { LEVELS_PER_ZONE, ZONES, ZONE_LIST, tableXpForLevel, zoneUnlockLevel } from "./progressionTable";

/**
 * Зоны на хабе «Дом»: id экрана, отображение, уровень открытия (совпадает с `unlockedZones` через
 * progressZoneId). Берутся из пакетов зон по порядку строк таблицы прогрессии, уровень открытия —
 * из той же строки: по 4 уровня на зону.
 */
export const HUB_ZONES: {
  id: ActiveZone;
  emoji: string;
  displayName: string;
  unlockLevel: number;
  /** Акт истории из таблицы: 1 — кафе, 2 — улица, 3 — гавань. */
  act: 1 | 2 | 3;
}[] = ZONE_PACKS.map((p) => ({
  id: p.id,
  emoji: p.emoji,
  displayName: p.name,
  unlockLevel: zoneUnlockLevel(p.row),
  act: ZONE_LIST[p.row - 1]?.act ?? 3,
}));

/** Подписи актов на хабе. */
export const ACT_TITLES: Record<1 | 2 | 3, string> = { 1: "Кафе", 2: "Улица", 3: "Гавань" };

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

/** Апгрейды комнат — только визуал на сцене; геймплейные бонусы — в `meta` внизу списка. Мебель — из пакетов зон. */
const ROOM_UPGRADES: Upgrade[] = ZONE_PACKS.flatMap((p) =>
  p.furniture.map((f) => v(f.id, f.name, progressZoneId(p.id), f.cost, f.requiredLevel, f.description)),
);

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
 * Доля купленной мебели по комнатам кафе — первому акту (0…1). По ней хаб смешивает фасад
 * из запущенного в отреставрированный, а при 1 показывается финал акта «Кафе снова открыто!».
 * Зоны улицы и гавани в неё не входят: иначе с каждой новой зоной финал кафе отъезжал бы дальше.
 */
export function cafeRestoration(purchasedUpgradeIds: string[]): number {
  let bought = 0;
  let total = 0;
  for (const z of HUB_ZONES.filter((h) => h.act === 1)) {
    const p = roomFurnitureProgress(z.id, purchasedUpgradeIds);
    bought += p.bought;
    total += p.total;
  }
  return total > 0 ? bought / total : 0;
}
