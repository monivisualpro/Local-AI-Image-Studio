/** Layer Comps: named snapshots of every layer's visibility, position, transform, opacity and blend mode. Pure, Node-testable. */
export interface LayerState { visible: boolean; cx: number; cy: number; sx: number; sy: number; rot: number; opacity: number; blend: string }
export interface Comp { name: string; note: string; states: Record<string, LayerState> }
interface L { id: string; visible: boolean; cx: number; cy: number; sx: number; sy: number; rot: number; opacity: number; blend: string }
const num = (v: unknown, d: number) => (typeof v === 'number' && Number.isFinite(v) ? v : d);
export const captureStates = (layers: L[]): Record<string, LayerState> => Object.fromEntries(layers.map(l => [l.id, { visible: l.visible, cx: l.cx, cy: l.cy, sx: l.sx, sy: l.sy, rot: l.rot, opacity: l.opacity, blend: l.blend }]));
export const cleanCompName = (s: unknown) => String(s ?? '').replace(/[^\p{L}\p{N} _-]/gu, '').trim().slice(0, 60);
export function uniqueCompName(existing: string[], base: string) { const have = new Set(existing.map(s => s.toLowerCase())); const b = cleanCompName(base) || 'Layer Comp'; if (!have.has(b.toLowerCase())) return b; for (let i = 2; ; i++) if (!have.has(`${b} ${i}`.toLowerCase())) return `${b} ${i}`; }
export function sanitizeComps(raw: unknown): Comp[] {
  if (!Array.isArray(raw)) return []; const out: Comp[] = [], seen = new Set<string>();
  for (const r of raw.slice(0, 200)) {
    if (!r || typeof r !== 'object') continue; const o = r as { name?: unknown; note?: unknown; states?: unknown }, name = cleanCompName(o.name); if (!name || seen.has(name.toLowerCase()) || !o.states || typeof o.states !== 'object') continue;
    const states: Record<string, LayerState> = {};
    for (const [id, v] of Object.entries(o.states as Record<string, Record<string, unknown>>).slice(0, 5000)) if (v && typeof v === 'object') states[id] = { visible: Boolean(v.visible), cx: num(v.cx, 0), cy: num(v.cy, 0), sx: num(v.sx, 1), sy: num(v.sy, 1), rot: num(v.rot, 0), opacity: Math.min(1, Math.max(0, num(v.opacity, 1))), blend: typeof v.blend === 'string' ? v.blend.slice(0, 40) : 'normal' };
    seen.add(name.toLowerCase()); out.push({ name, note: String(o.note ?? '').slice(0, 200), states });
  }
  return out;
}
/** Applies a comp to layers in place. Layers that did not exist when the comp was saved are left alone; saved layers that were deleted are counted. */
export function applyComp(comp: Comp, layers: L[]): { changed: number; untouched: number; missing: number } {
  let changed = 0, untouched = 0; const ids = new Set(layers.map(l => l.id));
  for (const l of layers) {
    const s = comp.states[l.id]; if (!s) { untouched++; continue; }
    if (l.visible !== s.visible || l.cx !== s.cx || l.cy !== s.cy || l.sx !== s.sx || l.sy !== s.sy || l.rot !== s.rot || l.opacity !== s.opacity || l.blend !== s.blend) changed++;
    Object.assign(l, s);
  }
  return { changed, untouched, missing: Object.keys(comp.states).filter(id => !ids.has(id)).length };
}
