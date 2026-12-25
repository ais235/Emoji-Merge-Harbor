/**
 * Финал: вся мебель куплена — кафе восстановлено.
 *
 * Показывается один раз (localStorage `finaleShown`) на экране «Дом», поверх всего.
 * Фасад отреставрированного кафе на весь экран, короткий эпилог по одной реплике
 * от Лены, Тома и Веры. После финала игра продолжается: заказы идут, хаб пишет
 * «Кафе снова открыто!». Строки появляются по очереди, но кнопка доступна сразу —
 * эпилог можно не читать.
 */

import { publicAssetUrl as asset } from "../utils/assetUrl";

import { useBack } from "../utils/backButton";
import { t } from "../i18n";
const LINES: { who: string; file: string; text: string }[] = [
  { who: t("Лена"), file: "lena_happy", text: t("Все столики заняты. Бабушка, у нас получилось.") },
  { who: t("Том"), file: "tom_proud", text: t("Гирлянды развесил. Розы цветут. Я тут посижу, ладно?") },
  { who: t("Вера"), file: "guest_warm", text: t("Я испекла её пирог по той самой книжке. Гости просят ещё.") },
];

export default function FinaleScene({ onClose }: { onClose: () => void }) {
  useBack(true, onClose);
  return (
    <div className="finale" role="dialog" aria-modal="true" aria-labelledby="finale-title">
      <img className="finale__bg" src={asset("hub/facade-new.webp")} alt="" draggable={false} />
      <div className="finale__shade" />
      <div className="finale__card">
        <p className="finale__sup">{t("Кафе восстановлено")}</p>
        <h2 id="finale-title" className="finale__title">
          {t("Двери снова")}{" "}
          <br />
          <em>{t("открыты")}</em>
        </h2>
        <ul className="finale__lines">
          {LINES.map((l, i) => (
            <li key={l.who} style={{ animationDelay: `${0.6 + i * 0.7}s` }}>
              <img src={asset(`avatars/${l.file}.webp`)} alt="" />
              <span>
                <b>{l.who}</b>
                {l.text}
              </span>
            </li>
          ))}
        </ul>
        <button type="button" className="ds-btn-primary finale__btn" data-tut-fallback="1" onClick={onClose}>
          {t("Продолжить играть")}
        </button>
      </div>
    </div>
  );
}
