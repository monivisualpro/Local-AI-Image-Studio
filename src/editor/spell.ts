/** Spell checking for text layers (English). Pure helpers here; the dictionary is loaded on first use. */
export interface SpellChecker { correct(w: string): boolean; suggest(w: string): string[]; add(w: string): void }
export interface Miss { layer: number; start: number; word: string }

const PERSONAL = 'personalDictionary';
export function getPersonal(): string[] { try { const v = JSON.parse(localStorage.getItem(PERSONAL) || '[]'); return Array.isArray(v) ? v.filter(x => typeof x === 'string').slice(0, 5000) : []; } catch { return []; } }
export function addPersonal(w: string) { const l = getPersonal(); if (!l.includes(w)) l.push(w); try { localStorage.setItem(PERSONAL, JSON.stringify(l)); } catch { /* storage blocked: applies until reload */ } }

let loading: Promise<SpellChecker> | null = null;
/** Loads nspell and the bundled en_US dictionary once. */
export function loadChecker(): Promise<SpellChecker> {
  return (loading ??= (async () => {
    const [{ default: nspell }, aff, dic] = await Promise.all([import('nspell'), import('../assets/dict-en/index.aff?raw'), import('../assets/dict-en/index.dic?raw')]);
    const sp = nspell(aff.default, dic.default);
    for (const w of getPersonal()) sp.add(w);
    return { correct: (w: string) => sp.correct(w), suggest: (w: string) => sp.suggest(w), add: (w: string) => { sp.add(w); } };
  })().catch(e => { loading = null; throw e; }));
}

/** Words in the text with their start offsets. Letters and inner apostrophes only; the *word* highlight marks are skipped. */
export function words(text: string): { start: number; word: string }[] {
  const out: { start: number; word: string }[] = [], re = /[\p{L}][\p{L}'’]*/gu; let m: RegExpExecArray | null;
  while ((m = re.exec(text))) out.push({ start: m.index, word: m[0].replace(/['’]+$/, '') });
  return out;
}
/** Words worth checking: not one letter, not ALL CAPS acronyms, nothing with digits next to it. */
function skip(text: string, w: { start: number; word: string }): boolean {
  if (w.word.length < 2) return true;
  if (w.word === w.word.toUpperCase() && /\p{L}/u.test(w.word) && w.word.length <= 6) return true;
  const before = text[w.start - 1], after = text[w.start + w.word.length];
  return /\d/.test(before ?? '') || /\d/.test(after ?? '') || before === '@' || before === '#';
}
export function findMisses(sp: Pick<SpellChecker, 'correct'>, texts: string[]): Miss[] {
  const out: Miss[] = [];
  texts.forEach((t, layer) => { for (const w of words(t)) if (!skip(t, w) && !sp.correct(w.word.replace(/’/g, "'"))) out.push({ layer, start: w.start, word: w.word }); });
  return out;
}
/** Replaces the word at `start` if it is still there; returns the new text and the length change. */
export function replaceAt(text: string, start: number, word: string, to: string): { text: string; delta: number } | null {
  if (text.slice(start, start + word.length) !== word) return null;
  return { text: text.slice(0, start) + to + text.slice(start + word.length), delta: to.length - word.length };
}
