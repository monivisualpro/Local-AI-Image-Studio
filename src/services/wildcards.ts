/** Prompt wildcards. `{red|blue|green}` picks one option; `__name__` picks a random line from the user's list called "name".
 *  Lines may themselves contain `{a|b}` and `__other__` (up to 3 levels). Deterministic for a given seed. Pure. */
export type WildcardLists = Record<string, string[]>;
export const NAME_RE = /^[a-z0-9][a-z0-9_-]{0,31}$/i;
const MAX_DEPTH = 3, MAX_OUT = 8000;

/** Small seeded generator (mulberry32). */
export function rngFrom(seed: number) { let a = (seed >>> 0) || 1; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

export function hasWildcards(s: string) { return /\{[^{}]*\|[^{}]*\}|__[a-z0-9][a-z0-9_-]*__/i.test(s); }
/** Names used by `__name__` in the text that are not defined. */
export function missingLists(s: string, lists: WildcardLists): string[] {
  const out = new Set<string>(); for (const m of s.matchAll(/__([a-z0-9][a-z0-9_-]*)__/gi)) { const n = m[1].toLowerCase(); if (!(lists[n]?.length)) out.add(n); } return [...out];
}
export function expand(text: string, lists: WildcardLists, rng: () => number, depth = 0): string {
  let s = text;
  s = s.replace(/\{([^{}]*)\}/g, (all, body: string) => { if (!body.includes('|')) return all; const opts = body.split('|').map(o => o.trim()); return opts[Math.floor(rng() * opts.length)]; });
  s = s.replace(/__([a-z0-9][a-z0-9_-]*)__/gi, (all, name: string) => {
    const l = lists[name.toLowerCase()]; if (!l?.length) throw new Error(`Unknown wildcard __${name}__. Add a list with that name or remove it.`);
    const pick = l[Math.floor(rng() * l.length)];
    return depth < MAX_DEPTH ? expand(pick, lists, rng, depth + 1) : pick;
  });
  if (s.length > MAX_OUT) throw new Error('The expanded prompt is too long.');
  return s;
}
/** Lists as the user types them: name + one option per line (blank lines ignored). */
export const parseLines = (text: string) => text.split(/\r?\n/).map(l => l.trim()).filter(Boolean).slice(0, 500);

export const WILDCARD_KEY = 'studio.wildcards';
type Store = Pick<Storage, 'getItem' | 'setItem'>;
export function loadLists(store?: Store): WildcardLists {
  try {
    const raw = JSON.parse((store ?? localStorage).getItem(WILDCARD_KEY) || '{}'); const out: WildcardLists = {};
    if (raw && typeof raw === 'object') for (const [k, v] of Object.entries(raw)) if (NAME_RE.test(k) && Array.isArray(v)) out[k.toLowerCase()] = v.filter(x => typeof x === 'string' && x.trim()).slice(0, 500);
    return out;
  } catch { return {}; }
}
export function saveLists(l: WildcardLists, store?: Store) { try { (store ?? localStorage).setItem(WILDCARD_KEY, JSON.stringify(l)); } catch { /* storage blocked */ } }
