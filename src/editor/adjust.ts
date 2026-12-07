/**
 * Non-destructive colour adjustments: pure maths on RGBA buffers and 256-entry LUTs.
 * No DOM, so every function is unit-testable in Node. Used by adjustment layers and
 * by the destructive Image > Adjustments commands (which apply the same maths once).
 */

import { applyCube, getLut } from './tone.ts';
import { channelMix, isNeutralMixer, selectiveColor, isNeutralSelective, blackWhiteGray, isNeutralHsl, rangeEdit, type ChannelMixer, type SelectiveColor, type HslAdjust } from './algo/adjustOps.ts';

export interface LevelsAdj { inLow: number; inHigh: number; gamma: number }          // 0..255, 0..255, 0.1..5
export interface CurvePoint { x: number; y: number }                                 // 0..1, 0..1
export interface GradientStop { t: number; r: number; g: number; b: number }         // t 0..1, rgb 0..255

export interface ToneBalance { r: number; g: number; b: number }          // -100..100: cyan..red, magenta..green, yellow..blue
export interface ColorBalance { shadows: ToneBalance; midtones: ToneBalance; highlights: ToneBalance; preserveLuminosity: boolean }
export interface PhotoFilter { color: string; density: number; preserveLuminosity: boolean }   // density 0..100
export const NEUTRAL_BALANCE = (): ColorBalance => ({ shadows: { r: 0, g: 0, b: 0 }, midtones: { r: 0, g: 0, b: 0 }, highlights: { r: 0, g: 0, b: 0 }, preserveLuminosity: true });
export const PHOTO_FILTERS: { id: string; label: string; color: string }[] = [
  { id: 'warm85', label: 'Warming (85)', color: '#ec8a00' }, { id: 'cool80', label: 'Cooling (80)', color: '#006dff' }, { id: 'sepia', label: 'Sepia', color: '#ac7a33' },
  { id: 'red', label: 'Red', color: '#e20000' }, { id: 'orange', label: 'Orange', color: '#fa7500' }, { id: 'yellow', label: 'Yellow', color: '#f5e500' },
  { id: 'green', label: 'Green', color: '#00c300' }, { id: 'blue', label: 'Blue', color: '#0033e5' }, { id: 'violet', label: 'Violet', color: '#9100d6' },
];

export interface LookupRef { id: string; name: string; strength: number }   // strength 0..100

/** Everything an adjustment layer can do. Neutral values change nothing. */
export interface AdjustParams {
  brightness: number;          // -100..100 (0 = none)
  contrast: number;            // -100..100
  exposure: number;            // -100..100 (roughly stops*25)
  hue: number;                 // -180..180 degrees
  saturation: number;          // -100..100
  vibrance: number;            // -100..100 (boosts muted colours more)
  temperature: number;         // -100..100 (negative = cool, positive = warm)
  tint: number;                // -100..100 (negative = green, positive = magenta)
  blackWhite: boolean;
  invert: boolean;
  levels: LevelsAdj | null;
  curves: CurvePoint[] | null; // 2..16 points, ascending x, mapped over the composite
  threshold: number | null;    // 0..255, hard black/white cut
  posterize: number | null;    // 2..256 levels per channel
  gradientMap: GradientStop[] | null; // luminance -> colour ramp
  colorBalance?: ColorBalance | null;   // shadows / midtones / highlights colour shifts
  photoFilter?: PhotoFilter | null;     // warming / cooling / colour filter
  channelMixer?: ChannelMixer | null;   // per-channel mix (the upstream project's Channel Mixer)
  selectiveColor?: SelectiveColor | null; // CMYK shifts per colour range
  hsl?: HslAdjust | null;               // lightness, colorize and six hue ranges (global hue/saturation stay above)
  lookup?: LookupRef | null;            // Color Lookup: a .cube table kept in the lookup registry (tone.ts), applied last
  bwWeights?: number[] | null;          // black & white: weight per colour (reds, yellows, greens, cyans, blues, magentas), percent
}

export const NEUTRAL_ADJUST: AdjustParams = {
  brightness: 0, contrast: 0, exposure: 0, hue: 0, saturation: 0, vibrance: 0,
  temperature: 0, tint: 0, blackWhite: false, invert: false,
  levels: null, curves: null, threshold: null, posterize: null, gradientMap: null,
};

export const cloneAdjust = (p: AdjustParams): AdjustParams => ({
  ...p,
  levels: p.levels ? { ...p.levels } : null,
  curves: p.curves ? p.curves.map(c => ({ ...c })) : null,
  gradientMap: p.gradientMap ? p.gradientMap.map(s => ({ ...s })) : null,
  colorBalance: p.colorBalance ? { ...p.colorBalance, shadows: { ...p.colorBalance.shadows }, midtones: { ...p.colorBalance.midtones }, highlights: { ...p.colorBalance.highlights } } : null,
  photoFilter: p.photoFilter ? { ...p.photoFilter } : null,
  channelMixer: p.channelMixer ? { monochrome: p.channelMixer.monochrome, matrix: p.channelMixer.matrix.map(r => [...r] as [number, number, number, number]) } : null,
  selectiveColor: p.selectiveColor ? { relative: p.selectiveColor.relative, adj: p.selectiveColor.adj.map(r => [...r] as [number, number, number, number]) } : null,
  hsl: p.hsl ? { ...p.hsl, ranges: p.hsl.ranges.map(r => ({ ...r, bounds: [...r.bounds] as [number, number, number, number] })) } : null,
  bwWeights: p.bwWeights ? [...p.bwWeights] : null,
  lookup: p.lookup ? { ...p.lookup } : null,
});

export const isNeutralAdjust = (p: AdjustParams): boolean => {
  if (p.blackWhite || p.invert || !isNeutralMixer(p.channelMixer) || !isNeutralSelective(p.selectiveColor) || !isNeutralHsl(p.hsl) || p.levels || p.curves || p.threshold !== null || p.posterize !== null || p.gradientMap || p.colorBalance || (p.lookup && p.lookup.strength > 0) || (p.photoFilter && p.photoFilter.density > 0)) return false;
  return p.brightness === 0 && p.contrast === 0 && p.exposure === 0 && p.hue === 0 &&
    p.saturation === 0 && p.vibrance === 0 && p.temperature === 0 && p.tint === 0;
};

export const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);

/* ------------------------------------------------------------------ HSL */

/** RGB (0..255) -> HSL (h 0..360, s/l 0..1). */
export function rgbToHsl(r: number, g: number, b: number): [number, number, number] {
  const rn = r / 255, gn = g / 255, bn = b / 255;
  const max = Math.max(rn, gn, bn), min = Math.min(rn, gn, bn), d = max - min;
  const l = (max + min) / 2;
  let h = 0, s = 0;
  if (d > 1e-9) {
    s = d / (1 - Math.abs(2 * l - 1));
    if (max === rn) h = 60 * (((gn - bn) / d) % 6);
    else if (max === gn) h = 60 * ((bn - rn) / d + 2);
    else h = 60 * ((rn - gn) / d + 4);
  }
  return [(h + 360) % 360, s, l];
}

/** HSL (h 0..360, s/l 0..1) -> RGB 0..255. */
export function hslToRgb(h: number, s: number, l: number): [number, number, number] {
  h = ((h % 360) + 360) % 360; s = clamp(s, 0, 1); l = clamp(l, 0, 1);
  const c = (1 - Math.abs(2 * l - 1)) * s, x = c * (1 - Math.abs(((h / 60) % 2) - 1)), m = l - c / 2;
  let r = 0, g = 0, b = 0;
  if (h < 60) { r = c; g = x; } else if (h < 120) { r = x; g = c; }
  else if (h < 180) { g = c; b = x; } else if (h < 240) { g = x; b = c; }
  else if (h < 300) { r = x; b = c; } else { r = c; b = x; }
  return [Math.round((r + m) * 255), Math.round((g + m) * 255), Math.round((b + m) * 255)];
}

/* ------------------------------------------------------------------ LUTs */

/** Levels: below inLow -> 0, above inHigh -> 255, gamma shapes the middle. */
export function buildLevelsLut(l: LevelsAdj): Uint8ClampedArray {
  const lut = new Uint8ClampedArray(256);
  const lo = clamp(l.inLow, 0, 254), hi = clamp(l.inHigh, lo + 1, 255), gamma = clamp(l.gamma, 0.1, 5);
  for (let i = 0; i < 256; i++) lut[i] = Math.round(clamp(Math.pow((i - lo) / (hi - lo), 1 / gamma), 0, 1) * 255);
  return lut;
}

/** Piecewise-linear curve through the given points (linear between points). */
export function buildCurvesLut(points: CurvePoint[]): Uint8ClampedArray {
  const lut = new Uint8ClampedArray(256);
  const pts = [...points].sort((a, b) => a.x - b.x);
  if (pts.length < 2) { lut.fill(255); return lut; }
  for (let i = 0; i < 256; i++) {
    const x = i / 255;
    let j = 0; while (j < pts.length - 2 && pts[j + 1].x < x) j++;
    const a = pts[j], b = pts[j + 1];
    const span = b.x - a.x;
    const t = span <= 1e-9 ? 1 : clamp((x - a.x) / span, 0, 1);
    lut[i] = Math.round(clamp(a.y + (b.y - a.y) * t, 0, 1) * 255);
  }
  return lut;
}

/** Colour ramp for gradient maps: returns one 256-entry LUT per output channel [r,g,b]. */
export function buildGradientLut(stops: GradientStop[]): [Uint8ClampedArray, Uint8ClampedArray, Uint8ClampedArray] {
  const sorted = [...stops].sort((a, b) => a.t - b.t);
  const luts: Uint8ClampedArray[] = [new Uint8ClampedArray(256), new Uint8ClampedArray(256), new Uint8ClampedArray(256)];
  const s = sorted.length ? sorted : [{ t: 0, r: 0, g: 0, b: 0 }, { t: 1, r: 255, g: 255, b: 255 }];
  for (let i = 0; i < 256; i++) {
    const x = i / 255;
    let j = 0; while (j < s.length - 2 && s[j + 1].t < x) j++;
    const a = s[j], b = s[Math.min(s.length - 1, j + 1)];
    const span = b.t - a.t, t = span <= 1e-9 ? 1 : clamp((x - a.t) / span, 0, 1);
    luts[0][i] = Math.round(a.r + (b.r - a.r) * t);
    luts[1][i] = Math.round(a.g + (b.g - a.g) * t);
    luts[2][i] = Math.round(a.b + (b.b - a.b) * t);
  }
  return [luts[0], luts[1], luts[2]];
}

function hexToRgb(hex: string): [number, number, number] { const h = hex.replace('#', ''), n = parseInt(h.length === 3 ? h.split('').map(c => c + c).join('') : h.padEnd(6, '0').slice(0, 6), 16) || 0; return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; }
const srgb2lin = (v: number) => { const c = v / 255; return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); };
/** Rec.709 perceptual luminance of an 8-bit triple (returns 0..255). */
export const luminance = (r: number, g: number, b: number) =>
  255 * (0.2126 * srgb2lin(r) + 0.7152 * srgb2lin(g) + 0.0722 * srgb2lin(b));

/* ------------------------------------------------------- whole-buffer op */

/**
 * Applies an adjustment set to an RGBA buffer in place. Alpha is untouched.
 * Order roughly matches professional editors: exposure/brightness -> levels ->
 * curves -> contrast -> white balance -> hue/sat/vibrance -> B&W -> invert ->
 * threshold -> posterize -> gradient map.
 */
export function applyAdjust(data: Uint8ClampedArray, p: AdjustParams): void {
  if (isNeutralAdjust(p)) return;
  const n = data.length;
  const expMul = Math.pow(2, p.exposure / 50);
  const briMul = 1 + p.brightness / 100;
  const conMul = 1 + p.contrast / 100;
  const levelsLut = p.levels ? buildLevelsLut(p.levels) : null;
  const curvesLut = p.curves && p.curves.length >= 2 ? buildCurvesLut(p.curves) : null;
  const gradLuts = p.gradientMap && p.gradientMap.length >= 2 ? buildGradientLut(p.gradientMap) : null;
  const hueShift = p.hue, satMul = 1 + p.saturation / 100, vib = p.vibrance / 100;
  const warm = p.temperature / 100, tintAmt = p.tint / 100;
  const thr = p.threshold, post = p.posterize && p.posterize >= 2 ? Math.round(p.posterize) : null;
  const postStep = post ? 255 / (post - 1) : 0;
  const cb = p.colorBalance ?? null, pf = p.photoFilter && p.photoFilter.density > 0 ? p.photoFilter : null;
  const mixer = isNeutralMixer(p.channelMixer) ? null : p.channelMixer!, sel = isNeutralSelective(p.selectiveColor) ? null : p.selectiveColor!, hsl = isNeutralHsl(p.hsl) ? null : p.hsl!, bww = p.bwWeights && p.bwWeights.length >= 6 ? p.bwWeights : null;
  const pfRgb = pf ? hexToRgb(pf.color) : [0, 0, 0], pfD = pf ? pf.density / 100 : 0;

  for (let i = 0; i < n; i += 4) {
    let r = data[i], g = data[i + 1], b = data[i + 2];
    if (expMul !== 1 || briMul !== 1) { r *= expMul * briMul; g *= expMul * briMul; b *= expMul * briMul; }
    if (levelsLut) { r = levelsLut[r | 0]; g = levelsLut[g | 0]; b = levelsLut[b | 0]; }
    if (curvesLut) { r = curvesLut[r | 0]; g = curvesLut[g | 0]; b = curvesLut[b | 0]; }
    if (conMul !== 1) { r = (r - 128) * conMul + 128; g = (g - 128) * conMul + 128; b = (b - 128) * conMul + 128; }
    if (warm !== 0 || tintAmt !== 0) { r *= 1 + warm * 0.18 + tintAmt * 0.08; g *= 1 - tintAmt * 0.14; b *= 1 - warm * 0.18 + tintAmt * 0.08; }
    r = clamp(r, 0, 255); g = clamp(g, 0, 255); b = clamp(b, 0, 255);
    if (cb) {
      const l = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255, ws = clamp(1 - l * 2, 0, 1), wm = 1 - Math.abs(2 * l - 1), wh = clamp(2 * l - 1, 0, 1), y0 = 0.299 * r + 0.587 * g + 0.114 * b;
      const dr = (cb.shadows.r * ws + cb.midtones.r * wm + cb.highlights.r * wh) * 0.6, dg = (cb.shadows.g * ws + cb.midtones.g * wm + cb.highlights.g * wh) * 0.6, db = (cb.shadows.b * ws + cb.midtones.b * wm + cb.highlights.b * wh) * 0.6;
      r = clamp(r + dr * 2.55 / 2, 0, 255); g = clamp(g + dg * 2.55 / 2, 0, 255); b = clamp(b + db * 2.55 / 2, 0, 255);
      if (cb.preserveLuminosity) { const y1 = 0.299 * r + 0.587 * g + 0.114 * b; if (y1 > 1) { const k = y0 / y1; r = clamp(r * k, 0, 255); g = clamp(g * k, 0, 255); b = clamp(b * k, 0, 255); } }
    }
    if (pf) {
      const y0 = 0.299 * r + 0.587 * g + 0.114 * b; let fr = r * pfRgb[0] / 255 * 1.6, fg = g * pfRgb[1] / 255 * 1.6, fb = b * pfRgb[2] / 255 * 1.6;
      if (pf.preserveLuminosity) { const y1 = 0.299 * fr + 0.587 * fg + 0.114 * fb; if (y1 > 1) { const k = y0 / y1; fr *= k; fg *= k; fb *= k; } }
      r = clamp(r * (1 - pfD) + fr * pfD, 0, 255); g = clamp(g * (1 - pfD) + fg * pfD, 0, 255); b = clamp(b * (1 - pfD) + fb * pfD, 0, 255);
    }
    if (mixer) [r, g, b] = channelMix(r, g, b, mixer);
    if (sel) [r, g, b] = selectiveColor(r, g, b, sel);
    if (hueShift !== 0 || satMul !== 1 || vib !== 0 || p.blackWhite || hsl) {
      if (p.blackWhite && bww) { const gy = blackWhiteGray(r, g, b, bww); r = gy; g = gy; b = gy; }
      else if (p.blackWhite) {
        // classic channel-mixer B&W (Rec.601 luma), not HSL desaturation
        const gy = 0.299 * r + 0.587 * g + 0.114 * b;
        r = gy; g = gy; b = gy;
      } else {
        let [h, s, l] = rgbToHsl(r, g, b);
        let dh = 0, dl = 0;
        if (hsl && !hsl.colorize) { const e = rangeEdit(hsl.ranges, h); dh = e[0]; dl = e[2]; s = clamp(s + (s > 0 ? e[1] * (e[1] > 0 ? 1 - s : s) : 0), 0, 1); }
        if (vib !== 0 && s > 0) s = clamp(s + vib * (1 - Math.min(1, s * 1.6)) * 1.5, 0, 1);
        s = clamp(s * satMul, 0, 1);
        if (hsl?.colorize) { const lg = clamp(l + hsl.lightness / 100 * (hsl.lightness > 0 ? 1 - l : l), 0, 1); [r, g, b] = hslToRgb(hsl.colorizeHue, clamp(hsl.colorizeSaturation / 100, 0, 1), lg); }
        else {
          if (hsl && hsl.lightness) l = clamp(l + hsl.lightness / 100 * (hsl.lightness > 0 ? 1 - l : l), 0, 1);
          [r, g, b] = hslToRgb(h + hueShift + dh, s, l);
          if (dl) { const k = Math.abs(dl); const t = dl > 0 ? 255 : 0; r += (t - r) * k; g += (t - g) * k; b += (t - b) * k; }
        }
      }
    }
    if (p.invert) { r = 255 - r; g = 255 - g; b = 255 - b; }
    if (thr !== null) { const v = 0.2126 * r + 0.7152 * g + 0.0722 * b >= thr ? 255 : 0; r = v; g = v; b = v; }
    if (post) { r = Math.round(Math.round(r / postStep) * postStep); g = Math.round(Math.round(g / postStep) * postStep); b = Math.round(Math.round(b / postStep) * postStep); }
    if (gradLuts) { const y = clamp(Math.round(luminance(r, g, b)), 0, 255); r = gradLuts[0][y]; g = gradLuts[1][y]; b = gradLuts[2][y]; }
    data[i] = clamp(r, 0, 255); data[i + 1] = clamp(g, 0, 255); data[i + 2] = clamp(b, 0, 255);
  }
  if (p.lookup && p.lookup.strength > 0) { const cube = getLut(p.lookup.id); if (cube) applyCube(data, cube, p.lookup.strength / 100); }
}

/** Preset bundles offered in the UI (Adjust panel and adjustment layers). */
export const ADJUST_PRESETS: { id: string; label: string; make: () => AdjustParams }[] = [
  { id: 'warm', label: 'Warm', make: () => ({ ...NEUTRAL_ADJUST, temperature: 35, saturation: 8 }) },
  { id: 'cool', label: 'Cool', make: () => ({ ...NEUTRAL_ADJUST, temperature: -30 }) },
  { id: 'cinematic', label: 'Cinematic', make: () => ({ ...NEUTRAL_ADJUST, contrast: 18, saturation: -12, temperature: -8, curves: [{ x: 0, y: 0.04 }, { x: 0.5, y: 0.5 }, { x: 1, y: 0.96 }] }) },
  { id: 'vivid', label: 'Vivid', make: () => ({ ...NEUTRAL_ADJUST, vibrance: 40, saturation: 10, contrast: 10 }) },
  { id: 'fade', label: 'Faded film', make: () => ({ ...NEUTRAL_ADJUST, contrast: -12, saturation: -18, curves: [{ x: 0, y: 0.1 }, { x: 1, y: 0.92 }] }) },
  { id: 'bw', label: 'Black & white', make: () => ({ ...NEUTRAL_ADJUST, blackWhite: true, contrast: 12 }) },
];
