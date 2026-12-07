/**
 * Depth map maths. Pure (no DOM, no ONNX), so every step is unit tested.
 *
 * Conventions:
 *  - The model (Depth Anything V2) predicts RELATIVE depth: larger raw values = nearer. It is not metric (no metres).
 *  - `raw` is exactly what the model returned (resized to the picture size) and is never modified.
 *  - `norm` is raw rescaled to 0..1 with 1 = nearest. Edits (levels, gamma, invert, smoothing) produce a new array from norm.
 */
import type { Mask } from './pixels.ts';

export interface DepthMap { w: number; h: number; raw: Float32Array; min: number; max: number }
export interface DepthEdit { black: number; white: number; gamma: number; contrast: number; invert: boolean; blur: number; edgeSmooth: number }
export const NEUTRAL_EDIT: DepthEdit = { black: 0, white: 1, gamma: 1, contrast: 0, invert: false, blur: 0, edgeSmooth: 0 };

/** Model input size: longest side `target` (518 by default) keeping the aspect ratio, each side rounded up to a multiple of 14 (the ViT patch size). */
export function planInput(w: number, h: number, target = 518): { w: number; h: number } {
  const s = target / Math.max(w, h), up = (v: number) => Math.max(14, Math.ceil(Math.round(v * s) / 14) * 14);
  return { w: up(w), h: up(h) };
}

/** RGBA pixels -> float32 NCHW tensor data, ImageNet normalisation ((v/255 - mean) / std). */
export function toTensor(rgba: Uint8ClampedArray | Uint8Array, w: number, h: number): Float32Array {
  const mean = [0.485, 0.456, 0.406], std = [0.229, 0.224, 0.225], n = w * h, out = new Float32Array(3 * n);
  for (let i = 0; i < n; i++) for (let c = 0; c < 3; c++) out[c * n + i] = (rgba[i * 4 + c] / 255 - mean[c]) / std[c];
  return out;
}

/** Bilinear resample of a single-channel float map. */
export function resizeMap(src: Float32Array, sw: number, sh: number, dw: number, dh: number): Float32Array {
  if (sw === dw && sh === dh) return src.slice();
  const out = new Float32Array(dw * dh);
  for (let y = 0; y < dh; y++) {
    const fy = Math.min(sh - 1, Math.max(0, (y + 0.5) * sh / dh - 0.5)), y0 = Math.floor(fy), y1 = Math.min(sh - 1, y0 + 1), ty = fy - y0;
    for (let x = 0; x < dw; x++) {
      const fx = Math.min(sw - 1, Math.max(0, (x + 0.5) * sw / dw - 0.5)), x0 = Math.floor(fx), x1 = Math.min(sw - 1, x0 + 1), tx = fx - x0;
      const a = src[y0 * sw + x0] * (1 - tx) + src[y0 * sw + x1] * tx, b = src[y1 * sw + x0] * (1 - tx) + src[y1 * sw + x1] * tx;
      out[y * dw + x] = a * (1 - ty) + b * ty;
    }
  }
  return out;
}

export function makeDepthMap(raw: Float32Array, w: number, h: number): DepthMap {
  let min = Infinity, max = -Infinity;
  for (let i = 0; i < raw.length; i++) { const v = raw[i]; if (!Number.isFinite(v)) throw new Error('The model returned invalid numbers (NaN or infinity).'); if (v < min) min = v; if (v > max) max = v; }
  return { w, h, raw, min, max };
}

/** raw -> 0..1, 1 = nearest. A flat map (max == min) becomes all zeros rather than dividing by zero. */
export function normalize(m: DepthMap): Float32Array {
  const out = new Float32Array(m.raw.length), span = m.max - m.min;
  if (span <= 1e-12) return out;
  for (let i = 0; i < out.length; i++) out[i] = (m.raw[i] - m.min) / span;
  return out;
}

/** Separable box blur on one channel (`passes` passes approximate a Gaussian). */
export function boxBlur(src: Float32Array, w: number, h: number, r: number, passes = 2): Float32Array {
  r = Math.round(r); if (r < 1) return src.slice();
  let a = src.slice(), b = new Float32Array(src.length);
  for (let p = 0; p < passes; p++) {
    for (let y = 0; y < h; y++) {                         // horizontal running sum with edge clamping
      let s = 0; const o = y * w;
      for (let k = -r; k <= r; k++) s += a[o + Math.min(w - 1, Math.max(0, k))];
      for (let x = 0; x < w; x++) { b[o + x] = s / (2 * r + 1); s += a[o + Math.min(w - 1, x + r + 1)] - a[o + Math.max(0, x - r)]; }
    }
    for (let x = 0; x < w; x++) {                         // vertical
      let s = 0;
      for (let k = -r; k <= r; k++) s += b[Math.min(h - 1, Math.max(0, k)) * w + x];
      for (let y = 0; y < h; y++) { a[y * w + x] = s / (2 * r + 1); s += b[Math.min(h - 1, y + r + 1) * w + x] - b[Math.max(0, y - r) * w + x]; }
    }
  }
  return a;
}

/** Edge-preserving smoothing: a joint bilateral filter whose range term comes from the photo's luminance, so depth stays sharp at object edges. */
export function guidedSmooth(depth: Float32Array, rgba: Uint8ClampedArray | Uint8Array, w: number, h: number, radius: number, sigmaRange = 0.1): Float32Array {
  radius = Math.round(radius); if (radius < 1) return depth.slice();
  const lum = new Float32Array(w * h); for (let i = 0; i < lum.length; i++) lum[i] = (0.299 * rgba[i * 4] + 0.587 * rgba[i * 4 + 1] + 0.114 * rgba[i * 4 + 2]) / 255;
  const out = new Float32Array(w * h), ss = 2 * (radius / 2) ** 2, sr = 2 * sigmaRange * sigmaRange;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const c = lum[y * w + x]; let acc = 0, ws = 0;
    for (let dy = -radius; dy <= radius; dy++) { const yy = y + dy; if (yy < 0 || yy >= h) continue; for (let dx = -radius; dx <= radius; dx++) { const xx = x + dx; if (xx < 0 || xx >= w) continue; const l = lum[yy * w + xx], wt = Math.exp(-(dx * dx + dy * dy) / ss - ((l - c) ** 2) / sr); acc += depth[yy * w + xx] * wt; ws += wt; } }
    out[y * w + x] = acc / ws;
  }
  return out;
}

/** Applies the depth editor settings to a normalised map. Order: smoothing -> black/white points -> gamma -> contrast -> invert. */
export function applyDepthEdit(norm: Float32Array, w: number, h: number, e: DepthEdit, rgba?: Uint8ClampedArray | Uint8Array): Float32Array {
  let d = norm;
  if (e.edgeSmooth > 0 && rgba) d = guidedSmooth(d, rgba, w, h, e.edgeSmooth);
  if (e.blur > 0) d = boxBlur(d, w, h, e.blur);
  const out = new Float32Array(d.length), span = Math.max(1e-6, e.white - e.black), g = 1 / Math.max(0.05, e.gamma), k = 1 + e.contrast;
  for (let i = 0; i < out.length; i++) {
    let v = Math.min(1, Math.max(0, (d[i] - e.black) / span));
    v = Math.pow(v, g);
    v = Math.min(1, Math.max(0, (v - 0.5) * k + 0.5));
    out[i] = e.invert ? 1 - v : v;
  }
  return out;
}

export const toGray8 = (d: Float32Array): Uint8ClampedArray => { const o = new Uint8ClampedArray(d.length); for (let i = 0; i < d.length; i++) o[i] = Math.round(Math.min(1, Math.max(0, d[i])) * 255); return o; };
export const toGray16 = (d: Float32Array): Uint16Array => { const o = new Uint16Array(d.length); for (let i = 0; i < d.length; i++) o[i] = Math.round(Math.min(1, Math.max(0, d[i])) * 65535); return o; };
export function grayToRgba(g: Uint8ClampedArray): Uint8ClampedArray { const o = new Uint8ClampedArray(g.length * 4); for (let i = 0; i < g.length; i++) { o[i * 4] = o[i * 4 + 1] = o[i * 4 + 2] = g[i]; o[i * 4 + 3] = 255; } return o; }

/** 256-bin histogram of a depth map. */
export function depthHistogram(d: Float32Array): Uint32Array { const h = new Uint32Array(256); for (let i = 0; i < d.length; i++) h[Math.round(Math.min(1, Math.max(0, d[i])) * 255)]++; return h; }

const TURBO: [number, number, number][] = [[48, 18, 59], [70, 107, 227], [40, 187, 236], [49, 242, 153], [163, 253, 60], [237, 207, 58], [251, 128, 34], [210, 49, 5], [122, 4, 3]];
/** False-colour image (turbo-style gradient: far = blue/purple, near = red). For viewing only: it is never used as depth data. */
export function falseColor(d: Float32Array): Uint8ClampedArray {
  const o = new Uint8ClampedArray(d.length * 4);
  for (let i = 0; i < d.length; i++) {
    const t = Math.min(1, Math.max(0, d[i])) * (TURBO.length - 1), a = Math.min(TURBO.length - 2, Math.floor(t)), f = t - a;
    for (let c = 0; c < 3; c++) o[i * 4 + c] = Math.round(TURBO[a][c] * (1 - f) + TURBO[a + 1][c] * f);
    o[i * 4 + 3] = 255;
  }
  return o;
}

/* ---------------------------------------------------------------- depth effects (all operate on a copy of the picture) */

export interface BlurFx { focus: number; range: number; maxRadius: number; mode: 'depth' | 'background' | 'foreground' }
/** Blur that grows with distance from the focus depth. `background` blurs only things farther than focus, `foreground` only nearer ones. */
export function depthBlur(rgba: Uint8ClampedArray, w: number, h: number, d: Float32Array, fx: BlurFx): Uint8ClampedArray {
  const LEVELS = 5, radii = Array.from({ length: LEVELS }, (_, i) => Math.round((fx.maxRadius * i) / (LEVELS - 1)));
  const planes: Uint8ClampedArray[] = radii.map(r => {
    if (r < 1) return rgba;
    const out = new Uint8ClampedArray(rgba.length), ch = [new Float32Array(w * h), new Float32Array(w * h), new Float32Array(w * h), new Float32Array(w * h)];
    for (let i = 0; i < w * h; i++) { const a = rgba[i * 4 + 3] / 255; ch[0][i] = rgba[i * 4] * a; ch[1][i] = rgba[i * 4 + 1] * a; ch[2][i] = rgba[i * 4 + 2] * a; ch[3][i] = a; }
    const bl = ch.map(c => boxBlur(c, w, h, r, 2));
    for (let i = 0; i < w * h; i++) { const a = bl[3][i]; out[i * 4] = a > 1e-6 ? bl[0][i] / a : 0; out[i * 4 + 1] = a > 1e-6 ? bl[1][i] / a : 0; out[i * 4 + 2] = a > 1e-6 ? bl[2][i] / a : 0; out[i * 4 + 3] = Math.round(a * 255); }
    return out;
  });
  const out = new Uint8ClampedArray(rgba.length), span = Math.max(0.05, 1 - fx.range);
  for (let i = 0; i < w * h; i++) {
    let dist = d[i] - fx.focus;                                   // > 0 nearer than focus, < 0 farther
    if (fx.mode === 'background') dist = Math.min(0, dist) ; else if (fx.mode === 'foreground') dist = Math.max(0, dist);
    const amt = Math.min(1, Math.max(0, (Math.abs(dist) - fx.range) / span)), t = amt * (LEVELS - 1), a = Math.min(LEVELS - 2, Math.floor(t)), f = t - a;
    for (let c = 0; c < 4; c++) out[i * 4 + c] = planes[a][i * 4 + c] * (1 - f) + planes[a + 1][i * 4 + c] * f;
  }
  return out;
}

/** Atmospheric haze: far pixels (low depth values) blend toward `color`. */
export function depthFog(rgba: Uint8ClampedArray, d: Float32Array, color: [number, number, number], density: number): Uint8ClampedArray {
  const out = new Uint8ClampedArray(rgba);
  for (let i = 0; i < d.length; i++) { const t = Math.min(1, Math.max(0, (1 - d[i]) * density)); for (let c = 0; c < 3; c++) out[i * 4 + c] = rgba[i * 4 + c] * (1 - t) + color[c] * t; }
  return out;
}

/** Depth colour grading: near pixels are tinted `near`, far pixels `far`, each by `strength` (0..1). */
export function depthGrade(rgba: Uint8ClampedArray, d: Float32Array, near: [number, number, number], far: [number, number, number], strength: number): Uint8ClampedArray {
  const out = new Uint8ClampedArray(rgba);
  for (let i = 0; i < d.length; i++) {
    const t = Math.min(1, Math.max(0, d[i]));
    for (let c = 0; c < 3; c++) { const tint = near[c] * t + far[c] * (1 - t), v = rgba[i * 4 + c] * (1 - strength) + (rgba[i * 4 + c] * tint / 128) * strength; out[i * 4 + c] = v; }
  }
  return out;
}

/** Selection-style mask of pixels whose depth lies in [from, to], with a soft `feather` (in depth units) at both ends. */
export function depthMask(d: Float32Array, w: number, h: number, from: number, to: number, feather: number): Mask {
  const lo = Math.min(from, to), hi = Math.max(from, to), f = Math.max(1e-4, feather), data = new Uint8ClampedArray(d.length);
  for (let i = 0; i < d.length; i++) { const v = d[i]; const m = Math.min(1, Math.max(0, Math.min((v - (lo - f)) / f, ((hi + f) - v) / f))); data[i] = Math.round(m * 255); }
  return { w, h, data };
}

/** Text stored in exported files. States plainly that the values are relative. */
export function depthMetadata(o: { model: string; sha256?: string; date: string; normalization: string; edits: string }): string {
  return `Depth map. Model: ${o.model}. Checkpoint SHA-256: ${o.sha256 ?? 'unknown'}. Created: ${o.date}. Normalization: ${o.normalization}. Edits: ${o.edits}. Values are RELATIVE depth (near = bright), not metric distance.`;
}

/** Same facts as key/value pairs for PNG text chunks. */
export function depthMetadataFields(o: { model: string; sha256?: string; date: string; normalization: string; edits: string }): Record<string, string> {
  return { Software: 'Local AI Image Studio (Moni Visual Pro)', Model: o.model, 'Checkpoint SHA-256': o.sha256 ?? 'unknown', Created: o.date, Normalization: o.normalization, Edits: o.edits, Note: 'Relative depth (near = bright), not metric distance.' };
}
