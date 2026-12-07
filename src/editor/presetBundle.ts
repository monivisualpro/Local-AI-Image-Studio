/** Export/Import Presets: your type styles, custom shapes and display preferences in one JSON file. Pure, Node-testable. */
import { sanitizeLib, type StyleLib } from './typeStyles.ts';
import { cleanPrefs, type Prefs } from './prefs.ts';
import type { CustomShapeDef } from './customShape.ts';

export interface PresetBundle { app: 'local-ai-image-studio'; version: 1; typeStyles?: StyleLib; customShapes?: CustomShapeDef[]; prefs?: Prefs }
const finite = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n);
export function cleanShapes(raw: unknown): CustomShapeDef[] {
  if (!Array.isArray(raw)) return []; const out: CustomShapeDef[] = [], seen = new Set<string>();
  for (const r of raw.slice(0, 200)) {
    if (!r || typeof r !== 'object') continue; const o = r as Record<string, unknown>, name = typeof o.name === 'string' ? o.name.trim().slice(0, 60) : '';
    if (!name || seen.has(name) || !finite(o.aspect) || o.aspect <= 0 || !Array.isArray(o.rings)) continue;
    const rings = (o.rings as unknown[]).slice(0, 64).map(ring => Array.isArray(ring) ? ring.slice(0, 5000).filter(p => Array.isArray(p) && p.length === 2 && finite(p[0]) && finite(p[1])).map(p => [Math.min(1, Math.max(0, (p as number[])[0])), Math.min(1, Math.max(0, (p as number[])[1]))] as [number, number]) : []).filter(r => r.length >= 3);
    if (!rings.length) continue; seen.add(name); out.push({ name, aspect: o.aspect, rings });
  }
  return out;
}
export function buildBundle(parts: { typeStyles: StyleLib; customShapes: CustomShapeDef[]; prefs: Prefs }): string {
  const b: PresetBundle = { app: 'local-ai-image-studio', version: 1, typeStyles: parts.typeStyles, customShapes: parts.customShapes, prefs: parts.prefs };
  return JSON.stringify(b, null, 2);
}
/** Returns what the file holds, cleaned, or an error message. */
export function parseBundle(text: string): { ok: true; bundle: PresetBundle } | { ok: false; error: string } {
  let raw: unknown; try { raw = JSON.parse(text); } catch { return { ok: false, error: 'This file is not a presets file (it is not valid JSON).' }; }
  const o = raw as Record<string, unknown> | null;
  if (!o || typeof o !== 'object' || o.app !== 'local-ai-image-studio') return { ok: false, error: 'This file was not exported from this app.' };
  const b: PresetBundle = { app: 'local-ai-image-studio', version: 1 };
  if (o.typeStyles) b.typeStyles = sanitizeLib(o.typeStyles);
  if (o.customShapes) b.customShapes = cleanShapes(o.customShapes);
  if (o.prefs) b.prefs = cleanPrefs(o.prefs);
  if (!b.typeStyles && !b.customShapes && !b.prefs) return { ok: false, error: 'The file has no presets in it.' };
  return { ok: true, bundle: b };
}
/** Adds imported styles and shapes to the existing ones. A name that already exists is replaced by the imported one. */
export function mergeLib(cur: StyleLib, inc: StyleLib): StyleLib {
  const by = <T extends { name: string }>(a: T[], b: T[]) => [...a.filter(x => !b.some(y => y.name.toLowerCase() === x.name.toLowerCase())), ...b];
  return { char: by(cur.char, inc.char), para: by(cur.para, inc.para), defChar: inc.defChar ?? cur.defChar, defPara: inc.defPara ?? cur.defPara };
}
export function mergeShapes(cur: CustomShapeDef[], inc: CustomShapeDef[]): CustomShapeDef[] { return [...cur.filter(x => !inc.some(y => y.name === x.name)), ...inc]; }
