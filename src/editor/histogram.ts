/** Histogram of an RGBA picture (transparent pixels are ignored). Pure. */
export interface Hist { r: Uint32Array; g: Uint32Array; b: Uint32Array; l: Uint32Array; count: number }
export function histogram(rgba: Uint8ClampedArray | Uint8Array, step = 1): Hist {
  const h: Hist = { r: new Uint32Array(256), g: new Uint32Array(256), b: new Uint32Array(256), l: new Uint32Array(256), count: 0 };
  for (let i = 0; i < rgba.length; i += 4 * step) {
    if (rgba[i + 3] < 8) continue;
    h.r[rgba[i]]++; h.g[rgba[i + 1]]++; h.b[rgba[i + 2]]++; h.l[Math.round(0.299 * rgba[i] + 0.587 * rgba[i + 1] + 0.114 * rgba[i + 2])]++; h.count++;
  }
  return h;
}
/** Mean and median of one channel, for the readout under the graph. */
export function histStats(bins: Uint32Array): { mean: number; median: number; pixels: number } {
  let n = 0, sum = 0; for (let i = 0; i < 256; i++) { n += bins[i]; sum += bins[i] * i; }
  let acc = 0, median = 0; for (let i = 0; i < 256; i++) { acc += bins[i]; if (acc >= n / 2) { median = i; break; } }
  return { mean: n ? sum / n : 0, median, pixels: n };
}
