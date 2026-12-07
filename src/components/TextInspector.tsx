import React from 'react';
import { Button, Field, Slider, cx, inputCls } from './ui';
import { allFonts, resolveFont } from '../design/fonts';
import { TEXT_STYLES, applyTextStyle } from '../design/styles';
import { scriptSummary, suggestColors } from '../design/render';
import type { Align, DirSetting, TextEffects, TextLayer } from '../design/types';

const Seg: React.FC<{ value: string; options: [string, string][]; onChange: (v: string) => void }> = ({ value, options, onChange }) => (
  <div className="grid gap-1" style={{ gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))` }}>
    {options.map(([id, label]) => (
      <button key={id} onClick={() => onChange(id)} className={cx('py-1.5 rounded-[8px] text-[11px] font-semibold border', value === id ? 'bg-accent/10 border-accent/40 text-accent' : 'bg-raised border-line text-dim')}>{label}</button>
    ))}
  </div>
);

const Toggle: React.FC<{ on: boolean; label: string; onChange: (v: boolean) => void; title?: string }> = ({ on, label, onChange, title }) => (
  <button title={title} onClick={() => onChange(!on)} className={cx('px-2.5 py-1.5 rounded-[8px] text-[11px] font-semibold border', on ? 'bg-accent/10 border-accent/40 text-accent' : 'bg-raised border-line text-dim')}>{label}</button>
);

const Color: React.FC<{ label: string; value: string; onChange: (v: string) => void }> = ({ label, value, onChange }) => (
  <label className="flex items-center gap-2 text-[11px] text-dim">
    <input type="color" value={/^#[0-9a-f]{6}$/i.test(value) ? value : '#ffffff'} onChange={e => onChange(e.target.value)} className="w-8 h-7 rounded-[6px] bg-transparent border border-line p-0 cursor-pointer" aria-label={label} />
    {label}
  </label>
);

const Group: React.FC<{ title: string; open?: boolean; children: React.ReactNode }> = ({ title, open, children }) => (
  <details open={open} className="rounded-[14px] bg-inset border border-line/70 p-3">
    <summary className="cursor-pointer text-xs font-semibold text-dim">{title}</summary>
    <div className="space-y-3 pt-3">{children}</div>
  </details>
);

const pct = (v: number) => `${Math.round(v * 100)}%`;

interface Props {
  layer: TextLayer;
  bg: CanvasImageSource | null;
  docW: number;
  docH: number;
  onPatch: (patch: Partial<TextLayer>) => void;
  onFx: (patch: Partial<TextEffects>) => void;
  onReplace: (layer: TextLayer) => void;
}

/** Every editable property of one text layer. */
export const TextInspector: React.FC<Props> = ({ layer, bg, docW, docH, onPatch, onFx, onReplace }) => {
  const fx = layer.fx;
  const fonts = allFonts();
  const groups = [...new Set(fonts.map(f => f.group))];
  const resolved = resolveFont(layer);
  const scripts = scriptSummary(layer.text);
  const px = Math.round((layer.size / 100) * docH);
  const place = (ax: 'l' | 'c' | 'r', ay: 't' | 'm' | 'b') => {
    const w = layer.w;
    const x = ax === 'l' ? 0.04 : ax === 'r' ? 0.96 - w : 0.5 - w / 2;
    const y = ay === 't' ? 0.05 : ay === 'm' ? 0.42 : 0.82;
    onPatch({ x, y, align: ax === 'l' ? 'left' : ax === 'r' ? 'right' : 'center' });
  };

  return (
    <div className="space-y-3">
      <Field label="Text" hint="Wrap words in *stars* to highlight them with the accent colour. Press Enter for a new line.">
        <textarea dir="auto" value={layer.text} onChange={e => onPatch({ text: e.target.value })} rows={3} className={cx(inputCls, 'resize-y leading-relaxed text-base')} placeholder="Type in any language…" />
        {scripts.length > 0 && <div className="text-[10px] text-faint">Detected: {scripts.join(', ')} · font used: {resolved.family || 'system'}</div>}
      </Field>

      <Field label="Font">
        <select value={layer.fontId} onChange={e => onPatch({ fontId: e.target.value, ...(e.target.value !== 'auto' && e.target.value !== 'custom' ? { lineHeight: null } : {}) })} className={inputCls}>
          <option value="auto">Auto — matches the language</option>
          {groups.map(g => (
            <optgroup key={g} label={g}>
              {fonts.filter(f => f.group === g).map(f => <option key={f.id} value={f.id}>{f.label}</option>)}
            </optgroup>
          ))}
          <option value="custom">Any installed font (type its name)…</option>
        </select>
        {layer.fontId === 'custom' && <input value={layer.customFont} onChange={e => onPatch({ customFont: e.target.value })} placeholder="e.g. Jameel Noori Nastaleeq" className={cx(inputCls, 'mt-1.5')} />}
        <div className="flex gap-1.5 flex-wrap pt-1.5">
          <Toggle on={layer.bold} label="Bold" onChange={v => onPatch({ bold: v })} title="Only affects fonts that have a bold face (system and your own fonts)" />
          <Toggle on={layer.italic} label="Italic" onChange={v => onPatch({ italic: v })} />
          <Toggle on={layer.uppercase} label="ABC" onChange={v => onPatch({ uppercase: v })} title="Capital letters (Latin scripts)" />
          <Seg value={layer.dir} options={[['auto', 'Auto'], ['ltr', 'LTR →'], ['rtl', '← RTL']]} onChange={v => onPatch({ dir: v as DirSetting })} />
        </div>
      </Field>

      <Field label="Quick looks">
        <div className="grid grid-cols-4 gap-1">
          {TEXT_STYLES.map(s => (
            <button key={s.id} onClick={() => onReplace(applyTextStyle(layer, s))} className="py-1.5 px-1 rounded-[8px] text-[10px] font-semibold border bg-raised border-line text-dim hover:text-accent hover:border-accent/40">{s.label}</button>
          ))}
        </div>
      </Field>

      <Field label="Size" right={<span className="text-[11px] font-mono text-dim">{px}px at {docW}×{docH}</span>}>
        <Slider value={layer.size} min={1.5} max={45} step={0.5} onChange={v => onPatch({ size: v })} format={v => `${v}%`} />
      </Field>

      <Field label="Position" right={<span className="text-[10px] text-faint">or drag it on the preview</span>}>
        <div className="grid grid-cols-3 gap-1 w-[132px]">
          {(['t', 'm', 'b'] as const).flatMap(ay => (['l', 'c', 'r'] as const).map(ax => (
            <button key={ax + ay} onClick={() => place(ax, ay)} aria-label={`Place ${ay === 't' ? 'top' : ay === 'm' ? 'middle' : 'bottom'} ${ax === 'l' ? 'left' : ax === 'c' ? 'centre' : 'right'}`} className="h-6 rounded-[6px] bg-raised border border-line hover:border-accent/50 text-[10px] text-faint">•</button>
          )))}
        </div>
        <div className="pt-1.5 space-y-1">
          <div className="text-[10px] text-faint">Left</div><Slider value={layer.x} min={-0.2} max={1} step={0.005} onChange={v => onPatch({ x: v })} format={pct} />
          <div className="text-[10px] text-faint">Top</div><Slider value={layer.y} min={-0.1} max={1} step={0.005} onChange={v => onPatch({ y: v })} format={pct} />
          <div className="text-[10px] text-faint">Box width</div><Slider value={layer.w} min={0.08} max={1} step={0.005} onChange={v => onPatch({ w: v })} format={pct} />
        </div>
      </Field>

      <Field label="Alignment">
        <Seg value={layer.align} options={[['left', 'Left'], ['center', 'Centre'], ['right', 'Right']]} onChange={v => onPatch({ align: v as Align })} />
      </Field>

      <Group title="Spacing, rotation, opacity">
        <Field label="Line height" right={<label className="flex items-center gap-1.5 text-[11px] text-dim"><input type="checkbox" checked={layer.lineHeight === null} onChange={e => onPatch({ lineHeight: e.target.checked ? null : Math.round(resolved.lineHeight * 100) / 100 })} className="accent-accent" />Auto</label>}>
          <Slider value={layer.lineHeight ?? resolved.lineHeight} min={0.8} max={2.6} step={0.05} onChange={v => onPatch({ lineHeight: v })} format={v => v.toFixed(2)} />
        </Field>
        <Field label="Letter spacing" hint="Not applied to Arabic / Urdu, whose letters must stay joined."><Slider value={layer.letterSpacing} min={-5} max={30} step={0.5} onChange={v => onPatch({ letterSpacing: v })} format={v => `${v}%`} /></Field>
        <Field label="Rotation"><Slider value={layer.rotation} min={-45} max={45} step={0.5} onChange={v => onPatch({ rotation: v })} format={v => `${v}°`} /></Field>
        <Field label="Opacity"><Slider value={layer.opacity} min={0.1} max={1} step={0.05} onChange={v => onPatch({ opacity: v })} format={pct} /></Field>
      </Group>

      <Group title="Colour and fill" open>
        <Seg value={fx.fill} options={[['solid', 'Solid'], ['gradient', 'Gradient']]} onChange={v => onFx({ fill: v as TextEffects['fill'] })} />
        <div className="flex flex-wrap gap-x-4 gap-y-2">
          <Color label={fx.fill === 'gradient' ? 'From' : 'Text'} value={fx.color} onChange={v => onFx({ color: v })} />
          {fx.fill === 'gradient' && <Color label="To" value={fx.color2} onChange={v => onFx({ color2: v })} />}
          <Color label="*Highlight*" value={fx.accent} onChange={v => onFx({ accent: v })} />
        </div>
        {fx.fill === 'gradient' && <Field label="Gradient angle"><Slider value={fx.angle} min={0} max={360} step={5} onChange={v => onFx({ angle: v })} format={v => `${v}°`} /></Field>}
        <Button size="sm" onClick={() => { const s = suggestColors(bg, layer, docW, docH); onFx({ color: s.color, strokeColor: s.strokeColor, stroke: fx.stroke || 4 }); }}>Auto-contrast for this background</Button>
      </Group>

      <Group title="Outline">
        <Field label="Width"><Slider value={fx.stroke} min={0} max={20} step={0.5} onChange={v => onFx({ stroke: v })} format={v => `${v}%`} /></Field>
        <Color label="Outline colour" value={fx.strokeColor} onChange={v => onFx({ strokeColor: v })} />
      </Group>

      <Group title="Shadow and glow">
        <Field label="Shadow strength"><Slider value={fx.shadow} min={0} max={1} step={0.05} onChange={v => onFx({ shadow: v })} format={pct} /></Field>
        {fx.shadow > 0 && (
          <>
            <Field label="Shadow blur"><Slider value={fx.shadowBlur} min={0} max={40} step={1} onChange={v => onFx({ shadowBlur: v })} format={v => `${v}%`} /></Field>
            <Field label="Shadow offset X"><Slider value={fx.shadowX} min={-20} max={20} step={0.5} onChange={v => onFx({ shadowX: v })} format={v => `${v}%`} /></Field>
            <Field label="Shadow offset Y"><Slider value={fx.shadowY} min={-20} max={20} step={0.5} onChange={v => onFx({ shadowY: v })} format={v => `${v}%`} /></Field>
            <Color label="Shadow colour" value={fx.shadowColor} onChange={v => onFx({ shadowColor: v })} />
          </>
        )}
        <Field label="Glow size"><Slider value={fx.glow} min={0} max={120} step={1} onChange={v => onFx({ glow: v })} format={v => `${v}%`} /></Field>
        {fx.glow > 0 && <Color label="Glow colour" value={fx.glowColor} onChange={v => onFx({ glowColor: v })} />}
      </Group>

      <Group title="Background plate">
        <Field label="Opacity" hint="0 = no plate."><Slider value={fx.plate} min={0} max={1} step={0.05} onChange={v => onFx({ plate: v })} format={pct} /></Field>
        {fx.plate > 0 && (
          <>
            <Color label="Plate colour" value={fx.plateColor} onChange={v => onFx({ plateColor: v })} />
            <Field label="Padding"><Slider value={fx.platePad} min={0} max={80} step={1} onChange={v => onFx({ platePad: v })} format={v => `${v}%`} /></Field>
            <Field label="Corner radius"><Slider value={fx.plateRadius} min={0} max={80} step={1} onChange={v => onFx({ plateRadius: v })} format={v => `${v}%`} /></Field>
          </>
        )}
      </Group>
    </div>
  );
};

