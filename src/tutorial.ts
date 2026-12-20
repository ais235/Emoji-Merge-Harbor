/**
 * Обучение действием: ни одного шага с кнопкой «Далее».
 *
 * Каждый шаг двигается только тем, что игрок сделал на поле, а рука-указатель
 * (`TutorialHand`) показывает, куда нажать или что куда перетащить. Подпись к руке —
 * подсказка, а не инструкция: если её не читать, рука всё равно доведёт до конца.
 *
 * Шаги: выдать два предмета → слить их → сдать заказ → (свободная игра, пока не хватит
 * монет на первую мебель) → дом → комната → купить. Потом обучение больше не появляется.
 */

import { store } from "./utils/storage";
import {
  ALL_ITEMS,
  itemIsMergeable,
  type GridCell,
  type ProgressionState,
} from "./types";

import { t } from "./i18n";
export type TutorialStep = "spawn" | "merge" | "deliver" | "free" | "decorate" | "done";

const TUTORIAL_KEY = "tutorialStep";
const STEPS: TutorialStep[] = ["spawn", "merge", "deliver", "free", "decorate", "done"];

export function loadTutorialStep(hasExistingSave: boolean): TutorialStep {
  try {
    const raw = store.getItem(TUTORIAL_KEY);
    if (raw && (STEPS as string[]).includes(raw)) return raw as TutorialStep;
  } catch {
    /* ignore */
  }
  // Сохранения до появления обучения: игрок уже умеет играть.
  return hasExistingSave ? "done" : "spawn";
}

export function saveTutorialStep(step: TutorialStep): void {
  try {
    store.setItem(TUTORIAL_KEY, step);
  } catch {
    /* ignore */
  }
}

/** Шаги, на которых обучение ведёт игрока по полю: на них прочие подсказки молчат. */
export function tutorialOnField(step: TutorialStep): boolean {
  return step === "spawn" || step === "merge" || step === "deliver";
}

export interface TutorialFacts {
  grid: GridCell[];
  prog: ProgressionState;
  ordersCompleted: number;
  /** Цена самой дешёвой мебели, доступной сейчас; null — покупать нечего. */
  cheapestFurnitureCost: number | null;
}

/**
 * Следующий шаг по фактам игры. Шаги можно перескакивать: если игрок сам дошёл
 * дальше (слил, не дожидаясь руки), обучение не заставляет повторять.
 */
export function advanceTutorial(step: TutorialStep, f: TutorialFacts): TutorialStep {
  let s = step;
  for (let guard = 0; guard < STEPS.length; guard++) {
    const next = nextStep(s, f);
    if (next === s) break;
    s = next;
  }
  return s;
}

function nextStep(step: TutorialStep, f: TutorialFacts): TutorialStep {
  switch (step) {
    case "spawn":
      if (f.ordersCompleted > 0 || f.prog.maxSeenItemLevel >= 2) return "merge";
      return findMergePair(f.grid) ? "merge" : "spawn";
    case "merge":
      return f.ordersCompleted > 0 || f.prog.maxSeenItemLevel >= 2 ? "deliver" : "merge";
    case "deliver":
      // Рука ведёт, пока не хватит монет на первую мебель: первые заказы подведены так,
      // что хватает после второго. Покупать нечего — обучение закончено.
      if (f.ordersCompleted === 0) return "deliver";
      if (f.cheapestFurnitureCost == null) return "done";
      return f.prog.coins >= f.cheapestFurnitureCost ? "decorate" : "deliver";
    case "free":
      if (f.prog.purchasedUpgrades.length > 0) return "done";
      return f.cheapestFurnitureCost != null && f.prog.coins >= f.cheapestFurnitureCost ? "decorate" : "free";
    case "decorate":
      return f.prog.purchasedUpgrades.length > 0 ? "done" : "decorate";
    default:
      return step;
  }
}

/** Пара одинаковых предметов на открытых клетках; младшие уровни первыми. */
export function findMergePair(grid: GridCell[]): [number, number] | null {
  const byId = new Map<string, number[]>();
  for (let i = 0; i < grid.length; i++) {
    const c = grid[i]!;
    // Предмет в пузыре нельзя слить, пока пузырь не лопнут: рука, показывающая такую пару,
    // ведёт в никуда — бот обучения (и игрок) тянул пузырь на пузырь до конца двух минут.
    if (c.cellType !== "item" || !c.item || c.bubbled) continue;
    const def = ALL_ITEMS[c.item];
    if (!def || !itemIsMergeable(def)) continue;
    const list = byId.get(c.item) ?? [];
    list.push(i);
    byId.set(c.item, list);
  }
  let best: [number, number] | null = null;
  let bestLevel = Infinity;
  for (const [id, list] of byId) {
    if (list.length < 2) continue;
    const def = ALL_ITEMS[id];
    const lv = def && itemIsMergeable(def) ? def.level : 99;
    if (lv < bestLevel) {
      bestLevel = lv;
      best = [list[0]!, list[1]!];
    }
  }
  return best;
}

export function findGeneratorCell(grid: GridCell[]): number | null {
  const i = grid.findIndex((c) => c.cellType === "generator");
  return i >= 0 ? i : null;
}

export type TutorialTargetBase =
  | { mode: "tap"; selector: string; caption: string }
  | { mode: "drag"; from: string; to: string; caption: string };

/** `fallback` — куда показывать, если основной цели сейчас нет на экране. */
export type TutorialTarget = TutorialTargetBase & { fallback?: TutorialTargetBase | null };

export type TutorialScreen = "menu" | "hub" | "room" | "game" | "daily" | "collection";

const cellSel = (i: number) => `[data-grid-cell-index="${i}"]`;

/** Куда показывает рука на этом экране. Подписи — до 8–9 слов. */
export function tutorialTarget(
  step: TutorialStep,
  screen: TutorialScreen,
  grid: GridCell[]
): TutorialTarget | null {
  if (step === "done" || step === "free") return null;

  if (step === "decorate") {
    if (screen === "game") return { mode: "tap", selector: '[data-tut="home"]', caption: t("Монет хватает — обставим кафе!") };
    if (screen === "hub") return { mode: "tap", selector: '[data-tut="room-hall"]', caption: t("Заглянем в зал") };
    if (screen === "room") return { mode: "tap", selector: '[data-tut="buy"]', caption: t("Купи — и зал оживёт") };
    return null;
  }

  // Шаги на поле: с других экранов зовём обратно к игре.
  if (screen === "hub") return { mode: "tap", selector: '[data-tut="play"]', caption: t("Гости ждут!") };
  if (screen !== "game") return null;

  const g = findGeneratorCell(grid);
  const spawn: TutorialTargetBase | null =
    g == null ? null : { mode: "tap", selector: cellSel(g), caption: t("Нажми — появится чайник") };
  const pair = findMergePair(grid);
  const merge: TutorialTargetBase | null = pair
    ? { mode: "drag", from: cellSel(pair[0]), to: cellSel(pair[1]), caption: t("Соедини два одинаковых") }
    : null;

  if (step === "spawn") return spawn;
  if (step === "merge") return merge ?? spawn;
  // deliver: есть кнопка «Отдать» — к ней; нет — собирать дальше.
  return { mode: "tap", selector: '[data-tut="deliver"]', caption: t("Отдай гостю заказ"), fallback: merge ?? spawn };
}
