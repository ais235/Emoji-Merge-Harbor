/**
 * Модель таблицы прогрессии (этап 0 плана docs/plan-dolgaya-igra.md) — источник правды для
 * темпа игры. Отсюда берут числа и игра (открытие зон, мебель, опыт и монеты за заказ — этап 1,
 * шаг 7), и `scripts/progression-plan.ts`, который печатает таблицу `docs/tablica-progressii.md`
 * и проверяет правило темпа, и бот карьеры, который сверяет с ней настоящую экономику.
 * Числа не подбираются руками: правка параметра пересчитывает всю таблицу.
 */

// ── Модель игрока ────────────────────────────────────────────────────────────
/** Энергии в сутки: 3 захода до пустой (60 × 3) плюс восстановление во время игры. */
export const ENERGY_PER_DAY = 300;
/** Цель — 90 дней основной истории. */
export const TARGET_DAYS = 90;

// ── Темп ─────────────────────────────────────────────────────────────────────
export const ZONES = 25;
/** Дни на зону: первые зоны короткие (зацепить), дальше растут до потолка. */
export const zoneDays = (z: number) => Math.min(4.8, 0.6 + 0.3 * (z - 1));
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
export const gap = (z: number) => {
  const t = Math.min(1, Math.max(0, (z - 1) / (ZONES - 1)));
  return 2 + 2 * Math.sqrt(t);
};
/**
 * Потолок ступени в заказах — дробный, до 11 из 12 (12-я — для коллекции и мебели финала зоны).
 * 7,4 = заказы просят до 7-й ступени, а 40% заказов — уже 8-ю. Новая верхняя ступень входит в
 * заказы постепенно, по мере обставки зоны, а не скачком: иначе цена заказа удваивается в один день.
 */
export const orderMaxTier = (z: number) => Math.min(11, spawnTier(z) + gap(z));
/** Уровень генератора для показа: каждые +0,5 к средней выдаче — новый уровень. */
export const generatorLevel = (z: number) => 1 + Math.floor((spawnTier(z) - 1) * 2);
/** Заказов в день, к которым стремимся: в первые дни игрок сдаёт много (короткие заказы), к концу — меньше, но крупнее. */
export const ordersPerDayTarget = (z: number) => 72 - (50 * (z - 1)) / (ZONES - 1);

/** Монеты за заказ (среднее) и доля дохода на мебель зоны; остальное — генераторы, склад, перекраска. */
export const coinsPerOrder = (z: number) => Math.round(24 * 1.11 ** (z - 1));
export const FURNITURE_SHARE = 0.65;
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
  energyPerOrder: number; orders: number; ordersPerDay: number; coins: number; furniture: number;
  furnitureBudget: number; chainsOpen: number; newChain: string; mechanic: string; story: string;
};

/** Строки таблицы: зона за зоной, по модели выше. */
export const TABLE_ROWS: Row[] = [];
const rows = TABLE_ROWS;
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

// ── Что берёт игра ───────────────────────────────────────────────────────────
/**
 * Комнаты кафе (`HUB_ZONES`) — первые девять строк таблицы, по порядку. Новые зоны придут
 * пакетами контента (этап 2) и займут следующие строки.
 */
export const CAFE_ZONES = 9;

/** Уровень игрока, на котором открывается зона `z` (1…25). */
export function zoneUnlockLevel(z: number): number {
  return TABLE_ROWS[Math.min(ZONES, Math.max(1, z)) - 1]!.levelFrom;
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
