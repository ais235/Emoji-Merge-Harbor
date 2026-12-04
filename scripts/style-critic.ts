/**
 * Критик стиля — этап 2 плана, шаг 3. Сравнивает картинки новой зоны с образцами — мебелью
 * зон кафе, утверждённой пользователем, — и бракует выпадающие. Меряет то, что отличает наш
 * стиль от «просто милой картинки» (библия стиля `art/style_bible.txt`):
 *   — контур: доля пикселей силуэта, близких к тёплому тёмно-коричневому (#5a3a24);
 *   — тон: средние светлота и насыщенность непрозрачного (без неона, без чёрного и белого);
 *   — палитра: расстояние гистограммы оттенков до общей гистограммы образцов.
 * Брак — выход за коридор образцов (5-й…95-й процентили с запасом `SLACK`). Плюс контактный лист
 * `art/zones/<id>/critic.png`: новые картинки рядом с образцами — для глаза.
 *
 *   npx tsx scripts/style-critic.ts <id>            # мебель зоны из её пакета/описания
 *   npx tsx scripts/style-critic.ts <id> --gen      # то же по выводу генератора, до нарезки в public/
 *   SLACK=0 npx tsx scripts/style-critic.ts <id>    # строже: коридор без запаса — так видно, что критик умеет браковать
 */
import fs from "node:fs";
import path from "node:path";
import sharp, { type OverlayOptions } from "sharp";
import { ZONE_PACKS } from "../src/content/zones";
import { CAFE_ZONES } from "../src/progressionTable";

const ROOT = path.resolve(import.meta.dirname, "..");
const SLACK = Number(process.env.SLACK ?? 0.25);
const OUTLINE = [0x5a, 0x3a, 0x24];

type Stats = { outline: number; light: number; sat: number; hist: number[] };

function rgbToHsl(r: number, g: number, b: number) {
  r /= 255; g /= 255; b /= 255;
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2;
  if (mx === mn) return { h: 0, s: 0, l };
  const d = mx - mn, s = l > 0.5 ? d / (2 - mx - mn) : d / (mx + mn);
  const h = mx === r ? (g - b) / d + (g < b ? 6 : 0) : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return { h: h / 6, s, l };
}

const HUE_BINS = 12;
async function stats(file: string): Promise<Stats> {
  const { data, info } = await sharp(file).ensureAlpha().resize(256, 256, { fit: "inside" }).raw().toBuffer({ resolveWithObject: true });
  const W = info.width, H = info.height, px = (x: number, y: number) => (y * W + x) * 4;
  let n = 0, light = 0, sat = 0, edge = 0, edgeDark = 0;
  const hist = new Array(HUE_BINS + 1).fill(0);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const i = px(x, y);
      if (data[i + 3]! < 128) continue;
      const r = data[i]!, g = data[i + 1]!, b = data[i + 2]!;
      const { h, s, l } = rgbToHsl(r, g, b);
      n++; light += l; sat += s;
      // Ахроматичное — в отдельную корзину, иначе серые пиксели размазываются по оттенкам.
      hist[s < 0.12 ? HUE_BINS : Math.min(HUE_BINS - 1, Math.floor(h * HUE_BINS))]++;
      // Пиксель силуэта: рядом (в 2 px) есть прозрачное.
      let border = false;
      for (let dy = -2; dy <= 2 && !border; dy++) for (let dx = -2; dx <= 2 && !border; dx++) {
        const xx = x + dx, yy = y + dy;
        if (xx < 0 || yy < 0 || xx >= W || yy >= H || data[px(xx, yy) + 3]! < 128) border = true;
      }
      if (border) {
        edge++;
        const d = Math.hypot(r - OUTLINE[0]!, g - OUTLINE[1]!, b - OUTLINE[2]!);
        if (d < 90) edgeDark++;
      }
    }
  }
  return { outline: edge ? edgeDark / edge : 0, light: light / n, sat: sat / n, hist: hist.map((c) => c / n) };
}

const histDist = (a: number[], b: number[]) => a.reduce((s, x, i) => s + Math.abs(x - b[i]!), 0) / 2;

async function main() {
  const id = process.argv[2];
  if (!id) { console.error("usage: npx tsx scripts/style-critic.ts <id>"); process.exit(2); }
  const refs = ZONE_PACKS.filter((p) => p.row <= CAFE_ZONES).flatMap((p) => p.furniture.map((f) => path.join(ROOT, "public", f.image ?? `/rooms/${p.id}/${f.id}.webp`)));
  const pack = ZONE_PACKS.find((p) => p.id === id);
  const briefFile = path.join(ROOT, "art/zones", id, "brief.json");
  const ids: string[] = pack ? pack.furniture.map((f) => f.id) : JSON.parse(fs.readFileSync(briefFile, "utf8")).furniture.map((f: { id: string }) => f.id);
  // --gen: судим вывод генератора до нарезки (`art/zones/<id>/gen`), иначе — то, что уже в игре.
  const fromGen = process.argv.includes("--gen");
  const files = ids.map((fid) =>
    fromGen ? path.join(ROOT, "art/zones", id, "gen", `${id}-${fid}.png`) : path.join(ROOT, "public/rooms", id, `${fid}.webp`),
  );

  const refStats = await Promise.all(refs.map(stats));
  const meanHist = new Array(HUE_BINS + 1).fill(0).map((_, i) => refStats.reduce((s, r) => s + r.hist[i]!, 0) / refStats.length);
  // Коридор — 5-й…95-й процентили образцов с запасом: по минимуму и максимуму он выходил шире
  // всех мыслимых значений (среди 79 предметов есть и почти чёрная лампа, и белая занавеска).
  const pct = (v: number[], q: number) => { const s = [...v].sort((a, b) => a - b); return s[Math.min(s.length - 1, Math.floor(q * s.length))]!; };
  const range = (k: (s: Stats) => number) => {
    const v = refStats.map(k), lo = pct(v, 0.05), hi = pct(v, 0.95), pad = (hi - lo) * SLACK;
    return { lo: lo - pad, hi: hi + pad };
  };
  const R = {
    outline: range((s) => s.outline),
    light: range((s) => s.light),
    sat: range((s) => s.sat),
    palette: (() => { const v = refStats.map((s) => histDist(s.hist, meanHist)); const hi = pct(v, 0.95); return { lo: 0, hi: hi + hi * SLACK }; })(),
  };
  console.log(`Образцы: ${refs.length} предметов мебели кафе. Коридор (запас ${SLACK * 100}%):`);
  for (const [k, r] of Object.entries(R)) console.log(`  ${k.padEnd(8)} ${r.lo.toFixed(3)} … ${r.hi.toFixed(3)}`);

  const rejected: string[] = [];
  for (const [i, f] of files.entries()) {
    if (!fs.existsSync(f)) { rejected.push(`${ids[i]}: нет файла`); continue; }
    const s = await stats(f);
    const m = { outline: s.outline, light: s.light, sat: s.sat, palette: histDist(s.hist, meanHist) };
    const bad = (Object.keys(R) as (keyof typeof R)[]).filter((k) => m[k] < R[k].lo || m[k] > R[k].hi);
    console.log(`  ${bad.length ? "✗" : "ok"} ${ids[i]!.padEnd(22)} контур ${m.outline.toFixed(2)}  светлота ${m.light.toFixed(2)}  насыщ. ${m.sat.toFixed(2)}  палитра ${m.palette.toFixed(2)}${bad.length ? "  ← " + bad.join(", ") : ""}`);
    if (bad.length) rejected.push(`${ids[i]}: вне коридора — ${bad.join(", ")}`);
  }

  // Контактный лист: верхний ряд — новые, нижний — случайные образцы для сравнения на глаз.
  const T = 180, cols = Math.max(files.length, 8);
  const tiles: OverlayOptions[] = [];
  const tile = async (f: string, x: number, y: number) => {
    if (!fs.existsSync(f)) return;
    tiles.push({ input: await sharp(f).resize(T - 12, T - 12, { fit: "inside" }).toBuffer(), left: x + 6, top: y + 6 });
  };
  for (const [i, f] of files.entries()) await tile(f, i * T, 0);
  for (let i = 0; i < cols; i++) await tile(refs[Math.floor((i * refs.length) / cols)]!, i * T, T);
  const out = path.join(ROOT, "art/zones", id, "critic.png");
  fs.mkdirSync(path.dirname(out), { recursive: true });
  await sharp({ create: { width: cols * T, height: 2 * T, channels: 4, background: "#8a8478" } }).composite(tiles).png().toFile(out);
  console.log(`Контактный лист: art/zones/${id}/critic.png (сверху — новые, снизу — образцы)`);

  if (rejected.length) {
    console.error(`style-critic: брак ${rejected.length}`);
    for (const r of rejected) console.error("  ✗ " + r);
    process.exit(1);
  }
  console.log(`style-critic: ${files.length} картинок в стиле образцов`);
}

await main();
