import { useLayoutEffect, useRef, useState } from "react";

/**
 * Общий тост поверх всех экранов. Раньше он стоял у верхнего края окна и после
 * покупки накрывал «Дом» и счётчик монет в шапке (оценка 06.12.2026). Теперь он
 * держится под нижним краем видимой шапки экрана: шапки у экранов разной высоты,
 * а в ландшафте шапка поля уходит в левую колонку, поэтому край ищется покадрово,
 * пока тост на экране, а не один раз.
 */
const ANCHORS = ".ds-topbar, .game-head";

function anchorBottom(): number {
  let best = 0;
  for (const el of document.querySelectorAll<HTMLElement>(ANCHORS)) {
    const r = el.getBoundingClientRect();
    if (r.width === 0 || r.height === 0 || r.bottom <= 0 || r.top >= window.innerHeight) continue;
    // Шапка самого верхнего видимого экрана; модальные окна своих .ds-topbar не имеют.
    if (r.top < 4 && r.bottom > best) best = r.bottom;
  }
  return best;
}

export default function ToastBar({ text }: { text: string }) {
  const [top, setTop] = useState(() => anchorBottom());
  const raf = useRef(0);

  useLayoutEffect(() => {
    const tick = () => {
      const next = anchorBottom();
      setTop((prev) => (Math.abs(prev - next) > 0.5 ? next : prev));
      raf.current = requestAnimationFrame(tick);
    };
    tick();
    return () => cancelAnimationFrame(raf.current);
  }, []);

  return (
    <div
      className="pointer-events-none fixed inset-x-0 z-[200] flex justify-center px-3"
      style={{ top: `calc(${Math.round(top)}px + 6px)`, paddingTop: top > 0 ? 0 : "env(safe-area-inset-top)" }}
    >
      <p
        className="ds-card max-w-[min(100%,var(--app-content-max))] text-[12px] font-medium leading-snug shadow-lg"
        style={{ color: "var(--c-browndark)" }}
        role="status"
        data-toast
      >
        {text}
      </p>
    </div>
  );
}
