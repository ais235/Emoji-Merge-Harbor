/**
 * Проверка пакетов зон (`src/content/zones/*.json`) — этап 2 плана, шаг «автопроверка пакета».
 * Падает (код 1) на кривом пакете, чтобы конвейер не мог тихо положить в игру сломанную зону:
 *   — схема: обязательные поля, уникальные id по всем пакетам, строки таблицы без дыр;
 *   — картинки: фон, мебель, предметы и генератор цепочки лежат в `public/`, размеры как у
 *     остальных, у мебели и предметов прозрачный фон;
 *   — раскладка: мебель не выходит за кадр и не лежит на соседе (по непрозрачным пикселям);
 *   — тексты: без эмодзи и без названия игры (название живёт только в `<title>`);
 *   — числа: мебели столько, сколько в таблице прогрессии, уровни — внутри уровней зоны,
 *     сумма цен — в коридоре бюджета зоны;
 *   — происхождение: у каждой картинки пакета есть запись (модель, промпт, дата);
 *   — сюжет: id сцен не повторяются, условия и переходы ведут в существующие зоны, мебель, сцены.
 *
 * Пороги переопределяются: `MAX_OVERLAP=0 MAX_OUT=0 npx tsx scripts/check-packs.ts` — так
 * видно, что проверка способна упасть. `--verbose` печатает замеры по каждой зоне.
 */
import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";
import { ALL_ZONE_PACKS as ZONE_PACKS, PLAYABLE_ROWS } from "../src/content/zones";
import type { PackArtOrigin, ZonePack } from "../src/content/zonePack";
import { MAX_CHAIN_TIERS, STARTER_CHAIN_ID } from "../src/roomMergeCatalog";
import { TABLE_ROWS, ZONES, ZONE_LIST, furnitureLevelWindow } from "../src/progressionTable";
import { STORY_BEATS } from "../src/story/storyData";

const ROOT = path.resolve(import.meta.dirname, "..");
const PUBLIC = path.join(ROOT, "public");
const VERBOSE = process.argv.includes("--verbose");

/**
 * Доля непрозрачной площади меньшего предмета, которую может закрыть сосед. Стул перед столом и
 * табуреты у стойки закрывают друг друга на 30–46% — это расстановка, а не ошибка; «лежат на
 * одном месте» начинается выше. Плоское (`flat`: ковёр, коврик, дорожка) под мебелью не считается.
 */
const MAX_OVERLAP = Number(process.env.MAX_OVERLAP ?? 0.6);
/** Доля непрозрачной площади предмета, которая может уйти за край кадра. */
const MAX_OUT = Number(process.env.MAX_OUT ?? 0.05);
/** Коридор суммы цен мебели против бюджета зоны в таблице. */
const BUDGET_LO = Number(process.env.BUDGET_LO ?? 0.5);
const BUDGET_HI = Number(process.env.BUDGET_HI ?? 1.5);

/** Как в `RoomCanvas`: мебель расставлена при ширине холста 490 px, фон 1408×768. */
const REF_W = 490;
const BG_W = 1408, BG_H = 768;
const REF_H = (REF_W * BG_H) / BG_W;
const BG_SPAN_PCT = (100 * (4 / 3)) / (BG_W / BG_H);
const BG_TOP_PCT = (100 - BG_SPAN_PCT) / 2;
const toCanvasY = (y: number) => ((y - BG_TOP_PCT) / BG_SPAN_PCT) * 100;

/** Название игры — из `<title>`; в данных его быть не должно. */
const TITLE = fs.readFileSync(path.join(ROOT, "index.html"), "utf8").match(/<title>([^<]+)<\/title>/)?.[1]?.trim() ?? "";
const EMOJI = /\p{Extended_Pictographic}/u;

const errors: string[] = [];
const fail = (zone: string, msg: string) => errors.push(`${zone}: ${msg}`);

function publicFile(src: string): string {
  return path.join(PUBLIC, src.replace(/^\//, ""));
}

function texts(p: ZonePack): [string, string][] {
  const out: [string, string][] = [["name", p.name], ["furnitureLine", p.furnitureLine]];
  p.enterLines.forEach((l, i) => out.push([`enterLines[${i}]`, l.text]));
  for (const f of p.furniture) {
    out.push([`${f.id}.name`, f.name], [`${f.id}.label`, f.label], [`${f.id}.description`, f.description]);
    if (f.line) out.push([`${f.id}.line`, f.line]);
  }
  if (p.chain) {
    out.push([`${p.chain.id}.name`, p.chain.name], [`${p.chain.generator.id}.name`, p.chain.generator.name]);
    for (const it of p.chain.items) {
      out.push([`${it.id}.name`, it.name]);
      if (it.description) out.push([`${it.id}.description`, it.description]);
    }
  }
  return out;
}

/** Картинки пакета: путь от корня сайта → что это. */
type ImgKind = "bg" | "furniture" | "item" | "portrait";
function images(p: ZonePack): { src: string; kind: ImgKind }[] {
  const out: { src: string; kind: ImgKind }[] = [{ src: p.room.bgImage, kind: "bg" }];
  for (const c of p.npcs ?? []) out.push({ src: `/avatars/${c.id}_neutral.webp`, kind: "portrait" });
  for (const f of p.furniture) out.push({ src: f.image ?? `/rooms/${p.id}/${f.id}.webp`, kind: "furniture" });
  if (p.chain) {
    out.push({ src: `/items/${p.chain.generator.id}.webp`, kind: "item" });
    for (const it of p.chain.items) out.push({ src: `/items/${it.id}.webp`, kind: "item" });
  }
  return out;
}

type Mask = { w: number; h: number; a: Uint8Array };
const maskCache = new Map<string, Mask>();
async function alphaMask(file: string): Promise<Mask> {
  const hit = maskCache.get(file);
  if (hit) return hit;
  const { data, info } = await sharp(file).ensureAlpha().extractChannel(3).raw().toBuffer({ resolveWithObject: true });
  const m = { w: info.width, h: info.height, a: new Uint8Array(data) };
  maskCache.set(file, m);
  return m;
}

/** Растр комнаты 1 px = 1 px холста при ширине REF_W: какие клетки заняты каким предметом. */
async function checkLayout(p: ZonePack) {
  const W = Math.round(REF_W), H = Math.round(REF_H);
  const owners: Int16Array[] = [];
  const areas: number[] = [];
  const furniture = p.furniture.slice().sort((a, b) => a.z - b.z);
  const flat = furniture.map((f) => f.flat === true);
  for (const [k, f] of furniture.entries()) {
    const file = publicFile(f.image ?? `/rooms/${p.id}/${f.id}.webp`);
    if (!fs.existsSync(file)) continue;
    const m = await alphaMask(file);
    const w = f.size, h = (f.size * m.h) / m.w;
    const cx = (f.x / 100) * REF_W, cy = (toCanvasY(f.y) / 100) * REF_H;
    const x0 = cx - w / 2, y0 = cy - h / 2;
    const grid = new Int16Array(W * H).fill(-1);
    let area = 0, out = 0;
    for (let py = Math.floor(y0); py < Math.ceil(y0 + h); py++) {
      for (let px = Math.floor(x0); px < Math.ceil(x0 + w); px++) {
        const sx = Math.floor(((px + 0.5 - x0) / w) * m.w), sy = Math.floor(((py + 0.5 - y0) / h) * m.h);
        if (sx < 0 || sy < 0 || sx >= m.w || sy >= m.h || m.a[sy * m.w + sx]! < 128) continue;
        area++;
        if (px < 0 || py < 0 || px >= W || py >= H) { out++; continue; }
        grid[py * W + px] = k;
      }
    }
    owners.push(grid);
    areas.push(area);
    const outShare = area ? out / area : 0;
    if (area === 0) fail(p.id, `${f.id}: на сцене не видно ни одного пикселя`);
    if (outShare > MAX_OUT) fail(p.id, `${f.id}: за краем кадра ${(outShare * 100).toFixed(0)}% предмета (порог ${MAX_OUT * 100}%)`);
  }
  let worst = 0, worstPair = "";
  for (let i = 0; i < owners.length; i++) {
    for (let j = i + 1; j < owners.length; j++) {
      if (flat[i] || flat[j]) continue;
      const fi = furniture[i]!, fj = furniture[j]!;
      if (fi.leansOn === fj.id || fj.leansOn === fi.id) continue;
      let both = 0;
      const A = owners[i]!, B = owners[j]!;
      for (let q = 0; q < A.length; q++) if (A[q]! >= 0 && B[q]! >= 0) both++;
      const share = both / Math.max(1, Math.min(areas[i]!, areas[j]!));
      if (share > worst) { worst = share; worstPair = `${furniture[i]!.id} и ${furniture[j]!.id}`; }
      if (share > MAX_OVERLAP) {
        fail(p.id, `${furniture[i]!.id} и ${furniture[j]!.id} лежат друг на друге: ${(share * 100).toFixed(0)}% меньшего (порог ${(MAX_OVERLAP * 100).toFixed(0)}%)`);
      }
    }
  }
  if (VERBOSE) console.log(`  ${p.id}: худшее наложение ${(worst * 100).toFixed(0)}% (${worstPair})`);
}

async function checkImage(p: ZonePack, src: string, kind: ImgKind) {
  const file = publicFile(src);
  if (!fs.existsSync(file)) return fail(p.id, `нет картинки ${src}`);
  const meta = await sharp(file).metadata();
  if (kind === "bg") {
    if (Math.abs((meta.width ?? 0) - BG_W) > 2 || Math.abs((meta.height ?? 0) - BG_H) > 2) fail(p.id, `фон ${src}: ${meta.width}×${meta.height}, нужен ${BG_W}×${BG_H}`);
    return;
  }
  // Портрет — как у своих персонажей: 512×768 с прозрачностью.
  if (kind === "portrait" && (meta.width !== 512 || meta.height !== 768)) fail(p.id, `${src}: ${meta.width}×${meta.height}, нужно 512×768`);
  if (kind === "item" && (meta.width !== 192 || meta.height !== 192)) fail(p.id, `${src}: ${meta.width}×${meta.height}, нужно 192×192`);
  if (kind === "furniture" && Math.max(meta.width ?? 0, meta.height ?? 0) > 640) fail(p.id, `${src}: ${meta.width}×${meta.height}, больше 640 px`);
  if (!meta.hasAlpha) return fail(p.id, `${src}: нет прозрачности`);
  // Фон снят: углы прозрачные, и непрозрачного не меньше 5% (не пустая картинка).
  const m = await alphaMask(file);
  const corners = [0, m.w - 1, (m.h - 1) * m.w, m.h * m.w - 1].map((i) => m.a[i]!);
  if (corners.some((a) => a > 16)) fail(p.id, `${src}: фон не снят — непрозрачный угол`);
  let solid = 0;
  for (const a of m.a) if (a >= 128) solid++;
  // 5%: гирлянда лампочек честно занимает 7% своей рамки, а несработавший ключ даёт 0–2%.
  if (solid / m.a.length < 0.05) fail(p.id, `${src}: почти пустая (${((solid / m.a.length) * 100).toFixed(0)}% непрозрачного)`);
}

function covered(p: ZonePack, src: string): PackArtOrigin | undefined {
  const art = Array.isArray(p.art) ? p.art : [p.art];
  return art.find((a) => a.file === src) ?? art.find((a) => a.file == null);
}

async function main() {
  // У зон, мебели, цепочек и предметов свои пространства id; генератор — тоже предмет поля.
  const spaces = new Map<string, Map<string, string>>();
  const SPACE: Record<string, string> = { зона: "zone", "id прогресса": "zone", мебель: "furniture", цепочка: "chain", генератор: "item", предмет: "item" };
  const unique = (zone: string, kind: string, id: string) => {
    const space = SPACE[kind] ?? kind;
    const seen = spaces.get(space) ?? new Map<string, string>();
    spaces.set(space, seen);
    const prev = seen.get(id);
    if (prev && !(space === "zone" && prev === zone)) fail(zone, `${kind} «${id}» уже есть в ${prev}`);
    else seen.set(id, zone);
  };
  const rows = new Set<number>();

  for (const p of ZONE_PACKS) {
    const z = p.id ?? "?";
    for (const k of ["id", "row", "name", "emoji", "room", "furnitureLine", "enterLines", "furniture", "art"] as const) {
      if (p[k] == null) fail(z, `нет поля ${k}`);
    }
    if (!/^[a-z][a-z0-9_]*$/.test(p.id)) fail(z, `id «${p.id}»: только латиница, цифры и _`);
    unique(z, "зона", p.id);
    if (p.progressId) unique(z, "id прогресса", p.progressId);
    if (!Number.isInteger(p.row) || p.row < 1 || p.row > ZONES) fail(z, `row ${p.row} вне 1…${ZONES}`);
    if (rows.has(p.row)) fail(z, `строка таблицы ${p.row} уже занята`);
    rows.add(p.row);

    // Тексты
    for (const [where, t] of texts(p)) {
      if (typeof t !== "string" || !t.trim()) fail(z, `${where}: пустой текст`);
      else if (EMOJI.test(t)) fail(z, `${where}: эмодзи в тексте «${t}»`);
      else if (TITLE && t.toLowerCase().includes(TITLE.toLowerCase())) fail(z, `${where}: название игры в тексте`);
    }
    if (p.enterLines.length === 0) fail(z, "нет реплики при входе (enterLines)");

    // Мебель против таблицы
    const row = TABLE_ROWS[p.row - 1];
    if (row) {
      const planned = ZONE_LIST[p.row - 1]!.furniture;
      if (p.furniture.length !== planned) fail(z, `мебели ${p.furniture.length}, в таблице ${planned}`);
      const sum = p.furniture.reduce((s, f) => s + f.cost, 0);
      if (sum < row.furnitureBudget * BUDGET_LO || sum > row.furnitureBudget * BUDGET_HI) {
        fail(z, `мебель стоит ${sum}, бюджет зоны ${row.furnitureBudget} (коридор ×${BUDGET_LO}…×${BUDGET_HI})`);
      }
      for (const f of p.furniture) {
        // Окно мебели — от открытия зоны (последний уровень прошлой) до её последнего уровня: следующая
        // комната открывается раньше, чем куплен последний предмет, и разрыва «всё куплено, дальше
        // закрыто» нет (06.12.2026).
        const win = furnitureLevelWindow(p.row);
        if (f.requiredLevel < win.from || f.requiredLevel > win.to) {
          fail(z, `${f.id}: уровень ${f.requiredLevel} вне окна мебели ${win.from}…${win.to}`);
        }
      }
      if (VERBOSE) console.log(`  ${z}: мебель ${p.furniture.length} шт. за ${sum} (бюджет ${row.furnitureBudget})`);
    }
    const zs = new Set<number>();
    for (const f of p.furniture) {
      unique(z, "мебель", f.id);
      if (!(f.cost > 0)) fail(z, `${f.id}: цена ${f.cost}`);
      if (zs.has(f.z)) fail(z, `${f.id}: порядок отрисовки z=${f.z} уже занят`);
      zs.add(f.z);
      if (!(f.size > 0)) fail(z, `${f.id}: размер ${f.size}`);
    }

    // Цепочка
    if (p.chain) {
      unique(z, "цепочка", p.chain.id);
      unique(z, "генератор", p.chain.generator.id);
      const n = p.chain.items.length;
      if (n < 7 || n > MAX_CHAIN_TIERS) fail(z, `в цепочке ${n} ступеней, нужно 7…${MAX_CHAIN_TIERS}`);
      for (const it of p.chain.items) unique(z, "предмет", it.id);
    }
    if (p.row === 1 && p.chain?.id !== STARTER_CHAIN_ID) fail(z, `первая зона должна приносить стартовую цепочку ${STARTER_CHAIN_ID}`);

    // Картинки и происхождение
    for (const img of images(p)) {
      await checkImage(p, img.src, img.kind);
      const o = covered(p, img.src);
      if (!o) fail(z, `${img.src}: нет записи о происхождении (art)`);
      else if (o.file && (!o.model || !o.prompt || !o.date)) fail(z, `${img.src}: в записи art нужны model, prompt и date`);
    }
    await checkLayout(p);
  }

  // Сюжет: id сцен не повторяются (вместе со сценами кафе), ссылки ведут в существующее.
  const beatIds = new Set<string>();
  for (const b of STORY_BEATS) {
    if (beatIds.has(b.id)) errors.push(`сюжет: сцена «${b.id}» повторяется`);
    beatIds.add(b.id);
  }
  // Зоны, ещё не включённые в игру (PLAYABLE_ROWS), — их сцены в STORY_BEATS не попали.
  for (const p of ZONE_PACKS.filter((q) => q.row > PLAYABLE_ROWS))
    for (const b of p.story ?? []) {
      if (beatIds.has(b.id)) errors.push(`сюжет: сцена «${b.id}» повторяется`);
      beatIds.add(b.id);
    }
  const zoneIds = new Set(ZONE_PACKS.map((p) => p.id));
  const upgradeIds = new Set(ZONE_PACKS.flatMap((p) => p.furniture.map((f) => f.id)));
  const npcIds = new Set(["lena", "tom", "guest", "vera"]);
  for (const p of ZONE_PACKS)
    for (const c of p.npcs ?? []) {
      if (npcIds.has(c.id)) fail(p.id, `персонаж «${c.id}» уже есть`);
      npcIds.add(c.id);
      if (!c.name?.trim() || EMOJI.test(c.name)) fail(p.id, `персонаж «${c.id}»: имя «${c.name}»`);
      if (!fs.existsSync(path.join(ROOT, "public/avatars", `${c.id}_neutral.webp`))) fail(p.id, `персонаж «${c.id}»: нет портрета /avatars/${c.id}_neutral.webp`);
    }
  for (const p of ZONE_PACKS) {
    for (const b of p.story ?? []) {
      const c = b.condition;
      if ((c.type === "zone_unlocked" || c.type === "room_complete") && !zoneIds.has(c.zone)) fail(p.id, `сцена ${b.id}: нет зоны «${c.zone}»`);
      if (c.type === "upgrade_bought" && !upgradeIds.has(c.upgradeId)) fail(p.id, `сцена ${b.id}: нет мебели «${c.upgradeId}»`);
      if (!npcIds.has(b.npc)) fail(p.id, `сцена ${b.id}: нет портрета «${b.npc}»`);
      for (const t of [b.text, ...b.choices.map((ch) => ch.label)]) {
        if (!t?.trim()) fail(p.id, `сцена ${b.id}: пустой текст`);
        else if (EMOJI.test(t)) fail(p.id, `сцена ${b.id}: эмодзи в тексте «${t}»`);
        else if (TITLE && t.toLowerCase().includes(TITLE.toLowerCase())) fail(p.id, `сцена ${b.id}: название игры в тексте`);
      }
      for (const ch of b.choices) if (ch.nextBeatId && !beatIds.has(ch.nextBeatId)) fail(p.id, `сцена ${b.id}: ведёт в несуществующую «${ch.nextBeatId}»`);
    }
  }

  // Строки идут подряд с первой: дыра в таблице — зона, которой нет.
  const max = Math.max(...rows);
  for (let r = 1; r <= max; r++) if (!rows.has(r)) errors.push(`нет пакета для строки таблицы ${r}`);

  if (errors.length) {
    console.error(`check-packs: ${errors.length} ошибок`);
    for (const e of errors) console.error("  ✗ " + e);
    process.exit(1);
  }
  console.log(`check-packs: ${ZONE_PACKS.length} пакетов зон в порядке`);
}

await main();
