// Обучение на нескольких окнах подряд: телефон, низкий телефон в браузере,
// телефон поперёк, ноутбук. Каждое окно — отдельный прогон qa-onboarding.mjs.
//   node scripts/with-server.mjs scripts/qa-onboarding-all.mjs
import { spawnSync } from 'node:child_process';

const WINDOWS = (process.env.QA_WINDOWS ?? '390x760,360x487,320x430,568x260,844x320,1366x768').split(',');
let failed = 0;
for (const wh of WINDOWS) {
  const [w, h] = wh.split('x');
  console.log(`\n== ${wh}`);
  const r = spawnSync(process.execPath, ['scripts/qa-onboarding.mjs'], { stdio: 'inherit', env: { ...process.env, QA_W: w, QA_H: h } });
  if (r.status !== 0) failed++;
}
console.log(`\nОбучение: ${WINDOWS.length - failed} из ${WINDOWS.length} окон пройдены`);
process.exit(failed ? 1 : 0);
