// Первые две минуты живой игры — то, на что не смотрела ни одна проверка.
//
// Оценка 03.12.2026 нашла девять дефектов, и все девять ловятся в первые две минуты:
// проверки мерили кегль, палец и перекрытия, а выдаёт ли генератор предмет и живо ли
// поле без энергии — не смотрел никто. Этот файл закрывает именно эту слепую зону:
// каждый пункт здесь воспроизводит действие игрока и смотрит на результат, а не на вёрстку.
//
//   node scripts/with-server.mjs scripts/qa-defects.mjs
//   QA_W=743 QA_H=360 node scripts/with-server.mjs scripts/qa-defects.mjs
import { chromium } from 'playwright';

const URL = process.env.GAME_URL ?? 'http://127.0.0.1:5174/';
const W = Number(process.env.QA_W ?? 390), H = Number(process.env.QA_H ?? 760);
const KEY = 'emoji_merge_harbor_state_v2';
// Пол матрицы: телефон поперёк в браузере (шапка браузера + панель площадки съели
// высоту) и самый узкий вертикальный. Именно на них центрированное окно не влезает.
const LOW = [[568, 260], [712, 292], [767, 330], [743, 360], [320, 430]];

const fails = [];
const check = (ok, msg) => { console.log(`${ok ? '  ok ' : 'FAIL '} ${msg}`); if (!ok) fails.push(msg); };

const b = await chromium.launch();

/** Страница с уже пройденным обучением и без окна бонуса дня — чистый игровой экран. */
async function openField(width, height, { yandexSdk = false } = {}) {
  const p = await b.newPage({ viewport: { width, height } });
  // Заглушка площадки: только с ней видно кнопки рекламы, а значит и их поведение.
  if (yandexSdk) await p.addInitScript(() => { window.YaGames = {}; });
  await p.goto(URL, { timeout: 90_000 });
  await p.waitForSelector('[data-grid-cell-index]', { timeout: 30_000 });
  await p.evaluate(async () => {
    localStorage.setItem('tutorialStep', 'done');
    localStorage.setItem('lastDailyBonus', String(Date.now()));
    localStorage.setItem('finaleShown', '1');
    // Все сюжетные сцены — показанными: иначе реплика Лены встаёт на пути к полю.
    const { STORY_BEATS } = await import('/src/story/storyData.ts');
    localStorage.setItem('shownBeats', JSON.stringify(STORY_BEATS.map(x => x.id)));
  });
  await toField(p);
  return p;
}

/** С любого экрана — на поле: «Продолжить» в меню, потом «Играть» на «Доме». */
async function toField(p) {
  await p.reload();
  await p.waitForTimeout(800);
  const cont = p.getByRole('button', { name: /Продолжить/ });
  if (await cont.count()) { await cont.first().click(); await p.waitForTimeout(900); }
  const play = p.getByRole('button', { name: /^Играть/ });
  if (await play.count()) { await play.first().click(); await p.waitForTimeout(900); }
  await p.waitForSelector('[data-grid-cell-index]', { timeout: 30_000 });
  await p.waitForTimeout(400);
}

const save = p => p.evaluate(k => JSON.parse(localStorage.getItem(k)), KEY);
const patch = async (p, fn) => {
  await p.evaluate(([k, src]) => {
    const s = JSON.parse(localStorage.getItem(k));
    new Function('s', src)(s);
    localStorage.setItem(k, JSON.stringify(s));
  }, [KEY, fn]);
  await toField(p);
};
const items = async p => (await save(p)).gameState.grid.filter(c => c.item != null).length;
const energy = async p => (await save(p)).gameState.energy;
const generatorIndex = async p => (await save(p)).gameState.grid.findIndex(c => c.cellType === 'generator' && c.item);

/** Жмём генератор n раз: нужна сливаемая пара, иначе «нет энергии» совпадёт с «нет ходов». */
async function fillField(p, n) {
  const gen = await generatorIndex(p);
  for (let i = 0; i < n; i++) {
    await p.locator(`[data-grid-cell-index="${gen}"]`).click();
    await p.waitForTimeout(260);
  }
}

// ── 1. Генератор выдаёт предмет с первого тапа ────────────────────────────────
{
  const p = await openField(W, H);
  const gen = await generatorIndex(p);
  check(gen >= 0, 'на поле есть генератор');
  if (gen >= 0) {
    const was = await items(p), wasE = await energy(p);
    await p.locator(`[data-grid-cell-index="${gen}"]`).click();
    await p.waitForTimeout(500);
    const now = await items(p), nowE = await energy(p);
    check(now === was + 1, `один тап по генератору выдаёт один предмет (было ${was}, стало ${now})`);
    check(nowE === wasE - 1, `один тап тратит одну энергию (было ${wasE}, стало ${nowE})`);
  }
  await p.close();
}

// ── 2. При нуле энергии поле остаётся живым ───────────────────────────────────
{
  const p = await openField(W, H);
  await fillField(p, 6);
  await patch(p, 's.gameState.energy = 0;');
  check(!(await p.evaluate(() => document.body.innerText.includes('Нет доступных ходов'))),
    'на поле есть что слить — проверяем именно «нет энергии», а не «нет ходов»');
  const seen = await p.evaluate(() => document.body.innerText.includes('Энергия закончилась'));
  check(seen, 'при нуле энергии игра говорит об этом');
  const cells = await p.locator('[data-grid-cell-index]').count();
  // Считаем только клетки, видимые в рамке поля: уехавшая под её край достижима прокруткой.
  const covered = await p.evaluate(() => {
    const field = document.querySelector('.game-field').getBoundingClientRect();
    const blocked = [];
    for (const el of document.querySelectorAll('[data-grid-cell-index]')) {
      const r = el.getBoundingClientRect();
      if (r.width < 4 || r.height < 4) continue;
      const x = r.x + r.width / 2, y = r.y + r.height / 2;
      if (x < field.left || x > field.right || y < field.top || y > field.bottom) continue;
      const hit = document.elementFromPoint(x, y);
      if (!hit?.closest('[data-grid-cell-index]')) blocked.push(el.getAttribute('data-grid-cell-index'));
    }
    return blocked;
  });
  check(cells > 0 && covered.length === 0,
    `при нуле энергии клетки поля нажимаются (накрыто ${covered.length} из ${cells}: ${covered.slice(0, 6).join(', ')})`);
  await p.close();
}

// ── 3. Тост с игрового экрана доходит до игрока ───────────────────────────────
{
  const p = await openField(W, H, { yandexSdk: true });
  await fillField(p, 6);
  await patch(p, 's.gameState.energy = 0;');
  const ad = p.getByRole('button', { name: /Смотреть рекламу/ });
  check(await ad.count() > 0, 'при нуле энергии кнопка рекламы есть (заглушка площадки)');
  if (await ad.count()) {
    await ad.first().click();
    await p.waitForTimeout(700);
    const toast = await p.evaluate(() => [...document.querySelectorAll('[data-toast]')]
      .map(e => e.innerText.trim()).filter(Boolean));
    check(toast.some(t => /реклам/i.test(t)),
      `тост с игрового экрана доходит до игрока (тосты: ${toast.join(' | ') || 'ни одного'})`);
  }
  await p.close();
}

// ── 4. «Как играть» и «Нет доступных ходов» в низком окне ─────────────────────
for (const [w, h] of LOW) {
  const p = await openField(w, h);

  await p.getByRole('button', { name: 'Справка по игре' }).click();
  await p.waitForTimeout(400);
  const ok = p.getByRole('button', { name: 'Понятно' });
  check(await ok.count() > 0, `${w}×${h}: окно «Как играть» открылось`);
  if (await ok.count()) {
    await ok.scrollIntoViewIfNeeded().catch(() => {});
    const reach = await ok.evaluate(el => {
      const r = el.getBoundingClientRect();
      const inView = r.top >= 0 && r.bottom <= innerHeight && r.left >= 0 && r.right <= innerWidth;
      const hit = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
      return { inView, mine: hit === el || el.contains(hit) };
    });
    check(reach.inView && reach.mine,
      `${w}×${h}: кнопка «Понятно» в окне и не накрыта (в окне: ${reach.inView}, своя: ${reach.mine})`);
    await ok.click();
  }

  // Нет ходов: пустое поле и ноль энергии — генератор без энергии не считается ходом.
  await patch(p, 's.gameState.energy = 0; s.gameState.grid = s.gameState.grid.map(c => c.cellType === "generator" ? c : { ...c, item: null });');
  check(await p.evaluate(() => document.body.innerText.includes('Нет доступных ходов')),
    `${w}×${h}: без ходов игра об этом говорит`);
  const home = p.locator('.ds-pill-home').first();
  check(await home.count() > 0, `${w}×${h}: кнопка «домой» в шапке есть`);
  if (await home.count()) {
    // И нажатие по центру, и геометрия: карточка не должна заходить на шапку вовсе —
    // накрытой может оказаться любая её часть, не только кнопка «домой».
    const over = await p.evaluate(() => {
      const head = document.querySelector('.ds-card-peach')?.getBoundingClientRect();
      const card = document.querySelector('[aria-labelledby="no-moves-title"]')?.getBoundingClientRect();
      const pill = document.querySelector('.ds-pill-home')?.getBoundingClientRect();
      const hit = pill && document.elementFromPoint(pill.x + pill.width / 2, pill.y + pill.height / 2);
      const overlap = head && card
        ? Math.max(0, Math.min(head.bottom, card.bottom) - Math.max(head.top, card.top)) *
          Math.max(0, Math.min(head.right, card.right) - Math.max(head.left, card.left))
        : 0;
      return { overlap: Math.round(overlap), homeFree: Boolean(hit && document.querySelector('.ds-pill-home').contains(hit)) };
    });
    check(over.homeFree && over.overlap === 0,
      `${w}×${h}: окно «Нет доступных ходов» не заходит на шапку (наложение ${over.overlap} px², «домой» свободна: ${over.homeFree})`);
  }
  await p.close();
}

// ── 5. Без ходов и без энергии кнопка рекламы достижима: ролик вернёт и то и другое ──
{
  const p = await openField(W, H, { yandexSdk: true });
  await patch(p, 's.gameState.energy = 0; s.gameState.grid = s.gameState.grid.map(c => c.cellType === "generator" ? c : { ...c, item: null });');
  check(await p.evaluate(() => document.body.innerText.includes('Нет доступных ходов')), 'состояние «нет ходов» получено');
  const ad = p.getByRole('button', { name: /Смотреть рекламу/ });
  check(await ad.count() > 0, 'в карточке «Нет доступных ходов» есть кнопка рекламы');
  if (await ad.count()) {
    const reach = await ad.first().evaluate(el => {
      const r = el.getBoundingClientRect();
      const hit = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
      return r.top >= 0 && r.bottom <= innerHeight && (hit === el || el.contains(hit));
    });
    check(reach, 'кнопка рекламы без ходов нажимается и не накрыта');
  }
  await p.close();
}

// ── Заряды генератора ────────────────────────────────────────────────────────
// Правило «проверка смотрит только туда, куда её послали»: заряды считаются
// лениво из метки времени в сохранении, и арифметику покрывает smoke. Здесь
// проверяется другое — что живая игра эти заряды действительно тратит,
// показывает их игроку и останавливает тап, когда они кончились.
{
  const p = await openField(W, H);
  const gen = await generatorIndex(p);
  if (gen < 0) check(false, 'заряды: генератора нет');
  else {
    // Полоска показывает долю, точное число — в подсказке; читаем и то и другое.
    const bar = () => p.evaluate((i) => {
      const el = document.querySelector(`[data-grid-cell-index="${i}"] span[title]`);
      const fill = el?.firstElementChild;
      return el ? { title: el.getAttribute('title'), width: fill ? fill.style.width : null } : null;
    }, gen);
    const before = await bar();
    check(before?.title === 'Зарядов: 15 из 15', `заряды видны игроку до тапа (подсказка «${before?.title}»)`);
    check(before?.width === '100%', `полоска полная до тапа (${before?.width})`);

    await p.locator(`[data-grid-cell-index="${gen}"]`).click();
    await p.waitForTimeout(320);
    const after = await bar();
    check(after?.title === 'Зарядов: 14 из 15', `тап тратит заряд (подсказка «${after?.title}»)`);
    check(after?.width === '93%', `полоска убывает (${after?.width})`);

    const stored = await p.evaluate(
      ([k, i]) => JSON.parse(localStorage.getItem(k)).gameState.grid[i].charges,
      [KEY, gen]
    );
    check(stored === 14, `остаток зарядов попадает в сохранение (${stored})`);
  }
  await p.close();
}

{
  // Пустой генератор молчит: предметов не прибавляется, энергия цела.
  const p = await openField(W, H);
  const gen = await generatorIndex(p);
  if (gen >= 0) {
    await patch(p, `s.gameState.grid[${gen}].charges = 0; s.gameState.grid[${gen}].chargesAt = Date.now();`);
    const was = await items(p), wasE = await energy(p);
    await p.locator(`[data-grid-cell-index="${gen}"]`).click();
    await p.waitForTimeout(420);
    check((await items(p)) === was, 'пустой генератор не выдаёт предмет');
    check((await energy(p)) === wasE, 'пустой генератор не тратит энергию');
    const toldWhy = await p.evaluate(() =>
      [...document.querySelectorAll('[data-toast], [role="status"]')].some((el) =>
        /отдыхает|заряд/i.test(el.textContent ?? '')
      )
    );
    check(toldWhy, 'игроку сказано, почему генератор молчит');
  }
  await p.close();
}

// ── Пузырь ───────────────────────────────────────────────────────────────────
// Пузырь обещает, что внутри не рядовая единица. Пока он цел, предмет не
// участвует ни в чём: иначе он был бы косметикой поверх обычной выдачи.
// Пузырь ставится руками: ждать удачной выдачи — значит сделать проверку
// случайной, а она должна падать всегда или никогда.
{
  const p = await openField(W, H);
  const gen = await generatorIndex(p);
  if (gen >= 0) {
    await p.locator(`[data-grid-cell-index="${gen}"]`).click();
    await p.waitForTimeout(340);
    const idx = await p.evaluate(
      ([k, g]) => {
        const s = JSON.parse(localStorage.getItem(k));
        return s.gameState.grid.findIndex((c, i) => i !== g && c.item != null && c.cellType === 'item');
      },
      [KEY, gen]
    );
    if (idx < 0) check(false, 'пузырь: генератор ничего не выдал');
    else {
      await patch(p, `s.gameState.grid[${idx}] = { ...s.gameState.grid[${idx}], bubbled: true };`);

      const survived = await p.evaluate(
        ([k, i]) => JSON.parse(localStorage.getItem(k)).gameState.grid[i].bubbled === true,
        [KEY, idx]
      );
      check(survived, 'пузырь переживает перезагрузку, а не снимается сам');

      const shown = await p.evaluate(
        (i) => Boolean(document.querySelector(`[data-grid-cell-index="${i}"] .cell-bubble`)),
        idx
      );
      check(shown, 'пузырь виден на клетке');

      await p.locator(`[data-grid-cell-index="${idx}"]`).click();
      await p.waitForTimeout(420);
      const popped = await p.evaluate(
        ([k, i]) => JSON.parse(localStorage.getItem(k)).gameState.grid[i].bubbled !== true,
        [KEY, idx]
      );
      check(popped, 'тап лопает пузырь');
    }
  }
  await p.close();
}

// ── Бейдж зарядов не закрывает картинку генератора ───────────────────────────
// Проверка раскладки этот случай не поймает: бейдж `pointer-events-none`, а
// `elementFromPoint` такие элементы не видит — то есть чем надёжнее он закрывает
// картинку, тем увереннее проходит ту проверку. Поэтому меряем геометрией.
// Абсолютная подпись поверх картинки — всегда мина: ей нужно поле, в которое
// не заходит ничего другого.
for (const [w, h] of [[320, 430], [568, 260], [390, 760]]) {
  const p = await openField(w, h);
  const gen = await generatorIndex(p);
  if (gen < 0) { check(false, `${w}×${h}: генератора нет`); await p.close(); continue; }
  const r = await p.evaluate((i) => {
    const cell = document.querySelector(`[data-grid-cell-index="${i}"]`);
    if (!cell) return { err: 'клетки нет в DOM' };
    const badge = cell.querySelector('span[title]');
    const icon = cell.querySelector('img, svg');
    if (!badge || !icon) return { err: !badge ? 'бейджа нет' : 'картинки нет' };
    const a = badge.getBoundingClientRect(), c = icon.getBoundingClientRect(), cr = cell.getBoundingClientRect();
    const ox = Math.max(0, Math.min(a.right, c.right) - Math.max(a.left, c.left));
    const oy = Math.max(0, Math.min(a.bottom, c.bottom) - Math.max(a.top, c.top));
    return {
      cell: `${Math.round(cr.width)}×${Math.round(cr.height)}`,
      overlap: Math.round(ox * oy),
      iconArea: Math.round(c.width * c.height),
      inside: a.right <= cr.right + 0.5 && a.bottom <= cr.bottom + 0.5,
    };
  }, gen);
  if (r.err) check(false, `${w}×${h}: бейдж зарядов — ${r.err}`);
  else {
    const share = r.iconArea ? Math.round((r.overlap / r.iconArea) * 100) : 100;
    const limit = Number(process.env.MAX_BADGE_OVERLAP ?? 12);
    check(
      share <= limit && r.inside,
      `${w}×${h}: бейдж зарядов закрывает ${share}% картинки (порог ${limit}%), в клетке: ${r.inside}; клетка ${r.cell}`
    );
  }
  await p.close();
}

await b.close();
console.log(fails.length ? `\nпровалено: ${fails.length}` : '\n  ok  первые две минуты чисты');
process.exit(fails.length ? 1 : 0);
