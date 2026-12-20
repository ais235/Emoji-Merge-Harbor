/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { store } from "../utils/storage";
import { useEffect, useState } from "react";
import { Check, Coins, Home, Star, Zap, Package, Sparkles, Sofa } from "lucide-react";
import { DAILY_REWARDS } from "../dailyQuests";
import {
  DAILY_QUESTS,
  WEEKLY_QUEST,
  type DailyQuestsState,
  normalizeDailyQuestsState,
} from "../dailyQuests";

import { t } from "../i18n";
const LAST_DAILY_BONUS_KEY = "lastDailyBonus";

function formatCountdown(ms: number): string {
  if (ms <= 0) return "00:00";
  const totalSec = Math.floor(ms / 1000);
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

export interface DailyScreenProps {
  dailyQuests: DailyQuestsState;
  streakDay: number;
  onBack: () => void;
  onClaimDailyBonus: (coins: number, energy: number) => void;
  onClaimDailyQuest: (questId: string) => void;
  onClaimWeekly: () => void;
}

/** Цвет и иконка задания: у каждого свой круг, чтобы список не был серым текстом. */
const QUEST_LOOK: Record<string, { Icon: typeof Package; color: string; tint: string }> = {
  dq_orders: { Icon: Package, color: "var(--c-bluedark)", tint: "var(--c-blue)" },
  dq_merges: { Icon: Sparkles, color: "var(--c-rosedark)", tint: "var(--c-rose)" },
  dq_coins: { Icon: Coins, color: "var(--c-golddark)", tint: "var(--c-gold)" },
  wq_upgrades: { Icon: Sofa, color: "var(--c-greendark)", tint: "var(--c-green)" },
};

/** Круг с иконкой и кольцом прогресса вокруг. */
function QuestBadge({ id, pct, done }: { id: string; pct: number; done: boolean }) {
  const look = QUEST_LOOK[id] ?? QUEST_LOOK.wq_upgrades!;
  const R = 24, C = 2 * Math.PI * R;
  return (
    <div className="quest-badge" aria-hidden>
      <svg viewBox="0 0 56 56" width="56" height="56">
        <circle cx="28" cy="28" r={R} fill="none" stroke="var(--c-peach2)" strokeWidth="5" />
        <circle
          cx="28" cy="28" r={R} fill="none" stroke={done ? "var(--c-green)" : look.color} strokeWidth="5"
          strokeLinecap="round" strokeDasharray={C} strokeDashoffset={C * (1 - pct / 100)}
          transform="rotate(-90 28 28)" style={{ transition: "stroke-dashoffset 500ms ease-out" }}
        />
      </svg>
      <span className="quest-badge__icon" style={{ background: look.tint }}>
        {done ? <Check className="h-5 w-5" strokeWidth={3} style={{ color: "#fff" }} /> : <look.Icon className="h-5 w-5" style={{ color: "#fff" }} />}
      </span>
    </div>
  );
}

/** Монеты, разлетающиеся от кнопки «Забрать», и «+N». */
function CoinBurst({ amount }: { amount: number }) {
  return (
    <span className="coin-burst" aria-hidden>
      {[0, 1, 2, 3, 4, 5, 6].map((i) => (
        <Coins key={i} className="coin-burst__coin" style={{ ["--a" as string]: `${-80 + i * 27}deg`, ["--d" as string]: `${i * 25}ms` }} />
      ))}
      <span className="coin-burst__text">+{amount}</span>
    </span>
  );
}

function QuestCard({
  id, text, prog, goal, reward, claimed, onClaim, weekly,
}: { id: string; text: string; prog: number; goal: number; reward: number; claimed: boolean; onClaim: () => void; weekly?: boolean }) {
  const done = prog >= goal;
  const pct = Math.min(100, (prog / goal) * 100);
  const [burst, setBurst] = useState(0);
  return (
    <div className={`quest-card${done && !claimed ? " quest-card--ready" : ""}${claimed ? " quest-card--claimed" : ""}${weekly ? " quest-card--weekly" : ""}`}>
      <QuestBadge id={id} pct={claimed ? 100 : pct} done={done} />
      <div className="min-w-0 flex-1">
        <div className="text-[14px] font-bold leading-tight" style={{ color: "var(--c-browndark)" }}>{text}</div>
        <div className="quest-bar mt-1.5">
          <div className="quest-bar__fill" style={{ width: `${claimed ? 100 : pct}%` }} />
          <span className="quest-bar__label">{Math.min(prog, goal)} / {goal}</span>
        </div>
      </div>
      <div className="relative shrink-0">
        {claimed ? (
          <span className="quest-stamp">{t("Готово")}</span>
        ) : (
          <button
            type="button"
            disabled={!done}
            onClick={() => { setBurst(Date.now()); onClaim(); }}
            className={`quest-claim${done ? " quest-claim--ready" : ""}`}
            aria-label={done ? t("Забрать {reward} монет", { reward }) : t("Награда {reward} монет", { reward })}
          >
            <Coins className="h-4 w-4 shrink-0" aria-hidden />
            <span className="tabular-nums">{reward}</span>
          </button>
        )}
        {burst ? <CoinBurst key={burst} amount={reward} /> : null}
      </div>
    </div>
  );
}

export default function DailyScreen({
  dailyQuests,
  streakDay,
  onBack,
  onClaimDailyBonus,
  onClaimDailyQuest,
  onClaimWeekly,
}: DailyScreenProps) {
  const quests = normalizeDailyQuestsState(dailyQuests);
  const safeStreak = Math.min(7, Math.max(1, streakDay));
  const rewardToday = DAILY_REWARDS[safeStreak];

  const [nowTick, setNowTick] = useState(() => Date.now());

  useEffect(() => {
    const id = window.setInterval(() => setNowTick(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);

  const lastRaw = typeof localStorage !== "undefined" ? store.getItem(LAST_DAILY_BONUS_KEY) : null;
  const lastTs = lastRaw ? Number(lastRaw) : null;
  const eligible =
    !lastTs || Number.isNaN(lastTs) || nowTick - lastTs > 20 * 60 * 60 * 1000;
  const nextClaimAt = lastTs && !Number.isNaN(lastTs) ? lastTs + 20 * 60 * 60 * 1000 : 0;
  const countdownMs = Math.max(0, nextClaimAt - nowTick);
  const claimedCount = DAILY_QUESTS.filter((t) => quests.claimed.includes(t.id)).length;
  const readyCount = DAILY_QUESTS.filter((t) => !quests.claimed.includes(t.id) && quests.progress[t.id as keyof typeof quests.progress] >= t.goal).length;


  return (
    <div
      className="ds-screen ds-screen-hub flex min-h-0 flex-col overflow-hidden"
    >
      <header className="ds-topbar">
        <button type="button" onClick={onBack} className="ds-pill-home shrink-0 gap-1.5">
          <Home className="h-4 w-4 shrink-0" aria-hidden />
          {t("Дом")}
        </button>
        <h1 className="ds-topbar-title">{t("Задания")}</h1>
        <span className="ds-topbar-spacer" aria-hidden />
      </header>

      <div className="no-scrollbar scroll-touch-y min-h-0 flex-1 space-y-4 overflow-y-auto p-3">
        {/* Итог дня: три звезды по забранным заданиям — видно, что сегодня уже сделано. */}
        <section className="quest-day">
          <div className="quest-day__stars" aria-hidden>
            {DAILY_QUESTS.map((t, i) => (
              <Star key={t.id} className={`quest-day__star${i < claimedCount ? " quest-day__star--on" : ""}`} strokeWidth={1.8} />
            ))}
          </div>
          <div className="text-[15px] font-bold" style={{ color: "var(--c-browndark)" }}>
            {claimedCount === DAILY_QUESTS.length ? t("Все задания дня выполнены!") : t("Задания дня: {claimedCount} из {length}", { claimedCount, length: DAILY_QUESTS.length })}
          </div>
          <div className="text-[12px] font-medium" style={{ color: "var(--c-brown)" }}>
            {claimedCount === DAILY_QUESTS.length ? t("Новые — завтра") : readyCount > 0 ? t("Награда ждёт — забери монеты") : t("Играй — и звёзды загорятся")}
          </div>
        </section>

        <section>
          <h2 className="mb-2 px-1 text-[12px] font-bold" style={{ color: "var(--c-brown)" }}>{t("Ежедневные задания")}</h2>
          <div className="space-y-2.5">
            {DAILY_QUESTS.map((task) => (
              <QuestCard
                key={task.id}
                id={task.id}
                text={task.text}
                prog={quests.progress[task.id as keyof typeof quests.progress]}
                goal={task.goal}
                reward={task.reward}
                claimed={quests.claimed.includes(task.id)}
                onClaim={() => onClaimDailyQuest(task.id)}
              />
            ))}
          </div>
        </section>

        <section>
          <h2 className="mb-2 px-1 text-[12px] font-bold" style={{ color: "var(--c-brown)" }}>{t("Цель недели")}</h2>
          <QuestCard
            id={WEEKLY_QUEST.id}
            text={WEEKLY_QUEST.text}
            prog={quests.weeklyProgress}
            goal={WEEKLY_QUEST.goal}
            reward={WEEKLY_QUEST.reward}
            claimed={quests.weeklyClaimed}
            onClaim={onClaimWeekly}
            weekly
          />
        </section>

        <section className="ds-card">
          <h2 className="mb-3 text-[12px] font-bold" style={{ color: "var(--c-brown)" }}>{t("Ежедневный вход")}</h2>
          <div className="login-days mb-3">
            {[1, 2, 3, 4, 5, 6, 7].map((i) => {
              const past = i < safeStreak || (i === safeStreak && !eligible);
              const current = i === safeStreak && eligible;
              return (
                <div key={i} className={`login-day${past ? " login-day--past" : ""}${current ? " login-day--now" : ""}${i === 7 ? " login-day--big" : ""}`}>
                  <span className="login-day__n">{i === 7 ? "7 ★" : t("День {i}", { i })}</span>
                  {past ? <Check className="h-5 w-5" strokeWidth={3} aria-label={t("получено")} /> : <Coins className="h-5 w-5" aria-hidden />}
                  <span className="login-day__c tabular-nums">{DAILY_REWARDS[i]!.coins}</span>
                </div>
              );
            })}
          </div>
          {eligible ? (
            <>
              <p className="mb-2 flex items-center justify-center gap-1.5 text-center text-[12px] font-medium" style={{ color: "var(--c-browndark)" }}>
                {t("Сегодня:")}
                <Coins className="h-3.5 w-3.5 shrink-0" style={{ color: "var(--c-golddark)" }} aria-hidden />
                {rewardToday.coins}
                <span>·</span>
                <Zap className="h-3.5 w-3.5 shrink-0" style={{ color: "var(--c-bluedark)" }} aria-label={t("энергия")} />
                {rewardToday.energy}
              </p>
              <button type="button" onClick={() => onClaimDailyBonus(rewardToday.coins, rewardToday.energy)} className="ds-btn-primary w-full">
                {t("Забрать бонус")}
              </button>
            </>
          ) : (
            <p className="text-center text-[12px] font-medium" style={{ color: "var(--c-brown)" }}>
              {t("Следующий бонус через")} {formatCountdown(countdownMs)}
            </p>
          )}
        </section>
      </div>

      <style>{`
        .no-scrollbar::-webkit-scrollbar { display: none; }
        .no-scrollbar { -ms-overflow-style: none; scrollbar-width: none; }
      `}</style>
    </div>
  );
}
