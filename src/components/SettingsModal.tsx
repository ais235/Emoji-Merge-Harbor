/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useState } from "react";
import { X } from "lucide-react";

import { useBack } from "../utils/backButton";
import { track } from "../analytics";
import { analyticsOn, analyticsProvider, setAnalyticsConsent } from "../analyticsAdapters";
import { LANG, LANGS, setLang, t, type Lang } from "../i18n";

function changeLang(to: Lang) {
  if (to === LANG) return;
  track("language_change", { to });
  setLang(to);
}

export interface SettingsModalProps {
  open: boolean;
  onClose: () => void;
  soundOn: boolean;
  onSoundOnChange: (on: boolean) => void;
  musicOn: boolean;
  onMusicOnChange: (on: boolean) => void;
  onOpenPrivacy: () => void;
  onStatsChange: () => void;
}

/** Статистика: отозвать согласие так же легко, как дать. Только там, где она куда-то уходит. */
function StatsRow({ onOpenPrivacy, onStatsChange }: { onOpenPrivacy: () => void; onStatsChange: () => void }) {
  const [on, setOn] = useState(analyticsOn);
  return (
    <div data-stats-row>
      <ToggleRow
        label={t("Статистика игры")}
        hint={analyticsProvider() === "bytebrew" ? t("Только для игроков от 16 лет") : undefined}
        on={on}
        onChange={(v) => {
          setAnalyticsConsent(v);
          setOn(v);
          onStatsChange();
        }}
      />
      <button type="button" onClick={onOpenPrivacy} className="min-h-[44px] w-full text-center text-[13px] font-semibold text-[var(--c-brown)] underline">
        {t("Конфиденциальность")}
      </button>
    </div>
  );
}

/** Строка-переключатель: нажимается вся строка (≥ 44 px), а не только бегунок. */
function ToggleRow({ label, hint, on, onChange }: { label: string; hint?: string; on: boolean; onChange: (v: boolean) => void }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on ? "true" : "false"}
      onClick={() => onChange(!on)}
      className="flex min-h-[52px] w-full items-center justify-between gap-3 rounded-xl border border-[var(--c-peach2)] bg-[var(--c-peach)] px-3 py-2 text-left"
    >
      <span>
        <span className="block text-[15px] font-semibold text-[var(--c-browndark)]">{label}</span>
        {hint ? <span className="block text-[12px] text-[var(--c-brown)]">{hint}</span> : null}
      </span>
      <span
        className={`relative h-8 w-14 shrink-0 rounded-full transition-colors ${on ? "bg-[var(--c-green)]" : "bg-[var(--c-fog)]"}`}
        aria-hidden
      >
        <span
          className={`absolute top-1 h-6 w-6 rounded-full bg-[var(--c-cream)] shadow transition-transform ${on ? "left-7" : "left-1"}`}
        />
      </span>
    </button>
  );
}

export default function SettingsModal({
  open,
  onClose,
  soundOn,
  onSoundOnChange,
  musicOn,
  onMusicOnChange,
  onOpenPrivacy,
  onStatsChange,
}: SettingsModalProps) {
  useBack(open, onClose);
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-[110] flex items-center justify-center bg-[rgba(92,61,34,0.45)] p-3"
      role="dialog"
      aria-modal="true"
      aria-labelledby="settings-title"
      onClick={onClose}
    >
      <div
        className="modal-pop-in flex max-h-full w-full max-w-[340px] flex-col rounded-2xl border-2 border-[var(--c-peach2)] bg-[var(--c-cream)] shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex shrink-0 items-center justify-between border-b border-[var(--c-peach2)] py-1 pl-4 pr-1">
          <h2 id="settings-title" className="text-[17px] font-bold text-[var(--c-browndark)]">
            {t("Настройки")}
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="flex h-11 w-11 items-center justify-center rounded-lg text-[var(--c-brown)] active:bg-[var(--c-peach)]"
            aria-label={t("Закрыть")}
          >
            <X className="h-5 w-5" />
          </button>
        </div>
        {/* Содержимое прокручивается, заголовок с крестиком — всегда на виду. */}
        <div className="min-h-0 space-y-2 overflow-y-auto p-3">
          <ToggleRow label={t("Звук")} on={soundOn} onChange={onSoundOnChange} />
          <ToggleRow label={t("Музыка")} on={musicOn} onChange={onMusicOnChange} />
          <div className="rounded-xl border border-[var(--c-peach2)] bg-[var(--c-peach)] px-3 py-2" data-lang-picker>
            <span className="block pb-1.5 text-[15px] font-semibold text-[var(--c-browndark)]">{t("Язык")}</span>
            <div className="grid grid-cols-2 gap-2">
              {LANGS.map((l) => (
                <button
                  key={l.id}
                  type="button"
                  data-lang={l.id}
                  aria-pressed={LANG === l.id ? "true" : "false"}
                  lang={l.html}
                  onClick={() => changeLang(l.id)}
                  className={`min-h-[44px] rounded-lg border-2 text-[15px] font-semibold ${
                    LANG === l.id
                      ? "border-[var(--c-green)] bg-[var(--c-cream)] text-[var(--c-browndark)]"
                      : "border-[var(--c-peach2)] bg-[var(--c-cream)] text-[var(--c-brown)]"
                  }`}
                >
                  {l.label}
                </button>
              ))}
            </div>
          </div>
          {analyticsProvider() ? <StatsRow onOpenPrivacy={onOpenPrivacy} onStatsChange={onStatsChange} /> : null}
          {/*
            Титры. Указывать авторов музыки лицензии не требуют — ни Pixabay, ни CC0, —
            но автор CC0-трека просит об этом в описании, и площадке проще, когда
            источник виден прямо в игре. Полный список прав — docs/music-licenses.md.
          */}
          <p className="pt-1 text-center text-[11px] leading-snug text-[var(--c-brown)]">
            {t("Музыка: Lofi_Music_Library, Playlistsons (Pixabay), Alex McCulloch (CC0)")}
          </p>
          {/*
            Графика сгенерирована в проекте по своим промптам. Генератор ставил на
            спрайт-листы подпись «Made with AI», а нарезчик срезает её вместе с верхней
            полосой листа — значит, объявить генерацию надо отдельно. Полное описание
            происхождения — docs/art-licenses.md.
          */}
          <p className="text-center text-[11px] leading-snug text-[var(--c-brown)]">
            {t("Графика сгенерирована ИИ по промптам автора")}
          </p>
          <p className="text-center text-[12px] text-[var(--c-brown)]">{t("Версия")} {__APP_VERSION__}</p>
        </div>
      </div>
    </div>
  );
}
