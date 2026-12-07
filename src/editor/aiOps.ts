/** Glue between the Editor and the image engine: AI inpainting and AI background generation. */
import type { CatalogModel, GenParams, StudioApi } from '../types/studio';
import { bestGenSize } from '../design/formats';
import { imageUrl } from '../services/studio';
import { loadImage } from '../utils/images';
import type { EditorController } from './controller';
import { makeCanvas } from './doc';
import { cropMask, inpaintMasks, planInpaint, REMOVE_PROMPT } from './inpaint';
import type { Mask } from './pixels';

const maskPng = (m: Mask, tw: number, th: number): string => {
  const src = makeCanvas(m.w, m.h), sx = src.getContext('2d')!, id = sx.createImageData(m.w, m.h);
  for (let i = 0; i < m.data.length; i++) { id.data[i * 4] = id.data[i * 4 + 1] = id.data[i * 4 + 2] = m.data[i] > 127 ? 255 : 0; id.data[i * 4 + 3] = 255; }
  sx.putImageData(id, 0, 0);
  const c = makeCanvas(tw, th), x = c.getContext('2d')!; x.imageSmoothingEnabled = false; x.drawImage(src, 0, 0, tw, th);
  return c.toDataURL('image/png');
};
const softMaskCanvas = (m: Mask): HTMLCanvasElement => {
  const c = makeCanvas(m.w, m.h), x = c.getContext('2d')!, id = x.createImageData(m.w, m.h);
  for (let i = 0; i < m.data.length; i++) { id.data[i * 4] = id.data[i * 4 + 1] = id.data[i * 4 + 2] = 255; id.data[i * 4 + 3] = m.data[i]; }
  x.putImageData(id, 0, 0); return c;
};

export interface InpaintOptions { modelId: string; prompt: string; remove: boolean; strength: number; grow: number; feather: number; steps?: number }

export async function runInpaint(ctl: EditorController, api: StudioApi, model: CatalogModel, o: InpaintOptions): Promise<{ ok: boolean; error?: string; layerId?: string }> {
  const mask = ctl.inpaintMask; if (!mask) return { ok: false, error: 'Paint over the area you want to change first.' };
  const plan = planInpaint(mask); if (!plan) return { ok: false, error: 'Paint over the area you want to change first.' };
  const { send, paste } = inpaintMasks(mask, o.grow, o.feather);
  // 1. what the model sees: the finished picture around the painted area, scaled to a model-friendly size
  const comp = ctl.recompose(), crop = makeCanvas(plan.tw, plan.th), cx = crop.getContext('2d')!;
  cx.imageSmoothingQuality = 'high'; cx.drawImage(comp, plan.x, plan.y, plan.w, plan.h, 0, 0, plan.tw, plan.th);
  const prompt = (o.remove ? REMOVE_PROMPT : o.prompt).trim();
  if (!prompt) return { ok: false, error: 'Describe what should appear in the painted area.' };
  const params: GenParams = {
    mode: 'img2img', prompt, negative: o.remove ? 'object, person, text, watermark, artifacts' : '', width: plan.tw, height: plan.th,
    steps: o.steps ?? model.defaults.steps, cfg: model.defaults.cfg, sampler: model.defaults.sampler, seed: -1, count: 1,
    strength: o.remove ? Math.max(o.strength, 0.95) : o.strength,
    initImage: crop.toDataURL('image/png'), maskImage: maskPng(cropMask(send, plan), plan.tw, plan.th),
  };
  const r = await api.generate.start({ modelId: model.id, params });
  if (!r.ok || !r.items?.length) return { ok: false, error: r.cancelled ? 'Cancelled.' : r.error || 'The engine did not return a picture.' };
  // 2. paste back: new pixels only inside the (feathered) mask, everything else stays untouched underneath
  const img = await loadImage(imageUrl(r.items[0].id));
  const out = makeCanvas(plan.w, plan.h), ox = out.getContext('2d')!;
  ox.imageSmoothingQuality = 'high'; ox.drawImage(img, 0, 0, plan.w, plan.h);
  ox.globalCompositeOperation = 'destination-in'; ox.drawImage(softMaskCanvas(cropMask(paste, plan)), 0, 0);
  const L = ctl.doc.addImage(out, o.remove ? 'AI remove' : 'AI edit', 'image', false);
  L.cx = plan.x + plan.w / 2; L.cy = plan.y + plan.h / 2;
  // keep the new layer on top so it is visible
  ctl.doc.reorder(L.id, ctl.doc.layers.length); ctl.doc.activeId = L.id;
  ctl.doc.commit('AI inpaint'); ctl.markDirty(); ctl.emit();
  return { ok: true, layerId: L.id };
}

export interface GenLayerOptions { modelId: string; prompt: string; behind: boolean; steps?: number }
export async function runGenerateLayer(ctl: EditorController, api: StudioApi, model: CatalogModel, o: GenLayerOptions): Promise<{ ok: boolean; error?: string }> {
  if (!o.prompt.trim()) return { ok: false, error: 'Describe the picture to create.' };
  const size = bestGenSize(ctl.doc.w, ctl.doc.h, Math.min(1024, Math.max(512, model.defaults.width)));
  const params: GenParams = { mode: 'txt2img', prompt: o.prompt.trim(), negative: '', width: size.width, height: size.height, steps: o.steps ?? model.defaults.steps, cfg: model.defaults.cfg, sampler: model.defaults.sampler, seed: -1, count: 1 };
  const r = await api.generate.start({ modelId: model.id, params });
  if (!r.ok || !r.items?.length) return { ok: false, error: r.cancelled ? 'Cancelled.' : r.error || 'The engine did not return a picture.' };
  const img = await loadImage(imageUrl(r.items[0].id));
  const active = ctl.doc.activeId;
  if (o.behind) { ctl.doc.activeId = null; }
  const L = ctl.doc.addCover(img, o.behind ? 'AI background' : 'AI image');
  if (o.behind) { ctl.doc.reorder(L.id, 0); ctl.doc.activeId = active ?? L.id; } 
  ctl.doc.commit('AI image layer'); ctl.markDirty(); ctl.emit();
  return { ok: true };
}

export { planExpand, expandMask, type ExpandSide, type ExpandPlan } from './outpaint';
