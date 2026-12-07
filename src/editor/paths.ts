/**
 * Vector paths for the Pen tool: cubic Bezier anchors, like other layered editors paths.
 * Pure data + maths (no DOM), so it is unit-tested in Node. Handles are stored as offsets from their anchor
 * ((0,0) = no handle). A path can hold several sub-paths; a sub-path is open or closed.
 */
import { newMask, polygonMask, type Mask } from './pixels.ts';

export interface Pt { x: number; y: number }
export interface Anchor { x: number; y: number; hin: Pt; hout: Pt; smooth: boolean }
export interface Sub { pts: Anchor[]; closed: boolean }
export interface VPath { id: string; name: string; subs: Sub[] }
export interface PathStore { paths: VPath[]; activeId: string | null }

const ZERO = (): Pt => ({ x: 0, y: 0 });
let seq = 0;
export const pathId = () => `p${Date.now().toString(36)}${(seq++).toString(36)}`;

export const newStore = (): PathStore => ({ paths: [], activeId: null });
export const cloneStore = (s: PathStore): PathStore => JSON.parse(JSON.stringify(s));
export const cornerAnchor = (x: number, y: number): Anchor => ({ x, y, hin: ZERO(), hout: ZERO(), smooth: false });
export const hasHandle = (h: Pt) => Math.abs(h.x) > 1e-6 || Math.abs(h.y) > 1e-6;
export const hasHandles = (a: Anchor) => hasHandle(a.hin) || hasHandle(a.hout);
export const dist = (a: Pt, b: Pt) => Math.hypot(a.x - b.x, a.y - b.y);

/** The four control points of the segment from anchor a to anchor b. */
export const segPoints = (a: Anchor, b: Anchor): [Pt, Pt, Pt, Pt] => [
  { x: a.x, y: a.y }, { x: a.x + a.hout.x, y: a.y + a.hout.y }, { x: b.x + b.hin.x, y: b.y + b.hin.y }, { x: b.x, y: b.y },
];
export function bezierAt(p: [Pt, Pt, Pt, Pt], t: number): Pt {
  const u = 1 - t, a = u * u * u, b = 3 * u * u * t, c = 3 * u * t * t, d = t * t * t;
  return { x: a * p[0].x + b * p[1].x + c * p[2].x + d * p[3].x, y: a * p[0].y + b * p[1].y + c * p[2].y + d * p[3].y };
}
/** Number of segments in a sub-path (closed paths have one extra, from the last anchor back to the first). */
export const segCount = (s: Sub) => (s.pts.length < 2 ? 0 : s.closed ? s.pts.length : s.pts.length - 1);
export const segEnds = (s: Sub, i: number): [Anchor, Anchor] => [s.pts[i], s.pts[(i + 1) % s.pts.length]];

/** Straight-line polygon that follows the curves closely enough for hit tests, selections and previews. */
export function flatten(s: Sub, step = 3): Pt[] {
  const out: Pt[] = [];
  if (!s.pts.length) return out;
  out.push({ x: s.pts[0].x, y: s.pts[0].y });
  for (let i = 0; i < segCount(s); i++) {
    const [a, b] = segEnds(s, i), p = segPoints(a, b);
    if (!hasHandle(a.hout) && !hasHandle(b.hin)) { out.push({ x: b.x, y: b.y }); continue; }   // straight segment: exact corner
    const len = dist(p[0], p[1]) + dist(p[1], p[2]) + dist(p[2], p[3]);
    const n = Math.max(1, Math.min(96, Math.ceil(len / step)));
    for (let k = 1; k <= n; k++) out.push(bezierAt(p, k / n));
  }
  if (s.closed && out.length > 1) out.pop();   // the last point equals the first
  return out;
}

/** Adds the path to a Canvas 2D context / Path2D using real Bezier curves. */
export function trace(c: { moveTo(x: number, y: number): void; lineTo(x: number, y: number): void; bezierCurveTo(a: number, b: number, c: number, d: number, e: number, f: number): void; closePath(): void }, path: VPath) {
  for (const s of path.subs) {
    if (!s.pts.length) continue;
    c.moveTo(s.pts[0].x, s.pts[0].y);
    for (let i = 0; i < segCount(s); i++) {
      const [a, b] = segEnds(s, i), p = segPoints(a, b);
      if (!hasHandle(a.hout) && !hasHandle(b.hin)) c.lineTo(b.x, b.y); else c.bezierCurveTo(p[1].x, p[1].y, p[2].x, p[2].y, p[3].x, p[3].y);
    }
    if (s.closed) c.closePath();
  }
}

/* ------------------------------------------------------------ hit testing */
export interface SegHit { sub: number; seg: number; t: number; pt: Pt; d: number }
/** Closest point on any segment of the path (within `radius`), or null. */
export function hitSegment(path: VPath, p: Pt, radius: number): SegHit | null {
  let best: SegHit | null = null;
  path.subs.forEach((s, si) => {
    for (let i = 0; i < segCount(s); i++) {
      const [a, b] = segEnds(s, i), cp = segPoints(a, b), N = 40;
      let prev = cp[0];
      for (let k = 1; k <= N; k++) {
        const cur = bezierAt(cp, k / N);
        const vx = cur.x - prev.x, vy = cur.y - prev.y, l2 = vx * vx + vy * vy;
        const u = l2 ? Math.max(0, Math.min(1, ((p.x - prev.x) * vx + (p.y - prev.y) * vy) / l2)) : 0;
        const q = { x: prev.x + vx * u, y: prev.y + vy * u }, d = dist(p, q);
        if (d <= radius && (!best || d < best.d)) best = { sub: si, seg: i, t: (k - 1 + u) / N, pt: q, d };
        prev = cur;
      }
    }
  });
  return best;
}
export function hitAnchor(path: VPath, p: Pt, radius: number): { sub: number; idx: number } | null {
  let best: { sub: number; idx: number; d: number } | null = null;
  path.subs.forEach((s, si) => s.pts.forEach((a, i) => { const d = dist(a, p); if (d <= radius && (!best || d < best.d)) best = { sub: si, idx: i, d }; }));
  return best;
}
export function hitHandle(a: Anchor, p: Pt, radius: number): 'in' | 'out' | null {
  if (hasHandle(a.hout) && dist({ x: a.x + a.hout.x, y: a.y + a.hout.y }, p) <= radius) return 'out';
  if (hasHandle(a.hin) && dist({ x: a.x + a.hin.x, y: a.y + a.hin.y }, p) <= radius) return 'in';
  return null;
}
/** Even-odd point-in-path test (used to pick a whole path with the Path Selection tool). */
export function pointInPath(path: VPath, p: Pt): boolean {
  let inside = false;
  for (const s of path.subs) {
    if (!s.closed) continue;
    const poly = flatten(s);
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      if ((poly[i].y > p.y) !== (poly[j].y > p.y) && p.x < ((poly[j].x - poly[i].x) * (p.y - poly[i].y)) / (poly[j].y - poly[i].y) + poly[i].x) inside = !inside;
    }
  }
  return inside;
}

/* ---------------------------------------------------------------- editing */
/** Splits segment `seg` at parameter t (de Casteljau) and returns the index of the new anchor. The curve keeps its exact shape. */
export function splitSegment(s: Sub, seg: number, t: number): number {
  const [a, b] = segEnds(s, seg), [p0, p1, p2, p3] = segPoints(a, b);
  const lerp = (u: Pt, v: Pt): Pt => ({ x: u.x + (v.x - u.x) * t, y: u.y + (v.y - u.y) * t });
  const p01 = lerp(p0, p1), p12 = lerp(p1, p2), p23 = lerp(p2, p3), p012 = lerp(p01, p12), p123 = lerp(p12, p23), m = lerp(p012, p123);
  const straight = !hasHandle(a.hout) && !hasHandle(b.hin);
  a.hout = straight ? ZERO() : { x: p01.x - a.x, y: p01.y - a.y };
  b.hin = straight ? ZERO() : { x: p23.x - b.x, y: p23.y - b.y };
  const n: Anchor = { x: m.x, y: m.y, hin: straight ? ZERO() : { x: p012.x - m.x, y: p012.y - m.y }, hout: straight ? ZERO() : { x: p123.x - m.x, y: p123.y - m.y }, smooth: !straight };
  const at = seg + 1;
  s.pts.splice(at, 0, n);
  return at;
}

/** Removes anchor i. Returns false when nothing is left of the sub-path. */
export function deleteAnchor(s: Sub, i: number): boolean {
  s.pts.splice(i, 1);
  if (s.pts.length < 2) s.closed = false;
  return s.pts.length > 0;
}

/** Convert Point: a smooth point becomes a corner (handles removed); a corner becomes smooth (handles from its neighbours). */
export function convertAnchor(s: Sub, i: number) {
  const a = s.pts[i];
  if (hasHandles(a)) { a.hin = ZERO(); a.hout = ZERO(); a.smooth = false; return; }
  const n = s.pts.length, prev = i > 0 || s.closed ? s.pts[(i - 1 + n) % n] : null, next = i < n - 1 || s.closed ? s.pts[(i + 1) % n] : null;
  const ref = prev ?? a, to = next ?? a;
  const dx = to.x - ref.x, dy = to.y - ref.y, len = Math.hypot(dx, dy);
  if (!len) return;
  const k = Math.min(len / 6, Math.max(dist(a, prev ?? a), dist(a, next ?? a)) / 3 || len / 6), ux = dx / len, uy = dy / len;
  a.hout = { x: ux * k, y: uy * k }; a.hin = { x: -ux * k, y: -uy * k }; a.smooth = true;
}

/** Drag a curve segment: moves both control points so the curve passes through the pointer (the standard Direct Selection on a segment). */
export function reshapeSegment(s: Sub, seg: number, t: number, d: Pt) {
  const [a, b] = segEnds(s, seg), tt = Math.max(0.15, Math.min(0.85, t)), k = 1 / (3 * tt * (1 - tt));
  a.hout = { x: a.hout.x + d.x * k, y: a.hout.y + d.y * k };
  b.hin = { x: b.hin.x + d.x * k, y: b.hin.y + d.y * k };
  a.smooth = false; b.smooth = false;
}

export const movePath = (p: VPath, dx: number, dy: number) => { for (const s of p.subs) for (const a of s.pts) { a.x += dx; a.y += dy; } };
export function pathBounds(p: VPath): { x: number; y: number; w: number; h: number } | null {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const s of p.subs) for (const q of flatten(s)) { x0 = Math.min(x0, q.x); y0 = Math.min(y0, q.y); x1 = Math.max(x1, q.x); y1 = Math.max(y1, q.y); }
  return x0 === Infinity ? null : { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}

/* ------------------------------------------------------ path <-> selection */
/** Pixels inside the path (even-odd, so a smaller shape inside a bigger one cuts a hole). Open sub-paths are closed with a straight line. */
export function pathToMask(path: VPath, w: number, h: number): Mask {
  const out = newMask(w, h);
  for (const s of path.subs) {
    if (s.pts.length < 3) continue;
    const m = polygonMask(w, h, flatten(s, 1.5));
    for (let i = 0; i < out.data.length; i++) out.data[i] = out.data[i] !== m.data[i] ? 255 : 0;   // XOR
  }
  return out;
}

/** Douglas-Peucker simplification of a closed loop. */
function simplifyLoop(pts: Pt[], tol: number): Pt[] {
  if (pts.length < 4) return pts;
  // split the loop at its two farthest-apart points, simplify both halves as open polylines
  let ai = 0, bi = 0, best = -1;
  for (let i = 0; i < pts.length; i += Math.max(1, Math.floor(pts.length / 64))) for (let j = i + 1; j < pts.length; j += Math.max(1, Math.floor(pts.length / 64))) { const d = dist(pts[i], pts[j]); if (d > best) { best = d; ai = i; bi = j; } }
  if (ai > bi) [ai, bi] = [bi, ai];
  const half1 = pts.slice(ai, bi + 1), half2 = [...pts.slice(bi), ...pts.slice(0, ai + 1)];
  const dp = (a: Pt[]): Pt[] => {
    if (a.length < 3) return a;
    const p = a[0], q = a[a.length - 1], vx = q.x - p.x, vy = q.y - p.y, l = Math.hypot(vx, vy) || 1;
    let mi = 0, md = -1;
    for (let i = 1; i < a.length - 1; i++) { const d = Math.abs((a[i].x - p.x) * vy - (a[i].y - p.y) * vx) / l; if (d > md) { md = d; mi = i; } }
    if (md <= tol) return [p, q];
    return [...dp(a.slice(0, mi + 1)).slice(0, -1), ...dp(a.slice(mi))];
  };
  return [...dp(half1).slice(0, -1), ...dp(half2).slice(0, -1)];
}

/** Make Work Path from Selection: traces the outline of every selected region (and holes) as corner points. */
export function maskToPath(m: Mask, tolerance = 1, name = 'Work Path'): VPath | null {
  const W = m.w, H = m.h, on = (x: number, y: number) => x >= 0 && y >= 0 && x < W && y < H && m.data[y * W + x] > 127;
  // directed boundary edges between pixel corners, with the selected pixel on the left of the direction of travel
  const next = new Map<number, number[]>(), key = (x: number, y: number) => y * (W + 1) + x;
  const add = (x0: number, y0: number, x1: number, y1: number) => { const k = key(x0, y0); const l = next.get(k); const t = key(x1, y1); if (l) l.push(t); else next.set(k, [t]); };
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    if (!on(x, y)) continue;
    if (!on(x, y - 1)) add(x, y, x + 1, y);          // top edge, travelling right
    if (!on(x + 1, y)) add(x + 1, y, x + 1, y + 1);  // right edge, travelling down
    if (!on(x, y + 1)) add(x + 1, y + 1, x, y + 1);  // bottom edge, travelling left
    if (!on(x - 1, y)) add(x, y + 1, x, y);          // left edge, travelling up
  }
  const subs: Sub[] = [];
  while (next.size) {
    const start = next.keys().next().value as number;
    const loop: Pt[] = [];
    let cur = start;
    for (;;) {
      const l = next.get(cur); if (!l) break;
      const to = l.pop()!; if (!l.length) next.delete(cur);
      loop.push({ x: cur % (W + 1), y: Math.floor(cur / (W + 1)) });
      cur = to;
      if (cur === start) break;
    }
    // drop collinear points first, then simplify
    const pts = simplifyLoop(loop.filter((p, i) => { const a = loop[(i - 1 + loop.length) % loop.length], b = loop[(i + 1) % loop.length]; return (p.x - a.x) * (b.y - p.y) !== (p.y - a.y) * (b.x - p.x); }), tolerance);
    if (pts.length >= 3) subs.push({ pts: pts.map(p => cornerAnchor(p.x, p.y)), closed: true });
  }
  return subs.length ? { id: pathId(), name, subs } : null;
}
