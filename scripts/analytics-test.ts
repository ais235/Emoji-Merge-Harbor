/**
 * Аналитика: `tsx scripts/analytics-test.ts`. Проверяет счёт дня возврата и
 * журнал событий без браузера — на подменённом localStorage.
 */
const mem = new Map<string, string>();
(globalThis as unknown as { localStorage: Storage }).localStorage = {
  getItem: (k: string) => mem.get(k) ?? null,
  setItem: (k: string, v: string) => void mem.set(k, String(v)),
  removeItem: (k: string) => void mem.delete(k),
  clear: () => mem.clear(),
  key: () => null,
  get length() {
    return mem.size;
  },
} as Storage;

const { track, trackSessionStart, readEventLog, addAnalyticsSink, newlyCompleted } = await import("../src/analytics");

const fail: string[] = [];
const eq = (what: string, got: unknown, want: unknown) => {
  if (JSON.stringify(got) !== JSON.stringify(want)) fail.push(`${what}: ${JSON.stringify(got)} ≠ ${JSON.stringify(want)}`);
};
const DAY = 86_400_000;
const t0 = Date.UTC(2026, 11, 1, 10);

const seen: string[] = [];
addAnalyticsSink((e) => seen.push(e.name));

eq("первый заход", trackSessionStart(t0).params, { day: 0, returning: false });
eq("второй заход в тот же день", trackSessionStart(t0 + 3600_000).params, { day: 0, returning: false });
eq("заход на следующий день", trackSessionStart(t0 + DAY + 60_000).params, { day: 1, returning: true });
eq("повтор в тот же день", trackSessionStart(t0 + DAY + 7200_000).params, { day: 1, returning: false });
eq("через неделю", trackSessionStart(t0 + 7 * DAY).params, { day: 7, returning: true });

track("level_up", { level: 2 }, t0);
eq("приёмник получил всё", seen.length, 6);
eq("журнал хранит события", readEventLog().length, 6);
for (let i = 0; i < 250; i++) track("level_up", { level: i }, t0);
eq("журнал не растёт бесконечно", readEventLog().length, 200);

eq("новые комнаты", newlyCompleted(new Set(["hall"]), new Set(["hall", "kitchen"])), ["kitchen"]);

const bad = addAnalyticsSink(() => {
  throw new Error("приёмник упал");
});
track("tutorial_complete");
bad();
eq("упавший приёмник не роняет игру", readEventLog().at(-1)?.name, "tutorial_complete");

for (const f of fail) console.log(`  FAIL ${f}`);
console.log(fail.length ? `Аналитика: ${fail.length} ошибок` : "Аналитика: OK — день возврата, журнал, приёмники");
process.exit(fail.length ? 1 : 0);
