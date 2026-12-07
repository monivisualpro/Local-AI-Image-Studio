/** Font catalogue, per-language automatic font choice, and font loading for the canvas. */
import { stripMarkup } from './textLayout.ts';
import './fonts.css';
import { isUrdu, scriptsIn } from './textLayout.ts';
import { cleanFeatures, featureFamily, featureSettings } from './otFeatures.ts';
import type { LayerRole, Script, TextLayer } from './types.ts';

export interface FontDef {
  id: string;
  label: string;
  family: string;            // primary family name
  group: 'Latin display' | 'Urdu / Arabic' | 'Hindi' | 'Chinese / Japanese / Korean' | 'System' | 'Your fonts';
  scripts: Script[];
  lineHeight: number;        // sensible default line height (em); Nastaliq and Devanagari need more room
  weightable: boolean;       // has a real bold face (system and user fonts); bundled display faces are already heavy
  user?: boolean;
}

/** Tried after the chosen font so that any script still renders with *something* if the chosen font lacks it. */
const FALLBACK = [
  '"Cairo"', '"Noto Sans Devanagari"',
  '"Microsoft YaHei"', '"PingFang SC"', '"Hiragino Sans GB"', '"Noto Sans CJK SC"', '"Noto Sans SC"', '"WenQuanYi Micro Hei"',
  '"Yu Gothic"', '"Hiragino Kaku Gothic ProN"', '"Noto Sans CJK JP"', '"Malgun Gothic"', '"Apple SD Gothic Neo"', '"Noto Sans CJK KR"',
  '"Nirmala UI"', '"Segoe UI"', '"Tahoma"', '"Arial"', 'sans-serif',
].join(', ');

export const BUNDLED_FAMILIES = ['Anton', 'Bebas Neue', 'Montserrat', 'Poppins', 'Oswald', 'Playfair Display', 'Cairo', 'Noto Naskh Arabic', 'Noto Nastaliq Urdu', 'Noto Sans Devanagari'];

export const FONTS: FontDef[] = [
  { id: 'anton', label: 'Anton (bold condensed)', family: 'Anton', group: 'Latin display', scripts: ['latin'], lineHeight: 1.08, weightable: false },
  { id: 'bebas', label: 'Bebas Neue', family: 'Bebas Neue', group: 'Latin display', scripts: ['latin'], lineHeight: 1.05, weightable: false },
  { id: 'oswald', label: 'Oswald Bold', family: 'Oswald', group: 'Latin display', scripts: ['latin'], lineHeight: 1.12, weightable: false },
  { id: 'montserrat', label: 'Montserrat ExtraBold', family: 'Montserrat', group: 'Latin display', scripts: ['latin', 'cyrillic'], lineHeight: 1.15, weightable: false },
  { id: 'poppins', label: 'Poppins Bold (Latin + Hindi)', family: 'Poppins', group: 'Latin display', scripts: ['latin', 'devanagari'], lineHeight: 1.25, weightable: false },
  { id: 'playfair', label: 'Playfair Display (serif)', family: 'Playfair Display', group: 'Latin display', scripts: ['latin', 'cyrillic'], lineHeight: 1.15, weightable: false },
  { id: 'nastaliq', label: 'Noto Nastaliq Urdu', family: 'Noto Nastaliq Urdu', group: 'Urdu / Arabic', scripts: ['arabic'], lineHeight: 1.9, weightable: false },
  { id: 'naskh', label: 'Noto Naskh Arabic', family: 'Noto Naskh Arabic', group: 'Urdu / Arabic', scripts: ['arabic'], lineHeight: 1.45, weightable: false },
  { id: 'cairo', label: 'Cairo ExtraBold (modern Arabic)', family: 'Cairo', group: 'Urdu / Arabic', scripts: ['arabic', 'latin'], lineHeight: 1.4, weightable: false },
  { id: 'devanagari', label: 'Noto Sans Devanagari', family: 'Noto Sans Devanagari', group: 'Hindi', scripts: ['devanagari', 'latin'], lineHeight: 1.4, weightable: false },
  { id: 'cjk', label: 'Chinese / Japanese / Korean (system)', family: 'Microsoft YaHei', group: 'Chinese / Japanese / Korean', scripts: ['cjk', 'hangul'], lineHeight: 1.3, weightable: true },
  { id: 'sys-sans', label: 'System sans-serif', family: 'Segoe UI', group: 'System', scripts: ['latin', 'cyrillic', 'greek', 'arabic', 'hebrew', 'thai'], lineHeight: 1.25, weightable: true },
  { id: 'sys-serif', label: 'System serif', family: 'Georgia', group: 'System', scripts: ['latin', 'cyrillic', 'greek'], lineHeight: 1.25, weightable: true },
];

const userFonts = new Map<string, FontDef>();

export function registerUserFont(family: string): FontDef {
  const def: FontDef = { id: `user:${family}`, label: family, family, group: 'Your fonts', scripts: ['latin', 'arabic', 'devanagari', 'cjk'], lineHeight: 1.4, weightable: true, user: true };
  userFonts.set(def.id, def);
  return def;
}
export const unregisterUserFont = (id: string) => { userFonts.delete(id); userBuffers.delete(id.replace(/^user:/, '')); };
export const allFonts = (): FontDef[] => [...FONTS, ...userFonts.values()];

const ROLE_LATIN: Record<LayerRole, string> = { title: 'anton', subtitle: 'montserrat', badge: 'bebas', footer: 'poppins', custom: 'montserrat' };

/** The font used for `auto`: chosen from the language of the text (and the layer's role for Latin). */
export function autoFontId(text: string, role: LayerRole): string {
  const s = scriptsIn(text);
  const main = s[0];
  if (main === 'arabic') return isUrdu(text) ? 'nastaliq' : 'cairo';
  if (main === 'devanagari') return 'devanagari';
  if (main === 'cjk' || main === 'hangul') return 'cjk';
  if (main === 'thai' || main === 'hebrew' || main === 'greek') return 'sys-sans';
  if (main === 'cyrillic') return role === 'title' ? 'montserrat' : 'montserrat';
  return ROLE_LATIN[role] || 'anton';
}

export interface ResolvedFont { def: FontDef | null; family: string; stack: string; lineHeight: number; weight: number; cssFont: (px: number) => string }

export function resolveFont(layer: Pick<TextLayer, 'fontId' | 'customFont' | 'text' | 'role' | 'bold' | 'italic'> & { ot?: string[] }): ResolvedFont {
  let def: FontDef | null = null;
  let family = '';
  if (layer.fontId === 'custom') family = layer.customFont.trim();
  else {
    const id = layer.fontId === 'auto' ? autoFontId(layer.text, layer.role) : layer.fontId;
    def = allFonts().find(f => f.id === id) || FONTS[0];
    family = def.family;
  }
  const weight = def ? (def.weightable ? (layer.bold ? 700 : 400) : 400) : (layer.bold ? 700 : 400);
  const ot = cleanFeatures(layer.ot), alias = family && ot.length ? featureFamily(family, ot) : '';
  const featured = alias && featureFaces.get(`${alias}|${weight}`) === 'ready' ? `"${alias.replace(/"/g, '')}", ` : '';
  const stack = `${featured}${family ? `"${family.replace(/"/g, '')}", ` : ''}${FALLBACK}`;
  const style = layer.italic ? 'italic ' : '';
  return { def, family, stack, lineHeight: def ? def.lineHeight : 1.35, weight, cssFont: (px: number) => `${style}${weight} ${px}px ${stack}` };
}

/* ---- OpenType features: a copy of the font face that carries font-feature-settings (Chromium applies them to canvas text) ---- */
const featureFaces = new Map<string, 'ready' | 'unavailable' | Promise<void>>();
const userBuffers = new Map<string, ArrayBuffer>();
/** Whether the layer's OpenType choices can be shown: no features chosen, ready, or the font cannot carry them (system fonts). */
export function featureSupport(layer: Pick<TextLayer, 'fontId' | 'customFont' | 'text' | 'role' | 'bold' | 'italic'> & { ot?: string[] }): 'none' | 'ready' | 'unavailable' | 'pending' {
  const ot = cleanFeatures(layer.ot); if (!ot.length) return 'none';
  const r = resolveFont({ ...layer, ot: [] }); const st = featureFaces.get(`${featureFamily(r.family, ot)}|${r.weight}`);
  return st === 'ready' ? 'ready' : st === 'unavailable' ? 'unavailable' : 'pending';
}
function faceSources(family: string): { src: string; weight: string; style: string; range: string }[] {
  const out: { src: string; weight: string; style: string; range: string }[] = [];
  for (const sheet of Array.from(document.styleSheets)) {
    let list: CSSRuleList; try { list = sheet.cssRules; } catch { continue; }
    for (const r of Array.from(list)) {
      if (!(r instanceof CSSFontFaceRule)) continue;
      if (r.style.getPropertyValue('font-family').replace(/^["']|["']$/g, '').trim() !== family) continue;
      const m = /url\(["']?([^"')]+)["']?\)/.exec(r.style.getPropertyValue('src')); if (!m) continue;
      out.push({ src: m[1], weight: r.style.getPropertyValue('font-weight') || 'normal', style: r.style.getPropertyValue('font-style') || 'normal', range: r.style.getPropertyValue('unicode-range') });
    }
  }
  return out;
}
async function makeFeatureFace(family: string, weight: number, ot: string[]): Promise<'ready' | 'unavailable'> {
  const alias = featureFamily(family, ot), fs = featureSettings(ot), faces: FontFace[] = [];
  const buf = userBuffers.get(family);
  if (buf) faces.push(new FontFace(alias, buf, { weight: '100 900', featureSettings: fs }));
  else for (const s of faceSources(family)) faces.push(new FontFace(alias, `url(${s.src})`, { weight: s.weight, style: s.style, featureSettings: fs, ...(s.range ? { unicodeRange: s.range } : {}) }));
  if (!faces.length) return 'unavailable';
  try { await Promise.all(faces.map(async f => { await f.load(); document.fonts.add(f); })); return 'ready'; } catch { return 'unavailable'; }
}
async function ensureFeatureFaces(layers: TextLayer[]): Promise<void> {
  const jobs: Promise<void>[] = [];
  for (const l of layers) {
    const ot = cleanFeatures(l.ot); if (!ot.length) continue;
    const r = resolveFont({ ...l, ot: [] }); if (!r.family) continue;
    const key = `${featureFamily(r.family, ot)}|${r.weight}`; let st = featureFaces.get(key);
    if (!st) { st = makeFeatureFace(r.family, r.weight, ot).then(res => { featureFaces.set(key, res); }); featureFaces.set(key, st); }
    if (st instanceof Promise) jobs.push(st);
  }
  await Promise.all(jobs);
}

/** Makes sure every font the layer may need is loaded before drawing (canvas does not wait for fonts by itself). */
export async function ensureFonts(layers: TextLayer[]): Promise<void> {
  if (typeof document === 'undefined' || !document.fonts) return;
  const jobs: Promise<unknown>[] = [];
  for (const l of layers) {
    const r = resolveFont(l);
    const sample = stripMarkup(l.text) || 'A';
    const families = new Set<string>([r.family, 'Cairo', 'Noto Sans Devanagari']);
    for (const m of l.text.matchAll(/\[font=([a-z0-9_.-]{1,48})\]/gi)) { const id = m[1]; if (allFonts().some(f => f.id === id)) { const rr = resolveFont({ ...l, fontId: id }); families.add(rr.family); } }
    for (const fam of families) if (fam) jobs.push(document.fonts.load(`${r.weight} 32px "${fam}"`, sample).catch(() => []));
  }
  await Promise.all(jobs);
  await ensureFeatureFaces(layers);
}

/** Loads a font file (from the user's computer) so the canvas can use it. */
export async function loadUserFont(family: string, data: ArrayBuffer): Promise<FontDef> {
  userBuffers.set(family, data.slice(0));
  const face = new FontFace(family, data, { weight: '100 900' });
  await face.load();
  document.fonts.add(face);
  return registerUserFont(family);
}
