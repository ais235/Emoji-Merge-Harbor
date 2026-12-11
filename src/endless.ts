/**
 * Бесконечный режим — то, что остаётся игроку после последней комнаты.
 *
 * До 11.12.2026 после 25-й зоны новых целей не было (оценка «реиграбельность 3»):
 * заказы шли, монеты копились, тратить их было некуда, и игру оставалось только
 * начать заново. Теперь, когда обставлены все комнаты, открываются:
 *
 *  «Слава кафе»  — лестница звёзд без конца. Звезда — за K заказов (K растёт с 10
 *                  до 20 и дальше не растёт), награда — монеты по цене заказа
 *                  последней зоны таблицы прогрессии. Цель видна на «Доме».
 *  «Настроение»  — освещение комнаты: утро, вечер, гирлянды. Сток монет: 25 комнат
 *                  × 3 настроения, каждое следующее дороже. При доходе финала
 *                  (~19 тыс. монет в день) — на месяц игры.
 *
 * Состояние — необязательное поле `progState.endless`: старые сохранения его не
 * имеют и читаются как «ничего не куплено».
 */
import { HUB_ZONES, roomFurnitureProgress } from "./progressionData";
import { TABLE_ROWS } from "./progressionTable";

import { t } from "./i18n";
export type MoodId = "morning" | "evening" | "garland";

export type EndlessState = {
  /** Звёзд славы получено. */
  stars: number;
  /** Заказов к следующей звезде. */
  orders: number;
  /** Купленные настроения по комнатам (id зоны хаба). */
  moods: Record<string, MoodId[]>;
  /** Включённое настроение комнаты; нет записи — обычный свет. */
  active: Record<string, MoodId>;
};

export const MOODS: { id: MoodId; label: string; hint: string }[] = [
  { id: "morning", label: t("Утро"), hint: t("Свежий солнечный свет") },
  { id: "evening", label: t("Вечер"), hint: t("Тёплые сумерки") },
  { id: "garland", label: t("Гирлянды"), hint: t("Огоньки под потолком") },
];

export const EMPTY_ENDLESS: EndlessState = { stars: 0, orders: 0, moods: {}, active: {} };

export function endlessOf(raw: unknown): EndlessState {
  if (!raw || typeof raw !== "object") return { ...EMPTY_ENDLESS, moods: {}, active: {} };
  const r = raw as Partial<EndlessState>;
  return {
    stars: Number.isFinite(r.stars) ? Math.max(0, Math.floor(r.stars as number)) : 0,
    orders: Number.isFinite(r.orders) ? Math.max(0, Math.floor(r.orders as number)) : 0,
    moods: r.moods && typeof r.moods === "object" ? { ...r.moods } : {},
    active: r.active && typeof r.active === "object" ? { ...r.active } : {},
  };
}

/** Все комнаты обставлены целиком — история кончилась, режим открыт. */
export function isEndlessUnlocked(purchasedUpgrades: readonly string[]): boolean {
  return HUB_ZONES.every((z) => {
    const p = roomFurnitureProgress(z.id, purchasedUpgrades as string[]);
    return p.total > 0 && p.bought >= p.total;
  });
}

/** Монет за заказ на последней зоне таблицы — мерило наград и цен режима. */
const LATE_COINS_PER_ORDER = TABLE_ROWS[TABLE_ROWS.length - 1]?.coins ?? 300;

export function fameGoal(stars: number): number {
  return Math.min(20, 10 + stars);
}

/** Награда за звезду: половина того, что дали бы её заказы, — бонус, а не второй доход. */
export function fameReward(stars: number): number {
  return Math.round((LATE_COINS_PER_ORDER * fameGoal(stars) * 0.5) / 10) * 10;
}

/** Заказ выполнен: продвинуть славу. Возвращает новую звезду, если она получена. */
export function applyOrderToFame(s: EndlessState): { next: EndlessState; star: { n: number; reward: number } | null } {
  const orders = s.orders + 1;
  if (orders < fameGoal(s.stars)) return { next: { ...s, orders }, star: null };
  const reward = fameReward(s.stars);
  return { next: { ...s, stars: s.stars + 1, orders: 0 }, star: { n: s.stars + 1, reward } };
}

export function moodsOwnedTotal(s: EndlessState): number {
  return Object.values(s.moods).reduce((n, list) => n + (list?.length ?? 0), 0);
}

/** Цена следующего настроения: от 4 000, +150 за каждое уже купленное (последнее ~15 тыс.). */
export function moodPrice(s: EndlessState): number {
  return 4000 + 150 * moodsOwnedTotal(s);
}

export function ownsMood(s: EndlessState, zone: string, mood: MoodId): boolean {
  return Boolean(s.moods[zone]?.includes(mood));
}

export type BuyMoodResult = { ok: true; next: EndlessState; cost: number } | { ok: false; reason: "owned" | "coins" };

/** Купить настроение комнате и сразу включить его. */
export function buyMood(s: EndlessState, zone: string, mood: MoodId, coins: number): BuyMoodResult {
  if (ownsMood(s, zone, mood)) return { ok: false, reason: "owned" };
  const cost = moodPrice(s);
  if (coins < cost) return { ok: false, reason: "coins" };
  return {
    ok: true,
    cost,
    next: {
      ...s,
      moods: { ...s.moods, [zone]: [...(s.moods[zone] ?? []), mood] },
      active: { ...s.active, [zone]: mood },
    },
  };
}

/** Включить купленное настроение или вернуть обычный свет (`null`). */
export function setActiveMood(s: EndlessState, zone: string, mood: MoodId | null): EndlessState {
  const active = { ...s.active };
  if (mood && ownsMood(s, zone, mood)) active[zone] = mood;
  else delete active[zone];
  return { ...s, active };
}
