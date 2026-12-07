import React, { useState } from 'react';
import type { EditorController } from '../../editor/controller';
import type { Layer } from '../../editor/doc';
import { EFFECT_INFO, type EffectType, type LayerEffect, isEffectVisible, cloneEffect } from '../../editor/effects';
import { Button, cx, inputCls } from '../ui';
import { ColorPicker } from '../ColorPicker';

interface EffectEditorProps {
  effect: LayerEffect;
  onChange: (fx: LayerEffect) => void;
  onRemove: () => void;
}

const EffectEditor: React.FC<EffectEditorProps> = ({ effect, onChange, onRemove }) => {
  const info = EFFECT_INFO[effect.type];
  const [open, setOpen] = useState(true);

  const update = (patch: Partial<LayerEffect>) => {
    onChange({ ...effect, ...patch } as LayerEffect);
  };

  const renderControls = () => {
    switch (effect.type) {
      case 'dropShadow': return (
        <>
          <label className="flex items-center gap-2"><input type="checkbox" checked={effect.enabled} onChange={e => update({ enabled: e.target.checked })} className="accent-accent" /> Enabled</label>
          <label className="flex items-center gap-2 text-[11px]">Opacity <input type="range" min={0} max={1} step={0.01} value={effect.opacity} onChange={e => update({ opacity: Number(e.target.value) })} className="flex-1 accent-accent" /> {Math.round(effect.opacity * 100)}%</label>
          <label className="flex items-center gap-2 text-[11px]">Blend <select value={effect.blendMode} onChange={e => update({ blendMode: e.target.value as any })} className={inputCls}><option value="normal">Normal</option><option value="multiply">Multiply</option><option value="screen">Screen</option><option value="overlay">Overlay</option></select></label>
          <label className="flex items-center gap-2 text-[11px]">Angle <input type="number" value={effect.angle} min={0} max={360} onChange={e => update({ angle: Number(e.target.value) })} className={cx(inputCls, 'w-20')} />°</label>
          <label className="flex items-center gap-2 text-[11px]">Distance <input type="number" value={effect.distance} min={0} max={1000} onChange={e => update({ distance: Number(e.target.value) })} className={cx(inputCls, 'w-20')} />px</label>
          <label className="flex items-center gap-2 text-[11px]">Spread <input type="number" value={effect.spread} min={0} max={100} onChange={e => update({ spread: Number(e.target.value) })} className={cx(inputCls, 'w-20')} />%</label>
          <label className="flex items-center gap-2 text-[11px]">Size <input type="number" value={effect.size} min={0} max={250} onChange={e => update({ size: Number(e.target.value) })} className={cx(inputCls, 'w-20')} />px</label>
          <label className="flex items-center gap-2 text-[11px]">Color <ColorPicker color={effect.color} onChange={c => update({ color: c })} /></label>
          <label className="flex items-center gap-2"><input type="checkbox" checked={effect.layerKnocksOutDropShadow} onChange={e => update({ layerKnocksOutDropShadow: e.target.checked })} className="accent-accent" /> Layer Knocks Out Drop Shadow</label>
        </>
      );
      case 'innerShadow': return (
        <>
          <label className="flex items-center gap-2"><input type="checkbox" checked={effect.enabled} onChange={e => update({ enabled: e.target.checked })} className="accent-accent" /> Enabled</label>
          <label className="flex items-center gap-2 text-[11px]">Opacity <input type="range" min={0} max={1} step={0.01} value={effect.opacity} onChange={e => update({ opacity: Number(e.target.value) })} className="flex-1 accent-accent" /> {Math.round(effect.opacity * 100)}%</label>
          <label className="flex items-center gap-2 text-[11px]">Blend <select value={effect.blendMode} onChange={e => update({ blendMode: e.target.value as any })} className={inputCls}><option value="normal">Normal</option><option value="multiply">Multiply</option><option value="screen">Screen</option></select></label>
          <label className="flex items-center gap-2 text-[11px]">Angle <input type="number" value={effect.angle} min={0} max={360} onChange={e => update({ angle: Number(e.target.value) })} className={cx(inputCls, 'w-20')} />°</label>
          <label className="flex items-center gap-2 text-[11px]">Distance <input type="number" value={effect.distance} min={0} max={1000} onChange={e => update({ distance: Number(e.target.value) })} className={cx(inputCls, 'w-20')} />px</label>
          <label className="flex items-center gap-2 text-[11px]">Choke <input type="number" value={effect.choke} min={0} max={100} onChange={e => update({ choke: Number(e.target.value) })} className={cx(inputCls, 'w-20')} />%</label>
          <label className="flex items-center gap-2 text-[11px]">Size <input type="number" value={effect.size} min={0} max={250} onChange={e => update({ size: Number(e.target.value) })} className={cx(inputCls, 'w-20')} />px</label>
          <label className="flex items-center gap-2 text-[11px]">Color <ColorPicker color={effect.color} onChange={c => update({ color: c })} /></label>
        </>
      );
      case 'outerGlow': return (
        <>
          <label className="flex items-center gap-2"><input type="checkbox" checked={effect.enabled} onChange={e => update({ enabled: e.target.checked })} className="accent-accent" /> Enabled</label>
          <label className="flex items-center gap-2 text-[11px]">Opacity <input type="range" min={0} max={1} step={0.01} value={effect.opacity} onChange={e => update({ opacity: Number(e.target.value) })} className="flex-1 accent-accent" /> {Math.round(effect.opacity * 100)}%</label>
          <label className="flex items-center gap-2 text-[11px]">Blend <select value={effect.blendMode} onChange={e => update({ blendMode: e.target.value as any })} className={inputCls}><option value="screen">Screen</option><option value="normal">Normal</option><option value="multiply">Multiply</option><option value="overlay">Overlay</option></select></label>
          <label className="flex items-center gap-2 text-[11px]">Spread <input type="number" value={effect.spread} min={0} max={100} onChange={e => update({ spread: Number(e.target.value) })} className={cx(inputCls, 'w-20')} />%</label>
          <label className="flex items-center gap-2 text-[11px]">Size <input type="number" value={effect.size} min={0} max={250} onChange={e => update({ size: Number(e.target.value) })} className={cx(inputCls, 'w-20')} />px</label>
          <label className="flex items-center gap-2 text-[11px]">Color <ColorPicker color={effect.color} onChange={c => update({ color: c })} /></label>
          <label className="flex items-center gap-2 text-[11px]">Technique <select value={effect.technique} onChange={e => update({ technique: e.target.value as any })} className={inputCls}><option value="softer">Softer</option><option value="precise">Precise</option></select></label>
        </>
      );
      case 'stroke': return (
        <>
          <label className="flex items-center gap-2"><input type="checkbox" checked={effect.enabled} onChange={e => update({ enabled: e.target.checked })} className="accent-accent" /> Enabled</label>
          <label className="flex items-center gap-2 text-[11px]">Opacity <input type="range" min={0} max={1} step={0.01} value={effect.opacity} onChange={e => update({ opacity: Number(e.target.value) })} className="flex-1 accent-accent" /> {Math.round(effect.opacity * 100)}%</label>
          <label className="flex items-center gap-2 text-[11px]">Size <input type="number" value={effect.size} min={1} max={250} onChange={e => update({ size: Number(e.target.value) })} className={cx(inputCls, 'w-20')} />px</label>
          <label className="flex items-center gap-2 text-[11px]">Position <select value={effect.position} onChange={e => update({ position: e.target.value as any })} className={inputCls}><option value="outside">Outside</option><option value="inside">Inside</option><option value="center">Center</option></select></label>
          <label className="flex items-center gap-2 text-[11px]">Fill Type <select value={effect.fillType} onChange={e => update({ fillType: e.target.value as any })} className={inputCls}><option value="color">Color</option><option value="gradient">Gradient</option><option value="pattern">Pattern</option></select></label>
          <label className="flex items-center gap-2 text-[11px]">Color <ColorPicker color={effect.color} onChange={c => update({ color: c })} /></label>
        </>
      );
      case 'colorOverlay': return (
        <>
          <label className="flex items-center gap-2"><input type="checkbox" checked={effect.enabled} onChange={e => update({ enabled: e.target.checked })} className="accent-accent" /> Enabled</label>
          <label className="flex items-center gap-2 text-[11px]">Opacity <input type="range" min={0} max={1} step={0.01} value={effect.opacity} onChange={e => update({ opacity: Number(e.target.value) })} className="flex-1 accent-accent" /> {Math.round(effect.opacity * 100)}%</label>
          <label className="flex items-center gap-2 text-[11px]">Blend <select value={effect.blendMode} onChange={e => update({ blendMode: e.target.value as any })} className={inputCls}><option value="normal">Normal</option><option value="multiply">Multiply</option><option value="screen">Screen</option><option value="overlay">Overlay</option></select></label>
          <label className="flex items-center gap-2 text-[11px]">Color <ColorPicker color={effect.color} onChange={c => update({ color: c })} /></label>
        </>
      );
      case 'bevelEmboss': return (
        <>
          <label className="flex items-center gap-2"><input type="checkbox" checked={effect.enabled} onChange={e => update({ enabled: e.target.checked })} className="accent-accent" /> Enabled</label>
          <label className="flex items-center gap-2 text-[11px]">Style <select value={effect.style} onChange={e => update({ style: e.target.value as any })} className={inputCls}><option value="outer">Outer Bevel</option><option value="inner">Inner Bevel</option><option value="emboss">Emboss</option><option value="pillow">Pillow Emboss</option><option value="stroke">Stroke Emboss</option></select></label>
          <label className="flex items-center gap-2 text-[11px]">Technique <select value={effect.technique} onChange={e => update({ technique: e.target.value as any })} className={inputCls}><option value="smooth">Smooth</option><option value="chiselHard">Chisel Hard</option><option value="chiselSoft">Chisel Soft</option></select></label>
          <label className="flex items-center gap-2 text-[11px]">Depth <input type="number" value={effect.depth} min={0} max={1000} onChange={e => update({ depth: Number(e.target.value) })} className={cx(inputCls, 'w-20')} />%</label>
          <label className="flex items-center gap-2 text-[11px]">Direction <select value={effect.direction} onChange={e => update({ direction: e.target.value as any })} className={inputCls}><option value="up">Up</option><option value="down">Down</option></select></label>
          <label className="flex items-center gap-2 text-[11px]">Size <input type="number" value={effect.size} min={0} max={250} onChange={e => update({ size: Number(e.target.value) })} className={cx(inputCls, 'w-20')} />px</label>
          <label className="flex items-center gap-2 text-[11px]">Soften <input type="number" value={effect.soften} min={0} max={16} onChange={e => update({ soften: Number(e.target.value) })} className={cx(inputCls, 'w-20')} />px</label>
          <label className="flex items-center gap-2 text-[11px]">Angle <input type="number" value={effect.angle} min={0} max={360} onChange={e => update({ angle: Number(e.target.value) })} className={cx(inputCls, 'w-20')} />°</label>
          <label className="flex items-center gap-2 text-[11px]">Altitude <input type="number" value={effect.altitude} min={0} max={90} onChange={e => update({ altitude: Number(e.target.value) })} className={cx(inputCls, 'w-20')} />°</label>
          <label className="flex items-center gap-2 text-[11px]">Highlight <select value={effect.highlightMode} onChange={e => update({ highlightMode: e.target.value as any })} className={inputCls}><option value="screen">Screen</option><option value="normal">Normal</option></select> <ColorPicker color={effect.highlightColor} onChange={c => update({ highlightColor: c })} /> {Math.round(effect.highlightOpacity * 100)}%</label>
          <label className="flex items-center gap-2 text-[11px]">Shadow <select value={effect.shadowMode} onChange={e => update({ shadowMode: e.target.value as any })} className={inputCls}><option value="multiply">Multiply</option><option value="normal">Normal</option></select> <ColorPicker color={effect.shadowColor} onChange={c => update({ shadowColor: c })} /> {Math.round(effect.shadowOpacity * 100)}%</label>
        </>
      );
      default: return (
        <>
          <label className="flex items-center gap-2"><input type="checkbox" checked={effect.enabled} onChange={e => update({ enabled: e.target.checked })} className="accent-accent" /> Enabled</label>
          <label className="flex items-center gap-2 text-[11px]">Opacity <input type="range" min={0} max={1} step={0.01} value={effect.opacity} onChange={e => update({ opacity: Number(e.target.value) })} className="flex-1 accent-accent" /> {Math.round(effect.opacity * 100)}%</label>
          <label className="flex items-center gap-2 text-[11px]">Blend <select value={effect.blendMode} onChange={e => update({ blendMode: e.target.value as any })} className={inputCls}><option value="normal">Normal</option><option value="multiply">Multiply</option><option value="screen">Screen</option></select></label>
        </>
      );
    }
  };

  return (
    <details open={open} onToggle={(e: React.FormEvent<HTMLDetailsElement>) => setOpen((e.target as HTMLDetailsElement).open)} className="bg-inset border border-line/70 rounded-[8px] p-2">
      <summary className="flex items-center gap-2 cursor-pointer text-xs font-semibold text-ink">
        <span>{info.icon}</span>
        <span>{info.label}</span>
        <span className="flex-1" />
        <button onClick={onRemove} className="text-[#FF5C70] hover:bg-[#FF5C70]/10 p-1 rounded" title="Remove effect">×</button>
      </summary>
      <div className="space-y-2 pt-2">
        {renderControls()}
      </div>
    </details>
  );
};

export const LayerEffectsPanel: React.FC<{ ctl: EditorController }> = ({ ctl }) => {
  const L: Layer | null = ctl.doc.active;
  if (!L) return <div className="p-4 text-xs text-faint">Select a layer to edit effects.</div>;

  const live = (fn: () => void, label?: string) => ctl.change(fn, label);

  const addEffect = (type: EffectType) => {
    const info = EFFECT_INFO[type];
    live(() => {
      L.effects.push(info.default());
    }, `Add ${info.label}`);
  };

  const removeEffect = (index: number) => {
    live(() => {
      L.effects.splice(index, 1);
    }, 'Remove effect');
  };

  const updateEffect = (index: number, patch: Partial<LayerEffect>) => {
    live(() => {
      L.effects[index] = { ...L.effects[index], ...patch } as LayerEffect;
    }, 'Edit effect');
  };

  const copyEffects = () => {
    localStorage.setItem('las-layer-effects', JSON.stringify(L.effects.map(cloneEffect)));
  };

  const pasteEffects = () => {
    const data = localStorage.getItem('las-layer-effects');
    if (data) {
      try {
        const effects = JSON.parse(data);
        live(() => {
          L.effects = effects.map(cloneEffect);
        }, 'Paste layer style');
      } catch { /* ignore */ }
    }
  };

  const hasEffects = L.effects.length > 0;

  return (
    <div className="p-2.5 space-y-2.5 overflow-auto" data-testid="layer-effects-panel">
      <div className="flex items-center gap-2">
        <span className="text-xs font-semibold text-ink">Layer Effects</span>
        {hasEffects && (
          <>
            <Button size="sm" onClick={copyEffects} className="px-2">Copy Style</Button>
            <Button size="sm" onClick={pasteEffects} className="px-2">Paste Style</Button>
            <Button size="sm" variant="danger" onClick={() => live(() => { L.effects = []; }, 'Clear effects')}>Clear</Button>
          </>
        )}
      </div>

      {L.effects.length === 0 ? (
        <div className="text-xs text-faint p-3">No effects. Click "Add Effect" to add one.</div>
      ) : (
        <div className="space-y-2">
          {L.effects.map((fx, i) => (
            <EffectEditor
              key={`${fx.type}-${i}`}
              effect={fx}
              onChange={patch => updateEffect(i, patch)}
              onRemove={() => removeEffect(i)}
            />
          ))}
        </div>
      )}

      <div className="flex flex-wrap gap-1.5 pt-2 border-t border-line/70">
        {(Object.keys(EFFECT_INFO) as EffectType[]).map(type => {
          const info = EFFECT_INFO[type];
          const has = L.effects.some(e => e.type === type);
          return (
            <Button
              key={type}
              size="sm"
              variant={has ? 'primary' : 'ghost'}
              onClick={() => addEffect(type)}
              disabled={has}
              title={info.label}
            >
              {info.icon} {info.label}
            </Button>
          );
        })}
      </div>
    </div>
  );
};