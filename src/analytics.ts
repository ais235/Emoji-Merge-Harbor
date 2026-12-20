/**
 * События игры — чтобы знать, где уходят игроки (оценка 06.12.2026: «аналитика 0»,
 * а игра рассчитана на 80+ дней).
 *
 * Шесть событий, и больше не нужно, пока нет живых игроков:
 *   tutorial_complete      обучение пройдено
 *   level_up    {level}    новый уровень
 *   room_complete {zone}   комната обставлена целиком
 *   session_start {day, returning}  заход; day — сколько дней с первого запуска
 *   session_end {seconds, level}    ушёл со вкладки / закрыл
 *   language_change {to}   сменил язык в настройках
 *
 * Язык — в каждом событии, чтобы сравнивать удержание по языкам:
 *   lang        на каком языке игра идёт сейчас
 *   first_lang  язык первого запуска — по нему делят игроков на группы: сменивший язык
 *               на второй день остаётся в своей группе, и группы не перетекают
 * В session_start ещё lang_source (url | settings | auto) и browser_lang — язык браузера:
 * видно, сколько игроков пришло с языком, на который игра не переведена.
 *
 * Площадка ещё не выбрана, поэтому наружу события сейчас не уходят: копятся в
 * localStorage (последние 200, видно в консоли — `__gameEvents()`) и раздаются
 * приёмникам. Сессия выпуска подключает сеть площадки одной строкой:
 * `addAnalyticsSink((e) => ym(…, "reachGoal", e.name, e.params))`.
 * Личных данных в событиях нет: ни имени, ни адреса, только счётчики игры.
 */

import { LANG, LANG_SOURCE, systemLangs } from "./i18n";

export type AnalyticsEvent = {
  name: "tutorial_complete" | "level_up" | "room_complete" | "session_start" | "session_end" | "language_change";
  params: Record<string, string | number | boolean>;
  at: number;
};
export type AnalyticsSink = (e: AnalyticsEvent) => void;

const LOG_KEY = "emh_events_v1";
const FIRST_KEY = "emh_first_seen_v1";
const LAST_DAY_KEY = "emh_last_day_v1";
const FIRST_LANG_KEY = "emh_first_lang_v1";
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
  return track("session_start", { day, returning, lang_source: LANG_SOURCE, browser_lang: browser }, now);
}

/** Комнаты, обставленные целиком, которых не было в `before`. */
export function newlyCompleted(before: ReadonlySet<string>, after: ReadonlySet<string>): string[] {
  return [...after].filter((z) => !before.has(z));
}

if (typeof window !== "undefined") {
  (window as unknown as { __gameEvents?: () => AnalyticsEvent[] }).__gameEvents = readEventLog;
}
