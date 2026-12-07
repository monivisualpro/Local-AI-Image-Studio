/** The Editor document: a stack of canvas layers with transforms, masks, effects, a selection and undo history. Browser only. */
import { cleanWarp, warpText } from './warpText.ts';
import { applyAntiAlias, cleanAA } from './antiAlias.ts';
import { defaultTypeOver } from './typeStyles.ts';
import { layoutLayer, drawLayer } from '../design/render';
import { ensureFonts } from '../design/fonts';
import { makeLayer as makeTextData } from '../design/styles';
import type { TextLayer } from '../design/types';
import { type Mask, cloneMask, maskToRGBA, newMask } from './pixels';
import { effectiveMask, maskPropsKey, vectorMaskKey, renderFill, isDefaultMaskProps, cloneFill, fillLabel, type FillSpec } from './fillMask';
import { trace } from './paths';
import { makePattern } from './retouch';
import { History, historyLimitFor } from './history';
import type { Slice } from './slices';
import { verticalColumns, columnLeft, columnWidth } from './vertical';
import { SHAPE_KINDS, shapePoints, dashArray, type ShapeKind } from './shapes';
import { applyBlendIf, isDefault as isDefaultBlendIf } from './blendIf';
import { type PathStore, cloneStore, newStore } from './paths';
import { compositeOp } from './blend';
import { type Xf, fitInside } from './geometry';
import { applyAdjust, cloneAdjust, isNeutralAdjust, NEUTRAL_ADJUST as NEUTRAL_ADJUST_PARAMS, type AdjustParams } from './adjust';
import { type LayerMeta, type LayerKind, type ShapeData, NEUTRAL_ADJ, NO_OUTLINE, NO_SHADOW } from './types';
import { runSmartStack, smartKey } from './smartFx';
import { type LayerEffect, EFFECT_RENDER_ORDER, isEffectVisible, cloneEffect, createDefaultEffects } from './effects';

let revCounter = 1;
const nextRev = () => revCounter++;
let idCounter = 1;
export const newId = () => `E${Date.now().toString(36)}${(idCounter++).toString(36)}`;

export interface Layer extends LayerMeta {
  canvas: HTMLCanvasElement;
  mask: Mask | null;            // same size as canvas
  fmask?: Mask | null;          // smart-filter mask (layer-canvas size): black = unfiltered, white = filtered
  fmaskRev?: number;
  pixRev: number;
  maskRev: number;
}

interface SnapLayer { meta: LayerMeta; canvas: HTMLCanvasElement; mask: Mask | null; pixRev: number; maskRev: number; fmask?: Mask | null; fmaskRev?: number }
interface Snap { w: number; h: number; bg: string | null; layers: SnapLayer[]; activeId: string | null; sel: Mask | null; paths: PathStore; label: string }

export const makeCanvas = (w: number, h: number): HTMLCanvasElement => {
  const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h)); return c;
};
const ctx2 = (c: HTMLCanvasElement) => c.getContext('2d', { willReadFrequently: false }) as CanvasRenderingContext2D;
const cloneCanvas = (c: HTMLCanvasElement) => { const o = makeCanvas(c.width, c.height); ctx2(o).drawImage(c, 0, 0); return o; };
const clone = <T,>(v: T): T => JSON.parse(JSON.stringify(v));

const metaOf = (L: Layer): LayerMeta => {
  const { canvas: _c, mask: _m, pixRev: _p, maskRev: _r, fmask: _fm, fmaskRev: _fr, ...meta } = L;   // eslint-disable-line @typescript-eslint/no-unused-vars
  return clone(meta);
};

export function adjFilter(a: LayerMeta['adj']): string {
  const f: string[] = [];
  if (a.brightness !== 1) f.push(`brightness(${a.brightness})`);
  if (a.contrast !== 1) f.push(`contrast(${a.contrast})`);
  if (a.saturation !== 1) f.push(`saturate(${a.saturation})`);
  if (a.hue) f.push(`hue-rotate(${a.hue}deg)`);
  if (a.blur) f.push(`blur(${a.blur}px)`);
  return f.join(' ') || 'none';
}

const maskCanvasCache = new WeakMap<Mask, HTMLCanvasElement>();
export function maskToCanvas(m: Mask): HTMLCanvasElement {
  const hit = maskCanvasCache.get(m); if (hit) return hit;
  const c = makeCanvas(m.w, m.h);
  ctx2(c).putImageData(new ImageData(maskToRGBA(m) as unknown as Uint8ClampedArray<ArrayBuffer>, m.w, m.h), 0, 0);
  maskCanvasCache.set(m, c);
  return c;
}
/** Call after mutating a Mask in place so the cached canvas is rebuilt. */
/** Paints a fill spec over a whole canvas. */
export function paintFill(c: HTMLCanvasElement, f: FillSpec) {
  const data = renderFill(f, c.width, c.height, makePattern);
  ctx2(c).putImageData(new ImageData(data as unknown as Uint8ClampedArray<ArrayBuffer>, c.width, c.height), 0, 0);
}
export const invalidateMask = (m: Mask) => { maskCanvasCache.delete(m); };

/** The raster mask as it is drawn: stored Density / Feather applied on top of the painted mask. Cached per mask and settings. */
const propsCache = new WeakMap<Mask, { key: string; canvas: HTMLCanvasElement }>();
export function layerMaskCanvas(L: { mask: Mask | null; maskProps?: import('./fillMask').MaskProps }): HTMLCanvasElement | null {
  if (!L.mask) return null;
  if (isDefaultMaskProps(L.maskProps)) return maskToCanvas(L.mask);
  const key = maskPropsKey(L.maskProps), hit = propsCache.get(L.mask); if (hit && hit.key === key) return hit.canvas;
  const m = effectiveMask(L.mask, L.maskProps), c = makeCanvas(m.w, m.h);
  ctx2(c).putImageData(new ImageData(maskToRGBA(m) as unknown as Uint8ClampedArray<ArrayBuffer>, m.w, m.h), 0, 0);
  propsCache.set(L.mask, { key, canvas: c }); return c;
}
/** Draws a vector mask's shape into a w x h canvas; `localW`/`localH` is the size of the layer space the path lives in. */
export function vectorMaskCanvas(v: import('./fillMask').VectorMask, w: number, h: number, localW: number, localH: number): HTMLCanvasElement {
  const c = makeCanvas(w, h), x = ctx2(c);
  if (v.path) { x.scale(w / localW, h / localH); x.beginPath(); trace(x, v.path); x.fillStyle = '#fff'; x.fill('evenodd'); }
  return c;
}
/** Applies the layer's raster mask (with properties) and its vector mask to what is already drawn on `cx` (size w x h). */
export function applyLayerMasks(cx: CanvasRenderingContext2D, L: { mask: Mask | null; maskOn: boolean; maskProps?: import('./fillMask').MaskProps; vmask?: import('./fillMask').VectorMask }, w: number, h: number, localW = w, localH = h) {
  cx.save(); cx.globalCompositeOperation = 'destination-in';
  if (L.mask && L.maskOn) { const mc = layerMaskCanvas(L); if (mc) cx.drawImage(mc, 0, 0, w, h); }
  if (L.vmask && L.vmask.on) cx.drawImage(vectorMaskCanvas(L.vmask, w, h, localW, localH), 0, 0);
  cx.restore();
}
export const maskStateKey = (L: { maskRev: number; maskOn: boolean; maskProps?: import('./fillMask').MaskProps; vmask?: import('./fillMask').VectorMask; maskXf?: import('./fillMask').LayerXf | null }) =>
  `${L.maskRev}|${+L.maskOn}|${maskPropsKey(L.maskProps)}|${vectorMaskKey(L.vmask)}${L.maskXf ? '|u' + JSON.stringify(L.maskXf) : ''}`;

interface Eff { key: string; canvas: HTMLCanvasElement; pad: number }

export class EditorDoc {
  w: number; h: number;
  bg: string | null = '#ffffff';           // null = transparent
  layers: Layer[] = [];                    // bottom -> top
  activeId: string | null = null;
  sel: Mask | null = null;                 // current selection (document size)
  /** Note-tool pins (saved in the project file; not part of undo). */
  notes: { id: string; x: number; y: number; text: string }[] = [];
  slices: Slice[] = [];                  // Slice tool rectangles (exported as separate PNGs; saved in projects)
  /** File ▸ Info fields saved in the project file. */
  meta: { title: string; author: string; copyright: string; description: string } = { title: '', author: '', copyright: '', description: '' };
  /** Saved selections (Select ▸ Save Selection). Saved in the project file; not part of undo. */
  alpha: { id: string; name: string; mask: Mask }[] = [];
  comps: import('./layerComps').Comp[] = [];   // Layer Comps (saved with the project; not part of undo)
  measureScale: import('./measure').MeasureScale | null = null;   // Image > Analysis > Set Measurement Scale
  measureLog: import('./measure').LogRow[] = [];
  dataSets: import('./dataSets').DataSet[] = [];   // Image > Data Sets (saved with the project; adding or deleting sets is not part of undo)
  paths: PathStore = newStore();           // Pen tool paths (part of undo history and saved in projects)
  version = 0;                             // bumps on every change; React watches it
  private eff = new Map<string, Eff>();
  private history: History<Snap>;
  private lastSnap = new Map<string, SnapLayer>();
  name = 'Untitled';

  constructor(w: number, h: number, bg: string | null = '#ffffff') {
    this.w = Math.round(w); this.h = Math.round(h); this.bg = bg;
    this.history = new History<Snap>(this.capture('New document'), 30);
  }

  get active(): Layer | null { return this.layers.find(l => l.id === this.activeId) || null; }
  byId = (id: string) => this.layers.find(l => l.id === id) || null;
  touch() { this.version++; }
  get canUndo() { return this.history.canUndo; }
  get canRedo() { return this.history.canRedo; }

  /* ------------------------------------------------------------- layers */
  private base(kind: LayerKind, name: string, canvas: HTMLCanvasElement, xf: Partial<Xf> = {}): Layer {
    return {
      id: newId(), name, kind, visible: true, locked: false, opacity: 1, fillOpacity: 1, blend: 'normal',
      cx: xf.cx ?? this.w / 2, cy: xf.cy ?? this.h / 2, sx: xf.sx ?? 1, sy: xf.sy ?? 1, rot: xf.rot ?? 0,
      parent: null, clip: false,
      adj: { ...NEUTRAL_ADJ }, shadow: { ...NO_SHADOW }, outline: { ...NO_OUTLINE }, effects: createDefaultEffects(), maskOn: true,
      canvas, mask: null, pixRev: nextRev(), maskRev: nextRev(),
    };
  }
  private insert(L: Layer, above = true) {
    const i = this.active ? this.layers.indexOf(this.active) + (above ? 1 : 0) : this.layers.length;
    this.layers.splice(Math.max(0, i), 0, L);
    this.activeId = L.id;
    return L;
  }
  addImage(src: CanvasImageSource & { width: number; height: number }, name = 'Image', kind: LayerKind = 'image', fit = true): Layer {
    const c = makeCanvas(src.width, src.height); ctx2(c).drawImage(src, 0, 0);
    const xf = fit ? fitInside(c.width, c.height, this.w, this.h, 1) : { cx: this.w / 2, cy: this.h / 2, sx: 1, sy: 1, rot: 0 };
    return this.insert(this.base(kind, name, c, xf));
  }
  /** Image that exactly covers the document (used for the very first image). */
  addCover(src: CanvasImageSource & { width: number; height: number }, name = 'Background'): Layer {
    const c = makeCanvas(src.width, src.height); ctx2(c).drawImage(src, 0, 0);
    const s = Math.max(this.w / c.width, this.h / c.height);
    return this.insert(this.base('image', name, c, { cx: this.w / 2, cy: this.h / 2, sx: s, sy: s }));
  }
  addPaint(name = 'Paint'): Layer { return this.insert(this.base('paint', name, makeCanvas(this.w, this.h))); }
  /** A fill layer: solid colour, gradient or pattern, re-rendered from its settings (so it can be edited later) at the document size. */
  addFill(spec: FillSpec | string, name?: string): Layer {
    const f: FillSpec = typeof spec === 'string' ? { type: 'solid', color: spec } : cloneFill(spec);
    const c = makeCanvas(this.w, this.h); paintFill(c, f);
    const L = this.base('fill', name ?? (typeof spec === 'string' ? 'Colour fill' : fillLabel(f)), c); L.fill = f;
    return this.insert(L);
  }
  /** Changes what a fill layer is filled with. */
  setFill(L: Layer, spec: FillSpec) {
    L.fill = cloneFill(spec);
    if (L.canvas.width !== this.w || L.canvas.height !== this.h) { L.canvas = makeCanvas(this.w, this.h); L.cx = this.w / 2; L.cy = this.h / 2; L.sx = 1; L.sy = 1; L.rot = 0; }
    paintFill(L.canvas, L.fill); this.bump(L);
  }
  addShape(shape: ShapeData, w: number, h: number, cx: number, cy: number, name?: string): Layer {
    const c = makeCanvas(w, h); const L = this.base('shape', name || (SHAPE_KINDS.find(k => k.id === shape.type)?.label ?? 'Shape'), c, { cx, cy });
    L.shape = shape; this.paintShape(L); return this.insert(L);
  }
  /** An empty group container; children are made by setting `layer.parent = group.id`. */
  addGroup(name = 'Group'): Layer {
    const L = this.base('group', name, makeCanvas(1, 1));
    return this.insert(L);
  }
  /** A non-destructive adjustment layer affecting everything painted below it in its scope. */
  addAdjust(params?: Partial<AdjustParams>, name = 'Adjustment'): Layer {
    const L = this.base('adjust', name, makeCanvas(1, 1));
    L.adjust = { ...NEUTRAL_ADJUST_PARAMS, ...(params ? cloneAdjust({ ...NEUTRAL_ADJUST_PARAMS, ...params }) : {}) };
    return this.insert(L);
  }
  /** Puts the given layers into a new group directly above the topmost of them. */
  groupLayers(ids: string[], name = 'Group'): Layer | null {
    const set = ids.filter(id => this.byId(id) && this.byId(id)!.kind !== 'group');
    if (!set.length) return null;
    const metas = set.map(id => this.byId(id)!);
    const topIdx = Math.max(...metas.map(m => this.layers.indexOf(m)));
    const G = this.base('group', name, makeCanvas(1, 1));
    G.parent = metas[0].parent ?? null;
    this.layers.splice(topIdx + 1, 0, G);
    for (const m of metas) m.parent = G.id;
    // pull the children together just above the group so the panel shows a tidy block
    const kids = this.layers.filter(l => metas.includes(l));
    this.layers = this.layers.filter(l => !metas.includes(l));
    const gi = this.layers.indexOf(G);
    this.layers.splice(gi + 1, 0, ...kids);
    this.activeId = G.id;
    return G;
  }
  /** Dissolves a group, lifting its children into the group's parent. */
  ungroup(id: string) {
    const G = this.byId(id); if (!G || G.kind !== 'group') return;
    const kids = this.layers.filter(l => (l.parent ?? null) === id);
    for (const k of kids) k.parent = G.parent ?? null;
    this.remove(id, true);
    if (kids.length) this.activeId = kids[kids.length - 1].id;
  }
  paintShape(L: Layer) {
    const s = L.shape; if (!s) return;
    const c = ctx2(L.canvas); const { width: w, height: h } = L.canvas; c.clearRect(0, 0, w, h);
    const sw = s.strokeWidth, pad = sw / 2, ww = Math.max(1, w - sw), hh = Math.max(1, h - sw);
    c.save(); c.translate(pad, pad); c.beginPath();
    const pts = shapePoints(s.type as ShapeKind, ww, hh, s.sides ?? 5);
    if (s.type === 'custom') { for (const ring of s.rings ?? []) { ring.forEach(([x, y], i) => (i ? c.lineTo(x * ww, y * hh) : c.moveTo(x * ww, y * hh))); c.closePath(); } }
    else if (s.type === 'ellipse') c.ellipse(ww / 2, hh / 2, ww / 2, hh / 2, 0, 0, Math.PI * 2);
    else if (s.type === 'line') { if (s.flip) { c.moveTo(0, hh); c.lineTo(ww, 0); } else { c.moveTo(0, 0); c.lineTo(ww, hh); } }
    else if (pts) { pts.forEach((q, i) => (i ? c.lineTo(q.x, q.y) : c.moveTo(q.x, q.y))); c.closePath(); }
    else c.roundRect(0, 0, ww, hh, s.type === 'rect' ? 0 : Math.min(s.radius, ww / 2, hh / 2));
    if (s.fill !== 'transparent' && s.type !== 'line') { c.fillStyle = s.fill; c.fill(s.type === 'custom' ? 'evenodd' : 'nonzero'); }
    if (sw > 0) { c.lineWidth = sw; c.strokeStyle = s.stroke; c.lineJoin = 'round'; c.lineCap = s.dash === 'dotted' ? 'round' : 'butt'; c.setLineDash(dashArray(s.dash, sw)); c.stroke(); }
    c.restore(); L.pixRev = nextRev();
  }
  async addText(text = 'Your text', over: Partial<TextLayer> = {}): Promise<Layer> {
    const t = makeTextData('custom', { text, size: 12, x: 0.1, y: 0.4, w: 0.8, ...defaultTypeOver() as Partial<TextLayer>, ...over });
    const L = this.base('text', 'Text', makeCanvas(this.w, this.h)); L.text = t;
    await this.paintText(L);
    return this.insert(L);
  }
  async paintText(L: Layer) {
    if (!L.text) return;
    await ensureFonts([L.text]);
    const c = ctx2(L.canvas); c.clearRect(0, 0, L.canvas.width, L.canvas.height);
    if (L.text.text.trim()) {
      const W = L.canvas.width, H = L.canvas.height;
      if (L.text.vertical) {
        const fontPx = Math.max(4, (L.text.size / 100) * H), cw = columnWidth(fontPx);
        verticalColumns(L.text.text).forEach((col, i) => {
          const part = { ...L.text!, text: col.text, align: 'center' as const, rotation: 0, x: columnLeft(L.text!.x * W, i, cw) / W, w: cw / W };
          drawLayer(c, layoutLayer(c, part, W, H));
        });
      } else drawLayer(c, layoutLayer(c, L.text, W, H));
      const warp = cleanWarp(L.text.warp);
      if (warp && warp.style !== 'none') { const src = c.getImageData(0, 0, W, H), o = warpText(src, warp); const id = c.createImageData(W, H); id.data.set(o.data); c.putImageData(id, 0, 0); }
      const aa = cleanAA(L.text.aa);
      if (aa !== 'smooth') { const px = c.getImageData(0, 0, W, H); applyAntiAlias(px.data, aa); c.putImageData(px, 0, 0); }
    }
    L.name = (L.text.text.replace(/\s+/g, ' ').trim().slice(0, 24)) || 'Text';
    L.pixRev = nextRev(); this.touch();
  }
  remove(id: string, keepChildren = false) {
    const L = this.byId(id); if (!L) return;
    const i = this.layers.indexOf(L);
    if (L.kind === 'group') {
      const kids = this.layers.filter(l => (l.parent ?? null) === id);
      if (keepChildren) { for (const k of kids) k.parent = L.parent ?? null; }
      else {
        const drop = new Set(kids.map(k => k.id)); drop.add(id);
        this.layers = this.layers.filter(l => !drop.has(l.id));
        kids.forEach(k => this.eff.delete(k.id));
      }
    }
    const j = this.layers.indexOf(L);
    if (j >= 0) this.layers.splice(j, 1); else if (this.layers[i]) this.layers.splice(i, 1);
    this.eff.delete(id);
    if (this.activeId === id) this.activeId = this.layers[Math.min(this.layers.length - 1, Math.max(0, j - 1))]?.id ?? null;
  }
  duplicate(id: string): Layer | null {
    const L = this.byId(id); if (!L) return null;
    if (L.kind === 'group') {
      // duplicate the whole subtree, keeping the internal structure
      const map = new Map<string, string>();
      const collect: string[] = [];
      const walk = (pid: string) => { for (const c of this.layers) if ((c.parent ?? null) === pid) { collect.push(c.id); map.set(c.id, newId()); walk(c.id); } };
      collect.push(id); map.set(id, newId()); walk(id);
      const clones: Layer[] = [];
      for (const cid of collect) {
        const src = this.byId(cid)!;
        const D: Layer = { ...clone(metaOf(src)), id: map.get(cid)!, name: cid === id ? `${src.name} copy` : src.name, canvas: cloneCanvas(src.canvas), mask: src.mask ? cloneMask(src.mask) : null, fmask: src.fmask ? cloneMask(src.fmask) : null, fmaskRev: nextRev(), pixRev: nextRev(), maskRev: nextRev() };
        D.parent = src.parent ? map.get(src.parent) ?? null : null;
        // Deep clone effects
        D.effects = src.effects.map(cloneEffect);
        clones.push(D);
      }
      const at = this.layers.indexOf(L) + 1;
      this.layers.splice(at, 0, ...clones);
      this.activeId = map.get(id)!;
      return this.byId(map.get(id)!);
    }
    const D: Layer = { ...clone(metaOf(L)), id: newId(), name: `${L.name} copy`, canvas: cloneCanvas(L.canvas), mask: L.mask ? cloneMask(L.mask) : null, fmask: L.fmask ? cloneMask(L.fmask) : null, fmaskRev: nextRev(), pixRev: nextRev(), maskRev: nextRev() };
    D.effects = L.effects.map(cloneEffect);
    this.layers.splice(this.layers.indexOf(L) + 1, 0, D); this.activeId = D.id; return D;
  }
  reorder(id: string, to: number) {
    const i = this.layers.findIndex(l => l.id === id); if (i < 0) return;
    const [L] = this.layers.splice(i, 1); this.layers.splice(Math.max(0, Math.min(this.layers.length, to)), 0, L);
  }
  /** Turns the layer into an alpha-masked image, so it can be edited as a plain bitmap. */
  rasterize(L: Layer) {
    if (L.kind === 'text' || L.kind === 'shape') { L.kind = 'paint'; delete L.text; delete L.shape; }
  }

  /* ------------------------------------------------------ rendering */
  private effectsKey(L: Layer): string {
    return L.effects.filter(isEffectVisible).map(e => `${e.type}:${e.enabled}:${e.opacity}:${e.blendMode}`).join('|');
  }

  /** The layer's pixels after its smart filters (cached per layer; the source canvas is never changed). */
  private smartCache = new Map<string, { key: string; canvas: HTMLCanvasElement }>();
  smartCanvas(L: Layer): HTMLCanvasElement {
    const key = `${L.pixRev}|${smartKey(L.smartFx)}|${L.fmaskRev ?? 0}|${L.fmask ? 1 : 0}|${L.fmaskOff ? 1 : 0}`, hit = this.smartCache.get(L.id);
    if (hit && hit.key === key) return hit.canvas;
    const w = L.canvas.width, h = L.canvas.height, src = ctx2(L.canvas).getImageData(0, 0, w, h);
    const out = runSmartStack({ data: src.data, width: w, height: h }, L.smartFx!, L.fmask && !L.fmaskOff && L.fmask.w === w && L.fmask.h === h ? L.fmask.data : null);
    const c = makeCanvas(w, h); ctx2(c).putImageData(new ImageData(new Uint8ClampedArray(out.data), w, h), 0, 0);
    this.smartCache.set(L.id, { key, canvas: c }); return c;
  }
  private effective(L: Layer): Eff {
    const sk = smartKey(L.smartFx), key = `${L.pixRev}|${maskStateKey(L)}|${sk}|${sk ? L.fmaskRev ?? 0 : ''}|${adjFilter(L.adj)}|${L.outline.on ? L.outline.color + L.outline.width : ''}|${this.effectsKey(L)}`;
    const hit = this.eff.get(L.id);
    if (hit && hit.key === key) return hit;
    
    // Calculate padding for effects (shadows, glows, strokes)
    let effectPad = 0;
    for (const fx of L.effects) {
      if (!isEffectVisible(fx)) continue;
      if (fx.type === 'dropShadow') effectPad = Math.max(effectPad, fx.distance + fx.size + 4);
      else if (fx.type === 'outerGlow') effectPad = Math.max(effectPad, fx.size + 4);
      else if (fx.type === 'stroke') effectPad = Math.max(effectPad, fx.size + 2);
      else if (fx.type === 'innerGlow' || fx.type === 'innerShadow' || fx.type === 'bevelEmboss') effectPad = Math.max(effectPad, (fx as any).size + 4);
    }
    const pad = Math.ceil(Math.max(L.outline.on ? L.outline.width + 2 : 0, L.adj.blur * 3, effectPad));
    const W = L.canvas.width + pad * 2, H = L.canvas.height + pad * 2;
    // 1. content with mask
    const content = makeCanvas(L.canvas.width, L.canvas.height); const cc = ctx2(content);
    cc.drawImage(sk ? this.smartCanvas(L) : L.canvas, 0, 0);
    if (!L.maskXf) applyLayerMasks(cc, L, content.width, content.height);   // an unlinked mask is applied later, in document space
    // 2. adjustments + outline
    const out = makeCanvas(W, H); const o = ctx2(out);
    if (L.outline.on && L.outline.width > 0) {
      const sil = makeCanvas(content.width, content.height); const sc = ctx2(sil);
      sc.drawImage(content, 0, 0); sc.globalCompositeOperation = 'source-in'; sc.fillStyle = L.outline.color; sc.fillRect(0, 0, sil.width, sil.height);
      const r = L.outline.width, n = Math.max(16, Math.ceil(r * 3));
      for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2; o.drawImage(sil, pad + Math.cos(a) * r, pad + Math.sin(a) * r); }
    }
    o.filter = adjFilter(L.adj);
    o.drawImage(content, pad, pad);
    o.filter = 'none';
    // 3. Layer effects (rendered in order)
    this.renderEffects(o, L, pad, content);
    const e = { key, canvas: out, pad };
    this.eff.set(L.id, e);
    return e;
  }

  /** Render layer effects onto the output canvas */
  private renderEffects(ctx: CanvasRenderingContext2D, L: Layer, pad: number, content: HTMLCanvasElement) {
    const w = content.width, h = content.height;
    for (const type of EFFECT_RENDER_ORDER) {
      const fx = L.effects.find(e => e.type === type);
      if (!fx || !isEffectVisible(fx)) continue;
      
      ctx.save();
      ctx.globalAlpha = fx.opacity;
      ctx.globalCompositeOperation = compositeOp(fx.blendMode);
      
      switch (fx.type) {
        case 'dropShadow': this.renderDropShadow(ctx, fx, pad, w, h, content); break;
        case 'innerShadow': this.renderInnerShadow(ctx, fx, pad, w, h, content); break;
        case 'outerGlow': this.renderOuterGlow(ctx, fx, pad, w, h, content); break;
        case 'innerGlow': this.renderInnerGlow(ctx, fx, pad, w, h, content); break;
        case 'bevelEmboss': this.renderBevelEmboss(ctx, fx, pad, w, h, content); break;
        case 'stroke': this.renderStroke(ctx, fx, pad, w, h, content); break;
        case 'colorOverlay': this.renderColorOverlay(ctx, fx, pad, w, h, content); break;
        case 'gradientOverlay': this.renderGradientOverlay(ctx, fx, pad, w, h, content); break;
        case 'patternOverlay': this.renderPatternOverlay(ctx, fx, pad, w, h, content); break;
        case 'satin': this.renderSatin(ctx, fx, pad, w, h, content); break;
      }
      ctx.restore();
    }
  }

  private renderDropShadow(ctx: CanvasRenderingContext2D, fx: any, pad: number, w: number, h: number, content: HTMLCanvasElement) {
    const angle = (fx.angle - 90) * Math.PI / 180; // Convention: 0° = right, 90° = down
    const dx = Math.cos(angle) * fx.distance;
    const dy = Math.sin(angle) * fx.distance;
    ctx.shadowColor = fx.color;
    ctx.shadowBlur = fx.size;
    ctx.shadowOffsetX = dx;
    ctx.shadowOffsetY = dy;
    // Draw content as shadow
    ctx.globalCompositeOperation = 'source-over';
    ctx.drawImage(content, pad, pad);
  }

  private renderInnerShadow(ctx: CanvasRenderingContext2D, fx: any, pad: number, w: number, h: number, content: HTMLCanvasElement) {
    // Inner shadow: invert the content, apply shadow, then composite
    const temp = makeCanvas(w, h); const tx = temp.getContext('2d')!;
    tx.drawImage(content, 0, 0);
    tx.globalCompositeOperation = 'destination-out';
    tx.fillStyle = '#fff'; tx.fillRect(0, 0, w, h);
    
    const angle = (fx.angle - 90) * Math.PI / 180;
    const dx = Math.cos(angle) * fx.distance;
    const dy = Math.sin(angle) * fx.distance;
    tx.shadowColor = fx.color;
    tx.shadowBlur = fx.size;
    tx.shadowOffsetX = dx;
    tx.shadowOffsetY = dy;
    tx.globalCompositeOperation = 'source-over';
    tx.drawImage(content, 0, 0);
    
    ctx.drawImage(temp, pad, pad);
  }

  private renderOuterGlow(ctx: CanvasRenderingContext2D, fx: any, pad: number, w: number, h: number, content: HTMLCanvasElement) {
    ctx.shadowColor = fx.color;
    ctx.shadowBlur = fx.size;
    ctx.shadowOffsetX = 0;
    ctx.shadowOffsetY = 0;
    ctx.drawImage(content, pad, pad);
  }

  private renderInnerGlow(ctx: CanvasRenderingContext2D, fx: any, pad: number, w: number, h: number, content: HTMLCanvasElement) {
    const temp = makeCanvas(w, h); const tx = temp.getContext('2d')!;
    tx.drawImage(content, 0, 0);
    tx.globalCompositeOperation = 'destination-out';
    tx.fillStyle = '#fff'; tx.fillRect(0, 0, w, h);
    tx.shadowColor = fx.color;
    tx.shadowBlur = fx.size;
    tx.shadowOffsetX = 0;
    tx.shadowOffsetY = 0;
    tx.globalCompositeOperation = 'source-over';
    tx.drawImage(content, 0, 0);
    ctx.drawImage(temp, pad, pad);
  }

  private renderBevelEmboss(ctx: CanvasRenderingContext2D, fx: any, pad: number, w: number, h: number, content: HTMLCanvasElement) {
    // Simplified bevel/emboss using highlight/shadow offsets
    const angle = (fx.angle - 90) * Math.PI / 180;
    const alt = fx.altitude * Math.PI / 180;
    const hx = Math.cos(angle) * Math.cos(alt) * fx.size;
    const hy = Math.sin(angle) * Math.cos(alt) * fx.size;
    const v = Math.sin(alt) * fx.size;
    
    // Highlight
    ctx.shadowColor = fx.highlightColor;
    ctx.shadowBlur = fx.soften;
    ctx.shadowOffsetX = hx;
    ctx.shadowOffsetY = hy;
    ctx.globalCompositeOperation = compositeOp(fx.highlightMode);
    ctx.globalAlpha = fx.highlightOpacity * fx.opacity;
    ctx.drawImage(content, pad, pad);
    
    // Shadow
    ctx.shadowColor = fx.shadowColor;
    ctx.shadowOffsetX = -hx;
    ctx.shadowOffsetY = -hy;
    ctx.globalCompositeOperation = compositeOp(fx.shadowMode);
    ctx.globalAlpha = fx.shadowOpacity * fx.opacity;
    ctx.drawImage(content, pad, pad);
  }

  private renderStroke(ctx: CanvasRenderingContext2D, fx: any, pad: number, w: number, h: number, content: HTMLCanvasElement) {
    ctx.strokeStyle = fx.color;
    ctx.lineWidth = fx.size;
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    
    // Create path from content alpha
    const temp = makeCanvas(w, h); const tx = temp.getContext('2d')!;
    tx.drawImage(content, 0, 0);
    tx.globalCompositeOperation = 'destination-out';
    tx.fillStyle = '#fff'; tx.fillRect(0, 0, w, h);
    
    // Stroke the edge
    ctx.drawImage(temp, pad, pad);
    ctx.strokeRect(pad + fx.size/2, pad + fx.size/2, w - fx.size, h - fx.size);
  }

  private renderColorOverlay(ctx: CanvasRenderingContext2D, fx: any, pad: number, w: number, h: number, content: HTMLCanvasElement) {
    ctx.fillStyle = fx.color;
    ctx.globalCompositeOperation = 'source-over';
    ctx.fillRect(pad, pad, w, h);
  }

  private renderGradientOverlay(ctx: CanvasRenderingContext2D, fx: any, pad: number, w: number, h: number, content: HTMLCanvasElement) {
    // Simplified: just use a basic gradient
    const grad = ctx.createLinearGradient(pad, pad, pad + w, pad + h);
    grad.addColorStop(0, '#000');
    grad.addColorStop(1, '#fff');
    ctx.fillStyle = grad;
    ctx.fillRect(pad, pad, w, h);
  }

  private renderPatternOverlay(ctx: CanvasRenderingContext2D, fx: any, pad: number, w: number, h: number, content: HTMLCanvasElement) {
    // Pattern overlay - simplified
    ctx.fillStyle = '#888';
    ctx.fillRect(pad, pad, w, h);
  }

  private renderSatin(ctx: CanvasRenderingContext2D, fx: any, pad: number, w: number, h: number, content: HTMLCanvasElement) {
    // Satin effect - simplified
    const angle = (fx.angle - 90) * Math.PI / 180;
    const dx = Math.cos(angle) * fx.distance;
    const dy = Math.sin(angle) * fx.distance;
    ctx.shadowColor = fx.color;
    ctx.shadowBlur = fx.size;
    ctx.shadowOffsetX = dx;
    ctx.shadowOffsetY = dy;
    ctx.globalCompositeOperation = compositeOp(fx.blendMode);
    ctx.drawImage(content, pad, pad);
  }

  /** Id of the text layer being typed into: the canvas overlay draws it, so the layer itself is skipped. */
  editingId: string | null = null;
  drawLayerTo(c: CanvasRenderingContext2D, L: Layer) {
    if (L.kind === 'adjust') return;
    if (this.editingId && L.id === this.editingId) return;                 // handled by paintScope (needs the composite below)
    const hasM = (L.mask && L.maskOn) || (L.vmask && L.vmask.on);
    if (L.maskXf && hasM) {
      // Unlinked mask: draw the layer unmasked, then cut it with the mask placed at the position it had when it was unlinked.
      const t = makeCanvas(this.w, this.h), tx = ctx2(t);
      this.drawLayerRaw(tx, { ...L, opacity: 1, blend: 'normal' });
      const X = L.maskXf, cw = L.canvas.width, ch = L.canvas.height;
      const cut = (src: CanvasImageSource) => {
        const m = makeCanvas(this.w, this.h), mx = ctx2(m);
        mx.translate(X.cx, X.cy); mx.rotate(X.rot); mx.scale(X.sx, X.sy); mx.translate(-X.cw / 2, -X.ch / 2); mx.drawImage(src, 0, 0);
        tx.save(); tx.globalCompositeOperation = 'destination-in'; tx.drawImage(m, 0, 0); tx.restore();
      };
      if (L.mask && L.maskOn) { const mc = layerMaskCanvas(L); if (mc) cut(mc); }
      if (L.vmask && L.vmask.on) cut(vectorMaskCanvas(L.vmask, X.cw, X.ch, X.cw, X.ch));
      void cw; void ch;
      c.save(); c.globalAlpha = L.opacity; c.globalCompositeOperation = compositeOp(L.blend); c.drawImage(t, 0, 0); c.restore();
      return;
    }
    this.drawLayerRaw(c, L);
  }
  private drawLayerRaw(c: CanvasRenderingContext2D, L: Layer) {
    const e = this.effective(L);
    const fill = L.fillOpacity ?? 1;
    c.save();
    c.globalAlpha = L.opacity;
    c.globalCompositeOperation = compositeOp(L.blend);
    if (L.shadow.on) {
      const k = Math.sqrt(Math.abs(L.sx * L.sy)) || 1;
      const hex = L.shadow.color.replace('#', ''); const n = parseInt(hex.length === 3 ? hex.split('').map(x => x + x).join('') : hex, 16) || 0;
      c.shadowColor = `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${L.shadow.opacity})`;
      c.shadowBlur = L.shadow.blur * k; c.shadowOffsetX = L.shadow.x; c.shadowOffsetY = L.shadow.y;
    }
    c.translate(L.cx, L.cy); c.rotate(L.rot); c.scale(L.sx, L.sy);
    if (fill < 1 && !L.shadow.on) c.globalAlpha = L.opacity * fill;   // cheap path when effects are off
    if (fill < 1 && L.shadow.on) {
      // fill opacity: pixels fade, shadow keeps full opacity -> draw into a temp first
      const t = makeCanvas(e.canvas.width, e.canvas.height), tx = t.getContext('2d')!;
      tx.globalAlpha = fill; tx.drawImage(e.canvas, 0, 0);
      c.drawImage(t, -L.canvas.width / 2 - e.pad, -L.canvas.height / 2 - e.pad);
    } else {
      c.drawImage(e.canvas, -L.canvas.width / 2 - e.pad, -L.canvas.height / 2 - e.pad);
    }
    c.restore();
  }

  /** Children (any depth) of a group, in paint order. */
  childrenOf(parentId: string | null): Layer[] {
    return this.layers.filter(l => (l.parent ?? null) === parentId);
  }

  /**
   * Paints one scope (root or inside a group) into `c`. Handles three special cases:
   * groups render their children into a buffer that receives the group's mask,
   * opacity and blend once; adjustment layers re-process the composite below them;
   * clipped layers only show where the nearest unclipped layer below has alpha.
   */
  private paintScope(c: CanvasRenderingContext2D, parentId: string | null, opts: { skipId?: string; only?: string[] }) {
    const kids = this.childrenOf(parentId);
    const needsAlpha = kids.some(l => l.clip);                            // only track alpha when clipping is used here
    const alphaBuf = needsAlpha ? makeCanvas(this.w, this.h) : null;
    const ax = alphaBuf ? alphaBuf.getContext('2d')! : null;
    let hasBase = false;
    for (const L of kids) {
      if (L.id === opts.skipId) continue;
      if (opts.only && !opts.only.includes(L.id)) continue;
      if (!L.visible) { if (L.kind === 'group') hasBase = false; continue; }
      if (L.kind === 'group') {
        const buf = makeCanvas(this.w, this.h), bx = buf.getContext('2d')!;
        this.paintScope(bx, L.id, opts);
        applyLayerMasks(bx, L, this.w, this.h);
        c.save(); c.globalAlpha = L.opacity; c.globalCompositeOperation = compositeOp(L.blend);
        c.drawImage(buf, 0, 0); c.restore();
        if (ax) { ax.clearRect(0, 0, this.w, this.h); ax.globalAlpha = L.opacity; ax.drawImage(buf, 0, 0); ax.globalAlpha = 1; hasBase = true; }
        continue;
      }
      if (L.kind === 'adjust') {
        const P = L.adjust;
        if (!P || isNeutralAdjust(P)) continue;
        const img = c.getImageData(0, 0, this.w, this.h);
        applyAdjust(img.data, P);
        const tmp = makeCanvas(this.w, this.h), tx = tmp.getContext('2d')!;
        tx.putImageData(img, 0, 0);
        applyLayerMasks(tx, L, this.w, this.h);
        // Clipped (the standard "clip to layer"): the adjustment only touches where the layer below has pixels, and is not itself a clip base.
        const clipped = L.clip && ax && hasBase;
        if (clipped) { tx.globalCompositeOperation = 'destination-in'; tx.drawImage(alphaBuf!, 0, 0); tx.globalCompositeOperation = 'source-over'; }
        c.save(); c.globalAlpha = L.opacity; c.globalCompositeOperation = compositeOp(L.blend);
        c.drawImage(tmp, 0, 0); c.restore();
        if (ax && !L.clip) { ax.clearRect(0, 0, this.w, this.h); ax.globalAlpha = L.opacity; ax.drawImage(tmp, 0, 0); ax.globalAlpha = 1; hasBase = true; }
        continue;
      }
      if (L.clip && ax && hasBase) {
        // render the layer into a temp doc-size canvas, clip it to the base alpha, then composite
        const t = makeCanvas(this.w, this.h), tx = t.getContext('2d')!;
        this.drawLayerTo(tx, L);
        tx.globalCompositeOperation = 'destination-in'; tx.drawImage(alphaBuf!, 0, 0);
        tx.globalCompositeOperation = 'source-over';
        c.drawImage(t, 0, 0);
        continue;
      }
      if (L.blendIf && !isDefaultBlendIf(L.blendIf)) {
        // Blend If: render the layer alone, scale its alpha by the ranges against what is beneath, then composite with its blend mode
        const t = makeCanvas(this.w, this.h), tx = t.getContext('2d')!;
        this.drawLayerTo(tx, { ...L, blend: 'normal' });
        const img = tx.getImageData(0, 0, this.w, this.h), under = c.getImageData(0, 0, this.w, this.h);
        applyBlendIf(img.data, under.data, L.blendIf);
        tx.putImageData(img, 0, 0);
        c.save(); c.globalCompositeOperation = compositeOp(L.blend); c.drawImage(t, 0, 0); c.restore();
        if (ax && !L.clip) { ax.clearRect(0, 0, this.w, this.h); ax.drawImage(t, 0, 0); hasBase = true; }
        continue;
      }
      this.drawLayerTo(c, L);
      if (ax && !L.clip) {
        // record this layer's alpha as the potential clip base
        const t = makeCanvas(this.w, this.h), tx = t.getContext('2d')!;
        this.drawLayerTo(tx, L);
        ax.clearRect(0, 0, this.w, this.h);   // the clip base is the nearest unclipped layer below, not everything below
        ax.drawImage(t, 0, 0);
        hasBase = true;
      } else if (!L.clip) hasBase = true;
    }
  }

  /** Draws the finished picture (all visible layers over the background) into `c`. */
  compose(c: CanvasRenderingContext2D, opts: { skipId?: string; only?: string[] } = {}) {
    c.save(); c.clearRect(0, 0, this.w, this.h);
    if (this.bg) { c.fillStyle = this.bg; c.fillRect(0, 0, this.w, this.h); }
    this.paintScope(c, null, opts);
    c.restore();
  }
  flatten(transparent = false): HTMLCanvasElement {
    const c = makeCanvas(this.w, this.h); const keep = this.bg;
    if (transparent) this.bg = null;
    this.compose(ctx2(c)); this.bg = keep; return c;
  }
  /** Renders just one layer (with its transform, mask, effects) onto a document-sized transparent canvas. */
  renderLayer(L: Layer, plain = false): HTMLCanvasElement {
    const c = makeCanvas(this.w, this.h); const x = ctx2(c);
    if (plain) { const keep = { o: L.opacity, b: L.blend, s: L.shadow.on }; L.opacity = 1; L.blend = 'normal'; L.shadow.on = false; this.drawLayerTo(x, L); L.opacity = keep.o; L.blend = keep.b; L.shadow.on = keep.s; }
    else this.drawLayerTo(x, L);
    return c;
  }
  /** Merges the visible layers below into the layer under `id`'s position. */
  mergeDown(id: string) {
    const i = this.layers.findIndex(l => l.id === id); if (i <= 0) return;
    const top = this.layers[i], low = this.layers[i - 1];
    if (top.kind === 'group' || low.kind === 'group') return;              // groups are containers, not pixels
    const c = makeCanvas(this.w, this.h); const x = ctx2(c);
    if (low.kind === 'adjust') { this.drawAdjustInto(x, low); } else this.drawLayerTo(x, { ...low });
    if (top.kind === 'adjust') { this.drawAdjustInto(x, top); } else this.drawLayerTo(x, top);
    const M = this.base('paint', low.kind === 'adjust' ? top.name : low.name, c); M.blend = 'normal';
    M.parent = top.parent ?? low.parent ?? null;
    this.layers.splice(i - 1, 2, M); this.eff.delete(low.id); this.eff.delete(top.id); this.activeId = M.id;
  }
  /** Renders an adjustment layer's effect over whatever is already in `c` (used by merge). */
  private drawAdjustInto(c: CanvasRenderingContext2D, L: Layer) {
    if (!L.adjust || isNeutralAdjust(L.adjust)) return;
    const img = c.getImageData(0, 0, c.canvas.width, c.canvas.height);
    applyAdjust(img.data, L.adjust);
    const tmp = makeCanvas(c.canvas.width, c.canvas.height); tmp.getContext('2d')!.putImageData(img, 0, 0);
    applyLayerMasks(tmp.getContext('2d')!, L, tmp.width, tmp.height, this.w, this.h);
    c.save(); c.globalAlpha = L.opacity; c.globalCompositeOperation = compositeOp(L.blend); c.drawImage(tmp, 0, 0); c.restore();
  }
  mergeVisible() {
    const c = this.flatten(true); this.layers = []; this.eff.clear();
    const L = this.base('paint', 'Merged', c); L.parent = null;
    this.insert(L);
  }

  /* ---------------------------------------------------- canvas / crop */
  /** Changes the document size. Layers keep their place relative to the top-left (offset shifts them). */
  resizeCanvas(w: number, h: number, offX = 0, offY = 0) {
    this.slices = [];   // slice rectangles no longer match the picture
    const ow = this.w, oh = this.h;
    this.w = Math.round(w); this.h = Math.round(h);
    for (const L of this.layers) {
      if (L.mask && L.mask.w === ow && L.mask.h === oh && (L.kind === 'adjust' || L.kind === 'group' || (L.kind === 'fill' && L.fill))) {   // document-space masks: shift by the offset, reveal anything new
        const o = L.mask, nm = newMask(this.w, this.h, 255);
        for (let y = 0; y < o.h; y++) { const ny = y + Math.round(offY); if (ny < 0 || ny >= this.h) continue; for (let x = 0; x < o.w; x++) { const nx = x + Math.round(offX); if (nx >= 0 && nx < this.w) nm.data[ny * this.w + nx] = o.data[y * o.w + x]; } }
        L.mask = nm; L.maskRev = nextRev();
      }
      if (L.kind === 'fill' && L.fill) {
        L.canvas = makeCanvas(this.w, this.h); paintFill(L.canvas, L.fill); L.cx = this.w / 2; L.cy = this.h / 2; L.sx = 1; L.sy = 1; L.rot = 0; L.pixRev = nextRev(); continue; }   // fills cover the new size
      L.cx += offX; L.cy += offY;
    }
    this.sel = null;
  }
  crop(x: number, y: number, w: number, h: number) { this.resizeCanvas(w, h, -Math.round(x), -Math.round(y)); }

  /* ------------------------------------------------------- history */
  private capture(label: string): Snap {
    const layers: SnapLayer[] = (this?.layers || []).map(L => {
      const prev = this.lastSnap.get(L.id);
      const canvas = prev && prev.pixRev === L.pixRev ? prev.canvas : cloneCanvas(L.canvas);
      const s: SnapLayer = { meta: metaOf(L), canvas, mask: L.mask ? (prev && prev.maskRev === L.maskRev && prev.mask ? prev.mask : cloneMask(L.mask)) : null, pixRev: L.pixRev, maskRev: L.maskRev, fmask: L.fmask ? (prev && prev.fmaskRev === L.fmaskRev && prev.fmask ? prev.fmask : cloneMask(L.fmask)) : null, fmaskRev: L.fmaskRev };
      this.lastSnap.set(L.id, s);
      return s;
    });
    return { w: this.w, h: this.h, bg: this.bg, layers, activeId: this.activeId, sel: this.sel ? this.sel : null, paths: cloneStore(this.paths), label };
  }
  commit(label: string) {
    let px = 0, mk = false;
    for (const L of this.layers) { const n = L.canvas.width * L.canvas.height; if (n > px) px = n; if (L.mask) mk = true; }
    this.history.setLimit(historyLimitFor(px, mk));   // huge pictures keep fewer undo steps instead of running out of memory
    this.history.push(this.capture(label)); this.touch();
  }
  private restore(s: Snap) {
    this.w = s.w; this.h = s.h; this.bg = s.bg; this.activeId = s.activeId; this.sel = s.sel ? cloneMask(s.sel) : null; this.paths = cloneStore(s.paths ?? newStore());
    this.layers = s.layers.map(sl => {
      const L: Layer = { ...clone(sl.meta), canvas: cloneCanvas(sl.canvas), mask: sl.mask ? cloneMask(sl.mask) : null, pixRev: sl.pixRev, maskRev: sl.maskRev, fmask: sl.fmask ? cloneMask(sl.fmask) : null, fmaskRev: sl.fmaskRev };
      this.lastSnap.set(L.id, sl);
      return L;
    });
    this.eff.clear(); this.touch();
  }
  undo(): string | null { const prevLabel = this.history.now.label; const s = this.history.undo(); if (!s) return null; this.restore(s); return prevLabel; }
  redo(): string | null { const s = this.history.redo(); if (!s) return null; this.restore(s); return s.label; }
  resetHistory(label = 'Opened') { this.lastSnap.clear(); this.history.reset(this.capture(label)); }
  setHistoryLimit(n: number) { this.history.setLimit(n); }
  /** Rotates the whole picture by a quarter turn (dir 1 = clockwise, -1 = counter-clockwise) or 180. Selection and paths are cleared. */
  rotateImage(deg: 90 | -90 | 180) {
    const w = this.w, h = this.h, quarter = deg !== 180, nw = quarter ? h : w, nh = quarter ? w : h, a = (deg * Math.PI) / 180, c = Math.round(Math.cos(a)), n = Math.round(Math.sin(a));
    for (const L of this.layers) { const dx = L.cx - w / 2, dy = L.cy - h / 2; L.cx = nw / 2 + dx * c - dy * n; L.cy = nh / 2 + dx * n + dy * c; L.rot += a; }
    for (const q of this.notes) { const dx = q.x - w / 2, dy = q.y - h / 2; q.x = nw / 2 + dx * c - dy * n; q.y = nh / 2 + dx * n + dy * c; }
    this.w = nw; this.h = nh; this.sel = null; this.paths = newStore(); this.alpha = []; this.slices = [];
  }
  get historyDepth() { return this.history.depth; }
  /** Undo-history entries for the History panel, oldest first. `current` marks the state shown on the canvas. */
  historyList(): { index: number; label: string; current: boolean }[] {
    const cur = this.history.index;
    return this.history.list().map((s, index) => ({ index, label: s.label, current: index === cur }));
  }
  /** Pixels one layer had at history list() index i (null when the layer did not exist then or the size differs). Used by the History Brush. */
  historyLayerCanvas(i: number, layerId: string): HTMLCanvasElement | null {
    const s = this.history.list()[i]; return s?.layers.find(l => l.meta.id === layerId)?.canvas ?? null;
  }
  /** Jump straight to a history entry (what clicking a row in the History panel does). */
  historyGoto(i: number): boolean { const s = this.history.goto(i); if (!s) return false; this.restore(s); return true; }

  /* ------------------------------------------------------- selection */
  setSelection(m: Mask | null) { this.sel = m; this.touch(); }
  emptyMask = () => newMask(this.w, this.h);
  bump(L: Layer, what: 'pix' | 'mask' | 'fmask' = 'pix') { if (what === 'fmask') L.fmaskRev = nextRev(); else if (what === 'pix') L.pixRev = nextRev(); else { L.maskRev = nextRev(); if (L.mask) invalidateMask(L.mask); } this.touch(); }
}
