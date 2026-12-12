// Ни одного битого ассета: обходит все комнаты, сюжетное окно и финал, ловит 404 и
// картинки, которые не загрузились (naturalWidth = 0). Нужен после любых
// переименований и перекодировок в public/.
//   node scripts/with-server.mjs scripts/qa-assets.mjs
import { chromium } from 'playwright';
const URL = process.env.GAME_URL ?? 'http://127.0.0.1:5174/';
const b = await chromium.launch();
const p = await b.newPage({ viewport: { width: 520, height: 900 } });
const bad = new Set();
p.on('response', r => { if (r.status() >= 400) bad.add(`${r.status()} ${new globalThis.URL(r.url()).pathname}`); });
const broken = async where => {
  for (const src of await p.evaluate(() => [...document.images].filter(i => i.complete && i.naturalWidth === 0 && i.src).map(i => new URL(i.src).pathname)))
    bad.add(`битая картинка ${src} (${where})`);
};
await p.goto(URL, { timeout: 90_000 });
await p.waitForSelector('[data-grid-cell-index]'); await p.waitForTimeout(1000); await broken('поле');
await p.evaluate(async () => {
  const key = 'emoji_merge_harbor_state_v2';
  const save = JSON.parse(localStorage.getItem(key));
  const { UPGRADES } = await import('/src/progressionData.ts');
  save.progState.level = 70;
  save.progState.purchasedUpgrades = UPGRADES.filter(u => u.effectType === 'visual').map(u => u.id);
  save.progState.unlockedZones = ['hall', 'kitchen', 'bedroom', 'bathroom', 'terrace', 'office', 'lounge', 'secret_room', 'garden'];
  localStorage.setItem(key, JSON.stringify(save));
  localStorage.setItem('tutorialStep', 'done');
  localStorage.setItem('lastDailyBonus', String(Date.now()));
});
await p.reload(); await p.waitForTimeout(800); await broken('старт');
await p.getByRole('button', { name: /Продолжить/ }).click(); await p.waitForTimeout(1200);
// Все сцены сюжета и финал — каждый портрет хоть раз на экране.
// Сцен столько, сколько сюжета на 25 комнат; предел — страховка от зацикливания,
// и если его не хватило, это так и говорится, а не прячется за таймаутом клика.
let scenesLeft = true;
for (let i = 0; i < 400; i++) {
  await broken('сюжет/финал');
  const fb = p.locator('[data-tut-fallback]');
  if (!(await fb.count())) { scenesLeft = false; break; }
  await fb.first().click(); await p.waitForTimeout(250);
}
if (scenesLeft) { console.log('FAIL сюжет не закончился за 400 нажатий — тест не дошёл до комнат'); await b.close(); process.exit(1); }
for (const r of ['hall', 'kitchen', 'bedroom', 'bathroom', 'terrace', 'office', 'lounge', 'secret', 'garden']) {
  await p.locator(`[data-tut="room-${r}"]`).click(); await p.waitForTimeout(900); await broken(r);
  await p.locator('.ds-pill-home').first().click(); await p.waitForTimeout(400);
}
await p.getByRole('button', { name: /Играть/ }).click(); await p.waitForTimeout(1200); await broken('поле');
for (const x of bad) console.log('FAIL', x);
console.log(bad.size ? `\nбитых: ${bad.size}` : '  ok  все ассеты загрузились');
await b.close();
process.exit(bad.size ? 1 : 0);
