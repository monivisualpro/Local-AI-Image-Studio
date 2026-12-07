/** Brush presets: built-ins plus user presets that can be exported to / imported from a JSON file. Pure (validation + serialisation). */
import type { BlendMode } from './types.ts';
import { defaultExtras, extrasFromJson, extrasToJson, type BrushExtras } from './algo/brushExtras.ts';
import { dyn } from './algo/brushEngine.ts';
export interface BrushPreset { name: string; size: number; hardness: number; opacity: number; flow: number; spacing: number; roundness: number; angle: number; blend: BlendMode; stabilization: number; pressure: boolean; pressureOpacity?: boolean; group?: string; /** engine settings: tip, dynamics, smoothing (see algo/brushExtras) */ bx?: unknown }
const B = (name: string, o: Partial<BrushPreset>): BrushPreset => ({ name, size: 40, hardness: 0.7, opacity: 1, flow: 1, spacing: 0.15, roundness: 1, angle: 0, blend: 'normal', stabilization: 0, pressure: false, ...o });
export const BUILTIN_BRUSHES: BrushPreset[] = [
  B('Soft round', { hardness: 0.1 }), B('Hard round', { hardness: 1 }), B('Soft airbrush', { size: 90, hardness: 0, flow: 0.25, spacing: 0.08 }),
  B('Ink pen', { size: 8, hardness: 1, spacing: 0.05, stabilization: 0.5, pressure: true }), B('Marker', { size: 28, hardness: 0.9, opacity: 0.8, roundness: 0.5, angle: 45 }),
  B('Chisel', { size: 36, hardness: 1, roundness: 0.25, angle: 35 }), B('Soft eraser', { size: 60, hardness: 0.2 }),
];
const X = (name: string, group: string, o: Partial<BrushPreset>, edit: (e: BrushExtras) => void): BrushPreset => { const e = defaultExtras(); edit(e); return { ...B(name, o), group, bx: extrasToJson(e) }; };
const press = (minimum = 0) => dyn({ control: 'penPressure', minimum });
/** Engine presets (ours; the idea of grouped General / Dry / Wet / Special brushes follows the upstream project's library). */
export const ENGINE_BRUSHES: BrushPreset[] = [
  X('Pressure size', 'General', { size: 30, hardness: 1, spacing: 0.05, pressure: false }, e => { e.shapeDynamics.enabled = true; e.shapeDynamics.size = press(0.1); }),
  X('Pressure opacity', 'General', { size: 40, hardness: 0.9 }, e => { e.transfer.enabled = true; e.transfer.opacity = press(); }),
  X('Calligraphy', 'General', { size: 28, hardness: 1, roundness: 0.2, angle: 45, spacing: 0.05 }, e => { e.shapeDynamics.enabled = true; e.shapeDynamics.size = press(0.3); }),
  X('Smooth ink', 'General', { size: 10, hardness: 1, spacing: 0.05 }, e => { e.smoothing = { ...e.smoothing, enabled: true, amount: 0.6, pulledString: true }; e.shapeDynamics.enabled = true; e.shapeDynamics.size = press(0.2); }),
  X('Chalk', 'Dry Media', { size: 50, hardness: 1, spacing: 0.2, flow: 0.9 }, e => { e.tip = 'chalk'; e.shapeDynamics.enabled = true; e.shapeDynamics.angle = dyn({ jitter: 1 }); e.texture.enabled = true; e.texture.style = 'paper'; e.texture.depth = 0.6; }),
  X('Charcoal', 'Dry Media', { size: 45, hardness: 1, spacing: 0.15, flow: 0.8 }, e => { e.tip = 'charcoal'; e.shapeDynamics.enabled = true; e.shapeDynamics.angle = dyn({ control: 'direction' }); e.transfer.enabled = true; e.transfer.opacity = press(0.3); e.texture.enabled = true; e.texture.style = 'canvas'; e.texture.depth = 0.5; }),
  X('Pencil grain', 'Dry Media', { size: 6, hardness: 1, spacing: 0.1, flow: 0.8 }, e => { e.texture.enabled = true; e.texture.style = 'paper'; e.texture.scale = 0.6; e.texture.depth = 0.85; e.transfer.enabled = true; e.transfer.opacity = press(0.2); }),
  X('Bristle', 'Wet Media', { size: 60, hardness: 1, spacing: 0.12 }, e => { e.tip = 'bristle'; e.shapeDynamics.enabled = true; e.shapeDynamics.angle = dyn({ control: 'direction' }); }),
  X('Wash', 'Wet Media', { size: 120, hardness: 0.2, flow: 0.3, spacing: 0.1 }, e => { e.transfer.enabled = true; e.transfer.flow = dyn({ jitter: 0.5 }); e.colorDynamics.enabled = true; e.colorDynamics.brightnessJitter = 0.05; }),
  X('Spatter', 'Special Effects', { size: 70, hardness: 1, spacing: 0.9 }, e => { e.tip = 'spatter'; e.shapeDynamics.enabled = true; e.shapeDynamics.size = dyn({ jitter: 0.6, minimum: 0.2 }); e.shapeDynamics.angle = dyn({ jitter: 1 }); e.scattering.enabled = true; e.scattering.scatter = dyn({ jitter: 1.5 }); e.scattering.bothAxes = true; }),
  X('Star scatter', 'Special Effects', { size: 24, hardness: 1, spacing: 1 }, e => { e.tip = 'star'; e.shapeDynamics.enabled = true; e.shapeDynamics.size = dyn({ jitter: 0.7, minimum: 0.2 }); e.shapeDynamics.angle = dyn({ jitter: 1 }); e.scattering.enabled = true; e.scattering.scatter = dyn({ jitter: 3 }); e.scattering.bothAxes = true; e.scattering.count = 3; e.colorDynamics.enabled = true; e.colorDynamics.hueJitter = 0.3; e.colorDynamics.saturationJitter = 0.2; }),
  X('Leaves', 'Special Effects', { size: 40, hardness: 1, spacing: 0.6 }, e => { e.tip = 'leaf'; e.shapeDynamics.enabled = true; e.shapeDynamics.angle = dyn({ control: 'direction', jitter: 0.3 }); e.shapeDynamics.size = dyn({ jitter: 0.4, minimum: 0.4 }); e.scattering.enabled = true; e.scattering.scatter = dyn({ jitter: 1 }); e.colorDynamics.enabled = true; e.colorDynamics.hueJitter = 0.08; e.colorDynamics.brightnessJitter = 0.25; }),
  X('Sponge', 'Special Effects', { size: 80, hardness: 1, spacing: 0.35, flow: 0.7 }, e => { e.tip = 'sponge'; e.shapeDynamics.enabled = true; e.shapeDynamics.angle = dyn({ jitter: 1 }); }),
];
BUILTIN_BRUSHES.push(...ENGINE_BRUSHES);
const BLENDS = new Set(['normal', 'multiply', 'screen', 'overlay', 'soft-light', 'hard-light', 'darken', 'lighten', 'color-dodge', 'color-burn', 'difference', 'exclusion', 'hue', 'saturation', 'color', 'luminosity']);
const num = (v: unknown, lo: number, hi: number, d: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : d);
export function cleanPreset(raw: unknown): BrushPreset | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>; const name = typeof r.name === 'string' ? r.name.trim().slice(0, 40) : ''; if (!name) return null;
  return { name, size: num(r.size, 1, 1000, 40), hardness: num(r.hardness, 0, 1, 0.7), opacity: num(r.opacity, 0.05, 1, 1), flow: num(r.flow, 0.02, 1, 1), spacing: num(r.spacing, 0.05, 1.5, 0.15), roundness: num(r.roundness, 0.05, 1, 1), angle: num(r.angle, 0, 180, 0),
    blend: (typeof r.blend === 'string' && BLENDS.has(r.blend) ? r.blend : 'normal') as BlendMode, stabilization: num(r.stabilization, 0, 0.95, 0), pressure: r.pressure === true, ...(r.pressureOpacity === true ? { pressureOpacity: true } : {}),
    ...(typeof r.group === 'string' ? { group: r.group.trim().slice(0, 30) } : {}), ...(r.bx && typeof r.bx === 'object' ? { bx: extrasToJson(extrasFromJson(r.bx)) } : {}) };
}
export const serializePresets = (list: BrushPreset[]): string => JSON.stringify({ app: 'local-ai-image-studio', kind: 'brush-presets', version: 1, presets: list }, null, 2);
/** Parses an exported file. Returns the valid presets and how many entries were skipped; throws a readable error for a wrong file. */
export function parsePresets(text: string): { presets: BrushPreset[]; skipped: number } {
  let j: unknown; try { j = JSON.parse(text); } catch { throw new Error('This is not a brush preset file.'); }
  const o = j as { kind?: unknown; version?: unknown; presets?: unknown };
  if (!o || o.kind !== 'brush-presets' || !Array.isArray(o.presets)) throw new Error('This is not a brush preset file from this app.');
  if (typeof o.version === 'number' && o.version > 1) throw new Error('This preset file was made by a newer version of the app.');
  const presets: BrushPreset[] = []; let skipped = 0;
  for (const p of o.presets.slice(0, 200)) { const c = cleanPreset(p); if (c) presets.push(c); else skipped++; }
  return { presets, skipped };
}
