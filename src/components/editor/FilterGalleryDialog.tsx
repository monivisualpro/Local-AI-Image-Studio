import React, { useEffect, useMemo, useRef, useState } from 'react';
import type { EditorController } from '../../editor/controller';
import { FILTER_DEFS, type FilterDef } from '../../editor/filterRegistry';
import { Button, Modal, Slider, cx } from '../ui';

const PREVIEW = 340;
const hex = (s: string): [number, number, number] => { const m = /^#?([0-9a-f]{6})$/i.exec(s); const n = m ? parseInt(m[1], 16) : 0; return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
const groupOf = (d: FilterDef) => d.catalog.replace(/^Filter\//, '').split('/')[0].replace('…', '');

/** Filter Gallery: pick any filter from the list, tune it with live sliders on a reduced preview, apply it to the layer. One filter at a time (no stacked effect layers). */
export const FilterGalleryDialog: React.FC<{ open: boolean; onClose: () => void; ctl: EditorController }> = ({ open, onClose, ctl }) => {
  const [q, setQ] = useState(''), [sel, setSel] = useState<FilterDef | null>(null), [vals, setVals] = useState<Record<string, number>>({}), [busy, setBusy] = useState(false);
  const cv = useRef<HTMLCanvasElement>(null), src = useRef<ImageData | null>(null), timer = useRef<number | undefined>(undefined);
  const L = ctl.doc.active;
  const usable = Boolean(L && ['image', 'cutout', 'paint', 'text', 'shape'].includes(L.kind) && !L.locked);
  const groups = useMemo(() => { const m = new Map<string, FilterDef[]>(); for (const d of FILTER_DEFS) { if (q && !d.title.toLowerCase().includes(q.toLowerCase())) continue; const g = groupOf(d); (m.get(g) ?? m.set(g, []).get(g)!).push(d); } return [...m.entries()]; }, [q]);

  useEffect(() => {
    if (!open || !usable || !L) { src.current = null; return; }
    const sc = Math.min(1, PREVIEW / L.canvas.width, PREVIEW / L.canvas.height), w = Math.max(1, Math.round(L.canvas.width * sc)), h = Math.max(1, Math.round(L.canvas.height * sc));
    const t = document.createElement('canvas'); t.width = w; t.height = h; const x = t.getContext('2d')!; x.imageSmoothingQuality = 'high'; x.drawImage(L.canvas, 0, 0, w, h); src.current = x.getImageData(0, 0, w, h);
    const c = cv.current; if (c) { c.width = w; c.height = h; c.getContext('2d')!.putImageData(src.current, 0, 0); }
    setSel(null);
  }, [open, L?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const c = cv.current, s = src.current; if (!c || !s) return;
    window.clearTimeout(timer.current);
    if (!sel) { c.getContext('2d')!.putImageData(s, 0, 0); return; }
    setBusy(true);
    timer.current = window.setTimeout(() => {
      try { const out = sel.run({ data: new Uint8ClampedArray(s.data), width: s.width, height: s.height }, vals, { fg: hex(ctl.opt.fg), bg: hex(ctl.opt.bg) }); c.getContext('2d')!.putImageData(new ImageData(new Uint8ClampedArray(out.data), out.width, out.height), 0, 0); } catch { c.getContext('2d')!.putImageData(s, 0, 0); }
      setBusy(false);
    }, 120);
    return () => window.clearTimeout(timer.current);
  }, [sel, vals]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!open) return null;
  const pick = (d: FilterDef) => { setSel(d); setVals(Object.fromEntries(d.fields.map(f => [f.id, f.value]))); };
  const apply = () => { if (sel) ctl.applyRegFilter(sel, vals); onClose(); };
  return (
    <Modal open={open} onClose={onClose} title="Filter Gallery" wide>
      {!usable ? <div className="text-xs text-dim p-2">Select a picture, paint, text or shape layer that is not locked.</div> : (
        <div className="flex gap-3" data-testid="gallery-dialog">
          <div className="w-[210px] shrink-0 flex flex-col gap-2">
            <input aria-label="Search filters" data-testid="gallery-search" value={q} onChange={e => setQ(e.target.value)} placeholder="Search filters" className="px-2.5 py-1.5 rounded-md bg-raised border border-line text-xs text-ink" />
            <div className="overflow-y-auto max-h-[420px] pr-1 space-y-2.5" role="listbox" aria-label="Filters">
              {groups.map(([g, list]) => <div key={g}><div className="text-[10px] uppercase tracking-wide text-faint mb-1">{g}</div>
                {list.map(d => <button key={d.id} type="button" role="option" aria-selected={sel?.id === d.id} data-testid={`gallery-item-${d.id}`} onClick={() => pick(d)} className={cx('w-full text-left px-2 py-1 rounded text-xs', sel?.id === d.id ? 'bg-[var(--cyan-accent)] text-(color:--bg-main) font-semibold' : 'text-dim hover:text-ink hover:bg-raised')}>{d.title}</button>)}</div>)}
              {!groups.length && <div className="text-xs text-dim">No filter matches.</div>}
            </div>
          </div>
          <div className="flex-1 min-w-0 space-y-2">
            <div className="inline-block rounded-md overflow-hidden border border-line" style={{ background: 'repeating-conic-gradient(#1B2A42 0% 25%, #111D30 0% 50%) 0 0/16px 16px' }}><canvas ref={cv} data-testid="gallery-preview" aria-label="Filter preview" className="block max-w-full" /></div>
            <div className="text-[10px] text-faint">Preview is a reduced copy of the layer{busy ? ' (updating…)' : ''}. Sizes in pixels look larger here than on the full layer. One filter at a time.</div>
          </div>
          <div className="w-[230px] shrink-0 space-y-2">
            {sel ? <><div className="font-semibold text-ink text-sm">{sel.title}</div>
              {sel.fields.length === 0 && <div className="text-xs text-dim">This filter has no settings.</div>}
              {sel.fields.map(f => <div key={f.id} className="text-[11px] text-dim"><div>{f.label}</div><Slider label={f.label} value={vals[f.id] ?? f.value} min={f.min} max={f.max} step={1} onChange={v => setVals(s => ({ ...s, [f.id]: v }))} /></div>)}</> : <div className="text-xs text-dim">Choose a filter from the list.</div>}
          </div>
        </div>
      )}
      <div className="flex justify-end gap-2 pt-3"><Button size="sm" onClick={onClose}>Cancel</Button><Button size="sm" variant="primary" onClick={apply} disabled={!usable || !sel} data-testid="gallery-ok">Apply</Button></div>
    </Modal>
  );
};
