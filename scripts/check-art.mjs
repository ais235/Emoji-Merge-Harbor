/**
 * Права на графику: каждая картинка в public/ попадает в группу, описанную
 * в docs/art-licenses.md.
 *
 * Зачем: вся графика игры сгенерирована в этом проекте по своим промптам, но до
 * 4 декабря 2026 это нигде не было записано — и в оценке готовности пункт «права»
 * стоял пятёркой просто потому, что подтвердить происхождение было нечем.
 * Запись руками гниёт: картинку добавляют, документ не правят. Поэтому проверяет код.
 *
 * Падает, если:
 *   - в public/ есть изображение, не попадающее ни в одну описанную группу;
 *   - описанной группы нет на диске или в ней нет ни одного изображения;
 *   - две группы описывают одну и ту же папку;
 *   - у группы не указано происхождение;
 *   - у группы со сторонним происхождением нет ссылки на источник или названия лицензии.
 *
 * Порог строгости: MIN_GROUPS (по умолчанию 1) — сколько групп обязано быть описано.
 * Прогон с MIN_GROUPS=99 обязан упасть; проверка, которая не умеет падать, ничего не доказывает.
 */
import { readFileSync, readdirSync, existsSync, statSync } from "node:fs";
import { join, relative, sep } from "node:path";

const ROOT = new URL("..", import.meta.url).pathname.replace(/^\/(\w:)/, "$1");
const PUBLIC = join(ROOT, "public");
const DOC = join(ROOT, "docs", "art-licenses.md");
const MIN_GROUPS = Number(process.env.MIN_GROUPS ?? 1);

const IMAGE = /\.(webp|png|jpe?g|gif|svg|avif|ico)$/i;
/** Своя генерация подтверждается промптом в репозитории, сторонняя — ссылкой и лицензией. */
const OWN = /собственная генерация/i;

const fail = [];
const ok = [];

if (!existsSync(DOC)) {
  console.error("FAIL нет docs/art-licenses.md — происхождение картинок негде подтвердить");
  process.exit(1);
}

const doc = readFileSync(DOC, "utf8");

/** Группы документа: секция `### Название` со строкой таблицы «| Папка | `public/...` |». */
const groups = [];
for (const sec of doc.split(/^### /m).slice(1)) {
  const title = sec.split("\n", 1)[0].trim();
  const dir = sec.match(/\|\s*Папка\s*\|\s*`([^`]+)`\s*\|/);
  if (!dir) continue;
  groups.push({
    title,
    dir: dir[1].replace(/^\/+|\/+$/g, ""),
    origin: (sec.match(/\|\s*Происхождение\s*\|\s*([^|]+?)\s*\|/) ?? [, ""])[1],
    prompts: /\|\s*Промпты\s*\|\s*\S+/.test(sec),
    source: (sec.match(/\|\s*Источник\s*\|\s*(https?:\/\/\S+)\s*\|/) ?? [, ""])[1],
    license: /\|\s*Лицензия\s*\|\s*\S+/.test(sec),
  });
}

if (groups.length < MIN_GROUPS) {
  fail.push(`описано групп: ${groups.length}, требуется не меньше ${MIN_GROUPS}`);
}

const seen = new Map();
for (const g of groups) {
  if (seen.has(g.dir)) fail.push(`папку ${g.dir} описывают две группы: «${seen.get(g.dir)}» и «${g.title}»`);
  else seen.set(g.dir, g.title);

  if (!g.origin) {
    fail.push(`у группы «${g.title}» не указано происхождение`);
    continue;
  }
  if (OWN.test(g.origin)) {
    if (!g.prompts) fail.push(`«${g.title}»: своя генерация, но не указаны промпты`);
  } else if (!g.source) {
    fail.push(`«${g.title}»: происхождение «${g.origin}» — нужна ссылка на источник`);
  } else if (!g.license) {
    fail.push(`«${g.title}»: происхождение «${g.origin}» — не названа лицензия`);
  }
}

/** Все картинки в public, путями от корня проекта с прямыми слэшами. */
const images = [];
const walk = (dir) => {
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) walk(full);
    else if (IMAGE.test(name)) images.push(relative(ROOT, full).split(sep).join("/"));
  }
};
if (existsSync(PUBLIC)) walk(PUBLIC);

const inGroup = (file) => groups.find((g) => file.startsWith(`${g.dir}/`));

const counts = new Map(groups.map((g) => [g.dir, 0]));
for (const file of images) {
  const g = inGroup(file);
  if (!g) fail.push(`${file} не описан в docs/art-licenses.md`);
  else counts.set(g.dir, counts.get(g.dir) + 1);
}

/** «1 файл», «3 файла», «88 файлов» — иначе отчёт читается как машинный. */
const plural = (n) => {
  const d = n % 100 > 10 && n % 100 < 20 ? 0 : n % 10;
  return d === 1 ? "файл" : d >= 2 && d <= 4 ? "файла" : "файлов";
};

for (const g of groups) {
  const n = counts.get(g.dir);
  if (!existsSync(join(ROOT, g.dir))) fail.push(`«${g.title}»: папки ${g.dir} нет на диске`);
  else if (n === 0) fail.push(`«${g.title}»: в ${g.dir} нет ни одной картинки`);
  else ok.push(`${g.dir} — ${n} ${plural(n)}, ${g.title}`);
}

for (const line of ok) console.log(`  ok  ${line}`);
for (const line of fail) console.log(`  FAIL ${line}`);
console.log(
  fail.length === 0
    ? `\nПрава на графику: ${images.length} картинок в ${groups.length} описанных группах.`
    : `\nПрава на графику: ${fail.length} ${fail.length === 1 ? "проблема" : "проблем"}.`
);
process.exit(fail.length === 0 ? 0 : 1);
