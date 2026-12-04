// Сборка работает из подпапки, а не только из корня домена.
//
// На itch.io и GitHub Pages игра живёт по адресу вида `/game/`, а половина путей в
// данных записана абсолютными (`/avatars/lena_neutral.webp`). Такой путь уходит в корень
// домена и даёт 404 — а `qa:assets` этого не видит в принципе: он гоняет dev-сервер,
// где base и есть `/`. Поэтому здесь настоящая сборка с `--base=/game/`, поднятая по
// этому подпути, и ни одного 404.
//
//   node scripts/qa-subpath.mjs
import { chromium } from 'playwright';
import { spawn, spawnSync } from 'node:child_process';
import net from 'node:net';

const BASE = '/game/';
const PORT = Number(process.env.QA_PORT ?? 5176);
const URL = `http://127.0.0.1:${PORT}${BASE}`;
const npx = process.platform === 'win32' ? 'npx.cmd' : 'npx';

console.log(`  сборка с base=${BASE}…`);
const built = spawnSync(npx, ['vite', 'build', `--base=${BASE}`], { stdio: ['ignore', 'ignore', 'inherit'], shell: process.platform === 'win32' });
if (built.status !== 0) { console.log('FAIL сборка не собралась'); process.exit(1); }

// Сервер живёт ровно столько, сколько эта проверка: уходит с ней и при падении, и при Ctrl+C.
const srv = spawn(npx, ['vite', 'preview', `--base=${BASE}`, '--port', String(PORT), '--strictPort'],
  { stdio: ['ignore', 'ignore', 'inherit'], shell: process.platform === 'win32' });
// На Windows сервер запущен через оболочку, и srv.kill() гасит только её: vite preview
// оставался сиротой, держал порт и унаследованный вывод — следующий прогон падал на занятом
// порту, а прогон через конвейер не заканчивался. Гасим всё дерево процессов.
const stop = () => {
  try {
    if (process.platform === 'win32' && srv.pid) spawnSync('taskkill', ['/pid', String(srv.pid), '/T', '/F'], { stdio: 'ignore' });
    else srv.kill();
  } catch { /* уже мёртв */ }
};
process.on('exit', stop);
process.on('SIGINT', () => { stop(); process.exit(130); });

const up = async () => new Promise(res => {
  const s = net.connect(PORT, '127.0.0.1');
  s.on('connect', () => { s.end(); res(true); });
  s.on('error', () => res(false));
});
for (let i = 0; i < 60 && !(await up()); i++) await new Promise(r => setTimeout(r, 500));

const fails = [];
const check = (ok, msg) => { console.log(`${ok ? '  ok ' : 'FAIL '} ${msg}`); if (!ok) fails.push(msg); };

const b = await chromium.launch();
const p = await b.newPage({ viewport: { width: 420, height: 820 } });
const bad = new Set();
p.on('response', r => {
  if (r.status() >= 400) bad.add(`${r.status()} ${new globalThis.URL(r.url()).pathname}`);
});
const images = async where => {
  for (const src of await p.evaluate(() => [...document.images]
    .filter(i => i.complete && i.naturalWidth === 0 && i.src)
    .map(i => new URL(i.src).pathname)))
    bad.add(`не загрузилась ${src} (${where})`);
};

await p.goto(URL, { timeout: 90_000 });
await p.waitForSelector('[data-grid-cell-index]', { timeout: 30_000 });
await p.waitForTimeout(1200);
// На поле уже видны аватары заказчиков и иконки предметов — оба семейства путей.
await images('поле');
const portraits = await p.evaluate(() => [...document.images].map(i => new URL(i.src).pathname).filter(s => s.includes('/avatars/')));
check(portraits.length > 0, `аватары заказчиков на поле есть (${portraits.length})`);
check(portraits.every(s => s.startsWith('/game/')), `аватары лежат под ${BASE}, а не в корне домена (${[...new Set(portraits)].slice(0, 3).join(', ')})`);

await p.evaluate(() => {
  const k = 'emoji_merge_harbor_state_v2';
  const s = JSON.parse(localStorage.getItem(k));
  s.progState.level = 70;
  s.progState.unlockedZones = ['hall', 'kitchen', 'bedroom', 'bathroom', 'terrace', 'office', 'lounge', 'secret_room', 'garden'];
  localStorage.setItem(k, JSON.stringify(s));
  localStorage.setItem('tutorialStep', 'done');
  localStorage.setItem('lastDailyBonus', String(Date.now()));
});
await p.reload();
await p.waitForTimeout(900);
const cont = p.getByRole('button', { name: /Продолжить/ });
if (await cont.count()) { await cont.first().click(); await p.waitForTimeout(1000); }
await images('дом');
// Сюжетное окно: его аватар строился абсолютным путём. Закрываем его до конца —
// открытое окно перехватывает нажатия, и обход комнат встаёт на первой же кнопке.
// На 70-м уровне созревают разом все сцены: их десятки, и закрывать надо каждую.
for (let i = 0; i < 60; i++) {
  if (!(await p.locator('.dm-overlay').count())) break;
  await images('сюжет');
  const choice = p.locator('.dm-choice');
  if (await choice.count()) await choice.first().click();
  else await p.locator('.dm-overlay').click({ position: { x: 5, y: 5 } });
  await p.waitForTimeout(450);
}
check(!(await p.locator('.dm-overlay').count()), 'сюжетное окно закрылось — обход комнат не встанет');
for (const r of ['hall', 'kitchen', 'bedroom', 'bathroom', 'terrace']) {
  const room = p.locator(`[data-tut="room-${r}"]`);
  if (!(await room.count())) continue;
  await room.click();
  await p.waitForTimeout(900);
  await images(r);
  await p.locator('.ds-pill-home').first().click();
  await p.waitForTimeout(400);
}

for (const x of bad) console.log('FAIL', x);
check(bad.size === 0, `ни одного 404 и ни одной битой картинки из подпапки (битых: ${bad.size})`);
await b.close();
stop();
console.log(fails.length ? `\nпровалено: ${fails.length}` : `\n  ok  сборка живёт в подпапке ${BASE}`);
process.exit(fails.length ? 1 : 0);
