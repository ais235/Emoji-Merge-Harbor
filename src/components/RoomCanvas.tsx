/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */
import { Sparkles } from "lucide-react";
import type React from "react";

import { useEffect, useRef, useState } from "react";
import type { FurnitureLayer, RoomVisual } from "../story/roomData";
import { publicAssetUrl } from "../utils/assetUrl";


import { t } from "../i18n";
export type RoomCanvasEditorApi = {
  selectedUpgradeId: string | null;
  onSelectUpgradeId: (id: string | null) => void;
  onLayerPatch: (upgradeId: string, patch: Partial<FurnitureLayer>) => void;
};

/**
 * Ширина холста, под которую расставлена мебель (`layer.size` — px при этой ширине):
 * колонка 520 px минус поля. Размеры масштабируются от неё, иначе на узком телефоне
 * мебель выходила крупнее комнаты, а на широком — мельче.
 */
const LAYOUT_REF_WIDTH = 490;

/**
 * Позиции мебели (`layer.y`, %) расставлены в рамке 4:3, где фон 1408×768 вписан
 * по ширине и занимает полосу 13,6 %…86,4 % по высоте. Холст теперь повторяет
 * пропорции фона — без пустых полей, — а `y` пересчитывается из старой рамки.
 */
const BG_ASPECT = 1408 / 768;
const BG_SPAN_PCT = (100 * (4 / 3)) / BG_ASPECT;
const BG_TOP_PCT = (100 - BG_SPAN_PCT) / 2;
const toCanvasY = (y: number) => ((y - BG_TOP_PCT) / BG_SPAN_PCT) * 100;

function clamp(n: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, n));
}

type DragState = {
  upgradeId: string;
  pointerId: number;
  startClientX: number;
  startClientY: number;
  startX: number;
  startY: number;
};

export type RoomCanvasProps = {
  roomVisual: RoomVisual;
  layers: FurnitureLayer[];
  purchasedUpgrades: string[];
  sparkleNonce: number;
  /** Режим редактора: drag/selection, все слои видны как купленные */
  editor?: RoomCanvasEditorApi | undefined;
  /** Настроение комнаты (бесконечный режим): свет поверх всей сцены. */
  mood?: "morning" | "evening" | "garland" | null;
};

export default function RoomCanvas({
  roomVisual,
  layers,
  purchasedUpgrades,
  sparkleNonce,
  editor,
  mood = null,
}: RoomCanvasProps) {
  const [justBoughtId, setJustBoughtId] = useState<string | null>(null);
  const [sparkles, setSparkles] = useState<{ id: string; tx: string; ty: string }[]>([]);
  const [bgLoadFailed, setBgLoadFailed] = useState(false);
  const prevPurchasedRef = useRef<string[] | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<DragState | null>(null);
  const [scale, setScale] = useState(1);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const measure = () => setScale(el.clientWidth > 0 ? el.clientWidth / LAYOUT_REF_WIDTH : 1);
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    setBgLoadFailed(false);
  }, [roomVisual.bgImage]);

  useEffect(() => {
    const prev = prevPurchasedRef.current;
    const now = purchasedUpgrades;
    if (prev === null) {
      prevPurchasedRef.current = [...now];
      return;
    }
    const layerIds = new Set(layers.map((l) => l.upgradeId));
    const newly = now.filter((id) => !prev.includes(id) && layerIds.has(id));
    prevPurchasedRef.current = [...now];
    if (editor) return;
    if (!newly.length) return;
    const id = newly[newly.length - 1];
    setJustBoughtId(id);
    const t = window.setTimeout(() => setJustBoughtId(null), 600);
    return () => window.clearTimeout(t);
  }, [purchasedUpgrades, layers, editor]);

  useEffect(() => {
    if (sparkleNonce <= 0) return;
    const next = Array.from({ length: 5 }, (_, i) => ({
      id: `${sparkleNonce}-${i}`,
      tx: `${Math.round(Math.random() * 120 - 60)}px`,
      ty: `${Math.round(Math.random() * 120 - 60)}px`,
    }));
    setSparkles(next);
    const t = window.setTimeout(() => setSparkles([]), 600);
    return () => window.clearTimeout(t);
  }, [sparkleNonce]);

  const endDrag = () => {
    dragRef.current = null;
  };

  const handleLayerPointerDown = (e: React.PointerEvent, layer: FurnitureLayer) => {
    if (!editor) return;
    if (e.button !== 0 && e.pointerType !== "touch") return;
    e.preventDefault();
    e.stopPropagation();
    editor.onSelectUpgradeId(layer.upgradeId);
    dragRef.current = {
      upgradeId: layer.upgradeId,
      pointerId: e.pointerId,
      startClientX: e.clientX,
      startClientY: e.clientY,
      startX: layer.x,
      startY: layer.y,
    };
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  };

  const handleLayerPointerMove = (e: React.PointerEvent, layer: FurnitureLayer) => {
    if (!editor || !dragRef.current || dragRef.current.upgradeId !== layer.upgradeId) return;
    const el = containerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const dxPct = ((e.clientX - dragRef.current.startClientX) / rect.width) * 100;
    const dyPct = ((e.clientY - dragRef.current.startClientY) / rect.height) * BG_SPAN_PCT;
    editor.onLayerPatch(layer.upgradeId, {
      x: clamp(dragRef.current.startX + dxPct, 0, 100),
      y: clamp(dragRef.current.startY + dyPct, 0, 100),
    });
  };

  const handleLayerPointerUp = (e: React.PointerEvent, layer: FurnitureLayer) => {
    if (!editor || !dragRef.current || dragRef.current.upgradeId !== layer.upgradeId) return;
    try {
      (e.currentTarget as HTMLElement).releasePointerCapture(e.pointerId);
    } catch {
      /* already released */
    }
    endDrag();
  };

  const handleLayerPointerCancel = (_e: React.PointerEvent, layer: FurnitureLayer) => {
    if (!editor || !dragRef.current || dragRef.current.upgradeId !== layer.upgradeId) return;
    endDrag();
  };

  return (
    <div
      ref={containerRef}
      className={`room-canvas relative w-full overflow-hidden rounded-2xl${mood ? ` room-mood room-mood--${mood}` : ""}`}
      data-mood={mood ?? undefined}
      style={{
        // Пропорции держим всегда (раньше maxHeight ломал рамку, и проценты позиций плыли):
        // по высоте ограничиваем ширину, а не высоту.
        aspectRatio: `${BG_ASPECT}`,
        width: `min(100%, calc(var(--room-max-h, min(56dvh, 420px)) * ${BG_ASPECT}))`,
        marginInline: "auto",
        backgroundColor: roomVisual.bgColor,
        touchAction: editor ? "none" : undefined,
      }}
    >
      {roomVisual.bgImage && !bgLoadFailed ? (
        <img
          src={publicAssetUrl(roomVisual.bgImage)}
          alt=""
          className="pointer-events-none absolute inset-0 z-0 h-full w-full object-cover object-center"
          draggable={false}
          onError={() => setBgLoadFailed(true)}
        />
      ) : null}

      {mood === "garland" ? <Garland /> : null}

      {sparkles.length > 0 ? (
        <div
          className="pointer-events-none absolute left-1/2 top-1/2 z-20 -translate-x-1/2 -translate-y-1/2"
          aria-hidden
        >
          {sparkles.map((s) => (
            <span
              key={s.id}
              className="sparkle-particle absolute left-0 top-0 select-none leading-none"
              style={
                {
                  fontSize: 16,
                  "--tx": s.tx,
                  "--ty": s.ty,
                } as React.CSSProperties
              }
            >
              <Sparkles className="h-4 w-4" style={{ color: "var(--c-golddark)" }} />
            </span>
          ))}
        </div>
      ) : null}

      {layers.map((layer) => {
        const owned = editor || purchasedUpgrades.includes(layer.upgradeId);
        const justBought = !editor && justBoughtId === layer.upgradeId;
        const isSelected = Boolean(editor && editor.selectedUpgradeId === layer.upgradeId);

        const wrapClass = owned
          ? `room-layer-owned absolute flex flex-col items-center ${justBought ? "just-bought" : ""} ${editor && isSelected ? "rounded-lg ring-2 ring-blue-500 ring-offset-1" : ""}`
          : `room-layer-ghost absolute flex flex-col items-center${editor ? " cursor-pointer" : ""}`;

        const wrapStyle: React.CSSProperties = {
          left: `${layer.x}%`,
          top: `${toCanvasY(layer.y)}%`,
          transform: "translate(-50%, -50%)",
          fontSize: layer.imageSrc ? undefined : layer.size * scale,
          ...(owned ? { opacity: 1 } : { opacity: 0.2, filter: "grayscale(100%)" }),
          ...(editor ? { zIndex: isSelected ? 45 : 6, cursor: "grab" } : {}),
        };

        return (
          <div
            key={layer.upgradeId}
            className={wrapClass}
            style={wrapStyle}
            aria-label={!editor ? layer.label : undefined}
            title={
              editor
                ? t("Тащите или выберите и двигайте стрелками")
                : owned
                  ? undefined
                  : t("Купить в магазине ниже")
            }
            onPointerDown={(e) => handleLayerPointerDown(e, layer)}
            onPointerMove={(e) => handleLayerPointerMove(e, layer)}
            onPointerUp={(e) => handleLayerPointerUp(e, layer)}
            onPointerCancel={(e) => handleLayerPointerCancel(e, layer)}
          >
            {layer.imageSrc ? (
              <img
                src={publicAssetUrl(layer.imageSrc)}
                alt=""
                draggable={false}
                className="max-w-none select-none"
                style={{ width: layer.size * scale, height: "auto", display: "block" }}
              />
            ) : (
              <span className="select-none leading-none" aria-hidden>
                {layer.emoji}
              </span>
            )}
            {editor ? (
              <span
                className={`mt-0.5 max-w-[72px] text-center text-[11px] leading-tight ${
                  roomVisual.zoneId === "lounge" ? "text-amber-200/85" : "text-[#888]"
                }`}
                style={{ fontSize: 11 }}
              >
                {layer.label}
              </span>
            ) : null}
          </div>
        );
      })}

      <style>{`
        .room-layer-ghost { transition: opacity 0.2s ease; }
        .room-layer-ghost:hover { opacity: 0.4 !important; }
        .room-layer-owned { transition: opacity 0.4s ease, transform 0.4s ease; }
        .room-layer-owned.just-bought {
          animation: room-layer-pop 0.6s ease forwards;
        }
        @keyframes room-layer-pop {
          0% { transform: translate(-50%, -50%) scale(1.3); }
          100% { transform: translate(-50%, -50%) scale(1); }
        }
        @keyframes sparkle {
          0% { transform: translate(0, 0) scale(1); opacity: 1; }
          100% { transform: translate(var(--tx), var(--ty)) scale(0); opacity: 0; }
        }
        .sparkle-particle {
          animation: sparkle 0.6s ease-out forwards;
        }
      `}</style>
    </div>
  );
}


/**
 * Гирлянда настроения «Гирлянды»: две провисающие нити вдоль верха левой стены.
 * Левая высокая стена есть у всех 25 фонов (у уличных справа низкий забор), её верх —
 * от ~(13 %, 30 %) до угла ~(49 %, 4 %) кадра. Координаты — в пикселях фона 1408×768:
 * холст повторяет его пропорции, поэтому круги не сплющиваются.
 */
function Garland() {
  const A = [183, 236];
  const B = [690, 40];
  const M = [(A[0] + B[0]) / 2, (A[1] + B[1]) / 2];
  const loops: [number[], number[]][] = [
    [A, M],
    [M, B],
  ];
  const bulbs: { x: number; y: number; i: number }[] = [];
  const wires: string[] = [];
  for (const [p0, p2] of loops) {
    const c = [(p0[0] + p2[0]) / 2, (p0[1] + p2[1]) / 2 + 70];
    wires.push(`M${p0[0]},${p0[1]} Q${c[0]},${c[1]} ${p2[0]},${p2[1]}`);
    const n = 11;
    for (let k = 1; k < n; k++) {
      const t = k / n;
      const x = (1 - t) ** 2 * p0[0] + 2 * (1 - t) * t * c[0] + t ** 2 * p2[0];
      const y = (1 - t) ** 2 * p0[1] + 2 * (1 - t) * t * c[1] + t ** 2 * p2[1];
      bulbs.push({ x, y: y + 9, i: bulbs.length });
    }
  }
  return (
    <svg
      className="room-garland pointer-events-none absolute inset-0 z-[16] h-full w-full"
      viewBox="0 0 1408 768"
      aria-hidden
    >
      <defs>
        <filter id="garland-glow" x="-100%" y="-100%" width="300%" height="300%">
          <feGaussianBlur stdDeviation="7" />
        </filter>
      </defs>
      {wires.map((d) => (
        <path key={d} d={d} fill="none" stroke="#4a3426" strokeWidth="2.5" opacity="0.8" />
      ))}
      {bulbs.map((b) => {
        const color = ["#ffd27a", "#ff9fc4", "#9fe0ff", "#b8f0a0"][b.i % 4];
        return (
          <g key={b.i} className={b.i % 2 ? "garland-b garland-b--odd" : "garland-b"}>
            <circle cx={b.x} cy={b.y} r="16" fill={color} opacity="0.55" filter="url(#garland-glow)" />
            <circle cx={b.x} cy={b.y} r="6.5" fill={color} />
            <circle cx={b.x - 1.8} cy={b.y - 2} r="2.2" fill="#fffbe8" />
          </g>
        );
      })}
    </svg>
  );
}
