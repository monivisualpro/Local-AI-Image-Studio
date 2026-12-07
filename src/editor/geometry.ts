/** Layer transform maths (document space, y down). Pure. */
export interface Xf { cx: number; cy: number; sx: number; sy: number; rot: number }
export interface Pt { x: number; y: number }
export type Handle = 'nw' | 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w';

export const HANDLE_DIR: Record<Handle, [number, number]> = { nw: [-1, -1], n: [0, -1], ne: [1, -1], e: [1, 0], se: [1, 1], s: [0, 1], sw: [-1, 1], w: [-1, 0] };

const rotate = (p: Pt, a: number): Pt => ({ x: p.x * Math.cos(a) - p.y * Math.sin(a), y: p.x * Math.sin(a) + p.y * Math.cos(a) });

/** Content (pixel) coordinates -> document coordinates. */
export function localToDoc(t: Xf, cw: number, ch: number, p: Pt): Pt {
  const r = rotate({ x: (p.x - cw / 2) * t.sx, y: (p.y - ch / 2) * t.sy }, t.rot);
  return { x: t.cx + r.x, y: t.cy + r.y };
}
export function docToLocal(t: Xf, cw: number, ch: number, p: Pt): Pt {
  const r = rotate({ x: p.x - t.cx, y: p.y - t.cy }, -t.rot);
  return { x: r.x / (t.sx || 1e-9) + cw / 2, y: r.y / (t.sy || 1e-9) + ch / 2 };
}
export const corners = (t: Xf, cw: number, ch: number): Pt[] => [{ x: 0, y: 0 }, { x: cw, y: 0 }, { x: cw, y: ch }, { x: 0, y: ch }].map(p => localToDoc(t, cw, ch, p));

export function boundsOf(pts: Pt[]) {
  const xs = pts.map(p => p.x), ys = pts.map(p => p.y);
  const x = Math.min(...xs), y = Math.min(...ys);
  return { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y };
}

export const hitLayer = (t: Xf, cw: number, ch: number, p: Pt): boolean => {
  const l = docToLocal(t, cw, ch, p);
  return l.x >= 0 && l.y >= 0 && l.x < cw && l.y < ch;
};

export function handlePoint(t: Xf, cw: number, ch: number, h: Handle): Pt {
  const [hx, hy] = HANDLE_DIR[h];
  return localToDoc(t, cw, ch, { x: cw / 2 + (hx * cw) / 2, y: ch / 2 + (hy * ch) / 2 });
}
export function rotateHandlePoint(t: Xf, cw: number, ch: number, offset: number): Pt {
  const top = handlePoint(t, cw, ch, 'n');
  const dir = rotate({ x: 0, y: -Math.sign(t.sy || 1) }, t.rot);
  return { x: top.x + dir.x * offset, y: top.y + dir.y * offset };
}

/** Resize by dragging a handle. `anchorCenter` scales around the centre (Alt), `keepAspect` locks the ratio (corners). */
export function resizeByHandle(t: Xf, cw: number, ch: number, h: Handle, pointer: Pt, keepAspect: boolean, anchorCenter = false): Xf {
  const [hx, hy] = HANDLE_DIR[h];
  const center: Pt = { x: t.cx, y: t.cy };
  const anchor = anchorCenter ? center : localToDoc(t, cw, ch, { x: cw / 2 - (hx * cw) / 2, y: ch / 2 - (hy * ch) / 2 });
  const v = rotate({ x: pointer.x - anchor.x, y: pointer.y - anchor.y }, -t.rot);   // anchor -> pointer in the layer's axes
  const span = anchorCenter ? 0.5 : 1;                                                // anchor->handle covers half the content when scaling from the centre
  let sx = t.sx, sy = t.sy;
  if (hx) sx = v.x / (hx * cw * span);
  if (hy) sy = v.y / (hy * ch * span);
  if (keepAspect && hx && hy) {
    const ox = t.sx * hx * cw * span, oy = t.sy * hy * ch * span;
    const f = (v.x * ox + v.y * oy) / (ox * ox + oy * oy || 1);
    sx = t.sx * f; sy = t.sy * f;
  }
  if (Math.abs(sx) < 0.01) sx = 0.01 * (Math.sign(sx) || 1);
  if (Math.abs(sy) < 0.01) sy = 0.01 * (Math.sign(sy) || 1);
  if (anchorCenter) return { ...t, sx, sy };
  const nv = { x: hx ? sx * hx * cw : 0, y: hy ? sy * hy * ch : 0 };
  const off = rotate({ x: nv.x / 2, y: nv.y / 2 }, t.rot);
  return { ...t, sx, sy, cx: anchor.x + off.x, cy: anchor.y + off.y };
}

export function rotateTo(t: Xf, pointer: Pt, snap = false): Xf {
  let a = Math.atan2(pointer.y - t.cy, pointer.x - t.cx) + Math.PI / 2;
  if (snap) { const s = Math.PI / 12; a = Math.round(a / s) * s; }
  return { ...t, rot: a };
}

/** Axis-aligned bounds of the layer in document space. */
export const layerBounds = (t: Xf, cw: number, ch: number) => boundsOf(corners(t, cw, ch));

/** Fit a content size inside a document, centred, never upscaling beyond `max` (1 = original size). */
export function fitInside(cw: number, ch: number, dw: number, dh: number, max = 1): Xf {
  const s = Math.min(max, dw / cw, dh / ch);
  return { cx: dw / 2, cy: dh / 2, sx: s, sy: s, rot: 0 };
}
