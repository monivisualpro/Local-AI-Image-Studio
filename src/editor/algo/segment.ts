/**
 * Quick Selection: a brush stroke grows into the object under it.
 *
 * TypeScript port of `crates/algo/src/segment/quick.rs` (and the grid-cut part of `segment.rs`) from the upstream project (see NOTICES.md)
 * (https://github.com/storytold/photocraft), Copyright (c) 2026 ArtCraft Team and the upstream project contributors,
 * MIT OR Apache-2.0. See NOTICES.md. Model (Boykov & Jolly, ICCV 2001; max-flow by Boykov & Kolmogorov, PAMI 2004): one
 * min cut over the working image minimising
 *   sum over selected pixels p beyond the footprint of  AREA·(1 + DIST·d(p)^POW)
 *   + sum over cut neighbour pairs p~q of  w(|Ip − Iq|)/|p − q|,   w(D) = FLOOR + 1/(1 + (D/SIGMA)^K),
 * with the slightly grown brush footprint as hard foreground. Large windows are cut coarse to fine (Lombaert et al.,
 * "A Multilevel Banded Graph Cuts Method for Fast Image Segmentation", ICCV 2005). Single-threaded here.
 */
import { Graph } from './maxflow.ts';
import { edt } from './inpaint.ts';

export const FREE = 0, HARD_FG = 1, HARD_BG = 2;

export interface RgbImage { w: number; h: number; px: Float32Array } // interleaved RGB, 0..1
export interface Tuning { area: number; dist: number; pow: number; floor: number; sigma: number; k: number; grow: number; growFrac: number; directPx: number }
export const DEFAULT_TUNING: Tuning = { area: 0.004079, dist: 0.002651, pow: 0.98885, floor: 0.018847, sigma: 0.04845, k: 1.98549, grow: 1.69371, growFrac: 0.103003, directPx: 300_000 };
export interface Rect { x0: number; y0: number; x1: number; y1: number }
export interface QuickResult { x0: number; y0: number; w: number; h: number; mask: Uint8Array } // 0/255 coverage inside the window

/** The reference behaviour works on the whole document up to 512×512 pixels and at half resolution above. */
export function workingStep(w: number, h: number): number { return w * h <= 512 * 512 ? 1 : 2; }

const NB: [number, number, number][] = [[1, 0, 1], [0, 1, 1], [1, 1, Math.SQRT2], [-1, 1, Math.SQRT2]];

/** Box-averaged RGB (0..1) of `win` of an RGBA buffer, `step` source pixels per output pixel. */
export function rgbScaled(rgba: ArrayLike<number>, w: number, h: number, win: Rect, step: number): RgbImage {
  const ow = Math.ceil((win.x1 - win.x0) / step), oh = Math.ceil((win.y1 - win.y0) / step), px = new Float32Array(ow * oh * 3);
  for (let oy = 0; oy < oh; oy++) for (let ox = 0; ox < ow; ox++) {
    let r = 0, g = 0, b = 0, n = 0;
    for (let y = win.y0 + oy * step; y < Math.min(win.y0 + (oy + 1) * step, win.y1, h); y++) for (let x = win.x0 + ox * step; x < Math.min(win.x0 + (ox + 1) * step, win.x1, w); x++) {
      const i = (y * w + x) * 4; r += rgba[i]; g += rgba[i + 1]; b += rgba[i + 2]; n++;
    }
    const o = (oy * ow + ox) * 3; if (n) { px[o] = r / n / 255; px[o + 1] = g / n / 255; px[o + 2] = b / n / 255; }
  }
  return { w: ow, h: oh, px };
}
function downsample2(img: RgbImage): RgbImage {
  const ow = Math.ceil(img.w / 2), oh = Math.ceil(img.h / 2), px = new Float32Array(ow * oh * 3);
  for (let oy = 0; oy < oh; oy++) for (let ox = 0; ox < ow; ox++) {
    const a = [0, 0, 0]; let n = 0;
    for (let y = oy * 2; y < Math.min(oy * 2 + 2, img.h); y++) for (let x = ox * 2; x < Math.min(ox * 2 + 2, img.w); x++) { const i = (y * img.w + x) * 3; a[0] += img.px[i]; a[1] += img.px[i + 1]; a[2] += img.px[i + 2]; n++; }
    const o = (oy * ow + ox) * 3; px[o] = a[0] / n; px[o + 1] = a[1] / n; px[o + 2] = a[2] / n;
  }
  return { w: ow, h: oh, px };
}

/** Min cut with a per-pixel foreground cost, background cost, hard labels and a neighbour weight of colour distance². null = cancelled. */
export function gridCut(img: RgbImage, costFg: Float32Array, costBg: Float32Array, fixed: Uint8Array, weight: (d2: number) => number, cancel: () => boolean = () => false): Uint8Array | null {
  const { w, h } = img, n = w * h, idx = new Int32Array(n).fill(-1);
  let count = 0; for (let i = 0; i < n; i++) if (fixed[i] === FREE) idx[i] = count++;
  const out = new Uint8Array(n); for (let i = 0; i < n; i++) out[i] = fixed[i] === HARD_FG ? 1 : 0;
  if (count === 0) return out;
  if (cancel()) return null;
  const g = new Graph(count, count * 4);
  for (let i = 0; i < n; i++) if (idx[i] >= 0) g.addTweights(idx[i], costBg[i], costFg[i]);
  const link = (node: number, fx: number, wt: number) => { if (fx === HARD_FG) g.addTweights(node, wt, 0); else g.addTweights(node, 0, wt); };
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x, a = i * 3;
    for (const [dx, dy, len] of NB) {
      const nx = x + dx, ny = y + dy; if (nx < 0 || nx >= w || ny >= h) continue;
      const j = ny * w + nx; if (idx[i] < 0 && idx[j] < 0) continue;
      const b = j * 3, dr = img.px[a] - img.px[b], dg = img.px[a + 1] - img.px[b + 1], db = img.px[a + 2] - img.px[b + 2];
      const wt = weight(dr * dr + dg * dg + db * db) / len;
      if (idx[i] >= 0 && idx[j] >= 0) g.addEdge(idx[i], idx[j], wt, wt); else if (idx[i] >= 0) link(idx[i], fixed[j], wt); else link(idx[j], fixed[i], wt);
    }
  }
  if (cancel()) return null;
  if (!g.maxflow(cancel)) return null;
  for (let i = 0; i < n; i++) if (idx[i] >= 0) out[i] = g.inSource(idx[i]) ? 1 : 0;
  return out;
}

const BAND = 3;
function cutLevels(img: RgbImage, fixed: Uint8Array, costFg: Float32Array, weight: (d2: number) => number, scale: number, directPx: number, cancel: () => boolean): Uint8Array | null {
  const { w, h } = img, zeros = new Float32Array(w * h), scaled = (d2: number) => scale * weight(d2);
  if (w * h <= directPx || w < 8 || h < 8) return gridCut(img, costFg, zeros, fixed, scaled, cancel);
  const cw = Math.ceil(w / 2), ch = Math.ceil(h / 2), cfix = new Uint8Array(cw * ch).fill(FREE), ccost = new Float32Array(cw * ch);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const c = (y >> 1) * cw + (x >> 1); ccost[c] += costFg[y * w + x]; if (fixed[y * w + x] === HARD_FG) cfix[c] = HARD_FG; }
  const coarse = cutLevels(downsample2(img), cfix, ccost, weight, scale * 2, directPx, cancel);
  if (!coarse || cancel()) return null;
  const proj = new Uint8Array(w * h), edge = new Uint8Array(w * h); let anyEdge = false;
  for (let i = 0; i < w * h; i++) proj[i] = coarse[((i / w | 0) >> 1) * cw + ((i % w) >> 1)];
  for (let i = 0; i < w * h; i++) {
    const x = i % w, y = (i / w) | 0, v = proj[i];
    if ((x > 0 && proj[i - 1] !== v) || (x + 1 < w && proj[i + 1] !== v) || (y > 0 && proj[i - w] !== v) || (y + 1 < h && proj[i + w] !== v)) { edge[i] = 1; anyEdge = true; }
  }
  if (!anyEdge) { const o = new Uint8Array(w * h); for (let i = 0; i < w * h; i++) o[i] = proj[i] || fixed[i] === HARD_FG ? 1 : 0; return o; }
  const near = edt(edge, w, h), banded = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) banded[i] = fixed[i] === HARD_FG ? HARD_FG : near[i] <= BAND ? FREE : proj[i] ? HARD_FG : HARD_BG;
  return gridCut(img, costFg, zeros, banded, scaled, cancel);
}

/** The model at working resolution: `seeds` (the brush footprint, `radius` working pixels) are selected; returns the selection (1/0). */
export function selectWorking(img: RgbImage, seeds: Uint8Array, radius: number, t: Tuning = DEFAULT_TUNING, cancel: () => boolean = () => false): Uint8Array | null {
  const { w, h } = img, d = edt(seeds, w, h), grow = Math.max(0, t.grow + t.growFrac * radius), costFg = new Float32Array(w * h), fixed = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) { costFg[i] = t.area * (1 + t.dist * Math.pow(Math.max(d[i] - grow, 0), t.pow)); fixed[i] = d[i] <= grow ? HARD_FG : FREE; }
  const sigma = Math.max(t.sigma, 1e-4), weight = (d2: number) => t.floor + 1 / (1 + Math.pow(Math.sqrt(d2) / sigma, t.k));
  if (cancel()) return null;
  return cutLevels(img, fixed, costFg, weight, 1, Math.max(t.directPx, 1024), cancel);
}

/** Pixels within `radius` of the polyline `pts`, plus each point's own pixel. */
export function strokeMask(pts: [number, number][], radius: number, w: number, h: number): Uint8Array {
  const m = new Uint8Array(w * h), segs: [[number, number], [number, number]][] = pts.length === 1 ? [[pts[0], pts[0]]] : pts.slice(1).map((p, i) => [pts[i], p]);
  for (const [a, b] of segs) {
    const x0 = Math.max(0, Math.floor(Math.min(a[0], b[0]) - radius)), y0 = Math.max(0, Math.floor(Math.min(a[1], b[1]) - radius));
    const x1 = Math.min(w, Math.max(0, Math.ceil(Math.max(a[0], b[0]) + radius))), y1 = Math.min(h, Math.max(0, Math.ceil(Math.max(a[1], b[1]) + radius)));
    const dx = b[0] - a[0], dy = b[1] - a[1], len2 = dx * dx + dy * dy;
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
      const px = x + 0.5, py = y + 0.5, t = len2 > 0 ? Math.min(1, Math.max(0, ((px - a[0]) * dx + (py - a[1]) * dy) / len2)) : 0, qx = a[0] + t * dx - px, qy = a[1] + t * dy - py;
      if (qx * qx + qy * qy <= radius * radius) m[y * w + x] = 1;
    }
  }
  for (const [x, y] of pts) if (x >= 0 && y >= 0 && x < w && y < h) m[(y | 0) * w + (x | 0)] = 1;
  return m;
}

/** Bilinear upsampling (pixel centres aligned, edges clamped) of a working-resolution selection to 0..255 coverage. */
export function upsample(low: Uint8Array, lw: number, lh: number, step: number, w: number, h: number): Uint8Array {
  const out = new Uint8Array(w * h);
  if (step === 1) { for (let i = 0; i < w * h; i++) out[i] = low[i] ? 255 : 0; return out; }
  const at = (x: number, y: number) => low[Math.min(lh - 1, Math.max(0, y)) * lw + Math.min(lw - 1, Math.max(0, x))];
  for (let y = 0; y < h; y++) {
    const fy = (y + 0.5) / step - 0.5, iy = Math.floor(fy), ty = fy - iy;
    for (let x = 0; x < w; x++) {
      const fx = (x + 0.5) / step - 0.5, ix = Math.floor(fx), tx = fx - ix;
      const v = (at(ix, iy) * (1 - tx) + at(ix + 1, iy) * tx) * (1 - ty) + (at(ix, iy + 1) * (1 - tx) + at(ix + 1, iy + 1) * tx) * ty;
      out[y * w + x] = Math.round(v * 255);
    }
  }
  return out;
}

/**
 * Grows a selection from a brush stroke (`points` in document pixels, brush diameter `size`) on an RGBA composite of
 * `w`×`h`. Returns the new region (add it to or subtract it from the selection) or null when the stroke misses the canvas.
 */
export function quickSelect(rgba: ArrayLike<number>, w: number, h: number, points: [number, number][], size: number, t: Tuning = DEFAULT_TUNING, cancel: () => boolean = () => false): QuickResult | null {
  if (!points.length || w <= 0 || h <= 0) return null;
  const r = Math.max(1, size) / 2; let bx0 = Infinity, by0 = Infinity, bx1 = -Infinity, by1 = -Infinity;
  for (const [x, y] of points) { bx0 = Math.min(bx0, x - r); by0 = Math.min(by0, y - r); bx1 = Math.max(bx1, x + r); by1 = Math.max(by1, y + r); }
  const bbox: Rect = { x0: Math.max(0, Math.floor(bx0)), y0: Math.max(0, Math.floor(by0)), x1: Math.min(w, Math.ceil(bx1) + 1), y1: Math.min(h, Math.ceil(by1) + 1) };
  if (bbox.x1 <= bbox.x0 || bbox.y1 <= bbox.y0) return null;
  const step = workingStep(w, h), rw = r / step;
  let margin = Math.floor(Math.max(48, 2 * rw)) * step;
  for (;;) {
    if (cancel()) return null;
    const g: Rect = { x0: Math.max(0, bbox.x0 - margin), y0: Math.max(0, bbox.y0 - margin), x1: Math.min(w, bbox.x1 + margin), y1: Math.min(h, bbox.y1 + margin) };
    const win: Rect = { x0: Math.floor(g.x0 / step) * step, y0: Math.floor(g.y0 / step) * step, x1: g.x1, y1: g.y1 };
    const img = rgbScaled(rgba, w, h, win, step), lw = img.w, lh = img.h;
    const pts = points.map(([x, y]) => [(x - win.x0) / step, (y - win.y0) / step] as [number, number]);
    const seeds = strokeMask(pts, Math.max(0.5, rw), lw, lh);
    if (!seeds.some(v => v)) return null;
    const low = selectWorking(img, seeds, rw, t, cancel); if (!low) return null;
    const inner = [win.x0 > 0, win.y0 > 0, win.x1 < w, win.y1 < h];
    const touches = [0, 1, 2, 3].some(side => inner[side] && (side === 0 ? range(lh).some(y => low[y * lw]) : side === 1 ? range(lw).some(x => low[x]) : side === 2 ? range(lh).some(y => low[y * lw + lw - 1]) : range(lw).some(x => low[(lh - 1) * lw + x])));
    if (!touches) {
      const ww = win.x1 - win.x0, wh = win.y1 - win.y0;
      return { x0: win.x0, y0: win.y0, w: ww, h: wh, mask: upsample(low, lw, lh, step, ww, wh) };
    }
    margin *= 2;
  }
}
const range = (n: number) => Array.from({ length: n }, (_, i) => i);
