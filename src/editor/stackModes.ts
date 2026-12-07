/**
 * Stack modes: one statistic per pixel and colour channel across a stack of same-size layers.
 * Only layers that are not transparent at a pixel take part there; if none are, the result pixel is transparent.
 * Results are scaled into 0..255 as written next to each mode, (this is this app's own scaling, not the standard).
 */
export type StackMode = 'mean' | 'median' | 'minimum' | 'maximum' | 'range' | 'summation' | 'variance' | 'stddev' | 'skewness' | 'kurtosis' | 'entropy';
export const STACK_MODES: { id: StackMode; label: string; note: string }[] = [
  { id: 'mean', label: 'Mean', note: 'average of the layers' },
  { id: 'median', label: 'Median', note: 'middle value (average of the two middle values for an even count)' },
  { id: 'minimum', label: 'Minimum', note: 'darkest value' },
  { id: 'maximum', label: 'Maximum', note: 'brightest value' },
  { id: 'range', label: 'Range', note: 'maximum minus minimum' },
  { id: 'summation', label: 'Summation', note: 'sum of the values, capped at 255' },
  { id: 'variance', label: 'Variance', note: 'population variance divided by 63.75 (a 0/255 split gives 255)' },
  { id: 'stddev', label: 'Standard Deviation', note: 'population standard deviation × 2 (a 0/255 split gives 255)' },
  { id: 'skewness', label: 'Skewness', note: '128 + 40 × skewness; 128 means symmetric' },
  { id: 'kurtosis', label: 'Kurtosis', note: '40 × kurtosis (a normal spread is about 120); 0 when all values are equal' },
  { id: 'entropy', label: 'Entropy', note: 'how varied the values are: 0 all equal, 255 all different' },
];
const clamp = (v: number) => (v < 0 ? 0 : v > 255 ? 255 : Math.round(v));

export function statOf(values: number[], mode: StackMode): number {
  const n = values.length; if (!n) return 0;
  if (mode === 'minimum') return Math.min(...values);
  if (mode === 'maximum') return Math.max(...values);
  if (mode === 'range') return Math.max(...values) - Math.min(...values);
  if (mode === 'summation') return clamp(values.reduce((a, b) => a + b, 0));
  const mean = values.reduce((a, b) => a + b, 0) / n;
  if (mode === 'mean') return clamp(mean);
  if (mode === 'median') { const s = [...values].sort((a, b) => a - b); return clamp(n % 2 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2); }
  let m2 = 0, m3 = 0, m4 = 0; for (const v of values) { const d = v - mean; m2 += d * d; m3 += d * d * d; m4 += d * d * d * d; } m2 /= n; m3 /= n; m4 /= n;
  if (mode === 'variance') return clamp(m2 / 63.75);
  if (mode === 'stddev') return clamp(Math.sqrt(m2) * 2);
  if (mode === 'skewness') return m2 < 1e-9 ? 128 : clamp(128 + 40 * (m3 / Math.pow(m2, 1.5)));
  if (mode === 'kurtosis') return m2 < 1e-9 ? 0 : clamp(40 * (m4 / (m2 * m2)));
  // entropy of the distinct values
  if (n < 2) return 0; const counts = new Map<number, number>(); for (const v of values) counts.set(v, (counts.get(v) ?? 0) + 1);
  let h = 0; for (const c of counts.values()) { const p = c / n; h -= p * Math.log2(p); } return clamp((h / Math.log2(n)) * 255);
}
/** layers: RGBA buffers of one size. Returns the combined RGBA buffer. */
export function stackLayers(layers: Uint8ClampedArray[], mode: StackMode): Uint8ClampedArray {
  if (!layers.length) throw new Error('no layers');
  const len = layers[0].length; for (const l of layers) if (l.length !== len) throw new Error('layers differ in size');
  const out = new Uint8ClampedArray(len), vals: number[][] = [[], [], []];
  for (let i = 0; i < len; i += 4) {
    vals[0].length = vals[1].length = vals[2].length = 0; let aMax = 0;
    for (const l of layers) { if (l[i + 3] === 0) continue; vals[0].push(l[i]); vals[1].push(l[i + 1]); vals[2].push(l[i + 2]); if (l[i + 3] > aMax) aMax = l[i + 3]; }
    if (!vals[0].length) continue;
    for (let c = 0; c < 3; c++) out[i + c] = statOf(vals[c], mode);
    out[i + 3] = aMax;
  }
  return out;
}
