/**
 * Magnetic Lasso edge tracing ported from the upstream project (see NOTICES.md) (https://github.com/storytold/photocraft, Copyright ArtCraft Team and the
 * the upstream project contributors, MIT OR Apache-2.0; see NOTICES.md): a border that snaps to the strongest edges near the pointer.
 *
 * Between two fastening points the border is the cheapest 8-connected pixel path (the "live wire" of Mortensen & Barrett,
 * "Intelligent Scissors for Image Composition", SIGGRAPH 1995). A link costs a weighted sum of an edge-strength term, an
 * edge-centre term (non-maximum suppression across the edge), a gradient-direction term and a length term; the search stays in a
 * corridor around the pointer's path, with a small pull toward that path so the border never jumps to an edge the pointer did not
 * go near. Points on an edge are placed at its sub-pixel centre.
 *
 * Re-implementation over an in-memory RGBA picture (no block cache; single-threaded).
 */
export type P = [number, number];
export type P2 = P;
export interface Settings { width: number; contrast: number }
export const DEFAULT_SETTINGS: Settings = { width: 10, contrast: 0.1 };
const PIECE = 256, W_CENTRE = 0.43, W_STRENGTH = 0.43, W_DIRECTION = 0.14, W_LENGTH = 0.02, W_GUIDE = 0.4, NEUTRAL = 2 / 3;
const DIRS: [number, number][] = [[1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1], [1, -1]];

export const clampSettings = (s: Settings): Settings => ({
  width: Number.isFinite(s.width) ? Math.min(256, Math.max(1, s.width)) : DEFAULT_SETTINGS.width,
  contrast: Number.isFinite(s.contrast) ? Math.min(1, Math.max(0.01, s.contrast)) : DEFAULT_SETTINGS.contrast,
});

interface Area { x0: number; y0: number; x1: number; y1: number }
class Field {
  area: Area; w: number; h: number; strength: Float32Array; gx: Float32Array; gy: Float32Array; ridge: Uint8Array; ox: Float32Array; oy: Float32Array;
  constructor(area: Area, rgba: Uint8ClampedArray | Uint8Array, iw: number, ih: number) {
    this.area = area;
    const w = (this.w = area.x1 - area.x0), h = (this.h = area.y1 - area.y0), n = w * h;
    this.strength = new Float32Array(n); this.gx = new Float32Array(n); this.gy = new Float32Array(n); this.ridge = new Uint8Array(n); this.ox = new Float32Array(n); this.oy = new Float32Array(n);
    // premultiplied channels: an opaque shape on transparency has an edge, transparent pixels of different colours do not
    const at = (x: number, y: number, c: number) => { const xx = Math.min(iw - 1, Math.max(0, x)), yy = Math.min(ih - 1, Math.max(0, y)), i = (yy * iw + xx) * 4, a = rgba[i + 3] / 255; return c === 3 ? a : (rgba[i + c] / 255) * a; };
    // gradients over the area plus one ring (non-maximum suppression looks across it)
    const g0x = area.x0 - 1, g0y = area.y0 - 1, gw = w + 2, gh = h + 2, st = new Float32Array(gw * gh), gdx = new Float32Array(gw * gh), gdy = new Float32Array(gw * gh);
    for (let y = 0; y < gh; y++) for (let x = 0; x < gw; x++) {
      const X = g0x + x, Y = g0y + y; let bm = 0, bx = 0, by = 0;
      for (let c = 0; c < 4; c++) {
        const gx = at(X + 1, Y - 1, c) + 2 * at(X + 1, Y, c) + at(X + 1, Y + 1, c) - at(X - 1, Y - 1, c) - 2 * at(X - 1, Y, c) - at(X - 1, Y + 1, c);
        const gy = at(X - 1, Y + 1, c) + 2 * at(X, Y + 1, c) + at(X + 1, Y + 1, c) - at(X - 1, Y - 1, c) - 2 * at(X, Y - 1, c) - at(X + 1, Y - 1, c);
        const m2 = gx * gx + gy * gy; if (m2 > bm) { bm = m2; bx = gx; by = gy; }
      }
      const mag = Math.sqrt(bm), i = y * gw + x; st[i] = Math.min(1, mag / 4);
      if (mag > 1e-6) { gdx[i] = bx / mag; gdy[i] = by / mag; }
    }
    const sAt = (x: number, y: number) => { const xx = x - g0x, yy = y - g0y; return xx < 0 || yy < 0 || xx >= gw || yy >= gh ? 0 : st[yy * gw + xx]; };
    const q = (v: number, o: number) => (Math.abs(v) >= 0.4142 * Math.abs(o) ? Math.sign(v) : 0);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const X = area.x0 + x, Y = area.y0 + y, i = y * w + x, gi = (y + 1) * gw + x + 1, s0 = st[gi], gx = gdx[gi], gy = gdy[gi];
      this.strength[i] = s0; this.gx[i] = gx; this.gy[i] = gy;
      if (gx === 0 && gy === 0) continue;
      const dx = q(gx, gy), dy = q(gy, gx), sm = sAt(X - dx, Y - dy), sp = sAt(X + dx, Y + dy);
      if (s0 > 0 && s0 >= sm && s0 >= sp) {
        this.ridge[i] = 1; const denom = sm - 2 * s0 + sp, t = denom < -1e-6 ? Math.min(0.5, Math.max(-0.5, (0.5 * (sm - sp)) / denom)) : 0;
        this.ox[i] = t * dx; this.oy[i] = t * dy;
      }
    }
  }
  index(x: number, y: number): number { const a = this.area; return x < a.x0 || y < a.y0 || x >= a.x1 || y >= a.y1 ? -1 : (y - a.y0) * this.w + (x - a.x0); }
  /** Where the border runs through pixel i: the edge's sub-pixel centre on an edge at least `contrast` strong, else the pixel centre. */
  pointAt(i: number, contrast: number): P {
    const x = (i % this.w) + this.area.x0, y = ((i / this.w) | 0) + this.area.y0, on = this.ridge[i] && this.strength[i] >= contrast;
    return [x + 0.5 + (on ? this.ox[i] : 0), y + 0.5 + (on ? this.oy[i] : 0)];
  }
}

class MinHeap {
  private k: number[] = []; private v: number[] = [];
  get size() { return this.k.length; }
  push(key: number, val: number) { const k = this.k, v = this.v; let i = k.length; k.push(key); v.push(val); while (i > 0) { const p = (i - 1) >> 1; if (k[p] <= key) break; k[i] = k[p]; v[i] = v[p]; i = p; } k[i] = key; v[i] = val; }
  pop(): [number, number] {
    const k = this.k, v = this.v, rk = k[0], rv = v[0], lk = k.pop()!, lv = v.pop()!, n = k.length;
    if (n > 0) { let i = 0; for (;;) { let c = 2 * i + 1; if (c >= n) break; if (c + 1 < n && k[c + 1] < k[c]) c++; if (k[c] >= lk) break; k[i] = k[c]; v[i] = v[c]; i = c; } k[i] = lk; v[i] = lv; }
    return [rk, rv];
  }
}

const dist = (a: P, b: P) => Math.hypot(a[0] - b[0], a[1] - b[1]);
function dist2Seg(p: P, a: P, b: P): number {
  const vx = b[0] - a[0], vy = b[1] - a[1], l2 = vx * vx + vy * vy, t = l2 > 0 ? Math.min(1, Math.max(0, ((p[0] - a[0]) * vx + (p[1] - a[1]) * vy) / l2)) : 0, dx = p[0] - (a[0] + t * vx), dy = p[1] - (a[1] + t * vy);
  return dx * dx + dy * dy;
}
export function length(p: P[]): number { let s = 0; for (let i = 1; i < p.length; i++) s += dist(p[i - 1], p[i]); return s; }
/** Ramer–Douglas–Peucker: drops points within `tol` of the line through their neighbours that stay, keeping both ends. */
export function simplify(p: P[], tol: number): P[] {
  const n = p.length; if (n < 3) return p.slice();
  const keep = new Uint8Array(n); keep[0] = keep[n - 1] = 1; const tol2 = tol * tol, stack: [number, number][] = [[0, n - 1]];
  while (stack.length) {
    const [a, b] = stack.pop()!; if (b <= a + 1) continue;
    let far = 0, fk = a; for (let k = a + 1; k < b; k++) { const d2 = dist2Seg(p[k], p[a], p[b]); if (d2 > far) { far = d2; fk = k; } }
    if (far > tol2) { keep[fk] = 1; stack.push([a, fk], [fk, b]); }
  }
  return p.filter((_, i) => keep[i]);
}
function split(g: P[], piece: number): P[][] {
  if (!g.length) return [];
  const out: P[][] = []; let cur: P[] = [g[0]], acc = 0;
  for (let i = 0; i + 1 < g.length; i++) {
    let a = g[i]; const b = g[i + 1]; let seg = dist(a, b);
    while (acc + seg > piece && seg > 0) { const t = Math.min(1, Math.max(0, (piece - acc) / seg)), m: P = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]; cur.push(m); out.push(cur); cur = [m]; a = m; seg = dist(a, b); acc = 0; }
    cur.push(b); acc += seg;
  }
  out.push(cur); return out;
}
function directionCost(tp: [number, number], tq: [number, number], dx: number, dy: number, len: number): number {
  if ((tp[0] === 0 && tp[1] === 0) || (tq[0] === 0 && tq[1] === 0)) return NEUTRAL;
  const l = [dx / len, dy / len], dp = Math.min(1, Math.abs(tp[0] * l[0] + tp[1] * l[1])), dq = Math.min(1, Math.abs(l[0] * tq[0] + l[1] * tq[1]));
  return ((2 / (3 * Math.PI)) * (Math.acos(dp) + Math.acos(dq)));
}

export class Tracer {
  private rgba: Uint8ClampedArray | Uint8Array; w: number; h: number;
  constructor(rgba: Uint8ClampedArray | Uint8Array, w: number, h: number) { this.rgba = rgba; this.w = w; this.h = h; }
  private clampPoint(p: P): P | null { return !this.w || !this.h || !Number.isFinite(p[0]) || !Number.isFinite(p[1]) ? null : [Math.min(this.w, Math.max(0, p[0])), Math.min(this.h, Math.max(0, p[1]))]; }
  private pixel(p: P): [number, number] { return [Math.min(this.w - 1, Math.max(0, Math.floor(p[0]))), Math.min(this.h - 1, Math.max(0, Math.floor(p[1])))]; }
  private field(area: Area): Field { return new Field(area, this.rgba, this.w, this.h); }
  private clipArea(a: Area): Area { return { x0: Math.max(0, a.x0), y0: Math.max(0, a.y0), x1: Math.min(this.w, a.x1), y1: Math.min(this.h, a.y1) }; }

  /** Where a fastening point near `p` goes: the centre of the most prominent edge within the detection width, or `p` itself when no edge reaches the contrast. */
  snap(p0: P, s0: Settings): P | null {
    const s = clampSettings(s0), p = this.clampPoint(p0); if (!p) return null;
    const r = s.width, [px, py] = this.pixel(p), ri = Math.ceil(r) + 1, area = this.clipArea({ x0: px - ri, y0: py - ri, x1: px + ri + 1, y1: py + ri + 1 }), f = this.field(area);
    let best = -1, bp: P = p;
    for (let y = area.y0; y < area.y1; y++) for (let x = area.x0; x < area.x1; x++) {
      const i = f.index(x, y); if (i < 0 || f.strength[i] < s.contrast || !f.ridge[i]) continue;
      const d = dist([x + 0.5, y + 0.5], p); if (d > r) continue;
      const score = f.strength[i] * (1 - 0.25 * (d / r)); if (score > best) { best = score; bp = f.pointAt(i, s.contrast); }
    }
    return bp;
  }

  /** The border from `from` to `to` along the edges near `guide` (the pointer's path). Starts at `from` and ends at `to` exactly. */
  trace(from0: P, to0: P, guide: P[], s0: Settings): P[] {
    const s = clampSettings(s0), from = this.clampPoint(from0), to = this.clampPoint(to0); if (!from || !to) return [];
    let g: P[] = [from]; for (const q of guide) { const c = this.clampPoint(q); if (c) g.push(c); } g.push(to);
    g = simplify(g, 0.5);
    const pieces = split(g, PIECE), out: P[] = [from]; let cur = from; const last = pieces.length - 1;
    pieces.forEach((piece, k) => {
      const target = k === last ? to : this.snap(piece[piece.length - 1], s) ?? to;
      out.push(...this.tracePiece(cur, target, piece, s).slice(1)); cur = target;
    });
    return simplify(out, 0.5);
  }

  private tracePiece(a: P, b: P, guide: P[], s: Settings): P[] {
    const rad = s.width + 1.5, [ax, ay] = this.pixel(a), [bx, by] = this.pixel(b);
    let x0 = Math.min(ax, bx), y0 = Math.min(ay, by), x1 = Math.max(ax, bx) + 1, y1 = Math.max(ay, by) + 1;
    for (const q of guide) { const [x, y] = this.pixel(q); x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x + 1); y1 = Math.max(y1, y + 1); }
    const inf = Math.ceil(rad) + 1, area = this.clipArea({ x0: x0 - inf, y0: y0 - inf, x1: x1 + inf, y1: y1 + inf }), f = this.field(area), near = corridor(area, guide, rad);
    const start = f.index(ax, ay), goal = f.index(bx, by); if (start < 0 || goal < 0) return [a, b];
    near[start] = 0; near[goal] = 0;
    const cells = search(f, near, rad * rad, start, goal, s.contrast); if (!cells) return [a, b];
    const pts = cells.map(i => f.pointAt(i, s.contrast)); if (pts.length < 2) return [a, b];
    pts[0] = a; pts[pts.length - 1] = b; return pts;
  }
}

function corridor(area: Area, guide: P[], rad: number): Float32Array {
  const w = area.x1 - area.x0, near = new Float32Array(w * (area.y1 - area.y0)).fill(Infinity), r2 = rad * rad;
  const segs: P[] = guide.length === 1 ? [guide[0], guide[0]] : guide;
  for (let k = 0; k + 1 < segs.length; k++) {
    const a = segs[k], b = segs[k + 1], lx = Math.max(area.x0, Math.floor(Math.min(a[0], b[0]) - rad)), ly = Math.max(area.y0, Math.floor(Math.min(a[1], b[1]) - rad));
    const hx = Math.min(area.x1, Math.ceil(Math.max(a[0], b[0]) + rad) + 1), hy = Math.min(area.y1, Math.ceil(Math.max(a[1], b[1]) + rad) + 1);
    for (let y = ly; y < hy; y++) for (let x = lx; x < hx; x++) { const d2 = dist2Seg([x + 0.5, y + 0.5], a, b); if (d2 <= r2) { const i = (y - area.y0) * w + x - area.x0; if (d2 < near[i]) near[i] = d2; } }
  }
  return near;
}

function search(f: Field, near: Float32Array, rad2: number, start: number, goal: number, contrast: number): number[] | null {
  const w = f.w, h = f.h, n = w * h, node = new Float32Array(n).fill(Infinity), tx = new Float32Array(n), ty = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const d2 = near[i]; if (!Number.isFinite(d2)) continue;
    const s = f.strength[i], onEdge = s >= contrast && f.ridge[i] === 1, good = Math.min(1, Math.max(0, (s - contrast) / Math.max(contrast, 0.02))) * (0.6 + 0.4 * Math.min(1, s));
    const pull = Math.min(1, Math.sqrt(d2 / Math.max(1, rad2)));
    node[i] = W_CENTRE * (onEdge ? 0 : 1) + W_STRENGTH * (1 - good) + W_LENGTH + W_GUIDE * pull;
    if (s >= 0.5 * contrast) { tx[i] = f.gy[i]; ty[i] = -f.gx[i]; }
  }
  const dd = new Float32Array(n).fill(Infinity), from = new Int8Array(n).fill(-1); dd[start] = 0;
  const heap = new MinHeap(); heap.push(0, start);
  while (heap.size) {
    const [d, i] = heap.pop(); if (d > dd[i]) continue; if (i === goal) break;
    const x = i % w, y = (i / w) | 0;
    for (let k = 0; k < 8; k++) {
      const [dx, dy] = DIRS[k], nx = x + dx, ny = y + dy; if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
      const j = ny * w + nx, cost = node[j]; if (!Number.isFinite(cost)) continue;
      const len = dx !== 0 && dy !== 0 ? Math.SQRT2 : 1, nd = d + cost * len + W_DIRECTION * directionCost([tx[i], ty[i]], [tx[j], ty[j]], dx, dy, len);
      if (nd < dd[j]) { dd[j] = nd; from[j] = k; heap.push(dd[j], j); }   // push the float32-rounded cost so it compares equal when popped
    }
  }
  if (!Number.isFinite(dd[goal])) return null;
  const cells = [goal]; let cur = goal;
  while (cur !== start && cells.length <= n) { const k = from[cur]; if (k < 0) return null; const [dx, dy] = DIRS[k], x = (cur % w) - dx, y = ((cur / w) | 0) - dy; if (x < 0 || y < 0) return null; cur = y * w + x; cells.push(cur); }
  return cells.reverse();
}
