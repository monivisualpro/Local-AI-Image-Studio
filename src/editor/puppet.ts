/** Puppet Warp: pins stay put or are dragged and the picture bends around them (Moving Least Squares, similarity / rigid; Schaefer et al. 2006).
 *  Pure and unit tested. Inverse warp: each output pixel asks where it came from. */
import type { Img } from './filters.ts';
import type { Placed } from './transformOps.ts';

export interface Pin { sx: number; sy: number; dx: number; dy: number }   // source position and where it was dragged to (layer pixels)
export interface PuppetOpts { rigid?: boolean; /** weight exponent; higher = pins affect a smaller area */ alpha?: number }

/** Where does output point (x, y) come from? Weights fall off with distance to the dragged pins. */
export function puppetSource(pins: Pin[], x: number, y: number, o: PuppetOpts = {}): { x: number; y: number } {
  const n = pins.length; if (!n) return { x, y };
  const alpha = o.alpha ?? 1; let sw = 0, px = 0, py = 0, qx = 0, qy = 0;
  const w: number[] = [];
  for (let i = 0; i < n; i++) {
    const dx = x - pins[i].dx, dy = y - pins[i].dy, d2 = dx * dx + dy * dy;
    if (d2 < 1e-9) return { x: pins[i].sx, y: pins[i].sy };
    const wi = 1 / Math.pow(d2, alpha); w.push(wi); sw += wi; px += wi * pins[i].dx; py += wi * pins[i].dy; qx += wi * pins[i].sx; qy += wi * pins[i].sy;
  }
  px /= sw; py /= sw; qx /= sw; qy /= sw;
  // complex similarity: M = sum w * qhat * conj(phat) / sum w * |phat|^2
  let re = 0, im = 0, mu = 0;
  for (let i = 0; i < n; i++) {
    const ax = pins[i].dx - px, ay = pins[i].dy - py, bx = pins[i].sx - qx, by = pins[i].sy - qy;
    re += w[i] * (bx * ax + by * ay); im += w[i] * (by * ax - bx * ay); mu += w[i] * (ax * ax + ay * ay);
  }
  let mr: number, mi: number;
  if (mu < 1e-9) { mr = 1; mi = 0; } else if (o.rigid) { const m = Math.hypot(re, im) || 1; mr = re / m; mi = im / m; } else { mr = re / mu; mi = im / mu; }
  const vx = x - px, vy = y - py;
  return { x: qx + mr * vx - mi * vy, y: qy + mi * vx + mr * vy };
}
function sampleAt(img: Img, x: number, y: number, out: Uint8ClampedArray, o: number) {
  const fx = x - 0.5, fy = y - 0.5, x0 = Math.floor(fx), y0 = Math.floor(fy), tx = fx - x0, ty = fy - y0, { width: w, height: h, data } = img;
  let r = 0, g = 0, b = 0, a = 0;
  for (let j = 0; j < 2; j++) for (let i = 0; i < 2; i++) {
    const xx = x0 + i, yy = y0 + j; if (xx < 0 || yy < 0 || xx >= w || yy >= h) continue;
    const wt = (i ? tx : 1 - tx) * (j ? ty : 1 - ty), p = (yy * w + xx) * 4, al = data[p + 3] * wt;
    r += data[p] * al; g += data[p + 1] * al; b += data[p + 2] * al; a += al;
  }
  if (a > 0) { out[o] = r / a; out[o + 1] = g / a; out[o + 2] = b / a; out[o + 3] = a; }
}
/** Applies the pins. The canvas grows by the largest pin move so nothing is clipped. Pins that did not move still hold the picture in place. */
export function puppetWarp(img: Img, pins: Pin[], o: PuppetOpts = {}): Placed {
  if (!pins.length) throw new Error('Add at least one pin.');
  if (!pins.some(p => Math.hypot(p.dx - p.sx, p.dy - p.sy) > 0.5)) throw new Error('Drag a pin to bend the picture first.');
  const move = Math.max(...pins.map(p => Math.hypot(p.dx - p.sx, p.dy - p.sy))), pad = Math.ceil(move) + 1;
  const W = img.width + pad * 2, H = img.height + pad * 2;
  if (W > 8192 || H > 8192 || W * H > 36_000_000) throw new Error('The result would be too large. Use a smaller layer.');
  const out = new Uint8ClampedArray(W * H * 4);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const s = puppetSource(pins, x + 0.5 - pad, y + 0.5 - pad, o);
    if (s.x < -1 || s.y < -1 || s.x > img.width + 1 || s.y > img.height + 1) continue;
    sampleAt(img, s.x, s.y, out, (y * W + x) * 4);
  }
  return { img: { data: out, width: W, height: H }, ox: -pad, oy: -pad };
}
