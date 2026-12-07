/** Planning for AI inpainting: crop around the painted area, run the model on that crop, paste back inside the mask only. */
import { type Mask, blurMask, maskBounds, morphMask, newMask } from './pixels.ts';

export interface InpaintPlan { x: number; y: number; w: number; h: number; tw: number; th: number }   // crop in document pixels, target size for the model

const snap64 = (v: number) => Math.max(256, Math.round(v / 64) * 64);

/**
 * Picks a crop that has enough surrounding context (so the result matches the scene) and a model size
 * (multiples of 64, long side <= maxSide). Returns null when the mask is empty.
 */
export function planInpaint(mask: Mask, o: { context?: number; maxSide?: number; minSide?: number } = {}): InpaintPlan | null {
  const b = maskBounds(mask, 8); if (!b) return null;
  const context = o.context ?? 0.6, maxSide = o.maxSide ?? 1024, minSide = o.minSide ?? 512;
  const pad = Math.max(48, Math.round(Math.max(b.w, b.h) * context));
  let x0 = b.x - pad, y0 = b.y - pad, x1 = b.x + b.w + pad, y1 = b.y + b.h + pad;
  // not smaller than minSide (more context for small objects) unless the document itself is smaller
  const grow = (lo: number, hi: number, limit: number) => { const need = Math.min(minSide, limit) - (hi - lo); if (need > 0) { lo -= need / 2; hi += need / 2; } return [lo, hi]; };
  [x0, x1] = grow(x0, x1, mask.w); [y0, y1] = grow(y0, y1, mask.h);
  // keep inside the document by shifting, then clamp
  const shift = (lo: number, hi: number, limit: number) => { if (lo < 0) { hi -= lo; lo = 0; } if (hi > limit) { lo -= hi - limit; hi = limit; } return [Math.max(0, lo), Math.min(limit, hi)]; };
  [x0, x1] = shift(x0, x1, mask.w); [y0, y1] = shift(y0, y1, mask.h);
  const w = Math.round(x1 - x0), h = Math.round(y1 - y0), x = Math.round(x0), y = Math.round(y0);
  const s = Math.min(1, maxSide / Math.max(w, h));
  return { x, y, w, h, tw: snap64(w * s), th: snap64(h * s) };
}

/** Mask sent to the model (hard, slightly grown) and the soft mask used for pasting back (feathered). */
export function inpaintMasks(mask: Mask, grow: number, feather: number): { send: Mask; paste: Mask } {
  const send = grow ? morphMask(mask, grow) : mask;
  const paste = feather ? blurMask(send, feather) : send;
  return { send, paste };
}

/** Crop a mask to a plan rectangle. */
export function cropMask(m: Mask, p: { x: number; y: number; w: number; h: number }): Mask {
  const o = newMask(p.w, p.h);
  for (let y = 0; y < p.h; y++) for (let x = 0; x < p.w; x++) {
    const sx = p.x + x, sy = p.y + y; if (sx >= 0 && sy >= 0 && sx < m.w && sy < m.h) o.data[y * p.w + x] = m.data[sy * m.w + sx];
  }
  return o;
}

export const REMOVE_PROMPT = 'clean empty background, seamless natural continuation of the surrounding scene, same lighting, texture and colours, no objects, no text';
