/** Area type: text wraps inside a closed shape. Pure geometry: for a horizontal band of a polygon, how much room is there? */
export interface Span { x0: number; x1: number }

/** Horizontal intervals of the polygon (flat x,y pairs, pixels) at height y (even-odd rule), sorted left to right. */
export function scanline(pts: number[], y: number): Span[] {
  const xs: number[] = [], n = pts.length / 2;
  for (let i = 0; i < n; i++) {
    const ax = pts[i * 2], ay = pts[i * 2 + 1], j = (i + 1) % n, bx = pts[j * 2], by = pts[j * 2 + 1];
    if ((ay <= y && by > y) || (by <= y && ay > y)) xs.push(ax + ((y - ay) / (by - ay)) * (bx - ax));
  }
  xs.sort((a, b) => a - b);
  const out: Span[] = []; for (let i = 0; i + 1 < xs.length; i += 2) if (xs[i + 1] > xs[i]) out.push({ x0: xs[i], x1: xs[i + 1] });
  return out;
}
/** The room for one line occupying y0..y1: the widest stretch that is inside the shape at the top, middle and bottom of the line. null if less than `minW`. */
export function bandSpan(pts: number[], y0: number, y1: number, minW: number): Span | null {
  const rows = [y0 + (y1 - y0) * 0.05, (y0 + y1) / 2, y0 + (y1 - y0) * 0.95].map(y => scanline(pts, y));
  let best: Span | null = null;
  for (const c of rows[1]) {                 // each interval at mid-height is a candidate; narrow it by what the top and bottom allow
    let x0 = c.x0, x1 = c.x1, ok = true;
    for (const r of [rows[0], rows[2]]) {
      const hit = r.find(s => s.x1 > x0 && s.x0 < x1); if (!hit) { ok = false; break; }
      x0 = Math.max(x0, hit.x0); x1 = Math.min(x1, hit.x1);
    }
    if (ok && x1 - x0 >= minW && (!best || x1 - x0 > best.x1 - best.x0)) best = { x0, x1 };
  }
  return best;
}
export function polyBounds(pts: number[]): { x: number; y: number; w: number; h: number } {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (let i = 0; i + 1 < pts.length; i += 2) { x0 = Math.min(x0, pts[i]); x1 = Math.max(x1, pts[i]); y0 = Math.min(y0, pts[i + 1]); y1 = Math.max(y1, pts[i + 1]); }
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}

export type AreaPreset = 'ellipse' | 'triangle' | 'diamond' | 'hexagon' | 'rounded';
/** Preset shapes as flat x,y pairs inside the box (x, y, w, h in the same units). */
export function presetShape(kind: AreaPreset, x: number, y: number, w: number, h: number): number[] {
  const cx = x + w / 2, cy = y + h / 2, out: number[] = [];
  if (kind === 'ellipse') { for (let i = 0; i < 72; i++) { const a = (i / 72) * Math.PI * 2; out.push(cx + Math.cos(a) * w / 2, cy + Math.sin(a) * h / 2); } return out; }
  if (kind === 'triangle') return [cx, y, x + w, y + h, x, y + h];
  if (kind === 'diamond') return [cx, y, x + w, cy, cx, y + h, x, cy];
  if (kind === 'hexagon') return [x + w * 0.25, y, x + w * 0.75, y, x + w, cy, x + w * 0.75, y + h, x + w * 0.25, y + h, x, cy];
  const r = Math.min(w, h) * 0.2, seg = 8, c: [number, number, number][] = [[x + w - r, y + r, -90], [x + w - r, y + h - r, 0], [x + r, y + h - r, 90], [x + r, y + r, 180]];
  for (const [ox, oy, a0] of c) for (let i = 0; i <= seg; i++) { const a = ((a0 + (i / seg) * 90) * Math.PI) / 180; out.push(ox + Math.cos(a) * r, oy + Math.sin(a) * r); }
  return out;
}
