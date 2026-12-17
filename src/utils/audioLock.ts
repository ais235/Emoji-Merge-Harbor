/**
 * Замки звука: пока висит хоть один, ни музыка, ни эффекты не играют.
 *
 * Зачем отдельно от настроек «звук/музыка»: настройки — выбор игрока и живут в
 * localStorage, а замок — состояние площадки (идёт реклама, площадка поставила
 * игру на паузу). Снимает замок только тот, кто его поставил: возврат фокуса во
 * вкладку посреди ролика не должен включить музыку поверх рекламы.
 */

const locks = new Set<string>();
const listeners = new Set<() => void>();

export function setAudioLock(name: string, on: boolean): void {
  const had = locks.has(name);
  if (on === had) return;
  if (on) locks.add(name);
  else locks.delete(name);
  listeners.forEach((f) => f());
}

export function isAudioLocked(): boolean {
  return locks.size > 0;
}

export function audioLocks(): string[] {
  return [...locks];
}

export function onAudioLockChange(f: () => void): void {
  listeners.add(f);
}
