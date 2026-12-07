import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Modal, Button, inputCls, cx } from './ui';
import { useStudio } from '../state/StudioContext';
import { studio, imageUrl } from '../services/studio';
import { loadImage, urlToDataUrl } from '../utils/images';
import { fillRegion } from '../editor/regionFill';
import { MAX_REGIONS, applyRegions, regionFromDrag, runnable, type Region, type RegionShape } from '../services/regions';
import { SEAMLESS_MAX_SIDE, seamlessModel } from '../services/seamlessFix';
import type { GalleryItem } from '../types/studio';

/** Draw areas on a picture, describe what each should become, and the model repaints each area (image-to-image with a mask). */
export const RegionsDialog: React.FC<{ open: boolean; onClose: () => void; item: GalleryItem; onDone?: () => void }> = ({ open, onClose, item, onDone }) => {
  const { models, toast } = useStudio();
  const model = useMemo(() => seamlessModel(models, item), [models, item]);
  const [regions, setRegions] = useState<Region[]>([]);
  const [shape, setShape] = useState<RegionShape>('rect');
  const [scene, setScene] = useState(item.prompt);
  const [strength, setStrength] = useState(0.85);
  const [drag, setDrag] = useState<{ x0: number; y0: number; x1: number; y1: number } | null>(null);
  const [busy, setBusy] = useState('');
  const box = useRef<HTMLDivElement>(null), seq = useRef(0);
  useEffect(() => { if (open) { setRegions([]); setScene(item.prompt); setBusy(''); } }, [open, item.id, item.prompt]);

  const frac = (e: React.PointerEvent) => { const r = box.current!.getBoundingClientRect(); return { x: (e.clientX - r.left) / r.width, y: (e.clientY - r.top) / r.height }; };
  const down = (e: React.PointerEvent) => { if (busy || regions.length >= MAX_REGIONS) return; (e.target as Element).setPointerCapture?.(e.pointerId); const p = frac(e); setDrag({ x0: p.x, y0: p.y, x1: p.x, y1: p.y }); };
  const move = (e: React.PointerEvent) => { if (!drag) return; const p = frac(e); setDrag({ ...drag, x1: p.x, y1: p.y }); };
  const up = () => { if (!drag) return; const r = regionFromDrag(drag.x0, drag.y0, drag.x1, drag.y1, shape, `r${++seq.current}`); setDrag(null); if (r) setRegions(rs => [...rs, r]); };
  const patch = (id: string, p: Partial<Region>) => setRegions(rs => rs.map(r => (r.id === id ? { ...r, ...p } : r)));
  const todo = runnable(regions);
  const tooBig = Math.max(item.width, item.height) > SEAMLESS_MAX_SIDE;
  const blocker = !studio ? 'Needs the desktop app.' : !model ? 'Needs an installed image-to-image model.' : tooBig ? `Pictures larger than ${SEAMLESS_MAX_SIDE} px are not supported here.` : !todo.length ? 'Draw an area on the picture and describe it.' : '';

  const run = async () => {
    if (!studio || !model || blocker) return;
    setBusy('Starting…');
    try {
      const base = await loadImage(await urlToDataUrl(imageUrl(item.id)));
      const c = document.createElement('canvas'); c.width = item.width; c.height = item.height; c.getContext('2d')!.drawImage(base, 0, 0, item.width, item.height);
      const res = await applyRegions(studio, model, c, regions, { scene, strength, fill: fillRegion, onProgress: (i, n) => setBusy(`Repainting area ${i} of ${n}…`) });
      if (!res.ok) { toast(res.error, 'error'); return; }
      const saved = await studio.editor.save({ dataUrl: res.canvas.toDataURL('image/png'), prompt: `${item.prompt} (regions: ${todo.map(r => r.prompt.trim()).join(' | ')})` });
      if (!saved.ok || !saved.item) { toast(saved.error || 'Could not save the result.', 'error'); return; }
      toast(`Saved to your gallery with ${todo.length} repainted area${todo.length > 1 ? 's' : ''}.`, 'ok'); onDone?.(); onClose();
    } catch (e) { toast(e instanceof Error ? e.message : 'Could not repaint the areas.', 'error'); } finally { setBusy(''); }
  };
  const rectStyle = (r: { x: number; y: number; w: number; h: number }, ell: boolean): React.CSSProperties => ({ left: `${r.x * 100}%`, top: `${r.y * 100}%`, width: `${r.w * 100}%`, height: `${r.h * 100}%`, borderRadius: ell ? '50%' : 4 });
  const live = drag ? regionFromDrag(drag.x0, drag.y0, drag.x1, drag.y1, shape) : null;

  return (
    <Modal open={open} onClose={() => { if (!busy) onClose(); }} title="Regional prompts" wide>
      <div className="grid grid-cols-[minmax(0,1fr)_320px] gap-4" data-testid="regions-dialog">
        <div>
          <div ref={box} data-testid="regions-canvas" className="relative inline-block max-w-full select-none touch-none cursor-crosshair" onPointerDown={down} onPointerMove={move} onPointerUp={up}>
            <img src={imageUrl(item.id)} alt="" draggable={false} className="block max-w-full max-h-[62vh] rounded-[10px]" />
            {regions.map((r, i) => <div key={r.id} data-testid={`region-box-${i}`} style={rectStyle(r, r.shape === 'ellipse')} className="absolute border-2 border-accent bg-accent/15 pointer-events-none"><span className="absolute -top-0.5 -left-0.5 bg-accent text-[#080F1C] text-[10px] font-bold px-1 rounded-br">{i + 1}</span></div>)}
            {live && <div style={rectStyle(live, shape === 'ellipse')} className="absolute border-2 border-dashed border-accent pointer-events-none" />}
          </div>
          <div className="text-[11px] text-faint mt-2">Drag on the picture to mark an area (up to {MAX_REGIONS}). Each area is repainted by the model through a mask; the rest of the picture is kept. Later areas paint over earlier ones where they overlap.</div>
        </div>
        <div className="space-y-3 min-w-0">
          <div className="flex gap-1">{(['rect', 'ellipse'] as const).map(s => <button key={s} data-testid={`shape-${s}`} onClick={() => setShape(s)} className={cx('flex-1 py-1 rounded-[8px] text-[11px] border', shape === s ? 'bg-raised border-accent text-ink' : 'border-line text-dim')}>{s === 'rect' ? 'Rectangle' : 'Ellipse'}</button>)}</div>
          <label className="block text-[11px] text-faint">Whole-picture description (kept for style and lighting)
            <textarea data-testid="regions-scene" value={scene} onChange={e => setScene(e.target.value)} rows={2} className={cx(inputCls, 'mt-1 text-xs')} /></label>
          <div className="space-y-2 max-h-[30vh] overflow-auto">
            {regions.map((r, i) => (
              <div key={r.id} className="rounded-[10px] border border-line/70 bg-inset p-2 space-y-1">
                <div className="flex items-center justify-between text-[11px] text-dim"><span>Area {i + 1} · {r.shape === 'rect' ? 'rectangle' : 'ellipse'}</span><button aria-label={`Remove area ${i + 1}`} disabled={Boolean(busy)} onClick={() => setRegions(rs => rs.filter(x => x.id !== r.id))} className="text-faint hover:text-ink">remove</button></div>
                <input data-testid={`region-prompt-${i}`} value={r.prompt} disabled={Boolean(busy)} onChange={e => patch(r.id, { prompt: e.target.value })} placeholder="What should be here?" className={cx(inputCls, 'text-xs')} />
              </div>
            ))}
            {!regions.length && <div className="text-[11px] text-faint">No areas yet.</div>}
          </div>
          <label className="block text-[11px] text-faint">How much to change: {Math.round(strength * 100)}%<input type="range" min={0.4} max={1} step={0.05} value={strength} onChange={e => setStrength(Number(e.target.value))} className="w-full" /></label>
          <Button variant="primary" className="w-full" data-testid="regions-run" disabled={Boolean(blocker) || Boolean(busy)} title={blocker} onClick={() => void run()}>{busy || `Repaint ${todo.length || ''} area${todo.length === 1 ? '' : 's'}`.replace('  ', ' ')}</Button>
          {blocker && !busy && <div className="text-[11px] text-faint">{blocker}</div>}
          <div className="text-[10px] text-faint leading-relaxed">This is a repaint of masked areas, one model pass per area, not one pass that understands all regions at once. How well each area follows its prompt depends on the model.</div>
        </div>
      </div>
    </Modal>
  );
};
