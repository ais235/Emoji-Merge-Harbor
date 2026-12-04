/**
 * Цепочки слияний и генераторы — из пакетов зон (`src/content/zones`).
 * Не импортирует ./types, чтобы избежать циклических зависимостей.
 */
import { ZONE_PACKS } from "./content/zones";

/**
 * Потолок длины цепочки. Сейчас цепочки по 7 ступеней, таблица прогрессии растит их до 12
 * (docs/tablica-progressii.md). Код не должен рассчитывать на 7: ступень — это индекс в
 * `items`, длина — `items.length`.
 */
export const MAX_CHAIN_TIERS = 12;

/**
 * Стартовая цепочка: её генератор стоит на поле с первой секунды, из неё обучение и
 * запасной вариант заказа. Единственное место, где она названа по имени.
 */
export const STARTER_CHAIN_ID = "hall_tea";

function ra(level: number): "common" | "rare" | "epic" {
  if (level <= 2) return "common";
  if (level <= 5) return "rare";
  return "epic";
}

function xpForLevel(level: number): number {
  return 2 ** (level - 1);
}

function coinForLevel(level: number): number {
  return 2 ** level;
}

/**
 * Структурно совпадает с `MergeableItemDefinition` из `types.ts`.
 * Дублируется здесь намеренно: этот модуль не импортирует `./types` (циклическая зависимость).
 */
export interface RoomMergeableItem {
  id: string;
  name: string;
  emoji: string;
  chain: string;
  level: number;
  xpReward: number;
  coinReward: number;
  rarity: "common" | "rare" | "epic";
  description?: string;
}

function mergeable(
  id: string,
  name: string,
  emoji: string,
  chain: string,
  level: number,
  description?: string
): RoomMergeableItem {
  const o: RoomMergeableItem = {
    id,
    name,
    emoji,
    chain,
    level,
    xpReward: xpForLevel(level),
    coinReward: coinForLevel(level),
    rarity: ra(level),
  };
  if (description) o.description = description;
  return o;
}

/** id цепочки → описание для коллекции и ITEM_CHAINS. Цепочки берутся из пакетов зон. */
export const ROOM_MERGE_CHAINS: Record<
  string,
  { id: string; name: string; items: RoomMergeableItem[] }
> = Object.fromEntries(
  ZONE_PACKS.flatMap((p) => (p.chain ? [p.chain] : [])).map((c) => [
    c.id,
    {
      id: c.id,
      name: c.name,
      items: c.items.map((it, i) => mergeable(it.id, it.name, it.emoji, c.id, i + 1, it.description)),
    },
  ]),
);

/**
 * id предмета стартовой цепочки на ступени `level` (с 1). Ступени за краем цепочки
 * прижимаются к её концу: так запасной заказ или этап реконструкции не сошлётся на
 * предмет, которого нет, если цепочку укоротят или переставят.
 */
export function starterChainItemId(level: number): string {
  const items = ROOM_MERGE_CHAINS[STARTER_CHAIN_ID]!.items;
  const i = Math.min(items.length, Math.max(1, Math.floor(level))) - 1;
  return items[i]!.id;
}

/**
 * Зона → её цепочка. Зона без своей цепочки играет последней цепочкой, открытой до неё
 * (в таблице прогрессии новая цепочка приходит раз в 1–2 зоны).
 */
export const ZONE_TO_MERGE_CHAIN_ID: Record<string, string> = {};
/** Генераторы комнат: id предмета → какую цепочку спавнить. */
export const ROOM_GENERATOR_DEFS: Record<
  string,
  { id: string; name: string; emoji: string; spawnsChainId: string }
> = {};
export const ZONE_TO_GENERATOR_ID: Record<string, string> = {};
{
  let lastChain = "", lastGen = "";
  for (const p of ZONE_PACKS) {
    if (p.chain) {
      lastChain = p.chain.id;
      lastGen = p.chain.generator.id;
      ROOM_GENERATOR_DEFS[lastGen] = { ...p.chain.generator, spawnsChainId: lastChain };
    }
    ZONE_TO_MERGE_CHAIN_ID[p.id] = lastChain;
    ZONE_TO_GENERATOR_ID[p.id] = lastGen;
  }
}

export type CatalogZone = string;
