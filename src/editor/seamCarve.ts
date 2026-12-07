/** Content-Aware Scale: seam carving (Avidan & Shamir, 2007). Removes or inserts the least noticeable pixel paths so important content keeps its shape.
 *  Pure and unit tested. Energy = luminance gradient (+ alpha edge), protected pixels get a huge cost, "remove" pixels a huge negative one. */
import type { Img } from './filters.ts';

export interface CarveOpts { protect?: Uint8ClampedArray; /** 0-255 per pixel, same size as the picture; high values are kept intact */ amount?: number /** 0..1 how much of the change is content-aware (rest is plain scaling) */ }
const BIG = 1e6;

function lum(d: Uint8ClampedArray, i: number) { return d[i] * 0.299 + d[i + 1] * 0.587 + d[i + 2] * 0.114; }
function energyMap(d: Uint8ClampedArray, w: number, h: number, prot: Uint8ClampedArray | null, idx: Int32Array): Float32Array {
  const e = new Float32Array(w * h);
  const at = (x: number, y: number) => (y * w + Math.min(w - 1, Math.max(0, x))) * 4;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const yu = Math.max(0, y - 1), yd = Math.min(h - 1, y + 1);
    const gx = Math.abs(lum(d, at(x + 1, y)) - lum(d, at(x - 1, y))) + Math.abs(d[at(x + 1, y) + 3] - d[at(x - 1, y) + 3]) * 0.5;
    const gy = Math.abs(lum(d, (yd * w + x) * 4) - lum(d, (yu * w + x) * 4)) + Math.abs(d[(yd * w + x) * 4 + 3] - d[(yu * w + x) * 4 + 3]) * 0.5;
    let v = gx + gy;
    if (prot) { const pv = prot[idx[y * w + x]]; if (pv > 127) v += BIG; }
    e[y * w + x] = v;
  }
  return e;
}
/** Finds the cheapest vertical seam (one x per row). */
function findSeam(e: Float32Array, w: number, h: number): Int32Array {
  const cost = new Float32Array(w * h), from = new Int8Array(w * h);
  for (let x = 0; x < w; x++) cost[x] = e[x];
  for (let y = 1; y < h; y++) for (let x = 0; x < w; x++) {
    let best = cost[(y - 1) * w + x], b = 0;
    if (x > 0 && cost[(y - 1) * w + x - 1] < best) { best = cost[(y - 1) * w + x - 1]; b = -1; }
    if (x < w - 1 && cost[(y - 1) * w + x + 1] < best) { best = cost[(y - 1) * w + x + 1]; b = 1; }
    cost[y * w + x] = e[y * w + x] + best; from[y * w + x] = b;
  }
  let x = 0, m = Infinity; for (let i = 0; i < w; i++) if (cost[(h - 1) * w + i] < m) { m = cost[(h - 1) * w + i]; x = i; }
  const seam = new Int32Array(h);
  for (let y = h - 1; y >= 0; y--) { seam[y] = x; x += from[y * w + x]; }
  return seam;
}
/** Removes `k` vertical seams. Returns the new picture and, for each seam, the ORIGINAL x it removed in every row. */
function removeVertical(img: Img, k: number, protect: Uint8ClampedArray | null): { img: Img; seams: Int32Array[] } {
  const h = img.height; let w = img.width, d = new Uint8ClampedArray(img.data);
  let idx = new Int32Array(w * h); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) idx[y * w + x] = y * img.width + x;   // index into the original (for protect lookup)
  const col = new Int32Array(w * h); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) col[y * w + x] = x;                   // original column
  let colNow = col; const seams: Int32Array[] = [];
  for (let s = 0; s < k; s++) {
    const e = energyMap(d, w, h, protect, idx), seam = findSeam(e, w, h), nw = w - 1;
    const nd = new Uint8ClampedArray(nw * h * 4), ni = new Int32Array(nw * h), nc = new Int32Array(nw * h), orig = new Int32Array(h);
    for (let y = 0; y < h; y++) {
      const sx = seam[y]; orig[y] = colNow[y * w + sx];
      for (let x = 0, o = 0; x < w; x++) { if (x === sx) continue; nd.set(d.subarray((y * w + x) * 4, (y * w + x) * 4 + 4), (y * nw + o) * 4); ni[y * nw + o] = idx[y * w + x]; nc[y * nw + o] = colNow[y * w + x]; o++; }
    }
    d = nd; idx = ni; colNow = nc; w = nw; seams.push(orig);
  }
  return { img: { data: d, width: w, height: h }, seams };
}
/** Inserts `k` vertical seams: finds k seams on a copy (as if shrinking) and duplicates those pixels in the original, blended with the right neighbour. */
function insertVertical(img: Img, k: number, protect: Uint8ClampedArray | null): Img {
  const { seams } = removeVertical(img, k, protect), { width: w, height: h } = img;
  const nw = w + k, out = new Uint8ClampedArray(nw * h * 4);
  for (let y = 0; y < h; y++) {
    const dup = new Set<number>(); for (const s of seams) dup.add(s[y]);
    let o = 0;
    for (let x = 0; x < w; x++) {
      const p = (y * w + x) * 4; out.set(img.data.subarray(p, p + 4), (y * nw + o) * 4); o++;
      if (dup.has(x)) {
        const q = (y * w + Math.min(w - 1, x + 1)) * 4, t = (y * nw + o) * 4;
        for (let c = 0; c < 4; c++) out[t + c] = (img.data[p + c] + img.data[q + c]) / 2; o++;
      }
    }
  }
  return { data: out, width: nw, height: h };
}
function transpose(img: Img): Img {
  const { width: w, height: h, data } = img, out = new Uint8ClampedArray(data.length);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) out.set(data.subarray((y * w + x) * 4, (y * w + x) * 4 + 4), (x * h + y) * 4);
  return { data: out, width: h, height: w };
}
function transposeMask(m: Uint8ClampedArray, w: number, h: number): Uint8ClampedArray {
  const o = new Uint8ClampedArray(m.length); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) o[x * h + y] = m[y * w + x]; return o;
}
function plainResize(img: Img, w: number, h: number): Img {
  const out = new Uint8ClampedArray(w * h * 4), sx = img.width / w, sy = img.height / h;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const fx = Math.min(img.width - 1, Math.max(0, (x + 0.5) * sx - 0.5)), fy = Math.min(img.height - 1, Math.max(0, (y + 0.5) * sy - 0.5));
    const x0 = Math.floor(fx), y0 = Math.floor(fy), x1 = Math.min(img.width - 1, x0 + 1), y1 = Math.min(img.height - 1, y0 + 1), tx = fx - x0, ty = fy - y0;
    for (let c = 0; c < 4; c++) {
      const a = img.data[(y0 * img.width + x0) * 4 + c], b = img.data[(y0 * img.width + x1) * 4 + c], cc = img.data[(y1 * img.width + x0) * 4 + c], dd = img.data[(y1 * img.width + x1) * 4 + c];
      out[(y * w + x) * 4 + c] = (a * (1 - tx) + b * tx) * (1 - ty) + (cc * (1 - tx) + dd * tx) * ty;
    }
  }
  return { data: out, width: w, height: h };
}
/** Resizes to w x h. `amount` (0..1, default 1) is the share of the size change done by seam carving; the rest is a plain stretch (the standard Amount). */
export function contentAwareScale(img: Img, w: number, h: number, o: CarveOpts = {}): Img {
  w = Math.round(w); h = Math.round(h);
  if (!(w >= 1 && h >= 1)) throw new Error('The new size must be at least 1 pixel.');
  if (img.width * img.height > 16_000_000) throw new Error('This layer is too large for Content-Aware Scale (over 16 megapixels). Scale it down first.');
  const amount = Math.max(0, Math.min(1, o.amount ?? 1));
  if (o.protect && o.protect.length !== img.width * img.height) throw new Error('The protected area does not match the layer size.');
  // Step 1 (width), with `amount` of the change content-aware; step 2 (height) likewise on the transposed picture.
  const dim = (cur: Img, prot: Uint8ClampedArray | null, target: number): { img: Img; prot: Uint8ClampedArray | null } => {
    const diff = target - cur.width; if (diff === 0) return { img: cur, prot };
    const aware = Math.round(Math.abs(diff) * amount), maxAware = diff < 0 ? cur.width - 1 : cur.width;   // inserting is limited to doubling per pass
    const k = Math.min(aware, diff < 0 ? maxAware : cur.width);
    let r = cur, p = prot;
    if (k > 0) {
      if (diff < 0) { const res = removeVertical(cur, k, prot); r = res.img; if (prot) p = shrinkMask(prot, cur, res.seams); }
      else { r = insertVertical(cur, k, prot); if (prot) p = growMask(prot, cur, r.width); }
    }
    if (r.width !== target) { r = plainResize(r, target, r.height); if (p) p = plainResizeMask(p, p.length / r.height, r.height, target); }
    return { img: r, prot: p };
  };
  let cur = img, prot: Uint8ClampedArray | null = o.protect ? new Uint8ClampedArray(o.protect) : null;
  ({ img: cur, prot } = dim(cur, prot, w));
  if (cur.height !== h) {
    const t = transpose(cur), tp = prot ? transposeMask(prot, cur.width, cur.height) : null, res = dim(t, tp, h);
    cur = transpose(res.img);
  }
  return cur;
}
// protect-mask bookkeeping ---------------------------------------------------------------------------------------------------------------------
function shrinkMask(m: Uint8ClampedArray, before: Img, seams: Int32Array[]): Uint8ClampedArray {
  const { width: w, height: h } = before, rm: Set<number>[] = Array.from({ length: h }, () => new Set<number>());
  for (const s of seams) for (let y = 0; y < h; y++) rm[y].add(s[y]);
  const nw = w - seams.length, out = new Uint8ClampedArray(nw * h);
  for (let y = 0; y < h; y++) { let o = 0; for (let x = 0; x < w; x++) if (!rm[y].has(x)) out[y * nw + o++] = m[y * w + x]; }
  return out;
}
function growMask(m: Uint8ClampedArray, before: Img, nw: number): Uint8ClampedArray {
  const { width: w, height: h } = before, out = new Uint8ClampedArray(nw * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < nw; x++) out[y * nw + x] = m[y * w + Math.min(w - 1, Math.floor((x * w) / nw))];
  return out;
}
function plainResizeMask(m: Uint8ClampedArray, w: number, h: number, nw: number): Uint8ClampedArray {
  const out = new Uint8ClampedArray(nw * h); for (let y = 0; y < h; y++) for (let x = 0; x < nw; x++) out[y * nw + x] = m[y * w + Math.min(w - 1, Math.floor((x * w) / nw))]; return out;
}
