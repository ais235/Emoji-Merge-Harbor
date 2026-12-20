// Сборки под порталы: каждая собирается (`vite build --mode <площадка>`) и
// проверяется с заглушкой её SDK вместо настоящего скрипта. Заглушки ведут себя
// как площадка: пауза и возобновление вокруг рекламы, три исхода награды,
// сигналы загрузки. Настоящая сеть не трогается: любой запрос не к локальному
// серверу и не к SDK — находка.
//
// Что проверяется на каждой площадке и в двух окнах:
//   - заголовок вкладки — английское название, ошибок в консоли нет;
//   - GamePix: loading → loaded → gameStart по первому нажатию; Y8: init;
//   - межстраничная: в первые минуты по «Играть» её нет, после — есть,
//     звук молчит во время ролика и возвращается после, поле открывается;
//   - награда (GamePix, Y8): «нет рекламы», «закрыл», «досмотрел» — у каждого
//     ответ на экране, энергия начислена только за досмотренный, звук молчал;
//   - GameMonetize: кнопок рекламы за награду нет;
//   - CrazyGames: язык — из SDK, а не из браузера; прогресс целиком в модуле данных;
//     кнопок награды нет, пока SDK не подтвердил рекламу; muteAudio глушит звук;
//     отдельно — Basic Launch (реклама отключена) и чужой домен (SDK disabled).
//
//   node scripts/qa-platforms.mjs [crazygames,gamepix,gamemonetize,y8]
import { chromium } from 'playwright';
import { execSync } from 'node:child_process';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';

const ONLY = (process.argv[2] || 'crazygames,gamepix,gamemonetize,y8').split(',');
const PORT = 5660;
const SDK = {
  crazygames: 'https://sdk.crazygames.com/crazygames-sdk-v3.js',
  gamepix: 'https://integration.gamepix.com/sdk/v3/gamepix.sdk.js',
  y8: 'https://cdn.y8.com/minimal-sdk/2-0/y8.min.js',
  gamemonetize: 'https://api.gamemonetize.com/sdk.js',
};
// window.__stub = { reward: 'ok'|'cancel'|'nofill', ad: ms }. Во время ролика заглушка
// записывает замки звука в window.__duringAd.
const locks = `(window.__audioLocks ? window.__audioLocks().join() : '?')`;
const STUB = {
  // Как настоящий: до init() любой вызов бросает; данные — в своём ящике, не в ключах игры.
  crazygames: `(() => { const log = window.__sdkLog = [], st = () => window.__stub || {}, mode = sessionStorage.getItem('cgMode') || 'on', L = [];
    let ready = false; const need = f => (...a) => { if (!ready || mode === 'foreign') throw new Error('sdkNotInitialized'); return f(...a); };
    const data = { getItem: need(k => localStorage.getItem('cg:' + k)), setItem: need((k, v) => localStorage.setItem('cg:' + k, String(v))), removeItem: need(k => localStorage.removeItem('cg:' + k)) };
    const settings = { muteAudio: false, disableChat: false };
    const requestAd = need((type, cb) => { log.push(type); const r = mode === 'basic' ? 'disabled' : type === 'rewarded' ? (st().reward || 'ok') : 'ok';
      if (r === 'disabled') return setTimeout(() => cb.adError({ code: 'adsDisabled', message: 'basic launch' }), 50);
      if (r === 'nofill') return setTimeout(() => cb.adError({ code: 'unfilled', message: '' }), 50);
      setTimeout(() => { cb.adStarted(); window.__duringAd = ${locks};
        setTimeout(() => r === 'ok' ? cb.adFinished() : cb.adError({ code: 'other', message: 'closed' }), st().ad || 1700); }, 30); });
    const g = n => need(() => { log.push(n); });
    window.CrazyGames = { SDK: { get environment() { return !ready ? 'uninitialized' : mode === 'foreign' ? 'disabled' : 'crazygames'; },
      init: () => new Promise(r => setTimeout(() => { ready = true; log.push('init'); if (mode !== 'foreign') window.__st = data; r(); }, 300)),
      data, user: { systemInfo: { locale: 'en-US' } }, ad: { requestAd, hasAdblock: async () => false },
      game: { settings, addSettingsChangeListener: need(f => L.push(f)), loadingStart: g('loadingStart'), loadingStop: g('loadingStop'), gameplayStart: g('gameplayStart'), gameplayStop: g('gameplayStop'), happytime: g('happytime') } } };
    window.__mute = on => { settings.muteAudio = on; L.forEach(f => f({ ...settings })); }; })();`,
  gamepix: `(() => { const log = window.__sdkLog = [], H = {}, st = () => window.__stub || {};
    const ad = kind => { log.push(kind); const r = kind === 'reward' ? (st().reward || 'ok') : 'ok';
      if (r === 'nofill') return Promise.resolve({ success: false });
      (H.pause || []).forEach(f => f()); window.__duringAd = ${locks};
      return new Promise(res => setTimeout(() => { (H.resume || []).forEach(f => f()); res({ success: r === 'ok' }); }, st().ad || 1700)); };
    window.GamePix = { lang: () => 'en', lifecycle: { loading: p => log.push('loading:' + p), loaded: () => { log.push('loaded'); return Promise.resolve(); }, gameStart: () => { log.push('gameStart'); return true; } },
      events: { on: (n, f) => { (H[n] ||= []).push(f); return () => {}; }, off() {} }, ads: { interstitial: () => ad('interstitial'), reward: () => ad('reward') },
      happyMoment: t => log.push('happy:' + t), updateLevel: n => log.push('level:' + n) }; })();`,
  y8: `(() => { const log = window.__sdkLog = [], st = () => window.__stub || {};
    // Как настоящий 2.18: глобальный — window.y8, объект создаёт y8.sdk(); готового y8Sdk нет.
    const ev = window.__y8Events = []; let up = false;
    const sdk = { init: (a, b) => { up = true; log.push('init'); return Promise.resolve(); },
      trackCustomEvent: (n, v) => { if (!up) throw new Error('trackCustomEvent до init'); ev.push(n + '=' + v); },
      showAd: o => { log.push(o.type); const r = o.type === 'reward' ? (st().reward || 'ok') : 'ok';
        if (r === 'nofill') return st().reject ? Promise.reject(new Error('Ads not initialized.')) : (setTimeout(() => o.adBreakDone && o.adBreakDone({ breakStatus: 'noAdPreloaded' }), 50), Promise.resolve());
        const go = () => { o.beforeAd && o.beforeAd(); window.__duringAd = ${locks};
          setTimeout(() => { if (r === 'ok') o.adViewed && o.adViewed(); else o.adDismissed && o.adDismissed(); o.afterAd && o.afterAd(); o.adBreakDone && o.adBreakDone({ breakStatus: r === 'ok' ? 'viewed' : 'dismissed' }); }, st().ad || 1700); };
        if (o.type === 'reward' && o.beforeReward) o.beforeReward(go); else go(); return Promise.resolve(); } };
    window.y8 = { sdk: () => sdk, emitReadyEvent() {}, checkEmbedding() {} };
    setTimeout(() => window.dispatchEvent(new Event('y8sdk.ready')), 30); })();`,
  gamemonetize: `(() => { const log = window.__sdkLog = [], st = () => window.__stub || {};
    window.sdk = { showBanner: () => { log.push('banner'); const ev = n => window.SDK_OPTIONS.onEvent({ name: n });
      ev('SDK_GAME_PAUSE'); window.__duringAd = ${locks};
      setTimeout(() => ev('SDK_GAME_START'), st().ad || 1700); } };
    window.SDK_OPTIONS && window.SDK_OPTIONS.onEvent({ name: 'SDK_READY' }); })();`,
};
const AD_RX = /^(interstitial|next|banner|midgame)$/;
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.webp': 'image/webp', '.png': 'image/png', '.woff2': 'font/woff2', '.mp3': 'audio/mpeg', '.wav': 'audio/wav', '.json': 'application/json', '.svg': 'image/svg+xml' };

// Все сюжетные сцены — показанными, иначе реплика Лены встаёт на пути к полю.
const BEATS = JSON.parse(execSync(`npx tsx -e "import('./src/story/storyData.ts').then(m => console.log(JSON.stringify(m.STORY_BEATS.map(b => b.id))))"`, { encoding: 'utf8' }).trim().split('\n').pop());
const KEY = 'emoji_merge_harbor_state_v2';

const fails = [];
const browser = await chromium.launch();
for (const P of ONLY) {
  execSync(`npx vite build --mode ${P} --logLevel error`, { stdio: ['ignore', 'ignore', 'inherit'] });
  const root = `release/${P}/build`;
  // GamePix запрещает внешнюю аналитику, у GameMonetize нет разрешения, у Y8 — своя: кода
  // ByteBrew в этих сборках нет даже спящего.
  if (P !== 'crazygames') for (const x of fs.readdirSync(root, { recursive: true })) {
    if (/\.(js|html)$/.test(x) && /bytebrew\.io|ByteBrewSDK/.test(fs.readFileSync(path.join(root, x), 'utf8'))) fails.push(`${P}: код ByteBrew в сборке (${x})`);
  }
  const srv = http.createServer((q, r) => {
    // Портал отдаёт игру из своей подпапки: сервер живёт под /game/, корень — 404.
    let u = decodeURIComponent(q.url.split('?')[0]);
    if (!u.startsWith('/game/')) { r.writeHead(404); r.end(); return; }
    u = u.slice(5);
    if (u.endsWith('/')) u += 'index.html';
    fs.readFile(path.join(root, u), (e, d) => {
      if (e) { r.writeHead(404); r.end(); return; }
      r.writeHead(200, { 'content-type': types[path.extname(u)] || 'application/octet-stream' });
      r.end(d);
    });
  });
  await new Promise(res => srv.listen(PORT, '127.0.0.1', res));
  for (const [W, H] of [[1280, 720], [390, 844]]) {
    const tag = `${P}/${W}x${H}`, f = m => fails.push(`${tag}: ${m}`);
    const ctx = await browser.newContext({ viewport: { width: W, height: H }, hasTouch: W < 768, locale: P === 'crazygames' ? 'ru-RU' : 'en-US' });
    const p = await ctx.newPage();
    // Хранилище игры на этой площадке: localStorage или модуль данных SDK (его ставит заглушка).
    await p.addInitScript(() => { window.__st = localStorage; });
    const errs = [], ext = [], missing = [];
    p.on('pageerror', e => errs.push(e.message));
    p.on('console', m => m.type() === 'error' && !/Failed to load resource/.test(m.text()) && errs.push(m.text()));
    p.on('response', r => r.status() === 404 && missing.push(r.url()));
    await p.route('**/*', route => {
      const u = route.request().url();
      if (u === SDK[P]) return route.fulfill({ contentType: 'text/javascript', body: STUB[P] });
      if (!u.startsWith(`http://127.0.0.1:${PORT}/`) && !u.startsWith('data:') && !u.startsWith('blob:')) { ext.push(u); return route.abort(); }
      return route.continue();
    });
    const S = (fn, arg) => p.evaluate(fn, arg);
    const log = () => S(() => window.__sdkLog.slice());
    const btn = rx => p.getByRole('button', { name: rx }).first();
    const bodyHas = s => S(s => document.body.innerText.includes(s), s);
    const clearTail = () => S(() => { window.__duringAd = null; });
    let step = 'загрузка';
    try {
      // Первый запуск: новый игрок.
      await p.goto(`http://127.0.0.1:${PORT}/game/`);
      await p.waitForSelector('[data-grid-cell-index], [data-tut], button', { timeout: 30000 });
      await p.waitForTimeout(600);
      if (await p.title() !== "Lena's Cafe") f(`заголовок «${await p.title()}»`);
      step = 'первое нажатие';
      await p.mouse.click(W - 3, H - 3);
      await p.waitForTimeout(200);
      if (P === 'gamepix') {
        const L = await log(), iL = L.indexOf('loaded'), iS = L.indexOf('gameStart');
        if (!L.includes('loading:10') || iL < 0 || iS < iL) f(`жизненный цикл GamePix: ${L.join(' ')}`);
      }
      if (P === 'y8' && !(await log()).includes('init')) f('Y8 SDK не инициализирован');

      if (P === 'crazygames') {
        const L = await log(), a = ['init', 'loadingStart', 'loadingStop', 'gameplayStart'].map(x => L.indexOf(x));
        if (a.includes(-1)) f(`жизненный цикл CrazyGames: ${L.join(' ')}`);
        const own = await S(() => Object.keys(localStorage).filter(k => !k.startsWith('cg:') && !/^emh_(events|first_seen|first_lang|last_day)_/.test(k)));
        if (own.length) f('прогресс мимо модуля данных: ' + own.join(', '));
        if (!await S(k => !!window.__st.getItem(k), KEY)) f('в модуле данных нет сохранения');
        if (await S(() => document.documentElement.lang) !== 'en') f('язык взят не из SDK');
        await S(() => window.__mute(true));
        if (!(await S(() => window.__audioLocks().join())).includes('mute')) f('muteAudio площадки не глушит звук');
        await S(() => window.__mute(false));
        if ((await S(() => window.__audioLocks())).length) f('muteAudio снят, а звук не вернулся');
      }

      // Игрок прошёл обучение: кафе, кнопка «Играть».
      step = 'сохранение «обучение пройдено»';
      await S(([beats]) => {
        window.__st.setItem('tutorialStep', 'done');
        window.__st.setItem('lastDailyBonus', String(Date.now()));
        window.__st.setItem('finaleShown', '1');
        window.__st.setItem('shownBeats', JSON.stringify(beats));
      }, [BEATS]);
      const toHub = async () => {
        await p.reload();
        await p.waitForTimeout(900);
        step = 'Continue';
        await btn(/^Continue/).click({ timeout: 15000 });
        await p.waitForSelector('[data-tut="play"]', { timeout: 15000 });
        await p.waitForTimeout(300);
      };
      await toHub();
      await p.mouse.click(W - 3, H - 3);

      // Межстраничная: в первые 3 минуты её нет.
      step = 'Играть в первые минуты';
      let n0 = (await log()).length;
      await p.locator('[data-tut="play"]').first().click();
      await p.waitForSelector('[data-grid-cell-index]', { timeout: 15000 });
      if ((await log()).slice(n0).some(x => AD_RX.test(x))) f('межстраничная в первые минуты игры');

      // Порог снят — по «Играть» реклама, звук молчит, потом поле.
      step = 'Играть с рекламой';
      await btn(/Home/).click({ timeout: 10000 });
      await p.waitForSelector('[data-tut="play"]', { timeout: 15000 });
      await S(() => { window.__adGap = 0; window.__adStart = 0; window.__stub = { ad: 700 }; window.__duringAd = null; });
      n0 = (await log()).length;
      await p.locator('[data-tut="play"]').first().click();
      await p.waitForSelector('[data-grid-cell-index]', { timeout: 15000 });
      const L2 = (await log()).slice(n0);
      if (!L2.some(x => AD_RX.test(x))) f(`межстраничная не показана по «Играть»: ${L2.join(' ') || 'пусто'}`);
      else {
        const during = await S(() => window.__duringAd || '');
        if (!/ad/.test(during)) f(`межстраничная: звук не заглушён (замки: «${during}»)`);
      }
      if ((await S(() => window.__audioLocks())).length) f(`межстраничная: звук не вернулся (${await S(() => window.__audioLocks().join())})`);

      // Чаще раза в 150 с — нет.
      step = 'частота межстраничной';
      await btn(/Home/).click({ timeout: 10000 });
      await p.waitForSelector('[data-tut="play"]', { timeout: 15000 });
      await S(() => { window.__adGap = 150; });
      n0 = (await log()).length;
      await p.locator('[data-tut="play"]').first().click();
      await p.waitForSelector('[data-grid-cell-index]', { timeout: 15000 });
      if ((await log()).slice(n0).some(x => AD_RX.test(x))) f('межстраничная чаще раза в 150 с');

      // Награда за энергию.
      step = 'награда';
      await S(k => { const s = JSON.parse(window.__st.getItem(k)); s.gameState.energy = 0; window.__st.setItem(k, JSON.stringify(s)); }, KEY);
      await toHub();
      await p.locator('[data-tut="play"]').first().click();
      await p.waitForSelector('[data-grid-cell-index]', { timeout: 15000 });
      await p.waitForTimeout(400);
      const adBtn = btn(/Watch an ad/);
      if (P === 'crazygames') {
        // Реклама ещё не подтверждена — кнопки быть не должно; после первого ролика она есть.
        if (await adBtn.count()) f('кнопка награды до подтверждения рекламы');
        await btn(/Home/).click({ timeout: 10000 });
        await p.waitForSelector('[data-tut="play"]', { timeout: 15000 });
        await S(() => { window.__adGap = 0; window.__adStart = 0; window.__stub = { ad: 300 }; });
        await p.locator('[data-tut="play"]').first().click();
        await p.waitForSelector('[data-grid-cell-index]', { timeout: 15000 });
        await p.waitForTimeout(300);
        const L = await log();
        if (L.lastIndexOf('gameplayStart') < L.lastIndexOf('midgame') || L.lastIndexOf('gameplayStop') < 0) f(`gameplayStart/Stop: ${L.join(' ')}`);
      }
      const hasAdBtn = (await adBtn.count()) > 0;
      if (P === 'gamemonetize') {
        if (hasAdBtn) f('на GameMonetize есть кнопка рекламы за награду');
      } else if (!hasAdBtn) {
        f('нет кнопки рекламы за энергию при нуле энергии');
      } else {
        const energy = () => S(k => JSON.parse(window.__st.getItem(k)).gameState.energy, KEY);
        for (const [r, text, gain] of [['nofill', 'No ads available', false], ['cancel', 'watching the video to the end', false], ['ok', 'energy for watching an ad', true]]) {
          step = `награда «${r}»`;
          await S(r => { window.__stub = { reward: r, ad: 1700 }; window.__duringAd = null; }, r);
          const e0 = await energy();
          await adBtn.click({ timeout: 5000 });
          await p.waitForTimeout(r === 'nofill' ? 400 : 2300);
          if (!(await bodyHas(text))) f(`награда «${r}»: на экране нет ответа «${text}»`);
          const e1 = await energy();
          if (gain ? !(e1 > e0) : e1 !== e0) f(`награда «${r}»: энергия ${e0} → ${e1}`);
          if (r !== 'nofill' && !/ad/.test(await S(() => window.__duringAd || ''))) f(`награда «${r}»: звук не заглушён`);
          if ((await S(() => window.__audioLocks())).length) f(`награда «${r}»: звук не вернулся`);
          await p.waitForTimeout(3000);   // тост уходит
        }
      }
      if (P === 'y8') {
        step = 'события Y8';
        const E = await S(() => window.__y8Events);
        for (const x of ['session_start=en', 'ad_offer_energy=en', 'ad_request_energy=en', 'ad_result_energy=none', 'ad_result_energy=skip', 'ad_result_energy=ok'])
          if (!E.includes(x)) f(`Y8 не получил «${x}»: ${E.join(' ')}`);
        // SDK отклонил показ: ответ сразу, а не через минуту.
        await S(() => { window.__stub = { reward: 'nofill', reject: true }; });
      }
      await clearTail();
      if (P === 'crazygames') for (const mode of ['basic', 'foreign']) {
        step = `режим ${mode}`;
        await S(m => sessionStorage.setItem('cgMode', m), mode);
        await S(([k, beats]) => {   // чужой домен: прогресс в localStorage
          for (const x of Object.keys(localStorage)) if (x.startsWith('cg:')) localStorage.setItem(x.slice(3), localStorage.getItem(x));
        }, [KEY, BEATS]);
        await S(k => { const s = JSON.parse(window.__st.getItem(k)); s.gameState.energy = 0; for (const x of [k, 'cg:' + k]) localStorage.setItem(x, JSON.stringify(s)); }, KEY);
        // На чужом домене язык берётся из браузера (ru) — Continue по-русски.
        await p.reload();
        await btn(/^(Continue|Продолжить)/).click({ timeout: 15000 });
        await p.waitForSelector('[data-tut="play"]', { timeout: 15000 });
        await S(() => { window.__adGap = 0; window.__adStart = 0; });
        await p.locator('[data-tut="play"]').first().click();
        await p.waitForSelector('[data-grid-cell-index]', { timeout: 5000 });
        await p.waitForTimeout(400);
        if (await btn(/Watch an ad|Смотреть рекламу/).count()) f(`${mode}: кнопка рекламы без действия`);
        if ((await S(() => window.__audioLocks())).length) f(`${mode}: звук не вернулся`);
        if (mode === 'basic' && !(await log()).includes('midgame')) f('basic: реклама не запрашивалась');
      }
    } catch (e) {
      f(`сценарий прерван на «${step}»: ` + e.message.split('\n')[0].slice(0, 160));
      fs.mkdirSync('qa-shots', { recursive: true });
      await p.screenshot({ path: `qa-shots/plat-${P}-${W}x${H}-FAIL.png` }).catch(() => {});
    }
    if (errs.length) f('ошибки консоли: ' + errs.slice(0, 3).join(' | '));
    if (ext.length) f('внешние запросы: ' + [...new Set(ext)].slice(0, 3).join(' '));
    if (missing.length) f('404: ' + [...new Set(missing)].slice(0, 3).join(' '));
    await ctx.close();
    process.stdout.write('.');
  }
  srv.closeAllConnections();
  await new Promise(res => srv.close(res));
}
await browser.close();
console.log(`\nплощадок: ${ONLY.length}, находок: ${fails.length}`);
for (const x of fails) console.log(' ✗ ' + x);
process.exit(fails.length ? 1 : 0);
