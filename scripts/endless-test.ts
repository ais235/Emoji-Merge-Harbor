/**
 * Бесконечный режим: `tsx scripts/endless-test.ts` (src/endless.ts).
 * Открывается только после последней комнаты, звёзды идут без конца, сток монет
 * хватает надолго, старое сохранение без поля читается.
 */
import { HUB_ZONES, UPGRADES } from "../src/progressionData";
import { progressZoneId } from "../src/types";
import { TABLE_ROWS } from "../src/progressionTable";
import {
  MOODS, applyOrderToFame, buyMood, endlessOf, fameGoal, fameReward, isEndlessUnlocked, moodPrice, setActiveMood,
} from "../src/endless";

const fail: string[] = [];
const ok = (what: string, cond: boolean) => { if (!cond) fail.push(what); };

const visual = (zones: string[]) =>
  UPGRADES.filter((u) => u.effectType === "visual" && zones.includes(u.zone)).map((u) => u.id);
const all = visual(HUB_ZONES.map((z) => progressZoneId(z.id)));
ok("открыт при всей мебели", isEndlessUnlocked(all));
ok("закрыт без последней вещи", !isEndlessUnlocked(all.slice(0, -1)));
ok("закрыт у нового игрока", !isEndlessUnlocked([]));

let e = endlessOf(undefined);
ok("старое сохранение — пусто", e.stars === 0 && e.orders === 0 && Object.keys(e.moods).length === 0);
let stars = 0, orders = 0, coins = 0;
for (let i = 0; i < 2000; i++) {
  const r = applyOrderToFame(e);
  e = r.next; orders++;
  if (r.star) { stars++; coins += r.star.reward; ok(`звезда №${r.star.n} по порядку`, r.star.n === stars); }
}
ok("звёзды не кончаются", stars >= 2000 / 20 - 1);
ok("цель не выше 20", fameGoal(500) === 20);
const perOrder = coins / orders;
const lateCoins = TABLE_ROWS[TABLE_ROWS.length - 1].coins;
ok(`награда славы — бонус, а не второй доход (${perOrder.toFixed(0)} на заказ при ${lateCoins})`, perOrder < lateCoins * 0.6 && perOrder > lateCoins * 0.3);

// Сток: все настроения всех комнат при доходе финала — не меньше двух недель.
let m = endlessOf(null);
let spent = 0;
for (const z of HUB_ZONES) for (const mood of MOODS) {
  const price = moodPrice(m);
  const r = buyMood(m, z.id, mood.id, 1e12);
  if (!r.ok) { fail.push(`не купилось ${z.id}/${mood.id}`); continue; }
  ok("цена списана верно", r.cost === price);
  m = r.next; spent += r.cost;
}
const last = TABLE_ROWS[TABLE_ROWS.length - 1];
const perDay = last.coins * last.ordersPerDay + (fameReward(10) / fameGoal(10)) * last.ordersPerDay;
const days = spent / perDay;
ok(`сток монет на ${days.toFixed(0)} дн. (нужно ≥ 14)`, days >= 14);
ok("повторная покупка отклоняется", buyMood(m, HUB_ZONES[0].id, "morning", 1e12).ok === false);
ok("без монет не купить", buyMood(endlessOf(null), "hall", "evening", 10).ok === false);
const off = setActiveMood(m, HUB_ZONES[0].id, null);
ok("обычный свет выключает настроение", off.active[HUB_ZONES[0].id] === undefined);
ok("чужое настроение не включить", setActiveMood(endlessOf(null), "hall", "garland").active.hall === undefined);

for (const f of fail) console.log(`  FAIL ${f}`);
console.log(fail.length ? `Бесконечный режим: ${fail.length} ошибок` : `Бесконечный режим: OK — звёзд за 2000 заказов ${stars}, ${perOrder.toFixed(0)} монет/заказ сверху; настроений ${HUB_ZONES.length * MOODS.length} на ${days.toFixed(0)} дн.`);
process.exit(fail.length ? 1 : 0);
