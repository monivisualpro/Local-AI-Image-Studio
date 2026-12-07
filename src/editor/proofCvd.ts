/** Colour-blindness preview (View > Proof Setup): Viénot, Brettel & Mollon (1999) matrices applied in linear light. Alpha is kept. */
export type CvdKind = 'protan' | 'deutan';
const M: Record<CvdKind, number[]> = {
  protan: [0.11238, 0.88762, 0, 0.11238, 0.88762, 0, 0.00401, -0.00401, 1],
  deutan: [0.29275, 0.70725, 0, 0.29275, 0.70725, 0, -0.02234, 0.02234, 1],
};
const toLin = new Float32Array(256); for (let i = 0; i < 256; i++) { const c = i / 255; toLin[i] = c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); }
const toSrgb = (l: number) => { const c = Math.max(0, Math.min(1, l)); return Math.round(255 * (c <= 0.0031308 ? c * 12.92 : 1.055 * Math.pow(c, 1 / 2.4) - 0.055)); };
export function simulateCvd(rgba: Uint8ClampedArray | Uint8Array, kind: CvdKind): Uint8ClampedArray {
  const m = M[kind], out = new Uint8ClampedArray(rgba.length);
  for (let i = 0; i < rgba.length; i += 4) {
    const r = toLin[rgba[i]], g = toLin[rgba[i + 1]], b = toLin[rgba[i + 2]];
    out[i] = toSrgb(m[0] * r + m[1] * g + m[2] * b); out[i + 1] = toSrgb(m[3] * r + m[4] * g + m[5] * b); out[i + 2] = toSrgb(m[6] * r + m[7] * g + m[8] * b); out[i + 3] = rgba[i + 3];
  }
  return out;
}
