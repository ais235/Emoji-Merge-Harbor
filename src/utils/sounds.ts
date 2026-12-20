/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

const SOUND_STORAGE_KEY = "emoji_merge_harbor_sound_on";

let soundMuted = false;

export function initSoundPreferenceFromStorage(): void {
  try {
    soundMuted = store.getItem(SOUND_STORAGE_KEY) === "0";
  } catch {
    soundMuted = false;
  }
}

export function setSoundMuted(muted: boolean): void {
  soundMuted = muted;
  try {
    store.setItem(SOUND_STORAGE_KEY, muted ? "0" : "1");
  } catch {
    /* ignore */
  }
}

export function isSoundMuted(): boolean {
  return soundMuted;
}

import { store } from "./storage";
import { publicAssetUrl } from "./assetUrl";
import { isAudioLocked, onAudioLockChange } from "./audioLock";

// Реклама или пауза площадки: глушим весь контекст, а не только новые звуки —
// хвост уже запущенного сэмпла не должен звучать поверх ролика.
onAudioLockChange(() => {
  if (!audioCtx) return;
  if (isAudioLocked()) void audioCtx.suspend();
  else void audioCtx.resume();
});

let audioCtx: AudioContext | null = null;

export function initAudio(): void {
  if (typeof window === "undefined") return;
  if (!audioCtx) {
    audioCtx = new AudioContext();
    loadSamples(audioCtx);
  }
  if (audioCtx.state === "suspended" && !isAudioLocked()) {
    void audioCtx.resume();
  }
}

function ensureCtx(): AudioContext | null {
  initAudio();
  return audioCtx;
}

/** Запасной синтез: играет, пока сэмпл не загрузился или если загрузка не удалась. */
const synth = {
  merge(): void {
    if (soundMuted) return;
    const c = ensureCtx();
    if (!c) return;
    const t0 = c.currentTime;
    const osc = c.createOscillator();
    const gain = c.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(523, t0);
    osc.frequency.linearRampToValueAtTime(784, t0 + 0.15);
    gain.gain.setValueAtTime(0, t0);
    gain.gain.linearRampToValueAtTime(0.3, t0 + 0.01);
    gain.gain.linearRampToValueAtTime(0, t0 + 0.15);
    osc.connect(gain);
    gain.connect(c.destination);
    osc.start(t0);
    osc.stop(t0 + 0.16);
  },

  select(): void {
    if (soundMuted) return;
    const c = ensureCtx();
    if (!c) return;
    const t0 = c.currentTime;
    const osc = c.createOscillator();
    const gain = c.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(440, t0);
    gain.gain.setValueAtTime(0, t0);
    gain.gain.linearRampToValueAtTime(0.15, t0 + 0.005);
    gain.gain.linearRampToValueAtTime(0, t0 + 0.08);
    osc.connect(gain);
    gain.connect(c.destination);
    osc.start(t0);
    osc.stop(t0 + 0.09);
  },

  orderComplete(): void {
    if (soundMuted) return;
    const c = ensureCtx();
    if (!c) return;
    const freqs = [523, 659, 784];
    const delay = 0.1;
    const dur = 0.12;
    const vol = 0.25;
    freqs.forEach((hz, i) => {
      const t0 = c.currentTime + i * delay;
      const osc = c.createOscillator();
      const gain = c.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(hz, t0);
      gain.gain.setValueAtTime(0, t0);
      gain.gain.linearRampToValueAtTime(vol, t0 + 0.01);
      gain.gain.linearRampToValueAtTime(0, t0 + dur);
      osc.connect(gain);
      gain.connect(c.destination);
      osc.start(t0);
      osc.stop(t0 + dur + 0.02);
    });
  },

  purchase(): void {
    if (soundMuted) return;
    const c = ensureCtx();
    if (!c) return;
    const t0 = c.currentTime;
    const osc = c.createOscillator();
    const gain = c.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(330, t0);
    osc.frequency.linearRampToValueAtTime(220, t0 + 0.2);
    gain.gain.setValueAtTime(0, t0);
    gain.gain.linearRampToValueAtTime(0.2, t0 + 0.02);
    gain.gain.linearRampToValueAtTime(0, t0 + 0.2);
    osc.connect(gain);
    gain.connect(c.destination);
    osc.start(t0);
    osc.stop(t0 + 0.22);
  },

  levelUp(): void {
    if (soundMuted) return;
    const c = ensureCtx();
    if (!c) return;
    const t0 = c.currentTime;
    const freqs = [523, 659, 1047];
    const peak = 0.15;
    freqs.forEach((hz) => {
      const osc = c.createOscillator();
      const gain = c.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(hz, t0);
      gain.gain.setValueAtTime(0, t0);
      gain.gain.linearRampToValueAtTime(peak, t0 + 0.05);
      gain.gain.linearRampToValueAtTime(0, t0 + 0.6);
      osc.connect(gain);
      gain.connect(c.destination);
      osc.start(t0);
      osc.stop(t0 + 0.62);
    });
  },
};

/**
 * Сэмплы `public/sfx/*.wav` (scripts/gen-sfx.mjs, права — docs/sfx-licenses.md).
 * Грузятся один раз при первом касании (initAudio) и дальше играют из памяти.
 * До 11.12.2026 каждый звук был одной синусоидой — оценка «звучит как прототип».
 */
export const SFX_FILES = [
  "merge",
  "select",
  "generator",
  "box",
  "coin",
  "whoosh",
  "order",
  "purchase",
  "levelup",
  "deny",
] as const;
export type SfxName = (typeof SFX_FILES)[number];

const buffers = new Map<SfxName, AudioBuffer>();
let loading = false;

function loadSamples(c: AudioContext): void {
  if (loading) return;
  loading = true;
  for (const name of SFX_FILES) {
    fetch(publicAssetUrl(`/sfx/${name}.wav`))
      .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(String(r.status)))))
      .then((data) => c.decodeAudioData(data))
      .then((b) => buffers.set(name, b))
      .catch(() => {
        /* остаётся синтез */
      });
  }
}

const FALLBACK: Record<SfxName, () => void> = {
  merge: () => synth.merge(),
  select: () => synth.select(),
  generator: () => synth.select(),
  box: () => synth.select(),
  coin: () => synth.select(),
  whoosh: () => {},
  order: () => synth.orderComplete(),
  purchase: () => synth.purchase(),
  levelup: () => synth.levelUp(),
  deny: () => synth.select(),
};

/** Сыграть сэмпл. `rate` — высота (1 = как записан); лёгкий разброс убирает «пулемёт» повторов. */
export function playSample(name: SfxName, volume = 0.5, rate = 1): void {
  if (soundMuted || typeof window === "undefined" || isAudioLocked()) return;
  const c = ensureCtx();
  if (!c) return;
  loadSamples(c);
  const b = buffers.get(name);
  if (!b) {
    FALLBACK[name]();
    return;
  }
  const src = c.createBufferSource();
  src.buffer = b;
  src.playbackRate.value = rate * (0.97 + Math.random() * 0.06);
  const g = c.createGain();
  g.gain.value = Math.max(0, Math.min(1, volume)) * 1.6;
  src.connect(g);
  g.connect(c.destination);
  src.start();
}

export const sounds = {
  merge: () => playSample("merge", 0.5),
  select: () => playSample("select", 0.45),
  orderComplete: () => playSample("order", 0.55),
  purchase: () => playSample("purchase", 0.55),
  levelUp: () => playSample("levelup", 0.55),
  deny: () => playSample("deny", 0.45),
};
