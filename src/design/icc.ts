/** Colour-managed RGB -> CMYK with an ICC output profile, using Little CMS (lcms-wasm, MIT). The lcms instance is passed in so this file
 *  works in Node tests and in the browser (see iccBrowser.ts). Pixels are flattened onto white first (paper), source space is sRGB
 *  (the canvas the designs are drawn on), relative colorimetric intent with black point compensation. */
import { TYPE_RGB_8, TYPE_CMYK_8, INTENT_RELATIVE_COLORIMETRIC, cmsFLAGS_BLACKPOINTCOMPENSATION } from 'lcms-wasm';

export interface IccInfo { colorSpace: string; description: string }
export interface Lcms { [k: string]: any }
/** Reads a profile's colour space and name; throws a readable error if it is not a usable CMYK output profile. */
export function inspectCmykProfile(lcms: Lcms, bytes: Uint8Array): IccInfo {
  const p = lcms.cmsOpenProfileFromMem(bytes, bytes.length);
  if (!p) throw new Error('That file is not a valid ICC colour profile.');
  try {
    const colorSpace = String(lcms.cmsGetColorSpaceASCII(p)).trim();
    if (!/CMYK/i.test(colorSpace)) throw new Error(`That ICC profile is for ${colorSpace || 'another colour space'}, not CMYK. Choose a CMYK press profile (for example FOGRA39 or SWOP).`);
    return { colorSpace, description: String(lcms.cmsGetProfileInfoASCII(p, 0, 'en', 'US') || 'CMYK profile') };
  } finally { lcms.cmsCloseProfile?.(p); }
}
/** RGBA (any alpha) -> 8-bit CMYK, 4 bytes per pixel, 0 = no ink. Chunked so large pages do not exhaust the wasm heap. */
export function rgbaToCmykIcc(lcms: Lcms, rgba: Uint8ClampedArray | Uint8Array, bytes: Uint8Array): Uint8Array {
  const out = lcms.cmsOpenProfileFromMem(bytes, bytes.length); if (!out) throw new Error('That file is not a valid ICC colour profile.');
  const src = lcms.cmsCreate_sRGBProfile();
  const tr = lcms.cmsCreateTransform(src, TYPE_RGB_8, out, TYPE_CMYK_8, INTENT_RELATIVE_COLORIMETRIC, cmsFLAGS_BLACKPOINTCOMPENSATION);
  if (!tr) throw new Error('Could not set up the colour conversion with this profile.');
  const n = rgba.length / 4, res = new Uint8Array(n * 4), CH = 1 << 19;
  try {
    for (let s = 0; s < n; s += CH) {
      const m = Math.min(CH, n - s), rgb = new Uint8Array(m * 3);
      for (let i = 0; i < m; i++) {
        const o = (s + i) * 4, a = rgba[o + 3] / 255;
        rgb[i * 3] = Math.round(rgba[o] * a + 255 * (1 - a)); rgb[i * 3 + 1] = Math.round(rgba[o + 1] * a + 255 * (1 - a)); rgb[i * 3 + 2] = Math.round(rgba[o + 2] * a + 255 * (1 - a));
      }
      res.set(lcms.cmsDoTransform(tr, rgb, m), s * 4);
    }
  } finally { lcms.cmsDeleteTransform?.(tr); lcms.cmsCloseProfile?.(src); lcms.cmsCloseProfile?.(out); }
  return res;
}

export type ProofPlate = 'none' | 'c' | 'm' | 'y' | 'k' | 'cmy';
/** Soft proof: how the picture will look when printed with this CMYK profile (RGB -> CMYK -> RGB, relative colorimetric, black point compensation).
 *  plate: show one ink on its own as a grey image (white = no ink), or C+M+Y together without black.
 *  gamutWarning: pixels the press cannot reproduce (they change a lot on the round trip) are painted grey. Alpha is kept. Returns new RGBA bytes. */
export function proofRgba(lcms: Lcms, rgba: Uint8ClampedArray | Uint8Array, bytes: Uint8Array, opts: { plate?: ProofPlate; gamutWarning?: boolean } = {}): Uint8ClampedArray {
  const prof = lcms.cmsOpenProfileFromMem(bytes, bytes.length); if (!prof) throw new Error('That file is not a valid ICC colour profile.');
  const srgb = lcms.cmsCreate_sRGBProfile(), flags = cmsFLAGS_BLACKPOINTCOMPENSATION;
  const fwd = lcms.cmsCreateTransform(srgb, TYPE_RGB_8, prof, TYPE_CMYK_8, INTENT_RELATIVE_COLORIMETRIC, flags);
  const back = lcms.cmsCreateTransform(prof, TYPE_CMYK_8, srgb, TYPE_RGB_8, INTENT_RELATIVE_COLORIMETRIC, flags);
  if (!fwd || !back) throw new Error('Could not set up the colour conversion with this profile.');
  const plate = opts.plate ?? 'none', n = rgba.length / 4, out = new Uint8ClampedArray(rgba.length), CH = 1 << 18;
  try {
    for (let s = 0; s < n; s += CH) {
      const m = Math.min(CH, n - s), rgb = new Uint8Array(m * 3);
      for (let i = 0; i < m; i++) { const o = (s + i) * 4; rgb[i * 3] = rgba[o]; rgb[i * 3 + 1] = rgba[o + 1]; rgb[i * 3 + 2] = rgba[o + 2]; }
      const cmyk = new Uint8Array(lcms.cmsDoTransform(fwd, rgb, m));
      let shown: Uint8Array;
      if (plate === 'none') shown = new Uint8Array(lcms.cmsDoTransform(back, cmyk, m));
      else if (plate === 'cmy') { const c3 = new Uint8Array(cmyk); for (let i = 0; i < m; i++) c3[i * 4 + 3] = 0; shown = new Uint8Array(lcms.cmsDoTransform(back, c3, m)); }
      else { const k = { c: 0, m: 1, y: 2, k: 3 }[plate]; shown = new Uint8Array(m * 3); for (let i = 0; i < m; i++) { const g = 255 - cmyk[i * 4 + k]; shown[i * 3] = shown[i * 3 + 1] = shown[i * 3 + 2] = g; } }
      const gam = opts.gamutWarning && plate === 'none' ? new Uint8Array(lcms.cmsDoTransform(back, cmyk, m)) : null;
      for (let i = 0; i < m; i++) {
        const o = (s + i) * 4;
        if (gam) { const d = Math.max(Math.abs(gam[i * 3] - rgb[i * 3]), Math.abs(gam[i * 3 + 1] - rgb[i * 3 + 1]), Math.abs(gam[i * 3 + 2] - rgb[i * 3 + 2])); if (d > 20) { out[o] = out[o + 1] = out[o + 2] = 128; out[o + 3] = rgba[o + 3]; continue; } out[o] = rgb[i * 3]; out[o + 1] = rgb[i * 3 + 1]; out[o + 2] = rgb[i * 3 + 2]; out[o + 3] = rgba[o + 3]; continue; }
        out[o] = shown[i * 3]; out[o + 1] = shown[i * 3 + 1]; out[o + 2] = shown[i * 3 + 2]; out[o + 3] = rgba[o + 3];
      }
    }
  } finally { lcms.cmsDeleteTransform?.(fwd); lcms.cmsDeleteTransform?.(back); lcms.cmsCloseProfile?.(srgb); lcms.cmsCloseProfile?.(prof); }
  return out;
}
