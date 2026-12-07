/**
 * More pixel filters (blur family, sharpen, noise, pixelate, stylize, distort, render, other).
 * Same rules as filters.ts: plain RGBA in and out, alpha is kept, deterministic (seeded) so results can be tested.
 */
import { cloneImg, gaussianBlur, unsharpMask, type Img } from './filters.ts';

const clamp = (v: number, lo = 0, hi = 255) => (v < lo ? lo : v > hi ? hi : v);
function rng(seed: number) { let s = seed >>> 0 || 1; return () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; }; }
const idx = (w: number, x: number, y: number) => (y * w + x) * 4;

/** Bilinear sample with edge clamping, writes r,g,b into out. */
function sample(img: Img, x: number, y: number, out: number[]) {
  const { width: w, height: h, data: d } = img;
  x = clamp(x, 0, w - 1); y = clamp(y, 0, h - 1);
  const x0 = Math.floor(x), y0 = Math.floor(y), x1 = Math.min(w - 1, x0 + 1), y1 = Math.min(h - 1, y0 + 1), fx = x - x0, fy = y - y0;
  for (let c = 0; c < 3; c++) out[c] = (d[idx(w, x0, y0) + c] * (1 - fx) + d[idx(w, x1, y0) + c] * fx) * (1 - fy) + (d[idx(w, x0, y1) + c] * (1 - fx) + d[idx(w, x1, y1) + c] * fx) * fy;
}
/** Moves colour: pixel (x,y) takes the colour found at map(x,y). Alpha stays where it is. */
function remap(img: Img, map: (x: number, y: number, o: number[]) => void): Img {
  const out = cloneImg(img), o = [0, 0], c = [0, 0, 0];
  for (let y = 0; y < img.height; y++) for (let x = 0; x < img.width; x++) { map(x, y, o); sample(img, o[0], o[1], c); const i = idx(img.width, x, y); out.data[i] = c[0]; out.data[i + 1] = c[1]; out.data[i + 2] = c[2]; }
  return out;
}

/* ------------------------------------------------------------------ blur */
export function boxBlur(img: Img, radius: number): Img {
  const r = Math.max(1, Math.round(radius)), { width: w, height: h } = img, out = cloneImg(img), tmp = new Float32Array(w * h * 3);
  for (let y = 0; y < h; y++) for (let c = 0; c < 3; c++) { let s = 0, n = 0; for (let x = -r; x <= r; x++) if (x >= 0 && x < w) { s += img.data[idx(w, x, y) + c]; n++; } for (let x = 0; x < w; x++) { tmp[(y * w + x) * 3 + c] = s / n; const a = x - r, b = x + r + 1; if (a >= 0) { s -= img.data[idx(w, a, y) + c]; n--; } if (b < w) { s += img.data[idx(w, b, y) + c]; n++; } } }
  for (let x = 0; x < w; x++) for (let c = 0; c < 3; c++) { let s = 0, n = 0; for (let y = -r; y <= r; y++) if (y >= 0 && y < h) { s += tmp[(y * w + x) * 3 + c]; n++; } for (let y = 0; y < h; y++) { out.data[idx(w, x, y) + c] = s / n; const a = y - r, b = y + r + 1; if (a >= 0) { s -= tmp[(a * w + x) * 3 + c]; n--; } if (b < h) { s += tmp[(b * w + x) * 3 + c]; n++; } } }
  return out;
}
export const blurMore = (img: Img) => gaussianBlur(img, 6);
/** Straight-line blur along `angle` degrees over `distance` pixels. */
export function motionBlur(img: Img, angle: number, distance: number): Img {
  const n = Math.max(2, Math.round(distance)), a = (angle * Math.PI) / 180, dx = Math.cos(a), dy = -Math.sin(a), out = cloneImg(img), c = [0, 0, 0];
  for (let y = 0; y < img.height; y++) for (let x = 0; x < img.width; x++) { let r = 0, g = 0, b = 0; for (let k = 0; k < n; k++) { const t = k - (n - 1) / 2; sample(img, x + dx * t, y + dy * t, c); r += c[0]; g += c[1]; b += c[2]; } const i = idx(img.width, x, y); out.data[i] = r / n; out.data[i + 1] = g / n; out.data[i + 2] = b / n; }
  return out;
}
/** Spin (rotate around the centre) or zoom (towards the centre) blur; amount 1..100. */
export function radialBlur(img: Img, amount: number, mode: 'spin' | 'zoom'): Img {
  const { width: w, height: h } = img, cx = w / 2, cy = h / 2, steps = 12, out = cloneImg(img), c = [0, 0, 0];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let r = 0, g = 0, b = 0; const px = x - cx, py = y - cy;
    for (let k = 0; k < steps; k++) {
      const t = k / (steps - 1) - 0.5; let sx: number, sy: number;
      if (mode === 'spin') { const a = (t * amount * Math.PI) / 180 * 0.6, co = Math.cos(a), si = Math.sin(a); sx = cx + px * co - py * si; sy = cy + px * si + py * co; } else { const s = 1 + t * amount / 100; sx = cx + px * s; sy = cy + py * s; }
      sample(img, sx, sy, c); r += c[0]; g += c[1]; b += c[2];
    }
    const i = idx(w, x, y); out.data[i] = r / steps; out.data[i + 1] = g / steps; out.data[i + 2] = b / steps;
  }
  return out;
}
/** Edge-preserving blur: neighbours far in colour (more than `threshold`) count less. */
export function surfaceBlur(img: Img, radius: number, threshold: number): Img {
  const r = Math.max(1, Math.round(radius)), { width: w, height: h, data: d } = img, out = cloneImg(img), t2 = 2 * Math.max(1, threshold) ** 2;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = idx(w, x, y); let sr = 0, sg = 0, sb = 0, sw = 0;
    for (let dy = -r; dy <= r; dy++) { const yy = y + dy; if (yy < 0 || yy >= h) continue; for (let dx = -r; dx <= r; dx++) { const xx = x + dx; if (xx < 0 || xx >= w) continue; const j = idx(w, xx, yy), e = (d[j] - d[i]) ** 2 + (d[j + 1] - d[i + 1]) ** 2 + (d[j + 2] - d[i + 2]) ** 2, k = Math.exp(-e / (3 * t2)) * Math.exp(-(dx * dx + dy * dy) / (2 * r * r)); sr += d[j] * k; sg += d[j + 1] * k; sb += d[j + 2] * k; sw += k; } }
    out.data[i] = sr / sw; out.data[i + 1] = sg / sw; out.data[i + 2] = sb / sw;
  }
  return out;
}
export function averageColor(img: Img): Img {
  let r = 0, g = 0, b = 0, n = 0; for (let i = 0; i < img.data.length; i += 4) if (img.data[i + 3] > 0) { r += img.data[i]; g += img.data[i + 1]; b += img.data[i + 2]; n++; }
  const out = cloneImg(img); if (!n) return out; for (let i = 0; i < out.data.length; i += 4) { out.data[i] = r / n; out.data[i + 1] = g / n; out.data[i + 2] = b / n; } return out;
}

/* ----------------------------------------------------------------- sharpen */
export const sharpenMore = (img: Img) => unsharpMask(img, 1.6, 2);
export const unsharp = (img: Img, amountPct: number, radius: number, threshold = 0): Img => {
  const sharp = unsharpMask(img, amountPct / 100, radius); if (threshold <= 0) return sharp;
  const out = cloneImg(img); for (let i = 0; i < out.data.length; i += 4) { const dd = Math.abs(sharp.data[i] - img.data[i]) + Math.abs(sharp.data[i + 1] - img.data[i + 1]) + Math.abs(sharp.data[i + 2] - img.data[i + 2]); if (dd / 3 >= threshold) { out.data[i] = sharp.data[i]; out.data[i + 1] = sharp.data[i + 1]; out.data[i + 2] = sharp.data[i + 2]; } }
  return out;
};

/* ------------------------------------------------------------------- noise */
/** Median of each channel in a (2r+1)² window. */
export function median(img: Img, radius: number): Img {
  const r = Math.max(1, Math.round(radius)), { width: w, height: h, data: d } = img, out = cloneImg(img), buf = new Uint8Array((2 * r + 1) ** 2);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) for (let c = 0; c < 3; c++) {
    let n = 0; for (let dy = -r; dy <= r; dy++) { const yy = clamp(y + dy, 0, h - 1); for (let dx = -r; dx <= r; dx++) buf[n++] = d[idx(w, clamp(x + dx, 0, w - 1), yy) + c]; }
    const s = buf.subarray(0, n).sort(); out.data[idx(w, x, y) + c] = s[n >> 1];
  }
  return out;
}
export const despeckle = (img: Img) => median(img, 1);
/** Replaces a pixel with its neighbourhood median only where it differs from it by more than `threshold` (small specks). */
export function dustScratches(img: Img, radius: number, threshold: number): Img {
  const m = median(img, radius), out = cloneImg(img);
  for (let i = 0; i < out.data.length; i += 4) { if (Math.abs(img.data[i] - m.data[i]) + Math.abs(img.data[i + 1] - m.data[i + 1]) + Math.abs(img.data[i + 2] - m.data[i + 2]) > threshold * 3) { out.data[i] = m.data[i]; out.data[i + 1] = m.data[i + 1]; out.data[i + 2] = m.data[i + 2]; } }
  return out;
}

/* --------------------------------------------------------------- pixelate */
/** Voronoi cells around jittered grid points; each cell takes the average colour of its pixels. */
export function crystallize(img: Img, cell: number, seed = 7): Img {
  const { width: w, height: h } = img, s = Math.max(3, Math.round(cell)), gw = Math.ceil(w / s) + 2, gh = Math.ceil(h / s) + 2, r = rng(seed), px = new Float32Array(gw * gh), py = new Float32Array(gw * gh);
  for (let j = 0; j < gh; j++) for (let i = 0; i < gw; i++) { px[j * gw + i] = (i - 1 + r()) * s; py[j * gw + i] = (j - 1 + r()) * s; }
  const owner = new Int32Array(w * h), sum = new Float64Array(gw * gh * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const gi = Math.floor(x / s) + 1, gj = Math.floor(y / s) + 1; let best = 1e18, bi = 0;
    for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) { const k = Math.min(gh - 1, Math.max(0, gj + dj)) * gw + Math.min(gw - 1, Math.max(0, gi + di)), e = (px[k] - x) ** 2 + (py[k] - y) ** 2; if (e < best) { best = e; bi = k; } }
    owner[y * w + x] = bi; const i = idx(w, x, y); sum[bi * 4] += img.data[i]; sum[bi * 4 + 1] += img.data[i + 1]; sum[bi * 4 + 2] += img.data[i + 2]; sum[bi * 4 + 3]++;
  }
  const out = cloneImg(img);
  for (let p = 0; p < w * h; p++) { const k = owner[p] * 4, n = sum[k + 3], i = p * 4; out.data[i] = sum[k] / n; out.data[i + 1] = sum[k + 1] / n; out.data[i + 2] = sum[k + 2] / n; }
  return out;
}
/** Crystallize with a gap of background colour between the dots. */
export function pointillize(img: Img, cell: number, bg: [number, number, number] = [255, 255, 255]): Img {
  const c = crystallize(img, cell, 11), s = Math.max(3, Math.round(cell)), out = cloneImg(c), { width: w, height: h } = img;
  const r = rng(11), gw = Math.ceil(w / s) + 2, gh = Math.ceil(h / s) + 2, cx = new Float32Array(gw * gh), cy = new Float32Array(gw * gh);
  for (let j = 0; j < gh; j++) for (let i = 0; i < gw; i++) { cx[j * gw + i] = (i - 1 + r()) * s; cy[j * gw + i] = (j - 1 + r()) * s; }
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const gi = Math.floor(x / s) + 1, gj = Math.floor(y / s) + 1; let best = 1e18;
    for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) { const k = Math.min(gh - 1, Math.max(0, gj + dj)) * gw + Math.min(gw - 1, Math.max(0, gi + di)); best = Math.min(best, (cx[k] - x) ** 2 + (cy[k] - y) ** 2); }
    if (Math.sqrt(best) > s * 0.45) { const i = idx(w, x, y); out.data[i] = bg[0]; out.data[i + 1] = bg[1]; out.data[i + 2] = bg[2]; }
  }
  return out;
}
/** Colour halftone: dots whose size follows each channel, screens at 108°, 162°, 90°. */
export function colorHalftone(img: Img, maxRadius: number): Img {
  const { width: w, height: h } = img, R = Math.max(4, maxRadius), out = cloneImg(img), angles = [108, 162, 90].map(a => (a * Math.PI) / 180);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = idx(w, x, y);
    for (let c = 0; c < 3; c++) {
      const co = Math.cos(angles[c]), si = Math.sin(angles[c]), u = x * co + y * si, v = -x * si + y * co, gu = Math.round(u / R) * R, gv = Math.round(v / R) * R;
      const sx = clamp(Math.round(gu * co - gv * si), 0, w - 1), sy = clamp(Math.round(gu * si + gv * co), 0, h - 1), val = 1 - img.data[idx(w, sx, sy) + c] / 255, rad = R * 0.72 * Math.sqrt(val);
      out.data[i + c] = Math.hypot(u - gu, v - gv) < rad ? 0 : 255;
    }
  }
  return out;
}
/** Facet: smooths into flat patches with a median followed by a posterise. */
export const facet = (img: Img) => { const m = median(img, 2), out = cloneImg(m); for (let i = 0; i < out.data.length; i += 4) for (let c = 0; c < 3; c++) out.data[i + c] = Math.round(m.data[i + c] / 32) * 32; return out; };

/* ----------------------------------------------------------------- stylize */
export function oilPaint(img: Img, radius: number, levels = 20): Img {
  const r = Math.max(1, Math.round(radius)), { width: w, height: h, data: d } = img, out = cloneImg(img), cnt = new Int32Array(levels), sr = new Float32Array(levels), sg = new Float32Array(levels), sb = new Float32Array(levels);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    cnt.fill(0); sr.fill(0); sg.fill(0); sb.fill(0);
    for (let dy = -r; dy <= r; dy++) { const yy = clamp(y + dy, 0, h - 1); for (let dx = -r; dx <= r; dx++) { const j = idx(w, clamp(x + dx, 0, w - 1), yy), l = Math.min(levels - 1, Math.floor(((d[j] + d[j + 1] + d[j + 2]) / 3 / 255) * levels)); cnt[l]++; sr[l] += d[j]; sg[l] += d[j + 1]; sb[l] += d[j + 2]; } }
    let b = 0; for (let l = 1; l < levels; l++) if (cnt[l] > cnt[b]) b = l; const i = idx(w, x, y); out.data[i] = sr[b] / cnt[b]; out.data[i + 1] = sg[b] / cnt[b]; out.data[i + 2] = sb[b] / cnt[b];
  }
  return out;
}
/** Each pixel is swapped with a random neighbour within `spread` pixels. */
export function diffuse(img: Img, spread: number, seed = 3): Img {
  const r = rng(seed), s = Math.max(1, spread); return remap(img, (x, y, o) => { o[0] = x + (r() * 2 - 1) * s; o[1] = y + (r() * 2 - 1) * s; });
}
/** Wind: smears bright edges sideways in streaks (direction 'right' or 'left'). */
export function wind(img: Img, length: number, dir: 'left' | 'right' = 'right', seed = 5): Img {
  const { width: w, height: h } = img, out = cloneImg(img), r = rng(seed), L = Math.max(3, Math.round(length)), sgn = dir === 'right' ? -1 : 1;
  for (let y = 0; y < h; y++) { const rowLen = Math.round(L * (0.4 + r() * 0.6)); for (let x = 0; x < w; x++) { const i = idx(w, x, y); let best = -1, bi = i; for (let k = 0; k < rowLen; k++) { const xx = clamp(x + sgn * k, 0, w - 1), j = idx(w, xx, y), l = img.data[j] + img.data[j + 1] + img.data[j + 2]; if (l > best) { best = l; bi = j; } } const l0 = img.data[i] + img.data[i + 1] + img.data[i + 2]; if (best > l0) { out.data[i] = img.data[bi]; out.data[i + 1] = img.data[bi + 1]; out.data[i + 2] = img.data[bi + 2]; } } }
  return out;
}

/* ----------------------------------------------------------------- distort */
const ctr = (img: Img) => ({ cx: img.width / 2, cy: img.height / 2, R: Math.min(img.width, img.height) / 2 });
/** amount -100..100: positive pinches in, negative bulges out. */
export function pinch(img: Img, amount: number): Img {
  const { cx, cy, R } = ctr(img), k = amount / 100; return remap(img, (x, y, o) => { const dx = x - cx, dy = y - cy, d = Math.hypot(dx, dy) / R; if (d >= 1 || d === 0) { o[0] = x; o[1] = y; return; } const s = Math.pow(Math.sin((Math.PI * d) / 2), -k); o[0] = cx + dx * s; o[1] = cy + dy * s; });
}
/** amount -100..100: positive magnifies the centre like a sphere. */
export function spherize(img: Img, amount: number): Img {
  const { cx, cy, R } = ctr(img), k = amount / 100; return remap(img, (x, y, o) => { const dx = (x - cx) / R, dy = (y - cy) / R, d = Math.hypot(dx, dy); if (d >= 1 || d === 0) { o[0] = x; o[1] = y; return; } const nd = k >= 0 ? Math.pow(d, 1 + k * 0.9) : Math.pow(d, 1 / (1 - k * 0.9)); const s = nd / d; o[0] = cx + dx * s * R; o[1] = cy + dy * s * R; });
}
export function wave(img: Img, amplitude: number, wavelength: number): Img { const W = Math.max(4, wavelength); return remap(img, (x, y, o) => { o[0] = x + amplitude * Math.sin((2 * Math.PI * y) / W); o[1] = y + amplitude * Math.sin((2 * Math.PI * x) / (W * 1.3)); }); }
export function zigzag(img: Img, amount: number, ridges: number): Img { const { cx, cy, R } = ctr(img); return remap(img, (x, y, o) => { const dx = x - cx, dy = y - cy, d = Math.hypot(dx, dy); if (d === 0 || d > R) { o[0] = x; o[1] = y; return; } const a = (amount * Math.PI) / 180 * Math.sin((d / R) * ridges * Math.PI * 2) * (1 - d / R), co = Math.cos(a), si = Math.sin(a); o[0] = cx + dx * co - dy * si; o[1] = cy + dx * si + dy * co; }); }
/** Bends the picture sideways in a curve: `amount` pixels at the middle, none at the top and bottom edge. */
export function shear(img: Img, amount: number): Img { const h = img.height; return remap(img, (x, y, o) => { o[0] = x - amount * Math.sin((Math.PI * y) / h); o[1] = y; }); }
/** Rectangular to polar (or back). */
export function polar(img: Img, toPolar: boolean): Img {
  const { width: w, height: h } = img, cx = w / 2, cy = h / 2, R = Math.hypot(cx, cy);
  return remap(img, (x, y, o) => {
    if (toPolar) { const dx = x - cx, dy = y - cy, a = (Math.atan2(dy, dx) + Math.PI) / (2 * Math.PI), d = Math.hypot(dx, dy) / R; o[0] = a * (w - 1); o[1] = d * (h - 1); }
    else { const a = (x / (w - 1)) * 2 * Math.PI - Math.PI, d = (y / (h - 1)) * R; o[0] = cx + Math.cos(a) * d; o[1] = cy + Math.sin(a) * d; }
  });
}

/* ------------------------------------------------------------------ render */
function valueNoise(w: number, h: number, scale: number, seed: number): Float32Array {
  const r = rng(seed), gw = Math.ceil(w / scale) + 2, gh = Math.ceil(h / scale) + 2, g = new Float32Array(gw * gh); for (let i = 0; i < g.length; i++) g[i] = r();
  const out = new Float32Array(w * h), sm = (t: number) => t * t * (3 - 2 * t);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const fx = x / scale, fy = y / scale, x0 = Math.floor(fx), y0 = Math.floor(fy), tx = sm(fx - x0), ty = sm(fy - y0); out[y * w + x] = (g[y0 * gw + x0] * (1 - tx) + g[y0 * gw + x0 + 1] * tx) * (1 - ty) + (g[(y0 + 1) * gw + x0] * (1 - tx) + g[(y0 + 1) * gw + x0 + 1] * tx) * ty; }
  return out;
}
/** Fractal cloud field 0..1. */
export function cloudField(w: number, h: number, seed = 1): Float32Array {
  const top = Math.max(8, Math.min(w, h) / 3), out = new Float32Array(w * h); let amp = 1, tot = 0, sc = top;
  for (let o = 0; o < 6 && sc >= 2; o++) { const n = valueNoise(w, h, sc, seed + o * 17); for (let i = 0; i < out.length; i++) out[i] += n[i] * amp; tot += amp; amp *= 0.55; sc /= 2; }
  for (let i = 0; i < out.length; i++) out[i] /= tot; return out;
}
/** Replaces the colour with clouds blended between `fg` and `bg`; alpha is kept. */
export function clouds(img: Img, fg: [number, number, number], bg: [number, number, number], seed = 1): Img {
  const f = cloudField(img.width, img.height, seed), out = cloneImg(img); let lo = 1, hi = 0; for (const v of f) { lo = Math.min(lo, v); hi = Math.max(hi, v); }
  for (let p = 0; p < f.length; p++) { const t = (f[p] - lo) / Math.max(1e-6, hi - lo), i = p * 4; for (let c = 0; c < 3; c++) out.data[i + c] = bg[c] + (fg[c] - bg[c]) * t; }
  return out;
}
/** Clouds combined with the existing picture by difference. */
export function differenceClouds(img: Img, fg: [number, number, number], bg: [number, number, number], seed = 2): Img {
  const c = clouds(img, fg, bg, seed), out = cloneImg(img); for (let i = 0; i < out.data.length; i += 4) for (let k = 0; k < 3; k++) out.data[i + k] = Math.abs(img.data[i + k] - c.data[i + k]); return out;
}
/** A soft lens flare: bright core, ring and a few ghosts along the line to the centre. */
export function lensFlare(img: Img, brightness: number, fx = 0.7, fy = 0.3): Img {
  const { width: w, height: h } = img, out = cloneImg(img), b = clamp(brightness, 10, 300) / 100, sx = fx * w, sy = fy * h, cx = w / 2, cy = h / 2, R = Math.min(w, h);
  const spots = [{ t: 0, r: 0.12, a: 1, ring: false }, { t: 0, r: 0.35, a: 0.35, ring: true }, { t: 0.5, r: 0.06, a: 0.4, ring: false }, { t: 1, r: 0.09, a: 0.35, ring: false }, { t: 1.4, r: 0.16, a: 0.25, ring: true }];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { let add = 0; for (const s of spots) { const px = sx + (cx - sx) * s.t, py = sy + (cy - sy) * s.t, d = Math.hypot(x - px, y - py) / (R * s.r); add += s.ring ? s.a * Math.exp(-((d - 1) ** 2) * 8) : s.a * Math.exp(-d * d * 2.2); } const i = idx(w, x, y), v = clamp(add * b * 255, 0, 255); for (let c = 0; c < 3; c++) out.data[i + c] = 255 - (255 - out.data[i + c]) * (255 - v) / 255; }
  return out;
}

/* ------------------------------------------------------------------- other */
export function highPass(img: Img, radius: number): Img { const b = gaussianBlur(img, radius), out = cloneImg(img); for (let i = 0; i < out.data.length; i += 4) for (let c = 0; c < 3; c++) out.data[i + c] = clamp(img.data[i + c] - b.data[i + c] + 128); return out; }
function rank(img: Img, radius: number, pickMax: boolean): Img {
  const r = Math.max(1, Math.round(radius)), { width: w, height: h, data: d } = img, out = cloneImg(img);
  const horiz = new Uint8ClampedArray(d.length);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) for (let c = 0; c < 3; c++) { let v = pickMax ? 0 : 255; for (let dx = -r; dx <= r; dx++) { const t = d[idx(w, clamp(x + dx, 0, w - 1), y) + c]; v = pickMax ? Math.max(v, t) : Math.min(v, t); } horiz[idx(w, x, y) + c] = v; }
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) for (let c = 0; c < 3; c++) { let v = pickMax ? 0 : 255; for (let dy = -r; dy <= r; dy++) { const t = horiz[idx(w, x, clamp(y + dy, 0, h - 1)) + c]; v = pickMax ? Math.max(v, t) : Math.min(v, t); } out.data[idx(w, x, y) + c] = v; }
  return out;
}
export const maximum = (img: Img, radius: number) => rank(img, radius, true);
export const minimum = (img: Img, radius: number) => rank(img, radius, false);
/** Shifts the picture, wrapping around the edges. */
export function offset(img: Img, dx: number, dy: number): Img { const { width: w, height: h } = img, out = cloneImg(img); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const sx = (((x - Math.round(dx)) % w) + w) % w, sy = (((y - Math.round(dy)) % h) + h) % h, i = idx(w, x, y), j = idx(w, sx, sy); out.data[i] = img.data[j]; out.data[i + 1] = img.data[j + 1]; out.data[i + 2] = img.data[j + 2]; } return out; }

/** Makes an image tile without visible seams: cross-fades the picture with a copy shifted by half its size, weighted so the
 *  outer edges come entirely from the shifted copy (which is identical on opposite edges) and the centre keeps the original.
 *  Edges match after this, but the blend can soften detail and ghost repeated features near the middle cross. */
export function makeSeamless(img: Img): Img {
  const { width: w, height: h } = img; let cur = cloneImg(img);
  const pass = (src: Img, horizontal: boolean): Img => {
    const out = cloneImg(src), n = horizontal ? w : h;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const t = horizontal ? x : y, wgt = 1 - Math.abs((2 * t) / n - 1);   // 0 at the edges, 1 in the middle
      const sx = horizontal ? (x + (w >> 1)) % w : x, sy = horizontal ? y : (y + (h >> 1)) % h;
      const i = (y * w + x) * 4, j = (sy * w + sx) * 4;
      for (let c = 0; c < 4; c++) out.data[i + c] = src.data[i + c] * wgt + src.data[j + c] * (1 - wgt);
    }
    return out;
  };
  cur = pass(cur, true); cur = pass(cur, false); return cur;
}
