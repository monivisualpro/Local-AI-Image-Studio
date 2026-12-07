/** Geometric transforms that resample a layer's pixels: skew, distort, perspective and warp. Pure, unit tested. */
import { homography, type P2 } from './perspective.ts';
import type { Img } from './filters.ts';

export interface Placed { img: Img; ox: number; oy: number }   // ox/oy: where the new top-left sits relative to the old top-left
export type Quad = [P2, P2, P2, P2];                              // TL, TR, BR, BL
const MAX_SIDE = 8192, MAX_PIXELS = 36_000_000;

function inv3(m: number[]): number[] {
  const [a, b, c, d, e, f, g, h, i] = m;
  const A = e * i - f * h, B = -(d * i - f * g), C = d * h - e * g, det = a * A + b * B + c * C;
  if (Math.abs(det) < 1e-14) throw new Error('That transform collapses the layer. Use smaller values.');
  const k = 1 / det;
  return [A * k, -(b * i - c * h) * k, (b * f - c * e) * k, B * k, (a * i - c * g) * k, -(a * f - c * d) * k, C * k, -(a * h - b * g) * k, (a * e - b * d) * k];
}
/** Bilinear sample; texels outside the picture are transparent so edges stay smooth. */
function sample(img: Img, x: number, y: number, out: Uint8ClampedArray, o: number) {
  const fx = x - 0.5, fy = y - 0.5, x0 = Math.floor(fx), y0 = Math.floor(fy), tx = fx - x0, ty = fy - y0, { width: w, height: h, data } = img;
  let r = 0, g = 0, b = 0, a = 0;
  for (let j = 0; j < 2; j++) for (let i = 0; i < 2; i++) {
    const xx = x0 + i, yy = y0 + j; if (xx < 0 || yy < 0 || xx >= w || yy >= h) continue;
    const wt = (i ? tx : 1 - tx) * (j ? ty : 1 - ty), p = (yy * w + xx) * 4, al = data[p + 3] * wt;
    r += data[p] * al; g += data[p + 1] * al; b += data[p + 2] * al; a += al;
  }
  if (a > 0) { out[o] = r / a; out[o + 1] = g / a; out[o + 2] = b / a; out[o + 3] = a; }
}
function checkSize(w: number, h: number) {
  if (w > MAX_SIDE || h > MAX_SIDE || w * h > MAX_PIXELS) throw new Error('The result would be too large. Use smaller values.');
}
/** Maps the picture's rectangle onto a four-corner quad (corners in the picture's own pixel space). */
export function quadTransform(img: Img, q: Quad): Placed {
  const xs = q.map(p => p.x), ys = q.map(p => p.y);
  const x0 = Math.floor(Math.min(...xs)), y0 = Math.floor(Math.min(...ys)), x1 = Math.ceil(Math.max(...xs)), y1 = Math.ceil(Math.max(...ys));
  const w = Math.max(1, x1 - x0), h = Math.max(1, y1 - y0); checkSize(w, h);
  const Hi = inv3(homography(img.width, img.height, q.map(p => ({ x: p.x - x0, y: p.y - y0 })) as Quad));
  const out = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const px = x + 0.5, py = y + 0.5, d = Hi[6] * px + Hi[7] * py + Hi[8];
    if (d <= 0) continue;
    sample(img, (Hi[0] * px + Hi[1] * py + Hi[2]) / d, (Hi[3] * px + Hi[4] * py + Hi[5]) / d, out, (y * w + x) * 4);
  }
  return { img: { data: out, width: w, height: h }, ox: x0, oy: y0 };
}
const rect = (w: number, h: number): Quad => [{ x: 0, y: 0 }, { x: w, y: 0 }, { x: w, y: h }, { x: 0, y: h }];

/** Skew by angles (degrees): horizontal slants the top/bottom edges, vertical slants the sides. */
export function skew(img: Img, hDeg: number, vDeg: number): Placed {
  const th = Math.tan((Math.max(-80, Math.min(80, hDeg)) * Math.PI) / 180), tv = Math.tan((Math.max(-80, Math.min(80, vDeg)) * Math.PI) / 180);
  const cx = img.width / 2, cy = img.height / 2;
  return quadTransform(img, rect(img.width, img.height).map(p => ({ x: p.x + (p.y - cy) * th, y: p.y + (p.x - cx) * tv })) as Quad);
}
/** Moves each corner by (dx, dy) pixels: TL, TR, BR, BL. */
export function distort(img: Img, off: number[]): Placed {
  const r = rect(img.width, img.height);
  return quadTransform(img, r.map((p, i) => ({ x: p.x + (off[i * 2] || 0), y: p.y + (off[i * 2 + 1] || 0) })) as Quad);
}
/** Perspective: positive horizontal % narrows the top edge (negative narrows the bottom); vertical % does the same for the left/right edges. */
export function perspective(img: Img, hPct: number, vPct: number): Placed {
  const { width: w, height: h } = img, hp = Math.max(-90, Math.min(90, hPct)) / 100, vp = Math.max(-90, Math.min(90, vPct)) / 100;
  const tl = { x: Math.max(0, hp) * w / 2, y: Math.max(0, vp) * h / 2 }, tr = { x: w - Math.max(0, hp) * w / 2, y: Math.max(0, -vp) * h / 2 };
  const br = { x: w - Math.max(0, -hp) * w / 2, y: h - Math.max(0, -vp) * h / 2 }, bl = { x: Math.max(0, -hp) * w / 2, y: h - Math.max(0, vp) * h / 2 };
  return quadTransform(img, [tl, tr, br, bl]);
}
export const WARP_STYLES = ['Arc', 'Bulge', 'Flag'] as const;
/** Warp styles: 1 Arc (centre rises), 2 Bulge (middle rows widen), 3 Flag (one sine wave). bend in -100..100. */
export function warp(img: Img, style: number, bend: number): Placed {
  const { width: w, height: h } = img, b = Math.max(-100, Math.min(100, bend)) / 100, st = Math.round(style);
  if (st === 2) {
    const k = Math.abs(b), padX = Math.ceil(w * k * 0.5) + 1, W = w + padX * 2; checkSize(W, h);
    const out = new Uint8ClampedArray(W * h * 4);
    for (let y = 0; y < h; y++) {
      const v = (y + 0.5) / h, f = 1 + b * (1 - (2 * v - 1) ** 2) * 0.5;
      for (let x = 0; x < W; x++) sample(img, w / 2 + (x + 0.5 - padX - w / 2) / f, y + 0.5, out, (y * W + x) * 4);
    }
    return { img: { data: out, width: W, height: h }, ox: -padX, oy: 0 };
  }
  const amp = h * 0.5 * Math.abs(b), pad = Math.ceil(amp) + 1, H = h + pad * 2; checkSize(w, H);
  const out = new Uint8ClampedArray(w * H * 4);
  for (let x = 0; x < w; x++) {
    const u = (x + 0.5) / w, d = st === 3 ? Math.sin(u * Math.PI * 2) * amp * Math.sign(b || 1) : -(1 - (2 * u - 1) ** 2) * amp * Math.sign(b || 1);
    for (let y = 0; y < H; y++) sample(img, x + 0.5, y + 0.5 - pad - d, out, (y * w + x) * 4);
  }
  return { img: { data: out, width: w, height: H }, ox: 0, oy: -pad };
}
