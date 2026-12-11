/**
 * Звуковые эффекты игры: `node scripts/gen-sfx.mjs` пишет public/sfx/*.wav.
 *
 * Зачем свой генератор, а не банк сэмплов: до 11.12.2026 звуки игры были одной
 * синусоидой осциллятора на событие (оценка «звук 3»: «звучит как прототип»).
 * Здесь те же события собраны из того, из чего звучат настоящие: щипок струны
 * (Карплус — Стронг), колокольчик с негармоническими обертонами, шум через
 * полосовой фильтр (стук дерева, шорох), короткие огибающие. Всё детерминировано
 * (свой генератор случайных чисел), поэтому повторный прогон даёт те же байты, а
 * права на результат — наши: ни одного чужого сэмпла (docs/sfx-licenses.md).
 *
 * Формат — WAV, моно, 22 050 Гц, 16 бит: десять звуков вместе ~150 КБ, играются
 * без задержки декодера, работают в любом браузере.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const ROOT = new URL("..", import.meta.url).pathname.replace(/^\/(\w:)/, "$1");
const OUT = process.env.SFX_OUT ?? join(ROOT, "public", "sfx");
const SR = 22050;

let seed = 0x5eed;
const rnd = () => {
  seed = (seed * 1664525 + 1013904223) >>> 0;
  return seed / 4294967296;
};
const noise = () => rnd() * 2 - 1;

const buf = (sec) => new Float32Array(Math.ceil(sec * SR));
const add = (dst, src, at = 0, gain = 1) => {
  const o = Math.round(at * SR);
  for (let i = 0; i < src.length && o + i < dst.length; i++) dst[o + i] += src[i] * gain;
  return dst;
};

/** Экспоненциальное затухание с атакой. */
const env = (t, attack, decay) => (t < attack ? t / attack : Math.exp(-(t - attack) / decay));

/** Синус со сдвигом частоты f(t). */
function tone(sec, freqAt, attack, decay, shape = "sine") {
  const b = buf(sec);
  let ph = 0;
  for (let i = 0; i < b.length; i++) {
    const t = i / SR;
    ph += (2 * Math.PI * freqAt(t)) / SR;
    const w =
      shape === "tri" ? (2 / Math.PI) * Math.asin(Math.sin(ph)) : Math.sin(ph);
    b[i] = w * env(t, attack, decay);
  }
  return b;
}

/** Колокольчик: негармонические обертоны, верхние гаснут быстрее. */
function bell(sec, f, decay = 0.35) {
  const parts = [
    [1, 1, 1],
    [2.76, 0.45, 0.5],
    [5.4, 0.25, 0.3],
    [8.93, 0.12, 0.18],
  ];
  const b = buf(sec);
  for (const [ratio, amp, dk] of parts) {
    // Обертон выше половины частоты дискретизации отражается вниз чужой нотой.
    if (f * ratio > SR * 0.45) continue;
    const p = tone(sec, () => f * ratio, 0.002, decay * dk);
    add(b, p, 0, amp);
  }
  return b;
}

/** Щипок струны (Карплус — Стронг). */
function pluck(sec, f, damp = 0.996) {
  const n = Math.max(2, Math.round(SR / f));
  const ring = new Float32Array(n).map(() => noise());
  const b = buf(sec);
  let idx = 0;
  for (let i = 0; i < b.length; i++) {
    const next = (idx + 1) % n;
    const v = 0.5 * (ring[idx] + ring[next]) * damp;
    b[i] = ring[idx];
    ring[idx] = v;
    idx = next;
  }
  return b;
}

/** Шум через полосовой фильтр (биквад) с огибающей и сдвигом центра. */
function bandNoise(sec, centerAt, q, attack, decay) {
  const b = buf(sec);
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  for (let i = 0; i < b.length; i++) {
    const t = i / SR;
    const w0 = (2 * Math.PI * Math.min(centerAt(t), SR * 0.45)) / SR;
    const alpha = Math.sin(w0) / (2 * q);
    const a0 = 1 + alpha;
    const b0 = alpha / a0, b2 = -alpha / a0;
    const a1 = (-2 * Math.cos(w0)) / a0, a2 = (1 - alpha) / a0;
    const x0 = noise();
    const y0 = b0 * x0 + b2 * x2 - a1 * y1 - a2 * y2;
    x2 = x1; x1 = x0; y2 = y1; y1 = y0;
    b[i] = y0 * env(t, attack, decay);
  }
  return b;
}

/** Нормализация к пику и мягкий хвост без щелчка. */
function finish(b, peak = 0.7) {
  let m = 0;
  for (const v of b) m = Math.max(m, Math.abs(v));
  const k = m > 0 ? peak / m : 1;
  const fade = Math.round(0.006 * SR);
  for (let i = 0; i < b.length; i++) {
    let v = Math.tanh(b[i] * k * 1.1) / Math.tanh(1.1);
    if (i > b.length - fade) v *= (b.length - i) / fade;
    b[i] = v;
  }
  return b;
}

function wav(b) {
  const data = Buffer.alloc(b.length * 2);
  for (let i = 0; i < b.length; i++) data.writeInt16LE(Math.round(Math.max(-1, Math.min(1, b[i])) * 32767), i * 2);
  const h = Buffer.alloc(44);
  h.write("RIFF", 0); h.writeUInt32LE(36 + data.length, 4); h.write("WAVE", 8);
  h.write("fmt ", 12); h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(1, 22);
  h.writeUInt32LE(SR, 24); h.writeUInt32LE(SR * 2, 28); h.writeUInt16LE(2, 32); h.writeUInt16LE(16, 34);
  h.write("data", 36); h.writeUInt32LE(data.length, 40);
  return Buffer.concat([h, data]);
}

const note = (n) => 440 * 2 ** ((n - 69) / 12); // MIDI → Гц
const C5 = 72, E5 = 76, G5 = 79, C6 = 84, E6 = 88, G6 = 91;

const SFX = {
  // Слияние: пузырёк (частота падает) + короткий блик колокольчика.
  merge() {
    const b = buf(0.32);
    add(b, tone(0.12, (t) => 950 * Math.exp(-t * 28) + 260, 0.002, 0.035), 0, 0.9);
    add(b, bell(0.3, note(G6), 0.18), 0.03, 0.35);
    add(b, bandNoise(0.03, () => 3000, 1.2, 0.001, 0.006), 0, 0.25);
    return finish(b, 0.72);
  },
  // Выбор клетки: короткий деревянный щелчок.
  select() {
    const b = buf(0.07);
    add(b, bandNoise(0.07, () => 2600, 4, 0.0008, 0.012), 0, 1);
    add(b, tone(0.07, () => 1250, 0.001, 0.014), 0, 0.5);
    return finish(b, 0.5);
  },
  // Генератор: «плоп» вверх и щипок.
  generator() {
    const b = buf(0.26);
    add(b, tone(0.15, (t) => 240 + 520 * (1 - Math.exp(-t * 40)), 0.003, 0.05), 0, 0.9);
    add(b, pluck(0.25, note(E5), 0.993), 0.015, 0.35);
    return finish(b, 0.62);
  },
  // Ящик: глухой стук дерева и искорки.
  box() {
    const b = buf(0.6);
    add(b, bandNoise(0.12, () => 420, 1.5, 0.001, 0.03), 0, 1);
    add(b, tone(0.15, (t) => 150 - 50 * t, 0.002, 0.045), 0, 0.8);
    add(b, bell(0.45, note(C6 + 7), 0.2), 0.07, 0.3);
    add(b, bell(0.4, note(E6 + 7), 0.18), 0.12, 0.22);
    return finish(b, 0.7);
  },
  // Монета: два металлических удара.
  coin() {
    const b = buf(0.42);
    add(b, bell(0.4, 1980, 0.22), 0, 0.8);
    add(b, bell(0.35, 2640, 0.18), 0.055, 0.6);
    add(b, bandNoise(0.02, () => 6000, 1, 0.0005, 0.004), 0, 0.3);
    return finish(b, 0.55);
  },
  // Полёт монет: шорох с поднимающимся фильтром.
  whoosh() {
    const sec = 0.32;
    const b = bandNoise(sec, (t) => 500 + 2600 * (t / sec), 1.4, 0.12, 0.08);
    return finish(b, 0.4);
  },
  // Заказ выполнен: арпеджио щипков с колокольчиком.
  order() {
    const b = buf(1.0);
    [C5, E5, G5, C6].forEach((n, i) => {
      add(b, pluck(0.7, note(n), 0.9965), i * 0.08, 0.6);
      add(b, bell(0.6, note(n + 12), 0.25), i * 0.08, 0.18);
    });
    return finish(b, 0.72);
  },
  // Покупка: звон монет и колокольчик кассы.
  purchase() {
    const b = buf(0.85);
    [0, 0.045, 0.1].forEach((at, i) => add(b, bell(0.35, 2100 + i * 280, 0.16), at, 0.45));
    add(b, bell(0.75, note(G5 + 12), 0.45), 0.16, 0.8);
    add(b, bell(0.6, note(C6 + 12), 0.35), 0.16, 0.35);
    return finish(b, 0.7);
  },
  // Новый уровень: быстрая лесенка колокольчиков и аккорд щипков.
  levelup() {
    const b = buf(1.5);
    [C5, E5, G5, C6, E6, G6].forEach((n, i) => add(b, bell(0.7, note(n), 0.3), i * 0.06, 0.4));
    [C5, E5, G5, C6].forEach((n) => add(b, pluck(1.1, note(n), 0.998), 0.38, 0.35));
    add(b, tone(1.1, () => note(C5 - 12), 0.08, 0.45, "tri"), 0.38, 0.25);
    return finish(b, 0.72);
  },
  // Нельзя: два мягких низких тона вниз.
  deny() {
    const b = buf(0.32);
    add(b, tone(0.14, () => note(64), 0.004, 0.05, "tri"), 0, 0.8);
    add(b, tone(0.18, () => note(60), 0.004, 0.06, "tri"), 0.11, 0.8);
    return finish(b, 0.5);
  },
};

mkdirSync(OUT, { recursive: true });
let total = 0;
for (const [name, make] of Object.entries(SFX)) {
  const data = wav(make());
  writeFileSync(join(OUT, `${name}.wav`), data);
  total += data.length;
  console.log(`  ${name}.wav  ${(data.length / 1024).toFixed(1)} КБ`);
}
console.log(`Звуков: ${Object.keys(SFX).length}, ${(total / 1024).toFixed(0)} КБ`);
