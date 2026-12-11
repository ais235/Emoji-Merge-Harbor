/**
 * Список пакетов зон. Пересобирается конвейером зоны (`scripts/zone-pipeline.ts`) по файлам
 * в этой папке; порядок — строки таблицы прогрессии (`row`).
 */
import type { ZonePack } from "../zonePack";
import { translateDeep } from "../../i18n";
import hall from "./hall.json";
import kitchen from "./kitchen.json";
import bedroom from "./bedroom.json";
import bathroom from "./bathroom.json";
import terrace from "./terrace.json";
import office from "./office.json";
import lounge from "./lounge.json";
import secret from "./secret.json";
import garden from "./garden.json";
import workshop from "./workshop.json";
import flowers from "./flowers.json";
import bakery from "./bakery.json";
import post from "./post.json";
import music_club from "./music_club.json";
import library from "./library.json";
import fountain from "./fountain.json";
import market from "./market.json";
import embankment from "./embankment.json";
import boathouse from "./boathouse.json";
import fish_row from "./fish_row.json";
import lighthouse from "./lighthouse.json";
import cinema from "./cinema.json";
import pier from "./pier.json";
import harbor_square from "./harbor_square.json";
import lighthouse_night from "./lighthouse_night.json";

/** Все готовые пакеты — их целиком проверяет `scripts/check-packs.ts`. */
export const ALL_ZONE_PACKS: ZonePack[] = (
  [hall, kitchen, bedroom, bathroom, terrace, office, lounge, secret, garden, workshop, flowers, bakery, post, music_club, library, fountain, market, embankment, boathouse, fish_row, lighthouse, cinema, pier, harbor_square, lighthouse_night] as ZonePack[]
)
  .slice()
  .sort((a, b) => a.row - b.row);

/**
 * Сколько строк таблицы уже в игре. Зоны 11–25 собраны, но ждут удлинения цепочек до 10–12 ступеней
 * (шаг 5 этапа 2, docs/plan-dolgaya-igra.md): на цепочках из 7 ступеней генератор 9-го уровня
 * отдаёт заказ за пару тапов, и бот карьеры проходит акты 2–3 за один день (25 зон за 18 дней
 * при 88,5 по таблице). Поднять до 25, когда цепочки удлинятся и `career --check` станет зелёным.
 */
export const PLAYABLE_ROWS = 25;

/** Пакеты в игре — на языке игрока: строки переводятся здесь один раз (src/i18n). */
export const ZONE_PACKS: ZonePack[] = translateDeep(ALL_ZONE_PACKS.filter((p) => p.row <= PLAYABLE_ROWS));
