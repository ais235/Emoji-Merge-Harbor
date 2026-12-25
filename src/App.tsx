/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { store } from "./utils/storage";
import { useState, useEffect, useLayoutEffect, useCallback, useRef, useMemo } from "react";
import { flushSync } from "react-dom";
import { motion, AnimatePresence } from "motion/react";
import { Play, Star } from "lucide-react";
import {
  GameState,
  ALL_ITEMS,
  ITEM_CHAINS,
  orderIsFulfilled,
  orderAllRemainingSatisfiedFromGrid,
  collectIndicesForFullOrderDelivery,
  ProgressionState,
  type AppScreen,
  type ActiveZone,
  progressZoneId,
  activeZoneFromGeneratorItemId,
  generatorItemIdForZone,
  isActiveZone,
  type GridCell,
  type FieldProgressState,
  type CoinFlyState,
  isOpenCellType,
  isBlockedCellType,
  itemIsGenerator,
  itemIsMergeable,
  itemIsResourcePickup,
  COIN_PICKUP_ITEM_ID,
  ENERGY_PICKUP_ITEM_ID,
  GENERATOR_RESOURCE_DROP_CHANCE,
} from "./types";
import MainMenuScreen from "./screens/MainMenuScreen";
import CafeHubScreen from "./screens/CafeHubScreen";
import RoomScreen from "./screens/RoomScreen";
import GameScreen from "./screens/GameScreen";
import CollectionScreen from "./screens/CollectionScreen";
import { ProgressionManager } from "./progressionManager";
import { onUpgradePurchased } from "./upgradeDialogs";
import { cafeRestoration, HUB_ZONES, mergeUnlockedZonesForLevel, migrateLegacyUpgradeIds, UPGRADES, affordableShopUpgrades, roomFurnitureProgress } from "./progressionData";
import { initOnce, newlyCompleted, track, trackOnce, trackSessionStart } from "./analytics";
import { consentNeeded, setAnalyticsConsent } from "./analyticsAdapters";
import { adsAvailable } from "./services/AbstractAdService";
import { listenBackButton, useBack } from "./utils/backButton";
import { ConsentBar, PrivacyModal } from "./components/Privacy";
import { applyOrderToFame, buyMood, endlessOf, fameGoal, fameReward, isEndlessUnlocked, setActiveMood, type MoodId } from "./endless";
import {
  hydrateCollectionFromGrid,
  normalizeCollectionFields,
  registerCollectiblesBulk,
} from "./collection";
import CoinShopModal from "./components/CoinShopModal";
import SettingsModal from "./components/SettingsModal";
import DialogModal from "./components/DialogModal";
import DailyBonusModal from "./components/DailyBonusModal";
import TutorialHand from "./components/TutorialHand";
import FinaleScene from "./components/FinaleScene";
import ToastBar from "./components/ToastBar";
import { FACADE_STAGE_SEEN_KEY } from "./components/FacadeHero";
import {
  advanceTutorial,
  loadTutorialStep,
  saveTutorialStep,
  tutorialOnField,
  tutorialTarget,
  type TutorialStep,
} from "./tutorial";
import DailyScreen from "./screens/DailyScreen";
import {
  applyQuestProgress,
  loadDailyQuests,
  saveDailyQuests,
  getHomeQuestSummary,
  tryClaimDailyQuest,
  tryClaimWeekly,
  type DailyQuestsState,
  type QuestProgressType,
} from "./dailyQuests";
import { StoryEngine } from "./story/StoryEngine";
import { STORY_BEATS } from "./story/storyData";
import type { StoryBeat } from "./story/storyData";
import { initAudio, initSoundPreferenceFromStorage, isSoundMuted, setSoundMuted, sounds } from "./utils/sounds";
import {
  initMusicPreferenceFromStorage,
  isMusicEnabled,
  playBackgroundMusicIfAllowed,
  setMusicEnabled,
  setupMusicRuntime,
} from "./utils/music";
import { playSfx } from "./utils/playSfx";
import CoinFlyBurst, { type CoinFlyBurstSpec } from "./components/CoinFlyBurst";
import { pickEmptyCellForGeneratorSpawn } from "./utils/grid";
import { checkBuyStorageSlot, sellCell, storageOf, storeCell, takeFromStorage } from "./storage";
import { checkGeneratorUpgrade, generatorLevelOf, rollGeneratorTier, upgradedGeneratorCell } from "./generators";
import { hasEffectiveMoves } from "./utils/availableMoves";
import { migrateLegacyGridCell } from "./utils/gridUnlockHelpers";
import { buildInitialGrid, type BuildInitialGridResult } from "./utils/buildInitialGrid";
import {
  handleMergeFieldProgress,
  handleOrderFieldProgress,
  migrateFieldProgressFromGrid,
} from "./utils/mergeFieldProgress";
import { emptyGridCell, generatorGridCell, itemGridCell, movedGridCell, withSyncedItemMeta } from "./utils/gridCells";
import {
  bumpMaxSeenItemLevelFromGrid,
} from "./utils/sessionGridProgress";
import {
  COINS_AD_COOLDOWN_MS,
  COINS_AD_REWARD,
  ENERGY_AD_COOLDOWN_MS,
  ENERGY_AD_REWARD,
  ENERGY_MAX_DEFAULT,
  ENERGY_ORDER_COMPLETE_BONUS,
  ENERGY_REGEN_INTERVAL_MS,
} from "./gameBalance";
import { AbstractAdService } from "./services/AbstractAdService";
import { gameplayActive, gameplayStart, happyMoment, initPlatform, interstitial, interstitialDue, platformLoaded } from "./services/platform";
import { audioLocks } from "./utils/audioLock";
import {
  upgradeZoneToActiveZone,
} from "./utils/roomOrderLimit";
import {
  canDeliverReconstructionItem,
  defaultReconstructionState,
  getCurrentReconstructionStage,
  normalizeReconstructionState,
  tickReconstructionAfterOrderComplete,
  tryCompleteReconstructionItemsStage,
  tryDeliverReconstructionItem,
} from "./reconstruction";
import { syncUnlockedGeneratorsForLevel, type AddedGeneratorFx } from "./utils/generatorProgression";
import { LAST_SAVE_AT_KEY, readSave, SAVE_KEY, serializeSave } from "./save/saveFormat";
import {
  activeOrderSlots,
  createInitialOrders,
  createTutorialOrders,
  generateNewOrder,
  normalizeOrdersFromStorage,
  repairActiveOrdersUniqueItemIds,
} from "./orders";

import { t } from "./i18n";
/** Бонус доступен раз в ~сутки; стрик рвётся, если игрок не заходил больше двух суток. */
const DAILY_BONUS_COOLDOWN_MS = 20 * 60 * 60 * 1000;
const DAILY_STREAK_BREAK_MS = 48 * 60 * 60 * 1000;

/**
 * День стрика для следующего получения бонуса.
 * Раньше счётчик просто рос при каждом заборе и не сбрасывался при пропусках,
 * то есть «7 дней подряд» можно было собрать с любыми перерывами.
 */
function dailyStreakDayForNextClaim(lastClaimAt: number | null, now: number): number {
  const stored = Number(store.getItem(DAILY_STREAK_KEY) || "0");
  const prevDay = Number.isFinite(stored) ? Math.min(7, Math.max(0, Math.floor(stored))) : 0;
  if (lastClaimAt == null || now - lastClaimAt > DAILY_STREAK_BREAK_MS) return 1;
  return prevDay >= 7 ? 1 : prevDay + 1;
}

const SHOWN_BEATS_KEY = "shownBeats";
const FINALE_SHOWN_KEY = "finaleShown";

function readShownBeats(): string[] {
  try {
    const raw = store.getItem(SHOWN_BEATS_KEY);
    if (!raw) return [];
    const p = JSON.parse(raw);
    return Array.isArray(p) ? p.filter((x): x is string => typeof x === "string") : [];
  } catch {
    return [];
  }
}
const LAST_DAILY_BONUS_KEY = "lastDailyBonus";
const DAILY_STREAK_KEY = "dailyStreak";
const SHOWN_UPGRADE_HINTS_KEY = "shownUpgradeHints";
const SHOWN_ROOM_HINTS_KEY = "shownRoomHints";
const adService = new AbstractAdService();

const GRID_WIDTH = 9;
const GRID_HEIGHT = 12;
const MAX_GRID_CELLS = GRID_WIDTH * GRID_HEIGHT;
/** Стартовый и базовый максимум энергии (до бонусов из прогрессии). */
const INITIAL_ENERGY = ENERGY_MAX_DEFAULT;

/** Ключи и формат сохранения — в `src/save/saveFormat.ts` (версия, переносы, чистка). */
const STORAGE_KEY = SAVE_KEY;

function readSaveAgeMinutes(): number | null {
  if (typeof localStorage === "undefined") return null;
  try {
    const t = store.getItem(LAST_SAVE_AT_KEY);
    if (!t) return null;
    const n = Number(t);
    if (Number.isNaN(n)) return null;
    return Math.floor((Date.now() - n) / 60000);
  } catch {
    return null;
  }
}

/** Генератор комнаты в первой свободной обычной клетке (новая сетка / сессия). */
function placeInitialGenerator(grid: GridCell[], zone: ActiveZone): GridCell[] {
  const next = grid.map((c) => ({ ...c }));
  const i = next.findIndex((c) => c.cellType === "empty" && c.item === null);
  if (i >= 0) {
    next[i] = generatorGridCell(generatorItemIdForZone(zone));
  }
  return next;
}


/** Два тапа сливают предметы только если это реально слияние; обмен местами остаётся за драгом. */
function canMergeGridPair(grid: GridCell[], from: number, to: number): boolean {
  if (from === to) return false;
  const a = grid[from];
  const b = grid[to];
  if (!a || !b || !a.item || a.item !== b.item) return false;
  // Предмет в пузыре ещё не принадлежит игроку: сначала лопни, потом сливай.
  if (a.bubbled || b.bubbled) return false;
  if (a.cellType !== "item") return false;
  if (b.cellType !== "item" && b.cellType !== "cobweb") return false;
  const def = ALL_ITEMS[a.item];
  if (!def || !itemIsMergeable(def)) return false;
  if (b.cellType === "cobweb" && def.level !== b.itemLevel) return false;
  return Boolean(ITEM_CHAINS[def.chain]?.items[def.level]);
}

function gridHasGenerator(grid: GridCell[]): boolean {
  return grid.some((c) => {
    if (!c.item) return false;
    const d = ALL_ITEMS[c.item];
    return Boolean(d && itemIsGenerator(d));
  });
}

/** Старые сохранения без генератора — ставим генератор текущей комнаты. */
function ensureGeneratorOnGrid(grid: GridCell[], zone: ActiveZone): GridCell[] {
  if (gridHasGenerator(grid)) return grid;
  return placeInitialGenerator(grid.map((c) => ({ ...c })), zone);
}

function inferPlayZoneFromGrid(grid: GridCell[]): ActiveZone {
  for (const c of grid) {
    if (!c.item) continue;
    const z = activeZoneFromGeneratorItemId(c.item);
    if (z) return z;
  }
  return "hall";
}

function buildFreshPlayGrid(zone: ActiveZone): BuildInitialGridResult {
  return buildInitialGrid(GRID_WIDTH, GRID_HEIGHT, zone);
}

function normalizeFieldProgressFromStorage(
  raw: unknown,
  grid: GridCell[],
  totalOrdersCompletedFallback: number
): FieldProgressState {
  const migrated = migrateFieldProgressFromGrid(grid, GRID_WIDTH, GRID_HEIGHT, totalOrdersCompletedFallback);
  if (raw && typeof raw === "object") {
    const o = raw as Record<string, unknown>;
    const q = o.unlockQueues;
    if (q && typeof q === "object") {
      const qq = q as Record<string, unknown>;
      const z1 = qq.zone_1;
      const z2 = qq.zone_2;
      const z3 = qq.zone_3;
      if (Array.isArray(z1) && Array.isArray(z2) && Array.isArray(z3)) {
        const nums = (arr: unknown[]) =>
          arr.filter((x): x is number => typeof x === "number" && x >= 0 && Number.isFinite(x) && Number.isInteger(x));
        return {
          unlockQueues: {
            zone_1: nums(z1),
            zone_2: nums(z2),
            zone_3: nums(z3),
          },
          zone1MergeProgress:
            typeof o.zone1MergeProgress === "number"
              ? Math.max(0, Math.floor(o.zone1MergeProgress))
              : migrated.zone1MergeProgress,
          ordersForFieldProgress:
            typeof o.ordersForFieldProgress === "number"
              ? Math.max(0, Math.floor(o.ordersForFieldProgress))
              : migrated.ordersForFieldProgress,
        };
      }
    }
  }
  return migrated;
}

function normalizeGridFromStorage(rawGrid: unknown, expectedLen: number): GridCell[] | null {
  if (!Array.isArray(rawGrid) || rawGrid.length !== expectedLen) return null;
  return rawGrid.map((entry) => migrateLegacyGridCell(entry));
}

function applyEnergyCapsForProgress(gs: GameState, prog: ProgressionState): GameState {
  const bonuses = new ProgressionManager(prog).getActiveBonuses();
  const cap = INITIAL_ENERGY + bonuses.energy_max;
  return {
    ...gs,
    maxEnergy: cap,
    energy: Math.min(gs.energy, cap),
    lastEnergyRegenAt: gs.lastEnergyRegenAt ?? Date.now(),
  };
}

/**
 * Реген энергии по времени, а не по тикам таймера: работает и пока вкладка закрыта,
 * и когда браузер тормозит фоновые интервалы. `lastEnergyRegenAt` двигаем ровно на
 * начисленные интервалы, чтобы остаток времени не терялся.
 */
function withEnergyRegenFromClock(gs: GameState, now = Date.now()): GameState {
  if (gs.energy >= gs.maxEnergy) {
    // Полная шкала: держим точку отсчёта свежей, иначе после первой траты
    // «до следующей» покажет случайный остаток от давнего таймстампа.
    if (now - gs.lastEnergyRegenAt < ENERGY_REGEN_INTERVAL_MS) return gs;
    return { ...gs, lastEnergyRegenAt: now };
  }
  const elapsed = now - gs.lastEnergyRegenAt;
  if (elapsed < ENERGY_REGEN_INTERVAL_MS) return gs;
  const gained = Math.floor(elapsed / ENERGY_REGEN_INTERVAL_MS);
  const energy = Math.min(gs.maxEnergy, gs.energy + gained);
  return {
    ...gs,
    energy,
    lastEnergyRegenAt:
      energy >= gs.maxEnergy ? now : gs.lastEnergyRegenAt + gained * ENERGY_REGEN_INTERVAL_MS,
  };
}

function nextAvailableVisualUpgrade(prog: Pick<ProgressionState, "level" | "purchasedUpgrades" | "unlockedZones">): {
  id: string;
  cost: number;
  name: string;
} | null {
  const candidates = UPGRADES.filter((u) => {
    if (u.effectType !== "visual") return false;
    if (prog.purchasedUpgrades.includes(u.id)) return false;
    if (prog.level < u.requiredLevel) return false;
    if (u.zone !== "meta" && !prog.unlockedZones.includes(u.zone)) return false;
    return true;
  }).sort((a, b) => a.cost - b.cost || a.requiredLevel - b.requiredLevel);
  const first = candidates[0];
  return first ? { id: first.id, cost: first.cost, name: first.name } : null;
}

function hydrateGameStateFromStorage(
  raw: unknown,
  defaultLevel = 1,
  progForOrderLimit: Pick<
    ProgressionState,
    "purchasedUpgrades" | "level" | "totalOrdersCompleted" | "collectedItems"
  > | null = null
): GameState | null {
  if (!raw || typeof raw !== "object") return null;
  const g = raw as Record<string, unknown>;
  const playZone = isActiveZone(g.playZone) ? (g.playZone as ActiveZone) : "hall";
  let grid = normalizeGridFromStorage(g.grid, MAX_GRID_CELLS);
  let fieldProgress: FieldProgressState;
  if (!grid || grid.length !== MAX_GRID_CELLS) {
    const built = buildFreshPlayGrid(playZone);
    grid = ensureGeneratorOnGrid(built.grid, playZone);
    fieldProgress = built.fieldProgress;
  } else {
    grid = ensureGeneratorOnGrid(grid, playZone);
    const ordersHint =
      typeof progForOrderLimit?.totalOrdersCompleted === "number"
        ? Math.max(0, Math.floor(progForOrderLimit.totalOrdersCompleted))
        : 0;
    fieldProgress = normalizeFieldProgressFromStorage(g.fieldProgress, grid, ordersHint);
  }
  const inferredZone = isActiveZone(g.playZone) ? g.playZone : inferPlayZoneFromGrid(grid);
  const lastEnergyRegenAt =
    typeof g.lastEnergyRegenAt === "number" && Number.isFinite(g.lastEnergyRegenAt)
      ? g.lastEnergyRegenAt
      : Date.now();
  return {
    grid,
    fieldProgress,
    energy: typeof g.energy === "number" ? g.energy : INITIAL_ENERGY,
    maxEnergy: typeof g.maxEnergy === "number" ? g.maxEnergy : INITIAL_ENERGY,
    lastEnergyRegenAt,
    orders: (() => {
      const rawO = Array.isArray(g.orders) ? normalizeOrdersFromStorage(g.orders) : [];
      const limitProg: Pick<ProgressionState, "purchasedUpgrades" | "level" | "totalOrdersCompleted" | "collectedItems"> =
        progForOrderLimit ?? { level: defaultLevel, purchasedUpgrades: [], totalOrdersCompleted: 0, collectedItems: {} };
      const slots = activeOrderSlots(limitProg, grid, inferredZone);
      let o = rawO.length > 0 ? rawO : createInitialOrders(grid, inferredZone, limitProg);
      o = repairActiveOrdersUniqueItemIds(o, limitProg, grid, inferredZone);
      let guard = 0;
      while (o.length < slots && guard < 12) {
        guard += 1;
        o.push(generateNewOrder(limitProg, grid, inferredZone, o));
      }
      return o.slice(0, slots);
    })(),
    isFirstLaunch: g.isFirstLaunch !== false,
    playZone: inferredZone,
    ...storageFieldsFromRaw(g),
  };
}

/** Склад из сырого сохранения: неизвестные предметы отброшены, слоты зажаты в допустимые. */
function storageFieldsFromRaw(g: Record<string, unknown>): Pick<GameState, "storage" | "storageSlots"> {
  const s = storageOf({ storage: g.storage as string[] | undefined, storageSlots: g.storageSlots as number | undefined });
  return { storage: s.items, storageSlots: s.slots };
}

/** Валидное сохранение в localStorage (игровое состояние + прогрессия). */
function isValidPersistedSave(parsed: unknown): boolean {
  if (!parsed || typeof parsed !== "object") return false;
  const p = parsed as Record<string, unknown>;
  if (!p.gameState || !p.progState || typeof p.progState !== "object") return false;
  const pr = p.progState as Record<string, unknown>;
  if (typeof pr.level !== "number" || typeof pr.coins !== "number" || typeof pr.xp !== "number") {
    return false;
  }
  if (pr.unlockedZones !== undefined && !Array.isArray(pr.unlockedZones)) return false;
  if (pr.purchasedUpgrades !== undefined && !Array.isArray(pr.purchasedUpgrades)) return false;
  return hydrateGameStateFromStorage(p.gameState, 1) !== null;
}

export default function App() {
  const [state, setState] = useState<GameState | null>(null);
  const [progState, setProgState] = useState<ProgressionState | null>(null);
  const progStateRef = useRef<ProgressionState | null>(null);
  progStateRef.current = progState;
  const [selectedCell, setSelectedCell] = useState<number | null>(null);
  const [showTutorial, setShowTutorial] = useState(false);
  const [showLevelUp, setShowLevelUp] = useState(false);
  const [showLevelUpFlash, setShowLevelUpFlash] = useState(false);
  const [showOrderCoinBonus, setShowOrderCoinBonus] = useState(false);
  /** Разработка: без ограничений энергии там, где она ещё используется. */
  const [currentScreen, setCurrentScreen] = useState<AppScreen>("menu");
  const [tutorialStep, setTutorialStep] = useState<TutorialStep>(() => {
    let hasSave = false;
    try {
      hasSave = store.getItem(STORAGE_KEY) != null;
    } catch {
      /* ignore */
    }
    initOnce(hasSave);
    return loadTutorialStep(hasSave);
  });
  useEffect(() => saveTutorialStep(tutorialStep), [tutorialStep]);
  const [showFinale, setShowFinale] = useState(false);
  const [activeZone, setActiveZone] = useState<ActiveZone>("hall");
  const [currentBeat, setCurrentBeat] = useState<StoryBeat | null>(null);
  // Читаем сразу в инициализаторе: эффект записи ниже срабатывает и на монтировании,
  // и в StrictMode успевал затереть сохранённый список пустым до повторного чтения —
  // после перезагрузки первая реплика Лены показывалась снова.
  const [shownBeats, setShownBeats] = useState<string[]>(readShownBeats);
  const [ordersCompleted, setOrdersCompleted] = useState(0);
  const [showDailyBonus, setShowDailyBonus] = useState(false);
  const [dailyBonusDay, setDailyBonusDay] = useState(1);
  const [dailyQuests, setDailyQuests] = useState<DailyQuestsState>(() => loadDailyQuests());
  const [cellMergePopIndex, setCellMergePopIndex] = useState<number | null>(null);
  /** Индексы соседей, только что очищенных от препятствия после merge (краткая анимация). */
  const [cellUnlockedFlashIndices, setCellUnlockedFlashIndices] = useState<number[]>([]);
  /** Новые генераторы, появившиеся на поле по уровню (краткая анимация появления в клетке). */
  const [generatorAppearIndices, setGeneratorAppearIndices] = useState<number[]>([]);
  const [generatorUnlockFx, setGeneratorUnlockFx] = useState<(AddedGeneratorFx & { fxId: number }) | null>(null);
  /** Усиленная вспышка при открытии ящика с генератором. */
  const [cellUnlockHeavyFlash, setCellUnlockHeavyFlash] = useState(false);
  const [cellShakePair, setCellShakePair] = useState<[number, number] | null>(null);
  const [coinFly, setCoinFly] = useState<CoinFlyState | null>(null);
  const [coinFlyBurst, setCoinFlyBurst] = useState<CoinFlyBurstSpec | null>(null);
  const [mergeBurstCellIndex, setMergeBurstCellIndex] = useState<number | null>(null);
  /** Клетка, куда предмет упал бесплатно (апгрейд `free_spawn_chance`) — короткий бейдж «бесплатно». */
  const [freeSpawnFlashIndex, setFreeSpawnFlashIndex] = useState<number | null>(null);
  /** Нет эффективных ходов (слияние / заказ / спавн при энергии); UI мягкий, ввод не блокируем. */
  const [isNoMoves, setIsNoMoves] = useState(false);
  const [purchaseSparkleNonce, setPurchaseSparkleNonce] = useState(0);
  /** Клетка, где прямо сейчас играет лопание пузыря. */
  const [bubblePopIndex, setBubblePopIndex] = useState<number | null>(null);
  const [roomPurchaseToast, setRoomPurchaseToast] = useState<string | null>(null);
  const purchaseToastClearRef = useRef<number | null>(null);
  /** Короткое сообщение поверх экрана. Одно на всю игру: двух одновременно не бывает. */
  const showToast = useCallback((text: string) => {
    setRoomPurchaseToast(text);
    if (purchaseToastClearRef.current) window.clearTimeout(purchaseToastClearRef.current);
    purchaseToastClearRef.current = window.setTimeout(() => setRoomPurchaseToast(null), 2800);
  }, []);
  const [hubOrdersBackToast, setHubOrdersBackToast] = useState<string | null>(null);
  const [hubPulsePlayButton, setHubPulsePlayButton] = useState(false);
  const hubOrdersToastClearRef = useRef<number | null>(null);
  const currentScreenRef = useRef<AppScreen>("menu");
  const [coinShopOpen, setCoinShopOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [askConsent, setAskConsent] = useState(consentNeeded);
  const [privacyOpen, setPrivacyOpen] = useState(false);
  const [lastCoinsAdAt, setLastCoinsAdAt] = useState(0);
  const [lastEnergyAdAt, setLastEnergyAdAt] = useState(0);
  const [roomAdTick, setRoomAdTick] = useState(0);
  /** Была успешная загрузка из STORAGE_KEY при старте приложения. */
  const [saveLoadedFromDisk, setSaveLoadedFromDisk] = useState(false);
  /** Сохранение записала более новая сборка — не перезаписываем его (см. загрузку). */
  const saveWriteLockedRef = useRef(false);
  const [soundOn, setSoundOn] = useState(true);
  const [musicOn, setMusicOn] = useState(true);
  const [screenEntering, setScreenEntering] = useState(false);
  const skipScreenTransitionRef = useRef(true);
  const [lenaHint, setLenaHint] = useState<{ id: number; text: string } | null>(null);
  const [shownUpgradeHints, setShownUpgradeHints] = useState<string[]>(() => {
    try {
      const raw = store.getItem(SHOWN_UPGRADE_HINTS_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === "string") : [];
    } catch {
      return [];
    }
  });
  const [shownRoomHints, setShownRoomHints] = useState<string[]>(() => {
    try {
      const raw = store.getItem(SHOWN_ROOM_HINTS_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === "string") : [];
    } catch {
      return [];
    }
  });
  const lastLenaHintAtRef = useRef(0);
  const affordEdgeUpgradeIdRef = useRef<string | null>(null);
  const prevUnlockedZonesRef = useRef<string[] | null>(null);

  useEffect(() => {
    if (!lenaHint) return;
    const timer = window.setTimeout(() => {
      setLenaHint((cur) => (cur?.id === lenaHint.id ? null : cur));
    }, 5500);
    return () => window.clearTimeout(timer);
  }, [lenaHint]);

  const triggerLevelUp = useCallback(() => {
    sounds.levelUp();
    setShowLevelUpFlash(true);
    window.setTimeout(() => {
      setShowLevelUpFlash(false);
      setShowLevelUp(true);
      window.setTimeout(() => setShowLevelUp(false), 2000);
    }, 500);
  }, []);

  const handleNoMovesExitHome = useCallback(() => {
    setShowTutorial(false);
    setCurrentScreen("hub");
    setSelectedCell(null);
    setCellMergePopIndex(null);
    setCellUnlockedFlashIndices([]);
    setCellUnlockHeavyFlash(false);
    setCellShakePair(null);
    setCoinFly(null);
  }, []);

  /** Реклама за награду с записью в аналитику: запросил → чем кончилось. */
  const adPendingRef = useRef(false);
  const showRewardedTracked = useCallback(async (place: "energy" | "coins", onReward: () => void) => {
    // Второе нажатие, пока ролик не кончился, — не отдельный просмотр.
    if (adPendingRef.current) return null;
    adPendingRef.current = true;
    const t0 = Date.now();
    track("ad_request", { place, kind: "rewarded" });
    try {
      const result = await adService.showRewardedResult(onReward);
      track("ad_result", { place, kind: "rewarded", result, seconds: Math.round((Date.now() - t0) / 1000) });
      return result;
    } finally {
      adPendingRef.current = false;
    }
  }, []);

  /**
   * Награда за рекламу: энергия. Раньше кнопка просто прибавляла +15 без показа рекламы
   * и без кулдауна — то есть давала бесконечную энергию в один клик.
   */
  const handleWatchAdEnergy = useCallback(async () => {

    const remaining = lastEnergyAdAt <= 0 ? 0 : ENERGY_AD_COOLDOWN_MS - (Date.now() - lastEnergyAdAt);
    if (remaining > 0) {
      const seconds = Math.ceil(remaining / 1000);
      showToast(t("Реклама будет доступна через {p0}:{p1}", { p0: Math.floor(seconds / 60), p1: String(seconds % 60).padStart(2, "0") }));
      return;
    }

    const result = await showRewardedTracked("energy", () => {
      setState((s) => (s ? { ...s, energy: Math.min(s.maxEnergy, s.energy + ENERGY_AD_REWARD) } : s));
      setLastEnergyAdAt(Date.now());
      showToast(t("+{ENERGY_AD_REWARD} энергии за просмотр рекламы", { ENERGY_AD_REWARD }));
    });
    if (result === "skip") showToast(t("Награда — за ролик, досмотренный до конца."));
    if (result === "none") showToast(t("Реклама сейчас недоступна. Попробуйте чуть позже."));
  }, [lastEnergyAdAt, showRewardedTracked]);

  useEffect(() => {
    if (currentScreen !== "room") return;
    const id = window.setInterval(() => setRoomAdTick((n) => n + 1), 1000);
    return () => window.clearInterval(id);
  }, [currentScreen]);

  const coinsAdCooldownMs = useMemo(() => {
    void roomAdTick;
    if (lastCoinsAdAt <= 0) return 0;
    return Math.max(0, COINS_AD_COOLDOWN_MS - (Date.now() - lastCoinsAdAt));
  }, [lastCoinsAdAt, roomAdTick]);

  const nextVisualUpgradeOffer = useMemo(
    () =>
      progState
        ? nextAvailableVisualUpgrade({
            level: progState.level,
            purchasedUpgrades: progState.purchasedUpgrades,
            unlockedZones: progState.unlockedZones,
          })
        : null,
    [progState?.level, progState?.purchasedUpgrades, progState?.unlockedZones]
  );

  useEffect(() => {
    if (!state || !progState || tutorialStep === "done") return;
    const next = advanceTutorial(tutorialStep, {
      grid: state.grid,
      prog: progState,
      ordersCompleted,
      cheapestFurnitureCost: nextVisualUpgradeOffer?.cost ?? null,
    });
    if (next !== tutorialStep) setTutorialStep(next);
  }, [state?.grid, progState, ordersCompleted, nextVisualUpgradeOffer, tutorialStep]);

  const tutorialHandTarget = useMemo(
    () => (state ? tutorialTarget(tutorialStep, currentScreen, state.grid) : null),
    [tutorialStep, currentScreen, state?.grid]
  );

  useEffect(() => {
    try {
      store.setItem(SHOWN_UPGRADE_HINTS_KEY, JSON.stringify(shownUpgradeHints));
    } catch {
      /* ignore */
    }
  }, [shownUpgradeHints]);

  useEffect(() => {
    try {
      store.setItem(SHOWN_ROOM_HINTS_KEY, JSON.stringify(shownRoomHints));
    } catch {
      /* ignore */
    }
  }, [shownRoomHints]);

  const pushRoomToast = useCallback((message: string, ttlMs = 2800) => {
    setRoomPurchaseToast(message);
    if (purchaseToastClearRef.current) window.clearTimeout(purchaseToastClearRef.current);
    purchaseToastClearRef.current = window.setTimeout(() => setRoomPurchaseToast(null), ttlMs);
  }, []);

  const handleWatchAdCoins = useCallback(async () => {
    if (coinsAdCooldownMs > 0) {
      const seconds = Math.ceil(coinsAdCooldownMs / 1000);
      const label = `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
      pushRoomToast(t("Реклама будет доступна через {label}", { label }));
      return;
    }
    const result = await showRewardedTracked("coins", () => {
      setProgState((ps) => {
        if (!ps) return ps;
        const m = new ProgressionManager(ps);
        m.addCoins(COINS_AD_REWARD);
        return m.getState();
      });
      setLastCoinsAdAt(Date.now());
      pushRoomToast(t("+{COINS_AD_REWARD} монет за просмотр рекламы", { COINS_AD_REWARD }));
    });
    if (result === "skip") pushRoomToast(t("Награда — за ролик, досмотренный до конца."));
    if (result === "none") pushRoomToast(t("Реклама сейчас недоступна. Попробуйте чуть позже."));
  }, [coinsAdCooldownMs, pushRoomToast, showRewardedTracked]);

  /** Нет слияний, заказов, инструментов и выдачи с генератора. */
  useEffect(() => {
    if (!state || !progState || currentScreen !== "game") {
      setIsNoMoves(false);
      return;
    }
    setIsNoMoves(!hasEffectiveMoves(state.grid, state.orders, state.energy));
  }, [state, progState, currentScreen]);

  /** Единое поле: генераторы комнат появляются на поле по уровню открытия комнаты. */
  useEffect(() => {
    if (!state || !progState) return;
    const result = syncUnlockedGeneratorsForLevel(state.grid, GRID_WIDTH, GRID_HEIGHT, progState.level);
    if (result.added.length === 0 && result.revealed === 0) return;
    setState((s) => (s ? { ...s, grid: result.grid } : s));
    const first = result.added[0];
    if (first) {
      setGeneratorUnlockFx({ ...first, fxId: Date.now() });
      setGeneratorAppearIndices([first.targetIndex]);
      window.setTimeout(() => setGeneratorAppearIndices([]), 1500);
      setLenaHint({ id: Date.now(), text: t("Поздравляю! Новый генератор «{name}» уже на поле.", { name: first.name }) });
    }
  }, [state?.grid, progState?.level]);

  useEffect(() => {
    if (!progState || currentScreen !== "game" || !nextVisualUpgradeOffer) {
      affordEdgeUpgradeIdRef.current = null;
      return;
    }
    const canAfford = progState.coins >= nextVisualUpgradeOffer.cost;
    if (!canAfford) {
      if (affordEdgeUpgradeIdRef.current === nextVisualUpgradeOffer.id) {
        affordEdgeUpgradeIdRef.current = null;
      }
      return;
    }
    if (affordEdgeUpgradeIdRef.current === nextVisualUpgradeOffer.id) return;
    affordEdgeUpgradeIdRef.current = nextVisualUpgradeOffer.id;
    if (shownUpgradeHints.includes(nextVisualUpgradeOffer.id)) return;
    const now = Date.now();
    if (now - lastLenaHintAtRef.current < 120000) return;
    if (Math.random() > 0.45) return;
    setShownUpgradeHints((prev) => [...prev, nextVisualUpgradeOffer.id]);
    lastLenaHintAtRef.current = now;
    setLenaHint({ id: now, text: t("Теперь мы можем купить «{name}» в Доме.", { name: nextVisualUpgradeOffer.name }) });
  }, [
    currentScreen,
    progState?.coins,
    nextVisualUpgradeOffer?.id,
    nextVisualUpgradeOffer?.cost,
    nextVisualUpgradeOffer?.name,
    shownUpgradeHints,
  ]);

  useEffect(() => {
    if (!progState) return;
    if (prevUnlockedZonesRef.current === null) {
      prevUnlockedZonesRef.current = [...progState.unlockedZones];
      return;
    }
    const prev = new Set(prevUnlockedZonesRef.current);
    const fresh = progState.unlockedZones.filter((z) => !prev.has(z));
    prevUnlockedZonesRef.current = [...progState.unlockedZones];
    const nextZone = fresh.find((z) => !shownRoomHints.includes(z));
    if (!nextZone) return;
    const zoneName = HUB_ZONES.find((z) => progressZoneId(z.id) === nextZone)?.displayName ?? t("новая комната");
    setShownRoomHints((prevHints) => [...prevHints, nextZone]);
    const now = Date.now();
    lastLenaHintAtRef.current = now;
    setLenaHint({ id: now, text: t("Открылась «{zoneName}». Заглянем в Дом и посмотрим!", { zoneName }) });
  }, [progState?.unlockedZones, shownRoomHints]);

  /**
   * Держим число заказов равным числу доступных слотов.
   *
   * Слоты растут вместе с пулом предметов (`maxSeenItemLevel`), но пересчитывались только
   * при сдаче заказа. Если игрок дошёл до состояния, где заказов меньше слотов, и ни одного
   * не может выполнить, — их число так и оставалось заниженным. Здесь добираем недостающие.
   */
  useEffect(() => {
    if (currentScreen !== "game" || !state || !progState) return;
    const slotsNow = activeOrderSlots(progState, state.grid, state.playZone);
    if (state.orders.length >= slotsNow) return;

    setState((s) => {
      if (!s) return s;
      const p = progStateRef.current;
      if (!p) return s;
      const grid = s.grid;
      const slots = activeOrderSlots(p, grid, s.playZone);
      if (s.orders.length >= slots) return s;
      const o = [...s.orders];
      let guard = 0;
      while (o.length < slots && guard < 12) {
        guard += 1;
        o.push(generateNewOrder(p, grid, s.playZone, o));
      }
      return o.length > s.orders.length ? { ...s, orders: o } : s;
    });
  }, [
    currentScreen,
    state?.orders.length,
    state?.playZone,
    state?.grid,
    progState?.level,
    progState?.purchasedUpgrades,
    progState?.collectedItems,
  ]);

  /** Реген считаем от часов, поэтому тикаем часто и дёшево — обновление стейта только когда что-то начислилось. */
  useEffect(() => {
    const tick = () => setState((s) => (s ? withEnergyRegenFromClock(s) : s));
    const id = window.setInterval(tick, 15000);
    const onVisible = () => {
      if (document.visibilityState === "visible") tick();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.clearInterval(id);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, []);

  /*
   * Аналитика (src/analytics.ts). События выводятся из состояния, а не из точек
   * вызова: уровень растёт в пяти местах, комнату достраивают покупкой и сменой
   * сохранения — эффект на изменение значения ловит все пути сразу.
   */
  const analyticsLevelRef = useRef<number | null>(null);
  const analyticsRoomsRef = useRef<Set<string> | null>(null);
  const analyticsTutorialRef = useRef<TutorialStep | null>(null);
  const analyticsTutorialSkippedRef = useRef(false);
  const analyticsEnergyRef = useRef<number | null>(null);
  useEffect(() => {
    trackSessionStart();
    let shownAt = Date.now();
    let ended = false;
    const end = () => {
      if (ended) return;
      ended = true;
      track("session_end", {
        seconds: Math.round((Date.now() - shownAt) / 1000),
        level: analyticsLevelRef.current ?? 0,
      });
    };
    const onVis = () => {
      if (document.visibilityState === "hidden") end();
      else if (ended) {
        ended = false;
        shownAt = Date.now();
        trackSessionStart();
      }
    };
    document.addEventListener("visibilitychange", onVis);
    window.addEventListener("pagehide", end);
    return () => {
      document.removeEventListener("visibilitychange", onVis);
      window.removeEventListener("pagehide", end);
    };
  }, []);
  useEffect(() => {
    const prev = analyticsTutorialRef.current;
    analyticsTutorialRef.current = tutorialStep;
    if (prev === null || prev === tutorialStep) return;
    // Шаг, до которого дошли: между соседними шагами видно, где бросают обучение.
    if (tutorialStep !== "done") track("tutorial_step", { step: tutorialStep });
    else if (prev !== "done") track("tutorial_complete", { skipped: analyticsTutorialSkippedRef.current });
  }, [tutorialStep]);
  useEffect(() => {
    if (!state) return;
    const prev = analyticsEnergyRef.current;
    analyticsEnergyRef.current = state.energy;
    if (prev !== null && prev > 0 && state.energy === 0) track("energy_empty", { level: analyticsLevelRef.current ?? 0, ads: adsAvailable() });
  }, [state?.energy]);
  useEffect(() => {
    if (!progState) return;
    const prev = analyticsLevelRef.current;
    analyticsLevelRef.current = progState.level;
    if (prev !== null && progState.level > prev) track("level_up", { level: progState.level });
    const done = new Set(
      HUB_ZONES.filter((z) => {
        const p = roomFurnitureProgress(z.id, progState.purchasedUpgrades);
        return p.total > 0 && p.bought >= p.total;
      }).map((z) => z.id)
    );
    const before = analyticsRoomsRef.current;
    analyticsRoomsRef.current = done;
    if (before)
      for (const zone of newlyCompleted(before, done)) {
        track("room_complete", { zone });
        happyMoment(done.size);
      }
  }, [progState?.level, progState?.purchasedUpgrades]);

  const resetGame = () => {
    const startEnergy = INITIAL_ENERGY;
    const initialProgState: ProgressionState = {
      level: 1,
      xp: 0,
      coins: 0,
      unlockedZones: ["hall"],
      purchasedUpgrades: [],
      reconstruction: defaultReconstructionState(),
      collectedItems: {},
      collectionChainRewardsClaimed: {},
      totalOrdersCompleted: 0,
      maxSeenItemLevel: 1,
    };
    const { grid: startGrid, fieldProgress: startFieldProgress } = buildFreshPlayGrid("hall");
    const initialGameState: GameState = {
      grid: startGrid,
      energy: startEnergy,
      maxEnergy: startEnergy,
      lastEnergyRegenAt: Date.now(),
      orders: createTutorialOrders(startGrid),
      isFirstLaunch: true,
      playZone: "hall",
      fieldProgress: startFieldProgress,
    };
    setProgState(initialProgState);
    setState(initialGameState);
    setIsNoMoves(false);
    setShowTutorial(false);
    setCurrentScreen("menu");
    setActiveZone("hall");
    setShownBeats([]);
    // Подсказки «купи мебель» / «открылась комната» — тоже часть прохождения: новая игра
    // показывает их заново (раньше оставались помеченными с прошлого раза).
    setShownUpgradeHints([]);
    setShownRoomHints([]);
    setOrdersCompleted(0);
    setCurrentBeat(null);
    setTutorialStep("spawn");
    try {
      store.setItem(SHOWN_BEATS_KEY, "[]");
      store.removeItem(FINALE_SHOWN_KEY);
      store.removeItem("roomEnterLinesSeen");
      store.removeItem(FACADE_STAGE_SEEN_KEY);
    } catch {
      /* ignore */
    }
    if (initialGameState.isFirstLaunch) setShowTutorial(false);
  };

  // Initialize or load state
  useEffect(() => {
    try {
      const sb = readShownBeats();

      const read = readSave();
      if (read.status === "from_future") {
        // Сохранение записала более новая сборка (например, откатили выкладку). Перезаписать его
        // значит стереть игроку всё, что появилось в новой версии, — играем, но не пишем.
        console.warn(`Сохранение версии ${read.version} новее сборки — запись отключена`);
        saveWriteLockedRef.current = true;
      } else if (read.status === "invalid") {
        // Нечитаемое сохранение не выбрасываем молча: новая игра его перезапишет, поэтому копия.
        try {
          const raw = store.getItem(STORAGE_KEY);
          if (raw != null) store.setItem(`${STORAGE_KEY}_unreadable`, raw);
        } catch {
          /* ignore */
        }
      } else if (read.status === "loaded") {
        const parsed: unknown = read.save;
        if (isValidPersistedSave(parsed)) {
          const rawProg = (parsed as { progState: ProgressionState }).progState;
          const recon = normalizeReconstructionState(rawProg.reconstruction as unknown);
          const baseProg = normalizeCollectionFields({
            ...rawProg,
            purchasedUpgrades: migrateLegacyUpgradeIds(
              Array.isArray(rawProg.purchasedUpgrades) ? rawProg.purchasedUpgrades : []
            ),
            reconstruction: recon,
            unlockedZones: mergeUnlockedZonesForLevel(
              rawProg.level,
              Array.isArray(rawProg.unlockedZones) ? rawProg.unlockedZones : ["hall"]
            ),
          });
          const hydrated = hydrateGameStateFromStorage(
            (parsed as { gameState: unknown }).gameState,
            baseProg.level,
            baseProg
          )!;
          setSaveLoadedFromDisk(true);
          try {
            if (!store.getItem(LAST_SAVE_AT_KEY)) {
              store.setItem(LAST_SAVE_AT_KEY, String(Date.now()));
            }
          } catch {
            /* ignore */
          }
          const { nextProg, energyFromChainRewards } = hydrateCollectionFromGrid(
            hydrated.grid,
            baseProg
          );
          const capped = applyEnergyCapsForProgress(hydrated, nextProg);
          // Энергия, накопленная пока игра была закрыта.
          const withOfflineEnergy = withEnergyRegenFromClock({
            ...capped,
            energy: Math.min(capped.maxEnergy, capped.energy + energyFromChainRewards),
          });
          setState(withOfflineEnergy);
          setProgState(nextProg);
          setOrdersCompleted(
            typeof (parsed as { ordersCompleted?: unknown }).ordersCompleted === "number"
              ? (parsed as { ordersCompleted: number }).ordersCompleted
              : 0
          );
          setShownBeats(sb);
          const lastBonusRaw = store.getItem(LAST_DAILY_BONUS_KEY);
          setDailyBonusDay(
            dailyStreakDayForNextClaim(lastBonusRaw ? Number(lastBonusRaw) : null, Date.now())
          );
          return;
        }
      }
      setSaveLoadedFromDisk(false);
      resetGame();
      // Новый игрок попадает сразу на поле: стартовый экран с кнопкой «Начать» — лишний шаг.
      setCurrentScreen("game");
    } catch (e) {
      console.error("Failed to load state:", e);
      setSaveLoadedFromDisk(false);
      resetGame();
    }
  }, []);

  // Save state on change
  useEffect(() => {
    if (state && progState && !saveWriteLockedRef.current) {
      try {
        const payload = serializeSave(state, progState, ordersCompleted);
        store.setItem(STORAGE_KEY, payload);
        store.setItem(LAST_SAVE_AT_KEY, String(Date.now()));
      } catch (e) {
        console.error("Failed to save state:", e);
      }
    }
  }, [state, progState, ordersCompleted]);

  useEffect(() => {
    try {
      store.setItem(SHOWN_BEATS_KEY, JSON.stringify(shownBeats));
    } catch {
      /* ignore */
    }
  }, [shownBeats]);

  useEffect(() => {
    saveDailyQuests(dailyQuests);
  }, [dailyQuests]);

  useEffect(() => {
    if (currentScreen !== "game") {
      setCoinFlyBurst(null);
      setMergeBurstCellIndex(null);
    }
  }, [currentScreen]);

  useEffect(() => {
    initSoundPreferenceFromStorage();
    setSoundOn(!isSoundMuted());
    initMusicPreferenceFromStorage();
    setMusicOn(isMusicEnabled());
    setupMusicRuntime();
    void playBackgroundMusicIfAllowed();
  }, []);

  // Площадка (сборка под портал): загрузка, первый кадр, первое действие игрока.
  useEffect(() => {
    initPlatform();
    const id = requestAnimationFrame(() => platformLoaded());
    (window as Window & { __audioLocks?: () => string[] }).__audioLocks = audioLocks;
    return () => cancelAnimationFrame(id);
  }, []);

  useEffect(() => {
    const onFirst = () => {
      initAudio();
      gameplayStart();
    };
    window.addEventListener("pointerdown", onFirst, { once: true });
    return () => window.removeEventListener("pointerdown", onFirst);
  }, []);

  useEffect(() => gameplayActive(currentScreen === "game"), [currentScreen]);

  useLayoutEffect(() => {
    if (skipScreenTransitionRef.current) {
      skipScreenTransitionRef.current = false;
      return;
    }
    setScreenEntering(true);
    const t = window.setTimeout(() => setScreenEntering(false), 200);
    return () => window.clearTimeout(t);
  }, [currentScreen]);

  const updateQuestProgress = useCallback((type: QuestProgressType, amount: number) => {
    setDailyQuests((d) => applyQuestProgress(d, type, amount));
  }, []);

  /**
   * Второй шаг взаимодействия: пара ячеек (from → to), в основном перетаскивание.
   */
  const applyGridPairInteraction = useCallback(
    (from: number, to: number) => {
      if (!state || !progState) return;
      if (from === to) return;

      const cell = state.grid[to];
      const srcCell = state.grid[from];

      const shake = () => {
        setCellShakePair([from, to]);
        window.setTimeout(() => setCellShakePair(null), 300);
        setSelectedCell(null);
      };

      const itemAId = srcCell.item;
      const itemBId = cell.item;
      const canMerge =
        Boolean(itemAId && itemBId && itemAId === itemBId) &&
        srcCell.cellType === "item" &&
        (cell.cellType === "item" || cell.cellType === "cobweb");

      if (canMerge && itemAId) {
        const itemDef = ALL_ITEMS[itemAId];
        if (!itemDef || itemIsGenerator(itemDef) || itemIsResourcePickup(itemDef)) {
          shake();
          return;
        }
        if (cell.cellType === "cobweb" && itemDef.level !== cell.itemLevel) {
          shake();
          return;
        }
        const chain = ITEM_CHAINS[itemDef.chain];
        const nextItem = chain?.items[itemDef.level];
        if (!nextItem) {
          setSelectedCell(to);
          return;
        }

        let newGrid = [...state.grid];
        newGrid[from] = emptyGridCell();
        newGrid[to] = withSyncedItemMeta(itemGridCell(nextItem.id));
        const resultLevel = "level" in nextItem ? nextItem.level : 1;
        const mergeBonuses = new ProgressionManager(progState).getActiveBonuses();
        const opened = handleMergeFieldProgress(
          newGrid,
          state.fieldProgress,
          resultLevel,
          GRID_WIDTH,
          GRID_HEIGHT,
          mergeBonuses.box_loot_chance
        );
        newGrid = opened.grid;

        const manager = new ProgressionManager(progState);
        const { leveledUp: leveledFromMerge } = manager.addXp(itemDef.level);
        let progAfter = manager.getState();
        const bulk = registerCollectiblesBulk(progAfter, [nextItem.id]);
        progAfter = bulk.nextProg;

        // Апгрейд «находки в ящиках»: бонусные монеты за открытый ящик.
        if (opened.bonusLootCoins > 0) {
          const mLoot = new ProgressionManager(progAfter);
          mLoot.addCoins(opened.bonusLootCoins);
          progAfter = mLoot.getState();
          updateQuestProgress("coins", opened.bonusLootCoins);
          pushRoomToast(t("В ящике нашлись {bonusLootCoins} монет!", { bonusLootCoins: opened.bonusLootCoins }), 2200);
        }

        let leveledUp = leveledFromMerge;
        if (opened.unlockedGeneratorItemId) {
          const mGen = new ProgressionManager(progAfter);
          const genUp = mGen.addXp(100);
          progAfter = mGen.getState();
          leveledUp = leveledUp || genUp.leveledUp;
          const gDef = ALL_ITEMS[opened.unlockedGeneratorItemId];
          const chId = gDef && itemIsGenerator(gDef) ? gDef.spawnsChainId : null;
          const chName = chId ? ITEM_CHAINS[chId]?.name : null;
          setRoomPurchaseToast(
            chName
              ? t("Новый источник предметов! Открыт «{chName}». Предметы под паутиной обновились.", { chName })
              : t("Новый источник предметов! Предметы под паутиной обновились.")
          );
          window.setTimeout(() => setRoomPurchaseToast(null), 3600);
          if (opened.zoneJustCompleted) {
            window.setTimeout(() => {
              setRoomPurchaseToast(t("Зона «{name}» полностью открыта!", { name: opened.zoneJustCompleted!.name }));
              window.setTimeout(() => setRoomPurchaseToast(null), 3200);
            }, 3800);
          }
        } else if (opened.zoneJustCompleted) {
          setRoomPurchaseToast(t("Зона «{name}» полностью открыта!", { name: opened.zoneJustCompleted.name }));
          window.setTimeout(() => setRoomPurchaseToast(null), 3200);
        }
        progAfter = bumpMaxSeenItemLevelFromGrid(progAfter, newGrid);

        if (leveledUp) triggerLevelUp();

        setProgState(progAfter);
        setState({
          ...state,
          grid: newGrid,
          fieldProgress: opened.fieldProgress,
          energy: Math.min(
            state.maxEnergy,
            (leveledUp ? state.maxEnergy : state.energy) + bulk.totalEnergyFromChains
          ),
        });
        setSelectedCell(null);
        trackOnce("first_merge", { level: progAfter.level });
        updateQuestProgress("merge", 1);
        // Каждая следующая ступень — на полтона выше: слух ловит рост раньше глаза.
        playSfx("merge_pop", 0.48, Math.min(1.6, 2 ** ((resultLevel - 2) / 12)));
        setMergeBurstCellIndex(to);
        window.setTimeout(() => setMergeBurstCellIndex(null), 620);
        setCellMergePopIndex(to);
        window.setTimeout(() => setCellMergePopIndex(null), 350);
        if (opened.openedCellIndices.length > 0) {
          playSfx("box_open", 0.32);
          const heavy = Boolean(opened.unlockedGeneratorItemId);
          setCellUnlockHeavyFlash(heavy);
          setCellUnlockedFlashIndices(opened.openedCellIndices);
          window.setTimeout(() => {
            setCellUnlockedFlashIndices([]);
            setCellUnlockHeavyFlash(false);
          }, heavy ? 920 : 450);
        }
        return;
      }

      if (isBlockedCellType(cell.cellType) || cell.cellType === "cobweb") {
        shake();
        return;
      }

      // Обмен переносит клетки целиком. Раньше обе пересобирались по id предмета, и
      // перетащенный генератор терял бы купленный уровень.
      const newGrid = state.grid.map((c) => ({ ...c }));
      const cellA = newGrid[from];
      const cellB = newGrid[to];
      newGrid[from] = movedGridCell(cellB);
      newGrid[to] = movedGridCell(cellA);

      setState({ ...state, grid: newGrid });
      setSelectedCell(null);
    },
    [state, progState, triggerLevelUp, updateQuestProgress]
  );

  /** Автоочередь сюжета — только на экране «Дом» (не поверх меню и мини-игры). */
  useEffect(() => {
    if (!progState || currentScreen !== "hub" || showFinale) return;
    setCurrentBeat((cur) => {
      if (cur) return cur;
      const next = new StoryEngine(shownBeats).getNextBeat(progState, ordersCompleted);
      return next ?? null;
    });
  }, [progState, shownBeats, ordersCompleted, currentScreen, showFinale]);

  // Финал: вся мебель куплена. Один раз, на «Доме», после сюжетной реплики, если она есть.
  useEffect(() => {
    if (currentScreen !== "hub" || !progState || currentBeat || showFinale) return;
    if (cafeRestoration(progState.purchasedUpgrades) < 1) return;
    // Сначала все созревшие сцены, потом финал: currentBeat ставится соседним эффектом
    // в том же кадре, и проверки одного currentBeat мало — оба окна открывались разом.
    if (new StoryEngine(shownBeats).getNextBeat(progState, ordersCompleted)) return;
    try {
      if (store.getItem(FINALE_SHOWN_KEY)) return;
    } catch {
      /* ignore */
    }
    setShowFinale(true);
  }, [currentScreen, progState, currentBeat, showFinale, shownBeats, ordersCompleted]);

  const closeFinale = useCallback(() => {
    try {
      store.setItem(FINALE_SHOWN_KEY, "1");
    } catch {
      /* ignore */
    }
    setShowFinale(false);
  }, []);

  useEffect(() => {
    if (currentScreen !== "hub" || !progState) return;
    // Диалог Лены и модалка бонуса не должны наезжать друг на друга.
    if (currentBeat || showFinale) return;
    // Пока идёт обучение, бонус не перебивает его окном. Раньше молчал только на шагах
    // по полю, и на шаге «обставь зал» окно бонуса на 568×260 уводило «Забрать!» за край,
    // а рука обучения пряталась под ним (оценка 06.12.2026).
    if (tutorialStep !== "done") return;
    const last = store.getItem(LAST_DAILY_BONUS_KEY);
    const now = Date.now();
    if (last && now - Number(last) <= DAILY_BONUS_COOLDOWN_MS) return;
    setDailyBonusDay(dailyStreakDayForNextClaim(last ? Number(last) : null, now));
    setShowDailyBonus(true);
  }, [currentScreen, progState, currentBeat, tutorialStep, showFinale]);

  const handleBackToMainMenu = useCallback(() => {
    setCoinShopOpen(false);
    setCurrentScreen("menu");
  }, []);

  /**
   * Тап по генератору: выдача предмета. Возвращает true, если в клетке генератор
   * (включая случаи «нет энергии» / «нет пустой клетки» — без перехода к выбору слияния).
   */
  const attemptGeneratorTap = (index: number): boolean => {
    if (!state || !progState) return false;
    const cell = state.grid[index];
    const clickedId = cell.item;
    if (!clickedId) return false;
    const itemDef = ALL_ITEMS[clickedId];
    if (!itemDef || !itemIsGenerator(itemDef) || cell.cellType !== "generator") return false;

    if (state.energy <= 0) {
      setCellShakePair([index, index]);
      window.setTimeout(() => setCellShakePair(null), 300);
      return true;
    }

    const spawnIdx = pickEmptyCellForGeneratorSpawn(state.grid, index, GRID_WIDTH, GRID_HEIGHT);
    if (spawnIdx === null) {
      setCellShakePair([index, index]);
      window.setTimeout(() => setCellShakePair(null), 300);
      return true;
    }

    const chain = ITEM_CHAINS[itemDef.spawnsChainId];
    const lvl1 = chain?.items[0];
    if (!lvl1) return true;

    // Смешанная выдача: обычно первый уровень, изредка — сразу второй или третий.
    // Выше уже виденного не поднимаемся, иначе генератор обгонит цепочку слияний
    // и покажет предмет, до которого игрок ещё не дошёл сам.
    // Ступень и удачу задаёт уровень генератора (src/generators.ts).
    const seenCap = Math.max(1, progState.maxSeenItemLevel);
    const roll = rollGeneratorTier(generatorLevelOf(cell), chain.items.length, seenCap);
    let spawnItemId = (chain.items[roll.tier - 1] ?? lvl1).id;
    let lucky = roll.lucky;
    if (Math.random() < GENERATOR_RESOURCE_DROP_CHANCE) {
      spawnItemId = Math.random() < 0.5 ? COIN_PICKUP_ITEM_ID : ENERGY_PICKUP_ITEM_ID;
      lucky = true;
    }

    const newGrid = [...state.grid];
    // Пузырь только на удачной выдаче. Если бы в пузыре приходило всё подряд,
    // это был бы лишний тап на каждый предмет; а так пузырь сам по себе —
    // обещание, что внутри не рядовая единица.
    newGrid[spawnIdx] = { ...withSyncedItemMeta(itemGridCell(spawnItemId)), bubbled: lucky };
    const bulk = registerCollectiblesBulk(progState, [spawnItemId]);
    playSfx("generator_tap", 0.42);

    // Апгрейд «бесплатный спавн»: с шансом free_spawn_chance энергия не тратится.
    const freeSpawn = Math.random() < new ProgressionManager(progState).getActiveBonuses().free_spawn_chance;
    const energyCost = freeSpawn ? 0 : 1;

    setProgState(bumpMaxSeenItemLevelFromGrid(bulk.nextProg, newGrid));
    const nextEnergy = Math.min(
      state.maxEnergy,
      Math.max(0, state.energy - energyCost) + bulk.totalEnergyFromChains
    );
    setState({
      ...state,
      grid: newGrid,
      energy: nextEnergy,
      // Первая трата с полной шкалы запускает отсчёт до +1 с нуля,
      // иначе таймер унаследовал бы произвольный остаток от старой точки отсчёта.
      lastEnergyRegenAt:
        state.energy >= state.maxEnergy && nextEnergy < state.maxEnergy
          ? Date.now()
          : state.lastEnergyRegenAt,
    });
    if (freeSpawn) {
      setFreeSpawnFlashIndex(spawnIdx);
      window.setTimeout(() => setFreeSpawnFlashIndex((cur) => (cur === spawnIdx ? null : cur)), 900);
    }
    return true;
  };

  /** Улучшение генератора за монеты: уровень +1. */
  const handleUpgradeGenerator = (index: number) => {
    if (!state || !progState) return;
    const cell = state.grid[index];
    const def = cell?.item ? ALL_ITEMS[cell.item] : null;
    if (!cell || cell.cellType !== "generator" || !def || !itemIsGenerator(def)) return;
    const chainLength = ITEM_CHAINS[def.spawnsChainId]?.items.length ?? 0;
    const check = checkGeneratorUpgrade(generatorLevelOf(cell), chainLength, progState.level, progState.coins);
    if (check.ok === false) return;
    const grid = [...state.grid];
    grid[index] = upgradedGeneratorCell(cell);
    setProgState({ ...progState, coins: progState.coins - check.cost });
    setState({ ...state, grid });
    playSfx("purchase", 0.5);
    showToast(t("{name}: уровень {nextLevel}", { name: def.name, nextLevel: check.nextLevel }));
  };

  /** Настроение комнаты (бесконечный режим, src/endless.ts): купить и сразу включить. */
  const handleBuyMood = (zone: string, mood: MoodId) => {
    if (!progState) return;
    const r = buyMood(endlessOf(progState.endless), zone, mood, progState.coins);
    if (r.ok === false) {
      if (r.reason === "coins") {
        playSfx("deny", 0.45);
        showToast(t("Не хватает монет — выполните ещё заказы"));
      }
      return;
    }
    setProgState({ ...progState, coins: progState.coins - r.cost, endless: r.next });
    playSfx("purchase", 0.55);
    setPurchaseSparkleNonce((n) => n + 1);
  };
  const handleSetMood = (zone: string, mood: MoodId | null) => {
    if (!progState) return;
    setProgState({ ...progState, endless: setActiveMood(endlessOf(progState.endless), zone, mood) });
    playSfx("select", 0.5);
  };

  /** Склад и продажа (`src/storage.ts`): функции чистые, здесь только применение к состоянию. */
  const handleStoreCell = (index: number) => {
    if (!state || !progState) return;
    const st = storageOf(state);
    const r = storeCell(state.grid, st.items, st.slots, index, progState.level);
    if (r.ok === false) {
      if ((r as { reason: string }).reason === "full") {
        playSfx("deny", 0.45);
        showToast(t("Склад полон — докупите место или достаньте предмет"));
      }
      return;
    }
    setState({ ...state, grid: r.grid, storage: r.storage, storageSlots: st.slots });
    setSelectedCell(null);
    playSfx("select", 0.5);
  };

  const handleTakeFromStorage = (slot: number) => {
    if (!state) return;
    const st = storageOf(state);
    const r = takeFromStorage(state.grid, st.items, slot, GRID_WIDTH);
    if (r.ok === false) {
      if ((r as { reason: string }).reason === "no_empty_cell") {
        playSfx("deny", 0.45);
        showToast(t("На поле нет свободной клетки"));
      }
      return;
    }
    setState({ ...state, grid: r.grid, storage: r.storage, storageSlots: st.slots });
    setSelectedCell(null);
    playSfx("select", 0.5);
  };

  const handleSellCell = (index: number) => {
    if (!state || !progState) return;
    const st = storageOf(state);
    const r = sellCell(state.grid, st.items, index, progState.level);
    if (r.ok === false) return;
    const coins = r.coins ?? 0;
    setState({ ...state, grid: r.grid });
    setProgState({ ...progState, coins: progState.coins + coins });
    setSelectedCell(null);
    playSfx("coin_land", 0.4);
    showToast(t("Продано: +{coins} монет", { coins }));
  };

  const handleBuyStorageSlot = () => {
    if (!state || !progState) return;
    const st = storageOf(state);
    const c = checkBuyStorageSlot(st.slots, progState.level, progState.coins);
    if (c.ok === false) return;
    setProgState({ ...progState, coins: progState.coins - c.cost });
    setState({ ...state, storage: st.items, storageSlots: st.slots + 1 });
    playSfx("purchase", 0.5);
    showToast(t("Склад: {p0} мест", { p0: st.slots + 1 }));
  };

  const handleCellClick = (index: number, _shiftKey = false) => {
    if (!state || !progState) return;

    const cell = state.grid[index];

    if (isBlockedCellType(cell.cellType) || cell.cellType === "cobweb") return;

    // Пузырь лопается первым тапом и ничего больше не делает: предмет остаётся
    // на месте, но теперь его можно брать. Проверка выше выделения и слияния —
    // иначе первый тап по пузырю выделил бы клетку, а игрок ждёт, что он лопнет.
    if (cell.bubbled) {
      const popped = [...state.grid];
      popped[index] = { ...cell, bubbled: false };
      setState({ ...state, grid: popped });
      setBubblePopIndex(index);
      window.setTimeout(() => setBubblePopIndex((cur) => (cur === index ? null : cur)), 420);
      playSfx("merge", 0.3);
      setSelectedCell(null);
      return;
    }

    if (selectedCell === null) {
      const clickedId = state.grid[index].item;
      if (clickedId !== null) {
        // Генератор выдаёт предмет с первого тапа. Раньше первый тап по нему только
        // выделял клетку, предмет приходил со второго — а обучение первым делом просит
        // «нажми на генератор», и игрок видел, что нажатие ничего не сделало.
        if (attemptGeneratorTap(index)) {
          setSelectedCell(null);
          return;
        }
        const itemDef = ALL_ITEMS[clickedId];
        if (itemDef && itemIsResourcePickup(itemDef) && isOpenCellType(cell.cellType)) {
          const newGrid = [...state.grid];
          newGrid[index] = emptyGridCell();
          if (itemDef.grantsCoins > 0) {
            const manager = new ProgressionManager(progState);
            manager.addCoins(itemDef.grantsCoins);
            setProgState(manager.getState());
            updateQuestProgress("coins", itemDef.grantsCoins);
          }
          const nextEnergy =
            itemDef.grantsEnergy > 0
              ? Math.min(state.maxEnergy, state.energy + itemDef.grantsEnergy)
              : state.energy;
          setState({ ...state, grid: newGrid, energy: nextEnergy });
          setSelectedCell(null);
          sounds.select();
          return;
        }
        sounds.select();
        setSelectedCell(index);
      }
    } else {
      if (selectedCell === index) {
        if (attemptGeneratorTap(index)) return;
        setSelectedCell(null);
      } else if (canMergeGridPair(state.grid, selectedCell, index)) {
        // Тап-в-тап слияние: раньше второй тап просто переносил выделение,
        // из-за чего слить предметы можно было только перетаскиванием
        // (и совсем нельзя — с клавиатуры).
        applyGridPairInteraction(selectedCell, index);
      } else {
        const otherId = state.grid[index].item;
        if (otherId !== null) {
          sounds.select();
          setSelectedCell(index);
        } else {
          setSelectedCell(null);
          sounds.select();
        }
      }
    }
  };

  const handleCellPairDrop = useCallback(
    (from: number, to: number, _shiftKey: boolean) => {
      if (!state || !progState) return;
      applyGridPairInteraction(from, to);
    },
    [state, progState, applyGridPairInteraction]
  );

  /**
   * Сдача заказа. Считаем всё заранее по текущему состоянию и только потом пишем стейт:
   * раньше вычисления жили внутри апдейтера `setState`, который React вправе вызвать повторно
   * (StrictMode, прерванный конкурентный рендер) — из-за этого дублировался прогресс квестов.
   */
  const handleCompleteOrder = (orderId: string, orderInstanceId: string, anchorRect?: DOMRect) => {
    if (!state || !progState) return;

    const prev = state;
    const prog = progState;

    const orderIndex = prev.orders.findIndex((o) => o.instanceId === orderInstanceId);
    if (orderIndex < 0) return;
    const order = prev.orders[orderIndex];
    if (!order || order.id !== orderId || orderIsFulfilled(order)) return;
    if (!orderAllRemainingSatisfiedFromGrid(prev.grid, prev.orders, orderIndex)) return;

    const clearIdx = collectIndicesForFullOrderDelivery(prev.grid, prev.orders, orderIndex);
    if (clearIdx.length === 0) return;

    const gridAfterPickup = [...prev.grid];
    for (const i of clearIdx) gridAfterPickup[i] = emptyGridCell();

    const newOrders = prev.orders.filter((_, i) => i !== orderIndex);
    const orderSlots = activeOrderSlots(prog, gridAfterPickup, prev.playZone);
    let refillGuard = 0;
    while (newOrders.length < orderSlots && refillGuard < 12) {
      refillGuard += 1;
      newOrders.push(generateNewOrder(prog, gridAfterPickup, prev.playZone, newOrders));
    }

    const manager = new ProgressionManager(prog);
    const orderBonuses = manager.getActiveBonuses();

    let finalCoins = Math.round(order.rewardCoins * (1 + orderBonuses.income_bonus));
    let orderCoinDoubled = false;
    if (Math.random() < orderBonuses.bonus_chance) {
      finalCoins *= 2;
      orderCoinDoubled = true;
    }

    const { leveledUp } = manager.addXp(order.rewardXp);
    manager.addCoins(finalCoins);
    const afterOrder = manager.getState();

    const { reconstruction: rNext, completed: reconDone } = tickReconstructionAfterOrderComplete(
      afterOrder.reconstruction
    );
    let finalProg: ProgressionState = { ...afterOrder, reconstruction: rNext };
    let anyLevelUp = leveledUp;
    let reconCoins = 0;
    if (reconDone) {
      const m2 = new ProgressionManager(finalProg);
      m2.addCoins(reconDone.rewardCoins);
      const xr = m2.addXp(reconDone.rewardXp);
      anyLevelUp = anyLevelUp || xr.leveledUp;
      const st = m2.getState();
      const uz = [...st.unlockedZones];
      for (const z of reconDone.unlockZones ?? []) {
        if (!uz.includes(z)) uz.push(z);
      }
      finalProg = { ...st, unlockedZones: uz, reconstruction: rNext };
      reconCoins = reconDone.rewardCoins;
    }

    const fieldOrder = handleOrderFieldProgress(
      gridAfterPickup,
      prev.fieldProgress,
      GRID_WIDTH,
      GRID_HEIGHT,
      orderBonuses.box_loot_chance
    );

    // Апгрейд «находки в ящиках».
    if (fieldOrder.bonusLootCoins > 0) {
      const mLoot = new ProgressionManager(finalProg);
      mLoot.addCoins(fieldOrder.bonusLootCoins);
      finalProg = mLoot.getState();
    }

    finalProg = { ...finalProg, totalOrdersCompleted: (prog.totalOrdersCompleted ?? 0) + 1 };
    finalProg = bumpMaxSeenItemLevelFromGrid(finalProg, fieldOrder.grid);

    // Бесконечный режим (src/endless.ts): после последней комнаты заказы копят славу кафе.
    let fameStar: { n: number; reward: number } | null = null;
    if (isEndlessUnlocked(finalProg.purchasedUpgrades)) {
      const fame = applyOrderToFame(endlessOf(finalProg.endless));
      fameStar = fame.star;
      finalProg = {
        ...finalProg,
        endless: fame.next,
        coins: finalProg.coins + (fame.star?.reward ?? 0),
      };
    }

    // Заказ возвращает немного энергии — иначе поле упирается в реген и сессия обрывается.
    const energyAfter = anyLevelUp
      ? prev.maxEnergy
      : Math.min(prev.maxEnergy, prev.energy + ENERGY_ORDER_COMPLETE_BONUS);

    trackOnce("first_order", { level: finalProg.level });
    progStateRef.current = finalProg;
    setProgState(finalProg);
    setState({
      ...prev,
      grid: fieldOrder.grid,
      fieldProgress: fieldOrder.fieldProgress,
      orders: newOrders,
      energy: energyAfter,
    });

    if (fieldOrder.unlockedGeneratorItemId) {
      const gDef = ALL_ITEMS[fieldOrder.unlockedGeneratorItemId];
      const chId = gDef && itemIsGenerator(gDef) ? gDef.spawnsChainId : null;
      const chName = chId ? ITEM_CHAINS[chId]?.name : null;
      setRoomPurchaseToast(
        chName
          ? t("Новый источник предметов! Открыт «{chName}». Предметы под паутиной обновились.", { chName })
          : t("Новый источник предметов! Предметы под паутиной обновились.")
      );
      window.setTimeout(() => setRoomPurchaseToast(null), 3600);
      if (fieldOrder.zoneJustCompleted) {
        const zoneName = fieldOrder.zoneJustCompleted.name;
        window.setTimeout(() => {
          setRoomPurchaseToast(t("Зона «{zoneName}» полностью открыта!", { zoneName }));
          window.setTimeout(() => setRoomPurchaseToast(null), 3200);
        }, 3800);
      }
    } else if (fieldOrder.zoneJustCompleted) {
      setRoomPurchaseToast(t("Зона «{name}» полностью открыта!", { name: fieldOrder.zoneJustCompleted.name }));
      window.setTimeout(() => setRoomPurchaseToast(null), 3200);
    } else if (fieldOrder.bonusLootCoins > 0) {
      pushRoomToast(t("В ящике нашлись {bonusLootCoins} монет!", { bonusLootCoins: fieldOrder.bonusLootCoins }), 2200);
    }

    if (fieldOrder.openedCellIndices.length > 0) {
      const heavy = Boolean(fieldOrder.unlockedGeneratorItemId);
      setCellUnlockHeavyFlash(heavy);
      setCellUnlockedFlashIndices(fieldOrder.openedCellIndices);
      window.setTimeout(
        () => {
          setCellUnlockedFlashIndices([]);
          setCellUnlockHeavyFlash(false);
        },
        heavy ? 920 : 450
      );
    }

    if (orderCoinDoubled) {
      setShowOrderCoinBonus(true);
      window.setTimeout(() => setShowOrderCoinBonus(false), 1500);
    }
    if (anyLevelUp) triggerLevelUp();
    setOrdersCompleted((c) => c + 1);
    updateQuestProgress("order", 1);
    updateQuestProgress("coins", finalCoins + reconCoins + fieldOrder.bonusLootCoins);
    playSfx("order_complete", 0.52);
    if (fameStar) {
      const star = fameStar;
      window.setTimeout(() => {
        sounds.levelUp();
        pushRoomToast(t("Звезда славы кафе №{n}! +{reward} монет", { n: star.n, reward: star.reward }), 3200);
      }, 700);
    }
    if (anchorRect) {
      setCoinFlyBurst({
        id: Date.now(),
        cx: anchorRect.left + anchorRect.width / 2,
        cy: anchorRect.top + anchorRect.height / 2,
        count: 7,
      });
    } else {
      setCoinFly({ source: "order", orderId: order.id, amount: finalCoins });
      window.setTimeout(() => setCoinFly(null), 800);
    }
  };

  const handleReconstructionDeliver = () => {
    if (!state || !progState) return;
    const stage = getCurrentReconstructionStage(progState.reconstruction);
    if (!stage || stage.requirement.type !== "items") return;

    const delivered = tryDeliverReconstructionItem(progState.reconstruction, state.grid);
    if (!delivered) return;

    let nextRecon = delivered.reconstruction;
    const gridAfter = delivered.grid;
    const complete = tryCompleteReconstructionItemsStage(nextRecon);
    nextRecon = complete.reconstruction;
    const reconDone = complete.completed;

    let finalProg = { ...progState, reconstruction: nextRecon };
    let anyLevelUp = false;
    if (reconDone) {
      const m = new ProgressionManager(finalProg);
      m.addCoins(reconDone.rewardCoins);
      const xr = m.addXp(reconDone.rewardXp);
      anyLevelUp = xr.leveledUp;
      const st = m.getState();
      const uz = [...st.unlockedZones];
      for (const z of reconDone.unlockZones ?? []) {
        if (!uz.includes(z)) uz.push(z);
      }
      finalProg = { ...st, unlockedZones: uz, reconstruction: nextRecon };
      updateQuestProgress("coins", reconDone.rewardCoins);
    }

    if (anyLevelUp) triggerLevelUp();

    setProgState(finalProg);
    setState({
      ...state,
      grid: gridAfter,
      energy: anyLevelUp ? state.maxEnergy : state.energy,
    });
    sounds.select();
  };

  const handleStoryChoice = (nextBeatId: string | null) => {
    if (!currentBeat) return;
    const engine = new StoryEngine(shownBeats);
    setShownBeats(engine.markShown(currentBeat.id));
    if (nextBeatId) {
      const next = STORY_BEATS.find((b) => b.id === nextBeatId) ?? null;
      setCurrentBeat(next);
    } else {
      setCurrentBeat(null);
    }
  };

  const handlePurchaseUpgrade = (upgradeId: string) => {
    if (!progState || !state) return;
    const manager = new ProgressionManager(progState);
    const { success, newState: newProg, error } = manager.purchaseUpgrade(upgradeId);

    if (success) {
      const u = UPGRADES.find((x) => x.id === upgradeId);
      const nextProg = newProg;
      if (u?.effectType === "visual") trackOnce("first_repair", { item: upgradeId, level: nextProg.level });
      const bonuses = new ProgressionManager(nextProg).getActiveBonuses();
      const refillGameOrders = Boolean(u && u.effectType === "visual" && currentScreenRef.current === "game");
      setProgState(nextProg);
      setState((s) => {
        if (!s) return s;
        let orders = s.orders;
        if (refillGameOrders) {
          const o = [...s.orders];
          const slots = activeOrderSlots(nextProg, s.grid, s.playZone);
          let guard = 0;
          while (o.length < slots && guard < 12) {
            guard += 1;
            o.push(generateNewOrder(nextProg, s.grid, s.playZone, o));
          }
          orders = o;
        }
        return { ...s, orders, maxEnergy: INITIAL_ENERGY + bonuses.energy_max };
      });
      updateQuestProgress("upgrade", 1);
      sounds.purchase();
      setPurchaseSparkleNonce((n) => n + 1);
      if (currentScreenRef.current === "room") {
        if (purchaseToastClearRef.current) {
          window.clearTimeout(purchaseToastClearRef.current);
          purchaseToastClearRef.current = null;
        }
        let toastMsg = onUpgradePurchased(upgradeId);
        if (u && u.effectType === "visual") {
          const azRoom = upgradeZoneToActiveZone(u.zone);
          const roomLabel =
            azRoom != null
              ? (HUB_ZONES.find((z) => z.id === azRoom)?.displayName ?? t("комнате"))
              : t("комнате");
          toastMsg = t("{toastMsg} Заказы для комнаты «{roomLabel}» снова доступны — жми «Играть» в доме.", { toastMsg, roomLabel });
        }
        setRoomPurchaseToast(toastMsg);
        purchaseToastClearRef.current = window.setTimeout(() => {
          setRoomPurchaseToast(null);
          purchaseToastClearRef.current = null;
        }, 4500);
      }
      if (
        u &&
        u.effectType === "visual" &&
        currentScreenRef.current === "hub"
      ) {
        const az = upgradeZoneToActiveZone(u.zone);
        const roomLabel =
          az != null ? (HUB_ZONES.find((z) => z.id === az)?.displayName ?? t("комнате")) : t("комнате");
        if (hubOrdersToastClearRef.current) {
          window.clearTimeout(hubOrdersToastClearRef.current);
          hubOrdersToastClearRef.current = null;
        }
        setHubOrdersBackToast(t("Отлично! Заказы для комнаты «{roomLabel}» снова доступны. Жми «Играть»!", { roomLabel }));
        setHubPulsePlayButton(true);
        hubOrdersToastClearRef.current = window.setTimeout(() => {
          setHubOrdersBackToast(null);
          setHubPulsePlayButton(false);
          hubOrdersToastClearRef.current = null;
        }, 5000);
      }
    } else {
      alert(error);
    }
  };

  const handleClaimDaily = (coins: number, energy: number) => {
    const lastRaw = store.getItem(LAST_DAILY_BONUS_KEY);
    const last = lastRaw ? Number(lastRaw) : null;
    const now = Date.now();
    if (last && now - last <= DAILY_BONUS_COOLDOWN_MS) return;
    if (!progState || !state) return;

    const claimedDay = dailyStreakDayForNextClaim(last, now);

    const manager = new ProgressionManager(progState);
    manager.addCoins(coins);
    setProgState(manager.getState());
    setState((s) => (s ? { ...s, energy: Math.min(s.maxEnergy, s.energy + energy) } : s));
    try {
      store.setItem(LAST_DAILY_BONUS_KEY, String(now));
      store.setItem(DAILY_STREAK_KEY, String(claimedDay));
    } catch {
      /* ignore */
    }
    setDailyBonusDay(claimedDay);
    setShowDailyBonus(false);
  };

  const handleClaimDailyQuest = (questId: string) => {
    let reward = 0;
    flushSync(() => {
      setDailyQuests((dq) => {
        const r = tryClaimDailyQuest(dq, questId);
        if (!r) return dq;
        reward = r.reward;
        return r.next;
      });
    });
    if (reward > 0) {
      setProgState((ps) => {
        if (!ps) return ps;
        const m = new ProgressionManager(ps);
        m.addCoins(reward);
        return m.getState();
      });
    }
  };

  const handleClaimWeekly = () => {
    let reward = 0;
    flushSync(() => {
      setDailyQuests((dq) => {
        const r = tryClaimWeekly(dq);
        if (!r) return dq;
        reward = r.reward;
        return r.next;
      });
    });
    if (reward > 0) {
      setProgState((ps) => {
        if (!ps) return ps;
        const m = new ProgressionManager(ps);
        m.addCoins(reward);
        return m.getState();
      });
    }
  };

  /** Из главного меню: экран «Дом» (хаб), состояние игры не трогаем. */
  const handleContinueFromMenu = useCallback(() => {
    setCurrentScreen("hub");
  }, []);

  const handleNewGame = useCallback(() => {
    // Спрашиваем только если есть что терять: на пустом старте кнопка называется «Начать игру».
    const hasProgress =
      saveLoadedFromDisk || ordersCompleted > 0 || (progState?.level ?? 1) > 1 || (progState?.coins ?? 0) > 0;
    if (hasProgress && !window.confirm(t("Ты уверен? Весь прогресс будет сброшен."))) return;
    setSaveLoadedFromDisk(false);
    resetGame();
    setCurrentScreen("hub");
  }, [saveLoadedFromDisk, ordersCompleted, progState?.level, progState?.coins]);

  /**
   * «Играть» из кафе — пауза между делами, единственное место межстраничной рекламы на
   * порталах: не в обучении, не в первые минуты, не чаще раза в 150 с (services/platform.ts).
   */
  const playFromHubRef = useRef<() => void>(() => {});
  const handlePlayWithBreak = useCallback(async () => {
    if (interstitialDue(tutorialStep === "done")) {
      track("ad_request", { place: "play", kind: "interstitial" });
      const t0 = Date.now();
      const shown = await interstitial("play");
      track("ad_result", { place: "play", kind: "interstitial", result: shown ? "ok" : "none", seconds: Math.round((Date.now() - t0) / 1000) });
    }
    playFromHubRef.current();
  }, [tutorialStep]);

  /** С экрана «Дом» в миниигру; на первом запуске показываем короткий центральный туториал. */
  const handlePlayFromHub = useCallback(() => {
    setHubPulsePlayButton(false);
    setCurrentScreen("game");
    setState((s) => {
      if (!s) return s;
      let next = { ...s };
      if (state?.isFirstLaunch) {
        next = { ...next, isFirstLaunch: false };
      }
      return next;
    });
  }, [state?.isFirstLaunch]);
  playFromHubRef.current = handlePlayFromHub;

  /** Тик раз в секунду для пересчёта ms до следующей энергии на экране игры — должен быть до early return (Rules of Hooks). */
  // Кнопка «Назад» на Android: окно → экран → «Дом» → меню → свернуть.
  useBack(showTutorial && currentScreen === "game", () => setShowTutorial(false));
  useEffect(
    () =>
      listenBackButton(() => {
        const screen = currentScreenRef.current;
        if (screen === "menu") return false;
        setCurrentScreen(screen === "hub" ? "menu" : "hub");
        return true;
      }),
    []
  );

  const [gameEnergyMsTick, setGameEnergyMsTick] = useState(0);
  useEffect(() => {
    if (currentScreen !== "game") return;
    const id = window.setInterval(() => setGameEnergyMsTick((n) => n + 1), 1000);
    return () => window.clearInterval(id);
  }, [currentScreen]);

  const energyAdCooldownMs = useMemo(() => {
    void gameEnergyMsTick;
    if (lastEnergyAdAt <= 0) return 0;
    return Math.max(0, ENERGY_AD_COOLDOWN_MS - (Date.now() - lastEnergyAdAt));
  }, [lastEnergyAdAt, gameEnergyMsTick]);

  // Предложение рекламы — кнопка появилась на экране и её можно нажать. Пишем появление, а не
  // каждый кадр: доля нажатий считается от него.
  const energyOffer = currentScreen === "game" && state?.energy === 0 && energyAdCooldownMs === 0 && adsAvailable();
  const coinsOffer = currentScreen === "room" && coinsAdCooldownMs === 0 && adsAvailable();
  useEffect(() => {
    if (energyOffer) track("ad_offer", { place: "energy", kind: "rewarded" });
  }, [energyOffer]);
  useEffect(() => {
    if (coinsOffer) track("ad_offer", { place: "coins", kind: "rewarded" });
  }, [coinsOffer]);

  const msUntilNextEnergy = useMemo(() => {
    if (!state || state.energy >= state.maxEnergy) return 0;
    void gameEnergyMsTick;
    const elapsed = Date.now() - state.lastEnergyRegenAt;
    return Math.max(0, ENERGY_REGEN_INTERVAL_MS - elapsed);
  }, [state, gameEnergyMsTick]);

  if (!state || !progState) {
    return (
      <div
        className="app-desktop-bg-clear flex h-[100dvh] w-full flex-col items-center justify-center p-4 text-center"
        style={{ background: "var(--c-cream)", color: "var(--c-browndark)" }}
      >
        <div
          className="mb-4 h-12 w-12 animate-spin rounded-full border-4 border-t-transparent"
          style={{ borderColor: "var(--c-peach2)", borderTopColor: "var(--c-rosedark)" }}
        />
        <h1 className="mb-2 text-[15px] font-medium">{t("Загрузка игры…")}</h1>
        <p className="mb-4 max-w-xs text-[12px] font-medium" style={{ color: "var(--c-brown)" }}>
          {t("Если игра не загружается, попробуйте сбросить данные.")}
        </p>
        <button
          type="button"
          onClick={resetGame}
          className="ds-btn-secondary w-auto min-w-[200px] border-[var(--c-rose)] text-[var(--c-rosedark)]"
        >
          {t("Сбросить данные")}
        </button>
      </div>
    );
  }

  const manager = new ProgressionManager(progState);
  const xpToNextLevel = manager.getXpToNextLevel(progState.level);
  const progress = (progState.xp / xpToNextLevel) * 100;
  const hubUnlockedZones = progState.unlockedZones;

  currentScreenRef.current = currentScreen;

  const questBanner = getHomeQuestSummary(dailyQuests);

  // Очередь блокирующих окон «Дома»: кто первый в списке, тот и на экране.
  const showHubBeat = currentScreen === "hub" && !showFinale && currentBeat != null;
  const showHubDailyBonus = showDailyBonus && !showFinale && !showHubBeat && tutorialStep === "done";

  const hasSave =
    saveLoadedFromDisk ||
    ordersCompleted > 0 ||
    progState.coins > 0 ||
    progState.level > 1 ||
    progState.xp > 0 ||
    !state.isFirstLaunch;

  return (
    <>
      {currentScreen === "menu" && (
        <div className={screenEntering ? "screen-entering h-[100dvh]" : "h-[100dvh]"}>
          <MainMenuScreen
            hasSave={hasSave}
            onContinue={handleContinueFromMenu}
            onNewGame={handleNewGame}
            onOpenSettings={() => setSettingsOpen(true)}
            saveAgeMinutes={readSaveAgeMinutes()}
            playerLevel={progState.level}
            currentRoomName={
              HUB_ZONES.find((z) => z.id === state.playZone)?.displayName ?? t("Зал")
            }
            energy={state.energy}
            maxEnergy={state.maxEnergy}
          />
          <SettingsModal
            open={settingsOpen}
            onClose={() => setSettingsOpen(false)}
            onOpenPrivacy={() => setPrivacyOpen(true)}
            onStatsChange={() => setAskConsent(false)}
            soundOn={soundOn}
            onSoundOnChange={(on) => {
              setSoundOn(on);
              setSoundMuted(!on);
            }}
            musicOn={musicOn}
            onMusicOnChange={(on) => {
              setMusicOn(on);
              setMusicEnabled(on);
              void playBackgroundMusicIfAllowed();
            }}
          />
        </div>
      )}
      {currentScreen === "hub" && (
        <div
          className={`${screenEntering ? "screen-entering " : ""}flex min-h-0 h-[100dvh] max-h-[100dvh] w-full items-start justify-center overflow-hidden`}
        >
          <CafeHubScreen
            energy={state.energy}
            maxEnergy={state.maxEnergy}
            level={progState.level}
            coins={progState.coins}
            xpProgressPercent={progress}
            unlockedZones={hubUnlockedZones}
            purchasedUpgrades={progState.purchasedUpgrades}
            hubOrdersToast={hubOrdersBackToast}
            pulsePlayButton={hubPulsePlayButton}
            onNavigateRoom={(zone) => {
              setRoomPurchaseToast(null);
              if (purchaseToastClearRef.current) {
                window.clearTimeout(purchaseToastClearRef.current);
                purchaseToastClearRef.current = null;
              }
              setActiveZone(zone);
              setCurrentScreen("room");
            }}
            dailyUnclaimedCount={questBanner.unclaimedCount}
            onOpenDaily={() => setCurrentScreen("daily")}
            onOpenCoinShop={() => setCoinShopOpen(true)}
            shopAffordableCount={affordableShopUpgrades(progState.coins, progState.level, progState.purchasedUpgrades)}
            fame={
              isEndlessUnlocked(progState.purchasedUpgrades)
                ? (() => {
                    const e = endlessOf(progState.endless);
                    return { stars: e.stars, orders: e.orders, goal: fameGoal(e.stars), reward: fameReward(e.stars) };
                  })()
                : null
            }
            onOpenCollection={() => setCurrentScreen("collection")}
            onBackToMenu={handleBackToMainMenu}
            onPlay={handlePlayWithBreak}
            reconstruction={progState.reconstruction}
            canDeliverReconstructionItem={canDeliverReconstructionItem(progState.reconstruction, state.grid)}
            onDeliverReconstructionItem={handleReconstructionDeliver}
          />
          <CoinShopModal
            open={coinShopOpen}
            onClose={() => setCoinShopOpen(false)}
            coins={progState.coins}
            level={progState.level}
            purchasedUpgrades={progState.purchasedUpgrades}
            onPurchaseUpgrade={handlePurchaseUpgrade}
          />
        </div>
      )}
      {currentScreen === "collection" ? (
        <div className={`${screenEntering ? "screen-entering " : ""}flex h-[100dvh] w-full items-start justify-center`}>
          <CollectionScreen progState={progState} onBack={() => setCurrentScreen("hub")} />
        </div>
      ) : null}
      {currentScreen === "daily" ? (
        <div className={`${screenEntering ? "screen-entering " : ""}flex h-[100dvh] w-full items-start justify-center`}>
          <DailyScreen
            dailyQuests={dailyQuests}
            streakDay={dailyBonusDay}
            onBack={() => setCurrentScreen("hub")}
            onClaimDailyBonus={handleClaimDaily}
            onClaimDailyQuest={handleClaimDailyQuest}
            onClaimWeekly={handleClaimWeekly}
          />
        </div>
      ) : null}
      {currentScreen === "room" && (
        <div className={`${screenEntering ? "screen-entering " : ""}flex h-[100dvh] w-full items-start justify-center`}>
          <RoomScreen
            activeZone={activeZone}
            progState={progState}
            onBack={() => {
              setRoomPurchaseToast(null);
              if (purchaseToastClearRef.current) {
                window.clearTimeout(purchaseToastClearRef.current);
                purchaseToastClearRef.current = null;
              }
              setCurrentScreen("hub");
            }}
            onPurchaseUpgrade={handlePurchaseUpgrade}
            onOpenRoom={(zone) => {
              setRoomPurchaseToast(null);
              setActiveZone(zone);
            }}
            onPlay={handlePlayWithBreak}
            onOpenCoinShop={() => setCoinShopOpen(true)}
            onBuyMood={handleBuyMood}
            onSetMood={handleSetMood}
            onWatchAdCoins={handleWatchAdCoins}
            adCoinsReward={COINS_AD_REWARD}
            adCoinsCooldownMs={coinsAdCooldownMs}
            purchaseSparkleNonce={purchaseSparkleNonce}
          />
          <CoinShopModal
            open={coinShopOpen}
            onClose={() => setCoinShopOpen(false)}
            coins={progState.coins}
            level={progState.level}
            purchasedUpgrades={progState.purchasedUpgrades}
            onPurchaseUpgrade={handlePurchaseUpgrade}
          />
        </div>
      )}
      {currentScreen === "game" && (
        <GameScreen
          state={state}
          progState={progState}
          showOrderCoinBonus={showOrderCoinBonus}
          msUntilNextEnergy={msUntilNextEnergy}
          xpToNextLevel={xpToNextLevel}
          selectedCell={selectedCell}
          onGoHome={() => {
            setShowTutorial(false);
            setCurrentScreen("hub");
          }}
          onCellClick={handleCellClick}
          onCellPairDrop={handleCellPairDrop}
          onCompleteOrder={handleCompleteOrder}
          onUpgradeGenerator={handleUpgradeGenerator}
          onStoreCell={handleStoreCell}
          onTakeFromStorage={handleTakeFromStorage}
          onSellCell={handleSellCell}
          onBuyStorageSlot={handleBuyStorageSlot}
          onOpenTutorial={() => setShowTutorial(true)}
          mergePopIndex={cellMergePopIndex}
          cellUnlockedFlashIndices={cellUnlockedFlashIndices}
          generatorAppearIndices={generatorAppearIndices}
          bubblePopIndex={bubblePopIndex}
          generatorUnlockFx={generatorUnlockFx}
          onDismissGeneratorUnlockFx={() => setGeneratorUnlockFx(null)}
          cellUnlockHeavyFlash={cellUnlockHeavyFlash}
          cellShakePair={cellShakePair}
          coinFly={coinFly}
          mergeBurstCellIndex={mergeBurstCellIndex}
          freeSpawnFlashIndex={freeSpawnFlashIndex}
          gridWidth={GRID_WIDTH}
          gridHeight={GRID_HEIGHT}
          isNoMoves={isNoMoves}
          onNoMovesExitHome={handleNoMovesExitHome}
          onWatchAdEnergy={handleWatchAdEnergy}
          energyAdCooldownMs={energyAdCooldownMs}
          lenaHint={lenaHint}
          quietHints={tutorialOnField(tutorialStep)}
        />
      )}

      <TutorialHand target={tutorialHandTarget} />

      {/*
        Тост рисуется один раз поверх всех экранов. Раньше его показывал только экран
        комнаты, и четыре сообщения, которые отправляет игровой экран («Новый источник
        предметов», «Зона полностью открыта», «В ящике нашлись N монет», «Реклама
        недоступна»), не доходили до игрока вовсе.
      */}
      {roomPurchaseToast ? <ToastBar key={roomPurchaseToast} text={roomPurchaseToast} /> : null}

      {currentScreen === "hub" && showFinale ? <FinaleScene onClose={closeFinale} /> : null}

      {/*
        Очередь блокирующих окон на «Доме»: финал → реплика → бонус дня. Эффекты,
        которые их открывают, срабатывают в одном кадре и не видят состояния друг друга,
        поэтому порядок задаётся здесь, а не проверками внутри эффектов: на первом заходе
        бонус дня и реплика Лены рисовались друг на друге, и кнопка «Забрать!» была накрыта.
        Окно, до которого ещё не дошла очередь, остаётся «поднятым» и откроется следующим.
      */}
      {showHubBeat ? <DialogModal beat={currentBeat!} onChoice={handleStoryChoice} /> : null}

      {showHubDailyBonus ? (
        <DailyBonusModal
          day={dailyBonusDay}
          canClaim
          onClaim={handleClaimDaily}
          onClose={() => setShowDailyBonus(false)}
        />
      ) : null}

      {/* Вопрос о статистике ждёт, пока «Дом» свободен от других окон. */}
      {askConsent && currentScreen === "hub" && tutorialStep === "done" && !showFinale && !showHubBeat && !showHubDailyBonus && !coinShopOpen ? (
        <ConsentBar
          onAnswer={(yes) => {
            setAnalyticsConsent(yes);
            setAskConsent(false);
          }}
          onDetails={() => setPrivacyOpen(true)}
        />
      ) : null}
      {privacyOpen ? <PrivacyModal onClose={() => setPrivacyOpen(false)} /> : null}

      {/*
        Туториал только в игре, не над главным меню.
        Без AnimatePresence намеренно: exit-анимация не завершалась, узел оставался в DOM
        с opacity: 0 и pointer-events: auto и полностью блокировал нажатия по полю.
      */}
      {currentScreen === "game" && showTutorial ? (
        <div className="modal-fade-in scroll-touch-y fixed inset-0 z-50 flex items-start justify-center overflow-y-auto overscroll-contain bg-[rgba(92,61,34,0.45)] p-4">
          <div className="modal-pop-in ds-card my-auto w-full max-w-xs p-5 text-center">
              <div
                className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-[14px] border"
                style={{ background: "var(--c-peach)", borderColor: "var(--c-peach2)" }}
              >
                <Play className="h-7 w-7" style={{ color: "var(--c-bluedark)" }} fill="var(--c-blue)" />
              </div>
              <h2 className="mb-3 text-[15px] font-medium" style={{ color: "var(--c-browndark)" }}>
                {t("Как играть")}
              </h2>
              <div className="mb-6 space-y-3 text-left text-[11px] font-medium" style={{ color: "var(--c-brown)" }}>
                <div className="flex gap-2">
                  <div
                    className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[11px] font-medium text-white"
                    style={{ background: "var(--c-bluedark)" }}
                  >
                    1
                  </div>
                  <p>
                    {t("Нажми на")} <b>{t("генератор")}</b> {t("(в зале это колокольчик) — рядом появится предмет 1 уровня. Каждая выдача тратит")} <b>{t("1 энергии")}</b>.
                  </p>
                </div>
                <div className="flex gap-2">
                  <div
                    className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[11px] font-medium text-white"
                    style={{ background: "var(--c-bluedark)" }}
                  >
                    2
                  </div>
                  <p>
                    {t("Соединяй")} <b>{t("одинаковые")}</b> {t("предметы — перетащи один на другой или нажми на оба по очереди. Получится предмет следующего уровня.")}
                  </p>
                </div>
                <div className="flex gap-2">
                  <div
                    className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[11px] font-medium text-white"
                    style={{ background: "var(--c-bluedark)" }}
                  >
                    3
                  </div>
                  <p>
                    {t("Собери всё для")} <b>{t("заказа")}</b> {t("сверху и жми «Отдать» — это монеты, опыт и новые клетки поля.")}
                  </p>
                </div>
              </div>
            <button type="button" onClick={() => setShowTutorial(false)} className="ds-btn-primary w-full">
              {t("Понятно")}
            </button>
            {tutorialStep !== "done" ? (
              <button
                type="button"
                onClick={() => {
                  analyticsTutorialSkippedRef.current = true;
                  setTutorialStep("done");
                  setShowTutorial(false);
                }}
                className="ds-btn-secondary mt-2 w-full"
              >
                {t("Пропустить обучение")}
              </button>
            ) : null}
          </div>
        </div>
      ) : null}

      {showLevelUpFlash ? (
        <div
          className="levelup-flash-overlay pointer-events-none fixed inset-0 z-50"
          aria-hidden
        />
      ) : null}

      {/* Level Up Effect */}
      <AnimatePresence>
        {showLevelUp && (
          <motion.div
            key="levelup-overlay"
            initial={{ opacity: 0, scale: 0.5, y: 20 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 1.5 }}
            transition={{ duration: 0.25 }}
            className="fixed inset-0 z-[60] flex items-center justify-center pointer-events-none"
          >
            <div
              className="flex flex-col items-center rounded-[20px] border px-6 py-3 text-[18px] font-medium"
              style={{
                background: "var(--c-gold)",
                borderColor: "var(--c-golddark)",
                color: "var(--c-browndark)",
              }}
            >
              <Star className="mb-1 h-7 w-7 fill-current" />
              {t("Новый уровень!")}
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      <CoinFlyBurst burst={coinFlyBurst} onFinished={() => setCoinFlyBurst(null)} />
    </>
  );
}
