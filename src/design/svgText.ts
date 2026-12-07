/** Live (editable) text for SVG export. The editor's own layout engine decides the line breaks and word positions; each word is then written as a <text> element
 *  with the same font, size, colour and direction, so Illustrator, Inkscape, Figma or a browser can edit it. Only "plain" text layers qualify: a solid colour, no outline,
 *  shadow, glow, plate, gradient, underline, text on a path, area type, vertical text or stretched letters. Everything else stays an embedded picture (the caller decides). */
import type { TextLayer } from './types.ts';
import { liveTextBlocker } from './svgBlock.ts';
import { layoutLayer, collectRuns, baselineShift } from './render.ts';

type Ctx = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const num = (v: number) => String(Math.round(v * 100) / 100);

export { liveTextBlocker } from './svgBlock.ts';

export interface LiveText { markup: string; /** every family in the font stacks (all are embedded when bundled) */ fonts: string[]; /** the first family of each stack: the one that must exist for the text to look right */ primary: string[] }
/** Builds the <text> elements in the layer canvas' own coordinates (W x H), or null when the layer must stay a picture. */
export function liveTextMarkup(ctx: Ctx, t: TextLayer, W: number, H: number): LiveText | null {
  if (liveTextBlocker(t) || !t.text.trim()) return null;
  const L = layoutLayer(ctx, t, W, H), fx = t.fx, fonts = new Set<string>(), primary = new Set<string>(), out: string[] = [];
  for (const r of collectRuns(L)) {
    const font = r.font || L.font, fam = /(?:\d+(?:\.\d+)?px)(?:\/[\d.]+)?\s+(.+)$/.exec(font)?.[1] ?? '';
    const first = fam.split(',')[0]?.trim().replace(/^["']|["']$/g, ''); if (first) primary.add(first);
    for (const f of fam.split(',')) { const n = f.trim().replace(/^["']|["']$/g, ''); if (n && !/^(sans-serif|serif|system-ui|monospace)$/i.test(n)) fonts.add(n); }
    const fill = r.style?.color || (r.accent ? fx.accent : fx.color), rtl = r.dir === 'rtl';
    const y = r.y - baselineShift(r.style) * L.fontPx, x = rtl ? r.x + r.w : r.x;   // in an RTL run SVG's "start" is the right edge
    const ls = L.spacingOf?.(r.style) ?? L.letterSpacingPx;
    out.push(`<text x="${num(x)}" y="${num(y)}" fill="${esc(fill)}" style="font:${esc(font)}"${rtl ? ' direction="rtl" unicode-bidi="plaintext"' : ''}${ls ? ` letter-spacing="${num(ls)}"` : ''} xml:space="preserve">${esc(r.text)}</text>`);
  }
  if (!out.length) return null;
  const cx = L.box.x + L.box.w / 2, cy = L.box.y + L.box.h / 2;
  const g = `<g${t.rotation ? ` transform="rotate(${num(t.rotation)} ${num(cx)} ${num(cy)})"` : ''}${t.opacity < 1 ? ` opacity="${num(t.opacity)}"` : ''}>${out.join('')}</g>`;
  return { markup: g, fonts: [...fonts], primary: [...primary] };
}
