/** Browser-side loader for lcms and the bundled CMYK profile (FOGRA39L Coated, an ECI press profile; its own copyright tag says
 *  "free of known copyright restrictions"). Loaded on first use so the main bundle stays small. */
import wasmUrl from 'lcms-wasm/dist/lcms.wasm?url';
import fograUrl from '../assets/profiles/FOGRA39L_coated.icc?url';
import { inspectCmykProfile, rgbaToCmykIcc, type IccInfo, type Lcms } from './icc';

let lcmsP: Promise<Lcms> | null = null;
export const loadLcms = (): Promise<Lcms> => (lcmsP ??= import('lcms-wasm').then(m => m.instantiate({ locateFile: () => wasmUrl })).catch(e => { lcmsP = null; throw e; }));
export const BUNDLED_PROFILE_NAME = 'FOGRA39L Coated';
export async function bundledProfile(): Promise<Uint8Array> { const r = await fetch(fograUrl); if (!r.ok) throw new Error('The bundled CMYK profile could not be loaded.'); return new Uint8Array(await r.arrayBuffer()); }
export async function checkProfile(bytes: Uint8Array): Promise<IccInfo> { return inspectCmykProfile(await loadLcms(), bytes); }
export async function convertToCmyk(rgba: Uint8ClampedArray | Uint8Array, profile: Uint8Array): Promise<Uint8Array> { return rgbaToCmykIcc(await loadLcms(), rgba, profile); }
