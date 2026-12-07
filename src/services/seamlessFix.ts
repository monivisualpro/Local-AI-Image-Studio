/** "Make seamless tile" for a picture in the gallery, using only what the engine already does (image-to-image with a mask):
 *  roll by half -> repaint the cross where the old joins now sit -> blend back -> roll back -> save as a new gallery picture.
 *  This is a repaint of the seams by the same model, not an engine tiling mode: results depend on the model and seed. */
import { studio, imageUrl } from './studio';
import { loadImage, urlToDataUrl } from '../utils/images';
import { compositeMasked, rollRgba, seamCrossMask, type Rgba } from './seamlessMath';
import type { CatalogModel, GalleryItem } from '../types/studio';

export const SEAMLESS_MAX_SIDE = 2048;
export const seamlessModel = (models: CatalogModel[], item: GalleryItem): CatalogModel | undefined => {
  const ok = (m: CatalogModel) => m.state === 'installed' && m.tasks.includes('img2img');
  return models.find(m => m.id === item.modelId && ok(m)) || models.find(ok);
};
const toRgba = (img: CanvasImageSource, w: number, h: number): Rgba => { const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d')!; g.drawImage(img, 0, 0, w, h); const d = g.getImageData(0, 0, w, h); return { data: d.data, width: w, height: h }; };
const toUrl = (im: Rgba): string => { const c = document.createElement('canvas'); c.width = im.width; c.height = im.height; c.getContext('2d')!.putImageData(new ImageData(new Uint8ClampedArray(im.data), im.width, im.height), 0, 0); return c.toDataURL('image/png'); };
const maskUrl = (m: Uint8Array, w: number, h: number): string => { const d = new Uint8ClampedArray(w * h * 4); for (let i = 0; i < m.length; i++) d.set([m[i], m[i], m[i], 255], i * 4); return toUrl({ data: d, width: w, height: h }); };

export async function makeSeamless(item: GalleryItem, model: CatalogModel, opt: { strength?: number; band?: number } = {}): Promise<GalleryItem> {
  if (!studio) throw new Error('Making a seamless tile needs the desktop app.');
  if (Math.max(item.width, item.height) > SEAMLESS_MAX_SIDE) throw new Error(`This picture is larger than ${SEAMLESS_MAX_SIDE} px on its longest side. Make the tile at the original size first, then upscale it.`);
  const band = opt.band ?? 0.3, w = item.width, h = item.height;
  const src = await loadImage(await urlToDataUrl(imageUrl(item.id)));
  const orig = toRgba(src, w, h), rolled = rollRgba(orig, w >> 1, h >> 1), mask = seamCrossMask(w, h, band);
  const res = await studio.generate.start({ modelId: model.id, params: {
    mode: 'img2img', prompt: item.prompt, negative: item.negative || '', width: w, height: h, steps: item.steps, cfg: item.cfg, sampler: item.sampler, seed: item.seed, count: 1,
    strength: opt.strength ?? 0.8, initImage: toUrl(rolled), maskImage: maskUrl(mask, w, h),
  } });
  if (res.cancelled) throw new Error('Cancelled.');
  if (!res.ok || !res.items?.length) throw new Error(res.error || 'The model returned no picture.');
  const gen = toRgba(await loadImage(await urlToDataUrl(imageUrl(res.items[0].id))), w, h);   // scaled to the original size if the engine rounded the size
  const blended = compositeMasked(rolled, gen, mask, Math.round(Math.min(w, h) * band * 0.08));
  const saved = await studio.editor.save({ dataUrl: toUrl(rollRgba(blended, -(w >> 1), -(h >> 1))), prompt: `${item.prompt} (seamless tile)` });
  if (!saved.ok || !saved.item) throw new Error(saved.error || 'Could not save the tile.');
  return saved.item;
}
