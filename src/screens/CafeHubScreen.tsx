/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { BookOpen, ClipboardList, Coins, Lock, Star, Wrench, Zap } from "lucide-react";
import { motion } from "motion/react";
import { useEffect, useRef, useState } from "react";
import { getFieldLine } from "../fieldDialogs";
import { progressZoneId, type ActiveZone, type ReconstructionState } from "../types";
import { ACT_TITLES, HUB_ZONES, cafeRestoration, roomFurnitureProgress } from "../progressionData";
import { getRoomVisual } from "../story/roomData";
import { ItemIcon } from "../components/ItemIcon";
import FacadeHero from "../components/FacadeHero";
import { publicAssetUrl as asset } from "../utils/assetUrl";

import {
  getCurrentReconstructionStage,
  isReconstructionFullyComplete,
  reconstructionItemRemaining,
  reconstructionOrdersProgress,
} from "../reconstruction";

import { t } from "../i18n";
export interface CafeHubScreenProps {
  energy: number;
  maxEnergy: number;
  level: number;
  coins: number;
  xpProgressPercent: number;
  unlockedZones: string[];
  purchasedUpgrades: string[];
  onNavigateRoom: (zone: ActiveZone) => void;
  dailyUnclaimedCount: number;
  onOpenDaily: () => void;
  onOpenCoinShop?: () => void;
  /** Улучшений магазина по карману сейчас — значок на кнопке «Улучшения». */
  shopAffordableCount?: number;
  onOpenCollection?: () => void;
  onBackToMenu: () => void;
  onPlay: () => void;
  hubOrdersToast?: string | null;
  pulsePlayButton?: boolean;
  /** Цепочка «Реконструкция кафе» — текущий этап и его прогресс. */
  reconstruction: ReconstructionState;
  /** Можно ли прямо сейчас сдать предмет в этап типа `items` (есть на поле). */
  canDeliverReconstructionItem: boolean;
  onDeliverReconstructionItem: () => void;
  /** Бесконечный режим: слава кафе после последней комнаты (src/endless.ts); null — ещё не открыт. */
  fame?: { stars: number; orders: number; goal: number; reward: number } | null;
}

export default function CafeHubScreen({
  energy,
  maxEnergy,
  level,
  coins,
  xpProgressPercent,
  unlockedZones,
  purchasedUpgrades,
  onNavigateRoom,
  dailyUnclaimedCount,
  onOpenDaily,
  onOpenCoinShop,
  shopAffordableCount = 0,
  onOpenCollection,
  onBackToMenu,
  onPlay,
  hubOrdersToast = null,
  pulsePlayButton = false,
  reconstruction,
  canDeliverReconstructionItem,
  onDeliverReconstructionItem,
  fame = null,
}: CafeHubScreenProps) {
  // Том отзывается на сданный предмет: иначе восстановление — молчаливый счётчик.
  const deliveredTotal = Object.values(reconstruction.itemsDelivered).reduce(
    (a, b) => a + (b ?? 0),
    0
  );
  const prevDeliveredRef = useRef(deliveredTotal);
  const [reconLine, setReconLine] = useState<string | null>(null);
  useEffect(() => {
    if (deliveredTotal <= prevDeliveredRef.current) {
      prevDeliveredRef.current = deliveredTotal;
      return;
    }
    prevDeliveredRef.current = deliveredTotal;
    const line = getFieldLine("reconstruction_deliver");
    if (!line) return;
    setReconLine(line.text);
    const t = window.setTimeout(() => setReconLine(null), 4200);
    return () => window.clearTimeout(t);
  }, [deliveredTotal]);

  const reconStage = getCurrentReconstructionStage(reconstruction);
  const reconDone = isReconstructionFullyComplete(reconstruction);
  const reconOrders = reconStage ? reconstructionOrdersProgress(reconstruction, reconStage) : null;
  const restoration = cafeRestoration(purchasedUpgrades);

  return (
    <div
      className="hub-screen ds-screen ds-screen-hub flex min-h-0 flex-col overflow-hidden"
    >
      <header className="ds-topbar">
        <button type="button" onClick={onBackToMenu} className="ds-pill-home shrink-0">
          {t("← Меню")}
        </button>
        <h1 className="ds-topbar-title">{t("Дом")}</h1>
        <motion.button
          type="button"
          whileTap={{ scale: 0.97 }}
          onClick={onPlay}
          data-tut="play"
          animate={
            pulsePlayButton
              ? { scale: [1, 1.04, 1] }
              : false
          }
          transition={pulsePlayButton ? { duration: 1.1, repeat: Infinity, ease: "easeInOut" } : undefined}
          className="ds-btn-primary shrink-0 px-3 py-2 text-[12px]"
        >
          {t("Играть")}
        </motion.button>
      </header>

      <div className="no-scrollbar scroll-touch-y min-h-0 flex-1 overflow-y-auto overscroll-contain px-3 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
        <div className="hub-body">
        <div className="hub-side">
        <FacadeHero restoration={restoration} />
        <div className="ds-card-peach mb-3">
          <div className="flex items-center justify-between gap-2">
            <div className="ds-stat-pill shrink-0">
              <Zap className="h-3 w-3 shrink-0" style={{ color: "var(--c-bluedark)" }} aria-hidden />
              <span className="tabular-nums">
                {energy}/{maxEnergy}
              </span>
            </div>
            <div className="flex min-w-0 flex-1 flex-col items-center px-1">
              <div className="mb-0.5 flex items-center gap-0.5">
                <Star className="h-2.5 w-2.5 shrink-0" style={{ color: "var(--c-golddark)" }} aria-hidden />
                <span className="text-[11px] font-medium" style={{ color: "var(--c-brown)" }}>
                  {t("Уровень")} {level}
                </span>
              </div>
              <div className="ds-progress w-full max-w-[140px]">
                <div
                  className="ds-progress__fill ds-progress__fill--gold"
                  style={{ width: `${Math.min(xpProgressPercent, 100)}%` }}
                />
              </div>
            </div>
            <div className="ds-stat-pill shrink-0">
              <Coins className="h-3 w-3 shrink-0" style={{ color: "var(--c-golddark)" }} aria-hidden />
              <span className="tabular-nums">{coins}</span>
            </div>
          </div>
        </div>

        <div className="ds-hub-util-grid mb-3">
          <button type="button" onClick={onOpenDaily} className="relative ds-hub-util-btn">
            {dailyUnclaimedCount > 0 ? (
              <span className="ds-badge absolute -right-0.5 -top-0.5 z-[1] min-w-[16px] px-1">{dailyUnclaimedCount}</span>
            ) : null}
            <ClipboardList className="h-5 w-5" style={{ color: "var(--c-rosedark)" }} aria-hidden />
            <span>{t("Задания")}</span>
          </button>
          <button
            type="button"
            disabled={!onOpenCoinShop}
            onClick={() => onOpenCoinShop?.()}
            className={`relative ds-hub-util-btn ${!onOpenCoinShop ? "cursor-not-allowed opacity-50" : ""}`}
            data-shop-affordable={shopAffordableCount}
          >
            {shopAffordableCount > 0 ? (
              <span className="ds-badge absolute -right-0.5 -top-0.5 z-[1] min-w-[16px] px-1">{shopAffordableCount}</span>
            ) : null}
            <Wrench className="h-5 w-5" style={{ color: "var(--c-rosedark)" }} aria-hidden />
            <span>{t("Улучшения")}</span>
          </button>
          <button
            type="button"
            disabled={!onOpenCollection}
            onClick={() => onOpenCollection?.()}
            className={`ds-hub-util-btn ${!onOpenCollection ? "cursor-not-allowed opacity-50" : ""}`}
          >
            <BookOpen className="h-5 w-5" style={{ color: "var(--c-rosedark)" }} aria-hidden />
            <span>{t("Коллекция")}</span>
          </button>
        </div>

        {fame ? (
          <div className="ds-card-peach mb-3" data-fame>
            <div className="mb-1 flex items-center gap-1.5">
              <Star className="h-4 w-4 shrink-0" style={{ color: "var(--c-golddark)" }} aria-hidden />
              <span className="text-[13px] font-bold" style={{ color: "var(--c-browndark)" }}>
                {t("Слава кафе")}{fame.stars > 0 ? t(" · звёзд: {stars}", { stars: fame.stars }) : ""}
              </span>
            </div>
            <p className="mb-2 text-[12px] font-medium leading-snug" style={{ color: "var(--c-brown)" }}>
              {t("Все комнаты готовы. Каждый заказ прибавляет славы, а за звезду — награда.")}
            </p>
            <div className="ds-progress mb-1 w-full">
              <div
                className="ds-progress__fill ds-progress__fill--gold"
                style={{ width: `${Math.min(100, (fame.orders / fame.goal) * 100)}%` }}
              />
            </div>
            <div className="flex justify-between text-[12px] font-medium tabular-nums" style={{ color: "var(--c-brown)" }}>
              <span>
                {t("Заказов:")} {fame.orders}/{fame.goal}
              </span>
              <span>{t("Звезда: +")}{fame.reward} {t("монет")}</span>
            </div>
          </div>
        ) : null}

        {reconStage && !reconDone ? (
          <div className="ds-card-peach mb-3">
            <div className="mb-1 flex items-center gap-1.5">
              <Wrench className="h-4 w-4 shrink-0" style={{ color: "var(--c-rosedark)" }} aria-hidden />
              <span className="text-[12px] font-medium" style={{ color: "var(--c-browndark)" }}>
                {reconStage.title}
              </span>
            </div>
            <p className="mb-2 text-[11px] font-medium leading-snug" style={{ color: "var(--c-brown)" }}>
              {reconStage.description}
            </p>

            {reconOrders ? (
              <>
                <div className="ds-progress mb-1 w-full">
                  <div
                    className="ds-progress__fill ds-progress__fill--green"
                    style={{
                      width: `${Math.min(100, (reconOrders.current / Math.max(1, reconOrders.target)) * 100)}%`,
                    }}
                  />
                </div>
                <div className="text-[11px] font-medium tabular-nums" style={{ color: "var(--c-brown)" }}>
                  {t("Заказов:")} {Math.min(reconOrders.current, reconOrders.target)}/{reconOrders.target}
                </div>
              </>
            ) : null}

            {reconStage.requirement.type === "items" ? (
              <>
                <div className="mb-2 flex flex-wrap items-center gap-2">
                  {reconStage.requirement.needs.map((need) => {
                    const left = reconstructionItemRemaining(reconstruction, reconStage, need.itemId);
                    const done = need.count - left;
                    return (
                      <div
                        key={need.itemId}
                        className="flex items-center gap-1 rounded-lg border border-[var(--c-peach2)] bg-[var(--c-cream)] px-1.5 py-1"
                      >
                        <ItemIcon itemId={need.itemId} size={22} />
                        <span
                          className="text-[11px] font-medium tabular-nums"
                          style={{ color: left === 0 ? "var(--c-greendark, #2E7D32)" : "var(--c-brown)" }}
                        >
                          {done}/{need.count}
                        </span>
                      </div>
                    );
                  })}
                </div>
                <button
                  type="button"
                  onClick={onDeliverReconstructionItem}
                  disabled={!canDeliverReconstructionItem}
                  className={`w-full ${canDeliverReconstructionItem ? "ds-btn-primary" : "ds-btn-secondary opacity-60"}`}
                >
                  {canDeliverReconstructionItem ? t("Сдать предмет") : t("Нужный предмет не найден на поле")}
                </button>
                {reconLine ? (
                  <div
                    className="mt-2 flex items-start gap-1.5 rounded-lg border px-2 py-1.5"
                    style={{ borderColor: "var(--c-peach2)", background: "var(--c-cream)" }}
                  >
                    <img
                      src={asset("/avatars/tom_proud.webp")}
                      alt=""
                      width={26}
                      height={26}
                      className="flex-shrink-0 rounded-full"
                    />
                    <p
                      className="text-[12px] font-medium leading-snug"
                      style={{ color: "var(--c-brown)" }}
                    >
                      {reconLine}
                    </p>
                  </div>
                ) : null}
              </>
            ) : null}

            <div className="mt-2 text-[11px] font-medium" style={{ color: "var(--c-muted)" }}>
              {t("Награда:")} {reconStage.rewardCoins} {t("монет ·")} {reconStage.rewardXp} {t("опыта")}
            </div>
          </div>
        ) : null}

        </div>
        <div className="hub-rooms-col">
        {/* Комнаты по актам истории; заголовок акта — только когда актов на хабе больше одного. */}
        {([1, 2, 3] as const)
          .filter((act) => HUB_ZONES.some((z) => z.act === act))
          .map((act, i, acts) => (
            <section key={act} className={i > 0 ? "mt-3" : undefined}>
              <p className="mb-1.5 text-center text-[11px] font-medium" style={{ color: "var(--c-muted)" }}>
                {acts.length > 1 ? ACT_TITLES[act] : t("Комнаты")}
              </p>
              <div className="hub-rooms pb-[env(safe-area-inset-bottom,12px)]">
                {HUB_ZONES.filter((z) => z.act === act).map((zone) => {
                  const key = progressZoneId(zone.id);
                  const isOpen = unlockedZones.includes(key);
                  const { bought: furnBought, total: furnTotal } = roomFurnitureProgress(zone.id, purchasedUpgrades);
                  const levelsLeft = Math.max(0, zone.unlockLevel - level);
                  const bg = getRoomVisual(zone.id)?.bgImage;
                  const done = furnTotal > 0 && furnBought >= furnTotal;
                  return (
                    <button
                      key={zone.id}
                      type="button"
                      disabled={!isOpen}
                      data-tut={`room-${zone.id}`}
                      onClick={() => onNavigateRoom(zone.id)}
                      className={`hub-room${isOpen ? "" : " hub-room--locked"}`}
                      aria-label={isOpen ? t("{displayName}, обставлено {furnBought} из {furnTotal}", { displayName: zone.displayName, furnBought, furnTotal }) : t("{displayName}, откроется на уровне {unlockLevel}", { displayName: zone.displayName, unlockLevel: zone.unlockLevel })}
                    >
                      <span className="hub-room__pic">
                        {bg ? <img src={asset(bg)} alt="" draggable={false} loading="lazy" /> : null}
                        {!isOpen ? (
                          <span className="hub-room__lock">
                            <Lock className="h-4 w-4" aria-hidden />
                            {t("Ур.")} {zone.unlockLevel}
                          </span>
                        ) : done ? (
                          <span className="hub-room__done">✓</span>
                        ) : null}
                      </span>
                      <span className="hub-room__name">{zone.displayName}</span>
                      {isOpen ? (
                        <span className="hub-room__progress">
                          <span className="ds-progress w-full">
                            <span
                              className="ds-progress__fill ds-progress__fill--green block"
                              style={{ width: `${furnTotal > 0 ? Math.min(100, (furnBought / furnTotal) * 100) : 0}%` }}
                            />
                          </span>
                          <span className="tabular-nums">
                            {furnBought}/{furnTotal}
                          </span>
                        </span>
                      ) : (
                        <span className="hub-room__hint">{levelsLeft > 0 ? t("ещё {levelsLeft} ур.", { levelsLeft }) : t("скоро")}</span>
                      )}
                    </button>
                  );
                })}
              </div>
            </section>
          ))}
        </div>
        </div>
      </div>

      {hubOrdersToast ? (
        <div
          className="flex-shrink-0 border-t px-3 py-2.5 text-center"
          style={{ borderColor: "var(--c-peach2)", background: "var(--c-cream)" }}
        >
          <p className="text-[11px] font-medium leading-snug" style={{ color: "var(--c-greendark)" }}>
            {hubOrdersToast}
          </p>
        </div>
      ) : null}

      <style>{`
        .no-scrollbar::-webkit-scrollbar { display: none; }
        .no-scrollbar { -ms-overflow-style: none; scrollbar-width: none; }
      `}</style>
    </div>
  );
}
