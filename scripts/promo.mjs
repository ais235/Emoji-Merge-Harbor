// Промо для страниц порталов: скриншоты экранов и ролик игры, интерфейс на EN.
// Ролик пишется CDP screencast в настоящем времени и собирается ffmpeg'ом по меткам кадров.
//
//   node scripts/with-server.mjs scripts/promo.mjs
//   PROMO_ORIENT=landscape|portrait|tall23|both|all (по умолчанию all), PROMO_SEC=20
//   tall23 — вертикаль 2:3 (1080×1620): её требует CrazyGames.
//
// Сцены: кафе → поле, бот сливает одинаковые предметы и жмёт генератор → кафе → зал.
// Окна — те, в которых играют: ноутбук 1280×720 (плотность 1.5 → 1920×1080) и
// телефон 360×640 (плотность 3 → 1080×1920; см. CLAUDE.md «Промо снимают в том окне…»).
// Итог — promo/shots-<версия>/ и promo/video-<версия>/.
import { chromium } from 'playwright';
import { mkdirSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { execFileSync } from 'node:child_process';

const URL = process.env.GAME_URL || 'http://127.0.0.1:5174/';
const VERSION = JSON.parse(readFileSync('package.json', 'utf8')).version;
const SHOTS = `promo/shots-${VERSION}`;
const OUT = `promo/video-${VERSION}`;
const ORIENTS = { all: ['landscape', 'portrait', 'tall23'], both: ['landscape', 'portrait'] }[process.env.PROMO_ORIENT || 'all'] ?? [process.env.PROMO_ORIENT];
const MAX_SEC = Number(process.env.PROMO_SEC || 20);
const WIN = {
  landscape: { width: 1280, height: 720, dpr: 1.5, out: [1920, 1080] },
  portrait: { width: 360, height: 640, dpr: 3, out: [1080, 1920] },
  tall23: { width: 360, height: 540, dpr: 3, out: [1080, 1620] },
};
const KEY = 'emoji_merge_harbor_state_v2';
const FIXTURE = readFileSync('scripts/save-fixtures/v0-midgame.json', 'utf8');

const browser = await chromium.launch();
mkdirSync(SHOTS, { recursive: true });
mkdirSync(OUT, { recursive: true });

async function record(orient) {
  const w = WIN[orient];
  const dir = `${OUT}/${orient}-frames`;
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });
  const ctx = await browser.newContext({ viewport: { width: w.width, height: w.height }, deviceScaleFactor: w.dpr, locale: 'en-US', hasTouch: orient !== 'landscape', isMobile: orient !== 'landscape' });
  const page = await ctx.newPage();
  await page.goto(URL);
  await page.waitForTimeout(1500);
  // Середина игры: зал и кухня открыты, на поле есть что сливать, обучение и сцены позади.
  await page.evaluate(async ([key, fixture]) => {
    const { STORY_BEATS } = await import('/src/story/storyData.ts');
    localStorage.clear();
    localStorage.setItem(key, fixture);
    localStorage.setItem('tutorialStep', 'done');
    localStorage.setItem('lastDailyBonus', String(Date.now()));
    localStorage.setItem('finaleShown', '1');
    localStorage.setItem('shownBeats', JSON.stringify(STORY_BEATS.map(b => b.id)));
    localStorage.setItem('emoji_merge_harbor_music_on', '0');
    // Поле для кадра: открытая середина (первая очередь коробок) заполнена предметами
    // зала и кухни парами — боту есть что сливать, зрителю есть на что смотреть.
    const save = JSON.parse(fixture);
    const g = save.gameState.grid;
    const cells = [...save.gameState.fieldProgress.unlockQueues.zone_1, ...g.map((c, i) => c.cellType === 'empty' ? i : -1).filter(i => i >= 0)];
    const pool = ['hl1', 'hl1', 'kt1', 'kt1', 'hl2', 'hl2', 'kt2', 'kt2', 'hl3', 'hl3', 'kt3', 'kt3', 'hl1', 'hl1', 'kt1', 'kt1', 'hl4', 'kt4'];
    let k = 0;
    for (const i of cells) {
      const c = g[i];
      if (!c || c.cellType === 'generator' || c.item) continue;
      const id = pool[k++ % pool.length];
      g[i] = { ...c, cellType: 'item', item: id, itemLevel: Number(id.slice(2)), chainId: id.startsWith('hl') ? 'hall_tea' : 'kitchen_meal', boxItem: null, boxItemLevel: 0, boxChainId: null, bubbled: false };
    }
    // В старом сохранении портрета первого гостя уже нет — в кадре был силуэт.
    save.gameState.orders[0].customerAvatar = '/avatars/customer_medic.webp';
    save.gameState.fieldProgress.unlockQueues.zone_1 = [];
    localStorage.setItem(key, JSON.stringify(save));
  }, [KEY, FIXTURE]);
  await page.reload();
  await page.waitForTimeout(1500);
  await page.getByRole('button', { name: /^Continue/ }).first().click({ timeout: 15000 });
  await page.waitForSelector('[data-tut="play"]', { timeout: 15000 });
  const closeModal = async () => {
    for (const rx of [/^Continue$/, /^Got it/, /^OK$/]) {
      const b = page.getByRole('button', { name: rx });
      if (await b.count() && await b.first().isVisible()) { await b.first().click(); await page.waitForTimeout(350); }
    }
  };
  // Разогрев вне кадра: первое открытие поля показывает «новый генератор» — закрываем до записи.
  await page.locator('[data-tut="play"]').first().click();
  await page.waitForSelector('[data-grid-cell-index]', { timeout: 15000 });
  await page.waitForTimeout(800);
  await closeModal();
  await page.locator('[data-tut="home"]').first().click();
  await page.waitForTimeout(800);
  await closeModal();
  await page.waitForSelector('[data-tut="play"]', { timeout: 15000 });
  await page.waitForTimeout(6000);   // реплика Лены внизу экрана уходит сама

  const cdp = await ctx.newCDPSession(page);
  const frames = [];
  cdp.on('Page.screencastFrame', async f => {
    const file = `${dir}/${String(frames.length).padStart(5, '0')}.jpg`;
    writeFileSync(file, Buffer.from(f.data, 'base64'));
    frames.push({ file, t: f.metadata.timestamp });
    cdp.send('Page.screencastFrameAck', { sessionId: f.sessionId }).catch(() => {});
  });
  const t0 = Date.now();
  const elapsed = () => (Date.now() - t0) / 1000;
  const scene = name => console.log(`${orient}: ${name} @ ${elapsed().toFixed(1)} с, кадров ${frames.length}`);
  const shot = name => page.screenshot({ path: `${SHOTS}/${orient}-${name}.png` });
  const center = async loc => { const r = await loc.boundingBox(); return r && { x: r.x + r.width / 2, y: r.y + r.height / 2 }; };
  const tap = async loc => { const c = await center(loc); if (c) await page.mouse.click(c.x, c.y); };
  // Неподвижный экран screencast не присылает (композитору нечего рисовать) — и ролик
  // застревал на кафе, хотя зал уже открылся. Невидимая точка с анимацией держит кадры.
  await page.evaluate(() => {
    const d = document.createElement('div');
    d.style.cssText = 'position:fixed;left:0;top:0;width:2px;height:2px;pointer-events:none;z-index:99999;opacity:.02;background:#000;animation:promoTick .2s linear infinite alternate';
    const st = document.createElement('style');
    st.textContent = '@keyframes promoTick{from{transform:translateX(0)}to{transform:translateX(1px)}}';
    document.head.append(st); document.body.append(d);
  });
  await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 92, maxWidth: w.out[0], maxHeight: w.out[1], everyNthFrame: 1 });

  scene('кафе');
  await shot('1-cafe');
  await page.waitForTimeout(1200);
  await tap(page.locator('[data-tut="play"]').first());
  await page.waitForSelector('[data-grid-cell-index]', { timeout: 15000 });
  scene('поле');
  await page.waitForTimeout(500);
  await closeModal();
  await page.waitForTimeout(400);
  await shot('2-board');

  // Бот: пара одинаковых видимых предметов — перетащить одну на другую; пар нет — генератор.
  const FIELD_UNTIL = MAX_SEC - 8;
  let merges = 0, gives = 0, shotMid = false;
  while (elapsed() < FIELD_UNTIL + 14 && merges < 8) {
    const move = await page.evaluate(key => {
      const s = JSON.parse(localStorage.getItem(key));
      const g = s.gameState.grid;
      const vis = i => { const el = document.querySelector(`[data-grid-cell-index="${i}"]`); if (!el) return false; const r = el.getBoundingClientRect(); const x = r.x + r.width / 2, y = r.y + r.height / 2; return r.width > 8 && [y - r.height * .3, y, y + r.height * .3].every(q => el.contains(document.elementFromPoint(x, q))); };
      const seen = new Map();
      for (let i = 0; i < g.length; i++) {
        const c = g[i];
        if (c.cellType !== 'item' || !c.item || c.bubbled || !vis(i)) continue;
        const k = c.item;
        if (seen.has(k)) return { from: seen.get(k), to: i };
        seen.set(k, i);
      }
      const gen = g.findIndex((c, i) => c.cellType === 'generator' && c.item && vis(i));
      return gen >= 0 ? { gen } : null;
    }, KEY);
    if (!move) break;
    if (move.gen != null) {
      await tap(page.locator(`[data-grid-cell-index="${move.gen}"]`));
      await page.waitForTimeout(450);
      continue;
    }
    const a = await center(page.locator(`[data-grid-cell-index="${move.from}"]`));
    const z = await center(page.locator(`[data-grid-cell-index="${move.to}"]`));
    if (!a || !z) break;
    await page.mouse.move(a.x, a.y);
    await page.mouse.down();
    for (let k = 1; k <= 10; k++) { await page.mouse.move(a.x + (z.x - a.x) * k / 10, a.y + (z.y - a.y) * k / 10); await page.waitForTimeout(16); }
    await page.mouse.up();
    merges++;
    await page.waitForTimeout(520);
    // Отдать заказ — вторая половина игры: монеты летят в кошелёк.
    if (merges === 3 || merges === 6) {
      const give = page.getByRole('button', { name: /Give/ }).first();
      if (await give.count() && await give.isEnabled()) { await tap(give); gives++; await page.waitForTimeout(900); }
    }
    if (merges === 4 && !shotMid) { shotMid = true; await shot('3-merge'); }
    // Окно поверх поля (повышение уровня, сцена) — закрываем его же кнопкой.
    const fb = page.locator('[data-tut-fallback]');
    if (await fb.count() && await fb.first().isVisible()) await tap(fb.first());
    await closeModal();
  }
  const tailFrom = frames.length;
  scene(`поле: слияний ${merges}, отдано ${gives}`);
  await closeModal();
  await tap(page.locator('[data-tut="home"]').first());
  await page.waitForTimeout(600);
  await closeModal();
  await page.waitForSelector('[data-tut="room-hall"]', { timeout: 15000 });
  scene('кафе');
  await page.waitForTimeout(1300);
  const hall = page.locator('[data-tut="room-hall"]').first();
  await hall.evaluate(el => el.scrollIntoView({ behavior: 'smooth', block: 'center' }));
  await page.waitForTimeout(700);
  await tap(hall);
  scene('зал');
  await page.waitForTimeout(1500);
  // Покупка мебели — то, ради чего игрок сливает: лампа встаёт в зал.
  const buy = page.locator('button').filter({ hasText: /^\s*110\s*$/ }).first();
  if (await buy.count()) {
    await buy.evaluate(el => el.scrollIntoView({ behavior: 'smooth', block: 'center' }));
    await page.waitForTimeout(600);
    await tap(buy);
    await page.waitForTimeout(300);
    await page.locator('.room-scene').first().evaluate(el => el.scrollIntoView({ behavior: 'smooth', block: 'center' }));
    await page.waitForTimeout(1800);
  }
  await shot('4-room');
  await page.waitForTimeout(600);
  await cdp.send('Page.stopScreencast');
  await page.waitForTimeout(300);
  await ctx.close();

  // Съёмка идёт с запасом: замершие кадры (скриншот, медленная машина) ужимаем до 0.1 с, а
  // лишнее вырезаем из середины поля — вход в кафе и финал с покупкой остаются целиком.
  const dur = frames.map((f, i) => i + 1 < frames.length ? Math.min(0.1, Math.max(0.001, frames[i + 1].t - f.t)) : 0.1);
  const sum = (x, y) => dur.slice(x, y).reduce((m, d) => m + d, 0);
  const head = MAX_SEC - sum(tailFrom);
  let cut = 0;
  for (let t = 0; cut < tailFrom && t + dur[cut] <= head; cut++) t += dur[cut];
  console.log(`${orient}: поле ${sum(0, tailFrom).toFixed(1)} с → ${head.toFixed(1)} с, финал ${sum(tailFrom).toFixed(1)} с`);
  const lines = [];
  for (let i = 0; i < frames.length; i++) {
    if (i >= cut && i < tailFrom) continue;
    lines.push(`file '${frames[i].file.split('/').pop()}'`, `duration ${dur[i].toFixed(4)}`);
  }
  lines.push(`file '${frames.at(-1).file.split('/').pop()}'`);
  writeFileSync(`${dir}/list.txt`, lines.join('\n'));
  const mp4 = `${OUT}/${orient}-${w.out[0]}x${w.out[1]}.mp4`;
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'concat', '-safe', '0', '-i', `${dir}/list.txt`,
    '-vf', `scale=${w.out[0]}:${w.out[1]}:force_original_aspect_ratio=increase,crop=${w.out[0]}:${w.out[1]},fps=30,format=yuv420p`,
    '-t', String(MAX_SEC), '-c:v', 'libx264', '-preset', 'slow', '-crf', '20', '-an', '-movflags', '+faststart', mp4], { stdio: 'inherit' });
  rmSync(dir, { recursive: true, force: true });
  console.log(`${orient}: ${frames.length} кадров → ${mp4}`);
}

for (const o of ORIENTS) await record(o);
await browser.close();
