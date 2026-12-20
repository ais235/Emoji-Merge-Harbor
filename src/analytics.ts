/**
 * События игры — чтобы знать, где уходят игроки. Полный справочник — docs/analitika.md.
 *
 * Здесь ядро: что случилось, один раз или каждый раз, журнал на устройстве. Куда событие
 * уходит — дело адаптера площадки (src/analyticsAdapters.ts): ByteBrew на CrazyGames, свой
 * счётчик Y8, никуда на GamePix и GameMonetize.
 *
 * Язык — в каждом событии, чтобы сравнивать удержание по языкам:
 *   lang        на каком языке игра идёт сейчас
 *   first_lang  язык первого запуска — по нему делят игроков на группы: сменивший язык
 *               на второй день остаётся в своей группе, и группы не перетекают
 *
 * Журнал (последние 200 событий) лежит в localStorage, видно в консоли — `__gameEvents()`.
 * Личных данных в событиях нет: ни имени, ни адреса, только счётчики игры.
 */

import { LANG, LANG_SOURCE, systemLangs } from "./i18n";
import { store } from "./utils/storage";

/** Один раз на игрока: первые шаги, после которых остаются или уходят. */
export type OnceEvent = "first_merge" | "first_order" | "first_repair";
export type EventName =
  | OnceEvent
  | "session_start"
  | "session_end"
  | "tutorial_step"
  | "tutorial_complete"
  | "level_up"
  | "room_complete"
  | "energy_empty"
  | "ad_offer"
  | "ad_request"
  | "ad_result"
  | "language_change";

export type AnalyticsEvent = {
  name: EventName;
  params: Record<string, string | number | boolean>;
  at: number;
};
export type AnalyticsSink = (e: AnalyticsEvent) => void;

const LOG_KEY = "emh_events_v1";
const FIRST_KEY = "emh_first_seen_v1";
const LAST_DAY_KEY = "emh_last_day_v1";
const FIRST_LANG_KEY = "emh_first_lang_v1";
/** Какие «первые» события уже были. Живёт рядом с прогрессом: переезжает вместе с ним на другое устройство. */
const ONCE_KEY = "emh_once_v1";
const ONCE_ALL: OnceEvent[] = ["first_merge", "first_order", "first_repair"];
const LOG_MAX = 200;
const DAY_MS = 24 * 60 * 60 * 1000;

const sinks: AnalyticsSink[] = [];

export function addAnalyticsSink(sink: AnalyticsSink): () => void {
  sinks.push(sink);
  return () => {
    const i = sinks.indexOf(sink);
    if (i >= 0) sinks.splice(i, 1);
  };
}

function storage(): Storage | null {
  try {
    return typeof localStorage === "undefined" ? null : localStorage;
  } catch {
    return null;
  }
}

export function readEventLog(): AnalyticsEvent[] {
  try {
    const raw = storage()?.getItem(LOG_KEY);
    const list = raw ? (JSON.parse(raw) as AnalyticsEvent[]) : [];
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}

/** Язык первого запуска; запоминается один раз и больше не меняется. */
export function firstLang(): string {
  const st = storage();
  try {
    const saved = st?.getItem(FIRST_LANG_KEY);
    if (saved) return saved;
    st?.setItem(FIRST_LANG_KEY, LANG);
  } catch {
    /* ignore */
  }
  return LANG;
}

export function track(name: AnalyticsEvent["name"], params: AnalyticsEvent["params"] = {}, now = Date.now()): AnalyticsEvent {
  const e: AnalyticsEvent = { name, params: { ...params, lang: LANG, first_lang: firstLang() }, at: now };
  const st = storage();
  if (st) {
    try {
      const log = readEventLog();
      log.push(e);
      st.setItem(LOG_KEY, JSON.stringify(log.slice(-LOG_MAX)));
    } catch {
      /* квота — событие всё равно уходит приёмникам */
    }
  }
  for (const s of sinks) {
    try {
      s(e);
    } catch {
      /* чужой приёмник не роняет игру */
    }
  }
  return e;
}

function readOnce(): string[] | null {
  try {
    const raw = store.getItem(ONCE_KEY);
    const list = raw ? (JSON.parse(raw) as unknown) : null;
    return Array.isArray(list) ? (list as string[]) : null;
  } catch {
    return null;
  }
}

function writeOnce(list: string[]): void {
  try {
    store.setItem(ONCE_KEY, JSON.stringify(list));
  } catch {
    /* ignore */
  }
}

/**
 * Зовётся при запуске. Игрок с сохранением, сделанным до появления этих событий, своё первое
 * слияние давно сделал — «первым» его сотое слияние не считаем.
 */
export function initOnce(hasSave: boolean): void {
  if (readOnce() === null) writeOnce(hasSave ? [...ONCE_ALL] : []);
}

/** Событие, которое у игрока бывает один раз за всё время (и после «Новой игры» не повторяется). */
export function trackOnce(name: OnceEvent, params: AnalyticsEvent["params"] = {}, now = Date.now()): void {
  const done = readOnce() ?? [];
  if (done.includes(name)) return;
  writeOnce([...done, name]);
  track(name, params, now);
}

/** День с первого запуска (0 — день установки). Первый запуск запоминается здесь. */
export function daysSinceFirstSeen(now = Date.now()): { day: number; first: boolean } {
  const st = storage();
  const raw = Number(st?.getItem(FIRST_KEY));
  if (!raw || !Number.isFinite(raw) || raw > now) {
    st?.setItem(FIRST_KEY, String(now));
    return { day: 0, first: true };
  }
  return { day: Math.floor((now - raw) / DAY_MS), first: false };
}

/**
 * Заход в игру. `returning` — первый заход в новый день после прошлого: по нему
 * считают возврат на 1-й, 7-й, 30-й день. Повторные заходы в тот же день — false.
 */
export function trackSessionStart(now = Date.now()): AnalyticsEvent {
  // React в режиме разработки монтирует эффект дважды — второй заход за секунду не считаем.
  const last = readEventLog().at(-1);
  if (last && last.name === "session_start" && now - last.at < 1000) return last;
  const { day, first } = daysSinceFirstSeen(now);
  const st = storage();
  const lastDay = Number(st?.getItem(LAST_DAY_KEY) ?? NaN);
  const returning = !first && (!Number.isFinite(lastDay) || day > lastDay);
  st?.setItem(LAST_DAY_KEY, String(day));
  const browser = (systemLangs()[0] ?? "").toLowerCase().split(/[-_]/)[0] || "unknown";
  return track("session_start", { day, first, returning, lang_source: LANG_SOURCE, browser_lang: browser }, now);
}

/** Комнаты, обставленные целиком, которых не было в `before`. */
export function newlyCompleted(before: ReadonlySet<string>, after: ReadonlySet<string>): string[] {
  return [...after].filter((z) => !before.has(z));
}

if (typeof window !== "undefined") {
  (window as unknown as { __gameEvents?: () => AnalyticsEvent[] }).__gameEvents = readEventLog;
}
