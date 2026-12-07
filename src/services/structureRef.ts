/** Structure reference for Create: a picture's edge lines are turned into a clean line drawing and handed to an editing-capable
 *  model as a layout guide, with prompt wording telling it to follow those lines. This is NOT a ControlNet / depth adapter: the model
 *  only sees a picture and a sentence, so how strictly it keeps the layout varies. Edge detection runs locally (Sobel). Pure. */
import { edgeMap } from '../editor/edges.ts';
import { STYLE_MAX } from './styleRef.ts';

/** Black lines on white. The strongest `keep` fraction of pixels (after a one-pixel thinning-free threshold) become lines; flat pictures give a blank sheet. */
export function edgesToLineDrawing(rgba: Uint8ClampedArray | Uint8Array, w: number, h: number, keep = 0.08): Uint8ClampedArray {
  const m = edgeMap(rgba, w, h), sorted = Float32Array.from(m.mag).sort();
  const peak = sorted[sorted.length - 1] || 0;
  const cut = peak < 24 ? Infinity : Math.max(24, sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * (1 - Math.min(0.5, Math.max(0.01, keep)))))]);
  const out = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < w * h; i++) { const v = m.mag[i] >= cut ? 0 : 255; out[i * 4] = out[i * 4 + 1] = out[i * 4 + 2] = v; out[i * 4 + 3] = 255; }
  return out;
}
const names = (from: number, n: number) => (n === 1 ? `image ${from}` : n === 2 ? `image ${from} and image ${from + 1}` : Array.from({ length: n }, (_, i) => `image ${from + i}`).slice(0, n - 1).join(', ') + ` and image ${from + n - 1}`);
/** Prompt for any mix of one structure picture (always image 1) and up to STYLE_MAX style pictures (the following images). */
export function refPrompt(prompt: string, opts: { structure: boolean; styleCount: number }): string {
  const p = prompt.trim(), s = Math.min(opts.styleCount, STYLE_MAX);
  if (!opts.structure && s < 1) return p;
  const start = opts.structure ? 2 : 1;
  const parts: string[] = [];
  if (opts.structure) parts.push('Image 1 is a black-on-white line drawing that shows the layout. Follow its lines closely: keep the same shapes, proportions, positions and overall composition, and paint the finished picture over them. Do not draw the lines themselves.');
  if (s > 0) parts.push(`Paint it in the visual style of ${names(start, s)}: same colour palette, lighting, texture and rendering technique. Do not copy the subject, people or composition of ${s === 1 ? 'that picture' : 'those pictures'}.`);
  return `${parts.join(' ')} New picture: ${p}`;
}
