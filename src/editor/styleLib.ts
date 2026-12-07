/** Layer style presets (Window > Styles): a named copy of a layer's effects (shadow, glow, stroke, overlays...). Saved in this app. */
import * as FX from './effects.ts';
import type { LayerEffect, EffectType } from './effects.ts';
const MAKE: Record<EffectType, () => LayerEffect> = { dropShadow: FX.createDropShadow, innerShadow: FX.createInnerShadow, outerGlow: FX.createOuterGlow, innerGlow: FX.createInnerGlow, bevelEmboss: FX.createBevelEmboss, stroke: FX.createStroke, colorOverlay: FX.createColorOverlay, gradientOverlay: FX.createGradientOverlay, patternOverlay: FX.createPatternOverlay, satin: FX.createSatin };
export interface StylePreset { name: string; effects: LayerEffect[] }
const KEY = 'layerStylePresets';
/** Copies the shape of `def` and takes values from `saved` only where the key exists and the kind of value matches. */
export function mergeShape<T>(def: T, saved: unknown): T {
  if (Array.isArray(def)) { if (!Array.isArray(saved) || saved.length !== def.length) return JSON.parse(JSON.stringify(def)); return def.map((d, i) => mergeShape(d, saved[i])) as unknown as T; }
  if (def && typeof def === 'object') { const o = (saved && typeof saved === 'object' ? saved : {}) as Record<string, unknown>, out: Record<string, unknown> = {}; for (const k of Object.keys(def)) out[k] = mergeShape((def as Record<string, unknown>)[k], Object.prototype.hasOwnProperty.call(o, k) ? o[k] : undefined); return out as T; }
  if (typeof def === 'number') return (typeof saved === 'number' && Number.isFinite(saved) ? saved : def) as T;
  if (typeof def === 'boolean') return (typeof saved === 'boolean' ? saved : def) as T;
  if (typeof def === 'string') return (typeof saved === 'string' && saved.length < 40 && /^[#\w .(),%-]*$/.test(saved) ? saved : def) as T;
  return def;
}
/** Up to 10 effects of known types; each is the app's default for that type with the saved values merged on top. */
export function cleanEffects(raw: unknown): LayerEffect[] {
  if (!Array.isArray(raw)) return [];
  return raw.slice(0, 10).filter(r => r && typeof r === 'object' && Object.prototype.hasOwnProperty.call(MAKE, (r as { type?: unknown }).type as string)).map(r => mergeShape(MAKE[(r as { type: EffectType }).type](), r));
}
export function cleanStyles(raw: unknown): StylePreset[] {
  if (!Array.isArray(raw)) return []; const out: StylePreset[] = [], seen = new Set<string>();
  for (const r of raw.slice(0, 200)) { const o = r as { name?: unknown; effects?: unknown } | null; const name = typeof o?.name === 'string' ? o.name.trim().slice(0, 60) : ''; if (!name || seen.has(name.toLowerCase())) continue; seen.add(name.toLowerCase()); out.push({ name, effects: cleanEffects(o?.effects) }); }
  return out;
}
export const addStyle = (list: StylePreset[], p: StylePreset): StylePreset[] => [...list.filter(x => x.name.toLowerCase() !== p.name.toLowerCase()), p];
export function loadStyles(): StylePreset[] { try { return cleanStyles(JSON.parse(localStorage.getItem(KEY) || '[]')); } catch { return []; } }
export function saveStyles(l: StylePreset[]) { try { localStorage.setItem(KEY, JSON.stringify(l)); } catch { /* storage blocked */ } }
/** True when any effect in the list is switched on (a style with nothing on is not worth saving). */
export const hasActiveEffect = (e: LayerEffect[]) => e.some(x => x.enabled);
