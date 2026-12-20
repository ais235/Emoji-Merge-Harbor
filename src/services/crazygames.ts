/**
 * CrazyGames SDK v3 (docs.crazygames.com/sdk). Отличия от остальных порталов:
 * - SDK готов только после `init()`; вместе с ним приходят сохранения игрока, поэтому
 *   игра грузится после него (`bootCrazyGames` в src/main.tsx);
 * - прогресс живёт в модуле данных SDK (src/utils/storage.ts). При отправке игры в
 *   кабинете обязательно выбрать «Progress Save → Data Module», иначе модуль отключён;
 * - звук глушится с `adStarted`, а не с запроса: так велит площадка — ролика может и не быть;
 * - на этапе Basic Launch рекламы нет, а кнопка рекламы без действия — отказ. Поэтому
 *   кнопки награды спрятаны, пока SDK не подтвердил, что реклама в этой сессии есть;
 * - `gameplayStart/Stop` — вход на поле и уход с него.
 */
import { setAudioLock } from "../utils/audioLock";
import { setExternalStorage } from "../utils/storage";

type Sdk = any;
const raw = (): Sdk | null => (window as Window & { CrazyGames?: { SDK?: Sdk } }).CrazyGames?.SDK ?? null;

/** SDK подключён и работает (на чужом домене он `disabled`, и любой вызов бросает исключение). */
let sdk: Sdk | null = null;
let ads: "unknown" | "on" | "off" = "unknown";

const quiet = (f: () => void): void => {
  try {
    f();
  } catch {
    /* площадка не должна ронять игру */
  }
};

export async function bootCrazyGames(): Promise<void> {
  const s = raw();
  if (!s) return;
  try {
    // На чужом домене init сам сдаётся через 7 с; таймаут — на случай, если не ответит вовсе.
    const ok = await Promise.race([
      Promise.resolve(s.init()).then(() => true),
      new Promise<boolean>((r) => setTimeout(() => r(false), 10000)),
    ]);
    if (!ok || (s.environment !== "crazygames" && s.environment !== "local")) return;
  } catch {
    return;
  }
  sdk = s;
  quiet(() => sdk.game.loadingStart());
  // Модуль данных бросает dataModuleDisabled, если в кабинете не выбран Progress Save.
  try {
    sdk.data.getItem("emoji_merge_harbor_state_v2");
    setExternalStorage(sdk.data);
  } catch (e) {
    console.warn("Модуль данных CrazyGames недоступен, прогресс — в localStorage", e);
  }
  quiet(() => {
    const locale = sdk.user.systemInfo?.locale;
    if (locale) (window as Window & { __portalLocale?: string }).__portalLocale = locale;
  });
  const applyMute = (st: { muteAudio?: boolean } | undefined) => setAudioLock("mute", !!st?.muteAudio);
  quiet(() => applyMute(sdk.game.settings));
  quiet(() => sdk.game.addSettingsChangeListener(applyMute));
}

export const crazyAdsOn = (): boolean => ads === "on";

export function crazyLoaded(): void {
  if (sdk) quiet(() => sdk.game.loadingStop());
}

let playing = false;
export function crazyGameplay(active: boolean): void {
  if (!sdk || active === playing) return;
  playing = active;
  quiet(() => (active ? sdk.game.gameplayStart() : sdk.game.gameplayStop()));
}

export function crazyHappy(): void {
  if (sdk) quiet(() => sdk.game.happytime());
}

/** 'ok' — ролик досмотрен; 'skip' — начался и оборвался; 'none' — ролика не было. */
export function crazyAd(type: "midgame" | "rewarded"): Promise<"ok" | "skip" | "none"> {
  if (!sdk) return Promise.resolve("none");
  const resume = playing;
  return new Promise((res) => {
    let began = false;
    let settled = false;
    const done = (r: "ok" | "skip" | "none") => {
      setAudioLock("ad", false);
      if (settled) return;
      settled = true;
      clearTimeout(guard);
      if (resume) crazyGameplay(true);
      res(r);
    };
    // Потерянный колбэк не должен оставить игру без звука. Начавшийся ролик длиннее — ждём дольше.
    let guard = setTimeout(() => done("none"), 8000);
    try {
      sdk.ad.requestAd(type, {
        adStarted: () => {
          ads = "on";
          // Ролик может начаться и после таймаута: звук под ним молчит в любом случае.
          setAudioLock("ad", true);
          if (settled) return;
          began = true;
          crazyGameplay(false);
          clearTimeout(guard);
          guard = setTimeout(() => done("skip"), 120000);
        },
        adFinished: () => {
          ads = "on";
          done("ok");
        },
        adError: (e: { code?: string } | string | undefined) => {
          const code = typeof e === "string" ? e : e?.code ?? "";
          if (/^adsDisabled|^adblock/.test(code)) ads = "off";
          else if (code === "unfilled" || code === "adCooldown") ads = "on";
          done(began ? "skip" : "none");
        },
      });
    } catch {
      done("none");
    }
  });
}
