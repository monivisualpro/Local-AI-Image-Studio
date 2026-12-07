/** Define Custom Shape: turns a selection (or a path) into closed rings in 0..1 of their bounding box, ready for a `custom` shape layer. Pure, Node-testable. */
import { maskToPath, type VPath } from './paths.ts';
import type { Mask } from './pixels.ts';

export interface CustomShapeDef { name: string; rings: [number, number][][]; aspect: number }
/** Anchor points only (corner anchors from a selection trace, or the anchors of a drawn path). */
export function ringsFromPath(p: VPath, name = 'Custom shape'): CustomShapeDef | null {
  const raw = p.subs.filter(s => s.pts.length >= 3).map(s => s.pts.map(a => [a.x, a.y] as [number, number]));
  if (!raw.length) return null;
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const r of raw) for (const [x, y] of r) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  const w = x1 - x0, h = y1 - y0; if (w < 1 || h < 1) return null;
  return { name, aspect: w / h, rings: raw.map(r => r.map(([x, y]) => [(x - x0) / w, (y - y0) / h] as [number, number])) };
}
export function shapeFromSelection(m: Mask, name = 'Custom shape', tolerance = 1.2): CustomShapeDef | null {
  const p = maskToPath(m, tolerance); return p ? ringsFromPath(p, name) : null;
}
const KEY = 'customShapeLibrary';
export function loadLibrary(): CustomShapeDef[] { try { const v = JSON.parse(localStorage.getItem(KEY) || '[]'); return Array.isArray(v) ? v : []; } catch { return []; } }
export function saveLibrary(all: CustomShapeDef[]) { try { localStorage.setItem(KEY, JSON.stringify(all)); } catch { /* storage blocked */ } }
export function saveToLibrary(d: CustomShapeDef): CustomShapeDef[] {
  const all = loadLibrary().filter(x => x.name !== d.name); all.push(d); try { localStorage.setItem(KEY, JSON.stringify(all)); } catch { /* storage blocked: the shape is still added to the picture */ } return all;
}
