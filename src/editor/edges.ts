/** Edge helpers for the Magnetic Lasso: a Sobel edge-strength map and a "snap to the strongest nearby edge" lookup. Pure, unit tested. */
export interface EdgeMap { w: number; h: number; mag: Float32Array }

export function edgeMap(rgba: Uint8ClampedArray | Uint8Array, w: number, h: number): EdgeMap {
  const lum = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++) lum[i] = 0.299 * rgba[i * 4] + 0.587 * rgba[i * 4 + 1] + 0.114 * rgba[i * 4 + 2];
  const mag = new Float32Array(w * h), at = (x: number, y: number) => lum[Math.min(h - 1, Math.max(0, y)) * w + Math.min(w - 1, Math.max(0, x))];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const gx = at(x + 1, y - 1) + 2 * at(x + 1, y) + at(x + 1, y + 1) - at(x - 1, y - 1) - 2 * at(x - 1, y) - at(x - 1, y + 1);
    const gy = at(x - 1, y + 1) + 2 * at(x, y + 1) + at(x + 1, y + 1) - at(x - 1, y - 1) - 2 * at(x, y - 1) - at(x + 1, y - 1);
    mag[y * w + x] = Math.hypot(gx, gy);
  }
  return { w, h, mag };
}

/** The pixel with the strongest edge within `radius` of (x, y); a small distance penalty keeps the line from jumping far. Returns the point itself on a flat area. */
export function snapToEdge(m: EdgeMap, x: number, y: number, radius: number): { x: number; y: number } {
  const cx = Math.round(x), cy = Math.round(y); let best = -1, bx = x, by = y;
  for (let yy = cy - radius; yy <= cy + radius; yy++) for (let xx = cx - radius; xx <= cx + radius; xx++) {
    if (xx < 0 || yy < 0 || xx >= m.w || yy >= m.h) continue;
    const d = Math.hypot(xx - x, yy - y); if (d > radius) continue;
    const score = m.mag[yy * m.w + xx] * (1 - 0.5 * (d / radius));
    if (score > best) { best = score; bx = xx; by = yy; }
  }
  return best > 20 ? { x: bx + 0.5, y: by + 0.5 } : { x, y };
}
