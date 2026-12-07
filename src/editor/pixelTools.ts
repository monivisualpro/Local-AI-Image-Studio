/**
 * Pixel-edit tools driven by pointer events: Pencil, Dodge, Burn, Sponge, Smudge, Colour Replacement, History Brush,
 * Background Eraser, Healing, Spot Healing, Red Eye, Magic Eraser and Patch. The maths lives in retouch.ts (unit tested);
 * this class owns the stroke state. Works on the active layer's pixels in layer space, limited by the selection,
 * and the controller commits one undo step per stroke.
 */
import type { EditorDoc, Layer } from './doc';
import { type Pt, docToLocal, localToDoc } from './geometry';
import { type Mask, dabMask, newMask, polygonMask, strokeSegment, wandMask, cloneMask } from './pixels';
import * as R from './retouch';
import type { ToolId } from './types';
import { healFromSource, healFromSampler, spotHeal, type SpotMode, type Rect, type Sampler } from './algo/retouchOps';
import { isTranslation, offsetOf, mapPoint, sampleBilinear, type Mapping } from './algo/cloneSource';

export const PIXEL_TOOLS: ToolId[] = ['pencil', 'dodge', 'burn', 'sponge', 'smudge', 'colorreplace', 'histbrush', 'bgeraser', 'heal', 'spot', 'redeye', 'magiceraser', 'patch', 'patternstamp', 'liquify', 'blur', 'sharpen', 'arthistory', 'mixer'];
export const isPixelTool = (t: string): t is ToolId => (PIXEL_TOOLS as string[]).includes(t);
export const PIXEL_LABEL: Record<string, string> = {
  pencil: 'Pencil', blur: 'Blur', arthistory: 'Art history brush', mixer: 'Mixer brush', sharpen: 'Sharpen', dodge: 'Dodge', burn: 'Burn', sponge: 'Sponge', smudge: 'Smudge', colorreplace: 'Colour replacement', histbrush: 'History brush',
  bgeraser: 'Background eraser', heal: 'Healing brush', spot: 'Spot healing', redeye: 'Red eye', magiceraser: 'Magic eraser', patch: 'Patch', patternstamp: 'Pattern stamp', liquify: 'Liquify',
};

export interface PixelOpts {
  size: number; hardness: number; opacity: number; flow: number; spacing: number; tolerance: number; contiguous: boolean;
  fg: string; range: R.ToneRange; sponge: 'saturate' | 'desaturate'; histSource: number; pattern: R.Pattern; warp: R.WarpMode; spotMode: SpotMode;   // history list index; -1 = state before this stroke
}
export interface PixelHost {
  doc: () => EditorDoc;
  opts: () => PixelOpts;
  zoom: () => number;
  selectionToLayerMask: (L: Layer) => Mask;
  stampSrc: () => Pt | null;
  /** Clone Source mapping for a stroke starting at this document point (scale / rotation / flips; remembers the aligned anchor). */
  cloneMap: (first: Pt) => Mapping | null;
  /** Flattened picture when "Sample: All layers" is on, else null. */
  compositeData: () => ImageData | null;
  commit: (label: string) => void;
  emit: () => void;
  message: (text: string, kind?: 'info' | 'error' | 'ok') => void;
  /** Pixel layers only: converts text/shape layers to pixels first (asks nothing: tells the user). */
  rasterizeIfNeeded: (L: Layer) => void;
  /** Pen pressure multipliers for brush size and opacity (both 1 for a mouse or when the options are off). */
  pressure?: () => { size: number; opacity: number };
}

const rgb = (hex: string): [number, number, number] => { const h = hex.replace('#', ''), n = parseInt(h.length === 3 ? h.split('').map(c => c + c).join('') : h.padEnd(6, '0').slice(0, 6), 16) || 0; return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };

interface Active {
  tool: ToolId; L: Layer; img: ImageData; ctx: CanvasRenderingContext2D; weight: R.Weight | undefined; r: number; last: Pt; carry: number;
  sample?: [number, number, number]; source?: ImageData; offset?: Pt; sampler?: Sampler; smudge?: R.Carry; wet?: R.Wet; spot?: Mask; cov?: Mask; healRect?: Rect; healAt?: number; dirty: { x0: number; y0: number; x1: number; y1: number };
  label: string; moved: boolean; pdx?: number; pdy?: number;
}

export class PixelTools {
  private host: PixelHost;
  private a: Active | null = null;
  /** Spot-healing stroke in document space, for the red live preview. */
  spotPath: Pt[] = [];
  /** Patch tool: the outlined area, the drag offset (document pixels) and which phase we are in. */
  patch: { pts: Pt[]; off: Pt; phase: 'draw' | 'ready' | 'drag'; start: Pt } | null = null;
  constructor(host: PixelHost) { this.host = host; }
  get active() { return this.a !== null; }
  reset() { this.a = null; this.spotPath = []; this.patch = null; }

  private target(): Layer | null {
    const h = this.host, L = h.doc().active;
    if (!L) { h.message('Add or select a layer first.', 'info'); return null; }
    if (L.locked) { h.message('That layer is locked. Unlock it first.', 'info'); return null; }
    if (!L.visible) { h.message('That layer is hidden.', 'info'); return null; }
    if (L.kind === 'text' || L.kind === 'shape') { h.rasterizeIfNeeded(L); h.message('The layer was converted to pixels so it can be edited.', 'info'); }
    return L;
  }
  private weightFor(L: Layer): R.Weight | undefined {
    if (!this.host.doc().sel) return undefined;
    const m = this.host.selectionToLayerMask(L), w = m.w; return (x, y) => m.data[y * w + x] / 255;
  }

  /** Pointer down. Returns true when a drag has started and the controller should route moves/up to this class. */
  down(tool: ToolId, p: Pt, mods: { alt: boolean }): boolean {
    if (tool === 'patch') return this.patchDown(p);
    if (tool === 'heal' && mods.alt) return false;   // Alt-click only picks the source (the controller handles that)
    const h = this.host, o = h.opts();
    if (tool === 'heal' && !h.stampSrc()) { h.message('Alt-click a clean area first to choose where to copy from.', 'info'); return false; }
    const L = this.target(); if (!L) return false;
    const cw = L.canvas.width, ch = L.canvas.height, ctx = L.canvas.getContext('2d', { willReadFrequently: true })!, img = ctx.getImageData(0, 0, cw, ch), k = Math.abs(L.sx) || 1;
    const a: Active = { tool, L, img, ctx, weight: this.weightFor(L), r: Math.max(0.5, o.size / 2 / k), last: p, carry: 0, dirty: { x0: cw, y0: ch, x1: 0, y1: 0 }, label: PIXEL_LABEL[tool] ?? 'Edit', moved: false };
    const l = docToLocal(L, cw, ch, p);
    if (tool === 'colorreplace' || tool === 'bgeraser') { const px = Math.min(cw - 1, Math.max(0, Math.floor(l.x))), py = Math.min(ch - 1, Math.max(0, Math.floor(l.y))), i = (py * cw + px) * 4; a.sample = [img.data[i], img.data[i + 1], img.data[i + 2]]; }
    if (tool === 'smudge') a.smudge = R.startCarry(img, l.x, l.y, a.r);
    if (tool === 'heal') {
      a.cov = newMask(cw, ch); a.source = new ImageData(new Uint8ClampedArray(img.data), cw, ch);
      const map = h.cloneMap(p)!, all = h.compositeData(), snap = all ?? a.source;
      if (isTranslation(map) && !all) { const o = offsetOf(map), la = docToLocal(L, cw, ch, { x: 0, y: 0 }), lb = docToLocal(L, cw, ch, { x: -o.x, y: -o.y }); a.offset = { x: lb.x - la.x, y: lb.y - la.y }; }
      else {   // scaled / rotated / flipped / all-layers source: resample through the mapping
        a.offset = { x: 0, y: 0 };
        a.sampler = (gx, gy) => { const dp = localToDoc(L, cw, ch, { x: gx + 0.5, y: gy + 0.5 }), sp = mapPoint(map, dp.x, dp.y), at = all ? sp : docToLocal(L, cw, ch, sp), q = sampleBilinear(snap, at.x, at.y); return q[3] < 1e-3 ? null : q; };
      }
    }
    if (tool === 'mixer') { const c = rgb(o.fg); a.wet = { r: c[0], g: c[1], b: c[2], a: 255 }; }
    if (tool === 'histbrush' || tool === 'arthistory') {
      const d = h.doc(), idx = o.histSource < 0 ? d.historyList().findIndex(e => e.current) : o.histSource, src = d.historyLayerCanvas(idx, L.id);
      if (!src || src.width !== cw || src.height !== ch) { h.message('That history state has no picture for this layer (or it was resized). Pick another state in the options bar.', 'info'); return false; }
      a.source = src.getContext('2d', { willReadFrequently: true })!.getImageData(0, 0, cw, ch);
    }
    if (tool === 'spot') { a.spot = newMask(cw, ch); this.spotPath = [p]; }
    if (tool === 'magiceraser') { this.magicErase(a, l); this.finish(a); return false; }
    if (tool === 'redeye') { this.redEye(a, l); this.finish(a); return false; }
    this.a = a; this.dab(a, l); this.flush(a);
    return true;
  }
  move(p: Pt) {
    const a = this.a, h = this.host; if (!a) { this.patchMove(p); return; }
    const sp = Math.max(0.05, h.opts().spacing), cw = a.L.canvas.width, ch = a.L.canvas.height;
    a.pdx = p.x - a.last.x; a.pdy = p.y - a.last.y;
    a.carry = strokeSegment(a.last, p, a.r * Math.abs(a.L.sx || 1), sp, (x, y) => this.dab(a, docToLocal(a.L, cw, ch, { x, y })), a.carry);
    a.last = p; a.moved = true; if (a.tool === 'spot') this.spotPath.push(p);
    if (a.tool === 'heal') this.healStroke(a, false);
    this.flush(a);
  }
  up(p: Pt): void {
    if (this.patch && this.patch.phase !== 'ready') { this.patchUp(p); return; }
    const a = this.a; if (!a) return;
    if (a.tool === 'spot' && a.spot) this.spotFill(a);
    if (a.tool === 'heal') this.healStroke(a, true);
    this.a = null; this.spotPath = [];
    this.finish(a);
  }

  /* ------------------------------------------------------------ stroke pieces */
  private dab(a: Active, l: Pt) {
    const pm = this.host.pressure?.() ?? { size: 1, opacity: 1 }, o0 = this.host.opts(), o = pm.opacity === 1 ? o0 : { ...o0, opacity: o0.opacity * pm.opacity };
    const img = a.img, r = Math.max(0.5, a.r * pm.size), hard = o.hardness, w = a.weight, tol = Math.max(0.01, o.tolerance / 100);
    switch (a.tool) {
      case 'pencil': R.pencilDab(img, l.x, l.y, r, rgb(o.fg), o.opacity, w); break;
      case 'dodge': R.dodgeBurn(img, l.x, l.y, r, hard, o.opacity * 0.25, 'dodge', o.range, w); break;
      case 'burn': R.dodgeBurn(img, l.x, l.y, r, hard, o.opacity * 0.25, 'burn', o.range, w); break;
      case 'blur': R.blurDab(img, l.x, l.y, r, hard, o.opacity, w); break;
      case 'sharpen': R.sharpenDab(img, l.x, l.y, r, hard, o.opacity, w); break;
      case 'arthistory': if (a.source) R.artHistoryDab(img, a.source, l.x, l.y, r, hard, o.opacity * o.flow, w); break;
      case 'mixer': if (a.wet) R.mixerDab(img, l.x, l.y, r, hard, a.wet, o.opacity, o.flow * 0.5, w); break;
      case 'sponge': R.sponge(img, l.x, l.y, r, hard, o.flow * 0.5, o.sponge, w); break;
      case 'smudge': if (a.smudge) R.smudgeDab(img, l.x, l.y, r, hard, o.opacity, a.smudge, w); break;
      case 'colorreplace': if (a.sample) R.colorReplaceDab(img, l.x, l.y, r, hard, a.sample, tol, rgb(o.fg), o.opacity, w); break;
      case 'histbrush': if (a.source) R.restoreDab(img, a.source, l.x, l.y, r, hard, o.opacity * o.flow, w); break;
      case 'bgeraser': if (a.sample) R.eraseBackgroundDab(img, l.x, l.y, r, hard, a.sample, tol, w); break;
      case 'heal': if (a.cov) dabMask(a.cov, l.x, l.y, r, hard, 1, false); break;   // coverage only; the Poisson solve runs over the whole stroke
      case 'patternstamp': R.patternDab(img, o.pattern, l.x, l.y, r, hard, o.opacity * o.flow, w); break;
      case 'liquify': { const k = Math.abs(a.L.sx) || 1, dx = (a.pdx ?? 0) / k, dy = (a.pdy ?? 0) / k; R.warpDab(img, l.x, l.y, r, hard, Math.min(1, o.opacity), o.warp, dx, dy, w); break; }
      case 'spot': if (a.spot) dabMask(a.spot, l.x, l.y, r, 1, 1, false); break;
    }
    const pad = r + 2, d = a.dirty; d.x0 = Math.min(d.x0, Math.floor(l.x - pad)); d.y0 = Math.min(d.y0, Math.floor(l.y - pad)); d.x1 = Math.max(d.x1, Math.ceil(l.x + pad)); d.y1 = Math.max(d.y1, Math.ceil(l.y + pad));
  }
  /** Writes the changed part of the work buffer back into the layer canvas. */
  private flush(a: Active) {
    if (a.tool === 'spot') return;   // spot healing changes pixels only on release
    const cw = a.img.width, ch = a.img.height, d = a.dirty, x = Math.max(0, d.x0), y = Math.max(0, d.y0), w = Math.min(cw, d.x1) - x, h = Math.min(ch, d.y1) - y;
    if (w > 0 && h > 0) a.ctx.putImageData(a.img, 0, 0, x, y, w, h);
    d.x0 = cw; d.y0 = ch; d.x1 = 0; d.y1 = 0;
    this.host.doc().bump(a.L); this.host.emit();
  }
  private finish(a: Active) {
    this.flush(a);
    this.host.doc().bump(a.L); this.host.commit(a.label); this.host.emit();
  }
  /** Weighted coverage (stroke × selection) as a flat 0..255 map. */
  private coverage(a: Active, m: Mask): Uint8ClampedArray {
    if (!a.weight) return m.data;
    const out = new Uint8ClampedArray(m.data.length), w = m.w;
    for (let i = 0; i < out.length; i++) if (m.data[i]) out[i] = Math.round(m.data[i] * a.weight(i % w, (i / w) | 0));
    return out;
  }
  /** Healing brush (classic model): Poisson seamless clone of the source over the whole stroke; redone while painting, throttled for big strokes. */
  private healStroke(a: Active, final: boolean) {
    if (!a.cov || !a.source || !a.offset) return;
    const now = Date.now(), area = a.healRect ? a.healRect.w * a.healRect.h : 0;
    if (!final && a.healAt && now - a.healAt < (area > 90000 ? 400 : area > 20000 ? 150 : 0)) return;
    const cw = a.img.width, prev = a.healRect;
    if (prev) for (let y = prev.y; y < prev.y + prev.h; y++) { const o = (y * cw + prev.x) * 4; a.img.data.set(a.source.data.subarray(o, o + prev.w * 4), o); }
    const cov = this.coverage(a, a.cov), op = this.host.opts().opacity;
    const r = a.sampler ? healFromSampler(a.img, cov, a.sampler, op) : healFromSource(a.img, cov, a.source, a.offset.x, a.offset.y, op);
    a.healAt = Date.now();
    if (r) { a.healRect = prev ? union(prev, r) : r; const d = a.dirty; d.x0 = Math.min(d.x0, a.healRect.x); d.y0 = Math.min(d.y0, a.healRect.y); d.x1 = Math.max(d.x1, a.healRect.x + a.healRect.w); d.y1 = Math.max(d.y1, a.healRect.y + a.healRect.h); }
  }
  /** Spot healing: the painted region is filled by the upstream project's content-aware / texture / proximity algorithms. */
  private spotFill(a: Active) {
    const m = a.spot!, cov = this.coverage(a, m); let any = false;
    for (let i = 0; i < cov.length; i++) if (cov[i] > 127) { any = true; break; }
    if (!any) return;
    const r = spotHeal(a.img, cov, this.host.opts().spotMode);
    if (r) a.ctx.putImageData(a.img, 0, 0, r.x, r.y, r.w, r.h);
  }
  private magicErase(a: Active, l: Pt) {
    const cw = a.img.width, ch = a.img.height, o = this.host.opts();
    const m = wandMask(a.img.data, cw, ch, l.x, l.y, o.tolerance, o.contiguous);
    if (a.weight) for (let y = 0; y < ch; y++) for (let x = 0; x < cw; x++) { const i = y * cw + x; if (m.data[i]) m.data[i] = Math.round(m.data[i] * a.weight(x, y)); }
    R.eraseMask(a.img, m.data);
    a.ctx.putImageData(a.img, 0, 0);
  }
  private redEye(a: Active, l: Pt) {
    const L = a.L, o = this.host.opts(), hasSel = Boolean(this.host.doc().sel);
    const mask = hasSel ? this.host.selectionToLayerMask(L).data : undefined;
    const n = R.removeRedEye(a.img, l.x, l.y, a.r, Math.max(0.2, o.opacity), mask);
    if (!n) this.host.message('No red pixels found there. Click on the red pupil, or raise the brush size.', 'info'); else a.ctx.putImageData(a.img, 0, 0);
  }

  /* ----------------------------------------------------------------- patch */
  private patchDown(p: Pt): boolean {
    const L = this.target(); if (!L) return false;
    const pt = this.patch;
    if (pt && pt.phase === 'ready' && inPoly(pt.pts, p)) { this.patch = { ...pt, phase: 'drag', start: p, off: { x: 0, y: 0 } }; return true; }
    this.patch = { pts: [p], off: { x: 0, y: 0 }, phase: 'draw', start: p }; return true;
  }
  private patchMove(p: Pt) {
    const pt = this.patch; if (!pt) return;
    if (pt.phase === 'draw') { const l = pt.pts[pt.pts.length - 1]; if (Math.hypot(l.x - p.x, l.y - p.y) > 1.5 / Math.max(0.05, this.host.zoom())) pt.pts.push(p); }
    else if (pt.phase === 'drag') pt.off = { x: p.x - pt.start.x, y: p.y - pt.start.y };
    this.host.emit();
  }
  private patchUp(p: Pt) {
    const pt = this.patch; if (!pt) return;
    if (pt.phase === 'draw') { if (pt.pts.length < 3) { this.patch = null; return; } pt.phase = 'ready'; this.host.message('Now drag the outlined area onto a clean area, then release.', 'info'); this.host.emit(); return; }
    if (pt.phase === 'drag') {
      const L = this.host.doc().active; const off = pt.off; const pts = pt.pts;
      this.patch = null;
      if (!L || Math.hypot(off.x, off.y) < 1) { this.host.emit(); return; }
      const cw = L.canvas.width, ch = L.canvas.height, ctx = L.canvas.getContext('2d', { willReadFrequently: true })!, img = ctx.getImageData(0, 0, cw, ch);
      const mask = polygonMask(cw, ch, pts.map(q => docToLocal(L, cw, ch, q)));
      const w = this.weightFor(L); if (w) for (let y = 0; y < ch; y++) for (let x = 0; x < cw; x++) { const i = y * cw + x; if (mask.data[i]) mask.data[i] = Math.round(mask.data[i] * w(x, y)); }
      const a = docToLocal(L, cw, ch, { x: pts[0].x, y: pts[0].y }), b = docToLocal(L, cw, ch, { x: pts[0].x + off.x, y: pts[0].y + off.y });
      const snap = new ImageData(new Uint8ClampedArray(img.data), cw, ch);
      healFromSource(img, mask.data, snap, Math.round(b.x - a.x), Math.round(b.y - a.y), 1);
      ctx.putImageData(img, 0, 0); this.host.doc().bump(L); this.host.commit('Patch'); this.host.emit();
      void p; void cloneMask;
    }
  }
}

function union(a: Rect, b: Rect): Rect { const x0 = Math.min(a.x, b.x), y0 = Math.min(a.y, b.y), x1 = Math.max(a.x + a.w, b.x + b.w), y1 = Math.max(a.y + a.h, b.y + b.h); return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 }; }

function inPoly(pts: Pt[], p: Pt): boolean {
  let inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const a = pts[i], b = pts[j];
    if ((a.y > p.y) !== (b.y > p.y) && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) inside = !inside;
  }
  return inside;
}
