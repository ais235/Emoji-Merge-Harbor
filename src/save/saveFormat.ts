/**
 * Формат сохранения и переносы между версиями.
 *
 * Игру выпускают и оставляют на месяцы, а контент приходит обновлениями: цепочки удлиняются,
 * предметы переименовываются, у клеток появляются новые поля. Сохранение игрока при этом должно
 * грузиться всегда. Поэтому:
 *
 * - у сохранения есть `saveVersion`; всё, что было до неё, — версия 0;
 * - переход vN → vN+1 — отдельная функция в `MIGRATIONS`, они применяются по цепочке;
 * - перед переносом исходник кладётся в резервный ключ — если перенос окажется ошибочным,
 *   прогресс можно достать руками, а не потерять;
 * - сохранение из более новой сборки, чем текущая, не переписывается (иначе откат сборки
 *   стёр бы игроку всё, что появилось в новой версии);
 * - предметы, которых нет в данных игры, вычищаются при каждой загрузке (`sanitizeSave`),
 *   а не только при переносе: контент меняется чаще, чем формат.
 *
 * Проверка: `scripts/save-test.ts` грузит сохранение каждой прошлой версии из `scripts/save-fixtures/`.
 */
import { store } from "../utils/storage";
import { ALL_ITEMS } from "../types";
import { tableXpForLevel } from "../progressionTable";

/** Ключ один для игры и QA-скриптов. Не менять: под ним лежат сохранения игроков. */
export const SAVE_KEY = "emoji_merge_harbor_state_v2";
export const LAST_SAVE_AT_KEY = "emoji_merge_harbor_last_save_ts";
/** Резервная копия сохранения перед переносом: `<ключ>_backup_v<версия>`. */
export const saveBackupKey = (fromVersion: number) => `${SAVE_KEY}_backup_v${fromVersion}`;

/** Текущая версия формата. Подняли — добавь перенос в `MIGRATIONS` и образец в save-fixtures. */
export const SAVE_VERSION = 4;

/** Сырое сохранение: поля ещё не проверены, только форма верхнего уровня. */
export type RawSave = {
  saveVersion: number;
  gameState: Record<string, unknown>;
  progState: Record<string, unknown>;
  ordersCompleted?: unknown;
  [extra: string]: unknown;
};

/**
 * Переносы: ключ — версия, ИЗ которой переносим. Функция получает сохранение версии N и
 * возвращает сохранение версии N+1. Переносы чистые: не трогают localStorage и не зависят от
 * времени — их можно гонять в тесте на образцах.
 */
export const MIGRATIONS: Record<number, (save: RawSave) => RawSave> = {
  /** v0 → v1: только появление номера версии. Остальные старые форматы чинили нормализаторы загрузки. */
  0: (save) => ({ ...save, saveVersion: 1 }),
  /**
   * v1 → v2: у генератора появился уровень (`genLevel`, src/generators.ts). Все генераторы
   * старого сохранения — первого уровня: записываем это явно, чтобы формат v2 не зависел
   * от умолчания в коде.
   */
  1: (save) => {
    const gs = { ...save.gameState };
    if (Array.isArray(gs.grid)) {
      gs.grid = gs.grid.map((cell) =>
        isObject(cell) && cell.cellType === "generator" && typeof cell.genLevel !== "number" ? { ...cell, genLevel: 1 } : cell
      );
    }
    return { ...save, gameState: gs, saveVersion: 2 };
  },
  /**
   * v2 → v3: склад (`src/storage.ts`). Пустой, на стартовые 2 слота — записываем явно,
   * чтобы формат v3 не зависел от умолчания в коде.
   */
  2: (save) => {
    const gs = { ...save.gameState };
    if (!Array.isArray(gs.storage)) gs.storage = [];
    if (typeof gs.storageSlots !== "number") gs.storageSlots = 2;
    return { ...save, gameState: gs, saveVersion: 3 };
  },
  /**
   * v3 → v4: уровни игрока пересчитаны по таблице прогрессии — 4 уровня на зону вместо 7–10
   * (этап 1, шаг 7). Уровень переводится в новую шкалу так, чтобы игрок остался в той же
   * комнате и на той же доле пути по ней (`remapLevelV4`), опыт — та же доля до следующего
   * уровня. Купленное, монеты и открытые комнаты не трогаем: пороги мебели переведены той же
   * функцией, поэтому всё, что было доступно, доступно и сейчас.
   */
  3: (save) => {
    const ps = { ...save.progState };
    if (typeof ps.level === "number" && Number.isFinite(ps.level)) {
      const oldLevel = Math.max(1, Math.floor(ps.level));
      const newLevel = remapLevelV4(oldLevel);
      const oldReq = 100 + oldLevel * 20; // прежняя формула опыта до уровня
      const frac = typeof ps.xp === "number" && ps.xp > 0 ? Math.min(0.99, ps.xp / oldReq) : 0;
      ps.level = newLevel;
      ps.xp = Math.floor(frac * tableXpForLevel(newLevel));
    }
    return { ...save, progState: ps, saveVersion: 4 };
  },
};

/** Начала комнат кафе в старой шкале уровней (v3) и в новой (v4, таблица прогрессии); последняя точка — за садом. */
const OLD_ZONE_STARTS = [1, 8, 18, 26, 34, 42, 50, 58, 66, 71];
const NEW_ZONE_STARTS = [1, 5, 9, 13, 17, 21, 25, 29, 33, 37];

/**
 * Старый уровень → новый: кусочно-линейно между началами комнат, с округлением — той же
 * функцией переведены пороги мебели и сюжета, так что открытое у игрока остаётся открытым.
 * Начало комнаты переходит в начало той же комнаты. После сада — по 1 за 2 старых.
 */
export function remapLevelV4(oldLevel: number): number {
  const L = Math.max(1, Math.floor(oldLevel));
  const last = OLD_ZONE_STARTS.length - 1;
  if (L >= OLD_ZONE_STARTS[last]!) return Math.min(100, NEW_ZONE_STARTS[last]! + Math.floor((L - OLD_ZONE_STARTS[last]!) / 2));
  let i = 0;
  while (L >= OLD_ZONE_STARTS[i + 1]!) i++;
  const o0 = OLD_ZONE_STARTS[i]!, o1 = OLD_ZONE_STARTS[i + 1]!, n0 = NEW_ZONE_STARTS[i]!, n1 = NEW_ZONE_STARTS[i + 1]!;
  return n0 + Math.round(((L - o0) * (n1 - n0)) / (o1 - o0));
}

export type MigrateResult =
  | { ok: true; save: RawSave; migratedFrom: number | null }
  | { ok: false; reason: "invalid" | "from_future"; version?: number };

function isObject(x: unknown): x is Record<string, unknown> {
  return !!x && typeof x === "object" && !Array.isArray(x);
}

/** Сырое значение из хранилища → сохранение текущей версии. */
export function migrateSave(parsed: unknown): MigrateResult {
  if (!isObject(parsed) || !isObject(parsed.gameState) || !isObject(parsed.progState)) {
    return { ok: false, reason: "invalid" };
  }
  const startVersion =
    typeof parsed.saveVersion === "number" && Number.isInteger(parsed.saveVersion) && parsed.saveVersion >= 0
      ? parsed.saveVersion
      : 0;
  if (startVersion > SAVE_VERSION) return { ok: false, reason: "from_future", version: startVersion };

  let save = { ...parsed, saveVersion: startVersion } as RawSave;
  for (let v = startVersion; v < SAVE_VERSION; v++) {
    const step = MIGRATIONS[v];
    if (!step) throw new Error(`Нет переноса сохранения из версии ${v}`);
    save = step(save);
    if (save.saveVersion !== v + 1) throw new Error(`Перенос из версии ${v} не поднял номер версии`);
  }
  return { ok: true, save, migratedFrom: startVersion < SAVE_VERSION ? startVersion : null };
}

const EMPTY_CELL_FIELDS = {
  cellType: "empty",
  item: null,
  itemLevel: 0,
  chainId: null,
  boxItem: null,
  boxItemLevel: 0,
  boxChainId: null,
  boxIsGenerator: false,
  boxGeneratorId: null,
} as const;

const knownItem = (id: unknown) => typeof id === "string" && id in ALL_ITEMS;

export type SanitizeReport = { removedCells: number; removedOrderItems: number; removedCollection: number; removedStorage: number };

/**
 * Вычистить из сохранения предметы, которых нет в данных игры. Клетка с неизвестным предметом
 * становится пустой. У ящика с неизвестным содержимым содержимое стирается — такой ящик
 * открывается паутиной с первым предметом зала (`resolveOpenedBoxCell`). Заказ с неизвестным
 * предметом выбрасывается — нормализатор загрузки доберёт новый.
 */
export function sanitizeSave(save: RawSave): { save: RawSave; report: SanitizeReport } {
  const report: SanitizeReport = { removedCells: 0, removedOrderItems: 0, removedCollection: 0, removedStorage: 0 };
  const gs = { ...save.gameState };
  if (Array.isArray(gs.grid)) {
    gs.grid = gs.grid.map((cell) => {
      if (!isObject(cell)) return cell;
      const itemBad = cell.item != null && !knownItem(cell.item);
      const boxBad = cell.boxItem != null && !knownItem(cell.boxItem);
      const genBad = cell.boxGeneratorId != null && !knownItem(cell.boxGeneratorId);
      if (!itemBad && !boxBad && !genBad) return cell;
      report.removedCells++;
      if (itemBad) return { ...cell, ...EMPTY_CELL_FIELDS, charges: undefined, chargesAt: undefined, genLevel: undefined, bubbled: undefined };
      return { ...cell, boxItem: null, boxItemLevel: 0, boxChainId: null, boxIsGenerator: false, boxGeneratorId: null };
    });
  }
  if (Array.isArray(gs.orders)) {
    gs.orders = gs.orders.filter((o) => {
      if (!isObject(o)) return false;
      const ids: unknown[] = Array.isArray(o.requirements)
        ? o.requirements.map((r) => (isObject(r) ? r.itemId : null))
        : [o.requiredItemId];
      const ok = ids.every(knownItem);
      if (!ok) report.removedOrderItems++;
      return ok;
    });
  }
  if (Array.isArray(gs.storage)) {
    const kept = gs.storage.filter(knownItem);
    report.removedStorage += gs.storage.length - kept.length;
    gs.storage = kept;
  }
  const ps = { ...save.progState };
  if (isObject(ps.collectedItems)) {
    const next: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(ps.collectedItems)) {
      if (knownItem(k)) next[k] = v;
      else report.removedCollection++;
    }
    ps.collectedItems = next;
  }
  return { save: { ...save, gameState: gs, progState: ps }, report };
}

export type ReadSaveResult =
  | { status: "none" }
  | { status: "loaded"; save: RawSave; migratedFrom: number | null; sanitized: SanitizeReport }
  | { status: "invalid" }
  | { status: "from_future"; version: number };

/** Прочитать сохранение: разбор, перенос до текущей версии с резервной копией, чистка. */
export function readSave(storage: Pick<Storage, "getItem" | "setItem"> = store): ReadSaveResult {
  const raw = storage.getItem(SAVE_KEY);
  if (raw == null) return { status: "none" };
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return { status: "invalid" };
  }
  const migrated = migrateSave(parsed);
  if (migrated.ok === false) {
    // Сравнение с false, а не `!ok`: в проекте выключен strictNullChecks, и без него TS не сужает объединение по `!`.
    const fail = migrated as Extract<MigrateResult, { ok: false }>;
    return fail.reason === "from_future"
      ? { status: "from_future", version: fail.version ?? SAVE_VERSION + 1 }
      : { status: "invalid" };
  }
  if (migrated.migratedFrom !== null) {
    try {
      storage.setItem(saveBackupKey(migrated.migratedFrom), raw);
    } catch {
      /* места нет — переносим без копии: потерять копию лучше, чем не загрузиться */
    }
  }
  const { save, report } = sanitizeSave(migrated.save);
  return { status: "loaded", save, migratedFrom: migrated.migratedFrom, sanitized: report };
}

/** Сохранение текущей версии в строку. */
export function serializeSave(gameState: unknown, progState: unknown, ordersCompleted: number): string {
  return JSON.stringify({ saveVersion: SAVE_VERSION, gameState, progState, ordersCompleted });
}
