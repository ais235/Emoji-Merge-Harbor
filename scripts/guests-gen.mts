// Гости заказов: 12 разных людей, а не одно лицо в двенадцати костюмах.
// Отзыв 06.12.2026: «фигурки людей так вырезаны, что я не понимаю, кто это, лица почти одинаковые».
// Старый набор рисовался по одному образцу — каштановые волосы и одни черты у всех. Здесь каждому
// задан свой возраст, цвет кожи, волосы и примета, а профессию держит предмет у груди, чтобы её
// было видно и в карточке, где портрет обрезан по пояс.
//
//   npx tsx scripts/guests-gen.mts           — сгенерировать оба листа и нарезать
//   npx tsx scripts/guests-gen.mts --slice   — только перерезать готовые листы
//   npx tsx scripts/guests-gen.mts --redo business,mechanic,firefighter — перерисовать только этих одним листом
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import sharp from "sharp";
import { sliceSheet } from "./lib/sheet-slice.mts";

const OUT = "art/guests";
const GEN_PY = path.join(os.homedir(), ".claude/skills/gamedev-pipeline/vendor/ref2game/scripts/gen.py");
const COLS = 3, ROWS = 2, CELL = 512;
const STYLE_REF = "public/avatars/customer_mechanic.webp";

/** Роль = имя файла, внешность — нарочно непохожая на соседей. */
const CAST: { id: string; look: string }[][] = [
  [
    { id: "artist", look: "a young woman with a short bright red bob, freckles and a green beret, a paint smudge on her cheek, paint-stained apron, holding a palette and brush up near her shoulder" },
    { id: "cook_f", look: "a cheerful plump woman in her fifties with dark brown skin and rosy cheeks, tall white chef hat, white chef jacket, holding a wooden spoon and a small pot at chest height" },
    { id: "medic", look: "a young East Asian woman with straight black hair in a high ponytail, mint green scrubs, a stethoscope around her neck, holding a clipboard at chest height" },
    { id: "scientist_f", look: "an older woman in her sixties with short silver-grey hair and big round purple glasses, white lab coat, holding a bubbling green flask at chest height" },
    { id: "teacher", look: "an elderly woman with white hair in a neat bun, half-moon glasses on a chain, a mustard cardigan, holding an open book at chest height" },
    { id: "student", look: "a teenage boy with curly black hair and light brown skin, wide grin, orange hoodie with a backpack strap, holding a stack of notebooks at chest height" },
  ],
  [
    { id: "business", look: "a slim cheerful man in his thirties with neat side-parted blond hair, clean-shaven, light skin, light grey suit, white shirt and teal tie, holding a tablet against his chest with one hand and giving a small wave with the other" },
    { id: "farmer", look: "an old man with a big bushy white beard and red nose, straw hat, plaid shirt and denim overalls, holding a basket of carrots at chest height" },
    { id: "firefighter", look: "a strong young woman with a long blonde braid over her shoulder, red fire helmet, red-and-yellow firefighter jacket with reflective stripes, gloved hand giving a thumbs up at chest height, no hose and nothing else in her hands" },
    { id: "mechanic", look: "a stocky friendly East Asian man in his forties with a short black buzz cut and light stubble, red baseball cap worn backwards, clean dark-blue work overalls with a round name patch and a rag in the chest pocket, holding a big silver wrench at chest height; no dirt or smudges" },
    { id: "pilot", look: "a man in his fifties with dark skin and short grey hair and a grey moustache, white captain shirt with gold stripes, holding a captain hat at chest height" },
    { id: "police", look: "a young South Asian woman with dark hair in a low bun, navy police cap and uniform with a silver badge, holding a whistle at chest height" },
  ],
];

const redoArg = process.argv.find((a) => a.startsWith("--redo"));
const redoIds = redoArg ? (redoArg.split("=")[1] ?? process.argv[process.argv.indexOf(redoArg) + 1] ?? "").split(",").filter(Boolean) : [];
const byId = new Map(CAST.flat().map((p) => [p.id, p]));
for (const id of redoIds) if (!byId.has(id)) { console.error(`нет гостя ${id}`); process.exit(1); }

/** Листы: обычно два 3×2 из CAST; с --redo — один лист только с выбранными, в один ряд. */
const SHEETS: { name: string; people: { id: string; look: string }[]; cols: number; rows: number }[] = redoIds.length
  ? [{ name: "guests-redo", people: redoIds.map((id) => byId.get(id)!), cols: Math.min(3, redoIds.length), rows: Math.ceil(redoIds.length / 3) }]
  : CAST.map((people, g) => ({ name: `guests-batch${g + 1}`, people, cols: COLS, rows: ROWS }));
fs.mkdirSync(path.join(OUT, "logs"), { recursive: true });

if (!process.argv.includes("--slice")) {
  const jobs = SHEETS.map(({ name, people, cols, rows }) => ({
    name,
    prompt:
      `A grid of ${cols} columns by ${rows} rows of character portraits for a cozy mobile cafe game, same painted anime-like style as the reference: ` +
      "soft cel shading, warm thin brown outline, friendly smile, looking at the viewer. Each cell: one person, a bust from the waist up, " +
      "centred in its cell with wide empty background around, the head in the upper half of the cell, the hands close to the chest so they are " +
      "visible right under the face. Every person must look clearly different from the others: different face shape, age, skin tone, hair colour " +
      "and hairstyle exactly as described. No numbers, labels, grid lines, frames or background scenery. " +
      people.map((p, i) => `cell ${i + 1} (row ${Math.floor(i / cols) + 1}, column ${(i % cols) + 1}): ${p.look}.`).join(" "),
    ref: [`${STYLE_REF}=style reference only: drawing style, outline and shading; do not copy this face`],
    size: `${cols * CELL}x${rows * CELL}`,
    alpha: "key",
  }));
  const tmp = path.join(OUT, `JOBS.${process.pid}.json`);
  fs.writeFileSync(tmp, JSON.stringify(jobs, null, 1));
  const r = spawnSync("python", [GEN_PY, "batch", tmp, "--jobs", "2"], { stdio: "inherit", env: { ...process.env, PYTHONUTF8: "1" } });
  fs.rmSync(tmp);
  if (r.status !== 0) process.exit(r.status ?? 1);
  for (const { name } of SHEETS)
    for (const [src, dst] of [[`art/gen/${name}.png`, path.join(OUT, `${name}.png`)], [`art/logs/${name}.json`, path.join(OUT, "logs", `${name}.json`)]])
      if (fs.existsSync(src)) fs.renameSync(src, dst);
}

// Нарезка: кусок → высота 340 px, как у прежних портретов, → public/avatars/customer_<id>.webp.
for (const { name, people, cols, rows } of SHEETS) {
  const sheet = path.join(OUT, `${name}.png`);
  if (!fs.existsSync(sheet)) { console.log(`${sheet}: нет листа`); continue; }
  const pieces = await sliceSheet(sheet, cols, rows, CELL, people.length);
  for (const [i, p] of people.entries()) {
    const pc = pieces[i];
    if (!pc) { console.log(`${p.id}: ПУСТО`); continue; }
    fs.writeFileSync(path.join(OUT, `${p.id}.png`), pc.png);
    await sharp(pc.png).resize({ height: 340, fit: "inside" }).webp({ quality: 88, alphaQuality: 90 }).toFile(`public/avatars/customer_${p.id}.webp`);
    console.log(`${p.id}: ok ${pc.w}×${pc.h}${pc.spill ? " (вылез из клетки)" : ""}`);
  }
}
