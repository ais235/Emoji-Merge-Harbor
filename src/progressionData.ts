import type { ActiveZone, LevelConfig, Upgrade, UpgradeZoneId } from "./types";
import { progressZoneId } from "./types";
import { META_UPGRADES } from "./metaUpgrades";
import { getRoomVisual } from "./story/roomData";
import { ZONE_PACKS } from "./content/zones";
import { LEVELS_PER_ZONE, ZONES, ZONE_LIST, tableXpForLevel, zoneUnlockLevel } from "./progressionTable";

import { t } from "./i18n";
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
export const ACT_TITLES: Record<1 | 2 | 3, string> = { 1: t("Кафе"), 2: t("Улица"), 3: t("Гавань") };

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

/**
 * Сколько улучшений магазина можно купить прямо сейчас. Таблица отдаёт магазину ~40% дохода, а игрок
 * смотрит в комнату и в магазин не ходит: с 1-го по 8-й уровень у него лежало без дела до 1200 монет
 * (отзыв 07.12.2026). Число показывают кнопка «Улучшения» в «Доме» и комната, где купить нечего.
 */
export function affordableShopUpgrades(coins: number, level: number, purchased: readonly string[]): number {
  return META_UPGRADES.filter((u) => !purchased.includes(u.id) && level >= u.requiredLevel && coins >= u.cost).length;
}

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
