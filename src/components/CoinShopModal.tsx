/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { Coins, X } from "lucide-react";
import { META_COIN_UPGRADES, UPGRADES } from "../progressionData";
import type { Upgrade } from "../types";

import { useBack } from "../utils/backButton";
import { t } from "../i18n";
const SHOP_UPGRADES: Upgrade[] = META_COIN_UPGRADES.map((id) => UPGRADES.find((u) => u.id === id)).filter(
  (u): u is Upgrade => u != null
);

function effectLabel(u: Upgrade): string {
  const pct = Math.round(u.effectValue * 100);
  switch (u.effectType) {
    case "energy_max":
      return t("+{effectValue} к макс. энергии", { effectValue: u.effectValue });
    case "box_loot_chance":
      return t("+{pct}% к шансу находки в ящике", { pct });
    case "free_spawn_chance":
      return t("+{pct}% бесплатного спавна", { pct });
    case "income_bonus":
      return t("+{pct}% монет за заказ", { pct });
    case "bonus_chance":
      return t("+{pct}% к шансу двойных монет", { pct });
    default:
      return u.description;
  }
}

function groupLabel(u: Upgrade): string {
  switch (u.effectType) {
    case "energy_max":
      return t("Энергия");
    case "box_loot_chance":
      return t("Находки");
    case "free_spawn_chance":
      return t("Бесплатный спавн");
    case "income_bonus":
      return t("Доход");
    case "bonus_chance":
      return t("Чаевые");
    default:
      return t("Бонус");
  }
}

export interface CoinShopModalProps {
  open: boolean;
  onClose: () => void;
  coins: number;
  level: number;
  purchasedUpgrades: string[];
  onPurchaseUpgrade: (upgradeId: string) => void;
}

export default function CoinShopModal({
  open,
  onClose,
  coins,
  level,
  purchasedUpgrades,
  onPurchaseUpgrade,
}: CoinShopModalProps) {
  useBack(open, onClose);
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-[100] flex items-end justify-center p-2 sm:items-center"
      style={{ background: "rgba(92, 61, 34, 0.4)" }}
      role="dialog"
      aria-modal="true"
      aria-labelledby="coin-shop-title"
    >
      <div
        className="max-h-[85dvh] w-full max-w-[min(100%,var(--app-content-max))] overflow-hidden rounded-t-[var(--ds-radius-card)] border sm:rounded-[var(--ds-radius-card)]"
        style={{ background: "var(--c-cream)", borderColor: "var(--c-peach2)" }}
      >
        <div
          className="flex items-center justify-between border-b px-3 py-2.5"
          style={{ borderColor: "var(--c-peach2)", background: "var(--c-peach)" }}
        >
          <h2 id="coin-shop-title" className="flex items-center gap-1 text-[13px] font-medium" style={{ color: "var(--c-browndark)" }}>
            {t("Улучшения за")} <Coins className="h-3.5 w-3.5 shrink-0" style={{ color: "var(--c-golddark)" }} aria-hidden />
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="flex h-11 w-11 items-center justify-center rounded-[var(--ds-radius-btn)] border transition-transform active:scale-[0.97]"
            style={{ borderColor: "var(--c-peach2)", color: "var(--c-brown)" }}
            aria-label={t("Закрыть")}
          >
            <X className="h-5 w-5" />
          </button>
        </div>
        <div className="no-scrollbar scroll-touch-y max-h-[min(70dvh,520px)] overflow-y-auto p-2">
          <div
            className="mb-2 flex items-center justify-center gap-1.5 rounded-[var(--ds-radius-card)] border py-2"
            style={{ background: "var(--c-peach)", borderColor: "var(--c-peach2)" }}
          >
            <Coins className="h-4 w-4 shrink-0" style={{ color: "var(--c-golddark)" }} aria-hidden />
            <span className="text-[13px] font-medium tabular-nums" style={{ color: "var(--c-golddark)" }}>
              {coins}
            </span>
          </div>
          <ul className="space-y-2">
            {/* 60 улучшений: сверху то, что можно взять, дальше по уровню открытия, купленное — в конце. */}
            {[...SHOP_UPGRADES]
              .sort((a, b) => Number(purchasedUpgrades.includes(a.id)) - Number(purchasedUpgrades.includes(b.id)) || a.requiredLevel - b.requiredLevel || a.cost - b.cost)
              .map((u) => {
              const owned = purchasedUpgrades.includes(u.id);
              const isUnlocked = level >= u.requiredLevel;
              const canAfford = coins >= u.cost;
              const canBuy = !owned && isUnlocked && canAfford;
              return (
                <li key={u.id} className="ds-card">
                  <div className="mb-1 text-[13px] font-medium" style={{ color: "var(--c-browndark)" }}>
                    {u.name}
                  </div>
                  <div className="mb-1 inline-flex rounded-full border px-2 py-0.5 text-[11px] font-bold" style={{ borderColor: "var(--c-peach2)", color: "var(--c-brown)", background: "var(--c-peach)" }}>
                    {groupLabel(u)}
                  </div>
                  <p className="mb-2 text-[11px] font-medium leading-snug" style={{ color: "var(--c-brown)" }}>
                    {u.description}
                  </p>
                  <p className="mb-2 text-[11px] font-bold leading-snug" style={{ color: "var(--c-greendark)" }}>
                    {t("Эффект:")} {effectLabel(u)}
                  </p>
                  <div className="mb-2 flex items-center justify-between text-[12px]">
                    <span className="inline-flex items-center gap-1 font-medium" style={{ color: "var(--c-golddark)" }}>
                      <Coins className="h-3.5 w-3.5 shrink-0" style={{ color: "var(--c-golddark)" }} aria-hidden />
                      {u.cost}
                    </span>
                    {owned ? (
                      <span className="font-medium" style={{ color: "var(--c-greendark)" }}>
                        {t("Куплено")}
                      </span>
                    ) : !isUnlocked ? (
                      <span style={{ color: "var(--c-muted)" }}>{t("Ур.")} {u.requiredLevel}</span>
                    ) : !canAfford ? (
                      <span style={{ color: "var(--c-rose)" }}>{t("Не хватает")}</span>
                    ) : null}
                  </div>
                  <button
                    type="button"
                    disabled={!canBuy}
                    onClick={() => {
                      onPurchaseUpgrade(u.id);
                    }}
                    className={
                      canBuy
                        ? "ds-btn-primary w-full"
                        : owned
                          ? "ds-btn-secondary ds-btn-disabled w-full cursor-default"
                          : "ds-btn-secondary ds-btn-disabled w-full"
                    }
                  >
                    {owned ? t("В наличии") : t("Купить")}
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      </div>
    </div>
  );
}
