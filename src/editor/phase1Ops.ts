/** Pure pixel / data helpers behind the Phase 1 menu commands (no DOM, unit-tested in Node). */
import { newMask, type Mask } from './pixels.ts';

export type TrimBasis = 'transparent' | 'topLeft' | 'bottomRight';
export interface Rect { x: number; y: number; w: number; h: number }

/** Image > Trim: the box left after cutting away border rows/columns that are transparent, or the same colour as the top-left / bottom-right pixel. */
export function trimRect(rgba: Uint8ClampedArray, w: number, h: number, basis: TrimBasis, tol = 0, sides = { top: true, bottom: true, left: true, right: true }): Rect | null {
  const ref = basis === 'topLeft' ? 0 : basis === 'bottomRight' ? (w * h - 1) * 4 : -1;
  const same = (i: number) => {
    if (ref < 0) return rgba[i + 3] <= tol;
    return Math.abs(rgba[i] - rgba[ref]) <= tol && Math.abs(rgba[i + 1] - rgba[ref + 1]) <= tol && Math.abs(rgba[i + 2] - rgba[ref + 2]) <= tol && Math.abs(rgba[i + 3] - rgba[ref + 3]) <= tol;
  };
  const rowEmpty = (y: number) => { for (let x = 0; x < w; x++) if (!same((y * w + x) * 4)) return false; return true; };
  const colEmpty = (x: number, y0: number, y1: number) => { for (let y = y0; y < y1; y++) if (!same((y * w + x) * 4)) return false; return true; };
  let t = 0, b = h; if (sides.top) while (t < b && rowEmpty(t)) t++; if (sides.bottom) while (b > t && rowEmpty(b - 1)) b--;
  if (t >= b) return null;
  let l = 0, r = w; if (sides.left) while (l < r && colEmpty(l, t, b)) l++; if (sides.right) while (r > l && colEmpty(r - 1, t, b)) r--;
  return l >= r ? null : { x: l, y: t, w: r - l, h: b - t };
}

export type ApplyMode = 'normal' | 'multiply' | 'screen' | 'add' | 'subtract' | 'difference' | 'darken' | 'lighten';
const blend = (m: ApplyMode, d: number, s: number): number => {
  switch (m) {
    case 'multiply': return d * s / 255; case 'screen': return 255 - (255 - d) * (255 - s) / 255;
    case 'add': return d + s; case 'subtract': return d - s; case 'difference': return Math.abs(d - s);
    case 'darken': return Math.min(d, s); case 'lighten': return Math.max(d, s); default: return s;
  }
};
/** Channel of an RGBA buffer as 0..255 values. 0 R, 1 G, 2 B, 3 alpha, 4 luminosity. */
export function channelOf(rgba: Uint8ClampedArray, ch: 0 | 1 | 2 | 3 | 4, invert = false): Uint8ClampedArray {
  const n = rgba.length / 4, o = new Uint8ClampedArray(n);
  for (let i = 0; i < n; i++) { const v = ch === 4 ? 0.299 * rgba[i * 4] + 0.587 * rgba[i * 4 + 1] + 0.114 * rgba[i * 4 + 2] : rgba[i * 4 + ch]; o[i] = invert ? 255 - v : v; }
  return o;
}
/** Image > Apply Image: blends one picture (all colour channels, or a single channel as grey) into `dst`, in place. Same size buffers. */
export function applyImage(dst: Uint8ClampedArray, src: Uint8ClampedArray, o: { mode: ApplyMode; opacity: number; channel?: 0 | 1 | 2 | 3 | 4 | 'rgb'; invert?: boolean; preserveAlpha?: boolean }) {
  const op = Math.max(0, Math.min(1, o.opacity)), ch = o.channel ?? 'rgb', g = ch === 'rgb' ? null : channelOf(src, ch, o.invert);
  for (let i = 0; i < dst.length; i += 4) {
    for (let c = 0; c < 3; c++) {
      const s = g ? g[i / 4] : (o.invert ? 255 - src[i + c] : src[i + c]);
      const v = Math.max(0, Math.min(255, blend(o.mode, dst[i + c], s)));
      dst[i + c] = dst[i + c] + (v - dst[i + c]) * op;
    }
    if (!o.preserveAlpha && ch === 'rgb') dst[i + 3] = Math.max(dst[i + 3], src[i + 3] * op);
  }
}
/** Image > Calculations: two channels combined into a one-channel result (used as a selection). */
export function calculate(a: Uint8ClampedArray, b: Uint8ClampedArray, w: number, h: number, mode: ApplyMode, opacity = 1): Mask {
  const m = newMask(w, h), op = Math.max(0, Math.min(1, opacity));
  for (let i = 0; i < w * h; i++) { const v = Math.max(0, Math.min(255, blend(mode, a[i], b[i]))); m.data[i] = a[i] + (v - a[i]) * op; }
  return m;
}

/** Select > Focus Area: pixels in focus (high local detail). `range` 0..100 widens what counts as in focus; the result is feathered a little. */
export function focusAreaMask(rgba: Uint8ClampedArray, w: number, h: number, range = 50): Mask {
  const g = channelOf(rgba, 4), e = new Float32Array(w * h);
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) { const i = y * w + x; e[i] = Math.abs(4 * g[i] - g[i - 1] - g[i + 1] - g[i - w] - g[i + w]); }
  // box-average the edge energy so one in-focus patch becomes a region
  const r = Math.max(2, Math.round(Math.min(w, h) / 40)), S = new Float64Array((w + 1) * (h + 1));
  for (let y = 0; y < h; y++) { let row = 0; for (let x = 0; x < w; x++) { row += e[y * w + x]; S[(y + 1) * (w + 1) + x + 1] = S[y * (w + 1) + x + 1] + row; } }
  const avg = new Float32Array(w * h); let max = 0;
  for (let y = 0; y < h; y++) { const y0 = Math.max(0, y - r), y1 = Math.min(h, y + r + 1); for (let x = 0; x < w; x++) { const x0 = Math.max(0, x - r), x1 = Math.min(w, x + r + 1);
    const v = (S[y1 * (w + 1) + x1] - S[y0 * (w + 1) + x1] - S[y1 * (w + 1) + x0] + S[y0 * (w + 1) + x0]) / ((x1 - x0) * (y1 - y0)); avg[y * w + x] = v; if (v > max) max = v; } }
  const m = newMask(w, h); if (max < 4) return m;   // below this the picture is smooth everywhere: nothing is "in focus"
  const cut = max * (0.5 - 0.45 * Math.max(0, Math.min(100, range)) / 100), soft = cut * 0.5 + 1e-6;
  for (let i = 0; i < w * h; i++) m.data[i] = Math.max(0, Math.min(255, Math.round(255 * (avg[i] - cut + soft) / (2 * soft))));
  return m;
}

/** Layer > Layer Style > Scale Effects: sizes and distances times `pct`/100. Returns the number of effects changed. */
export function scaleEffects(effects: { type: string }[], pct: number): number {
  const f = pct / 100, keys = ['distance', 'size', 'blur', 'width'];
  let n = 0;
  for (const e of effects as unknown as Record<string, unknown>[]) { let hit = false; for (const k of keys) if (typeof e[k] === 'number') { e[k] = Math.round((e[k] as number) * f * 100) / 100; hit = true; } if (hit) n++; }
  return n;
}
/** Layer > Layer Style > Global Light: one light angle for every effect that has an angle. Returns how many effects changed. */
export function setGlobalLight(effects: { type: string }[], angle: number, altitude?: number): number {
  let n = 0;
  for (const e of effects as unknown as Record<string, unknown>[]) {
    if (typeof e.angle === 'number' && e.type !== 'gradientOverlay') { e.angle = angle; n++; if (altitude !== undefined && typeof e.altitude === 'number') e.altitude = altitude; }
  }
  return n;
}

/** Select > Find Layers: case-insensitive name match; kind filter optional. */
export function findLayers(layers: { id: string; name: string; kind: string }[], query: string, kind?: string): string[] {
  const q = query.trim().toLowerCase(); if (!q && !kind) return [];
  return layers.filter(l => (!q || l.name.toLowerCase().includes(q)) && (!kind || l.kind === kind)).map(l => l.id);
}

/** Edit > Fade: mixes the result of the last step back toward what it was before. pct 100 = keep the result, 0 = undo it. */
export function fade(before: Uint8ClampedArray, after: Uint8ClampedArray, pct: number): Uint8ClampedArray {
  const k = Math.max(0, Math.min(1, pct / 100)), o = new Uint8ClampedArray(after.length);
  for (let i = 0; i < after.length; i++) o[i] = before[i] + (after[i] - before[i]) * k;
  return o;
}

/** Layer > Copy CSS for shapes and text layers (a starting point for web work, not a full export). */
export function cssFor(l: { name: string; opacity: number; kind: string; w: number; h: number; text?: { text: string; size: number; fontId?: string; fx?: { color?: string }; align?: string }; shape?: { kind?: string; fill?: string; stroke?: string; strokeW?: number; radius?: number } }): string {
  const cls = '.' + (l.name.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'layer');
  const lines = [`width: ${Math.round(l.w)}px;`, `height: ${Math.round(l.h)}px;`];
  if (l.opacity < 1) lines.push(`opacity: ${Math.round(l.opacity * 100) / 100};`);
  if (l.kind === 'text' && l.text) {
    lines.push(`font-size: ${Math.round(l.text.size)}px;`);
    if (l.text.fx?.color) lines.push(`color: ${l.text.fx.color};`);
    if (l.text.align) lines.push(`text-align: ${l.text.align};`);
  } else if (l.shape) {
    if (l.shape.fill) lines.push(`background: ${l.shape.fill};`);
    if (l.shape.stroke && (l.shape.strokeW ?? 0) > 0) lines.push(`border: ${l.shape.strokeW}px solid ${l.shape.stroke};`);
    if (l.shape.kind === 'ellipse') lines.push('border-radius: 50%;'); else if (l.shape.radius) lines.push(`border-radius: ${Math.round(l.shape.radius)}px;`);
  }
  return `${cls} {\n  ${lines.join('\n  ')}\n}`;
}

/** Select > Transform Selection: scales (about the middle of the selection), rotates (degrees) and moves a selection mask; edges stay soft. */
export function transformMask(m: Mask, o: { sx?: number; sy?: number; rot?: number; dx?: number; dy?: number }): Mask {
  const out = newMask(m.w, m.h), sx = o.sx ?? 1, sy = o.sy ?? 1, a = -(o.rot ?? 0) * Math.PI / 180, dx = o.dx ?? 0, dy = o.dy ?? 0;
  let x0 = m.w, y0 = m.h, x1 = -1, y1 = -1;
  for (let y = 0; y < m.h; y++) for (let x = 0; x < m.w; x++) if (m.data[y * m.w + x]) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  if (x1 < 0) return out;
  const cx = (x0 + x1 + 1) / 2, cy = (y0 + y1 + 1) / 2, ca = Math.cos(a), sa = Math.sin(a);
  for (let y = 0; y < m.h; y++) for (let x = 0; x < m.w; x++) {
    const px = x + 0.5 - cx - dx, py = y + 0.5 - cy - dy;                   // back to the source frame: undo move, then rotation, then scale
    const rx = (px * ca - py * sa) / sx + cx - 0.5, ry = (px * sa + py * ca) / sy + cy - 0.5;
    const ix = Math.floor(rx), iy = Math.floor(ry), fx = rx - ix, fy = ry - iy;
    const g = (xx: number, yy: number) => (xx < 0 || yy < 0 || xx >= m.w || yy >= m.h ? 0 : m.data[yy * m.w + xx]);
    out.data[y * m.w + x] = (g(ix, iy) * (1 - fx) + g(ix + 1, iy) * fx) * (1 - fy) + (g(ix, iy + 1) * (1 - fx) + g(ix + 1, iy + 1) * fx) * fy;
  }
  return out;
}

/** True when a layer's pixels are fully transparent (Delete All Empty Layers). */
export function isEmptyPixels(rgba: Uint8ClampedArray): boolean { for (let i = 3; i < rgba.length; i += 4) if (rgba[i]) return false; return true; }
