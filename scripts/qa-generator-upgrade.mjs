// Улучшение генератора в настоящей игре: игрок 9-го уровня с монетами открывает справку,
// жмёт «Улучшить» — и уровень виден на клетке, переживает перезагрузку, монеты списаны.
//
// Проверяет то, чего не видят тесты модулей: что кнопку можно найти (точка на кнопке справки),
// нажать (не меньше 44 px, в окне), что значок уровня не закрывает картинку генератора
// и что игрок ниже 9-го уровня улучшить не может.
//
//   node scripts/with-server.mjs scripts/qa-generator-upgrade.mjs
//   QA_W=320 QA_H=430 node scripts/with-server.mjs scripts/qa-generator-upgrade.mjs
import { chromium } from "playwright";

const GAME_URL = process.env.GAME_URL ?? "http://127.0.0.1:5174/";
const KEY = "emoji_merge_harbor_state_v2";
const W = Number(process.env.QA_W ?? 390), H = Number(process.env.QA_H ?? 760);
const MIN_TAP = Number(process.env.MIN_TAP ?? 44);
const MAX_BADGE_COVER = Number(process.env.MAX_BADGE_COVER ?? 0.12);

const b = await chromium.launch();
const fails = [];
const check = (ok, msg) => { console.log(`${ok ? "  ok " : "FAIL "} ${msg}`); if (!ok) fails.push(msg); };

// 1. Новая игра — берём её сохранение как основу.
let base, beats;
{
  const ctx = await b.newContext({ viewport: { width: W, height: H } });
  const p = await ctx.newPage();
  await p.goto(GAME_URL);
  await p.waitForTimeout(1500);
  base = JSON.parse(await p.evaluate((k) => localStorage.getItem(k), KEY));
  // Сюжет не должен перекрыть поле: все реплики — уже показаны.
  beats = await p.evaluate(async () => (await import("/src/story/storyData.ts")).STORY_BEATS.map((x) => x.id));
  await ctx.close();
}

async function openWith(level, coins) {
  const s = structuredClone(base);
  s.progState.level = level;
  s.progState.coins = coins;
  const ctx = await b.newContext({ viewport: { width: W, height: H } });
  const p = await ctx.newPage();
  p.setDefaultTimeout(8000);
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  await p.addInitScript(([k, v, beatsJson]) => {
    if (!sessionStorage.getItem("qaSeeded")) {
      localStorage.setItem(k, v);
      localStorage.setItem("tutorialStep", "done");
      localStorage.setItem("shownBeats", beatsJson);
      // Ежедневный бонус уже забран сегодня — иначе его окно закроет поле.
      localStorage.setItem("lastDailyBonus", String(Date.now()));
      sessionStorage.setItem("qaSeeded", "1");
    }
  }, [KEY, JSON.stringify(s), JSON.stringify(beats)]);
  await p.goto(GAME_URL);
  await p.waitForTimeout(1200);
  // Вернувшийся игрок попадает в меню: «Продолжить», потом «Играть», если есть хаб.
  for (const name of [/Продолжить/, /Играть|К заказам|На поле/]) {
    if (await p.locator("[data-grid-cell-index]").count()) break;
    const btn = p.getByRole("button", { name }).first();
    if (await btn.count()) { await btn.click(); await p.waitForTimeout(700); }
  }
  if (!(await p.locator("[data-grid-cell-index]").count())) {
    const play = p.locator('[data-tut="play"]');
    if (await play.count()) { await play.click(); await p.waitForTimeout(700); }
  }
  // Окна «Новый генератор» (уровень игрока выдал генераторы) закрываем «Продолжить».
  for (let i = 0; i < 6; i++) {
    const cont = p.getByRole("button", { name: "Продолжить", exact: true });
    if (!(await cont.count()) || !(await p.locator("[data-grid-cell-index]").count())) break;
    await cont.first().click();
    await p.waitForTimeout(500);
  }
  return { ctx, p, errors };
}

const saved = (p) => p.evaluate((k) => JSON.parse(localStorage.getItem(k)), KEY);
const genCell = (s) => s.gameState.grid.find((c) => c.cellType === "generator");

// 2. Игрок 8-го уровня: улучшать нельзя, точки нет.
{
  const { ctx, p } = await openWith(8, 5000);
  check(await p.locator("[data-grid-cell-index]").count() > 0, `${W}×${H}: игрок 8-го уровня на поле`);
  check(await p.locator("[data-gen-upgrade-ready]").count() === 0, "8-й уровень: точки «можно улучшить» нет");
  await p.getByLabel(/Информация о выделенной клетке/).click();
  await p.waitForTimeout(300);
  const btn = p.locator("[data-gen-upgrade]").first();
  check(await btn.count() === 1 && (await btn.isDisabled()), "8-й уровень: кнопка улучшения есть, но не нажимается");
  check(/с уровня 9/.test(await btn.innerText().catch(() => "")), `8-й уровень: подпись говорит, с какого уровня (${await btn.innerText().catch(() => "")})`);
  await ctx.close();
}

// 3. Игрок 9-го уровня с монетами: улучшает.
{
  const { ctx, p, errors } = await openWith(9, 1000);
  check(await p.locator("[data-gen-upgrade-ready]").count() === 1, "9-й уровень: на кнопке справки точка «можно улучшить»");
  await p.getByLabel(/Информация о выделенной клетке/).click();
  await p.waitForTimeout(300);
  const btn = p.locator("[data-gen-upgrade]").first();
  const r = await btn.boundingBox();
  check(!!r && r.height >= MIN_TAP && r.width >= MIN_TAP, `кнопка «Улучшить» не меньше ${MIN_TAP} px (${r ? `${Math.round(r.width)}×${Math.round(r.height)}` : "нет"})`);
  await btn.scrollIntoViewIfNeeded();
  const r2 = await btn.boundingBox();
  check(!!r2 && r2.y >= 0 && r2.y + r2.height <= H, "кнопка «Улучшить» докручивается в окно");
  if (process.env.QA_SHOT) await p.screenshot({ path: `${process.env.QA_SHOT}/gen-upgrade-modal-${W}x${H}.png` });
  const label = await btn.innerText();
  const cost = Number(label.match(/(\d+)\s*монет/)?.[1]);
  await btn.click();
  await p.waitForTimeout(600);
  const s = await saved(p);
  check(genCell(s)?.genLevel === 2, `уровень генератора в сохранении 2 (${genCell(s)?.genLevel})`);
  check(s.progState.coins === 1000 - cost, `списано ${cost} монет (осталось ${s.progState.coins})`);
  await p.keyboard.press("Escape").catch(() => {});
  await p.getByLabel("Закрыть").first().click().catch(() => {});
  await p.waitForTimeout(300);
  if (process.env.QA_SHOT) await p.screenshot({ path: `${process.env.QA_SHOT}/gen-level-badge-${W}x${H}.png` });
  const badge = p.locator("[data-gen-level='2']");
  check(await badge.count() === 1, "на клетке генератора значок уровня 2");
  // Значок не закрывает картинку: доля площади картинки под значком.
  // Мерим по нарисованным пикселям, а не по рамке img: угол квадратной рамки у круглого
  // рисунка прозрачный, и значок там ничего не закрывает. Считаем долю непрозрачных
  // пикселей рисунка, оказавшихся под значком, и для сравнения — долю рамки.
  const cover = await p.evaluate(async () => {
    const bd = document.querySelector("[data-gen-level]");
    const img = bd?.closest("[data-grid-cell-index]")?.querySelector("img");
    if (!bd || !img) return null;
    await img.decode().catch(() => {});
    const a = bd.getBoundingClientRect(), c = img.getBoundingClientRect();
    const ix = Math.max(0, Math.min(a.right, c.right) - Math.max(a.left, c.left));
    const iy = Math.max(0, Math.min(a.bottom, c.bottom) - Math.max(a.top, c.top));
    const W = Math.round(c.width * 4), H = Math.round(c.height * 4);
    const cv = Object.assign(document.createElement("canvas"), { width: W, height: H });
    const g = cv.getContext("2d");
    // object-contain: рисунок вписан по центру рамки.
    const k = Math.min(W / img.naturalWidth, H / img.naturalHeight);
    const dw = img.naturalWidth * k, dh = img.naturalHeight * k;
    g.drawImage(img, (W - dw) / 2, (H - dh) / 2, dw, dh);
    const px = g.getImageData(0, 0, W, H).data;
    let total = 0, under = 0;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      if (px[(y * W + x) * 4 + 3] < 40) continue;
      total++;
      const vx = c.left + x / 4, vy = c.top + y / 4;
      if (vx >= a.left && vx <= a.right && vy >= a.top && vy <= a.bottom) under++;
    }
    return { share: total ? under / total : 1, box: (ix * iy) / (c.width * c.height), fs: parseFloat(getComputedStyle(bd).fontSize) };
  });
  check(!!cover && cover.share <= MAX_BADGE_COVER, `значок уровня закрывает ${cover ? Math.round(cover.share * 100) : "?"}% рисунка генератора (порог ${Math.round(MAX_BADGE_COVER * 100)}%; рамки img — ${cover ? Math.round(cover.box * 100) : "?"}%)`);
  check(!!cover && cover.fs >= 11, `кегль значка ${cover?.fs} px, не меньше 11`);
  // Тап по улучшенному генератору выдаёт предмет, ошибок нет.
  const gi = s.gameState.grid.findIndex((c) => c.cellType === "generator");
  await p.locator(`[data-grid-cell-index="${gi}"]`).click();
  await p.waitForTimeout(400);
  const after = await saved(p);
  check(after.gameState.grid.filter((c) => c.cellType === "item").length > s.gameState.grid.filter((c) => c.cellType === "item").length, "улучшенный генератор выдаёт предмет");
  // Перезагрузка — уровень на месте.
  await p.reload();
  await p.waitForTimeout(1200);
  check(genCell(await saved(p))?.genLevel === 2, "уровень генератора переживает перезагрузку");
  check(errors.length === 0, `ошибок страницы нет${errors.length ? ": " + errors[0] : ""}`);
  await ctx.close();
}

await b.close();
console.log(fails.length ? `\n${fails.length} провал(ов)` : "\nУлучшение генератора работает");
process.exit(fails.length ? 1 : 0);
