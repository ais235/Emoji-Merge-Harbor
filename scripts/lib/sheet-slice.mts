// Нарезка листа «сетка cols × rows» на отдельные предметы — для пачек мебели и ступеней цепочек.
import sharp from "sharp";

export type SlicePiece = { png: Buffer; w: number; h: number; spill: boolean } | null;

/**
 * Режет не по клеткам: генератор не всегда держит рисунок в своей клетке (велосипед вылезал в
 * соседнюю на 40 px). Каждый связный кусок рисунка (альфа > 40) отдаётся клетке, где лежит его
 * середина, и берётся целиком; крошки меньше 30 px — в мусор; полупрозрачная кайма — 2 px вокруг
 * своих кусков. Возвращает по куску на каждую из первых `n` клеток (null — клетка пустая).
 */
export async function sliceSheet(file: string, cols: number, rows: number, cell: number, n: number): Promise<SlicePiece[]> {
  const W = cols * cell, H = rows * cell;
  const { data } = await sharp(file).ensureAlpha().resize(W, H, { fit: "fill" }).raw().toBuffer({ resolveWithObject: true });
  const N = W * H, label = new Int32Array(N).fill(-1), comps: { area: number; sx: number; sy: number }[] = [];
  const stack = new Int32Array(N);
  for (let p = 0; p < N; p++) {
    if (label[p] !== -1 || data[p * 4 + 3] <= 40) continue;
    const c = comps.length, comp = { area: 0, sx: 0, sy: 0 };
    let top = 0; stack[top++] = p; label[p] = c;
    while (top) {
      const q = stack[--top], x = q % W, y = (q - x) / W;
      comp.area++; comp.sx += x; comp.sy += y;
      for (const nb of [x > 0 ? q - 1 : -1, x < W - 1 ? q + 1 : -1, y > 0 ? q - W : -1, y < H - 1 ? q + W : -1])
        if (nb >= 0 && label[nb] === -1 && data[nb * 4 + 3] > 40) { label[nb] = c; stack[top++] = nb; }
    }
    comps.push(comp);
  }
  const owner = comps.map((c) => {
    if (c.area < 30) return -1;
    const i = Math.min(rows - 1, Math.floor(c.sy / c.area / cell)) * cols + Math.min(cols - 1, Math.floor(c.sx / c.area / cell));
    return i < n ? i : -1;
  });
  const out: SlicePiece[] = [];
  for (let i = 0; i < n; i++) {
    const keep = new Uint8Array(N);
    let x0 = W, y0 = H, x1 = -1, y1 = -1;
    for (let p = 0; p < N; p++) if (label[p] >= 0 && owner[label[p]] === i) keep[p] = 1;
    const buf = Buffer.alloc(N * 4);
    for (let y = 0; y < H; y++)
      for (let x = 0; x < W; x++) {
        let near = 0;
        for (let dy = -2; dy <= 2 && !near; dy++)
          for (let dx = -2; dx <= 2 && !near; dx++) {
            const xx = x + dx, yy = y + dy;
            if (xx >= 0 && yy >= 0 && xx < W && yy < H && keep[yy * W + xx]) near = 1;
          }
        const p = y * W + x;
        if (!near || (label[p] >= 0 && owner[label[p]] !== i)) continue;
        data.copy(buf, p * 4, p * 4, p * 4 + 4);
        if (data[p * 4 + 3] > 0) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
      }
    if (x1 < 0) { out.push(null); continue; }
    const bx = (i % cols) * cell, by = Math.floor(i / cols) * cell;
    const png = await sharp(buf, { raw: { width: W, height: H, channels: 4 } })
      .extract({ left: x0, top: y0, width: x1 - x0 + 1, height: y1 - y0 + 1 })
      .png()
      .toBuffer();
    out.push({ png, w: x1 - x0 + 1, h: y1 - y0 + 1, spill: x0 < bx || y0 < by || x1 >= bx + cell || y1 >= by + cell });
  }
  return out;
}
