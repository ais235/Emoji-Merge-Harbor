/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */
import type React from "react";

/**
 * Сюжетные диалоги на экране «Дом»: тёмная VN-панель с бюстом и outline-кнопками.
 * Контракт без изменений: beat + onChoice(nextBeatId); onDismiss опционально.
 */

import { useEffect, useState } from "react";
import { useBack } from "../utils/backButton";
import type { StoryBeat } from "../story/storyData";
import { ZONE_PACKS } from "../content/zones";
import { publicAssetUrl } from "../utils/assetUrl";

import { t } from "../i18n";
interface NPCStyle {
  name: string;
  /** Префикс файлов портрета в public/avatars (vera использует портреты guest). */
  file: string;
  color: string;
  avatar: string;
  avatarFallback: string;
}

/** Свои персонажи; к ним добавляются персонажи из пакетов зон (`npcs`). */
const BASE_NPC_STYLE: Record<string, NPCStyle> = {
  lena: {
    name: t("Лена"),
    file: "lena",
    color: "#C96E4A",
    avatar: "/avatars/lena_neutral.webp",
    avatarFallback: "👩‍🍳",
  },
  tom: {
    name: t("Том"),
    file: "tom",
    color: "#4A7D9E",
    avatar: "/avatars/tom_neutral.webp",
    avatarFallback: "👨‍🔧",
  },
  guest: {
    name: t("Незнакомка"),
    file: "guest",
    color: "#8A6AAE",
    avatar: "/avatars/guest_neutral.webp",
    avatarFallback: "🎭",
  },
  vera: {
    name: t("Вера"),
    file: "guest",
    color: "#8A6AAE",
    avatar: "/avatars/guest_warm.webp",
    avatarFallback: "🎭",
  },
};

const NPC_STYLE: Record<string, NPCStyle> = {
  ...BASE_NPC_STYLE,
  ...Object.fromEntries(
    ZONE_PACKS.flatMap((p) => p.npcs ?? []).map((c) => [
      c.id,
      { name: c.name, file: c.id, color: c.color, avatar: `/avatars/${c.id}_neutral.webp`, avatarFallback: c.emoji },
    ]),
  ),
};

/** Эмоция аватара по id бита (нет записи → neutral). */
const BEAT_EMOTION: Partial<Record<string, string>> = {
  first_order: "happy",
  tom_garage: "sheepish",
  hall_done: "happy",
  kitchen_unlock: "happy",
  bedroom_unlock: "surprised",
  bathroom_unlock: "sheepish",
  guest_name: "nostalgic",
  guest_name_b: "nostalgic",
  terrace_unlock: "proud",
  office_unlock: "worried",
  office_letter: "nostalgic",
  lounge_unlock: "proud",
  secret_unlock: "surprised",
  secret_safe: "warm",
  garden_unlock: "warm",
  guest_mystery: "warm",
  // Акт 2 — улица. Только те лица, что есть на диске: Лена (happy/surprised/
  // worried), Том (proud/sheepish), Вера (nostalgic/warm) — иначе аватар
  // молча падает в neutral, и запись ничего не меняет.
  bakery_pages_b: "happy",
  bakery_done: "surprised",
  library_books: "surprised",
  library_books_b: "worried",
  library_done: "proud",
  fountain_unlock: "proud",
  flowers_unlock: "warm",
  workshop_unlock_b: "sheepish",
  workshop_photo: "nostalgic",
  workshop_done: "proud",
  music_club_vera: "nostalgic",
  music_club_done: "surprised",
  cinema_unlock: "worried",
  cinema_letter: "happy",
  cinema_letter_b: "warm",
  cinema_done: "proud",
  market_unlock: "happy",
  market_done: "warm",
  // Акт 3 — гавань.
  boathouse_unlock: "surprised",
  embankment_unlock: "happy",
  embankment_done: "surprised",
  pier_unlock: "proud",
  pier_letter_b: "surprised",
  pier_done: "happy",
  harbor_square_mayor: "proud",
  harbor_square_mayor_b: "warm",
  harbor_square_done: "happy",
  lighthouse_chest: "worried",
  lighthouse_chest_b: "nostalgic",
  lighthouse_night_photo: "happy",
  lighthouse_night_done_b: "proud",
};

function avatarSrc(npc: StoryBeat["npc"], beatId: string): string {
  const emotion = BEAT_EMOTION[beatId] ?? "neutral";
  return publicAssetUrl(`/avatars/${NPC_STYLE[npc].file}_${emotion}.webp`);
}

const FONT_UI = `"Nunito Variable", system-ui, -apple-system, "Segoe UI", sans-serif`;

const STYLES = `
  @keyframes dm-fade-in {
    from { opacity: 0; }
    to { opacity: 1; }
  }
  @keyframes dm-slide-up {
    from { transform: translateY(100%); opacity: 0; }
    to { transform: translateY(0); opacity: 1; }
  }

  .dm-overlay {
    position: fixed;
    inset: 0;
    z-index: 400;
    display: flex;
    align-items: flex-end;
    justify-content: center;
    background: rgba(0, 0, 0, 0.45);
    animation: dm-fade-in 0.2s ease forwards;
  }

  .dm-panel {
    width: min(100%, var(--app-content-max));
    max-width: 100%;
    box-sizing: border-box;
    background: rgba(22, 15, 8, 0.96);
    border-top: 2.5px solid var(--dm-color);
    display: flex;
    align-items: stretch;
    gap: 12px;
    padding-bottom: env(safe-area-inset-bottom, 10px);
    animation: dm-slide-up 0.3s cubic-bezier(.22,.68,0,1.1) forwards;
    min-height: 160px;
  }

  .dm-avatar {
    flex-shrink: 0;
    width: min(34vw, 118px);
    align-self: stretch;
    margin: 0;
    border-radius: 0;
    border: none;
    overflow: hidden;
    background: rgba(0, 0, 0, 0.15);
    display: flex;
    align-items: center;
    justify-content: center;
    font-size: 50px;
    line-height: 1;
  }
  .dm-avatar img {
    width: 100%;
    height: 100%;
    min-height: 100%;
    object-fit: cover;
    object-position: top center;
    display: block;
  }

  .dm-body {
    flex: 1;
    min-width: 0;
    padding: 14px 4px 16px 16px;
    display: flex;
    flex-direction: column;
    gap: 6px;
    justify-content: center;
  }

  .dm-name {
    font-size: 12px;
    font-weight: 700;
    letter-spacing: 0.09em;
    text-transform: uppercase;
    color: var(--dm-color);
    font-family: ${FONT_UI};
  }

  .dm-text {
    font-size: 15px;
    line-height: 1.55;
    color: rgba(255, 245, 235, 0.95);
    font-family: ${FONT_UI};
  }

  .dm-choices {
    display: flex;
    flex-direction: column;
    gap: 7px;
    margin-top: 8px;
  }

  .dm-choice {
    background: rgba(255, 255, 255, 0.07);
    border: 1.5px solid var(--dm-color);
    border-radius: 9px;
    padding: 10px 14px;
    min-height: 44px;
    font-size: 14px;
    font-weight: 600;
    color: rgba(255, 245, 235, 0.92);
    text-align: left;
    cursor: pointer;
    transition: background 0.14s;
    font-family: ${FONT_UI};
    width: 100%;
  }
  .dm-choice:hover,
  .dm-choice:active {
    background: rgba(255, 255, 255, 0.16);
  }

`;

export interface DialogModalProps {
  beat: StoryBeat;
  onChoice: (nextBeatId: string | null) => void;
  onDismiss?: () => void;
}

export default function DialogModal({ beat, onChoice, onDismiss }: DialogModalProps) {
  // Реплику с выбором «Назад» не закрывает: ответ меняет сюжет, пропустить его нельзя.
  useBack(true, () => {});
  const npc = NPC_STYLE[beat.npc];
  const [avatarBroken, setAvatarBroken] = useState(false);

  useEffect(() => {
    setAvatarBroken(false);
  }, [beat.id, beat.npc]);

  const hasChoices = Boolean(beat.choices && beat.choices.length > 0);

  const handleOverlayClick = () => {
    if (hasChoices) return;
    if (onDismiss) onDismiss();
    else onChoice(null);
  };

  return (
    <>
      <style>{STYLES}</style>
      <div
        className="dm-overlay"
        onClick={handleOverlayClick}
        role="dialog"
        aria-modal="true"
        aria-labelledby="story-dialog-name"
      >
        <div
          className="dm-panel"
          style={{ "--dm-color": npc.color } as React.CSSProperties}
          onClick={(e) => e.stopPropagation()}
        >
          <div className="dm-body">
            <div className="dm-name" id="story-dialog-name">
              {npc.name}
            </div>
            <div className="dm-text">{beat.text}</div>

            {hasChoices ? (
              <div className="dm-choices">
                {beat.choices.map((choice, i) => (
                  <button
                    key={i}
                    type="button"
                    className="dm-choice"
                    data-tut-fallback={i === 0 ? "1" : undefined}
                    onClick={() => onChoice(choice.nextBeatId)}
                  >
                    {choice.label}
                  </button>
                ))}
              </div>
            ) : null}
          </div>

          <div className="dm-avatar">
            {avatarBroken ? (
              <span className="flex h-full w-full items-center justify-center">{npc.name.charAt(0)}</span>
            ) : (
              <img
                src={avatarSrc(beat.npc, beat.id)}
                alt=""
                onError={() => setAvatarBroken(true)}
              />
            )}
          </div>
        </div>
      </div>
    </>
  );
}
