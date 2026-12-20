// ByteBrew в сборке CrazyGames вживую: игра встроена в страницу ДРУГОГО домена, сервер
// ByteBrew подменён (наружу не уходит ничего). Проверяет то, из-за чего отчёты врут:
//   - до ответа игрока — ни запроса, ни cookie, ни номера, ни самого SDK;
//   - «Можно» — уходит и накопленное с начала захода, с правильными именами и языком;
//   - следующий заход — тот же игрок и `game_open`, а не новый `new_user`;
//   - выключил в настройках — запросов нет, номер и cookie стёрты; включил снова — новый номер;
//   - «Нет» — тишина, и вопрос не повторяется.
//   node scripts/qa-analytics.mjs
import { chromium } from 'playwright';
import { execSync } from 'node:child_process';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';

const PORT = 5661, OUT = 'qa-shots/build-analytics';
execSync(`npx vite build --mode crazygames --outDir ${OUT} --emptyOutDir --logLevel error`, { stdio: ['ignore', 'ignore', 'inherit'], env: { ...process.env, BYTEBREW_APP: 'QA_APP', BYTEBREW_KEY: 'QA_KEY' } });
const BEATS = JSON.parse(execSync(`npx tsx -e "import('./src/story/storyData.ts').then(m => console.log(JSON.stringify(m.STORY_BEATS.map(b => b.id))))"`, { encoding: 'utf8' }).trim().split('\n').pop());
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.webp': 'image/webp', '.png': 'image/png', '.woff2': 'font/woff2', '.mp3': 'audio/mpeg', '.svg': 'image/svg+xml' };
const srv = http.createServer((q, r) => {
  let u = decodeURIComponent(q.url.split('?')[0]);
  if (u === '/portal') { r.writeHead(200, { 'content-type': 'text/html' }); r.end(`<body style="margin:0"><iframe src="http://127.0.0.1:${PORT}/game/" style="border:0;width:100vw;height:100vh"></iframe>`); return; }
  if (!u.startsWith('/game/')) { r.writeHead(404); r.end(); return; }
  u = u.slice(5); if (u.endsWith('/')) u += 'index.html';
  fs.readFile(path.join(OUT, u), (e, d) => { r.writeHead(e ? 404 : 200, { 'content-type': types[path.extname(u)] || 'application/octet-stream' }); r.end(d); });
});
await new Promise(res => srv.listen(PORT, res));

const fails = [];
const check = (ok, msg) => { console.log(`${ok ? '  ok ' : 'FAIL '} ${msg}`); if (!ok) fails.push(msg); };
const b = await chromium.launch();
const open = async () => {
  const ctx = await b.newContext({ viewport: { width: 390, height: 760 }, locale: 'de-DE' });
  const p = await ctx.newPage();
  const bb = [];
  p.on('pageerror', e => fails.push(e.message));
  await ctx.route('**/*', async route => {
    const u = route.request().url();
    if (u.startsWith(`http://localhost:${PORT}/`) || u.startsWith(`http://127.0.0.1:${PORT}/`) || /^(data|blob):/.test(u)) {
      if (/ByteBrewSDK/.test(u)) bb.push({ sdk: true });
      return route.continue();
    }
    if (u.startsWith('https://web-platform.bytebrew.io/')) {
      if (route.request().method() === 'POST') bb.push(JSON.parse(route.request().postData()));
      await new Promise(r => setTimeout(r, 300));
      return route.fulfill({ status: 200, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-expose-headers': 'session_key', session_key: 'K' }, body: '{}' }).catch(() => {});
    }
    return route.abort();
  });
  const load = async () => { await p.goto('about:blank'); await p.goto(`http://localhost:${PORT}/portal`); const f = await (await p.waitForSelector('iframe')).contentFrame(); await f.waitForSelector('[data-grid-cell-index], .ss-btn-secondary', { timeout: 30000 }); await p.waitForTimeout(700); return f; };
  return { ctx, p, bb, load };
};
const ev = bb => bb.filter(x => x.category === 'custom').map(x => ({ name: x.externalData.eventType, value: x.externalData.value }));
const state = f => f.evaluate(() => ({ cookie: document.cookie, player: localStorage.getItem('emh_player_v1') }));
const done = (f, beats) => f.evaluate(b => { localStorage.setItem('tutorialStep', 'done'); localStorage.setItem('shownBeats', JSON.stringify(b)); localStorage.setItem('lastDailyBonus', String(Date.now())); }, beats);

{
  const { ctx, p, bb, load } = await open();
  let f = await load();
  check(await f.locator('[data-consent-bar]').count() === 0, 'в обучении вопроса нет');
  let s = await state(f);
  check(bb.length === 0 && !s.cookie && !s.player, `до ответа наружу ничего: запросов ${bb.length}, cookie «${s.cookie}», номер ${s.player}`);
  await done(f, BEATS);
  f = await load();
  await f.locator('.ss-btn-primary, button:has-text("→")').first().click();
  await f.waitForSelector('[data-consent-bar]', { timeout: 10000 });
  check(true, 'после обучения вопрос на «Доме» появился');
  await p.screenshot({ path: 'qa-shots/consent-bar.png' });
  await p.waitForTimeout(500);
  check(bb.length === 0, 'пока вопрос открыт — запросов нет');
  await f.locator('[data-consent="yes"]').click();
  await p.waitForTimeout(2500);
  const first = bb.find(x => x.category === 'user'), E = ev(bb);
  s = await state(f);
  check(first?.externalData.eventType === 'new_user' && first.game_id === 'QA_APP', `первый запуск: ${first?.externalData.eventType}`);
  check(first?.user_id === s.player, 'номер игрока — наш');
  check(E.some(x => x.name === 'session_start' && /first_lang=de/.test(x.value) && /platform=crazygames/.test(x.value)), `накопленное ушло: ${JSON.stringify(E[0])}`);
  check(/bb_u_id=/.test(s.cookie), `cookie держится внутри чужой страницы: «${s.cookie}»`);

  bb.length = 0;
  f = await load(); await p.waitForTimeout(2500);
  const again = bb.find(x => x.category === 'user');
  check(again?.externalData.eventType === 'game_open' && again.user_id === first.user_id, `второй заход: ${again?.externalData.eventType}, игрок ${again?.user_id === first.user_id ? 'тот же' : 'ДРУГОЙ'}`);
  check(await f.locator('[data-consent-bar]').count() === 0, 'второй раз не спрашивает');

  await f.locator('.ss-btn-secondary').last().click();
  const row = f.locator('[data-stats-row] [role="switch"]');
  check(await row.getAttribute('aria-checked') === 'true', 'в настройках статистика включена');
  await row.click(); await p.waitForTimeout(500);
  bb.length = 0; s = await state(f);
  check(!s.player && !/bb_u_(id|h_init)/.test(s.cookie), `отзыв стёр номер и cookie: «${s.cookie}»`);
  await f.evaluate(() => { Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true }); document.dispatchEvent(new Event('visibilitychange')); });
  await p.waitForTimeout(800);
  check(bb.length === 0, 'после отзыва событий нет');
  await row.click(); await p.waitForTimeout(2500);
  const back = bb.find(x => x.category === 'user');
  check(back?.externalData.eventType === 'new_user' && back.user_id !== first.user_id, `включил снова — новый номер, ${back?.externalData.eventType}`);
  bb.length = 0;
  await f.evaluate(() => { Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true }); document.dispatchEvent(new Event('visibilitychange')); });
  await p.waitForTimeout(1200);
  check(ev(bb).some(x => x.name === 'session_start') && bb.every(x => x.user_id === back.user_id), 'события снова идут, под новым номером');
  await ctx.close();
}
{
  const { ctx, p, bb, load } = await open();
  let f = await load(); await done(f, BEATS); f = await load();
  await f.locator('.ss-btn-primary, button:has-text("→")').first().click();
  await f.locator('[data-consent="no"]').click(); await p.waitForTimeout(600);
  check(await f.locator('[data-consent-bar]').count() === 0, '«Нет» закрывает вопрос');
  f = await load(); await f.locator('.ss-btn-primary, button:has-text("→")').first().click(); await p.waitForTimeout(1500);
  const s = await state(f);
  check(bb.length === 0 && !s.player && !s.cookie && await f.locator('[data-consent-bar]').count() === 0, 'после «Нет» — ни запросов, ни номера, ни повторного вопроса');
  await ctx.close();
}
await b.close(); srv.closeAllConnections(); srv.close(); fs.rmSync(OUT, { recursive: true, force: true });
console.log(fails.length ? `\nНаходок: ${fails.length}\n${fails.join('\n')}` : '\nАналитика ByteBrew: OK');
process.exit(fails.length ? 1 : 0);
