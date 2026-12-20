/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */
import { store } from "../utils/storage";
import type React from "react";
import { adsAvailable } from "../services/AbstractAdService";

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { motion, AnimatePresence } from "motion/react";
import { Archive, CircleAlert, Coins, HelpCircle, Sparkles } from "lucide-react";
import {
  ALL_ITEMS,
  ITEM_CHAINS,
  isCobwebUnknownPlaceholder,
  isBlockedCellType,
  isOpenCellType,
  itemIsGenerator,
  itemIsResourcePickup,
  gridCellSuppliesItemForOrder,
  itemCellShowsOrderReadyCheck,
  type GameState,
  type GridCell,
  type ProgressionState,
  type CoinFlyState,
} from "../types";
import { ROOM_GENERATOR_DEFS } from "../roomMergeCatalog";
import GameSelectionInfoModal from "../components/GameSelectionInfoModal";
import { FieldDialogProvider, useFieldDialog } from "../components/FieldDialogPanel";
import { getFieldLine } from "../fieldDialogs";
import { GameHeader } from "../components/GameHeader";
import OrderItemInfoModal from "../components/OrderItemInfoModal";
import MergeBurstParticles from "../components/MergeBurstParticles";
import { OrderCard } from "../components/OrderCard";
import { ItemIcon } from "../components/ItemIcon";
import { FacadeScene } from "../components/FacadeHero";
import { cafeRestoration } from "../progressionData";
import { ENERGY_AD_REWARD, ENERGY_REGEN_INTERVAL_MS } from "../gameBalance";
import { anyGeneratorUpgradeReady, generatorLevelOf } from "../generators";
import StorageModal from "../components/StorageModal";
import { storageOf, storageUnlocked } from "../storage";

import { t } from "../i18n";
const GRID_DRAG_THRESHOLD_PX = 12;

function formatCooldown(ms: number): string {
  const total = Math.ceil(ms / 1000);
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, "0")}`;
}

/** Рамка вокруг клеток: p-0.5 + border 1px с каждой стороны. */
const GRID_WRAP_CHROME_PX = 6;
/** Верхняя граница размера ячейки на очень широких портретах */
const GRID_CELL_MAX_PX = 58;
const GRID_GAP_PX = 2;

/** Держать синхронно с `.game-col` в index.css: в этом окне шапка и заказы слева, поле справа. */
const GAME_LANDSCAPE_MQ = "(max-height: 520px) and (min-width: 480px), (min-width: 1024px) and (min-aspect-ratio: 5/4)";
const GAME_SIDE_MIN_PX = 214;
/** Большой монитор: клетка крупнее, иначе поле занимало треть экрана. Синхронно с `.game-col` в index.css. */
const GAME_BIG_MQ = "(min-width: 1500px) and (min-height: 800px) and (min-aspect-ratio: 5/4)";
const GAME_BIG_CELL_MAX_PX = 84;
const GAME_BIG_SIDE_MIN_PX = 400;

/** Ниже этого поле не сжимается, а прокручивается внутри своей рамки (если позволяет ширина). */
const GRID_CELL_MIN_PX = 40;

/**
 * Клетка — остаток, а не доля экрана: по ширине колонки и по высоте, которая осталась
 * полю после шапки и заказов. Если по высоте выходит мельче GRID_CELL_MIN_PX
 * (телефон поперёк, браузер с панелями), поле прокручивается внутри рамки —
 * мельче клетку под палец не делаем.
 */
function computeGridCellSize(
  columnContentWidth: number,
  regionHeight: number,
  gridW: number,
  gridH: number,
  maxCell: number
): number {
  const usableW = Math.max(120, columnContentWidth - GRID_WRAP_CHROME_PX);
  const byWidth = Math.floor((usableW - (gridW - 1) * GRID_GAP_PX) / gridW);
  const byHeight = Math.floor((regionHeight - GRID_WRAP_CHROME_PX - (gridH - 1) * GRID_GAP_PX) / gridH);
  const floor = Math.min(byWidth, GRID_CELL_MIN_PX);
  return Math.max(24, Math.min(maxCell, byWidth, Math.max(byHeight, floor)));
}

/**
 * С этой ячейки можно начать перетаскивание.
 * Награды 🪙/⚡ — один клик забрать. Генератор: клик выделяет, второй клик по нему — выдача; таскать можно.
 */
function cellAllowsGridDragSource(cell: GridCell): boolean {
  if (!cell.item) return false;
  // Пузырь сначала лопают, потом таскают.
  if (cell.bubbled) return false;
  if (!isOpenCellType(cell.cellType)) return false;
  const def = ALL_ITEMS[cell.item];
  if (!def) return false;
  if (itemIsResourcePickup(def)) return false;
  return true;
}

export interface GameScreenProps {
  state: GameState;
  progState: ProgressionState;
  showOrderCoinBonus: boolean;
  /** До следующей +1 энергии (считает родитель, тик раз в секунду в игре) */
  msUntilNextEnergy: number;
  /** XP до следующего уровня (знаменатель полосы опыта) */
  xpToNextLevel: number;
  onGoHome: () => void;
  onCellClick: (index: number, shiftKey?: boolean) => void;
  /** Слияние/обмен как второй шаг, но через перетаскивание с from на to. */
  onCellPairDrop: (from: number, to: number, shiftKey: boolean) => void;
  onCompleteOrder: (orderId: string, orderInstanceId: string, deliverButtonRect?: DOMRect) => void;
  onOpenTutorial: () => void;
  onUpgradeGenerator: (cellIndex: number) => void;
  /** Склад и продажа (`src/storage.ts`). */
  onStoreCell: (cellIndex: number) => void;
  onTakeFromStorage: (slot: number) => void;
  onSellCell: (cellIndex: number) => void;
  onBuyStorageSlot: () => void;
  selectedCell: number | null;
  mergePopIndex: number | null;
  /** Краткая подсветка соседних клеток после снятия препятствия */
  cellUnlockedFlashIndices?: number[];
  /** Новые генераторы: pop-анимация клетки при появлении на поле. */
  generatorAppearIndices?: number[];
  /** Клетка, где играет лопание пузыря. */
  bubblePopIndex?: number | null;
  /** Поздравление и эмодзи-перелёт нового генератора в целевую клетку. */
  generatorUnlockFx?: { fxId: number; id: string; emoji: string; name: string; targetIndex: number } | null;
  onDismissGeneratorUnlockFx?: () => void;
  /** Усиленная вспышка (открытие ящика с генератором). */
  cellUnlockHeavyFlash?: boolean;
  cellShakePair: [number, number] | null;
  coinFly: CoinFlyState | null;
  /** Ячейка слияния — частицы в portal */
  mergeBurstCellIndex?: number | null;
  /** Клетка, куда предмет выпал без траты энергии (апгрейд «бесплатный спавн»). */
  freeSpawnFlashIndex?: number | null;
  gridWidth: number;
  gridHeight: number;
  isNoMoves: boolean;
  onNoMovesExitHome: () => void;
  /** Награда за рекламу: +энергия (через AbstractAdService). */
  onWatchAdEnergy: () => void;
  /** Сколько ещё ждать до следующей рекламы за энергию (мс); 0 — доступна. */
  energyAdCooldownMs: number;
  /** Редкие подсказки от Лены (покупка/новая комната). */
  lenaHint: { id: number; text: string } | null;
  /** Обучение ведёт по полю: реплики-панели молчат, чтобы не закрывать нижние ряды. */
  quietHints?: boolean;
}

function GameScreenContent({
  state,
  progState,
  showOrderCoinBonus,
  msUntilNextEnergy,
  xpToNextLevel,
  onGoHome,
  onCellClick,
  onCellPairDrop,
  onCompleteOrder,
  onOpenTutorial,
  onUpgradeGenerator,
  onStoreCell,
  onTakeFromStorage,
  onSellCell,
  onBuyStorageSlot,
  selectedCell,
  mergePopIndex,
  cellUnlockedFlashIndices = [],
  generatorAppearIndices = [],
  bubblePopIndex = null,
  generatorUnlockFx = null,
  onDismissGeneratorUnlockFx,
  cellUnlockHeavyFlash = false,
  cellShakePair,
  coinFly,
  mergeBurstCellIndex = null,
  freeSpawnFlashIndex = null,
  gridWidth,
  gridHeight,
  isNoMoves,
  onNoMovesExitHome,
  onWatchAdEnergy,
  energyAdCooldownMs,
  lenaHint,
  quietHints = false,
}: GameScreenProps) {
  const [selectionInfoOpen, setSelectionInfoOpen] = useState(false);
  const genUpgradeReady = anyGeneratorUpgradeReady(state.grid, progState.level, progState.coins);
  const [storageOpen, setStorageOpen] = useState(false);
  const hasStorage = storageUnlocked(progState.level);
  const storage = storageOf(state);
  const [orderItemInfoId, setOrderItemInfoId] = useState<string | null>(null);
  const [cellSize, setCellSize] = useState(36);
  // Без transform: scale — он ломал координаты для всего, что позиционируется скриптом
  // (рука обучения, летящие монеты). Поле само подбирает клетку под остаток высоты.
  const gameColumnRef = useRef<HTMLDivElement>(null);
  const fieldRegionRef = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const el = gameColumnRef.current;
    const region = fieldRegionRef.current;
    if (!el || !region) return;
    const measure = () => {
      const cs = getComputedStyle(el);
      const padX = parseFloat(cs.paddingLeft) + parseFloat(cs.paddingRight) || 16;
      const innerW = Math.max(0, el.clientWidth - padX);
      // Ландшафт: поле во второй колонке, слева шапка и заказы (GAME_SIDE_MIN_PX).
      // Портрет: поле шире колонки на её отступ (.game-field-area в index.css) — меряем само поле.
      const sideBySide = window.matchMedia(GAME_LANDSCAPE_MQ).matches;
      const big = window.matchMedia(GAME_BIG_MQ).matches;
      const fieldW = sideBySide ? innerW - (big ? GAME_BIG_SIDE_MIN_PX : GAME_SIDE_MIN_PX) : region.clientWidth;
      setCellSize(computeGridCellSize(fieldW, region.clientHeight, gridWidth, gridHeight, big ? GAME_BIG_CELL_MAX_PX : GRID_CELL_MAX_PX));
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    ro.observe(region);
    return () => ro.disconnect();
  }, [gridWidth, gridHeight]);

  // Если поле прокручивается, открытая середина должна быть на виду с первого кадра.
  useLayoutEffect(() => {
    const region = fieldRegionRef.current;
    if (!region) return;
    region.scrollTop = Math.max(0, (region.scrollHeight - region.clientHeight) / 2);
    region.scrollLeft = Math.max(0, (region.scrollWidth - region.clientWidth) / 2);
  }, [cellSize]);

  const { showPanel: showPanelRaw } = useFieldDialog();
  const quietRef = useRef(quietHints);
  quietRef.current = quietHints;
  const showPanel = useCallback(
    (p: Parameters<typeof showPanelRaw>[0]) => {
      if (!quietRef.current) showPanelRaw(p);
    },
    [showPanelRaw]
  );
  const prevLevelForDialogRef = useRef(progState.level);
  const enteredRoomZoneRef = useRef<string | null>(null);
  const noMovesDialogShownRef = useRef(false);

  useEffect(() => {
    if (progState.level > prevLevelForDialogRef.current) {
      prevLevelForDialogRef.current = progState.level;
      const line = getFieldLine("level_up", { level: progState.level });
      if (line) {
        showPanel({
          npc: line.npc,
          emotion: "happy",
          text: line.text,
          duration: 4200,
        });
      }
    }
  }, [progState.level, showPanel]);

  useEffect(() => {
    const z = state.playZone;
    if (enteredRoomZoneRef.current === z) return;
    enteredRoomZoneRef.current = z;
    // Реплика при входе — один раз на зону за всю игру, а не каждый раз.
    let seen: string[] = [];
    try {
      seen = JSON.parse(store.getItem("roomEnterLinesSeen") ?? "[]");
    } catch {
      /* ignore */
    }
    if (seen.includes(z)) return;
    if (quietRef.current) return;
    try {
      store.setItem("roomEnterLinesSeen", JSON.stringify([...seen, z]));
    } catch {
      /* ignore */
    }
    const line = getFieldLine("room_enter", { zone: z });
    if (line) {
      showPanel({
        npc: line.npc,
        emotion: "neutral",
        text: line.text,
        duration: 4500,
      });
    }
  }, [state.playZone, showPanel]);

  // Заказов за игру тысячи: реплика на каждый превращается в шум, поэтому
  // звучит первая и дальше каждая пятая.
  const deliveredCountRef = useRef(0);
  const ORDER_LINE_EVERY = 5;
  useEffect(() => {
    if (coinFly?.source !== "order") return;
    const n = deliveredCountRef.current++;
    if (n % ORDER_LINE_EVERY !== 0) return;
    const line = getFieldLine("order_delivered", { level: progState.level });
    if (line) {
      showPanel({
        npc: line.npc,
        emotion: "happy",
        text: line.text,
        duration: 3400,
      });
    }
  }, [coinFly, showPanel, progState.level]);

  // Паутина: подсказка один раз за игру, когда игрок впервые видит её на поле.
  const cobwebHintShownRef = useRef(false);
  useEffect(() => {
    if (cobwebHintShownRef.current) return;
    if (quietRef.current) return;
    const hasCobweb = state.grid.some(
      (c) => c.cellType === "cobweb" && !isCobwebUnknownPlaceholder(c)
    );
    if (!hasCobweb) return;
    try {
      if (store.getItem("cobwebHintSeen") === "1") {
        cobwebHintShownRef.current = true;
        return;
      }
      store.setItem("cobwebHintSeen", "1");
    } catch {
      /* ignore */
    }
    cobwebHintShownRef.current = true;
    const line = getFieldLine("grey_merge_first");
    if (line) {
      showPanel({
        npc: line.npc,
        emotion: "surprised",
        text: line.text,
        duration: 5200,
      });
    }
  }, [state.grid, showPanel]);

  const lastLenaHintIdRef = useRef<number | null>(null);
  useEffect(() => {
    if (!lenaHint) return;
    if (lastLenaHintIdRef.current === lenaHint.id) return;
    lastLenaHintIdRef.current = lenaHint.id;
    showPanel({
      npc: "lena",
      emotion: "happy",
      text: lenaHint.text,
      duration: 5000,
    });
  }, [lenaHint, showPanel]);

  const generatorChainItems = (() => {
    if (!generatorUnlockFx) return [];
    const def = ROOM_GENERATOR_DEFS[generatorUnlockFx.id];
    const chain = def ? ITEM_CHAINS[def.spawnsChainId] : null;
    if (!chain) return [];
    return chain.items
      .filter((it) => "level" in it)
      .sort((a, b) => ("level" in a && "level" in b ? a.level - b.level : 0));
  })();

  useEffect(() => {
    if (!isNoMoves) {
      noMovesDialogShownRef.current = false;
      return;
    }
    if (noMovesDialogShownRef.current) return;
    noMovesDialogShownRef.current = true;
    const line = getFieldLine("no_moves", { level: progState.level });
    if (line) {
      showPanel({
        npc: line.npc,
        emotion: "worried",
        text: line.text,
        duration: 5200,
      });
    }
  }, [isNoMoves, showPanel, progState.level]);

  /** Актуальная сетка для нативных слушателей window (вне замыкания React). */
  const gridSnapshotRef = useRef(state.grid);
  gridSnapshotRef.current = state.grid;

  const dragRef = useRef<{
    pointerId: number;
    from: number;
    startX: number;
    startY: number;
    moved: boolean;
  } | null>(null);
  const globalDragListenersRef = useRef<{
    move: (ev: PointerEvent) => void;
    up: (ev: PointerEvent) => void;
  } | null>(null);
  const suppressClickRef = useRef(false);
  const pairDropRef = useRef(onCellPairDrop);
  pairDropRef.current = onCellPairDrop;

  const [dragGhost, setDragGhost] = useState<{
    from: number;
    itemId: string | null;
    emoji: string;
    x: number;
    y: number;
  } | null>(null);

  const gridPixelWidth =
    gridWidth * cellSize + (gridWidth > 0 ? (gridWidth - 1) * GRID_GAP_PX : 0);
  const gridPixelHeight =
    gridHeight * cellSize + (gridHeight > 0 ? (gridHeight - 1) * GRID_GAP_PX : 0);
  const emojiFontPx = Math.min(26, Math.max(12, Math.floor(cellSize * 0.52)));

  function clearGlobalDragListeners() {
    const L = globalDragListenersRef.current;
    if (!L) return;
    window.removeEventListener("pointermove", L.move);
    window.removeEventListener("pointerup", L.up);
    window.removeEventListener("pointercancel", L.up);
    globalDragListenersRef.current = null;
  }

  useEffect(() => {
    return () => clearGlobalDragListeners();
  }, []);

  function handleGridCellPointerDown(
    e: React.PointerEvent<HTMLDivElement>,
    index: number,
    cell: GridCell
  ) {
    suppressClickRef.current = false;
    if (e.button !== 0) return;
    if (!cellAllowsGridDragSource(cell)) return;
    const id = cell.item;
    if (!id) return;
    const def = ALL_ITEMS[id];
    if (!def) return;

    clearGlobalDragListeners();

    dragRef.current = {
      pointerId: e.pointerId,
      from: index,
      startX: e.clientX,
      startY: e.clientY,
      moved: false,
    };

    const move = (ev: PointerEvent) => {
      const d = dragRef.current;
      if (!d || ev.pointerId !== d.pointerId) return;
      const dist = Math.hypot(ev.clientX - d.startX, ev.clientY - d.startY);
      if (!d.moved && dist > GRID_DRAG_THRESHOLD_PX) {
        d.moved = true;
        const pid = gridSnapshotRef.current[d.from]?.item;
        const itemDef = pid ? ALL_ITEMS[pid] : undefined;
        setDragGhost({
          from: d.from,
          itemId: pid ?? null,
          emoji: itemDef?.emoji ?? "❓",
          x: ev.clientX,
          y: ev.clientY,
        });
      } else if (d.moved) {
        setDragGhost((g) => (g ? { ...g, x: ev.clientX, y: ev.clientY } : null));
      }
    };

    const up = (ev: PointerEvent) => {
      const d = dragRef.current;
      if (!d || ev.pointerId !== d.pointerId) return;
      clearGlobalDragListeners();
      if (d.moved) {
        suppressClickRef.current = true;
        const el = document.elementFromPoint(ev.clientX, ev.clientY);
        const wrap = el?.closest("[data-grid-cell-index]");
        const raw = wrap?.getAttribute("data-grid-cell-index");
        const toIdx = raw != null ? Number.parseInt(raw, 10) : Number.NaN;
        if (!Number.isNaN(toIdx) && toIdx >= 0 && toIdx !== d.from) {
          pairDropRef.current(d.from, toIdx, ev.shiftKey);
        }
        setDragGhost(null);
        window.setTimeout(() => {
          suppressClickRef.current = false;
        }, 0);
      }
      dragRef.current = null;
    };

    globalDragListenersRef.current = { move, up };
    window.addEventListener("pointermove", move, { passive: true });
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", up);
  }

  return (
    <div
      className="app-desktop-bg-clear flex h-[100dvh] max-h-[100dvh] w-full items-start justify-center overflow-hidden font-sans select-none"
    >
      <div
        ref={gameColumnRef}
        className="game-col relative box-border flex h-full min-h-0 w-full max-w-[min(100%,var(--app-content-max))] flex-col bg-[var(--c-cream)] px-2 pt-2 pb-[max(0.5rem,env(safe-area-inset-bottom))]"
      >
      <div className="game-head relative z-[1] mb-1 w-full flex-shrink-0">
        {showOrderCoinBonus ? (
          <div
            className="order-bonus-toast pointer-events-none absolute bottom-full left-1/2 z-20 mb-1 w-max -translate-x-1/2 rounded-[var(--ds-radius-btn)] border px-3 py-1.5 text-center text-[11px] font-medium"
            style={{
              background: "var(--c-gold)",
              borderColor: "var(--c-golddark)",
              color: "var(--c-browndark)",
            }}
            role="status"
          >
            {t("×2 бонус монет")}
          </div>
        ) : null}
        <GameHeader
          energy={state.energy}
          maxEnergy={state.maxEnergy}
          msUntilNextEnergy={msUntilNextEnergy}
          coins={progState.coins}
          playerLevel={progState.level}
          playerXP={progState.xp}
          nextLevelXP={xpToNextLevel}
          totalOrdersCompleted={progState.totalOrdersCompleted}
          onGoHome={onGoHome}
        />
      </div>

      <div className="game-orders mb-1.5 flex w-full shrink-0 items-start gap-1.5">
        <div className="orders-row min-w-0 flex-1 justify-start px-1.5 py-2">
          {state.orders.map((order) => (
            <OrderCard
              key={order.instanceId}
              orders={state.orders}
              order={order}
              grid={state.grid}
              showCoinFly={coinFly?.source === "order" && coinFly.orderId === order.id}
              coinFlyAmount={coinFly?.source === "order" && coinFly.orderId === order.id ? coinFly.amount : 0}
              onItemInfo={(id) => setOrderItemInfoId(id)}
              onDeliver={(id, inst, rect) => onCompleteOrder(id, inst, rect)}
            />
          ))}
        </div>
        {/* Справка — сбоку от заказов, а не отдельной полосой внизу: та отнимала у поля 50 px. */}
        <div className="flex shrink-0 flex-col gap-1.5 py-2 pr-0.5">
          <button
            type="button"
            onClick={() => setSelectionInfoOpen(true)}
            className="relative flex h-11 w-11 shrink-0 items-center justify-center rounded-[var(--ds-radius-btn)] border transition-transform active:scale-[0.97]"
            style={{ borderColor: "var(--c-peach2)", background: "var(--c-cream)", color: "var(--c-rosedark)" }}
            aria-label={t("Информация о выделенной клетке и генераторах")}
            data-cell-info
            title={t("О выделенном предмете и улучшение генераторов")}
            data-gen-upgrade-ready={genUpgradeReady ? "1" : undefined}
          >
            <CircleAlert className="h-5 w-5" strokeWidth={2.25} />
            {/* Точка: какой-то генератор можно улучшить прямо сейчас. */}
            {genUpgradeReady ? (
              <span
                className="pointer-events-none absolute -right-0.5 -top-0.5 h-2.5 w-2.5 rounded-full border border-[var(--c-cream)]"
                style={{ background: "var(--c-rosedark)" }}
                aria-hidden
              />
            ) : null}
          </button>
          {/* Со склада (кухня) его кнопка встаёт на место справки: третья кнопка в колонке
              удлинила бы полосу заказов на 26 px за счёт поля. Справка переезжает в окно «!». */}
          {hasStorage ? (
            <button
              type="button"
              onClick={() => setStorageOpen(true)}
              className="relative flex h-11 w-11 shrink-0 items-center justify-center rounded-[var(--ds-radius-btn)] border transition-transform active:scale-[0.97]"
              style={{ borderColor: "var(--c-peach2)", background: "var(--c-cream)", color: "var(--c-brown)" }}
              aria-label={t("Склад, занято {length} из {slots}", { length: storage.items.length, slots: storage.slots })}
              data-storage-button
            >
              <Archive className="h-5 w-5" />
              <span
                className="pointer-events-none absolute -bottom-1 left-1/2 -translate-x-1/2 rounded-full border px-1 text-[11px] font-bold leading-[13px]"
                style={{ background: "var(--c-cream)", borderColor: "var(--c-peach2)", color: "var(--c-browndark)" }}
                aria-hidden
              >
                {storage.items.length}/{storage.slots}
              </span>
            </button>
          ) : (
            <button
              type="button"
              onClick={onOpenTutorial}
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[var(--ds-radius-btn)] border transition-transform active:scale-[0.97]"
              style={{ borderColor: "var(--c-peach2)", background: "var(--c-cream)", color: "var(--c-muted)" }}
              aria-label={t("Справка по игре")}
            >
              <HelpCircle className="h-5 w-5" />
            </button>
          )}
        </div>
      </div>

      <FacadeScene restoration={cafeRestoration(progState.purchasedUpgrades)} />

      <OrderItemInfoModal
        open={orderItemInfoId != null}
        itemId={orderItemInfoId}
        onClose={() => setOrderItemInfoId(null)}
      />
      {generatorUnlockFx ? (
        <div className="scroll-touch-y fixed inset-0 z-[9998] flex items-start justify-center overflow-y-auto overscroll-contain bg-black/45 p-4">
          <div className="my-auto w-full max-w-[420px] rounded-2xl border border-[var(--c-peach2)] bg-[var(--c-cream)] p-4 shadow-2xl">
            <div className="mb-2 flex justify-center"><ItemIcon itemId={generatorUnlockFx.id} size={56} /></div>
            <h3 className="mb-1 text-center text-[16px] font-bold" style={{ color: "var(--c-browndark)" }}>
              {t("Поздравляю! Новый генератор")}
            </h3>
            <p className="mb-3 text-center text-[13px] font-semibold" style={{ color: "var(--c-brown)" }}>
              {generatorUnlockFx.name}
            </p>
            <div className="mb-4 rounded-xl border border-[var(--c-peach2)] bg-white/70 px-2 py-2">
              <p className="mb-2 text-center text-[11px] font-medium" style={{ color: "var(--c-muted)" }}>
                {t("Цепочка предметов генератора")}
              </p>
              <div className="flex flex-wrap items-center justify-center gap-1.5">
                {generatorChainItems.map((it) => (
                  <div
                    key={it.id}
                    className="flex min-w-[48px] flex-col items-center rounded-lg border border-[var(--c-peach2)] bg-[var(--c-cream)] px-1.5 py-1"
                  >
                    <ItemIcon itemId={it.id} size={24} />
                    <span className="mt-0.5 text-[11px] font-medium" style={{ color: "var(--c-brown)" }}>
                      {t("Ур.")} {it.level}
                    </span>
                  </div>
                ))}
              </div>
            </div>
            <button
              type="button"
              className="ds-btn-primary w-full"
              onClick={() => onDismissGeneratorUnlockFx?.()}
            >
              {t("Продолжить")}
            </button>
          </div>
        </div>
      ) : null}

      {/*
        Поле берёт остаток высоты; не влезает с клеткой под палец — прокрутка внутри рамки.
        Внешняя обёртка не прокручивается и служит границей для оверлея «нет ходов»:
        привязанный к корню экрана, он заходил на шапку на 2500–4400 px² в окнах
        568×260, 712×292 и 767×330 — то есть накрывал полосу уровня, счёт заказов,
        монеты и энергию.
      */}
      <div className="game-field-area relative flex min-h-0 w-full flex-1 flex-col">
      <div ref={fieldRegionRef} className="game-field scroll-touch-y flex min-h-0 w-full flex-1 overflow-auto pb-1">
        <div className="m-auto flex shrink-0 items-center justify-center">
        <div
          className="relative shrink-0 rounded-[12px] border p-0.5"
          style={{ borderColor: "var(--c-peach2)", background: "var(--c-peach)" }}
        >
          <div
            className={`grid shrink-0${dragGhost ? " touch-none" : ""}`}
            style={{
              width: gridPixelWidth,
              height: gridPixelHeight,
              gap: GRID_GAP_PX,
              gridTemplateColumns: `repeat(${gridWidth}, ${cellSize}px)`,
              gridTemplateRows: `repeat(${gridHeight}, ${cellSize}px)`,
            }}
          >
            {state.grid.map((cell, index) => {
              const itemId = cell.item;
              const item = itemId ? ALL_ITEMS[itemId] : null;
              const isBox = cell.cellType === "box" || cell.cellType === "hint_box";
              const isHintBox = cell.cellType === "hint_box";
              const isCobweb = cell.cellType === "cobweb";
              const isBlocked = isBlockedCellType(cell.cellType);
              const isSelected = selectedCell === index;
              const isShaking =
                cellShakePair &&
                (cellShakePair[0] === index || cellShakePair[1] === index);
              const isDragSource = dragGhost?.from === index;
              const isUnlockFlash = cellUnlockedFlashIndices.includes(index);
              const isGeneratorAppear = generatorAppearIndices.includes(index);
              const showFreeSpawnBadge = freeSpawnFlashIndex === index;
              const unlockFlashStrong = cellUnlockHeavyFlash && isUnlockFlash;
              const isGeneratorChest = isBox && cell.boxIsGenerator;
              const canDragFrom = cellAllowsGridDragSource(cell);
              const isGen = Boolean(item && itemIsGenerator(item));
              const genLevel = isGen ? generatorLevelOf(cell) : 0;
              const genBlocked = isGen && state.energy <= 0;
              const isBubbled = Boolean(cell.bubbled);
              const resPickupDef = item && itemIsResourcePickup(item) ? item : null;
              const isResPickup = resPickupDef != null;
              const resIsCoins = resPickupDef != null && resPickupDef.grantsCoins > 0;
              const showOrderReadyOnGrid =
                Boolean(itemId && item) &&
                gridCellSuppliesItemForOrder(cell, itemId) &&
                !isGen &&
                !isResPickup &&
                itemCellShowsOrderReadyCheck(state.orders, state.grid, itemId);
              const cellClasses = [
                "game-grid-cell relative flex h-full w-full min-h-0 min-w-0 items-center justify-center overflow-hidden transition-colors duration-200",
                isBlocked
                  ? "cell-lock cursor-default"
                  : isBox
                    ? isHintBox
                      ? "cell-hint-box cursor-default"
                      : "cell-box cursor-default"
                    : isCobweb
                      ? "cell-cobweb cursor-default"
                      : `${isGen && genBlocked ? "cursor-not-allowed" : "cursor-pointer"} ${isSelected ? "cell-selected" : isGen ? (genBlocked ? "cell-is-generator cell-generator-depleted" : "cell-is-generator") : isResPickup ? (resIsCoins ? "cell-resource-coins" : "cell-resource-energy") : "ds-cell-open"}`,
                mergePopIndex === index ? "cell-merge-pop" : "",
                isUnlockFlash ? (unlockFlashStrong ? "cell-unlocked cell-unlocked-strong" : "cell-unlocked") : "",
                isGeneratorChest ? "cell-generator-chest" : "",
                isGeneratorAppear ? "cell-generator-appear" : "",
                isBubbled ? "cell-bubbled" : "",
                bubblePopIndex === index ? "cell-bubble-pop" : "",
                isShaking ? "cell-shake" : "",
                isDragSource ? "opacity-45" : "",
                canDragFrom ? "touch-none select-none" : "",
              ]
                .filter(Boolean)
                .join(" ");
              return (
                <div
                  key={index}
                  role="button"
                  data-grid-cell-index={index}
                  title={
                    isCobweb
                      ? isCobwebUnknownPlaceholder(cell)
                        ? t("Скрыто, пока нет генератора этой комнаты на поле")
                        : t("Под паутиной — сольите такой же предмет, чтобы снять")
                      : undefined
                  }
                  tabIndex={isBlocked || isCobweb ? -1 : 0}
                  onPointerDown={(e) => handleGridCellPointerDown(e, index, cell)}
                  onClick={(e) => {
                    if (suppressClickRef.current) {
                      e.preventDefault();
                      e.stopPropagation();
                      return;
                    }
                    onCellClick(index, e.shiftKey);
                  }}
                  onKeyDown={(e) => {
                    if (isBlocked || isCobweb) return;
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      onCellClick(index, e.shiftKey);
                    }
                  }}
                  className={cellClasses}
                >
                  {isBox ? (
                    <>
                      <div className={`pointer-events-none absolute inset-0 z-[1] rounded-[5px] ${isHintBox ? "cell-hint-box" : "cell-box"}`} aria-hidden />
                      {isGeneratorChest ? (
                        <span
                          className="pointer-events-none absolute left-0.5 top-0.5 z-[3] text-[11px] leading-none drop-shadow-sm"
                          title={t("Сундук с новым генератором")}
                          aria-hidden
                        >
                          <Sparkles className="h-3 w-3" style={{ color: "var(--c-golddark)" }} />
                        </span>
                      ) : null}
                    </>
                  ) : null}
                  {showFreeSpawnBadge ? (
                    <span
                      className="pointer-events-none absolute -top-1 left-1/2 z-[6] -translate-x-1/2 whitespace-nowrap rounded-full border border-[var(--c-peach2)] bg-[var(--c-cream)] px-1 text-[11px] font-bold"
                      style={{ color: "var(--c-greendark)" }}
                      aria-hidden
                    >
                      {t("бесплатно")}
                    </span>
                  ) : null}
                  {/*
                    Уровень генератора — числом в верхнем левом углу, только со второго
                    уровня: картинка та же, а угол квадратной клетки круглая картинка
                    не занимает. Покрытие меряет qa:defects.
                  */}
                  {isGen && genLevel > 1 ? (
                    <span
                      data-gen-level={genLevel}
                      className="gen-level-badge pointer-events-none absolute left-0 top-0 z-10 rounded-br-[4px] rounded-tl-[4px] px-[2px] text-[11px] font-black leading-[11px]"
                      style={{ background: "var(--c-golddark)", color: "var(--c-cream)" }}
                      aria-label={t("Уровень генератора {genLevel}", { genLevel })}
                    >
                      {genLevel}
                    </span>
                  ) : null}
                  {/* Пузырь поверх предмета: видно, что внутри, но взять нельзя. */}
                  {isBubbled ? (
                    <span
                      className="cell-bubble pointer-events-none absolute inset-0 z-[7] rounded-[5px]"
                      title={t("Лопни пузырь")}
                      aria-hidden
                    />
                  ) : null}
                  {isCobweb ? (
                    <img
                      src={`${import.meta.env.BASE_URL}field/cobweb.webp`}
                      alt=""
                      draggable={false}
                      className="pointer-events-none absolute inset-0 z-[6] h-full w-full object-contain p-0.5 opacity-90"
                      aria-hidden
                    />
                  ) : null}
                  {coinFly?.source === "clean" && coinFly.cellIndex === index ? (
                    <span
                      className="coin-fly pointer-events-none absolute bottom-full left-1/2 z-20 mb-0.5 -translate-x-1/2 whitespace-nowrap"
                      aria-hidden
                    >
                      <span className="inline-flex items-center gap-1">
                        +{coinFly.amount}
                        <Coins className="h-3 w-3 shrink-0" style={{ color: "var(--c-golddark)" }} aria-hidden />
                      </span>
                    </span>
                  ) : null}
                  <div className="relative z-[5] flex items-center justify-center overflow-hidden">
                    <AnimatePresence mode="popLayout">
                      {item && itemId && (
                        <motion.span
                          key={`${index}-${cell.cellType}-${itemId}`}
                          initial={{ scale: 0, opacity: 0 }}
                          animate={{ scale: 1, opacity: 1 }}
                          exit={{ scale: 0, opacity: 0 }}
                          transition={{ duration: 0.2 }}
                          className="pointer-events-none inline-flex select-none items-center justify-center leading-none"
                        >
                          <ItemIcon itemId={itemId} size={Math.round(emojiFontPx * 1.25)} />
                        </motion.span>
                      )}
                    </AnimatePresence>
                  </div>
                  {item && itemIsResourcePickup(item) ? (
                    <div
                      className="absolute bottom-0.5 right-0.5 z-10 rounded border px-0.5 text-[11px] font-medium tabular-nums text-white"
                      style={{
                        borderColor: "var(--c-peach2)",
                        background: item.grantsCoins > 0 ? "var(--c-golddark)" : "var(--c-bluedark)",
                      }}
                      title={t("Нажми, чтобы забрать")}
                    >
                      {item.grantsCoins > 0 ? `+${item.grantsCoins}` : `+${item.grantsEnergy}`}
                    </div>
                  ) : null}
                  {showOrderReadyOnGrid ? (
                    <span
                      className="pointer-events-none absolute bottom-0.5 left-0.5 z-[11] flex h-3.5 w-3.5 items-center justify-center rounded-full border-[1.5px] border-white text-[11px] font-black text-white"
                      style={{ background: "#4CAF50" }}
                      aria-hidden
                      title={t("По заказам на поле хватает таких предметов")}
                    >
                      ✓
                    </span>
                  ) : null}

                </div>
              );
            })}
          </div>
        </div>
      </div>
      </div>

      {isNoMoves ? (
        <div
          className="pointer-events-none absolute inset-0 z-40 flex items-end justify-center px-4 pb-3"
          aria-live="polite"
        >
          {/*
            Карточка внизу, а не по центру: в низком ландшафте центрированная карточка
            ложилась на шапку и, будучи `pointer-events-auto`, забирала её нажатия.
          */}
          <div
            role="dialog"
            aria-modal="false"
            aria-labelledby="no-moves-title"
            className="ds-card scroll-touch-y pointer-events-auto max-h-full w-full max-w-[280px] overflow-y-auto p-4 text-center"
          >
            <h2 id="no-moves-title" className="mb-2 text-[15px] font-medium" style={{ color: "var(--c-browndark)" }}>
              {t("Нет доступных ходов")}
            </h2>
            <p className="mb-4 text-[11px] font-medium leading-snug" style={{ color: "var(--c-brown)" }}>
              {t("Сливайте одинаковые предметы, выполняйте заказы и используйте генератор (нужна энергия и свободная клетка).")}
            </p>
            <div className="flex flex-col gap-2">
              {state.energy === 0 && adsAvailable() ? (
                <button
                  type="button"
                  onClick={onWatchAdEnergy}
                  disabled={energyAdCooldownMs > 0}
                  className={`w-full ${energyAdCooldownMs > 0 ? "ds-btn-secondary opacity-70" : "ds-btn-primary"}`}
                >
                  {energyAdCooldownMs > 0
                    ? t("Реклама через {p0}", { p0: formatCooldown(energyAdCooldownMs) })
                    : t("Смотреть рекламу → +{ENERGY_AD_REWARD} энергии", { ENERGY_AD_REWARD })}
                </button>
              ) : null}
              <button type="button" onClick={onNoMovesExitHome} className="ds-btn-secondary w-full">
                {t("Выйти домой")}
              </button>
            </div>
          </div>
        </div>
      ) : null}
      {/*
        Нет энергии — плашка в потоке под полем, а не слой поверх него. Слияния энергии
        не стоят, а подобранная молния её возвращает: прежний `absolute inset-0` без
        `pointer-events-none` отнимал оба хода, и в самостоятельной сборке без рекламы
        игроку оставалось только ждать два часа. Абсолютная плашка с кнопкой тоже не
        годится — кнопка накрывает нижний ряд клеток. Когда ходов нет вовсе, всё
        говорит карточка «Нет доступных ходов», и плашка молчит.
      */}
      {state.energy === 0 && !isNoMoves ? (
        <div
          className="mt-1 flex w-full shrink-0 flex-col items-center gap-1 rounded-[10px] px-2 py-1.5 text-center"
          style={{ background: "rgba(92, 61, 34, 0.9)" }}
          role="status"
        >
          <span className="text-[11px] font-medium leading-snug text-white">
            {t("Энергия закончилась. Слияния и подбор энергии на поле работают")}
          </span>
          {adsAvailable() ? (
            <button
              type="button"
              onClick={onWatchAdEnergy}
              disabled={energyAdCooldownMs > 0}
              className={`max-w-[260px] ${energyAdCooldownMs > 0 ? "ds-btn-secondary opacity-70" : "ds-btn-primary"}`}
            >
              {energyAdCooldownMs > 0
                ? t("Реклама через {p0}", { p0: formatCooldown(energyAdCooldownMs) })
                : t("Смотреть рекламу → +{ENERGY_AD_REWARD} энергии", { ENERGY_AD_REWARD })}
            </button>
          ) : null}
          <span className="text-[11px] font-medium leading-snug text-white/90">
            {adsAvailable() ? t("Или подождите") : t("Подождите")}{t(": +1 энергии каждые")}{" "}
            {Math.round(ENERGY_REGEN_INTERVAL_MS / 60000)} {t("мин")}
          </span>
        </div>
      ) : null}
      </div>

      <GameSelectionInfoModal
        open={selectionInfoOpen}
        onClose={() => setSelectionInfoOpen(false)}
        selectedCell={selectedCell}
        grid={state.grid}
        progState={progState}
        energy={state.energy}
        maxEnergy={state.maxEnergy}
        onUpgradeGenerator={onUpgradeGenerator}
        onStoreCell={(i) => { onStoreCell(i); setSelectionInfoOpen(false); }}
        onSellCell={(i) => { onSellCell(i); setSelectionInfoOpen(false); }}
        onOpenTutorial={hasStorage ? () => { setSelectionInfoOpen(false); onOpenTutorial(); } : undefined}
        storageFull={storage.items.length >= storage.slots}
      />
      <StorageModal
        open={storageOpen}
        onClose={() => setStorageOpen(false)}
        items={storage.items}
        slots={storage.slots}
        grid={state.grid}
        gridWidth={gridWidth}
        selectedCell={selectedCell}
        playerLevel={progState.level}
        coins={progState.coins}
        onStore={onStoreCell}
        onTake={onTakeFromStorage}
        onBuySlot={onBuyStorageSlot}
      />

      <MergeBurstParticles cellIndex={mergeBurstCellIndex} />
      </div>
      {dragGhost != null &&
        createPortal(
          <div
            aria-hidden
            className="pointer-events-none fixed z-[80] text-xl sm:text-2xl"
            style={{
              left: dragGhost.x,
              top: dragGhost.y,
              transform: "translate(-50%, -50%)",
            }}
          >
            {dragGhost.itemId ? <ItemIcon itemId={dragGhost.itemId} size={40} /> : null}
          </div>,
          document.body
        )}
    </div>
  );
}

export default function GameScreen(props: GameScreenProps) {
  return (
    <FieldDialogProvider>
      <GameScreenContent {...props} />
    </FieldDialogProvider>
  );
}
