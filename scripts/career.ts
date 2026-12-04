/**
 * Бот карьеры: проходит экономику игры от 1-го уровня до финала, заказ за заказом.
 *
 * Поле не играет — берёт заказ той сложности, какую игра выдала бы на этом уровне
 * (та же `pickOrderComplexity`-смесь и та же формула награды, что в App.tsx), получает
 * монеты и опыт с бонусами купленных улучшений и тратит деньги как бережливый игрок:
 * сначала доступное улучшение магазина, потом самая дешёвая мебель.
 *
 * Печатает по каждой комнате: на каком уровне открылась, сколько заказов ушло, пока вся
 * её мебель не куплена, сколько монет лежало без дела. И когда кончились улучшения.
 *
 *   npx tsx scripts/career.ts            — таблица
 *   npx tsx scripts/career.ts --check    — код 1, если прогрессия рвётся (для npm run check)
 *   npx tsx scripts/career.ts --timeline — по уровням: заказы, энергия, минуты на поле, события
 */
import { HUB_ZONES, LEVELS, UPGRADES } from "../src/progressionData";
import { EconomyManager, ProgressionManager } from "../src/progressionManager";
import { orderRewardMultiplier, pickOrderComplexity } from "../src/gameBalance";
import { orderRewardMult } from "../src/orders";
import { defaultReconstructionState } from "../src/reconstruction";
import { chainOrderWindow, storyZoneProgress } from "../src/orderCeiling";
import { checkGeneratorUpgrade, generatorLevelStats, generatorUpgradeCost } from "../src/generators";
import { playerTierOrderChainSliceCount } from "../src/utils/sessionGridProgress";
import {
  ENERGY_MAX_DEFAULT,
  ENERGY_ORDER_COMPLETE_BONUS,
  ENERGY_REGEN_INTERVAL_MS,
  GENERATOR_CHARGE_REGEN_MS,
  GENERATOR_MAX_CHARGES,
  GENERATOR_TIER2_CHANCE,
  GENERATOR_TIER3_CHANCE,
} from "../src/gameBalance";
import { STORY_BEATS } from "../src/story/storyData";
import { progressZoneId, type ProgressionState } from "../src/types";

const RUNS = 40;
let seed = 1;
const rnd = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
Math.random = rnd;

type ZoneRow = { zone: string; open: number; ordersToFill: number[]; idlePeak: number[] };
const rows = new Map<string, ZoneRow>(HUB_ZONES.map((z) => [z.id, { zone: z.displayName, open: z.unlockLevel, ordersToFill: [], idlePeak: [] }]));
const metaDoneAt: number[] = [];
const lastMetaLevel = Math.max(...UPGRADES.filter((u) => u.zone === "meta").map((u) => u.requiredLevel));
const totalOrders: number[] = [];
// Смешанная выдача генератора: тап приносит не всегда единицу. Предмет второго
// уровня стоит двух единиц, третьего — четырёх, поэтому один тап в среднем даёт
// больше, чем раньше, и нужных тапов меньше. Без этой поправки бот считал бы
// время по старой механике и завышал его примерно на пятую часть.
const TAP_YIELD =
  (1 - GENERATOR_TIER2_CHANCE - GENERATOR_TIER3_CHANCE) +
  2 * GENERATOR_TIER2_CHANCE +
  4 * GENERATOR_TIER3_CHANCE;

// Время. Предмет уровня L = 2^(L-1) нажатий на генератор (1 энергия каждое) и 2^(L-1)-1 слияний.
// Секунды на действие — оценка по темпу живого игрока, переопределяется TAP_S / MERGE_S / DELIVER_S.
const TAP_S = Number(process.env.TAP_S ?? 1.0), MERGE_S = Number(process.env.MERGE_S ?? 1.5), DELIVER_S = Number(process.env.DELIVER_S ?? 3);
type LevelAgg = { orders: number; energy: number; activeS: number; n: number };
const perLevel: LevelAgg[] = Array.from({ length: 90 }, () => ({ orders: 0, energy: 0, activeS: 0, n: 0 }));
const events = new Map<number, string[]>(); // уровень → что случилось (прогон 0)
const addEv = (lv: number, t: string) => { if (!events.has(lv)) events.set(lv, []); events.get(lv)!.push(t); };
const finishActiveS: number[] = [], finishEnergy: number[] = [], finishSessions: number[] = [];
const finishLevel: number[] = [];
/** Единиц первой ступени за тап генератора уровня L (база, ступень выше, удача +2). */
const tapYieldAt = (L: number) => {
  const g = generatorLevelStats(L);
  return (1 - g.upChance - g.luckyChance) * 2 ** (g.baseTier - 1) + g.upChance * 2 ** g.baseTier + g.luckyChance * 2 ** (g.baseTier + 1);
};

for (let run = 0; run < RUNS; run++) {
  seed = 1000 + run * 7919;
  let st: ProgressionState = {
    level: 1, xp: 0, coins: 0, unlockedZones: ["hall"], purchasedUpgrades: [],
    reconstruction: defaultReconstructionState(), collectedItems: {},
  } as ProgressionState;
  const zoneStart = new Map<string, number>();
  const zoneIdle = new Map<string, number>();
  let orders = 0;
  let metaDone = false;
  let activeS = 0, energySpent = 0, sessions = 1, bar = ENERGY_MAX_DEFAULT;
  const seenLevel = new Set<number>();
  // Уровень генераторов. Бот держит все генераторы, из цепочек которых идут заказы, на одном
  // уровне и улучшает их разом — так он платит за каждый. Новая цепочка в игре приходит с
  // генератором 1-го уровня; здесь это упрощено, бот её сразу дотягивает.
  let genLevel = 1;
  const visual = UPGRADES.filter((u) => u.effectType === "visual");
  while (orders < 3000) {
    orders++;
    const complexity = pickOrderComplexity(st.level);
    const units = complexity === "simple" ? 1 : complexity === "medium" ? 1.4 : 2.6;
    const slots = complexity === "simple" ? 1 : complexity === "medium" ? 1.3 : 2.4;
    // Та же формула, что у игры (src/orders.ts): среднее число предметов и строк заказа этой сложности.
    const base = EconomyManager.calculateOrderReward(complexity);
    const mult = orderRewardMult(complexity, units, slots);
    const lv = orderRewardMultiplier(st.level);
    const m = new ProgressionManager(st);
    const b = m.getActiveBonuses();
    // Энергия и время на заказ.
    // Окно ступеней — как у игры (src/orderCeiling.ts): цепочка из 7, потолок растёт по уровню
    // генератора и купленной мебели.
    const win = chainOrderWindow({ genLevel, chainLength: 7, seenTier: 99, zoneProgress: storyZoneProgress(st.purchasedUpgrades), roll: Math.random() });
    const lo = win.min, hi = win.max;
    const tapYield = tapYieldAt(genLevel);
    let taps = 0, merges = 0;
    const nUnits = complexity === "simple" ? 1 : complexity === "medium" ? (Math.random() < 0.3 ? 2 : 1) + (Math.random() < 0.2 ? 1 : 0) : 2 + (Math.random() < 0.6 ? 1 : 0);
    for (let k = 0; k < nUnits; k++) {
      const L = lo + Math.floor(Math.random() * (hi - lo + 1));
      const units = 2 ** (L - 1);
      taps += units / tapYield;
      // Слияний столько же, сколько пар: часть единиц приходит сразу парой-четвёркой,
      // но слить их всё равно надо — экономится только тап, а не слияние.
      merges += units - 1;
    }
    const energy = taps * (1 - b.free_spawn_chance) / (1 - 0.06);
    const secs = taps * TAP_S + merges * MERGE_S + DELIVER_S;
    activeS += secs; energySpent += energy;
    const maxE = ENERGY_MAX_DEFAULT + b.energy_max;
    bar -= energy;
    while (bar < 0) { sessions++; bar += maxE; }
    bar = Math.min(maxE, bar + ENERGY_ORDER_COMPLETE_BONUS);
    const pl = perLevel[st.level]!; pl.orders++; pl.energy += energy; pl.activeS += secs;
    if (!seenLevel.has(st.level)) { seenLevel.add(st.level); pl.n++; }
    let coins = Math.round(base.coins * mult * lv.coins * (1 + b.income_bonus));
    if (Math.random() < b.bonus_chance) coins *= 2;
    m.addXp(Math.round(base.xp * mult * lv.xp));
    m.addCoins(coins);
    st = m.getState();
    for (const z of HUB_ZONES) if (!zoneStart.has(z.id) && st.level >= z.unlockLevel) zoneStart.set(z.id, orders);

    // Тратим: улучшения магазина первыми, потом генераторы, потом самая дешёвая мебель.
    for (;;) {
      const chainsNow = HUB_ZONES.filter((z) => st.level >= z.unlockLevel).length;
      const nGen = playerTierOrderChainSliceCount(st.level, chainsNow);
      const metaLeft = UPGRADES.some((u) => u.zone === "meta" && !st.purchasedUpgrades.includes(u.id) && st.level >= u.requiredLevel && u.cost <= st.coins);
      const up = checkGeneratorUpgrade(genLevel, 7, st.level, Math.floor(st.coins / nGen));
      if (!metaLeft && up.ok === true) {
        st = { ...st, coins: st.coins - generatorUpgradeCost(genLevel) * nGen };
        genLevel = up.nextLevel;
        if (run === 0) addEv(st.level, `генераторы ×${nGen} → ур. ${genLevel}`);
        continue;
      }
      const can = UPGRADES.filter((u) => !st.purchasedUpgrades.includes(u.id) && st.level >= u.requiredLevel && u.cost <= st.coins &&
        (u.zone === "meta" || st.unlockedZones.includes(u.zone)))
        .sort((a, c) => Number(a.zone !== "meta") - Number(c.zone !== "meta") || a.cost - c.cost);
      const u = can[0];
      if (!u) break;
      st = { ...st, coins: st.coins - u.cost, purchasedUpgrades: [...st.purchasedUpgrades, u.id] };
      if (run === 0) addEv(st.level, (u.zone === "meta" ? "улучш.: " : "мебель: ") + u.name);
    }
    for (const z of HUB_ZONES) {
      if (!zoneStart.has(z.id) || rows.get(z.id)!.ordersToFill.length > run) continue;
      zoneIdle.set(z.id, Math.max(zoneIdle.get(z.id) ?? 0, st.coins));
      const left = visual.filter((u) => u.zone === progressZoneId(z.id) && !st.purchasedUpgrades.includes(u.id));
      if (left.length === 0) {
        rows.get(z.id)!.ordersToFill.push(orders - zoneStart.get(z.id)!);
        rows.get(z.id)!.idlePeak.push(zoneIdle.get(z.id)!);
      }
    }
    if (!metaDone && UPGRADES.filter((u) => u.zone === "meta").every((u) => st.purchasedUpgrades.includes(u.id))) {
      metaDone = true;
      metaDoneAt.push(st.level);
    }
    if (visual.every((u) => st.purchasedUpgrades.includes(u.id))) break;
  }
  totalOrders.push(orders);
  finishActiveS.push(activeS); finishEnergy.push(energySpent); finishSessions.push(sessions);
  finishLevel.push(st.level);
}

const med = (a: number[]) => { const s = [...a].sort((x, y) => x - y); return s[Math.floor(s.length / 2)] ?? NaN; };
const roomCost = (id: string) => UPGRADES.filter((u) => u.effectType === "visual" && u.zone === progressZoneId(id as never)).reduce((s, u) => s + u.cost, 0);
console.log(`Бот карьеры, ${RUNS} прогонов (медианы)\n`);
console.log("Комната            откр.  мебель   заказов до полной   пик монет без дела");
for (const [id, r] of rows) {
  console.log(`${r.zone.padEnd(18)} ур.${String(r.open).padStart(2)}  ${String(roomCost(id)).padStart(6)}   ${String(med(r.ordersToFill)).padStart(8)}            ${String(med(r.idlePeak)).padStart(6)}`);
}
console.log(`\nВсе улучшения магазина куплены на ур. ${med(metaDoneAt)} (последнее открывается на ур. ${lastMetaLevel}); уровней ${LEVELS.length}.`);
console.log(`Финал (вся мебель): ${med(totalOrders)} заказов, уровень ${med(finishLevel)}.`);

const h = (sec: number) => `${Math.floor(sec / 3600)} ч ${String(Math.round((sec % 3600) / 60)).padStart(2, "0")} мин`;
const regenPerH = 3_600_000 / ENERGY_REGEN_INTERVAL_MS;
console.log(`\nВремя (TAP_S=${TAP_S}, MERGE_S=${MERGE_S}, DELIVER_S=${DELIVER_S}):`);
console.log(`  чистое время на поле до финала: ${h(med(finishActiveS))}`);
console.log(`  энергии потрачено: ${Math.round(med(finishEnergy))}; заходов «до пустой энергии»: ${med(finishSessions)}`);
console.log(`  по календарю, если играть только на восстановленной энергии (${regenPerH}/ч): ~${Math.round(med(finishEnergy) / regenPerH / 24)} дн.`);

// Заряды генератора не меняют долгий темп — они режут рывок. Печатаем обе
// скорости рядом, чтобы было видно, что узким местом осталась энергия, а
// заряды лишь не дают спустить накопленную шкалу в один присест.
{
  const chargesPerH = Math.round(3_600_000 / GENERATOR_CHARGE_REGEN_MS);
  console.log(
    `  заряды: ${GENERATOR_MAX_CHARGES} на генератор, +1 каждые ${Math.round(GENERATOR_CHARGE_REGEN_MS / 1000)} с ` +
      `(${chargesPerH}/ч против ${regenPerH} энергии/ч) — ограничивают рывок, а не темп`
  );
  console.log(
    `  один тап даёт в среднем ${TAP_YIELD.toFixed(2)} единицы первого уровня ` +
      `(смешанная выдача: ${Math.round(GENERATOR_TIER2_CHANCE * 100)}% второй уровень, ${Math.round(GENERATOR_TIER3_CHANCE * 100)}% третий)`
  );
}

if (process.argv.includes("--timeline")) {
  const beatAt = (lvl: number) => STORY_BEATS.filter((bt) => !bt.chainOnly && ((bt.condition.type === "level" && bt.condition.value === lvl) ||
    (bt.condition.type === "zone_unlocked" && HUB_ZONES.find((z) => z.id === (bt.condition as { zone: string }).zone)?.unlockLevel === lvl))).map((bt) => bt.id);
  console.log("\nур. | заказов | энергия | мин на поле | события (прогон 0)");
  let cum = 0;
  for (let l = 1; l <= 72; l++) {
    const a = perLevel[l]!; if (!a.n) continue;
    cum += a.activeS / RUNS;
    const ev = [...(HUB_ZONES.filter((z) => z.unlockLevel === l).map((z) => "КОМНАТА " + z.displayName)), ...beatAt(l).map((x) => "сюжет " + x), ...(events.get(l) ?? [])];
    console.log(`${String(l).padStart(3)} | ${(a.orders / RUNS).toFixed(1).padStart(5)} | ${String(Math.round(a.energy / RUNS)).padStart(5)} | ${(a.activeS / RUNS / 60).toFixed(1).padStart(5)} (${h(cum)}) | ${ev.join("; ")}`);
  }
}

if (process.argv.includes("--check")) {
  const fails: string[] = [];
  if (lastMetaLevel < LEVELS.length * 0.8) fails.push(`улучшения магазина кончаются на ур. ${lastMetaLevel} из ${LEVELS.length}`);
  const fills = [...rows.values()].slice(1).map((r) => med(r.ordersToFill));
  if (Math.max(...fills) > 2 * Math.min(...fills)) fails.push(`комнаты неравны: от ${Math.min(...fills)} до ${Math.max(...fills)} заказов`);
  for (const f of fails) console.log("FAIL " + f);
  process.exit(fails.length ? 1 : 0);
}
