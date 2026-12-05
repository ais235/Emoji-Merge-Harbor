/**
 * Снимки экранов для оценки готовности: `node scripts/with-server.mjs scripts/qa-shots.mjs`.
 *
 * Нужен, чтобы смотреть на игру, а не на вывод проверок. Проверки видят только
 * то, на что их послали; снимок показывает то, на что никто не смотрел.
 *
 * Окно по умолчанию — телефон 390×760; QA_W/QA_H переопределяют.
 */
import { chromium } from "playwright";
import { mkdirSync } from "node:fs";

const URL = process.env.GAME_URL ?? "http://127.0.0.1:5174/";
const OUT = process.env.QA_SHOTS ?? "qa-shots/ocenka";
const KEY = "emoji_merge_harbor_state_v2";
const W = Number(process.env.QA_W ?? 390);
const H = Number(process.env.QA_H ?? 760);

mkdirSync(OUT, { recursive: true });

const b = await chromium.launch();
const ctx = await b.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 2 });
const p = await ctx.newPage();

const shot = async (name) => {
  await p.waitForTimeout(500);
  await p.screenshot({ path: `${OUT}/${name}-${W}x${H}.png` });
  console.log(`  снято  ${name}`);
};

// 1. Новый игрок: что он видит в первую секунду.
await p.goto(URL);
await p.waitForTimeout(1600);
await shot("01-pervyy-ekran");

// 2. Поле с генератором: полоска зарядов, обучение.
const tap = async (sel) => {
  const el = p.locator(sel).first();
  if (await el.count()) { await el.click(); await p.waitForTimeout(700); return true; }
  return false;
};
await tap('[data-tut="play"]');
await tap('[data-action="play"]');
await shot("02-pole-obuchenie");

// 5. Настройки: титры и версия.
await tap('[data-action="settings"]');
await shot("05-nastroyki");

await b.close();
console.log(`\nснимки в ${OUT}`);
