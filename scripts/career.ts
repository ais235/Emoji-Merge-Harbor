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
 */
import { HUB_ZONES, LEVELS, UPGRADES } from "../src/progressionData";
import { EconomyManager, ProgressionManager } from "../src/progressionManager";
import { orderRewardMultiplier, pickOrderComplexity } from "../src/gameBalance";
import { defaultReconstructionState } from "../src/reconstruction";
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
const finishLevel: number[] = [];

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
  const visual = UPGRADES.filter((u) => u.effectType === "visual");
  while (orders < 3000) {
    orders++;
    const complexity = pickOrderComplexity(st.level);
    const units = complexity === "simple" ? 1 : complexity === "medium" ? 1.4 : 2.6;
    const slots = complexity === "simple" ? 1 : complexity === "medium" ? 1.3 : 2.4;
    const base = EconomyManager.calculateOrderReward(complexity);
    const cm = complexity === "simple" ? 1 : complexity === "medium" ? 1.6 : 2.4;
    const mult = cm + 0.2 * (units - 1) + 0.1 * (slots - 1);
    const lv = orderRewardMultiplier(st.level);
    const m = new ProgressionManager(st);
    const b = m.getActiveBonuses();
    let coins = Math.round(base.coins * mult * lv.coins * (1 + b.income_bonus));
    if (Math.random() < b.bonus_chance) coins *= 2;
    m.addXp(Math.round(base.xp * mult * lv.xp));
    m.addCoins(coins);
    st = m.getState();
    for (const z of HUB_ZONES) if (!zoneStart.has(z.id) && st.level >= z.unlockLevel) zoneStart.set(z.id, orders);

    // Тратим: улучшения магазина первыми, потом самая дешёвая мебель.
    for (;;) {
      const can = UPGRADES.filter((u) => !st.purchasedUpgrades.includes(u.id) && st.level >= u.requiredLevel && u.cost <= st.coins &&
        (u.zone === "meta" || st.unlockedZones.includes(u.zone)))
        .sort((a, c) => Number(a.zone !== "meta") - Number(c.zone !== "meta") || a.cost - c.cost);
      const u = can[0];
      if (!u) break;
      st = { ...st, coins: st.coins - u.cost, purchasedUpgrades: [...st.purchasedUpgrades, u.id] };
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

if (process.argv.includes("--check")) {
  const fails: string[] = [];
  if (lastMetaLevel < LEVELS.length * 0.8) fails.push(`улучшения магазина кончаются на ур. ${lastMetaLevel} из ${LEVELS.length}`);
  const fills = [...rows.values()].slice(1).map((r) => med(r.ordersToFill));
  if (Math.max(...fills) > 2 * Math.min(...fills)) fails.push(`комнаты неравны: от ${Math.min(...fills)} до ${Math.max(...fills)} заказов`);
  for (const f of fails) console.log("FAIL " + f);
  process.exit(fails.length ? 1 : 0);
}
