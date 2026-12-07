/**
 * Deterministic pixel filters for the Editor (no AI, no network).
 * Everything works on a plain { data, width, height } RGBA image so it can be unit-tested in Node.
 * Filters never change the alpha channel and ignore fully transparent pixels' colour.
 */

export interface Img { data: Uint8ClampedArray; width: number; height: number }
export type FilterKind = 'blur' | 'sharpen' | 'denoise' | 'enhance' | 'noise' | 'pixelate' | 'emboss' | 'edges' | 'sepia' | 'solarize' | 'vignette' | 'ripple' | 'twirl';

export const cloneImg = (i: Img): Img => ({ data: new Uint8ClampedArray(i.data), width: i.width, height: i.height });

/** One horizontal + vertical box-blur pass on alpha-premultiplied floats (no dark halos on cut-outs). */
function boxBlurPass(src: Float32Array, dst: Float32Array, w: number, h: number, r: number) {
  const tmp = new Float32Array(src.length);
  const win = 2 * r + 1;
  for (let y = 0; y < h; y++) {                       // horizontal
    for (let c = 0; c < 4; c++) {
      let acc = 0;
      for (let k = -r; k <= r; k++) acc += src[(y * w + Math.min(w - 1, Math.max(0, k))) * 4 + c];
      for (let x = 0; x < w; x++) {
        tmp[(y * w + x) * 4 + c] = acc / win;
        const add = Math.min(w - 1, x + r + 1), sub = Math.max(0, x - r);
        acc += src[(y * w + add) * 4 + c] - src[(y * w + sub) * 4 + c];
      }
    }
  }
  for (let x = 0; x < w; x++) {                       // vertical
    for (let c = 0; c < 4; c++) {
      let acc = 0;
      for (let k = -r; k <= r; k++) acc += tmp[(Math.min(h - 1, Math.max(0, k)) * w + x) * 4 + c];
      for (let y = 0; y < h; y++) {
        dst[(y * w + x) * 4 + c] = acc / win;
        const add = Math.min(h - 1, y + r + 1), sub = Math.max(0, y - r);
        acc += tmp[(add * w + x) * 4 + c] - tmp[(sub * w + x) * 4 + c];
      }
    }
  }
}

function toPremult(img: Img): Float32Array {
  const f = new Float32Array(img.data.length), d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    const a = d[i + 3] / 255;
    f[i] = d[i] * a; f[i + 1] = d[i + 1] * a; f[i + 2] = d[i + 2] * a; f[i + 3] = d[i + 3];
  }
  return f;
}

/** Gaussian-like blur (three box passes). `radius` in pixels; 0 returns a copy. */
export function gaussianBlur(img: Img, radius: number): Img {
  const out = cloneImg(img);
  const r = Math.round(radius);
  if (r < 1) return out;
  // three box passes of radius ~ r/√3·… approximate a gaussian of sigma = radius/2
  const br = Math.max(1, Math.round(r / 1.7));
  let a: Float32Array = toPremult(img), b: Float32Array = new Float32Array(a.length);
  for (let p = 0; p < 3; p++) { boxBlurPass(a, b, img.width, img.height, br); [a, b] = [b, a]; }
  for (let i = 0; i < out.data.length; i += 4) {
    const al = a[i + 3];
    if (al > 0.5) { const k = 255 / al; out.data[i] = a[i] * k; out.data[i + 1] = a[i + 1] * k; out.data[i + 2] = a[i + 2] * k; }
    out.data[i + 3] = img.data[i + 3];                // alpha untouched
  }
  return out;
}

/** Unsharp mask: original + amount × (original − blurred). amount 0..3, radius 1..20. */
export function unsharpMask(img: Img, amount: number, radius = 2): Img {
  const blurred = gaussianBlur(img, radius), out = cloneImg(img);
  for (let i = 0; i < out.data.length; i += 4) {
    if (img.data[i + 3] === 0) continue;
    for (let c = 0; c < 3; c++) out.data[i + c] = img.data[i + c] + amount * (img.data[i + c] - blurred.data[i + c]);
  }
  return out;
}

const med9 = (v: number[]): number => {
  // sorting network for 9 values (cheap and branch-light)
  const s = (i: number, j: number) => { if (v[i] > v[j]) { const t = v[i]; v[i] = v[j]; v[j] = t; } };
  s(1, 2); s(4, 5); s(7, 8); s(0, 1); s(3, 4); s(6, 7); s(1, 2); s(4, 5); s(7, 8); s(0, 3); s(5, 8); s(4, 7); s(3, 6); s(1, 4); s(2, 5); s(4, 7); s(4, 2); s(6, 4); s(4, 2);
  return v[4];
};

/** 3×3 median noise reduction blended by `strength` (0..1). Edges are kept better than a blur. */
export function denoise(img: Img, strength: number): Img {
  const { width: w, height: h } = img, out = cloneImg(img), s = Math.max(0, Math.min(1, strength));
  if (s === 0) return out;
  const win = new Array<number>(9);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = (y * w + x) * 4;
    if (img.data[i + 3] === 0) continue;
    for (let c = 0; c < 3; c++) {
      let n = 0;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const xx = Math.min(w - 1, Math.max(0, x + dx)), yy = Math.min(h - 1, Math.max(0, y + dy));
        win[n++] = img.data[(yy * w + xx) * 4 + c];
      }
      const m = med9(win);
      out.data[i + c] = img.data[i + c] + s * (m - img.data[i + c]);
    }
  }
  return out;
}

/** Auto enhance: stretch contrast (0.5 % clip), nudge mid-tones towards a pleasant brightness, gentle saturation. */
export function autoEnhance(img: Img, strength = 1): Img {
  const out = cloneImg(img), d = img.data, n = d.length / 4;
  const hist = new Uint32Array(256); let count = 0, sum = 0;
  for (let i = 0; i < d.length; i += 4) {
    if (d[i + 3] < 8) continue;
    const l = Math.round(0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2]);
    hist[l]++; count++; sum += l;
  }
  if (count < 16 || n === 0) return out;
  const clip = count * 0.005;
  let lo = 0, hi = 255, acc = 0;
  for (let v = 0; v < 256; v++) { acc += hist[v]; if (acc > clip) { lo = v; break; } }
  acc = 0;
  for (let v = 255; v >= 0; v--) { acc += hist[v]; if (acc > clip) { hi = v; break; } }
  if (hi - lo < 8) { lo = Math.max(0, lo - 4); hi = Math.min(255, lo + 8); }
  const mean = (sum / count - lo) / Math.max(1, hi - lo);
  const gamma = Math.max(0.8, Math.min(1.25, Math.log(0.46) / Math.log(Math.max(0.05, Math.min(0.95, mean)))));
  const lut = new Uint8ClampedArray(256);
  for (let v = 0; v < 256; v++) { const t = Math.max(0, Math.min(1, (v - lo) / Math.max(1, hi - lo))); lut[v] = Math.pow(t, gamma) * 255; }
  const sat = 1 + 0.12 * strength, k = Math.max(0, Math.min(1, strength));
  for (let i = 0; i < d.length; i += 4) {
    if (d[i + 3] === 0) continue;
    const r = lut[d[i]], g = lut[d[i + 1]], b = lut[d[i + 2]];
    const l = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    const R = l + (r - l) * sat, G = l + (g - l) * sat, B = l + (b - l) * sat;
    out.data[i] = d[i] + k * (R - d[i]); out.data[i + 1] = d[i + 1] + k * (G - d[i + 1]); out.data[i + 2] = d[i + 2] + k * (B - d[i + 2]);
  }
  return out;
}

/** Run one filter. `amount` meaning: blur radius px · sharpen amount 0..3 · denoise 0..1 · enhance 0..1. */
/* ----------------------------------------------------------- Noise / Stylize / Color effects / Distort (amount 0..100 unless noted) */
/** Deterministic pseudo-random numbers so a filter gives the same result every time (and tests can check it). */
const rng = (seed: number) => () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
export function addNoise(img: Img, amount: number, seed = 1337): Img {
  const o = cloneImg(img), r = rng(seed), k = (amount / 100) * 90;
  for (let i = 0; i < o.data.length; i += 4) { if (o.data[i + 3] === 0) continue; const n = ((r() + r() + r()) / 3 - 0.5) * 2 * k; o.data[i] += n; o.data[i + 1] += n; o.data[i + 2] += n; }
  return o;
}
export function pixelate(img: Img, cell: number): Img {
  const o = cloneImg(img), s = Math.max(2, Math.round(cell)), { width: w, height: h } = img;
  for (let by = 0; by < h; by += s) for (let bx = 0; bx < w; bx += s) {
    let r = 0, g = 0, b = 0, n = 0; const ye = Math.min(h, by + s), xe = Math.min(w, bx + s);
    for (let y = by; y < ye; y++) for (let x = bx; x < xe; x++) { const i = (y * w + x) * 4; r += img.data[i]; g += img.data[i + 1]; b += img.data[i + 2]; n++; }
    r /= n; g /= n; b /= n;
    for (let y = by; y < ye; y++) for (let x = bx; x < xe; x++) { const i = (y * w + x) * 4; o.data[i] = r; o.data[i + 1] = g; o.data[i + 2] = b; }
  }
  return o;
}
const lumAt = (img: Img, x: number, y: number) => { const i = (Math.min(img.height - 1, Math.max(0, y)) * img.width + Math.min(img.width - 1, Math.max(0, x))) * 4; return 0.299 * img.data[i] + 0.587 * img.data[i + 1] + 0.114 * img.data[i + 2]; };
export function emboss(img: Img, amount: number): Img {
  const o = cloneImg(img), k = 0.5 + amount / 50;
  for (let y = 0; y < img.height; y++) for (let x = 0; x < img.width; x++) { const i = (y * img.width + x) * 4, v = 128 + (lumAt(img, x - 1, y - 1) - lumAt(img, x + 1, y + 1)) * k; o.data[i] = o.data[i + 1] = o.data[i + 2] = v; }
  return o;
}
/** Sobel edge detection drawn as dark lines on white. */
export function findEdges(img: Img, amount: number): Img {
  const o = cloneImg(img), k = 0.5 + amount / 40;
  for (let y = 0; y < img.height; y++) for (let x = 0; x < img.width; x++) {
    const gx = -lumAt(img, x - 1, y - 1) - 2 * lumAt(img, x - 1, y) - lumAt(img, x - 1, y + 1) + lumAt(img, x + 1, y - 1) + 2 * lumAt(img, x + 1, y) + lumAt(img, x + 1, y + 1);
    const gy = -lumAt(img, x - 1, y - 1) - 2 * lumAt(img, x, y - 1) - lumAt(img, x + 1, y - 1) + lumAt(img, x - 1, y + 1) + 2 * lumAt(img, x, y + 1) + lumAt(img, x + 1, y + 1);
    const i = (y * img.width + x) * 4, v = 255 - Math.hypot(gx, gy) * k; o.data[i] = o.data[i + 1] = o.data[i + 2] = v;
  }
  return o;
}
export function sepia(img: Img, amount: number): Img {
  const o = cloneImg(img), t = amount / 100;
  for (let i = 0; i < o.data.length; i += 4) { const r = img.data[i], g = img.data[i + 1], b = img.data[i + 2]; const sr = 0.393 * r + 0.769 * g + 0.189 * b, sg = 0.349 * r + 0.686 * g + 0.168 * b, sb = 0.272 * r + 0.534 * g + 0.131 * b; o.data[i] = r + (sr - r) * t; o.data[i + 1] = g + (sg - g) * t; o.data[i + 2] = b + (sb - b) * t; }
  return o;
}
export function solarize(img: Img, threshold: number): Img {
  const o = cloneImg(img), t = (threshold / 100) * 255;
  for (let i = 0; i < o.data.length; i += 4) for (let c = 0; c < 3; c++) if (img.data[i + c] > t) o.data[i + c] = 255 - img.data[i + c];
  return o;
}
export function vignette(img: Img, amount: number): Img {
  const o = cloneImg(img), cx = img.width / 2, cy = img.height / 2, rmax = Math.hypot(cx, cy), k = amount / 100;
  for (let y = 0; y < img.height; y++) for (let x = 0; x < img.width; x++) { const d = Math.hypot(x - cx, y - cy) / rmax, f = 1 - k * Math.max(0, d - 0.35) / 0.65 * 0.9, i = (y * img.width + x) * 4; o.data[i] *= f; o.data[i + 1] *= f; o.data[i + 2] *= f; }
  return o;
}
/** Colour is taken from a displaced position; transparency (alpha) stays where it was. */
function remap(img: Img, map: (x: number, y: number) => [number, number]): Img {
  const o = cloneImg(img), { width: w, height: h } = img;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const [sx, sy] = map(x, y), x0 = Math.floor(sx), y0 = Math.floor(sy), fx = sx - x0, fy = sy - y0, i = (y * w + x) * 4;
    const at = (xx: number, yy: number, c: number) => img.data[(Math.min(h - 1, Math.max(0, yy)) * w + Math.min(w - 1, Math.max(0, xx))) * 4 + c];
    for (let c = 0; c < 3; c++) o.data[i + c] = (at(x0, y0, c) * (1 - fx) + at(x0 + 1, y0, c) * fx) * (1 - fy) + (at(x0, y0 + 1, c) * (1 - fx) + at(x0 + 1, y0 + 1, c) * fx) * fy;
  }
  return o;
}
export function ripple(img: Img, amount: number): Img { const a = (amount / 100) * 12, wl = Math.max(16, Math.min(img.width, img.height) / 12); return remap(img, (x, y) => [x + Math.sin(y / wl * Math.PI * 2) * a, y + Math.sin(x / wl * Math.PI * 2) * a]); }
export function twirl(img: Img, amount: number): Img {
  const cx = img.width / 2, cy = img.height / 2, R = Math.min(cx, cy), ang = (amount / 100) * Math.PI * 2;
  return remap(img, (x, y) => { const dx = x - cx, dy = y - cy, d = Math.hypot(dx, dy); if (d >= R) return [x, y]; const t = ang * (1 - d / R) ** 2, c = Math.cos(t), s = Math.sin(t); return [cx + dx * c - dy * s, cy + dx * s + dy * c]; });
}

export function runFilter(kind: FilterKind, img: Img, amount: number): Img {
  switch (kind) {
    case 'noise': return addNoise(img, amount);
    case 'pixelate': return pixelate(img, amount);
    case 'emboss': return emboss(img, amount);
    case 'edges': return findEdges(img, amount);
    case 'sepia': return sepia(img, amount);
    case 'solarize': return solarize(img, amount);
    case 'vignette': return vignette(img, amount);
    case 'ripple': return ripple(img, amount);
    case 'twirl': return twirl(img, amount);
    case 'blur': return gaussianBlur(img, amount);
    case 'sharpen': return unsharpMask(img, amount, 2);
    case 'denoise': return denoise(img, amount);
    case 'enhance': return autoEnhance(img, amount);
  }
}

/** Blend `filtered` over `original` by a 0..255 mask of the same pixel size (selection-limited filtering). */
export function blendByMask(original: Img, filtered: Img, mask: Uint8Array | Uint8ClampedArray): Img {
  const out = cloneImg(original);
  for (let p = 0, i = 0; p < mask.length; p++, i += 4) {
    const m = mask[p] / 255;
    if (m === 0) continue;
    for (let c = 0; c < 3; c++) out.data[i + c] = original.data[i + c] + m * (filtered.data[i + c] - original.data[i + c]);
  }
  return out;
}

export const FILTER_LABEL: Record<FilterKind, string> = { blur: 'Blur', sharpen: 'Sharpen', denoise: 'Noise reduction', enhance: 'Auto enhance', noise: 'Add noise', pixelate: 'Pixelate', emboss: 'Emboss', edges: 'Find edges', sepia: 'Sepia', solarize: 'Solarize', vignette: 'Vignette', ripple: 'Ripple', twirl: 'Twirl' };
