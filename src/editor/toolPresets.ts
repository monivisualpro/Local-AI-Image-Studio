/** Tool presets: a named copy of one tool's settings (everything except the two paint colours). Saved in this app. */
export interface ToolPreset { name: string; tool: string; opt: Record<string, string | number | boolean> }
const KEY = 'toolPresets', SKIP = new Set(['fg', 'bg']);
export function cleanPresets(raw: unknown): ToolPreset[] {
  if (!Array.isArray(raw)) return []; const out: ToolPreset[] = [], seen = new Set<string>();
  for (const r of raw.slice(0, 200)) {
    if (!r || typeof r !== 'object') continue; const o = r as Record<string, unknown>, name = typeof o.name === 'string' ? o.name.trim().slice(0, 60) : '';
    if (!name || seen.has(name.toLowerCase()) || typeof o.tool !== 'string' || !o.tool || o.tool.length > 40 || !o.opt || typeof o.opt !== 'object') continue;
    const opt: ToolPreset['opt'] = {}; for (const [k, v] of Object.entries(o.opt as Record<string, unknown>).slice(0, 200)) if (!SKIP.has(k) && k.length < 40 && (typeof v === 'string' && v.length < 200 || typeof v === 'boolean' || typeof v === 'number' && Number.isFinite(v))) opt[k] = v as never;
    seen.add(name.toLowerCase()); out.push({ name, tool: o.tool, opt });
  }
  return out;
}
export function makePreset(name: string, tool: string, opt: Record<string, unknown>): ToolPreset | null {
  const n = name.trim().slice(0, 60); if (!n) return null; return cleanPresets([{ name: n, tool, opt }])[0] ?? null;
}
/** Settings from the preset that the current options really have, with the same kind of value (so an old preset can never add or break a setting). */
export function applicable(p: ToolPreset, current: Record<string, unknown>): Record<string, string | number | boolean> {
  const out: Record<string, string | number | boolean> = {}; for (const [k, v] of Object.entries(p.opt)) if (k in current && typeof current[k] === typeof v) out[k] = v; return out;
}
export function addPreset(list: ToolPreset[], p: ToolPreset): ToolPreset[] { return [...list.filter(x => x.name.toLowerCase() !== p.name.toLowerCase()), p]; }
export function loadPresets(): ToolPreset[] { try { return cleanPresets(JSON.parse(localStorage.getItem(KEY) || '[]')); } catch { return []; } }
export function savePresets(l: ToolPreset[]) { try { localStorage.setItem(KEY, JSON.stringify(l)); } catch { /* storage blocked */ } }
