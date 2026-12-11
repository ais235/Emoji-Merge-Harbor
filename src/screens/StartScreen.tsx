
import { t } from "../i18n";/**
 * Стартовый экран: типографика Playfair Display + Lora, портрет Лены (public/avatars/lena_neutral.webp).
 */


export interface StartScreenSaveInfo {
  level: number;
  zoneName: string;
  energy: number;
  maxEnergy: number;
  hasSave: boolean;
}

export interface StartScreenProps {
  saveInfo: StartScreenSaveInfo;
  /** Минут с последнего сохранения; показывается при hasSave */
  saveAgeMinutes: number | null;
  onContinue: () => void;
  onNewGame: () => void;
  onSettings: () => void;
}

export default function StartScreen({
  saveInfo,
  saveAgeMinutes,
  onContinue,
  onNewGame,
  onSettings,
}: StartScreenProps) {
  const saveAgeText =
    saveInfo.hasSave && saveAgeMinutes != null
      ? saveAgeMinutes < 1
        ? t("Сохранено только что")
        : t("Сохранено {p0} мин назад", { p0: Math.round(saveAgeMinutes) })
      : null;


  return (
    <div className="ss-root">
      <div className="ss-bg" aria-hidden />
      <div className="ss-deco-1" aria-hidden />
      <div className="ss-deco-2" aria-hidden />
      <div className="ss-topline" aria-hidden />

      <div
        className="ss-screen"
      >
        <div className="ss-intro-stack">
          <div className="ss-portrait">
            <img
              src={`${import.meta.env.BASE_URL}avatars/lena_neutral.webp`}
              alt={t("Лена")}
              onError={(e) => {
                (e.target as HTMLImageElement).style.display = "none";
              }}
            />
          </div>
          <div className="ss-header">
            {/* Названия игры в интерфейсе нет: оно живёт только в <title> и на площадке. */}
            <div className="ss-sup">{t("кафе бабушки ждёт")}</div>
            <div className="ss-ornament">✦</div>
            <div className="ss-title">
              {t("Добро")}
              <br />
              <em>{t("пожаловать")}</em>
            </div>
            <div className="ss-tagline">{t("История одного маленького места")}</div>
          </div>
        </div>

        <div className="ss-actions-stack">
          <div className="ss-buttons">
            {saveInfo.hasSave ? (
              <button type="button" className="ss-btn ss-btn-primary" onClick={onContinue}>
                {t("Продолжить →")}
                <span className="ss-btn-sub">
                  {t("Уровень")} {saveInfo.level} · {saveInfo.zoneName} · {saveInfo.energy}/{saveInfo.maxEnergy} {t("энергии")}
                </span>
                {saveAgeText ? <span className="ss-btn-save-age">{saveAgeText}</span> : null}
              </button>
            ) : (
              <button type="button" className="ss-btn ss-btn-primary" onClick={onNewGame}>
                {t("Начать игру →")}
              </button>
            )}
            <div className={`ss-btn-row${!saveInfo.hasSave ? " ss-btn-row--solo" : ""}`}>
              {saveInfo.hasSave ? (
                <button type="button" className="ss-btn ss-btn-secondary" onClick={onNewGame}>
                  {t("Новая игра")}
                </button>
              ) : null}
              <button type="button" className="ss-btn ss-btn-secondary" onClick={onSettings}>
                {t("Настройки")}
              </button>
            </div>
          </div>

          <div className="ss-footer">{t("Версия")} {__APP_VERSION__}</div>
        </div>
      </div>
    </div>
  );
}