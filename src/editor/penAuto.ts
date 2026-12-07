/**
 * Helpers for the Freeform Pen and Curvature Pen: line simplification (Ramer–Douglas–Peucker) and automatic
 * smooth handles (Catmull–Rom tangents converted to Bézier handles). Pure data, unit-tested in Node.
 */
import type { Anchor, Pt, Sub } from './paths.ts';

/** Ramer–Douglas–Peucker: keeps the points that deviate more than `eps` from the straight line between kept points. */
export function simplify(pts: Pt[], eps: number): Pt[] {
  if (pts.length < 3) return pts.slice();
  const keep = new Uint8Array(pts.length); keep[0] = keep[pts.length - 1] = 1;
  const stack: [number, number][] = [[0, pts.length - 1]];
  while (stack.length) {
    const [a, b] = stack.pop()!; let worst = 0, wi = -1;
    const A = pts[a], B = pts[b], dx = B.x - A.x, dy = B.y - A.y, len = Math.hypot(dx, dy);
    for (let i = a + 1; i < b; i++) {
      const d = len < 1e-9 ? Math.hypot(pts[i].x - A.x, pts[i].y - A.y) : Math.abs(dy * (pts[i].x - A.x) - dx * (pts[i].y - A.y)) / len;
      if (d > worst) { worst = d; wi = i; }
    }
    if (wi >= 0 && worst > eps) { keep[wi] = 1; stack.push([a, wi], [wi, b]); }
  }
  return pts.filter((_, i) => keep[i]);
}

/** Sets the handles of every smooth anchor from its neighbours (Catmull–Rom, tension 1/6). Corner anchors keep no handles. */
export function autoHandles(sub: Sub, from = 0, to = sub.pts.length - 1): void {
  const n = sub.pts.length, at = (i: number): Anchor | null => (sub.closed ? sub.pts[((i % n) + n) % n] : sub.pts[i] ?? null);
  for (let i = Math.max(0, from - 1); i <= Math.min(n - 1, to + 1); i++) {
    const a = sub.pts[i]; if (!a.smooth) { continue; }
    const p = at(i - 1), q = at(i + 1);
    if (!p && !q) { a.hin = { x: 0, y: 0 }; a.hout = { x: 0, y: 0 }; continue; }
    const pp = p ?? { x: 2 * a.x - q!.x, y: 2 * a.y - q!.y }, qq = q ?? { x: 2 * a.x - p!.x, y: 2 * a.y - p!.y };
    const tx = (qq.x - pp.x) / 6, ty = (qq.y - pp.y) / 6;
    a.hout = { x: tx, y: ty }; a.hin = { x: -tx, y: -ty };
  }
}

/** A freehand stroke → an open sub-path of smooth anchors (closed when the stroke ends near where it started). */
export function fitFreeform(stroke: Pt[], eps: number, closeDist: number): Sub | null {
  if (stroke.length < 2) return null;
  let pts = simplify(stroke, eps);
  if (pts.length < 2) return null;
  const closed = pts.length > 3 && Math.hypot(pts[0].x - pts[pts.length - 1].x, pts[0].y - pts[pts.length - 1].y) < closeDist;
  if (closed) pts = pts.slice(0, -1);
  const sub: Sub = { pts: pts.map(p => ({ x: p.x, y: p.y, hin: { x: 0, y: 0 }, hout: { x: 0, y: 0 }, smooth: true })), closed };
  // ends of an open stroke stay corners so the curve does not overshoot past the last point
  if (!closed) { sub.pts[0].smooth = false; sub.pts[sub.pts.length - 1].smooth = false; }
  autoHandles(sub);
  return sub;
}
