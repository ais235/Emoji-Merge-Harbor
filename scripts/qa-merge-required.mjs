// Слияние в merge-игре обязательно: тапами по генератору заказ не закрыть.
//
// Слепая зона, за которую заплачено 4 декабря 2026. Все 216 сцен проверки раскладки были
// зелёными, обучение проходилось ботом, бот карьеры доходил до финала — и ни одна проверка
// не играла так, как играет живой новичок: тапает генератор и несёт готовое. Независимый
// прогон сделал за три минуты 399 тапов, 0 слияний и сдал 23 заказа. Причина — минимум
// окна уровней в заказе равнялся единице (src/utils/sessionGridProgress.ts).
//
// Бот здесь умеет ровно две вещи: тапнуть генератор и нажать «Отдать». Перетаскивать —
// то есть сливать — он не умеет вообще. Сколько заказов он сдал, столько игра и разрешает
// пройти мимо своей главной механики.
//
// Ноль не требуется: генератор нарочно иногда выдаёт сразу вторую ступень (12%) и третью (3%),
// так что одиночная удача допустима. Порог — сколько заказов прощается.
//
//   node scripts/with-server.mjs scripts/qa-merge-required.mjs
//   QA_SECONDS=180 MAX_ORDERS=0 node scripts/with-server.mjs scripts/qa-merge-required.mjs
import { chromium } from "playwright";

const URL = process.env.GAME_URL ?? "http://127.0.0.1:5174/";
const W = Number(process.env.QA_W ?? 390);
const H = Number(process.env.QA_H ?? 760);
const SECONDS = Number(process.env.QA_SECONDS ?? 90);
/** Сколько сданных без слияния заказов прощается: это удача на смешанной выдаче, не дыра. */
const MAX_ORDERS = Number(process.env.MAX_ORDERS ?? 2);
const KEY = "emoji_merge_harbor_state_v2";

const b = await chromium.launch();
const p = await b.newPage({ viewport: { width: W, height: H } });
const errors = [];
p.on("pageerror", (e) => errors.push(e.message));

const fails = [];
const check = (ok, msg) => {
  console.log(`${ok ? "  ok " : "FAIL "} ${msg}`);
  if (!ok) fails.push(msg);
};

await p.goto(URL);
await p.waitForTimeout(1400);
check((await p.locator("[data-grid-cell-index]").count()) > 0, "новый игрок сразу на поле");

/** Клетки с генератором — читаются из состояния, а не угадываются по картинке. */
const generators = async () =>
  p.evaluate((k) => {
    const s = JSON.parse(localStorage.getItem(k) ?? "null");
    if (!s) return [];
    return s.gameState.grid
      .map((c, i) => (c.cellType === "generator" ? i : -1))
      .filter((i) => i >= 0);
  }, KEY);

/**
 * Что заказы просят прямо сейчас: без этого не отличить «нечего слить» от «слить не нужно».
 * Уровень берётся из id предмета (`hl2` → 2): в сохранении у требования лежит только itemId.
 */
const requested = async () =>
  p.evaluate((k) => {
    const s = JSON.parse(localStorage.getItem(k) ?? "null");
    return (s?.gameState?.orders ?? []).flatMap((o) =>
      (o.requirements ?? []).map((r) => ({
        itemId: r.itemId,
        level: r.itemLevel ?? Number((String(r.itemId).match(/(\d+)$/) ?? [])[1] ?? NaN),
      }))
    );
  }, KEY);

/** Сданные заказы и слияния — из счётчиков игры, а не из своих кликов: клик мог не дойти. */
const counters = async () =>
  p.evaluate((k) => {
    const s = JSON.parse(localStorage.getItem(k) ?? "null");
    const dq = JSON.parse(localStorage.getItem("dailyQuests") ?? "null");
    return {
      orders: s?.ordersCompleted ?? 0,
      merges: dq?.progress?.dq_merges ?? 0,
    };
  }, KEY);

let gens = await generators();
check(gens.length > 0, `генератор на поле найден (${gens.length})`);

const first = await requested();
check(
  first.length > 0 && first.every((r) => r.level >= 2),
  `первый заказ нового игрока просит не ниже второй ступени: ${
    first.map((r) => `${r.itemId}×${r.level}`).join(", ") || "заказов нет"
  }`
);

let taps = 0;
let clicks = 0;
const t0 = Date.now();

while (Date.now() - t0 < SECONDS * 1000) {
  // Сдать всё, что уже собралось само: это и есть измеряемая дыра.
  const give = p.locator('[data-tut="deliver"]');
  while (await give.count()) {
    await give.first().click({ force: true }).catch(() => {});
    clicks += 1;
    await p.waitForTimeout(500);
  }

  // Окна (сюжет, повышение уровня) закрываются, иначе бот встанет на первом же.
  const close = p.locator('button[aria-label="Закрыть"], [data-action="dialog-next"]');
  if (await close.count()) {
    await close
      .first()
      .click({ force: true })
      .catch(() => {});
    await p.waitForTimeout(250);
  }

  if (gens.length === 0) gens = await generators();
  for (const i of gens) {
    const cell = p.locator(`[data-grid-cell-index="${i}"]`);
    if (await cell.count()) {
      await cell.click({ force: true, timeout: 2000 }).catch(() => {});
      taps += 1;
    }
  }
  await p.waitForTimeout(120);
}

const { orders: delivered, merges } = await counters();
const now = await requested();

console.log(
  `
  тапов ${taps}, нажатий «Отдать» ${clicks}, сдано заказов ${delivered}, слияний ${merges}` +
    ` за ${SECONDS} с; заказы просят: ${now.map((r) => `${r.itemId}(ур.${r.level})`).join(", ") || "—"}`
);

check(
  delivered <= MAX_ORDERS,
  `без слияний сдано ${delivered} ${delivered === 1 ? "заказ" : "заказов"} (прощается ${MAX_ORDERS}) — ` +
    "в merge-игре слияние должно быть обязательным"
);
check(merges === 0, `бот действительно не сливал (счётчик слияний ${merges})`);
check(taps > 20, `бот действительно тапал (${taps}) — иначе проверка зелёная от бездействия`);
const minRequested = now.length ? Math.min(...now.map((r) => r.level).filter(Number.isFinite)) : null;
if (minRequested !== null) {
  check(minRequested >= 2, `заказы просят не ниже второй ступени (минимум ${minRequested})`);
}

check(errors.length === 0, `ошибок страницы нет${errors.length ? `: ${errors[0]}` : ""}`);

await b.close();
console.log(fails.length === 0 ? "\nСлияние обязательно." : `\nПровалено: ${fails.length}`);
process.exit(fails.length === 0 ? 0 : 1);
