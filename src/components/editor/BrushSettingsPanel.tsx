import React, { useState } from 'react';
import type { EditorController } from '../../editor/controller';
import { ResponseCurve, type Dynamic, type Control } from '../../editor/algo/brushEngine';
import { MASK_MODES, PATTERNS, TIPS, defaultExtras } from '../../editor/algo/brushExtras';
import { cx } from '../ui';

/** Window ▸ Brush Settings: tip shape, Shape Dynamics, Scattering, Texture, Color Dynamics, Transfer and Smoothing of the brush engine. */
const CONTROL_LABEL: Record<Control, string> = { off: 'Off', fade: 'Fade', penPressure: 'Pen Pressure', penTilt: 'Pen Tilt', stylusWheel: 'Stylus Wheel', rotation: 'Rotation', initialDirection: 'Initial Direction', direction: 'Direction' };
const CURVES: Record<string, [number, number][]> = { Linear: [[0, 0], [1, 1]], 'Ease in': [[0, 0], [0.5, 0.2], [1, 1]], 'Ease out': [[0, 0], [0.5, 0.8], [1, 1]], 'S-curve': [[0, 0], [0.25, 0.1], [0.75, 0.9], [1, 1]] };
const curveName = (c: ResponseCurve) => Object.entries(CURVES).find(([, p]) => new ResponseCurve(p).points().every((q, i) => Math.abs(q[0] - c.points()[i]?.[0]) < 1e-6 && Math.abs(q[1] - c.points()[i]?.[1]) < 1e-6) && c.points().length === p.length)?.[0] ?? 'Custom';

const Sl: React.FC<{ label: string; v: number; min: number; max: number; step?: number; on: (v: number) => void; fmt?: (v: number) => string }> = ({ label, v, min, max, step = 0.01, on, fmt }) => (
  <label className="flex items-center gap-2 text-[11px] text-dim"><span className="w-24 shrink-0">{label}</span>
    <input type="range" min={min} max={max} step={step} value={v} onChange={e => on(Number(e.target.value))} aria-label={label} className="flex-1 min-w-0 accent-accent" />
    <span className="w-10 text-right font-mono text-ink">{fmt ? fmt(v) : `${Math.round(v * 100)}%`}</span></label>
);
const Sel: React.FC<{ label: string; v: string; opts: [string, string][]; on: (v: string) => void }> = ({ label, v, opts, on }) => (
  <label className="flex items-center gap-2 text-[11px] text-dim"><span className="w-24 shrink-0">{label}</span>
    <select value={v} onChange={e => on(e.target.value)} aria-label={label} className="flex-1 min-w-0 rounded-md bg-inset border border-line-soft px-2 py-1 text-[11px] text-ink">{opts.map(([id, l]) => <option key={id} value={id}>{l}</option>)}</select></label>
);
const Ck: React.FC<{ label: string; on: boolean; set: (v: boolean) => void }> = ({ label, on, set }) => (
  <label className="flex items-center gap-1.5 text-[11px] text-dim cursor-pointer"><input type="checkbox" checked={on} onChange={e => set(e.target.checked)} className="accent-accent" />{label}</label>
);
const Group: React.FC<{ title: string; enabled?: boolean; onEnable?: (v: boolean) => void; children: React.ReactNode; open?: boolean; id: string }> = ({ title, enabled, onEnable, children, open, id }) => (
  <details open={open} className="rounded-lg border border-line-soft bg-inset/40" data-testid={`bs-${id}`}>
    <summary className="flex items-center gap-2 cursor-pointer select-none px-2 py-1.5 text-[11px] font-semibold text-ink list-none">
      {onEnable && <input type="checkbox" checked={!!enabled} onClick={e => e.stopPropagation()} onChange={e => onEnable(e.target.checked)} aria-label={`${title} on`} className="accent-accent" />}{title}</summary>
    <div className="p-2 pt-1 space-y-1.5">{children}</div></details>
);

const DynEditor: React.FC<{ label: string; d: Dynamic; set: (d: Dynamic) => void; angle?: boolean; jmax?: number; jfmt?: (v: number) => string; noControl?: boolean }> = ({ label, d, set, angle, jmax = 1, jfmt, noControl }) => {
  const controls = (Object.keys(CONTROL_LABEL) as Control[]).filter(c => angle || (c !== 'initialDirection' && c !== 'direction'));
  const up = (p: Partial<Dynamic>) => set({ ...d, ...p });
  return (
    <div className="space-y-1 pl-1 border-l border-line-soft" data-dyn={label}>
      <Sl label={`${label} jitter`} v={d.jitter} min={0} max={jmax} on={v => up({ jitter: v })} fmt={jfmt} />
      {!noControl && <Sel label="Control" v={d.control} opts={controls.map(c => [c, CONTROL_LABEL[c]] as [string, string])} on={v => up({ control: v as Control })} />}
      {!noControl && d.control === 'fade' && <Sl label="Fade steps" v={d.fadeSteps} min={1} max={500} step={1} on={v => up({ fadeSteps: v })} fmt={v => String(v)} />}
      {!noControl && d.control !== 'off' && !angle && <Sl label="Minimum" v={d.minimum} min={0} max={1} on={v => up({ minimum: v })} />}
      {!noControl && d.control !== 'off' && d.control !== 'initialDirection' && d.control !== 'direction' && <Sel label="Response" v={curveName(d.curve)} opts={[...Object.keys(CURVES), ...(curveName(d.curve) === 'Custom' ? ['Custom'] : [])].map(k => [k, k] as [string, string])} on={v => CURVES[v] && up({ curve: new ResponseCurve(CURVES[v]) })} />}
    </div>
  );
};

export const BrushSettingsPanel: React.FC<{ ctl: EditorController }> = ({ ctl }) => {
  const [, force] = useState(0); const o = ctl.opt, x = o.bx;
  const mut = (fn: () => void) => { fn(); ctl.emit(); force(n => n + 1); };
  if (!x.dual || !x.wetEdges) { const d = defaultExtras(); x.dual ??= d.dual; x.wetEdges ??= d.wetEdges; }   // settings saved by an older version
  const du = x.dual, we = x.wetEdges, sd = x.shapeDynamics, sc = x.scattering, tx = x.texture, cd = x.colorDynamics, tr = x.transfer, sm = x.smoothing;
  const pct = (v: number) => `${Math.round(v * 100)}%`;
  return (
    <div className="p-3 space-y-2" data-testid="brush-settings-panel">
      <Group id="tip" title="Brush Tip Shape" open>
        <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="Brush tip">{TIPS.filter(t => t !== 'custom' || ctl.hasCustomTip || x.tip === 'custom').map(t => <button key={t} role="radio" aria-checked={x.tip === t} data-tip={t} onClick={() => mut(() => { x.tip = t; })} className={cx('px-2 py-1 rounded-md border text-[11px] capitalize', x.tip === t ? 'border-accent bg-accent/15 text-accent' : 'border-line bg-raised text-dim hover:text-ink')}>{t}</button>)}</div>
        <Sl label="Size" v={o.size} min={1} max={500} step={1} on={v => mut(() => { o.size = v; })} fmt={v => `${v}px`} />
        <Sl label="Hardness" v={o.hardness} min={0} max={1} on={v => mut(() => { o.hardness = v; })} />
        <Sl label="Spacing" v={o.spacing} min={0.01} max={2} on={v => mut(() => { o.spacing = v; })} />
        <Sl label="Roundness" v={o.roundness} min={0.05} max={1} on={v => mut(() => { o.roundness = v; })} />
        <Sl label="Angle" v={o.angle} min={-180} max={180} step={1} on={v => mut(() => { o.angle = v; })} fmt={v => `${v}°`} />
        <div className="flex gap-3"><Ck label="Flip X" on={x.flipX} set={v => mut(() => { x.flipX = v; })} /><Ck label="Flip Y" on={x.flipY} set={v => mut(() => { x.flipY = v; })} /><Ck label="Aliased" on={x.aliased} set={v => mut(() => { x.aliased = v; })} /></div>
        <Sl label="Random seed" v={x.seed} min={0} max={9999} step={1} on={v => mut(() => { x.seed = v; })} fmt={v => String(v)} />
      </Group>
      <Group id="shape" title="Shape Dynamics" enabled={sd.enabled} onEnable={v => mut(() => { sd.enabled = v; })}>
        <DynEditor label="Size" d={sd.size} set={d => mut(() => { sd.size = d; })} />
        <Sl label="Tilt scale" v={sd.tiltScale} min={0} max={2} on={v => mut(() => { sd.tiltScale = v; })} />
        <DynEditor label="Angle" d={sd.angle} angle set={d => mut(() => { sd.angle = d; })} />
        <DynEditor label="Roundness" d={sd.roundness} set={d => mut(() => { sd.roundness = d; })} />
        <div className="flex gap-3"><Ck label="Flip X jitter" on={sd.flipXJitter} set={v => mut(() => { sd.flipXJitter = v; })} /><Ck label="Flip Y jitter" on={sd.flipYJitter} set={v => mut(() => { sd.flipYJitter = v; })} /></div>
      </Group>
      <Group id="scatter" title="Scattering" enabled={sc.enabled} onEnable={v => mut(() => { sc.enabled = v; })}>
        <DynEditor label="Scatter" d={sc.scatter} jmax={10} jfmt={pct} set={d => mut(() => { sc.scatter = d; })} />
        <Ck label="Both axes" on={sc.bothAxes} set={v => mut(() => { sc.bothAxes = v; })} />
        <Sl label="Count" v={sc.count} min={1} max={16} step={1} on={v => mut(() => { sc.count = v; })} fmt={v => String(v)} />
        <DynEditor label="Count" d={sc.countJitter} set={d => mut(() => { sc.countJitter = d; })} />
      </Group>
      <Group id="texture" title="Texture" enabled={tx.enabled} onEnable={v => mut(() => { tx.enabled = v; })}>
        <Sel label="Pattern" v={tx.style} opts={PATTERNS.map(p => [p, p[0].toUpperCase() + p.slice(1)] as [string, string])} on={v => mut(() => { tx.style = v as typeof tx.style; })} />
        <Sl label="Scale" v={tx.scale} min={0.1} max={4} on={v => mut(() => { tx.scale = v; })} />
        <Sl label="Brightness" v={tx.brightness} min={-1} max={1} on={v => mut(() => { tx.brightness = v; })} />
        <Sl label="Contrast" v={tx.contrast} min={-1} max={1} on={v => mut(() => { tx.contrast = v; })} />
        <Sel label="Mode" v={tx.mode} opts={MASK_MODES.map(m => [m, m.replace(/([A-Z])/g, ' $1').replace(/^./, c => c.toUpperCase())] as [string, string])} on={v => mut(() => { tx.mode = v as typeof tx.mode; })} />
        <Sl label="Depth" v={tx.depth} min={0} max={1} on={v => mut(() => { tx.depth = v; })} />
        <div className="flex gap-3"><Ck label="Invert" on={tx.invert} set={v => mut(() => { tx.invert = v; })} /><Ck label="Texture each tip" on={tx.eachTip} set={v => mut(() => { tx.eachTip = v; })} /></div>
        {tx.eachTip && <DynEditor label="Depth" d={tx.depthJitter} set={d => mut(() => { tx.depthJitter = d; })} />}
      </Group>
      <Group id="color" title="Color Dynamics" enabled={cd.enabled} onEnable={v => mut(() => { cd.enabled = v; })}>
        <DynEditor label="Foreground/Background" d={cd.fgBg} set={d => mut(() => { cd.fgBg = d; })} />
        <Sl label="Hue jitter" v={cd.hueJitter} min={0} max={1} on={v => mut(() => { cd.hueJitter = v; })} />
        <Sl label="Saturation jitter" v={cd.saturationJitter} min={0} max={1} on={v => mut(() => { cd.saturationJitter = v; })} />
        <Sl label="Brightness jitter" v={cd.brightnessJitter} min={0} max={1} on={v => mut(() => { cd.brightnessJitter = v; })} />
        <Sl label="Purity" v={cd.purity} min={-1} max={1} on={v => mut(() => { cd.purity = v; })} />
        <Ck label="Apply per tip" on={cd.perTip} set={v => mut(() => { cd.perTip = v; })} />
      </Group>
      <Group id="transfer" title="Transfer" enabled={tr.enabled} onEnable={v => mut(() => { tr.enabled = v; })}>
        <DynEditor label="Opacity" d={tr.opacity} set={d => mut(() => { tr.opacity = d; })} />
        <DynEditor label="Flow" d={tr.flow} set={d => mut(() => { tr.flow = d; })} />
      </Group>
      <Group id="dual" title="Dual Brush" enabled={du.enabled} onEnable={v => mut(() => { du.enabled = v; })}>
        <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="Second tip">{TIPS.filter(t => t !== 'custom' || ctl.hasCustomTip).map(t => <button key={t} role="radio" aria-checked={du.tip === t} data-dual-tip={t} onClick={() => mut(() => { du.tip = t; })} className={cx('px-2 py-1 rounded-md text-[11px] border', du.tip === t ? 'border-accent text-ink bg-accent/15' : 'border-line-soft text-dim hover:text-ink')}>{t[0].toUpperCase() + t.slice(1)}</button>)}</div>
        <Sl label="Size" v={du.size} min={0.05} max={2} on={v => mut(() => { du.size = v; })} fmt={v => `${Math.round(v * 100)}% of brush`} />
        <Sl label="Spacing" v={du.spacing} min={0.05} max={4} on={v => mut(() => { du.spacing = v; })} />
        <Sl label="Scatter" v={du.scatter} min={0} max={1} on={v => mut(() => { du.scatter = v; })} />
        <Sl label="Count" v={du.count} min={1} max={4} step={1} on={v => mut(() => { du.count = v; })} fmt={v => String(v)} />
        {du.tip === 'round' && <Sl label="Hardness" v={du.hardness} min={0} max={1} on={v => mut(() => { du.hardness = v; })} />}
        <Sel label="Mode" v={du.mode} opts={MASK_MODES.map(m => [m, m.replace(/([A-Z])/g, ' $1').replace(/^./, c => c.toUpperCase())] as [string, string])} on={v => mut(() => { du.mode = v as typeof du.mode; })} />
        <Sl label="Depth" v={du.depth} min={0} max={1} on={v => mut(() => { du.depth = v; })} />
      </Group>
      <Group id="wet" title="Wet Edges" enabled={we.enabled} onEnable={v => mut(() => { we.enabled = v; })}>
        <Sl label="Amount" v={we.amount} min={0} max={1} on={v => mut(() => { we.amount = v; })} />
        <p className="text-[10px] text-faint">Edges of each stroke build up and the centre turns see-through, like watercolour. Not used by the Clone stamp.</p>
      </Group>
      <Group id="smoothing" title="Smoothing" enabled={sm.enabled} onEnable={v => mut(() => { sm.enabled = v; if (v && sm.amount === 0) sm.amount = Math.max(0.3, o.stabilization); })}>
        <Sl label="Amount" v={sm.amount} min={0} max={1} on={v => mut(() => { sm.amount = v; })} />
        <div className="flex flex-wrap gap-3"><Ck label="Pulled string" on={sm.pulledString} set={v => mut(() => { sm.pulledString = v; })} /><Ck label="Catch-up" on={sm.catchUp} set={v => mut(() => { sm.catchUp = v; })} /><Ck label="Catch-up on end" on={sm.catchUpOnEnd} set={v => mut(() => { sm.catchUpOnEnd = v; })} /><Ck label="Adjust for zoom" on={sm.adjustForZoom} set={v => mut(() => { sm.adjustForZoom = v; })} /></div>
      </Group>
      <button onClick={() => mut(() => { o.bx = defaultExtras(); })} className="text-[11px] text-dim hover:text-ink underline" data-testid="bs-reset">Reset engine settings</button>
      <p className="text-[10px] text-faint">Pen pressure, tilt and wheel controls respond only to a pen or touch device. The Mixer brush is a separate tool (wet paint). Edit &gt; Define Brush Tip turns a layer or selection into a tip.</p>
    </div>
  );
};
