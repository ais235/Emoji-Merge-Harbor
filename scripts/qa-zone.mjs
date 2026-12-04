// Зона из пакета проходится в игре от входа до конца — этап 2 плана, «бот доходит до конца зоны».
//
// Сохранение: игрок на уровне входа в зону, все прошлые зоны обставлены, монет хватает на всю
// мебель зоны. Тест идёт так, как игрок: хаб → карточка зоны (под заголовком своего акта) →
// сцена открытия → «Купить» до последнего предмета → домой → сцена завершения зоны. Попутно:
// все картинки зоны загрузились, ошибок страницы нет, снимки комнаты и хаба — в qa-shots/.
//
//   ZONE=workshop node scripts/with-server.mjs scripts/qa-zone.mjs
//   ZONE=workshop QA_W=844 QA_H=320 node scripts/with-server.mjs scripts/qa-zone.mjs
import { chromium } from 'playwright';
import { mkdirSync, readFileSync } from 'node:fs';

const URL = process.env.GAME_URL ?? 'http://127.0.0.1:5174/';
const ZONE = process.env.ZONE ?? 'workshop';
const W = Number(process.env.QA_W ?? 390), H = Number(process.env.QA_H ?? 760);
const pack = JSON.parse(readFileSync(`src/content/zones/${ZONE}.json`, 'utf8'));
mkdirSync('qa-shots', { recursive: true });
const fails = [];
const check = (ok, msg) => { console.log(`${ok ? '  ok ' : 'FAIL '} ${msg}`); if (!ok) fails.push(msg); };

const b = await chromium.launch();
const p = await b.newPage({ viewport: { width: W, height: H } });
const errors = [];
p.on('pageerror', e => errors.push(e.message));
const badImages = new Set();
p.on('response', r => { if (r.url().includes(`/rooms/${ZONE}`) && r.status() >= 400) badImages.add(r.url()); });
await p.goto(URL, { timeout: 90_000 });
await p.waitForSelector('[data-grid-cell-index]');
await p.waitForTimeout(800);

const setup = await p.evaluate(async zone => {
  const key = 'emoji_merge_harbor_state_v2';
  const save = JSON.parse(localStorage.getItem(key));
  const { UPGRADES, HUB_ZONES, META_COIN_UPGRADES } = await import('/src/progressionData.ts');
  const { progressZoneId } = await import('/src/types.ts');
  const hz = HUB_ZONES.find(z => z.id === zone);
  const before = HUB_ZONES.filter(z => z.unlockLevel < hz.unlockLevel).map(z => progressZoneId(z.id));
  const mine = UPGRADES.filter(u => u.zone === progressZoneId(zone));
  save.progState.level = Math.max(hz.unlockLevel, ...mine.map(u => u.requiredLevel));
  save.progState.xp = 0;
  save.progState.coins = mine.reduce((s, u) => s + u.cost, 0) + 50;
  save.progState.purchasedUpgrades = [
    ...UPGRADES.filter(u => before.includes(u.zone)).map(u => u.id),
    ...META_COIN_UPGRADES,
  ];
  save.progState.unlockedZones = [...before, progressZoneId(zone)];
  localStorage.setItem(key, JSON.stringify(save));
  localStorage.setItem('tutorialStep', 'done');
  localStorage.setItem('lastDailyBonus', String(Date.now()));
  // Сцены прошлых зон уже показаны: проверяем сцены этой.
  const { STORY_BEATS } = await import('/src/story/storyData.ts');
  const mineBeats = new Set((await import('/src/content/zones/index.ts')).ZONE_PACKS.find(z => z.id === zone).story?.map(s => s.id) ?? []);
  localStorage.setItem('shownBeats', JSON.stringify(STORY_BEATS.map(s => s.id).filter(id => !mineBeats.has(id))));
  return { level: save.progState.level, act: hz.act, furniture: mine.length };
}, ZONE);
await p.reload();
await p.getByRole('button', { name: /Продолжить/ }).click();
await p.waitForTimeout(800);

const seenBeats = [];
const drainDialogs = async () => {
  for (let i = 0; i < 20; i++) {
    if (await p.locator('.finale').count()) {
      await p.getByRole('button', { name: /Продолжить играть/ }).click();
      await p.waitForTimeout(400);
      continue;
    }
    const fb = p.locator('.dm-choice[data-tut-fallback]');
    if (!(await fb.count())) return;
    seenBeats.push(await p.locator('.dm-text').innerText());
    await fb.first().click();
    await p.waitForTimeout(400);
  }
};
await drainDialogs();
const unlock = (pack.story ?? []).find(s => s.condition.type === 'zone_unlocked');
if (unlock) check(seenBeats.some(t => t === unlock.text), `сцена открытия зоны показана (${unlock.id})`);

// Хаб: заголовок акта и открытая карточка.
const ACT = { 1: 'Кафе', 2: 'Улица', 3: 'Гавань' }[setup.act];
const heads = await p.locator('section > p').allInnerTexts();
check(heads.includes(ACT), `на хабе есть раздел «${ACT}» (${heads.join(', ')})`);
const card = p.locator(`[data-tut="room-${ZONE}"]`);
await card.scrollIntoViewIfNeeded();
check(await card.isEnabled(), `карточка «${pack.name}» открыта на уровне ${setup.level}`);
await p.screenshot({ path: `qa-shots/zone-${ZONE}-hub-${W}x${H}.png` });

// Комната: картинки и покупка всей мебели.
await card.click();
await p.waitForTimeout(900);
await drainDialogs();
let bought = 0;
for (let i = 0; i < setup.furniture + 2; i++) {
  const buy = p.locator('[data-tut="buy"]').first();
  if (!(await buy.count())) break;
  await buy.scrollIntoViewIfNeeded();
  await buy.click();
  bought++;
  await p.waitForTimeout(450);
  await drainDialogs();
}
check(bought === setup.furniture, `куплено ${bought} из ${setup.furniture} предметов мебели`);
await p.waitForTimeout(600);
const imgs = await p.evaluate(zone => [...document.querySelectorAll('img')]
  .filter(i => i.src.includes(`/rooms/${zone}`))
  .map(i => ({ src: i.src.split('/').pop(), ok: i.complete && i.naturalWidth > 0 })), ZONE);
const broken = imgs.filter(i => !i.ok).map(i => i.src);
check(imgs.length >= setup.furniture && broken.length === 0 && badImages.size === 0,
  `картинки зоны загрузились: ${imgs.length}${broken.length ? ', битые: ' + broken.join(', ') : ''}${badImages.size ? ', 404: ' + [...badImages].join(', ') : ''}`);
await p.screenshot({ path: `qa-shots/zone-${ZONE}-room-${W}x${H}.png` });

// Домой: сцена завершения зоны.
await p.locator('.ds-pill-home').first().click();
await p.waitForTimeout(900);
await drainDialogs();
const done = (pack.story ?? []).find(s => s.condition.type === 'room_complete');
if (done) check(seenBeats.some(t => t === done.text), `сцена завершения зоны показана (${done.id})`);
check(errors.length === 0, `без ошибок страницы${errors.length ? ': ' + errors.join('; ') : ''}`);
await b.close();
if (fails.length) { console.log(`\nЗона ${ZONE}: ${fails.length} провалов`); process.exit(1); }
console.log(`\nЗона ${ZONE} проходится от входа до конца`);
