/**
 * Права на музыку: каждый файл в public/music описан в docs/music-licenses.md.
 *
 * Зачем: до 3 декабря 2026 в папке лежали четыре mp3 без единой записи о том,
 * откуда они. Музыка была законной, но подтвердить это было нечем, и пункт
 * «права» в оценке готовности стоял нулём. Запись руками гниёт — её проверяет код.
 *
 * Падает, если:
 *   - в public/music есть аудиофайл, которого нет в документе;
 *   - документ ссылается на файл, которого нет на диске;
 *   - трек из MUSIC_TRACKS (src/utils/music.ts) не описан или не существует;
 *   - у записи нет ссылки на источник или названия лицензии.
 */
import { readFileSync, readdirSync, existsSync } from "node:fs";
import { join } from "node:path";

const ROOT = new URL("..", import.meta.url).pathname.replace(/^\/(\w:)/, "$1");
const MUSIC_DIR = join(ROOT, "public", "music");
const DOC = join(ROOT, "docs", "music-licenses.md");
const MUSIC_TS = join(ROOT, "src", "utils", "music.ts");

const AUDIO = /\.(mp3|ogg|wav|m4a|opus|flac)$/i;

const fail = [];
const ok = [];

if (!existsSync(DOC)) {
  console.error("FAIL нет docs/music-licenses.md — права на музыку негде подтвердить");
  process.exit(1);
}

const doc = readFileSync(DOC, "utf8");

/** Записи документа: строка таблицы «| Файл | `имя` |» и секция вокруг неё. */
const sections = doc.split(/^### /m).slice(1);
const described = new Map();
for (const sec of sections) {
  const title = sec.split("\n", 1)[0].trim();
  const file = sec.match(/\|\s*Файл\s*\|\s*`([^`]+)`\s*\|/);
  if (!file) continue;
  const source = /\|\s*Источник\s*\|\s*(https?:\/\/\S+)\s*\|/.test(sec);
  const license = /\|\s*Лицензия\s*\|\s*\S+/.test(sec);
  described.set(file[1], { title, source, license });
}

if (described.size === 0) fail.push("в docs/music-licenses.md нет ни одной записи о треке");

const onDisk = existsSync(MUSIC_DIR)
  ? readdirSync(MUSIC_DIR).filter((f) => AUDIO.test(f))
  : [];

for (const f of onDisk) {
  const rec = described.get(f);
  if (!rec) {
    fail.push(`файл public/music/${f} не описан в docs/music-licenses.md`);
    continue;
  }
  if (!rec.source) fail.push(`у «${rec.title}» нет ссылки на источник`);
  else if (!rec.license) fail.push(`у «${rec.title}» не названа лицензия`);
  else ok.push(`${f} — ${rec.title}`);
}

for (const [f, rec] of described) {
  if (!onDisk.includes(f)) fail.push(`«${rec.title}»: файла public/music/${f} нет на диске`);
}

/** Треки, которые игра действительно играет. */
const ts = readFileSync(MUSIC_TS, "utf8");
const listed = [...ts.matchAll(/"\/music\/([^"]+)"/g)].map((m) => m[1]);
if (listed.length === 0) fail.push("в src/utils/music.ts не найден ни один трек");
for (const f of listed) {
  if (!described.has(f)) fail.push(`MUSIC_TRACKS играет ${f}, а в документе его нет`);
  else if (!onDisk.includes(f)) fail.push(`MUSIC_TRACKS играет ${f}, а файла нет`);
}

for (const line of ok) console.log(`  ok  ${line}`);
for (const line of fail) console.log(`  FAIL ${line}`);
console.log(
  fail.length === 0
    ? `\nПрава на музыку: ${ok.length} ${ok.length === 1 ? "трек описан" : "трека описаны"}, играется ${listed.length}.`
    : `\nПрава на музыку: ${fail.length} ${fail.length === 1 ? "проблема" : "проблем"}.`
);
process.exit(fail.length === 0 ? 0 : 1);
