/** Автоопределение языка: `tsx scripts/lang-test.ts` (входит в `npm run check`). */
import { matchLang, pickLang } from "../src/i18n";

const cases: [string[], string][] = [
  [["es-MX", "en"], "es"],
  [["es_419"], "es"],
  [["pt-BR"], "pt"],
  [["pt-PT"], "pt"],
  [["de-AT", "de", "en"], "de"],
  [["fr-CA"], "fr"],
  [["tr-TR"], "tr"],
  [["ru-RU", "en"], "ru"],
  [["uk-UA", "en"], "ru"],
  [["en-GB", "de"], "en"],
  // Первый язык не переведён — берётся следующий из предпочтений, а не сразу английский.
  [["it-IT", "fr-FR", "en"], "fr"],
  // Незнакомый язык и пустой список — английский.
  [["ja-JP"], "en"],
  [["est"], "en"],
  [[], "en"],
  [[""], "en"],
];
const fail = cases.filter(([codes, want]) => pickLang(codes) !== want).map(([c, want]) => `${JSON.stringify(c)} → ${pickLang(c)}, а нужно ${want}`);
if (matchLang("xx") !== null || matchLang(null) !== null) fail.push("неизвестный код должен давать null");
for (const f of fail) console.log(`  FAIL ${f}`);
console.log(fail.length ? `Язык: ${fail.length} ошибок` : `Язык: OK — ${cases.length} случаев автоопределения`);
process.exit(fail.length ? 1 : 0);
