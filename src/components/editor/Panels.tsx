import { ui } from '../../editor/uiState';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Download, Plus, Trash2, Upload } from 'lucide-react';
import { MASK_VIEWS, type EditorController } from '../../editor/controller';
import { histogram, histStats } from '../../editor/histogram';
import { extrasFromJson, extrasToJson } from '../../editor/algo/brushExtras';
import { BUILTIN_BRUSHES, parsePresets, serializePresets, type BrushPreset } from '../../editor/brushPresets';
import { EXPORT_FORMATS, exportComposite, type ExportOptions } from '../../editor/exportImage';
import { NEUTRAL_BALANCE, PHOTO_FILTERS, type AdjustParams } from '../../editor/adjust';
import { DEFAULT_BW_WEIGHTS, NEUTRAL_HSL, NEUTRAL_MIXER, NEUTRAL_SELECTIVE, RANGE_NAMES, SELECTIVE_RANGES } from '../../editor/algo/adjustOps';
import { ADJUST_GROUPS, adjustKind, type AdjustKind } from '../../editor/adjustKinds';
import { Aperture, BarChart3, ChevronDown, ChevronRight, Contrast, Droplet, Filter as FilterIcon, Palette, Scale, Spline, Sun, SunMoon, Waves, Layers2, SlidersHorizontal, Pipette, Blend, Eclipse } from 'lucide-react';
import { saveBytes, MIME } from '../../editor/exportImage';
import { BLEND_MODES } from '../../editor/types';
import { Button, cx } from '../ui';
import { AdjustExtras, FillLayersSection, LuminositySection, MaskPropsSliders, VectorMaskSection, SmartFiltersSection, SmartObjectSection } from './MaskFillUi';
import { pickCube } from '../../editor/commands';

const Section: React.FC<{ title: string; children: React.ReactNode }> = ({ title, children }) => (<section className="space-y-1.5"><h4 className="text-[10px] uppercase tracking-wide text-faint">{title}</h4>{children}</section>);
const Slider: React.FC<{ label: string; value: number; min: number; max: number; step?: number; onChange: (v: number) => void; onCommit?: () => void; fmt?: (v: number) => string }> = ({ label, value, min, max, step = 1, onChange, onCommit, fmt }) => (
  <label className="flex items-center gap-2 text-[11px] text-dim"><span className="w-[88px] shrink-0">{label}</span>
    <input type="range" min={min} max={max} step={step} value={value} onChange={e => onChange(Number(e.target.value))} onPointerUp={onCommit} onKeyUp={onCommit} className="flex-1 accent-accent" aria-label={label} />
    <span className="w-10 text-right font-mono text-ink">{fmt ? fmt(value) : value}</span></label>
);
const hex2 = (n: number) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, '0');
const toRgb = (h: string): [number, number, number] => { const n = parseInt(h.replace('#', '').padEnd(6, '0').slice(0, 6), 16) || 0; return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
const tryStore = {
  get<T>(k: string, d: T): T { try { const v = localStorage.getItem(k); return v ? (JSON.parse(v) as T) : d; } catch { return d; } },
  set(k: string, v: unknown) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* blocked storage: the panel still works for this session */ } },
};

/* ------------------------------------------------------------------ Navigator */
export const NavigatorPanel: React.FC<{ ctl: EditorController }> = ({ ctl }) => {
  const cv = useRef<HTMLCanvasElement>(null), drag = useRef(false);
  const W = 232, H = Math.max(40, Math.min(180, Math.round((W * ctl.doc.h) / Math.max(1, ctl.doc.w)))), k = W / Math.max(1, ctl.doc.w);
  useEffect(() => {
    const c = cv.current; if (!c) return; const x = c.getContext('2d')!; x.clearRect(0, 0, c.width, c.height);
    x.fillStyle = '#9aa1b0'; x.fillRect(0, 0, c.width, c.height); x.drawImage(ctl.recompose(), 0, 0, W, H);
    const r = ctl.visibleRect(); x.strokeStyle = '#ff3b5c'; x.lineWidth = 2; x.strokeRect(Math.max(0, r.x * k), Math.max(0, r.y * k), Math.min(W, r.w * k), Math.min(H, r.h * k));
  });
  const go = (e: React.PointerEvent) => { const b = e.currentTarget.getBoundingClientRect(); ctl.centerOn({ x: (e.clientX - b.left) / k, y: (e.clientY - b.top) / k }); };
  return (
    <div className="p-3 space-y-3" data-testid="navigator-panel">
      <canvas ref={cv} width={W} height={H} style={{ width: W, height: H }} className="rounded-lg border border-line cursor-crosshair touch-none" aria-label="Navigator preview. Click or drag to move the view."
        onPointerDown={e => { drag.current = true; e.currentTarget.setPointerCapture(e.pointerId); go(e); }} onPointerMove={e => { if (drag.current) go(e); }} onPointerUp={() => { drag.current = false; }} />
      <Slider label="Zoom" value={Math.round(ctl.view.zoom * 100)} min={5} max={800} onChange={v => ctl.zoomAt(v / 100)} fmt={v => `${v}%`} />
      <div className="flex gap-1.5"><Button size="sm" onClick={() => ctl.fit()}>Fit</Button><Button size="sm" onClick={() => ctl.zoomAt(1)}>100%</Button><Button size="sm" onClick={() => ctl.zoomAt(ctl.view.zoom * 1.25)}>+</Button><Button size="sm" onClick={() => ctl.zoomAt(ctl.view.zoom / 1.25)}>−</Button></div>
    </div>
  );
};

/* ------------------------------------------------------------------ Histogram */
export const HistogramPanel: React.FC<{ ctl: EditorController }> = ({ ctl }) => {
  const cv = useRef<HTMLCanvasElement>(null); const [ch, setCh] = useState<'rgb' | 'l' | 'r' | 'g' | 'b'>('rgb');
  const hist = useMemo(() => { const src = ctl.recompose(), t = document.createElement('canvas'), s = Math.min(1, 320 / Math.max(src.width, src.height)); t.width = Math.max(1, Math.round(src.width * s)); t.height = Math.max(1, Math.round(src.height * s)); const x = t.getContext('2d', { willReadFrequently: true })!; x.drawImage(src, 0, 0, t.width, t.height); return histogram(x.getImageData(0, 0, t.width, t.height).data); }, [ctl.ver]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const c = cv.current; if (!c) return; const x = c.getContext('2d')!; x.clearRect(0, 0, c.width, c.height); x.fillStyle = '#0c1424'; x.fillRect(0, 0, c.width, c.height);
    const draw = (bins: Uint32Array, color: string) => { let max = 1; for (let i = 1; i < 255; i++) max = Math.max(max, bins[i]); x.fillStyle = color; for (let i = 0; i < 256; i++) { const h = Math.min(1, bins[i] / max) * (c.height - 4); x.fillRect(i * (c.width / 256), c.height - h, c.width / 256 + 0.5, h); } };
    x.globalCompositeOperation = 'lighter';
    if (ch === 'rgb') { draw(hist.r, 'rgba(255,60,60,0.8)'); draw(hist.g, 'rgba(60,255,90,0.8)'); draw(hist.b, 'rgba(70,110,255,0.8)'); }
    else draw(hist[ch], ch === 'l' ? 'rgba(220,231,247,0.9)' : ch === 'r' ? 'rgba(255,60,60,0.9)' : ch === 'g' ? 'rgba(60,255,90,0.9)' : 'rgba(70,110,255,0.9)');
    x.globalCompositeOperation = 'source-over';
  });
  const st = histStats(hist[ch === 'rgb' ? 'l' : ch]);
  return (
    <div className="p-3 space-y-2" data-testid="histogram-panel">
      <div className="flex gap-1">{(['rgb', 'l', 'r', 'g', 'b'] as const).map(c => <button key={c} onClick={() => setCh(c)} aria-pressed={ch === c} className={cx('px-2 py-1 rounded-md text-[11px] font-semibold', ch === c ? 'bg-brand text-white' : 'bg-raised text-dim hover:text-ink')}>{c === 'l' ? 'Luma' : c.toUpperCase()}</button>)}</div>
      <canvas ref={cv} width={256} height={110} className="w-full rounded-lg border border-line" aria-label="Histogram" />
      <div className="grid grid-cols-3 gap-1.5 text-[11px] font-mono text-ink">{[['Mean', st.mean.toFixed(1)], ['Median', String(st.median)], ['Pixels', st.pixels.toLocaleString()]].map(([l, v]) => <div key={l} className="rounded-md bg-inset px-2 py-1"><span className="text-faint">{l} </span>{v}</div>)}</div>
      <div className="text-[10px] text-faint">Computed from the visible picture (a downsized copy), updated after every change.</div>
    </div>
  );
};

/* ---------------------------------------------------------------------- Color */
export const ColorPanel: React.FC<{ ctl: EditorController }> = ({ ctl }) => {
  const [which, setWhich] = useState<'fg' | 'bg'>('fg'); const cur = ctl.opt[which], [r, g, b] = toRgb(cur); const set = (v: string) => ctl.setOpt(which, v);
  const [text, setText] = useState(cur); useEffect(() => setText(cur), [cur]);
  return (
    <div className="p-3 space-y-3" data-testid="color-panel">
      <div className="flex items-center gap-2">
        {(['fg', 'bg'] as const).map(w => <button key={w} onClick={() => setWhich(w)} aria-pressed={which === w} aria-label={w === 'fg' ? 'Foreground colour' : 'Background colour'} className={cx('w-12 h-9 rounded-lg border-2', which === w ? 'border-accent' : 'border-line')} style={{ background: ctl.opt[w] }} />)}
        <button onClick={() => { const { fg, bg } = ctl.opt; ctl.opt.fg = bg; ctl.opt.bg = fg; ctl.emit(); }} className="text-[11px] text-accent hover:underline">Swap</button>
        <button onClick={() => { ctl.opt.fg = '#000000'; ctl.opt.bg = '#ffffff'; ctl.emit(); }} className="text-[11px] text-accent hover:underline">Default</button>
      </div>
      <Slider label="Red" value={r} min={0} max={255} onChange={v => set('#' + hex2(v) + hex2(g) + hex2(b))} />
      <Slider label="Green" value={g} min={0} max={255} onChange={v => set('#' + hex2(r) + hex2(v) + hex2(b))} />
      <Slider label="Blue" value={b} min={0} max={255} onChange={v => set('#' + hex2(r) + hex2(g) + hex2(v))} />
      <label className="flex items-center gap-2 text-[11px] text-dim"><span className="w-[88px]">HEX</span>
        <input value={text} onChange={e => { setText(e.target.value); if (/^#?[0-9a-fA-F]{6}$/.test(e.target.value.trim())) set('#' + e.target.value.trim().replace('#', '').toLowerCase()); }} aria-label="Hex colour" className="flex-1 h-8 rounded-lg bg-inset border border-line px-2 font-mono text-ink outline-none focus:border-accent" /></label>
      <input type="color" value={cur} onChange={e => set(e.target.value)} aria-label="Pick colour" className="w-full h-9 rounded-lg bg-transparent border border-line cursor-pointer" />
    </div>
  );
};

/* ------------------------------------------------------------------- Swatches */
const DEFAULT_SWATCHES = ['#000000', '#444444', '#888888', '#cccccc', '#ffffff', '#ff3b30', '#ff9500', '#ffcc00', '#34c759', '#00c7be', '#30b0c7', '#247bff', '#5856d6', '#af52de', '#ff2d92', '#a2845e', '#7a1f1f', '#1f4d2e', '#1b2a42', '#080f1c'];
export const SwatchesPanel: React.FC<{ ctl: EditorController }> = ({ ctl }) => {
  const [mine, setMine] = useState<string[]>(() => tryStore.get<string[]>('moni.swatches', []).filter(c => /^#[0-9a-f]{6}$/i.test(c)));
  const save = (l: string[]) => { setMine(l); tryStore.set('moni.swatches', l); };
  const pick = (c: string, e: React.MouseEvent) => ctl.setOpt(e.altKey || e.shiftKey ? 'bg' : 'fg', c);
  const Sw: React.FC<{ c: string; mine?: boolean }> = ({ c, mine: m }) => (
    <button onClick={e => pick(c, e)} onContextMenu={e => { if (m) { e.preventDefault(); save(mine.filter(x => x !== c)); } }} title={`${c}${m ? ' (right-click to delete)' : ''}. Click = foreground, Alt/Shift-click = background`} aria-label={`Swatch ${c}`} data-swatch={c} className="w-6 h-6 rounded border border-line hover:scale-110 transition-transform" style={{ background: c }} />
  );
  return (
    <div className="p-3 space-y-3" data-testid="swatches-panel">
      <Section title="Default"><div className="flex flex-wrap gap-1.5">{DEFAULT_SWATCHES.map(c => <Sw key={c} c={c} />)}</div></Section>
      <Section title="Mine">
        <div className="flex flex-wrap gap-1.5">{mine.map(c => <Sw key={c} c={c} mine />)}
          <button onClick={() => { if (!mine.includes(ctl.opt.fg)) save([...mine, ctl.opt.fg]); }} title="Add the foreground colour" aria-label="Add swatch" data-testid="add-swatch" className="w-6 h-6 rounded border border-dashed border-line text-dim hover:text-ink flex items-center justify-center"><Plus size={12} /></button></div>
        {mine.length === 0 && <div className="text-[11px] text-faint">Press + to keep the current foreground colour.</div>}
      </Section>
    </div>
  );
};

/* ------------------------------------------------------------------- Brushes */
export const BrushesPanel: React.FC<{ ctl: EditorController; toast: (t: string, k?: 'info' | 'error' | 'ok') => void }> = ({ ctl, toast }) => {
  const [mine, setMine] = useState<BrushPreset[]>(() => tryStore.get<BrushPreset[]>('moni.brushPresets', []));
  const [name, setName] = useState(''); const file = useRef<HTMLInputElement>(null);
  const save = (l: BrushPreset[]) => { setMine(l); tryStore.set('moni.brushPresets', l); };
  const apply = (p: BrushPreset) => { const o = ctl.opt; o.size = p.size; o.hardness = p.hardness; o.opacity = p.opacity; o.flow = p.flow; o.spacing = p.spacing; o.roundness = p.roundness; o.angle = p.angle; o.brushBlend = p.blend; o.stabilization = p.stabilization; o.pressure = p.pressure; o.pressureOpacity = p.pressureOpacity === true; o.bx = extrasFromJson(p.bx); if (!['brush', 'eraser', 'pencil', 'stamp'].includes(ctl.tool)) ctl.setTool('brush'); else ctl.emit(); };
  const current = (n: string): BrushPreset => { const o = ctl.opt; return { name: n, size: o.size, hardness: o.hardness, opacity: o.opacity, flow: o.flow, spacing: o.spacing, roundness: o.roundness, angle: o.angle, blend: o.brushBlend, stabilization: o.stabilization, pressure: o.pressure, pressureOpacity: o.pressureOpacity, bx: extrasToJson(o.bx) }; };
  const exportAll = async () => { const r = await saveBytes(new TextEncoder().encode(serializePresets(mine.length ? mine : BUILTIN_BRUSHES)), 'brush-presets', 'json', MIME.json); if (r.ok && r.path) toast(`Saved ${r.path}`, 'ok'); else if (!r.ok) toast(r.error || 'Could not save.', 'error'); };
  const importFile = async (f: File | undefined) => { if (!f) return; try { const { presets, skipped } = parsePresets(await f.text()); save([...mine.filter(m => !presets.some(p => p.name === m.name)), ...presets]); toast(`Imported ${presets.length} brush preset${presets.length === 1 ? '' : 's'}${skipped ? `, skipped ${skipped} invalid` : ''}.`, 'ok'); } catch (e) { toast(e instanceof Error ? e.message : 'Could not read that file.', 'error'); } };
  const Row: React.FC<{ p: BrushPreset; del?: boolean }> = ({ p, del }) => (
    <div className="flex items-center gap-2 rounded-lg bg-inset/60 border border-line-soft px-2 py-1.5 hover:border-accent/50">
      <button onClick={() => apply(p)} data-brush={p.name} className="flex-1 min-w-0 flex items-center gap-2 text-left"><span className="w-8 h-8 rounded bg-black/40 flex items-center justify-center"><span className="rounded-full bg-ink" style={{ width: Math.max(4, Math.min(24, p.size / 4)), height: Math.max(3, Math.min(24, (p.size / 4) * p.roundness)), opacity: 0.4 + p.hardness * 0.6, transform: `rotate(${p.angle}deg)`, filter: `blur(${(1 - p.hardness) * 2.5}px)` }} /></span>
        <span className="min-w-0"><span className="block text-xs text-ink truncate">{p.name}</span><span className="block text-[10px] text-faint">{p.size}px · {Math.round(p.hardness * 100)}% hard · flow {Math.round(p.flow * 100)}%</span></span></button>
      {del && <button onClick={() => save(mine.filter(m => m.name !== p.name))} aria-label={`Delete ${p.name}`} className="text-faint hover:text-ink"><Trash2 size={13} /></button>}
    </div>
  );
  return (
    <div className="p-3 space-y-3" data-testid="brushes-panel">
      {['Basic', 'General', 'Dry Media', 'Wet Media', 'Special Effects'].map(g => { const l = BUILTIN_BRUSHES.filter(p => (p.group ?? 'Basic') === g); return l.length ? <Section key={g} title={g}><div className="space-y-1.5">{l.map(p => <Row key={p.name} p={p} />)}</div></Section> : null; })}
      <Section title="Mine">
        <div className="space-y-1.5">{mine.map(p => <Row key={p.name} p={p} del />)}</div>
        <div className="flex gap-1.5"><input value={name} onChange={e => setName(e.target.value)} placeholder="Name this brush" aria-label="Preset name" className="flex-1 h-8 rounded-lg bg-inset border border-line px-2 text-xs text-ink placeholder:text-faint outline-none focus:border-accent" />
          <Button size="sm" disabled={!name.trim()} onClick={() => { const n = name.trim().slice(0, 40); save([...mine.filter(m => m.name !== n), current(n)]); setName(''); }}>Save current</Button></div>
        <div className="flex gap-1.5"><Button size="sm" onClick={() => file.current?.click()}><Upload size={13} className="inline mr-1" />Import</Button><Button size="sm" onClick={() => void exportAll()}><Download size={13} className="inline mr-1" />Export</Button>
          <input ref={file} type="file" accept=".json,application/json" hidden onChange={e => { void importFile(e.target.files?.[0]); e.target.value = ''; }} aria-label="Import brush presets" /></div>
        <div className="text-[10px] text-faint">Presets keep size, hardness, opacity, flow, spacing, roundness, angle, blend, smoothing, pressure and the engine settings (tip, dynamics, scattering, texture, colour, transfer). Custom image tips are not available; tips are the built-in procedural set.</div>
      </Section>
    </div>
  );
};

/* ---------------------------------------------------------------------- Masks */
export const MasksPanel: React.FC<{ ctl: EditorController }> = ({ ctl }) => {
  const L = ctl.doc.active, [grow, setGrow] = useState(0);
  useEffect(() => { setGrow(0); }, [L?.id, L?.mask]);
  if (!L) return <div className="p-3 text-xs text-dim" data-testid="masks-panel">Select a layer to work with its mask.</div>;
  const live = (g: number) => ctl.refineLayerMask({ grow: g, feather: 0, density: 1 });
  const done = () => ctl.refineLayerMask({ grow, feather: 0, density: 1 }, true);
  return (
    <div className="p-3 space-y-3" data-testid="masks-panel">
      <div className="text-xs text-ink">{L.name}: {L.mask ? 'has a mask' : 'no mask'}</div>
      <div className="flex flex-wrap gap-1.5">
        <Button size="sm" onClick={() => ctl.addMask('reveal')} disabled={Boolean(L.mask)}>Add (reveal)</Button><Button size="sm" onClick={() => ctl.addMask('hide')} disabled={Boolean(L.mask)}>Add (hide)</Button>
        <Button size="sm" onClick={() => ctl.addMask('selection')} disabled={Boolean(L.mask) || !ctl.doc.sel}>From selection</Button>
        <Button size="sm" data-testid="mask-from-alpha" onClick={() => ctl.maskFromTransparency()} disabled={Boolean(L.mask) || L.kind === 'group' || L.kind === 'adjust'} title="Mask that matches where the layer has pixels">From transparency</Button>
      </div>
      {L.kind !== 'group' && <div className="space-y-1"><div className="text-[10px] uppercase tracking-wide text-faint">Selection and mask</div>
        <div className="flex flex-wrap gap-1.5">
          <Button size="sm" data-testid="mask-sel-add" disabled={!ctl.doc.sel} onClick={() => ctl.maskWithSelection('add')} title="Reveal the selected area">Add selection</Button>
          <Button size="sm" data-testid="mask-sel-sub" disabled={!ctl.doc.sel} onClick={() => ctl.maskWithSelection('subtract')} title="Hide the selected area">Subtract selection</Button>
          <Button size="sm" data-testid="mask-sel-int" disabled={!ctl.doc.sel} onClick={() => ctl.maskWithSelection('intersect')} title="Keep only where mask and selection overlap">Intersect</Button>
          <Button size="sm" data-testid="mask-select-and-mask" disabled={!L.mask} onClick={() => ui.openDialog('select-mask')} title="Refine the mask edge (guided filter, smooth, feather, edge brush)">Select and Mask…</Button>
        </div></div>}
      {L.mask && <>
        <div className="flex flex-wrap gap-1.5">
          <Button size="sm" onClick={() => ctl.invertLayerMask()}>Invert</Button><Button size="sm" onClick={() => ctl.layerMaskToSelection()}>Load as selection</Button>
          <Button size="sm" onClick={() => ctl.removeMask(true)}>Apply</Button><Button size="sm" variant="danger" onClick={() => ctl.removeMask(false)}>Delete</Button>
        </div>
        {ctl.canUnlinkMask && <label className="flex items-center gap-2 text-[11px] text-dim"><input type="checkbox" data-testid="mask-linked" checked={!L.maskXf} onChange={e => ctl.setMaskLinked(e.target.checked)} className="accent-accent" />Linked to the layer (untick to keep the mask in place when the layer moves)</label>}
        <label className="flex items-center gap-2 text-[11px] text-dim"><input type="checkbox" data-testid="mask-edit" checked={ctl.maskEdit} onChange={e => ctl.setMaskEdit(e.target.checked)} className="accent-accent" />Paint on the mask (Brush, Pencil, Eraser, Gradient and Fill use black / white)</label>
        <div className="flex flex-wrap gap-1.5 items-center text-[11px] text-dim">Fill mask:
          <Button size="sm" data-testid="mask-fill-black" onClick={() => ctl.fillMask('black')} title="Hide everything (or the selection)">Black</Button>
          <Button size="sm" data-testid="mask-fill-white" onClick={() => ctl.fillMask('white')} title="Reveal everything (or the selection)">White</Button>
          <Button size="sm" data-testid="mask-fill-fg" onClick={() => ctl.fillMask('fg')}>Foreground</Button>
          <Button size="sm" data-testid="mask-fill-bg" onClick={() => ctl.fillMask('bg')}>Background</Button>
        </div>
        <label className="flex items-center gap-2 text-[11px] text-dim"><input type="checkbox" checked={L.maskOn} onChange={e => ctl.change(() => { L.maskOn = e.target.checked; ctl.doc.bump(L, 'mask'); }, 'Mask on/off')} className="accent-accent" />Mask enabled</label>
        <label className="flex items-center gap-2 text-[11px] text-dim">View
          <select value={ctl.maskView} onChange={e => { ctl.maskView = e.target.value as typeof ctl.maskView; ctl.emit(); }} aria-label="Mask view" className="rounded-md bg-inset border border-line-soft px-2 py-1 text-[11px] text-ink">{MASK_VIEWS.map(m => <option key={m.id} value={m.id}>{m.label}</option>)}</select></label>
        <MaskPropsSliders ctl={ctl} L={L} />
        <Slider label="Grow / shrink" value={grow} min={-30} max={30} onChange={v => { setGrow(v); live(v); }} onCommit={done} fmt={v => `${v}px`} />
        <div className="text-[10px] text-faint">Grow / shrink changes the mask itself (undoable); Density and Feather above stay adjustable.</div>
        <div className="text-[10px] text-faint">Paint on the mask with the Mask brush (K). Alt reveals.</div>
      </>}
      {!L.mask && L.vmask && <label className="flex items-center gap-2 text-[11px] text-dim">View
        <select value={ctl.maskView} onChange={e => { ctl.maskView = e.target.value as typeof ctl.maskView; ctl.emit(); }} aria-label="Mask view" className="rounded-md bg-inset border border-line-soft px-2 py-1 text-[11px] text-ink">{MASK_VIEWS.map(m => <option key={m.id} value={m.id}>{m.label}</option>)}</select></label>}
      <div className="flex items-center gap-2" data-testid="all-objects"><Button size="sm" data-testid="mask-all-objects" disabled={!!ctl.busy || !['image', 'paint', 'text', 'shape'].includes(L.kind)} onClick={() => void ctl.maskAllObjects()} title="Finds every separate object with the local Segment Anything model (downloaded on first use) and gives each its own layer and mask in a new group">Mask All Objects</Button><span className="text-[10px] text-faint">needs the object model (downloads once)</span></div>
      <VectorMaskSection ctl={ctl} L={L} />
      <LuminositySection key={L.id} ctl={ctl} L={L} />
      <SmartObjectSection ctl={ctl} L={L} />
      <SmartFiltersSection ctl={ctl} L={L} />
    </div>
  );
};

/* ---------------------------------------------------------------- Adjustments */
const ADJUST_ICON: Record<AdjustKind, React.ReactNode> = {
  brightness: <Sun size={15} />, levels: <BarChart3 size={15} />, curves: <Spline size={15} />, exposure: <Aperture size={15} />,
  vibrance: <Droplet size={15} />, hue: <Palette size={15} />, balance: <Scale size={15} />, bw: <Contrast size={15} />, filter: <FilterIcon size={15} />, mixer: <SlidersHorizontal size={15} />, desaturate: <Waves size={15} />,
  invert: <SunMoon size={15} />, posterize: <Layers2 size={15} />, threshold: <Eclipse size={15} />, gradmap: <Blend size={15} />, selective: <Pipette size={15} />,
};
export const AdjustmentsPanel: React.FC<{ ctl: EditorController }> = ({ ctl }) => {
  const [groupOpen, setGroupOpen] = useState<Record<string, boolean>>(() => tryStore.get('ai-image-studio.adjust-groups', {} as Record<string, boolean>));
  const L = ctl.doc.active, A = L?.kind === 'adjust' ? L.adjust : null;
  const edit = (fn: (a: AdjustParams) => void, label?: string) => { if (!A || !L) return; ctl.change(() => { fn(A); ctl.doc.bump(L); }, label); };
  const live = (fn: (a: AdjustParams) => void) => edit(fn); const commit = (label: string) => () => ctl.change(() => undefined, label);
  const cb = A?.colorBalance ?? null;
  return (
    <div className="p-3 space-y-3" data-testid="adjustments-panel">
      <Section title="Add an adjustment layer (non-destructive)">
        <div className="space-y-1" data-testid="adjust-groups">
          {ADJUST_GROUPS.map(g => {
            const open = groupOpen[g.id] !== false;
            return (
              <div key={g.id} data-testid={`adjust-group-${g.id}`} className="rounded-lg border border-line-soft overflow-hidden">
                <button aria-expanded={open} data-testid={`adjust-group-toggle-${g.id}`} onClick={() => setGroupOpen(o => { const n = { ...o, [g.id]: !open }; tryStore.set('ai-image-studio.adjust-groups', n); return n; })}
                  className="w-full h-6 flex items-center gap-1 px-1.5 bg-raised/40 hover:bg-raised/70 text-[10px] uppercase tracking-wide text-faint font-semibold">
                  {open ? <ChevronDown size={12} /> : <ChevronRight size={12} />}{g.label}<span className="ml-auto font-normal normal-case">{g.kinds.length}</span>
                </button>
                {open && <div className="grid grid-cols-4 gap-1 p-1.5">{g.kinds.map(id => { const k = adjustKind(id); return (
                  <button key={id} data-adjust={id} title={`Add an adjustment layer: ${k.label}`} aria-label={k.label} onClick={() => ctl.change(() => { ctl.doc.addAdjust(k.make(), k.label); }, k.label)}
                    className="flex flex-col items-center gap-0.5 rounded-lg px-0.5 py-1.5 bg-raised text-ink hover:bg-raised-2 border border-line-soft">
                    <span className="text-dim">{ADJUST_ICON[id]}</span><span className="text-[9px] leading-tight text-center line-clamp-2">{k.label}</span>
                  </button>); })}</div>}
              </div>
            );
          })}
        </div>
        <Button size="sm" data-testid="adjust-add-lookup" onClick={() => pickCube(ctl, (n, c) => ctl.addColorLookup(n, c))} title="Apply a 3D .cube lookup table as an adjustment layer">Color Lookup (.cube)…</Button>
        <div className="text-[10px] text-faint">Affects every layer below it (or only the one directly below with "clip"). Use a layer mask or vector mask to limit where. Hide the layer (eye) to preview before and after.</div>
      </Section>
      <FillLayersSection ctl={ctl} L={L ?? null} />
      {!A && <div className="text-[11px] text-dim">Select an adjustment layer to edit it here.</div>}
      {A && L && <Section title={`Editing: ${L.name}`}>
        <AdjustExtras ctl={ctl} L={L} onEdit={edit} />
        <div className="space-y-1.5">
          <Slider label="Brightness" value={A.brightness} min={-100} max={100} onChange={v => live(a => { a.brightness = v; })} onCommit={commit('Brightness')} />
          <Slider label="Contrast" value={A.contrast} min={-100} max={100} onChange={v => live(a => { a.contrast = v; })} onCommit={commit('Contrast')} />
          <Slider label="Exposure" value={A.exposure} min={-100} max={100} onChange={v => live(a => { a.exposure = v; })} onCommit={commit('Exposure')} />
          <Slider label="Hue" value={A.hue} min={-180} max={180} onChange={v => live(a => { a.hue = v; })} onCommit={commit('Hue')} />
          <Slider label="Saturation" value={A.saturation} min={-100} max={100} onChange={v => live(a => { a.saturation = v; })} onCommit={commit('Saturation')} />
          <Slider label="Vibrance" value={A.vibrance} min={-100} max={100} onChange={v => live(a => { a.vibrance = v; })} onCommit={commit('Vibrance')} />
          <Slider label="Temperature" value={A.temperature} min={-100} max={100} onChange={v => live(a => { a.temperature = v; })} onCommit={commit('Temperature')} />
          <Slider label="Tint" value={A.tint} min={-100} max={100} onChange={v => live(a => { a.tint = v; })} onCommit={commit('Tint')} />
        </div>
        <label className="flex items-center gap-2 text-[11px] text-dim"><input type="checkbox" checked={A.blackWhite} onChange={e => edit(a => { a.blackWhite = e.target.checked; }, 'Black & white')} className="accent-accent" />Black &amp; white</label>
        <label className="flex items-center gap-2 text-[11px] text-dim"><input type="checkbox" checked={A.invert} onChange={e => edit(a => { a.invert = e.target.checked; }, 'Invert')} className="accent-accent" />Invert</label>
        {A.hsl && <div className="space-y-1.5 pt-1" data-testid="hsl-editor"><div className="text-[10px] uppercase tracking-wide text-faint">Hue / Saturation: lightness, colorize, colour ranges</div>
          <Slider label="Lightness" value={A.hsl.lightness} min={-100} max={100} onChange={v => live(a => { a.hsl!.lightness = v; })} onCommit={commit('Lightness')} />
          <label className="flex items-center gap-2 text-[11px] text-dim"><input type="checkbox" data-testid="hsl-colorize" checked={A.hsl.colorize} onChange={e => edit(a => { a.hsl!.colorize = e.target.checked; }, 'Colorize')} className="accent-accent" />Colorize</label>
          {A.hsl.colorize && <><Slider label="Colour hue" value={A.hsl.colorizeHue} min={0} max={360} onChange={v => live(a => { a.hsl!.colorizeHue = v; })} onCommit={commit('Colorize')} />
            <Slider label="Colour sat." value={A.hsl.colorizeSaturation} min={0} max={100} onChange={v => live(a => { a.hsl!.colorizeSaturation = v; })} onCommit={commit('Colorize')} /></>}
          {A.hsl.ranges.map((r, i) => <details key={i} className="rounded-md bg-inset border border-line-soft px-2 py-1"><summary className="text-[11px] text-ink cursor-pointer">{RANGE_NAMES[i]}</summary>
            <div className="space-y-1.5 pt-1">
              <Slider label="Hue" value={r.hue} min={-180} max={180} onChange={v => live(a => { a.hsl!.ranges[i].hue = v; })} onCommit={commit(`${RANGE_NAMES[i]} hue`)} />
              <Slider label="Saturation" value={r.saturation} min={-100} max={100} onChange={v => live(a => { a.hsl!.ranges[i].saturation = v; })} onCommit={commit(`${RANGE_NAMES[i]} saturation`)} />
              <Slider label="Lightness" value={r.lightness} min={-100} max={100} onChange={v => live(a => { a.hsl!.ranges[i].lightness = v; })} onCommit={commit(`${RANGE_NAMES[i]} lightness`)} /></div></details>)}
          <div className="text-[10px] text-faint">Each colour range blends smoothly into its neighbours; the Hue, Saturation and Vibrance sliders above still affect the whole image.</div></div>}
        {A.channelMixer && <div className="space-y-1.5 pt-1" data-testid="mixer-editor"><div className="text-[10px] uppercase tracking-wide text-faint">Channel mixer</div>
          <label className="flex items-center gap-2 text-[11px] text-dim"><input type="checkbox" data-testid="mixer-mono" checked={A.channelMixer.monochrome} onChange={e => edit(a => { a.channelMixer!.monochrome = e.target.checked; if (e.target.checked && a.channelMixer!.matrix.length < 1) a.channelMixer!.matrix = NEUTRAL_MIXER().matrix; }, 'Channel mixer')} className="accent-accent" />Monochrome (gray output from the Red, Green, Blue sources)</label>
          {(A.channelMixer.monochrome ? [0] : [0, 1, 2]).map(o => <div key={o} className="space-y-1"><div className="text-[10px] text-faint">{A.channelMixer!.monochrome ? 'Gray' : `Output ${['Red', 'Green', 'Blue'][o]}`}</div>
            {['Red', 'Green', 'Blue', 'Constant'].map((l, j) => <Slider key={j} label={l} value={A.channelMixer!.matrix[o][j]} min={j === 3 ? -100 : -200} max={j === 3 ? 100 : 200} onChange={v => live(a => { a.channelMixer!.matrix[o][j] = v; })} onCommit={commit('Channel mixer')} fmt={v => `${v}%`} />)}</div>)}</div>}
        {A.selectiveColor && <div className="space-y-1.5 pt-1" data-testid="selective-editor"><div className="text-[10px] uppercase tracking-wide text-faint">Selective color</div>
          <label className="flex items-center gap-2 text-[11px] text-dim"><input type="checkbox" checked={A.selectiveColor.relative} onChange={e => edit(a => { a.selectiveColor!.relative = e.target.checked; }, 'Selective color')} className="accent-accent" />Relative (scales with the colour already there)</label>
          {SELECTIVE_RANGES.map((n, i) => <details key={n} className="rounded-md bg-inset border border-line-soft px-2 py-1"><summary className="text-[11px] text-ink cursor-pointer capitalize">{n}</summary>
            <div className="space-y-1.5 pt-1">{['Cyan', 'Magenta', 'Yellow', 'Black'].map((l, j) => <Slider key={j} label={l} value={A.selectiveColor!.adj[i][j]} min={-100} max={100} onChange={v => live(a => { a.selectiveColor!.adj[i][j] = v; })} onCommit={commit(`Selective ${n}`)} fmt={v => `${v}%`} />)}</div></details>)}</div>}
        {A.blackWhite && A.bwWeights && <div className="space-y-1.5 pt-1" data-testid="bw-weights"><div className="text-[10px] uppercase tracking-wide text-faint">Black &amp; White: how bright each colour becomes</div>
          {['Reds', 'Yellows', 'Greens', 'Cyans', 'Blues', 'Magentas'].map((l, i) => <Slider key={l} label={l} value={A.bwWeights![i]} min={-200} max={300} onChange={v => live(a => { a.bwWeights![i] = v; })} onCommit={commit('Black & white mix')} fmt={v => `${v}%`} />)}
          <div><Button size="sm" onClick={() => edit(a => { a.bwWeights = DEFAULT_BW_WEIGHTS(); }, 'Black & white mix')}>Default mix</Button></div></div>}
        {A.gradientMap && <div className="space-y-1.5 pt-1" data-testid="gradmap-editor"><div className="text-[10px] uppercase tracking-wide text-faint">Gradient map: shadows to highlights</div>
          <div className="h-5 rounded border border-line-soft" style={{ background: `linear-gradient(90deg, ${[...A.gradientMap].sort((a, b) => a.t - b.t).map(s => `rgb(${s.r},${s.g},${s.b}) ${Math.round(s.t * 100)}%`).join(', ')})` }} aria-label="Gradient preview" />
          {A.gradientMap.map((s, i) => { const hx = '#' + [s.r, s.g, s.b].map(v => Math.round(v).toString(16).padStart(2, '0')).join(''); return (
            <div key={i} className="flex items-center gap-2" data-testid={`gradmap-stop-${i}`}>
              <input type="color" value={hx} aria-label={`Stop ${i + 1} colour`} onChange={e => { const n = parseInt(e.target.value.slice(1), 16); live(a => { const g = a.gradientMap![i]; g.r = (n >> 16) & 255; g.g = (n >> 8) & 255; g.b = n & 255; }); }} onBlur={() => commit('Gradient map')()} className="w-9 h-7 p-0 bg-transparent border border-line rounded" />
              <input type="range" min={0} max={100} value={Math.round(s.t * 100)} aria-label={`Stop ${i + 1} position`} onChange={e => live(a => { a.gradientMap![i].t = Number(e.target.value) / 100; })} onPointerUp={() => commit('Gradient map')()} className="flex-1 accent-accent" />
              <span className="w-9 text-right font-mono text-[10px] text-dim">{Math.round(s.t * 100)}%</span>
              <button aria-label={`Remove stop ${i + 1}`} disabled={A.gradientMap!.length <= 2} onClick={() => edit(a => { a.gradientMap!.splice(i, 1); }, 'Gradient map')} className="px-1.5 text-dim hover:text-ink disabled:opacity-30">✕</button>
            </div>); })}
          <div className="flex gap-1.5"><Button size="sm" data-testid="gradmap-add" disabled={A.gradientMap.length >= 8} onClick={() => edit(a => { a.gradientMap!.push({ t: 0.5, r: 128, g: 128, b: 128 }); }, 'Gradient map')}>Add stop</Button>
            <Button size="sm" data-testid="gradmap-reverse" onClick={() => edit(a => { a.gradientMap = a.gradientMap!.map(s => ({ ...s, t: 1 - s.t })); }, 'Gradient map')}>Reverse</Button></div></div>}
        {A.levels && <div className="space-y-1.5 pt-1"><div className="text-[10px] uppercase tracking-wide text-faint">Levels</div>
          <Slider label="Black point" value={A.levels.inLow} min={0} max={254} onChange={v => live(a => { a.levels!.inLow = Math.min(v, a.levels!.inHigh - 1); })} onCommit={commit('Levels')} />
          <Slider label="Gamma" value={A.levels.gamma} min={0.2} max={4} step={0.05} onChange={v => live(a => { a.levels!.gamma = v; })} onCommit={commit('Levels')} fmt={v => v.toFixed(2)} />
          <Slider label="White point" value={A.levels.inHigh} min={1} max={255} onChange={v => live(a => { a.levels!.inHigh = Math.max(v, a.levels!.inLow + 1); })} onCommit={commit('Levels')} /></div>}
        {A.curves && <div className="space-y-1.5 pt-1"><div className="text-[10px] uppercase tracking-wide text-faint">Curves (3 points)</div>
          <Slider label="Shadows" value={Math.round(A.curves[0].y * 100)} min={0} max={50} onChange={v => live(a => { a.curves![0].y = v / 100; })} onCommit={commit('Curves')} />
          <Slider label="Midtones" value={Math.round(A.curves[1].y * 100)} min={10} max={90} onChange={v => live(a => { a.curves![1].y = v / 100; })} onCommit={commit('Curves')} />
          <Slider label="Highlights" value={Math.round(A.curves[2].y * 100)} min={50} max={100} onChange={v => live(a => { a.curves![2].y = v / 100; })} onCommit={commit('Curves')} /></div>}
        {cb && <div className="space-y-1.5 pt-1"><div className="text-[10px] uppercase tracking-wide text-faint">Color balance</div>
          {(['shadows', 'midtones', 'highlights'] as const).map(t => <div key={t} className="space-y-1"><div className="text-[10px] text-faint capitalize">{t}</div>
            {([['r', 'Cyan ↔ Red'], ['g', 'Magenta ↔ Green'], ['b', 'Yellow ↔ Blue']] as const).map(([c, l]) => <Slider key={c} label={l} value={cb[t][c]} min={-100} max={100} onChange={v => live(a => { a.colorBalance![t][c] = v; })} onCommit={commit('Color balance')} />)}</div>)}
          <label className="flex items-center gap-2 text-[11px] text-dim"><input type="checkbox" checked={cb.preserveLuminosity} onChange={e => edit(a => { a.colorBalance!.preserveLuminosity = e.target.checked; }, 'Color balance')} className="accent-accent" />Preserve luminosity</label></div>}
        {A.photoFilter && <div className="space-y-1.5 pt-1"><div className="text-[10px] uppercase tracking-wide text-faint">Photo filter</div>
          <select value={PHOTO_FILTERS.find(f => f.color === A.photoFilter!.color)?.id ?? 'custom'} onChange={e => edit(a => { const f = PHOTO_FILTERS.find(q => q.id === e.target.value); if (f) a.photoFilter!.color = f.color; }, 'Photo filter')} aria-label="Filter" className="w-full rounded-md bg-inset border border-line-soft px-2 py-1 text-[11px] text-ink">{PHOTO_FILTERS.map(f => <option key={f.id} value={f.id}>{f.label}</option>)}<option value="custom">Custom colour</option></select>
          <input type="color" value={A.photoFilter.color} onChange={e => live(a => { a.photoFilter!.color = e.target.value; })} onBlur={commit('Photo filter')} aria-label="Filter colour" className="w-full h-7 rounded bg-transparent border border-line" />
          <Slider label="Density" value={A.photoFilter.density} min={0} max={100} onChange={v => live(a => { a.photoFilter!.density = v; })} onCommit={commit('Photo filter')} fmt={v => `${v}%`} />
          <label className="flex items-center gap-2 text-[11px] text-dim"><input type="checkbox" checked={A.photoFilter.preserveLuminosity} onChange={e => edit(a => { a.photoFilter!.preserveLuminosity = e.target.checked; }, 'Photo filter')} className="accent-accent" />Preserve luminosity</label></div>}
        {A.posterize !== null && <Slider label="Posterize levels" value={A.posterize} min={2} max={32} onChange={v => live(a => { a.posterize = v; })} onCommit={commit('Posterize')} />}
        {A.threshold !== null && <Slider label="Threshold" value={A.threshold} min={0} max={255} onChange={v => live(a => { a.threshold = v; })} onCommit={commit('Threshold')} />}
        <div className="flex gap-1.5 pt-1"><Button size="sm" onClick={() => ctl.change(() => { Object.assign(A, { channelMixer: A.channelMixer ? NEUTRAL_MIXER() : undefined, selectiveColor: A.selectiveColor ? NEUTRAL_SELECTIVE() : undefined, hsl: A.hsl ? NEUTRAL_HSL() : undefined, bwWeights: A.bwWeights ? DEFAULT_BW_WEIGHTS() : undefined, brightness: 0, contrast: 0, exposure: 0, hue: 0, saturation: 0, vibrance: 0, temperature: 0, tint: 0, blackWhite: false, invert: false, levels: A.levels ? { inLow: 0, inHigh: 255, gamma: 1 } : null, curves: A.curves ? [{ x: 0, y: 0 }, { x: 0.5, y: 0.5 }, { x: 1, y: 1 }] : null, colorBalance: A.colorBalance ? NEUTRAL_BALANCE() : null, photoFilter: A.photoFilter ? { ...A.photoFilter, density: 0 } : null, threshold: A.threshold !== null ? 128 : null, posterize: A.posterize !== null ? 5 : null }); ctl.doc.bump(L); }, 'Reset adjustment')}>Reset</Button></div>
      </Section>}
    </div>
  );
};

/* ---------------------------------------------------------------------- Export */
export const ExportPanel: React.FC<{ ctl: EditorController; toast: (t: string, k?: 'info' | 'error' | 'ok') => void }> = ({ ctl, toast }) => {
  const [o, setO] = useState<ExportOptions>(() => tryStore.get<ExportOptions>('moni.export', { format: 'png', quality: 92, scale: 100, background: '#ffffff' }));
  const [busy, setBusy] = useState(false); const f = EXPORT_FORMATS.find(x => x.id === o.format)!;
  const upd = (p: Partial<ExportOptions>) => { const n = { ...o, ...p }; setO(n); tryStore.set('moni.export', n); };
  const go = async () => { if (!ctl.doc.layers.length) { toast('Nothing to export yet.', 'info'); return; } setBusy(true); try { const r = await exportComposite(ctl, o); if (r.ok && r.path) toast(`Saved ${r.path} (${(r.bytes / 1024).toFixed(0)} KB, ${r.width}×${r.height})`, 'ok'); else if (!r.ok) toast(r.error || 'Export failed.', 'error'); } catch (e) { toast(e instanceof Error ? e.message : String(e), 'error'); } finally { setBusy(false); } };
  return (
    <div className="p-3 space-y-3" data-testid="export-panel">
      <div className="flex flex-wrap gap-1.5">{EXPORT_FORMATS.map(x => <button key={x.id} onClick={() => upd({ format: x.id })} aria-pressed={o.format === x.id} data-format={x.id} className={cx('px-2.5 py-1 rounded-lg text-[11px] font-semibold', o.format === x.id ? 'bg-brand text-white' : 'bg-raised text-dim hover:text-ink')}>{x.label}</button>)}</div>
      <div className="text-[11px] text-dim">{f.note}</div>
      {f.lossy && <Slider label="Quality" value={o.quality} min={30} max={100} onChange={v => upd({ quality: v })} fmt={v => `${v}%`} />}
      <Slider label="Scale" value={o.scale} min={10} max={400} onChange={v => upd({ scale: v })} fmt={v => `${v}%`} />
      <div className="text-[11px] text-faint font-mono">{Math.round(ctl.doc.w * o.scale / 100)} × {Math.round(ctl.doc.h * o.scale / 100)} px</div>
      {!f.alpha && <label className="flex items-center gap-2 text-[11px] text-dim">Background <input type="color" value={o.background} onChange={e => upd({ background: e.target.value })} aria-label="Export background" className="w-10 h-7 rounded bg-transparent border border-line" /></label>}
      <Button variant="primary" disabled={busy} onClick={() => void go()} data-testid="export-go"><Download size={14} className="inline mr-1" />{busy ? 'Exporting…' : `Export ${f.label}…`}</Button>
      <div className="text-[10px] text-faint">The save dialog asks before replacing an existing file, so originals are never overwritten silently. EXR is not available.</div>
    </div>
  );
};
void BLEND_MODES;

/* ------------------------------------------------------------------ Clone Source */
/** Window ▸ Clone Source: five sample slots with scale, rotation and flips, used by the Clone Stamp and the Healing brush (classic model). */
export const CloneSourcePanel: React.FC<{ ctl: EditorController }> = ({ ctl }) => {
  const slot = ctl.cloneSlots[ctl.cloneActive], ov = ctl.cloneOverlay;
  const off = slot.source && slot.anchor ? { x: Math.round(slot.source.x - slot.anchor.x), y: Math.round(slot.source.y - slot.anchor.y) } : null;
  const numCls = 'w-16 rounded-md bg-inset border border-line-soft px-1.5 py-1 text-[11px] text-ink font-mono';
  return (
    <div className="p-3 space-y-3" data-testid="clone-source-panel">
      <div className="flex gap-1.5" role="tablist" aria-label="Clone sources">
        {ctl.cloneSlots.map((s, i) => <button key={i} role="tab" aria-selected={i === ctl.cloneActive} onClick={() => ctl.selectCloneSlot(i)} data-testid={`clone-slot-${i}`}
          className={cx('w-9 h-9 rounded-lg border text-[12px] font-semibold', i === ctl.cloneActive ? 'border-accent bg-accent/15 text-accent' : 'border-line bg-raised text-dim hover:text-ink')} title={s.source ? `Source set at ${Math.round(s.source.x)}, ${Math.round(s.source.y)}` : 'Empty slot. Alt-click with the Clone Stamp or Healing brush to set it.'}>{i + 1}{s.source ? '' : '·'}</button>)}
      </div>
      <p className="text-[11px] text-dim">{slot.source ? `Sample point ${Math.round(slot.source.x)}, ${Math.round(slot.source.y)}` : 'Alt-click in the picture with the Clone Stamp or Healing brush to set this source.'}</p>
      <div className="grid grid-cols-2 gap-2 text-[11px] text-dim">
        <label className="flex items-center gap-1.5">Offset X<input type="number" disabled={!off} value={off?.x ?? ''} onChange={e => ctl.setCloneSlot({ offsetX: Number(e.target.value) || 0 })} className={numCls} aria-label="Offset X" /></label>
        <label className="flex items-center gap-1.5">Offset Y<input type="number" disabled={!off} value={off?.y ?? ''} onChange={e => ctl.setCloneSlot({ offsetY: Number(e.target.value) || 0 })} className={numCls} aria-label="Offset Y" /></label>
        <label className="flex items-center gap-1.5">W %<input type="number" min={1} max={1000} value={Math.round(slot.scale[0])} onChange={e => ctl.setCloneSlot({ width: Number(e.target.value) || 100 })} className={numCls} aria-label="Width percent" data-testid="clone-w" /></label>
        <label className="flex items-center gap-1.5">H %<input type="number" min={1} max={1000} value={Math.round(slot.scale[1])} onChange={e => ctl.setCloneSlot({ height: Number(e.target.value) || 100 })} className={numCls} aria-label="Height percent" data-testid="clone-h" /></label>
        <label className="flex items-center gap-1.5">Angle °<input type="number" min={-180} max={180} value={Math.round(slot.rotation)} onChange={e => ctl.setCloneSlot({ rotation: Number(e.target.value) || 0 })} className={numCls} aria-label="Rotation" data-testid="clone-rot" /></label>
      </div>
      <div className="flex flex-wrap gap-3 text-[11px] text-dim">
        <label className="flex items-center gap-1.5"><input type="checkbox" className="accent-accent" checked={slot.linked} onChange={e => ctl.setCloneSlot({ linked: e.target.checked })} />Keep W/H ratio</label>
        <label className="flex items-center gap-1.5"><input type="checkbox" className="accent-accent" checked={slot.flipH} onChange={e => ctl.setCloneSlot({ flipH: e.target.checked })} data-testid="clone-flip-h" />Flip horizontal</label>
        <label className="flex items-center gap-1.5"><input type="checkbox" className="accent-accent" checked={slot.flipV} onChange={e => ctl.setCloneSlot({ flipV: e.target.checked })} />Flip vertical</label>
        <Button size="sm" onClick={() => ctl.resetCloneSlot()}>Reset transform</Button>
      </div>
      <Section title="Overlay">
        <label className="flex items-center gap-1.5 text-[11px] text-dim"><input type="checkbox" className="accent-accent" checked={ov.show} onChange={e => ctl.setCloneOverlay({ show: e.target.checked })} data-testid="clone-overlay" />Show overlay</label>
        <Slider label="Opacity" value={ov.opacity} min={0} max={100} onChange={v => ctl.setCloneOverlay({ opacity: v })} fmt={v => `${v}%`} />
        <label className="flex items-center gap-2 text-[11px] text-dim"><span className="w-[88px]">Blend</span>
          <select value={ov.blend} onChange={e => ctl.setCloneOverlay({ blend: e.target.value as typeof ov.blend })} aria-label="Overlay blend" className="rounded-md bg-inset border border-line-soft px-2 py-1 text-[11px] text-ink">{['normal', 'darken', 'lighten', 'difference'].map(m => <option key={m} value={m}>{m[0].toUpperCase() + m.slice(1)}</option>)}</select></label>
      </Section>
    </div>
  );
};
