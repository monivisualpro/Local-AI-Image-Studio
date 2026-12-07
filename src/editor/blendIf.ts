/** Blend If: hide parts of a layer by its own brightness / channel values and by what lies beneath it. Port of the upstream project rule. Pure, unit tested. */
export type Quad = [number, number, number, number];            // black low, black high, white low, white high (0..255)
export interface BlendPair { this: Quad; under: Quad }
export type BlendIfChannel = 'gray' | 'r' | 'g' | 'b';
export type BlendIf = Partial<Record<BlendIfChannel, BlendPair>>;
export const CHANNELS: BlendIfChannel[] = ['gray', 'r', 'g', 'b'];
export const FULL: Quad = [0, 0, 255, 255];

const ramp = (lo: number, hi: number, x: number) => (hi <= lo ? (x >= lo ? 1 : 0) : Math.max(0, Math.min(1, (x - lo) / (hi - lo))));
/** How much of a value v (0..255) shows: 0 below the black point or above the white point, a linear ramp across a split point. */
export function weight(q: Quad, v: number): number { return ramp(q[0], q[1], v) * ramp(255 - q[3], 255 - q[2], 255 - v); }
export const isFull = (q: Quad) => q[0] === 0 && q[1] === 0 && q[2] === 255 && q[3] === 255;
export function isDefault(b?: BlendIf | null): boolean {
  if (!b) return true;
  return CHANNELS.every(c => { const p = b[c]; return !p || (isFull(p.this) && isFull(p.under)); });
}
/** A quad kept in order: black low <= black high <= white low <= white high. */
export function clampQuad(q: Quad, changed: number): Quad {
  const n: Quad = [...q] as Quad;
  for (let i = 0; i < 4; i++) n[i] = Math.max(0, Math.min(255, Math.round(n[i])));
  for (let i = changed; i < 3; i++) if (n[i + 1] < n[i]) n[i + 1] = n[i];
  for (let i = changed; i > 0; i--) if (n[i - 1] > n[i]) n[i - 1] = n[i];
  return n;
}
const lum = (r: number, g: number, b: number) => 0.299 * r + 0.587 * g + 0.114 * b;
/**
 * Multiplies `layer`'s alpha by the Blend If weights. `layer` and `under` are RGBA buffers of the same size
 * (`under` is the composite beneath the layer). Returns false when nothing changed.
 */
export function applyBlendIf(layer: Uint8ClampedArray, under: Uint8ClampedArray, b: BlendIf): boolean {
  if (isDefault(b)) return false;
  const active = CHANNELS.filter(c => b[c] && (!isFull(b[c]!.this) || !isFull(b[c]!.under)));
  for (let i = 0; i < layer.length; i += 4) {
    const a = layer[i + 3]; if (!a) continue;
    let w = 1;
    for (const c of active) {
      const p = b[c]!;
      const tv = c === 'gray' ? lum(layer[i], layer[i + 1], layer[i + 2]) : layer[i + (c === 'r' ? 0 : c === 'g' ? 1 : 2)];
      const uv = c === 'gray' ? lum(under[i], under[i + 1], under[i + 2]) : under[i + (c === 'r' ? 0 : c === 'g' ? 1 : 2)];
      w *= weight(p.this, tv) * weight(p.under, uv);
      if (w === 0) break;
    }
    layer[i + 3] = a * w;
  }
  return true;
}
