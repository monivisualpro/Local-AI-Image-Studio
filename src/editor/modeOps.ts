/** Image > Mode conversions that really reduce the colours: Bitmap (1-bit black and white), Duotone, Indexed Color. The document itself stays 8-bit RGB; these change the pixels. Alpha is kept. */
export interface Img { data: Uint8ClampedArray; width: number; height: number }
const luma = (d: Uint8ClampedArray, i: number) => 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
const copy = (im: Img): Img => ({ data: new Uint8ClampedArray(im.data), width: im.width, height: im.height });
export type BitmapMethod = 'threshold' | 'diffusion' | 'pattern';
const BAYER8 = (() => { const m = [[0, 2], [3, 1]]; let b = m; for (let k = 0; k < 2; k++) { const n = b.length, o: number[][] = Array.from({ length: n * 2 }, () => Array(n * 2).fill(0)); for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const v = b[y][x] * 4; o[y][x] = v; o[y][x + n] = v + 2; o[y + n][x] = v + 3; o[y + n][x + n] = v + 1; } b = o; } return b; })();
/** Black and white only. threshold: cut at `threshold`; diffusion: Floyd-Steinberg error spreading; pattern: 8x8 ordered dither. */
export function bitmap(img: Img, method: BitmapMethod, threshold = 128): Img {
  const out = copy(img), { width: W, height: H } = img, d = out.data;
  if (method === 'diffusion') {
    const g = new Float32Array(W * H); for (let p = 0; p < W * H; p++) g[p] = luma(d, p * 4);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const p = y * W + x, old = g[p], nv = old < threshold ? 0 : 255, e = old - nv; g[p] = nv;
      if (x + 1 < W) g[p + 1] += e * 7 / 16; if (y + 1 < H) { if (x > 0) g[p + W - 1] += e * 3 / 16; g[p + W] += e * 5 / 16; if (x + 1 < W) g[p + W + 1] += e / 16; }
    }
    for (let p = 0; p < W * H; p++) d[p * 4] = d[p * 4 + 1] = d[p * 4 + 2] = g[p];
  } else for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = (y * W + x) * 4, cut = method === 'pattern' ? ((BAYER8[y & 7][x & 7] + 0.5) / 64) * 255 + (threshold - 128) : threshold, v = luma(d, i) < cut ? 0 : 255; d[i] = d[i + 1] = d[i + 2] = v;
  }
  return out;
}
const hex = (c: string): [number, number, number] => { const n = parseInt(c.replace('#', '').padEnd(6, '0').slice(0, 6), 16) || 0; return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
/** Duotone: the brightness of each pixel is mapped from `dark` to `light` (through an optional `mid` colour). `curve` (0.2 to 5) bends the mapping; 1 is straight. */
export function duotone(img: Img, dark: string, light: string, mid?: string, curve = 1): Img {
  const out = copy(img), a = hex(dark), b = hex(light), m = mid ? hex(mid) : null, d = out.data;
  for (let i = 0; i < d.length; i += 4) {
    const t = Math.pow(luma(d, i) / 255, 1 / Math.max(0.05, curve)); let c: number[];
    if (m) c = t < 0.5 ? a.map((v, k) => v + (m[k] - v) * t * 2) : m.map((v, k) => v + (b[k] - v) * (t - 0.5) * 2); else c = a.map((v, k) => v + (b[k] - v) * t);
    d[i] = c[0]; d[i + 1] = c[1]; d[i + 2] = c[2];
  }
  return out;
}
/** Median cut: up to `n` representative colours (opaque pixels only), each the average of its box. */
export function medianCut(img: Img, n: number): [number, number, number][] {
  const px: number[] = []; for (let i = 0; i < img.data.length; i += 4) if (img.data[i + 3] > 8) px.push(i);
  if (!px.length) return [];
  const step = Math.max(1, Math.floor(px.length / 60000)), sample = px.filter((_, k) => k % step === 0), d = img.data;
  let boxes: number[][] = [sample];
  while (boxes.length < Math.max(1, Math.min(256, n))) {
    let bi = -1, bs = 0, bc = 0;
    boxes.forEach((b, k) => { if (b.length < 2) return; for (let c = 0; c < 3; c++) { let lo = 255, hi = 0; for (const i of b) { const v = d[i + c]; if (v < lo) lo = v; if (v > hi) hi = v; } const r = (hi - lo) * Math.sqrt(b.length); if (r > bs) { bs = r; bi = k; bc = c; } } });
    if (bi < 0) break;
    const b = boxes[bi].slice().sort((p, q) => d[p + bc] - d[q + bc]), mid = b.length >> 1; boxes.splice(bi, 1, b.slice(0, mid), b.slice(mid));
  }
  return boxes.filter(b => b.length).map(b => { const s = [0, 0, 0]; for (const i of b) for (let c = 0; c < 3; c++) s[c] += d[i + c]; return s.map(v => Math.round(v / b.length)) as [number, number, number]; });
}
/** Indexed Color: every pixel becomes the nearest of `colors` palette entries (optionally with Floyd-Steinberg diffusion). Returns the picture and its palette. */
export function indexed(img: Img, colors: number, dither: boolean, palette?: [number, number, number][]): { img: Img; palette: [number, number, number][] } {
  const pal = palette && palette.length ? palette : medianCut(img, colors), out = copy(img), { width: W, height: H } = img, d = out.data;
  if (!pal.length) return { img: out, palette: pal };
  const near = (r: number, g: number, b: number) => { let bi = 0, bd = Infinity; for (let k = 0; k < pal.length; k++) { const dr = r - pal[k][0], dg = g - pal[k][1], db = b - pal[k][2], s = dr * dr * 0.3 + dg * dg * 0.59 + db * db * 0.11; if (s < bd) { bd = s; bi = k; } } return pal[bi]; };
  if (!dither) { for (let i = 0; i < d.length; i += 4) { const c = near(d[i], d[i + 1], d[i + 2]); d[i] = c[0]; d[i + 1] = c[1]; d[i + 2] = c[2]; } return { img: out, palette: pal }; }
  const buf = new Float32Array(W * H * 3); for (let p = 0; p < W * H; p++) for (let c = 0; c < 3; c++) buf[p * 3 + c] = d[p * 4 + c];
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const p = y * W + x, r = buf[p * 3], g = buf[p * 3 + 1], b = buf[p * 3 + 2], c = near(Math.min(255, Math.max(0, r)), Math.min(255, Math.max(0, g)), Math.min(255, Math.max(0, b))), e = [r - c[0], g - c[1], b - c[2]];
    d[p * 4] = c[0]; d[p * 4 + 1] = c[1]; d[p * 4 + 2] = c[2];
    const spread = (q: number, f: number) => { for (let k = 0; k < 3; k++) buf[q * 3 + k] += e[k] * f; };
    if (x + 1 < W) spread(p + 1, 7 / 16); if (y + 1 < H) { if (x > 0) spread(p + W - 1, 3 / 16); spread(p + W, 5 / 16); if (x + 1 < W) spread(p + W + 1, 1 / 16); }
  }
  return { img: out, palette: pal };
}
