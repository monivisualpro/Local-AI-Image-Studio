import React, { useEffect, useState } from 'react';
import { maskBounds } from '../../editor/pixels';
import { ui } from '../../editor/uiState';
import type { EditorController } from '../../editor/controller';
import type { Layer } from '../../editor/doc';
import { NEUTRAL_ADJ } from '../../editor/types';
import { Button, cx, inputCls } from '../ui';
import { TextInspector } from '../TextInspector';
import { LayerEffectsPanel } from './LayerEffectsPanel';

const Row: React.FC<{ label: string; value: number; min: number; max: number; step?: number; fmt?: (v: number) => string; onChange: (v: number) => void; onCommit: () => void }> = ({ label, value, min, max, step = 1, fmt, onChange, onCommit }) => (
  <label className="flex items-center gap-2 text-[11px] text-dim">
    <span className="w-20 shrink-0">{label}</span>
    <input type="range" min={min} max={max} step={step} value={value} aria-label={label} onChange={e => onChange(Number(e.target.value))} onPointerUp={onCommit} onKeyUp={onCommit} className="flex-1 accent-accent" />
    <span className="w-12 text-right font-mono text-ink">{fmt ? fmt(value) : value}</span>
  </label>
);
const Sec: React.FC<{ title: string; open?: boolean; children: React.ReactNode }> = ({ title, open, children }) => (
  <details open={open} className="rounded-[12px] bg-inset border border-line/70 p-2.5">
    <summary className="cursor-pointer text-xs font-semibold text-dim">{title}</summary>
    <div className="space-y-2 pt-2.5">{children}</div>
  </details>
);
const Tog: React.FC<{ on: boolean; label: string; onChange: (v: boolean) => void }> = ({ on, label, onChange }) => (
  <label className="flex items-center gap-2 text-[11px] text-ink cursor-pointer"><input type="checkbox" checked={on} onChange={e => onChange(e.target.checked)} className="accent-accent" />{label}</label>
);


const MaskRefine: React.FC<{ ctl: EditorController; L: Layer }> = ({ ctl, L }) => {
  const [v, setV] = useState({ grow: 0, feather: 0, density: 1 });
  useEffect(() => { setV({ grow: 0, feather: 0, density: 1 }); }, [L.id]);
  const set = (p: Partial<typeof v>, commit = false) => { const n = { ...v, ...p }; setV(n); ctl.refineLayerMask(n, commit); if (commit) setV({ grow: 0, feather: 0, density: 1 }); };
  return (<div className="space-y-2">
    <Row label="Density" value={v.density} min={0} max={1} step={0.01} fmt={x => `${Math.round(x * 100)}%`} onChange={x => set({ density: x })} onCommit={() => set({}, true)} />
    <Row label="Feather" value={v.feather} min={0} max={40} fmt={x => `${x}px`} onChange={x => set({ feather: x })} onCommit={() => set({}, true)} />
    <Row label="Shrink / grow" value={v.grow} min={-20} max={20} fmt={x => `${x}px`} onChange={x => set({ grow: x })} onCommit={() => set({}, true)} />
    <div className="flex flex-wrap gap-1.5">
      <Button size="sm" onClick={() => ctl.change(() => { L.maskOn = !L.maskOn; ctl.doc.bump(L, 'mask'); }, 'Mask on/off')}>{L.maskOn ? 'Preview without mask (before)' : 'Preview with mask (after)'}</Button>
      <Button size="sm" onClick={() => ctl.removeMask(true)}>Apply</Button>
    </div>
  </div>);
};

const ADJ_ROWS: [keyof import('../../editor/adjust').AdjustParams, string, number, number][] = [
  ['brightness', 'Brightness', -100, 100], ['contrast', 'Contrast', -100, 100], ['exposure', 'Exposure', -100, 100], ['saturation', 'Saturation', -100, 100],
  ['vibrance', 'Vibrance', -100, 100], ['temperature', 'White balance', -100, 100], ['tint', 'Tint', -100, 100], ['hue', 'Hue', -180, 180],
];
const AdjustLayerSection: React.FC<{ ctl: EditorController; L: Layer }> = ({ ctl, L }) => {
  const A = L.adjust; if (!A) return null;
  return (
    <Sec title="Adjustment layer" open>
      {ADJ_ROWS.map(([k, label, lo, hi]) => (
        <Row key={k} label={label} value={A[k] as number} min={lo} max={hi} onChange={v => ctl.change(() => { (A[k] as number) = v; ctl.doc.bump(L); })} onCommit={() => ctl.change(() => undefined, label)} />
      ))}
      <Tog on={A.blackWhite} label="Black & white" onChange={v => ctl.change(() => { A.blackWhite = v; ctl.doc.bump(L); }, 'Black & white')} />
      <Tog on={A.invert} label="Invert" onChange={v => ctl.change(() => { A.invert = v; ctl.doc.bump(L); }, 'Invert')} />
      <div className="text-[10px] text-faint leading-relaxed">Affects every layer below it. Use a layer mask to limit where it applies.</div>
    </Sec>
  );
};

const SelectionSection: React.FC<{ ctl: EditorController }> = ({ ctl }) => {
  const [n, setN] = useState(4);
  const sel = ctl.doc.sel; if (!sel) return null;
  const b = maskBounds(sel);
  return (
    <Sec title="Selection" open>
      {b && <div className="grid grid-cols-4 gap-1.5 text-[11px] font-mono text-ink">{[['X', b.x], ['Y', b.y], ['W', b.w], ['H', b.h]].map(([l, v]) => <div key={l as string} className="rounded-md bg-inset px-2 py-1"><span className="text-faint">{l} </span>{Math.round(v as number)}</div>)}</div>}
      <label className="flex items-center gap-2 text-[11px] text-dim">Amount <input type="number" min={1} max={200} value={n} onChange={e => setN(Math.max(1, Number(e.target.value) || 1))} className={cx(inputCls, '!py-1 !px-2 !text-xs !w-20')} aria-label="Amount in pixels" /> px</label>
      <div className="flex flex-wrap gap-1.5">
        <Button size="sm" onClick={() => ctl.growSelection(n)}>Expand</Button><Button size="sm" onClick={() => ctl.growSelection(-n)}>Contract</Button><Button size="sm" onClick={() => ctl.featherSelection(n)}>Feather</Button><Button size="sm" onClick={() => ctl.invertSelection()}>Invert</Button>
        <Button size="sm" disabled={!ctl.doc.active} onClick={() => ctl.addMask('selection')}>To layer mask</Button><Button size="sm" onClick={() => ctl.selectNone()}>Deselect</Button>
      </div>
    </Sec>
  );
};

export const PropertiesPanel: React.FC<{ ctl: EditorController }> = ({ ctl }) => {
  const L: Layer | null = ctl.doc.active;
  if (!L) return (
    <div className="p-2.5 space-y-2.5" data-testid="properties-panel">
      <Sec title="Image" open>
        <div className="grid grid-cols-2 gap-1.5 text-[11px] font-mono text-ink"><div className="rounded-md bg-inset px-2 py-1"><span className="text-faint">W </span>{ctl.doc.w}px</div><div className="rounded-md bg-inset px-2 py-1"><span className="text-faint">H </span>{ctl.doc.h}px</div></div>
        <div className="flex gap-1.5 flex-wrap"><Button size="sm" onClick={() => ui.openDialog('image-size')}>Image size…</Button><Button size="sm" onClick={() => ui.openDialog('canvas-size')}>Canvas size…</Button></div>
        <div className="text-[11px] text-faint">Select a layer to see its settings.</div>
      </Sec>
      <SelectionSection ctl={ctl} />
    </div>
  );
  const live = (fn: () => void) => ctl.change(fn);
  const commit = (label: string) => () => ctl.change(() => undefined, label);
  const deg = (L.rot * 180) / Math.PI;
  return (
    <div className="p-2.5 space-y-2.5 overflow-auto" data-testid="properties-panel">
      <SelectionSection ctl={ctl} />
      {L.kind === 'adjust' && <AdjustLayerSection ctl={ctl} L={L} />}
      {L.kind === 'text' && L.text && (
        <Sec title="Text" open>
          <Tog on={Boolean(L.text.vertical)} label="Vertical text (stack characters, columns right to left)" onChange={v => { L.text!.vertical = v; void ctl.doc.paintText(L).then(() => { ctl.doc.commit('Text direction'); ctl.markDirty(); ctl.emit(); }); }} />
          <TextInspector
            layer={L.text} bg={ctl.recompose()} docW={ctl.doc.w} docH={ctl.doc.h}
            onPatch={p => { Object.assign(L.text!, p); void ctl.doc.paintText(L).then(() => { ctl.doc.commit('Edit text'); ctl.markDirty(); ctl.emit(); }); }}
            onFx={p => { Object.assign(L.text!.fx, p); void ctl.doc.paintText(L).then(() => { ctl.doc.commit('Text effects'); ctl.markDirty(); ctl.emit(); }); }}
            onReplace={t => { L.text = { ...t, id: L.text!.id }; void ctl.doc.paintText(L).then(() => { ctl.doc.commit('Text style'); ctl.markDirty(); ctl.emit(); }); }}
          />
        </Sec>
      )}
      {L.kind === 'shape' && L.shape && (
        <Sec title="Shape" open>
          <label className="flex items-center gap-2 text-[11px] text-dim">Fill <input type="color" value={L.shape.fill.startsWith('#') ? L.shape.fill : '#ffffff'} onChange={e => { L.shape!.fill = e.target.value; ctl.doc.paintShape(L); ctl.emit(); }} onBlur={commit('Shape colour')} className="w-8 h-7 p-0 bg-transparent border border-line rounded" /></label>
          <label className="flex items-center gap-2 text-[11px] text-dim">Outline <input type="color" value={L.shape.stroke} onChange={e => { L.shape!.stroke = e.target.value; ctl.doc.paintShape(L); ctl.emit(); }} className="w-8 h-7 p-0 bg-transparent border border-line rounded" /></label>
          <Row label="Outline width" value={L.shape.strokeWidth} min={0} max={60} onChange={v => { L.shape!.strokeWidth = v; ctl.doc.paintShape(L); ctl.emit(); }} onCommit={commit('Shape outline')} />
          {L.shape.type === 'rounded' && <Row label="Corner radius" value={L.shape.radius} min={0} max={300} onChange={v => { L.shape!.radius = v; ctl.doc.paintShape(L); ctl.emit(); }} onCommit={commit('Shape corners')} />}
          {(L.shape.type === 'polygon' || L.shape.type === 'star') && <Row label="Sides" value={L.shape.sides ?? 5} min={3} max={20} onChange={v => { L.shape!.sides = v; ctl.doc.paintShape(L); ctl.emit(); }} onCommit={commit('Shape sides')} />}
          <label className="flex items-center gap-2 text-[11px] text-dim">Stroke style
            <select value={L.shape.dash ?? 'solid'} onChange={e => { L.shape!.dash = e.target.value as 'solid' | 'dashed' | 'dotted'; ctl.doc.paintShape(L); ctl.change(() => undefined, 'Shape stroke style'); }} aria-label="Stroke style" className="rounded-md bg-inset border border-line-soft px-2 py-1 text-[11px] text-ink"><option value="solid">Solid</option><option value="dashed">Dashed</option><option value="dotted">Dotted</option></select></label>
        </Sec>
      )}
      <Sec title="Position & size" open>
        <div className="grid grid-cols-2 gap-2 text-[11px] text-dim">
          {([['X', L.cx, (v: number) => { L.cx = v; }], ['Y', L.cy, (v: number) => { L.cy = v; }]] as [string, number, (v: number) => void][]).map(([n, v, set]) => (
            <label key={n} className="flex items-center gap-1.5">{n}<input type="number" value={Math.round(v)} onChange={e => live(() => set(Number(e.target.value)))} onBlur={commit('Position')} className={cx(inputCls, '!py-1 !px-2 !text-xs')} aria-label={n} /></label>
          ))}
          <label className="flex items-center gap-1.5">Scale %<input type="number" value={Math.round(Math.abs(L.sx) * 100)} min={1} onChange={e => live(() => { const s = Math.max(0.01, Number(e.target.value) / 100); L.sx = Math.sign(L.sx || 1) * s; L.sy = Math.sign(L.sy || 1) * s; })} onBlur={commit('Scale')} className={cx(inputCls, '!py-1 !px-2 !text-xs')} aria-label="Scale percent" /></label>
          <label className="flex items-center gap-1.5">Angle°<input type="number" value={Math.round(deg * 10) / 10} onChange={e => live(() => { L.rot = (Number(e.target.value) * Math.PI) / 180; })} onBlur={commit('Rotate')} className={cx(inputCls, '!py-1 !px-2 !text-xs')} aria-label="Angle" /></label>
        </div>
        <div className="flex flex-wrap gap-1.5">
          <Button size="sm" onClick={() => ctl.flip('h')}>Flip ↔</Button><Button size="sm" onClick={() => ctl.flip('v')}>Flip ↕</Button>
          <Button size="sm" onClick={() => ctl.rotate90(-1)}>⟲ 90°</Button><Button size="sm" onClick={() => ctl.rotate90(1)}>⟳ 90°</Button>
          <Button size="sm" onClick={() => ctl.fitLayerToCanvas('fit')}>Fit</Button><Button size="sm" onClick={() => ctl.fitLayerToCanvas('fill')}>Fill</Button>
        </div>
      </Sec>
      <Sec title="Adjustments">
        <Row label="Brightness" value={L.adj.brightness} min={0} max={2} step={0.02} fmt={v => `${Math.round(v * 100)}%`} onChange={v => live(() => { L.adj.brightness = v; })} onCommit={commit('Brightness')} />
        <Row label="Contrast" value={L.adj.contrast} min={0} max={2} step={0.02} fmt={v => `${Math.round(v * 100)}%`} onChange={v => live(() => { L.adj.contrast = v; })} onCommit={commit('Contrast')} />
        <Row label="Saturation" value={L.adj.saturation} min={0} max={3} step={0.02} fmt={v => `${Math.round(v * 100)}%`} onChange={v => live(() => { L.adj.saturation = v; })} onCommit={commit('Saturation')} />
        <Row label="Hue" value={L.adj.hue} min={-180} max={180} fmt={v => `${v}°`} onChange={v => live(() => { L.adj.hue = v; })} onCommit={commit('Hue')} />
        <Row label="Blur" value={L.adj.blur} min={0} max={40} fmt={v => `${v}px`} onChange={v => live(() => { L.adj.blur = v; })} onCommit={commit('Blur')} />
        <Button size="sm" onClick={() => ctl.change(() => { L.adj = { ...NEUTRAL_ADJ }; }, 'Reset adjustments')}>Reset</Button>
      </Sec>
      <Sec title="Shadow & outline">
        <Tog on={L.shadow.on} label="Drop shadow" onChange={v => ctl.change(() => { L.shadow.on = v; }, 'Shadow')} />
        {L.shadow.on && <>
          <label className="flex items-center gap-2 text-[11px] text-dim">Colour <input type="color" value={L.shadow.color} onChange={e => live(() => { L.shadow.color = e.target.value; })} onBlur={commit('Shadow colour')} className="w-8 h-7 p-0 bg-transparent border border-line rounded" /></label>
          <Row label="Opacity" value={L.shadow.opacity} min={0} max={1} step={0.05} fmt={v => `${Math.round(v * 100)}%`} onChange={v => live(() => { L.shadow.opacity = v; })} onCommit={commit('Shadow')} />
          <Row label="Blur" value={L.shadow.blur} min={0} max={80} onChange={v => live(() => { L.shadow.blur = v; })} onCommit={commit('Shadow')} />
          <Row label="Offset X" value={L.shadow.x} min={-120} max={120} onChange={v => live(() => { L.shadow.x = v; })} onCommit={commit('Shadow')} />
          <Row label="Offset Y" value={L.shadow.y} min={-120} max={120} onChange={v => live(() => { L.shadow.y = v; })} onCommit={commit('Shadow')} />
          <div className="flex gap-1.5">{(['contact', 'soft', 'long'] as const).map(k => <Button key={k} size="sm" onClick={() => ctl.applyShadowPreset(k)}>{k}</Button>)}</div>
        </>}
        <Tog on={L.outline.on} label="Outline / sticker edge" onChange={v => ctl.change(() => { L.outline.on = v; }, 'Outline')} />
        {L.outline.on && <>
          <label className="flex items-center gap-2 text-[11px] text-dim">Colour <input type="color" value={L.outline.color} onChange={e => live(() => { L.outline.color = e.target.value; })} onBlur={commit('Outline colour')} className="w-8 h-7 p-0 bg-transparent border border-line rounded" /></label>
          <Row label="Width" value={L.outline.width} min={1} max={60} onChange={v => live(() => { L.outline.width = v; })} onCommit={commit('Outline')} />
        </>}
      </Sec>
      <Sec title={`Layer mask${L.mask ? ' (on this layer)' : ''}`}>
        {!L.mask ? (
          <div className="flex flex-wrap gap-1.5">
            <Button size="sm" onClick={() => ctl.addMask('reveal')}>Add mask (show all)</Button>
            <Button size="sm" onClick={() => ctl.addMask('hide')}>Add mask (hide all)</Button>
            <Button size="sm" disabled={!ctl.doc.sel} onClick={() => ctl.addMask('selection')}>From selection</Button>
          </div>
        ) : (
          <div className="flex flex-wrap gap-1.5">
            <Button size="sm" variant="primary" onClick={() => ctl.setTool('maskbrush')}>Paint mask</Button>
            <Button size="sm" onClick={() => ctl.invertLayerMask()}>Invert</Button>
            <Button size="sm" onClick={() => ctl.removeMask(true)}>Apply</Button>
            <Button size="sm" variant="danger" onClick={() => ctl.removeMask(false)}>Delete</Button>
          </div>
        )}
        {L.mask && <MaskRefine ctl={ctl} L={L} />}
        <div className="text-[10px] text-faint leading-relaxed">A mask hides parts of a layer without erasing them. Paint with the Mask brush: it hides, Alt reveals again.</div>
      </Sec>
      <LayerEffectsPanel ctl={ctl} />
    </div>
  );
};
