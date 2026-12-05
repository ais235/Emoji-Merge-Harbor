// Удлинение цепочек слияний: новые ступени из art/chains/extend.json.
//   npx tsx scripts/chain-extend.mts gen [chainId…]   — нарисовать недостающие (одна цепочка — один вызов)
//   npx tsx scripts/chain-extend.mts slice            — перерезать готовые листы
//   npx tsx scripts/chain-extend.mts apply            — картинки в public/items, ступени в пакеты и описания зон
//   npx tsx scripts/chain-extend.mts sheet            — контактный лист всех цепочек (art/chains/sheet.png)
// Лист цепочки — сетка 3×2 на ключевом фоне: ступени по порядку, последняя клетка пустая.
// Образец — полоса уже готовых ступеней той же цепочки, чтобы новые продолжали её стиль и рост.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import sharp from "sharp";
import { sliceSheet } from "./lib/sheet-slice.mts";

const ROOT = path.resolve(import.meta.dirname, "..");
const DIR = path.join(ROOT, "art/chains");
const GEN = path.join(DIR, "gen"), LOGS = path.join(DIR, "logs");
const GEN_PY = path.join(os.homedir(), ".claude/skills/gamedev-pipeline/vendor/ref2game/scripts/gen.py");
const COLS = 3, ROWS = 2, CELL = 512, W = COLS * CELL, H = ROWS * CELL;
type Item = [id: string, name: string, emoji: string, description: string, prompt: string];
const SPEC: Record<string, Item[]> = JSON.parse(fs.readFileSync(path.join(DIR, "extend.json"), "utf8"));
const ZONES = path.join(ROOT, "src/content/zones");
const packFile = (chainId: string) => {
  for (const f of fs.readdirSync(ZONES).filter((x) => x.endsWith(".json"))) {
    const p = JSON.parse(fs.readFileSync(path.join(ZONES, f), "utf8"));
    if (p.chain?.id === chainId) return path.join(ZONES, f);
  }
  throw new Error(`нет пакета с цепочкой ${chainId}`);
};
const pack = (chainId: string) => JSON.parse(fs.readFileSync(packFile(chainId), "utf8"));
/** Ступени, которые были до удлинения (их картинки — образец). */
const baseItems = (chainId: string) => {
  const newIds = new Set(SPEC[chainId]!.map((it) => it[0]));
  return (pack(chainId).chain.items as { id: string; name: string }[]).filter((it) => !newIds.has(it.id));
};
fs.mkdirSync(GEN, { recursive: true });
fs.mkdirSync(LOGS, { recursive: true });

const [cmd, ...only] = process.argv.slice(2);
const chains = only.length ? only : Object.keys(SPEC);

async function gen() {
  const jobs = [];
  for (const c of chains) {
    if (fs.existsSync(path.join(GEN, `${c}.png`))) continue;
    const base = baseItems(c);
    const strip = path.join(GEN, `${c}-ref.png`);
    const S = 200;
    await sharp({ create: { width: S * base.length, height: S, channels: 3, background: "#ffffff" } })
      .composite(await Promise.all(base.map(async (it, i) => ({
        input: await sharp(path.join(ROOT, `public/items/${it.id}.webp`)).resize(S - 16, S - 16, { fit: "contain", background: "#ffffff" }).flatten({ background: "#ffffff" }).png().toBuffer(),
        left: i * S + 8, top: 8,
      }))))
      .png()
      .toFile(strip);
    const items = SPEC[c]!;
    const n0 = base.length;
    const cells = items.map((it, i) => `cell ${i + 1} (row ${Math.floor(i / COLS) + 1}, column ${(i % COLS) + 1}) = tier ${n0 + i + 1}: ${it[4]}`).join(" ");
    jobs.push({
      name: c,
      prompt:
        `The reference is a merge-game item chain, tiers 1 to ${n0} from left to right: ${base.map((b) => b.name).join(", ")}. ` +
        `Continue the chain with the next ${items.length} tiers. ` +
        `Draw them as a grid of ${COLS} columns by ${ROWS} rows: one object per cell, alone and centred in its cell, game item icon, ` +
        "front three-quarter view, exactly the same icon style, outline, shading and palette as the reference items. " +
        // Первый лист (05.12.2026) вышел сценами — стол с сервировкой, шкаф с посудой: в клетке поля
        // (34 px на телефоне) это каша. Ступень — один предмет, такой же простой, как образцы.
        "Each icon must be as simple as the reference items: ONE single object with a big bold clear silhouette, " +
        "a few large shapes, clean flat colours, almost no small details, no scenery, no furniture, no table settings, " +
        "no groups of objects, readable at 34 pixels on a phone screen. " +
        "Keep wide empty background between cells; no object may cross into a neighbouring cell. The last cell stays empty. " +
        "No numbers, labels, text or grid lines. " +
        cells,
      ref: [`${path.relative(ROOT, strip)}=chain tiers 1-${n0}, icon style to match`],
      size: `${W}x${H}`,
      alpha: "key",
    });
  }
  if (!jobs.length) { console.log("все листы цепочек уже есть"); return; }
  const tmp = path.join(DIR, `JOBS.chains-${process.pid}.json`);
  fs.writeFileSync(tmp, JSON.stringify(jobs, null, 1));
  const r = spawnSync("python", [GEN_PY, "batch", tmp, "--jobs", "3"], { stdio: "inherit", cwd: ROOT, env: { ...process.env, PYTHONUTF8: "1" } });
  fs.rmSync(tmp);
  for (const j of jobs) {
    const log = path.join(ROOT, `art/logs/${j.name}.json`);
    const ok = fs.existsSync(log) && JSON.parse(fs.readFileSync(log, "utf8")).status === "ok";
    for (const [src, dst] of [[`art/gen/${j.name}.png`, path.join(GEN, `${j.name}.png`)], [`art/logs/${j.name}.json`, path.join(LOGS, `${j.name}.json`)]])
      if (fs.existsSync(path.join(ROOT, src))) fs.renameSync(path.join(ROOT, src), dst);
    if (!ok) { console.log(`${j.name}: генератор не ответил «ok»`); fs.rmSync(path.join(GEN, `${j.name}.png`), { force: true }); }
  }
  if (r.status !== 0) process.exitCode = r.status ?? 1;
  await slice(jobs.map((j) => j.name));
}

async function slice(list = chains) {
  for (const c of list) {
    const sheet = path.join(GEN, `${c}.png`);
    if (!fs.existsSync(sheet)) { console.log(`${c}: листа нет`); continue; }
    const items = SPEC[c]!;
    const pieces = await sliceSheet(sheet, COLS, ROWS, CELL, items.length);
    for (const [i, it] of items.entries()) {
      const pc = pieces[i];
      if (!pc) { console.log(`${it[0]} ${it[1]}: ПУСТО`); continue; }
      fs.writeFileSync(path.join(GEN, `${it[0]}.png`), pc.png);
      console.log(`${it[0]} ${it[1]}: ok ${pc.w}×${pc.h}${pc.spill ? " (вылез из клетки)" : ""}`);
    }
  }
}

/** Как у конвейера зон: обрезать по рисунку, 176 px и поле 8 px. */
async function toItem(src: string, id: string) {
  const trimmed = await sharp(src).trim({ threshold: 1 }).toBuffer();
  await sharp(trimmed)
    .resize(176, 176, { fit: "contain", background: { r: 0, g: 0, b: 0, alpha: 0 } })
    .extend({ top: 8, bottom: 8, left: 8, right: 8, background: { r: 0, g: 0, b: 0, alpha: 0 } })
    .webp({ quality: 88, alphaQuality: 100 })
    .toFile(path.join(ROOT, `public/items/${id}.webp`));
}

async function apply() {
  for (const c of chains) {
    const items = SPEC[c]!;
    const missing = items.filter((it) => !fs.existsSync(path.join(GEN, `${it[0]}.png`)));
    if (missing.length) { console.log(`${c}: нет картинок ${missing.map((m) => m[0]).join(", ")} — пропуск`); continue; }
    for (const it of items) await toItem(path.join(GEN, `${it[0]}.png`), it[0]);
    const log = JSON.parse(fs.readFileSync(path.join(LOGS, `${c}.json`), "utf8"));
    const file = packFile(c), p = JSON.parse(fs.readFileSync(file, "utf8"));
    const ids = new Set(items.map((it) => it[0]));
    p.chain.items = [
      ...p.chain.items.filter((x: { id: string }) => !ids.has(x.id)),
      ...items.map(([id, name, emoji, description]) => ({ id, name, emoji, description })),
    ];
    const art = (Array.isArray(p.art) ? p.art : [p.art]).filter((a: { file?: string }) => !a.file || ![...ids].some((id) => a.file === `/items/${id}.webp`));
    for (const [id, , , , prompt] of items)
      art.push({ file: `/items/${id}.webp`, origin: "own", model: `${log.provider} / ${log.model}`, prompt: `${prompt} (лист цепочки art/chains/logs/${c}.json)`, date: String(log.started).slice(0, 10) });
    p.art = art;
    fs.writeFileSync(file, JSON.stringify(p, null, 2) + "\n");
    // Описание зоны тоже, иначе следующий `pack` конвейера вернёт старую цепочку.
    const brief = path.join(ROOT, "art/zones", p.id, "brief.json");
    if (fs.existsSync(brief)) {
      const b = JSON.parse(fs.readFileSync(brief, "utf8"));
      if (b.chain) {
        b.chain.items = [
          ...b.chain.items.filter((x: { id: string }) => !ids.has(x.id)),
          ...items.map(([id, name, emoji, description, prompt]) => ({ id, name, emoji, description, prompt, art: "chains" })),
        ];
        fs.writeFileSync(brief, JSON.stringify(b, null, 2) + "\n");
      }
    }
    console.log(`${c}: ${p.chain.items.length} ступеней → ${path.relative(ROOT, file)}`);
  }
}

/** Все цепочки строками: старые ступени и новые, для проверки глазом. */
async function sheet() {
  const S = 96, rows = Object.keys(SPEC);
  const comps = [];
  for (const [r, c] of rows.entries()) {
    const all = [...baseItems(c).map((b) => path.join(ROOT, `public/items/${b.id}.webp`)), ...SPEC[c]!.map((it) => path.join(GEN, `${it[0]}.png`))];
    for (const [i, f] of all.entries()) {
      if (!fs.existsSync(f)) continue;
      comps.push({ input: await sharp(f).resize(S - 6, S - 6, { fit: "contain", background: { r: 0, g: 0, b: 0, alpha: 0 } }).png().toBuffer(), left: i * S + 3 + (i >= 7 ? 12 : 0), top: r * S + 3 });
    }
  }
  await sharp({ create: { width: 12 * S + 12, height: rows.length * S, channels: 4, background: "#f4ead8" } }).composite(comps).png().toFile(path.join(DIR, "sheet.png"));
  // Тот же лист в размере поля: иконка 34 px в клетке 44 px, как на телефоне 375 px. Смотреть его, а не крупный.
  const small = [];
  for (const [r, c] of rows.entries()) {
    const all = [...baseItems(c).map((b) => path.join(ROOT, `public/items/${b.id}.webp`)), ...SPEC[c]!.map((it) => path.join(GEN, `${it[0]}.png`))];
    for (const [i, f] of all.entries())
      if (fs.existsSync(f)) small.push({ input: await sharp(f).resize(34, 34, { fit: "contain", background: { r: 0, g: 0, b: 0, alpha: 0 } }).png().toBuffer(), left: i * 44 + 5 + (i >= 7 ? 10 : 0), top: r * 44 + 5 });
  }
  await sharp({ create: { width: 12 * 44 + 10, height: rows.length * 44, channels: 4, background: "#f4ead8" } }).composite(small).png().toFile(path.join(DIR, "sheet-34.png"));
  console.log("art/chains/sheet.png, art/chains/sheet-34.png");
}

if (cmd === "gen") await gen();
else if (cmd === "slice") await slice();
else if (cmd === "apply") await apply();
else if (cmd === "sheet") await sheet();
else console.log("команды: gen | slice | apply | sheet");
