/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { Coins, HelpCircle, X, Zap } from "lucide-react";
import {
  ALL_ITEMS,
  ITEM_CHAINS,
  GENERATOR_RESOURCE_DROP_CHANCE,
  itemIsGenerator,
  itemIsResourcePickup,
  type GeneratorItemDefinition,
  type GridCell,
  type ItemDefinition,
  type ProgressionState,
} from "../types";
import { ItemIcon } from "./ItemIcon";
import { checkGeneratorUpgrade, generatorChainLength, generatorLevelOf, generatorLevelStats } from "../generators";
import { useState } from "react";
import { cellIsStorable, sellPrice, storageUnlocked } from "../storage";

import { useBack } from "../utils/backButton";
import { t } from "../i18n";
/**
 * «На склад» и «Продать» для выделенного предмета. Продажа предмета 4-й ступени и выше —
 * в два нажатия: он стоит заметных трудов, а кнопка рядом с соседней.
 */
function ItemActions({
  cell,
  index,
  storageFull,
  onStore,
  onSell,
}: {
  cell: GridCell;
  index: number;
  storageFull: boolean;
  onStore: (index: number) => void;
  onSell: (index: number) => void;
}) {
  const [confirm, setConfirm] = useState(false);
  if (!cellIsStorable(cell) || !cell.item) return null;
  const price = sellPrice(cell.item);
  const lvl = ALL_ITEMS[cell.item] && "level" in ALL_ITEMS[cell.item]! ? (ALL_ITEMS[cell.item] as { level: number }).level : 1;
  const needConfirm = lvl >= 4 && !confirm;
  return (
    <div className="grid grid-cols-2 gap-2">
      <button
        type="button"
        data-item-store={index}
        disabled={storageFull}
        onClick={() => onStore(index)}
        className="flex min-h-11 items-center justify-center rounded-[var(--ds-radius-btn)] border px-2 text-[14px] font-bold disabled:opacity-60"
        style={{ background: "var(--c-cream)", borderColor: "var(--c-peach2)", color: "var(--c-browndark)" }}
      >
        {storageFull ? t("Склад полон") : t("На склад")}
      </button>
      <button
        type="button"
        data-item-sell={index}
        onClick={() => (needConfirm ? setConfirm(true) : onSell(index))}
        className="flex min-h-11 items-center justify-center whitespace-nowrap rounded-[var(--ds-radius-btn)] border px-2 text-center text-[14px] font-bold leading-tight"
        style={
          confirm
            ? { background: "var(--c-rosedark)", borderColor: "var(--c-rosedark)", color: "var(--c-cream)" }
            : { background: "var(--c-cream)", borderColor: "var(--c-peach2)", color: "var(--c-browndark)" }
        }
      >
        {confirm ? t("Точно? +") : t("Продать +")}
        {price}
        <Coins className="ml-0.5 h-4 w-4 shrink-0" style={{ color: "var(--c-golddark)" }} aria-label={t("монет")} />
      </button>
    </div>
  );
}

function rarityClass(rarity: string): string {
  if (rarity === "rare") return "border-[var(--c-bluedark)]";
  if (rarity === "epic") return "border-[var(--c-rosedark)]";
  return "border-[var(--c-peach2)]";
}

function generatorsSpawningChain(chainId: string): GeneratorItemDefinition[] {
  return Object.values(ALL_ITEMS).filter(
    (d): d is GeneratorItemDefinition => itemIsGenerator(d) && d.spawnsChainId === chainId
  );
}

function tierRangeText(level: number): string {
  const s = generatorLevelStats(level);
  const top = s.baseTier + 1;
  return s.upChance >= 0.5
    ? t("ступени {baseTier}–{top} поровну", { baseTier: s.baseTier, top })
    : t("ступень {baseTier}, изредка {top}", { baseTier: s.baseTier, top });
}

/**
 * Строка генератора: уровень, что выдаёт, и кнопка улучшения. Кнопка не прячется,
 * когда улучшать нельзя: подпись говорит, чего не хватает — монет или уровня игрока.
 */
function GeneratorUpgradeRow({
  cell,
  index,
  progState,
  onUpgrade,
}: {
  cell: GridCell;
  index: number;
  progState: ProgressionState;
  onUpgrade: (index: number) => void;
}) {
  const def = cell.item ? ALL_ITEMS[cell.item] : null;
  if (!def || !itemIsGenerator(def)) return null;
  const level = generatorLevelOf(cell);
  const check = checkGeneratorUpgrade(level, generatorChainLength(cell), progState.level, progState.coins);
  const label =
    check.ok === true
      ? t("Улучшить · {cost} монет", { cost: check.cost })
      : check.reason === "max"
        ? t("Наивысший уровень")
        : check.reason === "player_level"
          ? t("Улучшение с уровня {needPlayerLevel}", { needPlayerLevel: check.needPlayerLevel })
          : t("Улучшить · {cost} монет (не хватает)", { cost: check.cost });
  return (
    <li
      data-gen-row={index}
      className="rounded-lg border border-[var(--c-peach2)] bg-[var(--c-peach)] p-2 text-xs text-[var(--c-browndark)]"
    >
      <div className="flex items-center gap-2">
        <ItemIcon itemId={def.id} size={36} />
        <div className="min-w-0 flex-1">
          <p className="font-black">
            {def.name} {t("· ур.")} {level}
          </p>
          <p className="text-[12px] text-[var(--c-brown)]">
            {t("Выдаёт:")} {tierRangeText(level)}
          </p>
        </div>
      </div>
      <button
        type="button"
        data-gen-upgrade={index}
        disabled={check.ok !== true}
        onClick={() => onUpgrade(index)}
        className="mt-2 flex min-h-11 w-full items-center justify-center rounded-[var(--ds-radius-btn)] border px-2 text-[14px] font-bold transition-transform active:scale-[0.98] disabled:opacity-60"
        style={
          check.ok === true
            ? { background: "var(--c-golddark)", borderColor: "var(--c-golddark)", color: "var(--c-cream)" }
            : { background: "var(--c-cream)", borderColor: "var(--c-peach2)", color: "var(--c-brown)" }
        }
      >
        {label}
      </button>
    </li>
  );
}

export interface GameSelectionInfoModalProps {
  open: boolean;
  onClose: () => void;
  selectedCell: number | null;
  grid: GridCell[];
  progState: ProgressionState;
  energy: number;
  maxEnergy: number;
  onUpgradeGenerator: (cellIndex: number) => void;
  onStoreCell?: (cellIndex: number) => void;
  onSellCell?: (cellIndex: number) => void;
  /** Есть, когда кнопку справки сбоку занял склад: тогда справка открывается отсюда. */
  onOpenTutorial?: () => void;
  storageFull?: boolean;
}

export default function GameSelectionInfoModal({
  open,
  onClose,
  selectedCell,
  grid,
  progState,
  energy,
  maxEnergy,
  onUpgradeGenerator,
  onStoreCell,
  onSellCell,
  onOpenTutorial,
  storageFull = false,
}: GameSelectionInfoModalProps) {
  useBack(open, onClose);
  if (!open) return null;

  const cell = selectedCell != null ? grid[selectedCell] : null;
  const itemId = cell?.item ?? null;
  const def = itemId ? ALL_ITEMS[itemId] : null;

  const generatorCells = grid.map((c, i) => ({ c, i })).filter(({ c }) => c.cellType === "generator");
  let title = t("Подсказка по выделению");
  let body: React.ReactNode = null;

  if (selectedCell == null || !def) {
    // Генераторы — первыми: сюда ведёт точка «можно улучшить» на кнопке.
    if (generatorCells.length > 0) title = t("Генераторы и подсказки");
    body = (
      <div className="space-y-2 text-xs leading-relaxed text-[var(--c-brown)]">
        {generatorCells.length > 0 ? (
          <>
            <p className="text-sm font-black text-[var(--c-browndark)]">{t("Генераторы на поле")}</p>
            <ul className="space-y-2">
              {generatorCells.map(({ c, i }) => (
                <GeneratorUpgradeRow key={i} cell={c} index={i} progState={progState} onUpgrade={onUpgradeGenerator} />
              ))}
            </ul>
          </>
        ) : null}
        {generatorCells.length > 0 ? <p className="pt-1 text-sm font-black text-[var(--c-browndark)]">{t("Как играть")}</p> : null}
        <p>
          {t("Выбери клетку с предметом или генератором — появится рамка.")} <strong>{t("Слияние и обмен")}</strong> {t("— перетаскиванием одной клетки на другую.")}
        </p>
        <p className="text-[11px] text-[var(--c-brown)]">
          <strong>{t("Ящики")}</strong> {t("открываются после слияний рядом: внутри предмет под паутиной — перетащи на него такой же предмет, чтобы снять паутину и сдать в заказ.")}
        </p>
        <p className="text-[11px] text-[var(--c-brown)]">
          {t("Генератор: нажми — появится предмет (−1")} <Zap className="inline h-[1em] w-[1em] align-[-0.15em]" style={{ color: "var(--c-bluedark)" }} aria-label={t("энергия")} /> {t("к общей энергии). Улучшенный выдаёт ступени повыше.")}
        </p>
        {storageUnlocked(progState.level) ? (
          <p className="text-[11px] text-[var(--c-brown)]">
            <strong>{t("Склад и продажа:")}</strong> {t("выдели предмет — здесь появятся «На склад» и «Продать». Склад открывается кнопкой рядом с заказами.")}
          </p>
        ) : null}
        {onOpenTutorial ? (
          <button
            type="button"
            onClick={onOpenTutorial}
            className="flex min-h-11 w-full items-center justify-center gap-2 rounded-[var(--ds-radius-btn)] border px-2 text-[14px] font-bold"
            style={{ background: "var(--c-cream)", borderColor: "var(--c-peach2)", color: "var(--c-brown)" }}
            aria-label={t("Справка по игре")}
          >
            <HelpCircle className="h-5 w-5" aria-hidden />
            {t("Справка по игре")}
          </button>
        ) : null}
      </div>
    );
  } else if (itemIsResourcePickup(def)) {
    title = t("Награда");
    body = (
      <p className="text-xs leading-relaxed text-[var(--c-brown)]">
        {t("Это разовая награда: кликни, чтобы забрать")} {def.grantsCoins > 0 ? t("монеты") : t("энергию")} {t("и убрать предмет с клетки.")}
      </p>
    );
  } else if (itemIsGenerator(def)) {
    const chain = ITEM_CHAINS[def.spawnsChainId];
    const lvl1 = chain?.items.find(
      (it): it is ItemDefinition => !itemIsGenerator(it) && !itemIsResourcePickup(it)
    );
    const resPct = Math.round(GENERATOR_RESOURCE_DROP_CHANCE * 100);

    title = t("Генератор");
    body = (
      <div className="space-y-3 text-xs text-[var(--c-browndark)]">
        <div className="flex items-center gap-2">
          <span className="text-3xl leading-none" aria-hidden>
            <ItemIcon itemId={def.id} size={48} />
          </span>
          <div>
            <p className="text-sm font-black text-[var(--c-browndark)]">{def.name}</p>
            <p className="text-[11px] text-[var(--c-brown)]">{t("Уровень:")} {cell ? generatorLevelOf(cell) : 1}</p>
          </div>
        </div>
        {cell && selectedCell != null ? (
          <ul>
            <GeneratorUpgradeRow cell={cell} index={selectedCell} progState={progState} onUpgrade={onUpgradeGenerator} />
          </ul>
        ) : null}
        <p>
          <span className="font-bold text-[var(--c-brown)]">{t("Энергия для выдач:")}</span> {energy} / {maxEnergy} {t("(та же шкала, что вверху экрана).")}
        </p>
        {chain ? (
          <>
            <p>
              <span className="font-bold text-[var(--c-brown)]">{t("Цепочка:")}</span> {chain.name}
            </p>
            {lvl1 ? (
              <p>
                <span className="font-bold text-[var(--c-brown)]">{t("Первая ступень:")}</span> <ItemIcon itemId={lvl1.id} size={18} className="inline-block align-middle" /> {lvl1.name}
              </p>
            ) : null}
          </>
        ) : (
          <p className="text-[var(--c-rosedark)]">{t("Цепочка не найдена в данных (")}{def.spawnsChainId}).</p>
        )}
        <p className="text-[11px] leading-snug text-[var(--c-brown)]">
          {t("С вероятностью около")} {resPct}{t("% вместо предмета выпадут монеты или энергия на клетку.")}
        </p>
      </div>
    );
  } else if ("level" in def && "chain" in def && !itemIsGenerator(def)) {
    const chainId = def.chain;
    const chain = ITEM_CHAINS[chainId];
    const gens = generatorsSpawningChain(chainId);
    title = t("Предмет и цепочка");
    body = (
      <div className="space-y-3 text-xs text-[var(--c-browndark)]">
        <div className="flex items-center gap-2">
          <ItemIcon itemId={def.id} size={38} />
          <div>
            <p className="text-sm font-black text-[var(--c-browndark)]">{def.name}</p>
            <p className="text-[11px] text-[var(--c-brown)]">{t("Уровень в цепочке:")} {def.level}</p>
          </div>
        </div>
        {cell && selectedCell != null && onStoreCell && onSellCell && storageUnlocked(progState.level) ? (
          <ItemActions
            key={selectedCell}
            cell={cell}
            index={selectedCell}
            storageFull={storageFull}
            onStore={onStoreCell}
            onSell={onSellCell}
          />
        ) : null}
        {chain ? (
          <>
            <p className="font-bold text-[var(--c-browndark)]">{chain.name}</p>
            <div className="flex flex-wrap gap-2">
              {chain.items
                .filter((it): it is ItemDefinition => !itemIsGenerator(it) && !itemIsResourcePickup(it))
                .map((it) => {
                  const open = progState.collectedItems[it.id] === true;
                  const current = it.id === itemId;
                  const rc = rarityClass("rarity" in it ? it.rarity : "common");
                  return (
                    <div
                      key={it.id}
                      className={`flex w-[56px] flex-col items-center rounded-lg border bg-[var(--c-cream)] p-1.5 ${rc} ${
                        open ? "" : "opacity-40 grayscale"
                      } ${current ? "ring-2 ring-[var(--c-rose)] ring-offset-1" : ""}`}
                    >
                      {open ? <ItemIcon itemId={it.id} size={30} /> : <HelpCircle className="h-[30px] w-[30px] text-[var(--c-peach2)]" aria-label={t("ещё не открыт")} />}
                      <span className="mt-0.5 text-center text-[11px] font-bold leading-tight text-[var(--c-brown)]">
                        {open ? it.name : "—"}
                      </span>
                    </div>
                  );
                })}
            </div>
          </>
        ) : (
          <p className="text-[var(--c-rosedark)]">{t("Цепочка не найдена (")}{chainId}).</p>
        )}
        <div>
          <p className="mb-1 font-bold text-[var(--c-browndark)]">{t("Генерируется из:")}</p>
          {gens.length > 0 ? (
            <ul className="space-y-1">
              {gens.map((g) => (
                <li
                  key={g.id}
                  className="flex items-center gap-2 rounded-md border border-[var(--c-peach2)] bg-[var(--c-peach)] px-2 py-1"
                >
                  <ItemIcon itemId={g.id} size={26} />
                  <span className="font-semibold text-[var(--c-browndark)]">{g.name}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-[11px] text-[var(--c-brown)]">{t("Для этой цепочки в справочнике нет отдельного генератора.")}</p>
          )}
        </div>
      </div>
    );
  } else {
    body = <p className="text-xs text-[var(--c-brown)]">{t("Нет подсказки для этого типа предмета.")}</p>;
  }

  return (
    <div
      className="fixed inset-0 z-[100] flex items-end justify-center bg-[rgba(92,61,34,0.45)] p-2 sm:items-center"
      role="dialog"
      aria-modal="true"
      aria-labelledby="game-selection-info-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className="scroll-touch-y max-h-[85dvh] w-full max-w-[360px] overflow-y-auto rounded-t-[var(--ds-radius-card)] border border-[var(--c-peach2)] bg-[var(--c-cream)] shadow-xl sm:rounded-[var(--ds-radius-card)] sm:p-0"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="sticky top-0 z-[1] flex items-center justify-between border-b border-[var(--c-peach2)] bg-[var(--c-peach)] py-1 pl-3 pr-1">
          <h2 id="game-selection-info-title" className="text-sm font-black text-[var(--c-browndark)]">
            {title}
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="flex h-11 w-11 items-center justify-center rounded-[var(--ds-radius-btn)] text-[var(--c-brown)]"
            aria-label={t("Закрыть")}
          >
            <X className="h-5 w-5" />
          </button>
        </div>
        <div className="p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">{body}</div>
      </div>
    </div>
  );
}
