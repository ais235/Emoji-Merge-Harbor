/**
 * Улучшения магазина (мета). Отдельный модуль без зависимостей от пакетов зон: его читает и игра
 * (`progressionData`), и таблица прогрессии — она «покупает» эти улучшения из свободных монет
 * зона за зоной, чтобы знать настоящую цену заказа в энергии.
 */
import type { Upgrade } from "./types";
import { BOX_BONUS_LOOT_COINS } from "./gameBalance";

import { t, translateDeep } from "./i18n";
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

export const META_UPGRADES: Upgrade[] = translateDeep([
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
    description: t("Шанс 12%, что в открытом ящике найдётся ещё {n} монет.", { n: BOX_BONUS_LOOT_COINS }),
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
]);

/**
 * Ступени VII–XII — для улицы и гавани (зоны 10–25, уровни 37–100). Без них магазин выкупался к
 * концу кафе, и во второй половине игры монетам некуда было уходить: бот копил сотни тысяч
 * (05.12.2026). Эффекты скромные — главное в них сток монет; последняя ступень открывается к финалу.
 * Уровень ступени: 36 + 10·(n−7) плюс сдвиг линии (0–8: улучшения открываются через уровень, а не
 * пачкой из пяти), цена растёт в 1,06 раза за ступень; XII открывается к уровню 94, чтобы её успели купить до финала.
 * Цены 14 тыс. × 1,06ⁿ (было 6,5 тыс. × 1,22ⁿ): при доходе 35–45 тыс. в день дешёвые ступени покупались
 * в день уровня, остаток копился сотней тысяч, а между уровнями бывали дни без единой покупки
 * (06.12.2026). Теперь на ступень копят день-два, и покупка приходится и на дни без уровня.
 */
const ROMAN = ["VII", "VIII", "IX", "X", "XI", "XII"];
export const LATE_SHOP_COST = 14000;
export const LATE_SHOP_GROWTH = 1.06;
const LATE_LINES: { key: string; name: (r: string) => string; shift: number; costK: number; type: Exclude<Upgrade["effectType"], "visual">; value: number; desc: string }[] = [
  { key: "meta_gen_plus_charge", name: (r) => t("Макс. энергия +5 ({r})", { r }), shift: 0, costK: 1.0, type: "energy_max", value: 5, desc: t("Ещё +5 к максимуму энергии.") },
  { key: "meta_dirty_drop_bonus", name: (r) => t("Ящики: находки ({r})", { r }), shift: 2, costK: 0.8, type: "box_loot_chance", value: 0.03, desc: t("Ещё +3% к шансу находки в ящике.") },
  { key: "meta_free_spawn", name: (r) => t("Бесплатный спавн ({r})", { r }), shift: 4, costK: 1.1, type: "free_spawn_chance", value: 0.01, desc: t("Ещё +1% к шансу бесплатного спавна.") },
  { key: "meta_income", name: (r) => t("Доход с заказов +10% ({r})", { r }), shift: 6, costK: 1.2, type: "income_bonus", value: 0.1, desc: t("Ещё +10% к монетам за заказ.") },
  { key: "meta_lucky_tip", name: (r) => t("Щедрые гости ({r})", { r }), shift: 8, costK: 0.9, type: "bonus_chance", value: 0.03, desc: t("Ещё +3% к шансу удвоить монеты за заказ.") },
];
for (const [i, r] of ROMAN.entries())
  for (const l of LATE_LINES)
    META_UPGRADES.push(meta(`${l.key}_${r.toLowerCase()}`, l.name(r), Math.round((LATE_SHOP_COST * l.costK * LATE_SHOP_GROWTH ** i) / 50) * 50, 36 + 10 * i + l.shift, l.type, l.value, l.desc));
