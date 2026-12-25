/**
 * Системная кнопка (жест) «Назад» в сборке для Android. Без обработчика она закрывает игру
 * с любого экрана — и посреди открытого окна тоже.
 *
 * Открытые окна складываются в стопку: «Назад» закрывает верхнее. Стопка пуста — решает
 * экран (App: поле, комната, коллекция → «Дом» → меню → свернуть).
 */
import { useEffect, useRef } from "react";

declare const __ANDROID__: boolean;

const stack: { run: () => void }[] = [];

/** Пока `active`, «Назад» вызывает `fn`. Вызывать до ранних `return` компонента. */
export function useBack(active: boolean, fn: () => void): void {
  const ref = useRef(fn);
  ref.current = fn;
  useEffect(() => {
    if (!active) return;
    const entry = { run: () => ref.current() };
    stack.push(entry);
    return () => {
      const i = stack.indexOf(entry);
      if (i >= 0) stack.splice(i, 1);
    };
  }, [active]);
}

/** Закрыть верхнее окно; false — закрывать нечего. */
export function goBack(): boolean {
  const top = stack[stack.length - 1];
  top?.run();
  return !!top;
}

/** `onScreen` возвращает false, когда уходить уже некуда, — тогда игра сворачивается. */
export function listenBackButton(onScreen: () => boolean): () => void {
  if (typeof __ANDROID__ === "undefined" || !__ANDROID__) return () => {};
  let off: (() => void) | null = null;
  let gone = false;
  void import("@capacitor/app").then(async ({ App }) => {
    const h = await App.addListener("backButton", () => {
      if (!goBack() && !onScreen()) void App.minimizeApp();
    });
    if (gone) void h.remove();
    else off = () => void h.remove();
  });
  return () => {
    gone = true;
    off?.();
  };
}
