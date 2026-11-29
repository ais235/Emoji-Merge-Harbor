// Снимки всех комнат с купленной мебелью — для расстановки и для промо.
//   node scripts/with-server.mjs scripts/shot-rooms.mjs [lounge,secret,garden]
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';
const URL = process.env.GAME_URL ?? 'http://127.0.0.1:5174/';
const rooms = (process.argv[2] ?? 'hall,kitchen,bedroom,bathroom,terrace,office,lounge,secret,garden').split(',');
const W = Number(process.env.QA_W ?? 520), H = Number(process.env.QA_H ?? 900);
mkdirSync('qa-shots', { recursive: true });
const b = await chromium.launch();
const p = await b.newPage({ viewport: { width: W, height: H } });
await p.goto(URL, { timeout: 90_000 });
await p.waitForSelector('[data-grid-cell-index]');
await p.waitForTimeout(800);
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
  localStorage.setItem('shownBeats', JSON.stringify((await import('/src/story/storyData.ts')).STORY_BEATS.map(b => b.id)));
});
await p.reload();
await p.getByRole('button', { name: /Продолжить/ }).click();
await p.waitForTimeout(600);
for (const r of rooms) {
  await p.locator(`[data-tut="room-${r}"]`).click();
  await p.waitForTimeout(900);
  await p.locator('.room-canvas').screenshot({ path: `qa-shots/room-${r}.png` });
  console.log('снят', r);
  await p.locator('.ds-pill-home').first().click();
  await p.waitForTimeout(400);
}
await b.close();
