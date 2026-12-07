/** Type > Anti-Alias: the edge style of a text layer. The browser always draws smooth text, so the other styles reshape the edge transparency afterwards. */
export type AAMode = 'none' | 'sharp' | 'crisp' | 'strong' | 'smooth';
export const AA_MODES: { id: AAMode; label: string }[] = [{ id: 'none', label: 'None' }, { id: 'sharp', label: 'Sharp' }, { id: 'crisp', label: 'Crisp' }, { id: 'strong', label: 'Strong' }, { id: 'smooth', label: 'Smooth' }];
export const cleanAA = (v: unknown): AAMode => (AA_MODES.some(m => m.id === v) ? (v as AAMode) : 'smooth');
/** Maps one alpha value (0-255) for the style. None: hard edge. Sharp: steep. Crisp: a little steep. Strong: heavier (edges grow). Smooth: unchanged. */
export function aaAlpha(a: number, mode: AAMode): number {
  switch (mode) {
    case 'none': return a >= 128 ? 255 : 0;
    case 'sharp': return clamp((a - 128) * 3 + 128);
    case 'crisp': return clamp((a - 128) * 1.6 + 128);
    case 'strong': return clamp(255 * Math.pow(a / 255, 0.55));
    default: return a;
  }
}
const clamp = (n: number) => Math.max(0, Math.min(255, Math.round(n)));
/** Applies the style to the alpha channel in place; returns the same array. */
export function applyAntiAlias(data: Uint8ClampedArray, mode: AAMode): Uint8ClampedArray {
  if (mode === 'smooth') return data;
  const lut = new Uint8Array(256); for (let i = 0; i < 256; i++) lut[i] = aaAlpha(i, mode);
  for (let i = 3; i < data.length; i += 4) data[i] = lut[data[i]];
  return data;
}
