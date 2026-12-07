import React, { useEffect, useRef, useState } from 'react';
import { imageUrl } from '../services/studio';
import type { GalleryItem } from '../types/studio';
import { Button, Chip } from './ui';
import { useStudio } from '../state/StudioContext';
import { useImageActions } from '../state/useImageActions';
import { UpscaleDialog } from './UpscaleDialog';
import { ZoomView } from './ZoomView';
import { RegionsDialog } from './RegionsDialog';
import { makeSeamless, seamlessModel } from '../services/seamlessFix';

interface Props {
  items: GalleryItem[];
  index: number;
  onIndex: (i: number) => void;
  onClose: () => void;
  onChanged?: () => void;
}

/** Full-size viewer with the generation details and every action. */
export const Lightbox: React.FC<Props> = ({ items, index, onIndex, onClose, onChanged }) => {
  const item = items[index];
  const act = useImageActions();
  const { sendToEditor, models, toast } = useStudio();
  const [tiling, setTiling] = useState(false);
  const [regOpen, setRegOpen] = useState(false);
  const [upOpen, setUpOpen] = useState(false);
  const imgRef = useRef<HTMLImageElement>(null);

  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if (upOpen || regOpen) return;
      if (e.key === 'Escape') onClose();
      if (e.key === 'ArrowRight' && index < items.length - 1) onIndex(index + 1);
      if (e.key === 'ArrowLeft' && index > 0) onIndex(index - 1);
    };
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, [index, items.length, onClose, onIndex, upOpen, regOpen]);

  if (!item) return null;
  const tileModel = seamlessModel(models, item);
  const doTile = async () => {
    if (!tileModel) return;
    setTiling(true); toast('Repainting the seams… this runs the model once.', 'info');
    try { await makeSeamless(item, tileModel); toast('Seamless tile saved to your gallery as a new picture.', 'ok'); onChanged?.(); }
    catch (e) { toast(e instanceof Error ? e.message : 'Could not make the tile.', 'error'); } finally { setTiling(false); }
  };
  const run = async (fn: () => Promise<unknown> | unknown, close = false) => { await fn(); onChanged?.(); if (close) onClose(); };

  return (
    <div className="fixed inset-0 z-50 bg-black/90 flex" role="dialog" aria-label="Image viewer">
      <div className="flex-1 flex items-center justify-center p-6 relative min-w-0" onMouseDown={e => { if (e.target === e.currentTarget) onClose(); }}>
        <ZoomView className="absolute inset-0" resetKey={item.id} actualScale={() => { const i = imgRef.current; return i && i.naturalWidth && i.clientWidth ? i.naturalWidth / i.clientWidth : null; }}>
          <img ref={imgRef} src={imageUrl(item.id)} alt={item.prompt} draggable={false} style={{ maxWidth: "calc(100% - 3rem)", maxHeight: "calc(100% - 3rem)" }} className="object-contain rounded-[12px] shadow-2xl" />
        </ZoomView>
        {index > 0 && <button onClick={() => onIndex(index - 1)} className="absolute z-20 left-4 top-1/2 -translate-y-1/2 w-10 h-10 rounded-full bg-black/60 text-white text-xl" aria-label="Previous">‹</button>}
        {index < items.length - 1 && <button onClick={() => onIndex(index + 1)} className="absolute z-20 right-4 top-1/2 -translate-y-1/2 w-10 h-10 rounded-full bg-black/60 text-white text-xl" aria-label="Next">›</button>}
        <button onClick={onClose} className="absolute z-20 top-4 left-4 w-9 h-9 rounded-full bg-black/60 text-white text-lg" aria-label="Close">×</button>
      </div>
      <div className="w-[340px] shrink-0 bg-panel border-l border-line p-5 overflow-auto space-y-4">
        <div className="space-y-1.5">
          <div className="text-[10px] uppercase tracking-wide text-white font-semibold">Prompt</div>
          <div className="text-sm text-ink whitespace-pre-wrap break-words">{item.prompt}</div>
          {item.negative && (<><div className="text-[10px] uppercase tracking-wide text-white font-semibold pt-2">Negative</div><div className="text-xs text-dim whitespace-pre-wrap">{item.negative}</div></>)}
        </div>
        <div className="flex flex-wrap gap-1.5">
          <Chip tone="accent">{item.modelName}</Chip>
          <Chip>{item.width}×{item.height}</Chip>
          {item.upscale && <Chip tone="good">upscaled {item.upscale.scale}×</Chip>}
          <Chip>{item.steps} steps</Chip>
          <Chip>CFG {item.cfg}</Chip>
          <Chip>{item.sampler}</Chip>
          <Chip>seed {item.seed}</Chip>
          {item.mode !== 'txt2img' && <Chip tone="warn">{item.mode === 'edit' ? 'edit' : 'img2img'}{item.strength != null ? ` ${item.strength}` : ''}</Chip>}
          {item.seconds > 0 && <Chip>{item.seconds}s</Chip>}
        </div>
        <div className="grid grid-cols-2 gap-2">
          <Button variant="primary" size="sm" onClick={() => { act.reuseSettings(item); onClose(); }}>Reuse settings</Button>
          <Button size="sm" onClick={() => { void act.useAsInput(item, 'img2img'); onClose(); }}>Image → Image</Button>
          <Button size="sm" onClick={() => { void act.useAsInput(item, 'edit'); onClose(); }}>Edit this image</Button>
          <Button size="sm" variant={item.design ? 'primary' : 'ghost'} className="col-span-2" onClick={() => { act.openInDesign(item); onClose(); }}>{item.design ? 'Edit text design' : 'Add text (poster / thumbnail)'}</Button>
          <Button size="sm" className="col-span-2" onClick={() => { sendToEditor({ item }); onClose(); }}>Open in Editor (layers, masks, AI)</Button>
          <Button size="sm" onClick={() => { sendToEditor({ item, action: 'depth' }); onClose(); }} title="Opens the picture in the Editor and starts a depth map (needs the Depth Anything model imported in Models)">Generate depth map</Button>
          <Button size="sm" onClick={() => { sendToEditor({ item, action: 'depth-effects' }); onClose(); }} title="Opens the picture in the Editor with the Depth Map panel at the depth effects">Send to depth effects</Button>
          <Button size="sm" className="col-span-2" onClick={() => { sendToEditor({ item, action: 'mask' }); onClose(); }} title="Opens the picture in the Editor with the Remove Background card, which creates a layer mask">Create mask (cut-out)</Button>
          <Button size="sm" className="col-span-2" onClick={() => setUpOpen(true)}>Upscale (2× – 8×)</Button>
          <Button size="sm" className="col-span-2" data-testid="open-regions" disabled={!tileModel} onClick={() => setRegOpen(true)} title={tileModel ? 'Draw areas on the picture and give each its own prompt' : 'Needs an installed image-to-image model.'}>Regional prompts…</Button>
          <Button size="sm" className="col-span-2" data-testid="make-seamless" disabled={tiling || !tileModel} onClick={() => void doTile()} title={tileModel ? 'The model repaints the cross where the picture would join itself, so the picture repeats without visible seams. A repaint, not a guarantee: check the result tiled.' : 'Needs an installed image-to-image model.'}>{tiling ? 'Making tile…' : 'Make seamless tile'}</Button>
          <Button size="sm" onClick={() => void act.copyPrompt(item)}>Copy prompt</Button>
          <Button size="sm" onClick={() => void run(() => act.favorite(item))}>{item.favorite ? '★ Favourite' : '☆ Favourite'}</Button>
          <Button size="sm" onClick={() => void act.exportImage(item)}>Save as…</Button>
          <Button size="sm" onClick={() => act.reveal(item)}>Show in folder</Button>
          <Button size="sm" variant="danger" onClick={() => { if (window.confirm('Delete this image from your computer?')) void run(() => act.remove([item]), true); }}>Delete</Button>
        </div>
        <div className="text-[11px] text-faint">{new Date(item.createdAt).toLocaleString()} · {(item.bytes / 1048576).toFixed(1)} MB</div>
      </div>
      <RegionsDialog open={regOpen} onClose={() => setRegOpen(false)} item={item} onDone={() => onChanged?.()} />
      <UpscaleDialog open={upOpen} onClose={() => setUpOpen(false)} itemId={item.id} size={{ width: item.width, height: item.height }} onDone={() => onChanged?.()} />
    </div>
  );
};
