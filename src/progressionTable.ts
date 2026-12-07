/**
 * Модель таблицы прогрессии (этап 0 плана docs/plan-dolgaya-igra.md) — источник правды для
 * темпа игры. Отсюда берут числа и игра (открытие зон, мебель, опыт и монеты за заказ — этап 1,
 * шаг 7), и `scripts/progression-plan.ts`, который печатает таблицу `docs/tablica-progressii.md`
 * и проверяет правило темпа, и бот карьеры, который сверяет с ней настоящую экономику.
 * Числа не подбираются руками: правка параметра пересчитывает всю таблицу.
 */

import {
  ENERGY_MAX_DEFAULT,
  ENERGY_ORDER_COMPLETE_BONUS,
  ENERGY_REGEN_INTERVAL_MS,
  expectedOrderUnits,
  generatorLevelStats,
  generatorTapYield,
  generatorUpgradeCost,
  maxGeneratorLevelForChain,
  maxGeneratorLevelForPlayer,
  minOrderTierForGeneratorLevel,
} from "./gameBalance";
import { DAILY_QUESTS, DAILY_REWARDS, WEEKLY_QUEST } from "./dailyQuests";
import { RECONSTRUCTION_STAGES } from "./reconstruction";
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
 * и проходил 25 зон за 49 дней вместо 88 (05.12.2026).
 * Сверху — энергия бонуса входа (в среднем за неделю) и восстановление во время игры: +1 раз в
 * 2 минуты, а заказ занимает ~1 минуту (тапы, слияния, сдача). Без них бот карьеры получал на 6–13%
 * больше энергии, чем таблица, и шёл быстрее её на 10 дней (06.12.2026).
 * Возврат замыкается сам на себя: E = база + (бонус + восстановление)·(E / цена заказа) →
 * E = база / (1 − (бонус + восстановление) / цена).
 */
export const LOGIN_ENERGY_PER_DAY = Object.values(DAILY_REWARDS).reduce((s, r) => s + r.energy, 0) / Object.keys(DAILY_REWARDS).length;
/** Секунды живого игрока на тап, слияние и сдачу заказа — те же, что у бота карьеры. */
export const TAP_S = 1.0, MERGE_S = 1.5, DELIVER_S = 3;
/** Энергии, восстановленной за время одного заказа: `taps` тапов генератора, `units` предметов в заказе. */
export const regenPerOrder = (taps: number, units: number) =>
  ((DELIVER_S + taps * TAP_S + Math.max(0, taps - units) * MERGE_S) * 1000) / ENERGY_REGEN_INTERVAL_MS;
export const energyPerDay = (energyMax: number, energyPerOrder: number, regen = 0) =>
  (SESSIONS_PER_DAY * energyMax + LOGIN_ENERGY_PER_DAY) /
  (1 - (ENERGY_ORDER_COMPLETE_BONUS + regen) / Math.max(ENERGY_ORDER_COMPLETE_BONUS + regen + 0.5, energyPerOrder));
/** Цель — 90 дней основной истории. */
export const TARGET_DAYS = 90;

// ── Темп ─────────────────────────────────────────────────────────────────────
export const ZONES = 25;
/**
 * Дни на зону: первые зоны короткие (зацепить), дальше растут до потолка. Потолок 3,9: уровень поздней
 * зоны идёт чуть меньше дня, и у бота карьеры не выпадают дни без единой новинки (при 4,2 уровень шёл
 * 1,05 дня, и за игру набиралось 6–8 пустых дней). Ранние зоны растут быстрее (+0,55 за зону), чтобы
 * история осталась ~86 днями (06.12.2026). Раньше: потолок 4,2, а не 4,8 — комната занимает всю зону,
 * и при 4,8 на уровень и последнюю дорогую вещь оставалось 0,2 дня до правила «не больше 5» (05.12.2026).
 */
export const zoneDays = (z: number) => Math.min(3.9, 0.6 + 0.55 * (z - 1));
/** Правило: новая зона не реже раза в 5 дней. */
export const MAX_DAYS_PER_ZONE = 5;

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
 * Окно ступеней заказа по цепочке — одно на игру и таблицу (`src/orderCeiling.ts` берёт его отсюда):
 *   потолок = средняя выдача генератора цепочки + разрыв точки истории; дробный: 7,4 — заказы
 *             просят до 7-й ступени, а 40% заказов уже 8-ю, новая ступень входит постепенно;
 *   сверху    — не выше «собирал в этой цепочке» + 1 и не выше предпоследней ступени;
 *   снизу     — 2 и на ступень выше того, что генератор выдаёт тапом.
 */
export const ORDER_MIN_TIER = 2;

export function chainOrderCeiling(genLevel: number, zoneProgress: number): number {
  return generatorLevelStats(genLevel).avgTier + gap(zoneProgress);
}

export type ChainOrderWindowInput = {
  genLevel: number;
  /** Число предметов цепочки, которые можно сливать (без генератора). */
  chainLength: number;
  /** Самая высокая ступень цепочки, которую игрок уже собирал или видит на поле. */
  seenTier: number;
  zoneProgress: number;
  /**
   * Бросок 0…1 за дробную часть потолка. Без броска (подсчёт слотов, замена повторов)
   * верхняя неполная ступень входит в окно целиком: пул шире, а реже её просит сам бросок.
   */
  roll?: number;
};

export function chainOrderWindow(w: ChainOrderWindowInput): { min: number; max: number; ceiling: number } {
  const ceiling = chainOrderCeiling(w.genLevel, w.zoneProgress);
  const whole = Math.floor(ceiling);
  const frac = ceiling - whole;
  const partial = frac > 1e-9 && (w.roll === undefined || w.roll < frac) ? 1 : 0;
  const top = Math.max(ORDER_MIN_TIER, w.chainLength - 1);
  const max = Math.min(whole + partial, Math.max(1, w.seenTier) + 1, top);
  const min = Math.max(ORDER_MIN_TIER, minOrderTierForGeneratorLevel(w.genLevel));
  return { min, max: Math.max(min, max), ceiling };
}

/** Уровень генераторов на уровне игрока: игрок поднимает их, как только позволяет потолок. */
export const generatorLevelAt = (level: number) => Math.min(maxGeneratorLevelForPlayer(level), maxGeneratorLevelForChain(CHAIN_LEN));

/**
 * Энергия на предмет заказа без магазина — ровно как платит игрок: ступень L равновероятна в окне
 * цепочки, предмет стоит 2^(L−1) единиц, генератор выдаёт за тап `generatorTapYield`. Раньше
 * таблица считала по своей гладкой выдаче (+0,25 ступени за зону) и окну «потолок − 3», а игра
 * поднимает генератор раз в 8 уровней: в зонах 11–12, 15–16 и 24 заказ у бота карьеры выходил на
 * 15–25% дороже таблицы, и комнаты шли по 5,3–5,7 дня (06.12.2026).
 */
export function orderItemEnergy(genLevel: number, zoneProgress: number): number {
  const avgIn = (roll: number) => {
    const w = chainOrderWindow({ genLevel, chainLength: CHAIN_LEN, seenTier: 99, zoneProgress, roll });
    let s = 0;
    for (let L = w.min; L <= w.max; L++) s += 2 ** (L - 1);
    return s / (w.max - w.min + 1);
  };
  const frac = chainOrderCeiling(genLevel, zoneProgress) % 1;
  return (frac * avgIn(0) + (1 - frac) * avgIn(1)) / generatorTapYield(genLevel);
}

/**
 * Заказов в день, к которым стремимся: в первые дни игрок сдаёт много (короткие заказы), к концу — меньше,
 * но крупнее. Задано ценой заказа: от 300/72 до 300/22 энергии, ровно по зонам (было 72 → 22 заказа при
 * 300 энергии в сутки; с настоящим запасом энергии считать от заказов уже нельзя).
 * Кривая чуть выпуклая (степень 0,8): цена заказа растёт быстрее в начале — на 9-м уровне генератор
 * впервые поднимается на ступень и нижняя ступень заказов вместе с ним (06.12.2026; было ровно по зонам,
 * пока таблица считала цену заказа по своей гладкой модели, а не по окну игры).
 */
export const targetEnergyPerOrder = (z: number) => 300 / 72 + (300 / 22 - 300 / 72) * ((z - 1) / (ZONES - 1)) ** 0.8;
export const ordersPerDayTarget = (z: number, energy: number) => energy / targetEnergyPerOrder(z);

/** Монеты за заказ (среднее) и доля дохода на мебель зоны; остальное — генераторы, склад, перекраска. */
export const coinsPerOrder = (z: number) => Math.round(24 * 1.11 ** (z - 1));
export const FURNITURE_SHARE = 0.6;
/**
 * Доля мебели: в кафе 0,6, к 15-й зоне 0,65 и дальше держится. Было 0,7: остаток копился у бота
 * сотней тысяч без дела, а поздние улучшения магазина стоили 6,5–17 тыс. и покупались в день
 * уровня. Теперь остаток уходит в магазин, который дороже (`LATE_SHOP_COST`), и покупки идут и между
 * уровнями (06.12.2026). Раньше: 0,7. На улице и в гавани магазин
 * открывает улучшения реже, и при прежних 0,65 свободные монеты копились десятками тысяч: в день
 * нового уровня бот покупал всю открывшуюся мебель разом, а потом сидел день без покупок. В кафе
 * меньшая доля — потому что там бот ещё докупает генераторы новых цепочек и склад (05.12.2026).
 */
export const FURNITURE_SHARE_LATE = 0.65;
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
  energyPerOrder: number; energyPerDay: number; orders: number; levelOrders: number[]; ordersPerDay: number; coins: number; furniture: number;
  furnitureBudget: number; shopBought: number; chainsOpen: number; newChain: string; mechanic: string; story: string;
};

/** Строки таблицы: зона за зоной, по модели выше. */
export const TABLE_ROWS: Row[] = [];
const rows = TABLE_ROWS;
/**
 * Трата на генераторы по зонам: подтянуть открытые цепочки до уровня зоны, а новую — догнать с 1-го
 * уровня (на поздних зонах это десятки тысяч; раньше таблица считала только подъём старых).
 */
const GEN_SPEND: number[] = [0];
{
  let chains = 0, prev = 1;
  for (let z = 1; z <= ZONES; z++) {
    const gen = generatorLevelAt(1 + LEVELS_PER_ZONE * (z - 1));
    let g = 0;
    for (let L = prev; L < gen; L++) g += generatorUpgradeCost(L) * chains;
    if (CHAIN_INTRO[z]) { chains++; for (let L = 1; L < gen; L++) g += generatorUpgradeCost(L); }
    prev = gen;
    GEN_SPEND[z] = g;
  }
  GEN_SPEND[ZONES + 1] = 0;
}
/** Монеты в день не с заказов — те же источники, что у бота карьеры. */
export const EXTRA_COINS_PER_DAY =
  LOGIN_COINS_PER_DAY() + DAILY_QUESTS.reduce((a, q) => a + q.reward, 0) + WEEKLY_QUEST.reward / 7;
function LOGIN_COINS_PER_DAY() { return Object.values(DAILY_REWARDS).reduce((a, r) => a + r.coins, 0) / Object.keys(DAILY_REWARDS).length; }
/** Награды целей восстановления кафе — все приходят в первой зоне. */
export const RECON_COINS = RECONSTRUCTION_STAGES.reduce((a, s) => a + s.rewardCoins, 0);
let day = 0, chainsOpen = 0, spare = 0;
const owned: Upgrade[] = [];
const shopLeft = META_UPGRADES.slice().sort((a, b) => a.cost - b.cost);
for (let z = 1; z <= ZONES; z++) {
  const zone = ZONE_LIST[z - 1]!;
  const days = zoneDays(z);
  // Генератор и окно заказа — на первом уровне зоны (для показа); цену считаем по каждому уровню.
  const gen = generatorLevelAt(1 + LEVELS_PER_ZONE * (z - 1)), spawn = generatorLevelStats(gen).avgTier;
  const hi = Math.min(CHAIN_LEN - 1, chainOrderCeiling(gen, z)), lo = Math.max(ORDER_MIN_TIER, minOrderTierForGeneratorLevel(gen));
  // Цена заказа — по уровням зоны: предметов в заказе (доли сложности по уровню), генератор (потолок
  // по уровню игрока) и точка истории (обставленные комнаты; к концу зоны начата и следующая).
  const levelFrom = 1 + LEVELS_PER_ZONE * (z - 1);
  // Тап без энергии (улучшения магазина) удешевляет заказ, тап с ресурсом вместо предмета — удорожает.
  const fx = shopEffects(owned);
  // Каждый уровень зоны длится четверть её дней, а заказов на нём — сколько влезет в эти дни при его
  // цене заказа. Раньше опыт делился на 4 уровня поровну, а цена заказа на уровне перед подъёмом
  // генераторов в 1,3 раза выше, чем сразу после: такие уровни шли у бота по 1,3 дня, и выпадали дни
  // без единой новинки (06.12.2026).
  const levelOrders: number[] = [];
  let energy = 0;
  for (let l = levelFrom; l < levelFrom + LEVELS_PER_ZONE; l++) {
    const zp = Math.min(ZONES, z + (l - levelFrom + 1.5) / LEVELS_PER_ZONE);
    const units = expectedOrderUnits(l);
    const raw = units * orderItemEnergy(generatorLevelAt(l), zp);
    const epo = (raw * (1 - fx.freeSpawn)) / (1 - RESOURCE_DROP_CHANCE);
    // Тапов на заказ — и бесплатные (магазин), и с ресурсом: время идёт на все.
    const e = (days / LEVELS_PER_ZONE) * energyPerDay(fx.energyMax, epo, regenPerOrder(raw / (1 - RESOURCE_DROP_CHANCE), units));
    energy += e;
    levelOrders.push(e / epo);
  }
  const orders = Math.round(levelOrders.reduce((a, x) => a + x, 0));
  const energyPerOrder = energy / orders, perDay = energy / days;
  const coins = coinsPerOrder(z);
  if (CHAIN_INTRO[z]) chainsOpen++;
  // Монеты зоны с доходом и «щедрыми гостями» из магазина. Генераторы берутся сверху, остаток делится
  // между мебелью и магазином. Раньше бюджет мебели считался без прибавок магазина, и к концу у бота
  // копились сотни тысяч.
  const income = orders * coins * (1 + fx.income) * (1 + fx.bonusChance);
  // Доход не с заказов — бонус входа, задания дня, недельное задание, а в первой зоне награды
  // восстановления кафе — целиком идёт в бюджет мебели: игрок тратит его в комнате, куда смотрит, а не в
  // магазине улучшений. До 07.12.2026 таблица его не видела: в зале это ~900 монет сверх 1650 с заказов,
  // мебель зала стоила 990, и игрок с 1-го по 5-й уровень держал 1000–1900 монет, а купить было нечего.
  // В расчёт магазина (spare) он не входит, поэтому поздний темп таблицы не меняется.
  const extra = days * EXTRA_COINS_PER_DAY + (z === 1 ? RECON_COINS : 0);
  // Генератор растёт раз в две зоны: трату делим поровну на две, иначе цены мебели скачут через зону вдвое.
  // Делим с зоной перед подъёмом, а не после: игрок платит за подъём сразу на уровне, где тот открылся
  // (81, 89, 97 — 16 цепочек по 7–8 тыс.), и копить на него надо заранее. Пока половина ложилась на
  // зону после подъёма, у бота на последние вещи Маяка и Маяка ночью не хватало монет (06.12.2026).
  const free = Math.max(0, income - (GEN_SPEND[z]! + GEN_SPEND[z + 1]!) / 2);
  spare += free * (1 - furnitureShare(z));
  const levelTo = LEVELS_PER_ZONE * z;
  for (let i = 0; i < shopLeft.length; ) {
    const u = shopLeft[i]!;
    if (u.requiredLevel <= levelTo && u.cost <= spare) { spare -= u.cost; owned.push(u); shopLeft.splice(i, 1); }
    else i++;
  }
  rows.push({
    z, name: zone.name, act: zone.act, days, dayFrom: day, dayTo: day + days,
    levelFrom, levelTo: LEVELS_PER_ZONE * z,
    hi, lo, gen, spawn, energyPerOrder, energyPerDay: perDay, orders, levelOrders, ordersPerDay: orders / days, coins,
    furniture: zone.furniture, furnitureBudget: Math.round((free * furnitureShare(z) + extra) / 10) * 10, shopBought: owned.length,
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

/** Опыт до следующего уровня: заказы этого уровня в таблице (`levelOrders`) по опыту за заказ. */
export function tableXpForLevel(level: number): number {
  const r = tableRowForLevel(level);
  const i = Math.min(LEVELS_PER_ZONE - 1, Math.max(0, level - r.levelFrom));
  return Math.round((r.levelOrders[i]! * r.coins) / 10) * 10;
}
