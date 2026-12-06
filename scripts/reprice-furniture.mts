// Цены мебели под бюджет зоны из таблицы прогрессии: после правки модели таблицы (число заказов зоны,
// доход) бюджет меняется, а цены в пакетах — нет. Скрипт растягивает цены каждой зоны до бюджета,
// сохраняя их соотношение (крупное дороже, позднее по уровню дороже — как их положил priceFurniture).
// Уровни не трогает. Проверка суммы — в check-packs.
//   npx tsx scripts/reprice-furniture.mts
import fs from "node:fs";
import path from "node:path";
import { TABLE_ROWS } from "../src/progressionTable";

const dir = "src/content/zones";
for (const f of fs.readdirSync(dir).filter((x) => x.endsWith(".json"))) {
  const file = path.join(dir, f);
  const d = JSON.parse(fs.readFileSync(file, "utf8"));
  const r = TABLE_ROWS[d.row - 1];
  if (!r || !Array.isArray(d.furniture)) continue;
  const sum = d.furniture.reduce((s: number, x: { cost: number }) => s + x.cost, 0);
  const k = r.furnitureBudget / sum;
  for (const x of d.furniture) x.cost = Math.max(10, Math.round((x.cost * k) / 10) * 10);
  fs.writeFileSync(file, JSON.stringify(d, null, 2) + "\n");
  console.log(`${d.id}: ${sum} → ${d.furniture.reduce((s: number, x: { cost: number }) => s + x.cost, 0)} (бюджет ${r.furnitureBudget})`);
}
