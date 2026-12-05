// Финал достижим из игры и показывается ровно один раз.
//
// Сохранение «конец кафе, куплена вся мебель первого акта, кроме одного предмета сада». Тест покупает
// последний предмет так, как это делает игрок (комната → «Купить»), возвращается домой,
// проходит накопившиеся сюжетные сцены и ждёт финал. Потом перезагрузка — финала нет,
// на фасаде «Кафе снова открыто!».
//
//   node scripts/with-server.mjs scripts/qa-finale.mjs
//   QA_W=844 QA_H=320 node scripts/with-server.mjs scripts/qa-finale.mjs
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';

const URL = process.env.GAME_URL ?? 'http://127.0.0.1:5174/';
const W = Number(process.env.QA_W ?? 390), H = Number(process.env.QA_H ?? 760);
mkdirSync('qa-shots', { recursive: true });
const fails = [];
const check = (ok, msg) => { console.log(`${ok ? '  ok ' : 'FAIL '} ${msg}`); if (!ok) fails.push(msg); };

const b = await chromium.launch();
const p = await b.newPage({ viewport: { width: W, height: H } });
const errors = [];
p.on('pageerror', e => errors.push(e.message));
await p.goto(URL, { timeout: 90_000 });
await p.waitForSelector('[data-grid-cell-index]');
await p.waitForTimeout(800);
const LAST = 'garden_pond';
await p.evaluate(async last => {
  const key = 'emoji_merge_harbor_state_v2';
  const save = JSON.parse(localStorage.getItem(key));
  const { UPGRADES, HUB_ZONES } = await import('/src/progressionData.ts');
  const { progressZoneId } = await import('/src/types.ts');
  // Финал — первого акта (кафе). Уровень — конец кафе: с 25 зонами на 70-м открыто 18 комнат,
  // и их сцен накапливалось больше, чем тест закрывает (05.12.2026).
  const cafe = new Set(HUB_ZONES.filter(z => z.act === 1).map(z => progressZoneId(z.id)));
  const visual = UPGRADES.filter(u => u.effectType === 'visual' && cafe.has(u.zone));
  save.progState.level = Math.max(...visual.map(u => u.requiredLevel));
  save.progState.coins = visual.find(u => u.id === last).cost + 10;
  save.progState.purchasedUpgrades = visual.map(u => u.id).filter(id => id !== last);
  save.progState.unlockedZones = ['hall', 'kitchen', 'bedroom', 'bathroom', 'terrace', 'office', 'lounge', 'secret_room', 'garden'];
  localStorage.setItem(key, JSON.stringify(save));
  localStorage.setItem('tutorialStep', 'done');
  localStorage.setItem('lastDailyBonus', String(Date.now()));
}, LAST);
await p.reload();
await p.getByRole('button', { name: /Продолжить/ }).click();
await p.waitForTimeout(600);

// Сцены, накопившиеся за «пропущенные» уровни, закрываем их же первой кнопкой.
const drainDialogs = async () => {
  for (let i = 0; i < 40; i++) {
    if (await p.locator('.finale').count()) return;
    const fb = p.locator('.dm-choice[data-tut-fallback]');
    if (await fb.count()) { await fb.first().click(); await p.waitForTimeout(350); } else return;
  }
};
await drainDialogs();
check(!(await p.locator('.finale').count()), 'финала нет, пока куплено не всё');

await p.locator('[data-tut="room-garden"]').click();
await p.waitForTimeout(700);
await p.locator('[data-tut="buy"]').first().click();
await p.waitForTimeout(700);
await p.locator('.ds-pill-home').first().click();
await p.waitForTimeout(800);
await drainDialogs();
await p.waitForSelector('.finale', { timeout: 8000 }).catch(() => {});
check(await p.locator('.finale').count() === 1, 'после последней покупки на «Доме» показан финал');
check(await p.locator('.dm-overlay').count() === 0, 'финал не открыт одновременно с сюжетным окном');
await p.waitForTimeout(2600);
await p.screenshot({ path: `qa-shots/finale-${W}x${H}.png` });
const btn = p.getByRole('button', { name: /Продолжить играть/ });
const box = await btn.boundingBox();
check(box && box.y + box.height <= H && box.height >= 44, 'кнопка «Продолжить играть» на экране и не меньше 44 px');
await btn.click();
await p.waitForTimeout(500);
check(!(await p.locator('.finale').count()), 'финал закрывается');

await p.reload();
await p.getByRole('button', { name: /Продолжить/ }).click();
await p.waitForTimeout(1200);
check(!(await p.locator('.finale').count()), 'после перезагрузки финал не повторяется');
check((await p.locator('.hub-hero__chip').innerText()).includes('открыто'), 'на фасаде — «Кафе снова открыто!»');
check(errors.length === 0, `без ошибок страницы${errors.length ? ': ' + errors.join('; ') : ''}`);
await b.close();
process.exit(fails.length ? 1 : 0);
