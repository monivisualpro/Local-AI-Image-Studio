/** Auto Tone, Auto Contrast, Auto Color and Equalize on RGBA bytes (transparent pixels are ignored when measuring). */
type Px = Uint8ClampedArray;
const hist = (d: Px, ch: number) => { const h = new Uint32Array(256); let n = 0; for (let i = 0; i < d.length; i += 4) if (d[i + 3] > 0) { h[d[i + ch]]++; n++; } return { h, n }; };
/** Value where the cumulative histogram first reaches `frac` of the pixels. */
const quantile = (h: Uint32Array, n: number, frac: number) => { const t = n * frac; let c = 0; for (let v = 0; v < 256; v++) { c += h[v]; if (c > t) return v; } return 255; };
const stretchLut = (lo: number, hi: number) => { const l = new Uint8ClampedArray(256); const r = Math.max(1, hi - lo); for (let v = 0; v < 256; v++) l[v] = ((v - lo) * 255) / r; return l; };

/** Clips 0.1% at each end of each channel separately (Auto Tone). */
export function autoTone(d: Px, clip = 0.001): void {
  const luts = [0, 1, 2].map(ch => { const { h, n } = hist(d, ch); return n ? stretchLut(quantile(h, n, clip), 255 - quantile(h.slice().reverse() as unknown as Uint32Array, n, clip)) : stretchLut(0, 255); });
  for (let i = 0; i < d.length; i += 4) for (let c = 0; c < 3; c++) d[i + c] = luts[c][d[i + c]];
}
/** Same stretch for all three channels, so colours do not shift (Auto Contrast). */
export function autoContrast(d: Px, clip = 0.001): void {
  const { h, n } = hist(d, 1); void h; if (!n) return;
  const hs = new Uint32Array(256); for (let i = 0; i < d.length; i += 4) if (d[i + 3] > 0) hs[Math.round(0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2])]++;
  const lo = quantile(hs, n, clip), rev = hs.slice().reverse(), hi = 255 - quantile(rev, n, clip), lut = stretchLut(lo, hi);
  for (let i = 0; i < d.length; i += 4) for (let c = 0; c < 3; c++) d[i + c] = lut[d[i + c]];
}
/** Per-channel stretch, then pulls the average colour of the mid-tones towards neutral grey (Auto Color). */
export function autoColor(d: Px): void {
  autoTone(d);
  let r = 0, g = 0, b = 0, n = 0;
  for (let i = 0; i < d.length; i += 4) { if (d[i + 3] === 0) continue; const l = (d[i] + d[i + 1] + d[i + 2]) / 3; if (l > 40 && l < 215) { r += d[i]; g += d[i + 1]; b += d[i + 2]; n++; } }
  if (!n) return; const m = (r + g + b) / (3 * n), k = [m / (r / n || 1), m / (g / n || 1), m / (b / n || 1)].map(v => Math.max(0.7, Math.min(1.4, v)));
  for (let i = 0; i < d.length; i += 4) for (let c = 0; c < 3; c++) d[i + c] = Math.min(255, d[i + c] * k[c]);
}
/** Histogram equalisation of brightness, keeping hue and saturation ratios (Equalize). */
export function equalize(d: Px): void {
  const hs = new Uint32Array(256); let n = 0;
  for (let i = 0; i < d.length; i += 4) if (d[i + 3] > 0) { hs[Math.round(0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2])]++; n++; }
  if (!n) return; const cdf = new Float64Array(256); let c = 0; for (let v = 0; v < 256; v++) { c += hs[v]; cdf[v] = c / n; }
  for (let i = 0; i < d.length; i += 4) {
    const l = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2], t = cdf[Math.round(l)] * 255;
    if (l < 1) { d[i] = d[i + 1] = d[i + 2] = t; continue; }
    const k = t / l; for (let q = 0; q < 3; q++) d[i + q] = Math.min(255, d[i + q] * k);
  }
}
