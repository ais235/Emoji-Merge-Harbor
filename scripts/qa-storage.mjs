// Склад и продажа в настоящей игре: до кухни склада нет и на его месте справка; с кухни —
// кнопка склада, «На склад» и «Продать» в карточке предмета, докупка места, возврат на поле,
// всё переживает перезагрузку. Кнопка склада не удлиняет полосу заказов (она стоит на месте
// справки, а справка переехала в окно «!»).
//
//   node scripts/with-server.mjs scripts/qa-storage.mjs
//   QA_W=320 QA_H=430 node scripts/with-server.mjs scripts/qa-storage.mjs
import { chromium } from "playwright";

const GAME_URL = process.env.GAME_URL ?? "http://127.0.0.1:5174/";
const KEY = "emoji_merge_harbor_state_v2";
const W = Number(process.env.QA_W ?? 390), H = Number(process.env.QA_H ?? 760);
const MIN_TAP = Number(process.env.MIN_TAP ?? 44);
const LVL = 5; // кухня: склад открывается здесь (src/storage.ts, STORAGE_FROM_LEVEL = уровень кухни из таблицы прогрессии)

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

async function openWith(level, coins, patch) {
  const s = structuredClone(base);
  s.progState.level = level;
  s.progState.coins = coins;
  if (patch) patch(s);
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
// Предмет второй ступени на первую пустую клетку, чтобы было что убирать и продавать.
const withItem = (s) => {
  const i = s.gameState.grid.findIndex((c) => c.cellType === "empty");
  s.gameState.grid[i] = { cellType: "item", item: "hl2", itemLevel: 2, chainId: "hall_tea", boxItem: null, boxItemLevel: 0, boxChainId: null, boxIsGenerator: false, boxGeneratorId: null };
  return i;
};
const ordersH = (p) => p.locator(".game-orders").evaluate((e) => e.getBoundingClientRect().height);
const big = async (loc, what) => {
  await loc.scrollIntoViewIfNeeded();
  const r = await loc.boundingBox();
  check(!!r && r.width >= MIN_TAP && r.height >= MIN_TAP && r.y >= 0 && r.y + r.height <= H, `${what}: не меньше ${MIN_TAP} px и в окне (${r ? `${Math.round(r.width)}×${Math.round(r.height)} @${Math.round(r.y)}` : "нет"})`);
};

// 1. До кухни: склада нет, справка на месте.
let hBefore;
{
  const { ctx, p } = await openWith(LVL - 1, 1000, withItem);
  check(await p.locator("[data-grid-cell-index]").count() > 0, `${W}×${H}: игрок ${LVL - 1}-го уровня на поле`);
  check(await p.locator("[data-storage-button]").count() === 0, "до кухни кнопки склада нет");
  check(await p.getByRole("button", { name: "Справка по игре" }).count() === 1, "до кухни справка сбоку на месте");
  hBefore = await ordersH(p);
  await ctx.close();
}

// 2. С кухни: склад, продажа, докупка, перезагрузка.
{
  let idx;
  const { ctx, p, errors } = await openWith(LVL, 1000, (s) => { idx = withItem(s); });
  const sb = p.locator("[data-storage-button]");
  check(await sb.count() === 1, "с кухни есть кнопка склада");
  check(/0 из 2/.test((await sb.getAttribute("aria-label")) ?? ""), `склад пуст, мест 2 (${await sb.getAttribute("aria-label")})`);
  const hAfter = await ordersH(p);
  check(Math.abs(hAfter - hBefore) < 1, `полоса заказов не выросла (${Math.round(hBefore)} → ${Math.round(hAfter)} px)`);
  await big(sb, "кнопка склада");
  if (process.env.QA_SHOT) await p.screenshot({ path: `${process.env.QA_SHOT}/storage-button-${W}x${H}.png` });

  // Выделить предмет → «!» → «На склад».
  await p.locator(`[data-grid-cell-index="${idx}"]`).click();
  await p.waitForTimeout(250);
  await p.getByLabel(/Информация о выделенной клетке/).click();
  await p.waitForTimeout(300);
  const store = p.locator(`[data-item-store="${idx}"]`);
  check(await store.count() === 1, "в карточке предмета есть «На склад»");
  await big(store, "«На склад»");
  await big(p.locator(`[data-item-sell="${idx}"]`), "«Продать»");
  if (process.env.QA_SHOT) await p.screenshot({ path: `${process.env.QA_SHOT}/storage-item-actions-${W}x${H}.png` });
  await store.click();
  await p.waitForTimeout(400);
  let s = await saved(p);
  check(s.gameState.storage?.join() === "hl2" && s.gameState.grid[idx].cellType === "empty", `предмет на складе, клетка пуста (${s.gameState.storage})`);

  // Склад: докупить место, достать предмет.
  await sb.click();
  await p.waitForTimeout(300);
  const buy = p.locator("[data-storage-buy]");
  await big(buy, "«Ещё место»");
  await buy.click();
  await p.waitForTimeout(300);
  s = await saved(p);
  check(s.gameState.storageSlots === 3 && s.progState.coins === 900, `место докуплено за 100 (мест ${s.gameState.storageSlots}, монет ${s.progState.coins})`);
  const slot = p.locator('[data-storage-slot="0"]');
  await big(slot, "предмет на складе");
  if (process.env.QA_SHOT) await p.screenshot({ path: `${process.env.QA_SHOT}/storage-modal-${W}x${H}.png` });
  await slot.click();
  await p.waitForTimeout(300);
  s = await saved(p);
  const back = s.gameState.grid.findIndex((c) => c.item === "hl2");
  check(s.gameState.storage.length === 0 && back >= 0, `предмет вернулся на поле (клетка ${back})`);
  await p.getByLabel("Закрыть").first().click();
  await p.waitForTimeout(250);

  // Продать вернувшийся предмет.
  await p.locator(`[data-grid-cell-index="${back}"]`).click();
  await p.waitForTimeout(250);
  await p.getByLabel(/Информация о выделенной клетке/).click();
  await p.waitForTimeout(300);
  await p.locator(`[data-item-sell="${back}"]`).click();
  await p.waitForTimeout(400);
  s = await saved(p);
  check(s.gameState.grid[back].cellType === "empty" && s.progState.coins === 901, `продано за 1 монету (монет ${s.progState.coins})`);

  // Ценный предмет (5-я ступень) продаётся только вторым нажатием.
  {
    await p.evaluate(([k, i]) => {
      const st = JSON.parse(localStorage.getItem(k));
      st.gameState.grid[i] = { ...st.gameState.grid[i], cellType: "item", item: "hl5", itemLevel: 5, chainId: "hall_tea" };
      localStorage.setItem(k, JSON.stringify(st));
    }, [KEY, back]);
    await p.reload();
    await p.waitForTimeout(1200);
    for (const name of [/Продолжить/, /Играть|К заказам|На поле/]) {
      if (await p.locator("[data-grid-cell-index]").count()) break;
      const bt = p.getByRole("button", { name }).first();
      if (await bt.count()) { await bt.click(); await p.waitForTimeout(700); }
    }
    await p.locator(`[data-grid-cell-index="${back}"]`).click();
    await p.waitForTimeout(250);
    await p.getByLabel(/Информация о выделенной клетке/).click();
    await p.waitForTimeout(300);
    const sell = p.locator(`[data-item-sell="${back}"]`);
    await sell.click();
    await p.waitForTimeout(300);
    s = await saved(p);
    check(s.gameState.grid[back].item === "hl5", "первое нажатие «Продать» на 5-й ступени не продаёт, а переспрашивает");
    const fits = await sell.evaluate((e) => e.scrollWidth <= e.clientWidth + 1);
    check(fits, `переспрос «${(await sell.innerText()).trim()}» помещается в кнопку`);
    await sell.click();
    await p.waitForTimeout(400);
    s = await saved(p);
    check(s.gameState.grid[back].cellType === "empty" && s.progState.coins === 909, `второе нажатие продаёт за 8 (монет ${s.progState.coins})`);
  }

  // Справка доступна из окна «!».
  await p.getByLabel(/Информация о выделенной клетке/).click();
  await p.waitForTimeout(300);
  const help = p.getByRole("button", { name: "Справка по игре" });
  check(await help.count() === 1, "справка по игре открывается из окна «!»");
  if (await help.count()) await big(help.first(), "«Справка по игре» в окне");
  await p.keyboard.press("Escape").catch(() => {});

  // Перезагрузка: докупленное место на месте.
  await p.reload();
  await p.waitForTimeout(1200);
  s = await saved(p);
  check(s.gameState.storageSlots === 3, `после перезагрузки мест 3 (${s.gameState.storageSlots})`);
  check(errors.length === 0, `ошибок страницы нет${errors.length ? ": " + errors[0] : ""}`);
  await ctx.close();
}

await b.close();
console.log(fails.length ? `\n${fails.length} провал(ов)` : "\nСклад и продажа работают");
process.exit(fails.length ? 1 : 0);
