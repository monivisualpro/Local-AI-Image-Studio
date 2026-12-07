import type { CatalogModel, StudioApi } from '../types/studio';
import type { EditorController } from './controller';
import { runFill } from './commands';
import { expandMask, planExpand, type ExpandSide } from './outpaint';

export interface OutpaintOptions { side: ExpandSide; amount: number; prompt: string; strength?: number }

/**
 * Outpainting: grow the canvas, then ask the local model to fill only the new border (plus a small overlap so the seam blends).
 * The generated pixels arrive as a new layer; the original picture is untouched. Undo restores the old canvas size.
 */
export async function runOutpaint(ctl: EditorController, api: StudioApi, model: CatalogModel, o: OutpaintOptions): Promise<{ ok: boolean; error?: string }> {
  if (!o.prompt.trim()) return { ok: false, error: 'Describe what the new area should contain.' };
  if (ctl.doc.layers.length === 0) return { ok: false, error: 'Open or create a picture first.' };
  const plan = planExpand(ctl.doc.w, ctl.doc.h, o.side, o.amount);
  if (plan.w === ctl.doc.w && plan.h === ctl.doc.h) return { ok: false, error: 'The picture is already at the largest size (8192 px).' };
  ctl.expandCanvas(plan.w, plan.h, plan.offX, plan.offY, 'Expand canvas');
  ctl.doc.setSelection(expandMask(plan));
  const r = await runFill(ctl, api, model, { prompt: o.prompt, region: 'selection', strength: o.strength ?? 0.98 });
  ctl.doc.setSelection(null); ctl.emit();
  if (!r.ok) { ctl.undo(); return { ok: false, error: r.error }; }   // fill failed or was cancelled: put the canvas back
  return { ok: true };
}
