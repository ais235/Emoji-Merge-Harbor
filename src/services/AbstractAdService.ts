import { PLATFORM, portalRewardAvailable, rewarded as portalRewarded, type RewardResult } from "./platform";

export type RewardedAdCallback = () => void;
export type { RewardResult };

type AdPlatform = "portal" | "yandex" | "ios" | "itch";

const YANDEX_SESSION_BLOCK_MS = 30_000;

function detectAdPlatform(): AdPlatform {
  if (typeof window === "undefined") return "itch";
  // Сборка под портал (vite --mode crazygames|gamepix|gamemonetize|y8): площадку задаёт сборка.
  if (PLATFORM !== "none") return "portal";
  const w = window as Window & {
    YaGames?: unknown;
    ysdk?: unknown;
    webkit?: { messageHandlers?: Record<string, { postMessage?: (payload?: unknown) => void }> };
  };
  const host = window.location.hostname.toLowerCase();
  // Площадку выдаёт только её SDK или её домен. Строка браузера не годится: в
  // Яндекс.Браузере самостоятельная сборка показывала кнопку «Смотреть рекламу»,
  // за которой не было ни SDK, ни ролика — нажатие не делало ничего.
  if (w.YaGames || w.ysdk || host.includes("yandex")) {
    return "yandex";
  }
  if (w.webkit?.messageHandlers?.rewardedVideo) {
    return "ios";
  }
  return "itch";
}

/**
 * Есть ли на этой площадке настоящая реклама. В самостоятельной веб-сборке её нет,
 * и кнопки «смотреть рекламу» игроку не показываются вовсе — раньше они молча
 * выдавали награду без ролика.
 */
export function adsAvailable(): boolean {
  const p = detectAdPlatform();
  if (p === "portal") return portalRewardAvailable();
  return p !== "itch";
}

async function loadYandexSdk(): Promise<unknown | null> {
  if (typeof window === "undefined") return null;
  const w = window as Window & {
    YaGames?: { init?: () => Promise<unknown> };
    ysdk?: unknown;
  };
  if (w.ysdk) return w.ysdk;
  if (!w.YaGames || typeof w.YaGames.init !== "function") return null;
  try {
    const sdk = await w.YaGames.init();
    w.ysdk = sdk;
    return sdk;
  } catch {
    return null;
  }
}

export class AbstractAdService {
  private readonly sessionStartedAt = Date.now();

  /**
   * Три исхода, и на каждый вызывающий отвечает на экране: 'ok' — награда уже начислена
   * колбэком, 'skip' — закрыл раньше конца, 'none' — рекламы сейчас нет.
   */
  async showRewardedResult(onRewarded: RewardedAdCallback): Promise<RewardResult> {
    if (detectAdPlatform() === "portal") return portalRewarded("reward", onRewarded);
    return (await this.showRewarded(onRewarded)) ? "ok" : "none";
  }

  async showRewarded(onRewarded: RewardedAdCallback): Promise<boolean> {
    const platform = detectAdPlatform();
    if (platform === "yandex") {
      return this.showYandexRewarded(onRewarded);
    }
    if (platform === "ios") {
      return this.showIosRewarded(onRewarded);
    }
    return false;
  }

  private async showYandexRewarded(onRewarded: RewardedAdCallback): Promise<boolean> {
    if (Date.now() - this.sessionStartedAt < YANDEX_SESSION_BLOCK_MS) {
      return false;
    }
    const sdk = (await loadYandexSdk()) as
      | {
          adv?: {
            showRewardedVideo?: (opts: {
              callbacks?: {
                onRewarded?: () => void;
                onClose?: () => void;
                onError?: () => void;
              };
            }) => void;
          };
        }
      | null;
    if (!sdk?.adv?.showRewardedVideo) return false;
    return await new Promise<boolean>((resolve) => {
      let rewarded = false;
      try {
        sdk.adv.showRewardedVideo({
          callbacks: {
            onRewarded: () => {
              rewarded = true;
              onRewarded();
            },
            onClose: () => resolve(rewarded),
            onError: () => resolve(false),
          },
        });
      } catch {
        resolve(false);
      }
    });
  }

  /**
   * iOS-мост только просит оболочку показать ролик; награду начисляет она сама,
   * поэтому колбэк здесь не зовётся и наградой отсюда никто не распоряжается.
   */
  private async showIosRewarded(_onRewarded: RewardedAdCallback): Promise<boolean> {
    try {
      const w = window as Window & {
        webkit?: { messageHandlers?: Record<string, { postMessage?: (payload?: unknown) => void }> };
      };
      const bridge = w.webkit?.messageHandlers?.rewardedVideo;
      if (bridge?.postMessage) {
        bridge.postMessage({ type: "showRewarded" });
        return false;
      }
    } catch {
      return false;
    }
    // Моста нет — значит ролика не было. Награду без ролика не выдаём.
    return false;
  }
}
