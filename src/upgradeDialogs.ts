/**
 * Реплика после покупки апгрейда комнаты или мета-улучшения.
 * Комнатные id — эмоциональные; meta — короткое подтверждение.
 */
import { UPGRADES } from "./progressionData";
import { ZONE_PACKS } from "./content/zones";

import { t, translateDeep } from "./i18n";
const LINES: Record<string, string> = translateDeep({
  // Мебель — реплики из пакетов зон (`furniture[].line`).
  ...Object.fromEntries(ZONE_PACKS.flatMap((p) => p.furniture.flatMap((f) => (f.line ? [[f.id, f.line]] : [])))),

  // Meta shop
  meta_gen_plus_charge: "Запас энергии стал больше — хватит на больше действий.",
  meta_gen_plus_charge_i: "Чуть больше энергии — чуть больше свободы на поле.",
  meta_gen_plus_charge_ii: "Серьёзный запас: можно развернуться без спешки.",
  meta_gen_plus_charge_iii: "Запас энергии ещё вырос — дальше только поздние ступени.",
  meta_gen_plus_charge_vi: "Максимум энергии из улучшений — держись!",
  meta_dirty_drop_bonus: "Уборка стала щедрее к находкам.",
  meta_free_spawn: "Иногда щелчок по генератору ничего не тратит — удача!",
});

const ZONE_FALLBACK: Record<string, string> = translateDeep({
  ...Object.fromEntries(ZONE_PACKS.map((p) => [p.progressId ?? p.id, p.furnitureLine])),
  meta: "Улучшение на месте.",
});

export function onUpgradePurchased(upgradeId: string): string {
  const direct = LINES[upgradeId];
  if (direct) return direct;
  const u = UPGRADES.find((x) => x.id === upgradeId);
  if (u) return ZONE_FALLBACK[u.zone] ?? t("Отличная покупка!");
  return t("Отличная покупка!");
}
