/**
 * Hole filling for Content-Aware Fill, Spot Healing, Patch and Content-Aware Move.
 *
 * TypeScript port of `crates/algo/src/inpaint*` from the upstream project (see NOTICES.md) (https://github.com/storytold/photocraft),
 * Copyright (c) 2026 ArtCraft Team and the upstream project contributors, MIT OR Apache-2.0. See NOTICES.md.
 *
 *  - complete(): multi-scale "space-time completion" EM scheme (Wexler, Shechtman, Irani, TPAMI 2007) with the
 *    nearest-neighbour field from PatchMatch (Barnes et al., SIGGRAPH 2009): random init, propagation,
 *    exponentially shrinking random search; coarse to fine over an image pyramid, the coarsest level starting
 *    from an "onion peel" fill of the hole edge inwards. Thin holes are measured by thickness.
 *  - bestOffset(): proximity match, the displacement whose surrounding ring best matches the ring around the hole.
 *  - synthesize(): patch-based texture synthesis in the style of Efros & Freeman image quilting.
 * Differences from the Rust original: single-threaded, no colour adaptation (Adapt.NONE), and a different
 * (still deterministic) random-number generator, so results are similar in kind but not bit-identical.
 * Buffers: interleaved w×h×ch floats; the hole is a Uint8Array (non-zero = to fill).
 */
import { membraneFill } from './poisson.ts';

export const PX_VOID = 0, PX_KNOWN = 1, PX_SOURCE = 2, PX_HOLE = 3;

export interface CompleteParams { patchRadius: number; emIters: number; minEmIters: number; pmIters: number; refineExtent: number; seed: number }
export const DEFAULT_COMPLETE: CompleteParams = { patchRadius: 3, emIters: 10, minEmIters: 3, pmIters: 2, refineExtent: 192, seed: 1 };

/** Small deterministic RNG (mulberry32 stream seeded by a 32-bit mix). */
class Rng {
  s: number;
  constructor(seed: number) { this.s = (seed ^ 0x9e3779b9) >>> 0; }
  next(): number { this.s = (this.s + 0x6d2b79f5) >>> 0; let t = this.s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0); }
  range(lo: number, hi: number): number { return hi <= lo ? lo : lo + (this.next() % (hi - lo + 1)); }
}

interface Bounds { x0: number; y0: number; x1: number; y1: number }
const bw = (b: Bounds) => Math.max(0, b.x1 - b.x0), bh = (b: Bounds) => Math.max(0, b.y1 - b.y0), barea = (b: Bounds) => bw(b) * bh(b);
const grow = (b: Bounds, r: number, w: number, h: number): Bounds => ({ x0: Math.max(0, b.x0 - r), y0: Math.max(0, b.y0 - r), x1: Math.min(w, b.x1 + r), y1: Math.min(h, b.y1 + r) });
const half = (b: Bounds): Bounds => ({ x0: b.x0 >> 1, y0: b.y0 >> 1, x1: (b.x1 + 1) >> 1, y1: (b.y1 + 1) >> 1 });

interface Level { w: number; h: number; img: Float32Array; px: Uint8Array }

function holeBounds(w: number, h: number, px: Uint8Array): Bounds | null {
  let x0 = w, y0 = h, x1 = 0, y1 = 0, any = false;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (px[y * w + x] === PX_HOLE) { any = true; if (x < x0) x0 = x; if (x + 1 > x1) x1 = x + 1; if (y < y0) y0 = y; if (y + 1 > y1) y1 = y + 1; }
  return any ? { x0, y0, x1, y1 } : null;
}

/** Half-size level: a cell is a hole if any child is; else it averages its non-void children and may be copied from only if all may. */
function downsample(l: Level, ch: number): Level {
  const w = (l.w + 1) >> 1, h = (l.h + 1) >> 1, img = new Float32Array(w * h * ch), px = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let n = 0, hole = false, allSource = true, any = false; const o = (y * w + x) * ch;
    for (let k = 0; k < 4; k++) {
      const sx = x * 2 + (k & 1), sy = y * 2 + (k >> 1); if (sx >= l.w || sy >= l.h) continue;
      const si = sy * l.w + sx, p = l.px[si];
      if (p === PX_HOLE) hole = true;
      else if (p === PX_VOID) allSource = false;
      else { any = true; allSource = allSource && p === PX_SOURCE; for (let c = 0; c < ch; c++) img[o + c] += l.img[si * ch + c]; n++; }
    }
    if (n > 0) for (let c = 0; c < ch; c++) img[o + c] /= n;
    px[y * w + x] = hole ? PX_HOLE : !any ? PX_VOID : allSource ? PX_SOURCE : PX_KNOWN;
  }
  return { w, h, img, px };
}

/** Euclidean distance from each cell to the nearest set cell (exact, Felzenszwalb–Huttenlocher). */
export function edt(mask: Uint8Array, w: number, h: number): Float32Array {
  const INF = 1e20, f = new Float64Array(Math.max(w, h)), d = new Float64Array(Math.max(w, h)), v = new Int32Array(Math.max(w, h)), z = new Float64Array(Math.max(w, h) + 1);
  const g = new Float64Array(w * h);
  for (let i = 0; i < w * h; i++) g[i] = mask[i] ? 0 : INF;
  const pass = (n: number, get: (i: number) => number, set: (i: number, val: number) => void) => {
    for (let i = 0; i < n; i++) f[i] = get(i);
    let k = 0; v[0] = 0; z[0] = -INF; z[1] = INF;
    for (let q = 1; q < n; q++) {
      let s: number;
      for (;;) { s = ((f[q] + q * q) - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]); if (s <= z[k] && k > 0) k--; else break; }
      if (s <= z[k]) { v[0] = q; z[0] = -INF; z[1] = INF; k = 0; continue; }
      k++; v[k] = q; z[k] = s; z[k + 1] = INF;
    }
    k = 0;
    for (let q = 0; q < n; q++) { while (z[k + 1] < q) k++; d[q] = (q - v[k]) * (q - v[k]) + f[v[k]]; }
    for (let i = 0; i < n; i++) set(i, d[i]);
  };
  for (let x = 0; x < w; x++) pass(h, i => g[i * w + x], (i, val) => { g[i * w + x] = val; });
  for (let y = 0; y < h; y++) pass(w, i => g[y * w + i], (i, val) => { g[y * w + i] = val; });
  const out = new Float32Array(w * h); for (let i = 0; i < w * h; i++) out[i] = Math.sqrt(g[i]);
  return out;
}

const THIN_RATIO = 4;
function holeThickness(w: number, hb: Bounds, px: Uint8Array): number {
  const gw = bw(hb) + 2, gh = bh(hb) + 2, outside = new Uint8Array(gw * gh);
  for (let gy = 0; gy < gh; gy++) for (let gx = 0; gx < gw; gx++) {
    outside[gy * gw + gx] = (gx === 0 || gy === 0 || gx > bw(hb) || gy > bh(hb) || px[(hb.y0 + gy - 1) * w + hb.x0 + gx - 1] !== PX_HOLE) ? 1 : 0;
  }
  let deepest = 0; for (const d of edt(outside, gw, gh)) if (d > deepest) deepest = d;
  return Math.ceil(2 * deepest);
}
const PEEL_BUDGET = 1 << 28;
function peelAffordable(w: number, px: Uint8Array, hb: Bounds, sources: number): boolean {
  let holes = 0; for (let y = hb.y0; y < hb.y1; y++) for (let x = hb.x0; x < hb.x1; x++) if (px[y * w + x] === PX_HOLE) holes++;
  return holes * sources <= PEEL_BUDGET;
}

/** Valid source centres: the whole (2r+1)² patch is inside the grid and copyable. */
function validSources(w: number, h: number, r: number, px: Uint8Array): Uint8Array {
  const valid = new Uint8Array(w * h), side = 2 * r + 1; if (w < side || h < side) return valid;
  const s = new Int32Array((w + 1) * (h + 1));
  for (let y = 0; y < h; y++) { let row = 0; for (let x = 0; x < w; x++) { row += px[y * w + x] === PX_SOURCE ? 1 : 0; s[(y + 1) * (w + 1) + x + 1] = s[y * (w + 1) + x + 1] + row; } }
  for (let y = r; y < h - r; y++) for (let x = r; x < w - r; x++) {
    const x0 = x - r, y0 = y - r, x1 = x + r + 1, y1 = y + r + 1;
    if (s[y1 * (w + 1) + x1] + s[y0 * (w + 1) + x0] - s[y0 * (w + 1) + x1] - s[y1 * (w + 1) + x0] === side * side) valid[y * w + x] = 1;
  }
  return valid;
}

/** Per cell of `tb`: is it a target centre (its patch overlaps the hole)? */
function targetsAround(w: number, r: number, px: Uint8Array, hb: Bounds, tb: Bounds): Uint8Array {
  const W = bw(hb), H = bh(hb), s = new Int32Array((W + 1) * (H + 1));
  for (let y = 0; y < H; y++) { let row = 0; for (let x = 0; x < W; x++) { row += px[(hb.y0 + y) * w + hb.x0 + x] === PX_HOLE ? 1 : 0; s[(y + 1) * (W + 1) + x + 1] = s[y * (W + 1) + x + 1] + row; } }
  const out = new Uint8Array(barea(tb));
  for (let y = tb.y0; y < tb.y1; y++) for (let x = tb.x0; x < tb.x1; x++) {
    const x0 = Math.max(0, x - r - hb.x0), y0 = Math.max(0, y - r - hb.y0), x1 = Math.min(W, x + r + 1 - hb.x0), y1 = Math.min(H, y + r + 1 - hb.y0);
    let c = 0; if (x1 > x0 && y1 > y0) c = s[y1 * (W + 1) + x1] + s[y0 * (W + 1) + x0] - s[y0 * (W + 1) + x1] - s[y1 * (W + 1) + x0];
    out[(y - tb.y0) * bw(tb) + (x - tb.x0)] = c > 0 ? 1 : 0;
  }
  return out;
}

interface Coarser { w: number; h: number; img: Float32Array; field: Int32Array | null; tbox: Bounds }
const NONE = -2147483648;
function fieldAt(c: Coarser, x: number, y: number): [number, number] {
  const t = c.tbox; if (!c.field || x < t.x0 || x >= t.x1 || y < t.y0 || y >= t.y1) return [NONE, NONE];
  const k = ((y - t.y0) * bw(t) + (x - t.x0)) * 2; return [c.field[k], c.field[k + 1]];
}

class Solver {
  w: number; h: number; ch: number; r: number; img: Float32Array; px: Uint8Array; valid: Uint8Array;
  hole: Bounds; tbox: Bounds; targets: Uint8Array; full: Uint8Array;
  constructor(w: number, h: number, ch: number, r: number, img: Float32Array, px: Uint8Array, valid: Uint8Array, hole: Bounds, tbox: Bounds, targets: Uint8Array) {
    this.w = w; this.h = h; this.ch = ch; this.r = r; this.img = img; this.px = px; this.valid = valid; this.hole = hole; this.tbox = tbox; this.targets = targets;
    const full = new Uint8Array(barea(tbox)); const side = 2 * r + 1;
    for (let ty = 0; ty < bh(tbox); ty++) { const y = tbox.y0 + ty; if (y < r || y + r >= h) continue;
      for (let tx = 0; tx < bw(tbox); tx++) { const x = tbox.x0 + tx; if (x < r || x + r >= w) continue;
        let ok = true; for (let yy = y - r; ok && yy <= y + r; yy++) for (let xx = x - r; xx < x - r + side; xx++) if (px[yy * w + xx] === PX_VOID) { ok = false; break; }
        full[ty * bw(tbox) + tx] = ok ? 1 : 0; } }
    this.full = full;
  }
  isValid(x: number, y: number): boolean { return x >= 0 && y >= 0 && x < this.w && y < this.h && this.valid[y * this.w + x] === 1; }
  /** Mean squared distance between the target patch at (tx,ty) and the source patch at (sx,sy); Infinity once the sum passes `cutoff`. */
  dist(tx: number, ty: number, k: number, sx: number, sy: number, cutoff: number): number {
    const { w, h, ch, r, img, px } = this, side = 2 * r + 1, total = side * side * ch;
    if (this.full[k]) {
      const limit = cutoff * total; let sum = 0;
      for (let dy = -r; dy <= r; dy++) {
        let ti = ((ty + dy) * w + tx - r) * ch, si = ((sy + dy) * w + sx - r) * ch;
        for (let i = 0; i < side * ch; i++) { const d = img[ti + i] - img[si + i]; sum += d * d; }
        if (sum > limit) return Infinity;
      }
      return sum / total;
    }
    let sum = 0, n = 0;
    for (let dy = -r; dy <= r; dy++) {
      const yy = ty + dy; if (yy < 0 || yy >= h) continue;
      for (let dx = -r; dx <= r; dx++) {
        const xx = tx + dx; if (xx < 0 || xx >= w || px[yy * w + xx] === PX_VOID) continue;
        const ti = (yy * w + xx) * ch, si = ((sy + dy) * w + sx + dx) * ch;
        for (let c = 0; c < ch; c++) { const d = img[ti + c] - img[si + c]; sum += d * d; } n += ch;
      }
      if (sum > cutoff * total) return Infinity;
    }
    return n === 0 ? Infinity : sum / n;
  }
  costs(nnf: Int32Array, cost: Float32Array): void {
    const tb = this.tbox, tw = bw(tb);
    for (let ty = 0; ty < bh(tb); ty++) for (let tx = 0; tx < tw; tx++) { const k = ty * tw + tx; if (this.targets[k]) cost[k] = this.dist(tb.x0 + tx, tb.y0 + ty, k, nnf[k * 2], nnf[k * 2 + 1], Infinity); }
  }
  private pmStep(tx: number, ty: number, k: number, nnf: Int32Array, cost: Float32Array, left: number, up: number, step: number, rng: Rng, searchRadius: number): void {
    let bx = nnf[k * 2], by = nnf[k * 2 + 1], bc = cost[k];
    const tryCand = (cx: number, cy: number) => { if (this.isValid(cx, cy) && (cx !== bx || cy !== by)) { const d = this.dist(tx, ty, k, cx, cy, bc); if (d < bc) { bx = cx; by = cy; bc = d; } } };
    if (left >= 0) tryCand(nnf[left * 2] + step, nnf[left * 2 + 1]);
    if (up >= 0) tryCand(nnf[up * 2], nnf[up * 2 + 1] + step);
    for (let rad = searchRadius; rad >= 1; rad = (rad / 2) | 0) tryCand(bx + rng.range(-rad, rad), by + rng.range(-rad, rad));
    nnf[k * 2] = bx; nnf[k * 2 + 1] = by; cost[k] = bc;
  }
  /** One PatchMatch pass over the target box (raster order, backwards on odd passes). */
  patchmatch(nnf: Int32Array, cost: Float32Array, pass: number, seed: number, searchRadius: number): void {
    const tb = this.tbox, tw = bw(tb), th = bh(tb), reverse = pass % 2 === 1, step = reverse ? -1 : 1, rng = new Rng(seed ^ (pass * 0x9e3779b1));
    for (let ry = 0; ry < th; ry++) {
      const ly = reverse ? th - 1 - ry : ry;
      for (let rx = 0; rx < tw; rx++) {
        const lx = reverse ? tw - 1 - rx : rx, k = ly * tw + lx; if (!this.targets[k]) continue;
        const nx = lx - step, nly = ly - step;
        const left = nx >= 0 && nx < tw ? ly * tw + nx : -1, up = nly >= 0 && nly < th ? nly * tw + lx : -1;
        this.pmStep(tb.x0 + lx, tb.y0 + ly, k, nnf, cost, left, up, step, rng, searchRadius);
      }
    }
  }
  /** Re-estimates hole pixels by a similarity-weighted vote of all overlapping patch matches. */
  vote(nnf: Int32Array, cost: Float32Array): void {
    const { w, h, ch, r, tbox: tb, hole: hb } = this, tw = bw(tb);
    const cs: number[] = []; for (let k = 0; k < barea(tb); k++) if (this.targets[k] && Number.isFinite(cost[k])) cs.push(cost[k]);
    let sigma2 = 1; if (cs.length) { cs.sort((a, b) => a - b); sigma2 = Math.max(1e-6, cs[Math.min(cs.length - 1, Math.floor(cs.length * 3 / 4))]); }
    const wt = new Float32Array(barea(tb)), src = new Int32Array(barea(tb));
    for (let k = 0; k < barea(tb); k++) if (this.targets[k] && Number.isFinite(cost[k])) { wt[k] = Math.max(1e-8, Math.exp(-cost[k] / (2 * sigma2))); src[k] = nnf[k * 2 + 1] * w + nnf[k * 2]; }
    const out = new Float32Array(barea(hb) * ch), got = new Uint8Array(barea(hb)), acc = new Float64Array(ch);
    for (let y = hb.y0; y < hb.y1; y++) for (let x = hb.x0; x < hb.x1; x++) {
      if (this.px[y * w + x] !== PX_HOLE) continue;
      acc.fill(0); let wsum = 0;
      for (let ty = Math.max(0, y - r); ty <= Math.min(h - 1, y + r); ty++) {
        const dy = ty - y, krow = (ty - tb.y0) * tw;
        for (let tx = Math.max(0, x - r); tx <= Math.min(w - 1, x + r); tx++) {
          const k = krow + tx - tb.x0, wk = wt[k]; if (wk === 0) continue;
          const si = (src[k] - dy * w - (tx - x)) * ch;
          for (let c = 0; c < ch; c++) acc[c] += this.img[si + c] * wk; wsum += wk;
        }
      }
      if (wsum > 0) { const o = ((y - hb.y0) * bw(hb) + (x - hb.x0)) * ch; for (let c = 0; c < ch; c++) out[o + c] = acc[c] / wsum; got[(y - hb.y0) * bw(hb) + (x - hb.x0)] = 1; }
    }
    for (let yy = 0; yy < bh(hb); yy++) for (let xx = 0; xx < bw(hb); xx++) if (got[yy * bw(hb) + xx]) {
      const d = ((hb.y0 + yy) * w + hb.x0 + xx) * ch, s = (yy * bw(hb) + xx) * ch; for (let c = 0; c < ch; c++) this.img[d + c] = out[s + c];
    }
  }
}

/** Fills the hole from its edge inwards, ring by ring: each pixel takes the centre of the source patch that best matches the known pixels around it. */
function onionPeel(w: number, h: number, ch: number, r: number, img: Float32Array, px: Uint8Array, hb: Bounds, sources: Int32Array): void {
  const known = new Uint8Array(w * h); for (let i = 0; i < w * h; i++) known[i] = px[i] === PX_KNOWN || px[i] === PX_SOURCE ? 1 : 0;
  const side = 2 * r + 1, offs = new Int32Array(side * side), tv = new Float32Array(side * side * ch);
  for (;;) {
    const front: number[] = [];
    for (let y = hb.y0; y < hb.y1; y++) for (let x = hb.x0; x < hb.x1; x++) {
      const i = y * w + x; if (known[i] || px[i] !== PX_HOLE) continue;
      let edge = false; for (let dy = -1; !edge && dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const nx = x + dx, ny = y + dy; if (nx >= 0 && ny >= 0 && nx < w && ny < h && known[ny * w + nx]) { edge = true; break; } }
      if (edge) front.push(i);
    }
    if (!front.length) break;
    const vals: Float32Array[] = [];
    for (const i of front) {
      const x = i % w, y = (i / w) | 0; let n = 0;
      for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) { const tx = x + dx, ty = y + dy; if (tx >= 0 && ty >= 0 && tx < w && ty < h && known[ty * w + tx]) { offs[n] = dy * w + dx; const ti = (ty * w + tx) * ch; for (let c = 0; c < ch; c++) tv[n * ch + c] = img[ti + c]; n++; } }
      let bestV = Infinity, bestJ = -1;
      if (n > 0) for (let j = 0; j < sources.length; j++) {
        const base = sources[j], limit = bestV * n; let e = 0, ok = true;
        for (let q = 0; q < n; q++) { const si = (base + offs[q]) * ch; for (let c = 0; c < ch; c++) { const d = tv[q * ch + c] - img[si + c]; e += d * d; } if (e >= limit) { ok = false; break; } }
        if (ok) { const v = e / n; if (v < bestV) { bestV = v; bestJ = j; } }
      }
      const o = bestJ >= 0 ? sources[bestJ] * ch : (y * w + x) * ch; vals.push(img.slice(o, o + ch));
    }
    front.forEach((i, k) => { img.set(vals[k], i * ch); known[i] = 1; });
  }
}

function fillHoleWithMembrane(img: Float32Array, px: Uint8Array, w: number, h: number, ch: number, r: number, thin: boolean): void {
  const unknown = new Uint8Array(w * h); for (let i = 0; i < w * h; i++) unknown[i] = px[i] === PX_HOLE || px[i] === PX_VOID ? 1 : 0;
  if (thin) { const hole = new Uint8Array(w * h); for (let i = 0; i < w * h; i++) hole[i] = px[i] === PX_HOLE ? 1 : 0; const d = edt(hole, w, h); for (let i = 0; i < w * h; i++) if (d[i] <= r) unknown[i] = 1; }
  const m = membraneFill(w, h, ch, img, unknown);
  for (let i = 0; i < w * h; i++) if (px[i] === PX_HOLE) for (let c = 0; c < ch; c++) img[i * ch + c] = m[i * ch + c];
}

/** Content-aware completion of `hole`, copying from any pixel outside it. Returns null when there is no fully-known patch to copy from (fall back to membraneFill). */
export function complete(w: number, h: number, ch: number, img: Float32Array, hole: ArrayLike<number>, params: Partial<CompleteParams> = {}): Float32Array | null {
  const p = { ...DEFAULT_COMPLETE, ...params }, px = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) px[i] = hole[i] ? PX_HOLE : PX_SOURCE;
  return completeMasked(w, h, ch, img, px, p);
}

/** [complete] with every pixel's role given (PX_VOID / PX_KNOWN / PX_SOURCE / PX_HOLE). */
export function completeMasked(w: number, h: number, ch: number, img: Float32Array, px: Uint8Array, p: CompleteParams = DEFAULT_COMPLETE): Float32Array | null {
  const hb0 = holeBounds(w, h, px); if (!hb0) return img.slice(); if (ch === 0) return new Float32Array(0);
  const r = Math.max(1, p.patchRadius), psz = 2 * r + 1;
  // pyramid: shrink until the hole is about four patches across (two for a thin hole)
  const thickness = holeThickness(w, hb0, px); let ext = Math.max(bw(hb0), bh(hb0));
  const thin = thickness * THIN_RATIO <= ext; if (thin) ext = thickness;
  const levels: Level[] = [{ w, h, img: img.slice(), px }], boxes: Bounds[] = [hb0], exts: number[] = [ext];
  for (;;) {
    const l = levels[levels.length - 1];
    if (ext <= (thin ? 2 * psz : 4 * psz) || (l.w >> 1) < 3 * psz || (l.h >> 1) < 3 * psz) break;
    levels.push(downsample(l, ch)); boxes.push(half(boxes[boxes.length - 1])); ext = Math.ceil(ext / 2); exts.push(ext);
  }
  const nlev = levels.length; let prev: Coarser | null = null;
  for (let li = nlev - 1; li >= 0; li--) {
    const { w: lw, h: lh, px: lpx } = levels[li], limg = levels[li].img, hb = boxes[li], tb = grow(hb, r, lw, lh);
    const valid = validSources(lw, lh, r, lpx);
    let nSources = 0; for (let i = 0; i < valid.length; i++) if (valid[i]) nSources++;
    if (li === 0 && nSources === 0) return null;
    const sources = new Int32Array(nSources); { let q = 0; for (let i = 0; i < valid.length; i++) if (valid[i]) sources[q++] = i; }
    const targets = targetsAround(lw, r, lpx, hb, tb), coarser = prev; prev = null;
    if (coarser) {   // copy the coarser level's pixels up into the hole
      for (let y = hb.y0; y < hb.y1; y++) for (let x = hb.x0; x < hb.x1; x++) if (lpx[y * lw + x] === PX_HOLE) {
        const sx = Math.min(coarser.w - 1, x >> 1), sy = Math.min(coarser.h - 1, y >> 1);
        for (let c = 0; c < ch; c++) limg[(y * lw + x) * ch + c] = coarser.img[(sy * coarser.w + sx) * ch + c];
      }
    } else if (nSources > 0 && (!thin || peelAffordable(lw, lpx, hb, nSources))) onionPeel(lw, lh, ch, r, limg, lpx, hb, sources);
    else fillHoleWithMembrane(limg, lpx, lw, lh, ch, r, thin);
    if (nSources === 0) { prev = { w: lw, h: lh, img: limg, field: null, tbox: tb }; continue; }
    const refineOnly = li + 1 < nlev && exts[li] > p.refineExtent;
    const solver = new Solver(lw, lh, ch, r, limg, lpx, valid, hb, tb, targets), tw = bw(tb), area = barea(tb);
    const rng = new Rng((p.seed ^ (li << 20)) >>> 0), nnf = new Int32Array(area * 2); let upsampled = false;
    for (let y = tb.y0; y < tb.y1; y++) for (let x = tb.x0; x < tb.x1; x++) {
      const k = (y - tb.y0) * tw + (x - tb.x0); if (!targets[k]) continue;
      let cand: [number, number] | null = null;
      if (coarser && coarser.field) {
        const cx = Math.min(coarser.w - 1, x >> 1), cy = Math.min(coarser.h - 1, y >> 1), [sx, sy] = fieldAt(coarser, cx, cy);
        if (sx !== NONE) { const mx = x + 2 * (sx - cx), my = y + 2 * (sy - cy); if (solver.isValid(mx, my)) cand = [mx, my]; }
      }
      if (cand) upsampled = true; else { const s = sources[rng.next() % nSources]; cand = [s % lw, (s / lw) | 0]; }
      nnf[k * 2] = cand[0]; nnf[k * 2 + 1] = cand[1];
    }
    const cost = new Float32Array(area).fill(Infinity);
    if (upsampled) { solver.costs(nnf, cost); solver.vote(nnf, cost); }
    const em = li + 1 === nlev ? p.emIters : refineOnly ? 1 : Math.max(p.minEmIters, p.emIters >> (nlev - 1 - li)), pm = refineOnly ? 1 : p.pmIters, fullSearch = Math.max(lw, lh);
    for (let it = 0; it < em; it++) {
      solver.costs(nnf, cost);
      const radius = refineOnly ? 2 : (li + 1 === nlev || it === 0) ? fullSearch : Math.min(4 * psz, fullSearch);
      for (let pass = 0; pass < pm; pass++) solver.patchmatch(nnf, cost, pass + it * pm, (p.seed + li * 1000 + it) >>> 0, radius);
      solver.vote(nnf, cost);
    }
    let field: Int32Array | null = null;
    if (li > 0) { field = new Int32Array(area * 2); for (let k = 0; k < area; k++) { if (targets[k]) { field[k * 2] = nnf[k * 2]; field[k * 2 + 1] = nnf[k * 2 + 1]; } else { field[k * 2] = NONE; field[k * 2 + 1] = NONE; } } }
    prev = { w: lw, h: lh, img: limg, field, tbox: tb };
  }
  return prev ? prev.img : null;
}

/** Proximity match: the displacement (dx, dy) whose surrounding ring best matches the ring around the hole; null if none fits. */
export function bestOffset(w: number, h: number, ch: number, img: Float32Array, hole: ArrayLike<number>, ring: number, maxRadius: number): [number, number] | null {
  const hb = holeBounds(w, h, Uint8Array.from({ length: w * h }, (_, i) => (hole[i] ? PX_HOLE : PX_SOURCE))); if (!hb) return null;
  const extent = Math.min(Math.max(w, h), 1 << 28); maxRadius = Math.min(Math.max(0, maxRadius | 0), extent); if (maxRadius === 0) return null;
  ring = Math.min(Math.max(1, ring | 0), extent);
  const holeCount = (x0: number, y0: number, x1: number, y1: number) => { let n = 0; for (let y = Math.max(0, y0); y < Math.min(h, y1); y++) for (let x = Math.max(0, x0); x < Math.min(w, x1); x++) if (hole[y * w + x]) n++; return n; };
  const s = new Int32Array((w + 1) * (h + 1));
  for (let y = 0; y < h; y++) { let row = 0; for (let x = 0; x < w; x++) { row += hole[y * w + x] ? 1 : 0; s[(y + 1) * (w + 1) + x + 1] = s[y * (w + 1) + x + 1] + row; } }
  const cnt = (x0: number, y0: number, x1: number, y1: number) => { x0 = Math.max(0, x0); y0 = Math.max(0, y0); x1 = Math.min(w, x1); y1 = Math.min(h, y1); return x1 <= x0 || y1 <= y0 ? 0 : s[y1 * (w + 1) + x1] + s[y0 * (w + 1) + x0] - s[y0 * (w + 1) + x1] - s[y1 * (w + 1) + x0]; };
  void holeCount;
  const x0 = hb.x0 - ring, y0 = hb.y0 - ring, x1 = hb.x1 + ring, y1 = hb.y1 + ring, pts: [number, number][] = [];
  for (let y = Math.max(0, y0); y < Math.min(h, y1); y++) for (let x = Math.max(0, x0); x < Math.min(w, x1); x++) { if (hole[y * w + x]) continue; if (cnt(x - ring, y - ring, x + ring + 1, y + ring + 1) > 0) pts.push([x, y]); }
  const stride = Math.max(1, Math.floor(pts.length / 2000)), sel = pts.filter((_, i) => i % stride === 0);
  const evalAt = (dx: number, dy: number, cutoff: number): number | null => {
    const hx0 = x0 + dx, hy0 = y0 + dy, hx1 = x1 + dx, hy1 = y1 + dy;
    if ((dx === 0 && dy === 0) || hx0 < 0 || hy0 < 0 || hx1 > w || hy1 > h || cnt(hx0, hy0, hx1, hy1) !== 0) return null;
    const n = Math.max(1, sel.length), penalty = 1 + 1e-3 * (Math.hypot(dx, dy) / maxRadius); let e = 0;
    for (let i = 0; i < sel.length; i++) {
      const [x, y] = sel[i], a = (y * w + x) * ch, b = ((y + dy) * w + x + dx) * ch;
      for (let c = 0; c < ch; c++) { const d = img[a + c] - img[b + c]; e += d * d; }
      if (i % 32 === 31 && Number.isFinite(cutoff) && (e / n) * penalty >= cutoff) return null;
    }
    return (e / n) * penalty;
  };
  const step = Math.max(1, Math.floor(maxRadius / 24)); let best: [[number, number], number] | null = null;
  const consider = (dx: number, dy: number) => { const e = evalAt(dx, dy, best ? best[1] : Infinity); if (e !== null && (!best || e < best[1])) best = [[dx, dy], e]; };
  for (let dy = -maxRadius; dy <= maxRadius; dy += step) for (let dx = -maxRadius; dx <= maxRadius; dx += step) consider(dx, dy);
  if (step > 1 && best) { const [bx, by] = (best as [[number, number], number])[0]; for (let dy = by - step; dy <= by + step; dy++) for (let dx = bx - step; dx <= bx + step; dx++) consider(dx, dy); }
  return best ? (best as [[number, number], number])[0] : null;
}

function minCut(across: number, along: number, err: (u: number, v: number) => number): number[] {
  if (!across || !along) return [];
  const acc = new Float32Array(across * along); let any = false;
  for (let v = 0; v < along; v++) for (let u = 0; u < across; u++) { const e = err(u, v); acc[v * across + u] = e; if (e !== 0) any = true; }
  if (!any) return [];
  for (let v = 1; v < along; v++) for (let u = 0; u < across; u++) { let m = Infinity; for (let k = Math.max(0, u - 1); k <= Math.min(across - 1, u + 1); k++) m = Math.min(m, acc[(v - 1) * across + k]); acc[v * across + u] += m; }
  const argmin = (v: number, lo: number, hi: number) => { let b = lo; for (let k = lo; k <= hi; k++) if (acc[v * across + k] < acc[v * across + b]) b = k; return b; };
  const cut = new Array<number>(along).fill(0); let u = argmin(along - 1, 0, across - 1);
  for (let v = along - 1; v >= 0; v--) { if (v + 1 < along) u = argmin(v, Math.max(0, u - 1), Math.min(across - 1, u + 1)); cut[v] = u; }
  return cut;
}

/** Create texture: fills the hole with blocks of surrounding texture joined along minimum-error cuts (copied, never averaged). */
export function synthesize(w: number, h: number, ch: number, img: Float32Array, hole: ArrayLike<number>, block: number, seed: number): Float32Array {
  const out = img.slice(), hb = holeBounds(w, h, Uint8Array.from({ length: w * h }, (_, i) => (hole[i] ? PX_HOLE : PX_SOURCE))); if (!hb) return out;
  const b = Math.max(4, block | 0), ov = Math.max(1, (b / 3) | 0), s = new Int32Array((w + 1) * (h + 1));
  for (let y = 0; y < h; y++) { let row = 0; for (let x = 0; x < w; x++) { row += hole[y * w + x] ? 1 : 0; s[(y + 1) * (w + 1) + x + 1] = s[y * (w + 1) + x + 1] + row; } }
  const cnt = (x0: number, y0: number, x1: number, y1: number) => { x0 = Math.max(0, x0); y0 = Math.max(0, y0); x1 = Math.min(w, x1); y1 = Math.min(h, y1); return x1 <= x0 || y1 <= y0 ? 0 : s[y1 * (w + 1) + x1] + s[y0 * (w + 1) + x0] - s[y0 * (w + 1) + x1] - s[y1 * (w + 1) + x0]; };
  const cands: [number, number][] = [];
  for (let y = ov; y < h - b - ov; y++) for (let x = ov; x < w - b - ov; x++) if (cnt(x - ov, y - ov, x + b + ov, y + b + ov) === 0) cands.push([x, y]);
  if (!cands.length) return membraneFill(w, h, ch, img, Uint8Array.from({ length: w * h }, (_, i) => (hole[i] ? 1 : 0)));
  const filled = new Uint8Array(w * h); for (let i = 0; i < w * h; i++) filled[i] = hole[i] ? 0 : 1;
  const rng = new Rng(seed >>> 0);
  for (let by = hb.y0; by < hb.y1; by += b) for (let bx = hb.x0; bx < hb.x1; bx += b) {
    if (cnt(bx, by, bx + b, by + b) === 0) continue;
    let best = cands[0], bestE = Infinity;
    for (let t = 0; t < 48; t++) {
      const c = cands[rng.next() % cands.length]; let e = 0, n = 0;
      for (let y = by - ov; y < by + b + ov; y++) for (let x = bx - ov; x < bx + b + ov; x++) {
        if (x < 0 || y < 0 || x >= w || y >= h || !filled[y * w + x]) continue;
        const a = (y * w + x) * ch, sI = ((y - by + c[1]) * w + (x - bx + c[0])) * ch; for (let k = 0; k < ch; k++) { const d = out[a + k] - img[sI + k]; e += d * d; } n++;
      }
      e = n === 0 ? 0 : e / n; if (e < bestE) { bestE = e; best = c; }
    }
    const c = best, x0 = Math.max(0, bx - ov), y0 = Math.max(0, by - ov), xx1 = Math.min(w, bx + b + ov), yy1 = Math.min(h, by + b + ov);
    const src = (x: number, y: number) => ((y - by + c[1]) * w + (x - bx + c[0])) * ch;
    const err = (x: number, y: number) => { const i = y * w + x; if (!(hole[i] && filled[i])) return 0; const a = i * ch, sI = src(x, y); let e = 0; for (let q = 0; q < ch; q++) e += (out[a + q] - img[sI + q]) ** 2; return e; };
    const left = minCut(Math.max(0, Math.min(bx + ov, xx1) - x0), yy1 - y0, (u, v) => err(x0 + u, y0 + v));
    const top = minCut(Math.max(0, Math.min(by + ov, yy1) - y0), xx1 - x0, (u, v) => err(x0 + v, y0 + u));
    for (let y = y0; y < yy1; y++) for (let x = x0; x < xx1; x++) {
      const i = y * w + x; if (!hole[i]) continue;
      const u = x - x0, v = y - y0, keep = filled[i] && ((v < left.length && u < left[v]) || (u < top.length && v < top[u]));
      if (!keep) { const a = i * ch, sI = src(x, y); for (let q = 0; q < ch; q++) out[a + q] = img[sI + q]; }
      filled[i] = 1;
    }
  }
  return out;
}
