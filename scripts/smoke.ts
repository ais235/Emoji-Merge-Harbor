/**
 * Быстрая проверка игровой логики без UI: `npx tsx scripts/smoke.ts`.
 * Покрывает то, что легко ломается молча: покрытие поля зонами, эффекты апгрейдов,
 * достижимость этапов реконструкции и генерацию заказов на старте.
 */
import { LEVELS_PER_ZONE } from "../src/progressionTable";
import assert from "node:assert/strict";
import { normalizeOneOrder } from "../src/orders";
import { findMergePair } from "../src/tutorial";
import { syncUnlockedGeneratorsForLevel } from "../src/utils/generatorProgression";
import { readFileSync } from "node:fs";

import { FIELD_ZONES } from "../src/utils/fieldZones";
import { buildInitialGrid } from "../src/utils/buildInitialGrid";
import { handleMergeFieldProgress, handleOrderFieldProgress } from "../src/utils/mergeFieldProgress";
import { ProgressionManager } from "../src/progressionManager";
import { HUB_ZONES, LEVELS, UPGRADES, cafeRestoration } from "../src/progressionData";
import { STORY_BEATS } from "../src/story/storyData";
import { ROOM_VISUALS } from "../src/story/roomData";
import { RECONSTRUCTION_STAGES } from "../src/reconstruction";
import {
  ALL_ITEMS,
  ITEM_CHAINS,
  itemIsGenerator,
  itemIsMergeable,
  progressZoneId,
  type ProgressionState,
} from "../src/types";
import { ZONE_TO_GENERATOR_ID, starterChainItemId } from "../src/roomMergeCatalog";
import { checkCollectionRewards, chainCompleteReward } from "../src/collection";
import {
  GENERATOR_MAX_LEVEL,
  checkGeneratorUpgrade,
  generatorLevelStats,
  generatorUpgradeCost,
  maxGeneratorLevelForChain,
  minOrderTierForGeneratorLevel,
  rollGeneratorTier,
  upgradedGeneratorCell,
} from "../src/generators";
import { sessionOrderCandidatePool } from "../src/orders";
import { movedGridCell } from "../src/utils/gridCells";
import {
  ORDER_MIN_TIER,
  chainOrderWindow,
  orderTierGap,
  storyZoneProgress,
} from "../src/orderCeiling";
import { roomFurnitureProgress } from "../src/progressionData";
import {
  STORAGE_FROM_LEVEL,
  STORAGE_MAX_SLOTS,
  STORAGE_START_SLOTS,
  checkBuyStorageSlot,
  sellCell,
  sellPrice,
  storageOf,
  storageSlotCost,
  storeCell,
  takeFromStorage,
} from "../src/storage";
import { itemGridCell } from "../src/utils/gridCells";
import {
  BOX_BONUS_LOOT_COINS,
  GENERATOR_CHARGE_REGEN_MS,
  GENERATOR_MAX_CHARGES,
} from "../src/gameBalance";
import {
  formatChargeWait,
  generatorCharges,
  spendGeneratorCharge,
} from "../src/utils/generatorCharges";
import { generatorGridCell } from "../src/utils/gridCells";

const W = 9;
const H = 12;
let checks = 0;
const ok = (name: string, fn: () => void) => {
  fn();
  checks += 1;
  console.log(`  ok  ${name}`);
};

ok("каждая клетка поля 9x12 принадлежит какой-то зоне открытия", () => {
  const cc = Math.floor(W / 2);
  const cr = Math.floor(H / 2);
  for (let i = 0; i < W * H; i++) {
    const d = Math.abs((i % W) - cc) + Math.abs(Math.floor(i / W) - cr);
    const zone = FIELD_ZONES.find((z) => d >= z.distMin && d <= z.distMax);
    assert.ok(zone, `клетка ${i} (манхэттен ${d}) не покрыта ни одной зоной`);
  }
});

ok("стартовое поле: очереди открытия покрывают все запечатанные клетки", () => {
  const { grid, fieldProgress } = buildInitialGrid(W, H, "hall");
  const sealed = grid.filter((c) => c.cellType === "box" || c.cellType === "hint_box").length;
  const queued =
    fieldProgress.unlockQueues.zone_1.length +
    fieldProgress.unlockQueues.zone_2.length +
    fieldProgress.unlockQueues.zone_3.length;
  assert.equal(queued, sealed);
});

ok("зона 1 полностью открывается слияниями", () => {
  let { grid, fieldProgress } = buildInitialGrid(W, H, "hall");
  for (let i = 0; i < 400; i++) {
    const r = handleMergeFieldProgress(grid, fieldProgress, 2, W, H);
    grid = r.grid;
    fieldProgress = r.fieldProgress;
  }
  assert.equal(fieldProgress.unlockQueues.zone_1.every((i) => grid[i].cellType !== "box"), true);
});

ok("зоны 2 и 3 полностью открываются заказами", () => {
  let { grid, fieldProgress } = buildInitialGrid(W, H, "hall");
  for (let i = 0; i < 400; i++) {
    const r = handleOrderFieldProgress(grid, fieldProgress, W, H);
    grid = r.grid;
    fieldProgress = r.fieldProgress;
  }
  const stillSealed = grid.filter((c) => c.cellType === "box" || c.cellType === "hint_box");
  // остаются только клетки зоны 1 (она открывается слияниями)
  const cc = Math.floor(W / 2);
  const cr = Math.floor(H / 2);
  for (let i = 0; i < grid.length; i++) {
    const c = grid[i];
    if (c.cellType !== "box" && c.cellType !== "hint_box") continue;
    const d = Math.abs((i % W) - cc) + Math.abs(Math.floor(i / W) - cr);
    assert.ok(d <= 4, `клетка ${i} на дистанции ${d} не открылась заказами`);
  }
  assert.ok(stillSealed.length > 0);
});

ok("апгрейд box_loot_chance = 1 даёт бонусные монеты при открытии ящика", () => {
  let { grid, fieldProgress } = buildInitialGrid(W, H, "hall");
  let total = 0;
  for (let i = 0; i < 20; i++) {
    const r = handleMergeFieldProgress(grid, fieldProgress, 2, W, H, 1);
    grid = r.grid;
    fieldProgress = r.fieldProgress;
    total += r.bonusLootCoins;
  }
  assert.ok(total >= BOX_BONUS_LOOT_COINS, `ожидались бонусные монеты, получено ${total}`);
});

ok("у каждого не-визуального апгрейда есть тип с реализованным эффектом", () => {
  const implemented = new Set(["energy_max", "income_bonus", "bonus_chance", "box_loot_chance", "free_spawn_chance"]);
  for (const u of UPGRADES) {
    if (u.effectType === "visual") continue;
    assert.ok(implemented.has(u.effectType), `${u.id}: эффект ${u.effectType} не реализован`);
    assert.ok(u.effectValue > 0, `${u.id}: нулевой effectValue`);
  }
});

ok("getActiveBonuses суммирует купленные апгрейды", () => {
  const income = UPGRADES.filter((u) => u.effectType === "income_bonus");
  assert.ok(income.length > 0, "в каталоге нет ни одного income_bonus");
  const prog = { purchasedUpgrades: income.map((u) => u.id) } as ProgressionState;
  const b = new ProgressionManager(prog).getActiveBonuses();
  const expected = income.reduce((s, u) => s + u.effectValue, 0);
  assert.ok(Math.abs(b.income_bonus - expected) < 1e-9);
});

ok("addXp не мутирует unlockedZones исходного состояния", () => {
  const zones = ["hall"];
  const prog = { level: 4, xp: 0, unlockedZones: zones } as ProgressionState;
  new ProgressionManager(prog).addXp(10_000);
  assert.deepEqual(zones, ["hall"], "исходный массив зон был изменён на месте");
});

ok("предметы этапов реконструкции достижимы: у их цепочек есть генератор", () => {
  const spawnable = new Set(
    Object.values(ZONE_TO_GENERATOR_ID)
      .map((id) => ALL_ITEMS[id])
      .filter((d) => d && itemIsGenerator(d))
      .map((d) => (d as { spawnsChainId: string }).spawnsChainId)
  );
  for (const stage of RECONSTRUCTION_STAGES) {
    if (stage.requirement.type !== "items") continue;
    for (const need of stage.requirement.needs) {
      const def = ALL_ITEMS[need.itemId];
      assert.ok(def && itemIsMergeable(def), `${need.itemId} нет в ALL_ITEMS`);
      assert.ok(
        spawnable.has((def as { chain: string }).chain),
        `${stage.id}: цепочка ${(def as { chain: string }).chain} не производится ни одним генератором`
      );
    }
  }
});

ok("у каждой цепочки уровни идут подряд с 1 (иначе слияние упрётся в дыру)", () => {
  for (const chain of Object.values(ITEM_CHAINS)) {
    const levels = chain.items.filter(itemIsMergeable).map((i) => i.level).sort((a, b) => a - b);
    if (levels.length === 0) continue;
    levels.forEach((lv, i) => {
      assert.equal(lv, i + 1, `цепочка ${chain.id}: уровень ${lv} на позиции ${i}`);
    });
  }
});

const W7 = (genLevel: number, seenTier: number, zoneProgress: number, roll?: number) =>
  chainOrderWindow({ genLevel, chainLength: 7, seenTier, zoneProgress, roll });

ok("окно заказа по цепочке шире одной ступени, пока потолок не упёрся в предпоследнюю", () => {
  for (let L = 1; L <= maxGeneratorLevelForChain(7); L++) {
    for (let z = 1; z <= 25; z += 0.5) {
      const w = W7(L, 99, z);
      if (w.min < 6) assert.ok(w.max > w.min, `ген. ${L}, точка ${z}: окно ${w.min}..${w.max} схлопнулось в одну ступень`);
      assert.ok(w.max <= 6, `ген. ${L}: заказ просит последнюю, 7-ю ступень — она для коллекции`);
    }
  }
});

ok("ни один заказ не просит предмет, который генератор выдаёт прямым тапом", () => {
  // Слепая зона, за которую заплачено 4 декабря 2026: минимум окна был единицей, и первые
  // четыре уровня merge-игры проходились без слияний — 399 тапов, 0 слияний за три минуты.
  // Окно считается из нескольких величин, и опустить минимум мог любой из зажимов.
  for (let L = 1; L <= GENERATOR_MAX_LEVEL; L++) {
    for (let seen = 1; seen <= 12; seen++) {
      for (const z of [1, 2.5, 10, 25]) {
        for (const roll of [undefined, 0, 0.999]) {
          const w = chainOrderWindow({ genLevel: L, chainLength: 12, seenTier: seen, zoneProgress: z, roll });
          assert.ok(w.min >= ORDER_MIN_TIER, `ген. ${L}, видел ${seen}: окно ${w.min}..${w.max} просит первую ступень`);
          assert.ok(w.min > Math.ceil(generatorLevelStats(L).avgTier), `ген. ${L}: нижняя ступень ${w.min} выдаётся тапом`);
          assert.ok(w.max >= w.min, `ген. ${L}, видел ${seen}: окно ${w.min}..${w.max} вывернуто`);
        }
      }
    }
  }
});

ok("новому игроку первый заказ требует слияния, а после него карточек становится больше", () => {
  // Новый игрок: генератор 1-го уровня, мебели нет, собрана только первая ступень.
  const start = W7(1, 1, storyZoneProgress([]));
  assert.deepEqual([start.min, start.max], [2, 2], "первый заказ обязан просить вторую ступень, и только её");
  const after = W7(1, 2, storyZoneProgress([]));
  assert.deepEqual([after.min, after.max], [2, 3], "после первого слияния окно — 2..3, как было");
});

ok("потолок растёт по мебели: пустое кафе — 1, обставленный зал — 2; в конце истории 4,5 ступени разрыва", () => {
  assert.equal(storyZoneProgress([]), 1);
  const hallIds = UPGRADES.filter((u) => u.zone === progressZoneId("hall")).map((u) => u.id);
  const hall = roomFurnitureProgress("hall", hallIds);
  assert.ok(hall.total > 0 && hall.bought === hall.total, "мебель зала берётся из её же списка улучшений");
  assert.equal(storyZoneProgress(hallIds), 2);
  assert.equal(orderTierGap(1), 2);
  assert.equal(orderTierGap(25), 4.5);
  // Финал таблицы прогрессии: выдача 7 + разрыв 4,5 = 11,5, но заказ не просит выше 11-й из 12.
  const fin = chainOrderWindow({ genLevel: 13, chainLength: 12, seenTier: 12, zoneProgress: 25, roll: 0 });
  assert.equal(fin.ceiling, 11.5);
  assert.equal(fin.max, 11);
  let prev = 0;
  for (let z = 1; z <= 25; z += 0.25) {
    const c = W7(1, 99, z).ceiling;
    assert.ok(c >= prev, `точка ${z}: потолок упал ${prev} → ${c}`);
    prev = c;
  }
});

ok("новая верхняя ступень входит постепенно: доля заказов с ней равна дробной части потолка", () => {
  const z = 1.5; // зал обставлен наполовину: разрыв 2,36, потолок 3,36 у генератора 1-го уровня
  const w0 = W7(1, 99, z);
  const frac = w0.ceiling - Math.floor(w0.ceiling);
  assert.ok(frac > 0.3 && frac < 0.5, `ожидалась дробная часть около 0,4, а не ${frac}`);
  let top = 0;
  const N = 1000;
  for (let i = 0; i < N; i++) if (W7(1, 99, z, (i + 0.5) / N).max === Math.floor(w0.ceiling) + 1) top++;
  assert.ok(Math.abs(top / N - frac) < 0.01, `верхнюю ступень просят ${top / N}, ожидалось ${frac}`);
  // Без броска (подсчёт слотов) неполная ступень входит в пул.
  assert.equal(w0.max, Math.floor(w0.ceiling) + 1);
});

ok("потолок у каждой цепочки свой: собранная 6-я ступень чая не поднимает заказы новой цепочки", () => {
  // Слепая зона старого окна: «видел» был один на всю игру. Слил чай до 6-й — и цепочка,
  // чей генератор только что пришёл, сразу просила 5-ю и 6-ю.
  const { grid } = buildInitialGrid(9, 12, "hall");
  const free = grid.findIndex((c) => c.cellType === "empty");
  assert.ok(free >= 0, "нет пустой клетки под второй генератор");
  grid[free] = generatorGridCell(ZONE_TO_GENERATOR_ID.kitchen);
  const kitchenChain = (ALL_ITEMS[ZONE_TO_GENERATOR_ID.kitchen] as { spawnsChainId: string }).spawnsChainId;
  const tea = ITEM_CHAINS.hall_tea!.items.filter(itemIsMergeable);
  const collectedItems = Object.fromEntries(tea.slice(0, 6).map((i) => [i.id, true]));
  const allHall = UPGRADES.filter((u) => u.zone === progressZoneId("hall") || u.zone === progressZoneId("kitchen")).map((u) => u.id);
  const pool = sessionOrderCandidatePool({ level: 20, purchasedUpgrades: allHall, collectedItems }, grid, "hall").ids;
  const lv = (id: string) => (ALL_ITEMS[id] as { level: number }).level;
  const ch = (id: string) => (ALL_ITEMS[id] as { chain: string }).chain;
  const kitchenTop = Math.max(...pool.filter((id) => ch(id) === kitchenChain).map(lv));
  const teaTop = Math.max(...pool.filter((id) => ch(id) === "hall_tea").map(lv));
  assert.equal(kitchenTop, 2, `новая цепочка просит до ${kitchenTop}-й ступени, хотя в ней собрана только первая`);
  assert.ok(teaTop >= 4, `чай с собранной 6-й просит только до ${teaTop}-й`);
});

ok("уровни открытия комнат совпадают в HUB_ZONES и в прогрессии", () => {
  for (const z of HUB_ZONES) {
    const cfg = LEVELS.find((l) => l.unlocks.includes(progressZoneId(z.id)));
    assert.ok(cfg, `${z.id}: нет записи в UNLOCKS_BY_LEVEL`);
    assert.equal(cfg.level, z.unlockLevel, `${z.id}: HUB_ZONES ${z.unlockLevel} ≠ LEVELS ${cfg.level}`);
  }
});

ok("мебель нельзя купить раньше, чем откроется её комната", () => {
  for (const z of HUB_ZONES) {
    const pid = progressZoneId(z.id);
    for (const u of UPGRADES) {
      if (u.effectType !== "visual" || u.zone !== pid) continue;
      assert.ok(
        u.requiredLevel >= z.unlockLevel,
        `${u.id}: требует ур. ${u.requiredLevel}, а комната открывается на ${z.unlockLevel}`
      );
    }
  }
});

ok("кривая уровней покрывает все открытия комнат", () => {
  const maxUnlock = Math.max(...HUB_ZONES.map((z) => z.unlockLevel));
  assert.ok(LEVELS.length >= maxUnlock, `LEVELS до ${LEVELS.length}, а сад открывается на ${maxUnlock}`);
});

ok("каждая цепочка коллекции достижима: у неё есть генератор", () => {
  const spawnable = new Set(
    Object.values(ZONE_TO_GENERATOR_ID)
      .map((id) => ALL_ITEMS[id])
      .filter((d) => d && itemIsGenerator(d))
      .map((d) => (d as { spawnsChainId: string }).spawnsChainId)
  );
  for (const ch of Object.values(ITEM_CHAINS)) {
    if (ch.items.filter(itemIsMergeable).length === 0) continue;
    assert.ok(spawnable.has(ch.id), `цепочка ${ch.id} есть в коллекции, но её никто не спавнит`);
  }
});

ok("финал достижим: вся мебель покупается не позже последнего уровня", () => {
  const visual = UPGRADES.filter((u) => u.effectType === "visual");
  for (const u of visual) {
    assert.ok(u.requiredLevel <= LEVELS.length, `${u.id} требует ур. ${u.requiredLevel}, а уровней ${LEVELS.length}`);
  }
  // Каждый слой комнаты продаётся — иначе прогресс ремонта упрётся ниже 100%.
  const sold = new Set(visual.map((u) => u.id));
  for (const r of ROOM_VISUALS) {
    for (const l of r.layers) assert.ok(sold.has(l.upgradeId), `в ${r.zoneId} слой ${l.upgradeId} нигде не продаётся`);
  }
  assert.equal(cafeRestoration(visual.map((u) => u.id)), 1, "купив всё, ремонт не доходит до 100%");
});

ok("сюжет: условия достижимы, ссылки целы, продолжения не висят", () => {
  const ids = new Set(STORY_BEATS.map((b) => b.id));
  const zones = new Set<string>(HUB_ZONES.map((z) => z.id));
  const upgradeIds = new Set(UPGRADES.map((u) => u.id).concat("chair"));
  const referenced = new Set<string>();
  for (const b of STORY_BEATS) {
    const c = b.condition;
    if (c.type === "level") assert.ok(c.value <= LEVELS.length, `${b.id}: уровень ${c.value} недостижим`);
    if (c.type === "zone_unlocked" || c.type === "room_complete") assert.ok(zones.has(c.zone), `${b.id}: нет зоны ${c.zone}`);
    if (c.type === "upgrade_bought") assert.ok(upgradeIds.has(c.upgradeId), `${b.id}: нет апгрейда ${c.upgradeId}`);
    for (const ch of b.choices) {
      if (ch.nextBeatId) {
        assert.ok(ids.has(ch.nextBeatId), `${b.id}: ссылка на несуществующий ${ch.nextBeatId}`);
        referenced.add(ch.nextBeatId);
      }
    }
  }
  for (const b of STORY_BEATS) {
    if (b.chainOnly) assert.ok(referenced.has(b.id), `${b.id} только продолжение, но на него никто не ссылается`);
  }
});

ok("сюжет тянется на всю игру: в последней трети уровней есть сцены", () => {
  const unlockAt = new Map<string, number>(HUB_ZONES.map((z) => [z.id, z.unlockLevel]));
  const beatLevel = (b: (typeof STORY_BEATS)[number]): number => {
    const c = b.condition;
    if (c.type === "level") return c.value;
    if (c.type === "zone_unlocked" || c.type === "room_complete") return unlockAt.get(c.zone) ?? 0;
    return 0;
  };
  const last = Math.max(...STORY_BEATS.map(beatLevel));
  // Уровней в кривой — на все 25 зон таблицы (100), а комнат пока 9: сюжет мерим по уровням,
  // до которых сейчас есть контент, — до конца последней комнаты.
  const contentLevels = Math.max(...HUB_ZONES.map((z) => z.unlockLevel)) + LEVELS_PER_ZONE - 1;
  assert.ok(contentLevels <= LEVELS.length, `контента до ур. ${contentLevels}, а кривая уровней — до ${LEVELS.length}`);
  assert.ok(last >= contentLevels * 0.66, `последняя сцена на ур. ${last} из ${contentLevels} с контентом`);
  // Каждой комнате, кроме стартовой, — своя сцена открытия.
  for (const z of HUB_ZONES) {
    if (z.unlockLevel <= 1) continue;
    assert.ok(
      STORY_BEATS.some((b) => b.condition.type === "zone_unlocked" && b.condition.zone === z.id),
      `у комнаты ${z.id} нет сцены открытия`
    );
  }
});

// Выключенный звук выключает все звуки. У `select()` проверки `soundMuted` не было, и
// щелчок выбора играл при выключенном звуке: его зовут из App напрямую, минуя `playSfx`,
// где такая проверка есть. Инвариант сторожим по исходнику, а не по одному звуку:
// иначе следующий добавленный звук потеряет проверку так же молча.
ok("каждый звук в sounds.ts начинается с проверки soundMuted", () => {
  const src = readFileSync(new URL("../src/utils/sounds.ts", import.meta.url), "utf8");
  const lines = src.split(String.fromCharCode(10)).map((l) => l.trimEnd());
  const names: string[] = [];
  const head = "(): void {";
  // Ровно два пробела отступа — это метод объекта `sounds`; у функций модуля отступа нет.
  lines.forEach((line, idx) => {
    if (!line.startsWith("  ") || line.startsWith("   ") || !line.endsWith(head)) return;
    const name = line.trim().slice(0, -head.length);
    names.push(name);
    assert.equal(
      (lines[idx + 1] ?? "").trim(),
      "if (soundMuted) return;",
      `sounds.${name}() играет без проверки soundMuted`
    );
  });
  assert.ok(names.length >= 5, `нашлось всего ${names.length} звуков — проверка отстала от файла`);
});

// --- Заряды генератора -------------------------------------------------------
// Заряды считаются лениво от метки времени, без таймера, поэтому арифметика
// здесь — единственное, что отделяет «генератор отдыхает» от «генератор сломан».

ok("старое сохранение без зарядов читается как полный генератор", () => {
  const cell = generatorGridCell(ZONE_TO_GENERATOR_ID.hall);
  delete (cell as { charges?: number }).charges;
  delete (cell as { chargesAt?: number }).chargesAt;
  const st = generatorCharges(cell, 1_000_000);
  assert.equal(st.charges, GENERATOR_MAX_CHARGES, "обновление встретило бы игрока пустыми генераторами");
  assert.equal(st.nextInMs, 0);
});

ok("трата снимает по одному заряду и доходит до нуля", () => {
  const t0 = 1_000_000;
  let cell = generatorGridCell(ZONE_TO_GENERATOR_ID.hall);
  for (let i = 0; i < GENERATOR_MAX_CHARGES; i += 1) {
    assert.equal(generatorCharges(cell, t0).charges, GENERATOR_MAX_CHARGES - i, `тап ${i + 1}`);
    cell = spendGeneratorCharge(cell, t0);
  }
  assert.equal(generatorCharges(cell, t0).charges, 0, "после всех тапов должен быть ноль");
  const same = spendGeneratorCharge(cell, t0);
  assert.equal(generatorCharges(same, t0).charges, 0, "пустой генератор не уходит в минус");
});

ok("заряды набегают со временем и упираются в потолок", () => {
  const t0 = 1_000_000;
  let cell = generatorGridCell(ZONE_TO_GENERATOR_ID.kitchen);
  for (let i = 0; i < GENERATOR_MAX_CHARGES; i += 1) cell = spendGeneratorCharge(cell, t0);
  assert.equal(generatorCharges(cell, t0 + GENERATOR_CHARGE_REGEN_MS - 1).charges, 0);
  assert.equal(generatorCharges(cell, t0 + GENERATOR_CHARGE_REGEN_MS).charges, 1);
  assert.equal(generatorCharges(cell, t0 + 3 * GENERATOR_CHARGE_REGEN_MS).charges, 3);
  const far = generatorCharges(cell, t0 + 10_000 * GENERATOR_CHARGE_REGEN_MS);
  assert.equal(far.charges, GENERATOR_MAX_CHARGES, "выше потолка заряды не копятся");
  assert.equal(far.nextInMs, 0, "у полного генератора нет ожидания");
});

// Если бы трата сдвигала точку отсчёта на `now`, недотикавший остаток сгорал бы
// при каждом тапе, и генератор восстанавливался бы тем медленнее, чем чаще по
// нему жмут. Проверяем именно это: частые тапы не крадут время.
ok("частые тапы не сбрасывают недотикавший заряд", () => {
  const t0 = 1_000_000;
  let cell = generatorGridCell(ZONE_TO_GENERATOR_ID.bedroom);
  for (let i = 0; i < GENERATOR_MAX_CHARGES; i += 1) cell = spendGeneratorCharge(cell, t0);

  // Полтора интервала спустя: набежал один заряд, половина второго — в запасе.
  const t1 = t0 + Math.round(1.5 * GENERATOR_CHARGE_REGEN_MS);
  assert.equal(generatorCharges(cell, t1).charges, 1);
  cell = spendGeneratorCharge(cell, t1);
  assert.equal(generatorCharges(cell, t1).charges, 0);

  // Ещё половина интервала — и второй заряд обязан прийти, а не начаться заново.
  const t2 = t0 + 2 * GENERATOR_CHARGE_REGEN_MS;
  assert.equal(
    generatorCharges(cell, t2).charges,
    1,
    "трата сожгла недотикавший остаток — генератор восстанавливается медленнее при частых тапах"
  );
});

ok("паутина «неизвестный предмет» раскрывается, когда генератор её цепочки уже на поле", () => {
  const { grid } = buildInitialGrid(9, 12, "hall");
  const free = grid.map((c, i) => (c.cellType === "empty" ? i : -1)).filter((i) => i >= 0);
  const kitchenGen = ZONE_TO_GENERATOR_ID.kitchen!;
  const kitchenChain = ITEM_CHAINS[(ALL_ITEMS[kitchenGen] as { spawnsChainId: string }).spawnsChainId]!;
  // Ящик кухни открылся, пока генератора кухни не было: паутина-заглушка с уровнем 2 цепочки кухни.
  grid[free[0]!] = {
    ...grid[free[0]!]!, cellType: "cobweb", item: "cobweb_unknown", itemLevel: 1, chainId: "meta_cobweb",
    boxItem: null, boxItemLevel: 2, boxChainId: kitchenChain.id, boxIsGenerator: false, boxGeneratorId: null,
  };
  // Генератор кухни приходит по уровню (а не из ящика) — уровень 8.
  const r = syncUnlockedGeneratorsForLevel(grid, 9, 12, 8);
  assert.equal(r.added.some((a) => a.id === kitchenGen), true, "генератор кухни не поставлен");
  assert.equal(r.revealed, 1, "паутина осталась неизвестной");
  assert.equal(r.grid[free[0]!]!.item, kitchenChain.items.find((i) => "level" in i && i.level === 2)!.id);
  // Уже застрявшая паутина в старом сохранении: генератор стоит, а заглушка висит — тоже раскрывается.
  const stuck = r.grid.map((c, i) => (i === free[0] ? grid[free[0]!]! : c));
  assert.equal(syncUnlockedGeneratorsForLevel(stuck, 9, 12, 8).revealed, 1);
});

ok("рука обучения не предлагает слить предметы в пузырях", () => {
  // Пойманный зависон qa:onboarding: на поле hl1 и два hl2 в пузырях, рука тянула пузырь на пузырь.
  const { grid } = buildInitialGrid(9, 12, "hall");
  const free = grid.map((c, i) => (c.cellType === "empty" ? i : -1)).filter((i) => i >= 0);
  const put = (i: number, item: string, level: number, bubbled?: boolean) =>
    (grid[i] = { ...grid[i]!, cellType: "item", item, itemLevel: level, chainId: "hall_tea", bubbled });
  put(free[0]!, "hl2", 2, true);
  put(free[1]!, "hl2", 2, true);
  put(free[2]!, "hl1", 1);
  assert.equal(findMergePair(grid), null, "показана пара из пузырей");
  put(free[3]!, "hl1", 1);
  assert.deepEqual(findMergePair(grid), [free[2], free[3]]);
});

ok("заказ на две штуки после загрузки просит две, а не одну", () => {
  const o = normalizeOneOrder({ id: "o1", requirements: [{ itemId: "hl3", count: 2 }, { itemId: "hl2", count: 1 }], rewardCoins: 90, rewardXp: 20 });
  assert.ok(o, "заказ не разобрался");
  assert.deepEqual(o!.requirements.map((r) => r.count), [2, 1]);
});

ok("ожидание показывается человеку, а не в миллисекундах", () => {
  assert.equal(formatChargeWait(0), "0 с");
  assert.equal(formatChargeWait(12_000), "12 с");
  assert.equal(formatChargeWait(95_000), "1:35");
});

ok("новая цепочка без строки в таблице наград даёт награду за полный сбор", () => {
  const id = "smoke_new_chain";
  ITEM_CHAINS[id] = { id, name: "Пробная", items: [{ ...ITEM_CHAINS.hall_tea!.items[0]!, id: "smoke_n1", chain: id }] } as never;
  try {
    const prog = { coins: 0, collectedItems: { smoke_n1: true }, collectionChainRewardsClaimed: {} } as unknown as ProgressionState;
    const r = checkCollectionRewards(prog, id);
    assert.ok(r.reward && r.reward.coins > 0, "награды нет");
    assert.equal(r.nextProg.collectionChainRewardsClaimed[id], true);
    // Цепочки первого акта — по таблице, без изменений.
    assert.deepEqual(chainCompleteReward("hall_tea"), { coins: 180, energy: 10 });
  } finally {
    delete ITEM_CHAINS[id];
  }
});

ok("уровень генератора: первый выдаёт как раньше, каждый следующий — выше и не ниже базы", () => {
  // Детерминированный «случай»: равномерная сетка вместо Math.random.
  const N = 2000;
  const dist = (level: number) => {
    const counts = new Map<number, number>();
    let sum = 0;
    for (let i = 0; i < N; i++) {
      const { tier } = rollGeneratorTier(level, 12, 12, () => (i + 0.5) / N);
      counts.set(tier, (counts.get(tier) ?? 0) + 1);
      sum += tier;
      assert.ok(tier >= generatorLevelStats(level).baseTier, `ур. ${level}: ступень ${tier} ниже базовой`);
    }
    return { counts, avg: sum / N };
  };
  const l1 = dist(1);
  assert.equal(l1.counts.get(1), N * 0.85, "первый уровень: 85% первой ступени, как до уровней");
  assert.equal(l1.counts.get(2), N * 0.12);
  assert.equal(l1.counts.get(3), N * 0.03);
  let prev = 0;
  for (let L = 1; L <= GENERATOR_MAX_LEVEL; L++) {
    const { avg } = dist(L);
    assert.ok(avg > prev, `ур. ${L}: средняя ступень ${avg} не выросла`);
    prev = avg;
  }
  // Удача не поднимает выше виденного, но база уровня держится.
  assert.equal(rollGeneratorTier(5, 12, 1, () => 0).tier, 3);
});

ok("заказ не просит то, что улучшенный генератор выдаёт прямым тапом", () => {
  for (let L = 1; L <= maxGeneratorLevelForChain(7); L++) {
    const { grid } = buildInitialGrid(9, 12, "hall");
    const gi = grid.findIndex((c) => c.cellType === "generator");
    grid[gi] = { ...grid[gi]!, genLevel: L };
    const chainId = (ALL_ITEMS[grid[gi]!.item!] as { spawnsChainId: string }).spawnsChainId;
    const min = minOrderTierForGeneratorLevel(L);
    assert.ok(min > Math.ceil(generatorLevelStats(L).avgTier), `ур. ${L}: нижняя ступень заказа ${min} выдаётся тапом`);
    const pool = sessionOrderCandidatePool({ level: 65, purchasedUpgrades: [], collectedItems: Object.fromEntries(ITEM_CHAINS[chainId]!.items.map((i) => [i.id, true])) }, grid, "hall").ids;
    const low = pool.filter((id) => (ALL_ITEMS[id] as { chain?: string; level?: number }).chain === chainId && (ALL_ITEMS[id] as { level: number }).level < min);
    assert.deepEqual(low, [], `ур. ${L}: в заказах ступени ниже ${min}`);
  }
});

ok("улучшение генератора: с 9-го уровня игрока, за монеты, до потолка цепочки", () => {
  assert.equal(checkGeneratorUpgrade(1, 7, 8, 99999).ok, false, "до 9-го уровня игрока улучшать нельзя");
  const c = checkGeneratorUpgrade(1, 7, 9, generatorUpgradeCost(1));
  assert.ok(c.ok === true && c.nextLevel === 2);
  assert.equal(checkGeneratorUpgrade(1, 7, 9, generatorUpgradeCost(1) - 1).ok, false, "без монет нельзя");
  assert.equal(checkGeneratorUpgrade(2, 7, 16, 99999).ok, false, "третий уровень — с 17-го уровня игрока");
  assert.equal(checkGeneratorUpgrade(2, 7, 17, 99999).ok, true);
  const top = maxGeneratorLevelForChain(7);
  assert.equal(checkGeneratorUpgrade(top, 7, 200, 1e9).ok, false, "выше потолка цепочки нельзя");
  // Улучшение доливает заряды нового уровня.
  const { grid } = buildInitialGrid(9, 12, "hall");
  const gen = { ...grid.find((x) => x.cellType === "generator")!, charges: 0, chargesAt: 0 };
  const up = upgradedGeneratorCell(gen, 1000);
  const ch = generatorCharges(up, 1000);
  assert.equal(up.genLevel, 2);
  assert.equal(ch.charges, ch.max);
  assert.ok(ch.max > generatorCharges(gen, 0).max, "у второго уровня зарядов больше");
});

ok("перетащенный генератор сохраняет уровень и потраченные заряды", () => {
  const { grid } = buildInitialGrid(9, 12, "hall");
  const gen = { ...grid.find((x) => x.cellType === "generator")!, genLevel: 4, charges: 1, chargesAt: 5 };
  const moved = movedGridCell(gen);
  assert.equal(moved.genLevel, 4);
  assert.equal(moved.charges, 1, "обмен перезарядил генератор");
});

ok("стартовая цепочка без зашитых id: ступень за краем прижимается к концу", () => {
  assert.equal(starterChainItemId(1), ITEM_CHAINS.hall_tea!.items[0]!.id);
  assert.equal(starterChainItemId(99), ITEM_CHAINS.hall_tea!.items.at(-1)!.id);
});

ok("склад: убрать и достать предмет, полный склад не берёт, пузырь и генератор не берутся", () => {
  const { grid } = buildInitialGrid(9, 12, "hall");
  const free = grid.findIndex((c) => c.cellType === "empty");
  const g = [...grid];
  g[free] = itemGridCell("hl3");
  const L = STORAGE_FROM_LEVEL;
  assert.equal(storeCell(g, [], 2, free, L - 1).ok, false, "до кухни склада нет");
  const r = storeCell(g, [], 2, free, L);
  assert.ok(r.ok === true);
  if (r.ok !== true) return;
  assert.deepEqual(r.storage, ["hl3"]);
  assert.equal(r.grid[free]!.cellType, "empty", "клетка освободилась");
  assert.equal(storeCell(g, ["hl1", "hl2"], 2, free, L).ok, false, "на полный склад не кладём");
  const gen = grid.findIndex((c) => c.cellType === "generator");
  assert.equal(storeCell(grid, [], 2, gen, L).ok, false, "генератор на склад не убирается");
  const bub = [...g];
  bub[free] = { ...g[free]!, bubbled: true };
  assert.equal(storeCell(bub, [], 2, free, L).ok, false, "предмет в пузыре не убирается");
  const t = takeFromStorage(r.grid, r.storage, 0, 9);
  assert.ok(t.ok === true);
  if (t.ok !== true) return;
  assert.equal(t.storage.length, 0);
  assert.equal(t.grid[t.placedAt!]!.item, "hl3", "предмет вернулся на поле");
  // Поле без пустых клеток: достать нельзя, предмет остаётся на складе.
  const packed = grid.map((c) => (c.cellType === "empty" ? itemGridCell("hl1") : c));
  assert.equal(takeFromStorage(packed, ["hl3"], 0, 9).ok, false);
});

ok("продажа дешевле заказа: 1, 1, 2, 4 … монет; генератор не продаётся", () => {
  assert.deepEqual([1, 2, 3, 4, 5, 6, 7].map((n) => sellPrice(`hl${n}`)), [1, 1, 2, 4, 8, 16, 32]);
  const { grid } = buildInitialGrid(9, 12, "hall");
  const gen = grid.findIndex((c) => c.cellType === "generator");
  assert.equal(sellCell(grid, [], gen, 99).ok, false);
  const free = grid.findIndex((c) => c.cellType === "empty");
  const g = [...grid];
  g[free] = itemGridCell("hl5");
  const r = sellCell(g, [], free, STORAGE_FROM_LEVEL);
  assert.ok(r.ok === true && r.coins === 8 && r.grid[free]!.cellType === "empty");
});

ok("места склада докупаются по растущей цене до 12; старое состояние — пустой склад на 2", () => {
  assert.deepEqual(storageOf({}), { items: [], slots: STORAGE_START_SLOTS });
  assert.deepEqual(storageOf({ storage: ["hl1", "nope"], storageSlots: 99 }), { items: ["hl1"], slots: STORAGE_MAX_SLOTS });
  let prev = 0;
  for (let s = STORAGE_START_SLOTS; s < STORAGE_MAX_SLOTS; s++) {
    assert.ok(storageSlotCost(s) > prev, `место ${s + 1} не дороже прошлого`);
    prev = storageSlotCost(s);
  }
  assert.equal(storageSlotCost(2), 100);
  assert.equal(checkBuyStorageSlot(2, STORAGE_FROM_LEVEL, 99).ok, false, "без монет нельзя");
  assert.equal(checkBuyStorageSlot(2, STORAGE_FROM_LEVEL, 100).ok, true);
  assert.equal(checkBuyStorageSlot(STORAGE_MAX_SLOTS, 99, 1e9).ok, false, "выше 12 нельзя");
  assert.equal(checkBuyStorageSlot(2, STORAGE_FROM_LEVEL - 1, 1e9).ok, false, "до кухни нельзя");
});

console.log(`\n${checks} проверок пройдено`);
