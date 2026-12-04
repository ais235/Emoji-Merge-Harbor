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
import { STORY_ZONES, orderTierGap } from "../src/orderCeiling";

// ── Модель игрока ────────────────────────────────────────────────────────────
/** Энергии в сутки: 3 захода до пустой (60 × 3) плюс восстановление во время игры. */
const ENERGY_PER_DAY = 300;
/** Цель — 90 дней основной истории. */
const TARGET_DAYS = 90;

// ── Темп ─────────────────────────────────────────────────────────────────────
const ZONES = STORY_ZONES;
/** Дни на зону: первые зоны короткие (зацепить), дальше растут до потолка. */
const zoneDays = (z: number) => Math.min(4.8, 0.6 + 0.3 * (z - 1));
/** Правило: новая зона не реже раза в 5 дней. */
const MAX_DAYS_PER_ZONE = 5;

/**
 * Средняя ступень выдачи генератора: растёт ровно от 1 до 7 за всю игру и никогда не падает.
 * Дробная: 3,4 = генератор даёт 3-ю ступень, а с шансом 40% — 4-ю. Так и устроены уровни
 * генераторов в жанре: каждый уровень поднимает шанс ступени повыше.
 */
const spawnTier = (z: number) => 1 + (6 * (z - 1)) / (ZONES - 1);
/**
 * Разрыв «потолок заказа − выдача»: от 2 до 4 ступеней, в начале растёт быстрее. Формула — та же,
 * по которой игра считает потолок заказов (`src/orderCeiling.ts`), а не её копия.
 */
const gap = (z: number) => orderTierGap(z);
/**
 * Потолок ступени в заказах — дробный, до 11 из 12 (12-я — для коллекции и мебели финала зоны).
 * 7,4 = заказы просят до 7-й ступени, а 40% заказов — уже 8-ю. Новая верхняя ступень входит в
 * заказы постепенно, по мере обставки зоны, а не скачком: иначе цена заказа удваивается в один день.
 */
const orderMaxTier = (z: number) => Math.min(11, spawnTier(z) + gap(z));
/** Уровень генератора для показа: каждые +0,5 к средней выдаче — новый уровень. */
const generatorLevel = (z: number) => 1 + Math.floor((spawnTier(z) - 1) * 2);
/** Заказов в день, к которым стремимся: в первые дни игрок сдаёт много (короткие заказы), к концу — меньше, но крупнее. */
const ordersPerDayTarget = (z: number) => 72 - (50 * (z - 1)) / (ZONES - 1);

/** Монеты за заказ (среднее) и доля дохода на мебель зоны; остальное — генераторы, склад, перекраска. */
const coinsPerOrder = (z: number) => Math.round(24 * 1.11 ** (z - 1));
const FURNITURE_SHARE = 0.65;
/** Уровней игрока на зону: ~4 → всего ~100. */
const LEVELS_PER_ZONE = 4;

// ── Контент ──────────────────────────────────────────────────────────────────
type Zone = { name: string; act: 1 | 2 | 3; furniture: number; story: string };
/** Акт 1 — кафе (9 нынешних комнат). Акт 2 — улица. Акт 3 — гавань и праздник. */
const ZONE_LIST: Zone[] = [
  { act: 1, name: "Основной зал", furniture: 8, story: "Лена приезжает в бабушкино кафе. Первые гости, сосед Том." },
  { act: 1, name: "Кухня", furniture: 8, story: "Бабушкина книжка рецептов: первые страницы. Незнакомка у окна." },
  { act: 1, name: "Спальня", furniture: 8, story: "След от рамки на обоях. Чья фотография здесь висела?" },
  { act: 1, name: "Ванная", furniture: 11, story: "Том перебирает трубы и рассказывает, каким было кафе раньше." },
  { act: 1, name: "Терраса", furniture: 9, story: "Незнакомка называется: Вера, бабушкина подруга и совладелица." },
  { act: 1, name: "Кабинет", furniture: 11, story: "Неотправленное письмо Вере — приглашение на открытие — и ключ." },
  { act: 1, name: "Бар / лаунж", furniture: 8, story: "Граммофон. Вера рассказывает о вечерах, когда здесь танцевали." },
  { act: 1, name: "Чердак", furniture: 8, story: "Сейф: фотография компании у двери кафе и записка «Собери их снова»." },
  { act: 1, name: "Сад", furniture: 8, story: "Яблоня из первого года. Кафе открыто — конец акта 1, на снимке ещё шесть лиц." },
  { act: 2, name: "Мастерская Тома", furniture: 10, story: "Гараж Тома когда-то был мастерской, где чинили мебель для кафе." },
  { act: 2, name: "Цветочная лавка", furniture: 10, story: "Вера решает остаться и открыть лавку напротив. Второе лицо со снимка — флорист Нина." },
  { act: 2, name: "Пекарня", furniture: 11, story: "Пекарь Гриша со снимка: утерянные страницы книжки рецептов у него." },
  { act: 2, name: "Почта", furniture: 11, story: "Почтальонша Зоя знает, почему письмо Вере так и не ушло." },
  { act: 2, name: "Музыкальный клуб", furniture: 11, story: "Музыкант Лев, хозяин граммофона, играет снова." },
  { act: 2, name: "Библиотека", furniture: 12, story: "Детские книги с именем мамы Лены. Лена понимает: мама тоже росла здесь." },
  { act: 2, name: "Сквер с фонтаном", furniture: 12, story: "Улица оживает. Письмо из мэрии: квартал хотят продать под застройку." },
  { act: 2, name: "Рынок", furniture: 12, story: "Чтобы квартал оставили, нужно доказать, что он живой: праздник улицы." },
  { act: 3, name: "Набережная", furniture: 12, story: "Праздник решено провести в гавани. Старая набережная заросла." },
  { act: 3, name: "Лодочная станция", furniture: 12, story: "Капитан Ося со снимка. Его лодка — та самая, что на фото у пристани." },
  { act: 3, name: "Рыбный ряд", furniture: 12, story: "Шестое лицо со снимка — повариха Тамара. Её уха была в меню кафе." },
  { act: 3, name: "Маяк", furniture: 12, story: "Смотритель маяка хранил бабушкины письма маме Лены. Ни одно не отправлено." },
  { act: 3, name: "Летний кинотеатр", furniture: 12, story: "Лена пишет маме первой — не дожидаясь, как не дождались бабушка и Вера." },
  { act: 3, name: "Пирс", furniture: 12, story: "Подготовка праздника. Мама отвечает: «Я приеду»." },
  { act: 3, name: "Площадь гавани", furniture: 12, story: "Праздник. Мэрия отзывает продажу: квартал живой." },
  { act: 3, name: "Маяк ночью", furniture: 12, story: "Финал: мама на празднике, вся компания со снимка в сборе. Новый снимок у двери кафе." },
];

/** Цепочки: новая раз в 1–2 зоны. Номер = порядок появления. Первые 9 — нынешние, удлинённые до 12 ступеней. */
const CHAIN_INTRO: Record<number, string> = {
  1: "Чай и сервировка", 2: "Овощи → ужин", 3: "Уют и сон", 5: "Свежесть", 6: "Зелень",
  7: "Заметки → проект", 8: "Напитки", 9: "Урожай", 11: "Букеты", 12: "Выпечка", 13: "Письма и посылки",
  15: "Книги", 18: "Морские находки", 21: "Огни", 23: "Праздничное",
};
/** «Мистика» с чердака уходит в событийные цепочки — в основную линию она не просится. */
const CHAIN_LEN = 12;

/** Механики и препятствия: по одной новинке не реже чем раз в 3 зоны. */
const MECHANIC_INTRO: Record<number, string> = {
  1: "слияние, ящики, паутина",
  2: "склад на 2 слота, продажа предмета",
  3: "уровни генераторов",
  4: "заказы из двух цепочек",
  6: "пузырь (копия при слиянии)",
  7: "лёд: клетку вскрывает слияние рядом дважды",
  9: "ежедневные задания из пула, альбом коллекции",
  10: "заказы от героев сюжета",
  12: "заказ из трёх цепочек",
  13: "срочный заказ с таймером",
  15: "сундук-сейф: открывается ключом из цепочки",
  17: "генератор второго уровня даёт вторую цепочку",
  19: "корзина: слияние 5 одинаковых даёт 2 следующих",
  21: "ночные заказы (вечерние гости, выше награда)",
  23: "праздничный заказ: 4 предмета, большая награда",
  25: "после финала — бесконечный режим, перекраска комнат",
};

// ── Расчёт ───────────────────────────────────────────────────────────────────
type Row = {
  z: number; name: string; act: number; days: number; dayFrom: number; dayTo: number;
  levelFrom: number; levelTo: number; hi: number; lo: number; gen: number; spawn: number;
  energyPerOrder: number; orders: number; ordersPerDay: number; coins: number; furniture: number;
  furnitureBudget: number; chainsOpen: number; newChain: string; mechanic: string; story: string;
};

const rows: Row[] = [];
let day = 0, chainsOpen = 0;
for (let z = 1; z <= ZONES; z++) {
  const zone = ZONE_LIST[z - 1]!;
  const days = zoneDays(z);
  const hi = orderMaxTier(z), lo = Math.max(2, hi - 3);
  const gen = generatorLevel(z), spawn = spawnTier(z);
  // Средняя цена предмета заказа в энергии: ступени заказа равномерно в окне [lo, hi], цена 2^(L − выдача), не меньше 1.
  let avg = 0;
  const STEPS = 300;
  for (let i = 0; i < STEPS; i++) avg += 2 ** Math.max(0, lo + ((i + 0.5) / STEPS) * (hi - lo) - spawn);
  avg /= STEPS;
  const unitsPerOrder = 1.2 + (0.8 * (z - 1)) / (ZONES - 1);
  const energyPerOrder = avg * unitsPerOrder;
  const energy = days * ENERGY_PER_DAY;
  const orders = Math.round(energy / energyPerOrder);
  const coins = coinsPerOrder(z);
  if (CHAIN_INTRO[z]) chainsOpen++;
  rows.push({
    z, name: zone.name, act: zone.act, days, dayFrom: day, dayTo: day + days,
    levelFrom: 1 + LEVELS_PER_ZONE * (z - 1), levelTo: LEVELS_PER_ZONE * z,
    hi, lo, gen, spawn, energyPerOrder, orders, ordersPerDay: orders / days, coins,
    furniture: zone.furniture, furnitureBudget: Math.round((orders * coins * FURNITURE_SHARE) / 10) * 10,
    chainsOpen, newChain: CHAIN_INTRO[z] ?? "", mechanic: MECHANIC_INTRO[z] ?? "", story: zone.story,
  });
  day += days;
}

// ── Проверка правила темпа ───────────────────────────────────────────────────
const fails: string[] = [];
const totalDays = rows.at(-1)!.dayTo;
if (totalDays < TARGET_DAYS * 0.95) fails.push(`основная история ${totalDays.toFixed(0)} дн. < ${TARGET_DAYS}`);
for (const r of rows) {
  if (r.days > MAX_DAYS_PER_ZONE) fails.push(`зона ${r.z} длится ${r.days} дн. > ${MAX_DAYS_PER_ZONE}`);
  const target = ordersPerDayTarget(r.z);
  if (r.ordersPerDay < target * 0.7 || r.ordersPerDay > target * 1.4)
    fails.push(`зона ${r.z}: ${r.ordersPerDay.toFixed(0)} заказов в день — вне 0,7…1,4 от цели ${target.toFixed(0)}`);
  // Новое в зоне: мебель есть всегда; плюс цепочка, механика или ступень генератора — хотя бы раз в 3 зоны.
}
for (let z = 1; z <= ZONES - 2; z++) {
  const win = rows.slice(z - 1, z + 2);
  if (!win.some((r, i) => r.newChain || r.mechanic || (i > 0 && r.gen > win[i - 1]!.gen) || (i > 0 && r.hi > win[i - 1]!.hi)))
    fails.push(`зоны ${z}–${z + 2}: ни новой цепочки, ни механики, ни роста генератора или потолка`);
}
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
md.push(`- Основная история: **${f1(totalDays)} дня** у игрока, который заходит 3 раза в день (${ENERGY_PER_DAY} энергии в сутки).`);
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
md.push("- **Мебель, бюджет** — сколько монет игрок заработает в зоне и отдаст на её мебель (65% дохода; остальное — генераторы, склад, перекраска).");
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
