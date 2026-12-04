/**
 * Список пакетов зон. Пересобирается конвейером зоны (`scripts/zone-pipeline.ts`) по файлам
 * в этой папке; порядок — строки таблицы прогрессии (`row`).
 */
import type { ZonePack } from "../zonePack";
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

export const ZONE_PACKS: ZonePack[] = (
  [hall, kitchen, bedroom, bathroom, terrace, office, lounge, secret, garden, workshop] as ZonePack[]
)
  .slice()
  .sort((a, b) => a.row - b.row);
