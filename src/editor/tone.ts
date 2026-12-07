/** Shadows/Highlights, Replace Color and .cube Color Lookup tables. Plain RGBA bytes, alpha untouched. */
import { gaussianBlur } from './filters.ts';

export const lum = (r: number, g: number, b: number) => Math.round(0.299 * r + 0.587 * g + 0.114 * b);

/** Lifts dark areas by `shadows` % and darkens bright areas by `highlights` %, driven by a blurred brightness mask. */
export function shadowsHighlights(d: Uint8ClampedArray, w: number, h: number, shadows: number, highlights: number, radius = 30): void {
  const blurred = gaussianBlur({ data: new Uint8ClampedArray(d), width: w, height: h }, radius).data, s = shadows / 100, hi = highlights / 100;
  for (let i = 0; i < d.length; i += 4) {
    const L = lum(blurred[i], blurred[i + 1], blurred[i + 2]) / 255, lift = s * Math.pow(1 - L, 2) * 0.6, drop = hi * Math.pow(L, 2) * 0.6;
    for (let c = 0; c < 3; c++) { const v = d[i + c] / 255; d[i + c] = 255 * (v + lift * (1 - v) - drop * v); }
  }
}

/** Selects colours within `fuzz` degrees of `hueCenter` (with a soft edge, needing some saturation) and shifts them. */
export function replaceColor(d: Uint8ClampedArray, hueCenter: number, fuzz: number, dHue: number, dSat: number, dLight: number): void {
  for (let i = 0; i < d.length; i += 4) {
    const r = d[i] / 255, g = d[i + 1] / 255, b = d[i + 2] / 255, mx = Math.max(r, g, b), mn = Math.min(r, g, b), df = mx - mn;
    if (df < 0.04) continue;
    let hh = mx === r ? ((g - b) / df) % 6 : mx === g ? (b - r) / df + 2 : (r - g) / df + 4; hh = ((hh * 60) + 360) % 360;
    let dist = Math.abs(hh - hueCenter); dist = Math.min(dist, 360 - dist);
    const wgt = dist <= fuzz ? 1 : dist >= fuzz * 1.5 ? 0 : 1 - (dist - fuzz) / (fuzz * 0.5); if (wgt <= 0) continue;
    const l = (mx + mn) / 2, sat = l === 0 || l === 1 ? 0 : df / (1 - Math.abs(2 * l - 1));
    const nh = (hh + dHue * wgt + 360) % 360, ns = Math.max(0, Math.min(1, sat * (1 + (dSat / 100) * wgt))), nl = Math.max(0, Math.min(1, l + (dLight / 100) * wgt * (dLight > 0 ? 1 - l : l)));
    const c = (1 - Math.abs(2 * nl - 1)) * ns, x = c * (1 - Math.abs(((nh / 60) % 2) - 1)), m = nl - c / 2, k = Math.floor(nh / 60) % 6;
    const [rr, gg, bb] = [[c, x, 0], [x, c, 0], [0, c, x], [0, x, c], [x, 0, c], [c, 0, x]][k];
    d[i] = (rr + m) * 255; d[i + 1] = (gg + m) * 255; d[i + 2] = (bb + m) * 255;
  }
}

/* ----- .cube 3D lookup tables ----- */
export interface Cube { size: number; data: Float32Array }   // r fastest, then g, then b; values 0..1
export function parseCube(text: string): Cube {
  let size = 0; const vals: number[] = [];
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim(); if (!line || line.startsWith('#') || line.startsWith('TITLE') || line.startsWith('DOMAIN_M')) continue;
    if (line.startsWith('LUT_1D_SIZE')) throw new Error('1D lookup tables are not supported; use a 3D .cube file.');
    if (line.startsWith('LUT_3D_SIZE')) { size = Number(line.split(/\s+/)[1]); continue; }
    const p = line.split(/\s+/).map(Number); if (p.length === 3 && p.every(Number.isFinite)) vals.push(...p);
  }
  if (!Number.isInteger(size) || size < 2 || size > 128) throw new Error('This .cube file has no valid LUT_3D_SIZE.');
  if (vals.length !== size ** 3 * 3) throw new Error(`This .cube file should hold ${size ** 3} colours but has ${vals.length / 3}.`);
  return { size, data: new Float32Array(vals) };
}
/** Trilinear lookup. */
export function applyCube(d: Uint8ClampedArray, cube: Cube, strength = 1): void {
  const n = cube.size, m = n - 1, t = cube.data, at = (r: number, g: number, b: number, c: number) => t[((b * n + g) * n + r) * 3 + c];
  for (let i = 0; i < d.length; i += 4) {
    const fr = (d[i] / 255) * m, fg = (d[i + 1] / 255) * m, fb = (d[i + 2] / 255) * m, r0 = Math.min(m - 1, Math.floor(fr)), g0 = Math.min(m - 1, Math.floor(fg)), b0 = Math.min(m - 1, Math.floor(fb)), dr = fr - r0, dg = fg - g0, db = fb - b0;
    for (let c = 0; c < 3; c++) {
      const c00 = at(r0, g0, b0, c) * (1 - dr) + at(r0 + 1, g0, b0, c) * dr, c10 = at(r0, g0 + 1, b0, c) * (1 - dr) + at(r0 + 1, g0 + 1, b0, c) * dr;
      const c01 = at(r0, g0, b0 + 1, c) * (1 - dr) + at(r0 + 1, g0, b0 + 1, c) * dr, c11 = at(r0, g0 + 1, b0 + 1, c) * (1 - dr) + at(r0 + 1, g0 + 1, b0 + 1, c) * dr;
      const v = ((c00 * (1 - dg) + c10 * dg) * (1 - db) + (c01 * (1 - dg) + c11 * dg) * db) * 255;
      d[i + c] = d[i + c] + (v - d[i + c]) * strength;
    }
  }
}

/* ----- registry: adjustment layers keep only {id, name, strength}; the table itself lives here and is saved with the project ----- */
const LUTS = new Map<string, Cube>();
let lutSeq = 0;
export function registerLut(cube: Cube, id?: string): string { const k = id ?? `lut${Date.now().toString(36)}${(lutSeq++).toString(36)}`; LUTS.set(k, cube); return k; }
export const getLut = (id: string): Cube | undefined => LUTS.get(id);
export const lutIds = () => [...LUTS.keys()];
/** Float32 table <-> base64 so a project file can carry it. */
export function cubeToB64(c: Cube): { size: number; b64: string } {
  const u = new Uint8Array(c.data.buffer, c.data.byteOffset, c.data.byteLength); let bin = '';
  for (let i = 0; i < u.length; i += 0x8000) bin += String.fromCharCode(...u.subarray(i, i + 0x8000));
  return { size: c.size, b64: btoa(bin) };
}
export function cubeFromB64(o: { size: number; b64: string }): Cube {
  const bin = atob(o.b64), u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
  const data = new Float32Array(u.buffer); if (data.length !== o.size ** 3 * 3) throw new Error('Saved lookup table is damaged.');
  return { size: o.size, data };
}
