/**
 * Полнота перевода: `tsx scripts/check-i18n.ts` (входит в `npm run check`).
 *
 * Падает, если:
 *   - у русской строки игрока нет английского перевода (словари src/i18n/en/**);
 *   - русская строка в коде не стоит внутри t(), plural() или translateDeep() —
 *     значит, в английской версии она останется русской;
 *   - шаблонная строка `…${x}…` с кириллицей: её нельзя найти в словаре, нужна
 *     t("… {x} …", { x });
 *   - одна русская строка переведена в двух словарях по-разному.
 *
 * `--write` дописывает недостающие ключи с пустым переводом в словарь по файлу-
 * источнику (src/i18n/en/<путь>.json, пакеты зон — src/i18n/en/zones/<id>.json):
 * так видно, что осталось перевести, и перевод раздаётся по частям.
 *
 * Не проверяются: комментарии, вызовы console.*, словари и сам модуль перевода,
 * инструменты разработчика (редактор раскладки, таблица прогрессии для документации).
 */
import ts from "typescript";
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { dirname, join, relative } from "node:path";

const ROOT = join(import.meta.dirname, "..");
const SRC = join(ROOT, "src");
const EN_DIR = join(SRC, "i18n", "en");
const CY = /[А-Яа-яЁё]/;
const WRITE = process.argv.includes("--write");

/** Файлы, где кириллица — не для игрока. */
const SKIP = [
  /^i18n[\\/]/,
  /^components[\\/]RoomLayoutEditorPanel\.tsx$/,
  /^vite-env\.d\.ts$/,
  // Таблица прогрессии — расчёт темпа и документация (docs/tablica-progressii.md), игрок её строк не видит.
  /^progressionTable\.ts$/,
];
const WRAPPERS = new Set(["t", "plural", "translateDeep"]);

const rel = (p: string) => relative(SRC, p).replace(/\\/g, "/");
const files: string[] = [];
const walk = (d: string) => {
  for (const f of readdirSync(d)) {
    const p = join(d, f);
    if (statSync(p).isDirectory()) walk(p);
    else if (/\.(tsx?|json)$/.test(f)) files.push(p);
  }
};
walk(SRC);

/** ключ → файлы-источники */
const need = new Map<string, Set<string>>();
const errors: string[] = [];
const note = (key: string, dictName: string) => {
  const s = need.get(key) ?? new Set<string>();
  s.add(dictName);
  need.set(key, s);
};

for (const f of files) {
  const r = rel(f);
  if (SKIP.some((re) => re.test(r))) continue;
  const src = readFileSync(f, "utf8");
  if (f.endsWith(".json")) {
    if (!r.startsWith("content/zones/")) continue;
    const id = r.replace(/^content\/zones\//, "").replace(/\.json$/, "");
    const walkJ = (v: unknown): void => {
      if (typeof v === "string") {
        if (CY.test(v)) note(v, `zones/${id}`);
      } else if (Array.isArray(v)) v.forEach(walkJ);
      else if (v && typeof v === "object") {
        // art[] — промпты и заметки для генератора картинок, игрок их не видит.
        for (const [k, x] of Object.entries(v)) if (k !== "art") walkJ(x);
      }
    };
    walkJ(JSON.parse(src));
    continue;
  }
  if (!CY.test(src)) continue;
  const dictName = r.replace(/\.(tsx?|json)$/, "").replace(/\//g, "-");
  const lines = src.split("\n");
  const sf = ts.createSourceFile(f, src, ts.ScriptTarget.Latest, true, f.endsWith("x") ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  const calleeName = (c: ts.CallExpression): string => {
    const e = c.expression;
    if (ts.isIdentifier(e)) return e.text;
    if (ts.isPropertyAccessExpression(e)) return `${e.expression.getText()}.${e.name.text}`;
    return "";
  };
  const inside = (node: ts.Node): "wrapped" | "console" | null => {
    for (let p: ts.Node | undefined = node.parent; p; p = p.parent) {
      if (ts.isCallExpression(p)) {
        const n = calleeName(p);
        if (WRAPPERS.has(n)) return "wrapped";
        if (n.startsWith("console.")) return "console";
        if (n === "Error" || n === "new Error") return "console";
      }
      if (ts.isNewExpression(p) && p.expression.getText() === "Error") return "console";
    }
    return null;
  };
  const where = (node: ts.Node) => {
    const { line } = sf.getLineAndCharacterOfPosition(node.getStart());
    return `${r}:${line + 1}`;
  };
  const visit = (node: ts.Node) => {
    let text: string | null = null;
    if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) text = node.text;
    else if (ts.isJsxText(node)) text = node.text.replace(/\s+/g, " ").trim();
    else if (ts.isTemplateExpression(node)) {
      // Кириллица только в /* комментариях */ CSS внутри <style> — не текст игрока.
      if (CY.test(node.getText().replace(/\/\*[\s\S]*?\*\//g, "")) && inside(node) !== "console") {
        errors.push(`${where(node)}: шаблон с кириллицей — нужна t("… {x} …", { x }): ${node.getText().slice(0, 70)}`);
      }
    }
    // `// i18n-keep` строкой выше или в той же строке — текст на своём языке намеренно
    // (названия языков в переключателе).
    const ln = sf.getLineAndCharacterOfPosition(node.getStart()).line;
    const keep = /i18n-keep/.test(lines[ln] ?? "") || /i18n-keep/.test(lines[ln - 1] ?? "");
    if (text && CY.test(text) && !keep) {
      const ctx = inside(node);
      if (ctx !== "console") {
        if (ts.isJsxText(node)) errors.push(`${where(node)}: текст в разметке без t(): «${text.slice(0, 50)}»`);
        else if (ctx !== "wrapped") errors.push(`${where(node)}: строка без t(): «${text.slice(0, 50)}»`);
        note(text, dictName);
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(sf);
}

/** Словари: имя → {ru: en}. */
const dicts = new Map<string, Record<string, string>>();
const readDicts = (d: string) => {
  if (!existsSync(d)) return;
  for (const f of readdirSync(d)) {
    const p = join(d, f);
    if (statSync(p).isDirectory()) readDicts(p);
    else if (f.endsWith(".json")) dicts.set(relative(EN_DIR, p).replace(/\\/g, "/").replace(/\.json$/, ""), JSON.parse(readFileSync(p, "utf8")));
  }
};
readDicts(EN_DIR);

const all = new Map<string, { value: string; dict: string }>();
for (const [name, d] of dicts) {
  for (const [ru, en] of Object.entries(d)) {
    if (!en) continue;
    const prev = all.get(ru);
    if (prev && prev.value !== en) errors.push(`«${ru.slice(0, 40)}» переведено по-разному: ${prev.dict} «${prev.value.slice(0, 30)}» и ${name} «${en.slice(0, 30)}»`);
    else all.set(ru, { value: en, dict: name });
    if (CY.test(en)) errors.push(`${name}: в переводе «${ru.slice(0, 30)}» осталась кириллица`);
    const ph = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort().join(",");
    if (ph(ru) !== ph(en)) errors.push(`${name}: параметры не совпадают в «${ru.slice(0, 40)}» → «${en.slice(0, 40)}»`);
  }
}

// Ключи, которых больше нет в игре: строку переписали или убрали. С --write они удаляются.
const unused: [string, string][] = [];
for (const [name, d] of dicts) for (const ru of Object.keys(d)) if (!need.has(ru)) unused.push([ru, name]);
if (WRITE && unused.length) {
  const byDict = new Map<string, string[]>();
  for (const [ru, d] of unused) byDict.set(d, [...(byDict.get(d) ?? []), ru]);
  for (const [d, keys] of byDict) {
    const p = join(EN_DIR, `${d}.json`);
    const cur = JSON.parse(readFileSync(p, "utf8"));
    for (const k of keys) delete cur[k];
    writeFileSync(p, JSON.stringify(cur, null, 2) + "\n");
  }
  console.log(`Удалено лишних ключей: ${unused.length}`);
} else if (unused.length) {
  errors.push(`в словарях ${unused.length} строк, которых нет в игре (первая: «${unused[0][0].slice(0, 40)}» в ${unused[0][1]}) — удалить: --write`);
}

const missing: [string, string][] = [];
for (const [ru, srcs] of need) if (!all.has(ru)) missing.push([ru, [...srcs][0]]);

if (WRITE) {
  const byDict = new Map<string, string[]>();
  for (const [ru, d] of missing) byDict.set(d, [...(byDict.get(d) ?? []), ru]);
  for (const [d, keys] of byDict) {
    const p = join(EN_DIR, `${d}.json`);
    mkdirSync(dirname(p), { recursive: true });
    const cur = existsSync(p) ? JSON.parse(readFileSync(p, "utf8")) : {};
    for (const k of keys) if (!(k in cur)) cur[k] = "";
    writeFileSync(p, JSON.stringify(cur, null, 2) + "\n");
  }
  console.log(`Заготовки: ${missing.length} ключей в ${byDict.size} словарях`);
}

const shown = errors.slice(0, Number(process.env.I18N_SHOW ?? 60));
for (const e of shown) console.log(`  FAIL ${e}`);
if (errors.length > shown.length) console.log(`  … и ещё ${errors.length - shown.length}`);
if (missing.length) console.log(`  FAIL без перевода: ${missing.length} строк (первая: «${missing[0][0].slice(0, 50)}» из ${missing[0][1]})`);
const bad = errors.length + (missing.length ? 1 : 0);
console.log(bad ? `\nПеревод: ${errors.length} ошибок, ${missing.length} строк без перевода.` : `Перевод: ${need.size} строк, все переведены и обёрнуты.`);
process.exit(bad ? 1 : 0);
