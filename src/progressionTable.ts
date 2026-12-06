/**
 * Модель таблицы прогрессии (этап 0 плана docs/plan-dolgaya-igra.md) — источник правды для
 * темпа игры. Отсюда берут числа и игра (открытие зон, мебель, опыт и монеты за заказ — этап 1,
 * шаг 7), и `scripts/progression-plan.ts`, который печатает таблицу `docs/tablica-progressii.md`
 * и проверяет правило темпа, и бот карьеры, который сверяет с ней настоящую экономику.
 * Числа не подбираются руками: правка параметра пересчитывает всю таблицу.
 */

import { ENERGY_MAX_DEFAULT, ENERGY_ORDER_COMPLETE_BONUS, expectedOrderUnits, generatorUpgradeCost } from "./gameBalance";
import { META_UPGRADES } from "./metaUpgrades";
import type { Upgrade } from "./types";

// ── Модель игрока ────────────────────────────────────────────────────────────
/** Заходов в день: каждый — до пустой энергии. */
export const SESSIONS_PER_DAY = 3;
/**
 * Улучшения магазина таблица берёт из того же списка, что игра (`META_UPGRADES`), и «покупает» их
 * по ходу зон из свободных монет — так же, как бот карьеры: сначала генераторы, потом самое
 * дешёвое доступное улучшение. Раньше здесь считалось, что улучшение куплено в день открытия по
 * уровню, а бот брал его на 5–16 уровней позже, и ранние зоны в таблице выходили короче (05.12.2026).
 */
type ShopEffects = { energyMax: number; freeSpawn: number; income: number; bonusChance: number };
const shopEffects = (owned: readonly Upgrade[]): ShopEffects => {
  const sum = (t: Upgrade["effectType"]) => owned.filter((u) => u.effectType === t).reduce((s, u) => s + u.effectValue, 0);
  return { energyMax: ENERGY_MAX_DEFAULT + sum("energy_max"), freeSpawn: sum("free_spawn_chance"), income: sum("income_bonus"), bonusChance: sum("bonus_chance") };
};
/** Доля тапов, которые выдают ресурс вместо предмета цепочки (`GENERATOR_RESOURCE_DROP_CHANCE` в types.ts). */
export const RESOURCE_DROP_CHANCE = 0.07;
/**
 * Энергии в сутки: 3 захода до пустой, каждый заказ возвращает ENERGY_ORDER_COMPLETE_BONUS.
 * Раньше здесь стояло 300 без возврата и без улучшений, а бот карьеры тратил 400–550 —
 * и проходил 25 зон за 49 дней вместо 88 (05.12.2026). Восстановление во время игры по замеру
 * бота почти не добавляет: заказы быстрые, а +1 капает раз в 2 минуты.
 * Возврат замыкается сам на себя: E = база + бонус·(E / цена заказа) → E = база / (1 − бонус / цена).
 */
export const energyPerDay = (energyMax: number, energyPerOrder: number) =>
  (SESSIONS_PER_DAY * energyMax) / (1 - ENERGY_ORDER_COMPLETE_BONUS / Math.max(ENERGY_ORDER_COMPLETE_BONUS + 0.5, energyPerOrder));
/** Цель — 90 дней основной истории. */
export const TARGET_DAYS = 90;

// ── Темп ─────────────────────────────────────────────────────────────────────
export const ZONES = 25;
/**
 * Дни на зону: первые зоны короткие (зацепить), дальше растут до потолка. Потолок 4,2, а не 4,8:
 * комната в таблице занимает всю зону, и при 4,8 у живого игрока (бот карьеры) на уровень
 * и последнюю дорогую вещь оставалось 0,2 дня до правила «не больше 5» (05.12.2026).
 */
export const zoneDays = (z: number) => Math.min(4.2, 0.6 + 0.4 * (z - 1));
/** Правило: новая зона не реже раза в 5 дней. */
export const MAX_DAYS_PER_ZONE = 5;

/**
 * Средняя ступень выдачи генератора: растёт ровно от 1 до 7 за всю игру и никогда не падает.
 * Дробная: 3,4 = генератор даёт 3-ю ступень, а с шансом 40% — 4-ю. Так и устроены уровни
 * генераторов в жанре: каждый уровень поднимает шанс ступени повыше.
 */
export const spawnTier = (z: number) => 1 + (6 * (z - 1)) / (ZONES - 1);
/**
 * Разрыв «потолок заказа − выдача»: от 2 до 4 ступеней, в начале растёт быстрее. Формула — та же,
 * по которой игра считает потолок заказов (`src/orderCeiling.ts`), а не её копия.
 */
/**
 * Рост разрыва к концу. Было 2 (разрыв 2 → 4): когда таблица стала учитывать бесплатный спавн из
 * магазина, поздние заказы вышли по 8–9 энергии вместо задуманных 13–14 (05.12.2026). При 2,5 разрыв 2 → 4,5.
 */
export const GAP_K = 2.5;
export const gap = (z: number) => {
  const t = Math.min(1, Math.max(0, (z - 1) / (ZONES - 1)));
  return 2 + GAP_K * Math.sqrt(t);
};
/**
 * Потолок ступени в заказах — дробный, до 11 из 12 (12-я — для коллекции и мебели финала зоны).
 * 7,4 = заказы просят до 7-й ступени, а 40% заказов — уже 8-ю. Новая верхняя ступень входит в
 * заказы постепенно, по мере обставки зоны, а не скачком: иначе цена заказа удваивается в один день.
 */
export const orderMaxTier = (z: number) => Math.min(11, spawnTier(z) + gap(z));
/** Уровень генератора для показа: каждые +0,5 к средней выдаче — новый уровень. */
export const generatorLevel = (z: number) => 1 + Math.floor((spawnTier(z) - 1) * 2);
/**
 * Заказов в день, к которым стремимся: в первые дни игрок сдаёт много (короткие заказы), к концу — меньше,
 * но крупнее. Задано ценой заказа: от 300/72 до 300/22 энергии, ровно по зонам (было 72 → 22 заказа при
 * 300 энергии в сутки; с настоящим запасом энергии считать от заказов уже нельзя).
 */
export const targetEnergyPerOrder = (z: number) => 300 / 72 + ((300 / 22 - 300 / 72) * (z - 1)) / (ZONES - 1);
export const ordersPerDayTarget = (z: number, energy: number) => energy / targetEnergyPerOrder(z);

/** Монеты за заказ (среднее) и доля дохода на мебель зоны; остальное — генераторы, склад, перекраска. */
export const coinsPerOrder = (z: number) => Math.round(24 * 1.11 ** (z - 1));
export const FURNITURE_SHARE = 0.6;
/**
 * Доля мебели: в кафе 0,6, к 15-й зоне растёт до 0,7 и дальше держится. На улице и в гавани магазин
 * открывает улучшения реже, и при прежних 0,65 свободные монеты копились десятками тысяч: в день
 * нового уровня бот покупал всю открывшуюся мебель разом, а потом сидел день без покупок. В кафе
 * меньшая доля — потому что там бот ещё докупает генераторы новых цепочек и склад (05.12.2026).
 */
export const FURNITURE_SHARE_LATE = 0.7;
export const furnitureShare = (z: number) =>
  FURNITURE_SHARE + (FURNITURE_SHARE_LATE - FURNITURE_SHARE) * Math.min(1, Math.max(0, (z - 9) / 6));
/** Уровней игрока на зону: ~4 → всего ~100. */
export const LEVELS_PER_ZONE = 4;

// ── Контент ──────────────────────────────────────────────────────────────────
export type Zone = { name: string; act: 1 | 2 | 3; furniture: number; story: string };
/** Акт 1 — кафе (9 нынешних комнат). Акт 2 — улица. Акт 3 — гавань и праздник. */
export const ZONE_LIST: Zone[] = [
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
export const CHAIN_INTRO: Record<number, string> = {
  1: "Чай и сервировка", 2: "Овощи → ужин", 3: "Уют и сон", 5: "Свежесть", 6: "Зелень",
  7: "Заметки → проект", 8: "Напитки", 9: "Урожай", 11: "Букеты", 12: "Выпечка", 13: "Письма и посылки",
  15: "Книги", 18: "Морские находки", 21: "Огни", 23: "Праздничное",
};
/** «Мистика» с чердака уходит в событийные цепочки — в основную линию она не просится. */
export const CHAIN_LEN = 12;

/** Механики и препятствия: по одной новинке не реже чем раз в 3 зоны. */
export const MECHANIC_INTRO: Record<number, string> = {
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
export type Row = {
  z: number; name: string; act: number; days: number; dayFrom: number; dayTo: number;
  levelFrom: number; levelTo: number; hi: number; lo: number; gen: number; spawn: number;
  energyPerOrder: number; energyPerDay: number; orders: number; ordersPerDay: number; coins: number; furniture: number;
  furnitureBudget: number; shopBought: number; chainsOpen: number; newChain: string; mechanic: string; story: string;
};

/** Строки таблицы: зона за зоной, по модели выше. */
export const TABLE_ROWS: Row[] = [];
const rows = TABLE_ROWS;
let day = 0, chainsOpen = 0, prevGen = 1, spare = 0, prevGenSpend = 0;
const owned: Upgrade[] = [];
const shopLeft = META_UPGRADES.slice().sort((a, b) => a.cost - b.cost);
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
  // Предметов в заказе — как у игры (доли сложности по уровню), в среднем по уровням зоны.
  const levelFrom = 1 + LEVELS_PER_ZONE * (z - 1);
  let unitsPerOrder = 0;
  for (let l = levelFrom; l < levelFrom + LEVELS_PER_ZONE; l++) unitsPerOrder += expectedOrderUnits(l) / LEVELS_PER_ZONE;
  // Тап без энергии (улучшения магазина) удешевляет заказ, тап с ресурсом вместо предмета — удорожает.
  const fx = shopEffects(owned);
  const energyPerOrder = (avg * unitsPerOrder * (1 - fx.freeSpawn)) / (1 - RESOURCE_DROP_CHANCE);
  const perDay = energyPerDay(fx.energyMax, energyPerOrder);
  const energy = days * perDay;
  const orders = Math.round(energy / energyPerOrder);
  const coins = coinsPerOrder(z);
  // Генераторы: подтянуть открытые цепочки до уровня зоны, а новую — догнать с 1-го уровня
  // (на поздних зонах это десятки тысяч; раньше таблица считала только подъём старых).
  let genSpend = 0;
  for (let L = prevGen; L < gen; L++) genSpend += generatorUpgradeCost(L) * chainsOpen;
  if (CHAIN_INTRO[z]) { chainsOpen++; for (let L = 1; L < gen; L++) genSpend += generatorUpgradeCost(L); }
  prevGen = gen;
  // Монеты зоны с доходом и «щедрыми гостями» из магазина. Генераторы берутся сверху, остаток делится
  // между мебелью и магазином. Раньше бюджет мебели считался без прибавок магазина, и к концу у бота
  // копились сотни тысяч.
  const income = orders * coins * (1 + fx.income) * (1 + fx.bonusChance);
  // Генератор растёт раз в две зоны: трату делим поровну на две, иначе цены мебели скачут через зону вдвое.
  const free = Math.max(0, income - (genSpend + prevGenSpend) / 2);
  prevGenSpend = genSpend;
  spare += free * (1 - furnitureShare(z));
  const levelTo = LEVELS_PER_ZONE * z;
  for (let i = 0; i < shopLeft.length; ) {
    const u = shopLeft[i]!;
    if (u.requiredLevel <= levelTo && u.cost <= spare) { spare -= u.cost; owned.push(u); shopLeft.splice(i, 1); }
    else i++;
  }
  rows.push({
    z, name: zone.name, act: zone.act, days, dayFrom: day, dayTo: day + days,
    levelFrom: 1 + LEVELS_PER_ZONE * (z - 1), levelTo: LEVELS_PER_ZONE * z,
    hi, lo, gen, spawn, energyPerOrder, energyPerDay: perDay, orders, ordersPerDay: orders / days, coins,
    furniture: zone.furniture, furnitureBudget: Math.round((free * furnitureShare(z)) / 10) * 10, shopBought: owned.length,
    chainsOpen, newChain: CHAIN_INTRO[z] ?? "", mechanic: MECHANIC_INTRO[z] ?? "", story: zone.story,
  });
  day += days;
}

// ── Что берёт игра ───────────────────────────────────────────────────────────
/**
 * Комнаты кафе (`HUB_ZONES`) — первые девять строк таблицы, по порядку. Новые зоны придут
 * пакетами контента (этап 2) и займут следующие строки.
 */
export const CAFE_ZONES = 9;

/** Уровень игрока, на котором открывается зона `z` (1…25). */
/**
 * Уровень, на котором открывается комната зоны: последний уровень прошлой зоны — тот же, на котором
 * открываются последние вещи прошлой комнаты (мебель зоны — `furnitureLevelWindow`). Так в последней
 * открытой комнате всегда есть вещь на уровень выше, и состояния «всё обставлено, а следующая
 * закрыта» не бывает. Раньше комната открывалась уровнем позже: зал выкупали на 2-м уровне и три
 * уровня ждали кухню (отзыв 06.12.2026), бот карьеры насчитал так 1300–3400 заказов за игру.
 */
export function zoneUnlockLevel(z: number): number {
  const row = Math.min(ZONES, Math.max(1, z));
  return row === 1 ? 1 : TABLE_ROWS[row - 1]!.levelFrom - 1;
}

/** Уровни мебели зоны: от открытия комнаты до открытия следующей включительно. */
export function furnitureLevelWindow(z: number): { from: number; to: number } {
  const r = TABLE_ROWS[Math.min(ZONES, Math.max(1, z)) - 1]!;
  return { from: zoneUnlockLevel(z), to: r.levelTo };
}

/** Строка таблицы, в которой игрок этого уровня (уровни после последней — последняя строка). */
export function tableRowForLevel(level: number): Row {
  const z = Math.min(ZONES, Math.max(1, Math.ceil(level / LEVELS_PER_ZONE)));
  return TABLE_ROWS[z - 1]!;
}

/**
 * Опыт за заказ в среднем — столько же, сколько монет (24 в первой зоне, ~290 в последней):
 * одна шкала на оба числа, и рост опыта за заказ идёт вместе с ростом цены уровня.
 */
export function tableXpPerOrder(level: number): number {
  return tableRowForLevel(level).coins;
}

/** Опыт до следующего уровня: заказы зоны делятся на её 4 уровня. */
export function tableXpForLevel(level: number): number {
  const r = tableRowForLevel(level);
  return Math.round(((r.orders / LEVELS_PER_ZONE) * r.coins) / 10) * 10;
}
