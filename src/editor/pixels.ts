/** Pure pixel / mask maths for the Editor. No DOM, so it can be unit-tested in Node. */

export interface Mask { w: number; h: number; data: Uint8ClampedArray }   // one channel, 0..255 (255 = selected / visible)

export const newMask = (w: number, h: number, fill = 0): Mask => ({ w, h, data: new Uint8ClampedArray(w * h).fill(fill) });
export const cloneMask = (m: Mask): Mask => ({ w: m.w, h: m.h, data: new Uint8ClampedArray(m.data) });
export const maskIsEmpty = (m: Mask): boolean => { for (let i = 0; i < m.data.length; i++) if (m.data[i]) return false; return true; };

export function invertMask(m: Mask): Mask {
  const o = newMask(m.w, m.h);
  for (let i = 0; i < m.data.length; i++) o.data[i] = 255 - m.data[i];
  return o;
}

export type CombineOp = 'replace' | 'add' | 'subtract' | 'intersect';
export function combineMask(base: Mask | null, next: Mask, op: CombineOp): Mask {
  if (!base || op === 'replace') return cloneMask(next);
  const o = newMask(base.w, base.h);
  for (let i = 0; i < o.data.length; i++) {
    const a = base.data[i], b = next.data[i];
    o.data[i] = op === 'add' ? Math.max(a, b) : op === 'subtract' ? Math.round((a * (255 - b)) / 255) : Math.round((a * b) / 255);
  }
  return o;
}

/** Bounding box of non-zero pixels, or null when empty. */
export function maskBounds(m: Mask, threshold = 0): { x: number; y: number; w: number; h: number } | null {
  let x0 = m.w, y0 = m.h, x1 = -1, y1 = -1;
  for (let y = 0; y < m.h; y++) for (let x = 0; x < m.w; x++) if (m.data[y * m.w + x] > threshold) {
    if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
  }
  return x1 < 0 ? null : { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 };
}

/** Separable box blur applied `passes` times (3 passes ≈ gaussian). Used for feathering. */
export function blurMask(m: Mask, radius: number, passes = 3): Mask {
  const r = Math.max(0, Math.round(radius));
  if (!r) return cloneMask(m);
  let src = new Float32Array(m.data), tmp = new Float32Array(src.length);
  const { w, h } = m;
  const k = 2 * r + 1;
  for (let p = 0; p < passes; p++) {
    for (let y = 0; y < h; y++) {                       // horizontal
      let sum = 0; const row = y * w;
      for (let x = -r; x <= r; x++) sum += src[row + Math.min(w - 1, Math.max(0, x))];
      for (let x = 0; x < w; x++) {
        tmp[row + x] = sum / k;
        sum += src[row + Math.min(w - 1, x + r + 1)] - src[row + Math.max(0, x - r)];
      }
    }
    for (let x = 0; x < w; x++) {                       // vertical
      let sum = 0;
      for (let y = -r; y <= r; y++) sum += tmp[Math.min(h - 1, Math.max(0, y)) * w + x];
      for (let y = 0; y < h; y++) {
        src[y * w + x] = sum / k;
        sum += tmp[Math.min(h - 1, y + r + 1) * w + x] - tmp[Math.max(0, y - r) * w + x];
      }
    }
  }
  const o = newMask(w, h);
  for (let i = 0; i < src.length; i++) o.data[i] = Math.round(src[i]);
  return o;
}

/** Grow (positive) or shrink (negative) by `px` using alternating cross / square steps (≈ round). */
export function morphMask(m: Mask, px: number): Mask {
  const n = Math.min(200, Math.abs(Math.round(px)));
  if (!n) return cloneMask(m);
  const grow = px > 0, { w, h } = m;
  let cur = new Uint8ClampedArray(m.data), nxt = new Uint8ClampedArray(cur.length);
  for (let s = 0; s < n; s++) {
    const diag = s % 2 === 1;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      let v = cur[y * w + x];
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        if (!dx && !dy) continue;
        if (!diag && dx && dy) continue;
        const xx = x + dx, yy = y + dy;
        const nv = xx < 0 || yy < 0 || xx >= w || yy >= h ? (grow ? 0 : 255) : cur[yy * w + xx];
        v = grow ? Math.max(v, nv) : Math.min(v, nv);
      }
      nxt[y * w + x] = v;
    }
    [cur, nxt] = [nxt, cur];
  }
  return { w, h, data: cur };
}

/** Even-odd scanline fill of a polygon (lasso). Points are in pixel coordinates. */
export function polygonMask(w: number, h: number, pts: { x: number; y: number }[]): Mask {
  const m = newMask(w, h);
  if (pts.length < 3) return m;
  for (let y = 0; y < h; y++) {
    const yc = y + 0.5, xs: number[] = [];
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i], b = pts[(i + 1) % pts.length];
      if ((a.y <= yc && b.y > yc) || (b.y <= yc && a.y > yc)) xs.push(a.x + ((yc - a.y) / (b.y - a.y)) * (b.x - a.x));
    }
    xs.sort((p, q) => p - q);
    for (let i = 0; i + 1 < xs.length; i += 2) {
      const from = Math.max(0, Math.ceil(xs[i] - 0.5)), to = Math.min(w - 1, Math.floor(xs[i + 1] - 0.5));
      for (let x = from; x <= to; x++) m.data[y * w + x] = 255;
    }
  }
  return m;
}

export function rectMask(w: number, h: number, x0: number, y0: number, x1: number, y1: number, ellipse = false): Mask {
  const m = newMask(w, h);
  const l = Math.max(0, Math.floor(Math.min(x0, x1))), r = Math.min(w, Math.ceil(Math.max(x0, x1)));
  const t = Math.max(0, Math.floor(Math.min(y0, y1))), b = Math.min(h, Math.ceil(Math.max(y0, y1)));
  const cx = (Math.min(x0, x1) + Math.max(x0, x1)) / 2, cy = (Math.min(y0, y1) + Math.max(y0, y1)) / 2;
  const rx = Math.abs(x1 - x0) / 2 || 1, ry = Math.abs(y1 - y0) / 2 || 1;
  for (let y = t; y < b; y++) for (let x = l; x < r; x++) {
    if (ellipse) { const dx = (x + 0.5 - cx) / rx, dy = (y + 0.5 - cy) / ry; if (dx * dx + dy * dy > 1) continue; }
    m.data[y * w + x] = 255;
  }
  return m;
}

/** Magic wand: select pixels whose colour is within `tol` (0..255, max channel distance) of the clicked pixel. */
export function wandMask(rgba: Uint8ClampedArray | Uint8Array, w: number, h: number, sx: number, sy: number, tol: number, contiguous = true): Mask {
  const m = newMask(w, h);
  sx = Math.floor(sx); sy = Math.floor(sy);
  if (sx < 0 || sy < 0 || sx >= w || sy >= h) return m;
  const i0 = (sy * w + sx) * 4;
  const r0 = rgba[i0], g0 = rgba[i0 + 1], b0 = rgba[i0 + 2], a0 = rgba[i0 + 3];
  const close = (i: number) => {
    const o = i * 4;
    return Math.abs(rgba[o] - r0) <= tol && Math.abs(rgba[o + 1] - g0) <= tol && Math.abs(rgba[o + 2] - b0) <= tol && Math.abs(rgba[o + 3] - a0) <= tol;
  };
  if (!contiguous) { for (let i = 0; i < w * h; i++) if (close(i)) m.data[i] = 255; return m; }
  const stack = [sy * w + sx];
  while (stack.length) {
    const i = stack.pop() as number;
    if (m.data[i] || !close(i)) continue;
    // scanline expansion
    const y = (i / w) | 0; let x = i - y * w, l = x, r = x;
    while (l > 0 && !m.data[y * w + l - 1] && close(y * w + l - 1)) l--;
    while (r < w - 1 && !m.data[y * w + r + 1] && close(y * w + r + 1)) r++;
    for (x = l; x <= r; x++) {
      m.data[y * w + x] = 255;
      if (y > 0 && !m.data[(y - 1) * w + x] && close((y - 1) * w + x)) stack.push((y - 1) * w + x);
      if (y < h - 1 && !m.data[(y + 1) * w + x] && close((y + 1) * w + x)) stack.push((y + 1) * w + x);
    }
  }
  return m;
}

/** Soft round dab used by the selection brush and layer-mask painting. value 255 paints, 0 erases. */
export function dabMask(m: Mask, cx: number, cy: number, radius: number, hardness: number, flow: number, erase: boolean) {
  const r = Math.max(0.5, radius), x0 = Math.max(0, Math.floor(cx - r)), x1 = Math.min(m.w - 1, Math.ceil(cx + r));
  const y0 = Math.max(0, Math.floor(cy - r)), y1 = Math.min(m.h - 1, Math.ceil(cy + r));
  const inner = r * Math.min(0.99, Math.max(0, hardness));
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
    const d = Math.hypot(x + 0.5 - cx, y + 0.5 - cy);
    if (d > r) continue;
    const fall = d <= inner ? 1 : 1 - (d - inner) / (r - inner || 1);
    const a = Math.max(0, Math.min(1, fall * flow));
    const i = y * m.w + x, v = m.data[i];
    m.data[i] = erase ? Math.round(v * (1 - a)) : Math.round(v + (255 - v) * a);
  }
}

/** Paints a mask toward `target` (0 = hidden, 255 = revealed): black hides, white reveals, grey is partial. */
export function dabMaskTo(m: Mask, cx: number, cy: number, radius: number, hardness: number, flow: number, target: number) {
  const r = Math.max(0.5, radius), x0 = Math.max(0, Math.floor(cx - r)), x1 = Math.min(m.w - 1, Math.ceil(cx + r));
  const y0 = Math.max(0, Math.floor(cy - r)), y1 = Math.min(m.h - 1, Math.ceil(cy + r));
  const inner = r * Math.min(0.99, Math.max(0, hardness));
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
    const d = Math.hypot(x + 0.5 - cx, y + 0.5 - cy); if (d > r) continue;
    const fall = d <= inner ? 1 : 1 - (d - inner) / (r - inner || 1), a = Math.max(0, Math.min(1, fall * flow)), i = y * m.w + x, v = m.data[i];
    m.data[i] = Math.round(v + (target - v) * a);
  }
}

/** Interpolated brush stroke: dabs every `spacing * radius` pixels from a to b. */
export function strokeSegment(a: { x: number; y: number }, b: { x: number; y: number }, radius: number, spacing: number, dab: (x: number, y: number) => void, carry = 0): number {
  const step = Math.max(1, radius * spacing), len = Math.hypot(b.x - a.x, b.y - a.y);
  let t = carry;
  while (t <= len) { const k = len ? t / len : 0; dab(a.x + (b.x - a.x) * k, a.y + (b.y - a.y) * k); t += step; }
  return t - len;
}

/** Writes a mask into the alpha channel of an RGBA buffer (colour set to `rgb`). */
export function maskToRGBA(m: Mask, rgb: [number, number, number] = [255, 255, 255]): Uint8ClampedArray {
  const o = new Uint8ClampedArray(m.w * m.h * 4);
  for (let i = 0; i < m.data.length; i++) { o[i * 4] = rgb[0]; o[i * 4 + 1] = rgb[1]; o[i * 4 + 2] = rgb[2]; o[i * 4 + 3] = m.data[i]; }
  return o;
}
export const alphaToMask = (rgba: Uint8ClampedArray | Uint8Array, w: number, h: number): Mask => {
  const m = newMask(w, h);
  for (let i = 0; i < w * h; i++) m.data[i] = rgba[i * 4 + 3];
  return m;
};

/** Multiplies the alpha of an RGBA buffer by a mask (in place). */
export function applyMaskToAlpha(rgba: Uint8ClampedArray, m: Mask) {
  for (let i = 0; i < m.data.length; i++) rgba[i * 4 + 3] = Math.round((rgba[i * 4 + 3] * m.data[i]) / 255);
}

/** Smooths a hard cut-out edge: erode by `shrink`, then feather by `feather` px (alpha only). */
export function refineEdge(m: Mask, o: { shrink?: number; feather?: number; smooth?: number }): Mask {
  let r = m;
  if (o.smooth) { r = morphMask(morphMask(r, o.smooth), -o.smooth); }
  if (o.shrink) r = morphMask(r, -o.shrink);
  if (o.feather) r = blurMask(r, o.feather);
  return r;
}

/** Removes colour fringes: pixels at the border take the colour of nearby solid pixels. (in place, RGBA) */
export function defringe(rgba: Uint8ClampedArray, w: number, h: number, radius = 2) {
  const src = new Uint8ClampedArray(rgba);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = (y * w + x) * 4, a = src[i + 3];
    if (a === 0 || a === 255) continue;
    let sr = 0, sg = 0, sb = 0, sw = 0;
    for (let dy = -radius; dy <= radius; dy++) for (let dx = -radius; dx <= radius; dx++) {
      const xx = x + dx, yy = y + dy; if (xx < 0 || yy < 0 || xx >= w || yy >= h) continue;
      const j = (yy * w + xx) * 4; if (src[j + 3] < 250) continue;
      sr += src[j]; sg += src[j + 1]; sb += src[j + 2]; sw++;
    }
    if (sw) { rgba[i] = sr / sw; rgba[i + 1] = sg / sw; rgba[i + 2] = sb / sw; }
  }
}

/** Reinhard-style colour transfer: shift the mean/std of `src` (RGBA, alpha-weighted) toward `ref`'s. strength 0..1. In place. */
export function colorMatch(src: Uint8ClampedArray, ref: Uint8ClampedArray, strength = 1) {
  const stat = (p: Uint8ClampedArray) => {
    const mean = [0, 0, 0], sq = [0, 0, 0]; let n = 0;
    for (let i = 0; i < p.length; i += 4) {
      const a = p[i + 3] / 255; if (a < 0.05) continue;
      for (let c = 0; c < 3; c++) { mean[c] += p[i + c] * a; sq[c] += p[i + c] * p[i + c] * a; } n += a;
    }
    if (!n) return { mean: [128, 128, 128], std: [1, 1, 1] };
    const mu = mean.map(v => v / n);
    return { mean: mu, std: sq.map((v, c) => Math.sqrt(Math.max(1e-3, v / n - mu[c] * mu[c]))) };
  };
  const s = stat(src), r = stat(ref);
  for (let i = 0; i < src.length; i += 4) {
    if (!src[i + 3]) continue;
    for (let c = 0; c < 3; c++) {
      const target = (src[i + c] - s.mean[c]) * Math.min(3, r.std[c] / s.std[c]) + r.mean[c];
      src[i + c] = src[i + c] + (target - src[i + c]) * strength;
    }
  }
}

/** Trims fully transparent borders; returns the box that contains all pixels with alpha > threshold. */
export function alphaBounds(rgba: Uint8ClampedArray | Uint8Array, w: number, h: number, threshold = 0) {
  return maskBounds(alphaToMask(rgba, w, h), threshold);
}

/** Levels on a mask: values <= lo become 0, >= hi become 255 (hardens or softens a matte). */
export function levelsMask(m: Mask, lo: number, hi: number): Mask {
  const o = newMask(m.w, m.h), span = Math.max(1, hi - lo);
  for (let i = 0; i < m.data.length; i++) o.data[i] = Math.round(Math.max(0, Math.min(1, (m.data[i] - lo) / span)) * 255);
  return o;
}

/** Mask density (like the standard Properties ▸ Density): 1 = mask as painted, 0 = mask has no effect (everything visible). */
export function maskDensity(m: Mask, density: number): Mask {
  const d = Math.max(0, Math.min(1, density)), o = newMask(m.w, m.h);
  for (let i = 0; i < m.data.length; i++) o.data[i] = Math.round(255 - d * (255 - m.data[i]));
  return o;
}

/* ------------------------------------------------- Select ▸ Modify / Grow / Similar */
/** Smooth: rounds corners and removes jagged pixels (blur, then cut at 50%). */
export function smoothMask(m: Mask, radius: number): Mask {
  const b = blurMask(m, Math.max(1, radius)), o = newMask(m.w, m.h);
  for (let i = 0; i < b.data.length; i++) o.data[i] = b.data[i] > 127 ? 255 : 0;
  return o;
}
/** Border: a band of `width` pixels each side of the selection edge. */
export function borderMask(m: Mask, width: number): Mask {
  const out = morphMask(m, Math.max(1, width)), inn = morphMask(m, -Math.max(1, width)), o = newMask(m.w, m.h);
  for (let i = 0; i < o.data.length; i++) o.data[i] = out.data[i] > 127 && inn.data[i] <= 127 ? 255 : 0;
  return o;
}
const colDist = (d: Uint8ClampedArray | Uint8Array, i: number, j: number) => Math.max(Math.abs(d[i] - d[j]), Math.abs(d[i + 1] - d[j + 1]), Math.abs(d[i + 2] - d[j + 2]));
/** Grow: adds neighbouring pixels (touching the selection) whose colour is within `tol` of the pixel they spread from. */
export function growByColor(rgba: Uint8ClampedArray | Uint8Array, w: number, h: number, m: Mask, tol: number): Mask {
  const o = cloneMask(m), q: number[] = [];
  for (let p = 0; p < o.data.length; p++) if (o.data[p] > 127) q.push(p);
  for (let qi = 0; qi < q.length; qi++) {
    const p = q[qi], x = p % w, y = (p / w) | 0;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = x + dx, ny = y + dy; if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
      const np = ny * w + nx; if (o.data[np] > 127) continue;
      if (colDist(rgba, p * 4, np * 4) <= tol) { o.data[np] = 255; q.push(np); }
    }
  }
  return o;
}
/** Similar: selects every pixel in the picture whose colour is within `tol` of a colour already selected (up to 96 representative colours). */
export function similarByColor(rgba: Uint8ClampedArray | Uint8Array, w: number, h: number, m: Mask, tol: number): Mask {
  const bins = new Map<number, number>();
  for (let p = 0; p < m.data.length; p++) if (m.data[p] > 127) { const k = ((rgba[p * 4] >> 4) << 8) | ((rgba[p * 4 + 1] >> 4) << 4) | (rgba[p * 4 + 2] >> 4); bins.set(k, (bins.get(k) ?? 0) + 1); }
  const reps = [...bins].sort((a, b) => b[1] - a[1]).slice(0, 96).map(([k]) => [((k >> 8) << 4) + 8, (((k >> 4) & 15) << 4) + 8, ((k & 15) << 4) + 8]);
  const o = cloneMask(m); if (!reps.length) return o;
  for (let p = 0; p < w * h; p++) {
    if (o.data[p] > 127) continue;
    for (const r of reps) if (Math.max(Math.abs(rgba[p * 4] - r[0]), Math.abs(rgba[p * 4 + 1] - r[1]), Math.abs(rgba[p * 4 + 2] - r[2])) <= tol) { o.data[p] = 255; break; }
  }
  return o;
}
/** One colour channel (0 = R, 1 = G, 2 = B) or luminosity (3) of an RGBA picture as a mask. */
export function channelMask(rgba: Uint8ClampedArray | Uint8Array, w: number, h: number, ch: 0 | 1 | 2 | 3): Mask {
  const o = newMask(w, h);
  for (let p = 0; p < w * h; p++) o.data[p] = ch === 3 ? Math.round(0.299 * rgba[p * 4] + 0.587 * rgba[p * 4 + 1] + 0.114 * rgba[p * 4 + 2]) : rgba[p * 4 + ch];
  return o;
}
