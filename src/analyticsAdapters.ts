/**
 * Куда уходят события игры. Адаптер — один на сборку, по площадке:
 *
 *   crazygames    ByteBrew — только после согласия игрока и только если в сборке есть ключ
 *   y8            встроенный счётчик Y8 (`trackCustomEvent`), можно выключить в настройках
 *   gamepix       ничего: площадка запрещает внешнюю аналитику
 *   gamemonetize  ничего: правила молчат, письменного разрешения ещё нет
 *   none          ничего: события остаются в журнале на устройстве
 *
 * События до ответа игрока ждут в памяти: сказал «можно» — уйдут, «нет» — выбрасываются.
 * Почему ByteBrew подключён именно так — docs/analitika.md.
 */
import { addAnalyticsSink, type AnalyticsEvent } from "./analytics";
import { IDS, PLATFORM } from "./services/platform";
import { store } from "./utils/storage";

declare const __PLATFORM__: string;

export interface AnalyticsAdapter {
  id: "bytebrew" | "y8";
  /** Спрашивать до первой отправки: адаптер заводит номер игрока у стороннего сервиса. */
  needsConsent: boolean;
  start(): void;
  send(e: AnalyticsEvent): void;
  /** Игрок передумал: прекратить отправку и стереть номер. */
  stop(): void;
}

const CONSENT_KEY = "emh_analytics_consent_v1";
const PLAYER_KEY = "emh_player_v1";
const BB_OK_KEY = "emh_bb_ok_v1";
const QUEUE_MAX = 100;

const read = (k: string): string | null => {
  try {
    return store.getItem(k);
  } catch {
    return null;
  }
};
const write = (k: string, v: string | null): void => {
  try {
    if (v === null) store.removeItem(k);
    else store.setItem(k, v);
  } catch {
    /* ignore */
  }
};

// ---------- ByteBrew (CrazyGames) ----------
type ByteBrewApi = {
  initializeByteBrew(app: string, key: string, version: string): void;
  isByteBrewInitialized(): boolean;
  newCustomEvent(name: string, value?: object): void;
  stopTracking(): void;
};

const uuid = (): string =>
  crypto.randomUUID?.() ??
  "10000000-1000-4000-8000-100000000000".replace(/[018]/g, (c) => (+c ^ (crypto.getRandomValues(new Uint8Array(1))[0] & (15 >> (+c / 4)))).toString(16));

/** Пробел, точку и двоеточие ByteBrew не принимает, а `=` и `;` у него — разделители. */
export const bbValue = (v: unknown): string => String(v).replace(/[\s.:;=]+/g, "_");

/**
 * Cookie ByteBrew ставим сами. Его собственная — SameSite=Lax — внутри игры, встроенной в
 * страницу другого домена, не сохраняется: каждый заход выглядел бы новым игроком, и
 * удержание было бы нулевым.
 */
function setCookie(name: string, value: string | null): void {
  const age = value === null ? 0 : 31536000;
  for (const attrs of ["; SameSite=Lax", "; SameSite=None; Secure", "; SameSite=None; Secure; Partitioned"]) {
    if (value !== null && attrs === "; SameSite=None; Secure") continue;
    document.cookie = `${name}=${value ?? ""}; path=/; max-age=${age}${attrs}`;
  }
}

function byteBrewAdapter(): AnalyticsAdapter {
  let api: ByteBrewApi | null = null;
  let ready = false;
  let run = 0;
  let queue: AnalyticsEvent[] = [];

  const push = (e: AnalyticsEvent) => {
    const p: Record<string, string> = { platform: PLATFORM };
    for (const [k, v] of Object.entries(e.params)) p[k] = bbValue(v);
    try {
      api!.newCustomEvent(e.name, p);
    } catch {
      /* чужой сервис не роняет игру */
    }
  };

  const load = async (): Promise<ByteBrewApi | null> => {
    const { default: src } = await import("./vendor/bytebrew/ByteBrewSDK.js?url");
    await new Promise<void>((res, rej) => {
      const s = document.createElement("script");
      s.src = src;
      s.onload = () => res();
      s.onerror = () => rej(new Error("bytebrew"));
      document.head.appendChild(s);
    });
    return (window as Window & { ByteBrewSDK?: { ByteBrew?: ByteBrewApi } }).ByteBrewSDK?.ByteBrew ?? null;
  };

  return {
    id: "bytebrew",
    needsConsent: true,
    start() {
      const me = ++run;
      ready = false;
      void (async () => {
        try {
          // Номер — случайный, хранится вместе с прогрессом: переживает чистку cookie.
          const id = read(PLAYER_KEY) ?? uuid();
          write(PLAYER_KEY, id);
          setCookie("bb_tr_on", null);
          setCookie("bb_u_id", id);
          // «Этого игрока сервер уже знает» — иначе возврат запишется как новый игрок.
          if (read(BB_OK_KEY) === id) setCookie("bb_u_h_init", id);
          const fresh = await load();
          if (!fresh || me !== run) return;
          api = fresh;
          api.initializeByteBrew(IDS.bytebrewApp!, IDS.bytebrewKey!, __APP_VERSION__);
          // До ответа сервера SDK молча выбрасывает события — держим их у себя.
          for (let i = 0; i < 80 && me === run; i++) {
            if (api.isByteBrewInitialized()) {
              write(BB_OK_KEY, id);
              setCookie("bb_u_h_init", id);
              ready = true;
              const q = queue;
              queue = [];
              q.forEach(push);
              return;
            }
            await new Promise((r) => setTimeout(r, 250));
          }
        } catch {
          /* блокировщик или нет сети — игра живёт без аналитики */
        }
      })();
    },
    send(e) {
      if (ready) push(e);
      else if (queue.length < QUEUE_MAX) queue.push(e);
    },
    stop() {
      run++;
      ready = false;
      queue = [];
      try {
        api?.stopTracking();
      } catch {
        /* ignore */
      }
      // Экземпляр SDK помнит старый номер и после restartTracking() слал бы события под ним:
      // выбрасываем целиком, новое согласие загрузит чистый.
      api = null;
      for (const k of ["bb_u_id", "bb_u_h_init", "bb_tr_on"]) setCookie(k, null);
      write(PLAYER_KEY, null);
      write(BB_OK_KEY, null);
    },
  };
}

// ---------- Y8 ----------
/** Дни, по которым смотрят удержание. Событие Y8 не разрезать по дню — он в имени. */
const RETURN_DAYS = [1, 2, 3, 7, 14, 30];

/**
 * Событие Y8 — имя и одно значение, отчёт — распределение значений. Поэтому всё, что
 * сравниваем по языкам, несёт язык первого запуска, а остальное уходит в имя.
 */
export function y8Events(e: AnalyticsEvent): [string, string | number][] {
  const p = e.params;
  const lang = String(p.first_lang);
  switch (e.name) {
    case "session_start": {
      const out: [string, string | number][] = [["session_start", lang]];
      if (p.first) out.push(["new_player", lang], ["browser_lang", String(p.browser_lang)]);
      if (p.returning && RETURN_DAYS.includes(Number(p.day))) out.push([`return_day_${p.day}`, lang]);
      return out;
    }
    case "session_end":
      return [["session_minutes", Math.round(Number(p.seconds) / 60)]];
    case "tutorial_step":
      return [[`tutorial_${p.step}`, lang]];
    case "tutorial_complete":
      return [[p.skipped ? "tutorial_skipped" : "tutorial_complete", lang]];
    case "level_up":
      return [["level_up", Number(p.level)]];
    case "room_complete":
      return [["room_complete", String(p.zone)]];
    case "energy_empty":
      return [["energy_empty", Number(p.level)]];
    case "ad_offer":
      return [[`ad_offer_${p.place}`, lang]];
    case "ad_request":
      return [[`ad_request_${p.place}`, lang]];
    case "ad_result":
      return [[`ad_result_${p.place}`, String(p.result)]];
    case "language_change":
      return [["language_change", String(p.to)]];
    default:
      return [[e.name, lang]];
  }
}

function y8Adapter(): AnalyticsAdapter {
  type Y8 = { trackCustomEvent?: (name: string, value?: string | number) => void };
  const sdk = () => (window as Window & { y8Sdk?: Y8 }).y8Sdk;
  let queue: AnalyticsEvent[] = [];
  let timer: ReturnType<typeof setInterval> | undefined;
  const push = (e: AnalyticsEvent) => {
    for (const [n, v] of y8Events(e)) {
      try {
        sdk()!.trackCustomEvent!(n, v);
      } catch {
        /* ignore */
      }
    }
  };
  return {
    id: "y8",
    // Отдельный номер игрока игра не заводит: это счётчик самой площадки, у неё своё согласие.
    needsConsent: false,
    start() {
      // SDK грузится после игры: ждём его до минуты.
      let left = 120;
      clearInterval(timer);
      timer = setInterval(() => {
        if (sdk()?.trackCustomEvent) {
          const q = queue;
          queue = [];
          q.forEach(push);
        } else if (--left > 0) return;
        clearInterval(timer);
      }, 500);
    },
    send(e) {
      if (sdk()?.trackCustomEvent && !queue.length) push(e);
      else if (queue.length < QUEUE_MAX) queue.push(e);
    },
    stop() {
      clearInterval(timer);
      queue = [];
    },
  };
}

// ---------- Выбор и согласие ----------
/** Только dev-сервер: показать вопрос и раздел настроек без сборки под площадку (qa-layout). */
const qaAdapter = (): AnalyticsAdapter | null =>
  import.meta.env?.DEV && read("emh_qa_analytics") ? { id: "bytebrew", needsConsent: true, start() {}, send() {}, stop() {} } : null;

function pickAdapter(): AnalyticsAdapter | null {
  // Сравниваем с __PLATFORM__ напрямую: сборщик вырезает чужую ветку, и в сборке под GamePix
  // кода ByteBrew нет вовсе (проверяет scripts/qa-platforms.mjs).
  if (__PLATFORM__ === "crazygames") return IDS.bytebrewApp && IDS.bytebrewKey ? byteBrewAdapter() : null;
  if (__PLATFORM__ === "y8") return y8Adapter();
  return qaAdapter();
}

let adapter: AnalyticsAdapter | null = null;
let waiting: AnalyticsEvent[] = [];

export type Consent = "yes" | "no" | null;
export const analyticsConsent = (): Consent => {
  const v = read(CONSENT_KEY);
  return v === "yes" || v === "no" ? v : null;
};
/** Чья аналитика в этой сборке; null — никакой, и спрашивать игрока не о чем. */
export const analyticsProvider = (): AnalyticsAdapter["id"] | null => adapter?.id ?? null;
export const analyticsOn = (): boolean => !!adapter && (analyticsConsent() ?? (adapter.needsConsent ? "no" : "yes")) === "yes";
export const consentNeeded = (): boolean => !!adapter?.needsConsent && analyticsConsent() === null;
/** Случайный номер игрока в ByteBrew — по нему просят удалить данные. */
export const analyticsPlayerId = (): string | null => read(PLAYER_KEY);

export function initAnalyticsAdapters(a: AnalyticsAdapter | null = pickAdapter()): void {
  adapter = a;
  waiting = [];
  if (!adapter) return;
  addAnalyticsSink((e) => {
    if (analyticsOn()) adapter!.send(e);
    else if (consentNeeded() && waiting.length < QUEUE_MAX) waiting.push(e);
  });
  if (analyticsOn()) adapter.start();
}

export function setAnalyticsConsent(on: boolean): void {
  if (!adapter || analyticsConsent() === (on ? "yes" : "no")) return;
  const was = analyticsOn();
  write(CONSENT_KEY, on ? "yes" : "no");
  if (on && !was) {
    adapter.start();
    waiting.forEach((e) => adapter!.send(e));
  }
  if (!on && was) adapter.stop();
  waiting = [];
}
