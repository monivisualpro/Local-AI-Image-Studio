/** Character and Paragraph panels: every control here edits a real field of the active text layer. */
import React from 'react';
import type { EditorController } from '../../editor/controller';
import type { Align, DirSetting, TextLayer } from '../../design/types';
import { allFonts } from '../../design/fonts';
import { cx } from '../ui';
import type { RunStyle } from '../../design/textLayout';
import { arcPoints, circlePoints, wavePoints, type PathKind } from '../../design/textPath';
import { layoutLayer } from '../../design/render';
import { flatten } from '../../editor/paths';
import { polyBounds, presetShape, type AreaPreset } from '../../design/areaType';
import { GLYPH_SETS, getPreviewPx, applyStyleTo, captureStyle, glyphsOf, loadLib, saveLib, uniqueStyleName, type StyleKind, type StyleLib, type TypeStyle } from '../../editor/typeStyles';
import { applyStyle, clearStyles, editChars, fromChars, toChars, type RChar } from '../../design/richText';

const sel = 'rounded-md bg-inset border border-line-soft px-2 py-1 text-[11px] text-ink';
const sel0 = sel;
const Row: React.FC<{ label: string; children: React.ReactNode }> = ({ label, children }) => <label className="flex items-center gap-2 text-[11px] text-dim"><span className="w-[76px] shrink-0">{label}</span><span className="flex-1 flex items-center gap-2">{children}</span></label>;
const Num: React.FC<{ label: string; value: number; min: number; max: number; step: number; unit?: string; onChange: (v: number) => void; testid?: string }> = ({ label, value, min, max, step, unit, onChange, testid }) => (
  <Row label={label}><input type="range" min={min} max={max} step={step} value={value} onChange={e => onChange(Number(e.target.value))} className="flex-1 accent-accent" aria-label={label} />
    <input type="number" data-testid={testid} min={min} max={max} step={step} value={Math.round(value * 100) / 100} onChange={e => { const v = Number(e.target.value); if (Number.isFinite(v)) onChange(Math.max(min, Math.min(max, v))); }} className={cx(sel, 'w-16 font-mono')} aria-label={`${label} value`} />{unit && <span className="text-faint w-5">{unit}</span>}</Row>
);
const Toggle: React.FC<{ on: boolean; label: string; title?: string; onClick: () => void; testid?: string }> = ({ on, label, title, onClick, testid }) => (
  <button data-testid={testid} title={title ?? label} aria-pressed={on} onClick={onClick} className={cx('px-2.5 py-1 rounded-md text-[11px] font-semibold border', on ? 'bg-accent/10 border-accent/40 text-accent' : 'bg-raised border-line text-dim')}>{label}</button>
);
const Unavail: React.FC<{ children: React.ReactNode }> = ({ children }) => <div className="text-[10px] text-faint leading-relaxed rounded-md border border-dashed border-line-soft px-2 py-1.5">Not available yet: {children}</div>;

function useText(ctl: EditorController) {
  const L = ctl.doc.active;
  const T: TextLayer | null = L && L.kind === 'text' && L.text ? L.text : null;
  // Re-resolve the live layer at call time: history snapshots can replace the objects this render captured.
  const patch = (p: Partial<TextLayer> | ((t: TextLayer) => Partial<TextLayer> | void), label: string) => { const cur = ctl.doc.active; if (!cur || cur.kind !== 'text' || !cur.text) return; const r = typeof p === 'function' ? p(cur.text) : p; if (r) Object.assign(cur.text, r); void ctl.doc.paintText(cur).then(() => { ctl.doc.commit(label); ctl.markDirty(); ctl.emit(); }); };
  return { L, T, patch };
}
const NoText = () => <div className="p-3 text-[11px] text-dim" data-testid="text-panel-empty">Select a text layer (or make one with the Type tool) to edit it here.</div>;


/** Visual text box: what you see is the styling. Select characters and press a style; underneath, the text keeps the [b]…[/b] tag format. */
const RunStyler: React.FC<{ ctl: EditorController; T: TextLayer; patch: ReturnType<typeof useText>['patch'] }> = ({ ctl, T, patch }) => {
  const box = React.useRef<HTMLDivElement>(null);
  const chars = React.useRef<RChar[]>(toChars(T.text));
  const [color, setColor] = React.useState('#ffcc00');
  const [sel, setSel] = React.useState(0);
  const id = ctl.doc.active?.id;
  const paint = React.useCallback(() => {
    const el = box.current; if (!el) return;
    el.textContent = '';
    let i = 0;
    while (i < chars.current.length) {
      const st = chars.current[i].st, ac = chars.current[i].accent; let j = i + 1, txt = chars.current[i].c;
      while (j < chars.current.length && chars.current[j].accent === ac && JSON.stringify(chars.current[j].st) === JSON.stringify(st)) { txt += chars.current[j].c; j++; }
      const sp = document.createElement('span'); sp.textContent = txt;
      if (st.bold) sp.style.fontWeight = '700'; if (st.italic) sp.style.fontStyle = 'italic';
      sp.style.textDecoration = [st.underline && 'underline', st.strike && 'line-through'].filter(Boolean).join(' ') || 'none';
      if (st.color) sp.style.color = st.color; else if (ac) sp.style.color = T.fx.accent;
      const kk = st.sup || st.sub ? 0.58 : 1, sz = (st.size ?? 1) * kk; if (sz !== 1) sp.style.fontSize = `${sz}em`;
      const up = (st.sup ? 0.33 : st.sub ? -0.12 : 0) + (st.shift ?? 0); if (up) { sp.style.position = 'relative'; sp.style.top = `${-up / sz}em`; }
      el.appendChild(sp); i = j;
    }
  }, [T.fx.accent]);
  React.useLayoutEffect(() => {
    if (fromChars(chars.current) !== T.text) chars.current = toChars(T.text);
    if (box.current && document.activeElement !== box.current) paint();
  }, [T.text, id, paint]);
  const offsets = (): [number, number] => {
    const el = box.current, s = window.getSelection(); if (!el || !s || !s.rangeCount || !el.contains(s.anchorNode)) return [0, 0];
    const r = s.getRangeAt(0), pre = document.createRange(); pre.selectNodeContents(el);
    pre.setEnd(r.startContainer, r.startOffset); const a = pre.toString().length; return [a, a + r.toString().length];
  };
  const restore = (a: number, b: number) => {
    const el = box.current; if (!el) return;
    const find = (off: number): [Node, number] => { const w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT); let n = w.nextNode(), left = off; while (n) { const len = n.textContent!.length; if (left <= len) return [n, left]; left -= len; n = w.nextNode(); } return [el, el.childNodes.length]; };
    const [n1, o1] = find(a), [n2, o2] = find(b), r = document.createRange(); r.setStart(n1, o1); r.setEnd(n2, o2);
    const s = window.getSelection(); s?.removeAllRanges(); s?.addRange(r);
  };
  const commit = () => { const t = fromChars(chars.current); if (t !== T.text) patch({ text: t }, 'Edit text'); };
  const style = (p: Partial<RunStyle>) => {
    const [a, b] = offsets(); if (a === b) return;
    chars.current = applyStyle(chars.current, a, b, p); paint(); restore(a, b); commit();
  };
  const sizes = [0.5, 0.75, 1.25, 1.5, 2, 3];
  const keep = (e: React.MouseEvent) => e.preventDefault();
  const Btn: React.FC<{ id: string; label: React.ReactNode; title: string; onClick: () => void }> = ({ id: tid, label, title, onClick }) => <button type="button" data-testid={tid} title={title} onMouseDown={keep} onClick={onClick} className="px-2.5 py-1 rounded-md text-[11px] font-semibold border bg-inset border-line-soft text-ink hover:border-accent/40">{label}</button>;
  return (
    <div className="space-y-1.5" data-testid="run-styler">
      <div ref={box} data-testid="run-text" role="textbox" aria-multiline="true" aria-label="Text" contentEditable={'plaintext-only' as unknown as boolean} suppressContentEditableWarning spellCheck={false}
        onInput={e => { chars.current = editChars(chars.current, e.currentTarget.textContent ?? ''); }} onBlur={() => { commit(); paint(); }} onSelect={() => setSel(offsets()[1] - offsets()[0])} onKeyUp={() => setSel(offsets()[1] - offsets()[0])} onMouseUp={() => setSel(offsets()[1] - offsets()[0])}
        className={cx('w-full min-h-[3.5rem] max-h-40 overflow-auto whitespace-pre-wrap break-words rounded-md bg-inset border border-line-soft px-2 py-1.5 text-[13px] text-ink outline-none focus:border-accent/60')} />
      <div className="flex gap-1.5 flex-wrap items-center">
        <Btn id="run-bold" label={<b>B</b>} title="Bold the selected characters" onClick={() => style({ bold: true })} />
        <Btn id="run-italic" label={<i>I</i>} title="Italic the selected characters" onClick={() => style({ italic: true })} />
        <Btn id="run-underline" label={<u>U</u>} title="Underline the selected characters" onClick={() => style({ underline: true })} />
        <Btn id="run-strike" label={<s>S</s>} title="Strike through the selected characters" onClick={() => style({ strike: true })} />
        <Btn id="run-sup" label={<span>x<sup>2</sup></span>} title="Superscript: smaller and raised (Ctrl+Shift+= while typing on the canvas)" onClick={() => style({ sup: true })} />
        <Btn id="run-sub" label={<span>x<sub>2</sub></span>} title="Subscript: smaller and lowered (Ctrl+Alt+Shift+=)" onClick={() => style({ sub: true })} />
        <select aria-label="Baseline shift" data-testid="run-shift" value="" onMouseDown={e => e.stopPropagation()} onChange={e => { if (e.target.value) style({ shift: Number(e.target.value) }); }} className={sel0}><option value="">Shift↕</option>{[0.4, 0.2, 0.1, -0.1, -0.2, -0.4].map(v => <option key={v} value={v}>{v > 0 ? `Up ${v * 100}%` : `Down ${-v * 100}%`}</option>)}</select>
        <select aria-label="Tracking" data-testid="run-track" value="" onMouseDown={e => e.stopPropagation()} onChange={e => { if (e.target.value) style({ track: Number(e.target.value) }); }} className={sel0}><option value="">Track</option>{[-50, -25, 25, 50, 100, 200].map(v => <option key={v} value={v}>{v > 0 ? `+${v}` : v}</option>)}</select>
        <select aria-label="Horizontal scale" data-testid="run-hs" value="" onMouseDown={e => e.stopPropagation()} onChange={e => { if (e.target.value) style({ hs: Number(e.target.value) }); }} className={sel0}><option value="">H%</option>{[50, 75, 125, 150, 200].map(v => <option key={v} value={v}>{v}%</option>)}</select>
        <select aria-label="Vertical scale" data-testid="run-vs" value="" onMouseDown={e => e.stopPropagation()} onChange={e => { if (e.target.value) style({ vs: Number(e.target.value) }); }} className={sel0}><option value="">V%</option>{[50, 75, 125, 150, 200].map(v => <option key={v} value={v}>{v}%</option>)}</select>
        <select aria-label="Run font" data-testid="run-font" value="" onMouseDown={e => e.stopPropagation()} onChange={e => { if (e.target.value) style({ font: e.target.value }); }} className={sel0}><option value="">Font</option>{allFonts().map(f => <option key={f.id} value={f.id}>{f.label ?? f.id}</option>)}</select>
        <input type="color" aria-label="Run colour" value={color} onChange={e => setColor(e.target.value)} className="h-6 w-7 rounded border border-line-soft bg-inset" />
        <Btn id="run-color" label="Colour" title="Colour the selected characters" onClick={() => style({ color })} />
        <select aria-label="Run size" data-testid="run-size" value="" onMouseDown={e => e.stopPropagation()} onChange={e => { if (e.target.value) style({ size: Number(e.target.value) }); }} className={sel0}><option value="">Size×</option>{sizes.map(v => <option key={v} value={v}>{v}×</option>)}</select>
        <Btn id="run-clear" label="Clear styles" title="Remove all per-character styling" onClick={() => { chars.current = clearStyles(chars.current); paint(); commit(); }} />
      </div>
      <div className="text-[10px] text-faint">Select characters in the box, then press a style (pressing it again removes it){sel > 0 ? ` — ${sel} selected` : ''}. The text is stored with [b]…[/b] style tags; they are shown here as formatting, not as symbols.</div>
    </div>
  );
};


/** Text on a path: a preset curve (arc, circle, wave) or the active Pen path; the text follows it character by character. */
const PathSection: React.FC<{ ctl: EditorController; T: TextLayer; patch: ReturnType<typeof useText>['patch'] }> = ({ ctl, T, patch }) => {
  const W = ctl.doc.w, H = ctl.doc.h;
  const box = (t: TextLayer) => ({ x: t.x, y: t.y, w: t.w, size: t.size / 100 });
  const build = (kind: PathKind, bend: number, t: TextLayer): number[] | null => {
    if (kind === 'arc') return arcPoints(box(t), bend, W, H);
    if (kind === 'circle') return circlePoints(box(t), W, H);
    if (kind === 'wave') return wavePoints(box(t), bend, W, H);
    const vp = ctl.doc.paths.paths.find(p => p.id === ctl.doc.paths.activeId) ?? ctl.doc.paths.paths[ctl.doc.paths.paths.length - 1];
    const sub = vp?.subs.find(s => s.pts.length >= 2); if (!sub) return null;
    return flatten(sub, 3).flatMap(q => [q.x / W, q.y / H]);
  };
  const setKind = (kind: PathKind) => {
    const bend = kind === 'wave' ? 60 : 50, pts = build(kind, bend, T);
    if (!pts) { ctl.message('Draw a path with the Pen tool first (or pick a preset curve).', 'info'); return; }
    patch({ pathKind: kind, pathBend: bend, pathPts: pts, pathOffset: 0 }, 'Text on path');
  };
  const on = Boolean(T.pathPts?.length);
  const bendable = T.pathKind === 'arc' || T.pathKind === 'wave';
  return (
    <div className="space-y-1.5" data-testid="path-section">
      <div className="text-[11px] text-dim font-semibold">Text on a path</div>
      <div className="flex gap-1.5 flex-wrap">
        {(['arc', 'circle', 'wave', 'pen'] as PathKind[]).map(k => <Toggle key={k} testid={`path-${k}`} on={on && T.pathKind === k} label={k === 'pen' ? 'Pen path' : k[0].toUpperCase() + k.slice(1)} title={k === 'pen' ? 'Follow the active path from the Pen tool' : 'Preset curve over the layer width'} onClick={() => setKind(k)} />)}
        {on && <Toggle testid="path-off" on={false} label="Straight" onClick={() => patch({ pathPts: undefined, pathKind: undefined }, 'Text off path')} />}
      </div>
      {on && bendable && <Num label={T.pathKind === 'arc' ? 'Bend' : 'Height'} value={T.pathBend ?? 0} min={-100} max={100} step={1} unit="%" testid="path-bend" onChange={v => { const pts = build(T.pathKind!, v, T); if (pts) patch({ pathBend: v, pathPts: pts }, 'Path bend'); }} />}
      {on && <Num label="Start" value={T.pathOffset ?? 0} min={-100} max={100} step={1} unit="%" testid="path-offset" onChange={v => patch({ pathOffset: v }, 'Path start')} />}
      {on && <Toggle testid="path-flip" on={Boolean(T.pathFlip)} label="Flip direction" onClick={() => patch(t => ({ pathFlip: !t.pathFlip }), 'Flip path direction')} />}
      <div className="text-[10px] text-faint">Alignment (Paragraph panel) positions the text along the curve. Presets are drawn over the layer's width and move with Size changes only when you press the preset again. Text on a path is one line; Arabic-script text is placed word by word.</div>
    </div>
  );
};

/** Area type: the text wraps inside a closed shape (a preset or the active Pen path). */
const AreaSection: React.FC<{ ctl: EditorController; T: TextLayer; patch: ReturnType<typeof useText>['patch'] }> = ({ ctl, T, patch }) => {
  const W = ctl.doc.w, H = ctl.doc.h, on = Boolean(T.areaPts?.length);
  const apply = (px: number[], label: string) => {
    const b = polyBounds(px);
    patch({ areaPts: px.map((v, i) => v / (i % 2 ? H : W)), x: b.x / W, y: b.y / H, w: b.w / W, pathPts: undefined, pathKind: undefined, vertical: false }, label);
  };
  const preset = (k: AreaPreset) => { const x = T.x * W, y = T.y * H, w = Math.max(80, T.w * W), h = Math.max(80, Math.min(w * 0.9, H - y)); apply(presetShape(k, x, y, w, h), 'Area type'); };
  const fromPen = () => {
    const vp = ctl.doc.paths.paths.find(p => p.id === ctl.doc.paths.activeId) ?? ctl.doc.paths.paths[ctl.doc.paths.paths.length - 1];
    const sub = vp?.subs.find(q => q.pts.length >= 3); if (!sub) { ctl.message('Draw a closed shape with the Pen tool first (3 or more points), or pick a preset.', 'info'); return; }
    apply(flatten(sub, 3).flatMap(q => [q.x, q.y]), 'Area type');
  };
  const overflow = on && Boolean(layoutLayer(document.createElement('canvas').getContext('2d')!, T, W, H).areaOverflow);
  return (
    <div className="space-y-1.5" data-testid="area-section">
      <div className="text-[11px] text-dim font-semibold">Area type (text inside a shape)</div>
      <div className="flex gap-1.5 flex-wrap">
        {(['ellipse', 'triangle', 'diamond', 'hexagon', 'rounded'] as AreaPreset[]).map(k => <Toggle key={k} testid={`area-${k}`} on={false} label={k[0].toUpperCase() + k.slice(1)} title="Wrap the text inside this shape, drawn from the layer's top-left corner" onClick={() => preset(k)} />)}
        <Toggle testid="area-pen" on={false} label="Pen shape" title="Wrap the text inside the active path from the Pen tool" onClick={fromPen} />
        {on && <Toggle testid="area-off" on={false} label="Box type" onClick={() => patch({ areaPts: undefined }, 'Area type off')} />}
      </div>
      {overflow && <div data-testid="area-overflow" className="text-[10px] text-warn">Some text does not fit in the shape and is hidden. Make the type smaller or the shape larger.</div>}
      <div className="text-[10px] text-faint">Lines are fitted to the room the shape has at their height; alignment, indents and justify work per line. Moving the shape's points afterwards is not supported yet: press a preset or Pen shape again to refit. Not combined with text on a path or vertical text.</div>
    </div>
  );
};

export const CharacterPanel: React.FC<{ ctl: EditorController }> = ({ ctl }) => {
  const { L, T, patch } = useText(ctl);
  if (!L || !T) return <NoText />;
  const fonts = allFonts(), groups = [...new Set(fonts.map(f => f.group))], docH = ctl.doc.h, previewPx = getPreviewPx();
  const px = Math.round((T.size / 100) * docH);
  return (
    <div className="p-3 space-y-2" data-testid="character-panel">
      <RunStyler ctl={ctl} T={T} patch={patch} />
      <Row label="Font"><select value={T.fontId} aria-label="Font" data-testid="char-font" onChange={e => patch({ fontId: e.target.value, ...(e.target.value !== 'auto' && e.target.value !== 'custom' ? { lineHeight: null } : {}) }, 'Font')} className={cx(sel, 'flex-1 min-w-0')}>
        <option value="auto">Auto (matches the language)</option>
        {groups.map(g => <optgroup key={g} label={g}>{fonts.filter(f => f.group === g).map(f => <option key={f.id} value={f.id} style={previewPx ? { fontFamily: `"${f.family}", sans-serif`, fontSize: previewPx } : undefined}>{f.label}</option>)}</optgroup>)}
        <option value="custom">Any installed font…</option></select></Row>
      {T.fontId === 'custom' && <Row label="Font name"><input value={T.customFont} onChange={e => patch({ customFont: e.target.value }, 'Font')} className={cx(sel, 'flex-1')} placeholder="e.g. Jameel Noori Nastaleeq" /></Row>}
      <Row label="Presets"><select aria-label="Size preset" data-testid="char-size-preset" value="" onChange={e => { const v = Number(e.target.value); if (v) patch({ size: Math.max(1.5, Math.min(45, (v / docH) * 100)) }, 'Font size'); }} className={cx(sel, 'flex-1')}><option value="">Size…</option>{[8, 10, 12, 14, 18, 24, 30, 36, 48, 60, 72, 96, 120, 150, 200].filter(v => v <= docH * 0.45).map(v => <option key={v} value={v}>{v} px</option>)}</select>
        <select aria-label="Leading preset" data-testid="char-leading-preset" value="" onChange={e => { const v = Number(e.target.value); if (v) patch({ lineHeight: v }, 'Leading'); }} className={cx(sel, 'flex-1')}><option value="">Leading…</option>{[0.8, 0.9, 1, 1.1, 1.2, 1.35, 1.5, 2].map(v => <option key={v} value={v}>{v} em</option>)}</select>
        <select aria-label="Tracking preset" data-testid="char-tracking-preset" value="" onChange={e => { if (e.target.value !== '') patch({ letterSpacing: Number(e.target.value) }, 'Tracking'); }} className={cx(sel, 'flex-1')}><option value="">Tracking…</option>{[-5, -2, 0, 2, 5, 10, 20, 50].map(v => <option key={v} value={v}>{v} %</option>)}</select></Row>
      <Num label="Size" value={px} min={4} max={Math.round(docH * 0.45)} step={1} unit="px" testid="char-size" onChange={v => patch({ size: Math.max(1.5, Math.min(45, (v / docH) * 100)) }, 'Font size')} />
      <Num label="Leading" value={T.lineHeight ?? 1.2} min={0.6} max={3} step={0.05} unit="em" testid="char-leading" onChange={v => patch({ lineHeight: v }, 'Leading')} />
      <Num label="Tracking" value={T.letterSpacing} min={-20} max={100} step={1} unit="%" testid="char-tracking" onChange={v => patch({ letterSpacing: v }, 'Tracking')} />
      <Row label="Colour"><input type="color" data-testid="char-color" value={/^#[0-9a-f]{6}$/i.test(T.fx.color) ? T.fx.color : '#ffffff'} onChange={e => { const v = e.target.value; patch(t => { t.fx.color = v; }, 'Text colour'); }} className="w-10 h-7 p-0 bg-transparent border border-line rounded" aria-label="Text colour" />
        <span className="text-faint">Accent</span><input type="color" value={/^#[0-9a-f]{6}$/i.test(T.fx.accent) ? T.fx.accent : '#ffffff'} onChange={e => { const v = e.target.value; patch(t => { t.fx.accent = v; }, 'Accent colour'); }} className="w-10 h-7 p-0 bg-transparent border border-line rounded" aria-label="Accent colour" /></Row>
      <Num label="Opacity" value={Math.round(T.opacity * 100)} min={0} max={100} step={1} unit="%" onChange={v => patch({ opacity: v / 100 }, 'Text opacity')} />
      {!T.vertical && <Num label="Rotation" value={T.rotation} min={-180} max={180} step={1} unit="°" onChange={v => patch({ rotation: v }, 'Text rotation')} />}
      <div className="flex gap-1.5 flex-wrap pt-1">
        <Toggle testid="char-bold" on={T.bold} label="Bold" title="Only fonts that have a bold face" onClick={() => patch(t => ({ bold: !t.bold }), 'Bold')} />
        <Toggle testid="char-italic" on={T.italic} label="Italic" onClick={() => patch(t => ({ italic: !t.italic }), 'Italic')} />
        <Toggle testid="char-caps" on={T.uppercase} label="TT All caps" title="Capital letters (Latin scripts)" onClick={() => patch(t => ({ uppercase: !t.uppercase }), 'All caps')} />
        <Toggle testid="char-smallcaps" on={Boolean(T.smallCaps)} label="Tт Small caps" title="Uses the font's small-cap glyphs, or synthesised ones" onClick={() => patch(t => ({ smallCaps: !t.smallCaps }), 'Small caps')} />
        <Toggle testid="char-underline" on={Boolean(T.underline)} label="U Underline" onClick={() => patch(t => ({ underline: !t.underline }), 'Underline')} />
        <Toggle testid="char-strike" on={Boolean(T.strike)} label="S Strikethrough" onClick={() => patch(t => ({ strike: !t.strike }), 'Strikethrough')} />
      </div>
      <PathSection ctl={ctl} T={T} patch={patch} />
      <AreaSection ctl={ctl} T={T} patch={patch} />
      <Unavail>OpenType numerals and stylistic sets (the canvas text API cannot switch font features). Superscript, subscript, baseline shift, tracking, horizontal/vertical scale and font family work per character in the text box above. Underline, strikethrough, small caps and the other toggles above apply to the whole layer; use the text box at the top for per-character bold, italic, underline, strikethrough, colour and size. Words in *stars* use the accent colour.</Unavail>
    </div>
  );
};

export const ParagraphPanel: React.FC<{ ctl: EditorController }> = ({ ctl }) => {
  const { L, T, patch } = useText(ctl);
  if (!L || !T) return <NoText />;
  const aligns: [Align, string][] = [['left', 'Left'], ['center', 'Centre'], ['right', 'Right'], ['justify', 'Justify']];
  const dirs: [DirSetting, string][] = [['auto', 'Auto'], ['ltr', 'LTR →'], ['rtl', '← RTL']];
  return (
    <div className="p-3 space-y-2" data-testid="paragraph-panel">
      <div className="text-[10px] uppercase tracking-wide text-faint">Alignment</div>
      <div className="flex gap-1.5">{aligns.map(([id, l]) => <Toggle key={id} testid={`para-${id}`} on={T.align === id} label={l} onClick={() => patch({ align: id }, 'Align text')} />)}</div>
      <div className="text-[10px] uppercase tracking-wide text-faint pt-1">Direction</div>
      <div className="flex gap-1.5">{dirs.map(([id, l]) => <Toggle key={id} testid={`para-dir-${id}`} on={T.dir === id} label={l} onClick={() => patch({ dir: id }, 'Text direction')} />)}</div>
      <Toggle testid="para-vertical" on={Boolean(T.vertical)} label="Vertical text" title="Characters stacked top to bottom, columns right to left" onClick={() => patch(t => ({ vertical: !t.vertical }), 'Text direction')} />
      <Num label="Box width" value={Math.round(T.w * 100)} min={8} max={100} step={1} unit="%" testid="para-width" onChange={v => patch({ w: v / 100 }, 'Text box width')} />
      <Num label="Line spacing" value={T.lineHeight ?? 1.2} min={0.6} max={3} step={0.05} unit="em" onChange={v => patch({ lineHeight: v }, 'Leading')} />
      <Num label="First-line indent" value={T.firstIndent ?? 0} min={-3} max={6} step={0.1} unit="em" testid="para-indent-first" onChange={v => patch({ firstIndent: v }, 'First-line indent')} />
      <Num label="Left indent" value={T.leftIndent ?? 0} min={0} max={6} step={0.1} unit="em" testid="para-indent-left" onChange={v => patch({ leftIndent: v }, 'Left indent')} />
      <Num label="Right indent" value={T.rightIndent ?? 0} min={0} max={6} step={0.1} unit="em" testid="para-indent-right" onChange={v => patch({ rightIndent: v }, 'Right indent')} />
      <Num label="Space before" value={T.spaceBefore ?? 0} min={0} max={4} step={0.1} unit="em" testid="para-before" onChange={v => patch({ spaceBefore: v }, 'Space before')} />
      <Num label="Space after" value={T.spaceAfter ?? 0} min={0} max={4} step={0.1} unit="em" testid="para-after" onChange={v => patch({ spaceAfter: v }, 'Space after')} />
      <Unavail>hyphenation and separate formatting per paragraph. A paragraph is a block of text between line breaks; the settings above apply to every paragraph in the layer.</Unavail>
    </div>
  );
};

/** Character Styles and Paragraph Styles: named sets of text properties kept in this app (not inside one project), applied to the active text layer. */
export const StylesPanel: React.FC<{ ctl: EditorController; kind: StyleKind }> = ({ ctl, kind }) => {
  const { L, T, patch } = useText(ctl);
  const [lib, setLib] = React.useState<StyleLib>(() => loadLib());
  const [name, setName] = React.useState('');
  const list = kind === 'char' ? lib.char : lib.para, label = kind === 'char' ? 'Character' : 'Paragraph';
  const store = (next: StyleLib) => { setLib(next); saveLib(next); };
  const put = (l: TypeStyle[]) => store(kind === 'char' ? { ...lib, char: l } : { ...lib, para: l });
  return (
    <div className="p-3 space-y-2" data-testid={`${kind}-styles-panel`}>
      <div className="text-[10px] text-faint leading-relaxed">{label} styles are saved in this app and can be used in any project. {kind === 'char' ? 'A character style holds font, size, tracking, case, underline, strike, opacity and colours.' : 'A paragraph style holds alignment, direction, leading, indents and spacing.'}</div>
      <div className="flex gap-1.5">
        <input aria-label={`New ${label.toLowerCase()} style name`} data-testid="style-name" value={name} onChange={e => setName(e.target.value)} placeholder="Style name" className={cx(sel, 'flex-1')} />
        <button type="button" data-testid="style-new" disabled={!T} title={T ? 'Save the active text layer’s settings as a new style' : 'Select a text layer first'} onClick={() => { if (!T) return; const nm = uniqueStyleName(list, name || `${label} style`); put([...list, captureStyle(T as never, kind, nm)]); setName(''); }} className="rounded-md bg-inset border border-line-soft px-2 py-1 text-[11px] text-ink disabled:opacity-40">New from text</button>
      </div>
      {!list.length && <div className="text-[11px] text-dim" data-testid="style-empty">No {label.toLowerCase()} styles yet.</div>}
      <ul className="space-y-1">
        {list.map(s => (
          <li key={s.name} className="flex items-center gap-1.5 rounded-md border border-line-soft px-2 py-1" data-testid="style-row">
            <span className="flex-1 truncate text-[11px] text-ink" title={Object.entries(s.values).map(([k, v]) => `${k}: ${v}`).join(', ')}>{s.name}</span>
            <button type="button" data-testid="style-apply" disabled={!L || !T} className="text-[11px] text-accent disabled:opacity-40" onClick={() => patch(t => { applyStyleTo(t as never, s, kind); }, `Apply ${label.toLowerCase()} style`)}>Apply</button>
            <button type="button" data-testid="style-update" disabled={!T} className="text-[11px] text-dim disabled:opacity-40" title="Replace this style with the active text layer’s settings" onClick={() => T && put(list.map(x => (x === s ? captureStyle(T as never, kind, s.name) : x)))}>Update</button>
            <button type="button" data-testid="style-delete" className="text-[11px] text-dim" aria-label={`Delete style ${s.name}`} onClick={() => put(list.filter(x => x !== s))}>Delete</button>
          </li>
        ))}
      </ul>
    </div>
  );
};

/** Glyphs: a grid of characters by script; a click adds the character to the end of the active text. */
export const GlyphsPanel: React.FC<{ ctl: EditorController }> = ({ ctl }) => {
  const { T, patch } = useText(ctl);
  const [setId, setSetId] = React.useState('latin');
  const set = GLYPH_SETS.find(s => s.id === setId) ?? GLYPH_SETS[0], glyphs = glyphsOf(set);
  return (
    <div className="p-3 space-y-2" data-testid="glyphs-panel">
      <select aria-label="Glyph set" data-testid="glyph-set" value={setId} onChange={e => setSetId(e.target.value)} className={cx(sel, 'w-full')}>{GLYPH_SETS.map(s => <option key={s.id} value={s.id}>{s.label}</option>)}</select>
      <div className="grid grid-cols-8 gap-1" role="group" aria-label="Characters">
        {glyphs.map(g => <button key={g} type="button" disabled={!T} data-testid="glyph" aria-label={`Insert ${g} (U+${g.codePointAt(0)!.toString(16).toUpperCase().padStart(4, '0')})`} title={`U+${g.codePointAt(0)!.toString(16).toUpperCase().padStart(4, '0')}`} onClick={() => patch(t => ({ text: t.text + g }), 'Insert glyph')} className="h-7 rounded border border-line-soft bg-inset text-[14px] text-ink hover:border-accent disabled:opacity-40">{g}</button>)}
      </div>
      <div className="text-[10px] text-faint leading-relaxed">{T ? 'Adds the character to the end of the selected text. If the chosen font has no glyph for it, the nearest font that does is used.' : 'Select a text layer to insert characters.'}</div>
    </div>
  );
};
