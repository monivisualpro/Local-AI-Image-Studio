/** Shape geometry for the Shape tool. Pure: returns points / segments in a w x h box so it can be unit tested. */
export type ShapeKind = 'rect' | 'rounded' | 'ellipse' | 'polygon' | 'star' | 'line' | 'heart' | 'arrow' | 'triangle';
export const SHAPE_KINDS: { id: ShapeKind; label: string }[] = [
  { id: 'rect', label: 'Rectangle' }, { id: 'rounded', label: 'Rounded rectangle' }, { id: 'ellipse', label: 'Ellipse' }, { id: 'polygon', label: 'Polygon' },
  { id: 'star', label: 'Star' }, { id: 'line', label: 'Line' }, { id: 'heart', label: 'Heart' }, { id: 'arrow', label: 'Arrow' }, { id: 'triangle', label: 'Triangle' },
];
export type Dash = 'solid' | 'dashed' | 'dotted';
export const dashArray = (d: Dash | undefined, width: number): number[] => (d === 'dashed' ? [width * 3, width * 2] : d === 'dotted' ? [0.01, width * 2] : []);

type P = { x: number; y: number };
/** Regular polygon / star inscribed in the box (first point at the top). */
export function polygonPoints(w: number, h: number, sides: number, inner = 1): P[] {
  const n = Math.max(3, Math.round(sides)), pts: P[] = [], cx = w / 2, cy = h / 2, rx = w / 2, ry = h / 2, steps = inner < 1 ? n * 2 : n;
  for (let i = 0; i < steps; i++) {
    const a = -Math.PI / 2 + (i * 2 * Math.PI) / steps, k = inner < 1 && i % 2 ? inner : 1;
    pts.push({ x: cx + Math.cos(a) * rx * k, y: cy + Math.sin(a) * ry * k });
  }
  return pts;
}
export function arrowPoints(w: number, h: number): P[] {
  const hx = w * 0.6, t = h * 0.3;
  return [{ x: 0, y: h / 2 - t / 2 }, { x: hx, y: h / 2 - t / 2 }, { x: hx, y: 0 }, { x: w, y: h / 2 }, { x: hx, y: h }, { x: hx, y: h / 2 + t / 2 }, { x: 0, y: h / 2 + t / 2 }];
}
/** Heart outline sampled from the classic parametric curve, scaled to the box. */
export function heartPoints(w: number, h: number, n = 64): P[] {
  const raw: P[] = []; let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  for (let i = 0; i < n; i++) {
    const t = (i / n) * Math.PI * 2, x = 16 * Math.sin(t) ** 3, y = -(13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t));
    raw.push({ x, y }); minX = Math.min(minX, x); maxX = Math.max(maxX, x); minY = Math.min(minY, y); maxY = Math.max(maxY, y);
  }
  return raw.map(p => ({ x: ((p.x - minX) / (maxX - minX)) * w, y: ((p.y - minY) / (maxY - minY)) * h }));
}
/** Points of a polygonal shape, or null for kinds drawn with native arcs (rect, rounded, ellipse, line). */
export function shapePoints(kind: ShapeKind, w: number, h: number, sides = 5): P[] | null {
  if (kind === 'polygon') return polygonPoints(w, h, sides);
  if (kind === 'star') return polygonPoints(w, h, sides, 0.45);
  if (kind === 'arrow') return arrowPoints(w, h);
  if (kind === 'triangle') return [{ x: w / 2, y: 0 }, { x: w, y: h }, { x: 0, y: h }];
  if (kind === 'heart') return heartPoints(w, h);
  return null;
}
