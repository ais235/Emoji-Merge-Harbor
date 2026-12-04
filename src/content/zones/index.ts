/**
 * Список пакетов зон. Новый пакет — строка импорта и элемент массива; порядок в массиве
 * не важен, зоны сортируются по `row`. Файл правит конвейер зоны (`scripts/zone-pipeline.ts`).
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

export const ZONE_PACKS: ZonePack[] = (
  [hall, kitchen, bedroom, bathroom, terrace, office, lounge, secret, garden] as ZonePack[]
)
  .slice()
  .sort((a, b) => a.row - b.row);
