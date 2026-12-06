#!/usr/bin/env node
/**
 * Проверка таблицы эмоций портретов (`BEAT_EMOTION` в DialogModal.tsx).
 *
 * Зачем: запись вида `garden_unlock: "warm"` для Лены выглядит рабочей, но
 * файла `lena_warm.webp` нет — аватар молча падает в neutral, и редактор
 * уверен, что эмоцию поставил. Проверка ловит это до сборки.
 *
 * Падает, если:
 *  - эмоция указана биту, которого нет ни в storyData.ts, ни в пакетах зон;
 *  - у персонажа этого бита нет файла портрета под эту эмоцию;
 *  - портретов в каталоге меньше MIN_AVATARS (порог, чтобы проверка умела падать).
 *
 * Запуск: node scripts/check-avatars.mjs [путь/к/DialogModal.tsx]
 */
import { readFileSync, readdirSync, existsSync } from "node:fs";
import { join, dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const dialogPath = process.argv[2] ?? join(root, "src/components/DialogModal.tsx");
const MIN_AVATARS = Number(process.env.MIN_AVATARS ?? 1);

const fail = [];
const dialog = readFileSync(dialogPath, "utf8");

// --- эмоции по битам ---
const tableMatch = dialog.match(
  /const BEAT_EMOTION[^=]*=\s*\{([\s\S]*?)\n\};/
);
if (!tableMatch) {
  console.error("BEAT_EMOTION не найдена в " + dialogPath);
  process.exit(1);
}
const emotions = new Map();
for (const m of tableMatch[1].matchAll(/^\s*([A-Za-z0-9_]+)\s*:\s*"([a-z_]+)"/gm)) {
  emotions.set(m[1], m[2]);
}

// --- кто говорит в каждом бите ---
const npcOf = new Map();
const story = readFileSync(join(root, "src/story/storyData.ts"), "utf8");
for (const m of story.matchAll(
  /beat\(\s*"([A-Za-z0-9_]+)"\s*,\s*\{[^{}]*\}\s*,\s*"([A-Za-z0-9_]+)"/g
)) {
  npcOf.set(m[1], m[2]);
}
const zonesDir = join(root, "src/content/zones");
for (const f of readdirSync(zonesDir).filter((n) => n.endsWith(".json"))) {
  const pack = JSON.parse(readFileSync(join(zonesDir, f), "utf8"));
  for (const b of pack.story ?? []) npcOf.set(b.id, b.npc);
}

// --- персонаж → имя файла портрета ---
const fileOf = new Map();
for (const m of dialog.matchAll(
  /^\s{2}([a-z_]+):\s*\{[\s\S]*?file:\s*"([a-z_]+)"/gm
)) {
  fileOf.set(m[1], m[2]);
}
for (const f of readdirSync(zonesDir).filter((n) => n.endsWith(".json"))) {
  const pack = JSON.parse(readFileSync(join(zonesDir, f), "utf8"));
  for (const c of pack.npcs ?? []) fileOf.set(c.id, c.id);
}

const avatarsDir = join(root, "public/avatars");
const avatars = readdirSync(avatarsDir).filter((n) => n.endsWith(".webp"));
if (avatars.length < MIN_AVATARS) {
  fail.push(`портретов ${avatars.length}, порог MIN_AVATARS=${MIN_AVATARS}`);
}

for (const [beatId, emotion] of emotions) {
  const npc = npcOf.get(beatId);
  if (!npc) {
    fail.push(`${beatId}: эмоция "${emotion}" задана биту, которого нет в сюжете`);
    continue;
  }
  const file = fileOf.get(npc) ?? npc;
  const rel = `public/avatars/${file}_${emotion}.webp`;
  if (!existsSync(join(root, rel))) {
    const have = avatars
      .filter((n) => n.startsWith(file + "_"))
      .map((n) => n.slice(file.length + 1, -5))
      .join(", ");
    fail.push(
      `${beatId}: ${npc} не умеет "${emotion}" — нет ${rel}; есть: ${have || "ничего"}`
    );
  }
}

console.log(
  `эмоций в таблице: ${emotions.size}, портретов: ${avatars.length}, битов в сюжете: ${npcOf.size}`
);
if (fail.length > 0) {
  console.error("\nFAIL:");
  for (const f of fail) console.error("  - " + f);
  process.exit(1);
}
console.log("PASS: у каждой заданной эмоции есть портрет");
