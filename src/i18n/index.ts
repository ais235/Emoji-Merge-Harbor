/**
 * Перевод интерфейса и содержания (оценка 06.12.2026: «локализация 2 — только русский»).
 *
 * Ключ — сама русская строка: русский текст остаётся в коде там, где он был, и его
 * видно при чтении. `t("Купить")` на другом языке берёт строку из словаря
 * `src/i18n/<язык>/**.json`, в русской версии — возвращает как есть. Параметры — в
 * фигурных скобках: `t("Заказов: {n}/{goal}", { n, goal })`.
 *
 * Содержание комнат (пакеты `src/content/zones/*.json`) переводится целиком при
 * загрузке — `translateDeep`: каждая строка, для которой есть перевод, заменяется.
 *
 * Язык: `?lang=` площадки → выбор игрока в настройках → язык площадки или браузера
 * (`pickLang`) → английский. Смена языка в настройках перезагружает игру: часть строк
 * вычисляется один раз при загрузке модулей. Поэтому же словарь грузится до игры
 * (`loadDict` в src/main.tsx) — и только тот, который нужен этому игроку.
 *
 * Полноту держит `scripts/check-i18n.ts` (в `npm run check`): у каждой русской строки
 * игрока есть перевод на каждый язык, а в матрице раскладки (`QA_LANG=de`) на экране
 * нет кириллицы.
 */

import { isExternalStorage, store } from "../utils/storage";

/** Названия языков пишутся на самих языках — их не переводят. */
export const LANGS = [
  { id: "en", label: "English", html: "en" },
  { id: "es", label: "Español", html: "es" },
  { id: "pt", label: "Português (BR)", html: "pt-BR" },
  { id: "de", label: "Deutsch", html: "de" },
  { id: "fr", label: "Français", html: "fr" },
  { id: "tr", label: "Türkçe", html: "tr" },
  { id: "ru", label: "Русский", html: "ru" }, // i18n-keep
] as const;
export type Lang = (typeof LANGS)[number]["id"];
export const LANG_KEY = "emh_lang";

/** Языки, чьим носителям привычнее русская версия, чем английская. */
const RU_FAMILY = new Set(["uk", "be", "kk"]);

/** Код языка («pt-BR», «es_419», «DE») → язык игры; незнакомый — null. */
export function matchLang(code: string | null | undefined): Lang | null {
  const base = (code ?? "").toLowerCase().split(/[-_]/)[0];
  if (RU_FAMILY.has(base)) return "ru";
  return LANGS.find((l) => l.id === base)?.id ?? null;
}

/** Первый язык из списка предпочтений игрока, на который игра переведена; иначе английский. */
export function pickLang(codes: readonly (string | null | undefined)[]): Lang {
  for (const c of codes) {
    const l = matchLang(c);
    if (l) return l;
  }
  return "en";
}

export type LangSource = "url" | "settings" | "auto";

function detectLang(): { lang: Lang; source: LangSource } {
  if (typeof window === "undefined") return { lang: "ru", source: "auto" };
  try {
    const q = matchLang(new URLSearchParams(window.location.search).get("lang"));
    if (q) return { lang: q, source: "url" };
    const saved = matchLang(store.getItem(LANG_KEY));
    if (saved) return { lang: saved, source: "settings" };
  } catch {
    /* ignore */
  }
  return { lang: pickLang(systemLangs()), source: "auto" };
}

/** Языки игрока по порядку предпочтения. CrazyGames сообщает язык сам (src/services/crazygames.ts). */
export function systemLangs(): readonly string[] {
  if (typeof window === "undefined") return [];
  const portal = (window as Window & { __portalLocale?: string }).__portalLocale;
  if (portal) return [portal];
  return navigator.languages?.length ? navigator.languages : [navigator.language];
}

const detected = detectLang();
export const LANG: Lang = detected.lang;
export const LANG_SOURCE: LangSource = detected.source;

// lang нужен не только чтецу: по нему браузер переносит слова и делает прописные (турецкая İ).
if (typeof document !== "undefined") document.documentElement.lang = LANGS.find((l) => l.id === LANG)!.html;

type Dict = Record<string, string>;
let DICT: Dict = {};

// Каждый язык — свой чанк: игрок качает один словарь, а не шесть.
const LOADERS: Record<Exclude<Lang, "ru">, () => Promise<{ default: Dict }>> = {
  en: () => import("./en"),
  es: () => import("./es"),
  pt: () => import("./pt"),
  de: () => import("./de"),
  fr: () => import("./fr"),
  tr: () => import("./tr"),
};

/** Загрузить словарь языка. Вызывается до загрузки игры; в Node-скриптах не нужен — там русский. */
export async function loadDict(): Promise<void> {
  if (LANG === "ru") return;
  try {
    DICT = (await LOADERS[LANG]()).default;
  } catch (e) {
    console.warn("Словарь не загрузился, беру английский", e);
    DICT = (await LOADERS.en().catch(() => ({ default: {} as Dict }))).default;
  }
}

function format(s: string, params?: Record<string, string | number>): string {
  if (!params) return s;
  return s.replace(/\{(\w+)\}/g, (m, k: string) => (k in params ? String(params[k]) : m));
}

/** Строка игрока на текущем языке. Нет перевода — русская (проверка не даст этому дойти до сборки). */
export function t(ru: string, params?: Record<string, string | number>): string {
  return format(DICT[ru] ?? ru, params);
}

/** Перевести все строки структуры данных (пакеты зон, сюжет), не трогая остальное. */
export function translateDeep<T>(value: T): T {
  if (LANG === "ru") return value;
  const walk = (v: unknown): unknown => {
    if (typeof v === "string") return DICT[v] ?? v;
    if (Array.isArray(v)) return v.map(walk);
    if (v && typeof v === "object") {
      const out: Record<string, unknown> = {};
      for (const [k, x] of Object.entries(v)) out[k] = walk(x);
      return out;
    }
    return v;
  };
  return walk(value) as T;
}

export function setLang(lang: Lang): void {
  try {
    store.setItem(LANG_KEY, lang);
  } catch {
    /* ignore */
  }
  const url = new URL(window.location.href);
  url.searchParams.delete("lang");
  // Модуль данных CrazyGames отправляет запись с задержкой в секунду — не обгоняем её.
  setTimeout(() => window.location.replace(url.toString()), isExternalStorage() ? 1300 : 0);
}
