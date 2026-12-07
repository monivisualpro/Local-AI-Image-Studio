/** Regional prompts with real masks: each region is a rectangle or ellipse (stored as fractions of the picture so it survives resizing) with its
 *  own prompt. Applying them repaints each region in turn through the existing region-fill path (image-to-image with a mask), blending the
 *  result back only inside the shape. Pure helpers here; the engine call lives in applyRegions below. */
import type { CatalogModel, StudioApi } from '../types/studio';
import { newMask, type Mask } from '../editor/pixels.ts';

export type RegionShape = 'rect' | 'ellipse';
export interface Region { id: string; x: number; y: number; w: number; h: number; shape: RegionShape; prompt: string }
export const MAX_REGIONS = 6, MIN_FRACTION = 0.04;
const clamp01 = (v: number) => Math.min(1, Math.max(0, v));

/** Normalises a drag (any two corners, may be outside the picture) to a region; null if it is too small to be a deliberate area. */
export function regionFromDrag(x0: number, y0: number, x1: number, y1: number, shape: RegionShape = 'rect', id = ''): Region | null {
  const l = clamp01(Math.min(x0, x1)), t = clamp01(Math.min(y0, y1)), r = clamp01(Math.max(x0, x1)), b = clamp01(Math.max(y0, y1));
  if (r - l < MIN_FRACTION || b - t < MIN_FRACTION) return null;
  return { id, x: l, y: t, w: r - l, h: b - t, shape, prompt: '' };
}
/** 255 inside the shape, 0 outside, at the picture's pixel size. */
export function regionMask(r: Pick<Region, 'x' | 'y' | 'w' | 'h' | 'shape'>, W: number, H: number): Mask {
  const m = newMask(W, H), x0 = Math.floor(r.x * W), y0 = Math.floor(r.y * H), x1 = Math.min(W, Math.ceil((r.x + r.w) * W)), y1 = Math.min(H, Math.ceil((r.y + r.h) * H));
  const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, rx = Math.max(0.5, (x1 - x0) / 2), ry = Math.max(0.5, (y1 - y0) / 2);
  for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
    if (r.shape === 'ellipse') { const dx = (x + 0.5 - cx) / rx, dy = (y + 0.5 - cy) / ry; if (dx * dx + dy * dy > 1) continue; }
    m.data[y * W + x] = 255;
  }
  return m;
}
/** What is sent for one region: its own description first, then the overall scene so style and lighting stay consistent. */
export const regionPrompt = (scene: string, region: string): string => { const r = region.trim().replace(/[.,\s]+$/, ''), s = scene.trim().replace(/[.,\s]+$/, ''); return !r ? '' : s ? `${r}, ${s}` : r; };
/** Regions that can be run: have a prompt. Returned in the order they were drawn (later ones paint over earlier ones where they overlap). */
export const runnable = (rs: Region[]): Region[] => rs.filter(r => r.prompt.trim());

/** Repaints each runnable region of `base` in turn. Returns the final canvas; stops at the first failure with a message naming the region. */
export async function applyRegions(api: StudioApi, model: CatalogModel, base: HTMLCanvasElement, regions: Region[], o: { scene: string; strength?: number; negative?: string; onProgress?: (i: number, n: number) => void; fill: typeof import('../editor/regionFill').fillRegion }): Promise<{ ok: true; canvas: HTMLCanvasElement } | { ok: false; error: string }> {
  const todo = runnable(regions); if (!todo.length) return { ok: false, error: 'Draw at least one area and describe it.' };
  const cur = document.createElement('canvas'); cur.width = base.width; cur.height = base.height; cur.getContext('2d')!.drawImage(base, 0, 0);
  for (let i = 0; i < todo.length; i++) {
    o.onProgress?.(i + 1, todo.length);
    const r = await o.fill(api, model, { image: cur, mask: regionMask(todo[i], cur.width, cur.height), prompt: regionPrompt(o.scene, todo[i].prompt), negative: o.negative, strength: o.strength ?? 0.85, grow: 4, feather: Math.max(4, Math.round(Math.min(cur.width, cur.height) * 0.012)) });
    if (!r.ok) return { ok: false, error: `Area ${i + 1} of ${todo.length}: ${r.error}` };
    cur.getContext('2d')!.drawImage(r.patch.canvas, r.patch.x, r.patch.y);
  }
  return { ok: true, canvas: cur };
}
