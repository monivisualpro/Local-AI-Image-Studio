/** Panels for the masking / fill-layer / Colour Lookup batch (rendered inside the Masks and Adjustments panels). */
import React, { useState } from 'react';
import type { EditorController } from '../../editor/controller';
import type { Layer } from '../../editor/doc';
import { DEFAULT_LUM, DEFAULT_MASK_PROPS, patternToTile, type FillSpec, type LumParams, type LumZone } from '../../editor/fillMask';
import { BUILTIN_PATTERNS } from '../../editor/retouch';
import { pickCube } from '../../editor/commands';
import { fieldsOf } from '../../editor/smartFx';
import { Button } from '../ui';

const Sec: React.FC<{ title: string; testid?: string; children: React.ReactNode }> = ({ title, testid, children }) => (
  <section className="space-y-1.5" data-testid={testid}><h4 className="text-[10px] uppercase tracking-wide text-faint">{title}</h4>{children}</section>);
const Sld: React.FC<{ label: string; value: number; min: number; max: number; step?: number; onChange: (v: number) => void; onCommit?: () => void; fmt?: (v: number) => string; id?: string }> = ({ label, value, min, max, step = 1, onChange, onCommit, fmt, id }) => (
  <label className="flex items-center gap-2 text-[11px] text-dim"><span className="w-[88px] shrink-0">{label}</span>
    <input type="range" data-testid={id} min={min} max={max} step={step} value={value} onChange={e => onChange(Number(e.target.value))} onPointerUp={onCommit} onKeyUp={onCommit} className="flex-1 accent-accent" aria-label={label} />
    <span className="w-10 text-right font-mono text-ink">{fmt ? fmt(value) : value}</span></label>);
const sel = 'rounded-md bg-inset border border-line-soft px-2 py-1 text-[11px] text-ink';

/** Density and Feather: stored on the layer, applied when the mask is drawn (the painted mask is never changed). */
export const MaskPropsSliders: React.FC<{ ctl: EditorController; L: Layer }> = ({ ctl, L }) => {
  const p = L.maskProps ?? DEFAULT_MASK_PROPS;
  return (
    <div className="space-y-1.5" data-testid="mask-props">
      <Sld id="mask-density" label="Density" value={Math.round(p.density * 100)} min={0} max={100} onChange={v => ctl.setMaskProps({ density: v / 100 })} onCommit={() => ctl.setMaskProps({}, 'Mask density')} fmt={v => `${v}%`} />
      <Sld id="mask-feather" label="Feather" value={p.feather} min={0} max={80} step={0.5} onChange={v => ctl.setMaskProps({ feather: v })} onCommit={() => ctl.setMaskProps({}, 'Mask feather')} fmt={v => `${v}px`} />
      <div className="text-[10px] text-faint">Density and Feather stay editable: set them back to 100% and 0 px to see the mask as painted.</div>
    </div>);
};

export const VectorMaskSection: React.FC<{ ctl: EditorController; L: Layer }> = ({ ctl, L }) => {
  const can = true, v = L.vmask, editing = ctl.vmaskEditing && ctl.vmaskEditId === L.id;
  return (
    <Sec title="Vector mask (a path hides everything outside it)" testid="vmask-section">
      {can && !v && <div className="flex flex-wrap gap-1.5">
        <Button size="sm" data-testid="vm-reveal" onClick={() => ctl.addVectorMask('reveal')} title="Whole layer visible; then reshape with Edit as path">Reveal all</Button>
        <Button size="sm" data-testid="vm-hide" onClick={() => ctl.addVectorMask('hide')}>Hide all</Button>
        <Button size="sm" data-testid="vm-path" disabled={!ctl.activePath} onClick={() => ctl.addVectorMask('path')} title="Uses the closed shapes of the active Pen path">From current path</Button>
      </div>}
      {can && v && <>
        <label className="flex items-center gap-2 text-[11px] text-dim"><input type="checkbox" data-testid="vm-on" checked={v.on} onChange={() => ctl.toggleVectorMask()} className="accent-accent" />Vector mask enabled</label>
        <div className="flex flex-wrap gap-1.5">
          {editing
            ? <Button size="sm" variant="primary" data-testid="vm-stop" onClick={() => ctl.stopVectorMaskEdit()} title="Stop following the Pen tools">Done editing</Button>
            : <Button size="sm" variant="primary" data-testid="vm-canvas" disabled={!v.path} onClick={() => ctl.editVectorMask(true)} title="Shows the shape on the canvas; the Direct Selection and Pen tools now reshape the mask live">Edit on canvas</Button>}
          <Button size="sm" data-testid="vm-edit" disabled={!v.path} onClick={() => ctl.vectorMaskToWorkPath()} title="Puts the shape back as the Work Path; reshape it with the Pen tools, then choose Replace from current path">Edit as path</Button>
          <Button size="sm" data-testid="vm-replace" disabled={!ctl.activePath} onClick={() => { ctl.deleteVectorMask(); ctl.addVectorMask('path'); }}>Replace from current path</Button>
          <Button size="sm" data-testid="vm-raster" onClick={() => ctl.rasterizeVectorMask()} title="Turns the shape into a pixel mask">Rasterize</Button>
          <Button size="sm" variant="danger" data-testid="vm-delete" onClick={() => ctl.deleteVectorMask()}>Delete</Button>
        </div>
      </>}
      <div className="text-[10px] text-faint">The shape is stored with the layer, so it moves, scales and rotates with it (groups and adjustment layers keep it in document space). Saved in .lasproj.</div>
    </Sec>);
};

export const LuminositySection: React.FC<{ ctl: EditorController; L: Layer }> = ({ ctl, L }) => {
  const [p, setP] = useState<LumParams>(DEFAULT_LUM), [src, setSrc] = useState<'layer' | 'picture'>(L.kind === 'adjust' || L.kind === 'group' ? 'picture' : 'layer');
  const docOnly = L.kind === 'adjust' || L.kind === 'group' || L.kind === 'fill';
  return (
    <Sec title="Luminosity mask (lights, midtones or darks)" testid="lum-section">
      <div className="flex items-center gap-2 text-[11px] text-dim">
        <select aria-label="Tonal range" data-testid="lum-zone" value={p.zone} onChange={e => setP({ ...p, zone: e.target.value as LumZone })} className={sel}><option value="lights">Lights</option><option value="mids">Midtones</option><option value="darks">Darks</option></select>
        <select aria-label="Measure on" data-testid="lum-source" value={docOnly ? 'picture' : src} disabled={docOnly} onChange={e => setSrc(e.target.value as 'layer' | 'picture')} className={sel}><option value="layer">This layer</option><option value="picture">Picture below</option></select>
      </div>
      <Sld id="lum-threshold" label="Threshold" value={p.threshold} min={0} max={255} onChange={v => setP({ ...p, threshold: v })} />
      <Sld id="lum-softness" label="Softness" value={p.softness} min={0} max={128} onChange={v => setP({ ...p, softness: v })} />
      <div className="flex flex-wrap gap-1.5">
        <Button size="sm" data-testid="lum-make" onClick={() => ctl.maskFromLuminosity(p, docOnly ? 'picture' : src)} title="Replaces this layer's mask with the chosen tonal range">Make mask</Button>
        <Button size="sm" data-testid="lum-select" onClick={() => ctl.selectLuminosity(p)} title="The same range as a selection of the whole picture">Select only</Button>
      </div>
      <div className="text-[10px] text-faint">Handy on an adjustment layer: "Lights" + a brightness drop darkens only the bright areas. Make mask replaces any existing mask on this layer.</div>
    </Sec>);
};

/** Clip toggle + Colour Lookup editor for the active adjustment layer. */
export const AdjustExtras: React.FC<{ ctl: EditorController; L: Layer; onEdit: (fn: (a: NonNullable<Layer['adjust']>) => void, label?: string) => void }> = ({ ctl, L, onEdit }) => {
  const A = L.adjust; if (!A) return null;
  return (
    <div className="space-y-1.5 pt-1">
      <label className="flex items-center gap-2 text-[11px] text-dim" title="Only the layer directly below is changed (the standard clip to layer)">
        <input type="checkbox" data-testid="adj-clip" checked={L.clip} onChange={() => ctl.toggleClip()} className="accent-accent" />Affects only the layer below (clip)</label>
      {A.lookup && <div className="space-y-1.5" data-testid="lookup-editor"><div className="text-[10px] uppercase tracking-wide text-faint">Color lookup table</div>
        <div className="text-[11px] text-ink truncate" data-testid="lookup-name">{A.lookup.name}</div>
        <Sld id="lookup-strength" label="Strength" value={A.lookup.strength} min={0} max={100} onChange={v => onEdit(a => { a.lookup!.strength = v; })} onCommit={() => ctl.change(() => undefined, 'Lookup strength')} fmt={v => `${v}%`} />
        <Button size="sm" data-testid="lookup-replace" onClick={() => pickCube(ctl, (n, c) => ctl.replaceColorLookup(n, c))}>Choose another .cube…</Button></div>}
    </div>);
};

const fmtHex = (h: string) => (/^#[0-9a-f]{6}$/i.test(h) ? h : '#000000');
/** Add Solid / Gradient / Pattern fill layers, and edit the active one. */
export const FillLayersSection: React.FC<{ ctl: EditorController; L: Layer | null }> = ({ ctl, L }) => {
  const F = L?.kind === 'fill' ? L.fill : undefined;
  const upd = (fn: (f: FillSpec) => void) => ctl.editFill(fn), done = (label: string) => () => ctl.editFill(() => undefined, label);
  const customs = [...ctl.customPatterns.keys()];
  return (
    <Sec title="Fill layers (editable colour, gradient or pattern)" testid="fill-section">
      <div className="grid grid-cols-3 gap-1">
        {(['solid', 'gradient', 'pattern'] as const).map(t => <button key={t} data-testid={`fill-add-${t}`} onClick={() => ctl.addFillLayer(t)} className="rounded-lg px-1 py-1.5 bg-raised text-ink hover:bg-raised-2 border border-line-soft text-[10px] capitalize">+ {t === 'solid' ? 'Solid colour' : t}</button>)}
      </div>
      {L?.kind === 'fill' && !F && <div className="text-[11px] text-dim">This fill layer was made before fills were editable. Add a new fill layer to edit its settings.</div>}
      {F && <div className="space-y-1.5" data-testid="fill-editor">
        <div className="text-[10px] text-faint">Change this fill to:</div>
        <div className="flex gap-1">{(['solid', 'gradient', 'pattern'] as const).map(t => <button key={t} data-testid={`fill-type-${t}`} aria-pressed={F.type === t} onClick={() => { if (F.type !== t) ctl.setFillType(t); }}
          className={`flex-1 rounded-md px-1 py-1 text-[10px] capitalize border ${F.type === t ? 'bg-accent text-base border-accent' : 'bg-raised text-ink border-line-soft'}`}>{t}</button>)}</div>
        {F.type === 'solid' && <input type="color" data-testid="fill-color" aria-label="Fill colour" value={fmtHex(F.color)} onChange={e => upd(f => { if (f.type === 'solid') f.color = e.target.value; })} onBlur={done('Fill colour')} className="w-full h-7 rounded bg-transparent border border-line" />}
        {F.type === 'gradient' && <>
          <div className="h-5 rounded border border-line-soft" style={{ background: `linear-gradient(90deg, ${[...F.stops].sort((a, b) => a.t - b.t).map(s => `${s.color} ${Math.round((F.reverse ? 1 - s.t : s.t) * 100)}%`).join(', ')})` }} aria-label="Gradient preview" />
          <div className="flex items-center gap-2 text-[11px] text-dim"><select aria-label="Gradient style" data-testid="fill-grad-kind" value={F.kind} onChange={e => { ctl.editFill(f => { if (f.type === 'gradient') f.kind = e.target.value as 'linear' | 'radial'; }, 'Gradient style'); }} className={sel}><option value="linear">Linear</option><option value="radial">Radial</option></select>
            <label className="flex items-center gap-1"><input type="checkbox" data-testid="fill-reverse" checked={F.reverse} onChange={e => ctl.editFill(f => { if (f.type === 'gradient') f.reverse = e.target.checked; }, 'Gradient reverse')} className="accent-accent" />Reverse</label></div>
          {F.kind === 'linear' && <Sld id="fill-angle" label="Angle" value={F.angle} min={0} max={360} onChange={v => upd(f => { if (f.type === 'gradient') f.angle = v; })} onCommit={done('Gradient angle')} fmt={v => `${v}°`} />}
          <Sld id="fill-scale" label="Scale" value={F.scale} min={10} max={400} onChange={v => upd(f => { if (f.type === 'gradient') f.scale = v; })} onCommit={done('Gradient scale')} fmt={v => `${v}%`} />
          {F.stops.map((s, i) => <div key={i} className="flex items-center gap-2" data-testid={`fill-stop-${i}`}>
            <input type="color" aria-label={`Stop ${i + 1} colour`} value={fmtHex(s.color)} onChange={e => upd(f => { if (f.type === 'gradient') f.stops[i].color = e.target.value; })} onBlur={done('Gradient colour')} className="w-8 h-6 rounded bg-transparent border border-line" />
            <input type="range" min={0} max={100} value={Math.round(s.t * 100)} aria-label={`Stop ${i + 1} position`} onChange={e => upd(f => { if (f.type === 'gradient') f.stops[i].t = Number(e.target.value) / 100; })} onPointerUp={done('Gradient stop')} className="flex-1 accent-accent" />
            <input type="range" min={0} max={100} value={Math.round((s.alpha ?? 1) * 100)} aria-label={`Stop ${i + 1} opacity`} title="Stop opacity" onChange={e => upd(f => { if (f.type === 'gradient') f.stops[i].alpha = Number(e.target.value) / 100; })} onPointerUp={done('Gradient opacity')} className="w-14 accent-accent" />
            <button aria-label={`Remove stop ${i + 1}`} disabled={F.stops.length <= 2} onClick={() => ctl.editFill(f => { if (f.type === 'gradient') f.stops.splice(i, 1); }, 'Gradient stop')} className="px-1.5 text-dim hover:text-ink disabled:opacity-30">✕</button></div>)}
          <Button size="sm" data-testid="fill-add-stop" disabled={F.stops.length >= 8} onClick={() => ctl.editFill(f => { if (f.type === 'gradient') f.stops.push({ t: 0.5, color: '#808080' }); }, 'Gradient stop')}>Add stop</Button>
        </>}
        {F.type === 'pattern' && <>
          <select aria-label="Pattern" data-testid="fill-pattern" value={F.id} onChange={e => ctl.editFill(f => { if (f.type === 'pattern') { f.id = e.target.value; const cp = ctl.customPatterns.get(e.target.value); if (cp) f.tile = patternToTile(cp); else delete f.tile; } }, 'Pattern')} className={sel + ' w-full'}>
            {BUILTIN_PATTERNS.map(b => <option key={b.id} value={b.id}>{b.label}</option>)}{customs.map(c => <option key={c} value={c}>Custom: {c}</option>)}
            {F.tile && !customs.includes(F.id) && <option value={F.id}>Custom (saved with this layer)</option>}</select>
          <Sld id="fill-pscale" label="Scale" value={F.scale} min={25} max={800} onChange={v => upd(f => { if (f.type === 'pattern') f.scale = v; })} onCommit={done('Pattern scale')} fmt={v => `${v}%`} />
        </>}
        <div className="text-[10px] text-faint">Use a layer mask or vector mask to limit where the fill shows. Gradient angle: 0° = bottom to top, 90° = left to right.</div>
      </div>}
    </Sec>);
};

/** Smart objects: the original contents are kept; Edit Contents opens them in a tab, Replace Contents swaps them, transforms stay recorded. */
export const SmartObjectSection: React.FC<{ ctl: EditorController; L: Layer }> = ({ ctl, L }) => {
  const so = L.so;
  return (
    <Sec title="Smart object" testid="so-section">
      {!so ? (
        <>
          <Button size="sm" data-testid="so-convert" disabled={L.kind === 'adjust' || L.kind === 'fill'} onClick={() => ctl.convertToSmartObject()} title="Keeps the original pixels aside so the contents can be edited or replaced later">Convert to Smart Object</Button>
          <div className="text-[10px] text-faint">The original contents stay untouched. Skew, distort, warp and similar steps are recorded and replayed when you replace the contents. Filters become editable smart filters. Painting and adjustment commands are blocked until you rasterize.</div>
        </>
      ) : (
        <>
          <div className="text-[11px] text-dim" data-testid="so-info">Original {so.w}×{so.h}px{so.hasDoc ? ' · layered contents' : ''} · {so.ops.length} recorded transform{so.ops.length === 1 ? '' : 's'}</div>
          <div className="flex flex-wrap gap-1.5">
            <Button size="sm" data-testid="so-edit" onClick={() => void ctl.editSmartContents()}>Edit Contents</Button>
            <Button size="sm" data-testid="so-replace" onClick={() => { const i = document.createElement('input'); i.type = 'file'; i.accept = 'image/*'; i.onchange = () => { const f = i.files?.[0]; if (f) void ctl.replaceSmartContents(f); }; i.click(); }}>Replace Contents…</Button>
            <Button size="sm" data-testid="so-reset" disabled={!so.ops.length} onClick={() => ctl.resetSmartTransform()}>Reset Transform</Button>
            <Button size="sm" data-testid="so-raster" onClick={() => ctl.rasterizeSmartObject()}>Rasterize</Button>
          </div>
          {ctl.soContentFor && <div className="text-[10px] text-faint">You are editing the contents of “{ctl.soContentFor.name}”. Use Layer &gt; Smart Objects &gt; Update to send the changes back.</div>}
        </>
      )}
    </Sec>
  );
};

/** Smart Filters: filters stay editable (switch off, change, reorder, remove) and a filter mask limits where they act. */
export const SmartFiltersSection: React.FC<{ ctl: EditorController; L: Layer }> = ({ ctl, L }) => {
  const fx = L.smartFx;
  return (
    <Sec title="Smart filters" testid="smart-section">
      {!fx ? (
        <>
          <Button size="sm" data-testid="smart-on" disabled={!ctl.smartEligible} onClick={() => ctl.setSmartFilters(true)} title="From now on Filter menu commands are added to this layer as editable smart filters">Convert for Smart Filters</Button>
          <div className="text-[10px] text-faint">{ctl.smartEligible ? 'Filters then stay editable instead of changing the pixels. Works for the filters in the Filter menu; Adjustments and other tools still change pixels.' : 'Select a picture, paint, text or shape layer.'}</div>
        </>
      ) : (
        <>
          <label className="flex items-center gap-2 text-[11px] text-dim"><input type="checkbox" data-testid="smart-enabled" checked={fx.on} onChange={e => ctl.setSmartFilters(e.target.checked)} className="accent-accent" />Smart filters on</label>
          {!fx.filters.length && <div className="text-[10px] text-faint" data-testid="smart-empty">No filters yet. Run any command from the Filter menu: it is added here.</div>}
          <ul className="space-y-1" data-testid="smart-list">
            {fx.filters.map((f, i) => {
              const fields = fieldsOf(f);
              return (
                <li key={f.id} className="rounded-md border border-line-soft bg-inset/40 p-1.5 space-y-1" data-testid="smart-item">
                  <div className="flex items-center gap-1.5">
                    <input type="checkbox" aria-label={`${f.label} on`} data-testid="smart-item-on" checked={f.on} onChange={e => ctl.editSmartFilter(f.id, x => { x.on = e.target.checked; })} className="accent-accent" />
                    <span className="flex-1 text-[11px] text-ink truncate">{f.label}</span>
                    <button type="button" aria-label="Move up" data-testid="smart-up" disabled={i === 0} onClick={() => ctl.moveSmartFilter(f.id, -1)} className="px-1 text-dim disabled:opacity-30">↑</button>
                    <button type="button" aria-label="Move down" data-testid="smart-down" disabled={i === fx.filters.length - 1} onClick={() => ctl.moveSmartFilter(f.id, 1)} className="px-1 text-dim disabled:opacity-30">↓</button>
                    <button type="button" aria-label={`Remove ${f.label}`} data-testid="smart-remove" onClick={() => ctl.removeSmartFilter(f.id)} className="px-1 text-bad">×</button>
                  </div>
                  {f.kind === 'basic' && <Sld id="smart-amount" label="Amount" value={f.amount} min={0} max={f.key === 'blur' ? 40 : 4} step={f.key === 'blur' ? 0.5 : 0.05} onChange={v => ctl.editSmartFilter(f.id, x => { x.amount = v; }, false)} onCommit={() => ctl.editSmartFilter(f.id, () => undefined)} />}
                  {fields.map(fd => <Sld key={fd.id} id={`smart-field-${fd.id}`} label={fd.label} value={f.vals[fd.id] ?? fd.value} min={fd.min} max={fd.max} onChange={v => ctl.editSmartFilter(f.id, x => { x.vals = { ...x.vals, [fd.id]: v }; }, false)} onCommit={() => ctl.editSmartFilter(f.id, () => undefined)} />)}
                </li>);
            })}
          </ul>
          <div className="text-[10px] uppercase tracking-wide text-faint pt-1">Filter mask</div>
          <div className="flex flex-wrap gap-1.5 items-center">
            {!L.fmask ? (<>
              <Button size="sm" data-testid="fmask-add" onClick={() => ctl.addFilterMask('reveal')} title="White = filtered, black = left as it was">Add (all filtered)</Button>
              <Button size="sm" data-testid="fmask-hide" onClick={() => ctl.addFilterMask('hide')}>Add (none filtered)</Button>
              <Button size="sm" data-testid="fmask-sel" disabled={!ctl.doc.sel} onClick={() => ctl.addFilterMask('selection')}>From selection</Button>
            </>) : (<>
              <label className="flex items-center gap-1.5 text-[11px] text-dim"><input type="checkbox" data-testid="fmask-edit" checked={ctl.maskEdit && ctl.maskEditFilter} onChange={e => ctl.setMaskEdit(e.target.checked, true)} className="accent-accent" />Paint the filter mask (black = unfiltered, white = filtered)</label>
              <Button size="sm" data-testid="fmask-black" onClick={() => ctl.fillFilterMask(0)}>Fill black</Button>
              <Button size="sm" data-testid="fmask-white" onClick={() => ctl.fillFilterMask(255)}>Fill white</Button>
              <Button size="sm" data-testid="fmask-invert" onClick={() => ctl.invertFilterMask()}>Invert</Button>
              <Button size="sm" data-testid="fmask-delete" onClick={() => ctl.deleteFilterMask()}>Delete</Button>
            </>)}
          </div>
          <Button size="sm" data-testid="smart-apply" onClick={() => ctl.applySmartFilters()} title="Bakes the filters into the pixels and removes the stack">Apply (flatten into pixels)</Button>
        </>
      )}
    </Sec>
  );
};
