/**
 * Сохранения всех прошлых версий грузятся.
 *
 * В `scripts/save-fixtures/` лежит по образцу на каждую версию формата (`v<версия>-*.json`) —
 * замороженный JSON, каким его писала сборка того времени. Образцы не перегенерировать:
 * их смысл — быть старыми. Подняли SAVE_VERSION — добавь образец новой версии рядом.
 *
 *   npx tsx scripts/save-test.ts   — код 1 при любом провале
 */
import { readdirSync, readFileSync } from "node:fs";
import { ALL_ITEMS } from "../src/types";
import { migrateLegacyGridCell } from "../src/utils/gridUnlockHelpers";
import { migrateSave, readSave, remapLevelV4, sanitizeSave, saveBackupKey, SAVE_KEY, SAVE_VERSION, serializeSave } from "../src/save/saveFormat";
import { HUB_ZONES, UPGRADES } from "../src/progressionData";
import { TABLE_ROWS, tableXpForLevel } from "../src/progressionTable";

let failed = 0;
const check = (ok: boolean, what: string) => {
  if (!ok) failed++;
  console.log(`${ok ? "PASS" : "FAIL"} ${what}`);
};

const dir = new URL("./save-fixtures/", import.meta.url);
const fixtures = readdirSync(dir).filter((f) => /^v\d+-.*\.json$/.test(f)).sort();
check(fixtures.length > 0, "есть образцы сохранений");
for (let v = 0; v <= SAVE_VERSION; v++) {
  // Образец нужен на каждую версию, кроме текущей, если её формат ещё не отличается от прошлой.
  if (v < SAVE_VERSION) check(fixtures.some((f) => f.startsWith(`v${v}-`)), `есть образец версии ${v}`);
}

for (const file of fixtures) {
  const raw = readFileSync(new URL(file, dir), "utf8");
  const parsed = JSON.parse(raw);
  const res = migrateSave(parsed);
  check(res.ok, `${file}: переносится`);
  if (!res.ok) continue;
  check(res.save.saveVersion === SAVE_VERSION, `${file}: версия после переноса ${SAVE_VERSION}`);
  const { save } = sanitizeSave(res.save);
  const grid = save.gameState.grid as unknown[];
  check(Array.isArray(grid) && grid.length === 9 * 12, `${file}: поле 9×12 на месте`);
  const cells = grid.map((c) => migrateLegacyGridCell(c));
  const unknown = cells.filter((c) => (c.item && !(c.item in ALL_ITEMS)) || (c.boxItem && !(c.boxItem in ALL_ITEMS)));
  check(unknown.length === 0, `${file}: на поле нет неизвестных предметов`);
  const orders = save.gameState.orders as Array<{ requirements?: Array<{ itemId: string }>; requiredItemId?: string }>;
  const badOrder = orders.find((o) => (o.requirements?.map((r) => r.itemId) ?? [o.requiredItemId]).some((id) => !id || !(id in ALL_ITEMS)));
  check(!badOrder, `${file}: в заказах нет неизвестных предметов`);
  const coll = Object.keys((save.progState.collectedItems as object) ?? {});
  check(coll.every((id) => id in ALL_ITEMS), `${file}: в коллекции нет неизвестных предметов`);
  // До v4 уровни были в старой шкале: переносится в новую той же функцией, что и пороги мебели.
  const wantLevel = (parsed.saveVersion ?? 0) < 4 ? remapLevelV4(parsed.progState.level) : parsed.progState.level;
  check(save.progState.level === wantLevel && save.progState.coins === parsed.progState.coins, `${file}: уровень ${save.progState.level} (ждём ${wantLevel}) и монеты сохранились`);
  // Всё, что игрок уже купил и открыл, по новому уровню и сейчас доступно.
  const lvl = save.progState.level as number;
  const bought = (save.progState.purchasedUpgrades as string[]) ?? [];
  const lockedBought = UPGRADES.filter((u) => bought.includes(u.id) && u.requiredLevel > lvl);
  check(lockedBought.length === 0, `${file}: купленное не выше нового уровня (${lockedBought.map((u) => u.id).join(", ") || "ок"})`);
  const zones = (save.progState.unlockedZones as string[]) ?? [];
  const lockedZones = HUB_ZONES.filter((z) => zones.includes(z.id) && z.unlockLevel > lvl);
  check(lockedZones.length === 0, `${file}: открытые комнаты не выше нового уровня (${lockedZones.map((z) => z.id).join(", ") || "ок"})`);
  check(typeof save.progState.xp !== "number" || (save.progState.xp as number) < tableXpForLevel(lvl), `${file}: опыт меньше порога нового уровня`);
}

// Образец v0 нарочно содержит предмет, которого нет в игре: чистка обязана его найти.
{
  const v0 = JSON.parse(readFileSync(new URL("v0-midgame.json", dir), "utf8"));
  const res = migrateSave(v0);
  if (res.ok) {
    const { report } = sanitizeSave(res.save);
    check(report.removedCells === 1 && report.removedOrderItems === 1 && report.removedCollection === 1, "чистка нашла неизвестный предмет на поле, в заказе и в коллекции");
  }
}

// v1 → v2: генераторы получают уровень 1, потраченные заряды не возвращаются.
{
  const v1 = JSON.parse(readFileSync(new URL("v1-generator-charges.json", dir), "utf8"));
  const res = migrateSave(v1);
  if (res.ok) {
    const gens = (res.save.gameState.grid as Record<string, unknown>[]).filter((c) => c.cellType === "generator");
    check(gens.length > 0 && gens.every((c) => c.genLevel === 1), "v1: у генераторов после переноса записан уровень 1");
    const cells = gens.map((c) => migrateLegacyGridCell(c));
    check(cells.every((c) => c.genLevel === 1 && c.charges === 4), "v1: загрузка клетки сохраняет уровень и потраченные заряды");
  }
  // Купленный уровень переживает загрузку клетки.
  const lvl5 = migrateLegacyGridCell({ cellType: "generator", item: "gen_hall", genLevel: 5, charges: 2, chargesAt: 1 });
  check(lvl5.genLevel === 5, `купленный уровень генератора не теряется при загрузке (${lvl5.genLevel})`);
}

// v2 → v3: появляется пустой склад на 2 слота, улучшенный генератор остаётся улучшенным.
{
  const v2 = JSON.parse(readFileSync(new URL("v2-generator-level.json", dir), "utf8"));
  const res = migrateSave(v2);
  if (res.ok) {
    const gs = res.save.gameState;
    check(Array.isArray(gs.storage) && (gs.storage as unknown[]).length === 0 && gs.storageSlots === 2, "v2: после переноса склад пуст, слотов 2");
    const gen = (gs.grid as Record<string, unknown>[]).find((c) => c.cellType === "generator");
    check(migrateLegacyGridCell(gen).genLevel === 3, "v2: купленный уровень генератора пережил перенос");
  }
  // Предмет, которого больше нет в игре, уходит и со склада.
  const { save, report } = sanitizeSave({ saveVersion: SAVE_VERSION, gameState: { storage: ["hl2", "no_such_item"], storageSlots: 4 }, progState: {} });
  check(report.removedStorage === 1 && (save.gameState.storage as string[]).join() === "hl2", "чистка убирает неизвестный предмет со склада");
}

// v3 → v4: уровень в новой шкале (4 на комнату), опыт — та же доля пути до следующего уровня.
{
  const v3 = JSON.parse(readFileSync(new URL("v3-storage.json", dir), "utf8"));
  const res = migrateSave(v3);
  if (res.ok) {
    const ps = res.save.progState;
    check(ps.level === 7, `v3: 12-й уровень (середина кухни) стал 7-м (${ps.level})`);
    const half = Math.floor(0.5 * tableXpForLevel(7));
    check(ps.xp === half, `v3: половина пути до уровня осталась половиной (${ps.xp} из ${tableXpForLevel(7)})`);
    check((res.save.gameState.storage as string[]).join() === "hl3,kt2" && res.save.gameState.storageSlots === 4, "v3: склад пережил перенос");
  }
  // Начало каждой комнаты в старой шкале — первый уровень той же комнаты в новой; шкала не убывает.
  // Комната открывается на уровень раньше (последний уровень прошлой, 06.12.2026), поэтому сверка —
  // с уровнями строки таблицы, а перенос не должен уводить игрока ни в прошлую, ни в следующую комнату.
  const oldStarts = [1, 8, 18, 26, 34, 42, 50, 58, 66];
  check(
    oldStarts.every((L, i) => remapLevelV4(L) === TABLE_ROWS[i]!.levelFrom && remapLevelV4(L) >= HUB_ZONES[i]!.unlockLevel),
    "v3: начала комнат переходят в начала тех же комнат",
  );
  let mono = true;
  for (let L = 2; L <= 120; L++) if (remapLevelV4(L) < remapLevelV4(L - 1)) mono = false;
  check(mono && remapLevelV4(120) <= 100, "v3: перевод уровней не убывает и не выходит за 100");
}

// Сохранение из будущей сборки не трогаем.
check(!migrateSave({ saveVersion: SAVE_VERSION + 1, gameState: {}, progState: {} }).ok, "сохранение более новой версии не переносится");
check(!migrateSave({ gameState: null, progState: {} }).ok, "битое сохранение отвергается");

// readSave на хранилище в памяти: перенос кладёт резервную копию, текущая версия — нет.
{
  const mem = new Map<string, string>();
  const storage = { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v) };
  const v0raw = readFileSync(new URL("v0-midgame.json", dir), "utf8");
  mem.set(SAVE_KEY, v0raw);
  const r = readSave(storage);
  check(r.status === "loaded" && r.migratedFrom === 0, "readSave переносит v0");
  check(mem.get(saveBackupKey(0)) === v0raw, "перед переносом исходник лёг в резервный ключ");
  const v = JSON.parse(v0raw);
  mem.clear();
  mem.set(SAVE_KEY, serializeSave(v.gameState, v.progState, v.ordersCompleted));
  const r2 = readSave(storage);
  check(r2.status === "loaded" && r2.migratedFrom === null && mem.size === 1, "текущая версия грузится без переноса и без копии");
  mem.set(SAVE_KEY, JSON.stringify({ saveVersion: 99, gameState: {}, progState: {} }));
  check(readSave(storage).status === "from_future", "readSave сообщает о сохранении из будущей сборки");
}

console.log(failed ? `\n${failed} провал(ов)` : "\nВсе сохранения грузятся");
process.exit(failed ? 1 : 0);
