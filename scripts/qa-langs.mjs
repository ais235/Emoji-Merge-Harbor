// Раскладка на всех языках: scripts/qa-layout.mjs по разу на язык, несколько языков сразу.
// Снимки — qa-shots/<язык>/, журналы — qa-shots/<язык>.log, сводка находок — в консоль.
//
//   npm run qa:langs                         все языки, вся матрица
//   QA_LANGS=de,tr QA_ONLY=320x430 npm run qa:langs
import { spawn } from 'node:child_process';
import { createWriteStream, mkdirSync, readFileSync } from 'node:fs';

const langs = (process.env.QA_LANGS ?? 'ru,en,es,pt,de,fr,tr').split(',');
const PARALLEL = Number(process.env.QA_PARALLEL ?? 4);
mkdirSync('qa-shots', { recursive: true });

// Сервер — свой на каждый язык: один dev-сервер отдаёт сотни модулей на страницу, и под
// четырьмя браузерами сразу сцены не дожидались загрузки.
const run = lang => new Promise(res => {
  const log = createWriteStream(`qa-shots/${lang}.log`);
  const c = spawn(process.execPath, ['scripts/with-server.mjs', 'scripts/qa-layout.mjs'], { env: { ...process.env, QA_PORT: String(5180 + langs.indexOf(lang)), QA_LANG: lang, QA_SHOTS: `qa-shots/${lang}` } });
  c.stdout.pipe(log, { end: false }); c.stderr.pipe(log, { end: false });
  c.on('exit', code => log.end(() => {
    const text = readFileSync(`qa-shots/${lang}.log`, 'utf8');
    const i = text.indexOf('\nНаходок:');
    console.log(`=== ${lang}: ${(text.match(/^ {2}ok /gm) ?? []).length} сцен чисто${code ? '' : ', находок нет'}`);
    if (code) console.log(i >= 0 ? text.slice(i + 1).trimEnd() : text.slice(-1500));
    res(code ?? 1);
  }));
});

const queue = [...langs];
let bad = 0;
await Promise.all(Array.from({ length: PARALLEL }, async () => {
  while (queue.length) if (await run(queue.shift())) bad++;
}));
console.log(bad ? `\nЯзыков с находками: ${bad}` : `\nРаскладка: OK на всех языках (${langs.join(', ')})`);
process.exit(bad ? 1 : 0);
