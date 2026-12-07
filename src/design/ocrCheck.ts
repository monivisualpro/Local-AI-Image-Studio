/** Compares the text you asked for with what a text-recognition pass reads back from the finished picture.
 *  A word is "ok" if the recognised text contains it (ignoring case, punctuation, Arabic diacritics and tatweel), "close" if a recognised
 *  word is within a small edit distance (a likely misspelling OR a recognition slip), "missing" otherwise. It cannot tell a misspelled
 *  word from a word the recogniser misread, so "close" and "missing" are things to LOOK at, not proof of a mistake. Pure. */
export type WordState = 'ok' | 'close' | 'missing';
export interface WordResult { expected: string; state: WordState; found?: string }
export interface BlockResult { text: string; words: WordResult[]; score: number }
export interface OcrReport { blocks: BlockResult[]; score: number; checked: number; problems: number }

/** Strip highlight marks and style tags ([b], [color=#fff] ...), then normalise. */
export function stripMarkup(s: string): string { return s.replace(/\[\/?(?:b|i|u|s|sup|sub|color|size|shift|track|hs|vs|font)(?:=[^\]]*)?\]/gi, '').replace(/\*/g, ''); }
export function normalizeWord(w: string): string {
  return w.normalize('NFKC').replace(/[ً-ٰٟۖ-ۭـ]/g, '')          // Arabic marks and tatweel
    .replace(/[یى]/g, 'ي').replace(/[ک]/g, 'ك').replace(/[ہھة]/g, 'ه')   // Persian/Urdu letter variants -> base Arabic letters
    .replace(/[۰-۹]/g, d => String(d.charCodeAt(0) - 0x06F0)).replace(/[٠-٩]/g, d => String(d.charCodeAt(0) - 0x0660))   // digits
    .toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');
}
export const tokens = (s: string) => stripMarkup(s).split(/\s+/).map(normalizeWord).filter(Boolean);
export function editDistance(a: string, b: string): number {
  if (a === b) return 0; const m = [...a], n = [...b]; if (!m.length) return n.length; if (!n.length) return m.length;
  let prev = Array.from({ length: n.length + 1 }, (_, i) => i), prev2 = prev;
  for (let i = 1; i <= m.length; i++) {
    const cur = [i];
    for (let j = 1; j <= n.length; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (m[i - 1] === n[j - 1] ? 0 : 1));
      if (i > 1 && j > 1 && m[i - 1] === n[j - 2] && m[i - 2] === n[j - 1]) cur[j] = Math.min(cur[j], prev2[j - 2] + 1);   // swapped neighbours count as one slip
    }
    prev2 = prev; prev = cur;
  }
  return prev[n.length];
}
const allowed = (len: number) => (len <= 3 ? 0 : len <= 6 ? 1 : 2);   // near-miss tolerance grows with word length; very short words must match exactly

export function checkText(expectedBlocks: string[], recognized: string): OcrReport {
  const seen = tokens(recognized), seenSet = new Set(seen), joined = seen.join('');
  const blocks: BlockResult[] = [];
  let checked = 0, bad = 0, okCount = 0;
  for (const raw of expectedBlocks) {
    const exp = stripMarkup(raw).split(/\s+/).filter(w => normalizeWord(w));
    if (!exp.length) continue;
    const words: WordResult[] = exp.map(orig => {
      const w = normalizeWord(orig);
      if (seenSet.has(w) || (w.length >= 4 && joined.includes(w))) return { expected: orig, state: 'ok' as const };   // also finds a word the recogniser glued to its neighbour
      let best = '', bd = Infinity;
      for (const s of seen) { const d = editDistance(w, s); if (d < bd) { bd = d; best = s; } }
      return bd <= allowed(w.length) ? { expected: orig, state: 'close' as const, found: best } : { expected: orig, state: 'missing' as const };
    });
    const ok = words.filter(w => w.state === 'ok').length; checked += words.length; okCount += ok; bad += words.length - ok;
    blocks.push({ text: stripMarkup(raw).trim(), words, score: ok / words.length });
  }
  return { blocks, score: checked ? okCount / checked : 1, checked, problems: bad };
}
/** Which OCR language(s) fit the requested text. */
export function ocrLangFor(texts: string[]): string {
  const all = texts.map(stripMarkup).join(' ');
  const arabic = /[؀-ۿ]/.test(all), latin = /[A-Za-z]/.test(all), hindi = /[ऀ-ॿ]/.test(all);
  const urduOnly = /[ٹڈڑںھہےیپچژکگ]/.test(all);      // letters Arabic lacks (Persian shares some, but only Urdu data is shipped)
  const langs: string[] = [];
  if (hindi) langs.push('hin');
  if (arabic) langs.push(urduOnly ? 'urd' : 'ara');
  if (latin || !langs.length) langs.push('eng');
  return langs.join('+');
}
