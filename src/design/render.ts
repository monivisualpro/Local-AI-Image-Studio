/**
 * Canvas typography renderer. The same code draws the live preview and the exported file, only at a different
 * pixel size, so what you see is what you save. All sizes are fractions of the design height/width.
 */
import { drawLogo, preloadLogo } from './logo.ts';
import { makeSampler } from './textPath.ts';
import { bandSpan, polyBounds } from './areaType.ts';
import { detectDirection, graphemes, resolveDirections, stripMarkup, tokenize, visualOrder, wrap, scriptsIn, type Dir, type RunStyle, type Token } from './textLayout.ts';
import { allFonts, ensureFonts, resolveFont } from './fonts.ts';
import type { DesignDoc, Scrim, TextLayer } from './types.ts';

export interface PlacedToken { token: Token; x: number; w: number }
export interface PlacedLine { tokens: PlacedToken[]; width: number; offset: number; baseline: number; dir: Dir; justified?: boolean }
export interface Rect { x: number; y: number; w: number; h: number }
export interface LayerLayout {
  layer: TextLayer;
  fontPx: number;
  font: string;
  lines: PlacedLine[];
  ink: Rect;          // where text actually is (unrotated, canvas pixels)
  box: Rect;          // the editable box (full width, full height)
  lineHeightPx: number;
  letterSpacingPx: number;
  styleFont?: (st?: RunStyle) => string;
  spacingOf?: (st?: RunStyle) => number;
  areaOverflow?: boolean;   // area type: some text did not fit inside the shape and is not shown
  glyphs?: Glyph[];   // text on a path: one entry per character (or per word for Arabic script)
}
export interface Glyph { text: string; x: number; y: number; a: number; w: number; token: Token }

type Ctx = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

/* ------------------------------------------------------------------ helpers */

export function rgba(hex: string, alpha = 1): string {
  let h = hex.trim().replace('#', '');
  if (h.length === 3) h = h.split('').map(c => c + c).join('');
  const n = parseInt(h.slice(0, 6), 16);
  if (!/^[0-9a-f]{6}/i.test(h) || Number.isNaN(n)) return `rgba(255,255,255,${alpha})`;
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${alpha})`;
}

const setLetterSpacing = (ctx: Ctx, px: number) => { (ctx as unknown as { letterSpacing: string }).letterSpacing = `${px}px`; };
const setCaps = (ctx: Ctx, on?: boolean) => { (ctx as unknown as { fontVariantCaps: string }).fontVariantCaps = on ? 'small-caps' : 'normal'; };
const ARABIC_RE = /[؀-ۿݐ-ݿࢠ-ࣿﭐ-﷿ﹰ-﻿]/;

/* ------------------------------------------------------------------- layout */

export function layoutLayer(ctx: Ctx, layer: TextLayer, W: number, H: number): LayerLayout {
  const fontPx = Math.max(4, (layer.size / 100) * H);
  const rf = resolveFont(layer);
  const font = rf.cssFont(fontPx);
  ctx.save();
  ctx.font = font;
  setCaps(ctx, layer.smallCaps);
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';

  const source = layer.uppercase ? layer.text.toUpperCase() : layer.text;
  const plain = stripMarkup(source);
  const para: Dir = layer.dir === 'auto' ? detectDirection(plain) : layer.dir;
  const tokens = resolveDirections(tokenize(source), para);
  // letter-spacing would break the joining of Arabic-script letters, so it is switched off for them
  const letterSpacingPx = ARABIC_RE.test(plain) ? 0 : (layer.letterSpacing / 100) * fontPx;
  setLetterSpacing(ctx, letterSpacingPx);

  const maxW = Math.max(fontPx, layer.areaPts && layer.areaPts.length >= 6 && !layer.vertical ? polyBounds(layer.areaPts.map((v, i) => v * (i % 2 ? H : W))).w : layer.w * W);
  const li = Math.max(0, layer.leftIndent ?? 0) * fontPx, ri = Math.max(0, layer.rightIndent ?? 0) * fontPx;
  const fi = (layer.firstIndent ?? 0) * fontPx;
  const inner = Math.max(fontPx, maxW - li - ri);
  const fontCache = new Map<string, string>();
  const knownFont = (id?: string) => Boolean(id) && allFonts().some(f => f.id === id);
  const styleFont = (st?: RunStyle): string => {
    if (!st || (st.bold === undefined && st.italic === undefined && st.size === undefined && !st.sup && !st.sub && !st.font)) return font;
    const key = `${st.bold}|${st.italic}|${st.size}|${st.sup}|${st.sub}|${st.font}`;
    let f = fontCache.get(key);
    if (!f) { f = resolveFont({ ...layer, ...(knownFont(st.font) ? { fontId: st.font! } : {}), bold: st.bold ?? layer.bold, italic: st.italic ?? layer.italic }).cssFont(fontPx * (st.size ?? 1) * (st.sup || st.sub ? SUPSUB_SCALE : 1)); fontCache.set(key, f); }
    return f;
  };
  /** Letter spacing of a run: the layer's plus the run's own tracking (not for Arabic-script text, which must stay joined). */
  const spacingOf = (st?: RunStyle) => (st?.track && !ARABIC_RE.test(plain) ? letterSpacingPx + (st.track / 100) * fontPx * (st.size ?? 1) : letterSpacingPx);
  const measure = (t: string, tok?: Token) => {
    const st = tok?.style, f = styleFont(st), sp = spacingOf(st), hs = (st?.hs ?? 100) / 100;
    if (f === font && sp === letterSpacingPx) return ctx.measureText(t).width * hs;
    ctx.font = f; setCaps(ctx, layer.smallCaps); setLetterSpacing(ctx, sp);
    const w = ctx.measureText(t).width;
    ctx.font = font; setCaps(ctx, layer.smallCaps); setLetterSpacing(ctx, letterSpacingPx); return w * hs;
  };
  const starts: boolean[] = [];
  // Area type: each line gets the room the shape has at that height
  const area = layer.areaPts && layer.areaPts.length >= 6 && !layer.vertical ? layer.areaPts.map((v, i) => v * (i % 2 ? H : W)) : null;
  const aB = area ? polyBounds(area) : null;
  const lhPx = (layer.lineHeight ?? rf.lineHeight) * fontPx;
  const spans: (ReturnType<typeof bandSpan> | undefined)[] = [];
  const spanOf = (i: number) => { if (spans[i] === undefined) spans[i] = bandSpan(area!, aB!.y + i * lhPx, aB!.y + (i + 1) * lhPx, fontPx * 1.5); return spans[i]; };
  const out = { overflow: false };
  const areaOpts = area ? { lineWidth: (i: number) => Math.max(fontPx * 0.5, (spanOf(i) ? spanOf(i)!.x1 - spanOf(i)!.x0 : 0) - li - ri), blocked: (i: number) => !spanOf(i), maxLines: Math.max(1, Math.floor(aB!.h / lhPx)), out } : {};
  const logical = wrap(tokens, inner, measure, { firstWidth: Math.max(fontPx * 0.5, inner - fi), starts, ...areaOpts });

  const m = ctx.measureText('Hg');
  const asc = m.fontBoundingBoxAscent || fontPx * 0.85;
  const desc = m.fontBoundingBoxDescent || fontPx * 0.25;
  const lineHeightPx = (layer.lineHeight ?? rf.lineHeight) * fontPx;
  const before = Math.max(0, layer.spaceBefore ?? 0) * fontPx, after = Math.max(0, layer.spaceAfter ?? 0) * fontPx;

  const left = aB ? aB.x : layer.x * W;
  const top = aB ? aB.y : layer.y * H;
  let inkL = Infinity, inkR = -Infinity;
  let yOff = 0;
  const lines: PlacedLine[] = logical.map((ln, i) => {
    const isStart = starts[i] !== false;
    const isEnd = i === logical.length - 1 || starts[i + 1] === true;
    if (isStart && i > 0) yOff += before;
    const ordered = visualOrder(ln, para);
    let x = 0;
    const placed: PlacedToken[] = ordered.map(t => { const w = measure(t.text, t); const p = { token: t, x, w }; x += w; return p; });
    const sp = area ? spanOf(i) : null, sx = sp ? sp.x0 - aB!.x : 0, sw = sp ? sp.x1 - sp.x0 : maxW;
    const avail = (area ? Math.max(fontPx * 0.5, sw - li - ri) : inner) - (isStart ? fi : 0);
    let justified = false;
    if (layer.align === 'justify' && !isEnd && x > 0) {
      const gaps = placed.filter(q => q.token.space).length;
      if (gaps > 0 && avail > x) {
        const extra = (avail - x) / gaps; let acc = 0;
        for (const q of placed) { q.x += acc; if (q.token.space) { q.w += extra; acc += extra; } }
        x = avail; justified = true;
      }
    }
    const start = li + (isStart ? fi : 0);
    const offset = sx + (layer.align === 'center' ? start + (avail - x) / 2 : layer.align === 'right' ? sw - ri - x : start);
    const baseline = i * lineHeightPx + yOff + (lineHeightPx - (asc + desc)) / 2 + asc;
    if (isEnd) yOff += after;
    if (x > 0) { inkL = Math.min(inkL, left + offset); inkR = Math.max(inkR, left + offset + x); }
    return { tokens: placed, width: x, offset, baseline, dir: para, justified };
  });
  if (!Number.isFinite(inkL)) { inkL = left; inkR = left + fontPx; }
  let h = Math.max(1, lines.length) * lineHeightPx + yOff;
  let ink = { x: inkL, y: top, w: inkR - inkL, h };
  let glyphs: Glyph[] | undefined;
  if (layer.pathPts && layer.pathPts.length >= 4) {
    const px: number[] = [];
    for (let i = 0; i + 1 < layer.pathPts.length; i += 2) px.push(layer.pathPts[i] * W, layer.pathPts[i + 1] * H);
    if (layer.pathFlip) { const r: number[] = []; for (let i = px.length - 2; i >= 0; i -= 2) r.push(px[i], px[i + 1]); px.splice(0, px.length, ...r); }
    const sam = makeSampler(px);
    const single = wrap(tokens, 1e9, measure).flatMap((ln, i) => (i ? [{ text: ' ', accent: false, dir: para, space: true, script: 'latin' } as Token] : []).concat(visualOrder(ln, para)));
    const items: { text: string; w: number; token: Token }[] = [];
    const whole = ARABIC_RE.test(plain);
    for (const t of single) { if (t.space || whole) items.push({ text: t.text, w: measure(t.text, t), token: t }); else for (const g of graphemes(t.text)) items.push({ text: g, w: measure(g, t), token: t }); }
    const sum = items.reduce((a, b) => a + b.w, 0);
    let sPos = (layer.align === 'center' || layer.align === 'justify' ? (sam.total - sum) / 2 : layer.align === 'right' ? sam.total - sum : 0) + ((layer.pathOffset ?? 0) / 100) * sam.total;
    glyphs = [];
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    for (const it of items) {
      const mid = sPos + it.w / 2; sPos += it.w;
      if (mid < 0 || mid > sam.total || it.token.space) continue;
      const pl = sam.at(mid); glyphs.push({ text: it.text, x: pl.x, y: pl.y, a: pl.a, w: it.w, token: it.token });
      minX = Math.min(minX, pl.x); maxX = Math.max(maxX, pl.x); minY = Math.min(minY, pl.y); maxY = Math.max(maxY, pl.y);
    }
    if (glyphs.length) { ink = { x: minX - fontPx * 0.5, y: minY - fontPx, w: maxX - minX + fontPx, h: maxY - minY + fontPx * 1.4 }; h = ink.h; }
  }
  ctx.restore();
  return {
    layer, fontPx, font, lines, lineHeightPx, letterSpacingPx, styleFont, spacingOf, glyphs, areaOverflow: area ? out.overflow : undefined,
    ink,
    box: glyphs ? { x: ink.x, y: ink.y, w: ink.w, h: ink.h } : { x: left, y: top, w: maxW, h },
  };
}

/* ------------------------------------------------------------------ drawing */

function roundRect(ctx: Ctx, x: number, y: number, w: number, h: number, r: number) {
  const rr = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}

/** Super/subscript: size factor and how far the baseline moves (in font heights; up is positive). */
export const SUPSUB_SCALE = 0.58;
export const baselineShift = (st: RunStyle | undefined): number => (st ? (st.sup ? 0.33 : st.sub ? -0.12 : 0) + (st.shift ?? 0) : 0);
export interface Run { a?: number; text: string; x: number; y: number; w: number; accent: boolean; dir: Dir; style?: RunStyle; font?: string }

export function collectRuns(L: LayerLayout): Run[] {
  const runs: Run[] = [];
  if (L.glyphs) { for (const g of L.glyphs) if (g.text.trim()) runs.push({ text: g.text, x: g.x, y: g.y, a: g.a, w: g.w, accent: g.token.accent, dir: g.token.dir, style: g.token.style, font: L.styleFont?.(g.token.style) }); return runs; }
  for (const ln of L.lines) {
    for (const p of ln.tokens) {
      if (p.token.space || !p.token.text.trim()) continue;
      runs.push({ text: p.token.text, x: L.box.x + ln.offset + p.x, y: L.box.y + ln.baseline, w: p.w, accent: p.token.accent, dir: p.token.dir, style: p.token.style, font: L.styleFont?.(p.token.style) });
    }
  }
  return runs;
}

export function drawLayer(ctx: Ctx, L: LayerLayout) {
  const { layer, fontPx } = L;
  const fx = layer.fx;
  const runs = collectRuns(L);
  const cx = L.box.x + L.box.w / 2;
  const cy = L.box.y + L.box.h / 2;
  const rot = (layer.rotation * Math.PI) / 180;

  ctx.save();
  if (layer.rotation) { ctx.translate(cx, cy); ctx.rotate(rot); ctx.translate(-cx, -cy); }
  ctx.font = L.font;
  setCaps(ctx, layer.smallCaps);
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.lineJoin = 'round';
  ctx.miterLimit = 2;
  setLetterSpacing(ctx, L.letterSpacingPx);

  const fillFor = (accent: boolean): string | CanvasGradient => {
    if (accent) return fx.accent;
    if (fx.fill !== 'gradient') return fx.color;
    const a = (fx.angle * Math.PI) / 180;
    const dx = Math.cos(a), dy = Math.sin(a);
    const mx = L.ink.x + L.ink.w / 2, my = L.ink.y + L.ink.h / 2;
    const half = Math.abs((L.ink.w / 2) * dx) + Math.abs((L.ink.h / 2) * dy);
    const g = ctx.createLinearGradient(mx - dx * half, my - dy * half, mx + dx * half, my + dy * half);
    g.addColorStop(0, fx.color); g.addColorStop(1, fx.color2);
    return g;
  };
  const drawRuns = (mode: 'fill' | 'stroke', style?: string) => {
    for (const r of runs) {
      ctx.direction = r.dir;
      const swap = r.font && r.font !== L.font;
      if (swap) { ctx.font = r.font!; setCaps(ctx, layer.smallCaps); }
      const sp = L.spacingOf?.(r.style) ?? L.letterSpacingPx, hs = (r.style?.hs ?? 100) / 100, vs = (r.style?.vs ?? 100) / 100, scaled = hs !== 1 || vs !== 1;
      if (sp !== L.letterSpacingPx) setLetterSpacing(ctx, sp);
      if (r.a !== undefined) { ctx.save(); ctx.translate(r.x, r.y); ctx.rotate(r.a); ctx.textAlign = 'center'; }
      let dx = r.a !== undefined ? 0 : r.x, dy = (r.a !== undefined ? 0 : r.y) - baselineShift(r.style) * fontPx;
      if (scaled) { ctx.save(); ctx.translate(dx, dy); ctx.scale(hs, vs); dx = 0; dy = 0; }   // glyph scale around the run's baseline start
      if (mode === 'stroke') { ctx.strokeStyle = style || fx.strokeColor; ctx.strokeText(r.text, dx, dy); }
      else { ctx.fillStyle = style || r.style?.color || fillFor(r.accent); ctx.fillText(r.text, dx, dy); }
      if (scaled) ctx.restore();
      if (r.a !== undefined) ctx.restore();
      if (sp !== L.letterSpacingPx) setLetterSpacing(ctx, L.letterSpacingPx);
      if (swap) { ctx.font = L.font; setCaps(ctx, layer.smallCaps); }
    }
  };

  // 1. background plate
  if (fx.plate > 0 && runs.length) {
    const pad = (fx.platePad / 100) * fontPx;
    ctx.save();
    ctx.globalAlpha = layer.opacity * fx.plate;
    ctx.fillStyle = fx.plateColor;
    roundRect(ctx, L.ink.x - pad, L.ink.y - pad * 0.35, L.ink.w + pad * 2, L.ink.h + pad * 0.7, (fx.plateRadius / 100) * fontPx);
    ctx.fill();
    ctx.restore();
  }

  ctx.globalAlpha = layer.opacity;

  // 2. glow (two passes so it reads as light, not as a blur)
  if (fx.glow > 0) {
    ctx.save();
    ctx.shadowColor = rgba(fx.glowColor, 1);
    ctx.shadowBlur = (fx.glow / 100) * fontPx;
    for (let i = 0; i < 2; i++) drawRuns('fill', rgba(fx.glowColor, 1));
    ctx.restore();
  }

  // 3. drop shadow
  if (fx.shadow > 0) {
    ctx.save();
    const sx = (fx.shadowX / 100) * fontPx, sy = (fx.shadowY / 100) * fontPx;
    ctx.shadowColor = rgba(fx.shadowColor, fx.shadow);
    ctx.shadowBlur = (fx.shadowBlur / 100) * fontPx;
    // canvas shadow offsets ignore the transform, so turn them with the text
    ctx.shadowOffsetX = sx * Math.cos(rot) - sy * Math.sin(rot);
    ctx.shadowOffsetY = sx * Math.sin(rot) + sy * Math.cos(rot);
    if (fx.stroke > 0) { ctx.lineWidth = 2 * (fx.stroke / 100) * fontPx; drawRuns('stroke'); }
    drawRuns('fill');
    ctx.restore();
  }

  // 4. outline (painted under the fill so it only grows outwards)
  if (fx.stroke > 0) { ctx.lineWidth = 2 * (fx.stroke / 100) * fontPx; drawRuns('stroke'); }

  // 5. fill
  drawRuns('fill');
  // 6a. underline / strikethrough set on single runs with [u] and [s]
  for (const r of runs) {
    if (r.a !== undefined || (!r.style?.underline && !r.style?.strike)) continue;
    const px = fontPx * (r.style.size ?? 1) * (r.style.sup || r.style.sub ? SUPSUB_SCALE : 1), th = Math.max(1, px * 0.06), ry = r.y - baselineShift(r.style) * fontPx;
    ctx.fillStyle = r.style.color || fx.color;
    if (r.style.underline) ctx.fillRect(r.x, ry + px * 0.1, r.w, th);
    if (r.style.strike) ctx.fillRect(r.x, ry - px * 0.3, r.w, th);
  }
  // 6. underline / strikethrough (one rule per line)
  if ((layer.underline || layer.strike) && !L.glyphs) {
    ctx.fillStyle = fx.color;
    const th = Math.max(1, fontPx * 0.06);
    for (const ln of L.lines) {
      if (ln.width <= 0) continue;
      const x0 = L.box.x + ln.offset;
      if (layer.underline) ctx.fillRect(x0, L.box.y + ln.baseline + fontPx * 0.1, ln.width, th);
      if (layer.strike) ctx.fillRect(x0, L.box.y + ln.baseline - fontPx * 0.3, ln.width, th);
    }
  }
  ctx.restore();
}

export function drawScrim(ctx: Ctx, s: Scrim, W: number, H: number) {
  if (s.side === 'none' || s.strength <= 0) return;
  const a = Math.min(1, s.strength);
  const grad = (x0: number, y0: number, x1: number, y1: number) => {
    const g = ctx.createLinearGradient(x0, y0, x1, y1);
    g.addColorStop(0, rgba(s.color, a)); g.addColorStop(0.45, rgba(s.color, a * 0.62)); g.addColorStop(0.8, rgba(s.color, a * 0.18)); g.addColorStop(1, rgba(s.color, 0));
    return g;
  };
  ctx.save();
  if (s.side === 'left') ctx.fillStyle = grad(0, 0, W * 0.7, 0);
  else if (s.side === 'right') ctx.fillStyle = grad(W, 0, W * 0.3, 0);
  else if (s.side === 'top') ctx.fillStyle = grad(0, 0, 0, H * 0.65);
  else if (s.side === 'bottom') ctx.fillStyle = grad(0, H, 0, H * 0.35);
  else ctx.fillStyle = rgba(s.color, a * 0.55);
  ctx.fillRect(0, 0, W, H);
  ctx.restore();
}

export function drawCover(ctx: Ctx, img: CanvasImageSource & { width?: number; height?: number }, W: number, H: number) {
  const iw = (img as HTMLImageElement).naturalWidth || (img as HTMLCanvasElement).width || 1;
  const ih = (img as HTMLImageElement).naturalHeight || (img as HTMLCanvasElement).height || 1;
  const k = Math.max(W / iw, H / ih);
  const w = iw * k, h = ih * k;
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, (W - w) / 2, (H - h) / 2, w, h);
}

export interface DrawOptions { selectedId?: string | null; chrome?: boolean }

/** Draws the whole design. Returns each text layer's layout (used for dragging and hit-testing). */
export function drawDesign(ctx: Ctx, bg: CanvasImageSource | null, doc: DesignDoc, W: number, H: number, opts: DrawOptions = {}): LayerLayout[] {
  ctx.save();
  ctx.clearRect(0, 0, W, H);
  if (bg) drawCover(ctx, bg as CanvasImageSource & { width?: number; height?: number }, W, H);
  else {
    const g = ctx.createLinearGradient(0, 0, W, H);
    g.addColorStop(0, '#0c1511'); g.addColorStop(1, '#16251c');
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  }
  drawScrim(ctx, doc.scrim, W, H);
  const layouts: LayerLayout[] = [];
  for (const layer of doc.layers) {
    if (!layer.visible || !layer.text.trim()) continue;
    const L = layoutLayer(ctx, layer, W, H);
    drawLayer(ctx, L);
    layouts.push(L);
  }
  if (doc.logo) drawLogo(ctx as CanvasRenderingContext2D, doc.logo, W, H);
  if (opts.chrome && opts.selectedId) {
    const sel = layouts.find(l => l.layer.id === opts.selectedId);
    if (sel) drawSelection(ctx, sel, W);
  }
  ctx.restore();
  return layouts;
}

function drawSelection(ctx: Ctx, L: LayerLayout, W: number) {
  const cx = L.box.x + L.box.w / 2, cy = L.box.y + L.box.h / 2;
  ctx.save();
  if (L.layer.rotation) { ctx.translate(cx, cy); ctx.rotate((L.layer.rotation * Math.PI) / 180); ctx.translate(-cx, -cy); }
  const u = Math.max(1, W / 900);
  ctx.setLineDash([6 * u, 4 * u]);
  ctx.lineWidth = 1.5 * u;
  ctx.strokeStyle = '#36C8FF';
  ctx.strokeRect(L.box.x, L.box.y, L.box.w, L.box.h);
  ctx.setLineDash([]);
  ctx.fillStyle = '#36C8FF';
  const hs = 7 * u; // width handle on the right edge
  ctx.fillRect(L.box.x + L.box.w - hs / 2, L.box.y + L.box.h / 2 - hs, hs, hs * 2);
  ctx.restore();
}

/* ---------------------------------------------------------------- hit-test */

export type Hit = { id: string; part: 'move' | 'width' };

export function hitTest(layouts: LayerLayout[], px: number, py: number, W: number): Hit | null {
  const u = Math.max(1, W / 900);
  for (let i = layouts.length - 1; i >= 0; i--) {
    const L = layouts[i];
    const cx = L.box.x + L.box.w / 2, cy = L.box.y + L.box.h / 2;
    const r = (-L.layer.rotation * Math.PI) / 180;
    const dx = px - cx, dy = py - cy;
    const lx = cx + dx * Math.cos(r) - dy * Math.sin(r);
    const ly = cy + dx * Math.sin(r) + dy * Math.cos(r);
    const hs = 12 * u;
    if (Math.abs(lx - (L.box.x + L.box.w)) <= hs && Math.abs(ly - cy) <= hs * 1.6) return { id: L.layer.id, part: 'width' };
    const x0 = Math.min(L.box.x, L.ink.x), x1 = Math.max(L.box.x + L.box.w, L.ink.x + L.ink.w);
    if (lx >= x0 && lx <= x1 && ly >= L.box.y - 4 * u && ly <= L.box.y + L.box.h + 4 * u) return { id: L.layer.id, part: 'move' };
  }
  return null;
}

/* ------------------------------------------------------------ export + tools */

export async function renderToCanvas(bg: CanvasImageSource | null, doc: DesignDoc, width = doc.width, height = doc.height): Promise<HTMLCanvasElement> {
  await ensureFonts(doc.layers);
  if (doc.logo) await preloadLogo(doc.logo.src);
  const c = document.createElement('canvas');
  c.width = width; c.height = height;
  const ctx = c.getContext('2d');
  if (!ctx) throw new Error('Canvas is not available.');
  drawDesign(ctx, bg, doc, width, height);
  return c;
}

/** Looks at the picture behind a layer and suggests a readable text colour + outline. */
export function suggestColors(bg: CanvasImageSource | null, layer: TextLayer, W: number, H: number): { color: string; strokeColor: string; dark: boolean } {
  const c = document.createElement('canvas');
  const sw = 160, sh = Math.max(1, Math.round((160 * H) / W));
  c.width = sw; c.height = sh;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  if (!ctx || !bg) return { color: '#FFFFFF', strokeColor: '#000000', dark: true };
  drawCover(ctx, bg as CanvasImageSource & { width?: number; height?: number }, sw, sh);
  const x = Math.max(0, Math.floor(layer.x * sw)), y = Math.max(0, Math.floor(layer.y * sh));
  const w = Math.max(1, Math.min(sw - x, Math.floor(layer.w * sw))), h = Math.max(1, Math.min(sh - y, Math.floor((layer.size / 100) * 2.4 * sh)));
  const data = ctx.getImageData(x, y, w, h).data;
  let sum = 0;
  for (let i = 0; i < data.length; i += 4) sum += 0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2];
  const lum = sum / (data.length / 4) / 255;
  const dark = lum < 0.55;
  return dark ? { color: '#FFFFFF', strokeColor: '#000000', dark } : { color: '#101010', strokeColor: '#FFFFFF', dark };
}

export const scriptSummary = (text: string) => scriptsIn(stripMarkup(text));
