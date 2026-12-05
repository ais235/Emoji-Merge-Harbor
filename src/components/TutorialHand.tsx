/**
 * Рука-указатель обучения.
 *
 * Держится за цель покадрово (requestAnimationFrame), а не по событиям: цели двигаются
 * анимациями и сменой раскладки без всякого `resize`. Прячется, если цели нет на экране
 * или её закрыло окно — проверка `elementFromPoint` по центру цели.
 *
 * Для автотеста и для отладки цель помечается атрибутами: `data-tut-active` (нажать),
 * `data-tut-from` / `data-tut-to` (перетащить). Бот обучения умеет ровно это.
 *
 * Если основной цели нет, рука ищет запасную (`fallback`), а если и та закрыта —
 * кнопку открытого окна с `data-tut-fallback` (выбор в диалоге, «Забрать» бонуса):
 * так рука не пропадает, пока игрок не закроет окно, о котором обучение не знает.
 *
 * Слой целиком сквозной: «Пропустить обучение» живёт в справке «?», а не в подписи —
 * ссылка в подписи на низком окне ложилась на кнопки заказа.
 */

import { useEffect, useRef, useState } from "react";
import type { TutorialTarget, TutorialTargetBase } from "../tutorial";

interface Props {
  target: TutorialTarget | null;
}

type Pt = { x: number; y: number };
type Resolved =
  | { mode: "tap"; at: Pt; el: Element; caption: string }
  | { mode: "drag"; from: Pt; to: Pt; elFrom: Element; elTo: Element; caption: string };

const MARKS = ["data-tut-active", "data-tut-from", "data-tut-to"];

function center(el: Element): Pt | null {
  const r = el.getBoundingClientRect();
  if (r.width < 2 || r.height < 2) return null;
  const p = { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  if (p.x < 0 || p.y < 0 || p.x > window.innerWidth || p.y > window.innerHeight) return null;
  return p;
}

/** Цель видна и ничем не закрыта (рука и подпись сами сквозные: pointer-events:none). */
function visibleAt(el: Element): Pt | null {
  const p = center(el);
  if (!p) return null;
  const hit = document.elementFromPoint(p.x, p.y);
  if (!hit || !(el === hit || el.contains(hit))) return null;
  return p;
}

/**
 * Когда игрок сам крутил список или тянул пальцем. Рука подкручивает к цели только после паузы:
 * раньше она делала это каждый кадр, и список мебели в обучении нельзя было прокрутить вниз —
 * он прыгал обратно к «Купить» (отзыв игрока, 06.12.2026).
 */
let lastUserScroll = -Infinity;
const USER_SCROLL_PAUSE_MS = 4000;
if (typeof window !== "undefined") {
  const mark = () => { lastUserScroll = performance.now(); };
  for (const ev of ["wheel", "touchmove", "keydown"]) window.addEventListener(ev, mark, { passive: true, capture: true });
  // Перетаскивание полосы прокрутки мышью: колеса и касания нет, а список едет.
  window.addEventListener("pointerdown", (e) => {
    const t = e.target as Element | null;
    if (t && t.scrollHeight > t.clientHeight && e.offsetX > t.clientWidth) mark();
  }, { capture: true });
}

/** Цель внутри прокручиваемого поля и уехала за его край — подкрутить к ней. */
function bringIntoView(el: Element | null) {
  if (!el) return;
  if (performance.now() - lastUserScroll < USER_SCROLL_PAUSE_MS) return;
  let a = el.parentElement;
  while (a && a !== document.body) {
    const cs = getComputedStyle(a);
    if (/(auto|scroll)/.test(cs.overflowY + cs.overflowX) && (a.scrollHeight > a.clientHeight || a.scrollWidth > a.clientWidth)) {
      const r = el.getBoundingClientRect();
      const ar = a.getBoundingClientRect();
      if (r.top < ar.top || r.bottom > ar.bottom || r.left < ar.left || r.right > ar.right) {
        el.scrollIntoView({ block: "nearest", inline: "nearest" });
      }
      return;
    }
    a = a.parentElement;
  }
}

function resolveOne(t: TutorialTargetBase): Resolved | null {
  if (t.mode === "tap") {
    const el = document.querySelector(t.selector);
    bringIntoView(el);
    const at = el && visibleAt(el);
    return el && at ? { mode: "tap", at, el, caption: t.caption } : null;
  }
  const a = document.querySelector(t.from);
  const b = document.querySelector(t.to);
  bringIntoView(a);
  bringIntoView(b);
  const pa = a && visibleAt(a);
  const pb = b && visibleAt(b);
  return a && b && pa && pb ? { mode: "drag", from: pa, to: pb, elFrom: a, elTo: b, caption: t.caption } : null;
}

function resolve(t: TutorialTarget): Resolved | null {
  const main = resolveOne(t) ?? (t.fallback ? resolveOne(t.fallback) : null);
  if (main) return main;
  // Цель закрыта посторонним окном — ведём к его кнопке.
  for (const el of document.querySelectorAll("[data-tut-fallback]")) {
    const at = visibleAt(el);
    if (at) return { mode: "tap", at, el, caption: "" };
  }
  return null;
}

function clearMarks() {
  for (const m of MARKS) document.querySelectorAll(`[${m}]`).forEach((n) => n.removeAttribute(m));
}

export default function TutorialHand({ target }: Props) {
  const [state, setState] = useState<Resolved | null>(null);
  const [now, setNow] = useState(0);
  const lastKey = useRef("");

  useEffect(() => {
    if (!target) {
      clearMarks();
      setState(null);
      return;
    }
    let raf = 0;
    const tick = (t: number) => {
      const r = resolve(target);
      const key = r
        ? r.mode === "tap"
          ? `t${Math.round(r.at.x)},${Math.round(r.at.y)}`
          : `d${Math.round(r.from.x)},${Math.round(r.from.y)},${Math.round(r.to.x)},${Math.round(r.to.y)}`
        : "";
      if (key !== lastKey.current) {
        lastKey.current = key;
        clearMarks();
        if (r?.mode === "tap") r.el.setAttribute("data-tut-active", "1");
        if (r?.mode === "drag") {
          r.elFrom.setAttribute("data-tut-from", "1");
          r.elTo.setAttribute("data-tut-to", "1");
        }
        setState(r);
      }
      if (r?.mode === "drag") setNow(t);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(raf);
      clearMarks();
      lastKey.current = "";
    };
  }, [target]);

  if (!state) return null;

  let hand: Pt;
  if (state.mode === "tap") {
    hand = state.at;
  } else {
    // Цикл 1,6 с: пауза на старте, ведём, пауза на месте.
    const ph = (now % 1600) / 1600;
    const k = ph < 0.2 ? 0 : ph > 0.8 ? 1 : (ph - 0.2) / 0.6;
    const e = k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2;
    hand = { x: state.from.x + (state.to.x - state.from.x) * e, y: state.from.y + (state.to.y - state.from.y) * e };
  }
  const anchor = state.mode === "tap" ? state.at : state.to;
  const captionBelow = anchor.y < window.innerHeight * 0.6;

  return (
    <div className="tut-layer" aria-hidden={false}>
      {state.mode === "tap" ? <div className="tut-ripple" style={{ left: state.at.x, top: state.at.y }} /> : null}
      <div
        className={`tut-hand${state.mode === "tap" ? " tut-hand--tap" : ""}`}
        style={{ left: hand.x, top: hand.y }}
      >
        <svg viewBox="0 0 48 56" width="44" height="52" aria-hidden>
          <path
            d="M18 6c0-3 5-3 5 0v20l2-1V16c0-3 5-3 5 0v10l2-1v-6c0-3 5-3 5 0v8l2-1v-3c0-3 5-3 5 0v14c0 10-6 17-15 17h-3c-6 0-10-3-13-8L6 34c-2-3 2-6 5-3l7 7z"
            fill="#fffaf2"
            stroke="#6b4428"
            strokeWidth="2.6"
            strokeLinejoin="round"
          />
        </svg>
      </div>
      {state.caption ? (
        <div
          className="tut-caption"
          style={{
            left: Math.min(Math.max(anchor.x, 110), window.innerWidth - 110),
            top: captionBelow ? anchor.y + 56 : anchor.y - 56,
            transform: captionBelow ? "translate(-50%, 0)" : "translate(-50%, -100%)",
          }}
        >
          <span>{state.caption}</span>
        </div>
      ) : null}
    </div>
  );
}
