/**
 * Фасад кафе на хабе — ремонт этапами, а не плавным наложением.
 *
 * Пять картинок одного кадра (совпадают по пикселям): запущенное кафе, сняты доски и вымыта
 * витрина, покрашены стены / новая маркиза и вывеска, цветы и свет внутри, столики у входа.
 * Этап = доля купленной мебели по всем комнатам: 0–24% → 0, 25% → 1, 50% → 2, 75% → 3,
 * 100% → 4. Полупрозрачного «призрака» между этапами нет: каждая вещь либо есть, либо нет.
 *
 * Новый этап игрок видит переходом: хаб помнит последний показанный (`localStorage.facadeStageSeen`),
 * открывается на нём и через полсекунды проявляет новый со вспышкой и плашкой «Новый этап ремонта!».
 */
import { store } from "../utils/storage";
import { useEffect, useState } from "react";
import { publicAssetUrl as asset } from "../utils/assetUrl";

import { t } from "../i18n";
export const FACADE_STAGES = ["facade-old", "facade-s1", "facade-s2", "facade-s3", "facade-new"] as const;
export const FACADE_STAGE_SEEN_KEY = "facadeStageSeen";

export function facadeStage(restoration: number): number {
  if (restoration >= 1) return 4;
  return Math.max(0, Math.min(3, Math.floor(restoration * 4 + 1e-9)));
}

function readSeen(fallback: number): number {
  try {
    const raw = store.getItem(FACADE_STAGE_SEEN_KEY);
    if (raw === null) return fallback;
    const n = Number(raw);
    return Number.isFinite(n) ? Math.max(0, Math.min(4, n)) : fallback;
  } catch {
    return fallback;
  }
}

function writeSeen(stage: number): void {
  try {
    store.setItem(FACADE_STAGE_SEEN_KEY, String(stage));
  } catch {
    /* ignore */
  }
}

/**
 * Фасад под заказами на широком ПК: там под ними пустовала половина окна. Только картинка —
 * показывает последний этап, который игрок уже видел в кафе, и новый не «съедает».
 */
export function FacadeScene({ restoration }: { restoration: number }) {
  const stage = facadeStage(restoration);
  const [shown] = useState(() => Math.min(readSeen(stage), stage));
  return (
    <div className="game-scene" aria-hidden data-game-scene={shown}>
      <img src={asset(`hub/${FACADE_STAGES[shown]}.webp`)} alt="" draggable={false} loading="lazy" />
    </div>
  );
}

export default function FacadeHero({ restoration }: { restoration: number }) {
  const stage = facadeStage(restoration);
  // Первый заход без записи — показываем текущий этап без перехода.
  const [from, setFrom] = useState(() => Math.min(readSeen(stage), stage));
  const [revealed, setRevealed] = useState(() => readSeen(stage) >= stage);
  const [celebrate, setCelebrate] = useState(false);

  useEffect(() => {
    if (from >= stage) {
      writeSeen(stage);
      setRevealed(true);
      return;
    }
    setRevealed(false);
    const t1 = window.setTimeout(() => {
      setRevealed(true);
      setCelebrate(true);
      writeSeen(stage);
    }, 500);
    const t2 = window.setTimeout(() => setFrom(stage), 2000);
    return () => {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
    };
  }, [stage, from]);

  useEffect(() => {
    if (!celebrate) return;
    const t = window.setTimeout(() => setCelebrate(false), 3200);
    return () => window.clearTimeout(t);
  }, [celebrate]);

  const chip =
    restoration >= 1
      ? t("Кафе снова открыто!")
      : celebrate
        ? t("Новый этап ремонта!")
        : t("Кафе восстановлено на {p0}%", { p0: Math.round(restoration * 100) });

  return (
    <div className={`hub-hero mb-3${celebrate ? " hub-hero--celebrate" : ""}`} data-facade-stage={revealed ? stage : from}>
      <img src={asset(`hub/${FACADE_STAGES[from]}.webp`)} alt="" draggable={false} />
      {from !== stage ? (
        <img
          src={asset(`hub/${FACADE_STAGES[stage]}.webp`)}
          alt=""
          draggable={false}
          style={{ opacity: revealed ? 1 : 0 }}
        />
      ) : null}
      <div className="hub-hero__chip">{chip}</div>
    </div>
  );
}
