/**
 * Brush engine: tip model, dynamics (shape / scatter / transfer / colour), pen-response curves, smoothing, stroke walking and
 * dab rasterisation.
 *
 * TypeScript re-implementation of the model in the upstream project's `crates/paint` (`brush.rs`, `dynamics.rs`, `curve.rs`, `rng.rs`,
 * `procedural.rs`, round-tip profile in `lib.rs`) — https://github.com/storytold/photocraft, Copyright (c) 2026 ArtCraft Team and
 * the upstream project (see NOTICES.md) contributors, MIT OR Apache-2.0; see NOTICES.md. Written from the same behaviour, not copied: own random
 * generator (32-bit finaliser instead of 64-bit splitmix), single-threaded, no SIMD. Dual Brush and Wet Edges are our own versions of the
 * editor features (a stamp field laid over the document; an edge build-up on the finished stroke). The engine has no Mixer and no tilt
 * projection (the Mixer brush tool is separate, in retouch.ts). Units: sizes in pixels, angles in degrees, percentages as 0..1 (scatter may exceed 1).
 */

/* ------------------------------------------------------------------ random */
const mix32 = (z: number): number => { z = Math.imul(z ^ (z >>> 16), 0x85ebca6b); z = Math.imul(z ^ (z >>> 13), 0xc2b2ae35); return (z ^ (z >>> 16)) >>> 0; };
/** Deterministic value in [0,1) for (seed, index, stream). */
export function rand01(seed: number, index: number, stream: number): number {
  const h = mix32((seed | 0) ^ mix32(Math.imul(index | 0, 0x9e3779b1) ^ Math.imul(stream | 0, 0x7feb352d)));
  return (h >>> 8) / 16777216;
}
export const randSigned = (seed: number, index: number, stream: number) => rand01(seed, index, stream) * 2 - 1;
export const hash2 = (x: number, y: number, salt: number): number => (mix32(Math.imul(x | 0, 0x27d4eb2f) ^ mix32(Math.imul(y | 0, 0x165667b1) ^ (salt | 0))) >>> 8) / 16777216;
export const STREAM = { SIZE: 1, ANGLE: 2, ROUNDNESS: 3, FLIP_X: 4, FLIP_Y: 5, SCATTER_X: 6, SCATTER_Y: 7, COUNT: 8, OPACITY: 9, FLOW: 10, FG_BG: 11, HUE: 12, SAT: 13, BRIGHT: 14, DEPTH: 15 } as const;

/* ------------------------------------------------------------------- curve */
/** Monotone cubic (Fritsch–Carlson) response curve over 0..1 with up to 16 control points; linear by default. */
export class ResponseCurve {
  readonly xs: number[]; readonly ys: number[]; private ms: number[];
  constructor(points: [number, number][] = [[0, 0], [1, 1]]) {
    let pts = points.filter(p => Number.isFinite(p[0]) && Number.isFinite(p[1])).map(p => [Math.min(1, Math.max(0, p[0])), Math.min(1, Math.max(0, p[1]))] as [number, number]).sort((a, b) => a[0] - b[0]);
    const dd: [number, number][] = []; for (const p of pts) { const l = dd[dd.length - 1]; if (l && Math.abs(l[0] - p[0]) < 1e-6) l[1] = p[1]; else dd.push([p[0], p[1]]); }
    pts = dd.slice(0, 16);
    if (pts.length < 2) pts = [[0, 0], [1, 1]];
    this.xs = pts.map(p => p[0]); this.ys = []; let prev = 0;
    pts.forEach((p, k) => { prev = k === 0 ? p[1] : Math.max(p[1], prev); this.ys.push(prev); });
    const n = pts.length, d: number[] = []; for (let k = 0; k < n - 1; k++) d.push((this.ys[k + 1] - this.ys[k]) / (this.xs[k + 1] - this.xs[k]));
    const m = new Array<number>(n).fill(0); m[0] = d[0]; m[n - 1] = d[n - 2];
    for (let k = 1; k < n - 1; k++) m[k] = d[k - 1] * d[k] <= 0 ? 0 : (d[k - 1] + d[k]) / 2;
    for (let k = 0; k < n - 1; k++) {
      if (d[k] === 0) { m[k] = 0; m[k + 1] = 0; continue; }
      const a = m[k] / d[k], b = m[k + 1] / d[k], s = a * a + b * b;
      if (s > 9) { const t = 3 / Math.sqrt(s); m[k] = t * a * d[k]; m[k + 1] = t * b * d[k]; }
    }
    this.ms = m;
  }
  get linear(): boolean { return this.xs.length === 2 && this.xs[0] === 0 && this.xs[1] === 1 && this.ys[0] === 0 && this.ys[1] === 1; }
  points(): [number, number][] { return this.xs.map((x, i) => [x, this.ys[i]]); }
  eval(x: number): number {
    x = Number.isNaN(x) ? 0 : Math.min(1, Math.max(0, x));
    if (this.linear) return x;
    const n = this.xs.length; if (x <= this.xs[0]) return this.ys[0]; if (x >= this.xs[n - 1]) return this.ys[n - 1];
    let k = 0; while (k < n - 2 && this.xs[k + 1] <= x) k++;
    const h = this.xs[k + 1] - this.xs[k], t = (x - this.xs[k]) / h, t2 = t * t, t3 = t2 * t;
    const y = (2 * t3 - 3 * t2 + 1) * this.ys[k] + (t3 - 2 * t2 + t) * h * this.ms[k] + (-2 * t3 + 3 * t2) * this.ys[k + 1] + (t3 - t2) * h * this.ms[k + 1];
    return Math.min(Math.max(y, Math.min(this.ys[k], this.ys[k + 1])), Math.max(this.ys[k], this.ys[k + 1]));
  }
}

/* ------------------------------------------------------------------- model */
export type Control = 'off' | 'fade' | 'penPressure' | 'penTilt' | 'stylusWheel' | 'rotation' | 'initialDirection' | 'direction';
export interface Dynamic { jitter: number; control: Control; fadeSteps: number; minimum: number; curve: ResponseCurve }
export const dyn = (p: Partial<Dynamic> = {}): Dynamic => ({ jitter: 0, control: 'off', fadeSteps: 25, minimum: 0, curve: new ResponseCurve(), ...p });
const isActive = (d: Dynamic) => d.jitter > 0 || d.control !== 'off';

export type TipId = 'round' | 'chalk' | 'spatter' | 'bristle' | 'charcoal' | 'star' | 'sponge' | 'leaf' | 'custom';
export type MaskMode = 'multiply' | 'subtract' | 'darken' | 'overlay' | 'colorDodge' | 'colorBurn' | 'linearBurn' | 'hardMix';
export type PatternStyle = 'noise' | 'canvas' | 'paper' | 'dots';

export interface ShapeDynamics { enabled: boolean; size: Dynamic; tiltScale: number; angle: Dynamic; roundness: Dynamic; flipXJitter: boolean; flipYJitter: boolean }
export interface Scattering { enabled: boolean; scatter: Dynamic; bothAxes: boolean; count: number; countJitter: Dynamic }
export interface Texture { enabled: boolean; style: PatternStyle; size: number; seed: number; invert: boolean; scale: number; brightness: number; contrast: number; eachTip: boolean; mode: MaskMode; depth: number; depthJitter: Dynamic }
export interface ColorDynamics { enabled: boolean; perTip: boolean; fgBg: Dynamic; hueJitter: number; saturationJitter: number; brightnessJitter: number; purity: number }
export interface Transfer { enabled: boolean; opacity: Dynamic; flow: Dynamic }
export interface Smoothing { enabled: boolean; amount: number; pulledString: boolean; catchUp: boolean; catchUpOnEnd: boolean; adjustForZoom: boolean }

/** Dual Brush: a second tip (size relative to the main brush) is laid over the page as a field of stamps; the main dab keeps only what the field lets through (mode). */
export interface DualBrush { enabled: boolean; tip: TipId; size: number; hardness: number; spacing: number; scatter: number; count: number; mode: MaskMode; depth: number }
/** Wet Edges: edges of the finished stroke build up while the centre turns see-through, like watercolour. amount 0..1. */
export interface WetEdges { enabled: boolean; amount: number }
export interface BrushSettings {
  size: number; hardness: number; spacing: number; flow: number; opacity: number; pressureSize: boolean; pressureOpacity: boolean;
  color: [number, number, number, number]; background: [number, number, number, number]; erase: boolean;
  tip: TipId; angle: number; roundness: number; flipX: boolean; flipY: boolean; aliased: boolean; seed: number;
  shapeDynamics: ShapeDynamics; scattering: Scattering; texture: Texture; colorDynamics: ColorDynamics; transfer: Transfer; smoothing: Smoothing;
  dual: DualBrush; wetEdges: WetEdges;
}
export function defaultBrush(): BrushSettings {
  return {
    size: 30, hardness: 0.8, spacing: 0.15, flow: 1, opacity: 1, pressureSize: false, pressureOpacity: false,
    color: [0, 0, 0, 1], background: [1, 1, 1, 1], erase: false, tip: 'round', angle: 0, roundness: 1, flipX: false, flipY: false, aliased: false, seed: 1,
    shapeDynamics: { enabled: false, size: dyn(), tiltScale: 0, angle: dyn(), roundness: dyn(), flipXJitter: false, flipYJitter: false },
    scattering: { enabled: false, scatter: dyn(), bothAxes: false, count: 1, countJitter: dyn() },
    texture: { enabled: false, style: 'paper', size: 128, seed: 1, invert: false, scale: 1, brightness: 0, contrast: 0, eachTip: false, mode: 'multiply', depth: 1, depthJitter: dyn() },
    colorDynamics: { enabled: false, perTip: true, fgBg: dyn(), hueJitter: 0, saturationJitter: 0, brightnessJitter: 0, purity: 0 },
    transfer: { enabled: false, opacity: dyn(), flow: dyn() },
    smoothing: { enabled: false, amount: 0, pulledString: false, catchUp: false, catchUpOnEnd: false, adjustForZoom: true },
    dual: { enabled: false, tip: 'spatter', size: 0.5, hardness: 0.8, spacing: 0.6, scatter: 0.5, count: 1, mode: 'multiply', depth: 1 },
    wetEdges: { enabled: false, amount: 0.7 },
  };
}
export function cloneBrush(b: BrushSettings): BrushSettings { // ResponseCurve is immutable, so a structural copy is enough
  const c = JSON.parse(JSON.stringify(b, (_k, v) => (v instanceof ResponseCurve ? { __curve: v.points() } : v)), (_k, v) => (v && typeof v === 'object' && '__curve' in v ? new ResponseCurve(v.__curve) : v));
  return c as BrushSettings;
}

/* ---------------------------------------------------------------- round tip */
// Core radius fraction and Gaussian shoulder width fraction by hardness 0, .1 … 1 (a fit to a measured round tip).
const TIP_SHAPE: [number, number][] = [[0, 0.664], [0.14, 0.58], [0.28, 0.5], [0.4, 0.44], [0.52, 0.36], [0.63, 0.29], [0.7, 0.24], [0.78, 0.19], [0.84, 0.15], [0.89, 0.11], [1, 0]];
const TIP_EDGE_PX = 1.2;
export function tipShape(radius: number, hardness: number): [number, number] {
  const h = (Number.isNaN(hardness) ? 0 : Math.min(1, Math.max(0, hardness))) * 10, i = Math.min(Math.floor(h), 9), t = h - i, a = TIP_SHAPE[i], b = TIP_SHAPE[i + 1];
  const r0 = a[0] + (b[0] - a[0]) * t, s = a[1] + (b[1] - a[1]) * t, r = Number.isFinite(radius) ? Math.max(0, radius) : 0, edge = Math.max(0.25, Math.min(TIP_EDGE_PX, 0.3 * r));
  return [Math.max(0, Math.min(r0 * r, r - edge)), Math.max(s * r, edge, 1e-3)];
}
/** exp(-u) as (1 - u/64)^64 by six squarings: exact arithmetic, 0 from u = 64. */
const softExp = (u: number) => { let g = Math.min(1, Math.max(0, 1 - u / 64)); for (let i = 0; i < 6; i++) g *= g; return g; };
export function tipFalloff(d: number, radius: number, hardness: number): number { const [r0, s] = tipShape(radius, hardness); if (d <= r0) return 1; const x = (d - r0) / s; return softExp(x * x); }
export const tipReach = (radius: number, hardness: number) => { const [r0, s] = tipShape(radius, hardness); return r0 + 2.6 * s; };

/* ------------------------------------------------------------ tips & patterns */
export interface Gray { w: number; h: number; data: Float32Array }
const vnoise = (x: number, y: number, period: number, salt: number) => {
  const x0 = Math.floor(x), y0 = Math.floor(y), sm = (t: number) => t * t * (3 - 2 * t), tx = sm(x - x0), ty = sm(y - y0);
  const h = (i: number, j: number) => hash2(((i % period) + period) % period, ((j % period) + period) % period, salt);
  const a = h(x0, y0) + (h(x0 + 1, y0) - h(x0, y0)) * tx, b = h(x0, y0 + 1) + (h(x0 + 1, y0 + 1) - h(x0, y0 + 1)) * tx; return a + (b - a) * ty;
};
const fbm = (x: number, y: number, size: number, cells: number, oct: number, salt: number) => { let sum = 0, amp = 1, norm = 0, c = cells; for (let o = 0; o < oct; o++) { sum += vnoise(x / size * c, y / size * c, c, salt + o * 7919) * amp; norm += amp; amp *= 0.5; c *= 2; } return sum / norm; };
const fromFn = (n: number, f: (x: number, y: number) => number): Gray => { const data = new Float32Array(n * n); for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) data[y * n + x] = Math.min(1, Math.max(0, f(x, y))); return { w: n, h: n, data }; };

const patternCache = new Map<string, Gray>();
export function pattern(style: PatternStyle, size: number, seed: number): Gray {
  const key = `${style}/${size}/${seed}`, hit = patternCache.get(key); if (hit) return hit;
  const n = Math.min(1024, Math.max(8, Math.round(size))), salt = seed * 16777619 + 17;
  const g = fromFn(n, (x, y) => {
    const fx = x + 0.5, fy = y + 0.5;
    if (style === 'noise') return fbm(fx, fy, n, 8, 4, salt);
    if (style === 'paper') { const base = fbm(fx, fy, n, 16, 4, salt), grain = hash2(x, y, salt ^ 0x55); return (base - 0.5) * 2.2 + 0.5 + (grain - 0.5) * 0.35; }
    if (style === 'canvas') { const p = 8, cx = Math.floor(fx / p), cy = Math.floor(fy / p), u = (fx / p) % 1, v = (fy / p) % 1, top = (cx + cy) % 2 === 0 ? Math.sin(Math.PI * u) : Math.sin(Math.PI * v); return 0.25 + 0.65 * top + (hash2(x, y, salt) - 0.5) * 0.15; }
    const p = 8, u = (fx / p) % 1 - 0.5, v = (fy / p) % 1 - 0.5, d = Math.hypot(u, v), t = Math.min(1, Math.max(0, (0.35 - d) / 0.1 + 0.5)); return 1 - t * t * (3 - 2 * t);
  });
  if (patternCache.size > 24) patternCache.clear(); patternCache.set(key, g); return g;
}
const tipCache = new Map<string, Gray>();
/** The user's own tip (Edit > Define Brush Tip): coverage 0..1, square, at most 128 px. null until one is defined. */
let customTip: Gray | null = null;
export const setCustomTip = (g: Gray | null) => { customTip = g; };
export const hasCustomTip = () => customTip !== null;
/** Builds a tip from picture pixels: dark and opaque paints, light or transparent does not. Centred in a square, longest side scaled to <= 128. */
export function tipFromPixels(data: Uint8ClampedArray, w: number, h: number, invert = false): Gray {
  const k = Math.min(1, 128 / Math.max(w, h)), tw = Math.max(1, Math.round(w * k)), th = Math.max(1, Math.round(h * k)), n = Math.max(tw, th), data2 = new Float32Array(n * n), ox = Math.floor((n - tw) / 2), oy = Math.floor((n - th) / 2);
  for (let y = 0; y < th; y++) for (let x = 0; x < tw; x++) {
    const sx0 = Math.floor(x / k), sx1 = Math.max(sx0 + 1, Math.min(w, Math.floor((x + 1) / k))), sy0 = Math.floor(y / k), sy1 = Math.max(sy0 + 1, Math.min(h, Math.floor((y + 1) / k)));
    let acc = 0, cnt = 0; for (let yy = sy0; yy < sy1 && yy < h; yy++) for (let xx = sx0; xx < sx1 && xx < w; xx++) { const i = (yy * w + xx) * 4, l = (data[i] * 0.299 + data[i + 1] * 0.587 + data[i + 2] * 0.114) / 255; acc += (invert ? l : 1 - l) * (data[i + 3] / 255); cnt++; }
    data2[(y + oy) * n + x + ox] = cnt ? acc / cnt : 0;
  }
  return { w: n, h: n, data: data2 };
}
/** Procedural sampled tips (1 = full paint), larger side = the brush diameter. */
export function tipBitmap(id: TipId, seed = 1): Gray | null {
  if (id === 'round') return null;
  if (id === 'custom') return customTip;   // none defined yet: falls back to the round tip
  const key = `${id}/${seed}`, hit = tipCache.get(key); if (hit) return hit;
  const n = 96, c = n / 2; let g: Gray;
  switch (id) {
    case 'chalk': { const salt = seed + 101; g = fromFn(n, (x, y) => { const dx = x + 0.5 - c, dy = y + 0.5 - c, r = Math.hypot(dx, dy) / c, a = Math.atan2(dy, dx), edge = 0.8 + 0.15 * vnoise((a + Math.PI) * 3, 0.5, 19, salt), inside = Math.min(1, Math.max(0, (edge - r) * 8)), grain = hash2(x, y, salt); return inside * (grain < 0.2 ? 0.2 : 0.7 + 0.3 * grain); }); break; }
    case 'spatter': { const salt = seed + 202, blobs = Array.from({ length: 40 }, (_, i) => { const a = hash2(i, 0, salt) * Math.PI * 2, d = Math.sqrt(hash2(i, 1, salt)) * 0.38 * n, r = (0.03 + 0.09 * hash2(i, 2, salt) ** 2) * n; return [n / 2 + Math.cos(a) * d, n / 2 + Math.sin(a) * d, r]; }); g = fromFn(n, (x, y) => blobs.reduce((acc, [bx, by, r]) => Math.max(acc, Math.min(1, Math.max(0, r + 0.5 - Math.hypot(x + 0.5 - bx, y + 0.5 - by)))), 0)); break; }
    case 'bristle': { const salt = seed + 303; g = fromFn(n, (x, y) => { const dx = (x + 0.5 - c) / c, dy = (y + 0.5 - c) / c, r = Math.hypot(dx, dy * 1.8); if (r > 1) return 0; const hair = hash2(0, Math.floor(y / 1.5), salt); return (hair < 0.25 ? 0 : 0.5 + 0.5 * hair) * (1 - r ** 4); }); break; }
    case 'charcoal': { const salt = seed + 404; g = fromFn(n, (x, y) => { const dx = (x + 0.5 - c) / c, dy = (y + 0.5 - c) / c, r = Math.hypot(dx, dy * 1.6), edge = 0.85 + 0.15 * vnoise(dx * 6 + 9, dy * 6 + 9, 64, salt); if (r > edge) return 0; const streak = hash2(Math.floor(x / 6), y, salt); return (streak < 0.3 ? 0.25 : 0.65 + 0.35 * hash2(x, y, salt)) * (1 - (r / edge) ** 6); }); break; }
    case 'star': g = fromFn(n, (x, y) => { const dx = (x + 0.5 - c) / c, dy = (y + 0.5 - c) / c, r = Math.hypot(dx, dy), a = Math.atan2(dy, dx), rr = 0.45 + 0.55 * (0.5 + 0.5 * Math.cos(5 * a)); return Math.min(1, Math.max(0, (rr - r) * n * 0.4)); }); break;
    case 'sponge': { const salt = seed + 505; g = fromFn(n, (x, y) => { const dx = (x + 0.5 - c) / c, dy = (y + 0.5 - c) / c, r = Math.hypot(dx, dy); if (r > 1) return 0; const f = fbm(x + 0.5, y + 0.5, n, 6, 3, salt); return (f > 0.45 ? 1 : 0.1) * (1 - r ** 3); }); break; }
    default: g = fromFn(n, (x, y) => { const dx = (x + 0.5 - c) / c, dy = (y + 0.5 - c) / c; return Math.min(1, Math.max(0, (1 - Math.abs(dx) * 2.2 - Math.abs(dy) * 0.9) * 3 + (1 - Math.abs(dy)) * 0 )) * (Math.abs(dx) + Math.abs(dy) * 0.4 < 0.9 ? 1 : 0); }); // leaf
  }
  tipCache.set(key, g); return g;
}
const sampleGray = (g: Gray, u: number, v: number): number => { // bilinear, (u,v) in pixels, clamped edge reads 0 outside
  const x = u - 0.5, y = v - 0.5, x0 = Math.floor(x), y0 = Math.floor(y), tx = x - x0, ty = y - y0, at = (i: number, j: number) => (i < 0 || j < 0 || i >= g.w || j >= g.h ? 0 : g.data[j * g.w + i]);
  return (at(x0, y0) * (1 - tx) + at(x0 + 1, y0) * tx) * (1 - ty) + (at(x0, y0 + 1) * (1 - tx) + at(x0 + 1, y0 + 1) * tx) * ty;
};

/* ------------------------------------------------------------ stroke input */
export interface StrokePoint { x: number; y: number; pressure: number; tiltX: number; tiltY: number; rotation: number; wheel: number; time: number }
export const pt = (x: number, y: number, time = 0, pressure = 1): StrokePoint => ({ x, y, pressure, tiltX: 0, tiltY: 0, rotation: 0, wheel: 0, time });
const lerpPt = (a: StrokePoint, b: StrokePoint, f: number): StrokePoint => ({ x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f, pressure: a.pressure + (b.pressure - a.pressure) * f, tiltX: a.tiltX + (b.tiltX - a.tiltX) * f, tiltY: a.tiltY + (b.tiltY - a.tiltY) * f, rotation: a.rotation + (b.rotation - a.rotation) * f, wheel: a.wheel + (b.wheel - a.wheel) * f, time: a.time + (b.time - a.time) * f });
const MAX_STRING_PX = 100, SMOOTH_STEP_MS = 16;

/** Smoothing: exponential catch-up (Smoothing %) or Pulled String (the dab trails the pointer on a string). */
export class Smoother {
  private pos: StrokePoint | null = null; private lastIn: StrokePoint | null = null;
  private cfg: Smoothing; private zoom: number;
  constructor(cfg: Smoothing, zoom = 1) { this.cfg = cfg; this.zoom = Math.max(0.01, zoom); }
  private get active() { return this.cfg.enabled && this.cfg.amount > 0; }
  push(p: StrokePoint, out: StrokePoint[]) {
    const prev = this.lastIn; this.lastIn = p;
    if (!this.active) { out.push(p); return; }
    if (!this.pos) { this.pos = p; out.push(p); return; }
    const amount = Math.min(1, Math.max(0, this.cfg.amount)), pos = this.pos;
    if (this.cfg.pulledString) {
      let len = amount * MAX_STRING_PX; if (this.cfg.adjustForZoom) len /= this.zoom;
      const dx = p.x - pos.x, dy = p.y - pos.y, d = Math.hypot(dx, dy);
      if (d > len) { const np = lerpPt(pos, p, (d - len) / d); np.time = p.time; this.pos = np; out.push(np); }
      return;
    }
    const a = 1 - Math.min(amount, 0.95), dt = prev ? p.time - prev.time : 0, still = !!prev && prev.x === p.x && prev.y === p.y;
    if (still && !this.cfg.catchUp) return;
    let iters = 1, step = a;
    if (dt > 0 && Number.isFinite(dt)) { const steps = dt / SMOOTH_STEP_MS; iters = Math.min(64, Math.max(1, Math.ceil(steps))); step = 1 - Math.pow(1 - a, Math.min(steps, 64) / iters); }
    let cur = pos; for (let i = 0; i < iters; i++) { cur = lerpPt(cur, p, step); cur.time = p.time; out.push(cur); }
    this.pos = cur;
  }
  finish(out: StrokePoint[]) {
    if (!this.active || !this.cfg.catchUpOnEnd || !this.pos || !this.lastIn) return;
    if (this.pos.x !== this.lastIn.x || this.pos.y !== this.lastIn.y) { this.pos = this.lastIn; out.push(this.lastIn); }
  }
}

export interface StepInput { point: StrokePoint; direction: number; initialDirection: number; step: number }
/** Walks the smoothed path emitting a step every `stepLen` pixels, carrying the remainder across segments. */
export class PathWalker {
  private last: StrokePoint | null = null; private nextAt = 0; private pendingFirst: StrokePoint | null = null; private initialDir: number | null = null; private dir = 0; private step = 0;
  private emit(point: StrokePoint, out: (s: StepInput) => void) { out({ point, direction: this.dir, initialDirection: this.initialDir ?? this.dir, step: this.step++ }); }
  push(p: StrokePoint, stepLen: (p: StrokePoint) => number, out: (s: StepInput) => void) {
    const a = this.last;
    if (!a) { this.last = p; this.pendingFirst = p; this.nextAt = stepLen(p); return; }
    const dx = p.x - a.x, dy = p.y - a.y, len = Math.hypot(dx, dy);
    if (len > 1e-9) { this.dir = Math.atan2(-dy, dx); if (this.initialDir === null) this.initialDir = this.dir; }
    if (this.pendingFirst) { const f = this.pendingFirst; this.pendingFirst = null; this.emit(f, out); }
    if (len > 1e-9) {
      let n = 0;
      while (this.nextAt <= len + 1e-9 && n < 1 << 20) { const q = lerpPt(a, p, Math.min(1, this.nextAt / len)); this.emit(q, out); this.nextAt += Math.max(0.25, stepLen(q)); n++; }
      this.nextAt = n === 1 << 20 ? Math.max(0.25, stepLen(p)) : this.nextAt - len;
    }
    this.last = p;
  }
  finish(out: (s: StepInput) => void) { if (this.pendingFirst) { const f = this.pendingFirst; this.pendingFirst = null; this.emit(f, out); } }
}

/* ---------------------------------------------------------------- dynamics */
export function controlValue(c: Control, fadeSteps: number, s: StepInput): number {
  const p = s.point;
  switch (c) {
    case 'fade': return 1 - Math.min(1, s.step / Math.max(1, fadeSteps));
    case 'penPressure': return Math.min(1, Math.max(0, p.pressure));
    case 'penTilt': return 1 - Math.min(1, Math.max(0, Math.hypot(p.tiltX, p.tiltY) / 90));
    case 'stylusWheel': return Math.min(1, Math.max(0, p.wheel));
    case 'rotation': return (((p.rotation % 360) + 360) % 360) / 360;
    default: return 1;
  }
}
export function dynamicValue(d: Dynamic, s: StepInput): number {
  const v = controlValue(d.control, d.fadeSteps, s);
  return d.control === 'off' || d.control === 'initialDirection' || d.control === 'direction' ? v : d.curve.eval(v);
}
export function controlAngle(c: Control, fadeSteps: number, s: StepInput): number {
  const p = s.point;
  switch (c) {
    case 'fade': return 360 * Math.min(1, s.step / Math.max(1, fadeSteps));
    case 'penPressure': return 360 * Math.min(1, Math.max(0, p.pressure));
    case 'penTilt': return p.tiltX === 0 && p.tiltY === 0 ? 0 : (Math.atan2(-p.tiltY, p.tiltX) * 180) / Math.PI;
    case 'stylusWheel': return 360 * Math.min(1, Math.max(0, p.wheel));
    case 'rotation': return p.rotation;
    case 'initialDirection': return (s.initialDirection * 180) / Math.PI;
    case 'direction': return (s.direction * 180) / Math.PI;
    default: return 0;
  }
}
function scalar(d: Dynamic, s: StepInput, r: number): number {
  if (!isActive(d)) return 1;
  const min = Math.min(1, Math.max(0, d.minimum)), v = (min + (1 - min) * dynamicValue(d, s)) * (1 - Math.min(1, Math.max(0, d.jitter)) * r);
  return Math.max(v, min);
}
export function rgbToHsv(c: [number, number, number]): [number, number, number] {
  const mx = Math.max(...c), mn = Math.min(...c), d = mx - mn;
  const h = d <= 0 ? 0 : (mx === c[0] ? (((c[1] - c[2]) / d) % 6 + 6) % 6 : mx === c[1] ? (c[2] - c[0]) / d + 2 : (c[0] - c[1]) / d + 4) / 6;
  return [h, mx > 0 ? d / mx : 0, mx];
}
export function hsvToRgb(h: number, s: number, v: number): [number, number, number] {
  const h6 = (((h % 1) + 1) % 1) * 6, i = Math.floor(h6), f = h6 - i, p = v * (1 - s), q = v * (1 - s * f), t = v * (1 - s * (1 - f));
  return [[v, t, p], [q, v, p], [p, v, t], [p, q, v], [t, p, v], [v, p, q]][Math.min(i, 5)] as [number, number, number];
}
const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
export function dynamicColor(b: BrushSettings, s: StepInput, seed: number, index: number): [number, number, number, number] {
  const cd = b.colorDynamics, fg = b.color, bg = b.background, r = (st: number) => rand01(seed, index, st);
  const base = cd.fgBg.control !== 'off' ? 1 - dynamicValue(cd.fgBg, s) : 0, t = clamp01(base + (1 - base) * clamp01(cd.fgBg.jitter) * r(STREAM.FG_BG));
  const rgb: [number, number, number] = [fg[0] + (bg[0] - fg[0]) * t, fg[1] + (bg[1] - fg[1]) * t, fg[2] + (bg[2] - fg[2]) * t];
  let [h, sat, v] = rgbToHsv(rgb);
  h += randSigned(seed, index, STREAM.HUE) * clamp01(cd.hueJitter) * 0.5;
  sat = clamp01(sat + randSigned(seed, index, STREAM.SAT) * clamp01(cd.saturationJitter));
  const pu = Math.min(1, Math.max(-1, cd.purity)); sat = pu >= 0 ? sat + (1 - sat) * pu : sat * (1 + pu);
  v = clamp01(v + randSigned(seed, index, STREAM.BRIGHT) * clamp01(cd.brightnessJitter));
  const o = hsvToRgb(h, sat, v); return [o[0], o[1], o[2], fg[3] + (bg[3] - fg[3]) * t];
}
export function baseDiameter(b: BrushSettings, s: StepInput): number {
  const sd = b.shapeDynamics; let f = 1;
  if (sd.enabled && sd.size.control !== 'off') { const min = clamp01(sd.size.minimum); f = min + (1 - min) * dynamicValue(sd.size, s); }
  else if (b.pressureSize) f = clamp01(s.point.pressure);
  return b.size * f;
}

export interface Dab { cx: number; cy: number; radius: number; alpha: number; angle: number; roundness: number; flipX: boolean; flipY: boolean; opacity: number; color: [number, number, number, number]; depth: number; index: number }
/** Turns walker steps into dabs: shape/scatter/transfer/colour dynamics with per-dab deterministic jitter. */
export class DabBuilder {
  private nextIndex = 0; private strokeColor: [number, number, number, number] | null = null; brush: BrushSettings;
  constructor(brush: BrushSettings) { this.brush = brush; }
  stepLen(p: StrokePoint): number { const d = Math.max(1, baseDiameter(this.brush, { point: p, direction: 0, initialDirection: 0, step: 0 })); return Math.max(0.5, d * Math.max(0.01, this.brush.spacing)); }
  build(s: StepInput, out: Dab[]) {
    const b = this.brush, seed = b.seed, sd = b.shapeDynamics, sc = b.scattering;
    let count = 1;
    if (sc.enabled) { const n = Math.min(16, Math.max(1, Math.round(sc.count))), k = scalar(sc.countJitter, s, rand01(seed, s.step, STREAM.COUNT)); count = Math.min(16, Math.max(1, Math.round(n * k))); }
    const baseD = baseDiameter(b, s);
    for (let n = 0; n < count; n++) {
      const i = this.nextIndex++, r = (st: number) => rand01(seed, i, st);
      let diameter = baseD, angle = b.angle, roundness = Math.min(1, Math.max(0.01, b.roundness)), fx = b.flipX, fy = b.flipY;
      if (sd.enabled) {
        if (sd.size.jitter > 0) { const min = clamp01(sd.size.minimum); diameter *= Math.max(1 - clamp01(sd.size.jitter) * r(STREAM.SIZE), min); }
        angle += controlAngle(sd.angle.control, sd.angle.fadeSteps, s) + randSigned(seed, i, STREAM.ANGLE) * clamp01(sd.angle.jitter) * 180;
        roundness = Math.min(1, Math.max(0.01, roundness * scalar(sd.roundness, s, r(STREAM.ROUNDNESS))));
        if (sd.flipXJitter && r(STREAM.FLIP_X) < 0.5) fx = !fx;
        if (sd.flipYJitter && r(STREAM.FLIP_Y) < 0.5) fy = !fy;
        const tilt = Math.min(90, Math.hypot(s.point.tiltX, s.point.tiltY));
        if (sd.size.control === 'penTilt' && sd.tiltScale > 0) roundness = Math.min(1, Math.max(0.01, roundness * (1 - Math.min(2, sd.tiltScale) * 0.5 * tilt / 90)));
      }
      const radius = Math.max(0.5, diameter / 2); let cx = s.point.x, cy = s.point.y;
      if (sc.enabled && sc.scatter.jitter > 0) {
        const amt = sc.scatter.jitter * dynamicValue(sc.scatter, s) * radius, ox = randSigned(seed, i, STREAM.SCATTER_X) * amt, oy = randSigned(seed, i, STREAM.SCATTER_Y) * amt;
        if (sc.bothAxes) { cx += ox; cy += oy; } else { const dx = Math.cos(s.direction), dy = -Math.sin(s.direction); cx += -dy * ox; cy += dx * ox; }
      }
      const tr = b.transfer; let opacity = 1, flow = b.flow;
      if (tr.enabled) { opacity = scalar(tr.opacity, s, r(STREAM.OPACITY)); flow *= scalar(tr.flow, s, r(STREAM.FLOW)); }
      if (b.pressureOpacity && !(tr.enabled && tr.opacity.control !== 'off')) opacity *= clamp01(s.point.pressure);
      const color: [number, number, number, number] = b.colorDynamics.enabled ? (b.colorDynamics.perTip ? dynamicColor(b, s, seed, i) : (this.strokeColor ?? (this.strokeColor = dynamicColor(b, s, seed, 0)))) : b.color;
      const tx = b.texture, depth = tx.enabled && tx.eachTip ? clamp01(tx.depth) * scalar(tx.depthJitter, s, r(STREAM.DEPTH)) : clamp01(tx.depth);
      out.push({ cx, cy, radius, alpha: clamp01(flow), angle: (angle * Math.PI) / 180, roundness, flipX: fx, flipY: fy, opacity: clamp01(opacity), color, depth, index: i });
    }
  }
}

/** Texture mask blend (classic Mode): `v` tip coverage, `t` texture level, `d` depth. */
export function textureBlend(mode: MaskMode, v: number, t: number, d: number): number {
  const lerp = (x: number) => v + (x - v) * d;
  switch (mode) {
    case 'subtract': return Math.max(0, v - d * (1 - t));
    case 'darken': return lerp(Math.min(v, t));
    case 'overlay': return lerp(v < 0.5 ? 2 * v * t : 1 - 2 * (1 - v) * (1 - t));
    case 'colorDodge': return lerp(Math.min(1, v / Math.max(1 - t, 1e-3)));
    case 'colorBurn': return lerp(1 - Math.min(1, (1 - v) / Math.max(t, 1e-3)));
    case 'linearBurn': return lerp(Math.max(0, v + t - 1));
    case 'hardMix': return lerp(v + t >= 1 ? 1 : 0);
    default: return lerp(v * t);
  }
}
export function textureLevel(tx: Texture, v: number): number {
  const b = clamp(tx.brightness, -1, 1) * (150 / 255), c = clamp(tx.contrast, -1, 1);
  const x = c >= 0 ? (v + b - 0.5) / Math.max(1 - c, 1e-4) + 0.5 : (v - 0.5) * (1 + c / 2) + 0.5 + b, y = clamp01(x); return tx.invert ? 1 - y : y;
}
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, Number.isFinite(v) ? v : 0));

/** Dual brush field: how much the second tip lets through at document point (x, y). Position based, so strokes and overlapping dabs agree. */
export function dualLevel(du: DualBrush, baseSize: number, seed: number, x: number, y: number): number {
  const sd = Math.max(1, du.size * baseSize), cs = Math.max(1, sd * Math.max(0.05, du.spacing)), bmp = tipBitmap(du.tip, seed), scat = clamp01(du.scatter), cnt = Math.min(4, Math.max(1, Math.round(du.count)));
  const reachCells = Math.min(3, Math.ceil((sd / 2 + scat * cs) / cs)), ci = Math.floor(x / cs), cj = Math.floor(y / cs);
  let best = 0;
  for (let dj = -reachCells; dj <= reachCells; dj++) for (let di = -reachCells; di <= reachCells; di++) {
    const i = ci + di, j = cj + dj;
    for (let k = 0; k < cnt; k++) {
      const h = (st: number) => hash2(i * 7 + k, j * 13 + st, seed * 31 + 977);
      const sx = (i + 0.5 + (h(1) - 0.5) * scat * 2) * cs, sy = (j + 0.5 + (h(2) - 0.5) * scat * 2) * cs, dx = x - sx, dy = y - sy;
      let v: number;
      if (bmp) {
        const a = (h(3) - 0.5) * scat * 2 * Math.PI, ca = Math.cos(a), sa = Math.sin(a), u = (dx * ca + dy * sa) / sd + 0.5, w = (-dx * sa + dy * ca) / sd + 0.5;
        v = u < 0 || u >= 1 || w < 0 || w >= 1 ? 0 : sampleGray(bmp, u * bmp.w, w * bmp.h);
      } else { const dd = Math.hypot(dx, dy); v = dd > sd / 2 + 2 ? 0 : tipFalloff(dd, sd / 2, du.hardness); }
      if (v > best) best = v;
    }
  }
  return best;
}
/** Wet edges transfer curve: `a` is the stroke's coverage (0..1). The edge ring (low to mid coverage) is lifted, the full-coverage centre is thinned. */
export function wetEdgeAlpha(a: number, amount: number): number {
  a = clamp01(a); const w = clamp01(amount), edge = 0.3 * a + 0.7 * 4 * a * (1 - a);
  return clamp01(a * (1 - w) + edge * w);
}
/** Rasterised dab: coverage 0..1 (tip × flow × texture) over the integer box [x0,x0+w)×[y0,y0+h). */
export interface DabTile { x0: number; y0: number; w: number; h: number; cov: Float32Array }
export function rasterDab(d: Dab, b: BrushSettings): DabTile | null {
  const r = d.radius, ro = Math.min(1, Math.max(0.5 / r, d.roundness)), rm = Math.max(0.5, r * ro), tipBmp = tipBitmap(b.tip, b.seed), aliased = b.aliased;
  const reach = tipBmp || aliased ? r : Math.max(r, tipReach(r, b.hardness));
  const ext = Math.ceil(reach) + 1; if (!Number.isFinite(ext) || ext > 4000) return null;
  const x0 = Math.floor(d.cx - ext), y0 = Math.floor(d.cy - ext), w = 2 * ext + 1, h = 2 * ext + 1, cov = new Float32Array(w * h);
  const du = b.dual?.enabled ? b.dual : null, ca = Math.cos(-d.angle), sa = Math.sin(-d.angle), tx = b.texture, pat = tx.enabled ? pattern(tx.style, tx.size, tx.seed) : null, scale = Math.max(0.01, tx.scale);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const px = x0 + x + 0.5 - d.cx, py = y0 + y + 0.5 - d.cy;
    let u = px * ca - py * sa, v = px * sa + py * ca; // tip space: x along the major axis
    let val: number;
    if (tipBmp) {
      if (d.flipX) u = -u; if (d.flipY) v = -v;
      const su = u / (2 * r) + 0.5, sv = v / (2 * rm) + 0.5; if (su < 0 || su >= 1 || sv < 0 || sv >= 1) continue;
      val = sampleGray(tipBmp, su * tipBmp.w, sv * tipBmp.h);
    } else {
      const dd = Math.hypot(u, (v * r) / rm);
      val = aliased ? (dd <= r ? 1 : 0) : dd >= reach + 0.5 ? 0 : tipFalloff(dd, r, b.hardness);
    }
    if (val <= 0) continue;
    let c = val * d.alpha;
    if (du && c > 0) c = textureBlend(du.mode, c, dualLevel(du, b.size, b.seed, d.cx + px, d.cy + py), clamp01(du.depth));
    if (pat) { const lvl = textureLevel(tx, sampleTileWrap(pat, (d.cx + px) / scale, (d.cy + py) / scale)); c = textureBlend(tx.mode, c, lvl, d.depth); }
    cov[y * w + x] = c;
  }
  return { x0, y0, w, h, cov };
}
function sampleTileWrap(g: Gray, u: number, v: number): number {
  const x = u - 0.5, y = v - 0.5, x0 = Math.floor(x), y0 = Math.floor(y), tx = x - x0, ty = y - y0, at = (i: number, j: number) => g.data[(((j % g.h) + g.h) % g.h) * g.w + (((i % g.w) + g.w) % g.w)];
  return (at(x0, y0) * (1 - tx) + at(x0 + 1, y0) * tx) * (1 - ty) + (at(x0, y0 + 1) * (1 - tx) + at(x0 + 1, y0 + 1) * tx) * ty;
}

/** One stroke: feed pointer samples, get finished dabs. */
export class StrokeEngine {
  private smoother: Smoother; private walker = new PathWalker(); private builder: DabBuilder; brush: BrushSettings;
  constructor(brush: BrushSettings, zoom = 1) { this.brush = brush; this.smoother = new Smoother(brush.smoothing, zoom); this.builder = new DabBuilder(brush); }
  private walk(pts: StrokePoint[], out: Dab[]) { for (const p of pts) this.walker.push(p, q => this.builder.stepLen(q), s => this.builder.build(s, out)); }
  push(p: StrokePoint): Dab[] { const sm: StrokePoint[] = [], out: Dab[] = []; this.smoother.push(p, sm); this.walk(sm, out); return out; }
  finish(): Dab[] { const sm: StrokePoint[] = [], out: Dab[] = []; this.smoother.finish(sm); this.walk(sm, out); this.walker.finish(s => this.builder.build(s, out)); return out; }
}

/** Restores the tip saved by Define Brush Tip (browser storage, PNG alpha holds the coverage). Safe to call anywhere; does nothing without a saved tip. */
export function restoreCustomTip(dataUrl: string | null): Promise<boolean> {
  return new Promise(res => {
    if (!dataUrl || typeof Image === 'undefined' || typeof document === 'undefined') { res(false); return; }
    const im = new Image(); im.onload = () => {
      try { const c = document.createElement('canvas'); c.width = im.naturalWidth; c.height = im.naturalHeight; const x = c.getContext('2d')!; x.drawImage(im, 0, 0); const d = x.getImageData(0, 0, c.width, c.height).data, g = new Float32Array(c.width * c.height); for (let i = 0; i < g.length; i++) g[i] = d[i * 4 + 3] / 255; setCustomTip({ w: c.width, h: c.height, data: g }); res(true); } catch { res(false); }
    }; im.onerror = () => res(false); im.src = dataUrl;
  });
}
