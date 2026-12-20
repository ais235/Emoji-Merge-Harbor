/**
 * Порталы: CrazyGames, GamePix, GameMonetize, Y8. Единственное место, где игра говорит с площадкой.
 *
 * Площадка выбирается при сборке: `vite build --mode crazygames|gamepix|gamemonetize|y8`
 * (см. docs/vypusk-portaly.md). Без режима — самостоятельная сборка без SDK и рекламы.
 *
 * Правила (те же, что у «Отеля для чудищ», выросли из требований площадок):
 * - звук молчит с момента запроса рекламы до её конца — замок `ad`, и на паузу
 *   площадки — замок `platform` (src/utils/audioLock.ts);
 * - у награды три исхода: 'ok' — досмотрел, начисляем; 'skip' — закрыл раньше;
 *   'none' — рекламы сейчас нет. Вызывающий отвечает на экране в каждом;
 * - межстраничная — только в паузе между делами (кнопка «Играть» в кафе), не в
 *   обучении, не в первые 3 минуты и не чаще раза в 150 с;
 * - любой вызов SDK страхуется таймаутом: потерянный колбэк не оставит игру без звука.
 */
import { crazyAd, crazyAdsOn, crazyGameplay, crazyHappy, crazyLoaded } from "./crazygames";
import { setAudioLock } from "../utils/audioLock";

declare const __PLATFORM__: string;
type Ids = { y8App?: string; y8Game?: string; bytebrewApp?: string; bytebrewKey?: string; privacyContact?: string };
declare const __PLATFORM_IDS__: Ids;

export type Platform = "crazygames" | "gamepix" | "gamemonetize" | "y8" | "none";
export type RewardResult = "ok" | "skip" | "none";

export const PLATFORM: Platform =
  typeof __PLATFORM__ !== "undefined" ? (__PLATFORM__ as Platform) : "none";
/** Номера игры на площадке и в сервисе аналитики — из release/ids.json и ids.local.json. */
export const IDS: Ids = typeof __PLATFORM_IDS__ !== "undefined" ? __PLATFORM_IDS__ : {};

type W = Window & {
  GamePix?: any;
  /** Глобальный объект скрипта Y8; сам SDK создаёт `y8.sdk()`. */
  y8?: any;
  y8Sdk?: any;
  sdk?: any;
  __gmEvent?: (name: string) => void;
  __adGap?: number;
  __adStart?: number;
};
const w = (typeof window !== "undefined" ? window : {}) as W;

/**
 * Реклама за награду: у GameMonetize она в открытой документации не описана — кнопки прячем.
 * На CrazyGames — только когда SDK подтвердил рекламу: в Basic Launch её нет.
 */
export const portalRewardAvailable = (): boolean => PLATFORM === "gamepix" || PLATFORM === "y8" || (PLATFORM === "crazygames" && crazyAdsOn());

const withTimeout = <T,>(p: Promise<T>, ms: number, fallback: T): Promise<T> =>
  Promise.race([p, new Promise<T>((r) => setTimeout(() => r(fallback), ms))]);

// ---------- Жизненный цикл ----------
let gmResume: (() => void) | null = null;
let gmPaused = false;

/** GameMonetize сообщает о рекламе событиями; index.html передаёт их сюда. */
function gmEvent(name: string): void {
  if (name === "SDK_GAME_PAUSE") {
    gmPaused = true;
    setAudioLock("platform", true);
  }
  if (name === "SDK_GAME_START") {
    gmPaused = false;
    setAudioLock("platform", false);
    if (gmResume) {
      gmResume();
      gmResume = null;
    }
  }
}
if (typeof window !== "undefined") w.__gmEvent = gmEvent;

export function initPlatform(): void {
  if (PLATFORM === "gamepix" && w.GamePix) {
    try {
      w.GamePix.lifecycle.loading(10);
    } catch {
      /* ignore */
    }
    try {
      w.GamePix.events.on("pause", () => setAudioLock("platform", true));
      w.GamePix.events.on("resume", () => setAudioLock("platform", false));
    } catch {
      /* ignore */
    }
  }
  if (PLATFORM === "y8") {
    // Скрипт даёт `window.y8`, а объект SDK надо создать самим — `y8.sdk()`. До 20.12.2026 игра
    // ждала готовый `window.y8Sdk`, которого нет: ни рекламы, ни счётчика на Y8 не было бы.
    const init = () => {
      if (w.y8Sdk || !w.y8) return;
      try {
        w.y8Sdk = w.y8.sdk();
        Promise.resolve(w.y8Sdk.init({ appId: IDS.y8App, autoLogin: false }, { gameId: IDS.y8Game, preloadAdBreaks: "auto", sound: "on" })).catch(() => {});
      } catch {
        /* ignore */
      }
    };
    if (w.y8) init();
    else window.addEventListener("y8sdk.ready", init, { once: true });
  }
}

/** Игра отрисовала первый экран. */
export function platformLoaded(): void {
  if (PLATFORM === "crazygames") crazyLoaded();
  if (PLATFORM === "gamepix" && w.GamePix) {
    try {
      w.GamePix.lifecycle.loading(100);
      w.GamePix.lifecycle.loaded();
    } catch {
      /* ignore */
    }
  }
}

let started = false;
/** Первое действие игрока. */
export function gameplayStart(): void {
  if (started) return;
  started = true;
  if (PLATFORM === "gamepix" && w.GamePix) {
    try {
      w.GamePix.lifecycle.gameStart();
    } catch {
      /* ignore */
    }
  }
}

/** Игрок на поле (true) или в меню, кафе, комнате (false) — нужно CrazyGames. */
export function gameplayActive(active: boolean): void {
  if (PLATFORM === "crazygames") crazyGameplay(active);
}

/** Достижение (комната отделана): GamePix просит отмечать «счастливые моменты». */
export function happyMoment(level?: number): void {
  if (PLATFORM === "crazygames") crazyHappy();
  if (PLATFORM === "gamepix" && w.GamePix) {
    try {
      w.GamePix.happyMoment?.("room_done");
      if (level) w.GamePix.updateLevel?.(level);
    } catch {
      /* ignore */
    }
  }
}

/** showAd отклоняет промис, когда реклама не готова: без ловушки игра минуту ждала бы молча. */
function y8Ad(onFail: () => void, opts: object): void {
  Promise.resolve(w.y8Sdk.showAd(opts)).catch(onFail);
}

// ---------- Межстраничная ----------
/** CrazyGames сам не даёт чаще раза в 3 минуты. */
const MIN_GAP_S = PLATFORM === "crazygames" ? 180 : 150;
const FIRST_AFTER_S = 180;
const t0 = typeof performance !== "undefined" ? performance.now() : 0;
let lastAd = t0;
let busy = false;

export function interstitialDue(tutorialDone: boolean): boolean {
  if (PLATFORM === "none" || !tutorialDone || busy) return false;
  const now = performance.now();
  const gap = w.__adGap ?? MIN_GAP_S;
  const first = w.__adStart ?? FIRST_AFTER_S;
  return (now - t0) / 1000 >= first && (now - lastAd) / 1000 >= gap;
}

export async function interstitial(place: string): Promise<boolean> {
  if (PLATFORM === "none" || busy) return false;
  busy = true;
  // CrazyGames глушит сам, с начала ролика (crazyAd): так требует площадка.
  if (PLATFORM !== "crazygames") setAudioLock("ad", true);
  let shown = false;
  try {
    if (PLATFORM === "crazygames") shown = (await crazyAd("midgame")) === "ok";
    if (PLATFORM === "gamepix" && w.GamePix) {
      const r = await withTimeout<{ success?: boolean }>(w.GamePix.ads.interstitial(), 60000, { success: false });
      shown = !!r?.success;
    }
    if (PLATFORM === "y8" && w.y8Sdk) {
      shown = await withTimeout(
        new Promise<boolean>((res) => {
          y8Ad(() => res(false), {
            type: "next",
            name: place,
            beforeAd: () => setAudioLock("platform", true),
            afterAd: () => setAudioLock("platform", false),
            adBreakDone: (info: { breakStatus?: string }) => res(info?.breakStatus === "viewed"),
          });
        }),
        60000,
        false
      );
    }
    if (PLATFORM === "gamemonetize" && w.sdk) {
      shown = await withTimeout(
        new Promise<boolean>((res) => {
          gmResume = () => res(true);
          gmPaused = false;
          w.sdk.showBanner();
          // Реклама не началась за 3 с — её нет.
          setTimeout(() => {
            if (gmResume && !gmPaused) {
              gmResume = null;
              res(false);
            }
          }, 3000);
        }),
        60000,
        false
      );
    }
  } catch {
    shown = false;
  }
  setAudioLock("platform", false);
  setAudioLock("ad", false);
  busy = false;
  if (shown) lastAd = performance.now();
  return shown;
}

// ---------- Награда ----------
export async function rewarded(place: string, onReward: () => void): Promise<RewardResult> {
  if (busy) return "skip";
  if (!portalRewardAvailable()) return "none";
  busy = true;
  if (PLATFORM !== "crazygames") setAudioLock("ad", true);
  let r: RewardResult = "none";
  const started = performance.now();
  try {
    if (PLATFORM === "crazygames") r = await crazyAd("rewarded");
    if (PLATFORM === "gamepix" && w.GamePix) {
      const res = await withTimeout<{ success?: boolean }>(w.GamePix.ads.reward(), 60000, { success: false });
      // Неуспех почти сразу — ролика не было; иначе игрок закрыл.
      r = res?.success ? "ok" : performance.now() - started < 1500 ? "none" : "skip";
    }
    if (PLATFORM === "y8" && w.y8Sdk) {
      r = await withTimeout(
        new Promise<RewardResult>((res) => {
          let got = false;
          y8Ad(() => res("none"), {
            type: "reward",
            name: place,
            beforeAd: () => setAudioLock("platform", true),
            afterAd: () => setAudioLock("platform", false),
            beforeReward: (show: () => void) => show(),
            adViewed: () => {
              got = true;
            },
            adDismissed: () => {},
            adBreakDone: (info: { breakStatus?: string }) => {
              const st = info?.breakStatus;
              res(got || st === "viewed" ? "ok" : st === "dismissed" ? "skip" : "none");
            },
          });
        }),
        60000,
        "none"
      );
    }
  } catch {
    r = "none";
  }
  setAudioLock("platform", false);
  setAudioLock("ad", false);
  busy = false;
  if (r === "ok") {
    lastAd = performance.now();
    onReward();
  }
  return r;
}
