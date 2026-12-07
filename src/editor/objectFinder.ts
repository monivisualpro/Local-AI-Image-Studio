/**
 * "Mask All Objects": finds every distinct object in a picture by asking the segmentation model (Segment Anything) what is at a grid
 * of points, keeping confident masks of a sensible size and dropping duplicates. Pure logic (the model is passed in), so it is
 * tested in Node with a stand-in model (tests/objectfinder.test.mjs).
 */
import type { Mask } from './pixels.ts';

export interface FinderModel { segment(img: { data: Uint8ClampedArray | Uint8Array; width: number; height: number }, p: { points: { x: number; y: number; fg: boolean }[] }): Promise<{ mask: Mask; score: number }> }
export interface FinderOptions { grid?: number; minScore?: number; minArea?: number; maxArea?: number; maxIou?: number; maxObjects?: number; onProgress?: (done: number, total: number) => void; shouldStop?: () => boolean }
export interface FoundObject { mask: Mask; score: number; area: number; cx: number; cy: number }

const on = (v: number) => v > 127;
export function maskArea(m: Mask): number { let n = 0; for (let i = 0; i < m.data.length; i++) if (on(m.data[i])) n++; return n; }
export function maskIou(a: Mask, b: Mask): number {
  let i = 0, u = 0; for (let k = 0; k < a.data.length; k++) { const x = on(a.data[k]), y = on(b.data[k]); if (x && y) i++; if (x || y) u++; }
  return u ? i / u : 0;
}
/** True when `a` is almost completely inside `b` (or the other way round): the same object seen at a different level. */
export function mostlyInside(a: Mask, b: Mask, frac = 0.92): boolean {
  let inA = 0, both = 0; for (let k = 0; k < a.data.length; k++) if (on(a.data[k])) { inA++; if (on(b.data[k])) both++; }
  return inA > 0 && both / inA >= frac;
}

export async function findObjects(model: FinderModel, img: { data: Uint8ClampedArray | Uint8Array; width: number; height: number }, o: FinderOptions = {}): Promise<FoundObject[]> {
  const g = Math.max(2, Math.min(16, o.grid ?? 6)), W = img.width, H = img.height, total = W * H;
  const minScore = o.minScore ?? 0.8, minArea = (o.minArea ?? 0.004) * total, maxArea = (o.maxArea ?? 0.85) * total, maxIou = o.maxIou ?? 0.6, cap = o.maxObjects ?? 24;
  const kept: FoundObject[] = []; let done = 0;
  scan: for (let gy = 0; gy < g; gy++) for (let gx = 0; gx < g; gx++) {
    if (o.shouldStop?.()) return kept;
    const x = Math.round(((gx + 0.5) / g) * W), y = Math.round(((gy + 0.5) / g) * H); o.onProgress?.(done++, g * g);
    // a point already inside an object we kept would only find that object again
    if (kept.some(k => on(k.mask.data[Math.min(H - 1, y) * W + Math.min(W - 1, x)]))) continue;
    const r = await model.segment(img, { points: [{ x, y, fg: true }] });
    if (r.score < minScore) continue;
    const area = maskArea(r.mask); if (area < minArea || area > maxArea) continue;
    if (kept.some(k => maskIou(k.mask, r.mask) > maxIou || mostlyInside(r.mask, k.mask) || mostlyInside(k.mask, r.mask))) continue;
    let sx = 0, sy = 0, n = 0; for (let k = 0; k < r.mask.data.length; k++) if (on(r.mask.data[k])) { sx += k % W; sy += (k / W) | 0; n++; }
    kept.push({ mask: r.mask, score: r.score, area, cx: sx / n, cy: sy / n });
    if (kept.length >= cap) break scan;
  }
  o.onProgress?.(g * g, g * g);
  return kept.sort((a, b) => b.area - a.area);
}
