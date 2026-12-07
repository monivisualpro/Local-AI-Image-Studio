/** Prompt history with favourites. Pure helpers; storage is passed in. Newest first; favourites are never dropped by the size limit. */
export interface PromptEntry { text: string; negative: string; fav: boolean; ts: number }
export const HISTORY_KEY = 'studio.promptHistory';
export const MAX_RECENT = 40;
type Store = Pick<Storage, 'getItem' | 'setItem'>;

export function loadHistory(store?: Store): PromptEntry[] {
  try {
    const raw = JSON.parse((store ?? localStorage).getItem(HISTORY_KEY) || '[]');
    return Array.isArray(raw) ? raw.filter(e => e && typeof e.text === 'string' && e.text.trim()).map(e => ({ text: e.text, negative: typeof e.negative === 'string' ? e.negative : '', fav: e.fav === true, ts: Number(e.ts) || 0 })) : [];
  } catch { return []; }
}
export function saveHistory(list: PromptEntry[], store?: Store) { try { (store ?? localStorage).setItem(HISTORY_KEY, JSON.stringify(list)); } catch { /* storage blocked */ } }
/** Adds a prompt at the top. The same text again moves up (keeping its star). Empty prompts are ignored. */
export function addPrompt(list: PromptEntry[], text: string, negative = '', now = Date.now()): PromptEntry[] {
  const t = text.trim(); if (!t) return list;
  const old = list.find(e => e.text === t);
  const rest = list.filter(e => e.text !== t);
  const next = [{ text: t, negative: negative.trim(), fav: old?.fav ?? false, ts: now }, ...rest];
  let recent = 0; return next.filter(e => e.fav || ++recent <= MAX_RECENT);
}
export const toggleFav = (list: PromptEntry[], text: string) => list.map(e => e.text === text ? { ...e, fav: !e.fav } : e);
export const removePrompt = (list: PromptEntry[], text: string) => list.filter(e => e.text !== text);
/** Favourites first, then the rest newest first; optional text filter (case-insensitive, all words must match). */
export function view(list: PromptEntry[], query = ''): PromptEntry[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  const hit = list.filter(e => words.every(w => e.text.toLowerCase().includes(w)));
  return [...hit.filter(e => e.fav), ...hit.filter(e => !e.fav)];
}
