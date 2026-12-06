// Разовая перестановка уровней мебели во всех зонах по правилу priceFurniture (zone-pipeline.ts):
// уровни идут по окну furnitureLevelWindow (от открытия комнаты до открытия следующей), порядок — прежний (уровень, потом цена). Цены не трогает.
//   npx tsx scripts/relevel-furniture.mts
import fs from "node:fs";
import path from "node:path";
import { TABLE_ROWS, furnitureLevelWindow } from "../src/progressionTable";

const dir = "src/content/zones";
for (const f of fs.readdirSync(dir).filter((x) => x.endsWith(".json"))) {
  const file = path.join(dir, f);
  const d = JSON.parse(fs.readFileSync(file, "utf8"));
  const r = TABLE_ROWS[d.row - 1];
  if (!r || !Array.isArray(d.furniture)) continue;
  const n = d.furniture.length;
  const order = d.furniture.map((_: unknown, i: number) => i)
    .sort((a: number, b: number) => d.furniture[a].requiredLevel - d.furniture[b].requiredLevel || d.furniture[a].cost - d.furniture[b].cost);
  order.forEach((idx: number, k: number) => {
    const w = furnitureLevelWindow(d.row);
    d.furniture[idx].requiredLevel = w.from + Math.round((k * (w.to - w.from)) / Math.max(1, n - 1));
  });
  fs.writeFileSync(file, JSON.stringify(d, null, 2) + "\n");
  console.log(`${d.id}: ${d.furniture.map((x: { requiredLevel: number }) => x.requiredLevel).join(",")}`);
}
