/**
 * Перевод интерфейса и содержания (оценка 06.12.2026: «локализация 2 — только русский»).
 *
 * Ключ — сама русская строка: русский текст остаётся в коде там, где он был, и его
 * видно при чтении. `t("Купить")` в английской версии берёт строку из словаря
 * `src/i18n/en/*.json`, в русской — возвращает как есть. Параметры — в фигурных
 * скобках: `t("Заказов: {n}/{goal}", { n, goal })`.
 *
 * Содержание комнат (пакеты `src/content/zones/*.json`) переводится целиком при
 * загрузке — `translateDeep`: каждая строка, для которой есть перевод, заменяется.
 *
 * Язык: `?lang=` площадки → выбор игрока в настройках → язык браузера (ru, uk, be, kk
 * → русский, остальное → английский). Смена языка в настройках перезагружает игру:
 * часть строк вычисляется один раз при загрузке модулей.
 *
 * Полноту держит `scripts/check-i18n.ts` (в `npm run check`): у каждой русской строки
 * игрока есть перевод, а в английской матрице раскладки (`QA_LANG=en`) на экране нет
 * кириллицы.
 */

import { isExternalStorage, store } from "../utils/storage";

export type Lang = "ru" | "en";
export const LANG_KEY = "emh_lang";

const RU_FAMILY = /^(ru|uk|be|kk)\b/i;

function detectLang(): Lang {
  if (typeof window === "undefined") return "ru";
  try {
    const q = new URLSearchParams(window.location.search).get("lang");
    if (q === "ru" || q === "en") return q;
    const saved = store.getItem(LANG_KEY);
    if (saved === "ru" || saved === "en") return saved;
  } catch {
    /* ignore */
  }
  // CrazyGames сообщает язык игрока сам (src/services/crazygames.ts).
  const portal = (window as Window & { __portalLocale?: string }).__portalLocale;
  const nav = portal ? portal : typeof navigator !== "undefined" ? navigator.languages?.[0] ?? navigator.language ?? "ru" : "ru";
  return RU_FAMILY.test(nav) ? "ru" : "en";
}

export const LANG: Lang = detectLang();

if (typeof document !== "undefined") document.documentElement.lang = LANG;

// В Node (скрипты проверок, бот карьеры) окна нет, язык всегда русский, словари не нужны —
// и import.meta.glob там не существует: его подставляет только Vite.
const dicts: Record<string, { default: Record<string, string> }> =
  typeof window === "undefined"
    ? {}
    : import.meta.glob<{ default: Record<string, string> }>("./en/**/*.json", { eager: true });
const EN: Record<string, string> = {};
for (const mod of Object.values(dicts)) Object.assign(EN, mod.default);

function format(s: string, params?: Record<string, string | number>): string {
  if (!params) return s;
  return s.replace(/\{(\w+)\}/g, (m, k: string) => (k in params ? String(params[k]) : m));
}

/** Строка игрока на текущем языке. Нет перевода — русская (проверка не даст этому дойти до сборки). */
export function t(ru: string, params?: Record<string, string | number>): string {
  if (LANG === "ru") return format(ru, params);
  return format(EN[ru] ?? ru, params);
}

/** Перевести все строки структуры данных (пакеты зон, сюжет), не трогая остальное. */
export function translateDeep<T>(value: T): T {
  if (LANG === "ru") return value;
  const walk = (v: unknown): unknown => {
    if (typeof v === "string") return EN[v] ?? v;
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

/**
 * Число со словом: «3 монеты» / «3 coins». Формы — русские (одна, две, пять), английская
 * пара берётся из словаря по первой и последней форме.
 */
export function plural(n: number, one: string, few: string, many: string): string {
  if (LANG === "en") return (n === 1 ? EN[one] ?? one : EN[many] ?? many);
  const m10 = n % 10, m100 = n % 100;
  if (m10 === 1 && m100 !== 11) return one;
  if (m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14)) return few;
  return many;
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
