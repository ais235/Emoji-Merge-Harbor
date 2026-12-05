/**
 * Пакет зоны — всё, что игра знает о комнате, в одном файле данных `src/content/zones/<id>.json`
 * (этап 2 плана docs/plan-dolgaya-igra.md). Код комнат не описывает: он читает пакеты.
 * Новая зона — это новый пакет и папка картинок, а не правка игры. Кривой пакет ловит
 * `scripts/check-packs.ts` (входит в `npm run check`).
 *
 * Модуль не импортирует `../types`: на него опираются `types.ts` и `roomMergeCatalog.ts`.
 */

export type PackNpc = "lena" | "tom";

/** Персонаж сцены из пакета: портрет один, `/avatars/<id>_neutral.webp`. */
export type PackCharacter = { id: string; name: string; color: string; emoji: string };

export type PackFurniture = {
  /** id улучшения: им же называется картинка `public/rooms/<зона>/<id>.webp`. */
  id: string;
  /** Название в магазине комнаты. */
  name: string;
  /** Короткая подпись на сцене. */
  label: string;
  /** Запасной значок, пока картинка не загрузилась. */
  emoji: string;
  cost: number;
  requiredLevel: number;
  description: string;
  /** Реплика после покупки; нет — общая реплика зоны (`furnitureLine`). */
  line?: string;
  /** Порядок отрисовки: меньше — дальше от зрителя. */
  z: number;
  /** Центр картинки в процентах кадра комнаты; `size` — ширина в px при холсте 490 px (как в редакторе раскладки). */
  x: number;
  y: number;
  size: number;
  /** Путь к картинке, если не стандартный. */
  image?: string;
  /** Лежит на полу (ковёр, коврик, дорожка): другая мебель может стоять на нём. */
  flat?: boolean;
  /** Прислонён к другому предмету этой зоны (лестница к стеллажу): их наложение задумано. */
  leansOn?: string;
};

export type PackChainItem = { id: string; name: string; emoji: string; description?: string };

export type PackChain = {
  id: string;
  name: string;
  generator: { id: string; name: string; emoji: string };
  /** Ступени по порядку, с первой. */
  items: PackChainItem[];
};

/** Откуда взялась картинка. Без записи картинка в пакет не попадает (`check-packs`). */
export type PackArtOrigin = {
  /** Путь от корня сайта: `/rooms/workshop-bg.webp`. Нет — запись про весь пакет. */
  file?: string;
  origin: "own";
  model?: string;
  prompt?: string;
  note?: string;
  date: string;
};

/** Сцена сюжета из пакета — тот же формат, что `StoryBeat` в `src/story/storyData.ts`. */
export type PackStoryBeat = {
  id: string;
  condition:
    | { type: "zone_unlocked"; zone: string }
    | { type: "room_complete"; zone: string }
    | { type: "upgrade_bought"; upgradeId: string }
    | { type: "level"; value: number };
  /** lena | tom | guest | vera или персонаж из `npcs` какой-нибудь зоны. */
  npc: string;
  text: string;
  choices: [{ label: string; nextBeatId: string | null }, { label: string; nextBeatId: string | null }];
  shownOnce: boolean;
  chainOnly?: boolean;
};

export type ZonePack = {
  id: string;
  /** Строка таблицы прогрессии (1…25): порядок зон и уровень открытия. */
  row: number;
  name: string;
  emoji: string;
  /** id зоны в сохранении (`unlockedZones`, `Upgrade.zone`), если отличается от `id`. */
  progressId?: string;
  room: { bgColor: string; bgEmoji: string; bgImage: string };
  /** Реплика после покупки мебели без своей реплики. */
  furnitureLine: string;
  /** Реплики при входе в зону. */
  enterLines: { npc: PackNpc; text: string }[];
  /** Мебель в порядке магазина. */
  furniture: PackFurniture[];
  /** Цепочка, которую зона приносит. Нет — зона играет цепочками прошлых зон. */
  chain?: PackChain;
  /** Сцены зоны; идут в очередь сюжета после сцен кафе. */
  story?: PackStoryBeat[];
  /** Персонажи, которые впервые появляются в этой зоне (говорят в сценах). */
  npcs?: PackCharacter[];
  art: PackArtOrigin | PackArtOrigin[];
};
