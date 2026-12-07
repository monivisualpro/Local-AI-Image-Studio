/**
 * Region fill: the engine room behind Generative Fill, Inpainting, Outpainting and the Create tab's
 * "Change an area" / "Expand picture". It knows nothing about the editor: give it a picture, a mask and a prompt,
 * and it returns a patch (already feathered to the mask) plus where it belongs. The same code serves the editor and Create.
 */
import type { CatalogModel, GenParams, StudioApi } from '../types/studio';
import { imageUrl } from '../services/studio';
import { loadImage } from '../utils/images';
import { makeCanvas } from './doc';
import type { Mask } from './pixels';
import { cropMask, inpaintMasks, planInpaint } from './inpaint';

export function softMask(m: Mask): HTMLCanvasElement {
  const c = makeCanvas(m.w, m.h), x = c.getContext('2d')!;
  const id = x.createImageData(m.w, m.h);
  for (let i = 0; i < m.data.length; i++) { id.data[i * 4] = 255; id.data[i * 4 + 3] = m.data[i]; }
  x.putImageData(id, 0, 0); return c;
}

export function maskToPng(m: Mask, tw: number, th: number): string {
  const src = makeCanvas(m.w, m.h), sx = src.getContext('2d')!;
  const id = sx.createImageData(m.w, m.h);
  for (let i = 0; i < m.data.length; i++) { id.data[i * 4] = id.data[i * 4 + 1] = id.data[i * 4 + 2] = m.data[i] > 127 ? 255 : 0; id.data[i * 4 + 3] = 255; }
  sx.putImageData(id, 0, 0);
  const c = makeCanvas(tw, th), x = c.getContext('2d')!; x.imageSmoothingEnabled = false; x.drawImage(src, 0, 0, tw, th);
  return c.toDataURL('image/png');
}

export interface RegionFillInput {
  /** The picture to work on (full size). */
  image: HTMLCanvasElement;
  /** Same size as `image`; 255 = change this. */
  mask: Mask;
  prompt: string;
  negative?: string;
  strength?: number;
  grow?: number;
  feather?: number;
}
export interface RegionPatch { canvas: HTMLCanvasElement; x: number; y: number }
export type RegionFillResult = { ok: true; patch: RegionPatch } | { ok: false; error: string };

export async function fillRegion(api: StudioApi, model: CatalogModel, o: RegionFillInput): Promise<RegionFillResult> {
  if (o.mask.w !== o.image.width || o.mask.h !== o.image.height) return { ok: false, error: 'The mask does not match the picture.' };
  const plan = planInpaint(o.mask); if (!plan) return { ok: false, error: 'Paint or select an area first.' };
  const prompt = o.prompt.trim(); if (!prompt) return { ok: false, error: 'Describe what should appear in the area.' };
  const { send, paste } = inpaintMasks(o.mask, o.grow ?? 8, o.feather ?? 6);
  const crop = makeCanvas(plan.tw, plan.th), cx = crop.getContext('2d')!;
  cx.imageSmoothingQuality = 'high'; cx.drawImage(o.image, plan.x, plan.y, plan.w, plan.h, 0, 0, plan.tw, plan.th);
  const params: GenParams = {
    mode: 'img2img', prompt, negative: o.negative ?? 'object, person, text, watermark, artifacts', width: plan.tw, height: plan.th,
    steps: model.defaults.steps, cfg: model.defaults.cfg, sampler: model.defaults.sampler, seed: -1, count: 1,
    strength: o.strength ?? 0.6,
    initImage: crop.toDataURL('image/png'),
    maskImage: maskToPng(cropMask(send, plan), plan.tw, plan.th),
  };
  const r = await api.generate.start({ modelId: model.id, params });
  if (!r.ok || !r.items?.length) return { ok: false, error: r.cancelled ? 'Cancelled.' : r.error || 'The engine did not return a picture.' };
  const img = await loadImage(imageUrl(r.items[0].id));
  const out = makeCanvas(plan.w, plan.h), ox = out.getContext('2d')!;
  ox.imageSmoothingQuality = 'high'; ox.drawImage(img, 0, 0, plan.w, plan.h);
  ox.globalCompositeOperation = 'destination-in';
  ox.drawImage(softMask(cropMask(paste, plan)), 0, 0);
  return { ok: true, patch: { canvas: out, x: plan.x, y: plan.y } };
}
