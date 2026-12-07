/** Picture clean-up before text recognition. Tesseract expects dark, clean text on a plain light page; AI pictures often have noise, texture or a dark photo behind the letters.
 *  All functions work on plain RGBA pixel buffers (same layout as canvas ImageData) so they run in the window and in tests. */
export interface Pixels { data: Uint8ClampedArray; width: number; height: number }

const mk = (w: number, h: number): Pixels => ({ data: new Uint8ClampedArray(w * h * 4), width: w, height: h });

export function toGray(p: Pixels): Uint8ClampedArray {
  const n = p.width * p.height, g = new Uint8ClampedArray(n);
  for (let i = 0; i < n; i++) g[i] = Math.round(0.299 * p.data[i * 4] + 0.587 * p.data[i * 4 + 1] + 0.114 * p.data[i * 4 + 2]);
  return g;
}
export function fromGray(g: Uint8ClampedArray, w: number, h: number): Pixels {
  const o = mk(w, h);
  for (let i = 0; i < g.length; i++) { o.data[i * 4] = o.data[i * 4 + 1] = o.data[i * 4 + 2] = g[i]; o.data[i * 4 + 3] = 255; }
  return o;
}
/** 3x3 median: removes salt-and-pepper / grain noise while keeping letter edges. */
export function median3(g: Uint8ClampedArray, w: number, h: number): Uint8ClampedArray {
  const o = new Uint8ClampedArray(g.length), v = new Array<number>(9);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let k = 0;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) v[k++] = g[Math.min(h - 1, Math.max(0, y + dy)) * w + Math.min(w - 1, Math.max(0, x + dx))];
    v.sort((a, b) => a - b); o[y * w + x] = v[4];
  }
  return o;
}
/** Stretch so the 2nd..98th percentile fill 0..255. */
export function autoLevels(g: Uint8ClampedArray): Uint8ClampedArray {
  const hist = new Array<number>(256).fill(0); for (const v of g) hist[v]++;
  const lo = pct(hist, g.length, 0.02), hi = pct(hist, g.length, 0.98), span = Math.max(1, hi - lo);
  return g.map(v => Math.max(0, Math.min(255, Math.round((v - lo) * 255 / span))));
}
function pct(hist: number[], n: number, q: number): number { let a = 0; for (let i = 0; i < 256; i++) { a += hist[i]; if (a >= n * q) return i; } return 255; }
export function otsu(g: Uint8ClampedArray): number {
  const hist = new Array<number>(256).fill(0); for (const v of g) hist[v]++;
  const total = g.length; let sum = 0; for (let i = 0; i < 256; i++) sum += i * hist[i];
  let wB = 0, sB = 0, best = 0, thr = 128;
  for (let t = 0; t < 256; t++) { wB += hist[t]; if (!wB) continue; const wF = total - wB; if (!wF) break; sB += t * hist[t]; const mB = sB / wB, mF = (sum - sB) / wF, between = wB * wF * (mB - mF) ** 2; if (between > best) { best = between; thr = t; } }
  return thr;
}
/** Black text on white: flips the picture when the letters are lighter than their surroundings (most of the picture is dark). */
export function darkTextOnLight(g: Uint8ClampedArray): Uint8ClampedArray {
  let s = 0; for (const v of g) s += v;
  return s / g.length < 110 ? g.map(v => 255 - v) : g;
}
export function binarize(g: Uint8ClampedArray, thr: number): Uint8ClampedArray { return g.map(v => (v > thr ? 255 : 0)); }
/** Local threshold (mean of a window minus a margin) using an integral image: copes with uneven or textured backgrounds where one global cut-off fails. */
export function adaptiveThreshold(g: Uint8ClampedArray, w: number, h: number, win = 31, margin = 12): Uint8ClampedArray {
  const W = w + 1, I = new Float64Array(W * (h + 1));
  for (let y = 0; y < h; y++) { let row = 0; for (let x = 0; x < w; x++) { row += g[y * w + x]; I[(y + 1) * W + x + 1] = I[y * W + x + 1] + row; } }
  const r = win >> 1, o = new Uint8ClampedArray(g.length);
  for (let y = 0; y < h; y++) { const y0 = Math.max(0, y - r), y1 = Math.min(h, y + r + 1);
    for (let x = 0; x < w; x++) { const x0 = Math.max(0, x - r), x1 = Math.min(w, x + r + 1), area = (x1 - x0) * (y1 - y0);
      const mean = (I[y1 * W + x1] - I[y0 * W + x1] - I[y1 * W + x0] + I[y0 * W + x0]) / area; o[y * w + x] = g[y * w + x] > mean - margin ? 255 : 0; } }
  return o;
}
/** Bilinear enlarge (text smaller than ~20 px tall is read poorly). */
export function scaleUp(p: Pixels, f: number): Pixels {
  const w = Math.round(p.width * f), h = Math.round(p.height * f), o = mk(w, h);
  for (let y = 0; y < h; y++) { const sy = Math.min(p.height - 1, y / f), y0 = Math.floor(sy), y1 = Math.min(p.height - 1, y0 + 1), fy = sy - y0;
    for (let x = 0; x < w; x++) { const sx = Math.min(p.width - 1, x / f), x0 = Math.floor(sx), x1 = Math.min(p.width - 1, x0 + 1), fx = sx - x0;
      for (let c = 0; c < 4; c++) { const a = p.data[(y0 * p.width + x0) * 4 + c], b = p.data[(y0 * p.width + x1) * 4 + c], d = p.data[(y1 * p.width + x0) * 4 + c], e = p.data[(y1 * p.width + x1) * 4 + c];
        o.data[(y * w + x) * 4 + c] = (a * (1 - fx) + b * fx) * (1 - fy) + (d * (1 - fx) + e * fx) * fy; } } }
  return o;
}

export type PrepName = 'clean' | 'binary' | 'local' | 'flipped' | 'flipped-local';
/** Extra versions of the picture to try when the plain one did not read cleanly. Cheapest first. */
export function prepVariants(p: Pixels): { name: PrepName; pixels: Pixels }[] {
  const { width: w, height: h } = p;
  const g0 = median3(toGray(p), w, h), g1 = autoLevels(darkTextOnLight(g0));
  return [
    { name: 'clean', pixels: fromGray(g1, w, h) },
    { name: 'binary', pixels: fromGray(binarize(g1, otsu(g1)), w, h) },
    { name: 'local', pixels: fromGray(adaptiveThreshold(g1, w, h), w, h) },
    // light letters on a mid-tone background are not caught by the brightness rule above, so also try the opposite polarity
    { name: 'flipped', pixels: fromGray(g1.map(v => 255 - v), w, h) },
    { name: 'flipped-local', pixels: fromGray(adaptiveThreshold(g1.map(v => 255 - v), w, h), w, h) },
  ];
}

export const PREP_LABEL: Record<PrepName | 'original', string> = { original: 'the picture as it is', clean: 'noise removed and contrast stretched', binary: 'noise removed, black and white', local: 'noise removed, uneven background levelled', flipped: 'light letters turned dark', 'flipped-local': 'light letters turned dark, background levelled' };
/** Is result `a` a better reading than `b`? Fewer unmatched words wins; ties go to the higher confidence. */
export function betterReading(a: { problems: number; confidence: number }, b: { problems: number; confidence: number } | null): boolean {
  return !b || a.problems < b.problems || (a.problems === b.problems && a.confidence > b.confidence);
}
