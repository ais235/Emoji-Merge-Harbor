/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useLayoutEffect, useState } from "react";
import { adsAvailable } from "../services/AbstractAdService";
import { Home, Coins, Lock, PartyPopper, ArrowRight, Play, Wrench, Sun, Sunset, Sparkles, Lamp } from "lucide-react";
import { MOODS, endlessOf, isEndlessUnlocked, moodPrice, ownsMood, type MoodId } from "../endless";
import { publicAssetUrl } from "../utils/assetUrl";
import RoomCanvas from "../components/RoomCanvas";
import RoomLayoutEditorPanel from "../components/RoomLayoutEditorPanel";
import { HUB_ZONES, UPGRADES, affordableShopUpgrades } from "../progressionData";
import type { FurnitureLayer } from "../story/roomData";
import { getRoomVisual } from "../story/roomData";
import type { ActiveZone, ProgressionState } from "../types";
import { progressZoneId } from "../types";

import { t } from "../i18n";
function zoneTitle(z: ActiveZone): string {
  return HUB_ZONES.find((h) => h.id === z)?.displayName ?? t("Комната");
}

/**
 * Редактор раскладки — инструмент разработчика: только на dev-сервере (`npm run dev`) и с
 * ?roomEditor=1. В сборке `import.meta.env.DEV` = false, и редактор вырезается целиком.
 */
const ROOM_EDITOR =
  import.meta.env.DEV &&
  typeof window !== "undefined" &&
  new URLSearchParams(window.location.search).get("roomEditor") === "1";

export interface RoomScreenProps {
  activeZone: ActiveZone;
  progState: ProgressionState;
  onBack: () => void;
  onPurchaseUpgrade: (upgradeId: string) => void;
  onWatchAdCoins: () => void;
  adCoinsReward: number;
  adCoinsCooldownMs: number;
  purchaseSparkleNonce: number;
  /** Перейти в другую комнату (поздравление с готовой комнатой ведёт в следующую). */
  onOpenRoom: (zone: ActiveZone) => void;
  /** На поле — когда следующая комната ещё ждёт уровня. */
  onPlay: () => void;
  /** Открыть магазин улучшений — когда в комнате купить нечего, а монеты есть. */
  onOpenCoinShop?: () => void;
  /** Бесконечный режим: купить настроение комнате / включить купленное (null — обычный свет). */
  onBuyMood?: (zone: string, mood: MoodId) => void;
  onSetMood?: (zone: string, mood: MoodId | null) => void;
}

export default function RoomScreen({
  activeZone,
  progState,
  onBack,
  onPurchaseUpgrade,
  onWatchAdCoins,
  adCoinsReward,
  adCoinsCooldownMs,
  purchaseSparkleNonce,
  onOpenRoom,
  onPlay,
  onOpenCoinShop,
  onBuyMood,
  onSetMood,
}: RoomScreenProps) {
  const endless = endlessOf(progState.endless);
  const endlessOpen = isEndlessUnlocked(progState.purchasedUpgrades);
  const activeMood = endlessOpen ? (endless.active[activeZone] ?? null) : null;
  const pid = progressZoneId(activeZone);
  const inZone = UPGRADES.filter((u) => u.zone === pid);
  // Сначала то, что уже по уровню, дальше по уровню и цене: так в начале списка — что можно купить.
  const availableHere = inZone
    .filter((u) => !progState.purchasedUpgrades.includes(u.id))
    .sort((a, b) => a.requiredLevel - b.requiredLevel || a.cost - b.cost);
  const buyableHere = availableHere.some(
    (u) => progState.level >= u.requiredLevel && progState.coins >= u.cost && progState.unlockedZones.includes(u.zone)
  );
  const shopCount = affordableShopUpgrades(progState.coins, progState.level, progState.purchasedUpgrades);
  const purchasedHere = inZone
    .filter((u) => progState.purchasedUpgrades.includes(u.id))
    .sort((a, b) => a.requiredLevel - b.requiredLevel || a.name.localeCompare(b.name));

  const roomVisual = getRoomVisual(activeZone);
  const layers = roomVisual?.layers ?? [];
  const imageOf = new Map(layers.filter((l) => l.imageSrc).map((l) => [l.upgradeId, l.imageSrc!]));
  const placedCount = layers.filter((l) => progState.purchasedUpgrades.includes(l.upgradeId)).length;
  const totalLayers = layers.length;

  const [roomEditorOpen, setRoomEditorOpen] = useState(false);
  const [draftLayers, setDraftLayers] = useState<FurnitureLayer[] | null>(null);
  const [draftBgImage, setDraftBgImage] = useState("");
  const [selectedLayerId, setSelectedLayerId] = useState<string | null>(null);

  const syncDraftFromZone = useCallback(() => {
    const v = getRoomVisual(activeZone);
    if (!v) return;
    setDraftLayers(v.layers.map((l) => ({ ...l })));
    setDraftBgImage(v.bgImage ?? "");
    setSelectedLayerId(v.layers[0]?.upgradeId ?? null);
  }, [activeZone]);

  useLayoutEffect(() => {
    if (!roomEditorOpen) return;
    syncDraftFromZone();
  }, [activeZone, roomEditorOpen, syncDraftFromZone]);

  const toggleRoomEditor = () => {
    setRoomEditorOpen((prev) => {
      if (prev) setDraftLayers(null);
      return !prev;
    });
  };

  const onLayersReplace = useCallback((next: FurnitureLayer[]) => {
    setDraftLayers(next);
  }, []);

  const effectiveVisual =
    roomEditorOpen && roomVisual
      ? {
          ...roomVisual,
          bgImage: draftBgImage.trim() ? draftBgImage.trim() : undefined,
        }
      : roomVisual;

  const displayLayers =
    roomEditorOpen && draftLayers ? draftLayers : (roomVisual?.layers ?? []);
  const adCooldownSec = Math.ceil(adCoinsCooldownMs / 1000);
  const adCooldownLabel =
    adCooldownSec > 0
      ? `${Math.floor(adCooldownSec / 60)}:${String(adCooldownSec % 60).padStart(2, "0")}`
      : null;

  return (
    <div className="room-col ds-screen ds-screen-hub ds-screen-fill-viewport flex min-h-0 flex-col overflow-hidden p-2">
      <header className="ds-topbar -mx-2 -mt-2 mb-2 rounded-none px-2">
        <button type="button" onClick={onBack} className="ds-pill-home shrink-0 gap-1.5">
          <Home className="h-4 w-4 shrink-0" strokeWidth={2} aria-hidden />
          {t("Дом")}
        </button>
        <h1 className="ds-topbar-title">{zoneTitle(activeZone)}</h1>
        <div className="ds-stat-pill shrink-0" title={t("Монеты")}>
          <Coins className="h-3.5 w-3.5 shrink-0" style={{ color: "var(--c-golddark)" }} aria-hidden />
          <span className="truncate font-medium tabular-nums">{progState.coins}</span>
        </div>
      </header>

      {adsAvailable() ? (
      <section className="ds-card mb-2 p-3">
        <div className="mb-2 text-[12px] font-medium" style={{ color: "var(--c-brown)" }}>
          {t("Реклама")}
        </div>
        <button
          type="button"
          onClick={onWatchAdCoins}
          disabled={adCoinsCooldownMs > 0}
          className={`w-full py-2.5 text-[12px] font-bold ${
            adCoinsCooldownMs > 0 ? "ds-btn-secondary ds-btn-disabled" : "ds-btn-primary"
          }`}
        >
          {adCooldownLabel ? t("Доступно через {adCooldownLabel}", { adCooldownLabel }) : t("Смотреть рекламу и получить +{adCoinsReward} монет", { adCoinsReward })}
        </button>
      </section>
      ) : null}

      <div className="room-scene shrink-0">
      {totalLayers > 0 ? (
        <>
          <p className="mb-2 text-center text-[11px] font-medium" style={{ color: "var(--c-brown)" }}>
            {t("Обустроено:")} {placedCount} {t("из")} {totalLayers} {t("предметов")}
          </p>

          {ROOM_EDITOR ? (
            <div className="mb-2 flex justify-center">
              <button type="button" onClick={toggleRoomEditor} className="ds-btn-secondary min-h-0 py-2 text-[11px]">
                {roomEditorOpen ? t("Скрыть редактор раскладки") : t("Редактор раскладки")}
              </button>
            </div>
          ) : null}

          {ROOM_EDITOR && roomEditorOpen && roomVisual && draftLayers ? (
            <RoomLayoutEditorPanel
              roomVisual={roomVisual}
              draftLayers={draftLayers}
              onLayersReplace={onLayersReplace}
              draftBgImage={draftBgImage}
              onDraftBgImageChange={setDraftBgImage}
              selectedUpgradeId={selectedLayerId}
              onSelectUpgradeId={setSelectedLayerId}
            />
          ) : null}

          <div
            className="mb-3 w-full shrink-0 overflow-hidden rounded-[var(--ds-radius-card)] border p-1.5"
            style={{ background: "var(--c-peach)", borderColor: "var(--c-peach2)" }}
          >
            {effectiveVisual ? (
              <RoomCanvas
                roomVisual={effectiveVisual}
                layers={displayLayers}
                purchasedUpgrades={progState.purchasedUpgrades}
                sparkleNonce={purchaseSparkleNonce}
                mood={activeMood}
                editor={
                  ROOM_EDITOR && roomEditorOpen && draftLayers
                    ? {
                        selectedUpgradeId: selectedLayerId,
                        onSelectUpgradeId: setSelectedLayerId,
                        onLayerPatch: (upgradeId, patch) => {
                          setDraftLayers((prev) =>
                            prev
                              ? prev.map((l) =>
                                  l.upgradeId === upgradeId ? { ...l, ...patch } : l
                                )
                              : prev
                          );
                        },
                      }
                    : undefined
                }
              />
            ) : null}
          </div>
        </>
      ) : (
        <div
          className="mb-3 flex h-[220px] w-full shrink-0 items-center justify-center rounded-[var(--ds-radius-card)] border text-[12px] font-medium"
          style={{ background: "var(--c-peach)", borderColor: "var(--c-peach2)", color: "var(--c-muted)" }}
        >
          {t("Нет сцены для этой зоны")}
        </div>
      )}
      </div>

      <div className="room-list scroll-touch-y flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto pb-2">
        {purchasedHere.length > 0 ? (
          <section>
            <h2 className="mb-2 text-[11px] font-medium" style={{ color: "var(--c-muted)" }}>
              {t("Уже в комнате")}
            </h2>
            <ul className="flex flex-wrap gap-1.5">
              {purchasedHere.map((u) => (
                <li
                  key={u.id}
                  className="rounded-[var(--ds-radius-btn)] border px-2 py-1.5 text-[11px] font-medium"
                  style={{
                    background: "var(--c-peach)",
                    borderColor: "var(--c-peach2)",
                    color: "var(--c-browndark)",
                  }}
                >
                  <span style={{ color: "var(--c-green)" }}>✓</span> {u.name}
                </li>
              ))}
            </ul>
          </section>
        ) : null}

        {endlessOpen && onBuyMood && onSetMood ? (
          <MoodPicker
            zone={activeZone}
            coins={progState.coins}
            price={moodPrice(endless)}
            owns={(m) => ownsMood(endless, activeZone, m)}
            active={activeMood}
            onBuy={(m) => onBuyMood(activeZone, m)}
            onSet={(m) => onSetMood(activeZone, m)}
          />
        ) : null}

        {!buyableHere && shopCount > 0 && onOpenCoinShop ? (
          // В комнате купить нечего, а монеты лежат: туда, где их есть на что потратить.
          <button type="button" className="ds-card room-shop-hint mb-3 flex min-h-[48px] w-full items-center gap-2 text-left" onClick={onOpenCoinShop} data-room-shop-hint>
            <Wrench className="h-5 w-5 shrink-0" style={{ color: "var(--c-rosedark)" }} aria-hidden />
            <span className="flex-1 text-[13px] font-bold leading-snug" style={{ color: "var(--c-browndark)" }}>
              {t("Монет хватает на улучшения кафе:")} {shopCount}
            </span>
            <ArrowRight className="h-4 w-4 shrink-0" style={{ color: "var(--c-brown)" }} aria-hidden />
          </button>
        ) : null}

        <section>
          {availableHere.length > 0 ? (
            <h2 className="mb-2 text-[11px] font-medium" style={{ color: "var(--c-muted)" }}>
              {t("Купить")}
            </h2>
          ) : null}
          {availableHere.length === 0 ? (
            <RoomDoneCard activeZone={activeZone} level={progState.level} endlessOpen={endlessOpen} onOpenRoom={onOpenRoom} onPlay={onPlay} />
          ) : (
            // Две колонки с картинкой предмета: списком без картинок игрок не видел, что покупает (06.12.2026).
            <ul className="room-shop grid grid-cols-2 gap-2">
              {availableHere.map((u) => {
                const isUnlocked = progState.level >= u.requiredLevel;
                const canAfford = progState.coins >= u.cost;
                const zoneUnlocked = u.zone === "meta" || progState.unlockedZones.includes(u.zone);
                const canBuy = isUnlocked && canAfford && zoneUnlocked;
                const img = imageOf.get(u.id);

                return (
                  <li key={u.id} className="ds-card room-shop__card flex flex-col p-2">
                    <div className={`room-shop__pic${isUnlocked ? "" : " room-shop__pic--locked"}`}>
                      {img ? <img src={publicAssetUrl(img)} alt="" loading="lazy" draggable={false} /> : null}
                      {!isUnlocked ? (
                        <span className="room-shop__lock">
                          <Lock className="h-3.5 w-3.5" aria-hidden /> {t("Ур.")} {u.requiredLevel}
                        </span>
                      ) : null}
                    </div>
                    <div className="mt-1.5 text-[13px] font-bold leading-tight" style={{ color: "var(--c-browndark)" }}>
                      {u.name}
                    </div>
                    <p className="mt-0.5 text-[11px] font-medium leading-snug" style={{ color: "var(--c-brown)" }}>
                      {u.description}
                    </p>
                    <div className="mt-auto pt-1.5">
                      <button
                        type="button"
                        disabled={!canBuy}
                        data-tut={canBuy ? "buy" : undefined}
                        onClick={() => onPurchaseUpgrade(u.id)}
                        className={`flex h-11 w-full items-center justify-center gap-1 px-1 text-[13px] font-bold ${canBuy ? "ds-btn-primary" : "ds-btn-secondary ds-btn-disabled"}`}
                      >
                        {!zoneUnlocked ? (
                          t("Комната закрыта")
                        ) : !isUnlocked ? (
                          t("Нужен ур. {requiredLevel}", { requiredLevel: u.requiredLevel })
                        ) : (
                          <>
                            <Coins className="h-4 w-4 shrink-0" style={{ color: canBuy ? "#fff6dc" : "var(--c-golddark)" }} aria-hidden />
                            <span className="tabular-nums">{u.cost}</span>
                          </>
                        )}
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </div>

    </div>
  );
}

/**
 * Комната обставлена: поздравление и куда дальше. Раньше здесь была серая строка «Все улучшения
 * этой зоны уже куплены», и игрок не знал, что делать (отзыв 06.12.2026: «поздравление приятное
 * и предложение перейти к следующей комнате»).
 */
function RoomDoneCard({
  activeZone,
  level,
  endlessOpen,
  onOpenRoom,
  onPlay,
}: {
  activeZone: ActiveZone;
  level: number;
  endlessOpen: boolean;
  onOpenRoom: (zone: ActiveZone) => void;
  onPlay: () => void;
}) {
  const idx = HUB_ZONES.findIndex((z) => z.id === activeZone);
  const here = HUB_ZONES[idx];
  const next = idx >= 0 ? HUB_ZONES[idx + 1] : undefined;
  const nextOpen = next != null && level >= next.unlockLevel;
  return (
    <div className="room-done" data-room-done>
      <PartyPopper className="room-done__icon" aria-hidden />
      <p className="text-[17px] font-black leading-tight" style={{ color: "var(--c-browndark)" }}>
        {here?.displayName ?? t("Комната")} {t("— готово!")}
      </p>
      <p className="text-[13px] font-medium" style={{ color: "var(--c-brown)" }}>
        {t("Всё на своих местах. Гостям здесь уютно, как при бабушке.")}
      </p>
      {next == null ? (
        <>
          <p className="text-[13px] font-bold" style={{ color: "var(--c-greendark)" }}>{t("Это была последняя комната. Спасибо!")}</p>
          {endlessOpen ? (
            <p className="text-[13px] font-medium" style={{ color: "var(--c-browndark)" }}>
              {t("Кафе работает дальше: заказы приносят звёзды славы, а каждой комнате можно выбрать настроение.")}
            </p>
          ) : null}
        </>
      ) : nextOpen ? (
        <button type="button" className="ds-btn-primary room-done__btn" onClick={() => onOpenRoom(next.id)}>
          {t("Дальше:")} {next.displayName}
          <ArrowRight className="h-4 w-4 shrink-0" aria-hidden />
        </button>
      ) : (
        <>
          <p className="text-[13px] font-medium" style={{ color: "var(--c-browndark)" }}>
            {t("Следующая —")} <b>{next.displayName}</b>{t(", откроется на уровне")} {next.unlockLevel}
            {next.unlockLevel - level > 0 ? t(" (ещё {p0} ур.)", { p0: next.unlockLevel - level }) : ""}.
          </p>
          <button type="button" className="ds-btn-primary room-done__btn" onClick={onPlay}>
            <Play className="h-4 w-4 shrink-0" aria-hidden />
            {t("Играть")}
          </button>
        </>
      )}
    </div>
  );
}

const MOOD_ICON: Record<MoodId, typeof Sun> = { morning: Sun, evening: Sunset, garland: Sparkles };

/**
 * Настроение комнаты — бесконечный режим (src/endless.ts). Обычный свет бесплатный,
 * остальное покупается один раз и дальше переключается без платы.
 */
function MoodPicker({
  zone,
  coins,
  price,
  owns,
  active,
  onBuy,
  onSet,
}: {
  zone: string;
  coins: number;
  price: number;
  owns: (m: MoodId) => boolean;
  active: MoodId | null;
  onBuy: (m: MoodId) => void;
  onSet: (m: MoodId | null) => void;
}) {
  return (
    <section data-mood-picker={zone}>
      <h2 className="mb-2 text-[11px] font-medium" style={{ color: "var(--c-muted)" }}>
        {t("Настроение комнаты")}
      </h2>
      <div className="grid grid-cols-2 gap-2">
        <button
          type="button"
          onClick={() => onSet(null)}
          aria-pressed={active == null}
          className={`mood-btn ${active == null ? "mood-btn--on" : ""}`}
        >
          <Lamp className="h-5 w-5 shrink-0" aria-hidden />
          <span className="mood-btn__text">
            <b>{t("Обычный")}</b>
            <span>{t("Дневной свет")}</span>
          </span>
        </button>
        {MOODS.map((m) => {
          const Icon = MOOD_ICON[m.id];
          const owned = owns(m.id);
          const on = active === m.id;
          const affordable = coins >= price;
          return (
            <button
              key={m.id}
              type="button"
              onClick={() => (owned ? onSet(m.id) : onBuy(m.id))}
              aria-pressed={on}
              data-mood={m.id}
              className={`mood-btn ${on ? "mood-btn--on" : ""} ${!owned && !affordable ? "mood-btn--poor" : ""}`}
            >
              <Icon className="h-5 w-5 shrink-0" aria-hidden />
              <span className="mood-btn__text">
                <b>{m.label}</b>
                {owned ? (
                  <span>{m.hint}</span>
                ) : (
                  <span className="inline-flex items-center gap-1 tabular-nums">
                    <Coins className="h-3.5 w-3.5 shrink-0" style={{ color: "var(--c-golddark)" }} aria-hidden />
                    {price}
                  </span>
                )}
              </span>
            </button>
          );
        })}
      </div>
    </section>
  );
}
