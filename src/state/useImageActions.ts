import { useCallback } from 'react';
import { studio, imageUrl } from '../services/studio';
import { urlToDataUrl } from '../utils/images';
import { useStudio } from './StudioContext';
import type { GalleryItem } from '../types/studio';

/** The things you can do with any generated image, shared by the Create page and the Gallery. */
export function useImageActions() {
  const { sendToCreate, sendToDesign, toast } = useStudio();

  const useAsInput = useCallback(async (item: GalleryItem, mode: 'img2img' | 'edit' = 'img2img') => {
    try {
      const dataUrl = await urlToDataUrl(imageUrl(item.id));
      sendToCreate({ mode, modelId: item.modelId, initImage: dataUrl, refImages: [dataUrl], params: { width: item.width, height: item.height } });
    } catch { toast('Could not open that image.', 'error'); }
  }, [sendToCreate, toast]);

  const reuseSettings = useCallback((item: GalleryItem) => {
    sendToCreate({
      mode: item.mode === 'edit' ? 'txt2img' : item.mode === 'img2img' ? 'txt2img' : 'txt2img', modelId: item.modelId,
      params: { prompt: item.prompt, negative: item.negative, width: item.width, height: item.height, steps: item.steps, cfg: item.cfg, sampler: item.sampler, seed: item.seed, strength: item.strength ?? undefined },
    });
  }, [sendToCreate]);

  const openInDesign = useCallback((item: GalleryItem) => { sendToDesign({ item }); }, [sendToDesign]);

  const favorite = useCallback(async (item: GalleryItem) => { await studio?.gallery.favorite({ id: item.id, value: !item.favorite }); }, []);
  const exportImage = useCallback(async (item: GalleryItem) => { const p = await studio?.gallery.export(item.id); if (p) toast(`Saved to ${p}`, 'ok'); }, [toast]);
  const reveal = useCallback((item: GalleryItem) => { void studio?.gallery.reveal(item.id); }, []);
  const remove = useCallback(async (items: GalleryItem[]) => { await studio?.gallery.remove({ ids: items.map(i => i.id) }); }, []);
  const copyPrompt = useCallback(async (item: GalleryItem) => { await navigator.clipboard.writeText(item.prompt); toast('Prompt copied.', 'ok'); }, [toast]);

  return { useAsInput, openInDesign, reuseSettings, favorite, exportImage, reveal, remove, copyPrompt };
}
