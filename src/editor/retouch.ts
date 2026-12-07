/**
 * Pixel-level retouching maths: Dodge / Burn / Sponge, Smudge, Colour Replacement, History Brush, Background Eraser,
 * Healing (texture from a source area, colour matched to the target), Spot Healing / Content fill (fill from surrounding pixels),
 * Red Eye, Magic Eraser. Pure functions on RGBA buffers (no DOM), so they are unit-tested in Node.
 *
 * Honest naming: "Spot Healing" and "Fill from surroundings" extend the colours around the area inwards and smooth them.
 * They are classic image processing, not AI, and they work best on small blemishes. The AI Brush is the AI removal tool.
 */
import { hslToRgb, rgbToHsl } from './adjust.ts';
import { spotHeal } from './algo/retouchOps.ts';

export interface Img { data: Uint8ClampedArray; width: number; height: number }
/** Optional per-pixel weight 0..1 (e.g. the active selection in layer space). */
export type Weight = (x: number, y: number) => number;

export const falloff = (d: number, r: number, hardness: number): number => {
  if (d >= r) return 0;
  const inner = r * Math.min(0.99, Math.max(0, hardness));
  return d <= inner ? 1 : 1 - (d - inner) / (r - inner || 1);
};
const clamp8 = (v: number) => (v < 0 ? 0 : v > 255 ? 255 : v);
const lum = (r: number, g: number, b: number) => 0.299 * r + 0.587 * g + 0.114 * b;

/** Walks the pixels of a round dab, calling fn(index, x, y, f) with f = brush falloff x selection weight. */
function eachDab(img: Img, cx: number, cy: number, r: number, hardness: number, w: Weight | undefined, fn: (i: number, x: number, y: number, f: number) => void) {
  const x0 = Math.max(0, Math.floor(cx - r)), x1 = Math.min(img.width - 1, Math.ceil(cx + r)), y0 = Math.max(0, Math.floor(cy - r)), y1 = Math.min(img.height - 1, Math.ceil(cy + r));
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
    let f = falloff(Math.hypot(x + 0.5 - cx, y + 0.5 - cy), r, hardness); if (f <= 0) continue;
    if (w) { const s = w(x, y); if (s <= 0) continue; f *= s; }
    fn((y * img.width + x) * 4, x, y, f);
  }
}
/** Bounding box of a dab (for partial canvas updates). */
export const dabRect = (img: Img, cx: number, cy: number, r: number) => {
  const x0 = Math.max(0, Math.floor(cx - r) - 1), y0 = Math.max(0, Math.floor(cy - r) - 1), x1 = Math.min(img.width, Math.ceil(cx + r) + 1), y1 = Math.min(img.height, Math.ceil(cy + r) + 1);
  return { x: x0, y: y0, w: Math.max(0, x1 - x0), h: Math.max(0, y1 - y0) };
};

/* ------------------------------------------------------- dodge / burn / sponge */
export type ToneRange = 'shadows' | 'midtones' | 'highlights';
/** How much a pixel of luminance l (0..255) belongs to the chosen tonal range. */
export function rangeWeight(l: number, range: ToneRange): number {
  const t = l / 255;
  if (range === 'shadows') return Math.max(0, Math.min(1, 1.6 - t * 2.4));
  if (range === 'highlights') return Math.max(0, Math.min(1, t * 2.4 - 0.8));
  return Math.max(0, 1 - Math.abs(t - 0.5) * 2.4);
}
export function dodgeBurn(img: Img, cx: number, cy: number, r: number, hardness: number, exposure: number, mode: 'dodge' | 'burn', range: ToneRange, w?: Weight) {
  const d = img.data;
  eachDab(img, cx, cy, r, hardness, w, (i, _x, _y, f) => {
    const a = d[i + 3]; if (!a) return;
    const k = exposure * f * rangeWeight(lum(d[i], d[i + 1], d[i + 2]), range);
    for (let c = 0; c < 3; c++) d[i + c] = clamp8(mode === 'dodge' ? d[i + c] + (255 - d[i + c]) * k : d[i + c] * (1 - k));
  });
}
export function sponge(img: Img, cx: number, cy: number, r: number, hardness: number, flow: number, mode: 'saturate' | 'desaturate', w?: Weight) {
  const d = img.data;
  eachDab(img, cx, cy, r, hardness, w, (i, _x, _y, f) => {
    if (!d[i + 3]) return;
    const l = lum(d[i], d[i + 1], d[i + 2]), k = 1 + (mode === 'saturate' ? 1 : -1) * flow * f * 0.6;
    for (let c = 0; c < 3; c++) d[i + c] = clamp8(l + (d[i + c] - l) * k);
  });
}

/* ------------------------------------------------------------------ smudge */
export interface Carry { size: number; buf: Float32Array }   // colours picked up, relative to the brush centre
export function startCarry(img: Img, cx: number, cy: number, r: number): Carry {
  const size = Math.ceil(r) * 2 + 1, buf = new Float32Array(size * size * 4), half = Math.ceil(r);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const px = Math.min(img.width - 1, Math.max(0, Math.round(cx) - half + x)), py = Math.min(img.height - 1, Math.max(0, Math.round(cy) - half + y)), i = (py * img.width + px) * 4, j = (y * size + x) * 4;
    for (let c = 0; c < 4; c++) buf[j + c] = img.data[i + c];
  }
  return { size, buf };
}
/** One smudge dab: pulls the carried colours into the picture, then picks up what is there. */
export function smudgeDab(img: Img, cx: number, cy: number, r: number, hardness: number, strength: number, carry: Carry, w?: Weight) {
  const d = img.data, half = Math.ceil(r), rx = Math.round(cx), ry = Math.round(cy);
  if (carry.size !== half * 2 + 1) return;
  const before = new Float32Array(carry.buf.length);
  for (let y = 0; y < carry.size; y++) for (let x = 0; x < carry.size; x++) {
    const px = rx - half + x, py = ry - half + y, j = (y * carry.size + x) * 4;
    if (px < 0 || py < 0 || px >= img.width || py >= img.height) { for (let c = 0; c < 4; c++) before[j + c] = carry.buf[j + c]; continue; }
    const i = (py * img.width + px) * 4; for (let c = 0; c < 4; c++) before[j + c] = d[i + c];
  }
  eachDab(img, cx, cy, r, hardness, w, (i, x, y, f) => {
    const lx = x - (rx - half), ly = y - (ry - half); if (lx < 0 || ly < 0 || lx >= carry.size || ly >= carry.size) return;
    const j = (ly * carry.size + lx) * 4, k = Math.min(1, strength * f);
    for (let c = 0; c < 4; c++) d[i + c] = d[i + c] * (1 - k) + carry.buf[j + c] * k;
  });
  const pick = 1 - Math.min(0.95, strength);   // higher strength drags colour further
  for (let j = 0; j < carry.buf.length; j++) carry.buf[j] = carry.buf[j] * (1 - pick) + before[j] * pick;
}

/* ---------------------------------------------------- colour replacement */
export const colorDistance = (a: [number, number, number], r: number, g: number, b: number) => Math.hypot(a[0] - r, a[1] - g, a[2] - b) / 441.67;
/** Paints `target` over pixels close to `sample` while keeping each pixel's own lightness (the "Color" blend). */
export function colorReplaceDab(img: Img, cx: number, cy: number, r: number, hardness: number, sample: [number, number, number], tolerance: number, target: [number, number, number], strength = 1, w?: Weight) {
  const d = img.data, [th, ts] = rgbToHsl(target[0], target[1], target[2]);
  eachDab(img, cx, cy, r, hardness, w, (i, _x, _y, f) => {
    if (!d[i + 3]) return;
    const dist = colorDistance(sample, d[i], d[i + 1], d[i + 2]); if (dist > tolerance) return;
    const edge = 1 - dist / Math.max(1e-6, tolerance) * 0.5, [, , l] = rgbToHsl(d[i], d[i + 1], d[i + 2]), [nr, ng, nb] = hslToRgb(th, ts, l), k = Math.min(1, f * edge * strength);
    d[i] = d[i] * (1 - k) + nr * k; d[i + 1] = d[i + 1] * (1 - k) + ng * k; d[i + 2] = d[i + 2] * (1 - k) + nb * k;
  });
}

/* ------------------------------------------------------------ history brush */
/** Paints back pixels from an earlier state (same size as img). */
export function restoreDab(img: Img, src: Img, cx: number, cy: number, r: number, hardness: number, flow: number, w?: Weight) {
  if (src.width !== img.width || src.height !== img.height) return;
  const d = img.data, s = src.data;
  eachDab(img, cx, cy, r, hardness, w, (i, _x, _y, f) => { const k = Math.min(1, f * flow); for (let c = 0; c < 4; c++) d[i + c] = d[i + c] * (1 - k) + s[i + c] * k; });
}

/* --------------------------------------------------------- erasing helpers */
/** Background Eraser dab: removes pixels close to the sampled colour (soft near the tolerance edge); other colours inside the brush stay. */
export function eraseBackgroundDab(img: Img, cx: number, cy: number, r: number, hardness: number, sample: [number, number, number], tolerance: number, w?: Weight) {
  const d = img.data;
  eachDab(img, cx, cy, r, hardness, w, (i, _x, _y, f) => {
    if (!d[i + 3]) return;
    const dist = colorDistance(sample, d[i], d[i + 1], d[i + 2]); if (dist > tolerance) return;
    const keep = Math.max(0, (dist / Math.max(1e-6, tolerance)) - 0.6) / 0.4;   // 0 deep inside the tolerance, rising to 1 at its edge
    d[i + 3] = Math.round(d[i + 3] * (1 - f * (1 - Math.min(1, keep))));
  });
}
/** Magic Eraser: clears the pixels of `mask` (255 = erase). */
export function eraseMask(img: Img, mask: Uint8ClampedArray, feather = 0) {
  void feather;
  for (let p = 0; p < mask.length; p++) if (mask[p]) img.data[p * 4 + 3] = Math.round(img.data[p * 4 + 3] * (1 - mask[p] / 255));
}

/* ------------------------------------------------------------------ healing */
/** Healing dab: copies texture from `src` at (x+ox, y+oy) but shifts its average colour to match the area it is painted over. `src` may be a snapshot taken at stroke start. */
export function healDab(img: Img, src: Img, ox: number, oy: number, cx: number, cy: number, r: number, hardness: number, w?: Weight) {
  const d = img.data, s = src.data, sum = [0, 0, 0, 0, 0, 0]; let n = 0;
  const at = (x: number, y: number) => (Math.min(src.height - 1, Math.max(0, y)) * src.width + Math.min(src.width - 1, Math.max(0, x))) * 4;
  eachDab(img, cx, cy, r, 0.01, undefined, (i, x, y) => { const j = at(Math.round(x + ox), Math.round(y + oy)); for (let c = 0; c < 3; c++) { sum[c] += d[i + c]; sum[3 + c] += s[j + c]; } n++; });
  if (!n) return;
  const shift = [0, 1, 2].map(c => (sum[c] - sum[3 + c]) / n);
  eachDab(img, cx, cy, r, hardness, w, (i, x, y, f) => {
    const j = at(Math.round(x + ox), Math.round(y + oy));
    for (let c = 0; c < 3; c++) d[i + c] = d[i + c] * (1 - f) + clamp8(s[j + c] + shift[c]) * f;
  });
}
/** Pencil dab: hard, aliased disc of one colour, source-over with `opacity`. */
export function pencilDab(img: Img, cx: number, cy: number, r: number, color: [number, number, number], opacity: number, w?: Weight) {
  const d = img.data, rr = Math.max(0.5, r);
  eachDab(img, cx, cy, rr + 0.5, 1, w, (i, x, y, f) => {
    if (Math.hypot(x + 0.5 - cx, y + 0.5 - cy) > rr) return;
    const a = Math.min(1, opacity * (w ? f : 1)), da = d[i + 3] / 255, oa = a + da * (1 - a);
    if (oa <= 0) return;
    for (let c = 0; c < 3; c++) d[i + c] = (color[c] * a + d[i + c] * da * (1 - a)) / oa;
    d[i + 3] = oa * 255;
  });
}
/** Patch: replaces the masked pixels with the pixels at (+dx,+dy), colour-matched to what was there. */
export function patchFill(img: Img, mask: Uint8ClampedArray, dx: number, dy: number) {
  const d = img.data, W = img.width, H = img.height, sum = [0, 0, 0, 0, 0, 0]; let n = 0;
  const at = (x: number, y: number) => (Math.min(H - 1, Math.max(0, y)) * W + Math.min(W - 1, Math.max(0, x))) * 4;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (mask[y * W + x]) { const i = (y * W + x) * 4, j = at(x + dx, y + dy); for (let c = 0; c < 3; c++) { sum[c] += d[i + c]; sum[3 + c] += d[j + c]; } n++; }
  if (!n) return;
  const shift = [0, 1, 2].map(c => (sum[c] - sum[3 + c]) / n), copy = new Uint8ClampedArray(d);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const m = mask[y * W + x] / 255; if (!m) continue;
    const i = (y * W + x) * 4, j = at(x + dx, y + dy);
    for (let c = 0; c < 3; c++) d[i + c] = d[i + c] * (1 - m) + clamp8(copy[j + c] + shift[c]) * m;
  }
}

/**
 * Fills the masked pixels (255) from the pixels around them: colours are carried inwards from the edge, then smoothed.
 * Good for dust, blemishes and small objects. Not AI and not texture synthesis.
 */
export function inpaintMasked(img: Img, mask: Uint8ClampedArray, smoothPasses = 2) {
  const W = img.width, H = img.height, d = img.data, unknown = new Uint8Array(W * H);
  let left = 0; for (let p = 0; p < W * H; p++) if (mask[p] > 127) { unknown[p] = 1; left++; }
  if (!left) return;
  const original = new Uint8Array(unknown), nb = [[1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1], [1, 1, 0.7], [-1, 1, 0.7], [1, -1, 0.7], [-1, -1, 0.7]];
  for (let guard = 0; left > 0 && guard < W + H; guard++) {
    const fill: number[] = [];
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const p = y * W + x; if (!unknown[p]) continue;
      let r = 0, g = 0, b = 0, a = 0, wsum = 0;
      for (const [ox, oy, wt] of nb) { const nx = x + ox, ny = y + oy; if (nx < 0 || ny < 0 || nx >= W || ny >= H || unknown[ny * W + nx]) continue; const j = (ny * W + nx) * 4; r += d[j] * wt; g += d[j + 1] * wt; b += d[j + 2] * wt; a += d[j + 3] * wt; wsum += wt; }
      if (wsum) { const i = p * 4; d[i] = r / wsum; d[i + 1] = g / wsum; d[i + 2] = b / wsum; d[i + 3] = a / wsum; fill.push(p); }
    }
    if (!fill.length) break;   // nothing known anywhere
    for (const p of fill) { unknown[p] = 0; left--; }
  }
  // smooth only inside the filled area so the seam keeps the real picture
  for (let pass = 0; pass < smoothPasses; pass++) {
    const copy = new Uint8ClampedArray(d);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const p = y * W + x; if (!original[p]) continue;
      let r = 0, g = 0, b = 0, a = 0, n = 0;
      for (let oy = -1; oy <= 1; oy++) for (let ox = -1; ox <= 1; ox++) { const nx = x + ox, ny = y + oy; if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue; const j = (ny * W + nx) * 4; r += copy[j]; g += copy[j + 1]; b += copy[j + 2]; a += copy[j + 3]; n++; }
      const i = p * 4; d[i] = r / n; d[i + 1] = g / n; d[i + 2] = b / n; d[i + 3] = a / n;
    }
  }
}

/* ------------------------------------------------------------------ red eye */
/** Reduces red in the masked area (or the disc around a click). Pupils become dark instead of glowing red. Returns the number of pixels changed. */
export function removeRedEye(img: Img, cx: number, cy: number, r: number, amount = 1, mask?: Uint8ClampedArray): number {
  const d = img.data; let changed = 0;
  const fix = (i: number, f: number) => {
    const R = d[i], G = d[i + 1], B = d[i + 2], other = Math.max(G, B);
    if (R < 70 || R < other * 1.5) return;
    const target = Math.min(other, lum(R, G, B) * 0.6), k = Math.min(1, f * amount);
    d[i] = R * (1 - k) + target * k; changed++;
  };
  if (mask) { for (let p = 0; p < mask.length; p++) if (mask[p]) fix(p * 4, mask[p] / 255); return changed; }
  eachDab(img, cx, cy, r, 0.7, undefined, (i, _x, _y, f) => fix(i, f));
  return changed;
}

/** Content-aware fill of the masked area (the upstream project PatchMatch completion). Returns the changed rectangle, or null. */
export function inpaintRegion(img: Img, mask: { w: number; h: number; data: Uint8ClampedArray | Uint8Array }, margin = 8): { x: number; y: number; w: number; h: number } | null {
  void margin;   // the upstream project completion chooses its own context window
  return spotHeal(img, mask.data, 'content');
}

/* ------------------------------------------------------------------ Pattern stamp */
export interface Pattern { w: number; h: number; data: Uint8ClampedArray }
export const BUILTIN_PATTERNS = [
  { id: 'checker', label: 'Checkerboard' }, { id: 'dots', label: 'Polka dots' }, { id: 'stripes', label: 'Stripes' }, { id: 'hatch', label: 'Diagonal hatch' },
  { id: 'bricks', label: 'Bricks' }, { id: 'grain', label: 'Paper grain' }, { id: 'weave', label: 'Weave' },
] as const;
/** Small seamless tiles generated in code (no image files, nothing to license). Colours are theme-neutral greys and one accent. */
export function makePattern(id: string): Pattern {
  const s = 32, d = new Uint8ClampedArray(s * s * 4); let seed = 7;
  const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
  const set = (x: number, y: number, v: [number, number, number]) => { const i = (y * s + x) * 4; d[i] = v[0]; d[i + 1] = v[1]; d[i + 2] = v[2]; d[i + 3] = 255; };
  for (let y = 0; y < s; y++) for (let x = 0; x < s; x++) {
    let v: [number, number, number] = [240, 240, 240];
    switch (id) {
      case 'checker': v = ((x >> 3) + (y >> 3)) & 1 ? [40, 40, 48] : [230, 230, 236]; break;
      case 'dots': v = Math.hypot((x % 16) - 8, (y % 16) - 8) < 4.5 ? [36, 123, 255] : [235, 240, 250]; break;
      case 'stripes': v = (x >> 2) & 1 ? [36, 123, 255] : [235, 240, 250]; break;
      case 'hatch': v = ((x + y) % 8) < 2 ? [54, 200, 255] : [20, 32, 52]; break;
      case 'bricks': { const row = y >> 3, off = row & 1 ? 8 : 0; v = (y % 8 === 0 || (x + off) % 16 === 0) ? [200, 200, 195] : [168, 78, 58]; break; }
      case 'grain': { const g = 215 + Math.round((rnd() - 0.5) * 36); v = [g, g - 4, g - 12]; break; }
      case 'weave': v = ((x >> 2) + (y >> 2)) & 1 ? ((x + y) & 1 ? [90, 110, 150] : [70, 90, 130]) : ((x + y) & 1 ? [150, 170, 200] : [130, 150, 185]); break;
      default: v = [200, 200, 200];
    }
    set(x, y, v);
  }
  return { w: s, h: s, data: d };
}
/** Paints the pattern, aligned to the layer (so strokes line up), through a round dab. */
export function patternDab(img: Img, pat: Pattern, cx: number, cy: number, r: number, hardness: number, opacity: number, w?: Weight) {
  const d = img.data;
  eachDab(img, cx, cy, r, hardness, w, (i, x, y, f) => {
    const px = ((x % pat.w) + pat.w) % pat.w, py = ((y % pat.h) + pat.h) % pat.h, j = (py * pat.w + px) * 4, a = Math.min(1, opacity * f), pa = pat.data[j + 3] / 255 * a, da = d[i + 3] / 255, oa = pa + da * (1 - pa);
    if (oa <= 0) return;
    for (let c = 0; c < 3; c++) d[i + c] = (pat.data[j + c] * pa + d[i + c] * da * (1 - pa)) / oa;
    d[i + 3] = oa * 255;
  });
}

/* ------------------------------------------------------------------ Liquify (forward warp) */
export type WarpMode = 'push' | 'bloat' | 'pucker' | 'twirl';
const sampleBilinear = (src: Uint8ClampedArray, w: number, h: number, x: number, y: number, out: number[]) => {
  const fx = Math.min(w - 1, Math.max(0, x - 0.5)), fy = Math.min(h - 1, Math.max(0, y - 0.5)), x0 = Math.floor(fx), y0 = Math.floor(fy), x1 = Math.min(w - 1, x0 + 1), y1 = Math.min(h - 1, y0 + 1), tx = fx - x0, ty = fy - y0;
  for (let c = 0; c < 4; c++) out[c] = (src[(y0 * w + x0) * 4 + c] * (1 - tx) + src[(y0 * w + x1) * 4 + c] * tx) * (1 - ty) + (src[(y1 * w + x0) * 4 + c] * (1 - tx) + src[(y1 * w + x1) * 4 + c] * tx) * ty;
};
/**
 * One liquify step. push: pixels follow the pointer movement (dx, dy); bloat: pixels move away from the centre;
 * pucker: toward the centre; twirl: rotate around the centre. `strength` 0..1. Reads from a copy, writes into img.
 */
export function warpDab(img: Img, cx: number, cy: number, r: number, hardness: number, strength: number, mode: WarpMode, dx = 0, dy = 0, w?: Weight) {
  const x0 = Math.max(0, Math.floor(cx - r) - 1), y0 = Math.max(0, Math.floor(cy - r) - 1), x1 = Math.min(img.width, Math.ceil(cx + r) + 1), y1 = Math.min(img.height, Math.ceil(cy + r) + 1), ww = x1 - x0, hh = y1 - y0;
  if (ww <= 0 || hh <= 0) return;
  const copy = new Uint8ClampedArray(ww * hh * 4);
  for (let y = 0; y < hh; y++) for (let x = 0; x < ww; x++) { const s = ((y0 + y) * img.width + x0 + x) * 4, t = (y * ww + x) * 4; for (let c = 0; c < 4; c++) copy[t + c] = img.data[s + c]; }
  const px = [0, 0, 0, 0];
  eachDab(img, cx, cy, r, hardness, w, (i, x, y, f) => {
    const ox = x + 0.5 - cx, oy = y + 0.5 - cy, dist = Math.hypot(ox, oy) || 1e-6, k = f * strength;
    let sx = x + 0.5, sy = y + 0.5;
    if (mode === 'push') { sx -= dx * k; sy -= dy * k; }
    else if (mode === 'bloat') { const m = k * 0.25; sx -= ox * m; sy -= oy * m; }
    else if (mode === 'pucker') { const m = k * 0.25; sx += ox * m; sy += oy * m; }
    else { const ang = k * 0.35, c = Math.cos(ang), s = Math.sin(ang); sx = cx + ox * c - oy * s; sy = cy + ox * s + oy * c; }
    void dist;
    sampleBilinear(copy, ww, hh, sx - x0, sy - y0, px);
    for (let c = 0; c < 4; c++) img.data[i + c] = px[c];
  });
}

/* ------------------------------------------------------- blur / sharpen tools */
/** Local blur: each pixel under the dab moves towards the average of its (2k+1)² neighbourhood (reads a copy, so strokes do not smear). */
export function blurDab(img: Img, cx: number, cy: number, r: number, hardness: number, strength: number, w?: Weight) {
  const d = img.data, k = Math.max(1, Math.round(r / 6)), src = new Uint8ClampedArray(d);
  eachDab(img, cx, cy, r, hardness, w, (i, x, y, f) => {
    let s0 = 0, s1 = 0, s2 = 0, s3 = 0, n = 0;
    for (let yy = Math.max(0, y - k); yy <= Math.min(img.height - 1, y + k); yy++) for (let xx = Math.max(0, x - k); xx <= Math.min(img.width - 1, x + k); xx++) {
      const j = (yy * img.width + xx) * 4, a = src[j + 3]; s0 += src[j] * a; s1 += src[j + 1] * a; s2 += src[j + 2] * a; s3 += a; n++;
    }
    if (!n || !s3) return;
    const t = Math.min(1, strength * f);
    d[i] = d[i] + (s0 / s3 - d[i]) * t; d[i + 1] = d[i + 1] + (s1 / s3 - d[i + 1]) * t; d[i + 2] = d[i + 2] + (s2 / s3 - d[i + 2]) * t;
    d[i + 3] = d[i + 3] + (s3 / n - d[i + 3]) * t;
  });
}
/** Local unsharp mask: adds (pixel - local average) back, scaled by strength. Alpha is left alone. */
export function sharpenDab(img: Img, cx: number, cy: number, r: number, hardness: number, strength: number, w?: Weight) {
  const d = img.data, k = Math.max(1, Math.round(r / 8)), src = new Uint8ClampedArray(d);
  eachDab(img, cx, cy, r, hardness, w, (i, x, y, f) => {
    if (!src[i + 3]) return;
    let s0 = 0, s1 = 0, s2 = 0, n = 0;
    for (let yy = Math.max(0, y - k); yy <= Math.min(img.height - 1, y + k); yy++) for (let xx = Math.max(0, x - k); xx <= Math.min(img.width - 1, x + k); xx++) {
      const j = (yy * img.width + xx) * 4; s0 += src[j]; s1 += src[j + 1]; s2 += src[j + 2]; n++;
    }
    const t = Math.min(1, strength * f) * 0.5;
    d[i] = clamp8(src[i] + (src[i] - s0 / n) * t); d[i + 1] = clamp8(src[i + 1] + (src[i + 1] - s1 / n) * t); d[i + 2] = clamp8(src[i + 2] + (src[i + 2] - s2 / n) * t);
  });
}

/* ------------------------------------------- art history brush / mixer brush */
const hash2 = (a: number, b: number) => { let h = (Math.imul(Math.round(a * 7) | 0, 374761393) + Math.imul(Math.round(b * 7) | 0, 668265263)) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967295; };
/**
 * Art History Brush: paints small soft "daubs" whose colour comes from the history source, scattered around the brush
 * centre, so the picture is repainted in an impressionist way instead of being restored exactly. Deterministic (hash of position).
 */
export function artHistoryDab(img: Img, src: Img, cx: number, cy: number, r: number, hardness: number, opacity: number, w?: Weight) {
  if (src.width !== img.width || src.height !== img.height) return;
  const n = Math.max(3, Math.round(r / 3)), dr = Math.max(1.5, r * 0.32), reach = r * 0.75, d = img.data;
  for (let k = 0; k < n; k++) {
    const ang = hash2(cx + k * 13.1, cy - k * 7.3) * Math.PI * 2, dist = Math.sqrt(hash2(cy + k * 3.7, cx + k * 5.9)) * reach;
    const px = cx + Math.cos(ang) * dist, py = cy + Math.sin(ang) * dist;
    const sx = Math.min(img.width - 1, Math.max(0, Math.floor(px))), sy = Math.min(img.height - 1, Math.max(0, Math.floor(py))), si = (sy * img.width + sx) * 4;
    const col = [src.data[si], src.data[si + 1], src.data[si + 2], src.data[si + 3]];
    eachDab(img, px, py, dr, Math.min(hardness, 0.5), w, (i, _x, _y, f) => { const t = Math.min(1, f * opacity); for (let c = 0; c < 4; c++) d[i + c] = d[i + c] * (1 - t) + col[c] * t; });
  }
}
/** Wet paint carried by the Mixer Brush. */
export interface Wet { r: number; g: number; b: number; a: number }
/**
 * Mixer Brush dab: the pixels under the brush blend towards the paint on the brush (`wetness` = how strongly), then the
 * brush picks up some of what it touched (`mix` = how much), so colours smear and blend like wet paint.
 */
export function mixerDab(img: Img, cx: number, cy: number, r: number, hardness: number, wet: Wet, wetness: number, mix: number, w?: Weight) {
  const d = img.data; let sr = 0, sg = 0, sb = 0, sa = 0, sw = 0;
  eachDab(img, cx, cy, r, hardness, w, (i, _x, _y, f) => {
    const t = Math.min(1, f * wetness);
    sr += d[i] * f; sg += d[i + 1] * f; sb += d[i + 2] * f; sa += d[i + 3] * f; sw += f;
    d[i] = d[i] * (1 - t) + wet.r * t; d[i + 1] = d[i + 1] * (1 - t) + wet.g * t; d[i + 2] = d[i + 2] * (1 - t) + wet.b * t; d[i + 3] = d[i + 3] * (1 - t) + wet.a * t;
  });
  if (sw > 0) { const m = Math.min(1, Math.max(0, mix)); wet.r += (sr / sw - wet.r) * m; wet.g += (sg / sw - wet.g) * m; wet.b += (sb / sw - wet.b) * m; wet.a += (sa / sw - wet.a) * m; }
}

/* ------------------------------------------------------- content-aware move */
/**
 * Moves the masked pixels by (dx, dy). Move mode refills the area they leave behind from its surroundings (classic fill, not AI);
 * Extend mode keeps the original and only adds the copy. The moved pixels are blended in by the mask value (soft edges stay soft).
 * Returns the mask shifted to the new position.
 */
export function contentAwareMove(img: Img, mask: { w: number; h: number; data: Uint8ClampedArray | Uint8Array }, dx: number, dy: number, extend: boolean, margin = 8): Uint8ClampedArray {
  const { width: W, height: H } = img, d = img.data;
  dx = Math.round(dx); dy = Math.round(dy);
  const src: { i: number; r: number; g: number; b: number; a: number; x: number; y: number }[] = [];
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const m = mask.data[y * W + x]; if (!m) continue; const i = (y * W + x) * 4;
    src.push({ i, r: d[i], g: d[i + 1], b: d[i + 2], a: (d[i + 3] * m) / 255, x, y });
  }
  if (!extend) {
    // transparent pixels inside the hole count as hole too, so the fill replaces what was lifted
    inpaintRegion(img, mask, margin);
  }
  const out = new Uint8ClampedArray(W * H);
  for (const s of src) {
    const tx = s.x + dx, ty = s.y + dy; if (tx < 0 || ty < 0 || tx >= W || ty >= H) continue;
    const m = mask.data[s.y * W + s.x]; out[ty * W + tx] = m;
    const j = (ty * W + tx) * 4, a = s.a / 255, ba = d[j + 3] / 255, oa = a + ba * (1 - a);
    if (oa <= 0) continue;
    d[j] = (s.r * a + d[j] * ba * (1 - a)) / oa; d[j + 1] = (s.g * a + d[j + 1] * ba * (1 - a)) / oa; d[j + 2] = (s.b * a + d[j + 2] * ba * (1 - a)) / oa; d[j + 3] = oa * 255;
  }
  return out;
}
