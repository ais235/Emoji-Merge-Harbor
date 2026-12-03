/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { Coins, Zap } from "lucide-react";

export const DAILY_REWARDS: Record<
  number,
  { coins: number; energy: number; subtitle?: string }
> = {
  1: { coins: 50, energy: 10 },
  2: { coins: 75, energy: 10 },
  3: { coins: 100, energy: 15 },
  4: { coins: 125, energy: 15 },
  5: { coins: 150, energy: 20 },
  6: { coins: 200, energy: 20 },
  7: { coins: 300, energy: 30, subtitle: "Отличная неделя!" },
};

export interface DailyBonusModalProps {
  day: number;
  canClaim: boolean;
  onClaim: (coins: number, energy: number) => void;
  onClose: () => void;
}

export default function DailyBonusModal({
  day,
  canClaim,
  onClaim,
  onClose,
}: DailyBonusModalProps) {
  const safeDay = Math.min(7, Math.max(1, day));
  const reward = DAILY_REWARDS[safeDay];

  return (
    <div
      className="fixed inset-0 z-[150] flex items-center justify-center bg-[rgba(92,61,34,0.45)] p-4"
      role="dialog"
      aria-modal="true"
      onClick={onClose}
    >
      <div
        className="modal-pop-in relative z-10 max-h-full w-full max-w-sm overflow-y-auto rounded-[1.5rem] border-2 border-[var(--c-peach2)] bg-[var(--c-cream)] p-5 text-center shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <h2 className="text-xl font-bold text-[var(--c-browndark)]" style={{ fontFamily: '"Playfair Display Variable", Georgia, serif' }}>
          Ежедневный бонус
        </h2>
        <p className="mt-1 text-sm font-semibold text-[var(--c-brown)]">
          День {safeDay} из 7
        </p>

        <div className="mt-4 flex justify-center gap-2">
          {[1, 2, 3, 4, 5, 6, 7].map((d) => {
            const past = d < safeDay;
            const current = d === safeDay;
            return (
              <div
                key={d}
                className={`flex h-8 w-8 items-center justify-center rounded-full text-[12px] font-bold ${
                  past
                    ? "bg-[var(--c-green)] text-white"
                    : current
                      ? "bg-[var(--c-gold)] ring-2 ring-[var(--c-golddark)] text-[var(--c-browndark)]"
                      : "bg-[var(--c-peach)] text-[var(--c-brown)]"
                }`}
              >
                {d}
              </div>
            );
          })}
        </div>

        <div className="mt-5 rounded-2xl border border-[var(--c-peach2)] bg-[var(--c-peach)] py-4">
          <p className="text-xs font-bold uppercase tracking-wide text-[var(--c-brown)]">Сегодня</p>
          <div className="mt-2 flex items-center justify-center gap-4 text-lg font-bold text-[var(--c-browndark)]">
            <span className="inline-flex items-center gap-1.5">
              <Coins className="h-5 w-5 shrink-0 text-[var(--c-golddark)]" aria-hidden />
              {reward.coins}
            </span>
            <span className="inline-flex items-center gap-1.5">
              <Zap className="h-5 w-5 shrink-0" style={{ color: "var(--c-bluedark)" }} aria-label="энергия" />
              {reward.energy}
            </span>
          </div>
          {reward.subtitle ? (
            <p className="mt-2 text-sm font-semibold text-[var(--c-brown)]">{reward.subtitle}</p>
          ) : null}
        </div>

        <button
          type="button"
          disabled={!canClaim}
          data-tut-fallback="1"
          onClick={() => {
            if (canClaim) onClaim(reward.coins, reward.energy);
          }}
          className={`mt-5 w-full text-[15px] font-bold ${canClaim ? "ds-btn-primary" : "ds-btn-secondary ds-btn-disabled"}`}
        >
          {canClaim ? "Забрать!" : "Уже получено"}
        </button>
      </div>
    </div>
  );
}
