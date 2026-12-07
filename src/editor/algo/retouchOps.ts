/**
 * Pixel-editor glue for the algorithms ported from the upstream project (see NOTICES.md) (https://github.com/storytold/photocraft,
 * Copyright ArtCraft Team and the upstream project contributors, MIT OR Apache-2.0; see NOTICES.md).
 *
 * the upstream project's retouch tools work on a whole stroke or outline at once, not dab by dab:
 *   - Healing brush / Patch / Clone-heal: Poisson seamless clone of the source pixels into the painted region.
 *   - Spot healing: content-aware (PatchMatch/EM), create-texture (min-cut block quilting) or proximity-match.
 * These helpers take 8-bit RGBA layer pixels plus a coverage map (0..255) and return the changed rectangle.
 */
import { seamlessClone, membraneFill } from './poisson.ts';
import { complete, synthesize, bestOffset } from './inpaint.ts';

export interface Img { data: Uint8ClampedArray; width: number; height: number }
export interface Rect { x: number; y: number; w: number; h: number }
export type SpotMode = 'content' | 'texture' | 'proximity';

function bounds(cov: ArrayLike<number>, w: number, h: number, min: number): Rect | null {
  let x0 = w, y0 = h, x1 = -1, y1 = -1;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (cov[y * w + x] >= min) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  return x1 < 0 ? null : { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 };
}
const pad = (r: Rect, m: number, w: number, h: number): Rect => { const x0 = Math.max(0, r.x - m), y0 = Math.max(0, r.y - m), x1 = Math.min(w, r.x + r.w + m), y1 = Math.min(h, r.y + r.h + m); return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 }; };
const crop = (img: Img, r: Rect): Float32Array => { const o = new Float32Array(r.w * r.h * 4); for (let y = 0; y < r.h; y++) for (let x = 0; x < r.w; x++) { const s = ((y + r.y) * img.width + x + r.x) * 4, d = (y * r.w + x) * 4; for (let c = 0; c < 4; c++) o[d + c] = img.data[s + c]; } return o; };

/** Writes `result` (RGBA floats over rect r) into img, weighted by coverage × strength. */
function blendBack(img: Img, r: Rect, result: Float32Array, cov: ArrayLike<number>, strength: number): void {
  for (let y = 0; y < r.h; y++) for (let x = 0; x < r.w; x++) {
    const f = (cov[(y + r.y) * img.width + x + r.x] / 255) * strength; if (f <= 0) continue;
    const d = ((y + r.y) * img.width + x + r.x) * 4, s = (y * r.w + x) * 4;
    for (let c = 0; c < 4; c++) { const v = img.data[d + c] * (1 - f) + Math.min(255, Math.max(0, result[s + c])) * f; img.data[d + c] = v; }
  }
}

/**
 * Healing brush / Patch: copies the pixels found at (+ox,+oy) into the covered region and solves the Poisson membrane so
 * the texture of the source takes on the colour and tone of the surroundings.
 * `source` may be a snapshot of the layer taken before the stroke so repeated passes do not feed on their own output.
 */
export function healFromSource(img: Img, coverage: ArrayLike<number>, source: Img, ox: number, oy: number, strength = 1): Rect | null {
  const sample: Sampler = (gx, gy) => {
    const sx = Math.round(gx + ox), sy = Math.round(gy + oy);
    if (sx < 0 || sy < 0 || sx >= source.width || sy >= source.height) return null;
    const s = (sy * source.width + sx) * 4; return [source.data[s], source.data[s + 1], source.data[s + 2], source.data[s + 3]];
  };
  return healFromSampler(img, coverage, sample, strength);
}

/** A source of pixels in layer coordinates (e.g. a Clone Source mapping with scale, rotation and flips); null outside the picture. */
export type Sampler = (x: number, y: number) => [number, number, number, number] | null;

/** [healFromSource] reading its source through any sampler: the destination pixel (gx, gy) is given the sampler's value at (gx, gy). */
export function healFromSampler(img: Img, coverage: ArrayLike<number>, sample: Sampler, strength = 1): Rect | null {
  const W = img.width, H = img.height, bb = bounds(coverage, W, H, 1); if (!bb) return null;
  const r = pad(bb, 3, W, H), n = r.w * r.h, dst = crop(img, r), src = new Float32Array(n * 4), mask = new Uint8Array(n);
  let any = false;
  for (let y = 0; y < r.h; y++) for (let x = 0; x < r.w; x++) {
    const i = y * r.w + x, gx = x + r.x, gy = y + r.y, v = sample(gx, gy), inCov = coverage[gy * W + gx] > 0 && gx > 0 && gy > 0 && gx < W - 1 && gy < H - 1;
    // Pixels around the region carry the boundary mismatch (destination − source); where the source is missing there is no mismatch.
    if (v) for (let c = 0; c < 4; c++) src[i * 4 + c] = v[c]; else for (let c = 0; c < 4; c++) src[i * 4 + c] = dst[i * 4 + c];
    if (inCov && v) { mask[i] = 1; any = true; }
  }
  if (!any) return null;
  const out = new Float32Array(n * 4);
  const rgb = (a: Float32Array) => { const o = new Float32Array(n * 3); for (let i = 0; i < n; i++) for (let c = 0; c < 3; c++) o[i * 3 + c] = a[i * 4 + c]; return o; };
  const cl = seamlessClone(r.w, r.h, 3, rgb(src), rgb(dst), mask);
  for (let i = 0; i < n; i++) { for (let c = 0; c < 3; c++) out[i * 4 + c] = mask[i] ? cl[i * 3 + c] : dst[i * 4 + c]; out[i * 4 + 3] = mask[i] ? src[i * 4 + 3] : dst[i * 4 + 3]; }
  blendBack(img, r, out, coverage, strength);
  return r;
}

/** Spot healing: fills the covered region from its surroundings. */
export function spotHeal(img: Img, coverage: ArrayLike<number>, mode: SpotMode = 'content', seed = 1): Rect | null {
  const W = img.width, H = img.height, bb = bounds(coverage, W, H, 128); if (!bb) return null;
  const r = pad(bb, Math.max(24, Math.ceil(Math.max(bb.w, bb.h) * 0.75)), W, H), n = r.w * r.h, px = crop(img, r), hole = new Uint8Array(n);
  for (let y = 0; y < r.h; y++) for (let x = 0; x < r.w; x++) if (coverage[(y + r.y) * W + x + r.x] >= 128) hole[y * r.w + x] = 1;
  // grow one pixel so anti-aliased edge pixels of the flaw are replaced too
  const g = hole.slice(); for (let y = 0; y < r.h; y++) for (let x = 0; x < r.w; x++) if (hole[y * r.w + x]) for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const xx = x + dx, yy = y + dy; if (xx >= 0 && yy >= 0 && xx < r.w && yy < r.h) g[yy * r.w + xx] = 1; }
  let res: Float32Array | null = null;
  if (mode === 'texture') res = synthesize(r.w, r.h, 4, px, g, Math.max(8, Math.round(Math.min(bb.w, bb.h) / 2)), seed);
  else if (mode === 'proximity') {
    const off = bestOffset(r.w, r.h, 4, px, g, 6, Math.max(24, Math.max(bb.w, bb.h) * 2));
    if (off) res = seamlessCloneOffset(px, g, r, off); else res = complete(r.w, r.h, 4, px, g);
  } else res = complete(r.w, r.h, 4, px, g);
  if (!res) res = membraneFill(r.w, r.h, 4, px, g);
  const full = new Uint8ClampedArray(W * H); for (let y = 0; y < r.h; y++) for (let x = 0; x < r.w; x++) if (g[y * r.w + x]) full[(y + r.y) * W + x + r.x] = 255;
  blendBack(img, r, res, full, 1);
  return r;
}

function seamlessCloneOffset(px: Float32Array, hole: Uint8Array, r: Rect, off: [number, number]): Float32Array {
  const n = r.w * r.h, src = new Float32Array(n * 4);
  for (let y = 0; y < r.h; y++) for (let x = 0; x < r.w; x++) { const sx = x + off[0], sy = y + off[1]; if (sx < 0 || sy < 0 || sx >= r.w || sy >= r.h) continue; for (let c = 0; c < 4; c++) src[(y * r.w + x) * 4 + c] = px[(sy * r.w + sx) * 4 + c]; }
  const out = px.slice(), rgb = (a: Float32Array) => { const o = new Float32Array(n * 3); for (let i = 0; i < n; i++) for (let c = 0; c < 3; c++) o[i * 3 + c] = a[i * 4 + c]; return o; };
  const cl = seamlessClone(r.w, r.h, 3, rgb(src), rgb(px), hole);
  for (let i = 0; i < n; i++) if (hole[i]) { for (let c = 0; c < 3; c++) out[i * 4 + c] = cl[i * 3 + c]; out[i * 4 + 3] = src[i * 4 + 3]; }
  return out;
}
