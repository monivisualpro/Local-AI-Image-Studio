/** Character and Paragraph styles, default type style, glyph sets and missing-font detection. Pure (storage access is guarded). */
export type StyleKind = 'char' | 'para';
export interface TypeStyle { name: string; values: Record<string, string | number | boolean | null> }
export interface StyleLib { char: TypeStyle[]; para: TypeStyle[]; defChar?: TypeStyle; defPara?: TypeStyle }
export const CHAR_KEYS = ['fontId', 'customFont', 'bold', 'italic', 'size', 'letterSpacing', 'uppercase', 'smallCaps', 'underline', 'strike', 'opacity'] as const;
export const PARA_KEYS = ['align', 'dir', 'lineHeight', 'firstIndent', 'leftIndent', 'rightIndent', 'spaceBefore', 'spaceAfter'] as const;
interface T { [k: string]: unknown; fx?: { color?: string; accent?: string } }
const keysOf = (k: StyleKind) => (k === 'char' ? CHAR_KEYS : PARA_KEYS) as readonly string[];
export const cleanStyleName = (s: unknown) => String(s ?? '').replace(/[^\p{L}\p{N} _-]/gu, '').trim().slice(0, 40);
/** The values of one text layer that belong to the style kind (character styles include the text and accent colours). */
export function captureStyle(t: T, kind: StyleKind, name: string): TypeStyle {
  const values: TypeStyle['values'] = {};
  for (const k of keysOf(kind)) { const v = t[k]; if (v === undefined) continue; if (v === null || ['string', 'number', 'boolean'].includes(typeof v)) values[k] = v as string | number | boolean | null; }
  if (kind === 'char' && t.fx) { if (typeof t.fx.color === 'string') values['fx.color'] = t.fx.color; if (typeof t.fx.accent === 'string') values['fx.accent'] = t.fx.accent; }
  return { name, values };
}
/** Writes the style onto the text layer in place; returns how many properties changed. */
export function applyStyleTo(t: T, style: TypeStyle, kind: StyleKind): number {
  let changed = 0; const ok = keysOf(kind);
  for (const [k, v] of Object.entries(style.values)) {
    if (k === 'fx.color' || k === 'fx.accent') { if (kind !== 'char' || !t.fx || typeof v !== 'string' || !/^#[0-9a-f]{6}$/i.test(v)) continue; const f = k.slice(3) as 'color' | 'accent'; if (t.fx[f] !== v) { t.fx[f] = v; changed++; } continue; }
    if (!ok.includes(k)) continue; if (t[k] !== v) { t[k] = v; changed++; }
  }
  return changed;
}
export function sanitizeLib(raw: unknown): StyleLib {
  const clean = (arr: unknown, kind: StyleKind): TypeStyle[] => {
    if (!Array.isArray(arr)) return []; const out: TypeStyle[] = [], seen = new Set<string>(), ok = keysOf(kind);
    for (const r of arr.slice(0, 200)) { if (!r || typeof r !== 'object') continue; const name = cleanStyleName((r as TypeStyle).name); if (!name || seen.has(name.toLowerCase())) continue;
      const values: TypeStyle['values'] = {}; for (const [k, v] of Object.entries(((r as TypeStyle).values ?? {}) as Record<string, unknown>)) if ((ok.includes(k) || (kind === 'char' && (k === 'fx.color' || k === 'fx.accent'))) && (v === null || ['string', 'number', 'boolean'].includes(typeof v))) values[k] = v as string | number | boolean | null;
      seen.add(name.toLowerCase()); out.push({ name, values }); }
    return out;
  };
  const o = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>, one = (v: unknown, kind: StyleKind) => clean([v], kind)[0];
  return { char: clean(o.char, 'char'), para: clean(o.para, 'para'), defChar: one(o.defChar, 'char'), defPara: one(o.defPara, 'para') };
}
export function uniqueStyleName(list: TypeStyle[], base: string) { const have = new Set(list.map(s => s.name.toLowerCase())); const b = cleanStyleName(base) || 'Style'; if (!have.has(b.toLowerCase())) return b; for (let i = 2; ; i++) if (!have.has(`${b} ${i}`.toLowerCase())) return `${b} ${i}`; }
const KEY = 'typeStyleLibrary';
export function loadLib(): StyleLib { try { return sanitizeLib(JSON.parse(localStorage.getItem(KEY) || '{}')); } catch { return { char: [], para: [] }; } }
export function saveLib(l: StyleLib): void { try { localStorage.setItem(KEY, JSON.stringify(l)); } catch { /* storage blocked: styles last for this session only */ } }
/** Fonts a text layer asks for that this app cannot find: uploaded fonts that are not loaded and catalogue ids that no longer exist. System fonts typed by name cannot be checked. */
export function missingFont(fontId: string, known: Set<string>): boolean {
  if (fontId === 'auto' || fontId === 'custom') return false; return !known.has(fontId);
}
export interface GlyphSet { id: string; label: string; ranges: [number, number][] }
export const GLYPH_SETS: GlyphSet[] = [
  { id: 'latin', label: 'Latin', ranges: [[0x41, 0x5a], [0x61, 0x7a], [0x30, 0x39], [0xc0, 0xff]] },
  { id: 'latinx', label: 'Latin extended', ranges: [[0x100, 0x17f]] },
  { id: 'punct', label: 'Punctuation and marks', ranges: [[0x21, 0x2f], [0x3a, 0x40], [0x5b, 0x60], [0x7b, 0x7e], [0xa1, 0xbf], [0x2010, 0x2027], [0x2030, 0x203a]] },
  { id: 'currency', label: 'Currency', ranges: [[0x20a0, 0x20bf], [0xa2, 0xa5]] },
  { id: 'math', label: 'Math and arrows', ranges: [[0xb1, 0xb1], [0xd7, 0xd7], [0xf7, 0xf7], [0x2190, 0x21ff], [0x2200, 0x2233], [0x2260, 0x2265]] },
  { id: 'arabic', label: 'Arabic and Urdu', ranges: [[0x621, 0x63a], [0x641, 0x64a], [0x660, 0x669], [0x679, 0x679], [0x67e, 0x67e], [0x686, 0x686], [0x688, 0x688], [0x691, 0x691], [0x698, 0x698], [0x6a9, 0x6a9], [0x6af, 0x6af], [0x6ba, 0x6ba], [0x6be, 0x6be], [0x6c1, 0x6c1], [0x6cc, 0x6cc], [0x6d2, 0x6d2], [0x6f0, 0x6f9]] },
  { id: 'devanagari', label: 'Devanagari (Hindi)', ranges: [[0x905, 0x939], [0x93e, 0x94d], [0x966, 0x96f]] },
  { id: 'greek', label: 'Greek', ranges: [[0x391, 0x3a9], [0x3b1, 0x3c9]] },
  { id: 'cyrillic', label: 'Cyrillic', ranges: [[0x410, 0x44f]] },
  { id: 'symbols', label: 'Symbols', ranges: [[0x2022, 0x2022], [0x2605, 0x2606], [0x2713, 0x2714], [0x2715, 0x2716], [0x2764, 0x2764], [0x266a, 0x266b], [0xa9, 0xa9], [0xae, 0xae], [0x2122, 0x2122], [0xb0, 0xb0]] },
];
export function glyphsOf(set: GlyphSet): string[] { const out: string[] = []; for (const [a, b] of set.ranges) for (let c = a; c <= b; c++) out.push(String.fromCodePoint(c)); return [...new Set(out)]; }
/** Default type style: what new text layers start with (saved from a text layer with Type > Save Default Type Styles). */
export function defaultTypeOver(lib: StyleLib = loadLib()): Record<string, string | number | boolean | null> {
  const o: Record<string, string | number | boolean | null> = {};
  for (const s of [lib.defChar, lib.defPara]) if (s) for (const [k, v] of Object.entries(s.values)) if (!k.startsWith('fx.')) o[k] = v;
  return o;
}
export const PREVIEW_SIZES = [['small', 'Small', 11], ['medium', 'Medium', 14], ['large', 'Large', 18], ['xl', 'Extra Large', 24], ['huge', 'Huge', 32]] as const;
const PKEY = 'fontPreviewSize';
export function getPreviewPx(): number { try { const id = localStorage.getItem(PKEY); return PREVIEW_SIZES.find(p => p[0] === id)?.[2] ?? 0; } catch { return 0; } }
export function setPreview(id: string): boolean { const p = PREVIEW_SIZES.find(x => x[0] === id); if (!p) return false; try { localStorage.setItem(PKEY, id); } catch { /* storage blocked */ } return true; }
