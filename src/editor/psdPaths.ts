/**
 * Pure conversion between this editor's Pen paths and the Bezier paths stored in other editors vector masks (ag-psd `BezierPath`).
 * A knot is [inX, inY, anchorX, anchorY, outX, outY] in absolute document pixels. Node-testable (tests/psdpaths.test.mjs).
 */
import type { VPath, Anchor } from './paths.ts';

export interface PsdKnot { linked: boolean; points: number[] }
export interface PsdBezier { open: boolean; operation?: 'exclude' | 'combine' | 'subtract' | 'intersect'; knots: PsdKnot[]; fillRule: 'even-odd' | 'non-zero' }

/** Our path (document coordinates) as PSD sub-paths. Sub-paths with fewer than 2 points are dropped. */
export function pathToPsd(path: VPath): PsdBezier[] {
  const out: PsdBezier[] = [];
  for (const sub of path.subs) {
    if (sub.pts.length < 2) continue;
    out.push({
      open: !sub.closed, fillRule: 'non-zero',
      knots: sub.pts.map(a => ({ linked: a.smooth, points: [a.x + a.hin.x, a.y + a.hin.y, a.x, a.y, a.x + a.hout.x, a.y + a.hout.y] })),
    });
  }
  return out;
}

/** PSD sub-paths back to a path. Returns the path and the boolean operations it could not honour. */
export function psdToPath(paths: PsdBezier[], name = 'Vector mask'): { path: VPath; unsupported: string[] } {
  const unsupported = new Set<string>();
  const subs = paths.filter(p => p.knots.length >= 2).map(p => {
    if (p.operation && p.operation !== 'combine') unsupported.add(p.operation);
    const pts: Anchor[] = p.knots.map(k => {
      const [ix, iy, x, y, ox, oy] = k.points;
      return { x, y, hin: { x: ix - x, y: iy - y }, hout: { x: ox - x, y: oy - y }, smooth: k.linked };
    });
    return { pts, closed: !p.open };
  });
  return { path: { id: 'vm' + subs.length, name, subs }, unsupported: [...unsupported] };
}
