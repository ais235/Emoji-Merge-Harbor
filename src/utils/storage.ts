/**
 * Хранилище прогресса и настроек. Обычно — localStorage; в сборке под CrazyGames —
 * модуль данных их SDK: площадка требует целиком полагаться на него (и для гостя, и для
 * вошедшего игрока), он переносит прогресс между устройствами.
 *
 * API у обоих одинаковый и синхронный. Подменяет хранилище `bootCrazyGames`
 * (src/services/crazygames.ts) до загрузки самой игры — см. src/main.tsx.
 */
type Store = Pick<Storage, "getItem" | "setItem" | "removeItem">;

let external: Store | null = null;

export function setExternalStorage(s: Store): void {
  external = s;
}

export function isExternalStorage(): boolean {
  return external !== null;
}

/** Недоступное хранилище бросает исключение, как и localStorage: ловит вызывающий. */
export const store: Store = {
  getItem: (k) => (external ?? localStorage).getItem(k),
  setItem: (k, v) => (external ?? localStorage).setItem(k, v),
  removeItem: (k) => (external ?? localStorage).removeItem(k),
};
