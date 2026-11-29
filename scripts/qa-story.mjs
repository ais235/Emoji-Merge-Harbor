// Сюжет переживает перезагрузку: показанная реплика не возвращается.
// Регрессия: в StrictMode эффект записи затирал сохранённый список пустым (30.11.2026).
//   node scripts/with-server.mjs scripts/qa-story.mjs
import { chromium } from 'playwright';
const URL = process.env.GAME_URL ?? 'http://127.0.0.1:5174/';
const b = await chromium.launch();
const p = await b.newPage({ viewport: { width: 390, height: 760 } });
const errors = [];
p.on('pageerror', e => errors.push(e.message));
const fails = [];
const check = (ok, msg) => { console.log(`${ok ? '  ok ' : 'FAIL '} ${msg}`); if (!ok) fails.push(msg); };

await p.goto(URL, { timeout: 90000 });
// Новый игрок начинает на поле; сюжет показывается дома.
await p.locator('[data-tut="home"]').click();
await p.waitForTimeout(800);
check((await p.locator('body').innerText()).includes('Наконец-то'), 'новому игроку показана первая реплика Лены');
await p.getByRole('button', { name: 'Да, давай!' }).click();
await p.waitForTimeout(500);
await p.getByRole('button', { name: 'Забрать!' }).click({ timeout: 2000 }).catch(() => {});
await p.reload();
await p.waitForTimeout(800);
await p.getByRole('button', { name: /Продолжить/ }).click();
await p.waitForTimeout(800);
check(!(await p.locator('body').innerText()).includes('Наконец-то'), 'после перезагрузки первая реплика не повторяется');
check(errors.length === 0, `без ошибок страницы${errors.length ? ': ' + errors.join('; ') : ''}`);
await b.close();
process.exit(fails.length ? 1 : 0);
