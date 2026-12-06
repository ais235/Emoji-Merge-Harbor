/**
 * Таблица прогрессии длинной игры (этап 0 плана docs/plan-dolgaya-igra.md).
 *
 * Источник правды для зон, цепочек, механик и каркаса истории. Числа не подбираются руками:
 * они выводятся из модели игрока и темпа ниже, поэтому любая правка параметра пересчитывает
 * всю таблицу. Дальше по этим данным пишутся пакеты контента и бот на 90 дней.
 *
 *   npx tsx scripts/progression-plan.ts           — таблица в консоль
 *   npx tsx scripts/progression-plan.ts --write   — перезаписать docs/tablica-progressii.md
 *   npx tsx scripts/progression-plan.ts --check   — код 1, если нарушено правило темпа
 */
import { writeFileSync } from "node:fs";
import {
  CHAIN_INTRO,
  CHAIN_LEN,
  LEVELS_PER_ZONE,
  RESOURCE_DROP_CHANCE,
  SESSIONS_PER_DAY,
  MAX_DAYS_PER_ZONE,
  TABLE_ROWS as rows,
  TARGET_DAYS,
  ZONES,
  ordersPerDayTarget,
} from "../src/progressionTable";
import { GENERATOR_RESOURCE_DROP_CHANCE } from "../src/types";

// ── Проверка правила темпа ───────────────────────────────────────────────────
const fails: string[] = [];
const totalDays = rows.at(-1)!.dayTo;
if (totalDays < TARGET_DAYS * 0.95) fails.push(`основная история ${totalDays.toFixed(0)} дн. < ${TARGET_DAYS}`);
for (const r of rows) {
  if (r.days > MAX_DAYS_PER_ZONE) fails.push(`зона ${r.z} длится ${r.days} дн. > ${MAX_DAYS_PER_ZONE}`);
  const target = ordersPerDayTarget(r.z, r.energyPerDay);
  // Финал вне коридора по замыслу: генератор на потолке (13), а потолок заказа упёрся в предпоследнюю
  // ступень — последний подъём генератора только удешевляет заказы, и их в день больше. Это праздник.
  if (r.z < ZONES && (r.ordersPerDay < target * 0.7 || r.ordersPerDay > target * 1.4))
    fails.push(`зона ${r.z}: ${r.ordersPerDay.toFixed(0)} заказов в день — вне 0,7…1,4 от цели ${target.toFixed(0)}`);
  // Новое в зоне: мебель есть всегда; плюс цепочка, механика или ступень генератора — хотя бы раз в 3 зоны.
}
for (let z = 1; z <= ZONES - 2; z++) {
  const win = rows.slice(z - 1, z + 2);
  if (!win.some((r, i) => r.newChain || r.mechanic || (i > 0 && r.gen > win[i - 1]!.gen) || (i > 0 && r.hi > win[i - 1]!.hi)))
    fails.push(`зоны ${z}–${z + 2}: ни новой цепочки, ни механики, ни роста генератора или потолка`);
}
if (RESOURCE_DROP_CHANCE !== GENERATOR_RESOURCE_DROP_CHANCE) fails.push(`RESOURCE_DROP_CHANCE ${RESOURCE_DROP_CHANCE} ≠ ${GENERATOR_RESOURCE_DROP_CHANCE} в types.ts`);
const chainsTotal = Object.keys(CHAIN_INTRO).length;
const itemsTotal = chainsTotal * CHAIN_LEN;
const furnitureTotal = rows.reduce((s, r) => s + r.furniture, 0);
const ordersTotal = rows.reduce((s, r) => s + r.orders, 0);

// ── Вывод ────────────────────────────────────────────────────────────────────
const f1 = (n: number) => n.toFixed(1).replace(".", ",");
const md: string[] = [];
md.push("# Таблица прогрессии длинной игры");
md.push("");
md.push("Сгенерировано `npx tsx scripts/progression-plan.ts --write` — руками не править, правится модель в скрипте.");
md.push("План — [plan-dolgaya-igra.md](plan-dolgaya-igra.md), мерка жанра — [zhanr-standart.md](zhanr-standart.md).");
md.push("");
md.push("## Итог");
md.push("");
md.push(`- Основная история: **${f1(totalDays)} дня** у игрока, который заходит ${SESSIONS_PER_DAY} раза в день (${Math.round(rows[0]!.energyPerDay)}–${Math.round(Math.max(...rows.map((r) => r.energyPerDay)))} энергии в сутки: потолок с улучшениями магазина плюс возврат за каждый заказ).`);
md.push(`- Зон: ${ZONES} (акт 1 — кафе, 9; акт 2 — улица, 8; акт 3 — гавань, 8). Уровней игрока: ~${LEVELS_PER_ZONE * ZONES}.`);
md.push(`- Заказов за историю: ~${ordersTotal} (сейчас 308). Предметов мебели: ${furnitureTotal} (сейчас 79).`);
md.push(`- Цепочек: ${chainsTotal} × ${CHAIN_LEN} ступеней = ${itemsTotal} предметов (сейчас 63; из нынешних 9 цепочек 8 остаются и удлиняются, «мистика» уходит в события).`);
const newZones = rows.filter((r) => r.act > 1);
const newRoomArt = newZones.length + newZones.reduce((s, r) => s + r.furniture, 0); // фон + мебель новых зон
const newChainArt = itemsTotal - 8 * 7 + (chainsTotal - 8); // ступени сверх нынешних 8×7 + генераторы новых цепочек
md.push(`- Новых картинок для основной линии: ${newRoomArt} комнатных (фон и мебель ${newZones.length} новых зон; в зонах кафе мебель остаётся нынешняя — 79 шт.) + ${newChainArt} предметов и генераторов ≈ **${newRoomArt + newChainArt}**.`);
md.push(`- Правило темпа: ${fails.length ? "**нарушено** — " + fails.join("; ") : "соблюдено (зона ≤ 5 дней, заказов в день в коридоре 0,7…1,4 от цели, новинка не реже раза в 3 зоны)"}.`);
md.push("");
md.push("## Как читать");
md.push("");
md.push("- **Потолок** — самая высокая ступень, которую просят заказы (7,4 = до 7-й, а 40% заказов уже 8-ю: новая ступень входит постепенно); **выдача** — средняя ступень, которую выдаёт генератор (3,4 = 3-я, с шансом 40% 4-я).");
md.push("  Разрыв растёт плавно от 2 до 4 ступеней, поэтому предмет стоит 4–16 энергии, а не сотни: длину дают число заказов и рост генераторов.");
md.push("- **Энергия/заказ** — средняя цена заказа с учётом числа предметов в нём.");
md.push("- **Мебель, бюджет** — сколько монет игрок отдаст на мебель зоны: доход с прибавками магазина минус генераторы (подъём открытых цепочек и догон новой с 1-го уровня, поровну на две зоны), из остатка 60% в кафе, к 15-й зоне 70%; остальное — магазин, ступени I–XII которого таблица покупает из этих монет.");
md.push("");
md.push("## Зоны");
md.push("");
md.push("| # | Зона | Дни | Уровни | Потолок / выдача | Ген. | Энергия/заказ | Заказов (в день) | Монет/заказ | Мебель: шт, бюджет | Цепочек | Новая цепочка | Новая механика |");
md.push("|---|---|---|---|---|---|---|---|---|---|---|---|---|");
for (const r of rows) {
  md.push(`| ${r.z} | ${r.name} | ${f1(r.dayFrom)}–${f1(r.dayTo)} | ${r.levelFrom}–${r.levelTo} | ${f1(r.hi)} / ${f1(r.spawn)} | ${r.gen} | ${f1(r.energyPerOrder)} | ${r.orders} (${r.ordersPerDay.toFixed(0)}) | ${r.coins} | ${r.furniture}, ${r.furnitureBudget} | ${r.chainsOpen} | ${r.newChain} | ${r.mechanic} |`);
}
md.push("");
md.push("## Каркас истории");
md.push("");
md.push("Сквозная линия: «Кафе — это люди. Собери их снова». Акт 1 — Лена восстанавливает бабушкино кафе и находит");
md.push("снимок компании завсегдатаев. Акт 2 — улица оживает, люди со снимка возвращаются по одному, над кварталом");
md.push("нависает продажа. Акт 3 — праздник в гавани спасает квартал; Лена пишет маме первой, и мама приезжает.");
md.push("Каждая зона — 4–6 сцен (открытие зоны, середина, заказ героя, завершение).");
md.push("");
md.push("| # | Акт | Зона | О чём |");
md.push("|---|---|---|---|");
for (const r of rows) md.push(`| ${r.z} | ${r.act} | ${r.name} | ${r.story} |`);
md.push("");
md.push("## После истории");
md.push("");
md.push("- Бесконечный режим: заказы из всех цепочек, награда растёт, перекраска комнат (2–3 стиля на мебель).");
md.push("- События по календарю на 12 месяцев: 8–12 тем, у каждой короткая цепочка, очки и ступени наград с декором.");
md.push("- Альбом: предметы цепочек плюс декор событий, награды за полные наборы.");

const text = md.join("\n") + "\n";
if (process.argv.includes("--write")) writeFileSync(new URL("../docs/tablica-progressii.md", import.meta.url), text);
else if (!process.argv.includes("--check")) console.log(text);
if (process.argv.includes("--check")) {
  for (const f of fails) console.log("FAIL " + f);
  if (!fails.length) console.log(`Таблица прогрессии: правило темпа соблюдено (${totalDays.toFixed(0)} дн., ${ZONES} зон)`);
  process.exit(fails.length ? 1 : 0);
}
