// Старое сохранение грузится в настоящей игре в браузере, а не только в тесте модуля.
//
// scripts/save-test.ts проверяет перенос и чистку на образцах, но не видит, что делает
// с результатом App.tsx: нормализаторы заказов, поле, коллекция. Здесь образец каждой прошлой
// версии кладётся в localStorage, игра открывается, и проверяется, что:
// - игрок попал в свою партию (уровень и монеты из образца, а не новая игра);
// - сохранение переписано в текущей версии, исходник лежит в резервном ключе;
// - неизвестного предмета из образца нет ни на поле, ни в заказах;
// - сохранение из будущей сборки не перезаписано;
// - ошибок страницы нет.
//
//   node scripts/with-server.mjs scripts/qa-save.mjs
import { chromium } from "playwright";
import { readFileSync, readdirSync } from "node:fs";

const GAME_URL = process.env.GAME_URL ?? "http://127.0.0.1:5174/";
const KEY = "emoji_merge_harbor_state_v2";
const dir = new URL("./save-fixtures/", import.meta.url);
const fixtures = readdirSync(dir).filter((f) => /^v\d+-.*\.json$/.test(f)).sort();

const b = await chromium.launch();
const fails = [];
const check = (ok, msg) => {
  console.log(`${ok ? "  ok " : "FAIL "} ${msg}`);
  if (!ok) fails.push(msg);
};

async function openWith(raw) {
  const ctx = await b.newContext({ viewport: { width: 390, height: 760 } });
  const p = await ctx.newPage();
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  await p.addInitScript(
    ([k, v]) => {
      if (!sessionStorage.getItem("qaSeeded")) {
        localStorage.setItem(k, v);
        sessionStorage.setItem("qaSeeded", "1");
      }
    },
    [KEY, raw]
  );
  await p.goto(GAME_URL);
  await p.waitForTimeout(1800);
  return { ctx, p, errors };
}

for (const file of fixtures) {
  const raw = readFileSync(new URL(file, dir), "utf8");
  const src = JSON.parse(raw);
  const version = Number(file.match(/^v(\d+)-/)[1]);
  const { ctx, p, errors } = await openWith(raw);
  const s = await p.evaluate((k) => JSON.parse(localStorage.getItem(k) ?? "null"), KEY);
  const keys = await p.evaluate(() => Object.keys(localStorage));
  // До v4 уровень был в старой шкале: игра переводит его в новую той же функцией, что и пороги мебели.
  const want = version < 4
    ? await p.evaluate(async (L) => (await import("/src/save/saveFormat.ts")).remapLevelV4(L), src.progState.level)
    : src.progState.level;
  check(!!s && s.progState.level === want, `${file}: уровень ${src.progState.level} → ${want} (${s?.progState?.level})`);
  check(!!s && s.progState.coins >= src.progState.coins, `${file}: монеты не пропали (${s?.progState?.coins})`);
  check(typeof s?.saveVersion === "number" && s.saveVersion > version, `${file}: переписано в версии ${s?.saveVersion}`);
  check(keys.includes(`${KEY}_backup_v${version}`), `${file}: исходник в резервном ключе`);
  const json = JSON.stringify(s?.gameState ?? {});
  check(!json.includes("ghost_item"), `${file}: неизвестного предмета нет на поле и в заказах`);
  check((s?.gameState?.orders ?? []).length > 0, `${file}: заказы на месте (${s?.gameState?.orders?.length})`);
  // Вернувшийся игрок попадает в меню с «Продолжить → Уровень N»; уровень в кнопке — из его партии.
  const cont = await p.getByRole("button", { name: /Продолжить/ }).innerText().catch(() => "");
  check(cont.includes(`Уровень ${want}`), `${file}: в меню «Продолжить» с его уровнем (${want})`);
  check(errors.length === 0, `${file}: ошибок страницы нет${errors.length ? " — " + errors[0] : ""}`);
  await ctx.close();
}

// Сохранение из будущей сборки: игра открывается, но его не трогает.
{
  const future = JSON.stringify({ saveVersion: 999, gameState: { grid: [] }, progState: { level: 77, coins: 5, xp: 0 }, marker: "future" });
  const { ctx, p, errors } = await openWith(future);
  await p.waitForTimeout(800);
  const after = await p.evaluate((k) => localStorage.getItem(k), KEY);
  check(after === future, "сохранение из будущей сборки не перезаписано");
  check(errors.length === 0, `будущее сохранение: ошибок страницы нет${errors.length ? " — " + errors[0] : ""}`);
  await ctx.close();
}

await b.close();
console.log(fails.length ? `\n${fails.length} провал(ов)` : "\nСтарые сохранения грузятся в игре");
process.exit(fails.length ? 1 : 0);
