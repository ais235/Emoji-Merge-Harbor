/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { UserRound } from "lucide-react";
import { useEffect, useState } from "react";
import { Coins } from "lucide-react";
import { ItemIcon } from "./ItemIcon";
import { publicAssetUrl } from "../utils/assetUrl";
import {
  orderAllRemainingSatisfiedFromGrid,
  orderReqLineSatisfiedOnGrid,
  resolveOrderCustomerAvatar,
  type GridCell,
  type Order,
} from "../types";

export interface OrderCardProps {
  orders: Order[];
  order: Order;
  grid: GridCell[];
  showCoinFly: boolean;
  coinFlyAmount: number;
  onItemInfo: (itemId: string) => void;
  onDeliver: (orderId: string, orderInstanceId: string, deliverButtonRect?: DOMRect) => void;
}

export function OrderCard({
  orders,
  order,
  grid,
  showCoinFly,
  coinFlyAmount,
  onItemInfo,
  onDeliver,
}: OrderCardProps) {
  const orderIndex = orders.findIndex((o) => o.instanceId === order.instanceId);
  const allMet =
    orderIndex >= 0 ? orderAllRemainingSatisfiedFromGrid(grid, orders, orderIndex) : false;
  const portraitSrc = publicAssetUrl(resolveOrderCustomerAvatar(order));
  const [portraitBroken, setPortraitBroken] = useState(false);

  useEffect(() => {
    setPortraitBroken(false);
  }, [order.instanceId, portraitSrc]);

  const reqs = order.requirements;

  return (
    <div
      className="order-card-slot relative flex min-h-0 flex-col self-start overflow-hidden rounded-[14px] border-2 bg-[#f5e6c8]"
      style={{
        borderColor: allMet ? "#4CAF50" : "#d4a84b",
        boxShadow: allMet ? "0 3px 0 #2E7D32" : "0 3px 0 #a67c2e",
      }}
    >
      {/* Портрет; награда — как в шапке игры (иконка монет + число), правый верх */}
      <div
        className="relative flex shrink-0 flex-col items-center overflow-hidden pb-0"
        style={{
          background: "linear-gradient(175deg, #c9e8ff 0%, #a0c8f0 100%)",
        }}
      >
        <div
          className="order-card-reward pointer-events-none absolute right-1 top-1 z-10"
          aria-label={`Награда ${order.rewardCoins} монет`}
        >
          <Coins className="h-3 w-3 shrink-0" style={{ color: "var(--c-golddark)" }} aria-hidden />
          <span className="tabular-nums">{order.rewardCoins}</span>
        </div>
        {portraitBroken ? (
          <span
            className="order-card-portrait-emoji select-none leading-none"
            style={{
              marginBottom: -4,
              filter: "drop-shadow(0 2px 4px rgba(0,0,0,0.15))",
            }}
            aria-hidden
          >
            <UserRound className="h-10 w-10" style={{ color: "var(--c-brown)" }} />
          </span>
        ) : (
          <img
            src={portraitSrc}
            alt=""
            className="order-card-portrait-img pointer-events-none select-none"
            draggable={false}
            style={{
              marginBottom: -4,
              filter: "drop-shadow(0 2px 4px rgba(0,0,0,0.18))",
            }}
            onError={() => setPortraitBroken(true)}
          />
        )}
      </div>

      {/* Поднос */}
      <div
        className="relative flex min-h-0 flex-col items-center gap-1 border-t-2 px-1.5 pb-1.5 pt-1"
        style={{
          background: "#e8d5aa",
          borderColor: "#c4a870",
        }}
      >
        {/*
          Собранный заказ: кнопка занимает место подноса, а не висит абсолютом над ним.
          Прежняя кнопка была `absolute left-1/2 -translate-x-1/2 whitespace-nowrap` — то есть
          шире своей карточки на любом окне (79 px против 44–99), и на 568×260 уезжала за левый
          край экрана. В поток её добавить нельзя: 44 px высоты сверху карточки отняли бы их
          у поля. Поднос, когда всё собрано, уже ничего не сообщает — показывать надо «отдай».
          Высота у кнопки и подноса одна (.order-tray-body): кнопка в 44 px была на 11 px ниже
          подноса, и карточка с «Отдать» становилась короче соседних (отзыв 06.12.2026).
        */}
        {allMet ? (
          <button
            type="button"
            data-tut="deliver"
            className="order-deliver order-tray-body flex w-full items-center justify-center self-stretch rounded-md border-none font-extrabold text-white outline-none"
            style={{ background: "#4CAF50", boxShadow: "0 3px 0 #2E7D32", cursor: "pointer" }}
            onClick={(e) => onDeliver(order.id, order.instanceId, e.currentTarget.getBoundingClientRect())}
          >
            Отдать
          </button>
        ) : (
        <div
          className="order-tray-body flex w-full items-center justify-center gap-1 rounded-md border-[1.5px] px-0.5 py-1"
          style={{
            background: "#f0e0c0",
            borderColor: "#c4a870",
          }}
        >
          {reqs.map((req, ri) => {
            const lineMet =
              orderIndex >= 0
                ? orderReqLineSatisfiedOnGrid(grid, orders, orderIndex, order, req)
                : false;
            const needCount = Math.max(1, req.count);
            return (
              <button
                key={`${order.instanceId}-${ri}-${req.itemId}`}
                type="button"
                className="relative flex min-h-[44px] min-w-[44px] shrink-0 flex-col items-center justify-center border-0 bg-transparent p-0"
                onClick={() => onItemInfo(req.itemId)}
                title="Подсказка по предмету"
              >
                <span className="order-card-tray-emoji block leading-none">
                  <ItemIcon itemId={req.itemId} size={34} />
                </span>
                {needCount > 1 ? (
                  <span
                    className="absolute -right-0.5 -top-0.5 min-w-[14px] rounded border px-0.5 text-[11px] font-bold leading-none"
                    style={{ background: "var(--c-cream)", borderColor: "var(--c-peach2)", color: "var(--c-brown)" }}
                    aria-hidden
                  >
                    ×{needCount}
                  </span>
                ) : null}
                {lineMet ? (
                  <span
                    className="absolute -bottom-0.5 -right-1 flex h-3.5 w-3.5 items-center justify-center rounded-full border-[1.5px] border-white text-[11px] font-black text-white"
                    style={{ background: "#4CAF50" }}
                    aria-hidden
                  >
                    ✓
                  </span>
                ) : null}
              </button>
            );
          })}
        </div>
        )}

        {showCoinFly ? (
          <span
            className="pointer-events-none absolute bottom-full left-1/2 z-20 mb-0.5 -translate-x-1/2 whitespace-nowrap text-[11px] font-semibold text-[#6B4400]"
            aria-hidden
          >
            <span className="inline-flex items-center gap-1">
              +{coinFlyAmount}
              <Coins className="h-3 w-3 shrink-0" style={{ color: "var(--c-golddark)" }} aria-hidden />
            </span>
          </span>
        ) : null}
      </div>
    </div>
  );
}
