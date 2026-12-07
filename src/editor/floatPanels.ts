/** Floating panels: a panel taken out of its dock and shown as a window over the editor (optionally in its own OS window). Pure logic. */
export interface FloatPanel { id: string; x: number; y: number; w: number; h: number; detached?: boolean }
export const FLOAT_LIMITS = { minW: 200, minH: 120, maxW: 900, maxH: 900, max: 8 } as const;
const num = (v: unknown, d: number) => (typeof v === 'number' && Number.isFinite(v) ? v : d);
const clampN = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

/** Keeps a window fully reachable: its title bar stays inside the viewport. */
export function fit(f: FloatPanel, vw: number, vh: number): FloatPanel {
  const w = Math.round(clampN(f.w, FLOAT_LIMITS.minW, Math.min(FLOAT_LIMITS.maxW, Math.max(FLOAT_LIMITS.minW, vw)))), h = Math.round(clampN(f.h, FLOAT_LIMITS.minH, Math.min(FLOAT_LIMITS.maxH, Math.max(FLOAT_LIMITS.minH, vh))));
  return { ...f, w, h, x: Math.round(clampN(f.x, 0, Math.max(0, vw - 80))), y: Math.round(clampN(f.y, 0, Math.max(0, vh - 32))) };
}
/** Floats a panel at a point (the pointer position when it was dragged out). The newest window is last, so it draws on top. */
export function floatPanel(list: FloatPanel[], id: string, at: { x: number; y: number }, vw: number, vh: number, size = { w: 300, h: 360 }): FloatPanel[] {
  const rest = list.filter(f => f.id !== id), old = list.find(f => f.id === id);
  const next = fit({ id, x: at.x - 40, y: at.y - 12, w: old?.w ?? size.w, h: old?.h ?? size.h, detached: old?.detached }, vw, vh);
  return [...rest, next].slice(-FLOAT_LIMITS.max);
}
export const dockPanelBack = (list: FloatPanel[], id: string): FloatPanel[] => list.filter(f => f.id !== id);
export const bringToFront = (list: FloatPanel[], id: string): FloatPanel[] => { const f = list.find(x => x.id === id); return !f || list[list.length - 1] === f ? list : [...list.filter(x => x !== f), f]; };
export function updateFloat(list: FloatPanel[], id: string, patch: Partial<Omit<FloatPanel, 'id'>>, vw: number, vh: number): FloatPanel[] {
  return list.map(f => (f.id === id ? fit({ ...f, ...patch }, vw, vh) : f));
}
export const setDetached = (list: FloatPanel[], id: string, detached: boolean): FloatPanel[] => list.map(f => (f.id === id ? { ...f, detached } : f));
/** Saved data -> valid list: known ids only, one window per panel, numbers clamped, at most 8. Detached windows come back as in-page windows (the OS window is not restored). */
export function cleanFloats(raw: unknown, isId: (v: unknown) => boolean): FloatPanel[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>(), out: FloatPanel[] = [];
  for (const r of raw) {
    if (!r || typeof r !== 'object') continue;
    const o = r as Record<string, unknown>; if (!isId(o.id) || seen.has(o.id as string)) continue; seen.add(o.id as string);
    out.push({ id: o.id as string, x: Math.round(clampN(num(o.x, 80), 0, 5000)), y: Math.round(clampN(num(o.y, 80), 0, 5000)), w: Math.round(clampN(num(o.w, 300), FLOAT_LIMITS.minW, FLOAT_LIMITS.maxW)), h: Math.round(clampN(num(o.h, 360), FLOAT_LIMITS.minH, FLOAT_LIMITS.maxH)) });
  }
  return out.slice(-FLOAT_LIMITS.max);
}
