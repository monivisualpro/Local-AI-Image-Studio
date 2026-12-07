/** The adjustment layers that can be added from the Adjustments panel and the Image menu. */
import { NEUTRAL_BALANCE, PHOTO_FILTERS, type AdjustParams } from './adjust.ts';
import { DEFAULT_BW_WEIGHTS, NEUTRAL_HSL, NEUTRAL_MIXER, NEUTRAL_SELECTIVE } from './algo/adjustOps.ts';

export type AdjustKind = 'brightness' | 'levels' | 'curves' | 'exposure' | 'hue' | 'vibrance' | 'balance' | 'bw' | 'filter' | 'invert' | 'posterize' | 'threshold' | 'desaturate' | 'mixer' | 'selective' | 'gradmap';
export const ADJUST_KINDS: { id: AdjustKind; label: string; make: () => Partial<AdjustParams> }[] = [
  { id: 'brightness', label: 'Brightness / Contrast', make: () => ({ brightness: 10, contrast: 10 }) },
  { id: 'levels', label: 'Levels', make: () => ({ levels: { inLow: 0, inHigh: 255, gamma: 1 } }) },
  { id: 'curves', label: 'Curves', make: () => ({ curves: [{ x: 0, y: 0 }, { x: 0.5, y: 0.5 }, { x: 1, y: 1 }] }) },
  { id: 'exposure', label: 'Exposure', make: () => ({ exposure: 10 }) },
  { id: 'hue', label: 'Hue / Saturation', make: () => ({ hsl: NEUTRAL_HSL() }) },
  { id: 'gradmap', label: 'Gradient Map', make: () => ({ gradientMap: [{ t: 0, r: 20, g: 10, b: 60 }, { t: 0.5, r: 220, g: 60, b: 90 }, { t: 1, r: 255, g: 230, b: 150 }] }) },
  { id: 'mixer', label: 'Channel Mixer', make: () => ({ channelMixer: NEUTRAL_MIXER() }) },
  { id: 'selective', label: 'Selective Color', make: () => ({ selectiveColor: NEUTRAL_SELECTIVE() }) },
  { id: 'vibrance', label: 'Vibrance', make: () => ({ vibrance: 30 }) },
  { id: 'balance', label: 'Color Balance', make: () => ({ colorBalance: NEUTRAL_BALANCE() }) },
  { id: 'bw', label: 'Black & White', make: () => ({ blackWhite: true, bwWeights: DEFAULT_BW_WEIGHTS() }) },
  { id: 'filter', label: 'Photo Filter', make: () => ({ photoFilter: { color: PHOTO_FILTERS[0].color, density: 25, preserveLuminosity: true } }) },
  { id: 'invert', label: 'Invert', make: () => ({ invert: true }) },
  { id: 'posterize', label: 'Posterize', make: () => ({ posterize: 5 }) },
  { id: 'threshold', label: 'Threshold', make: () => ({ threshold: 128 }) },
  { id: 'desaturate', label: 'Desaturate', make: () => ({ saturation: -100 }) },
];

/** Groups as in the standard Adjustments panel: tone, colour, then special / creative looks. */
export const ADJUST_GROUPS: { id: 'tone' | 'color' | 'special'; label: string; kinds: AdjustKind[] }[] = [
  { id: 'tone', label: 'Tone', kinds: ['brightness', 'levels', 'curves', 'exposure'] },
  { id: 'color', label: 'Colour', kinds: ['vibrance', 'hue', 'balance', 'bw', 'filter', 'mixer', 'desaturate'] },
  { id: 'special', label: 'Special & creative', kinds: ['invert', 'posterize', 'threshold', 'gradmap', 'selective'] },
];
export const adjustKind = (id: AdjustKind) => ADJUST_KINDS.find(k => k.id === id)!;
