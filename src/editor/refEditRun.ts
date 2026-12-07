import type { CatalogModel, StudioApi } from '../types/studio';
import { imageUrl } from '../services/studio';
import { limitSize, loadImage } from '../utils/images';
import type { EditorController } from './controller';
import { buildRefParams, MAX_REFS, refSide, type RefEditOptions } from './refEdit';

/** Sends the pictures to the engine and adds the answer as a new layer that covers the canvas. */
export async function runRefEdit(ctl: EditorController, api: StudioApi, model: CatalogModel, o: RefEditOptions): Promise<{ ok: boolean; error?: string }> {
  if (!o.refs.length) return { ok: false, error: 'Add at least one picture.' };
  if (!o.prompt.trim()) return { ok: false, error: 'Describe what to do with the pictures.' };
  if (!model.tasks.includes('edit')) return { ok: false, error: `${model.name} cannot edit with reference pictures.` };
  const refs = o.refs.slice(0, MAX_REFS);
  const first = await loadImage(refs[0].dataUrl);
  const data = await Promise.all(refs.map(r => limitSize(r.dataUrl, refSide(refs.length))));
  const params = buildRefParams(model, o, first.naturalWidth, first.naturalHeight, data);
  const r = await api.generate.start({ modelId: model.id, params });
  if (!r.ok || !r.items?.length) return { ok: false, error: r.cancelled ? 'Cancelled.' : r.error || 'The engine did not return a picture.' };
  const img = await loadImage(imageUrl(r.items[0].id));
  const L = ctl.doc.addCover(img, 'AI reference edit');
  ctl.doc.activeId = L.id;
  ctl.doc.commit('Edit with references'); ctl.markDirty(); ctl.emit();
  return { ok: true };
}
