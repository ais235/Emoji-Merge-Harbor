// Предметы зоны пачками по 6 на один вызов генератора вместо одного на вызов.
// npx tsx scripts/batch-items.mts <zone> [outDir]   — сгенерировать недостающие предметы
// npx tsx scripts/batch-items.mts <zone> --slice    — только перерезать готовые листы пачек
// Вырезки (art/zones/<id>/crops/) склеиваются в сетку 3×2, генератор перерисовывает каждый предмет
// в своей клетке на ровном ключевом фоне, лист режется на предметы → <outDir>/<id>-<fid>.png.
// На лодочной станции (05.12.2026) пачки совпали с листом комнаты так же, как поштучные:
// средняя ошибка 25.4 против 25.3, а вызовов в шесть раз меньше.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import sharp from "sharp";

const args = process.argv.slice(2);
const SLICE_ONLY = args.includes("--slice");
const [id, outArg] = args.filter((a) => !a.startsWith("--"));
const zone = path.join("art/zones", id);
const outDir = outArg ?? path.join(zone, "gen");
const logDir = path.join(zone, "logs");
const brief = JSON.parse(fs.readFileSync(path.join(zone, "brief.json"), "utf8"));
const GEN_PY = path.join(os.homedir(), ".claude/skills/gamedev-pipeline/vendor/ref2game/scripts/gen.py");
const COLS = 3, ROWS = 2, CELL = 512, W = COLS * CELL, H = ROWS * CELL, PAD = 40;
fs.mkdirSync(outDir, { recursive: true });

const furn: { id: string; prompt: string }[] = SLICE_ONLY ? [] : brief.furniture.filter((f: { id: string }) => !fs.existsSync(path.join(outDir, `${id}-${f.id}.png`)));
if (!furn.length && !SLICE_ONLY) { console.log(`${id}: все предметы уже есть`); process.exit(0); }
const groups: (typeof furn)[] = [];
for (let i = 0; i < furn.length; i += COLS * ROWS) groups.push(furn.slice(i, i + COLS * ROWS));

const jobs = [];
for (const [g, items] of groups.entries()) {
  const tiles = await Promise.all(
    items.map(async (f, i) => ({
      input: await sharp(path.join(zone, "crops", `${f.id}.png`))
        .resize(CELL - 2 * PAD, CELL - 2 * PAD, { fit: "contain", background: "#ffffff" })
        .png()
        .toBuffer(),
      left: (i % COLS) * CELL + PAD,
      top: Math.floor(i / COLS) * CELL + PAD,
    })),
  );
  const ref = path.join(outDir, `${id}-batch${g + 1}-ref.png`);
  await sharp({ create: { width: W, height: H, channels: 3, background: "#ffffff" } }).composite(tiles).png().toFile(ref);
  const cells = items.map((f, i) => `cell ${i + 1} (row ${Math.floor(i / COLS) + 1}, column ${(i % COLS) + 1}): ${f.prompt}`).join(" ");
  jobs.push({
    name: `${id}-batch${g + 1}`,
    prompt:
      `The reference is a grid of ${COLS} columns by ${ROWS} rows; each cell holds a crop of one piece of furniture from a room. ` +
      "Redraw the same grid: in every cell draw only that cell's object, alone, centred in its cell, with the same shape, isometric angle, " +
      "proportions, colours and details as in its crop; complete any part hidden behind other objects. Nothing else from the crops: " +
      "no wall, no floor, no window, no other furniture, no floor shadow. Keep wide empty background between cells; no object may cross " +
      "into a neighbouring cell. Leave a cell empty if it is empty in the reference. No numbers, labels or grid lines. " +
      cells,
    ref: [`${ref}=grid of crops, redraw each object in its own cell`],
    size: `${W}x${H}`,
    alpha: "key",
  });
}


/**
 * Режет лист пачки на предметы. Не по клеткам: генератор не всегда держит рисунок в своей клетке
 * (велосипед вылезал в соседнюю на 40 px). Каждый связный кусок рисунка отдаётся клетке, где лежит
 * его середина, и берётся целиком; полупрозрачная кайма — в 2 px вокруг своих кусков.
 */
async function slice(name: string, items: { id: string }[]) {
  const { data } = await sharp(path.join(outDir, `${name}.png`)).ensureAlpha().resize(W, H, { fit: "fill" }).raw().toBuffer({ resolveWithObject: true });
  const N = W * H, label = new Int32Array(N).fill(-1), comps: { area: number; sx: number; sy: number }[] = [];
  const stack = new Int32Array(N);
  for (let p = 0; p < N; p++) {
    if (label[p] !== -1 || data[p * 4 + 3] <= 40) continue;
    const c = comps.length, comp = { area: 0, sx: 0, sy: 0 };
    let top = 0; stack[top++] = p; label[p] = c;
    while (top) {
      const q = stack[--top], x = q % W, y = (q - x) / W;
      comp.area++; comp.sx += x; comp.sy += y;
      for (const n of [x > 0 ? q - 1 : -1, x < W - 1 ? q + 1 : -1, y > 0 ? q - W : -1, y < H - 1 ? q + W : -1])
        if (n >= 0 && label[n] === -1 && data[n * 4 + 3] > 40) { label[n] = c; stack[top++] = n; }
    }
    comps.push(comp);
  }
  // Кусок → клетка по середине; крошки (< 30 px) — в мусор.
  const owner = comps.map((c) => {
    if (c.area < 30) return -1;
    const i = Math.min(ROWS - 1, Math.floor(c.sy / c.area / CELL)) * COLS + Math.min(COLS - 1, Math.floor(c.sx / c.area / CELL));
    return i < items.length ? i : -1;
  });
  for (const [i, f] of items.entries()) {
    const keep = new Uint8Array(N);
    let x0 = W, y0 = H, x1 = -1, y1 = -1;
    for (let p = 0; p < N; p++) if (label[p] >= 0 && owner[label[p]] === i) keep[p] = 1;
    const out = Buffer.alloc(N * 4);
    for (let y = 0; y < H; y++)
      for (let x = 0; x < W; x++) {
        let near = 0;
        for (let dy = -2; dy <= 2 && !near; dy++)
          for (let dx = -2; dx <= 2 && !near; dx++) {
            const xx = x + dx, yy = y + dy;
            if (xx >= 0 && yy >= 0 && xx < W && yy < H && keep[yy * W + xx]) near = 1;
          }
        const p = y * W + x;
        if (!near || (label[p] >= 0 && owner[label[p]] !== i)) continue;
        data.copy(out, p * 4, p * 4, p * 4 + 4);
        if (data[p * 4 + 3] > 0) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
      }
    if (x1 < 0) { console.log(`${f.id}: ПУСТО — перерисовать поштучно`); continue; }
    const bx = (i % COLS) * CELL, by = Math.floor(i / COLS) * CELL;
    const spill = x0 < bx || y0 < by || x1 >= bx + CELL || y1 >= by + CELL;
    await sharp(out, { raw: { width: W, height: H, channels: 4 } })
      .extract({ left: x0, top: y0, width: x1 - x0 + 1, height: y1 - y0 + 1 })
      .png()
      .toFile(path.join(outDir, `${id}-${f.id}.png`));
    console.log(`${f.id}: ok ${x1 - x0 + 1}×${y1 - y0 + 1}${spill ? " (вылез из клетки, взят целиком)" : ""}`);
  }
}

const itemsOf = (name: string) => path.join(outDir, `${name}.items.json`);
if (SLICE_ONLY) {
  // Старые листы без списка — предметы зоны по порядку, по 6.
  const sheets = fs.readdirSync(outDir).filter((f) => new RegExp(`^${id}-batch\\d+\\.png$`).test(f)).sort();
  for (const f of sheets) {
    const name = f.slice(0, -4), g = Number(name.match(/batch(\d+)$/)![1]) - 1;
    const items = fs.existsSync(itemsOf(name)) ? JSON.parse(fs.readFileSync(itemsOf(name), "utf8")) : brief.furniture.slice(g * COLS * ROWS, (g + 1) * COLS * ROWS);
    await slice(name, items);
  }
  process.exit(0);
}

const tmp = path.join(outDir, `JOBS.batch-${process.pid}.json`);
fs.writeFileSync(tmp, JSON.stringify(jobs, null, 1));
for (const [g, items] of groups.entries()) fs.writeFileSync(itemsOf(`${id}-batch${g + 1}`), JSON.stringify(items.map((f) => ({ id: f.id }))));
const r = spawnSync("python", [GEN_PY, "batch", tmp, "--jobs", "2"], { stdio: "inherit", env: { ...process.env, PYTHONUTF8: "1" } });
fs.rmSync(tmp);
if (r.status !== 0) process.exit(r.status ?? 1);

for (const [g, items] of groups.entries()) {
  const name = `${id}-batch${g + 1}`;
  for (const [src, dst] of [[`art/gen/${name}.png`, `${outDir}/${name}.png`], [`art/logs/${name}.json`, `${logDir}/${name}.json`]])
    if (fs.existsSync(src)) fs.renameSync(src, dst);
  await slice(name, items);
}
