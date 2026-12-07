import React from 'react';
import { Field, Slider, inputCls, cx } from './ui';
import type { CatalogModel } from '../types/studio';
import { type Quality, REFINE_UPSCALERS, SCHEDULERS, activePreset, applyPreset, refineWarning, refinedSize } from '../services/quality';

interface Props {
  model: CatalogModel | undefined; width: number; height: number; mode: string;
  steps: number; cfg: number; sampler: string; quality: Quality;
  onPreset: (v: { steps: number; cfg: number; sampler: string; quality: Quality }) => void;
  onQuality: (q: Quality) => void;
}

/** Realism controls: model presets, refine pass (hires fix), VAE decode mode, scheduler. Every control maps to a real engine setting. */
export const QualityControls: React.FC<Props> = ({ model, width, height, mode, steps, cfg, sampler, quality, onPreset, onQuality }) => {
  const presets = model?.presets || [];
  const active = activePreset(presets, steps, cfg, sampler, quality);
  const h = quality.hires, txt = mode === 'txt2img';
  const out = refinedSize(width, height, h), warn = refineWarning(width, height, h);
  const setH = (p: Partial<typeof h>) => onQuality({ ...quality, hires: { ...h, ...p } });
  return (
    <div className="space-y-3" data-testid="quality-controls">
      {presets.length > 0 && (
        <Field label="Quality preset" hint={presets.find(p => p.id === active)?.note || 'Pick a preset, or set the numbers below yourself.'}>
          <div className="flex flex-wrap gap-1">
            {presets.map(p => (
              <button key={p.id} data-testid={`preset-${p.id}`} onClick={() => onPreset(applyPreset(p, quality))}
                className={cx('px-2 py-1 rounded-[8px] text-[11px] font-semibold border', active === p.id ? 'bg-accent/10 border-accent/40 text-accent' : 'bg-raised border-line text-dim hover:text-white')}>{p.label}</button>
            ))}
          </div>
        </Field>
      )}
      <Field label="Realistic detail (refine pass)" hint={txt ? 'Draws the picture, enlarges it, then redraws it lightly so skin, fabric and light get finer detail. Slower and needs more memory.' : 'Only available for text to image.'}
        right={<label className="flex items-center gap-1.5 text-[11px] text-dim"><input type="checkbox" data-testid="refine-toggle" disabled={!txt} checked={h.enabled && txt} onChange={e => setH({ enabled: e.target.checked })} className="accent-accent" />On</label>}>
        {h.enabled && txt && (
          <div className="space-y-2">
            <Field label={`Enlarge ×${h.scale.toFixed(2)}  →  ${out.width}×${out.height}px`}><Slider value={h.scale} min={1.25} max={3} step={0.05} onChange={v => setH({ scale: v })} format={v => `${v.toFixed(2)}×`} /></Field>
            <Field label="Redraw strength (denoise)" hint="Low keeps the picture and lettering; high changes more. 0.25 to 0.4 is a good range."><Slider value={h.denoise} min={0.1} max={0.8} step={0.05} onChange={v => setH({ denoise: v })} format={v => v.toFixed(2)} /></Field>
            <Field label="Refine steps" hint="0 = let the engine choose."><Slider value={h.steps} min={0} max={50} step={1} onChange={v => setH({ steps: v })} /></Field>
            <Field label="Enlarge method"><select value={h.upscaler} onChange={e => setH({ upscaler: e.target.value })} className={inputCls}>{REFINE_UPSCALERS.map(s => <option key={s}>{s}</option>)}</select></Field>
            {warn && <div className="text-[11px] text-[#F5B85C]" role="status">{warn}</div>}
          </div>
        )}
      </Field>
      <Field label="VAE decode" hint="The VAE turns the finished drawing into pixels. Tiled saves memory on big pictures; Full avoids tile seams but needs the most memory.">
        <select data-testid="vae-mode" value={quality.vaeMode} onChange={e => onQuality({ ...quality, vaeMode: e.target.value as Quality['vaeMode'] })} className={inputCls}>
          <option value="auto">Automatic (follows Memory mode)</option><option value="tiled">Tiled (less memory)</option><option value="full">Full image (best, most memory)</option>
        </select>
      </Field>
      <Field label="Scheduler" hint="How the steps are spaced. 'default' uses the model's own.">
        <select data-testid="scheduler" value={quality.scheduler} onChange={e => onQuality({ ...quality, scheduler: e.target.value })} className={inputCls}>{SCHEDULERS.map(s => <option key={s} value={s}>{s === 'default' ? 'default (model)' : s}</option>)}</select>
      </Field>
    </div>
  );
};
