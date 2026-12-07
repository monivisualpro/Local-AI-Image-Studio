import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { CatalogModel, GalleryItem } from '../types/studio';
import { requireStudio } from '../services/studio';
import { useStudio } from '../state/StudioContext';
import { loadImage } from '../utils/images';
import { makeCanvas } from '../editor/doc';
import { dabMask, invertMask, maskIsEmpty, maskToRGBA, newMask, strokeSegment, type Mask } from '../editor/pixels';
import { REMOVE_PROMPT } from '../editor/inpaint';
import { expandMask, planExpand, type ExpandSide } from '../editor/outpaint';
import { fillRegion } from '../editor/regionFill';
import { getRemover } from '../editor/vision';
import { ensureVision, pickRemover } from '../editor/visionEnsure';
import { Button, Field, Slider, cx } from './ui';

const MAX_SIDE = 2048;
const SIDES: { id: ExpandSide; label: string }[] = [{ id: 'all', label: 'All sides' }, { id: 'left', label: 'Left' }, { id: 'right', label: 'Right' }, { id: 'top', label: 'Top' }, { id: 'bottom', label: 'Bottom' }];

interface Props {
  /** Data URL of the picture to work on. */
  image: string;
  kind: 'area' | 'expand';
  model: CatalogModel | undefined;
  prompt: string;
  negative: string;
  strength: number;
  /** Non-empty when generation cannot start (engine/model missing). */
  blocker: string;
}

/**
 * Create ▸ Image to Image ▸ "Change an area" and "Expand picture".
 * Uses the editor's own inpaint/outpaint code (src/editor): paint a mask or pick a side, and only that part is redrawn.
 */
export const RegionFill: React.FC<Props> = ({ image, kind, model, prompt, negative, strength, blocker }) => {
  const { toast, gen, cancelGeneration, sendToEditor } = useStudio();
  const [base, setBase] = useState<HTMLCanvasElement | null>(null);
  const [rev, setRev] = useState(0);
  const mask = useRef<Mask | null>(null);
  const cv = useRef<HTMLCanvasElement>(null);
  const [brush, setBrush] = useState(40);
  const [erase, setErase] = useState(false);
  const [side, setSide] = useState<ExpandSide>('all');
  const [amount, setAmount] = useState(256);
  const [working, setWorking] = useState<string | null>(null);
  const [result, setResult] = useState<{ url: string; item?: GalleryItem } | null>(null);

  /* load the picture (down-scaled so masks stay small and fast) */
  useEffect(() => {
    let live = true;
    void loadImage(image).then(img => {
      if (!live) return;
      const k = Math.min(1, MAX_SIDE / Math.max(img.naturalWidth, img.naturalHeight));
      const c = makeCanvas(Math.max(1, Math.round(img.naturalWidth * k)), Math.max(1, Math.round(img.naturalHeight * k)));
      c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height);
      mask.current = newMask(c.width, c.height); setResult(null); setBase(c); setRev(r => r + 1);
    }).catch(() => toast('That picture could not be opened.', 'error'));
    return () => { live = false; };
  }, [image, toast]);

  useEffect(() => { setResult(null); }, [kind]);

  const plan = useMemo(() => (base && kind === 'expand' ? planExpand(base.width, base.height, side, amount) : null), [base, kind, side, amount]);

  /* what is shown: the picture (with the red overlay for painted areas, or a preview of the new border) */
  useEffect(() => {
    const c = cv.current; if (!c || !base) return;
    const w = plan ? plan.w : base.width, h = plan ? plan.h : base.height;
    c.width = w; c.height = h;
    const x = c.getContext('2d')!;
    if (plan) {
      x.fillStyle = '#0B1526'; x.fillRect(0, 0, w, h);
      x.drawImage(base, plan.offX, plan.offY);
      x.strokeStyle = '#36C8FF'; x.setLineDash([10, 8]); x.lineWidth = Math.max(2, w / 400);
      x.strokeRect(plan.offX, plan.offY, base.width, base.height);
      x.fillStyle = 'rgba(54,200,255,0.12)'; x.fillRect(0, 0, w, h);
      x.drawImage(base, plan.offX, plan.offY);
    } else {
      x.drawImage(base, 0, 0);
      const m = mask.current;
      if (m && !maskIsEmpty(m)) {
        const o = makeCanvas(m.w, m.h), ox = o.getContext('2d')!, id = ox.createImageData(m.w, m.h);
        id.data.set(maskToRGBA(m, [255, 60, 90])); ox.putImageData(id, 0, 0);
        x.globalAlpha = 0.55; x.drawImage(o, 0, 0); x.globalAlpha = 1;
      }
    }
  }, [base, plan, rev]);

  /* painting */
  const last = useRef<{ x: number; y: number; carry: number } | null>(null);
  const at = (e: React.PointerEvent) => { const c = cv.current!, r = c.getBoundingClientRect(); return { x: ((e.clientX - r.left) / r.width) * c.width, y: ((e.clientY - r.top) / r.height) * c.height }; };
  const dab = (a: { x: number; y: number }, b: { x: number; y: number }, carry: number) => {
    const m = mask.current!, radius = (brush / 2) * (m.w / (cv.current!.getBoundingClientRect().width || m.w));
    return strokeSegment(a, b, radius, 0.2, (x, y) => dabMask(m, x, y, radius, 0.85, 1, erase), carry);
  };
  const down = (e: React.PointerEvent) => {
    if (kind !== 'area' || !mask.current || working) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const p = at(e); last.current = { ...p, carry: dab(p, p, 0) }; setRev(r => r + 1);
  };
  const move = (e: React.PointerEvent) => {
    if (!last.current || !mask.current) return;
    const p = at(e), l = last.current; last.current = { ...p, carry: dab(l, p, l.carry) }; setRev(r => r + 1);
  };
  const up = () => { last.current = null; };

  const clearMask = () => { if (base) { mask.current = newMask(base.width, base.height); setRev(r => r + 1); } };
  const invert = () => { if (mask.current) { mask.current = invertMask(mask.current); setRev(r => r + 1); } };
  const hasMask = Boolean(mask.current && !maskIsEmpty(mask.current));

  const canRun = Boolean(base && model && !blocker && !working && !gen.running);

  const run = useCallback(async (remove: boolean) => {
    if (!base || !model) return;
    let image = base, m = mask.current!, p = prompt, str = strength, neg = negative;
    if (kind === 'expand') {
      const pl = planExpand(base.width, base.height, side, amount);
      if (pl.w === base.width && pl.h === base.height) { toast('The picture is already at the largest size.', 'info'); return; }
      const big = makeCanvas(pl.w, pl.h), bx = big.getContext('2d')!;
      bx.filter = 'blur(24px)'; bx.drawImage(base, 0, 0, pl.w, pl.h); bx.filter = 'none';   // soft colour under the new border so the model sees plausible context
      bx.drawImage(base, pl.offX, pl.offY);
      image = big; m = expandMask(pl); str = 0.98;
    } else if (!hasMask) { toast('Paint over the part you want to change first.', 'info'); return; }
    if (remove) { p = REMOVE_PROMPT; str = 1; neg = 'text, watermark, object, person'; }
    if (!p.trim()) { toast(kind === 'expand' ? 'Describe what the new area should contain.' : 'Describe what should appear in the painted area.', 'error'); return; }
    setWorking(remove ? 'Removing…' : kind === 'expand' ? 'Expanding…' : 'Redrawing the area…'); setResult(null);
    try {
      const api = requireStudio();
      const r = await fillRegion(api, model, { image, mask: m, prompt: p, negative: neg, strength: str });
      if (!r.ok) { if (r.error !== 'Cancelled.') toast(r.error, 'error'); return; }
      const out = makeCanvas(image.width, image.height), ox = out.getContext('2d')!;
      ox.drawImage(image, 0, 0); ox.drawImage(r.patch.canvas, r.patch.x, r.patch.y);
      const dataUrl = out.toDataURL('image/png');
      const saved = await api.editor.save({ dataUrl, prompt: p });
      setResult({ url: dataUrl, item: saved.ok ? saved.item : undefined });
      toast(saved.ok ? 'Done. Saved to your gallery.' : 'Done, but it could not be saved to the gallery.', saved.ok ? 'ok' : 'error');
    } catch (e) { toast(e instanceof Error ? e.message : String(e), 'error'); }
    finally { setWorking(null); }
  }, [base, model, prompt, strength, negative, kind, side, amount, hasMask, toast]);

  /** Auto-select the main subject (or everything except it) with the same local U²-Net / IS-Net model the editor uses. */
  const autoSelect = async (subject: boolean) => {
    if (!base || working) return;
    setWorking('Finding the subject…');
    try {
      const id = await pickRemover();
      await ensureVision(id, st => setWorking(st));
      setWorking('Finding the subject…');
      const eng = await getRemover(id, st => setWorking(st));
      await new Promise(r => setTimeout(r, 30));
      const matte = await eng.matte(base.getContext('2d')!.getImageData(0, 0, base.width, base.height));
      const sel: Mask = { w: matte.w, h: matte.h, data: Uint8ClampedArray.from(matte.data, v => (v > 127 ? 255 : 0)) };
      if (maskIsEmpty(sel)) { toast('No clear subject was found in this picture.', 'info'); return; }
      mask.current = subject ? sel : invertMask(sel); setRev(r => r + 1);
    } catch (e) { toast(e instanceof Error ? e.message : String(e), 'error'); }
    finally { setWorking(null); }
  };

  const keepEditing = () => { if (!result) return; void loadImage(result.url).then(img => { const c = makeCanvas(img.naturalWidth, img.naturalHeight); c.getContext('2d')!.drawImage(img, 0, 0); mask.current = newMask(c.width, c.height); setBase(c); setResult(null); setRev(r => r + 1); }); };

  if (!base) return <div className="text-sm text-dim">Opening the picture…</div>;
  return (
    <div className="space-y-3" data-testid="region-fill">
      <div className="flex flex-wrap items-center gap-3">
        {kind === 'area' ? (
          <>
            <div className="w-56"><Field label="Brush size"><Slider value={brush} min={8} max={160} step={2} onChange={setBrush} format={v => `${v}px`} /></Field></div>
            <div className="flex gap-1.5 pt-4">
              <Button size="sm" variant={erase ? 'ghost' : 'primary'} onClick={() => setErase(false)}>Paint</Button>
              <Button size="sm" variant={erase ? 'primary' : 'ghost'} onClick={() => setErase(true)}>Erase</Button>
              <Button size="sm" onClick={() => void autoSelect(true)} disabled={Boolean(working)} title="Uses the local background-removal model (downloads once, then works offline)">Select subject</Button>
              <Button size="sm" onClick={() => void autoSelect(false)} disabled={Boolean(working)}>Select background</Button>
              <Button size="sm" onClick={invert} disabled={!hasMask}>Invert</Button>
              <Button size="sm" onClick={clearMask} disabled={!hasMask}>Clear</Button>
            </div>
          </>
        ) : (
          <>
            <div className="flex gap-1 pt-1">{SIDES.map(s => <button key={s.id} onClick={() => setSide(s.id)} className={cx('px-3 py-1.5 rounded-[8px] text-[11px] font-semibold border', side === s.id ? 'bg-accent/10 border-accent/40 text-accent' : 'bg-raised border-line/70 text-dim')}>{s.label}</button>)}</div>
            <div className="w-56"><Field label="Add"><Slider value={amount} min={64} max={1024} step={64} onChange={setAmount} format={v => `${v}px`} /></Field></div>
            {plan && <span className="text-[11px] font-mono text-dim">{base.width}×{base.height} → {plan.w}×{plan.h}</span>}
          </>
        )}
      </div>
      <div className="rounded-[14px] bg-black border border-line overflow-hidden flex justify-center">
        <canvas ref={cv} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} aria-label={kind === 'area' ? 'Paint over the part to change' : 'Preview of the expanded picture'}
          className={cx('max-w-full max-h-[60vh] object-contain touch-none', kind === 'area' && 'cursor-crosshair')} style={{ width: 'auto', height: 'auto' }} />
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {gen.running || working ? <Button variant="danger" onClick={cancelGeneration}>Cancel</Button> : (
          <>
            <Button variant="primary" disabled={!canRun || (kind === 'area' && !hasMask)} onClick={() => void run(false)} title={blocker}>{kind === 'expand' ? 'Expand picture' : 'Change painted area'}</Button>
            {kind === 'area' && <Button disabled={!canRun || !hasMask} onClick={() => void run(true)} title="Fills the painted area with matching background">Remove painted area</Button>}
          </>
        )}
        {working && <span className="text-xs text-accent">{working}{gen.stage === 'sampling' && gen.total ? ` step ${gen.step || 0}/${gen.total}` : ''}</span>}
        {!working && blocker && <span className="text-[11px] text-dim">{blocker}</span>}
        {!working && !blocker && kind === 'area' && !hasMask && <span className="text-[11px] text-dim">Paint over the part you want to change, then write what should be there.</span>}
      </div>
      {result && (
        <div className="space-y-2" data-testid="region-result">
          <div className="text-[11px] font-semibold uppercase tracking-wide text-dim">Result (saved to your gallery)</div>
          <img src={result.url} alt="Result" className="rounded-[14px] border border-line max-h-[60vh] object-contain" />
          <div className="flex gap-2 flex-wrap">
            <Button size="sm" variant="primary" onClick={keepEditing}>Keep working on this result</Button>
            {result.item && <Button size="sm" onClick={() => sendToEditor({ item: result.item })}>Open in AI Editor</Button>}
          </div>
        </div>
      )}
    </div>
  );
};
