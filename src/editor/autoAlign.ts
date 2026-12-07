/** Auto-Align (translation only) and Auto-Blend (focus stacking). Pure, Node-testable. Plain RGBA in, no DOM. */
export interface Img { data: Uint8ClampedArray; width: number; height: number }
const gray = (im: Img) => { const g = new Float32Array(im.width * im.height); for (let p = 0; p < g.length; p++) g[p] = 0.299 * im.data[p * 4] + 0.587 * im.data[p * 4 + 1] + 0.114 * im.data[p * 4 + 2]; return g; };
const half = (g: Float32Array, w: number, h: number) => { const nw = Math.max(1, w >> 1), nh = Math.max(1, h >> 1), o = new Float32Array(nw * nh); for (let y = 0; y < nh; y++) for (let x = 0; x < nw; x++) { const i = (y * 2) * w + x * 2; o[y * nw + x] = (g[i] + g[Math.min(i + 1, g.length - 1)] + g[Math.min(i + w, g.length - 1)] + g[Math.min(i + w + 1, g.length - 1)]) / 4; } return { g: o, w: nw, h: nh }; };
/** Mean squared difference over the overlap when `b` is moved by (dx, dy) relative to `a`; Infinity when the overlap is tiny. */
function cost(a: Float32Array, b: Float32Array, w: number, h: number, dx: number, dy: number): number {
  const x0 = Math.max(0, dx), x1 = Math.min(w, w + dx), y0 = Math.max(0, dy), y1 = Math.min(h, h + dy); if ((x1 - x0) * (y1 - y0) < w * h * 0.25) return Infinity;
  let s = 0, n = 0; for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) { const d = a[y * w + x] - b[(y - dy) * w + (x - dx)]; s += d * d; n++; }
  return s / n;
}
/** How far `img` must move (dx, dy) to line up with `ref`. Coarse-to-fine search over a pyramid, up to ±maxShift pixels. Pictures must have the same size. */
export function estimateShift(ref: Img, img: Img, maxShift = 40): { dx: number; dy: number; score: number } {
  if (ref.width !== img.width || ref.height !== img.height) throw new Error('pictures differ in size');
  let levels = 0; { let m = Math.min(ref.width, ref.height); while (m > 48 && levels < 4) { m >>= 1; levels++; } }
  const A = [{ g: gray(ref), w: ref.width, h: ref.height }], B = [{ g: gray(img), w: img.width, h: img.height }];
  for (let l = 0; l < levels; l++) { A.push(half(A[l].g, A[l].w, A[l].h)); B.push(half(B[l].g, B[l].w, B[l].h)); }
  let dx = 0, dy = 0, best = Infinity;
  for (let l = levels; l >= 0; l--) {
    const range = l === levels ? Math.max(2, Math.ceil(maxShift / 2 ** l)) : 2; dx *= 2; dy *= 2; if (l === levels) { dx = 0; dy = 0; }
    let bx = dx, by = dy; best = Infinity;
    for (let sy = -range; sy <= range; sy++) for (let sx = -range; sx <= range; sx++) { const c = cost(A[l].g, B[l].g, A[l].w, A[l].h, dx + sx, dy + sy); if (c < best) { best = c; bx = dx + sx; by = dy + sy; } }
    dx = bx; dy = by;
  }
  return { dx, dy, score: best };
}
/** Focus stacking masks: for each pixel, the layer with the most local detail (Laplacian energy, smoothed over `radius`) gets 255, the others 0. Ties go to the earlier layer. */
export function focusMasks(layers: Img[], radius = 3): Uint8ClampedArray[] {
  if (!layers.length) return [];
  const { width: w, height: h } = layers[0], energy = layers.map(im => {
    const g = gray(im), e = new Float32Array(w * h);
    for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) { const i = y * w + x, l = 4 * g[i] - g[i - 1] - g[i + 1] - g[i - w] - g[i + w]; e[i] = l * l; }
    const tmp = new Float32Array(w * h), out = new Float32Array(w * h), r = Math.max(1, Math.round(radius));   // box blur, two passes
    for (let y = 0; y < h; y++) { let s = 0; for (let x = -r; x <= r; x++) s += e[y * w + Math.min(w - 1, Math.max(0, x))]; for (let x = 0; x < w; x++) { tmp[y * w + x] = s; s += e[y * w + Math.min(w - 1, x + r + 1)] - e[y * w + Math.max(0, x - r)]; } }
    for (let x = 0; x < w; x++) { let s = 0; for (let y = -r; y <= r; y++) s += tmp[Math.min(h - 1, Math.max(0, y)) * w + x]; for (let y = 0; y < h; y++) { out[y * w + x] = s; s += tmp[Math.min(h - 1, y + r + 1) * w + x] - tmp[Math.max(0, y - r) * w + x]; } }
    return out;
  }), masks = layers.map(() => new Uint8ClampedArray(w * h));
  for (let p = 0; p < w * h; p++) { let bi = 0; for (let k = 1; k < layers.length; k++) if (energy[k][p] > energy[bi][p]) bi = k; masks[bi][p] = 255; }
  return masks;
}
