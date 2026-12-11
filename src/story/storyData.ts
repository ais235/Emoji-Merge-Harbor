/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import type { ActiveZone } from "../types";
import { ZONE_PACKS } from "../content/zones";

import { translateDeep } from "../i18n";
export type StoryCondition =
  | { type: "level"; value: number }
  | { type: "zone_unlocked"; zone: ActiveZone }
  | { type: "upgrade_bought"; upgradeId: string }
  | { type: "orders_completed"; count: number }
  /** Вся мебель комнаты куплена. */
  | { type: "room_complete"; zone: ActiveZone };

export type StoryChoice = {
  label: string;
  nextBeatId: string | null;
};

/** guest — Незнакомка до того, как назвалась; vera — она же после (те же портреты). */
export type StoryNpc = "lena" | "tom" | "guest" | "vera" | (string & {});

export type StoryBeat = {
  id: string;
  condition: StoryCondition;
  npc: StoryNpc;
  text: string;
  choices: [StoryChoice, StoryChoice];
  shownOnce: boolean;
  /** Не подставлять в автоматическую очередь — только через выбор nextBeatId */
  chainOnly?: boolean;
};

type Choice = string | [label: string, next: string | null];

const beat = (
  id: string,
  condition: StoryCondition,
  npc: StoryNpc,
  text: string,
  a: Choice,
  b: Choice,
  chainOnly = false
): StoryBeat => ({
  id,
  condition,
  npc,
  text,
  choices: [
    typeof a === "string" ? { label: a, nextBeatId: null } : { label: a[0], nextBeatId: a[1] },
    typeof b === "string" ? { label: b, nextBeatId: null } : { label: b[0], nextBeatId: b[1] },
  ],
  shownOnce: true,
  ...(chainOnly ? { chainOnly: true } : {}),
});

/**
 * Сюжет на всю кривую уровней (1…70), по одной-две сцены на комнату.
 *
 * Линия: Лена восстанавливает бабушкино кафе. Том — сосед, помогает руками.
 * Незнакомка — Вера, с которой бабушка открывала кафе; она уехала и не простила себе.
 * В кабинете — неотправленное письмо Вере, на чердаке (тайная комната) — сейф с фотографией
 * и запиской. Финал — когда куплена вся мебель (`FinaleScene`, а не бит).
 *
 * Порядок в массиве — порядок показа: движок берёт первый непоказанный бит с выполненным условием.
 * Сюжетный id «chair» = апгрейд chair_fix в прогрессии.
 */
const CAFE_BEATS: StoryBeat[] = translateDeep([
  beat("start", { type: "level", value: 1 }, "lena",
    "Наконец-то! Это кафе моей бабушки. Немного запущено, но я справлюсь. Начнём?",
    "Да, давай!", ["Расскажи о кафе", "start_b"]),
  beat("start_b", { type: "level", value: 1 }, "lena",
    "Бабушка открыла это место 30 лет назад. Говорила — главное тепло, не деньги.",
    "Красивая история", "Хватит, за работу!", true),
  beat("first_order", { type: "orders_completed", count: 1 }, "lena",
    "Первый гость! Он сказал, что приведёт друзей. Кажется, дело пошло!",
    "Отлично!", "Главное не спешить"),
  beat("first_upgrade", { type: "upgrade_bought", upgradeId: "chair" }, "tom",
    "Слышал, ты обновляешь место! Если что — у меня в гараже полно старых вещей.",
    "Спасибо, Том!", ["Что именно есть?", "tom_garage"]),
  beat("tom_garage", { type: "level", value: 1 }, "tom",
    "Старый диван, пара стульев, какая-то картина. Всё твоё, если починишь.",
    "Договорились!", "Посмотрим...", true),
  beat("guest_first", { type: "level", value: 4 }, "guest",
    "Хорошее место. Оно было другим раньше. Не беспокойся — я просто прохожу мимо.",
    ["Кто вы?", "guest_mystery"], ["Заходите ещё", "guest_mystery"]),
  beat("guest_mystery", { type: "level", value: 4 }, "guest",
    "Просто старая знакомая. Твоя бабушка бы порадовалась тебе.",
    "Вы знали её?", "До свидания...", true),
  beat("hall_done", { type: "room_complete", zone: "hall" }, "lena",
    "Зал готов! Гости садятся там же, где сидели тридцать лет назад.",
    "Как при бабушке", "Дальше — кухня"),
  beat("kitchen_unlock", { type: "zone_unlocked", zone: "kitchen" }, "lena",
    "Бабушка оставила записную книжку с рецептами. Кухня пахнет её пирогами!",
    "Открыть книжку", "Сначала плиту"),
  beat("guest_hint", { type: "level", value: 7 }, "guest",
    "Твоя бабушка говорила: самое дорогое она хранит под крышей. Когда-нибудь ты найдёшь.",
    "Под крышей?", "Откуда вы знаете?"),
  beat("bedroom_unlock", { type: "zone_unlocked", zone: "bedroom" }, "lena",
    "Бабушкина спальня. Пахнет лавандой... А на обоях след от рамки — что здесь висело?",
    "Поищем фото", "Потом разберусь"),
  beat("bathroom_unlock", { type: "zone_unlocked", zone: "bathroom" }, "tom",
    "Трубы я перебрал. А плитку выбирай сама — я в этом ничего не понимаю.",
    "Спасибо, Том", "Возьму голубую"),
  beat("guest_name", { type: "level", value: 15 }, "vera",
    "Меня зовут Вера. Мы открывали это кафе вдвоём с твоей бабушкой. Потом я уехала... и не простила себе.",
    ["Что случилось?", "guest_name_b"], ["Она вас помнила", "guest_name_b"]),
  beat("guest_name_b", { type: "level", value: 15 }, "vera",
    "Поссорились из-за пустяка. Я ждала, что она напишет первой. Она, наверное, ждала того же.",
    "Ещё не поздно", "Как жаль...", true),
  beat("terrace_unlock", { type: "zone_unlocked", zone: "terrace" }, "tom",
    "Я посадил розы вдоль забора! Хотел сюрприз. Можно буду сидеть здесь иногда?",
    "Конечно, Том!", "Только не каждый день"),
  beat("office_unlock", { type: "zone_unlocked", zone: "office" }, "lena",
    "Бабушкин кабинет. Счета, рецепты... и письмо Вере. Конверт подписан, но не отправлен.",
    ["Прочитать вслух", "office_letter"], ["Позвать Веру", "office_letter"]),
  beat("office_letter", { type: "level", value: 21 }, "vera",
    "«Приходи на открытие. Без тебя здесь не то». Она звала меня... а я так и не узнала.",
    "Теперь вы здесь", "Останьтесь с нами", true),
  beat("lounge_unlock", { type: "zone_unlocked", zone: "lounge" }, "tom",
    "Вечером здесь будет музыка! Вера говорит, твоя бабушка танцевала под этот граммофон.",
    "Поставим пластинку", "Бабушка танцевала?"),
  beat("secret_unlock", { type: "zone_unlocked", zone: "secret" }, "lena",
    "В письме был ключ — и он подошёл к чердаку! Тут сейф... и бабушкин почерк на сундуке.",
    "Откроем сейф", "Позовём Веру"),
  beat("secret_safe", { type: "upgrade_bought", upgradeId: "secret_safe" }, "vera",
    "Это мы с ней у этой двери, в первый день. А на обороте: «Кафе — это люди. Собери их снова».",
    "Мы собрали", "Повесим в зале"),
  beat("garden_unlock", { type: "zone_unlocked", zone: "garden" }, "vera",
    "Сад! В первый год мы посадили тут яблоню. Можно, я помогу?",
    "Конечно, Вера", "Вместе быстрее"),
]);

/** Очередь сюжета: сцены кафе, за ними — сцены из пакетов зон по порядку строк таблицы. */
export const STORY_BEATS: StoryBeat[] = [...CAFE_BEATS, ...ZONE_PACKS.flatMap((p) => p.story ?? [])];
