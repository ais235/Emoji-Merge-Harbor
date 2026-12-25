/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { X } from "lucide-react";
import { ALL_ITEMS, ITEM_CHAINS, itemIsMergeable, type ItemId } from "../types";
import { ROOM_GENERATOR_DEFS } from "../roomMergeCatalog";
import { ItemIcon } from "./ItemIcon";

import { useBack } from "../utils/backButton";
import { t } from "../i18n";
export interface OrderItemInfoModalProps {
  open: boolean;
  onClose: () => void;
  itemId: ItemId | null;
}

/**
 * Справка по предмету из заказа: из какого генератора он берётся и где стоит в цепочке.
 * Тёплая палитра игры; заголовок с крестиком и «Понятно» закреплены, середина
 * прокручивается — на окне 568×260 карточка выше экрана.
 */
export default function OrderItemInfoModal({ open, onClose, itemId }: OrderItemInfoModalProps) {
  useBack(open && !!itemId, onClose);
  if (!open || !itemId) return null;
  const def = ALL_ITEMS[itemId];
  if (!def) return null;
  const chainId = "chain" in def ? def.chain : "";
  const chain = chainId ? ITEM_CHAINS[chainId] : undefined;
  const generators = Object.values(ROOM_GENERATOR_DEFS).filter((g) => g.spawnsChainId === chainId);
  const chainItems = chain ? chain.items.filter(itemIsMergeable) : [];

  return (
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center p-3"
      style={{ background: "rgba(92, 61, 34, 0.45)" }}
      role="dialog"
      aria-modal="true"
      aria-labelledby="order-item-info-title"
      onClick={onClose}
    >
      <div
        className="flex max-h-[calc(100dvh-24px)] w-full max-w-[300px] flex-col overflow-hidden rounded-[var(--ds-radius-card)] border shadow-xl"
        style={{ background: "var(--c-cream)", borderColor: "var(--c-peach2)" }}
        onClick={(e) => e.stopPropagation()}
      >
        <div
          className="flex shrink-0 items-center justify-between gap-2 border-b py-1 pl-4 pr-1"
          style={{ borderColor: "var(--c-peach2)", background: "var(--c-peach)" }}
        >
          <h2 id="order-item-info-title" className="text-[13px] font-bold" style={{ color: "var(--c-browndark)" }}>
            {t("Предмет")}
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="flex h-11 w-11 items-center justify-center rounded-[var(--ds-radius-btn)]"
            style={{ color: "var(--c-brown)" }}
            aria-label={t("Закрыть")}
          >
            <X className="h-5 w-5" />
          </button>
        </div>
        <div className="scroll-touch-y min-h-0 flex-1 overflow-y-auto px-4 py-3">
          <div className="flex flex-col items-center gap-2.5 text-center">
            <ItemIcon itemId={itemId} size={56} />
            <p className="text-base font-bold" style={{ color: "var(--c-browndark)" }}>
              {"name" in def ? def.name : itemId}
            </p>
            <p className="text-[12px] font-semibold" style={{ color: "var(--c-rosedark)" }}>
              {(chain?.name ?? chainId) || "—"}
            </p>
            <div className="ds-card w-full text-left">
              <p className="mb-1 text-[11px] font-bold uppercase tracking-wide" style={{ color: "var(--c-brown)" }}>
                {t("Генератор")}
              </p>
              {generators.length > 0 ? (
                <div className="space-y-1">
                  {generators.map((g) => (
                    <div key={g.id} className="flex items-center gap-2 text-[13px] font-semibold" style={{ color: "var(--c-browndark)" }}>
                      <ItemIcon itemId={g.id} size={28} />
                      {g.name}
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-[12px]" style={{ color: "var(--c-brown)" }}>
                  {t("Для этой цепочки генератор не найден.")}
                </p>
              )}
            </div>
            <div className="ds-card w-full">
              <p className="mb-1.5 text-[11px] font-bold uppercase tracking-wide" style={{ color: "var(--c-brown)" }}>
                {t("Цепочка")}
              </p>
              <div className="flex flex-wrap items-center justify-center gap-1.5">
                {chainItems.map((it) => {
                  const current = it.id === itemId;
                  return (
                    <div
                      key={it.id}
                      className="flex min-w-[46px] flex-col items-center rounded-[10px] border px-1.5 py-1"
                      style={{
                        borderColor: current ? "var(--c-rose)" : "var(--c-peach2)",
                        background: current ? "var(--c-peach)" : "var(--c-cream)",
                        boxShadow: current ? "0 0 0 2px var(--c-rose)" : undefined,
                      }}
                    >
                      <ItemIcon itemId={it.id} size={24} />
                      <span className="mt-0.5 text-[11px] font-bold" style={{ color: "var(--c-brown)" }}>
                        {t("Ур.")} {it.level}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
        <div className="shrink-0 px-4 pb-3 pt-1">
          <button type="button" onClick={onClose} className="ds-btn-primary w-full">
            {t("Понятно")}
          </button>
        </div>
      </div>
    </div>
  );
}
