/**
 * Конвейер зоны — этап 2 плана docs/plan-dolgaya-igra.md. Вход — описание зоны
 * `art/zones/<id>/brief.json` (тексты, что стоит в комнате и где, промпты картинок) и строка
 * таблицы прогрессии. Выход — пакет `src/content/zones/<id>.json` с картинками в `public/` и
 * записью о происхождении каждой картинки. Цены, уровни и место мебели на сцене конвейер
 * считает сам: цены — из бюджета зоны в таблице, место — по слотам комнаты (все фоны сняты в
 * одной композиции, углы пола и стен совпадают).
 *
 *   npx tsx scripts/zone-pipeline.ts <id> jobs   # задания на генерацию → art/zones/<id>/JOBS.json
 *   npx tsx scripts/zone-pipeline.ts <id> gen    # генерация (gen.py, Codex), долго: ~2 мин на картинку, по 4 сразу
 *   npx tsx scripts/zone-pipeline.ts <id> cut    # обрезка, размер, webp → public/
 *   npx tsx scripts/zone-pipeline.ts <id> pack   # раскладка, цены, пакет, список пакетов
 *   npx tsx scripts/zone-pipeline.ts <id> preview # комната со всей мебелью → art/zones/<id>/preview.png
 *   npx tsx scripts/zone-pipeline.ts <id> all    # всё по порядку
 *
 * После `pack` — `npm run check:packs`: она и судит пакет (картинки, раскладка, тексты, числа).
 */
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import os from "node:os";
import sharp from "sharp";
import type { PackArtOrigin, PackFurniture, ZonePack } from "../src/content/zonePack";
import { TABLE_ROWS } from "../src/progressionTable";

const ROOT = path.resolve(import.meta.dirname, "..");
const GEN_PY = path.join(os.homedir(), ".claude/skills/gamedev-pipeline/vendor/ref2game/scripts/gen.py");

// ── Описание зоны ────────────────────────────────────────────────────────────
export type Slot = keyof typeof SLOTS;
type BriefFurniture = Omit<PackFurniture, "cost" | "requiredLevel" | "z" | "x" | "y" | "size" | "image"> & {
  slot: Slot;
  /** Ширина на сцене в px при холсте 490 px (как `size` в пакете). */
  size: number;
  /** Что нарисовать, по-английски: только предмет, без стиля — стиль добавляет библия. */
  prompt: string;
};
type Brief = {
  id: string;
  row: number;
  name: string;
  emoji: string;
  room: { bgColor: string; bgEmoji: string; prompt: string };
  furnitureLine: string;
  enterLines: ZonePack["enterLines"];
  furniture: BriefFurniture[];
  chain?: {
    id: string;
    name: string;
    generator: { id: string; name: string; emoji: string; prompt: string };
    items: { id: string; name: string; emoji: string; description?: string; prompt: string }[];
  };
  story?: unknown[];
};

// ── Геометрия комнаты (пиксели фона 1408×768) ───────────────────────────────
const BG_W = 1408, BG_H = 768;
/** Углы пола: задний, левый, правый — сняты с фона кухни, по нему же генерируются новые фоны. */
const BACK = { x: 700, y: 266 }, LEFT = { x: 198, y: 494 }, RIGHT = { x: 1195, y: 489 };
/** Точка пола: u — от заднего угла к левому, v — к правому (0…1). */
const floor = (u: number, v: number) => ({
  x: BACK.x + u * (LEFT.x - BACK.x) + v * (RIGHT.x - BACK.x),
  y: BACK.y + u * (LEFT.y - BACK.y) + v * (RIGHT.y - BACK.y),
});
/**
 * Слоты: где в комнате стоит предмет. `wall` — висит на стене на высоте `h` px над полом
 * (центр картинки; 185 — выше верстака и шкафа у той же стены), иначе стоит на полу (низ
 * картинки — на точке).
 */
const SLOTS = {
  corner: { u: 0.13, v: 0.13 },
  along_left_1: { u: 0.36, v: 0.1 },
  along_left_2: { u: 0.7, v: 0.1 },
  along_right_1: { u: 0.1, v: 0.36 },
  along_right_2: { u: 0.1, v: 0.7 },
  center: { u: 0.5, v: 0.5 },
  front_left: { u: 0.82, v: 0.38 },
  front_right: { u: 0.38, v: 0.82 },
  front: { u: 0.82, v: 0.82 },
  wall_left_1: { u: 0.32, v: 0, wall: true, h: 185 },
  wall_left_2: { u: 0.7, v: 0, wall: true, h: 185 },
  wall_right_1: { u: 0, v: 0.32, wall: true, h: 185 },
  wall_right_2: { u: 0, v: 0.7, wall: true, h: 185 },
} as const satisfies Record<string, { u: number; v: number; wall?: boolean; h?: number }>;

/** Как в `RoomCanvas`: холст 490 px по ширине, y мебели — в старой рамке 4:3. */
const REF_W = 490;
const BG_SPAN_PCT = (100 * (4 / 3)) / (BG_W / BG_H);
const BG_TOP_PCT = (100 - BG_SPAN_PCT) / 2;
const fromCanvasY = (canvasPct: number) => BG_TOP_PCT + (canvasPct * BG_SPAN_PCT) / 100;
const round2 = (n: number) => Math.round(n * 100) / 100;

/** Центр картинки в координатах пакета (x %, y % старой рамки) по слоту и пропорциям картинки. */
export function placeInSlot(slot: Slot, size: number, aspectHW: number): { x: number; y: number } {
  const s = SLOTS[slot] as { u: number; v: number; wall?: boolean; h?: number };
  const p = floor(s.u, s.v);
  const wBg = (size * BG_W) / REF_W, hBg = wBg * aspectHW;
  // Низ картинки чуть ниже точки пола: передний угол основания предмета выходит к зрителю.
  const cy = s.wall ? p.y - (s.h ?? 185) : p.y - hBg / 2 + 0.12 * hBg;
  return { x: round2((p.x / BG_W) * 100), y: round2(fromCanvasY((cy / BG_H) * 100)) };
}

// ── Цены и уровни из таблицы ─────────────────────────────────────────────────
/**
 * Мебель зоны делит её бюджет из таблицы: дороже то, что крупнее на сцене. Уровни — от входа в
 * зону до первого уровня следующей; последний предмет закрывает зону вместе с открытием новой.
 */
export function priceFurniture(row: number, items: { size: number }[]): { cost: number; requiredLevel: number }[] {
  const r = TABLE_ROWS[row - 1]!;
  const n = items.length;
  const weights = items.map((it) => 0.6 + it.size / 100);
  // По порядку уровней: дешёвое раньше.
  const order = items.map((_, i) => i).sort((a, b) => weights[a]! - weights[b]!);
  const lvl = new Array<number>(n);
  order.forEach((idx, k) => {
    lvl[idx] = r.levelFrom + Math.round((k * (r.levelTo + 1 - r.levelFrom)) / Math.max(1, n - 1));
  });
  // Рост цены внутри зоны: предмет позже по уровню на ~40% дороже первого.
  const raw = items.map((_, i) => weights[i]! * (1 + (0.4 * (lvl[i]! - r.levelFrom)) / LEVEL_SPAN(r)));
  const sum = raw.reduce((s, x) => s + x, 0);
  return items.map((_, i) => ({ cost: Math.max(10, Math.round((r.furnitureBudget * raw[i]!) / sum / 10) * 10), requiredLevel: lvl[i]! }));
}
const LEVEL_SPAN = (r: { levelFrom: number; levelTo: number }) => Math.max(1, r.levelTo + 1 - r.levelFrom);

// ── Шаги ─────────────────────────────────────────────────────────────────────
const zoneDir = (id: string) => path.join(ROOT, "art/zones", id);
const readBrief = (id: string): Brief => JSON.parse(fs.readFileSync(path.join(zoneDir(id), "brief.json"), "utf8"));

/** Фон — по образцу композиции кухни; предметы — по образцу мебели того же стиля. */
const BG_REF = path.join(ROOT, "public/rooms/kitchen-bg.webp");
const FURNITURE_REF = path.join(ROOT, "public/rooms/kitchen/kitchen_corner.webp");
const ITEM_REF = path.join(ROOT, "public/items/hl5.webp");

function jobs(id: string) {
  const b = readBrief(id);
  const list: Record<string, unknown>[] = [];
  list.push({
    name: `${id}-bg`,
    prompt:
      "Empty isometric room for a cozy cafe merge game. Match the reference image exactly in camera angle, wall height, " +
      "floor diamond size and position, framing and the soft blurred backdrop around the room (reference = composition and style). " +
      "Two back walls and the floor, open front, completely empty: no furniture, no props, no people. " +
      b.room.prompt,
    ref: [`${BG_REF}=composition reference`],
    size: "1408x768",
    alpha: "none",
    fit: "cover",
  });
  for (const f of b.furniture) {
    list.push({
      name: `${id}-${f.id}`,
      prompt: `${f.prompt} Single piece of furniture or decor for a cozy isometric room, same isometric angle and style as the reference.`,
      ref: [`${FURNITURE_REF}=style and angle reference`],
      size: "1024x1024",
      alpha: "key",
    });
  }
  if (b.chain) {
    for (const it of [b.chain.generator, ...b.chain.items]) {
      list.push({
        name: `${id}-${it.id}`,
        prompt: `${it.prompt} Game item icon, one object, front three-quarter view, same style as the reference icon.`,
        ref: [`${ITEM_REF}=icon style reference`],
        size: "1024x1024",
        alpha: "key",
      });
    }
  }
  fs.writeFileSync(path.join(zoneDir(id), "JOBS.json"), JSON.stringify(list, null, 1) + "\n");
  console.log(`${id}: ${list.length} заданий → art/zones/${id}/JOBS.json`);
}

function gen(id: string) {
  const jobsFile = path.join(zoneDir(id), "JOBS.json");
  // gen.py берёт библию стиля `art/style_bible.txt` из текущей папки — запускаем из корня. Пишет он
  // в `art/gen`, `art/logs`, `art/raw`; готовое и журналы (модель, промпт, время) переносим в
  // папку зоны, сырой вывод провайдера в репозиторий не идёт (`.gitignore`).
  // Готово — когда есть картинка и журнал говорит «ok»: при ошибке gen.py может оставить
  // сырой вывод без снятого фона (так было с файлом, занятым наблюдателем Vite).
  const done = (name: string) =>
    fs.existsSync(genOut(id, name)) && fs.existsSync(logOf(id, name)) && JSON.parse(fs.readFileSync(logOf(id, name), "utf8")).status === "ok";
  const pending = (JSON.parse(fs.readFileSync(jobsFile, "utf8")) as { name: string }[]).filter((j) => !done(j.name));
  if (pending.length === 0) return console.log(`${id}: все картинки уже сгенерированы`);
  const tmp = path.join(zoneDir(id), "JOBS.pending.json");
  fs.writeFileSync(tmp, JSON.stringify(pending, null, 1));
  const r = spawnSync("python", [GEN_PY, "batch", tmp, "--jobs", "4"], {
    cwd: ROOT,
    stdio: "inherit",
    env: { ...process.env, PYTHONUTF8: "1" },
  });
  fs.rmSync(tmp);
  for (const sub of ["gen", "logs"]) fs.mkdirSync(path.join(zoneDir(id), sub), { recursive: true });
  for (const j of pending) {
    const png = path.join(ROOT, "art/gen", `${j.name}.png`), log = path.join(ROOT, "art/logs", `${j.name}.json`);
    if (fs.existsSync(png)) fs.renameSync(png, genOut(id, j.name));
    if (fs.existsSync(log)) fs.renameSync(log, logOf(id, j.name));
  }
  const missing = pending.filter((j) => !done(j.name)).map((j) => j.name);
  if (r.status !== 0 || missing.length) throw new Error(`gen.py: код ${r.status}, не готовы: ${missing.join(", ") || "—"}`);
}

/** Готовая картинка gen.py и её журнал — в папке зоны. */
const genOut = (id: string, name: string) => path.join(zoneDir(id), "gen", `${name}.png`);
const logOf = (id: string, name: string) => path.join(zoneDir(id), "logs", `${name}.json`);

async function cut(id: string) {
  const b = readBrief(id);
  fs.mkdirSync(path.join(ROOT, "public/rooms", id), { recursive: true });
  await sharp(genOut(id, `${id}-bg`)).resize(BG_W, BG_H, { fit: "cover" }).webp({ quality: 86 }).toFile(path.join(ROOT, `public/rooms/${id}-bg.webp`));
  for (const f of b.furniture) {
    // Обрезаем прозрачные поля, длинная сторона — 300 px (как у мебели кафе).
    const trimmed = await sharp(genOut(id, `${id}-${f.id}`)).trim({ threshold: 1 }).toBuffer();
    await sharp(trimmed).resize(300, 300, { fit: "inside" }).webp({ quality: 88, alphaQuality: 100 }).toFile(path.join(ROOT, `public/rooms/${id}/${f.id}.webp`));
  }
  if (b.chain) {
    for (const it of [b.chain.generator, ...b.chain.items]) {
      const trimmed = await sharp(genOut(id, `${id}-${it.id}`)).trim({ threshold: 1 }).toBuffer();
      await sharp(trimmed)
        .resize(176, 176, { fit: "contain", background: { r: 0, g: 0, b: 0, alpha: 0 } })
        .extend({ top: 8, bottom: 8, left: 8, right: 8, background: { r: 0, g: 0, b: 0, alpha: 0 } })
        .webp({ quality: 88, alphaQuality: 100 })
        .toFile(path.join(ROOT, `public/items/${it.id}.webp`));
    }
  }
  console.log(`${id}: картинки в public/`);
}

/** Запись о происхождении из журнала gen.py (`art/zones/<id>/logs/<name>.json`). */
function origin(id: string, name: string, file: string): PackArtOrigin {
  const logFile = logOf(id, name);
  const log = fs.existsSync(logFile) ? JSON.parse(fs.readFileSync(logFile, "utf8")) : {};
  const date = fs.existsSync(logFile) ? fs.statSync(logFile).mtime.toISOString().slice(0, 10) : new Date().toISOString().slice(0, 10);
  return {
    file,
    origin: "own",
    model: [log.provider, log.model].filter(Boolean).join(" / ") || "codex",
    prompt: log.prompt ?? log.full_prompt ?? `см. art/zones/${id}/JOBS.json, задание ${name}`,
    date,
  };
}

async function pack(id: string) {
  const b = readBrief(id);
  const prices = priceFurniture(b.row, b.furniture);
  const art: PackArtOrigin[] = [origin(id, `${id}-bg`, `/rooms/${id}-bg.webp`)];
  const furniture: PackFurniture[] = [];
  // Порядок отрисовки: дальше от зрителя (меньше u + v, стена раньше пола) — раньше.
  const depth = (f: BriefFurniture) => {
    const s = SLOTS[f.slot] as { u: number; v: number; wall?: boolean };
    return (s.wall ? -1 : 0) + s.u + s.v + (f.flat ? -0.5 : 0);
  };
  const zOrder = b.furniture.map((f, i) => ({ i, d: depth(f) })).sort((a, c) => a.d - c.d);
  for (const [i, f] of b.furniture.entries()) {
    const src = `/rooms/${id}/${f.id}.webp`;
    const meta = await sharp(path.join(ROOT, "public", src)).metadata();
    const pos = placeInSlot(f.slot, f.size, (meta.height ?? 1) / (meta.width ?? 1));
    const { slot: _slot, prompt: _prompt, ...rest } = f;
    void _slot; void _prompt;
    furniture.push({
      ...rest,
      cost: prices[i]!.cost,
      requiredLevel: prices[i]!.requiredLevel,
      z: zOrder.findIndex((o) => o.i === i),
      x: pos.x,
      y: pos.y,
      size: f.size,
    });
    art.push(origin(id, `${id}-${f.id}`, src));
  }
  let chain: ZonePack["chain"];
  if (b.chain) {
    const strip = <T extends { prompt: string }>(x: T) => {
      const { prompt: _p, ...r } = x;
      void _p;
      return r;
    };
    chain = { id: b.chain.id, name: b.chain.name, generator: strip(b.chain.generator), items: b.chain.items.map(strip) };
    for (const it of [b.chain.generator, ...b.chain.items]) art.push(origin(id, `${id}-${it.id}`, `/items/${it.id}.webp`));
  }
  const out: ZonePack = {
    id: b.id,
    row: b.row,
    name: b.name,
    emoji: b.emoji,
    room: { bgColor: b.room.bgColor, bgEmoji: b.room.bgEmoji, bgImage: `/rooms/${id}-bg.webp` },
    furnitureLine: b.furnitureLine,
    enterLines: b.enterLines,
    furniture,
    ...(chain ? { chain } : {}),
    ...(b.story ? { story: b.story as ZonePack["story"] } : {}),
    art,
  };
  fs.writeFileSync(path.join(ROOT, "src/content/zones", `${id}.json`), JSON.stringify(out, null, 2) + "\n");
  writeIndex();
  console.log(`${id}: пакет src/content/zones/${id}.json`);
}

/**
 * Комната со всей мебелью, как на сцене игры (`RoomCanvas`): размер слоя — px при холсте 490,
 * здесь холст — сам фон 1408 px. Для глаза: `art/zones/<id>/preview.png`.
 */
async function preview(id: string) {
  const p: ZonePack = JSON.parse(fs.readFileSync(path.join(ROOT, "src/content/zones", `${id}.json`), "utf8"));
  const k = BG_W / REF_W;
  const layers = [];
  for (const f of p.furniture.slice().sort((a, b) => a.z - b.z)) {
    const file = path.join(ROOT, "public", f.image ?? `/rooms/${id}/${f.id}.webp`);
    const w = Math.round(f.size * k);
    const buf = await sharp(file).resize({ width: w }).toBuffer();
    const h = (await sharp(buf).metadata()).height ?? w;
    const cx = (f.x / 100) * BG_W, cy = (((f.y - BG_TOP_PCT) / BG_SPAN_PCT) * BG_H);
    layers.push({ input: buf, left: Math.round(cx - w / 2), top: Math.round(cy - h / 2) });
  }
  const out = path.join(zoneDir(id), "preview.png");
  await sharp(path.join(ROOT, "public", p.room.bgImage)).composite(layers).png().toFile(out);
  console.log(`${id}: превью art/zones/${id}/preview.png`);
}

/** Пересобирает `src/content/zones/index.ts` по файлам пакетов в папке. */
function writeIndex() {
  const dir = path.join(ROOT, "src/content/zones");
  const ids = fs.readdirSync(dir).filter((f) => f.endsWith(".json")).map((f) => f.slice(0, -5));
  const rows = ids.map((id) => ({ id, row: JSON.parse(fs.readFileSync(path.join(dir, `${id}.json`), "utf8")).row as number }));
  rows.sort((a, b) => a.row - b.row);
  const src = `/**
 * Список пакетов зон. Пересобирается конвейером зоны (\`scripts/zone-pipeline.ts\`) по файлам
 * в этой папке; порядок — строки таблицы прогрессии (\`row\`).
 */
import type { ZonePack } from "../zonePack";
${rows.map((r) => `import ${r.id} from "./${r.id}.json";`).join("\n")}

export const ZONE_PACKS: ZonePack[] = (
  [${rows.map((r) => r.id).join(", ")}] as ZonePack[]
)
  .slice()
  .sort((a, b) => a.row - b.row);
`;
  fs.writeFileSync(path.join(dir, "index.ts"), src);
}

async function main() {
  const [id, step] = process.argv.slice(2);
  if (!id || !step) {
    console.error("usage: npx tsx scripts/zone-pipeline.ts <id> jobs|gen|cut|pack|preview|all");
    process.exit(2);
  }
  if (step === "jobs" || step === "all") jobs(id);
  if (step === "gen" || step === "all") gen(id);
  if (step === "cut" || step === "all") await cut(id);
  if (step === "pack" || step === "all") await pack(id);
  if (step === "preview" || step === "pack" || step === "all") await preview(id);
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(import.meta.filename)) await main();
