/**
 * Вопрос о статистике и страница «Конфиденциальность». Появляются только в сборках, где
 * аналитика уходит наружу (src/analyticsAdapters.ts); в остальных их нет.
 *
 * Вопрос — плашка внизу «Дома» после обучения: не перебивает первый заход и не запирает
 * игру (CrazyGames просит заметку, а не окно на весь экран). Обе кнопки одинаковы: отказ
 * не должен быть труднее согласия.
 */
import { X } from "lucide-react";
import { analyticsPlayerId, analyticsProvider } from "../analyticsAdapters";
import { useBack } from "../utils/backButton";
import { t } from "../i18n";
import { IDS } from "../services/platform";

export function ConsentBar({ onAnswer, onDetails }: { onAnswer: (yes: boolean) => void; onDetails: () => void }) {
  const btn = "min-h-[44px] flex-1 rounded-lg border-2 border-[var(--c-peach2)] bg-[var(--c-cream)] px-2 text-[15px] font-semibold text-[var(--c-browndark)]";
  return (
    <div className="fixed inset-x-0 bottom-0 z-[70] flex justify-center p-2" data-consent-bar>
      <div
        role="region"
        aria-label={t("Статистика игры")}
        className="modal-pop-in max-h-[calc(100dvh-16px)] w-full max-w-[460px] overflow-y-auto rounded-2xl border-2 border-[var(--c-peach2)] bg-[var(--c-peach)] p-3 shadow-xl"
      >
        <p className="text-[15px] font-bold text-[var(--c-browndark)]">{t("Можно собирать статистику игры?")}</p>
        <p className="mt-1 text-[13px] leading-snug text-[var(--c-brown)]">
          {t("Так мы видим, где игра слишком сложная. Имя и почту не собираем. Только для игроков от 16 лет.")}
        </p>
        <button type="button" onClick={onDetails} className="min-h-[44px] text-[13px] font-semibold text-[var(--c-brown)] underline">
          {t("Что именно собирается")}
        </button>
        <div className="flex gap-2">
          <button type="button" data-consent="no" onClick={() => onAnswer(false)} className={btn}>
            {t("Нет")}
          </button>
          <button type="button" data-consent="yes" onClick={() => onAnswer(true)} className={btn}>
            {t("Можно")}
          </button>
        </div>
      </div>
    </div>
  );
}

export function PrivacyModal({ onClose }: { onClose: () => void }) {
  useBack(true, onClose);
  const bytebrew = analyticsProvider() === "bytebrew";
  const id = analyticsPlayerId();
  const lines = [
    t("Прогресс и настройки хранятся на устройстве, а после входа на площадку — в аккаунте на ней."),
    bytebrew
      ? t("С твоего разрешения игра отправляет сервису ByteBrew (США) случайный номер игрока, события игры (обучение, уровни, заказы, энергия, реклама), язык, размер окна и версию игры. Как любой сайт, сервис видит IP-адрес и браузер.")
      : t("Игра отправляет счётчику площадки Y8 события игры (обучение, уровни, заказы, энергия, реклама) и язык. Имя и почту мы не отправляем."),
    t("Мы смотрим на общие цифры: где игра слишком сложная и возвращаются ли игроки. Для рекламы эти данные мы не используем."),
    ...(bytebrew ? [t("ByteBrew хранит данные не дольше 24 месяцев.")] : []),
    t("Отправку можно выключить в настройках в любой момент."),
    t("Рекламу показывает площадка — по своей политике конфиденциальности."),
  ];
  return (
    <div
      className="fixed inset-0 z-[120] flex items-center justify-center bg-[rgba(92,61,34,0.45)] p-3"
      role="dialog"
      aria-modal="true"
      aria-labelledby="privacy-title"
      onClick={onClose}
    >
      <div
        className="modal-pop-in flex max-h-full w-full max-w-[420px] flex-col rounded-2xl border-2 border-[var(--c-peach2)] bg-[var(--c-cream)] shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex shrink-0 items-center justify-between border-b border-[var(--c-peach2)] py-1 pl-4 pr-1">
          <h2 id="privacy-title" className="text-[17px] font-bold text-[var(--c-browndark)]">
            {t("Конфиденциальность")}
          </h2>
          <button type="button" onClick={onClose} className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-[var(--c-brown)] active:bg-[var(--c-peach)]" aria-label={t("Закрыть")}>
            <X className="h-5 w-5" />
          </button>
        </div>
        <div className="min-h-0 space-y-2 overflow-y-auto p-4 text-[13px] leading-snug text-[var(--c-brown)]">
          {lines.map((l) => (
            <p key={l}>{l}</p>
          ))}
          {IDS.privacyContact ? (
            <p>
              {t("Вопросы и удаление данных:")} <span className="select-text break-all font-semibold">{IDS.privacyContact}</span>
            </p>
          ) : null}
          {bytebrew && id && IDS.privacyContact ? (
            <p>
              {t("Номер игрока — укажи его в письме, пока статистика включена:")} <span data-code className="select-text break-all font-semibold">{id}</span>
            </p>
          ) : null}
        </div>
      </div>
    </div>
  );
}
