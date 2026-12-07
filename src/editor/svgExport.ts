/** SVG export. Shape layers stay real vector shapes; picture, paint, cut-out and text layers are embedded as PNG pictures
 *  Text layers become live <text> only when the caller passes `liveText` and the layer is plain (see design/svgText.ts); otherwise they stay pictures.
 *  Not exported (counted and reported): fill and adjustment layers, masks, layer styles/effects, smart filters, clipping.
 *  Group opacity is not applied to children. The pure builder takes plain data so it can be unit tested without a canvas. */
import { shapePoints, dashArray, type ShapeKind } from './shapes.ts';
import type { ShapeData, BlendMode } from './types';
import type { TextLayer } from '../design/types';

export interface SvgItem {
  name: string; opacity: number; blend: BlendMode;
  /** layer centre (cx,cy), scale (sx,sy), rotation in radians, own canvas size (cw,ch) */
  cx: number; cy: number; sx: number; sy: number; rot: number; cw: number; ch: number;
  shape?: ShapeData; href?: string;
  /** ready-made live-text markup in the layer's own canvas coordinates (see design/svgText.ts) */
  markup?: string;
}
export interface SvgResult { svg: string; vector: number; embedded: number; skipped: string[]; /** text layers written as live text */ live: number; /** font families the live text uses */ fonts: string[]; /** first family of each text stack */ primary: string[] }

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const n = (v: number) => String(Math.round(v * 1000) / 1000);
const pts = (p: { x: number; y: number }[]) => p.map(q => `${n(q.x)},${n(q.y)}`).join(' ');

export function shapeMarkup(s: ShapeData, cw: number, ch: number): string {
  const sw = s.strokeWidth, pad = sw / 2, ww = Math.max(1, cw - sw), hh = Math.max(1, ch - sw);
  const fill = s.type === 'line' || s.fill === 'transparent' ? 'none' : esc(s.fill);
  const stroke = sw > 0 ? ` stroke="${esc(s.stroke)}" stroke-width="${n(sw)}" stroke-linejoin="round"${s.dash === 'dotted' ? ' stroke-linecap="round"' : ''}${s.dash && s.dash !== 'solid' ? ` stroke-dasharray="${dashArray(s.dash, sw).map(n).join(' ')}"` : ''}` : '';
  const g = (inner: string) => `<g transform="translate(${n(pad)} ${n(pad)})"><${inner} fill="${fill}"${stroke}/></g>`;
  const p = shapePoints(s.type as ShapeKind, ww, hh, s.sides ?? 5);
  if (s.type === 'ellipse') return g(`ellipse cx="${n(ww / 2)}" cy="${n(hh / 2)}" rx="${n(ww / 2)}" ry="${n(hh / 2)}"`);
  if (s.type === 'line') return g(s.flip ? `line x1="0" y1="${n(hh)}" x2="${n(ww)}" y2="0"` : `line x1="0" y1="0" x2="${n(ww)}" y2="${n(hh)}"`);
  if (p) return g(`polygon points="${pts(p)}"`);
  const r = s.type === 'rect' ? 0 : Math.min(s.radius, ww / 2, hh / 2);
  return g(`rect x="0" y="0" width="${n(ww)}" height="${n(hh)}"${r ? ` rx="${n(r)}" ry="${n(r)}"` : ''}`);
}

export function buildSvg(w: number, h: number, bg: string | null, items: SvgItem[], skipped: string[] = [], extra: { fonts?: string[]; primary?: string[]; fontCss?: string } = {}): SvgResult {
  let vector = 0, embedded = 0, live = 0; const body: string[] = [];
  for (const it of items) {
    if (!it.shape && !it.href && !it.markup) continue;
    const tf = `translate(${n(it.cx)} ${n(it.cy)}) rotate(${n((it.rot * 180) / Math.PI)}) scale(${n(it.sx)} ${n(it.sy)}) translate(${n(-it.cw / 2)} ${n(-it.ch / 2)})`;
    const style = [it.opacity < 1 ? `opacity:${n(it.opacity)}` : '', it.blend !== 'normal' ? `mix-blend-mode:${it.blend}` : ''].filter(Boolean).join(';');
    const inner = it.markup ? (live++, it.markup) : it.shape ? (vector++, shapeMarkup(it.shape, it.cw, it.ch)) : (embedded++, `<image width="${it.cw}" height="${it.ch}" href="${it.href}"/>`);
    body.push(`<g id="${esc(it.name)}" transform="${tf}"${style ? ` style="${style}"` : ''}>${inner}</g>`);
  }
  const defs = extra.fontCss ? `<defs><style>${extra.fontCss}</style></defs>\n` : '';
  const rect = bg ? `<rect width="${w}" height="${h}" fill="${esc(bg)}"/>` : '';
  const svg = `<?xml version="1.0" encoding="UTF-8"?>\n<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">\n${defs}${rect}\n${body.join('\n')}\n</svg>\n`;
  return { svg, vector, embedded, skipped, live, fonts: extra.fonts ?? [], primary: extra.primary ?? [] };
}

interface DocLike { w: number; h: number; bg: string | null; layers: { id: string; kind: string; name: string; visible: boolean; parent: string | null; opacity: number; blend: BlendMode; cx: number; cy: number; sx: number; sy: number; rot: number; canvas: { width: number; height: number; toDataURL: (t: string) => string }; shape?: ShapeData; text?: TextLayer; maskOn?: boolean; mask?: unknown; effects?: unknown[]; smartFx?: unknown; clip?: boolean; so?: unknown }[] }
/** Walks the layer stack (bottom to top) and converts what can be converted; everything else is listed in `skipped`. */
export interface SvgOptions {
  /** Turns a text layer into live text, or returns null to keep it as a picture. Supplied by the window (needs a canvas to lay the text out). */
  liveText?: (l: DocLike['layers'][number]) => { markup: string; fonts: string[]; primary: string[] } | null;
  /** @font-face rules (data: URIs) so the live text looks the same on a computer without the fonts */
  fontCss?: string;
}
export function docToSvg(doc: DocLike, opts: SvgOptions = {}): SvgResult {
  const byId = new Map(doc.layers.map(l => [l.id, l]));
  const shown = (l: DocLike['layers'][number]): boolean => l.visible && (!l.parent || !byId.get(l.parent) || shown(byId.get(l.parent)!));
  const items: SvgItem[] = []; const skipped: string[] = []; const fonts = new Set<string>(), primary = new Set<string>();
  for (const l of doc.layers) {
    if (!shown(l)) continue;
    if (l.kind === 'group') continue;
    if (l.kind === 'fill' || l.kind === 'adjust') { skipped.push(`${l.name} (${l.kind} layer not exportable)`); continue; }
    const notes: string[] = [];
    if (l.maskOn && l.mask) notes.push('mask'); if (l.effects && l.effects.length) notes.push('layer styles'); if (l.smartFx) notes.push('smart filters'); if (l.clip) notes.push('clipping');
    if (notes.length) skipped.push(`${l.name}: ${notes.join(', ')} not applied`);
    const base = { name: l.name, opacity: l.opacity, blend: l.blend, cx: l.cx, cy: l.cy, sx: l.sx, sy: l.sy, rot: l.rot, cw: l.canvas.width, ch: l.canvas.height };
    const lt = l.kind === 'text' && opts.liveText ? opts.liveText(l) : null;
    if (lt) { lt.fonts.forEach(f => fonts.add(f)); lt.primary.forEach(f => primary.add(f)); items.push({ ...base, markup: lt.markup }); continue; }
    items.push(l.kind === 'shape' && l.shape && !l.so ? { ...base, shape: l.shape } : { ...base, href: l.canvas.toDataURL('image/png') });
  }
  return buildSvg(doc.w, doc.h, doc.bg, items, skipped, { fonts: [...fonts], primary: [...primary], fontCss: opts.fontCss });
}
