import { allFonts } from '../../design/fonts';
import React from 'react';
import { AlignCenterHorizontal, AlignCenterVertical, AlignEndHorizontal, AlignEndVertical, AlignStartHorizontal, AlignStartVertical } from 'lucide-react';
import type { EditorController } from '../../editor/controller';
import { Button, cx } from '../ui';
import { TOOLS } from './Toolbar';
import type { CombineOp } from '../../editor/pixels';
import { BLEND_MODES } from '../../editor/types';
import { ui } from '../../editor/uiState';
import { BUILTIN_PATTERNS } from '../../editor/retouch';
import { SHAPE_KINDS } from '../../editor/shapes';
import { unitFormatter } from '../../editor/measure';

const Num: React.FC<{ label: string; value: number; min: number; max: number; step?: number; onChange: (v: number) => void; fmt?: (v: number) => string; w?: string }> = ({ label, value, min, max, step = 1, onChange, fmt, w = 'w-24' }) => (
  <label className="flex items-center gap-2 text-[11px] text-dim">{label}
    <input type="range" min={min} max={max} step={step} value={value} onChange={e => onChange(Number(e.target.value))} className={cx(w, 'accent-accent')} aria-label={label} />
    <span className="w-9 font-mono text-ink">{fmt ? fmt(value) : value}</span>
  </label>
);
const Seg: React.FC<{ value: string; opts: [string, string][]; onChange: (v: string) => void }> = ({ value, opts, onChange }) => (
  <div className="flex rounded-[8px] overflow-hidden border border-line">
    {opts.map(([id, l]) => <button key={id} onClick={() => onChange(id)} className={cx('px-2 py-1 text-[11px] font-semibold', value === id ? 'bg-accent/15 text-accent' : 'bg-raised text-dim hover:text-ink')}>{l}</button>)}
  </div>
);
const Chk: React.FC<{ label: string; on: boolean; onChange: (v: boolean) => void }> = ({ label, on, onChange }) => (
  <label className="flex items-center gap-1.5 text-[11px] text-dim cursor-pointer"><input type="checkbox" checked={on} onChange={e => onChange(e.target.checked)} className="accent-accent" />{label}</label>
);

const SELMODES: [string, string][] = [['replace', 'New'], ['add', 'Add'], ['subtract', 'Subtract'], ['intersect', 'Intersect']];

export const ToolOptions: React.FC<{ ctl: EditorController; bare?: boolean }> = ({ ctl, bare }) => {
  const fmtU = unitFormatter(ctl.doc.measureScale);
  const o = ctl.opt, t = ctl.tool, set = ctl.setOpt.bind(ctl);
  const info = TOOLS.find(x => x.id === t);
  const brushy = ['brush', 'eraser', 'stamp', 'maskbrush', 'inpaint', 'selbrush', 'pencil', 'dodge', 'burn', 'sponge', 'smudge', 'colorreplace', 'histbrush', 'bgeraser', 'heal', 'spot', 'redeye', 'patternstamp', 'liquify', 'blur', 'sharpen', 'arthistory', 'mixer'].includes(t);
  const dynamics = ['brush', 'eraser', 'stamp'].includes(t);
  const penTools = ['pencil', 'dodge', 'burn', 'sponge', 'smudge', 'blur', 'sharpen', 'mixer', 'histbrush', 'arthistory', 'colorreplace', 'bgeraser', 'maskbrush'].includes(t);
  const tolTools = ['colorreplace', 'bgeraser', 'magiceraser'].includes(t);
  const hist = ctl.doc.historyList();
  return (
    <div className={bare ? 'flex items-center gap-x-4 gap-y-1 flex-wrap text-[11px] min-w-0' : 'min-h-[44px] shrink-0 bg-panel border-b border-line-soft px-3 py-1.5 flex items-center gap-x-5 gap-y-1 flex-wrap text-[11px]'} data-testid="tool-options">
      <span className="font-semibold text-ink">{info?.label}</span>
      {ctl.inQuad && <span className="flex items-center gap-2" data-testid="quad-bar"><span className="text-accent font-semibold">{ctl.qx!.kind[0].toUpperCase() + ctl.qx!.kind.slice(1)}</span><Button size="sm" variant="primary" onClick={() => ctl.applyQuad()} data-testid="quad-apply">Apply</Button><Button size="sm" onClick={() => ctl.cancelQuad()} data-testid="quad-cancel">Cancel</Button></span>}
      {ctl.soContentFor && <span className="flex items-center gap-2" data-testid="so-bar"><span className="text-accent font-semibold">Smart object contents</span><Button size="sm" variant="primary" onClick={() => ctl.updateSmartObject()} data-testid="so-update">Update “{ctl.soContentFor.name}”</Button></span>}
      {ctl.inPuppet && <span className="flex items-center gap-2" data-testid="puppet-bar"><span className="text-accent font-semibold">{ctl.pup!.mesh ? 'Mesh Warp' : 'Puppet Warp'}</span>{ctl.pup!.mesh ? <label className="flex items-center gap-1">Grid<select value={ctl.pup!.mesh} onChange={e => ctl.setMeshSize(Number(e.target.value))} data-testid="mesh-size" className="rounded bg-inset border border-line/70 px-1">{[3, 4, 5, 6, 8].map(n => <option key={n} value={n}>{n}×{n}</option>)}</select></label> : <><span className="text-ink-dim">{ctl.pup!.pins.length} pin{ctl.pup!.pins.length === 1 ? '' : 's'}</span><label className="flex items-center gap-1"><input type="checkbox" checked={ctl.pup!.rigid} onChange={e => ctl.setPuppetRigid(e.target.checked)} data-testid="puppet-rigid" />Rigid</label></>}<Button size="sm" onClick={() => ctl.clearPuppetPins()} data-testid="puppet-clear">{ctl.pup!.mesh ? 'Reset grid' : 'Clear pins'}</Button><Button size="sm" variant="primary" onClick={() => ctl.applyPuppet()} data-testid="puppet-apply">Apply</Button><Button size="sm" onClick={() => ctl.cancelPuppet()} data-testid="puppet-cancel">Cancel</Button></span>}
      {brushy && <>
        <Num label="Size" value={o.size} min={2} max={400} onChange={v => set('size', v)} fmt={v => `${v}px`} />
        {t !== 'inpaint' && t !== 'selbrush' && t !== 'pencil' && t !== 'spot' && t !== 'redeye' && <Num label="Hardness" value={o.hardness} min={0} max={1} step={0.05} onChange={v => set('hardness', v)} fmt={v => `${Math.round(v * 100)}%`} />}
        {(t === 'brush' || t === 'eraser' || t === 'stamp' || t === 'maskbrush' || t === 'pencil' || t === 'colorreplace' || t === 'histbrush' || t === 'redeye' || t === 'patternstamp') && <Num label="Opacity" value={o.opacity} min={0.05} max={1} step={0.05} onChange={v => set('opacity', v)} fmt={v => `${Math.round(v * 100)}%`} />}
        {(t === 'dodge' || t === 'burn') && <Num label="Exposure" value={o.opacity} min={0.05} max={1} step={0.05} onChange={v => set('opacity', v)} fmt={v => `${Math.round(v * 100)}%`} />}
        {t === 'liquify' && <Num label="Strength" value={o.opacity} min={0.05} max={1} step={0.05} onChange={v => set('opacity', v)} fmt={v => `${Math.round(v * 100)}%`} />}
      {t === 'liquify' && <Seg value={o.warpMode} opts={[['push', 'Push'], ['bloat', 'Bloat'], ['pucker', 'Pucker'], ['twirl', 'Twirl']]} onChange={v => set('warpMode', v as typeof o.warpMode)} />}
      {t === 'patternstamp' && <label className="flex items-center gap-2 text-[11px] text-dim">Pattern
        <select value={o.pattern} onChange={e => set('pattern', e.target.value)} aria-label="Pattern" data-testid="pattern-select" className="rounded-md bg-inset border border-line-soft px-2 py-1 text-[11px] text-ink">
          {BUILTIN_PATTERNS.map(p => <option key={p.id} value={p.id}>{p.label}</option>)}
          {ctl.customPatternIds().map((id, i) => <option key={id} value={id}>My pattern {i + 1}</option>)}
        </select>
        <Button size="sm" onClick={() => ctl.definePattern()}>Define from selection</Button>
      </label>}
      {(t === 'smudge' || t === 'blur' || t === 'sharpen' || t === 'arthistory' || t === 'mixer') && <Num label="Strength" value={o.opacity} min={0.05} max={1} step={0.05} onChange={v => set('opacity', v)} fmt={v => `${Math.round(v * 100)}%`} />}
        {(t === 'sponge' || t === 'histbrush' || t === 'arthistory' || t === 'mixer') && <Num label="Flow" value={o.flow} min={0.05} max={1} step={0.05} onChange={v => set('flow', v)} fmt={v => `${Math.round(v * 100)}%`} />}
      </>}
      {penTools && <>
        <Chk label="Pen pressure: size" on={o.pressure} onChange={v => set('pressure', v)} />
        <Chk label="Pen pressure: opacity" on={o.pressureOpacity} onChange={v => set('pressureOpacity', v)} />
      </>}
      {(t === 'dodge' || t === 'burn') && <Seg value={o.toneRange} opts={[['shadows', 'Shadows'], ['midtones', 'Midtones'], ['highlights', 'Highlights']]} onChange={v => set('toneRange', v as typeof o.toneRange)} />}
      {t === 'sponge' && <Seg value={o.spongeMode} opts={[['desaturate', 'Desaturate'], ['saturate', 'Saturate']]} onChange={v => set('spongeMode', v as typeof o.spongeMode)} />}
      {tolTools && <Num label="Tolerance" value={o.tolerance} min={1} max={100} onChange={v => set('tolerance', v)} fmt={v => `${v}%`} />}
      {t === 'magiceraser' && <Chk label="Contiguous" on={o.contiguous} onChange={v => set('contiguous', v)} />}
      {(t === 'colorreplace' || t === 'pencil') && <span className="text-faint">Uses the foreground colour</span>}
      {(t === 'histbrush' || t === 'arthistory') && <label className="flex items-center gap-2 text-[11px] text-dim">Source
        <select value={o.histSource} onChange={e => set('histSource', Number(e.target.value))} aria-label="History source" data-testid="hist-source" className="rounded-md bg-inset border border-line-soft px-2 py-1 text-[11px] text-ink max-w-[190px]">
          <option value={-1}>Before this stroke</option>
          {hist.map(h => <option key={h.index} value={h.index}>{h.index + 1}. {h.label}{h.current ? ' (current)' : ''}</option>)}
        </select></label>}
      {t === 'heal' && <span className="text-[#FFB547]">{ctl.stampSrc ? 'Source set. Paint over the flaw.' : 'Alt-click a clean area to set the source'}</span>}
      {t === 'spot' && <>
        <Seg value={o.spotMode} opts={[['content', 'Content-aware'], ['texture', 'Create texture'], ['proximity', 'Proximity match']]} onChange={v => set('spotMode', v as typeof o.spotMode)} />
        <span className="text-faint">Paint over a blemish; it fills from the pixels around it (not AI)</span></>}
      {t === 'patch' && <span className="text-faint">{ctl.px.patch?.phase === 'ready' ? 'Drag the outline onto a clean area' : 'Draw round the flaw, then drag it onto a clean area'}</span>}
      {t === 'redeye' && <span className="text-faint">Click a red pupil (size = brush size)</span>}
      {dynamics && <button onClick={() => ui.togglePanel('brushsettings')} className="text-[11px] font-semibold text-accent px-2 py-1 rounded-md bg-raised hover:text-white" data-testid="open-brush-settings">Brush Settings…</button>}
      {dynamics && <details className="relative" data-testid="brush-dynamics">
        <summary className="cursor-pointer text-[11px] font-semibold text-accent select-none list-none px-2 py-1 rounded-md bg-raised hover:text-white">Brush settings</summary>
        <div className="absolute z-40 top-8 left-0 w-72 rounded-xl bg-panel border border-line shadow-[0_12px_40px_rgba(0,0,0,0.55)] p-3 flex flex-col gap-2">
          <Num label="Flow" value={o.flow} min={0.05} max={1} step={0.05} onChange={v => set('flow', v)} fmt={v => `${Math.round(v * 100)}%`} w="w-28" />
          <Num label="Spacing" value={o.spacing} min={0.05} max={1.5} step={0.05} onChange={v => set('spacing', v)} fmt={v => `${Math.round(v * 100)}%`} w="w-28" />
          <Num label="Roundness" value={o.roundness} min={0.1} max={1} step={0.05} onChange={v => set('roundness', v)} fmt={v => `${Math.round(v * 100)}%`} w="w-28" />
          <Num label="Angle" value={o.angle} min={0} max={180} step={1} onChange={v => set('angle', v)} fmt={v => `${v}°`} w="w-28" />
          <Num label="Smoothing" value={o.stabilization} min={0} max={0.95} step={0.05} onChange={v => set('stabilization', v)} fmt={v => `${Math.round(v * 100)}%`} w="w-28" />
          <label className="flex items-center gap-2 text-[11px] text-dim">Blend
            <select value={o.brushBlend} onChange={e => set('brushBlend', e.target.value as typeof o.brushBlend)} aria-label="Brush blend mode" className="rounded-md bg-inset border border-line-soft px-2 py-1 text-[11px] text-ink">
              {BLEND_MODES.map(b => <option key={b.id} value={b.id}>{b.label}</option>)}
            </select></label>
          <Chk label="Pen pressure controls size (pen or touch only)" on={o.pressure} onChange={v => set('pressure', v)} />
          <Chk label="Pen pressure controls opacity (builds up where dabs overlap)" on={o.pressureOpacity} onChange={v => set('pressureOpacity', v)} />
          <button onClick={() => ui.openDialog('pentest')} className="text-left text-[11px] font-semibold text-accent hover:text-white" data-testid="open-pen-test">Pen settings and test pad…</button>
        </div>
      </details>}
      {['pen', 'penfree', 'pencurve', 'penadd', 'pendel', 'penconv', 'pathsel', 'direct'].includes(t) && <>
        {t === 'pen' && <Chk label="Auto Add/Delete" on={ctl.pen.autoAddDelete} onChange={v => { ctl.pen.autoAddDelete = v; ctl.emit(); }} />}
        {t === 'pen' && ctl.pen.cur && <Button size="sm" onClick={() => ctl.pen.finish()}>Finish path (Enter)</Button>}
        <Button size="sm" variant="primary" disabled={!ctl.activePath} onClick={() => ctl.pathToSelection(0)} title="Ctrl+Enter">Make selection</Button>
        <Button size="sm" disabled={!ctl.activePath} onClick={() => ctl.fillPath()}>Fill path</Button>
        <Button size="sm" disabled={!ctl.activePath} onClick={() => ctl.strokePath()}>Stroke path</Button>
        <span className="text-faint">{t === 'pen' ? 'Click = corner · drag = curve · Shift = 45° · Alt on a point = convert · Ctrl = move points' : t === 'penfree' ? 'Drag to draw · finish near the start to close · Ctrl = move points' : t === 'pencurve' ? 'Click to add smooth points · Alt-click a point = smooth/corner · click the first point to close · Enter finishes' : t === 'direct' ? 'Shift adds · drag a box to select several · Alt breaks a handle · arrows nudge' : ''}</span>
      </>}
      {t === 'maskbrush' && <><Seg value={o.maskColour ? 'colour' : o.maskReveal ? 'reveal' : 'hide'} opts={[['colour', 'Foreground colour'], ['hide', 'Hide'], ['reveal', 'Reveal']]} onChange={v => { set('maskColour', v === 'colour'); if (v !== 'colour') set('maskReveal', v === 'reveal'); }} /><span className="text-faint">{o.maskColour ? 'Black hides, white reveals, grey is partial · X swaps · D resets · Alt = opposite' : 'Alt = opposite'}</span></>}
      {(t === 'stamp' || t === 'heal') && <>
        <Chk label="Aligned" on={o.stampAligned} onChange={v => set('stampAligned', v)} />
        {t === 'stamp' && <Chk label="Wrap (tile)" on={o.cloneWrap} onChange={v => set('cloneWrap', v)} />}
        <Seg value={o.cloneSample} opts={[['current', 'Current layer'], ['all', 'All layers']]} onChange={v => set('cloneSample', v as typeof o.cloneSample)} />
        <button onClick={() => ui.togglePanel('clonesource')} className="text-[11px] font-semibold text-accent px-2 py-1 rounded-md bg-raised hover:text-white" data-testid="open-clone-source">Clone Source…</button></>}
      {t === 'stamp' && <span className="text-[#FFB547]">Alt-click to set the source point</span>}
      {(t === 'marquee' || t === 'ellipse' || t === 'lasso' || t === 'polygon' || t === 'magnetic' || t === 'wand' || t === 'quick' || t === 'selbrush') && <Seg value={o.selMode} opts={SELMODES} onChange={v => set('selMode', v as CombineOp)} />}
      {t === 'wand' && <>
        <Num label="Tolerance" value={o.tolerance} min={0} max={128} onChange={v => set('tolerance', v)} />
        <Chk label="Contiguous" on={o.contiguous} onChange={v => set('contiguous', v)} />
        <Chk label="All layers" on={o.sampleAll} onChange={v => set('sampleAll', v)} />
      </>}
      {t === 'quick' && <>
        {ctl.quick.preview ? <>
          <Button size="sm" variant="primary" onClick={() => ctl.commitQuick()}>Select this</Button>
          <Button size="sm" onClick={() => ctl.commitQuick('add')}>Add to selection</Button>
          <Button size="sm" onClick={() => ctl.commitQuick('subtract')}>Subtract</Button>
          <Button size="sm" onClick={() => ctl.clearQuick()}>Start over</Button>
        </> : <span className="text-dim">Click the object you want. {ctl.busy ? '' : 'The first click on a picture takes a few seconds.'}</span>}
      </>}
      {t === 'move' && <>
        <Chk label="Auto-Select" on={o.autoSelect} onChange={v => set('autoSelect', v)} />
        <div className="flex items-center gap-0.5" role="group" aria-label="Align selected layers">
          {([['left', AlignStartHorizontal, 'Align left edges'], ['centerH', AlignCenterHorizontal, 'Align horizontal centres'], ['right', AlignEndHorizontal, 'Align right edges'], ['top', AlignStartVertical, 'Align top edges'], ['centerV', AlignCenterVertical, 'Align vertical centres'], ['bottom', AlignEndVertical, 'Align bottom edges']] as const).map(([m, Ic, tip]) => (
            <button key={m} title={`${tip} (select 2+ layers with Ctrl/Shift-click)`} aria-label={tip} disabled={ctl.selectedIds.size < 2} onClick={() => ctl.alignLayers(m)} className="w-7 h-7 rounded-md flex items-center justify-center text-dim hover:text-ink hover:bg-raised disabled:opacity-30 disabled:hover:bg-transparent"><Ic size={15} /></button>
          ))}
        </div>
        <Button size="sm" disabled={!ctl.doc.active} onClick={() => ctl.beginTransform()}>Transform (Ctrl+T)</Button>
      </>}
      {t === 'gradient' && <>
        <Seg value={o.gradKind} opts={[['linear', 'Linear'], ['radial', 'Radial']]} onChange={v => set('gradKind', v as 'linear' | 'radial')} />
        <select value={o.gradStyle} onChange={e => set('gradStyle', e.target.value as typeof o.gradStyle)} aria-label="Gradient style" className="rounded-md bg-inset border border-line-soft px-2 py-1 text-[11px] text-ink">
          {[['fg-bg', 'Foreground → Background'], ['fg-transparent', 'Foreground → Transparent'], ['black-white', 'Black → White'], ['spectrum', 'Spectrum'], ['copper', 'Copper']].map(([id, l]) => <option key={id} value={id}>{l}</option>)}
        </select>
        <Chk label="Reverse" on={o.gradReverse} onChange={v => set('gradReverse', v)} />
      </>}
      {t === 'bucket' && <Num label="Tolerance" value={o.tolerance} min={0} max={128} onChange={v => set('tolerance', v)} />}
      {t === 'zoom' && <><Button size="sm" onClick={() => ctl.zoomAt(1)}>100%</Button><Button size="sm" onClick={() => ctl.fit()}>Fit</Button><span className="text-faint">Click = in · Alt-click = out · drag a box · double-click = 100%</span></>}
      {t === 'rotate' && <><Num label="Angle" value={Math.round(ctl.view.rot ?? 0)} min={0} max={359} onChange={v => ctl.setViewRotation(v)} fmt={v => `${v}°`} /><Button size="sm" onClick={() => ctl.setViewRotation(0)}>Reset view</Button><span className="text-faint">Drag to turn the view. Shift = 15° steps. Picture is not changed.</span></>}
      {t === 'magnetic' && <>
        <Num label="Width" value={o.magWidth} min={1} max={64} onChange={v => set('magWidth', v)} fmt={v => `${v}px`} />
        <Num label="Contrast" value={o.magContrast} min={1} max={100} onChange={v => set('magContrast', v)} fmt={v => `${v}%`} />
        <span className="text-faint">Drag along an edge; the border follows the strongest edges near the pointer. Release to select.</span></>}
      {(t === 'row' || t === 'col') && <span className="text-faint">Click to select one pixel row / column</span>}
      {t === 'straighten' && <span className="text-faint">Drag along something that should be level (or upright), then release. Shift = 15° steps.</span>}
      {t === 'ruler' && <>{ctl.measureInfo() ? <span className="font-mono text-ink">L {fmtU(ctl.measureInfo()!.len)} · ∠ {ctl.measureInfo()!.angle.toFixed(1)}° · W {fmtU(Math.abs(ctl.measureInfo()!.dx))} H {fmtU(Math.abs(ctl.measureInfo()!.dy))}</span> : <span className="text-faint">Drag to measure</span>}<Button size="sm" onClick={() => ctl.clearMarks()}>Clear</Button></>}
      {(t === 'sampler' || t === 'count') && <><span className="text-faint">{t === 'sampler' ? `${ctl.samplers.length}/4 points (see the Info panel)` : `Count: ${ctl.counts.length}`}</span><Button size="sm" onClick={() => ctl.clearMarks()}>Clear</Button></>}
      {t === 'note' && <span className="text-faint">Click to drop a note. Edit it in the Info panel.</span>}
      {t === 'frame' && <span className="text-faint">Drag to make a frame (Alt = ellipse) · click inside a frame to place a picture</span>}
      {t === 'slice' && <span className="text-faint">Drag to mark a slice · {ctl.doc.slices.length} slice{ctl.doc.slices.length === 1 ? '' : 's'} · File ▸ Export Slices…</span>}
      {t === 'sliceselect' && <span className="text-faint">Click a slice · drag to move · double-click to rename · Delete removes</span>}
      {t === 'camove' && <span className="text-faint">{ctl.doc.sel ? 'Drag inside the selection to move it · hold Alt on release to copy' : 'Make a selection first, then drag it'}</span>}
      {t === 'polygon' && <span className="text-dim">Click points · Enter or double-click closes · Esc cancels</span>}
      {t === 'shape' && <>
        <select value={o.shape} onChange={e => set('shape', e.target.value as typeof o.shape)} aria-label="Shape" data-testid="shape-kind" className="rounded-md bg-inset border border-line-soft px-2 py-1 text-[11px] text-ink">{SHAPE_KINDS.map(k => <option key={k.id} value={k.id}>{k.label}</option>)}</select>
        {o.shape !== 'line' && <Chk label="Fill" on={o.shapeFilled} onChange={v => set('shapeFilled', v)} />}
        {o.shape === 'rounded' && <Num label="Radius" value={o.shapeRadius} min={0} max={300} onChange={v => set('shapeRadius', v)} fmt={v => `${v}px`} />}
        {(o.shape === 'polygon' || o.shape === 'star') && <Num label="Sides" value={o.shapeSides} min={3} max={20} onChange={v => set('shapeSides', v)} />}
        <Num label="Stroke" value={o.shapeStroke} min={0} max={60} onChange={v => set('shapeStroke', v)} fmt={v => `${v}px`} />
        <select value={o.shapeDash} onChange={e => set('shapeDash', e.target.value as typeof o.shapeDash)} aria-label="Stroke style" className="rounded-md bg-inset border border-line-soft px-2 py-1 text-[11px] text-ink"><option value="solid">Solid</option><option value="dashed">Dashed</option><option value="dotted">Dotted</option></select>
        <span className="text-faint">Fill = foreground, stroke = background colour (line uses foreground)</span>
      </>}
      {(t === 'text' || t === 'vtext') && <>
        {t === 'text' && <select aria-label="Font" data-testid="text-opt-font" value={ctl.textEdit ? (ctl.doc.byId(ctl.textEdit.id)?.text?.fontId ?? o.textFont) : o.textFont} onChange={e => { set('textFont', e.target.value); if (ctl.textEdit) ctl.patchText({ fontId: e.target.value }, 'Text font'); }} className="rounded-md bg-inset border border-line-soft px-2 py-1 text-[11px] text-ink max-w-[150px]">
          <option value="custom">Default font</option>{allFonts().map(f => <option key={f.id} value={f.id}>{f.label ?? f.family}</option>)}</select>}
        <Num label="Size" value={o.textSize} min={2} max={60} onChange={v => { set('textSize', v); if (ctl.textEdit) ctl.patchText({ size: v }, 'Text size'); }} fmt={v => `${v}%`} />
        {t === 'text' && <>
          <Seg value={o.textAlign} opts={[['left', 'Left'], ['center', 'Centre'], ['right', 'Right'], ['justify', 'Justify']]} onChange={v => { set('textAlign', v as typeof o.textAlign); if (ctl.textEdit) ctl.patchText({ align: v as never }, 'Text alignment'); }} />
          <button type="button" data-testid="text-opt-bold" aria-pressed={o.textBold} onMouseDown={e => e.preventDefault()} onClick={() => { const nv = !o.textBold; set('textBold', nv); if (ctl.textEdit) ctl.patchText({ bold: nv }, 'Bold'); }} className={`px-2 py-1 rounded-md text-[11px] font-bold border ${o.textBold ? 'bg-accent/10 border-accent/40 text-accent' : 'border-line-soft text-dim'}`}>B</button>
          <button type="button" data-testid="text-opt-italic" aria-pressed={o.textItalic} onMouseDown={e => e.preventDefault()} onClick={() => { const nv = !o.textItalic; set('textItalic', nv); if (ctl.textEdit) ctl.patchText({ italic: nv }, 'Italic'); }} className={`px-2 py-1 rounded-md text-[11px] italic border ${o.textItalic ? 'bg-accent/10 border-accent/40 text-accent' : 'border-line-soft text-dim'}`}>I</button>
          <span className="text-faint">Click = type · drag = text box · Ctrl+Enter applies · Esc cancels · double-click text to edit</span>
        </>}
      </>}
      {t === 'pcrop' && <>
        <span className="text-faint">{ctl.pcPts.length < 4 ? `Click corner ${ctl.pcPts.length + 1} of 4` : 'Drag corners to adjust'}</span>
        <Button size="sm" variant="primary" disabled={!ctl.hasPerspective} onClick={() => ctl.applyPerspective()} data-testid="pcrop-apply">Apply</Button>
        <Button size="sm" disabled={!ctl.pcPts.length} onClick={() => ctl.cancelPerspective()}>Cancel</Button>
      </>}
      {t === 'typemask' && <span className="text-faint">Click the picture, type the words; they become a selection (Shift adds, Alt subtracts)</span>}
      {t === 'crop' && <>
        <Button size="sm" variant="primary" disabled={!ctl.hasCrop} onClick={() => ctl.applyCrop()}>Apply crop</Button>
        <Button size="sm" disabled={!ctl.hasCrop} onClick={() => ctl.cancelCrop()}>Cancel</Button>
      </>}
      {t === 'inpaint' && <>
        <Button size="sm" onClick={() => ctl.setInpaintFromSelection()} disabled={!ctl.doc.sel}>From selection</Button>
        <Button size="sm" onClick={() => ctl.clearInpaint()} disabled={!ctl.inpaintMask}>Clear</Button>
        <span className="text-dim">Paint the area, then use the AI tab →</span>
      </>}
      {(['brush', 'shape', 'text', 'vtext', 'eyedropper', 'stamp', 'gradient', 'bucket', 'pencil', 'colorreplace'].includes(t)) && (
        <div className="flex items-center gap-1.5 ml-auto">
          <input type="color" value={o.fg} onChange={e => set('fg', e.target.value)} className="w-7 h-7 rounded bg-transparent border border-line p-0 cursor-pointer" aria-label="Foreground colour" title="Foreground colour (X swaps)" />
          <input type="color" value={o.bg} onChange={e => set('bg', e.target.value)} className="w-6 h-6 rounded bg-transparent border border-line p-0 cursor-pointer" aria-label="Background colour" title="Background colour" />
        </div>
      )}
    </div>
  );
};
