// Раскладка на матрице окон: каждый экран, каждое окно.
//
// Окна — из реальных отказов модерации и из правил (окно, которое игре остаётся
// внутри рамки площадки и браузера, а не размер экрана). Экраны обходятся нажатиями,
// как их открывает игрок; список сверяется с AppScreen в types.ts.
//
// Что считается дефектом:
//  - страница прокручивается сама (вместо прокрутки внутри своей рамки);
//  - нажимаемое мельче MIN_TAP (по меньшей стороне) — кнопки, ссылки, cursor:pointer;
//  - нажимаемое за краем окна, и докрутить нельзя (нет прокручиваемого предка, который
//    вмещает его целиком);
//  - нажимаемое закрыто чужим элементом (elementFromPoint по центру);
//  - текст вылез из своей коробки (scrollWidth > clientWidth + 4, без намеренных усечений);
//  - текст мельче MIN_FONT (на окнах шире 900 px — MIN_FONT_DESKTOP);
//  - строка обрезана: многоточием, рамкой с overflow:hidden или краем окна; вылезла за свою
//    плитку; слово разорвано посередине без дефиса; две надписи одной плитки друг на друге.
//    Смотрится весь текст экрана, и прокрученный за край списка тоже;
//  - клетка поля мельче MIN_CELL.
//
// Пороги переопределяются: MIN_TAP=60 node ... — прогон обязан упасть.
//
//   node scripts/with-server.mjs scripts/qa-layout.mjs
//   QA_ONLY=360x487 QA_SCREENS=game,hub node scripts/with-server.mjs scripts/qa-layout.mjs
//   QA_LANG=en|es|pt|de|fr|tr … — другой язык; заодно ищет на экране русский текст.
import { chromium } from 'playwright';
import { mkdirSync, readFileSync, readdirSync } from 'node:fs';

// Язык — параметр прогона: у английских строк другая длина, и матрицу гоняют на каждом.
const LANG = process.env.QA_LANG ?? 'ru';
const BASE_URL = process.env.GAME_URL ?? 'http://127.0.0.1:5174/';
const URL = `${BASE_URL}${BASE_URL.includes('?') ? '&' : '?'}lang=${LANG}`;
// Подписи кнопок, по которым ходит проверка, — из словаря языка прогона.
const dict = {};
if (LANG !== 'ru') {
  const dir = new globalThis.URL(`../src/i18n/${LANG}/`, import.meta.url);
  for (const f of readdirSync(dir, { recursive: true })) if (f.endsWith('.json')) Object.assign(dict, JSON.parse(readFileSync(new globalThis.URL(f.replace(/\\/g, '/'), dir), 'utf8')));
}
const tr = ru => dict[ru] ?? ru;
const rx = ru => new RegExp(tr(ru).replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s/g, '\\s'));
const RX = {
  cont: rx('Продолжить →'),
  contExact: tr('Продолжить'),
  tasks: rx('Задания'),
  collection: rx('Коллекция'),
  upgrades: rx('Улучшения'),
  menu: rx('← Меню'),
  settings: new RegExp(`^${rx('Настройки').source}$`),
};
const MIN_TAP = Number(process.env.MIN_TAP ?? 44);
const MIN_FONT = Number(process.env.MIN_FONT ?? 11);
const MIN_FONT_DESKTOP = Number(process.env.MIN_FONT_DESKTOP ?? 12);
const MIN_CELL = Number(process.env.MIN_CELL ?? 40);
const SHOTS = process.env.QA_SHOTS ?? 'qa-shots';

const WINDOWS = [
  [320, 430], [360, 487], [360, 603], [360, 636], [375, 503], [390, 523], [390, 760], [412, 915],
  [568, 260], [712, 292], [743, 360], [767, 330], [844, 320],
  [768, 1024], [1186, 700], [1366, 768], [1600, 900], [1920, 1080],
  // 640×480 — окно проверки GamePix; остальные — рамки CrazyGames (docs.crazygames.com/requirements/technical).
  [640, 480], [800, 450], [821, 462], [907, 510], [1077, 606], [1080, 607], [1216, 684], [1280, 720], [1536, 864],
];
const only = process.env.QA_ONLY?.split(',');
const windows = only ? WINDOWS.filter(([w, h]) => only.includes(`${w}x${h}`)) : WINDOWS;
const SCREENS = (process.env.QA_SCREENS ?? 'newgame,dialog,menu,settings,game,orderready,iteminfo,geninfo,storage,hub,room,roomdone,roomshop,roomtoast,endlesshub,endlessroom,daily,collection,shop,help,dailybonus,collectionall,roomlong,finale,consent,privacy,statsettings').split(',');

mkdirSync(SHOTS, { recursive: true });
// Браузер — свой на каждое окно: за весь обход он съедал память и падал посреди матрицы,
// а упавшие сцены выглядели дефектами игры.
let b = await chromium.launch();
const findings = [];
const pageErrors = [];

// Сохранение «игрок прошёл обучение»: экраны открыты, окна не всплывают.
const seed = () => {
  localStorage.setItem('tutorialStep', 'done');
  localStorage.setItem('shownBeats', JSON.stringify(['start', 'start_b', 'first_order', 'first_upgrade', 'tom_garage']));
  localStorage.setItem('lastDailyBonus', String(Date.now()));
};

async function newPlayerPage(w, h, fresh = false) {
  const ctx = await b.newContext({ viewport: { width: w, height: h }, hasTouch: w < 768 });
  const p = await ctx.newPage();
  p.on('pageerror', e => pageErrors.push(`${w}x${h}: ${e.message}`));
  await p.goto(URL, { timeout: 90_000 });
  await p.waitForSelector('[data-grid-cell-index]', { timeout: 30_000 });
  if (fresh === 'dialog') {
    // Сюжетное окно с самой длинной репликой: окна диалогов тоже надо мерить, а не закрывать.
    await p.evaluate(async () => {
      const { STORY_BEATS } = await import('/src/story/storyData.ts');
      const longest = STORY_BEATS.filter(b => !b.chainOnly).sort((a, b) => b.text.length - a.text.length)[0];
      localStorage.setItem('tutorialStep', 'done');
      localStorage.setItem('lastDailyBonus', String(Date.now()));
      localStorage.setItem('shownBeats', JSON.stringify(STORY_BEATS.map(b => b.id).filter(id => id !== longest.id)));
      const key = 'emoji_merge_harbor_state_v2';
      const save = JSON.parse(localStorage.getItem(key));
      // Условие самой длинной сцены должно выполниться, каким бы оно ни было: уровень 100, все
      // зоны открыты, вся мебель куплена (сцены «зона обставлена» из пакетов). Финал кафе отмечен
      // показанным, чтобы не встал вместо сцены.
      const { HUB_ZONES, UPGRADES } = await import('/src/progressionData.ts');
      const { progressZoneId } = await import('/src/types.ts');
      save.progState.level = 100;
      save.progState.unlockedZones = HUB_ZONES.map(z => progressZoneId(z.id));
      save.progState.purchasedUpgrades = UPGRADES.filter(u => u.effectType === 'visual').map(u => u.id);
      localStorage.setItem(key, JSON.stringify(save));
      localStorage.setItem('finaleShown', '1');
    });
    await p.reload();
    await p.getByRole('button', { name: RX.cont }).click({ timeout: 15_000 });
    await p.waitForSelector('.dm-choice', { timeout: 10_000 });
  } else if (!fresh) {
    // Сохранение из localStorage игра читает при запуске — после записи перезагружаем.
    await p.evaluate(seed);
    await p.reload();
    await p.getByRole('button', { name: RX.cont }).click({ timeout: 15_000 });
    await p.waitForTimeout(500);
    await closeOverlays(p);
  }
  return { ctx, p };
}

const click = async (p, sel) => { await p.locator(sel).first().click({ timeout: 5000 }); await p.waitForTimeout(450); };
const clickText = async (p, re) => { await p.getByRole('button', { name: re }).first().click({ timeout: 5000 }); await p.waitForTimeout(450); };
const closeOverlays = async p => {
  for (let i = 0; i < 4; i++) {
    const fb = p.locator('[data-tut-fallback]');
    if (await fb.count() && await fb.first().isVisible()) { await fb.first().click(); await p.waitForTimeout(350); } else break;
  }
};

const statsOn = async p => {
  await p.evaluate(() => localStorage.setItem('emh_qa_analytics', '1'));
  await p.reload();
  await p.getByRole('button', { name: RX.cont }).click({ timeout: 15_000 });
  await p.waitForTimeout(500);
  await closeOverlays(p);
  if (await p.locator('[data-grid-cell-index]').count()) await click(p, '[data-tut="home"]');
};
const NAV = {
  // Новый игрок: сразу поле, рука обучения поверх.
  newgame: async () => {},
  dialog: async () => {},
  game: async p => { if (!(await p.locator('[data-grid-cell-index]').count())) { await click(p, '[data-tut="play"]'); } },
  // Заказ собран: на карточке появляется «Отдать». Без этого состояния кнопки нет в DOM,
  // и 216 зелёных сцен проверяли поле, в котором самого нажимаемого элемента игры не было:
  // 4 декабря 2026 она оказалась 79×26 px и уезжала за левый край окна 568×260.
  orderready: async p => {
    await NAV.game(p);
    await p.evaluate(async () => {
      const { ALL_ITEMS } = await import('/src/types.ts');
      const key = 'emoji_merge_harbor_state_v2';
      const save = JSON.parse(localStorage.getItem(key));
      const need = [];
      for (const o of save.gameState.orders ?? []) {
        for (const r of o.requirements ?? []) {
          for (let i = 0; i < Math.max(1, r.count); i++) need.push(r.itemId);
        }
      }
      const free = save.gameState.grid
        .map((c, i) => ({ c, i }))
        .filter(({ c }) => c.cellType === 'empty');
      need.forEach((id, k) => {
        const slot = free[k];
        if (!slot) return;
        const d = ALL_ITEMS[id];
        save.gameState.grid[slot.i] = {
          ...slot.c,
          cellType: 'item',
          item: id,
          itemLevel: d?.level ?? 1,
          chainId: d?.chain ?? null,
        };
      });
      localStorage.setItem(key, JSON.stringify(save));
    });
    // После перезагрузки игра возвращается в меню: путь к полю тот же, каким идёт игрок.
    await p.reload();
    await p.getByRole('button', { name: RX.cont }).click({ timeout: 15_000 }).catch(() => {});
    await p.waitForTimeout(500);
    await closeOverlays(p);
    if (!(await p.locator('[data-grid-cell-index]').count())) {
      await click(p, '[data-tut="play"]');
      await closeOverlays(p);
    }
    // Сцена обязана быть той, за которую себя выдаёт: без кнопки проверять нечего.
    await p.waitForSelector('[data-tut="deliver"]', { timeout: 15_000 });
  },
  // Карточки-справки на поле: предмет из заказа и выделенный генератор (там жил эмодзи 🔍-генератора).
  iteminfo: async p => { await NAV.game(p); await click(p, '[data-item-hint]'); },
  geninfo: async p => {
    await NAV.game(p);
    await p.locator('[data-grid-cell-index]:has(img[src*="items/gen_"])').first().click({ timeout: 5000 });
    await p.waitForTimeout(300);
    await click(p, '[data-cell-info]');
  },
  // Склад с кухни (src/storage.ts): полный, 12 мест, предметы с самыми длинными названиями.
  storage: async p => {
    await p.evaluate(async () => {
      const { ALL_ITEMS, itemIsMergeable } = await import('/src/types.ts');
      const key = 'emoji_merge_harbor_state_v2';
      const save = JSON.parse(localStorage.getItem(key));
      const longest = Object.values(ALL_ITEMS).filter(d => itemIsMergeable(d) && d.chain !== 'meta_cobweb')
        .sort((a, b) => b.name.length - a.name.length).slice(0, 12).map(d => d.id);
      // Сюжет 12-го уровня не должен закрыть хаб: все реплики — уже показаны.
      const { STORY_BEATS } = await import('/src/story/storyData.ts');
      localStorage.setItem('shownBeats', JSON.stringify(STORY_BEATS.map(b => b.id)));
      save.progState.level = 12;
      save.gameState.storage = longest;
      save.gameState.storageSlots = 12;
      localStorage.setItem(key, JSON.stringify(save));
    });
    await p.reload();
    await p.getByRole('button', { name: RX.cont }).first().click({ timeout: 15_000 }).catch(() => {});
    await p.waitForTimeout(500);
    await NAV.game(p);
    for (let i = 0; i < 4; i++) {
      const cont = p.getByRole('button', { name: RX.contExact, exact: true });
      if (!(await cont.count())) break;
      await cont.first().click();
      await p.waitForTimeout(400);
    }
    await closeOverlays(p);
    await click(p, '[data-storage-button]');
    await p.waitForSelector('[data-storage-modal]', { timeout: 5000 });
  },
  hub: async p => { await NAV.game(p); await click(p, '[data-tut="home"]'); await closeOverlays(p); },
  room: async p => { await NAV.hub(p); await click(p, '[data-tut="room-hall"]'); },
  // Зал обставлен целиком, а кухня ещё закрыта: вместо пустого магазина — поздравление и
  // «следующая откроется на уровне N». Без этой сцены карточку не мерил никто.
  roomdone: async p => {
    await p.evaluate(async () => {
      const { UPGRADES } = await import('/src/progressionData.ts');
      const { progressZoneId } = await import('/src/types.ts');
      const key = 'emoji_merge_harbor_state_v2';
      const save = JSON.parse(localStorage.getItem(key));
      const hall = progressZoneId('hall');
      save.progState.level = 2;
      save.progState.purchasedUpgrades = UPGRADES.filter(u => u.zone === hall && u.effectType === 'visual').map(u => u.id);
      localStorage.setItem(key, JSON.stringify(save));
    });
    await p.reload();
    await p.getByRole('button', { name: RX.cont }).first().click({ timeout: 15_000 }).catch(() => {});
    await p.waitForTimeout(500);
    await closeOverlays(p);
    await NAV.room(p);
    await p.waitForSelector('.room-done', { timeout: 10_000 });
  },
  // В комнате купить нечего, а монеты есть — подсказка ведёт в магазин улучшений (07.12.2026).
  roomshop: async p => {
    await p.evaluate(async () => {
      const { UPGRADES } = await import('/src/progressionData.ts');
      const { progressZoneId } = await import('/src/types.ts');
      const key = 'emoji_merge_harbor_state_v2';
      const save = JSON.parse(localStorage.getItem(key));
      const hall = progressZoneId('hall');
      save.progState.level = 3;
      save.progState.coins = 450;
      save.progState.purchasedUpgrades = UPGRADES.filter(u => u.zone === hall && u.effectType === 'visual' && u.requiredLevel <= 3).map(u => u.id);
      localStorage.setItem(key, JSON.stringify(save));
    });
    await p.reload();
    await p.getByRole('button', { name: RX.cont }).first().click({ timeout: 15_000 }).catch(() => {});
    await p.waitForTimeout(500);
    await closeOverlays(p);
    await NAV.room(p);
    await p.waitForSelector('[data-room-shop-hint]', { timeout: 10_000 });
  },
  // Тост после покупки (оценка 06.12.2026: стоял у верхнего края и накрывал «Дом» и монеты).
  roomtoast: async p => {
    await p.evaluate(() => {
      const key = 'emoji_merge_harbor_state_v2';
      const save = JSON.parse(localStorage.getItem(key));
      save.progState.coins = 450;
      localStorage.setItem(key, JSON.stringify(save));
    });
    await p.reload();
    await p.getByRole('button', { name: RX.cont }).first().click({ timeout: 15_000 }).catch(() => {});
    await p.waitForTimeout(500);
    await closeOverlays(p);
    await NAV.room(p);
    await p.locator('.room-list button:not([disabled])').first().click({ timeout: 10_000 });
    await p.waitForSelector('[data-toast]', { timeout: 5_000 });
  },
  // Бесконечный режим: вся мебель куплена, монет хватает на настроение.
  endlesshub: async p => {
    await seedEndless(p); // после «Продолжить» игрок уже на «Доме»
    await p.waitForSelector('[data-fame]', { timeout: 10_000 });
  },
  endlessroom: async p => {
    await seedEndless(p);
    await click(p, '[data-tut="room-hall"]');
    await p.locator('[data-mood="garland"]').first().click({ timeout: 10_000 });
    await p.waitForSelector('.room-canvas[data-mood="garland"]', { timeout: 5_000 });
  },
  daily: async p => { await NAV.hub(p); await clickText(p, RX.tasks); },
  collection: async p => { await NAV.hub(p); await clickText(p, RX.collection); },
  shop: async p => { await NAV.hub(p); await clickText(p, RX.upgrades); },
  // «Как играть» — самый длинный связный текст интерфейса.
  help: async p => { await NAV.game(p); await p.getByRole('button', { name: tr('Справка по игре') }).first().click({ timeout: 5000 }); await p.waitForTimeout(500); },
  dailybonus: async p => {
    await NAV.hub(p);
    await p.evaluate(() => localStorage.removeItem('lastDailyBonus'));
    await p.reload();
    await p.getByRole('button', { name: RX.cont }).first().click({ timeout: 15_000 });
    await p.getByRole('button', { name: rx('Забрать!') }).first().waitFor({ timeout: 8_000 });
  },
  // Коллекция целиком открыта: у нового игрока вместо названий предметов «Ур. 3», и длинные
  // названия не мерил никто.
  collectionall: async p => {
    await p.evaluate(async () => {
      const { ALL_ITEMS } = await import('/src/types.ts');
      const key = 'emoji_merge_harbor_state_v2';
      const save = JSON.parse(localStorage.getItem(key));
      save.progState.collectedItems = Object.fromEntries(Object.keys(ALL_ITEMS).map(id => [id, true]));
      localStorage.setItem(key, JSON.stringify(save));
    });
    await p.reload();
    await p.getByRole('button', { name: RX.cont }).first().click({ timeout: 15_000 });
    await p.waitForTimeout(500);
    await closeOverlays(p);
    await NAV.collection(p);
  },
  // Комната с самыми длинными подписями мебели на языке прогона, ничего не куплено.
  roomlong: async p => {
    const zone = await p.evaluate(async () => {
      const { UPGRADES, HUB_ZONES } = await import('/src/progressionData.ts');
      const { STORY_BEATS } = await import('/src/story/storyData.ts');
      const { progressZoneId } = await import('/src/types.ts');
      const len = id => Math.max(0, ...UPGRADES.filter(u => u.effectType === 'visual' && u.zone === progressZoneId(id)).flatMap(u => [...`${u.name} ${u.description ?? ''}`.split(/\s+/).map(x => x.length * 4), `${u.name}${u.description ?? ''}`.length]));
      const zone = HUB_ZONES.map(z => z.id).sort((a, b) => len(b) - len(a))[0];
      localStorage.setItem('shownBeats', JSON.stringify(STORY_BEATS.map(b => b.id)));
      const key = 'emoji_merge_harbor_state_v2';
      const save = JSON.parse(localStorage.getItem(key));
      save.progState.level = 100;
      save.progState.coins = 98765;
      save.progState.unlockedZones = HUB_ZONES.map(z => progressZoneId(z.id));
      localStorage.setItem(key, JSON.stringify(save));
      return zone;
    });
    await p.reload();
    await p.getByRole('button', { name: RX.cont }).first().click({ timeout: 15_000 });
    await p.waitForTimeout(500);
    await closeOverlays(p);
    await p.locator(`[data-tut="room-${zone}"]`).first().click({ timeout: 8_000 });
    await p.waitForSelector('.room-list', { timeout: 8_000 });
  },
  finale: async p => {
    await seedEndless(p);
    await p.evaluate(() => localStorage.removeItem('finaleShown'));
    await p.reload();
    await p.getByRole('button', { name: RX.cont }).first().click({ timeout: 15_000 });
    await p.getByRole('button', { name: rx('Продолжить играть') }).first().waitFor({ timeout: 10_000 });
  },
  menu: async p => { await NAV.hub(p); await clickText(p, RX.menu); },
  // Вопрос о статистике, «Конфиденциальность» и строка в настройках: есть только в сборках с
  // внешней аналитикой, на dev-сервере их включает ключ emh_qa_analytics.
  consent: async p => { await statsOn(p); await p.waitForSelector('[data-consent-bar]', { timeout: 8000 }); },
  privacy: async p => {
    await p.evaluate(() => localStorage.setItem('emh_player_v1', 'ffffffff-ffff-4fff-8fff-ffffffffffff'));
    await NAV.consent(p); await click(p, '[data-consent-bar] button');
  },
  statsettings: async p => {
    await statsOn(p); await clickText(p, RX.menu); await clickText(p, RX.settings);
    await p.locator('[data-stats-row]').scrollIntoViewIfNeeded(); await p.waitForTimeout(300);
  },
  settings: async p => { await NAV.menu(p); await clickText(p, RX.settings); },
};

async function seedEndless(p) {
  await p.evaluate(async () => {
    const { UPGRADES } = await import('/src/progressionData.ts');
    const { STORY_BEATS } = await import('/src/story/storyData.ts');
    localStorage.setItem('shownBeats', JSON.stringify(STORY_BEATS.map(b => b.id)));
    const key = 'emoji_merge_harbor_state_v2';
    const save = JSON.parse(localStorage.getItem(key));
    save.progState.level = 100;
    save.progState.coins = 98765;
    save.progState.purchasedUpgrades = UPGRADES.filter(u => u.effectType === 'visual').map(u => u.id);
    save.progState.unlockedZones = [...new Set(UPGRADES.map(u => u.zone).filter(z => z !== 'meta'))];
    save.progState.endless = { stars: 12, orders: 17, moods: {}, active: {} };
    localStorage.setItem(key, JSON.stringify(save));
    localStorage.setItem('finaleShown', '1');
  });
  await p.reload();
  await p.getByRole('button', { name: RX.cont }).first().click({ timeout: 15_000 }).catch(() => {});
  await p.waitForTimeout(500);
  await closeOverlays(p);
}

async function audit(p, w, h) {
  return p.evaluate(({ MIN_TAP, MIN_FONT, MIN_FONT_DESKTOP, MIN_CELL, w, FOREIGN }) => {
    const out = [];
    const vw = innerWidth, vh = innerHeight;
    const name = el => (el.getAttribute('aria-label') || el.innerText || el.getAttribute('title') || el.className?.toString?.() || el.tagName).trim().replace(/\s+/g, ' ').slice(0, 40);
    const visible = el => {
      const cs = getComputedStyle(el);
      if (cs.visibility === 'hidden' || cs.display === 'none' || Number(cs.opacity) === 0) return false;
      const r = el.getBoundingClientRect();
      return r.width > 1 && r.height > 1;
    };
    const scroller = el => {
      for (let a = el.parentElement; a && a !== document.documentElement; a = a.parentElement) {
        const cs = getComputedStyle(a);
        if (/(auto|scroll)/.test(cs.overflowY + cs.overflowX) && (a.scrollHeight > a.clientHeight + 1 || a.scrollWidth > a.clientWidth + 1)) return a;
      }
      return null;
    };
    const clipRect = el => {
      // Видимая часть: пересечение с окном и с рамками прокручиваемых предков.
      let r = el.getBoundingClientRect();
      let x1 = Math.max(0, r.left), y1 = Math.max(0, r.top), x2 = Math.min(vw, r.right), y2 = Math.min(vh, r.bottom);
      for (let a = el.parentElement; a && a !== document.documentElement; a = a.parentElement) {
        const cs = getComputedStyle(a);
        if (/(auto|scroll|hidden|clip)/.test(cs.overflowY + cs.overflowX)) {
          const ar = a.getBoundingClientRect();
          x1 = Math.max(x1, ar.left); y1 = Math.max(y1, ar.top); x2 = Math.min(x2, ar.right); y2 = Math.min(y2, ar.bottom);
        }
      }
      return { x1, y1, x2, y2, w: x2 - x1, h: y2 - y1 };
    };

    // Открытое окно (fixed-слой размером почти с экран): всё под ним закрыто по замыслу,
    // проверяем только его содержимое. Сквозные слои (pointer-events:none) не считаются.
    let overlay = null;
    for (let a = document.elementFromPoint(vw / 2, vh / 2); a && a !== document.body; a = a.parentElement) {
      const cs = getComputedStyle(a), r = a.getBoundingClientRect();
      if (cs.position === 'fixed' && r.width >= vw * 0.9 && r.height >= vh * 0.9) overlay = a;
    }
    const inScope = el => !overlay || overlay.contains(el);

    const de = document.documentElement;
    if (de.scrollHeight > vh + 1) out.push(['page-scroll', `страница прокручивается: ${de.scrollHeight} > ${vh}`]);
    if (de.scrollWidth > vw + 1) out.push(['page-scroll-x', `страница шире окна: ${de.scrollWidth} > ${vw}`]);

    const taps = [...document.querySelectorAll('button, a[href], [role="button"], input, select, [data-grid-cell-index]')]
      // cursor:pointer, унаследованный от родителя, — часть родительской кнопки (подпись в строке).
      .concat([...document.querySelectorAll('body *')].filter(el => getComputedStyle(el).cursor === 'pointer'
        && !(el.parentElement && getComputedStyle(el.parentElement).cursor === 'pointer')
        && !el.closest('button, a, [role="button"], [data-grid-cell-index]')))
      .filter(el => visible(el) && !el.disabled && !el.closest('.tut-layer') && inScope(el));
    const seen = new Set();
    for (const el of taps) {
      if (seen.has(el)) continue; seen.add(el);
      const r = el.getBoundingClientRect();
      const isCell = el.hasAttribute('data-grid-cell-index');
      const label = isCell ? 'клетка поля' : name(el);
      const short = Math.min(r.width, r.height);
      if (isCell) {
        // Поле 9 колонок — решение автора 30.11.2026, как у жанра (docs/tehnicheskaya-realizaciya.md).
        // 9 × 40 px с зазорами — 376 px: на узком окне порог — то, что физически даёт ширина
        // (поле от края до края на портрете, справа от шапки в низком ландшафте). Остальным
        // окнам — MIN_CELL: по высоте поле не сжимается, а прокручивается в рамке.
        const landscape = vh <= 520 && vw >= 480;
        const byWidth = Math.floor(((landscape ? vw - 16 - 214 : vw - 4) - 6 - 16) / 9);
        const minCell = Math.min(MIN_CELL, byWidth);
        if (short < minCell - 0.5 && !seen.has('cell')) { seen.add('cell'); out.push(['cell', `клетка поля ${Math.round(short)} px < ${minCell}`]); }
      } else if (short < MIN_TAP - 0.5) out.push(['tap', `«${label}» ${Math.round(r.width)}×${Math.round(r.height)} < ${MIN_TAP}`]);

      const c = clipRect(el);
      const outside = r.bottom > vh + 1 || r.top < -1 || r.right > vw + 1 || r.left < -1;
      if (c.w < 2 || c.h < 2 || outside) {
        const s = scroller(el);
        const fits = s && r.height <= s.clientHeight + 1 && r.width <= s.clientWidth + 1;
        const sr = s?.getBoundingClientRect();
        const scrollerOnScreen = sr && sr.bottom > 0 && sr.top < vh && sr.right > 0 && sr.left < vw;
        if (!fits || !scrollerOnScreen) { if (!isCell) out.push(['unreachable', `«${label}» за краем окна, докрутить нельзя`]); }
        continue;
      }
      if (isCell) continue;
      const cx = (c.x1 + c.x2) / 2, cy = (c.y1 + c.y2) / 2;
      const hit = document.elementFromPoint(cx, cy);
      // Вопрос о статистике накрывает низ «Дома» намеренно и только до ответа. «Играть» и «Меню»
      // в шапке он закрывать не вправе: для них поблажки нет.
      if (hit?.closest('[data-consent-bar]') && !el.closest('header')) continue;
      if (hit && !(el === hit || el.contains(hit) || hit.contains(el)) && getComputedStyle(hit).pointerEvents !== 'none') {
        out.push(['covered', `«${label}» закрыт элементом «${name(hit)}»`]);
      }
    }

    // Тост ничего нажимаемого не накрывает: pointer-events:none его прячет от
    // elementFromPoint, поэтому закрытую им кнопку проверка выше не видит.
    for (const t of document.querySelectorAll('[data-toast]')) {
      if (!visible(t)) continue;
      const tr = t.getBoundingClientRect();
      for (const el of seen) {
        if (typeof el === 'string' || el.hasAttribute('data-grid-cell-index')) continue;
        const r = el.getBoundingClientRect();
        if (r.left < tr.right && r.right > tr.left && r.top < tr.bottom && r.bottom > tr.top) {
          out.push(['toast', `тост накрывает «${name(el)}»`]);
        }
      }
    }

    const minFont = w >= 900 ? MIN_FONT_DESKTOP : MIN_FONT;
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    const fontHits = new Map();
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      const t = n.textContent.trim();
      if (!t || !/[\p{L}\d]/u.test(t)) continue;
      const el = n.parentElement;
      if (!el || !visible(el) || el.closest('.tut-layer') || !inScope(el)) continue;
      const c = clipRect(el);
      if (c.w < 2 || c.h < 2) continue;
      const fs = parseFloat(getComputedStyle(el).fontSize);
      if (fs < minFont - 0.1) {
        const k = `${Math.round(fs)}px`;
        const list = fontHits.get(k) ?? []; if (list.length < 4) list.push(t.slice(0, 24)); fontHits.set(k, list);
      }
      const cs = getComputedStyle(el);
      const truncated = cs.textOverflow === 'ellipsis' || cs.webkitLineClamp !== 'none' && cs.webkitLineClamp;
      if (!truncated && cs.overflow !== 'visible' && el.scrollWidth > el.clientWidth + 4 && el.clientWidth > 0) {
        out.push(['overflow', `текст «${t.slice(0, 30)}» вылез из коробки: ${el.scrollWidth} > ${el.clientWidth}`]);
      }
    }
    // Текст целиком: длинный перевод режется, вылезает из плитки и рвётся посреди слова.
    {
      const opaque = c => { const m = c.match(/[\d.]+/g); return m && (m.length < 4 || Number(m[3]) > 0.05); };
      const tileOf = el => {
        for (let a = el; a && a !== document.body; a = a.parentElement) {
          const cs = getComputedStyle(a);
          if (cs.display === 'inline' || cs.display === 'contents') continue;
          // Прокрученное за край списка — не вылезло: сама плитка дальше не считается.
          if (/(auto|scroll)/.test(cs.overflowY + cs.overflowX)) return null;
          if (opaque(cs.backgroundColor) || cs.backgroundImage !== 'none' || parseFloat(cs.borderTopWidth) > 0 && cs.borderTopStyle !== 'none') return a;
        }
        return null;
      };
      const byTile = new Map();
      const tw = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
      for (let n = tw.nextNode(); n; n = tw.nextNode()) {
        const raw = n.textContent, txt = raw.trim();
        const el = n.parentElement;
        if (!txt || !/[\p{L}\d]/u.test(txt) || !el || el.closest('style,script,.tut-layer') || !visible(el) || !inScope(el)) continue;
        const short = `«${txt.replace(/\s+/g, ' ').slice(0, 40)}»`;
        const cs = getComputedStyle(el), fs = parseFloat(cs.fontSize);
        if (cs.textOverflow === 'ellipsis' && el.scrollWidth > el.clientWidth + 1 && el.clientWidth) out.push(['cut', `${short} обрезан многоточием`]);
        if (cs.webkitLineClamp !== 'none' && el.scrollHeight > el.clientHeight + 2) out.push(['cut', `${short} обрезан по строкам`]);
        const rg = document.createRange();
        for (const m of raw.matchAll(/[^\s\-–—/·]+/g)) {
          if (m[0].length < 4 || el.hasAttribute('data-code')) continue; // номер игрока переносится где угодно
          rg.setStart(n, m.index); rg.setEnd(n, m.index + m[0].length);
          if (new Set([...rg.getClientRects()].map(r => Math.round(r.top))).size > 1) out.push(['word', `слово «${m[0]}» разорвано`]);
        }
        rg.selectNodeContents(n);
        const r = rg.getBoundingClientRect();
        if (r.width < 1) continue;
        const vt = Math.max(4, fs * 0.35);
        const tile = tileOf(el);
        if (tile) {
          const t = tile.getBoundingClientRect();
          if ((r.left < t.left - 2 || r.right > t.right + 2 || r.top < t.top - vt || r.bottom > t.bottom + vt)) out.push(['spill', `${short} вылез за плитку «${name(tile)}»`]);
          const list = byTile.get(tile) ?? []; byTile.set(tile, list);
          for (const o of list) {
            if (o.el === el) continue;
            const ox = Math.min(r.right, o.r.right) - Math.max(r.left, o.r.left), oy = Math.min(r.bottom, o.r.bottom) - Math.max(r.top, o.r.top);
            // Инлайновые куски одной фразы (<b> внутри абзаца) перекрываются рамками по замыслу.
            const inline = getComputedStyle(el).display === 'inline' || getComputedStyle(o.el).display === 'inline';
            if (!inline && ox > 3 && oy > vt) out.push(['overlap', `${short} поверх ${o.short}`]);
          }
          list.push({ el, r, short });
        }
        for (let a = el; a && a !== document.documentElement; a = a.parentElement) {
          const c = getComputedStyle(a);
          if (/(auto|scroll)/.test(c.overflowY + c.overflowX)) break;
          if (/(hidden|clip)/.test(c.overflowX + c.overflowY)) {
            const t = a.getBoundingClientRect();
            if (r.left < t.left - 2 || r.right > t.right + 2 || r.top < t.top - vt || r.bottom > t.bottom + vt) { out.push(['cut', `${short} срезан рамкой`]); break; }
          }
          if (c.position === 'fixed') break;
        }
        if (r.left < -2 || r.right > vw + 2) if (!scroller(el)) out.push(['cut', `${short} за краем окна`]);
      }
    }
    // Эмодзи в интерфейсе: под нарисованным артом они читаются как заглушка, и на каждой
    // системе выглядят по-своему. Иконки — картинки предметов или lucide. Типографские
    // знаки (✓ ✦ → ·) не пиктограммы и сюда не попадают.
    {
      const emo = /\p{Extended_Pictographic}/u;
      const hits = new Set();
      const tw = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
      for (let n = tw.nextNode(); n; n = tw.nextNode()) {
        const t = n.textContent ?? '';
        if (!emo.test(t.replace(/[©®™]/g, ''))) continue;
        const el = n.parentElement;
        if (!el || !visible(el)) continue;
        const r = el.getBoundingClientRect();
        if (r.bottom < 0 || r.top > vh || r.right < 0 || r.left > vw) continue;
        hits.add(t.trim().slice(0, 30));
      }
      if (hits.size) out.push(['emoji', `эмодзи в интерфейсе: ${[...hits].slice(0, 5).map(x => `«${x}»`).join(', ')}`]);
    }
    for (const [k, list] of fontHits) out.push(['font', `кегль ${k} < ${minFont}: ${list.map(s => `«${s}»`).join(', ')}`]);
    // Не русская версия: ни одной видимой русской строки — ни в тексте, ни в подписях для чтеца.
    if (FOREIGN) {
      const ru = new Set();
      const tw = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
      for (let n = tw.nextNode(); n; n = tw.nextNode()) {
        const t = n.textContent ?? '';
        if (!/[А-Яа-яЁё]/.test(t) || !n.parentElement || !visible(n.parentElement)) continue;
        if (n.parentElement.closest('[data-lang-picker]')) continue; // «Русский» в переключателе — намеренно
        ru.add(t.trim().slice(0, 40));
      }
      for (const el of document.querySelectorAll('[aria-label],[title],img[alt]')) {
        const t = el.getAttribute('aria-label') || el.getAttribute('title') || el.getAttribute('alt') || '';
        if (/[А-Яа-яЁё]/.test(t) && visible(el)) ru.add(t.trim().slice(0, 40));
      }
      if (ru.size) out.push(['lang', `русский текст в переводе (${ru.size}): ${[...ru].slice(0, 6).map(x => `«${x}»`).join(', ')}`]);
    }
    return out;
  }, { MIN_TAP, MIN_FONT, MIN_FONT_DESKTOP, MIN_CELL, w, FOREIGN: LANG !== 'ru' });
}

for (const [w, h] of windows) {
  await b.close().catch(() => {});
  b = await chromium.launch();
  for (const screen of SCREENS) {
    let ctx = null;
    try {
      const opened = await newPlayerPage(w, h, screen === 'newgame' ? true : screen === 'dialog' ? 'dialog' : false);
      ctx = opened.ctx;
      const p = opened.p;
      await NAV[screen](p);
      await p.waitForTimeout(700);
      const res = await audit(p, w, h);
      await p.screenshot({ path: `${SHOTS}/${w}x${h}-${screen}.png` });
      const uniq = [...new Map(res.map(r => [r.join('|'), r])).values()];
      for (const [kind, msg] of uniq) findings.push({ win: `${w}x${h}`, screen, kind, msg });
      console.log(`${uniq.length ? 'FAIL' : '  ok'} ${w}x${h} ${screen}${uniq.length ? ` — ${uniq.length}` : ''}`);
    } catch (e) {
      findings.push({ win: `${w}x${h}`, screen, kind: 'nav', msg: `не дошёл до экрана: ${e.message.split('\n')[0]}` });
      console.log(`FAIL ${w}x${h} ${screen} — не дошёл до экрана`);
      await ctx?.pages()[0]?.screenshot({ path: `${SHOTS}/${w}x${h}-${screen}-nav.png` }).catch(() => {});
    }
    await ctx?.close().catch(() => {});
  }
}

// Сводка: одинаковые находки на разных окнах — одной строкой.
const groups = new Map();
for (const f of findings) {
  const k = `${f.screen} | ${f.kind} | ${f.msg.replace(/\d+(?=\s*(px|×|>|<))/g, 'N')}`;
  const g = groups.get(k) ?? { ...f, wins: [] }; g.wins.push(f.win); groups.set(k, g);
}
console.log(`\nНаходок: ${findings.length}, разных: ${groups.size}`);
for (const g of [...groups.values()].sort((a, b) => a.screen.localeCompare(b.screen) || a.kind.localeCompare(b.kind))) {
  console.log(`[${g.screen}] ${g.kind}: ${g.msg}  ← ${g.wins.length === windows.length ? 'все окна' : g.wins.join(' ')}`);
}
for (const e of pageErrors) console.log(`PAGEERROR ${e}`);
await b.close();
process.exit(findings.length || pageErrors.length ? 1 : 0);
