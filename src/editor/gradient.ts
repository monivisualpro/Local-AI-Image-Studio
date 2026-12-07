/**
 * Gradient fills: pure maths producing an RGBA buffer at document size.
 * Used by the Gradient tool (G). No DOM, unit-testable in Node.
 */

export interface Pt { x: number; y: number }
export interface GStop { t: number; r: number; g: number; b: number; a: number }   // t 0..1, rgba 0..255
export type GradientKind = 'linear' | 'radial';

export interface GradientFill {
  kind: GradientKind;
  a: Pt; b: Pt;                          // start / end points in document pixels
  stops: GStop[];                        // at least one
  reverse?: boolean;
}

const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);

/** Colour of the ramp at position t (0..1). Nearest stop outside the range wins. */
export function rampColor(stops: GStop[], t: number): GStop {
  if (!stops.length) return { t, r: 0, g: 0, b: 0, a: 255 };
  const s = [...stops].sort((x, y) => x.t - y.t);
  t = clamp01(t);
  if (t <= s[0].t) return s[0];
  if (t >= s[s.length - 1].t) return s[s.length - 1];
  let j = 0; while (j < s.length - 2 && s[j + 1].t < t) j++;
  const a = s[j], b = s[j + 1], span = b.t - a.t, k = span <= 1e-9 ? 1 : (t - a.t) / span;
  return { t, r: a.r + (b.r - a.r) * k, g: a.g + (b.g - a.g) * k, b: a.b + (b.b - a.b) * k, a: a.a + (b.a - a.a) * k };
}

/** Hex string (#rrggbb or #rgb) -> rgb triple. Falls back to black. */
export function hexToRgb(hex: string): [number, number, number] {
  const h = hex.replace('#', '');
  const s = h.length === 3 ? h.split('').map(c => c + c).join('') : h.padEnd(6, '0').slice(0, 6);
  const n = parseInt(s, 16) || 0;
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

/** Standard two-stop foreground -> background ramp. */
export function fgBgStops(fg: string, bg: string, reverse = false): GStop[] {
  const [fr, fgb, fb] = hexToRgb(fg), [br, bgg, bb] = hexToRgb(bg);
  return reverse
    ? [{ t: 0, r: br, g: bgg, b: bb, a: 255 }, { t: 1, r: fr, g: fgb, b: fb, a: 255 }]
    : [{ t: 0, r: fr, g: fgb, b: fb, a: 255 }, { t: 1, r: br, g: bgg, b: bb, a: 255 }];
}

/** Foreground -> transparent ramp (for soft fades and mask building). */
export function fadeStops(fg: string, reverse = false): GStop[] {
  const [r, g, b] = hexToRgb(fg);
  return reverse
    ? [{ t: 0, r, g, b, a: 0 }, { t: 1, r, g, b, a: 255 }]
    : [{ t: 0, r, g, b, a: 255 }, { t: 1, r, g, b, a: 0 }];
}

/**
 * Renders the gradient into a w*h RGBA buffer (alpha starts at 0 outside the ramp's
 * reach for radial fills, 255 elsewhere; the ramp's own alpha is multiplied in).
 */
export function rasterizeGradient(w: number, h: number, fill: GradientFill): Uint8ClampedArray {
  const out = new Uint8ClampedArray(w * h * 4);
  const stops = fill.reverse ? [...fill.stops].reverse() : fill.stops;
  const dx = fill.b.x - fill.a.x, dy = fill.b.y - fill.a.y;
  const len2 = dx * dx + dy * dy;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const px = x + 0.5 - fill.a.x, py = y + 0.5 - fill.a.y;
      let t: number;
      if (fill.kind === 'linear') t = len2 < 1e-9 ? 0 : (px * dx + py * dy) / len2;
      else t = len2 < 1e-9 ? 0 : Math.sqrt(px * px + py * py) / Math.sqrt(len2);
      const i = (y * w + x) * 4;
      if (t < 0 || t > 1) { if (fill.kind === 'radial') continue; t = clamp01(t); }
      const c = rampColor(stops, t);
      out[i] = c.r; out[i + 1] = c.g; out[i + 2] = c.b; out[i + 3] = c.a;
    }
  }
  return out;
}

/** The five presets offered in the tool options bar. */
export type GradientStyle = 'fg-bg' | 'fg-transparent' | 'black-white' | 'spectrum' | 'copper';

export function styleStops(style: GradientStyle, fg: string, bg: string): GStop[] {
  switch (style) {
    case 'fg-transparent': return fadeStops(fg);
    case 'black-white': return [{ t: 0, r: 0, g: 0, b: 0, a: 255 }, { t: 1, r: 255, g: 255, b: 255, a: 255 }];
    case 'spectrum': return [
      { t: 0, r: 255, g: 0, b: 0, a: 255 }, { t: 0.17, r: 255, g: 255, b: 0, a: 255 },
      { t: 0.34, r: 0, g: 255, b: 0, a: 255 }, { t: 0.51, r: 0, g: 255, b: 255, a: 255 },
      { t: 0.68, r: 0, g: 0, b: 255, a: 255 }, { t: 0.85, r: 148, g: 0, b: 255, a: 255 }, { t: 1, r: 255, g: 0, b: 80, a: 255 },
    ];
    case 'copper': return [
      { t: 0, r: 60, g: 30, b: 12, a: 255 }, { t: 0.4, r: 190, g: 110, b: 50, a: 255 },
      { t: 0.7, r: 245, g: 190, b: 130, a: 255 }, { t: 1, r: 120, g: 60, b: 25, a: 255 },
    ];
    case 'fg-bg':
    default: return fgBgStops(fg, bg);
  }
}