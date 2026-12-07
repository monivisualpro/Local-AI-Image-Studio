/**
 * Edge refinement ("Select and Mask" / Refine Edge) and colour decontamination, ported from the upstream project (see NOTICES.md)
 * (https://github.com/storytold/photocraft, Copyright ArtCraft Team and the upstream project contributors, MIT OR Apache-2.0; see NOTICES.md).
 *
 *  - Soft edges come from the guided filter (He, Sun & Tang, "Guided Image Filtering", ECCV 2010 / PAMI 2013): filtering the
 *    binary selection with the picture as guide fits a local linear model in every window, so the mask takes on the picture's
 *    soft transitions (hair, blur) inside a band of `radius` pixels around the selection edge. "Smart radius" adapts the band to
 *    the transition width seen in the picture.
 *  - Then, in the standard order: Smooth, Feather (Gaussian, sigma = feather / 2), Contrast and Shift Edge (grey dilation / erosion).
 *  - Decontaminate replaces fringe colours by the normalised-convolution average of nearby fully selected pixels.
 *
 * This is a single-threaded re-implementation (no tiling, no Refine Edge Brush) working on a crop around the selection.
 */
import { edt } from './inpaint.ts';

export interface RefineParams { radius: number; smartRadius: boolean; smooth: number; feather: number; contrast: number; shiftEdge: number }
export const DEFAULT_REFINE: RefineParams = { radius: 0, smartRadius: false, smooth: 0, feather: 0, contrast: 0, shiftEdge: 0 };
export interface RgbImage { w: number; h: number; px: Float32Array }   // 3 floats per pixel, 0..1
export const EPS = 1e-4;

const gfRadius = (p: RefineParams) => Math.min(64, Math.max(1, Math.ceil(p.radius)));
const smoothSigma = (p: RefineParams) => (Math.min(100, Math.max(0, p.smooth)) / 100) * 4;
const featherSigma = (p: RefineParams) => Math.max(0, p.feather) / 2;
/** Signed shift in pixels (fractional). 100% is max(radius, 4) px, clamped to ±64. */
export function shiftAmount(p: RefineParams): number { const px = (Math.min(100, Math.max(-100, p.shiftEdge)) / 100) * Math.max(p.radius, 4); return Number.isFinite(px) ? Math.min(64, Math.max(-64, px)) : 0; }
const shiftPx = (p: RefineParams) => { const a = shiftAmount(p); return Math.sign(a) * Math.ceil(Math.abs(a)); };
const usesImage = (p: RefineParams) => p.radius > 0;
/** Pixels read around an output pixel. */
export function halo(p: RefineParams): number {
  const g = gfRadius(p), edge = usesImage(p) ? Math.max(Math.ceil(p.radius), 2 * g + (p.smartRadius ? g + 1 : 0)) : 0;
  return edge + Math.ceil(3 * smoothSigma(p)) + Math.ceil(3 * featherSigma(p)) + Math.abs(shiftPx(p)) + 2;
}
/** How far the refined mask can extend beyond the original. */
export function spread(p: RefineParams): number { return (usesImage(p) ? Math.ceil(p.radius) : 0) + Math.ceil(3 * smoothSigma(p)) + Math.ceil(3 * featherSigma(p)) + Math.max(0, shiftPx(p)) + 1; }

/** Box mean with radius r (window clipped to the image, divided by the pixel count). */
export function boxMean(src: Float32Array, w: number, h: number, r: number): Float32Array {
  const tmp = new Float32Array(w * h), pre = new Float64Array(Math.max(w, h) + 1);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) pre[x + 1] = pre[x] + src[y * w + x];
    for (let x = 0; x < w; x++) { const lo = Math.max(0, x - r), hi = Math.min(w, x + r + 1); tmp[y * w + x] = (pre[hi] - pre[lo]) / (hi - lo); }
  }
  const out = new Float32Array(w * h), col = new Float64Array((h + 1) * w);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) col[(y + 1) * w + x] = col[y * w + x] + tmp[y * w + x];
  for (let y = 0; y < h; y++) { const lo = Math.max(0, y - r), hi = Math.min(h, y + r + 1), n = hi - lo; for (let x = 0; x < w; x++) out[y * w + x] = (col[hi * w + x] - col[lo * w + x]) / n; }
  return out;
}

/** Guided filter with a colour guide (He et al., Eq. 19–21: a_k = (Σ_k + εU)⁻¹ cov_k(I, p)). */
export function guidedFilterColor(guide: RgbImage, p: Float32Array, r: number, eps: number): Float32Array {
  const { w, h } = guide, n = w * h, chans = [0, 1, 2].map(c => { const a = new Float32Array(n); for (let i = 0; i < n; i++) a[i] = guide.px[i * 3 + c]; return a; });
  const mul = (a: Float32Array, b: Float32Array) => { const o = new Float32Array(n); for (let i = 0; i < n; i++) o[i] = a[i] * b[i]; return o; };
  const m = chans.map(c => boxMean(c, w, h, r)), mp = boxMean(p, w, h, r), mip = chans.map(c => boxMean(mul(c, p), w, h, r));
  const pairs: [number, number][] = [[0, 0], [0, 1], [0, 2], [1, 1], [1, 2], [2, 2]], mii = pairs.map(([a, b]) => boxMean(mul(chans[a], chans[b]), w, h, r));
  const av = [new Float32Array(n), new Float32Array(n), new Float32Array(n)], bv = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const mu = [m[0][i], m[1][i], m[2][i]], s = (k: number, a: number, b: number) => mii[k][i] - mu[a] * mu[b];
    const rr = s(0, 0, 0) + eps, rg = s(1, 0, 1), rb = s(2, 0, 2), gg = s(3, 1, 1) + eps, gb = s(4, 1, 2), bb = s(5, 2, 2) + eps;
    const cov = [mip[0][i] - mu[0] * mp[i], mip[1][i] - mu[1] * mp[i], mip[2][i] - mu[2] * mp[i]];
    const i00 = gg * bb - gb * gb, i01 = gb * rb - rg * bb, i02 = rg * gb - gg * rb, i11 = rr * bb - rb * rb, i12 = rb * rg - rr * gb, i22 = rr * gg - rg * rg;
    const det = rr * i00 + rg * i01 + rb * i02;
    let a0 = 0, a1 = 0, a2 = 0;
    if (Math.abs(det) >= 1e-30) { a0 = (i00 * cov[0] + i01 * cov[1] + i02 * cov[2]) / det; a1 = (i01 * cov[0] + i11 * cov[1] + i12 * cov[2]) / det; a2 = (i02 * cov[0] + i12 * cov[1] + i22 * cov[2]) / det; }
    av[0][i] = a0; av[1][i] = a1; av[2][i] = a2; bv[i] = mp[i] - a0 * mu[0] - a1 * mu[1] - a2 * mu[2];
  }
  const ma = av.map(a => boxMean(a, w, h, r)), mb = boxMean(bv, w, h, r), out = new Float32Array(n);
  for (let i = 0; i < n; i++) out[i] = ma[0][i] * chans[0][i] + ma[1][i] * chans[1][i] + ma[2][i] * chans[2][i] + mb[i];
  return out;
}

/** Separable Gaussian blur (edge-clamped). */
export function gaussianBlur(src: Float32Array, w: number, h: number, sigma: number): Float32Array {
  if (sigma < 0.1) return src.slice();
  const r = Math.ceil(sigma * 3), k = new Float32Array(2 * r + 1); let sum = 0;
  for (let i = -r; i <= r; i++) { k[i + r] = Math.exp(-(i * i) / (2 * sigma * sigma)); sum += k[i + r]; }
  for (let i = 0; i < k.length; i++) k[i] /= sum;
  const tmp = new Float32Array(w * h), out = new Float32Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { let a = 0; for (let i = 0; i < k.length; i++) a += src[y * w + Math.min(w - 1, Math.max(0, x + i - r))] * k[i]; tmp[y * w + x] = a; }
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { let a = 0; for (let i = 0; i < k.length; i++) a += tmp[Math.min(h - 1, Math.max(0, y + i - r)) * w + x] * k[i]; out[y * w + x] = a; }
  return out;
}

function squareStep(src: Float32Array, w: number, h: number, grow: boolean): Float32Array {
  const f = grow ? Math.max : Math.min, tmp = new Float32Array(w * h), out = new Float32Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { let v = src[y * w + x]; if (x > 0) v = f(v, src[y * w + x - 1]); if (x + 1 < w) v = f(v, src[y * w + x + 1]); tmp[y * w + x] = v; }
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { let v = tmp[y * w + x]; if (y > 0) v = f(v, tmp[(y - 1) * w + x]); if (y + 1 < h) v = f(v, tmp[(y + 1) * w + x]); out[y * w + x] = v; }
  return out;
}
function crossStep(src: Float32Array, w: number, h: number, grow: boolean): Float32Array {
  const f = grow ? Math.max : Math.min, out = new Float32Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { let v = src[y * w + x]; if (x > 0) v = f(v, src[y * w + x - 1]); if (x + 1 < w) v = f(v, src[y * w + x + 1]); if (y > 0) v = f(v, src[(y - 1) * w + x]); if (y + 1 < h) v = f(v, src[(y + 1) * w + x]); out[y * w + x] = v; }
  return out;
}
/** Grey dilation (grow) or erosion with the octagonal element of r alternating 3×3 square / cross steps. */
export function morph(src: Float32Array, w: number, h: number, r: number, grow: boolean): Float32Array {
  let a: Float32Array = src.slice(); for (let i = 0; i < r; i++) a = i % 2 === 0 ? squareStep(a, w, h, grow) : crossStep(a, w, h, grow); return a;
}

function windowExtreme(src: Float32Array, w: number, h: number, r: number, max: boolean): Float32Array {
  const f = max ? Math.max : Math.min, tmp = new Float32Array(w * h), out = new Float32Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { let v = src[y * w + x]; for (let d = Math.max(0, x - r); d <= Math.min(w - 1, x + r); d++) v = f(v, src[y * w + d]); tmp[y * w + x] = v; }
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { let v = tmp[y * w + x]; for (let d = Math.max(0, y - r); d <= Math.min(h - 1, y + r); d++) v = f(v, tmp[d * w + x]); out[y * w + x] = v; }
  return out;
}
/** Per-pixel transition width (pixels) of the guide's luminance: local range / local max gradient (a sharp step gives ~2, a ramp of width L gives ~L). */
export function edgeWidth(img: RgbImage, r: number): Float32Array {
  const { w, h } = img, y = new Float32Array(w * h), g = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++) y[i] = 0.299 * img.px[i * 3] + 0.587 * img.px[i * 3 + 1] + 0.114 * img.px[i * 3 + 2];
  for (let yy = 0; yy < h; yy++) for (let xx = 0; xx < w; xx++) {
    const gx = (y[yy * w + Math.min(w - 1, xx + 1)] - y[yy * w + Math.max(0, xx - 1)]) / 2, gy = (y[Math.min(h - 1, yy + 1) * w + xx] - y[Math.max(0, yy - 1) * w + xx]) / 2;
    g[yy * w + xx] = Math.hypot(gx, gy);
  }
  const gm = windowExtreme(g, w, h, r, true), hi = windowExtreme(y, w, h, r, true), lo = windowExtreme(y, w, h, r, false), out = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++) out[i] = (hi[i] - lo[i]) / Math.max(gm[i], 1e-4);
  return out;
}

function shiftMask(src: Float32Array, w: number, h: number, amount: number): Float32Array {
  const mag = Math.abs(amount); if (!Number.isFinite(mag) || mag < 1e-4) return src.slice();
  const grow = amount > 0, whole = Math.floor(mag), frac = mag - whole;
  if (frac < 1e-4) return morph(src, w, h, whole, grow);
  const lo = whole === 0 ? src.slice() : morph(src, w, h, whole, grow), hi = morph(src, w, h, whole + 1, grow), out = new Float32Array(w * h);
  for (let i = 0; i < out.length; i++) out[i] = lo[i] + (hi[i] - lo[i]) * frac;
  return out;
}

/** Refines a soft mask buffer `m` (w × h, 0..1) with `img` as guide (needed when radius > 0). */
export function refineBuffer(img: RgbImage | null, m: Float32Array, w: number, h: number, p: RefineParams, brush: EdgeBrush | null = null): Float32Array {
  let a: Float32Array = m.slice();
  if (usesImage(p) && img) {
    const bin = new Uint8Array(w * h), boundary = new Uint8Array(w * h); let any = false;
    for (let i = 0; i < w * h; i++) bin[i] = m[i] >= 0.5 ? 1 : 0;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = y * w + x, v = bin[i]; if ((x > 0 && bin[i - 1] !== v) || (x + 1 < w && bin[i + 1] !== v) || (y > 0 && bin[i - w] !== v) || (y + 1 < h && bin[i + w] !== v)) { boundary[i] = 1; any = true; } }
    if (any) {
      const dist = edt(boundary, w, h), r = gfRadius(p), q = guidedFilterColor(img, m, r, EPS), widths = p.smartRadius ? edgeWidth(img, r) : null;
      for (let i = 0; i < w * h; i++) {
        const reff = widths ? Math.min(Math.max(p.radius, 1.5), Math.max(1.5, widths[i])) : p.radius;
        let wgt = Math.min(1, Math.max(0, reff + 1 - dist[i]));
        if (brush && brush.v[i] < 0) wgt *= 1 + brush.v[i];   // restored by the brush: the original edge
        if (wgt > 0) a[i] = m[i] + (Math.min(1, Math.max(0, q[i])) - m[i]) * wgt;
      }
    }
  }
  if (brush && img && brush.v.some(v => v > 0)) {   // added by the brush: coverage estimated from the picture
    const est = estimateBrushed(img, m, brush.v, w, h, brush.window);
    for (let i = 0; i < a.length; i++) if (brush.v[i] > 0) a[i] += (est[i] - a[i]) * brush.v[i];
  }
  const ss = smoothSigma(p);
  if (ss >= 0.3) { a = gaussianBlur(a, w, h, ss); const gain = 1 + ss; for (let i = 0; i < a.length; i++) a[i] = Math.min(1, Math.max(0, (a[i] - 0.5) * gain + 0.5)); }
  a = gaussianBlur(a, w, h, featherSigma(p));
  if (p.contrast > 0) { const gain = 1 / (1 - (0.99 * Math.min(100, p.contrast)) / 100); for (let i = 0; i < a.length; i++) a[i] = Math.min(1, Math.max(0, (a[i] - 0.5) * gain + 0.5)); }
  const amount = shiftAmount(p); if (Math.abs(amount) >= 1e-4) a = shiftMask(a, w, h, amount);
  return a;
}

export interface Box { x0: number; y0: number; x1: number; y1: number }
export function maskBounds(m: ArrayLike<number>, w: number, h: number, min = 1e-6): Box | null {
  let x0 = w, y0 = h, x1 = -1, y1 = -1;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (m[y * w + x] >= min) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  return x1 < 0 ? null : { x0, y0, x1: x1 + 1, y1: y1 + 1 };
}

/**
 * Refines a whole-picture mask: crops to the mask's bounds grown by what the settings can reach, refines the crop and pastes it back.
 * `guide` is the whole picture (RGB, 0..1); read only when radius > 0.
 */
export function refineMask(guide: RgbImage | null, mask: Float32Array, w: number, h: number, p: RefineParams, brush: EdgeBrush | null = null): Float32Array {
  let b = maskBounds(mask, w, h); const bb = brush ? maskBounds(brush.v.map(Math.abs), w, h) : null;
  if (bb) b = b ? { x0: Math.min(b.x0, bb.x0), y0: Math.min(b.y0, bb.y0), x1: Math.max(b.x1, bb.x1), y1: Math.max(b.y1, bb.y1) } : bb;
  if (!b) return mask.slice();
  const g = halo(p) + (brush ? brush.window * 4 : 0), s = spread(p), x0 = Math.max(0, b.x0 - Math.max(g, s)), y0 = Math.max(0, b.y0 - Math.max(g, s)), x1 = Math.min(w, b.x1 + Math.max(g, s)), y1 = Math.min(h, b.y1 + Math.max(g, s));
  const cw = x1 - x0, ch = y1 - y0, cm = new Float32Array(cw * ch); let cg: RgbImage | null = null, cb: EdgeBrush | null = null;
  for (let y = 0; y < ch; y++) for (let x = 0; x < cw; x++) cm[y * cw + x] = mask[(y + y0) * w + x + x0];
  if (guide && (usesImage(p) || brush)) { cg = { w: cw, h: ch, px: new Float32Array(cw * ch * 3) }; for (let y = 0; y < ch; y++) for (let x = 0; x < cw; x++) for (let c = 0; c < 3; c++) cg.px[(y * cw + x) * 3 + c] = guide.px[((y + y0) * w + x + x0) * 3 + c]; }
  if (brush) { cb = { v: new Float32Array(cw * ch), window: brush.window }; for (let y = 0; y < ch; y++) for (let x = 0; x < cw; x++) cb.v[y * cw + x] = brush.v[(y + y0) * w + x + x0]; }
  const r = refineBuffer(cg, cm, cw, ch, p, cb), out = mask.slice();
  for (let y = 0; y < ch; y++) for (let x = 0; x < cw; x++) out[(y + y0) * w + x + x0] = r[y * cw + x];
  return out;
}

/**
 * Decontaminates colours in the soft fringe of `alpha`: each fringe pixel moves towards the average colour of nearby fully selected
 * pixels (normalised convolution with a box of radius max(radius, 3), widened ×4 where no such pixel is near), by `amount`% scaled by
 * its transparency. `rgba` is changed in place (8-bit straight RGBA); returns the number of pixels touched.
 */
export function decontaminate(rgba: Uint8ClampedArray, alpha: Float32Array, w: number, h: number, radius: number, amount: number): number {
  const rad = Math.ceil(Math.max(radius, 3)), amt = Math.min(100, Math.max(0, amount)) / 100, soft = (a: number) => a > 0.02 && a < 0.98;
  const b = maskBounds(alpha, w, h); if (!b || amt === 0) return 0;
  const g = rad * 4, x0 = Math.max(0, b.x0 - g), y0 = Math.max(0, b.y0 - g), x1 = Math.min(w, b.x1 + g), y1 = Math.min(h, b.y1 + g), cw = x1 - x0, ch = y1 - y0, n = cw * ch;
  const wts = new Float32Array(n);
  for (let y = 0; y < ch; y++) for (let x = 0; x < cw; x++) { const gi = (y + y0) * w + x + x0; if (alpha[gi] >= 0.98) wts[y * cw + x] = rgba[gi * 4 + 3] / 255; }
  const den = boxMean(wts, cw, ch, rad), den2 = boxMean(wts, cw, ch, rad * 4), nums: [Float32Array, Float32Array][] = [];
  for (let c = 0; c < 3; c++) { const v = new Float32Array(n); for (let y = 0; y < ch; y++) for (let x = 0; x < cw; x++) v[y * cw + x] = wts[y * cw + x] * rgba[((y + y0) * w + x + x0) * 4 + c]; nums.push([boxMean(v, cw, ch, rad), boxMean(v, cw, ch, rad * 4)]); }
  const out = rgba.slice(); let touched = 0;
  for (let y = 0; y < ch; y++) for (let x = 0; x < cw; x++) {
    const i = y * cw + x, gi = (y + y0) * w + x + x0, a = alpha[gi]; if (!soft(a)) continue;
    const k = amt * Math.min(1, Math.max(0, (1 - a) * 4)); if (k === 0) continue;
    let changed = false;
    for (let c = 0; c < 3; c++) {
      const v = rgba[gi * 4 + c], f = den[i] > 1e-4 ? nums[c][0][i] / den[i] : den2[i] > 1e-4 ? nums[c][1][i] / den2[i] : v;
      out[gi * 4 + c] = v + (f - v) * k; if (f !== v) changed = true;
    }
    if (changed) touched++;
  }
  rgba.set(out); return touched;
}

/* ------------------------------------------------------------ Refine Edge Brush */
/** Signed brush coverage (-1 restore the original edge … +1 let the picture decide) and the box radius of its colour estimate. */
export interface EdgeBrush { v: Float32Array; window: number }
export interface EdgeStroke { points: [number, number][]; size: number; add: boolean }
const segDist = (px: number, py: number, a: [number, number], b: [number, number]) => {
  const dx = b[0] - a[0], dy = b[1] - a[1], l2 = dx * dx + dy * dy, t = l2 > 0 ? Math.min(1, Math.max(0, ((px - a[0]) * dx + (py - a[1]) * dy) / l2)) : 0; return Math.hypot(px - (a[0] + t * dx), py - (a[1] + t * dy));
};
/** Paints the strokes in order over a `w`×h buffer (each moves the value towards +1 for Add or -1 for Restore by its capsule coverage). Null if nothing was painted. */
export function edgeBrush(strokes: EdgeStroke[], w: number, h: number): EdgeBrush | null {
  const v = new Float32Array(w * h); let maxAdd = 0, any = false;
  for (const st of strokes) {
    if (!Number.isFinite(st.size) || !st.points.length || st.points.some(q => !Number.isFinite(q[0]) || !Number.isFinite(q[1]))) continue;
    const r = Math.min(5000, Math.max(1, st.size)) / 2, target = st.add ? 1 : -1; if (st.add) maxAdd = Math.max(maxAdd, 2 * r);
    const segs: [[number, number], [number, number]][] = st.points.length === 1 ? [[st.points[0], st.points[0]]] : st.points.slice(1).map((q, i) => [st.points[i], q]);
    const cov = new Float32Array(w * h);   // this stroke's own union coverage, so overlapping dabs of one stroke do not accumulate
    for (const [a, b] of segs) {
      const x0 = Math.max(0, Math.floor(Math.min(a[0], b[0]) - r - 1)), y0 = Math.max(0, Math.floor(Math.min(a[1], b[1]) - r - 1)), x1 = Math.min(w, Math.ceil(Math.max(a[0], b[0]) + r + 1)), y1 = Math.min(h, Math.ceil(Math.max(a[1], b[1]) + r + 1));
      for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) { const c = Math.min(1, Math.max(0, r + 0.5 - segDist(x + 0.5, y + 0.5, a, b))); if (c > cov[y * w + x]) cov[y * w + x] = c; }
    }
    for (let i = 0; i < v.length; i++) if (cov[i] > 0) { v[i] += (target - v[i]) * cov[i]; any = true; }
  }
  return any ? { v, window: Math.min(64, Math.max(4, Math.ceil(maxAdd))) } : null;
};
/** Coverage the picture implies where the brush adds: pixels' position between the nearby certain-foreground and certain-background colours (projection onto F−B). */
export function estimateBrushed(img: RgbImage, m: Float32Array, brush: Float32Array, w: number, h: number, window: number): Float32Array {
  const n = w * h, known = (fg: boolean) => { const o = new Float32Array(n); for (let i = 0; i < n; i++) if (brush[i] <= 0 && (fg ? m[i] >= 0.98 : m[i] <= 0.02)) o[i] = 1; return o; };
  const wf = known(true), wb = known(false);
  const means = (wt: Float32Array, r: number) => { const sums = [0, 1, 2].map(c => { const v = new Float32Array(n); for (let i = 0; i < n; i++) v[i] = img.px[i * 3 + c] * wt[i]; return boxMean(v, w, h, r); }); return { d: boxMean(wt, w, h, r), s: sums }; };
  const near = [means(wf, window), means(wb, window)], far = [means(wf, window * 4), means(wb, window * 4)];
  const mean = (k: number, i: number): [number, number, number] | null => { for (const set of [near, far]) { const d = set[k].d[i]; if (d >= 1e-4) return [set[k].s[0][i] / d, set[k].s[1][i] / d, set[k].s[2][i] / d]; } return null; };
  const out = m.slice();
  for (let i = 0; i < n; i++) {
    if (brush[i] <= 0) continue; const f = mean(0, i), b = mean(1, i); if (!f || !b) continue;
    let num = 0, den = 0; for (let c = 0; c < 3; c++) { num += (img.px[i * 3 + c] - b[c]) * (f[c] - b[c]); den += (f[c] - b[c]) ** 2; }
    if (den > 1e-4) out[i] = Math.min(1, Math.max(0, num / den));
  }
  return out;
}
