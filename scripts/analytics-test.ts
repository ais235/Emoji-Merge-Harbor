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

const L = { lang: "ru", first_lang: "ru" };
const S = { lang_source: "auto", browser_lang: "unknown", ...L };
const { track, trackSessionStart, readEventLog, addAnalyticsSink, newlyCompleted } = await import("../src/analytics");

const fail: string[] = [];
const eq = (what: string, got: unknown, want: unknown) => {
  if (JSON.stringify(got) !== JSON.stringify(want)) fail.push(`${what}: ${JSON.stringify(got)} ≠ ${JSON.stringify(want)}`);
};
const DAY = 86_400_000;
const t0 = Date.UTC(2026, 11, 1, 10);

const seen: string[] = [];
addAnalyticsSink((e) => seen.push(e.name));

eq("первый заход", trackSessionStart(t0).params, { day: 0, first: true, returning: false, ...S });
eq("второй заход в тот же день", trackSessionStart(t0 + 3600_000).params, { day: 0, first: false, returning: false, ...S });
eq("заход на следующий день", trackSessionStart(t0 + DAY + 60_000).params, { day: 1, first: false, returning: true, ...S });
eq("повтор в тот же день", trackSessionStart(t0 + DAY + 7200_000).params, { day: 1, first: false, returning: false, ...S });
eq("через неделю", trackSessionStart(t0 + 7 * DAY).params, { day: 7, first: false, returning: true, ...S });

track("level_up", { level: 2 }, t0);
eq("приёмник получил всё", seen.length, 6);
eq("журнал хранит события", readEventLog().length, 6);
for (let i = 0; i < 250; i++) track("level_up", { level: i }, t0);
eq("журнал не растёт бесконечно", readEventLog().length, 200);

eq("новые комнаты", newlyCompleted(new Set(["hall"]), new Set(["hall", "kitchen"])), ["kitchen"]);

// Группа по языку не меняется, когда игрок сменил язык: первый язык уже записан.
mem.set("emh_first_lang_v1", "de");
eq("язык первого запуска остаётся", track("level_up", { level: 3 }, t0).params, { level: 3, lang: "ru", first_lang: "de" });

const bad = addAnalyticsSink(() => {
  throw new Error("приёмник упал");
});
track("tutorial_complete");
bad();
eq("упавший приёмник не роняет игру", readEventLog().at(-1)?.name, "tutorial_complete");

// «Первые» события — один раз на игрока; у старого сохранения они уже позади.
const names = () => readEventLog().map((e) => e.name);
const count = (n: string) => names().filter((x) => x === n).length;
const { initOnce, trackOnce } = await import("../src/analytics");
initOnce(false);
trackOnce("first_merge", { level: 1 });
trackOnce("first_merge", { level: 1 });
initOnce(true); // повторный запуск уже начавшего игрока ничего не меняет
trackOnce("first_order", { level: 1 });
eq("первое слияние — один раз", count("first_merge"), 1);
eq("первый заказ после перезапуска засчитан", count("first_order"), 1);
mem.delete("emh_once_v1");
initOnce(true);
trackOnce("first_repair");
eq("старому сохранению первый ремонт не засчитан", count("first_repair"), 0);

// Адаптеры: без согласия наружу не уходит ничего, после — уходит и накопленное.
const A = await import("../src/analyticsAdapters");
type Fake = ReturnType<typeof fake>;
const fake = (needsConsent: boolean) => {
  const log: string[] = [];
  return { log, a: { id: needsConsent ? ("bytebrew" as const) : ("y8" as const), needsConsent, start: () => void log.push("start"), send: (e: { name: string }) => void log.push(e.name), stop: () => void log.push("stop") } };
};
const bb: Fake = fake(true);
A.initAnalyticsAdapters(bb.a);
track("level_up", { level: 2 });
eq("до ответа игрока адаптер не запущен", bb.log, []);
eq("до ответа вопрос нужен", [A.consentNeeded(), A.analyticsOn()], [true, false]);
A.setAnalyticsConsent(true);
track("energy_empty", { level: 2 });
eq("после согласия ушло и накопленное", bb.log, ["start", "level_up", "energy_empty"]);
A.setAnalyticsConsent(false);
track("level_up", { level: 3 });
eq("после отзыва — тишина", bb.log.slice(3), ["stop"]);
eq("вопрос не повторяется", A.consentNeeded(), false);
A.initAnalyticsAdapters(null);
eq("без адаптера спрашивать не о чем", [A.consentNeeded(), A.analyticsProvider()], [false, null]);
mem.delete("emh_analytics_consent_v1");
const y8: Fake = fake(false);
A.initAnalyticsAdapters(y8.a);
eq("счётчик Y8 не спрашивает", [y8.log.join(), A.consentNeeded(), A.analyticsOn()], ["start", false, true]);

eq("значения для ByteBrew без разделителей", A.bbValue("a b.c:d;e=f"), "a_b_c_d_e_f");
const ev = (name: string, params: object) => A.y8Events({ name, params: { lang: "de", first_lang: "fr", ...params }, at: 0 } as never);
eq("Y8: первый заход", ev("session_start", { first: true, day: 0, returning: false, browser_lang: "fr" }), [["session_start", "fr"], ["new_player", "fr"], ["browser_lang", "fr"]]);
eq("Y8: возврат на 7-й день", ev("session_start", { first: false, day: 7, returning: true }), [["session_start", "fr"], ["return_day_7", "fr"]]);
eq("Y8: 5-й день отдельно не считаем", ev("session_start", { first: false, day: 5, returning: true }), [["session_start", "fr"]]);
eq("Y8: исход рекламы", ev("ad_result", { place: "energy", result: "skip" }), [["ad_result_energy", "skip"]]);

for (const f of fail) console.log(`  FAIL ${f}`);
console.log(fail.length ? `Аналитика: ${fail.length} ошибок` : "Аналитика: OK — день возврата, журнал, первые события, согласие, адаптеры");
process.exit(fail.length ? 1 : 0);
