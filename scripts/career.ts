/**
 * Бот карьеры по дням (этап 1, шаг 7 плана docs/plan-dolgaya-igra.md).
 *
 * Модель игрока — та же, что у таблицы прогрессии (`src/progressionTable.ts`): три захода в день,
 * каждый начинается с полной шкалы энергии (за часы между заходами она восстанавливается целиком),
 * во время игры энергия капает раз в 2 минуты и +2 за сданный заказ. Заход кончается, когда
 * энергии не хватает на следующий тап.
 *
 * Поле бот не играет: берёт заказ той сложности и тех ступеней, какие выдала бы игра
 * (`pickOrderComplexity`, `chainOrderWindow` по уровню генераторов и купленной мебели), платит
 * за него энергией (предмет ступени L = 2^(L−1) единиц выдачи генератора) и получает ту же
 * награду, что в игре (`orderReward`-формула с бонусами улучшений). Монеты тратит как бережливый
 * игрок: улучшение генераторов, улучшение магазина, самая дешёвая мебель; место склада — когда
 * больше покупать нечего.
 *
 * Сверяет с таблицей: в какой день открылась и обставлена каждая комната, сколько дней на неё
 * ушло, в какой день кафе обставлено целиком.
 *
 *   npx tsx scripts/career.ts          — таблица по комнатам
 *   npx tsx scripts/career.ts --days   — по дням (прогон 0): заказы, уровень, что нового
 *   npx tsx scripts/career.ts --epo    — цена заказа и энергия за день по зонам против таблицы (прогон 0)
 *   npx tsx scripts/career.ts --check  — код 1, если темп рвётся (для npm run check)
 */
import { HUB_ZONES, UPGRADES } from "../src/progressionData";
import { EconomyManager, ProgressionManager } from "../src/progressionManager";
import {
  pickOrderComplexity,
  ENERGY_MAX_DEFAULT,
  ENERGY_ORDER_COMPLETE_BONUS,
  ENERGY_REGEN_INTERVAL_MS,
} from "../src/gameBalance";
import { orderRewardMult, orderRewardMultiplier } from "../src/orders";
import { defaultReconstructionState } from "../src/reconstruction";
import { chainOrderWindow, storyZoneProgress } from "../src/orderCeiling";
import { checkGeneratorUpgrade, generatorLevelStats } from "../src/generators";
import { playerTierOrderChainSliceCount } from "../src/utils/sessionGridProgress";
import { checkBuyStorageSlot, STORAGE_START_SLOTS } from "../src/storage";
import { GENERATOR_RESOURCE_DROP_CHANCE, progressZoneId, type ProgressionState } from "../src/types";
import { CAFE_ZONES, ENERGY_PER_DAY, MAX_DAYS_PER_ZONE, TABLE_ROWS } from "../src/progressionTable";
import { ROOM_MERGE_CHAINS, ZONE_TO_GENERATOR_ID } from "../src/roomMergeCatalog";

const RUNS = Number(process.env.RUNS ?? 20);
const SESSIONS_PER_DAY = Number(process.env.SESSIONS_PER_DAY ?? 3);
const MAX_DAYS = 120;
/** Длина цепочки в игре сейчас (предметов, которые сливаются). */
// Длина цепочки — как в игре (самая короткая из цепочек пакетов), а не число в боте: раньше здесь стояло 7.
const CHAIN_LEN = Number(process.env.CHAIN_LEN ?? Math.min(...Object.values(ROOM_MERGE_CHAINS).map((c) => c.items.length)));
let seed = 1;
const rnd = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
Math.random = rnd;

// Секунды на действие — темп живого игрока (для восстановления энергии во время игры).
const TAP_S = Number(process.env.TAP_S ?? 1.0), MERGE_S = Number(process.env.MERGE_S ?? 1.5), DELIVER_S = Number(process.env.DELIVER_S ?? 3);

/** Единиц первой ступени за тап генератора уровня L (база, ступень выше, удача +2). */
const tapYieldAt = (L: number) => {
  const g = generatorLevelStats(L);
  return (1 - g.upChance - g.luckyChance) * 2 ** (g.baseTier - 1) + g.upChance * 2 ** g.baseTier + g.luckyChance * 2 ** (g.baseTier + 1);
};

const visual = UPGRADES.filter((u) => u.effectType === "visual");
const metaAll = UPGRADES.filter((u) => u.zone === "meta");
const furnitureOf = (zoneId: string) => visual.filter((u) => u.zone === progressZoneId(zoneId as never));

type ZoneStat = { open: number[]; done: number[]; orders: number[] };
const zoneStats = new Map<string, ZoneStat>(HUB_ZONES.map((z) => [z.id, { open: [], done: [], orders: [] }]));
const finishDay: number[] = [], metaDoneDay: number[] = [], finishLevel: number[] = [], finishGen: number[] = [];
const emptyDays: number[][] = [];
const idleCoinsPeak: number[] = [];
const dayLog: string[] = [];
const epo: { e: number; u: number; n: number }[] = [];
const dayE: number[] = [], dayZ: number[] = [];
let metaLeft0: string[] = [];

for (let run = 0; run < RUNS; run++) {
  seed = 1000 + run * 7919;
  let st: ProgressionState = {
    level: 1, xp: 0, coins: 0, unlockedZones: ["hall"], purchasedUpgrades: [],
    reconstruction: defaultReconstructionState(), collectedItems: {},
  } as ProgressionState;
  /** Уровень генератора каждой цепочки, из которой идут заказы; новая цепочка приходит с генератором 1-го уровня. */
  const gens: number[] = [1];
  let slots = STORAGE_START_SLOTS;
  let orders = 0, metaDone = false, finished = false, idlePeak = 0;
  /** Энергия, которую ещё надо доплатить за начатый заказ (переходит в следующий заход). */
  let owed = 0, owedSecs = 0, pending: null | { complexity: ReturnType<typeof pickOrderComplexity>; units: number; slots: number } = null;
  const zoneOrders0 = new Map<string, number>();
  const empties: number[] = [];

  for (let day = 1; day <= MAX_DAYS && !finished; day++) {
    const news: string[] = [];
    const lvl0 = st.level;
    let ordersToday = 0;
    for (let s = 0; s < SESSIONS_PER_DAY && !finished; s++) {
      const b0 = new ProgressionManager(st).getActiveBonuses();
      let bar = ENERGY_MAX_DEFAULT + b0.energy_max;
      let regenAcc = 0;
      for (;;) {
        if (!pending) {
          // Новый заказ: форма — как у buildRandomSessionOrder, ступени — по окну цепочки.
          const complexity = pickOrderComplexity(st.level);
          const nSlots = complexity === "simple" ? 1 : complexity === "medium" ? (Math.random() < 0.68 ? 1 : 2) : Math.random() < 0.6 ? 2 : 3;
          let units = 0, energy = 0, secs = DELIVER_S;
          const b = new ProgressionManager(st).getActiveBonuses();
          const z = storyZoneProgress(st.purchasedUpgrades);
          for (let k = 0; k < nSlots; k++) {
            const count = complexity === "hard" ? (Math.random() < 0.45 ? 2 : 1) : complexity === "medium" ? (Math.random() < 0.22 ? 2 : 1) : 1;
            const g = gens[Math.floor(Math.random() * gens.length)]!;
            const w = chainOrderWindow({ genLevel: g, chainLength: CHAIN_LEN, seenTier: 99, zoneProgress: z, roll: Math.random() });
            const L = w.min + Math.floor(Math.random() * (w.max - w.min + 1));
            const u = 2 ** (L - 1);
            const taps = u / tapYieldAt(g);
            energy += count * taps * (1 - b.free_spawn_chance) / (1 - GENERATOR_RESOURCE_DROP_CHANCE);
            // Слияний на предмет — на одно меньше, чем выдано кусков: генератор высокого уровня выдаёт
            // сразу высокие ступени, собирать с первой не нужно (было (u − 1), и бот «играл» часами).
            secs += count * (taps * TAP_S + Math.max(0, taps - 1) * MERGE_S);
            units += count;
          }
          pending = { complexity, units, slots: nSlots };
          if (run === 0) {
            // --epo: цена заказа и энергия за день по зонам — сверка с таблицей (energyPerOrder, energyPerDay).
            const zi = zoneOrders0.size - 1, x = (epo[zi] ??= { e: 0, u: 0, n: 0 });
            x.e += energy; x.u += units; x.n++;
            dayE[day] = (dayE[day] ?? 0) + energy; dayZ[day] = zi;
          }
          owed = energy; owedSecs = secs;
        }
        // Платим энергией; восстановление во время игры — по времени действий.
        const pay = Math.min(owed, bar);
        bar -= pay; owed -= pay;
        const secsSpent = owedSecs * (pay / Math.max(1e-9, pay + owed));
        owedSecs -= secsSpent;
        regenAcc += (secsSpent * 1000) / ENERGY_REGEN_INTERVAL_MS;
        const whole = Math.floor(regenAcc);
        if (whole > 0) { bar += whole; regenAcc -= whole; }
        if (owed > 1e-6) {
          if (bar >= 1) continue;
          break; // энергия кончилась — заход окончен
        }
        // Заказ сдан.
        const m = new ProgressionManager(st);
        const b = m.getActiveBonuses();
        const base = EconomyManager.calculateOrderReward(pending.complexity);
        const mult = orderRewardMult(pending.complexity, pending.units, pending.slots);
        const lv = orderRewardMultiplier(st.level);
        let coins = Math.round(base.coins * mult * lv.coins * (1 + b.income_bonus));
        if (Math.random() < b.bonus_chance) coins *= 2;
        m.addXp(Math.round(base.xp * mult * lv.xp));
        m.addCoins(coins);
        st = m.getState();
        pending = null;
        orders++; ordersToday++;
        bar = Math.min(ENERGY_MAX_DEFAULT + b.energy_max, bar + ENERGY_ORDER_COMPLETE_BONUS);

        for (const z of HUB_ZONES) {
          if (st.level >= z.unlockLevel && !zoneOrders0.has(z.id)) {
            zoneOrders0.set(z.id, orders);
            zoneStats.get(z.id)!.open.push(day);
            if (z.id !== "hall") news.push(`КОМНАТА ${z.displayName}`);
          }
        }
        // Тратим.
        for (;;) {
          // Цепочек — сколько разных генераторов у открытых зон (зона без своей цепочки делит прошлую).
          const chainsNow = new Set(HUB_ZONES.filter((z) => st.level >= z.unlockLevel).map((z) => ZONE_TO_GENERATOR_ID[z.id])).size;
          const nGen = playerTierOrderChainSliceCount(st.level, chainsNow);
          while (gens.length < nGen) gens.push(1);
          // Улучшаем самый слабый генератор: по одному, как игрок в игре.
          const gi = gens.indexOf(Math.min(...gens));
          const up = checkGeneratorUpgrade(gens[gi]!, CHAIN_LEN, st.level, st.coins);
          if (up.ok === true) {
            st = { ...st, coins: st.coins - up.cost };
            gens[gi] = up.nextLevel;
            news.push(`генератор → ур. ${up.nextLevel}`);
            continue;
          }
          const can = UPGRADES.filter((u) => !st.purchasedUpgrades.includes(u.id) && st.level >= u.requiredLevel && u.cost <= st.coins &&
            (u.zone === "meta" || st.level >= (HUB_ZONES.find((z) => progressZoneId(z.id) === u.zone)?.unlockLevel ?? 999)))
            .sort((a, c) => Number(a.zone !== "meta") - Number(c.zone !== "meta") || a.cost - c.cost);
          const u = can[0];
          if (u) {
            st = { ...st, coins: st.coins - u.cost, purchasedUpgrades: [...st.purchasedUpgrades, u.id] };
            news.push((u.zone === "meta" ? "улучш.: " : "мебель: ") + u.name);
            continue;
          }
          const furnitureOpen = visual.some((v) => !st.purchasedUpgrades.includes(v.id) && st.level >= v.requiredLevel);
          const sl = checkBuyStorageSlot(slots, st.level, st.coins);
          if (!furnitureOpen && sl.ok === true) {
            st = { ...st, coins: st.coins - sl.cost }; slots++;
            news.push(`склад → ${slots}`);
            continue;
          }
          break;
        }
        idlePeak = Math.max(idlePeak, st.coins);
        for (const z of HUB_ZONES) {
          const zs = zoneStats.get(z.id)!;
          if (zs.done.length > run || !zoneOrders0.has(z.id)) continue;
          if (furnitureOf(z.id).every((u) => st.purchasedUpgrades.includes(u.id))) {
            zs.done.push(day);
            zs.orders.push(orders - zoneOrders0.get(z.id)!);
            news.push(`обставлена: ${z.displayName}`);
          }
        }
        if (!metaDone && metaAll.every((u) => st.purchasedUpgrades.includes(u.id))) {
          metaDone = true; metaDoneDay.push(day); news.push("магазин выкуплен");
        }
        if (visual.every((u) => st.purchasedUpgrades.includes(u.id))) { finished = true; finishDay.push(day); break; }
      }
    }
    if (st.level > lvl0) news.unshift(`ур. ${st.level}`);
    // «Пустой» день — ни уровня, ни мебели, ни генератора, ни комнаты.
    if (news.length === 0) empties.push(day);
    if (run === 0) dayLog.push(`д.${String(day).padStart(3)} | ${String(ordersToday).padStart(3)} зак. | ур.${String(st.level).padStart(3)} | ген.${gens.join('')} | ${String(st.coins).padStart(5)} мон. | ${news.join("; ") || "— ничего нового —"}`);
  }
  if (run === 0) metaLeft0 = metaAll.filter((u) => !st.purchasedUpgrades.includes(u.id)).map((u) => `${u.name} (${u.cost})`);
  if (!finished) finishDay.push(Infinity);
  if (!metaDone) metaDoneDay.push(Infinity);
  finishLevel.push(st.level); finishGen.push(Math.min(...gens));
  emptyDays.push(empties); idleCoinsPeak.push(idlePeak);
}

const med = (a: number[]) => { const s = [...a].sort((x, y) => x - y); return s[Math.floor(s.length / 2)] ?? NaN; };
const f1 = (x: number) => (Number.isFinite(x) ? x.toFixed(0) : "—");

console.log(`Бот карьеры по дням: ${RUNS} прогонов, ${SESSIONS_PER_DAY} захода в день (медианы)\n`);
console.log("Комната              откр.(табл.)  обставлена   дней(табл.)  заказов(табл.)");
const fails: string[] = [];
HUB_ZONES.forEach((z, i) => {
  const zs = zoneStats.get(z.id)!;
  const row = TABLE_ROWS[i]!;
  const open = med(zs.open), done = med(zs.done), days = done - open + 1;
  console.log(
    `${z.displayName.padEnd(20)} д.${f1(open).padStart(3)} (${row.dayFrom.toFixed(1).padStart(4)})   д.${f1(done).padStart(3)}   ` +
      `${f1(days).padStart(4)} (${row.days.toFixed(1)})   ${f1(med(zs.orders)).padStart(6)} (${row.orders})`
  );
  if (!(days <= MAX_DAYS_PER_ZONE)) fails.push(`${z.displayName}: ${f1(days)} дн. на комнату (правило — не больше ${MAX_DAYS_PER_ZONE})`);
});
// Финиш — последняя зона, для которой есть пакет (при 9 пакетах — кафе).
const fin = med(finishDay), tableFin = TABLE_ROWS[HUB_ZONES.length - 1]!.dayTo;
const finWhat = HUB_ZONES.length === CAFE_ZONES ? "Кафе обставлено целиком" : `Все ${HUB_ZONES.length} зон обставлены`;
console.log(`\n${finWhat}: день ${f1(fin)} (таблица — ${tableFin.toFixed(1)}), уровень ${med(finishLevel)}, самый слабый генератор ур. ${med(finishGen)}.`);
const md = med(metaDoneDay);
console.log(`Магазин выкуплен: день ${f1(md)}.${metaLeft0.length ? ` В прогоне 0 к финалу не куплено: ${metaLeft0.join(", ")}.` : ""}`);
console.log(`Пик монет без дела: ${med(idleCoinsPeak)}.`);
const emptyMed = med(emptyDays.map((e) => e.length));
console.log(`Пустых дней (ничего нового): ${emptyMed} в медиане; в прогоне 0: ${emptyDays[0]!.join(", ") || "нет"}.`);

if (!(fin <= tableFin * 1.4 && fin >= tableFin / 1.4)) fails.push(`${HUB_ZONES.length} зон за ${f1(fin)} дн., таблица — ${tableFin.toFixed(1)} (допуск ×1,4)`);
if (!Number.isFinite(md)) fails.push("магазин не выкуплен к финалу");
else if (md < fin * 0.66) fails.push(`магазин выкуплен на ${md}-й день из ${f1(fin)} — раньше последней трети`);
if (emptyMed > 0) fails.push(`пустых дней: ${emptyMed}`);

if (process.argv.includes("--epo"))
  for (const [i, x] of epo.entries()) {
    if (!x) continue;
    const days = dayE.flatMap((e, d) => (e && dayZ[d] === i ? [e] : []));
    const perDay = days.length ? days.reduce((a, b) => a + b, 0) / days.length : NaN;
    const r = TABLE_ROWS[i]!;
    console.log(`зона ${i + 1}: энергия/заказ ${(x.e / x.n).toFixed(1)} (табл. ${r.energyPerOrder.toFixed(1)}), энергия/день ${Math.round(perDay)} (табл. ${ENERGY_PER_DAY}), предметов ${(x.u / x.n).toFixed(2)}`);
  }
if (process.argv.includes("--days")) {
  console.log("\nПо дням (прогон 0):");
  for (const l of dayLog) console.log(l);
}
if (process.argv.includes("--check")) {
  for (const f of fails) console.log("FAIL " + f);
  if (!fails.length) console.log("OK темп держит таблицу");
  process.exit(fails.length ? 1 : 0);
}
