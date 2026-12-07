/** Brand kit for the Thumbnail Creator: up to 8 saved colours and one heading + one body font.
 *  Applying only changes text layers' fill colour (solid) and font id. Pure functions; storage is injected. */
import type { DesignDoc, LogoCorner, LogoSpec, TextLayer } from '../design/types.ts';
export interface BrandKit { colors: string[]; headingFont: string; bodyFont: string; logo?: LogoSpec }   // font: 'keep' = leave layers alone
export const BRAND_KEY = 'studio.brandKit';
export const MAX_COLORS = 8;
export const emptyKit = (): BrandKit => ({ colors: [], headingFont: 'keep', bodyFont: 'keep' });
export const normHex = (v: string): string | null => {
  const m = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(v.trim()); if (!m) return null;
  let h = m[1].toLowerCase(); if (h.length === 3) h = h.split('').map(c => c + c).join('');
  return '#' + h;
};
export function addColor(kit: BrandKit, v: string): BrandKit {
  const h = normHex(v); if (!h) throw new Error('Colour must look like #247BFF');
  if (kit.colors.includes(h)) return kit;
  if (kit.colors.length >= MAX_COLORS) throw new Error(`A brand kit holds up to ${MAX_COLORS} colours`);
  return { ...kit, colors: [...kit.colors, h] };
}
export const removeColor = (kit: BrandKit, v: string): BrandKit => ({ ...kit, colors: kit.colors.filter(c => c !== v) });
/** Solid fill in the brand colour (gradient fill is switched to solid, otherwise the colour would not show). */
export const applyColor = (l: TextLayer, c: string): TextLayer => ({ ...l, fx: { ...l.fx, fill: 'solid', color: c } });
/** Title layers get the heading font, all other layers the body font. A font that is no longer installed is skipped. */
export function applyFonts(layers: TextLayer[], kit: BrandKit, known: (id: string) => boolean): { layers: TextLayer[]; changed: number } {
  let changed = 0;
  const out = layers.map(l => {
    const id = l.role === 'title' ? kit.headingFont : kit.bodyFont;
    if (id === 'keep' || id === l.fontId || !(id === 'auto' || known(id))) return l;
    changed++; return { ...l, fontId: id };
  });
  return { layers: out, changed };
}
const CORNERS: LogoCorner[] = ['tl', 'tr', 'bl', 'br', 'center'];
export const MAX_LOGO_CHARS = 700_000;
export function parseLogo(v: unknown): LogoSpec | null {
  if (!v || typeof v !== 'object') return null; const o = v as Record<string, unknown>;
  if (typeof o.src !== 'string' || !/^data:image\/(png|jpeg|webp|gif);base64,[A-Za-z0-9+/=]+$/.test(o.src) || o.src.length > MAX_LOGO_CHARS) return null;
  const num = (x: unknown, d: number, lo: number, hi: number) => typeof x === 'number' && Number.isFinite(x) ? Math.max(lo, Math.min(hi, x)) : d;
  return { src: o.src, corner: CORNERS.includes(o.corner as LogoCorner) ? (o.corner as LogoCorner) : 'br', sizePct: num(o.sizePct, 16, 2, 60), marginPct: num(o.marginPct, 3, 0, 15), opacity: num(o.opacity, 1, 0, 1) };
}
/** Brand applied to a whole design (used by Batch): fonts by role, first colour = title text, second colour = subtitle text, logo. Nothing is touched for parts the kit leaves empty. */
export function applyKitToDoc(doc: DesignDoc, kit: BrandKit, known: (id: string) => boolean): DesignDoc {
  let layers = applyFonts(doc.layers, kit, known).layers;
  const [c1, c2] = kit.colors;
  layers = layers.map(l => (l.role === 'title' && c1 ? applyColor(l, c1) : l.role === 'subtitle' && c2 ? applyColor(l, c2) : l));
  return { ...doc, layers, ...(kit.logo ? { logo: kit.logo } : {}) };
}
export function parseKit(raw: string | null): BrandKit {
  try {
    const o = JSON.parse(raw || 'null'); if (!o || typeof o !== 'object') return emptyKit();
    const colors = Array.isArray(o.colors) ? [...new Set(o.colors.map((c: unknown) => typeof c === 'string' ? normHex(c) : null).filter(Boolean) as string[])].slice(0, MAX_COLORS) : [];
    const f = (v: unknown) => typeof v === 'string' && v ? v : 'keep';
    return { colors, headingFont: f(o.headingFont), bodyFont: f(o.bodyFont), ...(parseLogo(o.logo) ? { logo: parseLogo(o.logo)! } : {}) };
  } catch { return emptyKit(); }
}
export const loadKit = (): BrandKit => { try { return parseKit(localStorage.getItem(BRAND_KEY)); } catch { return emptyKit(); } };
export const saveKit = (k: BrandKit) => { try { localStorage.setItem(BRAND_KEY, JSON.stringify(k)); } catch { /* storage blocked */ } };
