/**
 * Combine Shapes: unite, subtract, intersect and exclude shape layers with polygon-clipping (MIT).
 * Curves are turned into short straight segments (ellipses 96, rounded corners 12 each), so a combined shape is a polygon, accurate to a fraction of a pixel at normal sizes.
 */
import polygonClipping from 'polygon-clipping';
import { shapePoints, type ShapeKind } from './shapes.ts';

export type Pt = [number, number];
export type BoolOp = 'unite' | 'subtract' | 'intersect' | 'exclude';
export interface ShapeLike { type: string; strokeWidth: number; radius: number; sides?: number }
export interface Placed { cx: number; cy: number; sx: number; sy: number; rot: number; w: number; h: number }

/** Outline of a shape layer's fill in its own canvas pixels (the same box paintShape draws in), or null for lines / custom shapes without rings. */
export function outlineOf(s: ShapeLike, w: number, h: number): Pt[] | null {
  if (s.type === 'line') return null;
  const pad = s.strokeWidth / 2, ww = Math.max(1, w - s.strokeWidth), hh = Math.max(1, h - s.strokeWidth);
  let pts: Pt[];
  if (s.type === 'ellipse') { pts = []; for (let i = 0; i < 96; i++) { const a = (i / 96) * Math.PI * 2; pts.push([ww / 2 + (ww / 2) * Math.cos(a), hh / 2 + (hh / 2) * Math.sin(a)]); } }
  else if (s.type === 'rect') pts = [[0, 0], [ww, 0], [ww, hh], [0, hh]];
  else if (s.type === 'rounded') {
    const r = Math.max(0, Math.min(s.radius, ww / 2, hh / 2)); if (r < 0.5) pts = [[0, 0], [ww, 0], [ww, hh], [0, hh]];
    else { pts = []; const corners: [number, number, number][] = [[ww - r, r, -Math.PI / 2], [ww - r, hh - r, 0], [r, hh - r, Math.PI / 2], [r, r, Math.PI]]; for (const [cx, cy, a0] of corners) for (let i = 0; i <= 12; i++) { const a = a0 + (i / 12) * (Math.PI / 2); pts.push([cx + r * Math.cos(a), cy + r * Math.sin(a)]); } }
  } else { const p = shapePoints(s.type as ShapeKind, ww, hh, s.sides ?? 5); if (!p) return null; pts = p.map(q => [q.x, q.y] as Pt); }
  return pts.map(([x, y]) => [x + pad, y + pad] as Pt);
}
/** Canvas pixels -> document pixels, like the compositor does (translate, rotate, scale, centre). */
export function toDoc(ring: Pt[], p: Placed): Pt[] {
  const c = Math.cos(p.rot), s = Math.sin(p.rot);
  return ring.map(([x, y]) => { const lx = (x - p.w / 2) * p.sx, ly = (y - p.h / 2) * p.sy; return [p.cx + lx * c - ly * s, p.cy + lx * s + ly * c] as Pt; });
}
const closed = (r: Pt[]): Pt[] => (r.length && (r[0][0] !== r[r.length - 1][0] || r[0][1] !== r[r.length - 1][1]) ? [...r, r[0]] : r);
/** Boolean combination. `shapes` go from the back (first) to the front (last). Returns polygon-clipping's MultiPolygon: a list of polygons, each an outer ring followed by holes. */
export function combine(op: BoolOp, shapes: Pt[][]): Pt[][][] {
  if (shapes.length < 2) throw new Error('combine needs at least two shapes');
  const g = shapes.map(r => [closed(r)] as [Pt[]]);
  if (op === 'unite') return polygonClipping.union(g[0], ...g.slice(1)) as Pt[][][];
  if (op === 'intersect') return polygonClipping.intersection(g[0], ...g.slice(1)) as Pt[][][];
  if (op === 'exclude') return polygonClipping.xor(g[0], ...g.slice(1)) as Pt[][][];
  return polygonClipping.difference(g[0], ...g.slice(1)) as Pt[][][];          // subtract: the back shape minus every shape in front of it
}
export interface Packed { rings: Pt[][]; x: number; y: number; w: number; h: number }
/** Rings (all rings of all polygons) in 0..1 of their bounding box, plus the box in document pixels. Filled with the even-odd rule, so holes come out as holes. */
export function pack(multi: Pt[][][]): Packed | null {
  const all = multi.flat(); if (!all.length) return null;
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity; for (const r of all) for (const [x, y] of r) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  const w = Math.max(1, x1 - x0), h = Math.max(1, y1 - y0);
  return { rings: all.map(r => r.slice(0, -1).map(([x, y]) => [(x - x0) / w, (y - y0) / h] as Pt)), x: x0, y: y0, w, h };
}
/** Area of a multipolygon by the shoelace rule with holes subtracted (used by tests and to reject empty results). */
export function area(multi: Pt[][][]): number {
  const ring = (r: Pt[]) => { let a = 0; for (let i = 0; i < r.length - 1; i++) a += r[i][0] * r[i + 1][1] - r[i + 1][0] * r[i][1]; return Math.abs(a) / 2; };
  return multi.reduce((s, poly) => s + poly.reduce((t, r, i) => t + (i === 0 ? ring(r) : -ring(r)), 0), 0);
}
