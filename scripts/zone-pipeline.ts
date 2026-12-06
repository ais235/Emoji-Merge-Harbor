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
import type { PackArtOrigin, PackCharacter, PackFurniture, ZonePack } from "../src/content/zonePack";
import { TABLE_ROWS, furnitureLevelWindow } from "../src/progressionTable";

const ROOT = path.resolve(import.meta.dirname, "..");
const GEN_PY = path.join(os.homedir(), ".claude/skills/gamedev-pipeline/vendor/ref2game/scripts/gen.py");

// ── Описание зоны ────────────────────────────────────────────────────────────
/**
 * Мебель расставляет не конвейер, а сам генератор: сначала он обставляет пустую комнату целиком
 * на одном листе (`art/zones/<id>/room.webp`) — так перспектива, размеры и расстановка выходят
 * согласованными, как у художника. Потом каждый предмет рисуется отдельно по вырезке с листа
 * (скрытые соседями части дорисовываются), и конвейер ставит его туда, где он стоит на листе:
 * подбирает масштаб и сдвиг по совпадению пикселей. `box` — где предмет на листе, px фона.
 */
type BriefFurniture = Omit<PackFurniture, "cost" | "requiredLevel" | "z" | "x" | "y" | "size" | "image"> & {
  box: [number, number, number, number];
  /** Висит на стене: не проверяется, стоит ли он на полу. */
  hang?: boolean;
  /** "box" — ставить по рамке, а не поиском по листу (гирлянды, сети: тонкое и сквозное). */
  place?: "box";
  /** Своя насыщенность поверх зональной — светлым коврам и экранам зональной мало. */
  saturation?: number;
  /** Что нарисовать, по-английски: только предмет, без стиля — стиль добавляет библия. */
  prompt: string;
};
type RoomGeo = {
  /** Углы пола в пикселях фона, по стыку пола с плинтусом: задний, левый, правый. */
  floor: { back: [number, number]; left: [number, number]; right: [number, number] };
};
type Brief = {
  id: string;
  row: number;
  name: string;
  emoji: string;
  /** `furnish` — как обставить комнату на листе: что и у какой стены. */
  /**
   * `saturation` — тон зоны: множитель насыщенности всей мебели, если генератор нарисовал лист
   * ярче мебели кафе (судит `npm run critic`). Один на зону, чтобы предметы не разошлись по тону.
   */
  room: { bgColor: string; bgEmoji: string; prompt: string; furnish: string; geo: RoomGeo; saturation?: number };
  furnitureLine: string;
  enterLines: ZonePack["enterLines"];
  furniture: BriefFurniture[];
  chain?: {
    id: string;
    name: string;
    generator: { id: string; name: string; emoji: string; prompt: string };
    /** `art: "chains"` — ступень нарисована листом цепочки (`scripts/chain-extend.mts`), конвейер её не трогает. */
    items: { id: string; name: string; emoji: string; description?: string; prompt: string; art?: "chains" }[];
  };
  story?: unknown[];
  /** Новые персонажи: `look` — как выглядит, по-английски, для портрета. */
  npcs?: (PackCharacter & { look: string })[];
};

// ── Геометрия комнаты (пиксели фона 1408×768) ───────────────────────────────
const BG_W = 1408, BG_H = 768;
/** Как в `RoomCanvas`: холст 490 px по ширине, y мебели — в старой рамке 4:3. */
const REF_W = 490;
const BG_SPAN_PCT = (100 * (4 / 3)) / (BG_W / BG_H);
const BG_TOP_PCT = (100 - BG_SPAN_PCT) / 2;
const fromCanvasY = (canvasPct: number) => BG_TOP_PCT + (canvasPct * BG_SPAN_PCT) / 100;
const toCanvasPx = (yPct: number) => ((yPct - BG_TOP_PCT) / BG_SPAN_PCT) * BG_H;
const round2 = (n: number) => Math.round(n * 100) / 100;

/** Точка пикселя фона → (u, v) пола: u — вдоль левой стены от заднего угла, v — вдоль правой. */
export function floorUV(geo: RoomGeo, x: number, y: number) {
  const [B, L, R] = [geo.floor.back, geo.floor.left, geo.floor.right];
  const ax = L[0] - B[0], ay = L[1] - B[1], bx = R[0] - B[0], by = R[1] - B[1];
  const det = ax * by - ay * bx, dx = x - B[0], dy = y - B[1];
  return { u: (dx * by - dy * bx) / det, v: (ax * dy - ay * dx) / det };
}

/** Нижняя точка силуэта (передний угол основания) в пикселях картинки. */
async function lowestPoint(input: Buffer | string) {
  const { data, info } = await sharp(input).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  for (let y = info.height - 1; y >= 0; y--) {
    const xs: number[] = [];
    for (let x = 0; x < info.width; x++) if (data[(y * info.width + x) * 4 + 3]! > 128) xs.push(x);
    if (xs.length) return { x: (xs[0]! + xs[xs.length - 1]!) / 2, y, W: info.width, H: info.height };
  }
  return { x: info.width / 2, y: info.height - 1, W: info.width, H: info.height };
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
  const win = furnitureLevelWindow(row);
  order.forEach((idx, k) => {
    // Мебель открывается по всем уровням зоны (furnitureLevelWindow: от открытия комнаты до открытия следующей). 05.12.2026 её сжали в первые
    // два уровня, чтобы у бота не было дней без покупок, — и живой игрок, у которого сверх заказов
    // приходят задания, вход и цели восстановления (~1500 монет за первый час), выкупил зал на 2-м
    // уровне и три уровня ждал кухню (отзыв 06.12.2026). Комнату нельзя закончить раньше её уровней;
    // следующая открывается на следующем.
    lvl[idx] = win.from + Math.round((k * (win.to - win.from)) / Math.max(1, n - 1));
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
const PORTRAIT_REF = path.join(ROOT, "public/avatars/guest_warm.webp");

/**
 * Задания по этапам: каждый следующий опирается на готовый предыдущий, поэтому `jobs` + `gen`
 * повторяются, пока всё не сгенерировано: фон → лист с обставленной комнатой → предметы по
 * вырезкам с листа (вырезки — в `art/zones/<id>/crops/`, нужен `box` у каждого предмета).
 */
async function jobs(id: string) {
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
  const bgDone = fs.existsSync(genOut(id, `${id}-bg`));
  if (bgDone) {
    list.push({
      name: `${id}-room`,
      prompt:
        "Furnish this exact empty isometric room. Keep the room itself identical to the reference: same walls, window, floor, " +
        "skirting boards, camera angle, framing and blurred backdrop. Only add furniture, standing neatly and logically like in a " +
        "carefully designed cozy room: every piece aligned to the floor and wall lines in the same isometric perspective as the room, " +
        "backs flush against the walls, nothing floating, nothing crossing the skirting boards, no piece overlapping another, " +
        "the middle of the floor left open. " +
        b.room.furnish,
      ref: [`${genOut(id, `${id}-bg`)}=room to furnish, keep it unchanged`, `${FURNITURE_REF}=furniture style reference`],
      size: "1408x768",
      alpha: "none",
      fit: "cover",
    });
  }
  const sheet = genOut(id, `${id}-room`);
  if (fs.existsSync(sheet)) {
    fs.mkdirSync(path.join(zoneDir(id), "crops"), { recursive: true });
    for (const f of b.furniture) {
      const [x0, y0, x1, y1] = f.box, m = 14;
      const crop = path.join(zoneDir(id), "crops", `${f.id}.png`);
      const left = Math.max(0, x0 - m), top = Math.max(0, y0 - m);
      await sharp(sheet)
        .extract({ left, top, width: Math.min(BG_W, x1 + m) - left, height: Math.min(BG_H, y1 + m) - top })
        .resize(768, 768, { fit: "inside" })
        .png()
        .toFile(crop);
      list.push({
        name: `${id}-${f.id}`,
        prompt:
          `Draw exactly the object shown in the reference crop, alone: ${f.prompt} ` +
          "Same shape, isometric angle, proportions, colours and details as in the crop; draw completely any part hidden behind other " +
          "objects in the crop. Nothing else from the crop: no wall, no floor, no window, no other furniture, no shadow on the floor.",
        ref: [`${crop}=the object to draw, keep its exact shape and angle`],
        size: "1024x1024",
        alpha: "key",
      });
    }
  }
  for (const c of b.npcs ?? []) {
    list.push({
      name: `${id}-npc-${c.id}`,
      prompt:
        `Character portrait for a cozy cafe story game, same style, framing, line art and soft colours as the reference portrait: ${c.look} ` +
        "Waist-up, facing slightly to the left, friendly calm expression, plain background.",
      ref: [`${PORTRAIT_REF}=portrait style and framing reference`],
      size: "1024x1536",
      alpha: "key",
    });
  }
  if (b.chain) {
    for (const it of [b.chain.generator, ...b.chain.items.filter((x) => !x.art)]) {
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
  console.log(`${id}: ${list.length} заданий → art/zones/${id}/JOBS.json${bgDone ? "" : " (после фона — ещё раз: лист комнаты)"}`);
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

/**
 * Снимает остатки ключевого фона (#ff00ff), которые не ушли при вырезании: в просветах между
 * планками скамейки, в спицах колеса, в ячейках сети. Пурпур — точка, где зелёного меньше половины
 * от красного и синего, а красный с синим близки; такие точки и кайма в 1 px вокруг них с заметным
 * пурпурным оттенком становятся прозрачными. Розовые цветы и лаванда сюда не попадают: в них много
 * зелёного. Только для мебели — у значков цепочек бывают настоящие пурпурные цветы.
 */
async function despill(file: string) {
  const { data, info } = await sharp(file).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const { width: W, height: H } = info, N = W * H;
  const px = (p: number) => [data[p * 4]!, data[p * 4 + 1]!, data[p * 4 + 2]!] as const;
  const strong = new Uint8Array(N);
  for (let p = 0; p < N; p++) {
    const [r, g, b] = px(p);
    // Пурпур ключа — и красный без зелёного, что остаётся от смеси ключа со спицами или ячейками
    // сети после вычитания фона (140,0,40). Настоящие красные в игре несут зелёный: ящик ~0.2 от красного.
    if (data[p * 4 + 3]! > 0 && ((r > 120 && b > 90 && g * 2 < Math.min(r, b) && Math.abs(r - b) < 90) || (r > 90 && g < r * 0.06 && b < r * 0.6))) strong[p] = 1;
  }
  for (let p = 0; p < N; p++) {
    if (strong[p]) { data[p * 4 + 3] = 0; continue; }
    const [r, g, b] = px(p), x = p % W, y = (p - x) / W;
    if (Math.min(r, b) - g < 30 || Math.abs(r - b) > 90) continue;
    for (const q of [p - 1, p + 1, p - W, p + W])
      if (q >= 0 && q < N && Math.abs((q % W) - x) <= 1 && Math.abs(Math.floor(q / W) - y) <= 1 && strong[q]) { data[p * 4 + 3] = 0; break; }
  }
  return sharp(data, { raw: { width: W, height: H, channels: 4 } }).png().toBuffer();
}

async function cut(id: string) {
  const b = readBrief(id);
  fs.mkdirSync(path.join(ROOT, "public/rooms", id), { recursive: true });
  await sharp(genOut(id, `${id}-bg`)).resize(BG_W, BG_H, { fit: "cover" }).webp({ quality: 86 }).toFile(path.join(ROOT, `public/rooms/${id}-bg.webp`));
  // Лист с обставленной комнатой — в репозиторий: по нему стоит мебель, и он же образец для глаза.
  await sharp(genOut(id, `${id}-room`)).resize(BG_W, BG_H, { fit: "cover" }).webp({ quality: 80 }).toFile(path.join(zoneDir(id), "room.webp"));
  for (const f of b.furniture) {
    // Обрезаем прозрачные поля, длинная сторона — 300 px (как у мебели кафе).
    const trimmed = await sharp(await despill(genOut(id, `${id}-${f.id}`))).trim({ threshold: 1 }).toBuffer();
    await sharp(trimmed).resize(300, 300, { fit: "inside" }).modulate({ saturation: f.saturation ?? b.room.saturation ?? 1 }).webp({ quality: 88, alphaQuality: 100 }).toFile(path.join(ROOT, `public/rooms/${id}/${f.id}.webp`));
  }
  for (const c of b.npcs ?? []) {
    // Портрет — как у своих персонажей: 512×768, фигура по низу кадра.
    const trimmed = await sharp(genOut(id, `${id}-npc-${c.id}`)).trim({ threshold: 1 }).toBuffer();
    await sharp(trimmed)
      .resize(512, 768, { fit: "contain", position: "bottom", background: { r: 0, g: 0, b: 0, alpha: 0 } })
      .webp({ quality: 88, alphaQuality: 100 })
      .toFile(path.join(ROOT, `public/avatars/${c.id}_neutral.webp`));
  }
  if (b.chain) {
    for (const it of [b.chain.generator, ...b.chain.items.filter((x) => !x.art)]) {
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

/**
 * Где предмет стоит на листе комнаты: перебор масштаба и сдвига картинки вокруг `box`, оценка —
 * средняя разница цвета под непрозрачными пикселями (с потолком: часть предмета на листе закрыта
 * соседом). Считается на половинном разрешении. Возвращает центр и ширину в px фона и ошибку.
 */
async function matchOnSheet(sheet: { data: Buffer; W: number; H: number }, spriteFile: string, box: [number, number, number, number]) {
  const D = 2; // во сколько раз уменьшен лист
  const meta = await sharp(spriteFile).metadata();
  const sw = meta.width!, sh = meta.height!;
  const [x0, y0, x1, y1] = box;
  const s0 = Math.min((x1 - x0) / sw, (y1 - y0) / sh);
  const bcx = (x0 + x1) / 2, bcy = (y0 + y1) / 2;
  let best = { err: Infinity, s: s0, cx: bcx, cy: bcy };
  for (let ds = -0.18; ds <= 0.18 + 1e-9; ds += 0.015) {
    const s = s0 * (1 + ds);
    const w = Math.max(4, Math.round((sw * s) / D));
    const { data, info } = await sharp(spriteFile).resize({ width: w }).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    const px: number[] = [];
    for (let y = 0; y < info.height; y += 1)
      for (let x = (y & 1); x < info.width; x += 2) {
        const i = (y * info.width + x) * 4;
        if (data[i + 3]! > 220) px.push(x, y, data[i]!, data[i + 1]!, data[i + 2]!);
      }
    const R = 14; // сдвиг ±R px половинного листа
    for (let oy = -R; oy <= R; oy++)
      for (let ox = -R; ox <= R; ox++) {
        const cx = bcx / D + ox, cy = bcy / D + oy;
        const left = Math.round(cx - info.width / 2), top = Math.round(cy - info.height / 2);
        let sum = 0, n = 0;
        for (let k = 0; k < px.length; k += 5) {
          const X = left + px[k]!, Y = top + px[k + 1]!;
          if (X < 0 || Y < 0 || X >= sheet.W || Y >= sheet.H) { sum += 80; n++; continue; }
          const j = (Y * sheet.W + X) * 3;
          const d = (Math.abs(sheet.data[j]! - px[k + 2]!) + Math.abs(sheet.data[j + 1]! - px[k + 3]!) + Math.abs(sheet.data[j + 2]! - px[k + 4]!)) / 3;
          sum += Math.min(d, 80); n++;
        }
        const err = sum / Math.max(1, n);
        if (err < best.err) best = { err, s, cx: (left + info.width / 2) * D, cy: (top + info.height / 2) * D };
      }
  }
  return { cx: best.cx, cy: best.cy, width: sw * best.s, err: Math.round(best.err * 10) / 10 };
}

/** Порог ошибки совпадения с листом: выше — картинка нарисовала не тот предмет или не тем ракурсом. */
const MATCH_MAX = Number(process.env.MATCH_MAX ?? 32);

async function pack(id: string) {
  const b = readBrief(id);
  // Дороже то, что крупнее на листе (ширина в px холста 490).
  const prices = priceFurniture(b.row, b.furniture.map((f) => ({ size: ((f.box[2] - f.box[0]) * REF_W) / BG_W })));
  const art: PackArtOrigin[] = [origin(id, `${id}-bg`, `/rooms/${id}-bg.webp`), origin(id, `${id}-room`, `art/zones/${id}/room.webp`)];
  const D = 2;
  const sheetImg = await sharp(path.join(zoneDir(id), "room.webp")).resize(BG_W / D, BG_H / D).modulate({ saturation: b.room.saturation ?? 1 }).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const sheet = { data: sheetImg.data, W: sheetImg.info.width, H: sheetImg.info.height };
  const errs: string[] = [];
  const placed: { f: BriefFurniture; cx: number; cy: number; width: number; bottom: number; err: number; uv?: { u: number; v: number } }[] = [];
  for (const f of b.furniture) {
    const file = path.join(ROOT, "public/rooms", id, `${f.id}.webp`);
    const lp = await lowestPoint(file);
    // Тонкое и сквозное (гирлянды, сети) поиск по пикселям не находит: за ним на вырезке пёстрая
    // стена, а у предмета почти нет непрозрачных точек. Такое вписывается в свою рамку, низом к низу.
    const m =
      f.place === "box"
        ? (() => {
            const [x0, y0, x1, y1] = f.box;
            const width = Math.min(x1 - x0, ((y1 - y0) * lp.W) / lp.H);
            return { cx: (x0 + x1) / 2, cy: y1 - (width * lp.H) / lp.W / 2, width, err: 0 };
          })()
        : await matchOnSheet(sheet, file, f.box);
    const k = m.width / lp.W;
    const bottom = m.cy + (lp.y - lp.H / 2) * k;
    const p = { f, ...m, bottom, uv: f.hang ? undefined : floorUV(b.room.geo, m.cx + (lp.x - lp.W / 2) * k, bottom) };
    placed.push(p);
    if (m.err > MATCH_MAX) errs.push(`${f.id}: на листе не нашёлся (ошибка ${m.err} > ${MATCH_MAX}) — перегенерировать по вырезке`);
    // Допуск 0.06: стоящее спиной к стене касается её на несколько процентов (пол замерен по плинтусу),
    // а промах — это 0.1 и больше (почтовый ящик за краем пола стоял на 1.19).
    if (p.uv && (p.uv.u < -0.06 || p.uv.v < -0.06 || p.uv.u > 1.06 || p.uv.v > 1.06))
      errs.push(`${f.id}: стоит за полом (u ${p.uv.u.toFixed(2)}, v ${p.uv.v.toFixed(2)})`);
  }
  fs.writeFileSync(
    path.join(zoneDir(id), "fit.json"),
    JSON.stringify(placed.map((p) => ({ id: p.f.id, err: p.err, cx: Math.round(p.cx), cy: Math.round(p.cy), width: Math.round(p.width), uv: p.uv && { u: round2(p.uv.u), v: round2(p.uv.v) } })), null, 1) + "\n",
  );
  for (const p of placed) console.log(`  ${p.f.id.padEnd(22)} ошибка ${String(p.err).padStart(5)}  ширина ${Math.round(p.width)} px`);
  if (errs.length) throw new Error(`${id}: расстановка не годится:\n  ${errs.join("\n  ")}`);
  // Порядок отрисовки: висящее на стене, потом ковры, потом стоящее — дальнее (выше низ) раньше.
  const rank = (p: (typeof placed)[number]) => (p.f.hang ? 0 : p.f.flat ? 1 : 2) * 10000 + p.bottom;
  const order = placed.slice().sort((x, y) => rank(x) - rank(y)).map((p) => p.f.id);
  const furniture: PackFurniture[] = [];
  for (const [i, p] of placed.entries()) {
    const { box: _b, prompt: _p, hang: _h, place: _pl, saturation: _s, ...rest } = p.f;
    void _b; void _p; void _h; void _pl; void _s;
    furniture.push({
      ...rest,
      cost: prices[i]!.cost,
      requiredLevel: prices[i]!.requiredLevel,
      z: order.indexOf(p.f.id),
      x: round2((p.cx / BG_W) * 100),
      y: round2(fromCanvasY((p.cy / BG_H) * 100)),
      size: round2((p.width * REF_W) / BG_W),
    });
    art.push(origin(id, `${id}-${p.f.id}`, `/rooms/${id}/${p.f.id}.webp`));
  }
  let chain: ZonePack["chain"];
  const npcs = (b.npcs ?? []).map(({ look: _l, ...c }) => (void _l, c));
  for (const c of npcs) art.push(origin(id, `${id}-npc-${c.id}`, `/avatars/${c.id}_neutral.webp`));
  if (b.chain) {
    const strip = <T extends { prompt: string; art?: string }>(x: T) => {
      const { prompt: _p, art: _a, ...r } = x;
      void _p, void _a;
      return r;
    };
    chain = { id: b.chain.id, name: b.chain.name, generator: strip(b.chain.generator), items: b.chain.items.map(strip) };
    const chainLog = path.join(ROOT, "art/chains/logs", `${b.chain.id}.json`);
    for (const it of [b.chain.generator, ...b.chain.items]) {
      if (!("art" in it) || !it.art) { art.push(origin(id, `${id}-${it.id}`, `/items/${it.id}.webp`)); continue; }
      // Как пишет `chain-extend.mts apply`: журнал листа цепочки и промпт ступени.
      const log = JSON.parse(fs.readFileSync(chainLog, "utf8"));
      art.push({ file: `/items/${it.id}.webp`, origin: "own", model: `${log.provider} / ${log.model}`, prompt: `${it.prompt} (лист цепочки art/chains/logs/${b.chain.id}.json)`, date: String(log.started).slice(0, 10) });
    }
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
    ...(npcs.length ? { npcs } : {}),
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
    const cx = (f.x / 100) * BG_W, cy = toCanvasPx(f.y);
    layers.push({ input: buf, left: Math.round(cx - w / 2), top: Math.round(cy - h / 2) });
  }
  const ours = await sharp(path.join(ROOT, "public", p.room.bgImage)).composite(layers).png().toBuffer();
  const sheetFile = path.join(zoneDir(id), "room.webp");
  const out = path.join(zoneDir(id), "preview.png");
  // Сверху — как соберёт игра, снизу — лист, по которому расставлено: должны совпадать.
  const parts = [{ input: ours, left: 0, top: 0 }];
  if (fs.existsSync(sheetFile)) parts.push({ input: await sharp(sheetFile).png().toBuffer(), left: 0, top: BG_H + 8 });
  await sharp({ create: { width: BG_W, height: parts.length * BG_H + (parts.length - 1) * 8, channels: 3, background: "#ffffff" } })
    .composite(parts)
    .png()
    .toFile(out);
  console.log(`${id}: превью art/zones/${id}/preview.png (сверху игра, снизу лист)`);
}

/**
 * Разметка листа для глаза: лист с сеткой координат через 50 px (`art/zones/<id>/boxes.png`) — по
 * ней пишется `box` каждого предмета. Автоматом рамки не находятся: генератор перерисовывает свет
 * по всей комнате, а деревянная мебель на деревянной стене почти не отличается от фона.
 * Вырезки по готовым рамкам — `art/zones/<id>/crops.png` (после `jobs`), ими рамки и проверяются.
 */
async function boxes(id: string) {
  const W = BG_W, H = BG_H;
  const lines: string[] = [];
  for (let x = 0; x <= W; x += 50)
    lines.push(`<line x1="${x}" y1="0" x2="${x}" y2="${H}" stroke="#${x % 100 ? "0ff" : "f0f"}" stroke-opacity="0.45" stroke-width="1"/>`, x % 100 ? "" : `<text x="${x + 2}" y="14" font-size="13" font-family="Arial" fill="#f0f">${x}</text>`);
  for (let y = 0; y <= H; y += 50)
    lines.push(`<line x1="0" y1="${y}" x2="${W}" y2="${y}" stroke="#${y % 100 ? "0ff" : "f0f"}" stroke-opacity="0.45" stroke-width="1"/>`, y % 100 ? "" : `<text x="2" y="${y - 2}" font-size="13" font-family="Arial" fill="#f0f">${y}</text>`);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">${lines.join("")}</svg>`;
  await sharp(genOut(id, `${id}-room`)).resize(W, H, { fit: "cover" }).composite([{ input: Buffer.from(svg) }]).png().toFile(path.join(zoneDir(id), "boxes.png"));
  console.log(`${id}: лист с сеткой → art/zones/${id}/boxes.png`);
  // Углы пола фона крупно (×3) с сеткой через 10 px — замерить `room.geo`: задний, левый, правый.
  const crops = [[600, 220], [130, 440], [1100, 440]] as const;
  const tiles = [];
  const bgFull = await sharp(genOut(id, `${id}-bg`)).resize(W, H, { fit: "cover" }).png().toBuffer();
  for (const [i, [l, t]] of crops.entries()) {
    const g: string[] = [];
    for (let k = 0; k <= 200; k += 10) {
      const major = (l + k) % 50 === 0, majorY = (t + k) % 50 === 0;
      g.push(`<line x1="${k * 3}" y1="0" x2="${k * 3}" y2="360" stroke="${major ? "#f0f" : "#0ff"}" stroke-opacity="${major ? 0.8 : 0.35}"/>`);
      if (k <= 120) g.push(`<line x1="0" y1="${k * 3}" x2="600" y2="${k * 3}" stroke="${majorY ? "#f0f" : "#0ff"}" stroke-opacity="${majorY ? 0.8 : 0.35}"/>`);
      if (major) g.push(`<text x="${k * 3 + 2}" y="12" font-size="12" font-family="Arial" fill="#f0f">${l + k}</text>`);
      if (majorY && k <= 120) g.push(`<text x="2" y="${k * 3 - 2}" font-size="12" font-family="Arial" fill="#f0f">${t + k}</text>`);
    }
    const img = await sharp(bgFull).extract({ left: l, top: t, width: 200, height: 120 }).resize(600, 360).png().toBuffer();
    tiles.push({ input: await sharp(img).composite([{ input: Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="600" height="360">${g.join("")}</svg>`) }]).png().toBuffer(), left: i * 606, top: 0 });
  }
  await sharp({ create: { width: 3 * 606, height: 360, channels: 3, background: "#fff" } }).composite(tiles).png().toFile(path.join(zoneDir(id), "corners.png"));
  console.log(`${id}: углы пола → art/zones/${id}/corners.png`);
}

/** Контактный лист вырезок по рамкам — проверить глазом, что каждая рамка взяла свой предмет целиком. */
async function cropsSheet(id: string) {
  const dir = path.join(zoneDir(id), "crops");
  const files = fs.readdirSync(dir).filter((f) => f.endsWith(".png")).sort();
  const T = 220, cols = 6, rows = Math.ceil(files.length / cols);
  const tiles = await Promise.all(
    files.map(async (f, i) => ({
      input: await sharp(path.join(dir, f)).resize(T, T, { fit: "contain", background: "#ddd" }).flatten({ background: "#ddd" }).png().toBuffer(),
      left: (i % cols) * (T + 6),
      top: Math.floor(i / cols) * (T + 6),
    })),
  );
  await sharp({ create: { width: cols * (T + 6), height: rows * (T + 6), channels: 3, background: "#fff" } }).composite(tiles).png().toFile(path.join(zoneDir(id), "crops.png"));
  console.log(`${id}: вырезки ${files.map((f) => f.slice(0, -4)).join(", ")} → art/zones/${id}/crops.png`);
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
    console.error("usage: npx tsx scripts/zone-pipeline.ts <id> jobs|gen|boxes|cut|pack|preview|all");
    process.exit(2);
  }
  if (step === "boxes") await boxes(id);
  if (step === "jobs" || step === "all") {
    await jobs(id);
    if (fs.existsSync(path.join(zoneDir(id), "crops"))) await cropsSheet(id);
  }
  if (step === "gen" || step === "all") gen(id);
  if (step === "cut" || step === "all") await cut(id);
  if (step === "pack" || step === "all") await pack(id);
  if (step === "preview" || step === "pack" || step === "all") await preview(id);
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(import.meta.filename)) await main();
