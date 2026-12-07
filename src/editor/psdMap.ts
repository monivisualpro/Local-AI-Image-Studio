/** Pure mapping tables between this editor and classic editors (no canvas needed, so they are unit-tested in Node). */
import type { Layer as PsdLayer, BlendMode as PsdBlend } from 'ag-psd';
import { NEUTRAL_ADJUST, type AdjustParams } from './adjust.ts';
import type { BlendMode } from './types.ts';

/** Our blend ids <-> the standard. Only the ones that exist on both sides are mapped. */
export const BLEND_TO_PSD: Record<BlendMode, PsdBlend> = {
  normal: 'normal', multiply: 'multiply', screen: 'screen', overlay: 'overlay', 'soft-light': 'soft light', 'hard-light': 'hard light',
  darken: 'darken', lighten: 'lighten', 'color-dodge': 'color dodge', 'color-burn': 'color burn', difference: 'difference', exclusion: 'exclusion',
  hue: 'hue', saturation: 'saturation', color: 'color', luminosity: 'luminosity',
} as Record<BlendMode, PsdBlend>;
export const PSD_TO_BLEND: Partial<Record<PsdBlend, BlendMode>> = Object.fromEntries(Object.entries(BLEND_TO_PSD).map(([k, v]) => [v, k as BlendMode]));
PSD_TO_BLEND['pass through'] = 'normal';

type Adj = NonNullable<PsdLayer['adjustment']>;
const near = (a: number, b: number) => Math.abs(a - b) < 1e-9;

/** The PSD adjustment that matches an adjustment layer exactly, or null when it has no one-to-one equivalent. */
export function adjustToPsd(A: AdjustParams): Adj | null {
  const N = NEUTRAL_ADJUST;
  const diff = (k: keyof AdjustParams) => JSON.stringify(A[k] ?? null) !== JSON.stringify(N[k] ?? null);
  const set = (['brightness', 'contrast', 'exposure', 'hue', 'saturation', 'vibrance', 'temperature', 'tint', 'blackWhite', 'invert', 'levels', 'curves', 'colorBalance', 'photoFilter', 'threshold', 'posterize', 'channelMixer', 'selectiveColor', 'hsl', 'bwWeights'] as (keyof AdjustParams)[]).filter(diff);
  const only = (...ks: (keyof AdjustParams)[]) => set.length > 0 && set.every(k => ks.includes(k));
  if (only('invert')) return { type: 'invert' };
  if (only('posterize') && typeof A.posterize === 'number') return { type: 'posterize', levels: A.posterize };
  if (only('threshold') && typeof A.threshold === 'number') return { type: 'threshold', level: A.threshold };
  if (only('brightness', 'contrast')) return { type: 'brightness/contrast', brightness: Math.round(A.brightness * 1.5), contrast: A.contrast, useLegacy: false };
  if (only('hue', 'saturation')) return { type: 'hue/saturation', master: { hue: A.hue, saturation: A.saturation, lightness: 0 } };
  return null;
}
export function adjustFromPsd(a: Adj): Partial<AdjustParams> | null {
  switch (a.type) {
    case 'invert': return { invert: true };
    case 'posterize': return { posterize: a.levels ?? 4 };
    case 'threshold': return { threshold: a.level ?? 128 };
    case 'brightness/contrast': return { brightness: Math.max(-100, Math.min(100, Math.round((a.brightness ?? 0) / 1.5))), contrast: a.contrast ?? 0 };
    case 'hue/saturation': if (a.colorize || !a.master) return null; return { hue: a.master.hue, saturation: a.master.saturation };
    default: return null;
  }
}

