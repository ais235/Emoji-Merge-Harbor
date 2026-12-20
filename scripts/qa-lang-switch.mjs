// Язык вживую, в настоящем браузере: автоопределение и переключатель в настройках.
//
//   - новый игрок с браузером на своём языке сразу видит игру на нём, на незнакомом — по-английски;
//   - грузится только словарь этого языка;
//   - переключатель проходит по кругу через все языки: текст меняется, выбор переживает
//     перезагрузку и сильнее языка браузера, прогресс на месте;
//   - аналитика: lang — текущий, first_lang — язык первого запуска, есть language_change.
//
//   node scripts/with-server.mjs scripts/qa-lang-switch.mjs
import { chromium } from 'playwright';
import { readFileSync, readdirSync } from 'node:fs';

const URL = process.env.GAME_URL ?? 'http://127.0.0.1:5174/';
const HTML = { en: 'en', es: 'es', pt: 'pt-BR', de: 'de', fr: 'fr', tr: 'tr', ru: 'ru' };
const dict = { ru: {} };
for (const l of Object.keys(HTML)) {
  if (l === 'ru') continue;
  const dir = new globalThis.URL(`../src/i18n/${l}/`, import.meta.url);
  dict[l] = {};
  for (const f of readdirSync(dir, { recursive: true })) if (f.endsWith('.json')) Object.assign(dict[l], JSON.parse(readFileSync(new globalThis.URL(f.replace(/\\/g, '/'), dir), 'utf8')));
}
const tr = (l, ru) => dict[l][ru] ?? ru;

const fails = [];
const check = (ok, msg) => { console.log(`${ok ? '  ok ' : 'FAIL '} ${msg}`); if (!ok) fails.push(msg); };
const b = await chromium.launch();
const open = async locale => {
  const ctx = await b.newContext({ viewport: { width: 390, height: 760 }, locale });
  const p = await ctx.newPage();
  p.loaded = new Set();
  p.on('pageerror', e => fails.push(`${locale}: ${e.message}`));
  p.on('request', r => { const m = r.url().match(/\/src\/i18n\/(\w\w)\/index\.ts/); if (m) p.loaded.add(m[1]); });
  await p.goto(URL, { timeout: 90_000 });
  await p.waitForSelector('[data-grid-cell-index]', { timeout: 60_000 });
  return { ctx, p };
};
const htmlLang = p => p.evaluate(() => document.documentElement.lang);
const events = p => p.evaluate(() => JSON.parse(localStorage.getItem('emh_events_v1') ?? '[]'));

for (const [locale, want] of [['es-MX', 'es'], ['pt-BR', 'pt'], ['pt-PT', 'pt'], ['de-AT', 'de'], ['fr-CA', 'fr'], ['tr-TR', 'tr'], ['ru-RU', 'ru'], ['uk-UA', 'ru'], ['en-GB', 'en'], ['ja-JP', 'en'], ['it-IT', 'en']]) {
  const { ctx, p } = await open(locale);
  const got = await htmlLang(p), e = (await events(p)).find(x => x.name === 'session_start');
  check(got === HTML[want], `браузер ${locale} → ${got}`);
  check([...p.loaded].join() === (want === 'ru' ? '' : want), `  загружен словарь: ${[...p.loaded].join() || 'никакого'}`);
  check(e?.params.lang === want && e.params.first_lang === want && e.params.lang_source === 'auto' && e.params.browser_lang?.startsWith(locale.slice(0, 2)), `  session_start: ${JSON.stringify(e?.params)}`);
  await ctx.close();
}

// Круг по всем языкам через настройки; начинаем с браузера на немецком.
const { ctx, p } = await open('de-DE');
await p.evaluate(() => {
  localStorage.setItem('tutorialStep', 'done');
  localStorage.setItem('shownBeats', JSON.stringify(['start', 'start_b', 'first_order', 'first_upgrade', 'tom_garage']));
  localStorage.setItem('lastDailyBonus', String(Date.now()));
  const k = 'emoji_merge_harbor_state_v2', s = JSON.parse(localStorage.getItem(k));
  s.progState.coins = 777; localStorage.setItem(k, JSON.stringify(s));
});
await p.reload();
const name = (l, ru) => p.getByRole('button', { name: tr(l, ru), exact: true }).first();
let cur = 'de';
for (const to of ['fr', 'tr', 'pt', 'es', 'en', 'ru', 'de']) {
  await name(cur, 'Настройки').click({ timeout: 15_000 });
  await p.locator(`[data-lang-picker] [data-lang="${to}"]`).click();
  await p.waitForFunction(h => document.documentElement.lang === h, HTML[to], { timeout: 15_000 }).catch(() => {});
  const ok = await name(to, 'Настройки').waitFor({ timeout: 15_000 }).then(() => true, () => false);
  check(ok && await htmlLang(p) === HTML[to], `переключатель ${cur} → ${to}: меню на новом языке`);
  const last = (await events(p)).filter(x => x.name === 'language_change').at(-1);
  check(last?.params.to === to && last.params.lang === cur && last.params.first_lang === 'de', `  language_change: ${JSON.stringify(last?.params)}`);
  cur = to;
  if (to === 'tr') {
    await p.reload();
    await name('tr', 'Настройки').waitFor({ timeout: 15_000 }).catch(() => {});
    check(await htmlLang(p) === 'tr', '  выбор пережил перезагрузку и сильнее языка браузера');
  }
}
check(await p.evaluate(() => JSON.parse(localStorage.getItem('emoji_merge_harbor_state_v2')).progState.coins) === 777, 'прогресс после семи смен языка на месте');
await ctx.close();
await b.close();
console.log(fails.length ? `\nНаходок: ${fails.length}\n${fails.join('\n')}` : '\nЯзык: OK — автоопределение, переключатель, аналитика');
process.exit(fails.length ? 1 : 0);
