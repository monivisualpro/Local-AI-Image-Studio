/**
 * Liquify engine: a displacement field (for every output pixel, where to read from) edited by brush strokes.
 * Pure data, no DOM. Tools: push (forward warp), twirl clockwise / anticlockwise, pucker, bloat, reconstruct, plus freeze / thaw
 * to protect areas. `renderField` applies the field to a picture; `scaleField` carries a field made on a small preview over to the full-size layer.
 */
import type { Img } from './filters.ts';

export type LiquifyTool = 'push' | 'twirl-cw' | 'twirl-ccw' | 'pucker' | 'bloat' | 'reconstruct' | 'freeze' | 'thaw';
export const LIQUIFY_TOOLS: { id: LiquifyTool; label: string }[] = [
  { id: 'push', label: 'Forward Warp' }, { id: 'twirl-cw', label: 'Twirl Clockwise' }, { id: 'twirl-ccw', label: 'Twirl Anticlockwise' },
  { id: 'pucker', label: 'Pucker' }, { id: 'bloat', label: 'Bloat' }, { id: 'reconstruct', label: 'Reconstruct' }, { id: 'freeze', label: 'Freeze Mask' }, { id: 'thaw', label: 'Thaw Mask' },
];
export interface LiquifyField { w: number; h: number; dx: Float32Array; dy: Float32Array; frozen: Uint8Array }
export interface BrushOpts { size: number; density: number; rate: number; pressure: number }   // size px, density 0..100 (edge softness), rate 0..100, pressure 0..100

export const newField = (w: number, h: number): LiquifyField => ({ w, h, dx: new Float32Array(w * h), dy: new Float32Array(w * h), frozen: new Uint8Array(w * h) });
export const isFlat = (f: LiquifyField) => f.dx.every(v => v === 0) && f.dy.every(v => v === 0);
const smooth = (t: number) => { t = t < 0 ? 0 : t > 1 ? 1 : t; return t * t * (3 - 2 * t); };

/** One brush dab at (cx, cy). (mx, my) is how far the brush moved since the last dab (used by Forward Warp). */
export function dab(f: LiquifyField, tool: LiquifyTool, cx: number, cy: number, mx: number, my: number, o: BrushOpts) {
  const R = Math.max(1, o.size / 2), x0 = Math.max(0, Math.floor(cx - R)), x1 = Math.min(f.w - 1, Math.ceil(cx + R)), y0 = Math.max(0, Math.floor(cy - R)), y1 = Math.min(f.h - 1, Math.ceil(cy + R));
  const hard = Math.max(0, Math.min(1, o.density / 100)), rate = o.rate / 100, press = o.pressure / 100;
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
    const ox = x - cx, oy = y - cy, d = Math.hypot(ox, oy); if (d > R) continue;
    const p = y * f.w + x, fall = Math.pow(smooth(1 - d / R), 2 - hard * 1.6);
    if (tool === 'freeze') { f.frozen[p] = Math.min(255, f.frozen[p] + Math.round(fall * 255 * press + 1)); continue; }
    if (tool === 'thaw') { f.frozen[p] = Math.max(0, f.frozen[p] - Math.round(fall * 255 * press + 1)); continue; }
    const k = fall * (1 - f.frozen[p] / 255); if (k <= 0) continue;
    if (tool === 'push') { f.dx[p] -= mx * k * press; f.dy[p] -= my * k * press; }
    else if (tool === 'twirl-cw' || tool === 'twirl-ccw') { const a = (tool === 'twirl-cw' ? 1 : -1) * rate * 0.35 * k, c = Math.cos(a), s = Math.sin(a); f.dx[p] += c * ox + s * oy - ox; f.dy[p] += -s * ox + c * oy - oy; }
    else if (tool === 'pucker') { f.dx[p] += ox * rate * 0.08 * k; f.dy[p] += oy * rate * 0.08 * k; }
    else if (tool === 'bloat') { f.dx[p] -= ox * rate * 0.08 * k; f.dy[p] -= oy * rate * 0.08 * k; }
    else if (tool === 'reconstruct') { const m = 1 - Math.min(1, rate * 0.5 * k * 2); f.dx[p] *= m; f.dy[p] *= m; }
  }
}
/** A brush stroke from (x0, y0) to (x1, y1): dabs spaced a sixth of the brush apart so the stroke is even. */
export function stroke(f: LiquifyField, tool: LiquifyTool, x0: number, y0: number, x1: number, y1: number, o: BrushOpts) {
  const len = Math.hypot(x1 - x0, y1 - y0), step = Math.max(1, o.size / 6), n = Math.max(1, Math.ceil(len / step));
  for (let i = 1; i <= n; i++) { const t0 = (i - 1) / n, t1 = i / n; dab(f, tool, x0 + (x1 - x0) * t1, y0 + (y1 - y0) * t1, (x1 - x0) * (t1 - t0), (y1 - y0) * (t1 - t0), o); }
}
const bil = (img: Img, x: number, y: number, c: number) => {
  const { width: w, height: h, data: d } = img; x = x < 0 ? 0 : x > w - 1 ? w - 1 : x; y = y < 0 ? 0 : y > h - 1 ? h - 1 : y;
  const x0 = Math.floor(x), y0 = Math.floor(y), x1 = Math.min(w - 1, x0 + 1), y1 = Math.min(h - 1, y0 + 1), fx = x - x0, fy = y - y0;
  return (d[(y0 * w + x0) * 4 + c] * (1 - fx) + d[(y0 * w + x1) * 4 + c] * fx) * (1 - fy) + (d[(y1 * w + x0) * 4 + c] * (1 - fx) + d[(y1 * w + x1) * 4 + c] * fx) * fy;
};
/** The picture with the field applied (same size). A flat field returns an exact copy. */
export function renderField(img: Img, f: LiquifyField): Img {
  const out = { data: new Uint8ClampedArray(img.data), width: img.width, height: img.height };
  if (f.w !== img.width || f.h !== img.height) throw new Error('field and picture sizes differ');
  for (let y = 0; y < img.height; y++) for (let x = 0; x < img.width; x++) { const p = y * img.width + x; if (!f.dx[p] && !f.dy[p]) continue; for (let c = 0; c < 4; c++) out.data[p * 4 + c] = bil(img, x + f.dx[p], y + f.dy[p], c); }
  return out;
}
/** The same warp at another size (offsets scale with the picture). */
export function scaleField(f: LiquifyField, w: number, h: number): LiquifyField {
  const o = newField(w, h), sx = f.w / w, sy = f.h / h, kx = w / f.w, ky = h / f.h;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const fx = Math.min(f.w - 1, Math.max(0, (x + 0.5) * sx - 0.5)), fy = Math.min(f.h - 1, Math.max(0, (y + 0.5) * sy - 0.5)), x0 = Math.floor(fx), y0 = Math.floor(fy), x1 = Math.min(f.w - 1, x0 + 1), y1 = Math.min(f.h - 1, y0 + 1), ax = fx - x0, ay = fy - y0, p = y * w + x;
    const mix = (a: Float32Array) => (a[y0 * f.w + x0] * (1 - ax) + a[y0 * f.w + x1] * ax) * (1 - ay) + (a[y1 * f.w + x0] * (1 - ax) + a[y1 * f.w + x1] * ax) * ay;
    o.dx[p] = mix(f.dx) * kx; o.dy[p] = mix(f.dy) * ky; o.frozen[p] = f.frozen[Math.round(fy) * f.w + Math.round(fx)];
  }
  return o;
}
