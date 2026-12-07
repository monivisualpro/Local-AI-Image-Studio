/** Character-level model of the style-tag text format, used by the Character panel's visual text box. Pure, unit tested. */
import { parseMarkup, type RunStyle } from './textLayout.ts';

/** Style keys that carry a value (open tag [key=value], close tag [/key]). */
const VALS = ['size', 'shift', 'track', 'hs', 'vs', 'font'] as const;
export interface RChar { c: string; st: RunStyle; accent: boolean }
const sameStyle = (a: RunStyle, b: RunStyle) => a.bold === b.bold && a.italic === b.italic && a.underline === b.underline && a.strike === b.strike && a.color === b.color && a.size === b.size && a.sup === b.sup && a.sub === b.sub && a.shift === b.shift && a.track === b.track && a.hs === b.hs && a.vs === b.vs && a.font === b.font;

export function toChars(text: string): RChar[] {
  const out: RChar[] = [];
  for (const seg of parseMarkup(text)) for (const c of seg.text) out.push({ c, st: { ...(seg.style ?? {}) }, accent: seg.accent });
  return out;
}
/** Writes the characters back as text with the fewest tags. A literal `*` or `[` that could be misread is not produced by this editor's own edits, so round trips stay stable. */
export function fromChars(chars: RChar[]): string {
  let out = '', cur: RunStyle = {}, accent = false;
  const flags: [keyof RunStyle, string][] = [['bold', 'b'], ['italic', 'i'], ['underline', 'u'], ['strike', 's'], ['sup', 'sup'], ['sub', 'sub']];
  for (const ch of chars) {
    if (!sameStyle(cur, ch.st)) {
      for (const [k, t] of flags) if (cur[k] && !ch.st[k]) out += `[/${t}]`;
      if (cur.color && cur.color !== ch.st.color) out += '[/color]';
      for (const k of VALS) if (cur[k] !== undefined && cur[k] !== ch.st[k]) out += `[/${k}]`;
      for (const [k, t] of flags) if (!cur[k] && ch.st[k]) out += `[${t}]`;
      if (ch.st.color && ch.st.color !== cur.color) out += `[color=${ch.st.color}]`;
      for (const k of VALS) if (ch.st[k] !== undefined && ch.st[k] !== cur[k]) out += `[${k}=${ch.st[k]}]`;
      cur = ch.st;
    }
    if (ch.accent !== accent) { out += '*'; accent = ch.accent; }
    out += ch.c;
  }
  for (const [k, t] of flags) if (cur[k]) out += `[/${t}]`;
  if (cur.color) out += '[/color]';
  for (const k of VALS) if (cur[k] !== undefined) out += `[/${k}]`;
  if (accent) out += '*';
  return out;
}
export const plainOf = (chars: RChar[]) => chars.map(c => c.c).join('');

/** Applies a style change to characters [a, b). Boolean styles toggle: if every character already has it, it is removed. */
export function applyStyle(chars: RChar[], a: number, b: number, patch: Partial<RunStyle>): RChar[] {
  const lo = Math.max(0, Math.min(a, b)), hi = Math.min(chars.length, Math.max(a, b));
  const slice = chars.slice(lo, hi); if (!slice.length) return chars;
  const next: Partial<RunStyle> = { ...patch };
  for (const k of ['bold', 'italic', 'underline', 'strike', 'sup', 'sub'] as const) if (patch[k] && slice.every(ch => ch.st[k])) next[k] = undefined;
  if (patch.sup && next.sup) next.sub = undefined; if (patch.sub && next.sub) next.sup = undefined;   // super and subscript exclude each other
  for (const k of VALS) if (patch[k] !== undefined && slice.every(ch => ch.st[k] === patch[k])) (next as Record<string, unknown>)[k] = undefined;   // choosing the same value again clears it
  return chars.map((ch, i) => {
    if (i < lo || i >= hi) return ch;
    const st = { ...ch.st };
    for (const [k, v] of Object.entries(next)) { if (v === undefined) delete (st as Record<string, unknown>)[k]; else (st as Record<string, unknown>)[k] = v; }
    return { ...ch, st };
  });
}
/** Reflects typing: the changed middle part is replaced, inserted characters take the style of the character before them. */
export function editChars(chars: RChar[], newPlain: string): RChar[] {
  const old = plainOf(chars); if (old === newPlain) return chars;
  const a = [...old], b = [...newPlain];
  let p = 0; while (p < a.length && p < b.length && a[p] === b[p]) p++;
  let s = 0; while (s < a.length - p && s < b.length - p && a[a.length - 1 - s] === b[b.length - 1 - s]) s++;
  const src = chars[Math.max(0, p - 1)] ?? chars[0];
  const ins = b.slice(p, b.length - s).map(c => ({ c, st: { ...(src?.st ?? {}) }, accent: src?.accent ?? false }));
  return [...chars.slice(0, p), ...ins, ...chars.slice(chars.length - s)];
}
export const clearStyles = (chars: RChar[]): RChar[] => chars.map(ch => ({ ...ch, st: {} }));
