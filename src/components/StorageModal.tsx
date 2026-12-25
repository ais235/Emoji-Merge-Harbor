/**
 * Окно склада: что лежит, достать на поле, убрать выделенный предмет, докупить место.
 * Логика — в `src/storage.ts`; здесь только показ и кнопки.
 */
import { Plus, X } from "lucide-react";
import { ALL_ITEMS, type GridCell, type ItemId } from "../types";
import { ItemIcon } from "./ItemIcon";
import { cellIsStorable, checkBuyStorageSlot, nearestEmptyCell, STORAGE_MAX_SLOTS } from "../storage";

import { useBack } from "../utils/backButton";
import { t } from "../i18n";
export interface StorageModalProps {
  open: boolean;
  onClose: () => void;
  items: ItemId[];
  slots: number;
  grid: GridCell[];
  gridWidth: number;
  selectedCell: number | null;
  playerLevel: number;
  coins: number;
  onStore: (cellIndex: number) => void;
  onTake: (slot: number) => void;
  onBuySlot: () => void;
}

export default function StorageModal({
  open,
  onClose,
  items,
  slots,
  grid,
  gridWidth,
  selectedCell,
  playerLevel,
  coins,
  onStore,
  onTake,
  onBuySlot,
}: StorageModalProps) {
  useBack(open, onClose);
  if (!open) return null;
  const selected = selectedCell != null ? grid[selectedCell] : undefined;
  const canStoreSelected = selectedCell != null && cellIsStorable(selected);
  const full = items.length >= slots;
  const noRoom = nearestEmptyCell(grid, gridWidth) == null;
  const buy = checkBuyStorageSlot(slots, playerLevel, coins);
  const buyLabel =
    buy.ok === true
      ? t("Ещё место · {cost} монет", { cost: buy.cost })
      : buy.reason === "max"
        ? t("Больше мест не бывает ({STORAGE_MAX_SLOTS})", { STORAGE_MAX_SLOTS })
        : t("Ещё место · {cost} монет (не хватает)", { cost: buy.cost });
  const selName = selected?.item ? ALL_ITEMS[selected.item]?.name : "";

  return (
    <div
      className="fixed inset-0 z-[100] flex items-end justify-center bg-[rgba(92,61,34,0.45)] p-2 sm:items-center"
      role="dialog"
      aria-modal="true"
      aria-labelledby="storage-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        data-storage-modal
        className="scroll-touch-y max-h-[85dvh] w-full max-w-[360px] overflow-y-auto rounded-t-[var(--ds-radius-card)] border border-[var(--c-peach2)] bg-[var(--c-cream)] shadow-xl sm:rounded-[var(--ds-radius-card)]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="sticky top-0 z-[1] flex items-center justify-between border-b border-[var(--c-peach2)] bg-[var(--c-peach)] py-1 pl-3 pr-1">
          <h2 id="storage-title" className="text-sm font-black text-[var(--c-browndark)]">
            {t("Склад ·")} {items.length} {t("из")} {slots}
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
        <div className="space-y-3 p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] text-xs text-[var(--c-brown)]">
          {canStoreSelected ? (
            <button
              type="button"
              data-storage-put
              disabled={full}
              onClick={() => onStore(selectedCell!)}
              className="flex min-h-11 w-full items-center justify-center gap-2 rounded-[var(--ds-radius-btn)] border px-2 text-[14px] font-bold disabled:opacity-60"
              style={{ background: "var(--c-rosedark)", borderColor: "var(--c-rosedark)", color: "var(--c-cream)" }}
            >
              {selected?.item ? <ItemIcon itemId={selected.item} size={24} /> : null}
              {full ? t("Склад полон") : t("Убрать на склад: {selName}", { selName })}
            </button>
          ) : (
            <p className="text-[12px]">{t("Выделите предмет на поле, чтобы убрать его сюда.")}</p>
          )}
          <ul className="grid grid-cols-4 gap-2" aria-label={t("Места склада")}>
            {Array.from({ length: slots }, (_, i) => {
              const id = items[i];
              if (!id) {
                return (
                  <li
                    key={i}
                    className="flex aspect-square min-h-11 items-center justify-center rounded-lg border border-dashed border-[var(--c-peach2)] text-[11px]"
                  >
                    {t("пусто")}
                  </li>
                );
              }
              return (
                <li key={i}>
                  <button
                    type="button"
                    data-storage-slot={i}
                    disabled={noRoom}
                    onClick={() => onTake(i)}
                    className="flex aspect-square min-h-11 w-full flex-col items-center justify-center rounded-lg border border-[var(--c-peach2)] bg-[var(--c-peach)] p-1 disabled:opacity-60"
                    aria-label={t("Достать на поле: {p0}", { p0: ALL_ITEMS[id]?.name ?? id })}
                  >
                    <ItemIcon itemId={id} size={36} />
                  </button>
                </li>
              );
            })}
          </ul>
          <p className="text-[12px]">
            {noRoom ? t("На поле нет свободной клетки — освободите место, чтобы достать предмет.") : t("Нажмите на предмет — он вернётся на свободную клетку поля.")}
          </p>
          <button
            type="button"
            data-storage-buy
            disabled={buy.ok !== true}
            onClick={onBuySlot}
            className="flex min-h-11 w-full items-center justify-center gap-1 rounded-[var(--ds-radius-btn)] border px-2 text-[14px] font-bold disabled:opacity-60"
            style={
              buy.ok === true
                ? { background: "var(--c-golddark)", borderColor: "var(--c-golddark)", color: "var(--c-cream)" }
                : { background: "var(--c-cream)", borderColor: "var(--c-peach2)", color: "var(--c-brown)" }
            }
          >
            <Plus className="h-4 w-4" aria-hidden />
            {buyLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
