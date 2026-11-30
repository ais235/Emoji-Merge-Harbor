/**
 * Финал: вся мебель куплена — кафе восстановлено.
 *
 * Показывается один раз (localStorage `finaleShown`) на экране «Дом», поверх всего.
 * Фасад отреставрированного кафе на весь экран, короткий эпилог по одной реплике
 * от Лены, Тома и Веры. После финала игра продолжается: заказы идут, хаб пишет
 * «Кафе снова открыто!». Строки появляются по очереди, но кнопка доступна сразу —
 * эпилог можно не читать.
 */

const asset = (path: string) => `${import.meta.env.BASE_URL}${path.replace(/^\/+/, "")}`;

const LINES: { who: string; file: string; text: string }[] = [
  { who: "Лена", file: "lena_happy", text: "Все столики заняты. Бабушка, у нас получилось." },
  { who: "Том", file: "tom_proud", text: "Гирлянды развесил. Розы цветут. Я тут посижу, ладно?" },
  { who: "Вера", file: "guest_warm", text: "Я испекла её пирог по той самой книжке. Гости просят ещё." },
];

export default function FinaleScene({ onClose }: { onClose: () => void }) {
  return (
    <div className="finale" role="dialog" aria-modal="true" aria-labelledby="finale-title">
      <img className="finale__bg" src={asset("hub/facade-new.webp")} alt="" draggable={false} />
      <div className="finale__shade" />
      <div className="finale__card">
        <p className="finale__sup">Кафе восстановлено</p>
        <h2 id="finale-title" className="finale__title">
          Двери снова{" "}
          <br />
          <em>открыты</em>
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
          Продолжить играть
        </button>
      </div>
    </div>
  );
}
