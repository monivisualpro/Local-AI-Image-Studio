/** OpenType features for a text layer (Type > OpenType). Pure helpers; the browser part lives in fonts.ts. */
export interface FeatureDef { tag: string; label: string }
/** Plain on/off features, in the order of the Type > OpenType menu. */
export const OT_TOGGLES: FeatureDef[] = [
  { tag: 'liga', label: 'Standard Ligatures' }, { tag: 'calt', label: 'Contextual Alternates' }, { tag: 'dlig', label: 'Discretionary Ligatures' },
  { tag: 'swsh', label: 'Swash' }, { tag: 'onum', label: 'Oldstyle' }, { tag: 'salt', label: 'Stylistic Alternates' },
  { tag: 'titl', label: 'Titling Alternates' }, { tag: 'ornm', label: 'Ornaments' }, { tag: 'ordn', label: 'Ordinals' }, { tag: 'frac', label: 'Fractions' },
];
export const SS_TAGS = Array.from({ length: 20 }, (_, i) => `ss${String(i + 1).padStart(2, '0')}`);
/** Numeral styles: figure style (lnum/onum) and spacing (pnum/tnum) combine. */
export const NUMERAL_STYLES: { id: string; label: string; tags: string[] }[] = [
  { id: 'default', label: 'Default', tags: [] }, { id: 'lining', label: 'Lining', tags: ['lnum'] }, { id: 'oldstyle', label: 'Oldstyle', tags: ['onum'] },
  { id: 'proportional', label: 'Proportional', tags: ['pnum'] }, { id: 'tabular', label: 'Tabular', tags: ['tnum'] },
  { id: 'prop-lining', label: 'Proportional Lining', tags: ['pnum', 'lnum'] }, { id: 'tab-lining', label: 'Tabular Lining', tags: ['tnum', 'lnum'] },
  { id: 'prop-oldstyle', label: 'Proportional Oldstyle', tags: ['pnum', 'onum'] }, { id: 'tab-oldstyle', label: 'Tabular Oldstyle', tags: ['tnum', 'onum'] },
];
const NUM_TAGS = ['lnum', 'onum', 'pnum', 'tnum'];
const ALLOWED = new Set<string>([...OT_TOGGLES.map(f => f.tag), ...SS_TAGS, ...NUM_TAGS]);
/** Keeps only known tags, once each, in a stable order; lnum/onum and pnum/tnum cannot both be on (the later one wins). */
export function cleanFeatures(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const set = new Set<string>(); for (const t of raw) if (typeof t === 'string' && ALLOWED.has(t)) { if (t === 'lnum') set.delete('onum'); if (t === 'onum') set.delete('lnum'); if (t === 'pnum') set.delete('tnum'); if (t === 'tnum') set.delete('pnum'); set.add(t); }
  const order = [...new Set([...OT_TOGGLES.map(f => f.tag), ...SS_TAGS, ...NUM_TAGS])]; return order.filter(t => set.has(t));
}
export const hasFeature = (list: unknown, tag: string) => cleanFeatures(list).includes(tag);
export function toggleFeature(list: unknown, tag: string): string[] { const cur = cleanFeatures(list); return cur.includes(tag) ? cur.filter(t => t !== tag) : cleanFeatures([...cur, tag]); }
/** Sets the numeral style, replacing any earlier numeral choice. */
export function setNumerals(list: unknown, id: string): string[] { const st = NUMERAL_STYLES.find(s => s.id === id); if (!st) return cleanFeatures(list); return cleanFeatures([...cleanFeatures(list).filter(t => !NUM_TAGS.includes(t)), ...st.tags]); }
export function numeralId(list: unknown): string { const cur = cleanFeatures(list).filter(t => NUM_TAGS.includes(t)).sort().join(); return NUMERAL_STYLES.find(s => [...s.tags].sort().join() === cur)?.id ?? 'default'; }
/** CSS font-feature-settings value, e.g. `"dlig" 1, "ss03" 1`. Empty when nothing is on. */
export const featureSettings = (list: unknown) => cleanFeatures(list).map(t => `"${t}" 1`).join(', ');
/** Name of the font-face copy that carries these features. */
export const featureFamily = (family: string, list: unknown) => { const f = cleanFeatures(list); return f.length ? `${family} +ot(${f.join(' ')})` : family; };
