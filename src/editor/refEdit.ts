/**
 * Multi-reference editing ("Edit with References"): several pictures + one instruction -> one new picture.
 * Runs on the installed edit models (FLUX.2 [klein], Qwen-Image Edit) through the existing `edit` mode of the image engine.
 * FLUX.3 is NOT runnable locally yet (no open weights and no public API at the time of writing), so it is only
 * described in FUTURE_MODEL_NOTE; nothing here pretends to run it.
 */
import type { CatalogModel, GenParams } from '../types/studio';

export const MAX_REFS = 10;
export const REF_SIDE = 1536;
/** More pictures cost more memory, so each one is sent smaller (the first one stays largest). */
export function refSide(count: number): number { return count <= 4 ? REF_SIDE : count <= 6 ? 1024 : 768; }
/** How many pictures one model takes at once (FLUX.2: 10, Qwen-Image Edit: 3). Unknown models: 4. */
export function maxRefsFor(model?: { maxRefs?: number } | null): number { return Math.min(MAX_REFS, Math.max(1, model?.maxRefs ?? 4)); }
export const REF_MEMORY_NOTE = 'FLUX.2 accepts up to 10 reference pictures in the Black Forest Labs playground (8 through their API). Running 5 or more locally needs a lot of memory; pictures are sent smaller as the count grows. If the engine runs out of memory, use fewer pictures.';

export interface RefImage { id: string; name: string; dataUrl: string }

export interface RefPreset { id: string; label: string; minRefs: number; prompt: string }
/** Wording follows how FLUX.2 edit models are prompted: refer to pictures as "image 1", "image 2", ... */
export const REF_PRESETS: RefPreset[] = [
  { id: 'swap', label: 'Swap the character', minRefs: 2, prompt: 'Replace the person in image 1 with the person from image 2. Keep the pose, clothing, lighting, background and camera angle of image 1.' },
  { id: 'blend', label: 'Blend the images', minRefs: 2, prompt: 'Blend image 1 and image 2 into one natural, coherent picture with consistent lighting, colour and perspective.' },
  { id: 'place', label: 'Place subject in scene', minRefs: 2, prompt: 'Place the subject from image 2 into the scene of image 1. Match the lighting, shadows, scale and perspective of the scene.' },
  { id: 'style', label: 'Copy the style', minRefs: 2, prompt: 'Redraw image 1 in the visual style of image 2 (colours, brush work, texture) but keep the content of image 1.' },
  { id: 'outfit', label: 'Change the outfit', minRefs: 2, prompt: 'Dress the person in image 1 in the outfit shown in image 2. Keep their face, pose and the background.' },
  { id: 'edit', label: 'Edit one image', minRefs: 1, prompt: '' },
];

export const FUTURE_MODEL_NOTE = 'FLUX.3 is not available for local use yet: its weights are not released and there is no public API, so it cannot run in this offline app. When open FLUX.3 weights are published and their licence allows it, they can be added to the model list; nothing is faked here.';

/** Installed models that can edit with several reference pictures. */
export function refModels(models: CatalogModel[]): CatalogModel[] {
  return models.filter(m => m.state === 'installed' && m.tasks.includes('edit'));
}

export function presetById(id: string): RefPreset | undefined { return REF_PRESETS.find(p => p.id === id); }

/** Why the run cannot start (empty string = it can). */
export function refProblem(o: { refs: number; prompt: string; modelReady: boolean; engineReady: boolean; busy: boolean; max?: number }): string {
  if (!o.engineReady) return 'Install the image engine in Models ▸ Environment first.';
  if (!o.modelReady) return 'Download an editing model (FLUX.2 [klein] or Qwen-Image Edit) on the Models page first.';
  if (o.refs < 1) return 'Add at least one picture.';
  const max = o.max ?? MAX_REFS;
  if (o.refs > max) return `This model takes at most ${max} picture${max === 1 ? '' : 's'} at once. Remove ${o.refs - max}.`;
  if (!o.prompt.trim()) return 'Describe what to do with the pictures.';
  if (o.busy) return 'Another AI job is running.';
  return '';
}

/** Mentions of "image N" in the prompt that point at a picture that was not added. */
export function missingRefMentions(prompt: string, count: number): number[] {
  const out = new Set<number>();
  for (const m of prompt.matchAll(/\b(?:image|picture|photo)\s*#?(\d{1,2})\b/gi)) { const n = Number(m[1]); if (n > count || n < 1) out.add(n); }
  return [...out].sort((a, b) => a - b);
}

export function addRefs(list: RefImage[], add: RefImage[], max = MAX_REFS): { list: RefImage[]; dropped: number } {
  const room = Math.max(0, max - list.length);
  return { list: [...list, ...add.slice(0, room)], dropped: Math.max(0, add.length - room) };
}
export function moveRef(list: RefImage[], from: number, to: number): RefImage[] {
  if (from === to || from < 0 || to < 0 || from >= list.length || to >= list.length) return list.slice();
  const n = list.slice(); const [x] = n.splice(from, 1); n.splice(to, 0, x); return n;
}

export interface RefEditOptions { modelId: string; prompt: string; refs: RefImage[]; steps?: number; seed?: number }

export function buildRefParams(model: CatalogModel, o: RefEditOptions, w: number, h: number, refData: string[]): GenParams {
  const size = matchSize(w, h, Math.min(1024, Math.max(512, model.defaults.width)));
  return { mode: 'edit', prompt: o.prompt.trim(), negative: '', width: size.width, height: size.height, steps: o.steps ?? model.defaults.steps, cfg: model.defaults.cfg, sampler: model.defaults.sampler, seed: o.seed ?? -1, count: 1, refImages: refData };
}

/** Same-shape width/height (multiples of 64, at least 256) that fits `maxSide`. */
export function matchSize(srcW: number, srcH: number, maxSide: number): { width: number; height: number } {
  const k = maxSide / Math.max(srcW, srcH);
  const snap = (v: number) => Math.max(256, Math.round((v * k) / 64) * 64);
  return { width: snap(srcW), height: snap(srcH) };
}
