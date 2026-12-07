import React from 'react';
import type { EditorController } from '../../editor/controller';
import { BUILTIN_PATTERNS, makePattern } from '../../editor/retouch';
import { SHAPE_KINDS, shapePoints, type ShapeKind } from '../../editor/shapes';
import { styleStops, type GradientStyle } from '../../editor/gradient';
import { addPreset, applicable, loadPresets, makePreset, savePresets, type ToolPreset } from '../../editor/toolPresets';
import { addStyle, cleanEffects, hasActiveEffect, loadStyles, saveStyles, type StylePreset } from '../../editor/styleLib';
import { loadLibrary, type CustomShapeDef } from '../../editor/customShape';

function useTick(ctl: EditorController) { const [, set] = React.useState(0); React.useEffect(() => ctl.subscribe(() => set(n => n + 1)), [ctl]); }

const Tile: React.FC<{ w: number; h: number; data: Uint8ClampedArray | Uint8Array | number[] }> = ({ w, h, data }) => {
  const ref = React.useRef<HTMLCanvasElement>(null);
  React.useEffect(() => { const c = ref.current; if (!c) return; c.width = w; c.height = h; const id = c.getContext('2d')!.createImageData(w, h); id.data.set(data as ArrayLike<number>); c.getContext('2d')!.putImageData(id, 0, 0); }, [w, h, data]);
  return <canvas ref={ref} className="h-10 w-10 rounded-sm border border-line-soft" style={{ imageRendering: 'pixelated' }} aria-hidden />;
};

/** Patterns: the built-in tiles and the ones defined from a selection; a click chooses the pattern for the Pattern Stamp. */
export const PatternsPanel: React.FC<{ ctl: EditorController }> = ({ ctl }) => {
  useTick(ctl);
  const customs = ctl.customPatternIds(), cur = ctl.opt.pattern;
  const pick = (id: string, label: string) => { ctl.opt.pattern = id; ctl.emit(); ctl.message(`Pattern: ${label}. Use the Pattern Stamp tool to paint with it.`, 'ok'); };
  const items = [...BUILTIN_PATTERNS.map(b => ({ id: b.id, label: b.label, p: makePattern(b.id) })), ...customs.map((id, i) => ({ id, label: `My pattern ${i + 1}`, p: ctl.customPatterns.get(id)! }))];
  return (
    <div className="p-3 space-y-2" data-testid="patterns-panel">
      <div className="grid grid-cols-4 gap-1.5" role="listbox" aria-label="Patterns">
        {items.map(it => (
          <button key={it.id} type="button" role="option" aria-selected={cur === it.id} data-testid="pattern-item" title={it.label} aria-label={it.label} onClick={() => pick(it.id, it.label)} className={`rounded-md p-0.5 border ${cur === it.id ? 'border-accent' : 'border-transparent hover:border-line-soft'}`}>
            <Tile w={it.p.w} h={it.p.h} data={it.p.data} />
          </button>
        ))}
      </div>
      <button type="button" data-testid="pattern-define" onClick={() => ctl.definePattern()} className="rounded-md bg-inset border border-line-soft px-2 py-1 text-[11px] text-ink">New pattern from selection</button>
      <div className="text-[10px] text-faint leading-relaxed">The highlighted pattern is used by the Pattern Stamp tool and shows in its options. Patterns you define last until the app is closed.</div>
    </div>
  );
};

/** Shapes: the Shape tool's kinds and the custom shapes you saved. */
export const ShapesPanel: React.FC<{ ctl: EditorController }> = ({ ctl }) => {
  useTick(ctl);
  const lib = loadLibrary();
  const use = (k: ShapeKind) => { ctl.opt.shape = k; ctl.setTool('shape'); ctl.emit(); };
  const insert = (d: CustomShapeDef) => {
    const doc = ctl.doc, h = Math.round(doc.h * 0.4), w = Math.max(2, Math.round(h * (d.aspect || 1)));
    ctl.change(() => { doc.addShape({ type: 'custom', rings: d.rings, fill: ctl.opt.fg, stroke: '#000000', strokeWidth: 0, radius: 0 }, w, h, doc.w / 2, doc.h / 2, d.name); }, 'Insert custom shape');
  };
  return (
    <div className="p-3 space-y-2" data-testid="shapes-panel">
      <div className="text-[11px] text-dim">Shape tool kinds</div>
      <div className="grid grid-cols-4 gap-1.5">
        {SHAPE_KINDS.map(k => { const pts = shapePoints(k.id, 24, 24, 5); return (
          <button key={k.id} type="button" data-testid="shape-kind" aria-pressed={ctl.opt.shape === k.id} title={k.label} aria-label={k.label} onClick={() => use(k.id)} className={`h-10 rounded-md border bg-inset ${ctl.opt.shape === k.id ? 'border-accent' : 'border-line-soft hover:border-accent'}`}>
            <svg viewBox="-2 -2 28 28" className="mx-auto h-7 w-7 text-ink" aria-hidden>{pts ? <polygon points={pts.map(p => `${p.x},${p.y}`).join(' ')} fill="currentColor" /> : <rect x="1" y="1" width="22" height="22" rx={k.id === 'ellipse' ? 11 : 0} fill="currentColor" />}</svg>
          </button>); })}
      </div>
      <div className="text-[11px] text-dim">My custom shapes</div>
      {!lib.length && <div className="text-[11px] text-faint" data-testid="shape-empty">None yet. Select an area and use Edit &gt; Define Custom Shape.</div>}
      <ul className="space-y-1">{lib.map(d => <li key={d.name} className="flex items-center gap-2 rounded-md border border-line-soft px-2 py-1"><span className="flex-1 truncate text-[11px] text-ink">{d.name}</span><button type="button" data-testid="shape-insert" className="text-[11px] text-accent" onClick={() => insert(d)}>Insert</button></li>)}</ul>
    </div>
  );
};

const field = 'w-full rounded-md bg-inset border border-line-soft px-2 py-1 text-[11px] text-ink';
const btn = 'rounded-md bg-inset border border-line-soft px-2 py-1 text-[11px] text-ink hover:border-accent';

/** Tool Presets: save the current tool's settings under a name and bring them back in one click. */
export const ToolPresetsPanel: React.FC<{ ctl: EditorController }> = ({ ctl }) => {
  useTick(ctl);
  const [list, setList] = React.useState<ToolPreset[]>(() => loadPresets()), [name, setName] = React.useState('');
  const save = () => { const p = makePreset(name, ctl.tool, ctl.opt as unknown as Record<string, unknown>); if (!p) { ctl.message('Type a name for the preset first.', 'info'); return; } const l = addPreset(list, p); setList(l); savePresets(l); setName(''); };
  const use = (p: ToolPreset) => { Object.assign(ctl.opt, applicable(p, ctl.opt as unknown as Record<string, unknown>)); ctl.setTool(p.tool as never); ctl.emit(); };
  const del = (p: ToolPreset) => { const l = list.filter(x => x.name !== p.name); setList(l); savePresets(l); };
  return (
    <div className="p-3 space-y-2" data-testid="toolpresets-panel">
      <div className="flex gap-1.5"><input className={field} aria-label="Preset name" data-testid="preset-name" value={name} onChange={e => setName(e.target.value)} placeholder="Name for the current tool settings" /><button type="button" className={btn} data-testid="preset-new" onClick={save}>Save</button></div>
      {!list.length && <div className="text-[11px] text-faint" data-testid="preset-empty">No presets yet. Set up a tool, then save it here. Paint colours are not saved.</div>}
      <ul className="space-y-1">{list.map(p => <li key={p.name} className="flex items-center gap-2 rounded-md border border-line-soft px-2 py-1" data-testid="preset-row"><button type="button" className="flex-1 truncate text-left text-[11px] text-ink" data-testid="preset-use" onClick={() => use(p)} title={`Use ${p.name} (${p.tool})`}>{p.name} <span className="text-faint">· {p.tool}</span></button><button type="button" className="text-[11px] text-dim hover:text-ink" aria-label={`Delete ${p.name}`} data-testid="preset-delete" onClick={() => del(p)}>Delete</button></li>)}</ul>
    </div>
  );
};

const GRADS: { id: GradientStyle; label: string }[] = [{ id: 'fg-bg', label: 'Foreground to Background' }, { id: 'fg-transparent', label: 'Foreground to Transparent' }, { id: 'black-white', label: 'Black, White' }, { id: 'spectrum', label: 'Spectrum' }, { id: 'copper', label: 'Copper' }];
/** Gradients: the gradient styles the Gradient tool can paint with. */
export const GradientsPanel: React.FC<{ ctl: EditorController }> = ({ ctl }) => {
  useTick(ctl);
  const css = (id: GradientStyle) => `linear-gradient(90deg, ${styleStops(id, ctl.opt.fg, ctl.opt.bg).map(s => `rgba(${s.r},${s.g},${s.b},${s.a / 255}) ${Math.round(s.t * 100)}%`).join(', ')})`;
  return (
    <div className="p-3 space-y-2" data-testid="gradients-panel">
      <ul className="space-y-1.5" role="listbox" aria-label="Gradients">{GRADS.map(g => <li key={g.id}><button type="button" role="option" aria-selected={ctl.opt.gradStyle === g.id} data-testid="gradient-item" aria-label={g.label} title={g.label} onClick={() => { ctl.opt.gradStyle = g.id; ctl.setTool('gradient'); ctl.emit(); }} className={`block w-full rounded-md border p-0.5 ${ctl.opt.gradStyle === g.id ? 'border-accent' : 'border-line-soft hover:border-accent'}`}><span className="block h-6 rounded-sm" style={{ background: `${css(g.id)}, repeating-conic-gradient(#8a8f9c 0% 25%, #5b6070 0% 50%) 50% / 8px 8px` }} /></button><div className="text-[10px] text-faint px-0.5">{g.label}</div></li>)}</ul>
      <div className="flex gap-1.5">
        <button type="button" className={btn} data-testid="gradient-kind" aria-pressed={ctl.opt.gradKind === 'radial'} onClick={() => { ctl.opt.gradKind = ctl.opt.gradKind === 'radial' ? 'linear' : 'radial'; ctl.emit(); }}>{ctl.opt.gradKind === 'radial' ? 'Radial' : 'Linear'}</button>
        <button type="button" className={btn} data-testid="gradient-reverse" aria-pressed={ctl.opt.gradReverse} onClick={() => { ctl.opt.gradReverse = !ctl.opt.gradReverse; ctl.emit(); }}>{ctl.opt.gradReverse ? 'Reversed' : 'Reverse'}</button>
      </div>
      <div className="text-[10px] text-faint">Choosing one switches to the Gradient tool. Drag on the picture to paint it.</div>
    </div>
  );
};

/** Notes: the notes placed with the Note tool; edit the text, jump to one, or delete it. */
export const NotesPanel: React.FC<{ ctl: EditorController }> = ({ ctl }) => {
  useTick(ctl);
  const notes = ctl.doc.notes;
  return (
    <div className="p-3 space-y-2" data-testid="notes-panel">
      {!notes.length && <div className="text-[11px] text-faint" data-testid="notes-empty">No notes yet. Use the Note tool and click on the picture to add one.</div>}
      <ul className="space-y-1.5">{notes.map((n, i) => (
        <li key={n.id} className={`rounded-md border p-1.5 ${ctl.noteSel === n.id ? 'border-accent' : 'border-line-soft'}`} data-testid="note-row">
          <div className="flex items-center justify-between text-[10px] text-dim"><span>Note {i + 1}</span><span className="flex gap-2"><button type="button" data-testid="note-goto" className="hover:text-ink" onClick={() => { ctl.noteSel = n.id; ctl.centerOn({ x: n.x, y: n.y }); ctl.emit(); }}>Go to</button><button type="button" data-testid="note-delete" className="hover:text-ink" onClick={() => { ctl.doc.notes = ctl.doc.notes.filter(q => q.id !== n.id); if (ctl.noteSel === n.id) ctl.noteSel = null; ctl.markDirty(); ctl.emit(); }}>Delete</button></span></div>
          <textarea aria-label={`Note ${i + 1} text`} data-testid="note-text" className={`${field} mt-1 h-14 resize-y`} value={n.text} onChange={e => { n.text = e.target.value.slice(0, 2000); ctl.markDirty(); ctl.emit(); }} />
        </li>))}</ul>
    </div>
  );
};

/** Styles: save the effects of the selected layer (shadow, glow, stroke...) under a name and put them on other layers. */
export const LayerStylesPanel: React.FC<{ ctl: EditorController }> = ({ ctl }) => {
  useTick(ctl);
  const [list, setList] = React.useState<StylePreset[]>(() => loadStyles()), [name, setName] = React.useState('');
  const save = () => {
    const L = ctl.doc.active; if (!L) { ctl.message('Select a layer first.', 'info'); return; }
    const effects = cleanEffects(L.effects); if (!hasActiveEffect(effects)) { ctl.message('This layer has no effects switched on, so there is no style to save.', 'info'); return; }
    if (!name.trim()) { ctl.message('Type a name for the style first.', 'info'); return; }
    const l = addStyle(list, { name: name.trim().slice(0, 60), effects }); setList(l); saveStyles(l); setName('');
  };
  const del = (p: StylePreset) => { const l = list.filter(x => x.name !== p.name); setList(l); saveStyles(l); };
  return (
    <div className="p-3 space-y-2" data-testid="layerstyles-panel">
      <div className="flex gap-1.5"><input className={field} aria-label="Style name" data-testid="lstyle-name" value={name} onChange={e => setName(e.target.value)} placeholder="Name for this layer's effects" /><button type="button" className={btn} data-testid="lstyle-new" onClick={save}>Save</button></div>
      {!list.length && <div className="text-[11px] text-faint" data-testid="lstyle-empty">No styles yet. Give a layer a shadow, glow or stroke, then save it here.</div>}
      <ul className="space-y-1">{list.map(p => <li key={p.name} className="flex items-center gap-2 rounded-md border border-line-soft px-2 py-1" data-testid="lstyle-row"><button type="button" className="flex-1 truncate text-left text-[11px] text-ink" data-testid="lstyle-apply" onClick={() => ctl.applyStyleEffects(p.effects, p.name)} title={`Apply ${p.name} to the selected layers`}>{p.name} <span className="text-faint">· {p.effects.length} effect{p.effects.length === 1 ? '' : 's'}</span></button><button type="button" className="text-[11px] text-dim hover:text-ink" aria-label={`Delete ${p.name}`} data-testid="lstyle-delete" onClick={() => del(p)}>Delete</button></li>)}</ul>
      <div className="text-[10px] text-faint">Applying a style replaces the effects on the selected layers (Undo brings them back).</div>
    </div>
  );
};
