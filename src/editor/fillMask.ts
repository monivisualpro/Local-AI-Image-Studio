/**
 * Pure (no DOM) building blocks for fill layers, stored mask properties and luminosity masks.
 * Unit-tested in Node (tests/fillmask.test.mjs).
 */
import { rasterizeGradient, hexToRgb, type GStop } from './gradient.ts';
import { blurMask, maskDensity, newMask, type Mask } from './pixels.ts';
import { makePattern } from './retouch.ts';
import type { VPath } from './paths.ts';

/* ------------------------------------------------------------------ fill layers */
export interface FillStop { t: number; color: string; alpha?: number }   // t 0..1, colour #rrggbb, alpha 0..1 (default 1)
export type FillSpec =
  | { type: 'solid'; color: string }
  | { type: 'gradient'; kind: 'linear' | 'radial'; stops: FillStop[]; angle: number; scale: number; reverse: boolean }   // angle in degrees, scale 10..400 %
  | { type: 'pattern'; id: string; scale: number; tile?: { w: number; h: number; b64: string } };                       // scale 25..800 %; tile = a custom pattern carried with the layer

export const DEFAULT_GRADIENT_STOPS: FillStop[] = [{ t: 0, color: '#247bff' }, { t: 1, color: '#36c8ff' }];
export const defaultFill = (type: FillSpec['type'], color = '#247bff'): FillSpec =>
  type === 'solid' ? { type, color }
    : type === 'gradient' ? { type, kind: 'linear', stops: DEFAULT_GRADIENT_STOPS.map(s => ({ ...s })), angle: 90, scale: 100, reverse: false }
      : { type: 'pattern', id: 'checker', scale: 100 };
export const cloneFill = (f: FillSpec): FillSpec => JSON.parse(JSON.stringify(f));
export const fillLabel = (f: FillSpec) => (f.type === 'solid' ? 'Solid colour' : f.type === 'gradient' ? 'Gradient fill' : 'Pattern fill');

/** `reverse` is applied here by mirroring every stop position (rasterizeGradient sorts stops by t, so its own reverse flag has no effect). */
const toStops = (stops: FillStop[], reverse: boolean): GStop[] => stops.map(s => { const [r, g, b] = hexToRgb(s.color); return { t: reverse ? 1 - s.t : s.t, r, g, b, a: Math.round((s.alpha ?? 1) * 255) }; });

/** Renders a fill at document size. `patternOf` resolves a pattern id (built-in or custom tile). */
export function renderFill(spec: FillSpec, w: number, h: number, patternOf?: (id: string) => { w: number; h: number; data: Uint8ClampedArray }): Uint8ClampedArray {
  if (spec.type === 'solid') {
    const out = new Uint8ClampedArray(w * h * 4), [r, g, b] = hexToRgb(spec.color);
    for (let i = 0; i < out.length; i += 4) { out[i] = r; out[i + 1] = g; out[i + 2] = b; out[i + 3] = 255; }
    return out;
  }
  if (spec.type === 'gradient') {
    const k = Math.max(0.1, spec.scale / 100), a = (spec.angle * Math.PI) / 180, cx = w / 2, cy = h / 2;
    // Linear: the gradient spans the box along `angle` (0 = bottom to top, 90 = left to right, 180 = top to bottom).
    const dirx = Math.sin(a), diry = -Math.cos(a);
    const half = (Math.abs(dirx) * w + Math.abs(diry) * h) / 2 * k;
    const A = { x: cx - dirx * half, y: cy - diry * half }, B = { x: cx + dirx * half, y: cy + diry * half };
    if (spec.kind === 'radial') return rasterizeGradient(w, h, { kind: 'radial', a: { x: cx, y: cy }, b: { x: cx + (Math.hypot(w, h) / 2) * k, y: cy }, stops: toStops(spec.stops, spec.reverse) });
    return rasterizeGradient(w, h, { kind: 'linear', a: A, b: B, stops: toStops(spec.stops, spec.reverse) });
  }
  const pat = spec.tile ? tileToPattern(spec.tile) : patternOf ? patternOf(spec.id) : makePattern(spec.id), out = new Uint8ClampedArray(w * h * 4), k = Math.max(0.05, spec.scale / 100);
  for (let y = 0; y < h; y++) {
    const py = Math.floor(y / k) % pat.h;
    for (let x = 0; x < w; x++) {
      const px = Math.floor(x / k) % pat.w, si = (py * pat.w + px) * 4, di = (y * w + x) * 4;
      out[di] = pat.data[si]; out[di + 1] = pat.data[si + 1]; out[di + 2] = pat.data[si + 2]; out[di + 3] = pat.data[si + 3];
    }
  }
  return out;
}

/** Custom pattern tiles travel inside the fill spec as base64 RGBA. */
export function patternToTile(p: { w: number; h: number; data: Uint8ClampedArray }): { w: number; h: number; b64: string } {
  let bin = ''; for (let i = 0; i < p.data.length; i += 0x8000) bin += String.fromCharCode(...p.data.subarray(i, i + 0x8000));
  return { w: p.w, h: p.h, b64: btoa(bin) };
}
export function tileToPattern(t: { w: number; h: number; b64: string }): { w: number; h: number; data: Uint8ClampedArray } {
  const bin = atob(t.b64), d = new Uint8ClampedArray(bin.length); for (let i = 0; i < bin.length; i++) d[i] = bin.charCodeAt(i);
  if (d.length !== t.w * t.h * 4) throw new Error('Saved pattern is damaged.');
  return { w: t.w, h: t.h, data: d };
}

/* ------------------------------------------------------------------ stored mask properties */
/** Density and feather applied when the mask is drawn; the painted mask underneath is never changed. */
export interface MaskProps { density: number; feather: number }   // density 0..1 (1 = mask at full strength), feather in px
export const DEFAULT_MASK_PROPS: MaskProps = { density: 1, feather: 0 };
export const isDefaultMaskProps = (p?: MaskProps | null) => !p || (Math.abs(p.density - 1) < 1e-3 && p.feather < 0.05);
export const maskPropsKey = (p?: MaskProps | null) => (isDefaultMaskProps(p) ? '' : `${(p!.density).toFixed(3)}/${p!.feather.toFixed(2)}`);
/** The mask as it is drawn: feathered, then density applied. */
export function effectiveMask(m: Mask, p?: MaskProps | null): Mask {
  if (isDefaultMaskProps(p)) return m;
  let o = m;
  if (p!.feather >= 0.05) o = blurMask(o, p!.feather);
  if (Math.abs(p!.density - 1) >= 1e-3) o = maskDensity(o, p!.density);
  return o;
}

/** The mask value (0 hides, 255 reveals) painted by a colour: its luminance, so black hides, white reveals and greys are partial. */
export function maskValueOfColor(hex: string): number {
  const [r, g, b] = hexToRgb(hex); return Math.round(0.2126 * r + 0.7152 * g + 0.0722 * b);
}

/* ------------------------------------------------------------------ vector masks */
/** A path-based mask in the layer's own pixel space, so it moves, scales and rotates with the layer. `path` null with `on` = hide everything. */
export interface VectorMask { path: VPath | null; on: boolean }
export const cloneVectorMask = (v: VectorMask): VectorMask => JSON.parse(JSON.stringify(v));
export const vectorMaskKey = (v?: VectorMask | null) => (v ? `${+v.on}${v.path ? JSON.stringify(v.path.subs) : '-'}` : '');

/* ------------------------------------------------------------------ luminosity masks */
export type LumZone = 'lights' | 'mids' | 'darks';
export interface LumParams { zone: LumZone; threshold: number; softness: number }   // threshold 0..255 (centre), softness 0..128
export const DEFAULT_LUM: LumParams = { zone: 'lights', threshold: 128, softness: 48 };
const smooth = (e0: number, e1: number, x: number) => { if (e1 <= e0) return x >= e0 ? 1 : 0; const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0))); return t * t * (3 - 2 * t); };
/** Mask of the bright, middle or dark parts of an RGBA picture (Rec.709 luma); transparent pixels give 0. */
export function luminosityMask(data: Uint8ClampedArray, w: number, h: number, p: LumParams): Mask {
  const m = newMask(w, h), s = Math.max(0, p.softness), t = p.threshold;
  for (let i = 0, j = 0; i < data.length; i += 4, j++) {
    const a = data[i + 3] / 255; if (a === 0) continue;
    const l = 0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2];
    const lights = smooth(t - s, t + s, l);
    const v = p.zone === 'lights' ? lights : p.zone === 'darks' ? 1 - lights : 1 - smooth(64 - s / 2, 64 + s / 2 + 1, Math.abs(l - t));
    m.data[j] = Math.round(255 * v * a);
  }
  return m;
}

/* ------------------------------------------------------------------ path <-> layer space */
export interface LayerXf { cx: number; cy: number; sx: number; sy: number; rot: number; cw: number; ch: number }
/** Document point -> the layer's own pixel space (inverse of: translate(cx,cy) rotate(rot) scale(sx,sy) translate(-cw/2,-ch/2)). */
export function docToLayerPt(xf: LayerXf, x: number, y: number): { x: number; y: number } {
  const dx = x - xf.cx, dy = y - xf.cy, c = Math.cos(-xf.rot), s = Math.sin(-xf.rot), rx = dx * c - dy * s, ry = dx * s + dy * c;
  return { x: rx / (xf.sx || 1) + xf.cw / 2, y: ry / (xf.sy || 1) + xf.ch / 2 };
}
export function layerToDocPt(xf: LayerXf, x: number, y: number): { x: number; y: number } {
  const lx = (x - xf.cw / 2) * xf.sx, ly = (y - xf.ch / 2) * xf.sy, c = Math.cos(xf.rot), s = Math.sin(xf.rot);
  return { x: xf.cx + lx * c - ly * s, y: xf.cy + lx * s + ly * c };
}
/** Offsets (bezier handles) only rotate and scale; they do not translate. */
const mapHandle = (xf: LayerXf, h: { x: number; y: number }, inverse: boolean) => {
  if (inverse) { const c = Math.cos(-xf.rot), s = Math.sin(-xf.rot), rx = h.x * c - h.y * s, ry = h.x * s + h.y * c; return { x: rx / (xf.sx || 1), y: ry / (xf.sy || 1) }; }
  const lx = h.x * xf.sx, ly = h.y * xf.sy, c = Math.cos(xf.rot), s = Math.sin(xf.rot); return { x: lx * c - ly * s, y: lx * s + ly * c };
};
export function pathDocToLayer(path: VPath, xf: LayerXf): VPath {
  const out: VPath = JSON.parse(JSON.stringify(path));
  for (const sub of out.subs) for (const a of sub.pts) { const p = docToLayerPt(xf, a.x, a.y); a.x = p.x; a.y = p.y; a.hin = mapHandle(xf, a.hin, true); a.hout = mapHandle(xf, a.hout, true); }
  return out;
}
export function pathLayerToDoc(path: VPath, xf: LayerXf): VPath {
  const out: VPath = JSON.parse(JSON.stringify(path));
  for (const sub of out.subs) for (const a of sub.pts) { const p = layerToDocPt(xf, a.x, a.y); a.x = p.x; a.y = p.y; a.hin = mapHandle(xf, a.hin, false); a.hout = mapHandle(xf, a.hout, false); }
  return out;
}
/** A closed rectangle path (layer space) covering w x h: "Reveal All" for a vector mask. */
export function rectPath(w: number, h: number, name = 'Vector mask'): VPath {
  const z = () => ({ x: 0, y: 0 }), a = (x: number, y: number) => ({ x, y, hin: z(), hout: z(), smooth: false });
  return { id: 'vm' + Math.round(w) + 'x' + Math.round(h), name, subs: [{ pts: [a(0, 0), a(w, 0), a(w, h), a(0, h)], closed: true }] };
}
