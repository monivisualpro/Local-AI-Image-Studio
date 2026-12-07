/**
 * Smart filters: a layer keeps its own pixels and a list of filters that are re-run on them whenever it is drawn.
 * Filters can be switched off, edited or removed at any time; an optional filter mask (black = unfiltered, white = filtered)
 * limits the whole stack. Pure and Node-testable (tests/smartfx.test.mjs).
 */
import { runFilter, blendByMask, FILTER_LABEL, type FilterKind, type Img } from './filters.ts';
import { FILTER_DEFS } from './filterRegistry.ts';

export interface SmartFilter {
  id: string; label: string; on: boolean;
  kind: 'basic' | 'reg';            // basic = built-in filter by name, reg = filter from the registry
  key: string;                      // FilterKind or registry id
  amount: number;                   // basic filters
  vals: Record<string, number>;     // registry filter fields
  fg: [number, number, number]; bg: [number, number, number];   // colours the filter was applied with
}
export interface SmartFx { filters: SmartFilter[]; on: boolean }
export const newSmartFx = (): SmartFx => ({ filters: [], on: true });
let sid = 1;
export const makeBasicFilter = (key: FilterKind, amount: number): SmartFilter => ({ id: 'sf' + Date.now().toString(36) + sid++, label: FILTER_LABEL[key], on: true, kind: 'basic', key, amount, vals: {}, fg: [0, 0, 0], bg: [255, 255, 255] });
export function makeRegFilter(key: string, vals: Record<string, number>, fg: [number, number, number], bg: [number, number, number]): SmartFilter | null {
  const d = FILTER_DEFS.find(x => x.id === key); if (!d) return null;
  return { id: 'sf' + Date.now().toString(36) + sid++, label: d.title, on: true, kind: 'reg', key, amount: 1, vals: { ...vals }, fg, bg };
}
export const fieldsOf = (f: SmartFilter) => (f.kind === 'reg' ? FILTER_DEFS.find(d => d.id === f.key)?.fields ?? [] : []);
export const smartKey = (s?: SmartFx | null) => (s && s.on && s.filters.some(f => f.on) ? JSON.stringify(s.filters.filter(f => f.on).map(f => [f.key, f.amount, f.vals, f.fg, f.bg])) : '');

function runOne(f: SmartFilter, img: Img): Img {
  if (f.kind === 'basic') return runFilter(f.key as FilterKind, img, f.amount);
  const d = FILTER_DEFS.find(x => x.id === f.key); if (!d) return img;
  return d.run(img, f.vals, { fg: f.fg, bg: f.bg });
}
/** Runs every enabled filter in order, then limits the result by the filter mask (null = everywhere). */
export function runSmartStack(src: Img, s: SmartFx, fmask: Uint8Array | Uint8ClampedArray | null): Img {
  let cur: Img = { data: new Uint8ClampedArray(src.data), width: src.width, height: src.height };
  for (const f of s.filters) if (f.on) cur = runOne(f, cur);
  return fmask ? blendByMask(src, cur, fmask) : cur;
}
