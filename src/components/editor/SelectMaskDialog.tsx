import React, { useEffect, useRef, useState } from 'react';
import type { EditorController } from '../../editor/controller';
import { DEFAULT_REFINE, type RefineParams } from '../../editor/algo/matting';
import { Button, cx } from '../ui';

/**
 * Select and Mask: a refine-edge pipeline (guided filter, smart radius, smooth, feather, contrast, shift edge,
 * decontaminate). A floating panel, not a modal, so the selection stays visible and updates live on the canvas.
 */
export const SelectMaskDialog: React.FC<{ open: boolean; onClose: () => void; ctl: EditorController }> = ({ open, onClose, ctl }) => {
  const [p, setP] = useState<RefineParams>(DEFAULT_REFINE);
  const [target, setTarget] = useState<'selection' | 'mask'>('selection');
  const [dec, setDec] = useState(false), [amount, setAmount] = useState(100), [err, setErr] = useState('');
  const started = useRef(false), [, tick] = useState(0);
  useEffect(() => {
    if (!open) return;
    const t = ctl.refineTargets();
    if (!t.length) { setErr('Make a selection, or select a layer that has a mask, first.'); started.current = false; return; }
    setErr(''); const tg = t.includes(target) ? target : t[0]; setTarget(tg); setP(DEFAULT_REFINE);
    started.current = ctl.beginRefine(tg);
    return () => { if (started.current && ctl.refineActive) ctl.cancelRefine(); started.current = false; };
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!open) return null;
  const set = (n: Partial<RefineParams>) => { const v = { ...p, ...n }; setP(v); if (started.current) ctl.previewRefine(v); };
  const switchTarget = (t: 'selection' | 'mask') => { if (ctl.refineActive) ctl.cancelRefine(); setTarget(t); setP(DEFAULT_REFINE); started.current = ctl.beginRefine(t); };
  const reselect = async (fn: () => Promise<void>) => {
    if (ctl.refineActive) ctl.cancelRefine(); started.current = false;
    await fn();
    const t = ctl.refineTargets();
    if (!t.length) { setErr('Make a selection, or select a layer that has a mask, first.'); return; }
    setErr(''); const tg = t.includes(target) ? target : t[0]; setTarget(tg); setP(DEFAULT_REFINE); started.current = ctl.beginRefine(tg); tick(n => n + 1);
  };
  const ok = () => { if (started.current) ctl.commitRefine({ decontaminate: dec, amount, radius: Math.max(p.radius, 3) }); started.current = false; onClose(); };
  const cancel = () => { if (ctl.refineActive) ctl.cancelRefine(); started.current = false; onClose(); };
  const row = (label: string, key: keyof RefineParams, min: number, max: number, step = 1, unit = '') => (
    <label className="flex items-center gap-2 text-[11px] text-dim"><span className="w-[92px] shrink-0">{label}</span>
      <input type="range" min={min} max={max} step={step} value={p[key] as number} onChange={e => set({ [key]: Number(e.target.value) } as Partial<RefineParams>)} className="flex-1 accent-accent" aria-label={label} data-testid={`sm-${key}`} />
      <span className="w-12 text-right font-mono text-ink">{p[key] as number}{unit}</span></label>
  );
  const targets = ctl.refineTargets();
  return (
    <div className="fixed right-4 top-28 z-40 w-[320px] rounded-2xl bg-panel border border-line shadow-2xl p-4 space-y-3" role="dialog" aria-label="Select and Mask" data-testid="select-mask">
      <div className="flex items-center justify-between"><h2 className="text-sm font-bold text-heading">Select and Mask</h2><button onClick={cancel} className="text-dim hover:text-ink text-lg leading-none" aria-label="Close">×</button></div>
      {err ? <p className="text-[12px] text-dim">{err}</p> : <>
        <div className="flex rounded-[8px] overflow-hidden border border-line w-fit">
          {([['selection', 'Selection'], ['mask', 'Layer mask']] as const).map(([id, l]) => <button key={id} disabled={!targets.includes(id) && target !== id} onClick={() => switchTarget(id)} className={cx('px-2.5 py-1 text-[11px] font-semibold disabled:opacity-40', target === id ? 'bg-accent/15 text-accent' : 'bg-raised text-dim hover:text-ink')}>{l}</button>)}
        </div>
        {target === 'selection' && <div className="space-y-1.5" data-testid="sm-selection-tools">
          <div className="text-[10px] uppercase tracking-wide text-faint">Selection</div>
          <div className="flex gap-1.5 flex-wrap">
            <Button size="sm" data-testid="sm-subject" onClick={() => reselect(async () => { await ctl.selectSubject(); })}>Select Subject</Button>
            <Button size="sm" data-testid="sm-invert" onClick={() => reselect(async () => { ctl.invertSelection(); })}>Invert</Button>
            <Button size="sm" data-testid="sm-clear" onClick={() => reselect(async () => { ctl.selectNone(); })}>Clear selection</Button>
          </div>
          <p className="text-[10.5px] text-faint">The Quick Selection, Lasso and Magnetic Lasso tools stay in the toolbox while this panel is open; each change restarts the refinement from the new selection.</p>
        </div>}
        <div className="space-y-2">
          <div className="text-[10px] uppercase tracking-wide text-faint">Edge detection</div>
          {row('Radius', 'radius', 0, 64, 0.5, ' px')}
          <label className="flex items-center gap-1.5 text-[11px] text-dim"><input type="checkbox" className="accent-accent" checked={p.smartRadius} onChange={e => set({ smartRadius: e.target.checked })} disabled={p.radius <= 0} data-testid="sm-smart" />Smart radius</label>
          <div className="text-[10px] uppercase tracking-wide text-faint pt-1">Refine Edge Brush</div>
          <div className="flex gap-1.5 items-center" data-testid="sm-brush">
            {([['add', 'Add (picture decides)'], ['restore', 'Restore original edge']] as const).map(([id, l]) => <button key={id} aria-pressed={ctl.refineBrush === id} data-testid={`sm-brush-${id}`} onClick={() => { ctl.setRefineBrush(ctl.refineBrush === id ? null : id); tick(n => n + 1); }} className={cx('px-2 py-1 rounded-md border text-[11px] font-semibold', ctl.refineBrush === id ? 'border-accent bg-accent/15 text-accent' : 'border-line bg-raised text-dim hover:text-ink')}>{l}</button>)}
          </div>
          {ctl.refineBrush && <>
            <label className="flex items-center gap-2 text-[11px] text-dim"><span className="w-[92px] shrink-0">Brush size</span><input type="range" min={4} max={300} value={ctl.opt.size} onChange={e => { ctl.opt.size = Number(e.target.value); ctl.emit(); tick(n => n + 1); }} className="flex-1 accent-accent" aria-label="Refine brush size" data-testid="sm-brush-size" /><span className="w-12 text-right font-mono text-ink">{Math.round(ctl.opt.size)} px</span></label>
            <p className="text-[10.5px] text-faint">Paint over hair, fur or fuzzy edges to let the picture decide the edge. Hold Alt to switch between Add and Restore.{ctl.refineStrokeCount > 0 && <> {ctl.refineStrokeCount} stroke{ctl.refineStrokeCount > 1 ? 's' : ''}. <button className="underline" data-testid="sm-brush-clear" onClick={() => { ctl.clearRefineStrokes(); tick(n => n + 1); }}>Clear</button></>}</p></>}
          <div className="text-[10px] uppercase tracking-wide text-faint pt-1">Global refinements</div>
          {row('Smooth', 'smooth', 0, 100, 1)}
          {row('Feather', 'feather', 0, 100, 0.5, ' px')}
          {row('Contrast', 'contrast', 0, 100, 1, '%')}
          {row('Shift edge', 'shiftEdge', -100, 100, 1, '%')}
          <div className="text-[10px] uppercase tracking-wide text-faint pt-1">Output</div>
          <label className="flex items-center gap-1.5 text-[11px] text-dim"><input type="checkbox" className="accent-accent" checked={dec} onChange={e => setDec(e.target.checked)} data-testid="sm-decon" />Decontaminate colours (edits the layer's pixels)</label>
          {dec && row2(amount, setAmount)}
        </div>
        <p className="text-[10.5px] text-faint">Edge refinement (guided filter, He et al.). The result is applied to the selection or layer mask; Cancel restores it.</p>
        <div className="flex justify-between"><Button size="sm" onClick={() => { setP(DEFAULT_REFINE); if (started.current) ctl.previewRefine(DEFAULT_REFINE); }}>Reset</Button><div className="flex gap-2"><Button size="sm" onClick={cancel}>Cancel</Button><Button size="sm" variant="primary" onClick={ok} data-testid="sm-ok">OK</Button></div></div>
      </>}
    </div>
  );
};
const row2 = (v: number, set: (n: number) => void) => (
  <label className="flex items-center gap-2 text-[11px] text-dim"><span className="w-[92px] shrink-0">Amount</span><input type="range" min={0} max={100} value={v} onChange={e => set(Number(e.target.value))} className="flex-1 accent-accent" aria-label="Decontaminate amount" /><span className="w-12 text-right font-mono text-ink">{v}%</span></label>
);
