/** Pure outpainting geometry (no DOM), shared by the AI panel and unit tests. */
import type { Mask } from './pixels';

/* ------------------------------------------------------------------ outpainting */
export type ExpandSide = 'left' | 'right' | 'top' | 'bottom' | 'all';
export interface ExpandPlan { w: number; h: number; offX: number; offY: number; hole: { x: number; y: number; w: number; h: number } }

/** New canvas size and where the old picture sits, for growing `amount` px on one side (or every side). Pure and tested. */
export function planExpand(w: number, h: number, side: ExpandSide, amount: number, max = 8192): ExpandPlan {
  const a = Math.max(16, Math.round(amount));
  const l = side === 'left' || side === 'all' ? a : 0, r = side === 'right' || side === 'all' ? a : 0;
  const t = side === 'top' || side === 'all' ? a : 0, b = side === 'bottom' || side === 'all' ? a : 0;
  const nw = Math.min(max, w + l + r), nh = Math.min(max, h + t + b);
  return { w: nw, h: nh, offX: l, offY: t, hole: { x: l, y: t, w, h } };
}

/** Mask (white = generate) covering the new border plus a small overlap into the old picture so the seam blends. */
export function expandMask(plan: ExpandPlan, overlap = 24): Mask {
  const m: Mask = { w: plan.w, h: plan.h, data: new Uint8ClampedArray(plan.w * plan.h).fill(255) };
  const { x, y, w, h } = plan.hole;
  const ix0 = x + (x > 0 ? overlap : 0), iy0 = y + (y > 0 ? overlap : 0);
  const ix1 = x + w - (x + w < plan.w ? overlap : 0), iy1 = y + h - (y + h < plan.h ? overlap : 0);
  for (let yy = Math.max(0, iy0); yy < Math.min(plan.h, iy1); yy++) m.data.fill(0, yy * plan.w + Math.max(0, ix0), yy * plan.w + Math.min(plan.w, ix1));
  return m;
}
