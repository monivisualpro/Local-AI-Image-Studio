/**
 * Per-pixel colour adjustments for non-destructive adjustment layers: Channel Mixer, Selective Color, Hue/Saturation with six
 * colour ranges, Black & White with per-colour weights.
 * Re-implemented in TypeScript following the algorithm structure of the upstream project (see NOTICES.md) (https://github.com/storytold/photocraft, MIT OR Apache-2.0); not copied from its Rust source.
 *
 * Re-implemented in TypeScript after the adjustment set of the upstream project's `crates/compose/src/adjust` (https://github.com/storytold/photocraft,
 * Copyright (c) 2026 ArtCraft Team and the upstream project contributors, MIT OR Apache-2.0; see NOTICES.md). Same models and parameter
 * ranges (selective-color ink weights, black-and-white primary/secondary weighting, trapezoid hue ranges); 8-bit RGB 0..255 in and out,
 * no 16/32-bit or colour-managed variants. Percent parameters are percent (−100..100), as in the dialogs.
 */
const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);

/* ------------------------------------------------------------ Channel Mixer */
/** Rows are the output R, G, B (a single row when monochrome): [fromR, fromG, fromB, constant] in percent. */
export interface ChannelMixer { monochrome: boolean; matrix: [number, number, number, number][] }
export const NEUTRAL_MIXER = (): ChannelMixer => ({ monochrome: false, matrix: [[100, 0, 0, 0], [0, 100, 0, 0], [0, 0, 100, 0]] });
export const isNeutralMixer = (m: ChannelMixer | null | undefined) => !m || (!m.monochrome && m.matrix.every((r, i) => r.every((v, j) => v === (j === i ? 100 : 0))));
export function channelMix(r: number, g: number, b: number, m: ChannelMixer): [number, number, number] {
  const row = (k: number) => { const q = m.matrix[Math.min(k, m.matrix.length - 1)]; return clamp(q[0] / 100 * r + q[1] / 100 * g + q[2] / 100 * b + q[3] / 100 * 255, 0, 255); };
  if (m.monochrome) { const v = row(0); return [v, v, v]; }
  return [row(0), row(1), row(2)];
}

/* ----------------------------------------------------------- Selective Color */
export const SELECTIVE_RANGES = ['reds', 'yellows', 'greens', 'cyans', 'blues', 'magentas', 'whites', 'neutrals', 'blacks'] as const;
/** Per range [cyan, magenta, yellow, black] in percent. */
export interface SelectiveColor { relative: boolean; adj: [number, number, number, number][] }
export const NEUTRAL_SELECTIVE = (): SelectiveColor => ({ relative: true, adj: SELECTIVE_RANGES.map(() => [0, 0, 0, 0] as [number, number, number, number]) });
export const isNeutralSelective = (s: SelectiveColor | null | undefined) => !s || s.adj.every(r => r.every(v => v === 0));
/** How much of each of the nine ranges a colour (0..1 channels) belongs to. */
export function selectiveWeights(c: [number, number, number]): number[] {
  const max = Math.max(c[0], c[1], c[2]), min = Math.min(c[0], c[1], c[2]), mid = c[0] + c[1] + c[2] - max - min;
  const top = (i: number) => (c[i] >= max ? max - mid : 0), bottom = (i: number) => (c[i] <= min ? mid - min : 0);
  return [top(0), bottom(2), top(1), bottom(0), top(2), bottom(1), Math.max(0, (min - 0.5) * 2), clamp(1 - Math.abs(max - 0.5) - Math.abs(min - 0.5), 0, 1), Math.max(0, (0.5 - max) * 2)];
}
export function selectiveColor(r: number, g: number, b: number, s: SelectiveColor): [number, number, number] {
  const c: [number, number, number] = [r / 255, g / 255, b / 255], w = selectiveWeights(c), delta = [0, 0, 0];
  for (let k = 0; k < 9; k++) {
    if (w[k] <= 0) continue; const a = s.adj[k]; if (!a) continue;
    for (let i = 0; i < 3; i++) {
      const ink = 1 - c[i], d = a[i] / 100 + a[3] / 100;
      delta[i] += (s.relative ? d * ink : d > 0 ? d * Math.min(1, 2 * (1 - ink)) : d * Math.min(1, 2 * ink)) * w[k];
    }
  }
  return [clamp(c[0] - delta[0], 0, 1) * 255, clamp(c[1] - delta[1], 0, 1) * 255, clamp(c[2] - delta[2], 0, 1) * 255];
}

/* ---------------------------------------------------------- Black & White */
/** Weights for reds, yellows, greens, cyans, blues, magentas in percent (a standard starting point). */
export const DEFAULT_BW_WEIGHTS = (): number[] => [40, 60, 40, 60, 20, 80];
export function blackWhiteGray(r: number, g: number, b: number, weights: number[]): number {
  const max = Math.max(r, g, b), min = Math.min(r, g, b), mid = r + g + b - max - min;
  const primary = r >= g && r >= b ? 0 : g >= b ? 2 : 4, secondary = b <= r && b <= g ? 1 : r <= g ? 3 : 5;
  return clamp(min + (mid - min) * (weights[secondary] ?? 0) / 100 + (max - mid) * (weights[primary] ?? 0) / 100, 0, 255);
}

/* -------------------------------------------------- Hue/Saturation ranges */
/** A colour range: its edit and a trapezoid on the hue circle [fadeInStart, fullStart, fullEnd, fadeOutEnd] in degrees. */
export interface HueRange { hue: number; saturation: number; lightness: number; bounds: [number, number, number, number] }
export const defaultHueRanges = (): HueRange[] => Array.from({ length: 6 }, (_, i) => ({ hue: 0, saturation: 0, lightness: 0, bounds: [60 * i - 45, 60 * i - 15, 60 * i + 15, 60 * i + 45] as [number, number, number, number] }));
export const RANGE_NAMES = ['Reds', 'Yellows', 'Greens', 'Cyans', 'Blues', 'Magentas'] as const;
export interface HslAdjust { lightness: number; colorize: boolean; colorizeHue: number; colorizeSaturation: number; ranges: HueRange[] }
export const NEUTRAL_HSL = (): HslAdjust => ({ lightness: 0, colorize: false, colorizeHue: 0, colorizeSaturation: 25, ranges: defaultHueRanges() });
export const isNeutralHsl = (h: HslAdjust | null | undefined) => !h || (h.lightness === 0 && !h.colorize && h.ranges.every(r => r.hue === 0 && r.saturation === 0 && r.lightness === 0));
/** Weight of a range at hue `deg` (0 outside, ramps up over the first and down over the last pair of bounds, 1 between). */
export function rangeWeight(r: HueRange, deg: number): number {
  const a = r.bounds[0], rel = (x: number) => (((x - a) % 360) + 360) % 360, b = rel(r.bounds[1]), c = Math.max(rel(r.bounds[2]), b), d = Math.max(rel(r.bounds[3]), c), h = rel(deg);
  if (h <= b) return b <= 0 ? 1 : h / b;
  if (h <= c) return 1;
  if (h <= d) return d <= c ? 1 : (d - h) / (d - c);
  return 0;
}
/** Hue shift (degrees), saturation change (−1..1) and lightness change (−1..1) the ranges apply at hue `deg`. */
export function rangeEdit(ranges: HueRange[], deg: number): [number, number, number] {
  let dh = 0, ds = 0, dl = 0; for (const r of ranges) { if (!r.hue && !r.saturation && !r.lightness) continue; const w = rangeWeight(r, deg); dh += w * r.hue; ds += w * r.saturation / 100; dl += w * r.lightness / 100; } return [dh, ds, dl];
}
