// Обучение проходится, ничего не читая.
//
// Бот умеет ровно две вещи: нажать на подсвеченное (`data-tut-active`) и перетащить
// с подсвеченного на подсвеченное (`data-tut-from` → `data-tut-to`). Если он дошёл
// до конца обучения — его пройдёт и игрок, заклеивший все подсказки.
//
// Заодно проверяет: новый игрок попадает сразу на поле, подписи руки не длиннее
// 9 слов, рука не пропадает дольше чем на 8 секунд, ошибок страницы нет.
//
//   node scripts/with-server.mjs scripts/qa-onboarding.mjs
//   QA_W=360 QA_H=487 node scripts/with-server.mjs scripts/qa-onboarding.mjs
import { chromium } from 'playwright';

// QA_LANG=de … — другой язык; без него игра сама берёт язык браузера (английский).
const URL = (process.env.GAME_URL ?? 'http://127.0.0.1:5174/') + (process.env.QA_LANG ? `?lang=${process.env.QA_LANG}` : '');
const W = Number(process.env.QA_W ?? 390), H = Number(process.env.QA_H ?? 760);
const MAX_WORDS = Number(process.env.MAX_WORDS ?? 9);
const LIMIT_MS = 120_000, STALL_MS = 8_000;

const b = await chromium.launch();
const p = await b.newPage({ viewport: { width: W, height: H } });
const errors = [];
p.on('pageerror', e => errors.push(e.message));
const fails = [];
const check = (ok, msg) => { console.log(`${ok ? '  ok ' : 'FAIL '} ${msg}`); if (!ok) fails.push(msg); };

await p.goto(URL);
// Ждём по условию: холодный dev-сервер собирает модули дольше любой круглой паузы.
// Стартовый экран вместо поля по-прежнему провал — поле само не появится.
await p.waitForSelector('[data-grid-cell-index]', { timeout: 60_000 }).catch(() => {});
await p.waitForTimeout(600);
check(await p.locator('[data-grid-cell-index]').count() > 0, 'новый игрок сразу на поле, без стартового экрана');

const step = () => p.evaluate(() => localStorage.getItem('tutorialStep'));
const center = async loc => { const r = await loc.boundingBox(); return r && { x: r.x + r.width / 2, y: r.y + r.height / 2 }; };
// Нажимаем, как игрок: по точке, которую видно в окне. `locator.click()` сам прокручивает
// к цели, и тест проходил, пока «Забрать!» бонуса на 568×260 лежала под краем окна.
// Цель вне окна или накрыта чужим — это дефект, а не повод прокрутить.
const hidden = [];
const seen = async (loc, what) => {
  const c = await center(loc);
  if (!c) return null;
  const ok = c.x >= 0 && c.y >= 0 && c.x < W && c.y < H &&
    await loc.evaluate((el, { x, y }) => { const t = document.elementFromPoint(x, y); return !!t && (el === t || el.contains(t) || t.contains(el)); }, c);
  if (!ok) { hidden.push(`${what} (${Math.round(c.x)},${Math.round(c.y)}) на шаге «${steps.at(-1)}»`); return null; }
  return c;
};
const captions = new Set();
const steps = [];
const t0 = Date.now();
let lastAction = Date.now();
let actions = 0;

while (Date.now() - t0 < LIMIT_MS) {
  const s = await step();
  if (steps.at(-1) !== s) steps.push(s);
  if (s === 'done') break;
  for (const c of await p.locator('.tut-caption span').allInnerTexts()) captions.add(c.trim());

  const from = p.locator('[data-tut-from]').first();
  const to = p.locator('[data-tut-to]').first();
  const tap = p.locator('[data-tut-active], [data-tut-fallback]').first();
  if (await from.count() && await to.count()) {
    const a = await seen(from, 'начало перетаскивания'), z = await seen(to, 'цель перетаскивания');
    if (!a || !z) break;
    {
      await p.mouse.move(a.x, a.y);
      await p.mouse.down();
      await p.mouse.move((a.x + z.x) / 2, (a.y + z.y) / 2, { steps: 4 });
      await p.mouse.move(z.x, z.y, { steps: 4 });
      await p.mouse.up();
      lastAction = Date.now(); actions++;
    }
  } else if (await p.locator('[data-tut-active]').count()) {
    const a = await seen(p.locator('[data-tut-active]').first(), 'подсвеченная кнопка');
    if (!a) break;
    await p.mouse.click(a.x, a.y); lastAction = Date.now(); actions++;
  } else if (await p.locator('.tut-layer').count() === 0 && await tap.count()) {
    // Рука спрятана за окном — окно закрывает его же кнопка (её рука и показывает).
    const a = await seen(tap, 'кнопка окна поверх руки');
    if (!a) break;
    await p.mouse.click(a.x, a.y); lastAction = Date.now(); actions++;
  }
  if (Date.now() - lastAction > STALL_MS) break;
  await p.waitForTimeout(250);
}

const final = await step();
if (final !== 'done') {
  // Тест, который не дошёл, показывает, где встал: снимок и что было подсвечено.
  await p.screenshot({ path: `qa-shots/onboarding-stall-${W}x${H}.png` }).catch(() => {});
  console.log('  подсвечено:', await p.evaluate(() => ['data-tut-active', 'data-tut-from', 'data-tut-to', 'data-tut-fallback']
    .map(a => `${a}=${document.querySelectorAll(`[${a}]`).length}`).join(' ')));
  // И что просят заказы против того, что лежит на поле: без этого «бот встал» не отличить
  // от «рука ведёт не туда» (сливает то, что заказ просит в двух экземплярах).
  console.log('  заказы и поле:', await p.evaluate(() => {
    const s = JSON.parse(localStorage.getItem('emoji_merge_harbor_state_v2') ?? '{}');
    const need = (s.gameState?.orders ?? []).map(o => o.requirements.map(r => `${r.itemId}×${r.count}`).join('+')).join(' | ');
    const have = {};
    for (const c of s.gameState?.grid ?? []) if (c.cellType === 'item' && c.item) have[c.item + (c.bubbled ? '(пузырь)' : '')] = (have[c.item + (c.bubbled ? '(пузырь)' : '')] ?? 0) + 1;
    return `просят ${need}; на поле ${JSON.stringify(have)}; монет ${s.progState?.coins}`;
  }));
}
console.log(`  шаги: ${steps.join(' → ')}; действий бота: ${actions}; ${Math.round((Date.now() - t0) / 1000)} с`);
check(hidden.length === 0, `всё, куда ведёт рука, видно в окне${hidden.length ? ': ' + hidden.join('; ') : ''}`);
check(final === 'done', `обучение пройдено ботом до конца (остановился на «${final}»)`);
const purchased = await p.evaluate(() => JSON.parse(localStorage.getItem('emoji_merge_harbor_state_v2') ?? '{}')?.progState?.purchasedUpgrades ?? []);
check(purchased.length > 0, `обучение заканчивается первой покупкой мебели (${purchased.join(', ') || 'нет'})`);
// Путь новичка в аналитике (docs/analitika.md): каждый шаг — одно событие, по порядку.
const log = await p.evaluate(() => JSON.parse(localStorage.getItem('emh_events_v1') ?? '[]'));
const way = log.filter(e => e.name.startsWith('tutorial_')).map(e => e.params.step ?? `${e.name}:${e.params.skipped}`).join(' ');
check(way === 'merge deliver decorate tutorial_complete:false', `аналитика видит шаги обучения: ${way}`);
for (const n of ['first_merge', 'first_order', 'first_repair']) check(log.filter(e => e.name === n).length === 1, `${n} — ровно одно`);
for (const c of captions) check(c.split(/\s+/).filter(w => /[\p{L}\d]/u.test(w)).length <= MAX_WORDS, `подпись не длиннее ${MAX_WORDS} слов: «${c}»`);
check(captions.size > 0, 'подписи к руке были');
check(errors.length === 0, `без ошибок страницы${errors.length ? ': ' + errors.join('; ') : ''}`);
await b.close();
process.exit(fails.length ? 1 : 0);
