/**
 * Права на звуки: `npm run check:sfx`. См. docs/sfx-licenses.md.
 *
 * Звуки — результат scripts/gen-sfx.mjs, а не скачанные файлы. Запись об этом
 * держит код: генератор собирает звуки во временную папку, и каждый файл игры
 * должен совпасть с ним байт в байт. Подложенный чужой сэмпл не совпадёт.
 */
import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const ROOT = new URL("..", import.meta.url).pathname.replace(/^\/(\w:)/, "$1");
const DIR = join(ROOT, "public", "sfx");
const DOC = join(ROOT, "docs", "sfx-licenses.md");
const fail = [];

const tmp = mkdtempSync(join(tmpdir(), "sfx-"));
try {
  execFileSync(process.execPath, [join(ROOT, "scripts", "gen-sfx.mjs")], { env: { ...process.env, SFX_OUT: tmp }, stdio: "ignore" });
  const made = readdirSync(tmp);
  const onDisk = existsSync(DIR) ? readdirSync(DIR) : [];
  const doc = existsSync(DOC) ? readFileSync(DOC, "utf8") : "";
  if (!doc) fail.push("нет docs/sfx-licenses.md");
  for (const f of onDisk) {
    if (!made.includes(f)) fail.push(`public/sfx/${f} не делает генератор — откуда он?`);
    else if (!readFileSync(join(DIR, f)).equals(readFileSync(join(tmp, f)))) fail.push(`public/sfx/${f} отличается от результата генератора — перегенерируйте: node scripts/gen-sfx.mjs`);
    if (doc && !doc.includes(`\`${f}\``)) fail.push(`${f} не описан в docs/sfx-licenses.md`);
  }
  for (const f of made) if (!onDisk.includes(f)) fail.push(`генератор делает ${f}, а в public/sfx его нет`);
  const ts = readFileSync(join(ROOT, "src", "utils", "sounds.ts"), "utf8");
  const list = ts.match(/SFX_FILES = \[([^\]]+)\]/)?.[1] ?? "";
  const names = [...list.matchAll(/"([^"]+)"/g)].map((m) => m[1]);
  if (names.length === 0) fail.push("в src/utils/sounds.ts не найден SFX_FILES");
  for (const n of names) if (!onDisk.includes(`${n}.wav`)) fail.push(`игра играет ${n}.wav, а файла нет`);
  for (const line of fail) console.log(`  FAIL ${line}`);
  console.log(fail.length ? `\nПрава на звуки: ${fail.length} проблем.` : `Права на звуки: ${onDisk.length} файлов, все — результат генератора.`);
} finally {
  rmSync(tmp, { recursive: true, force: true });
}
process.exit(fail.length ? 1 : 0);
