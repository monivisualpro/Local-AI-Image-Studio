/** Editor controller: view (zoom/pan), tools, pointer handling, rendering. Owns the EditorDoc. Browser only. */
import { runFilter, blendByMask, FILTER_LABEL, type FilterKind } from './filters';
import { newSmartFx, makeBasicFilter, makeRegFilter, runSmartStack, smartKey, type SmartFilter } from './smartFx';
import type { FilterDef } from './filterRegistry';
import { EditorDoc, type Layer, makeCanvas, maskToCanvas, maskStateKey, layerMaskCanvas, vectorMaskCanvas } from './doc';
import { maskValueOfColor, DEFAULT_MASK_PROPS, isDefaultMaskProps, luminosityMask, defaultFill, cloneFill, fillLabel, patternToTile, pathDocToLayer, pathLayerToDoc, rectPath, type MaskProps, type LumParams, type FillSpec, type LayerXf } from './fillMask';
import { registerLut, type Cube } from './tone';

/** How the active layer's mask is shown on the canvas (view only; nothing is changed). */
const copyCanvas = (c: HTMLCanvasElement) => { const o = makeCanvas(c.width, c.height); o.getContext('2d')!.drawImage(c, 0, 0); return o; };
/** Tools that change a layer's pixels: not allowed on a smart object (Edit Contents, or Rasterize first). */
const SO_BLOCKED = new Set<string>(['brush', 'eraser', 'stamp', 'pencil', 'dodge', 'burn', 'sponge', 'smudge', 'colorreplace', 'histbrush', 'bgeraser', 'heal', 'spot', 'redeye', 'patternstamp', 'liquify', 'blur', 'sharpen', 'arthistory', 'mixer', 'patch', 'magiceraser']);
export type MaskViewMode = 'on' | 'off' | 'mask' | 'ruby' | 'black' | 'white';
export const MASK_VIEWS: { id: MaskViewMode; label: string }[] = [
  { id: 'on', label: 'Normal' }, { id: 'off', label: 'Ignore mask' }, { id: 'mask', label: 'Mask only (grey)' }, { id: 'ruby', label: 'Red overlay on hidden' }, { id: 'black', label: 'On black' }, { id: 'white', label: 'On white' },
];
import { quadTransform, distort as distortOp } from './transformOps';
import { contentAwareScale } from './seamCarve';
import { puppetWarp, type Pin } from './puppet';
import { registerSource, getSource, fitInto, replayOps, newSourceId, type SoOp } from './smartObject';
import { serializeProject, parseProject } from './project';
import { clearSnapshot, dueForSave, getSnapshot, putSnapshot } from './autosave';
import { isDefault as isDefaultBlendIf, type BlendIf } from './blendIf';
import { type Handle, type Pt, HANDLE_DIR, docToLocal, handlePoint, hitLayer, layerBounds, localToDoc, resizeByHandle, rotateHandlePoint, rotateTo } from './geometry';
import {
  type CombineOp, type Mask, alphaToMask, blurMask, cloneMask, combineMask, dabMask, dabMaskTo, invertMask, maskBounds, maskDensity, maskIsEmpty, morphMask, newMask,
  polygonMask, rectMask, strokeSegment, wandMask, refineEdge, levelsMask, defringe, colorMatch, smoothMask, borderMask, growByColor, similarByColor, channelMask,
} from './pixels';
import { type GradientFill, type GradientStyle, rasterizeGradient, styleStops } from './gradient';
import { cloneEffect, createDefaultEffects, type LayerEffect } from './effects';
import { alignOffsets, distributeByEdge, distributeOffsets, layerBoundsOf, type BoundsMeta, type TreeMeta } from './groups';
import type { ToolId } from './types';
import { getRemover, getSam, type SamLike } from './vision';
import { findObjects } from './objectFinder';
import { ensureVision, pickRemover } from './visionEnsure';
import { PenEngine, isPenTool, type Mods, type PenToolId } from './pen';
import { toolById } from './toolRegistry';
import { quickSelect } from './algo/segment';
import { StrokeEngine, rasterDab, wetEdgeAlpha, tipFromPixels, setCustomTip, hasCustomTip, pt as strokePt, type BrushSettings, type Dab, type StrokePoint } from './algo/brushEngine';
import { defaultExtras, type BrushExtras } from './algo/brushExtras';
import { Tracer, length as pathLength, type P2 } from './algo/magnetic';
import type { ShapeKind } from './shapes';
import { verticalColumns } from './vertical';
import { fileToDataUrl, loadImage } from '../utils/images';
import { sliceAt, sliceFromDrag, moveInside, defaultSliceName } from './slices';
let stageKey = '', stageVal = '#0a0d13';
/** Canvas surround colour: the theme's "inset" colour (read from CSS, cached per theme). */
function stageColor(): string {
  if (typeof document === 'undefined') return stageVal;
  const k = document.documentElement.getAttribute('data-theme') ?? 'navy';
  if (k !== stageKey) { stageKey = k; const v = getComputedStyle(document.documentElement).getPropertyValue('--color-inset').trim(); if (v) stageVal = v; }
  return stageVal;
}
const SHAPE_ALIAS: Record<string, string> = { rect: 'rectangle', rounded: 'rectangle', ellipse: 'ellipseshape', triangle: 'triangle', polygon: 'polyshape', line: 'lineshape', star: 'customshape', heart: 'customshape', arrow: 'customshape' };
import { PixelTools, isPixelTool, type PixelOpts } from './pixelTools';
import { refineMask, decontaminate, edgeBrush, DEFAULT_REFINE, type EdgeStroke, type RefineParams, type RgbImage } from './algo/matting';
import { CLONE_SLOTS, newSlot, patchSlot, resolveMapping, isTranslation, offsetOf, mapPoint, sampleBilinear, overlayBlend, type CloneSlot, type Mapping } from './algo/cloneSource';
import { ui } from './uiState';
import { getPrefs } from './prefs';
import { readPen, withMin, type PenSample } from './pressure';
import type { ProofPlate } from '../design/icc';
import { simulateCvd, type CvdKind } from './proofCvd';
import { orderQuad, quadSize, warpQuad } from './perspective';
import { compositeOp } from './blend';
import type { BlendMode } from './types';
import * as R from './retouch';
import type { ToneRange, WarpMode } from './retouch';
import { type VPath, cornerAnchor, maskToPath, pathId, pathToMask, trace } from './paths';

export interface Options {
  fg: string; bg: string;
  size: number; hardness: number; opacity: number;
  selMode: CombineOp; tolerance: number; contiguous: boolean; sampleAll: boolean;
  shape: ShapeKind; shapeSides: number; shapeRadius: number; shapeStroke: number; shapeDash: 'solid' | 'dashed' | 'dotted'; shapeFilled: boolean; autoSelect: boolean; stampAligned: boolean; maskReveal: boolean; maskColour: boolean; showGuides: boolean;
  textSize: number; textFont: string; textAlign: 'left' | 'center' | 'right' | 'justify'; textBold: boolean; textItalic: boolean;
  gradKind: 'linear' | 'radial'; gradStyle: 'fg-bg' | 'fg-transparent' | 'black-white' | 'spectrum' | 'copper'; gradReverse: boolean;
  /** Brush dynamics (Brush, Eraser, Clone stamp and the retouching brushes). */
  flow: number; spacing: number; roundness: number; angle: number; brushBlend: BlendMode; stabilization: number; pressure: boolean; pressureOpacity: boolean;
  /** Brush engine: tip, dynamics sections, smoothing (Brush, Eraser, Clone stamp). */
  bx: BrushExtras;
  toneRange: ToneRange; spongeMode: 'saturate' | 'desaturate'; histSource: number; pattern: string; warpMode: WarpMode; magWidth: number; magContrast: number; cloneSample: 'current' | 'all'; cloneWrap: boolean; spotMode: 'content' | 'texture' | 'proximity';
}
export const DEFAULT_OPTIONS: Options = {
  fg: '#ff3b30', bg: '#ffffff', size: 60, hardness: 0.7, opacity: 1,
  selMode: 'replace', tolerance: 32, contiguous: true, sampleAll: true,
  shape: 'rect', shapeSides: 5, shapeRadius: 40, shapeStroke: 0, shapeDash: 'solid', shapeFilled: true, autoSelect: true, stampAligned: true, maskReveal: false, maskColour: false, showGuides: true, textSize: 12, textFont: 'custom', textAlign: 'left', textBold: false, textItalic: false,
  gradKind: 'linear', gradStyle: 'fg-bg', gradReverse: false,
  flow: 1, spacing: 0.15, roundness: 1, angle: 0, brushBlend: 'normal', stabilization: 0, pressure: false, pressureOpacity: false,
  bx: defaultExtras(),
  toneRange: 'midtones', spongeMode: 'desaturate', histSource: -1, pattern: 'checker', warpMode: 'push', magWidth: 10, magContrast: 10, cloneSample: 'current', cloneWrap: false, spotMode: 'content',
};

type Preview =
  | { kind: 'rect' | 'ellipse' | 'box' | 'crop' | 'shape'; a: Pt; b: Pt }
  | { kind: 'lasso' | 'polygon'; pts: Pt[]; b?: Pt }
  | { kind: 'grad'; a: Pt; b: Pt }
  | null;

interface Stroke {
  L: Layer; before: HTMLCanvasElement; buf: HTMLCanvasElement; masked: HTMLCanvasElement; selLocal: HTMLCanvasElement | null;
  erase: boolean; stamp: boolean; offset: Pt; carry: number; last: Pt; r: number;
  map: Mapping | null; srcData: ImageData | null; all: boolean; wrap: boolean;
  engine: StrokeEngine; brush: BrushSettings; k: number; scratch: HTMLCanvasElement | null;
  dirty?: { x0: number; y0: number; x1: number; y1: number }; wet?: HTMLCanvasElement;   // Wet Edges works on the touched area of the stroke
}

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const BRUSH_CURSOR = new Set<string>(['brush', 'eraser', 'stamp', 'maskbrush', 'inpaint', 'selbrush', 'pencil', 'dodge', 'burn', 'sponge', 'smudge', 'colorreplace', 'histbrush', 'bgeraser', 'heal', 'spot', 'redeye', 'patternstamp', 'liquify', 'blur', 'sharpen', 'arthistory', 'mixer']);
export const MIN_ZOOM = 0.05, MAX_ZOOM = 32;

function rgb(hex: string): [number, number, number] {
  const h = hex.replace('#', ''); const n = parseInt(h.length === 3 ? h.split('').map(c => c + c).join('') : h.padEnd(6, '0').slice(0, 6), 16) || 0;
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

export class EditorController {
  doc: EditorDoc;
  opt: Options = { ...DEFAULT_OPTIONS };
  tool: ToolId = 'move';
  view: { zoom: number; ox: number; oy: number; rot?: number } = { zoom: 1, ox: 0, oy: 0, rot: 0 };
  message: ((text: string, kind?: 'info' | 'error' | 'ok') => void) = () => undefined;
  busy: string | null = null;                 // text shown while a model runs
  inpaintMask: Mask | null = null;            // red overlay of the AI brush
  quick: { points: { x: number; y: number; fg: boolean }[]; box?: { x0: number; y0: number; x1: number; y1: number }; preview: Mask | null } = { points: [], preview: null };
  /** Clone Source slots (classic model): the active slot's sample point is the Clone Stamp / Healing brush source. */
  cloneSlots: CloneSlot[] = Array.from({ length: CLONE_SLOTS }, newSlot);
  cloneActive = 0;
  cloneOverlay = { show: true, opacity: 50, blend: 'normal' as 'normal' | 'darken' | 'lighten' | 'difference' };
  get stampSrc(): Pt | null { return this.cloneSlots[this.cloneActive].source; }
  set stampSrc(p: Pt | null) { const s = this.cloneSlots[this.cloneActive]; s.source = p; s.anchor = null; }
  selectCloneSlot(i: number) { if (i >= 0 && i < CLONE_SLOTS) { this.cloneActive = i; this.emit(); } }
  setCloneSlot(patch: Parameters<typeof patchSlot>[1]) { this.cloneSlots[this.cloneActive] = patchSlot(this.cloneSlots[this.cloneActive], patch); this.emit(); }
  resetCloneSlot() { const s = this.cloneSlots[this.cloneActive]; this.cloneSlots[this.cloneActive] = { ...newSlot(), source: s.source, anchor: null }; this.emit(); }
  setCloneOverlay(p: Partial<EditorController['cloneOverlay']>) { this.cloneOverlay = { ...this.cloneOverlay, ...p }; this.emit(); }
  /** Mapping for a stroke starting at `first`; remembers the anchor for aligned strokes. */
  cloneMapFor(first: Pt): Mapping | null {
    const slot = this.cloneSlots[this.cloneActive], r = resolveMapping(slot, this.opt.stampAligned, first); if (!r) return null;
    if (r.anchor) slot.anchor = r.anchor; return r.map;
  }
  /** Flattened picture for "Sample: All layers" (taken per stroke). */
  private compositeData(): ImageData { const c = this.recompose(); return c.getContext('2d', { willReadFrequently: true })!.getImageData(0, 0, c.width, c.height); }
  rawMatte = new Map<string, Mask>();
  filePath: string | null = null;
  dirty = false;
  selectedIds = new Set<string>();          // multi-layer selection (activeId is the anchor)
  xf: { layerId: string; origXf: Xf0 } | null = null;   // Free Transform modal state (Ctrl+T)
  maskView: MaskViewMode = 'on';    // how the active layer mask is visualised

  private canvas: HTMLCanvasElement | null = null;
  private box: HTMLElement | null = null;
  get boxElement(): HTMLElement | null { return this.box; }
  get previewState(): Preview { return this.preview; }
  get dragState(): typeof this.drag { return this.drag; }
  private listeners = new Set<() => void>();
  private docCanvas: HTMLCanvasElement;
  private composedKey = '';
  private raf = 0;
  private preview: Preview = null;
  private drag: null | { kind: 'pan'; sx: number; sy: number; ox: number; oy: number }
    | { kind: 'refinebrush'; pts: [number, number][] }
    | { kind: 'move'; start: Pt; cx: number; cy: number; others?: { id: string; cx: number; cy: number }[] }
    | { kind: 'handle'; h: Handle | 'rot'; start: Xf0 }
    | { kind: 'qhandle'; i: number; start: Pt; q0: Pt[] } | { kind: 'pin'; i: number }
    | { kind: 'stroke' } | { kind: 'shape' | 'rect' | 'ellipse' | 'box' | 'tbox' | 'crop' | 'lasso' | 'polygon' } | { kind: 'mask' } | { kind: 'inpaint'; erase: boolean } | { kind: 'selbrush'; erase: boolean; base: Mask | null; tmp: Mask; pts: [number, number][]; rgba: Uint8ClampedArray; at: number; cost: number }
    | { kind: 'frame'; ellipse: boolean } | { kind: 'slicemove'; start: Pt; orig: { x: number; y: number }; id: string } | { kind: 'camove'; a: Pt; bb: { x: number; y: number; w: number; h: number } } | { kind: 'pen' } | { kind: 'pixel' } | { kind: 'qm'; add: boolean } | { kind: 'zoomrect'; alt: boolean } | { kind: 'rotview'; a0: number; rot0: number } | { kind: 'measure'; purpose: 'ruler' | 'straighten' }
    | { kind: 'gradient'; a: Pt } | { kind: 'pcrop'; i: number } = null;
  private stroke: Stroke | null = null;
  private space = false;
  private cursor: Pt | null = null;
  private selOverlay: { mask: Mask; canvas: HTMLCanvasElement } | null = null;
  private embedKey = '';
  private sam: SamLike | null = null;
  private ants = 0;
  /** View ▸ Selection Edges and View ▸ Snap switches, plus the guide list (mirrored from the page). */
  showSelEdges = true; snapOn = true; snapGrid = false; guideList: { axis: 'h' | 'v'; pos: number }[] = [];
  /** Guides live in the page; these let commands read and replace them. guidesLocked stops dragging and adding by hand; snapBounds snaps to the picture edges. */
  guideAll: { axis: 'h' | 'v'; pos: number }[] = []; setGuidesHook: ((g: { axis: 'h' | 'v'; pos: number }[]) => void) | null = null; guidesLocked = false; snapLayers = false; snapSlices = false; snapBounds = false; showPixelGrid = false;
  /** View > Proof Setup / Proof Colors / Gamut Warning: a display-only preview (exports are never changed). */
  proofSetup: { kind: 'cmyk' | 'plate' | 'cvd'; plate?: ProofPlate; cvd?: CvdKind } = { kind: 'cmyk' }; proofOn = false; gamutOn = false; proofProfile: { bytes: Uint8Array; name: string } | null = null;
  /** View > Show: which on-canvas helpers are drawn. Layer edges start off; the others start on. */
  show = { layerEdges: false, slices: true, count: true, notes: true, pins: true, mesh: true }; slicesLocked = false;
  private proofCache: { key: string; c: HTMLCanvasElement } | null = null; private proofPending = '';
  proofActive() { return this.proofOn || this.gamutOn; }
  private proofKey() { const s = this.proofSetup; return `${this.composedKey}|${this.proofOn ? `${s.kind}:${s.plate ?? s.cvd ?? ''}` : '-'}|${this.gamutOn ? 'g' : '-'}|${this.proofProfile?.name ?? 'bundled'}`; }
  /** The picture as it will look on the proof (shown on screen only). While it is being worked out the normal picture is shown. */
  private proofed(base: HTMLCanvasElement): HTMLCanvasElement {
    if (!this.proofActive()) return base;
    const key = this.proofKey(); if (this.proofCache?.key === key) return this.proofCache.c;
    if (this.proofPending === key) return base;
    this.proofPending = key; const setup = { ...this.proofSetup }, proof = this.proofOn, gamut = this.gamutOn, prof = this.proofProfile;
    void (async () => {
      try {
        const k = Math.min(1, 1600 / Math.max(base.width, base.height)), w = Math.max(1, Math.round(base.width * k)), h = Math.max(1, Math.round(base.height * k));
        const small = makeCanvas(w, h), sx = small.getContext('2d', { willReadFrequently: true })!; sx.imageSmoothingQuality = 'high'; sx.drawImage(base, 0, 0, w, h);
        const src = sx.getImageData(0, 0, w, h); let data: Uint8ClampedArray = src.data;
        if (proof && setup.kind === 'cvd') data = simulateCvd(data, setup.cvd ?? 'protan');
        else if (proof || gamut) {
          const { loadLcms, bundledProfile } = await import('../design/iccBrowser'), { proofRgba } = await import('../design/icc'); const lcms = await loadLcms(), bytes = prof?.bytes ?? await bundledProfile();
          data = proofRgba(lcms, data, bytes, { plate: proof && setup.kind === 'plate' ? setup.plate : 'none', gamutWarning: gamut && !(proof && setup.kind === 'plate') });
        }
        const o = makeCanvas(w, h), id = o.getContext('2d')!.createImageData(w, h); id.data.set(data); o.getContext('2d')!.putImageData(id, 0, 0);
        this.proofCache = { key, c: o };
      } catch (e) { this.proofOn = false; this.gamutOn = false; this.message(e instanceof Error ? e.message : 'The colour proof could not be made.', 'error'); }
      this.proofPending = ''; this.render(); this.listeners.forEach(f => f());
    })();
    return base;
  }

  /** Pen tool family (Pen, Add/Delete Anchor, Convert Point, Path/Direct Selection). The paths themselves live in doc.paths. */
  pen = new PenEngine({ store: () => this.doc.paths, changed: () => this.emit(), commit: label => { this.doc.commit(label); this.markDirty(); } });

  /** Pixel retouching tools (Pencil, Dodge, Burn, Sponge, Smudge, Heal, Spot heal, Patch, Red eye, History brush, Background/Magic eraser, Colour replace). */
  px = new PixelTools({
    doc: () => this.doc, opts: () => this.pixelOpts(), zoom: () => this.view.zoom, selectionToLayerMask: L => this.selectionToLayerMask(L), stampSrc: () => this.stampSrc,
    cloneMap: f => this.cloneMapFor(f), compositeData: () => this.opt.cloneSample === 'all' ? this.compositeData() : null,
    commit: l => { this.doc.commit(l); this.markDirty(); }, emit: () => this.emit(), message: (t, k) => this.message(t, k), rasterizeIfNeeded: L => { this.doc.rasterize(L); }, pressure: () => this.pressureMul(),
  });
  private pixelOpts(): PixelOpts { const o = this.opt; return { size: o.size, hardness: o.hardness, opacity: o.opacity, flow: o.flow, spacing: o.spacing, tolerance: o.tolerance, contiguous: o.contiguous, fg: o.fg, range: o.toneRange, sponge: o.spongeMode, histSource: o.histSource, pattern: this.patternOf(o.pattern), warp: o.warpMode, spotMode: o.spotMode }; }
  customPatterns = new Map<string, R.Pattern>();
  private patternOf(id: string): R.Pattern { return this.customPatterns.get(id) ?? R.makePattern(id); }
  /** Edit ▸ Define pattern: the selection (or the whole active layer) becomes a pattern tile. */
  definePattern(): boolean {
    const b = this.doc.sel ? maskBounds(this.doc.sel) : { x: 0, y: 0, w: this.doc.w, h: this.doc.h };
    if (!b || b.w < 2 || b.h < 2) { this.message('Make a selection of at least a few pixels first, or clear the selection to use the whole picture.', 'info'); return false; }
    const w = Math.min(256, b.w), h = Math.min(256, b.h), img = this.doc.flatten(false).getContext('2d', { willReadFrequently: true })!.getImageData(b.x, b.y, w, h);
    const id = 'custom' + (this.customPatterns.size + 1); this.customPatterns.set(id, { w: img.width, h: img.height, data: img.data }); this.opt.pattern = id; this.emit(); this.message('Pattern saved. It is now chosen in the Pattern stamp options.', 'ok'); return true;
  }
  customPatternIds(): string[] { return [...this.customPatterns.keys()]; }
  /** Sampling tools: colour sampler points, ruler line and count marks (view-only; notes live in the document). */
  samplers: Pt[] = [];
  measure: { a: Pt; b: Pt } | null = null;
  counts: Pt[] = [];
  noteSel: string | null = null;
  sliceSel: string | null = null;
  /** Quick Mask: a temporary editable mask (255 = selected). Painting dark removes from the selection, light adds. */
  qm: Mask | null = null;
  private qmCanvas: { c: HTMLCanvasElement; v: number } | null = null; private qmVer = 0;
  private tracer: Tracer | null = null;
  private mag: { committed: Pt[]; anchor: P2; guide: P2[] } | null = null;
  private magSettings() { return { width: this.opt.magWidth, contrast: this.opt.magContrast / 100 }; }
  private pointerPressure = 1; private pointerTilt = { x: 0, y: 0 };
  private smoothPt: Pt | null = null;

  constructor(doc: EditorDoc) { this.doc = doc; this.docCanvas = makeCanvas(doc.w, doc.h); }

  /* ----------------------------------------------------------- plumbing */
  subscribe(fn: () => void) { this.listeners.add(fn); return () => { this.listeners.delete(fn); }; }
  ver = 0;
  emit() { this.ver++; this.listeners.forEach(f => f()); this.render(); }
  /** Run a change to the document from the UI; with a label it becomes one undo step. */
  change(fn: () => void, label?: string) { fn(); this.doc.touch(); if (label) { this.doc.commit(label); this.markDirty(); } this.emit(); }
  undo() { const l = this.doc.undo(); if (l) { this.fixAfterHistory(); this.emit(); } return l; }
  redo() { const l = this.doc.redo(); if (l) { this.fixAfterHistory(); this.emit(); } return l; }
  /** History panel: jump straight to a state. */
  historyGoto(i: number) { if (this.doc.historyGoto(i)) { this.fixAfterHistory(); this.emit(); } }
  private fixAfterHistory() { this.pen.reset(); this.px.reset(); this.docCanvas = makeCanvas(this.doc.w, this.doc.h); this.composedKey = ''; this.selOverlay = null; this.markDirty(); }
  setDoc(doc: EditorDoc, path: string | null = null) {
    this.doc = doc; this.pen.reset(); this.px.reset(); this.qm = null; this.channelView = 'rgb'; this.samplers = []; this.measure = null; this.counts = []; this.docCanvas = makeCanvas(doc.w, doc.h); this.composedKey = ''; this.rawMatte.clear();
    this.inpaintMask = null; this.quick = { points: [], preview: null }; this.filePath = path; this.dirty = false; this.fit(); this.emit();
  }
  attach(canvas: HTMLCanvasElement, box: HTMLElement) {
    this.canvas = canvas; this.box = box;
    this.resize(); this.fit();
    const ro = new ResizeObserver(() => { this.resize(); this.render(); }); ro.observe(box);
    const timer = window.setInterval(() => { if (this.doc.sel) { this.ants++; this.render(); } }, 250);
    return () => { ro.disconnect(); clearInterval(timer); this.canvas = null; };
  }
  private resize() {
    if (!this.canvas || !this.box) return;
    const r = this.box.getBoundingClientRect(), d = window.devicePixelRatio || 1;
    this.canvas.width = Math.max(1, Math.round(r.width * d)); this.canvas.height = Math.max(1, Math.round(r.height * d));
    this.canvas.style.width = `${r.width}px`; this.canvas.style.height = `${r.height}px`;
  }
  get size() { const r = this.box?.getBoundingClientRect(); return { w: r?.width || 800, h: r?.height || 600 }; }
  markDirty() { this.dirty = true; }
  lastAutosave = 0;
  /** Writes a recovery copy of the project now (only when there are unsaved changes). Returns whether a copy was written. */
  async autosaveNow(): Promise<boolean> {
    if (!this.dirty) return false;
    try { await putSnapshot({ name: this.doc.name || 'Untitled', time: Date.now(), json: serializeProject(this.doc) }); this.lastAutosave = Date.now(); return true; } catch { return false; }
  }
  /** Checks every few seconds; saves a recovery copy when due and removes it once the picture is saved. Returns the stop function. */
  startAutosave(): () => void {
    const id = window.setInterval(() => {
      const min = getPrefs().autosaveMin;
      if (dueForSave(this.dirty, this.lastAutosave, Date.now(), min)) void this.autosaveNow();
      else if (!this.dirty && this.lastAutosave > 0) { this.lastAutosave = 0; void clearSnapshot(); }
    }, 5000);
    return () => window.clearInterval(id);
  }
  /** Opens the stored recovery copy as the current picture (marked unsaved). */
  async recoverSnapshot(): Promise<boolean> {
    const s = await getSnapshot(); if (!s) return false;
    try { const d = await parseProject(s.json); d.name = `${s.name} (recovered)`; this.setDoc(d); this.dirty = true; this.lastAutosave = 0; this.emit(); return true; } catch (e) { this.message(`The recovery copy could not be opened: ${e instanceof Error ? e.message : e}`, 'error'); return false; }
  }
  /** The tool last used in each toolbar group (what the group's letter key activates). */
  lastInGroup: Record<string, string> = {};
  setTool(t: ToolId) {
    if (t !== 'quick') { this.quick = { points: [], preview: null }; }
    if (t !== 'crop' && this.preview?.kind === 'crop') this.preview = null;
    if (t !== 'pcrop') this.pcPts = [];
    if (!isPenTool(t)) this.pen.cur = null;   // leaving the Pen ends the open path
    if (t !== 'patch') this.px.patch = null;
    if (t !== 'magnetic' && this.preview?.kind === 'lasso') this.preview = null;
    const d = toolById(t);
    if (d?.shapeKind) {   // Rectangle / Ellipse / Triangle / Polygon / Line / Custom shape all draw through the Shape tool with a preset
      const cur = this.opt.shape;
      const keep = d.shapeKind === 'star' && ['star', 'heart', 'arrow'].includes(cur), rect = d.shapeKind === 'rect' && (cur === 'rect' || cur === 'rounded');
      if (!keep && !rect) this.opt.shape = d.shapeKind as ShapeKind;
      else if (d.shapeKind === 'rect' && cur !== 'rounded') this.opt.shape = 'rect';
      this.lastInGroup[d.group] = t; this.tracer = null; this.tool = 'shape'; this.emit(); return;
    }
    this.tracer = null; this.tool = t; if (d) this.lastInGroup[d.group] = t; this.emit();
  }
  setOpt<K extends keyof Options>(k: K, v: Options[K]) {
    this.opt[k] = v;
    if (k === 'shape') {   // keep the toolbar's shape button in step with the options-bar choice
      const alias = SHAPE_ALIAS[String(v)]; if (alias) this.lastInGroup.shape = alias;
    }
    this.emit();
  }
  setSpace(v: boolean) { this.space = v; this.updateCursor(); }

  /* --------------------------------------------------------------- view */
  fit() {
    const { w, h } = this.size, pad = 40;
    const z = clamp(Math.min((w - pad) / this.doc.w, (h - pad) / this.doc.h), MIN_ZOOM, 8);
    this.view = { zoom: z, ox: (w - this.doc.w * z) / 2, oy: (h - this.doc.h * z) / 2, rot: 0 };
    this.render(); this.listeners.forEach(f => f());
  }
  zoomAt(nz: number, sx?: number, sy?: number) {
    const { w, h } = this.size; const u = this.unrot({ x: sx ?? w / 2, y: sy ?? h / 2 }); sx = u.x; sy = u.y;
    const z = clamp(nz, MIN_ZOOM, MAX_ZOOM), v = this.view, dx = (sx - v.ox) / v.zoom, dy = (sy - v.oy) / v.zoom;
    this.view = { zoom: z, ox: sx - dx * z, oy: sy - dy * z, rot: v.rot ?? 0 };
    this.render(); this.listeners.forEach(f => f());
  }
  /** Screen point -> point in the un-turned view (undoes Rotate View about the viewport centre). */
  private unrot(s: Pt): Pt {
    const a = ((this.view.rot ?? 0) * Math.PI) / 180; if (!a) return s;
    const { w, h } = this.size, cx = w / 2, cy = h / 2, c = Math.cos(-a), n = Math.sin(-a), dx = s.x - cx, dy = s.y - cy;
    return { x: cx + dx * c - dy * n, y: cy + dx * n + dy * c };
  }
  private unrotVec(v: Pt): Pt { const a = ((this.view.rot ?? 0) * Math.PI) / 180; if (!a) return v; const c = Math.cos(-a), n = Math.sin(-a); return { x: v.x * c - v.y * n, y: v.x * n + v.y * c }; }
  private rotPt(s: Pt): Pt {
    const a = ((this.view.rot ?? 0) * Math.PI) / 180; if (!a) return s;
    const { w, h } = this.size, cx = w / 2, cy = h / 2, c = Math.cos(a), n = Math.sin(a), dx = s.x - cx, dy = s.y - cy;
    return { x: cx + dx * c - dy * n, y: cy + dx * n + dy * c };
  }
  toDoc(e: { clientX: number; clientY: number }): Pt {
    const r = this.canvas!.getBoundingClientRect(), v = this.view, s = this.unrot({ x: e.clientX - r.left, y: e.clientY - r.top });
    return { x: (s.x - v.ox) / v.zoom, y: (s.y - v.oy) / v.zoom };
  }
  private toScreen(p: Pt): Pt { return this.rotPt({ x: p.x * this.view.zoom + this.view.ox, y: p.y * this.view.zoom + this.view.oy }); }
  /** Navigator: puts a picture point at the middle of the view. */
  centerOn(p: Pt) { const { w, h } = this.size, z = this.view.zoom; this.view = { ...this.view, ox: w / 2 - p.x * z, oy: h / 2 - p.y * z }; this.render(); this.listeners.forEach(f => f()); }
  /** Picture rectangle currently visible in the view (ignores rotation). */
  visibleRect() { const { w, h } = this.size, v = this.view; return { x: -v.ox / v.zoom, y: -v.oy / v.zoom, w: w / v.zoom, h: h / v.zoom }; }
  setViewRotation(deg: number) { this.view = { ...this.view, rot: ((deg % 360) + 360) % 360 }; this.emit(); }
  private updateCursor() {
    if (!this.canvas) return;
    const t = this.tool;
    this.canvas.style.cursor = this.space || t === 'hand' ? (this.drag?.kind === 'pan' ? 'grabbing' : 'grab')
      : BRUSH_CURSOR.has(t) ? 'none' : t === 'move' ? 'default' : (t === 'text' || t === 'vtext') ? 'text' : t === 'eyedropper' ? 'copy' : t === 'zoom' ? 'zoom-in' : t === 'rotate' ? 'grab' : 'crosshair';
  }

  /* ---------------------------------------------------------- rendering */
  private contentKey() {
    const d = this.doc;
    return `${d.w}x${d.h}|${d.bg}|` + d.layers.map(L => `${L.id}:${L.pixRev}:${maskStateKey(L)}:${smartKey(L.smartFx)}${L.smartFx ? '/' + (L.fmaskRev ?? 0) : ''}:${+L.visible}:${L.opacity}:${L.fillOpacity ?? 1}:${L.blend}:${L.parent ?? ''}:${+L.clip}:${L.cx.toFixed(2)},${L.cy.toFixed(2)},${L.sx.toFixed(4)},${L.sy.toFixed(4)},${L.rot.toFixed(4)}:${JSON.stringify(L.adj)}${JSON.stringify(L.adjust ?? null)}${JSON.stringify(L.shadow)}${JSON.stringify(L.outline)}`).join(';');
  }
  /** Re-composes the picture if anything that affects pixels changed. */
  recompose(): HTMLCanvasElement {
    const k = this.contentKey();
    if (k !== this.composedKey || this.docCanvas.width !== this.doc.w || this.docCanvas.height !== this.doc.h) {
      if (this.docCanvas.width !== this.doc.w || this.docCanvas.height !== this.doc.h) this.docCanvas = makeCanvas(this.doc.w, this.doc.h);
      this.doc.compose(this.docCanvas.getContext('2d')!);
      this.composedKey = k;
    }
    return this.docCanvas;
  }
  private viewCanvas: HTMLCanvasElement | null = null;
  /** The picture as if the active layer had no mask (view only). */
  private composeWithoutMask(L: Layer): HTMLCanvasElement {
    const keep = { m: L.maskOn, v: L.vmask?.on };
    L.maskOn = false; if (L.vmask) L.vmask.on = false;
    try { if (!this.viewCanvas || this.viewCanvas.width !== this.doc.w || this.viewCanvas.height !== this.doc.h) this.viewCanvas = makeCanvas(this.doc.w, this.doc.h); this.doc.compose(this.viewCanvas.getContext('2d')!); }
    finally { L.maskOn = keep.m; if (L.vmask) L.vmask.on = !!keep.v; }
    return this.viewCanvas!;
  }
  /** Draws the active layer's mask (raster mask with its properties, plus any vector mask) in document space: as `color` where visible, or (hiddenOnly) as a translucent tint where it hides. */
  private drawMaskLayer(c: CanvasRenderingContext2D, L: Layer, v: { ox: number; oy: number; zoom: number }, color: string, hiddenOnly = false) {
    const W = this.doc.w, H = this.doc.h, t = makeCanvas(W, H), x = t.getContext('2d')!;
    // build the combined "visible" alpha in document space
    const vis = makeCanvas(W, H), vx = vis.getContext('2d')!;
    if (this.docSpace(L)) { vx.fillStyle = '#fff'; vx.fillRect(0, 0, W, H); }
    else { const cw = L.canvas.width, ch = L.canvas.height; vx.save(); vx.setTransform(new DOMMatrix().translate(L.cx, L.cy).rotate((L.rot * 180) / Math.PI).scale(L.sx, L.sy).translate(-cw / 2, -ch / 2)); vx.fillStyle = '#fff'; vx.fillRect(0, 0, cw, ch); vx.restore(); }
    const layerSpace = (draw: (g: CanvasRenderingContext2D, w: number, h: number) => void) => {
      const part = makeCanvas(W, H), g = part.getContext('2d')!;
      if (this.docSpace(L)) draw(g, W, H); else { const F = this.maskFrame(L), cw = L.canvas.width, ch = L.canvas.height; g.setTransform(new DOMMatrix().translate(F.cx, F.cy).rotate((F.rot * 180) / Math.PI).scale(F.sx, F.sy).translate(-cw / 2, -ch / 2)); draw(g, cw, ch); }
      vx.globalCompositeOperation = 'destination-in'; vx.drawImage(part, 0, 0); vx.globalCompositeOperation = 'source-over';
    };
    if (L.mask && L.maskOn) { const mc = layerMaskCanvas(L); if (mc) layerSpace((g, w, h) => g.drawImage(mc, 0, 0, w, h)); }
    if (L.vmask && L.vmask.on) layerSpace((g, w, h) => g.drawImage(vectorMaskCanvas(L.vmask!, w, h, w, h), 0, 0));
    if (hiddenOnly) { x.fillStyle = color; x.fillRect(0, 0, W, H); x.globalCompositeOperation = 'destination-out'; x.drawImage(vis, 0, 0); c.save(); c.globalAlpha = 0.5; c.drawImage(t, v.ox, v.oy, W * v.zoom, H * v.zoom); c.restore(); }
    else { x.fillStyle = color; x.fillRect(0, 0, W, H); x.globalCompositeOperation = 'destination-in'; x.drawImage(vis, 0, 0); c.drawImage(t, v.ox, v.oy, W * v.zoom, H * v.zoom); }
  }
  render() {
    if (this.raf || !this.canvas) return;
    this.raf = requestAnimationFrame(() => { this.raf = 0; this.draw(); });
  }
  private draw() {
    const cv = this.canvas; if (!cv) return;
    const c = cv.getContext('2d')!, d = window.devicePixelRatio || 1, v = this.view;
    c.setTransform(1, 0, 0, 1, 0, 0); c.fillStyle = stageColor(); c.fillRect(0, 0, cv.width, cv.height);
    c.setTransform(d, 0, 0, d, 0, 0);
    const rotDeg = v.rot ?? 0, vw = cv.width / d, vh = cv.height / d;
    if (rotDeg) { c.translate(vw / 2, vh / 2); c.rotate((rotDeg * Math.PI) / 180); c.translate(-vw / 2, -vh / 2); }
    // checkerboard under the document
    const W = this.doc.w * v.zoom, H = this.doc.h * v.zoom;
    c.save(); c.beginPath(); c.rect(v.ox, v.oy, W, H); c.clip();
    const AL = this.doc.active, mv: MaskViewMode = AL && (AL.mask || AL.vmask) && this.channelView === 'rgb' ? this.maskView : 'on';
    if (mv === 'black' || mv === 'white') { c.fillStyle = mv === 'black' ? '#000' : '#fff'; c.fillRect(v.ox, v.oy, W, H); }
    else { const pf = getPrefs(), cs = pf.checkerSize; c.fillStyle = pf.checkerLight; c.fillRect(v.ox, v.oy, W, H); c.fillStyle = pf.checkerDark;
      for (let y = 0; y * cs < H; y++) for (let x = (y % 2); x * cs < W; x += 2) c.fillRect(v.ox + x * cs, v.oy + y * cs, cs, cs); }
    c.restore();
    c.save(); c.imageSmoothingEnabled = v.zoom < 2; c.imageSmoothingQuality = 'high';
    if (mv === 'mask' && AL) { c.fillStyle = '#000'; c.fillRect(v.ox, v.oy, W, H); this.drawMaskLayer(c, AL, v, '#fff'); }
    else {
      c.drawImage(this.channelView === 'rgb' ? (mv === 'off' && AL ? this.composeWithoutMask(AL) : this.proofed(this.recompose())) : this.channelCanvas(), v.ox, v.oy, W, H);
      if (mv === 'ruby' && AL) this.drawMaskLayer(c, AL, v, '#ff2d3d', true);
    }
    c.restore();
    c.strokeStyle = 'rgba(255,255,255,0.18)'; c.lineWidth = 1; c.strokeRect(v.ox - 0.5, v.oy - 0.5, W + 1, H + 1);

    c.save(); c.translate(v.ox, v.oy); c.scale(v.zoom, v.zoom);
    this.drawSelection(c);
    if (this.inpaintMask && !maskIsEmpty(this.inpaintMask)) { c.globalAlpha = 0.5; c.drawImage(this.tinted('inpaint', this.inpaintMask, [255, 40, 60]), 0, 0); c.globalAlpha = 1; }
    if (this.quick.preview) { c.globalAlpha = 0.55; c.drawImage(this.tinted('quick', this.quick.preview, [60, 140, 255]), 0, 0); c.globalAlpha = 1; }
    if (isPenTool(this.tool)) this.pen.draw(c, v.zoom, this.tool);
    this.drawQuickMask(c);
    if (this.px.spotPath.length) {
      c.save(); c.lineCap = 'round'; c.lineJoin = 'round'; c.lineWidth = this.opt.size; c.strokeStyle = 'rgba(255,40,60,0.45)'; c.beginPath();
      this.px.spotPath.forEach((q, i) => (i ? c.lineTo(q.x, q.y) : c.moveTo(q.x, q.y))); if (this.px.spotPath.length === 1) c.lineTo(this.px.spotPath[0].x + 0.01, this.px.spotPath[0].y); c.stroke(); c.restore();
    }
    const pt = this.px.patch;
    if (pt && pt.pts.length > 1) {
      const path = (dx: number, dy: number) => { c.beginPath(); pt.pts.forEach((q, i) => (i ? c.lineTo(q.x + dx, q.y + dy) : c.moveTo(q.x + dx, q.y + dy))); if (pt.phase !== 'draw') c.closePath(); };
      c.save(); c.lineWidth = 1.5 / v.zoom; c.setLineDash([5 / v.zoom, 4 / v.zoom]);
      path(0, 0); c.strokeStyle = '#ffffff'; c.stroke();
      if (pt.phase === 'drag') { path(pt.off.x, pt.off.y); c.strokeStyle = '#36C8FF'; c.stroke(); c.globalAlpha = 0.18; c.fillStyle = '#36C8FF'; c.fill(); }
      c.restore();
    }
    c.restore();
    if (rotDeg) c.setTransform(d, 0, 0, d, 0, 0);
    this.drawChrome(c);
  }
  private chCache: { key: string; c: HTMLCanvasElement } | null = null;
  private channelCanvas(): HTMLCanvasElement {
    const src = this.recompose(), key = `${this.channelView}|${this.composedKey}`;
    if (this.chCache?.key === key) return this.chCache.c;
    const ch = this.channelView === 'r' ? 0 : this.channelView === 'g' ? 1 : 2, d = src.getContext('2d')!.getImageData(0, 0, src.width, src.height);
    for (let i = 0; i < d.data.length; i += 4) { const v = d.data[i + ch]; d.data[i] = d.data[i + 1] = d.data[i + 2] = v; }
    const c = makeCanvas(src.width, src.height); c.getContext('2d')!.putImageData(d, 0, 0); this.chCache = { key, c }; return c;
  }
  private tintCache = new Map<string, { m: Mask; c: HTMLCanvasElement; v: number }>();
  private tinted(key: string, m: Mask, color: [number, number, number]): HTMLCanvasElement {
    const hit = this.tintCache.get(key);
    const ver = (m.data as unknown as { _v?: number })._v;
    if (hit && hit.m === m && hit.v === (ver ?? 0) && !this.maskTouched.has(key)) return hit.c;
    this.maskTouched.delete(key);
    const c = hit && hit.c.width === m.w && hit.c.height === m.h ? hit.c : makeCanvas(m.w, m.h), x = c.getContext('2d')!;
    const id = x.createImageData(m.w, m.h);
    for (let i = 0; i < m.data.length; i++) { id.data[i * 4] = color[0]; id.data[i * 4 + 1] = color[1]; id.data[i * 4 + 2] = color[2]; id.data[i * 4 + 3] = m.data[i]; }
    x.putImageData(id, 0, 0); this.tintCache.set(key, { m, c, v: ver ?? 0 }); return c;
  }
  private maskTouched = new Set<string>();
  private drawSelection(c: CanvasRenderingContext2D) {
    const sel = this.doc.sel; if (!sel) { this.selOverlay = null; }
    if (sel && (!this.selOverlay || this.selOverlay.mask !== sel)) {
      const cv = makeCanvas(sel.w, sel.h), x = cv.getContext('2d')!, id = x.createImageData(sel.w, sel.h);
      for (let y = 0; y < sel.h; y++) for (let xx = 0; xx < sel.w; xx++) {
        const i = y * sel.w + xx, on = sel.data[i] > 127;
        const edge = on && (xx === 0 || yy0(sel, xx - 1, y) || yy0(sel, xx + 1, y) || yy0(sel, xx, y - 1) || yy0(sel, xx, y + 1) || y === 0 || y === sel.h - 1 || xx === sel.w - 1);
        if (edge) { const o = i * 4, odd = ((xx >> 2) + (y >> 2)) & 1; const col = odd ? 255 : 0; id.data[o] = col; id.data[o + 1] = col; id.data[o + 2] = col; id.data[o + 3] = 255; }
      }
      x.putImageData(id, 0, 0); this.selOverlay = { mask: sel, canvas: cv };
    }
    if (sel && this.selOverlay && this.showSelEdges) {
      // edge pixels are drawn at screen size so they stay thin when zoomed
      c.save(); c.imageSmoothingEnabled = false;
      if (this.ants % 2) { c.translate(0.5 / this.view.zoom, 0); }
      c.drawImage(this.selOverlay.canvas, 0, 0);
      c.restore();
    }
  }
  private drawChrome(c: CanvasRenderingContext2D) {
    const z = this.view.zoom;
    // transform box around active layer (move tool)
    const L = this.doc.active;
    if (this.tool === 'move' && L && L.visible) {
      const cw = L.canvas.width, ch = L.canvas.height, pts = [{ x: 0, y: 0 }, { x: cw, y: 0 }, { x: cw, y: ch }, { x: 0, y: ch }].map(p => this.toScreen(localToDoc(L, cw, ch, p)));
      c.save(); c.strokeStyle = '#36C8FF'; c.lineWidth = 1.2; c.beginPath(); pts.forEach((p, i) => (i ? c.lineTo(p.x, p.y) : c.moveTo(p.x, p.y))); c.closePath(); c.stroke();
      if (!L.locked) {
        c.fillStyle = '#0a0d13';
        (Object.keys(HANDLE_DIR) as Handle[]).forEach(h => { const p = this.toScreen(handlePoint(L, cw, ch, h)); c.beginPath(); c.rect(p.x - 4, p.y - 4, 8, 8); c.fill(); c.stroke(); });
        const t = this.toScreen(handlePoint(L, cw, ch, 'n')), r = this.toScreen(rotateHandlePoint(L, cw, ch, 28 / z));
        c.beginPath(); c.moveTo(t.x, t.y); c.lineTo(r.x, r.y); c.stroke(); c.beginPath(); c.arc(r.x, r.y, 5, 0, Math.PI * 2); c.fill(); c.stroke();
      }
      c.restore();
    }
    if (this.qx && L && L.id === this.qx.layerId) {
      const cw = L.canvas.width, ch = L.canvas.height, sp = this.qx.q.map(q => this.toScreen(localToDoc(L, cw, ch, q)));
      c.save(); c.strokeStyle = '#36C8FF'; c.lineWidth = 1.5; c.beginPath(); sp.forEach((q, i) => (i ? c.lineTo(q.x, q.y) : c.moveTo(q.x, q.y))); c.closePath(); c.stroke();
      c.fillStyle = '#080F1C'; this.quadHandles(L).forEach(h => { const q = this.toScreen(localToDoc(L, cw, ch, h)); c.beginPath(); c.rect(q.x - 5, q.y - 5, 10, 10); c.fill(); c.stroke(); });
      c.fillStyle = '#36C8FF'; c.font = '11px sans-serif'; c.fillText(`${this.qx.kind[0].toUpperCase()}${this.qx.kind.slice(1)}: drag the handles · Enter applies · Esc cancels`, sp[0].x, Math.max(14, sp[0].y - 8)); c.restore();
    }
    if (this.pup && L && L.id === this.pup.layerId) {
      const cw = L.canvas.width, ch = L.canvas.height, sc = (q: Pt) => this.toScreen(localToDoc(L, cw, ch, q));
      c.save(); c.lineWidth = 1.5;
      const mn = this.pup.mesh;
      if (mn && this.show.mesh && this.pup.pins.length === mn * mn) {   // grid lines between the (moved) points
        c.strokeStyle = '#36C8FF99'; c.beginPath();
        for (let j = 0; j < mn; j++) for (let i = 0; i < mn; i++) { const q = this.pup.pins[j * mn + i], a = sc({ x: q.dx, y: q.dy }); if (i < mn - 1) { const r = this.pup.pins[j * mn + i + 1], b2 = sc({ x: r.dx, y: r.dy }); c.moveTo(a.x, a.y); c.lineTo(b2.x, b2.y); } if (j < mn - 1) { const r = this.pup.pins[(j + 1) * mn + i], b2 = sc({ x: r.dx, y: r.dy }); c.moveTo(a.x, a.y); c.lineTo(b2.x, b2.y); } }
        c.stroke();
      }
      if (this.show.pins) this.pup.pins.forEach(pn => {
        const a = sc({ x: pn.sx, y: pn.sy }), b = sc({ x: pn.dx, y: pn.dy });
        if (Math.hypot(pn.dx - pn.sx, pn.dy - pn.sy) > 0.5) { c.strokeStyle = '#36C8FF'; c.setLineDash([4, 3]); c.beginPath(); c.moveTo(a.x, a.y); c.lineTo(b.x, b.y); c.stroke(); c.setLineDash([]); c.fillStyle = '#247BFF80'; c.beginPath(); c.arc(a.x, a.y, 3, 0, Math.PI * 2); c.fill(); }
        c.fillStyle = '#080F1C'; c.strokeStyle = '#36C8FF'; c.beginPath(); c.arc(b.x, b.y, 6, 0, Math.PI * 2); c.fill(); c.stroke();
      });
      c.fillStyle = '#36C8FF'; c.font = '11px sans-serif'; const b0 = this.toScreen({ x: L.cx - (L.canvas.width * L.sx) / 2, y: L.cy - (L.canvas.height * L.sy) / 2 }); c.fillText('Puppet Warp: click adds a pin · drag a pin to bend · Alt+click removes · Enter applies · Esc cancels', Math.max(8, b0.x), Math.max(14, b0.y - 8)); c.restore();
    }
    if (this.pcPts.length) {
      const s = this.pcPts.map(q => this.toScreen(q)); c.save(); c.lineWidth = 1.5; c.strokeStyle = '#36C8FF'; c.fillStyle = '#080F1C';
      if (s.length === 4) { const o = orderQuad(this.pcPts).map(q => this.toScreen(q)); c.fillStyle = 'rgba(36,123,255,0.15)'; c.beginPath(); o.forEach((q, i) => i ? c.lineTo(q.x, q.y) : c.moveTo(q.x, q.y)); c.closePath(); c.fill(); c.stroke(); c.fillStyle = '#080F1C'; }
      else { c.beginPath(); s.forEach((q, i) => i ? c.lineTo(q.x, q.y) : c.moveTo(q.x, q.y)); c.stroke(); }
      s.forEach(q => { c.beginPath(); c.arc(q.x, q.y, 5, 0, Math.PI * 2); c.fill(); c.stroke(); }); c.restore();
    }
    // rubber band previews
    const pv = this.preview;
    if (pv) {
      c.save(); c.lineWidth = 1.2; c.setLineDash([5, 4]); c.strokeStyle = '#ffffff';
      if (pv.kind === 'lasso') { c.beginPath(); pv.pts.forEach((p, i) => { const s = this.toScreen(p); i ? c.lineTo(s.x, s.y) : c.moveTo(s.x, s.y); }); c.stroke(); }
      else if (pv.kind === 'polygon') { c.beginPath(); pv.pts.forEach((p, i) => { const s = this.toScreen(p); i ? c.lineTo(s.x, s.y) : c.moveTo(s.x, s.y); }); if (pv.b) { const s = this.toScreen(pv.b); c.lineTo(s.x, s.y); } c.stroke(); }
      else if (pv.kind === 'grad') {
        const a = this.toScreen(pv.a), b = this.toScreen(pv.b);
        c.setLineDash([]);
        c.strokeStyle = '#ffffff'; c.lineWidth = 1.2;
        c.beginPath(); c.moveTo(a.x, a.y); c.lineTo(b.x, b.y); c.stroke();
        c.fillStyle = '#0a0d13';
        c.beginPath(); c.arc(a.x, a.y, 4, 0, Math.PI * 2); c.fill(); c.stroke();
        c.beginPath(); c.arc(b.x, b.y, 5, 0, Math.PI * 2); c.fill(); c.stroke();
      }
      else if ('a' in pv) {
        const a = this.toScreen(pv.a), b = this.toScreen(pv.b), x = Math.min(a.x, b.x), y = Math.min(a.y, b.y), w = Math.abs(a.x - b.x), h = Math.abs(a.y - b.y);
        if (pv.kind === 'crop') { c.fillStyle = 'rgba(0,0,0,0.55)'; const r0 = this.toScreen({ x: 0, y: 0 }), r1 = this.toScreen({ x: this.doc.w, y: this.doc.h }); c.beginPath(); c.rect(r0.x, r0.y, r1.x - r0.x, r1.y - r0.y); c.rect(x, y, w, h); c.fill('evenodd'); c.setLineDash([]); c.strokeStyle = '#36C8FF'; }
        c.beginPath(); if (pv.kind === 'ellipse') c.ellipse(x + w / 2, y + h / 2, w / 2, h / 2, 0, 0, Math.PI * 2); else c.rect(x, y, w, h); c.stroke();
        if (pv.kind === 'crop') { c.setLineDash([]); c.fillStyle = '#36C8FF'; c.font = '11px sans-serif'; c.fillText(`${Math.round(Math.abs(pv.b.x - pv.a.x))} × ${Math.round(Math.abs(pv.b.y - pv.a.y))}`, x + 4, y + h + 14); }
      }
      c.restore();
    }
    // quick-select points
    for (const p of this.quick.points) { const s = this.toScreen(p); c.save(); c.fillStyle = p.fg ? '#32D583' : '#FF5C70'; c.strokeStyle = '#fff'; c.beginPath(); c.arc(s.x, s.y, 5, 0, Math.PI * 2); c.fill(); c.stroke(); c.restore(); }
    if (this.quick.box) { const b = this.quick.box, a = this.toScreen({ x: b.x0, y: b.y0 }), e = this.toScreen({ x: b.x1, y: b.y1 }); c.save(); c.strokeStyle = '#3c8cff'; c.strokeRect(a.x, a.y, e.x - a.x, e.y - a.y); c.restore(); }
    if (this.show.layerEdges) for (const id of this.targetIds) { const L = this.doc.byId(id); if (!L || !L.visible) continue; const cw = L.canvas.width, ch = L.canvas.height, q = [{ x: 0, y: 0 }, { x: cw, y: 0 }, { x: cw, y: ch }, { x: 0, y: ch }].map(p => this.toScreen(localToDoc(L, cw, ch, p))); c.save(); c.strokeStyle = '#36C8FF'; c.lineWidth = 1; c.setLineDash([]); c.beginPath(); q.forEach((p, i) => (i ? c.lineTo(p.x, p.y) : c.moveTo(p.x, p.y))); c.closePath(); c.stroke(); c.restore(); }
    // sampling tools
    this.samplers.forEach((q, i) => { const s2 = this.toScreen(q); c.save(); c.strokeStyle = '#fff'; c.fillStyle = '#0a0d13'; c.lineWidth = 1.5; c.beginPath(); c.arc(s2.x, s2.y, 6, 0, Math.PI * 2); c.fill(); c.stroke(); c.fillStyle = '#36C8FF'; c.font = 'bold 10px sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(String(i + 1), s2.x, s2.y + 0.5); c.restore(); });
    if (this.show.count) this.counts.forEach((q, i) => { const s2 = this.toScreen(q); c.save(); c.fillStyle = '#247BFF'; c.strokeStyle = '#fff'; c.lineWidth = 1.5; c.beginPath(); c.arc(s2.x, s2.y, 9, 0, Math.PI * 2); c.fill(); c.stroke(); c.fillStyle = '#fff'; c.font = 'bold 10px sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(String(i + 1), s2.x, s2.y + 0.5); c.restore(); });
    if (this.show.slices) this.doc.slices.forEach((s, i) => {
      const a = this.toScreen({ x: s.x, y: s.y }), b = this.toScreen({ x: s.x + s.w, y: s.y + s.h }), on = s.id === this.sliceSel;
      c.save(); c.lineWidth = on ? 2 : 1; c.strokeStyle = on ? '#36C8FF' : '#f5c542'; c.setLineDash(on ? [] : [4, 3]); c.strokeRect(a.x, a.y, b.x - a.x, b.y - a.y);
      c.setLineDash([]); c.fillStyle = on ? '#36C8FF' : '#f5c542'; c.fillRect(a.x, a.y, 18, 14); c.fillStyle = '#0a0d13'; c.font = 'bold 10px sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(String(i + 1), a.x + 9, a.y + 7.5); c.restore();
    });
    if (this.show.notes) this.doc.notes.forEach((n, i) => { const s2 = this.toScreen(n); c.save(); c.fillStyle = n.id === this.noteSel ? '#36C8FF' : '#f5c542'; c.strokeStyle = '#0a0d13'; c.lineWidth = 1.5; c.beginPath(); c.rect(s2.x - 8, s2.y - 8, 16, 16); c.fill(); c.stroke(); c.fillStyle = '#0a0d13'; c.font = 'bold 10px sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(String(i + 1), s2.x, s2.y + 0.5); c.restore(); });
    if (this.measure) { const a = this.toScreen(this.measure.a), b = this.toScreen(this.measure.b), mi = this.measureInfo(); c.save(); c.strokeStyle = '#fff'; c.lineWidth = 1.5; c.setLineDash([]); c.beginPath(); c.moveTo(a.x, a.y); c.lineTo(b.x, b.y); c.stroke(); c.strokeStyle = '#0a0d13'; c.lineWidth = 0.5; c.stroke(); c.fillStyle = '#36C8FF'; c.font = '11px sans-serif'; if (mi) c.fillText(`${mi.len.toFixed(1)} px  ${mi.angle.toFixed(1)}°`, b.x + 8, b.y - 8); c.restore(); }
    // stamp source marker and brush outline
    if (this.stampSrc) { const s = this.toScreen(this.stampSrc); c.save(); c.strokeStyle = '#fff'; c.beginPath(); c.moveTo(s.x - 8, s.y); c.lineTo(s.x + 8, s.y); c.moveTo(s.x, s.y - 8); c.lineTo(s.x, s.y + 8); c.stroke(); c.restore(); }
    if (this.cursor && (this.tool === 'stamp' || this.tool === 'heal') && this.stampSrc && this.cloneOverlay.show && !this.space && !this.stroke) this.drawCloneOverlay(c, z);
    if (this.cursor && (BRUSH_CURSOR.has(this.tool) || this.refineSess?.brush) && !this.space) {
      const s = this.toScreen(this.cursor), r = (this.opt.size / 2) * z, cs = getPrefs().cursor;
      c.save(); c.lineWidth = 1;
      if (cs !== 'cross') { c.strokeStyle = '#000'; c.beginPath(); c.arc(s.x, s.y, r + 0.5, 0, Math.PI * 2); c.stroke(); c.strokeStyle = '#fff'; c.beginPath(); c.arc(s.x, s.y, r - 0.5, 0, Math.PI * 2); c.stroke(); }
      if (cs !== 'outline') { const kx = Math.round(s.x) + 0.5, ky = Math.round(s.y) + 0.5; for (const [col, o, w] of [['#000', 1, 3], ['#fff', 0, 1]] as const) { c.strokeStyle = col; c.lineWidth = w; c.beginPath(); c.moveTo(kx - 7 - o, ky); c.lineTo(kx + 7 + o, ky); c.moveTo(kx, ky - 7 - o); c.lineTo(kx, ky + 7 + o); c.stroke(); } }
      c.restore();
    }
  }

  /** Clone Source overlay: the source as it would be painted at the cursor, clipped to the brush, at the overlay opacity. */
  private drawCloneOverlay(c: CanvasRenderingContext2D, z: number) {
    const L = this.doc.active, cur = this.cursor; if (!L || !cur) return;
    const map = resolveMapping(this.cloneSlots[this.cloneActive], this.opt.stampAligned, cur)?.map; if (!map) return;
    const r = this.opt.size / 2, sz = Math.max(2, Math.ceil(r * 2)), cw = L.canvas.width, ch = L.canvas.height, all = this.opt.cloneSample === 'all';
    const key = `${this.ver}|${all}|${this.doc.layers.length}`;
    if (this.overlaySrcKey !== key || !this.overlaySrc) { this.overlaySrc = all ? this.compositeData() : L.canvas.getContext('2d', { willReadFrequently: true })!.getImageData(0, 0, cw, ch); this.overlaySrcKey = key; }
    const src = this.overlaySrc, cv = makeCanvas(sz, sz), cx = cv.getContext('2d')!, out = cx.createImageData(sz, sz), q: [number, number, number, number] = [0, 0, 0, 0], under: [number, number, number, number] = [0, 0, 0, 0];
    const comp = this.cloneOverlay.blend !== 'normal' ? this.recompose().getContext('2d', { willReadFrequently: true })! : null;
    for (let v = 0; v < sz; v++) for (let u = 0; u < sz; u++) {
      const dx = cur.x - sz / 2 + u + 0.5, dy = cur.y - sz / 2 + v + 0.5; if (Math.hypot(dx - cur.x, dy - cur.y) > r) continue;
      const sp = mapPoint(map, dx, dy), at = all ? sp : docToLocal(L, cw, ch, sp); sampleBilinear(src, at.x, at.y, q);
      let px: [number, number, number, number] = [q[0], q[1], q[2], q[3]];
      if (comp) { const d = comp.getImageData(Math.max(0, Math.floor(dx)), Math.max(0, Math.floor(dy)), 1, 1).data; under[0] = d[0]; under[1] = d[1]; under[2] = d[2]; under[3] = d[3]; px = overlayBlend(this.cloneOverlay.blend, px, under); }
      const i = (v * sz + u) * 4; out.data[i] = px[0]; out.data[i + 1] = px[1]; out.data[i + 2] = px[2]; out.data[i + 3] = px[3];
    }
    cx.putImageData(out, 0, 0);
    const a = this.toScreen({ x: cur.x - sz / 2, y: cur.y - sz / 2 });
    c.save(); c.globalAlpha = Math.min(1, Math.max(0, this.cloneOverlay.opacity / 100)); c.imageSmoothingEnabled = z < 1; c.drawImage(cv, a.x, a.y, sz * z, sz * z); c.restore();
  }
  private overlaySrc: ImageData | null = null; private overlaySrcKey = '';

  /* --------------------------------------------------------- pointer I/O */
  private hitHandle(L: Layer, p: Pt): Handle | 'rot' | null {
    const cw = L.canvas.width, ch = L.canvas.height, tol = 9 / this.view.zoom;
    const rp = rotateHandlePoint(L, cw, ch, 28 / this.view.zoom);
    if (Math.hypot(p.x - rp.x, p.y - rp.y) < tol) return 'rot';
    for (const h of Object.keys(HANDLE_DIR) as Handle[]) { const q = handlePoint(L, cw, ch, h); if (Math.hypot(p.x - q.x, p.y - q.y) < tol) return h; }
    return null;
  }
  pickLayer(p: Pt): Layer | null {
    for (let i = this.doc.layers.length - 1; i >= 0; i--) {
      const L = this.doc.layers[i]; if (!L.visible) continue;
      if (!hitLayer(L, L.canvas.width, L.canvas.height, p)) continue;
      const l = docToLocal(L, L.canvas.width, L.canvas.height, p), x = Math.floor(l.x), y = Math.floor(l.y);
      const a = L.canvas.getContext('2d')!.getImageData(clamp(x, 0, L.canvas.width - 1), clamp(y, 0, L.canvas.height - 1), 1, 1).data[3];
      if (a > 8 && (!L.mask || !L.maskOn || L.mask.data[clamp(y, 0, L.mask.h - 1) * L.mask.w + clamp(x, 0, L.mask.w - 1)] > 8)) return L;
    }
    return null;
  }

  onWheel(e: WheelEvent) {
    e.preventDefault();
    const r = this.canvas!.getBoundingClientRect();
    if (e.ctrlKey || e.metaKey || !e.shiftKey) this.zoomAt(this.view.zoom * Math.exp(-e.deltaY * 0.0015), e.clientX - r.left, e.clientY - r.top);
    else { this.view = { ...this.view, ox: this.view.ox - e.deltaY }; this.render(); }
  }

  onDown(e: PointerEvent) {
    if (this.textEdit) this.endTextEdit(true);   // clicking the canvas ends typing, like other layered editors
    if (!this.canvas) return;
    this.canvas.setPointerCapture(e.pointerId);
    const t = this.tool, p = this.snapPoint(this.toDoc(e), t);
    if (e.button === 1 || this.space || t === 'hand') { this.drag = { kind: 'pan', sx: e.clientX, sy: e.clientY, ox: this.view.ox, oy: this.view.oy }; this.updateCursor(); return; }
    if (e.button === 2) { if (t === 'quick') { void this.quickClick(p, false); } return; }
    if (this.busy) return;
    if (this.refineSess?.brush && e.button === 0) { this.drag = { kind: 'refinebrush', pts: [] }; this.refineBrushPoint(p, e.altKey); return; }
    const L = this.doc.active;
    // Convention: with the mask selected as the edit target, Brush / Pencil paint it with the foreground colour and Eraser with the background colour.
    if (e.button === 0 && this.maskEditing(L) && (t === 'brush' || t === 'pencil' || t === 'eraser')) { this.beginMaskPaint(p, e, t === 'eraser' ? 'bg' : 'fg'); return; }
    if (this.pup && e.button === 0 && L && L.id === this.pup.layerId) { this.pupDown(p, e.altKey, L); return; }
    if (e.button === 0 && L?.so && SO_BLOCKED.has(t)) { this.message('This is a smart object: its pixels cannot be painted on. Use Edit Contents, or Layer > Smart Objects > Rasterize Layer.', 'info'); return; }
    if (this.qx && e.button === 0 && L && L.id === this.qx.layerId) {
      const hi = this.hitQuad(p, L);
      if (hi >= 0) { this.drag = { kind: 'qhandle', i: hi, start: docToLocal(L, L.canvas.width, L.canvas.height, p), q0: this.qx.q.map(q => ({ ...q })) }; return; }
    }
    switch (t) {
      case 'move': {
        if (L && !L.locked) {
          const h = this.hitHandle(L, p);
          if (h) { this.drag = { kind: 'handle', h, start: { cx: L.cx, cy: L.cy, sx: L.sx, sy: L.sy, rot: L.rot } }; return; }
        }
        let target = L && hitLayer(L, L.canvas.width, L.canvas.height, p) && !this.opt.autoSelect ? L : null;
        if (!target && this.opt.autoSelect) { target = this.pickLayer(p); if (target) { this.doc.activeId = target.id; this.emit(); } }
        if (!target && L && hitLayer(L, L.canvas.width, L.canvas.height, p)) target = L;
        if (target && !target.locked) {
          // every other selected layer (and anything linked to the one grabbed) travels with it
          const grp = this.selectedIds.has(target.id) ? this.targetIds : this.withLinked([target.id]);
          const others = grp.filter(id => id !== target!.id).map(id => this.doc.byId(id)).filter((o): o is NonNullable<typeof o> => Boolean(o) && !o!.locked && o!.kind !== 'group').map(o => ({ id: o.id, cx: o.cx, cy: o.cy }));
          this.drag = { kind: 'move', start: p, cx: target.cx, cy: target.cy, ...(others.length ? { others } : {}) };
        }
        else if (target?.locked) this.message('That layer is locked.', 'info');
        break;
      }
      case 'marquee': case 'ellipse': this.preview = { kind: t === 'ellipse' ? 'ellipse' : 'rect', a: p, b: p }; this.drag = { kind: t === 'ellipse' ? 'ellipse' : 'rect' }; break;
      case 'lasso': this.preview = { kind: 'lasso', pts: [p] }; this.drag = { kind: 'lasso' }; break;
      case 'polygon': {
        if (this.preview?.kind === 'polygon') {
          // Add a vertex to the polygon being drawn (a click on the first vertex closes it)
          const first = this.preview.pts[0], near = this.preview.pts.length > 2 && Math.hypot(first.x - p.x, first.y - p.y) * this.view.zoom < 8;
          const now = performance.now(), dbl = this.lastPolyClick && now - this.lastPolyClick.t < 400 && Math.hypot(this.lastPolyClick.p.x - p.x, this.lastPolyClick.p.y - p.y) * this.view.zoom < 6;
          this.lastPolyClick = { t: now, p };
          if (near || dbl) { this.closePolygonLasso(e); break; }
          this.preview = { ...this.preview, pts: [...this.preview.pts, p] };
          this.drag = { kind: 'polygon' };
        } else {
          // Start new polygon
          this.preview = { kind: 'polygon', pts: [p] }; this.lastPolyClick = { t: performance.now(), p };
          this.drag = { kind: 'polygon' };
        }
        break;
      }
      case 'pen': case 'penfree': case 'pencurve': case 'penadd': case 'pendel': case 'penconv': case 'pathsel': case 'direct':
        this.pen.down(t, p, this.penMods(e), this.view.zoom); this.drag = { kind: 'pen' }; break;
      case 'wand': this.wand(p, e); break;
      case 'quick': this.preview = { kind: 'box', a: p, b: p }; this.drag = { kind: 'box' }; break;
      case 'crop': this.preview = { kind: 'crop', a: p, b: p }; this.drag = { kind: 'crop' }; break;
      case 'gradient': this.preview = { kind: 'grad', a: p, b: p }; this.drag = { kind: 'gradient', a: p }; break;
      case 'bucket': this.bucketFill(p); break;
      case 'shape': this.preview = { kind: 'shape', a: p, b: p }; this.drag = { kind: 'shape' }; break;
      case 'eyedropper': this.eyedrop(p, e.altKey); break;
      case 'text': this.textDown(p); break;
      case 'frame': { const f = this.frameAt(p); if (f) void this.placeInFrame(f); else { this.preview = { kind: 'box', a: p, b: p }; this.drag = { kind: 'frame', ellipse: e.altKey }; } break; }
      case 'slice': if (this.slicesLocked) { this.message('Slices are locked. Use View > Lock Slices to unlock them.', 'info'); break; } this.preview = { kind: 'box', a: p, b: p }; this.drag = { kind: 'box' }; break;
      case 'sliceselect': {
        const s = sliceAt(this.doc.slices, p); this.sliceSel = s?.id ?? null;
        if (s) { if (e.detail === 2) this.renameSlice(s.id); else if (this.slicesLocked) this.message('Slices are locked. Use View > Lock Slices to unlock them.', 'info'); else this.drag = { kind: 'slicemove', start: p, orig: { x: s.x, y: s.y }, id: s.id }; }
        this.emit(); break;
      }
      case 'camove': {
        const L = this.doc.active, bb = this.doc.sel ? maskBounds(this.doc.sel, 8) : null;
        if (!this.doc.sel || !bb) { this.message('Make a selection first, then drag it with this tool.', 'info'); break; }
        if (!L || L.locked || !L.visible || L.kind === 'group' || L.kind === 'adjust') { this.message('Select a picture or paint layer first.', 'info'); break; }
        this.preview = { kind: 'box', a: { x: bb.x, y: bb.y }, b: { x: bb.x + bb.w, y: bb.y + bb.h } }; this.drag = { kind: 'camove', a: p, bb }; break;
      }
      case 'vtext': void this.textClick(p, true); break;
      case 'vtypemask': this.typeMaskClick(p, e, true); break;
      case 'typemask': this.typeMaskClick(p, e); break;
      case 'pcrop': {
        const i = this.pcHit(p);
        if (i >= 0) { this.drag = { kind: 'pcrop', i }; break; }
        if (this.pcPts.length < 4) { this.pcPts.push({ x: p.x, y: p.y }); this.drag = { kind: 'pcrop', i: this.pcPts.length - 1 }; this.emit(); }
        break;
      }
      case 'brush': case 'eraser': case 'stamp':
        if (this.qm && t !== 'stamp') { this.drag = { kind: 'qm', add: t === 'eraser' ? !e.altKey : this.qmAdd(e) }; this.carry = 0; this.last = p; this.qmDab(p, this.qm); break; }
        this.pointerPressure = this.pressureOf(e); this.smoothPt = p;
        this.penErase = t === 'brush' && getPrefs().penEraserEnd && !!this.lastPen?.eraserEnd;
        if (this.beginStroke(p, e)) this.drag = { kind: 'stroke' }; break;
      case 'maskbrush': this.beginMaskPaint(p, e); break;
      case 'zoom': this.preview = { kind: 'box', a: p, b: p }; this.drag = { kind: 'zoomrect', alt: e.altKey }; break;
      case 'rotate': {
        const r = this.canvas.getBoundingClientRect(), sz = this.size, now = performance.now();
        if (this.lastRotClick && now - this.lastRotClick < 350) { this.setViewRotation(0); this.lastRotClick = 0; break; }
        this.lastRotClick = now;
        this.drag = { kind: 'rotview', a0: Math.atan2(e.clientY - r.top - sz.h / 2, e.clientX - r.left - sz.w / 2), rot0: this.view.rot ?? 0 }; break;
      }
      case 'row': case 'col': {
        const w = this.doc.w, h = this.doc.h;
        const m = t === 'row' ? rectMask(w, h, 0, Math.floor(p.y), w, Math.floor(p.y) + 1, false) : rectMask(w, h, Math.floor(p.x), 0, Math.floor(p.x) + 1, h, false);
        this.applySelection(m, e, t === 'row' ? 'Single row' : 'Single column'); break;
      }
      case 'magnetic': {
        { const c = this.recompose(); this.tracer = new Tracer(c.getContext('2d', { willReadFrequently: true })!.getImageData(0, 0, c.width, c.height).data, c.width, c.height); }
        const a = this.tracer.snap([p.x, p.y], this.magSettings()) ?? [p.x, p.y];
        this.mag = { committed: [{ x: a[0], y: a[1] }], anchor: a, guide: [] }; this.preview = { kind: 'lasso', pts: [{ x: a[0], y: a[1] }] }; this.drag = { kind: 'lasso' }; break;
      }
      case 'ruler': case 'straighten': this.measure = { a: p, b: p }; this.drag = { kind: 'measure', purpose: t === 'ruler' ? 'ruler' : 'straighten' }; break;
      case 'sampler': {
        if (this.samplers.length >= 4) this.samplers.shift();
        this.samplers.push(p); this.emit(); break;
      }
      case 'count': this.counts.push(p); this.emit(); break;
      case 'note': {
        const id = `n${Date.now().toString(36)}${this.doc.notes.length}`; this.doc.notes.push({ id, x: p.x, y: p.y, text: '' }); this.noteSel = id; this.markDirty(); this.emit(); break;
      }
      case 'pencil': case 'dodge': case 'burn': case 'sponge': case 'smudge': case 'colorreplace': case 'histbrush': case 'bgeraser': case 'heal': case 'spot': case 'redeye': case 'magiceraser': case 'patch': case 'patternstamp': case 'liquify': case 'blur': case 'sharpen': case 'arthistory': case 'mixer': {
        if (this.qm && (t === 'pencil')) { this.drag = { kind: 'qm', add: this.qmAdd(e) }; this.carry = 0; this.last = p; this.qmDab(p, this.qm); break; }
        if (t === 'heal' && e.altKey) { this.stampSrc = p; this.emit(); break; }
        this.pointerPressure = this.pressureOf(e);
        if (this.px.down(t, p, { alt: e.altKey })) this.drag = { kind: 'pixel' };
        break;
      }
      case 'inpaint': {
        if (!this.inpaintMask || this.inpaintMask.w !== this.doc.w) this.inpaintMask = newMask(this.doc.w, this.doc.h);
        this.drag = { kind: 'inpaint', erase: e.altKey }; this.carry = 0; this.last = p; this.dabInpaint(p, e.altKey); break;
      }
      case 'selbrush': {
        const base = this.doc.sel ? cloneMask(this.doc.sel) : null;
        const rgba = this.opt.sampleAll ? this.compositeData().data : this.activeCanvasData();
        this.drag = { kind: 'selbrush', erase: e.altKey || this.opt.selMode === 'subtract', base, tmp: base ? cloneMask(base) : newMask(this.doc.w, this.doc.h), pts: [[p.x, p.y]], rgba, at: 0, cost: 0 };
        this.quickStep(true); break;
      }
    }
    this.render();
  }
  private carry = 0; private last: Pt = { x: 0, y: 0 };

  onMove(e: PointerEvent) {
    // A pen reports many more positions than the browser delivers as events; replaying the coalesced ones keeps fast strokes smooth.
    const k = this.drag?.kind;
    if ((k === 'stroke' || k === 'pixel' || k === 'mask') && typeof e.getCoalescedEvents === 'function') {
      const co = e.getCoalescedEvents();
      if (co.length > 1) { for (const c of co) this.moveOne(c); return; }
    }
    this.moveOne(e);
  }
  private moveOne(e: PointerEvent) {
    if (!this.canvas) return;
    const p = this.snapPoint(this.toDoc(e), this.tool); this.cursor = p;
    const d = this.drag;
    if (!d && this.preview?.kind === 'polygon') { this.preview = { ...this.preview, b: p }; this.render(); return; }   // rubber-band line to the pointer
    if (!d && isPenTool(this.tool)) { this.pen.hover(p); this.render(); return; }
    if (!d) { this.render(); return; }
    if (d.kind === 'pan') { const dv = this.unrotVec({ x: e.clientX - d.sx, y: e.clientY - d.sy }); this.view = { ...this.view, ox: d.ox + dv.x, oy: d.oy + dv.y }; this.render(); this.listeners.forEach(f => f()); return; }
    if (d.kind === 'refinebrush') { this.refineBrushPoint(p, e.altKey); return; }
    const L = this.doc.active;
    switch (d.kind) {
      case 'move': if (L) { L.cx = d.cx + (p.x - d.start.x); L.cy = d.cy + (p.y - d.start.y); if (e.shiftKey) { /* axis lock */ const dx = Math.abs(p.x - d.start.x), dy = Math.abs(p.y - d.start.y); if (dx > dy) L.cy = d.cy; else L.cx = d.cx; } for (const o of d.others ?? []) { const T = this.doc.byId(o.id); if (T) { T.cx = o.cx + (L.cx - d.cx); T.cy = o.cy + (L.cy - d.cy); } } this.doc.touch(); } break;
      case 'pin': if (L && this.pup) { const l = docToLocal(L, L.canvas.width, L.canvas.height, p), pn = this.pup.pins[d.i]; if (pn) { pn.dx = l.x; pn.dy = l.y; this.render(); } } break;
      case 'qhandle': if (L && this.qx) {
        const l = docToLocal(L, L.canvas.width, L.canvas.height, p), dx = l.x - d.start.x, dy = l.y - d.start.y, q0 = d.q0, q = q0.map(a => ({ ...a })), i = d.i;
        if (this.qx.kind === 'distort') q[i] = { x: q0[i].x + dx, y: q0[i].y + dy };
        else if (this.qx.kind === 'perspective') { const hn = [1, 0, 3, 2][i], vn = [3, 2, 1, 0][i]; q[i] = { x: q0[i].x + dx, y: q0[i].y + dy }; q[hn] = { x: q0[hn].x - dx, y: q[hn].y }; q[vn] = { x: q[vn].x, y: q0[vn].y - dy }; }
        else if (i === 0) { q[0].x += dx; q[1].x += dx; } else if (i === 2) { q[2].x += dx; q[3].x += dx; } else if (i === 1) { q[1].y += dy; q[2].y += dy; } else { q[0].y += dy; q[3].y += dy; }
        this.qx.q = q; this.render();
      } break;
      case 'handle': if (L) {
        const cw = L.canvas.width, ch = L.canvas.height;
        const n = d.h === 'rot' ? rotateTo(d.start, p, e.shiftKey) : resizeByHandle(d.start, cw, ch, d.h, p, d.h.length === 2 ? !e.shiftKey ? true : false : false, e.altKey);
        L.cx = n.cx; L.cy = n.cy; L.sx = n.sx; L.sy = n.sy; L.rot = n.rot; this.doc.touch();
      } break;
      case 'slicemove': { if (this.slicesLocked) break; const s = this.doc.slices.find(q => q.id === d.id); if (s) { const m = moveInside({ ...s, x: d.orig.x, y: d.orig.y }, p.x - d.start.x, p.y - d.start.y, this.doc.w, this.doc.h); s.x = m.x; s.y = m.y; this.markDirty(); } break; }
      case 'camove': { const bb = d.bb; this.preview = { kind: 'box', a: { x: bb.x + p.x - d.a.x, y: bb.y + p.y - d.a.y }, b: { x: bb.x + bb.w + p.x - d.a.x, y: bb.y + bb.h + p.y - d.a.y } }; break; }
      case 'frame': case 'rect': case 'ellipse': case 'box': case 'tbox': case 'crop': case 'shape': case 'gradient': {
        if (this.preview && 'a' in this.preview) {
          let b = p; const a = this.preview.a;
          if (e.shiftKey && d.kind !== 'box' && d.kind !== 'tbox' && d.kind !== 'gradient') { const s = Math.max(Math.abs(p.x - a.x), Math.abs(p.y - a.y)); b = { x: a.x + Math.sign(p.x - a.x || 1) * s, y: a.y + Math.sign(p.y - a.y || 1) * s }; }
          if (d.kind === 'gradient' && e.shiftKey) { const dx = p.x - a.x, dy = p.y - a.y; const ang = Math.round(Math.atan2(dy, dx) / (Math.PI / 12)) * (Math.PI / 12); const len = Math.hypot(dx, dy); b = { x: a.x + Math.cos(ang) * len, y: a.y + Math.sin(ang) * len }; }
          this.preview = { ...this.preview, b };
        }
        break;
      }
      case 'lasso': if (this.tool === 'magnetic' && this.preview?.kind === 'lasso' && this.mag && this.tracer) { this.magneticMove(p); break; }
        if (this.preview?.kind === 'lasso') { const l = this.preview.pts[this.preview.pts.length - 1]; if (Math.hypot(p.x - l.x, p.y - l.y) > 1.5 / this.view.zoom) this.preview.pts.push(p); } break;
      case 'polygon': if (this.preview?.kind === 'polygon') { this.preview = { ...this.preview, b: p }; } break;
      case 'pen': this.pen.move(p, this.penMods(e)); this.syncVectorMask(); break;
      case 'stroke': this.pointerPressure = this.pressureOf(e); this.continueStroke(p); break;
      case 'pixel': this.pointerPressure = this.pressureOf(e); this.px.move(p); break;
      case 'qm': if (this.qm) { this.carry = strokeSegment(this.last, p, this.opt.size / 2, this.opt.spacing, (x, y) => this.qmDab({ x, y }, this.qm!), this.carry); this.last = p; } break;
      case 'zoomrect': if (this.preview && 'a' in this.preview) this.preview = { ...this.preview, b: p }; break;
      case 'rotview': {
        const r = this.canvas.getBoundingClientRect(), sz = this.size, a = Math.atan2(e.clientY - r.top - sz.h / 2, e.clientX - r.left - sz.w / 2);
        let deg = d.rot0 + ((a - d.a0) * 180) / Math.PI; if (e.shiftKey) deg = Math.round(deg / 15) * 15;
        this.setViewRotation(deg); break;
      }
      case 'pcrop': if (this.pcPts[d.i]) this.pcPts[d.i] = { x: p.x, y: p.y }; break;
      case 'measure': if (this.measure) { let b = p; if (e.shiftKey) { const dx = p.x - this.measure.a.x, dy = p.y - this.measure.a.y, ang = Math.round(Math.atan2(dy, dx) / (Math.PI / 12)) * (Math.PI / 12), len = Math.hypot(dx, dy); b = { x: this.measure.a.x + Math.cos(ang) * len, y: this.measure.a.y + Math.sin(ang) * len }; } this.measure = { a: this.measure.a, b }; } break;
      case 'mask': this.pointerPressure = this.pressureOf(e); this.continueMaskPaint(p); break;
      case 'inpaint': this.carry = strokeSegment(this.last, p, this.opt.size / 2, 0.2, (x, y) => this.dabInpaint({ x, y }, d.erase), this.carry); this.last = p; break;
      case 'selbrush': { { const l = d.pts[d.pts.length - 1]; if (Math.hypot(p.x - l[0], p.y - l[1]) >= Math.max(1, this.opt.size / 8)) { d.pts.push([p.x, p.y]); this.quickStep(false); } } break; }
    }
    this.render();
  }

  async onUp(e: PointerEvent) {
    const d = this.drag; this.drag = null; this.updateCursor();
    if (!d || d.kind === 'pan') { this.render(); return; }
    if (d.kind === 'refinebrush') { this.refineBrushEnd(); return; }
    const p = this.toDoc(e), pv = this.preview;
    switch (d.kind) {
      case 'pen': this.pen.up(this.penMods(e)); this.syncVectorMask(); break;   // the Pen's own history step already captures the synced mask
      case 'pixel': this.px.up(p); break;
      case 'qm': this.emit(); break;
      case 'zoomrect': {
        this.preview = null;
        if (pv && 'a' in pv && Math.hypot(pv.b.x - pv.a.x, pv.b.y - pv.a.y) * this.view.zoom > 8) {
          const sz = this.size, rw = Math.abs(pv.b.x - pv.a.x), rh = Math.abs(pv.b.y - pv.a.y), z = clamp(Math.min(sz.w / rw, sz.h / rh) * 0.95, MIN_ZOOM, MAX_ZOOM), cx = (pv.a.x + pv.b.x) / 2, cy = (pv.a.y + pv.b.y) / 2;
          this.view = { zoom: z, ox: sz.w / 2 - cx * z, oy: sz.h / 2 - cy * z, rot: this.view.rot ?? 0 }; this.render(); this.listeners.forEach(f => f());
        } else {
          const r = this.canvas!.getBoundingClientRect(), now = performance.now();
          if (this.lastZoomClick && now - this.lastZoomClick < 350) { this.zoomAt(1, e.clientX - r.left, e.clientY - r.top); this.lastZoomClick = 0; }
          else { this.lastZoomClick = now; this.zoomAt(this.view.zoom * (d.alt || e.altKey ? 1 / 1.6 : 1.6), e.clientX - r.left, e.clientY - r.top); }
        }
        break;
      }
      case 'rotview': break;
      case 'measure': if (d.purpose === 'straighten' && this.measure) {
        const m = this.measure; this.measure = null;
        const dx = m.b.x - m.a.x, dy = m.b.y - m.a.y;
        if (Math.hypot(dx, dy) * this.view.zoom > 10) {
          let a = Math.atan2(dy, dx);
          if (Math.abs(dy) > Math.abs(dx)) a -= Math.sign(a || 1) * (Math.PI / 2);   // a mostly vertical line is made vertical
          this.rotateAllLayers(-a, 'Straighten');
        }
      } break;
      case 'tbox': { this.preview = null; this.render(); void this.textCreate(pv && 'a' in pv ? pv.a : p, pv && 'a' in pv ? pv.b : p); break; }
      case 'move': case 'handle': this.doc.commit(d.kind === 'move' ? 'Move' : 'Transform'); this.markDirty(); break;
      case 'rect': case 'ellipse': if (pv && 'a' in pv) {
        this.preview = null;
        if (Math.hypot(pv.b.x - pv.a.x, pv.b.y - pv.a.y) < 2) { if (this.opt.selMode === 'replace') this.selectNone(); }
        else this.applySelection(rectMask(this.doc.w, this.doc.h, pv.a.x, pv.a.y, pv.b.x, pv.b.y, d.kind === 'ellipse'), e);
      } break;
      case 'lasso': if (pv?.kind === 'lasso') { this.preview = null; if (pv.pts.length > 2) this.applySelection(polygonMask(this.doc.w, this.doc.h, pv.pts), e); } break;
      case 'frame': if (pv && 'a' in pv) {
        this.preview = null; const w = Math.abs(pv.b.x - pv.a.x), h = Math.abs(pv.b.y - pv.a.y);
        if (w > 8 && h > 8) {
          const ell = d.ellipse;
          this.doc.addShape({ type: ell ? 'ellipse' : 'rect', fill: '#8A8F98', stroke: '#5B6068', strokeWidth: 2, radius: 0, frame: true } as never, w, h, (pv.a.x + pv.b.x) / 2, (pv.a.y + pv.b.y) / 2, 'Frame');
          this.doc.commit('Frame'); this.markDirty(); this.message('Frame made. Click inside it to choose a picture.', 'info'); this.emit();
        }
      } break;
      case 'slicemove': this.emit(); break;
      case 'camove': { this.preview = null; this.contentAwareMove(d.a, p, e.altKey); break; }
      case 'box': if (this.tool === 'slice' && pv && 'a' in pv) {
        this.preview = null; const r = sliceFromDrag(pv.a, pv.b, this.doc.w, this.doc.h);
        if (r) { const id = `s${Date.now().toString(36)}${this.doc.slices.length}`; this.doc.slices.push({ id, name: defaultSliceName(this.doc.slices.length), ...r }); this.sliceSel = id; this.markDirty(); }
        this.emit();
      } else if (pv && 'a' in pv) {
        this.preview = null;
        if (Math.hypot(pv.b.x - pv.a.x, pv.b.y - pv.a.y) * this.view.zoom < 8) void this.quickClick(p, !e.altKey);
        else { this.quick.box = { x0: Math.min(pv.a.x, pv.b.x), y0: Math.min(pv.a.y, pv.b.y), x1: Math.max(pv.a.x, pv.b.x), y1: Math.max(pv.a.y, pv.b.y) }; void this.quickRun(); }
      } break;
      case 'crop': break;   // kept as a preview until applied
      case 'gradient': if (pv && pv.kind === 'grad') {
        this.preview = null;
        if (Math.hypot(pv.b.x - pv.a.x, pv.b.y - pv.a.y) > 2) this.applyGradient(pv.a, pv.b);
      } break;
      case 'shape': if (pv && 'a' in pv) {
        this.preview = null;
        const w = Math.abs(pv.b.x - pv.a.x), h = Math.abs(pv.b.y - pv.a.y);
        if ((w > 3 && h > 3) || (this.opt.shape === 'line' && Math.hypot(w, h) > 4)) {
          const o = this.opt, line = o.shape === 'line', sw = line ? Math.max(1, o.shapeStroke || 4) : o.shapeStroke;
          this.doc.addShape({ type: o.shape, fill: o.shapeFilled ? o.fg : 'transparent', stroke: line || o.shapeStroke > 0 ? (o.shapeFilled && !line ? o.bg : o.fg) : o.bg, strokeWidth: sw, radius: o.shape === 'rounded' ? o.shapeRadius : 0, sides: o.shapeSides, dash: o.shapeDash, flip: line && (pv.b.x - pv.a.x) * (pv.b.y - pv.a.y) < 0 }, w + sw, h + sw, (pv.a.x + pv.b.x) / 2, (pv.a.y + pv.b.y) / 2);
          this.doc.commit('Shape'); this.markDirty(); this.emit();
        }
      } break;
      case 'stroke': this.endStroke(); break;
      case 'mask': this.endMaskPaint(); break;
      case 'inpaint': this.maskTouched.add('inpaint'); this.emit(); break;
      case 'selbrush': this.quickStep(true); this.doc.setSelection(maskIsEmpty(d.tmp) ? null : d.tmp); this.doc.commit('Quick selection'); this.emit(); break;
      case 'polygon': if (pv?.kind === 'polygon' && pv.pts.length > 2) {
        // Check for double-click (detail === 2) to close
        if (e.detail === 2) {
          this.preview = null; this.drag = null;
          this.applySelection(polygonMask(this.doc.w, this.doc.h, pv.pts), e);
        }
      } break;
    }
    this.emit();
  }

  /* ---------------------------------------------------------- selection */
  applySelection(m: Mask, e?: { shiftKey?: boolean; altKey?: boolean }, label = 'Selection') {
    let op = this.opt.selMode;
    if (e?.shiftKey && e?.altKey) op = 'intersect'; else if (e?.shiftKey) op = 'add'; else if (e?.altKey) op = 'subtract';
    const r = combineMask(this.doc.sel, m, op);
    this.doc.setSelection(maskIsEmpty(r) ? null : r); this.doc.commit(label); this.emit();
  }
  selectAll() { this.doc.setSelection(newMask(this.doc.w, this.doc.h, 255)); this.doc.commit('Select all'); this.emit(); }
  /** The selection that was active before the last Deselect (for Select ▸ Reselect). */
  lastSel: Mask | null = null;
  private lastPolyClick: { t: number; p: Pt } | null = null;   // PointerEvent has no click count, so double-click is detected by time and place
  selectNone() { if (!this.doc.sel) return; this.lastSel = this.doc.sel; this.doc.setSelection(null); this.doc.commit('Deselect'); this.emit(); }
  invertSelection() { const s = this.doc.sel; this.doc.setSelection(s ? invertMask(s) : newMask(this.doc.w, this.doc.h, 255)); this.doc.commit('Invert selection'); this.emit(); }
  growSelection(px: number) { if (!this.doc.sel) return; this.doc.setSelection(morphMask(this.doc.sel, px)); this.doc.commit(px > 0 ? 'Expand selection' : 'Contract selection'); this.emit(); }
  smoothSelection(px: number) { if (!this.doc.sel) return; this.doc.setSelection(smoothMask(this.doc.sel, px)); this.doc.commit('Smooth selection'); this.emit(); }
  borderSelection(px: number) { if (!this.doc.sel) return; this.doc.setSelection(borderMask(this.doc.sel, px)); this.doc.commit('Border selection'); this.emit(); }
  private composedPixels() { const c = this.recompose(); return c.getContext('2d')!.getImageData(0, 0, c.width, c.height); }
  /** Select ▸ Grow: spreads the selection over touching pixels of similar colour. */
  growSelectionByColor(tol: number) { if (!this.doc.sel) return; const d = this.composedPixels(); this.doc.setSelection(growByColor(d.data, d.width, d.height, this.doc.sel, tol)); this.doc.commit('Grow selection'); this.emit(); }
  /** Select ▸ Similar: selects every pixel in the picture with a colour like the selected ones. */
  similarSelection(tol: number) { if (!this.doc.sel) return; const d = this.composedPixels(); this.doc.setSelection(similarByColor(d.data, d.width, d.height, this.doc.sel, tol)); this.doc.commit('Select similar'); this.emit(); }
  /* alpha channels: saved selections */
  saveSelection(name?: string) {
    if (!this.doc.sel) { this.message('Make a selection first.', 'info'); return; }
    const n = name?.trim() || `Alpha ${this.doc.alpha.length + 1}`; this.doc.alpha.push({ id: 'a' + Date.now().toString(36) + this.doc.alpha.length, name: n, mask: cloneMask(this.doc.sel) }); this.markDirty(); this.emit();
  }
  loadSelection(id: string, op: CombineOp = 'replace') {
    const a = this.doc.alpha.find(q => q.id === id); if (!a) return;
    if (a.mask.w !== this.doc.w || a.mask.h !== this.doc.h) { this.message('This channel was saved at a different picture size and cannot be loaded.', 'error'); return; }
    this.doc.setSelection(combineMask(this.doc.sel, a.mask, op)); this.doc.commit('Load selection'); this.emit();
  }
  renameAlpha(id: string, name: string) { const a = this.doc.alpha.find(q => q.id === id); if (a) { a.name = name; this.markDirty(); this.emit(); } }
  deleteAlpha(id: string) { this.doc.alpha = this.doc.alpha.filter(q => q.id !== id); this.markDirty(); this.emit(); }
  /** Colour channel to selection (0 R, 1 G, 2 B, 3 luminosity). */
  channelToSelection(ch: 0 | 1 | 2 | 3) { const d = this.composedPixels(); this.doc.setSelection(channelMask(d.data, d.width, d.height, ch)); this.doc.commit('Channel to selection'); this.emit(); }
  /** Which channel the canvas shows: RGB, or one colour channel in grey. View only. */
  channelView: 'rgb' | 'r' | 'g' | 'b' = 'rgb';
  setChannelView(v: 'rgb' | 'r' | 'g' | 'b') { this.channelView = v; this.render(); this.listeners.forEach(f => f()); }
  featherSelection(px: number) { if (!this.doc.sel) return; this.doc.setSelection(blurMask(this.doc.sel, px)); this.doc.commit('Feather selection'); this.emit(); }
  /** Channels: load the active layer's mask as a selection, placed where the layer sits on the canvas. */
  layerMaskToSelection() {
    const L = this.doc.active; if (!L?.mask) { this.message('This layer has no mask.', 'info'); return; }
    if (this.docSpace(L)) { this.fitDocMask(L); const m = cloneMask(L.mask!); this.doc.setSelection(maskIsEmpty(m) ? null : m); this.doc.commit('Mask to selection'); this.emit(); return; }
    const cw = L.canvas.width, ch = L.canvas.height, c = makeCanvas(this.doc.w, this.doc.h), x = c.getContext('2d')!;
    { const F = this.maskFrame(L); x.setTransform(new DOMMatrix().translate(F.cx, F.cy).rotate((F.rot * 180) / Math.PI).scale(F.sx, F.sy).translate(-cw / 2, -ch / 2)); }
    x.drawImage(maskToCanvas(L.mask), 0, 0);
    const d = x.getImageData(0, 0, c.width, c.height), m = alphaToMask(d.data, c.width, c.height);
    this.doc.setSelection(maskIsEmpty(m) ? null : m); this.doc.commit('Mask to selection'); this.emit();
  }
  selectLayerPixels() {
    const L = this.doc.active; if (!L) return;
    const c = this.doc.renderLayer(L, true), d = c.getContext('2d')!.getImageData(0, 0, c.width, c.height);
    const m = alphaToMask(d.data, c.width, c.height); this.doc.setSelection(maskIsEmpty(m) ? null : m); this.doc.commit('Select layer pixels'); this.emit();
  }

  /** Close the polygon lasso and create a selection from its vertices. */
  closePolygonLasso(e?: { shiftKey?: boolean; altKey?: boolean }) {
    if (this.preview?.kind === 'polygon' && this.preview.pts.length > 2) {
      const pv = this.preview;
      this.preview = null; this.drag = null;
      this.applySelection(polygonMask(this.doc.w, this.doc.h, pv.pts), e);
    }
  }

  /** Cancel the polygon lasso without creating a selection. */
  cancelPolygonLasso() {
    if (this.preview?.kind === 'polygon') {
      this.preview = null; this.drag = null;
      this.emit();
    }
  }

  /** Pixels of the active layer in document space (for "Sample all layers" off). */
  private activeCanvasData(): Uint8ClampedArray {
    const L = this.doc.active;
    if (L && L.canvas.width === this.doc.w && L.canvas.height === this.doc.h) return L.canvas.getContext('2d', { willReadFrequently: true })!.getImageData(0, 0, L.canvas.width, L.canvas.height).data;
    return this.compositeData().data;
  }
  /** Quick Selection (the upstream project's graph cut): re-grows the selection from the stroke so far; live previews are throttled by their own cost. */
  private quickStep(force: boolean) {
    const d = this.drag; if (d?.kind !== 'selbrush') return;
    const now = performance.now(); if (!force && now - d.at < d.cost * 2 + 60) return;
    const r = quickSelect(d.rgba, this.doc.w, this.doc.h, d.pts, this.opt.size);
    const m = newMask(this.doc.w, this.doc.h);
    if (r) for (let y = 0; y < r.h; y++) m.data.set(r.mask.subarray(y * r.w, (y + 1) * r.w), (y + r.y0) * m.w + r.x0);
    d.tmp = d.base ? combineMask(d.base, m, d.erase ? 'subtract' : 'add') : d.erase ? newMask(this.doc.w, this.doc.h) : m;
    this.doc.sel = d.tmp; this.selOverlay = null; d.at = performance.now(); d.cost = d.at - now;
  }
  private dabSel(p: Pt) { const d = this.drag; if (d?.kind !== 'selbrush') return; dabMask(d.tmp, p.x, p.y, this.opt.size / 2, this.opt.hardness, 1, d.erase); this.doc.sel = d.tmp; this.selOverlay = null; }

  private wand(p: Pt, e: PointerEvent) {
    const src = this.opt.sampleAll || !this.doc.active ? this.recompose() : this.doc.renderLayer(this.doc.active, true);
    const d = src.getContext('2d')!.getImageData(0, 0, src.width, src.height);
    const m = wandMask(d.data, d.width, d.height, p.x, p.y, this.opt.tolerance, this.opt.contiguous);
    this.applySelection(maskIsEmpty(m) ? newMask(this.doc.w, this.doc.h) : m, e, 'Magic wand');
  }

  /** Create a color range mask from sample colors. */
  createColorRangeMask(
    imgData: ImageData,
    samples: { x: number; y: number }[],
    fuzziness: number,
    localized: boolean,
    invert: boolean
  ): Mask {
    const { data, width, height } = imgData;
    const mask = newMask(width, height);
    
    // Collect sample color ranges
    const ranges: { r: [number, number]; g: [number, number]; b: [number, number] }[] = [];
    for (const s of samples) {
      const x = Math.floor(s.x);
      const y = Math.floor(s.y);
      if (x < 0 || x >= width || y < 0 || y >= height) continue;
      const i = (y * width + x) * 4;
      const r = data[i], g = data[i + 1], b = data[i + 2];
      const f = fuzziness;
      ranges.push({
        r: [Math.max(0, r - f), Math.min(255, r + f)],
        g: [Math.max(0, g - f), Math.min(255, g + f)],
        b: [Math.max(0, b - f), Math.min(255, b + f)],
      });
    }
    
    if (localized && ranges.length > 1) {
      // Localized: each sample creates its own mask region
      for (let i = 0; i < data.length; i += 4) {
        const r = data[i], g = data[i + 1], b = data[i + 2];
        let match = false;
        for (const range of ranges) {
          if (r >= range.r[0] && r <= range.r[1] &&
              g >= range.g[0] && g <= range.g[1] &&
              b >= range.b[0] && b <= range.b[1]) {
            match = true; break;
          }
        }
        mask.data[i / 4] = (match ? 255 : 0) ^ (invert ? 255 : 0);
      }
    } else {
      // Global: combine all ranges
      let globalR = [255, 0], globalG = [255, 0], globalB = [255, 0];
      for (const range of ranges) {
        globalR[0] = Math.min(globalR[0], range.r[0]);
        globalR[1] = Math.max(globalR[1], range.r[1]);
        globalG[0] = Math.min(globalG[0], range.g[0]);
        globalG[1] = Math.max(globalG[1], range.g[1]);
        globalB[0] = Math.min(globalB[0], range.b[0]);
        globalB[1] = Math.max(globalB[1], range.b[1]);
      }
      for (let i = 0; i < data.length; i += 4) {
        const r = data[i], g = data[i + 1], b = data[i + 2];
        const match = r >= globalR[0] && r <= globalR[1] &&
                      g >= globalG[0] && g <= globalG[1] &&
                      b >= globalB[0] && b <= globalB[1];
        mask.data[i / 4] = (match ? 255 : 0) ^ (invert ? 255 : 0);
      }
    }
    return mask;
  }

  /** Convert a mask to a preview canvas at target size. */
  maskToPreviewCanvas(mask: Mask, targetW: number, targetH: number): HTMLCanvasElement {
    const c = makeCanvas(targetW, targetH);
    const ctx = c.getContext('2d')!;
    const scaleX = targetW / mask.w;
    const scaleY = targetH / mask.h;
    ctx.scale(scaleX, scaleY);
    const maskCanvas = makeCanvas(mask.w, mask.h);
    const mctx = maskCanvas.getContext('2d')!;
    const imgData = mctx.createImageData(mask.w, mask.h);
    for (let i = 0; i < mask.data.length; i++) {
      imgData.data[i * 4] = 255;
      imgData.data[i * 4 + 1] = 255;
      imgData.data[i * 4 + 2] = 255;
      imgData.data[i * 4 + 3] = mask.data[i];
    }
    mctx.putImageData(imgData, 0, 0);
    ctx.drawImage(maskCanvas, 0, 0);
    return c;
  }

  /* -------------------------------------------------------- quick select */
  async quickClick(p: Pt, fg: boolean) { this.quick.points.push({ x: p.x, y: p.y, fg }); await this.quickRun(); }
  clearQuick() { this.quick = { points: [], preview: null }; this.emit(); }
  commitQuick(op?: CombineOp) {
    if (!this.quick.preview) return;
    const keep = this.opt.selMode; if (op) this.opt.selMode = op;
    this.applySelection(this.quick.preview, undefined, 'Object selection'); this.opt.selMode = keep;
    this.quick = { points: [], preview: null }; this.emit();
  }
  private async quickRun() {
    if (this.busy) return;
    try {
      this.busy = 'Preparing the selection model…'; this.emit();
      await ensureVision('sam-vit-b', st => { this.busy = st; this.emit(); });
      this.sam = await getSam(s => { this.busy = s; this.emit(); });
      const img = this.recompose(), key = this.contentKey();
      const data = img.getContext('2d')!.getImageData(0, 0, img.width, img.height);
      if (key !== this.embedKey) {
        this.busy = 'Looking at the picture (first click takes a while)…'; this.emit();
        await new Promise(r => setTimeout(r, 30));
        await this.sam.embed(data, key); this.embedKey = key;
      }
      this.busy = 'Selecting…'; this.emit();
      await new Promise(r => setTimeout(r, 10));
      const r = await this.sam.segment(data, { points: this.quick.points, box: this.quick.box });
      this.quick.preview = r.mask;
    } catch (err) { this.message(err instanceof Error ? err.message : String(err), 'error'); }
    finally { this.busy = null; this.emit(); }
  }

  /* ---------------------------------------------------- remove background */
  async removeBackground(modelId: string) {
    const L = this.doc.active; if (!L) { this.message('Add or select a picture layer first.', 'error'); return; }
    if (this.busy) return;
    try {
      this.busy = 'Loading the background-removal model…'; this.emit();
      await ensureVision(modelId, st => { this.busy = st; this.emit(); });
      const eng = await getRemover(modelId, s => { this.busy = s; this.emit(); });
      this.busy = 'Removing the background…'; this.emit(); await new Promise(r => setTimeout(r, 30));
      const d = L.canvas.getContext('2d')!.getImageData(0, 0, L.canvas.width, L.canvas.height);
      const matte = await eng.matte(d);
      this.rawMatte.set(L.id, matte);
      L.mask = matte; L.maskOn = true; if (L.kind === 'image') L.kind = 'cutout';
      this.doc.bump(L, 'mask'); this.doc.commit('Remove background'); this.markDirty();
    } catch (err) { this.message(err instanceof Error ? err.message : String(err), 'error'); }
    finally { this.busy = null; this.emit(); }
  }
  /** Select Subject: runs a local background-removal model on the whole picture and turns the cut-out into the selection. */
  async selectSubject(modelId?: string) {
    if (this.busy) return;
    try {
      this.busy = 'Loading the subject model…'; this.emit();
      modelId = modelId && modelId !== 'sam-vit-b' ? modelId : await pickRemover();
      await ensureVision(modelId, st => { this.busy = st; this.emit(); });
      const eng = await getRemover(modelId, s => { this.busy = s; this.emit(); });
      this.busy = 'Finding the subject…'; this.emit(); await new Promise(r => setTimeout(r, 30));
      const img = this.recompose(), d = img.getContext('2d')!.getImageData(0, 0, img.width, img.height);
      const matte = await eng.matte(d);
      const sel = { w: matte.w, h: matte.h, data: Uint8ClampedArray.from(matte.data, v => (v > 127 ? 255 : 0)) };
      if (maskIsEmpty(sel)) { this.message('No clear subject was found in this picture.', 'info'); return; }
      this.applySelection(sel, undefined, 'Select subject');
    } catch (err) { this.message(err instanceof Error ? err.message : String(err), 'error'); }
    finally { this.busy = null; this.emit(); }
  }
  /**
   * Mask All Objects: finds every distinct object in the active layer with the Segment Anything model (downloaded on first use) and
   * puts each one on its own layer with its own mask, inside a new group. The original layer is hidden, not changed.
   * `model` lets a caller supply a stand-in model (used by the tests); normally the real local model is loaded.
   */
  async maskAllObjects(opts: { model?: Pick<SamLike, 'embed' | 'segment'>; grid?: number } = {}) {
    if (this.busy) return 0;
    const L = this.doc.active;
    if (!L || !['image', 'paint', 'text', 'shape'].includes(L.kind)) { this.message('Select a picture, paint, text or shape layer first.', 'info'); return 0; }
    if (L.locked) { this.message('That layer is locked.', 'info'); return 0; }
    let n = 0;
    try {
      this.busy = 'Preparing the object model…'; this.emit();
      let model = opts.model;
      if (!model) { await ensureVision('sam-vit-b', st => { this.busy = st; this.emit(); }); model = await getSam(s => { this.busy = s; this.emit(); }); }
      const c = L.canvas, data = c.getContext('2d', { willReadFrequently: true })!.getImageData(0, 0, c.width, c.height);
      this.busy = 'Looking at the layer…'; this.emit(); await new Promise(r => setTimeout(r, 30));
      await model.embed(data, `all:${L.id}:${L.pixRev}`);
      const found = await findObjects(model, data, { grid: opts.grid ?? 6, onProgress: (d, t) => { this.busy = `Finding objects… ${d}/${t}`; this.emit(); } });
      if (!found.length) { this.message('No separate objects were found in this layer.', 'info'); return 0; }
      const grp = this.doc.addGroup(`Objects of ${L.name}`), baseIndex = this.doc.layers.indexOf(L);
      void baseIndex;
      found.forEach((f, i) => {
        const D = this.doc.duplicate(L.id); if (!D) return;
        D.name = `Object ${i + 1}`; D.parent = grp.id; D.mask = f.mask; D.maskOn = true; D.visible = true; D.maskRev = 0; this.doc.bump(D, 'mask'); n++;
      });
      L.visible = false; this.doc.activeId = grp.id; this.doc.touch();
      this.doc.commit(`Mask all objects (${n})`); this.markDirty();
      this.message(`${n} object${n === 1 ? '' : 's'} found. Each has its own layer and mask in the new group; the original layer is hidden.`, 'info');
    } catch (err) { this.message(err instanceof Error ? err.message : String(err), 'error'); }
    finally { this.busy = null; this.emit(); }
    return n;
  }
  /** Re-derives the layer's mask from the raw matte with the chosen edge settings. */
  refineEdge(o: { threshold: number; shrink: number; feather: number; smooth: number }, commit = false) {
    const L = this.doc.active, raw = L && this.rawMatte.get(L.id); if (!L || !raw) return false;
    const t = clamp(o.threshold, 0, 250);
    let m = t ? levelsMask(raw, t, Math.min(255, t + 100)) : raw;
    m = refineEdge(m, { shrink: o.shrink, feather: o.feather, smooth: o.smooth });
    L.mask = m; this.doc.bump(L, 'mask'); if (commit) { this.doc.commit('Refine edge'); this.markDirty(); } this.emit(); return true;
  }
  /** Bakes the mask into the pixels (cut-out) and removes colour fringes. */
  /** Re-expresses an unlinked mask in the layer's current frame (so it keeps the look it has now) and links it again. */
  private alignMaskToLayer(L: Layer) {
    const F = L.maskXf; if (!F || this.docSpace(L)) return;
    if (L.mask) {
      const c = makeCanvas(this.doc.w, this.doc.h), x = c.getContext('2d')!;
      x.setTransform(new DOMMatrix().translate(F.cx, F.cy).rotate((F.rot * 180) / Math.PI).scale(F.sx, F.sy).translate(-F.cw / 2, -F.ch / 2)); x.drawImage(maskToCanvas(L.mask), 0, 0);
      const d = x.getImageData(0, 0, c.width, c.height); delete L.maskXf;
      L.mask = this.docMaskToLayerMask(L, alphaToMask(d.data, c.width, c.height), false);
    }
    if (L.vmask?.path) { const doc = pathLayerToDoc(L.vmask.path, F); delete L.maskXf; L.vmask = { ...L.vmask, path: pathDocToLayer(doc, this.layerXf(L)) }; }
    delete L.maskXf; this.doc.bump(L, 'mask');
  }
  bakeMask(fringe = true) {
    const L = this.doc.active; if (!L || !L.mask) return;
    this.alignMaskToLayer(L);
    const c = L.canvas, x = c.getContext('2d')!, d = x.getImageData(0, 0, c.width, c.height);
    for (let i = 0; i < L.mask.data.length; i++) d.data[i * 4 + 3] = Math.round((d.data[i * 4 + 3] * L.mask.data[i]) / 255);
    if (fringe) defringe(d.data, d.width, d.height, 2);
    x.putImageData(d, 0, 0); L.mask = null; this.rawMatte.delete(L.id); this.doc.bump(L); this.doc.commit('Apply mask'); this.markDirty(); this.emit();
  }

  /* ------------------------------------------------------------- masks */
  /** Adjustment layers and groups have no pixels of their own, so their masks live at document size in document coordinates. */
  docSpace(L: Layer) { return L.kind === 'adjust' || L.kind === 'group'; }
  maskDims(L: Layer) { return this.docSpace(L) ? { w: this.doc.w, h: this.doc.h } : { w: L.canvas.width, h: L.canvas.height }; }
  /** Older documents stored a 1x1 mask on adjustment layers; stretch any wrong-sized document-space mask to the document. */
  fitDocMask(L: Layer) {
    const m = L.mask; if (!m || !this.docSpace(L) || (m.w === this.doc.w && m.h === this.doc.h)) return;
    const n = newMask(this.doc.w, this.doc.h);
    for (let y = 0; y < n.h; y++) { const sy = Math.min(m.h - 1, Math.floor((y * m.h) / n.h)); for (let x = 0; x < n.w; x++) n.data[y * n.w + x] = m.data[sy * m.w + Math.min(m.w - 1, Math.floor((x * m.w) / n.w))]; }
    L.mask = n; this.doc.bump(L, 'mask');
  }
  private maskTarget(): Layer | null {
    const L = this.doc.active; if (!L) return null;
    if (L.locked) { this.message('That layer is locked.', 'info'); return null; }
    this.fitDocMask(L);
    return L;
  }
  addMask(kind: 'reveal' | 'hide' | 'selection') {
    const L = this.doc.active; if (!L) return;
    const { w, h } = this.maskDims(L);
    if (kind === 'selection') {
      if (!this.doc.sel) { this.message('Make a selection first.', 'info'); return; }
      L.mask = this.docMaskToLayerMask(L, this.doc.sel, true);
    } else L.mask = newMask(w, h, kind === 'reveal' ? 255 : 0);
    L.maskOn = true; this.doc.bump(L, 'mask'); this.doc.commit('Add layer mask'); this.markDirty(); this.emit();
  }
  /** Combines the current selection into the active layer's mask (create one first if there is none). */
  maskWithSelection(op: 'add' | 'subtract' | 'intersect') {
    const L = this.doc.active; if (!L) return;
    if (!this.doc.sel) { this.message('Make a selection first.', 'info'); return; }
    this.fitDocMask(L); if (!L.mask) { const d = this.maskDims(L); L.mask = newMask(d.w, d.h, op === 'add' ? 0 : 255); }
    L.mask = combineMask(L.mask, this.docMaskToLayerMask(L, this.doc.sel, true), op); L.maskOn = true;
    this.doc.bump(L, 'mask'); this.doc.commit(op === 'add' ? 'Add selection to mask' : op === 'subtract' ? 'Subtract selection from mask' : 'Intersect selection with mask'); this.markDirty(); this.emit();
  }
  /** A mask that shows exactly where the layer has pixels (alpha), so later painting starts from the layer's shape. */
  maskFromTransparency() {
    const L = this.doc.active; if (!L || L.kind === 'group' || L.kind === 'adjust') return;
    const c = L.canvas, d = c.getContext('2d')!.getImageData(0, 0, c.width, c.height).data, m = newMask(c.width, c.height, 0);
    for (let i = 0; i < m.data.length; i++) m.data[i] = d[i * 4 + 3];
    L.mask = m; L.maskOn = true; this.doc.bump(L, 'mask'); this.doc.commit('Mask from transparency'); this.markDirty(); this.emit();
  }

  /* ------------------------------------------------- stored mask properties, vector masks, luminosity masks */
  /** Density / Feather of the active layer's mask. Stored on the layer and applied when drawn; the painted mask itself is not changed. */
  setMaskProps(patch: Partial<MaskProps>, commitLabel?: string) {
    const L = this.doc.active; if (!L) return; const cur = L.maskProps ?? DEFAULT_MASK_PROPS, next = { ...cur, ...patch };
    L.maskProps = isDefaultMaskProps(next) ? undefined : next; this.doc.bump(L, 'mask');
    if (commitLabel) { this.doc.commit(commitLabel); this.markDirty(); }
    this.emit();
  }
  /** The transform the layer's mask lives in: the layer's own while linked, the frozen one while unlinked. */
  private maskFrame(L: Layer) { return L.maskXf ?? L; }
  get canUnlinkMask() { const L = this.doc.active; return Boolean(L && (L.mask || L.vmask) && !this.docSpace(L)); }
  /** Link / unlink the layer mask (and vector mask) from the layer, like the chain icon in other editors. */
  setMaskLinked(linked: boolean) {
    const L = this.doc.active; if (!L || !(L.mask || L.vmask)) return;
    if (this.docSpace(L)) { this.message('Adjustment layers and groups already work in document space, so their masks stay in place; there is nothing to unlink.', 'info'); return; }
    if (linked === !L.maskXf) return;
    if (linked) delete L.maskXf; else L.maskXf = this.layerXf(L);
    this.doc.bump(L, 'mask'); this.doc.commit(linked ? 'Link mask' : 'Unlink mask'); this.markDirty(); this.emit();
  }
  private layerXf(L: Layer): LayerXf { if (L.maskXf) return L.maskXf; return this.docSpace(L) ? { cx: this.doc.w / 2, cy: this.doc.h / 2, sx: 1, sy: 1, rot: 0, cw: this.doc.w, ch: this.doc.h } : { cx: L.cx, cy: L.cy, sx: L.sx, sy: L.sy, rot: L.rot, cw: L.canvas.width, ch: L.canvas.height }; }
  /** Vector mask: 'reveal' (whole layer, edit the shape later), 'hide' (hides everything), or 'path' (the active Pen path). */
  addVectorMask(kind: 'reveal' | 'hide' | 'path') {
    const L = this.doc.active; if (!L) { this.message('Select a layer or group first.', 'info'); return; }
    const xf = this.layerXf(L);
    if (kind === 'path') {
      const p = this.activePath; if (!p || !p.subs.some(sub => sub.closed && sub.pts.length > 2)) { this.message('Draw a closed path with the Pen first, then choose Current Path.', 'info'); return; }
      L.vmask = { path: pathDocToLayer({ ...p, subs: p.subs.filter(sub => sub.closed && sub.pts.length > 2) }, xf), on: true };
    } else L.vmask = { path: kind === 'reveal' ? rectPath(xf.cw, xf.ch) : null, on: true };
    this.doc.bump(L, 'mask'); this.doc.commit(kind === 'path' ? 'Vector mask from path' : kind === 'reveal' ? 'Add vector mask (reveal)' : 'Add vector mask (hide)'); this.markDirty(); this.emit();
  }
  toggleVectorMask() { const L = this.doc.active; if (!L?.vmask) return; this.change(() => { L.vmask!.on = !L.vmask!.on; this.doc.bump(L, 'mask'); }, 'Vector mask on/off'); }
  deleteVectorMask() { const L = this.doc.active; if (!L?.vmask) return; L.vmask = undefined; this.doc.bump(L, 'mask'); this.doc.commit('Delete vector mask'); this.markDirty(); this.emit(); }
  /** Puts the vector mask's shape back as the Work Path (in document coordinates) so it can be reshaped with the Pen tools, then Current Path replaces it. */
  vectorMaskToWorkPath() { this.editVectorMask(false); }
  /** The layer whose vector mask follows the Pen: every edit of the active path is written back to the mask (on-canvas editing). */
  vmaskEditId: string | null = null;
  get vmaskEditing() { const L = this.vmaskEditId ? this.doc.byId(this.vmaskEditId) : null; return Boolean(L?.vmask); }
  /** Puts the vector mask's shape on the canvas as the active path. With `live` the Pen / Direct Selection tools then edit the mask directly. */
  editVectorMask(live = true) {
    const L = this.doc.active; if (!L?.vmask?.path) { this.message('This layer has no vector mask shape to edit.', 'info'); return; }
    const p = pathLayerToDoc(L.vmask.path, this.layerXf(L)); p.id = pathId(); p.name = 'Work Path';
    this.doc.paths.paths = this.doc.paths.paths.filter(x => x.name !== 'Work Path'); this.doc.paths.paths.push(p); this.doc.paths.activeId = p.id; this.pen.reset();
    this.vmaskEditId = live ? L.id : null; if (live) this.setTool('direct');
    this.doc.commit(live ? 'Edit vector mask on canvas' : 'Vector mask to work path'); this.emit();
  }
  stopVectorMaskEdit() { if (this.vmaskEditId) { this.vmaskEditId = null; this.emit(); } }
  private syncVectorMask() {
    const L = this.vmaskEditId ? this.doc.byId(this.vmaskEditId) : null, p = this.activePath;
    if (!L?.vmask || !p) return;
    L.vmask = { ...L.vmask, path: pathDocToLayer({ ...p, subs: p.subs.filter(s => s.pts.length > 1) }, this.layerXf(L)) }; this.doc.bump(L, 'mask');
  }
  /** Converts the vector mask into pixels: it is multiplied into the layer's raster mask (created if needed) and the vector mask is removed. */
  rasterizeVectorMask() {
    const L = this.doc.active; if (!L?.vmask) return; this.fitDocMask(L);
    const { w, h } = this.maskDims(L), vc = vectorMaskCanvas(L.vmask, w, h, w, h), d = vc.getContext('2d')!.getImageData(0, 0, w, h).data;
    const m = L.mask ? cloneMask(L.mask) : newMask(w, h, 255);
    if (L.vmask.on) for (let i = 0; i < m.data.length; i++) m.data[i] = Math.round((m.data[i] * d[i * 4 + 3]) / 255);
    L.mask = m; L.maskOn = true; L.vmask = undefined; this.doc.bump(L, 'mask'); this.doc.commit('Rasterize vector mask'); this.markDirty(); this.emit();
  }
  /** What the luminosity mask is measured on: this layer's own pixels, or the picture made by the layers below it. Returns a mask in the layer's mask space. */
  private luminosityFor(L: Layer, source: 'layer' | 'picture', p: LumParams): Mask | null {
    if (source === 'layer' && !this.docSpace(L) && L.kind !== 'fill') {
      const c = L.canvas, d = c.getContext('2d')!.getImageData(0, 0, c.width, c.height); return luminosityMask(d.data, c.width, c.height, p);
    }
    const i = this.doc.layers.indexOf(L), ids = this.doc.layers.slice(0, Math.max(0, i)).map(l => l.id);
    const t = makeCanvas(this.doc.w, this.doc.h), x = t.getContext('2d')!; this.doc.compose(x, { only: ids });
    const m = luminosityMask(x.getImageData(0, 0, t.width, t.height).data, t.width, t.height, p); return this.docMaskToLayerMask(L, m, true);
  }
  /** Luminosity mask: lights, midtones or darks become the layer's mask. A transparent area of the layer stays hidden. */
  maskFromLuminosity(p: LumParams, source: 'layer' | 'picture') {
    const L = this.doc.active; if (!L || L.kind === 'group' && source === 'layer') return;
    if (L.locked) { this.message('That layer is locked.', 'info'); return; }
    const m = this.luminosityFor(L, source, p); if (!m) return;
    if (maskIsEmpty(m)) { this.message('Nothing falls in that range. Move the threshold or soften the edge.', 'info'); return; }
    L.mask = m; L.maskOn = true; this.doc.bump(L, 'mask'); this.doc.commit(`Luminosity mask (${p.zone})`); this.markDirty(); this.emit();
  }
  /** The same ranges as a selection of the finished picture (so it can be saved, refined or turned into a mask of any layer). */
  selectLuminosity(p: LumParams) {
    const t = makeCanvas(this.doc.w, this.doc.h), x = t.getContext('2d')!; this.doc.compose(x);
    const m = luminosityMask(x.getImageData(0, 0, t.width, t.height).data, t.width, t.height, p);
    if (maskIsEmpty(m)) { this.message('Nothing falls in that range.', 'info'); return; }
    this.doc.setSelection(m); this.doc.commit(`Select ${p.zone}`); this.emit();
  }

  /* ------------------------------------------------- fill layers and colour lookup */
  addFillLayer(type: FillSpec['type']) {
    const spec = defaultFill(type, this.opt.fg);
    if (spec.type === 'gradient') spec.stops = [{ t: 0, color: this.opt.fg }, { t: 1, color: this.opt.bg }];
    if (spec.type === 'pattern') { spec.id = this.opt.pattern; const cp = this.customPatterns.get(this.opt.pattern); if (cp) spec.tile = patternToTile(cp); }
    this.change(() => { this.doc.addFill(spec); }, spec.type === 'solid' ? 'Solid colour fill layer' : spec.type === 'gradient' ? 'Gradient fill layer' : 'Pattern fill layer');
  }
  /** Edits the active fill layer; pass a label to make it one undo step (sliders: edit live, then commit on release). */
  editFill(fn: (f: FillSpec) => void, label?: string) {
    const L = this.doc.active; if (!L || L.kind !== 'fill' || !L.fill) return;
    const f = cloneFill(L.fill); fn(f); this.doc.setFill(L, f); L.name = L.name.startsWith('Colour fill') || /^(Solid colour|Gradient fill|Pattern fill)$/.test(L.name) ? fillLabel(f) : L.name;
    if (label) { this.doc.commit(label); this.markDirty(); } this.emit();
  }
  /** Switches the active fill layer between solid, gradient and pattern (starting from the foreground/background colours and the current pattern). */
  setFillType(type: FillSpec['type']) {
    const L = this.doc.active; if (!L || L.kind !== 'fill') return;
    const spec = defaultFill(type, this.opt.fg);
    if (spec.type === 'gradient') spec.stops = [{ t: 0, color: this.opt.fg }, { t: 1, color: this.opt.bg }];
    if (spec.type === 'pattern') { spec.id = this.opt.pattern; const cp = this.customPatterns.get(this.opt.pattern); if (cp) spec.tile = patternToTile(cp); }
    this.doc.setFill(L, spec); if (/^(Colour fill|Solid colour|Gradient fill|Pattern fill)$/.test(L.name)) L.name = fillLabel(spec);
    this.doc.commit(`Fill: ${type}`); this.markDirty(); this.emit();
  }
  /** Loads a .cube file into a Color Lookup adjustment layer (or makes one). */
  addColorLookup(name: string, cube: Cube) {
    const id = registerLut(cube); this.change(() => { this.doc.addAdjust({ lookup: { id, name, strength: 100 } }, `Color Lookup: ${name}`); }, `Color Lookup: ${name}`);
  }
  replaceColorLookup(name: string, cube: Cube) {
    const L = this.doc.active; if (!L || L.kind !== 'adjust' || !L.adjust) return; const id = registerLut(cube);
    this.change(() => { L.adjust!.lookup = { id, name, strength: L.adjust!.lookup?.strength ?? 100 }; this.doc.bump(L); }, `Color Lookup: ${name}`);
  }
  removeMask(apply: boolean) {
    const L = this.doc.active; if (!L || !L.mask) return;
    if (apply && this.docSpace(L)) { this.message('An adjustment layer or group has no pixels to apply a mask to; the mask is kept. Use Delete to remove it.', 'info'); return; }
    if (apply) this.bakeMask(false); else { L.mask = null; this.rawMatte.delete(L.id); this.doc.bump(L, 'mask'); this.doc.commit('Delete mask'); this.emit(); }
  }
  /* ------------------------------------------- Select and Mask (the upstream project refine-edge pipeline) */
  private refineSess: { target: 'selection' | 'mask'; base: Mask; layerId: string | null; guide: RgbImage | null; brush: 'add' | 'restore' | null; strokes: EdgeStroke[]; live: EdgeStroke | null; params: RefineParams } | null = null;
  get refineActive() { return this.refineSess !== null; }
  refineTargets(): ('selection' | 'mask')[] { const t: ('selection' | 'mask')[] = []; if (this.doc.sel) t.push('selection'); if (this.doc.active?.mask) t.push('mask'); return t; }
  private rgbGuide(c: HTMLCanvasElement | ImageData): RgbImage {
    const w = c.width, h = c.height, d = c instanceof ImageData ? c.data : c.getContext('2d', { willReadFrequently: true })!.getImageData(0, 0, w, h).data, px = new Float32Array(w * h * 3);
    for (let i = 0; i < w * h; i++) { const a = d[i * 4 + 3] / 255; for (let k = 0; k < 3; k++) px[i * 3 + k] = (d[i * 4 + k] / 255) * a + (1 - a) * 0.5; }
    return { w, h, px };
  }
  /** Starts a Select and Mask session on the selection or the active layer's mask; false when there is nothing to refine. */
  beginRefine(target: 'selection' | 'mask'): boolean {
    if (this.refineSess) this.cancelRefine();
    const L = this.doc.active;
    if (target === 'selection') { if (!this.doc.sel) { this.message('Make a selection first.', 'info'); return false; } this.refineSess = { target, base: cloneMask(this.doc.sel), layerId: L?.id ?? null, guide: null, brush: null, strokes: [], live: null, params: DEFAULT_REFINE }; }
    else { if (!L?.mask) { this.message('The active layer has no mask.', 'info'); return false; } this.refineSess = { target, base: cloneMask(L.mask), layerId: L.id, guide: null, brush: null, strokes: [], live: null, params: DEFAULT_REFINE }; }
    return true;
  }
  /** Live preview with the given settings, always starting from the mask as it was when the session began. */
  previewRefine(p: RefineParams) {
    const s = this.refineSess; if (!s) return; s.params = p;
    const { w, h } = s.base, L = this.doc.layers.find(l => l.id === s.layerId) ?? null, all = s.live ? [...s.strokes, s.live] : s.strokes;
    if ((p.radius > 0 || all.length) && !s.guide) s.guide = s.target === 'selection' ? this.rgbGuide(this.compositeData()) : L ? this.rgbGuide(L.canvas) : null;
    const f = new Float32Array(w * h); for (let i = 0; i < f.length; i++) f[i] = s.base.data[i] / 255;
    const r = refineMask(s.guide, f, w, h, p, edgeBrush(all, w, h)), out = newMask(w, h); for (let i = 0; i < r.length; i++) out.data[i] = Math.round(Math.min(1, Math.max(0, r[i])) * 255);
    if (s.target === 'selection') { this.doc.sel = maskIsEmpty(out) ? null : out; this.emit(); }
    else if (L) { L.mask = out; this.doc.bump(L, 'mask'); this.emit(); }
  }
  /** Refine Edge Brush on/off for the open Select and Mask session ('add' lets the picture decide, 'restore' brings back the original edge). */
  get refineBrush() { return this.refineSess?.brush ?? null; }
  setRefineBrush(m: 'add' | 'restore' | null) { if (this.refineSess) { this.refineSess.brush = m; this.emit(); } }
  get refineStrokeCount() { return this.refineSess?.strokes.length ?? 0; }
  clearRefineStrokes() { const s = this.refineSess; if (s) { s.strokes = []; s.live = null; this.previewRefine(s.params); } }
  private refineBrushPoint(p: Pt, alt: boolean) {
    const s = this.refineSess, d = this.drag; if (!s || d?.kind !== 'refinebrush') return;
    const L = this.doc.layers.find(l => l.id === s.layerId), q = s.target === 'mask' && L ? docToLocal(this.maskFrame(L), s.base.w, s.base.h, p) : p;
    d.pts.push([q.x, q.y]); const mode = s.brush === 'add' ? !alt : alt;
    s.live = { points: d.pts.slice(), size: this.opt.size, add: mode }; this.previewRefine(s.params);
  }
  private refineBrushEnd() { const s = this.refineSess; if (!s) return; if (s.live) s.strokes.push(s.live); s.live = null; this.previewRefine(s.params); this.emit(); }
  /** Ends the session keeping the preview; optionally removes colour fringes from the layer's pixels. Returns false if the result is empty. */
  commitRefine(o: { decontaminate: boolean; amount: number; radius: number }): boolean {
    const s = this.refineSess; if (!s) return false; this.refineSess = null;
    const L = this.doc.layers.find(l => l.id === s.layerId) ?? null; let note = '';
    if (o.decontaminate && L && L.kind !== 'text' && L.kind !== 'shape') {
      const a = s.target === 'mask' && L.mask ? L.mask : this.doc.sel ? this.selectionToLayerMask(L) : null;
      if (a) {
        const c = L.canvas, x = c.getContext('2d', { willReadFrequently: true })!, d = x.getImageData(0, 0, c.width, c.height), al = new Float32Array(a.data.length);
        for (let i = 0; i < al.length; i++) al[i] = a.data[i] / 255;
        const n = decontaminate(d.data, al, c.width, c.height, o.radius, o.amount); x.putImageData(d, 0, 0); this.doc.bump(L); note = `; cleaned colours on ${n} edge pixels`;
      }
    }
    this.doc.commit(s.target === 'selection' ? 'Select and Mask' : 'Refine layer mask'); this.markDirty(); this.emit();
    if (note) this.message('Edge refined' + note + '.', 'ok');
    return true;
  }
  cancelRefine() {
    const s = this.refineSess; if (!s) return; this.refineSess = null;
    if (s.target === 'selection') this.doc.sel = cloneMask(s.base); else { const L = this.doc.layers.find(l => l.id === s.layerId); if (L) { L.mask = cloneMask(s.base); this.doc.bump(L, 'mask'); } }
    this.emit();
  }
  private maskBase: { id: string; appliedRev: number; mask: Mask } | null = null;
  /** Non-destructive-while-dragging mask refinement (grow/shrink, feather, density) from the mask as it was before you started moving the sliders. */
  refineLayerMask(o: { grow: number; feather: number; density: number }, commit = false) {
    const L = this.doc.active; if (!L?.mask) return false;
    if (!this.maskBase || this.maskBase.id !== L.id || this.maskBase.appliedRev !== L.maskRev) this.maskBase = { id: L.id, appliedRev: -1, mask: cloneMask(L.mask) };
    let m = this.maskBase.mask;
    if (o.grow) m = morphMask(m, Math.round(o.grow));
    if (o.feather) m = blurMask(m, o.feather);
    m = maskDensity(m, o.density);
    L.mask = m; this.doc.bump(L, 'mask'); this.maskBase.appliedRev = L.maskRev;
    if (commit) { this.doc.commit('Refine mask'); this.markDirty(); this.maskBase = null; }
    this.emit(); return true;
  }
  invertLayerMask() { const L = this.doc.active; if (!L?.mask) return; L.mask = invertMask(L.mask); this.doc.bump(L, 'mask'); this.doc.commit('Invert mask'); this.emit(); }
  /** True while the active layer's mask is the thing being edited (its thumbnail is selected in Layers, or the Masks panel says so). */
  maskEdit = false;
  maskEditing(L: Layer | null | undefined) { return Boolean(this.maskEdit && L && (this.maskEditFilter ? L.fmask : L.mask)); }
  setMaskEdit(on: boolean, filter = false) { if (this.maskEdit !== on || this.maskEditFilter !== (on && filter)) { this.maskEdit = on; this.maskEditFilter = on && filter; this.emit(); } }
  /** Fills the active layer's mask (inside the selection if there is one) with black (hide), white (reveal), or the foreground / background colour. */
  fillMask(what: 'black' | 'white' | 'fg' | 'bg') {
    const L = this.maskTarget(); if (!L) return;
    if (!L.mask) { const d = this.maskDims(L); L.mask = newMask(d.w, d.h, 255); }
    const v = what === 'black' ? 0 : what === 'white' ? 255 : maskValueOfColor(what === 'fg' ? this.opt.fg : this.opt.bg);
    const sel = this.doc.sel ? this.docMaskToLayerMask(L, this.doc.sel, true) : null, m = L.mask;
    for (let i = 0; i < m.data.length; i++) { const a = sel ? sel.data[i] / 255 : 1; if (a > 0) m.data[i] = Math.round(m.data[i] + (v - m.data[i]) * a); }
    L.maskOn = true; this.doc.bump(L, 'mask'); this.doc.commit(`Fill mask (${what})`); this.markDirty(); this.emit();
  }
  /** Gradient tool while the mask is selected: a foreground-to-background gradient in grey values (black hides, white reveals), limited to the selection. */
  private gradientToMask(a: Pt, b: Pt) {
    const L = this.maskTarget(); if (!L) return; if (!L.mask) { const d = this.maskDims(L); L.mask = newMask(d.w, d.h, 255); }
    const doc = this.doc, rgba = rasterizeGradient(doc.w, doc.h, { kind: this.opt.gradKind, a, b, stops: styleStops(this.opt.gradStyle as GradientStyle, this.opt.fg, this.opt.bg), reverse: this.opt.gradReverse });
    const g = newMask(doc.w, doc.h);
    for (let i = 0, j = 0; i < rgba.length; i += 4, j++) g.data[j] = Math.round((0.2126 * rgba[i] + 0.7152 * rgba[i + 1] + 0.0722 * rgba[i + 2]) * (rgba[i + 3] / 255) + 255 * (1 - rgba[i + 3] / 255));
    const gl = this.docMaskToLayerMask(L, g, true), sel = doc.sel ? this.docMaskToLayerMask(L, doc.sel, true) : null, m = L.mask;
    for (let i = 0; i < m.data.length; i++) { const t = sel ? sel.data[i] / 255 : 1; if (t > 0) m.data[i] = Math.round(m.data[i] + (gl.data[i] - m.data[i]) * t); }
    L.maskOn = true; this.doc.bump(L, 'mask'); this.doc.commit('Gradient on mask'); this.markDirty(); this.emit();
  }
  /** Value painted on the mask by the current stroke: from the foreground / background colour (black hides, white reveals, grey partial). */
  private maskTargetValue = 0;
  private beginMaskPaint(p: Pt, e: PointerEvent, source: 'fg' | 'bg' | 'tool' = 'tool') {
    const L = this.maskTarget(); if (!L) return;
    if (this.maskEditFilter && L.fmask) { /* painting the smart-filter mask */ } else {
    this.maskEditFilter = false;
    if (!L.mask) { const d = this.maskDims(L); L.mask = newMask(d.w, d.h, 255); L.maskOn = true; }
    if (!L.maskOn) { L.maskOn = true; this.doc.bump(L, 'mask'); } }
    if (source !== 'tool' || this.opt.maskColour) {
      const v = maskValueOfColor(source === 'bg' ? this.opt.bg : this.opt.fg);
      this.maskTargetValue = e.altKey && source === 'tool' ? 255 - v : v; this.maskPaintMode = 'colour';
    } else { this.maskErase = e.altKey ? !this.opt.maskReveal : this.opt.maskReveal; this.maskPaintMode = 'hide-reveal'; }
    this.pointerPressure = this.pressureOf(e); this.drag = { kind: 'mask' }; this.carry = 0; this.last = p; this.maskDab(p);
  }
  private maskPaintMode: 'colour' | 'hide-reveal' = 'colour';
  private maskErase = false;
  private maskDab(p: Pt) {
    const L = this.doc.active, M = this.maskEditFilter ? L?.fmask : L?.mask; if (!L || !M) return;
    const ds = this.docSpace(L), F = this.maskFrame(L), l = ds ? p : docToLocal(F, L.canvas.width, L.canvas.height, p), k = ds ? 1 : (Math.abs(F.sx) || 1);
    const pm = this.pressureMul();
    if (this.maskPaintMode === 'colour') dabMaskTo(M, l.x, l.y, this.opt.size * pm.size / 2 / k, this.opt.hardness, this.opt.opacity * pm.opacity, this.maskTargetValue);
    else dabMask(M, l.x, l.y, this.opt.size * pm.size / 2 / k, this.opt.hardness, this.opt.opacity * pm.opacity, !this.maskErase);
    this.doc.bump(L, this.maskEditFilter ? 'fmask' : 'mask');
  }
  private continueMaskPaint(p: Pt) { this.carry = strokeSegment(this.last, p, this.opt.size / 2, 0.2, (x, y) => this.maskDab({ x, y }), this.carry); this.last = p; }
  private endMaskPaint() { this.doc.commit('Paint mask'); this.markDirty(); }
  selectionToLayerMask(L: Layer): Mask { return this.docMaskToLayerMask(L, this.doc.sel!); }
  /** A document-size mask placed into the layer's own pixel space (identity for adjustment layers and groups). */
  /** A document-sized mask in layer (or, with `forMask`, mask) coordinates. `forMask` matters only while the mask is unlinked. */
  docMaskToLayerMask(L: Layer, sel: Mask, forMask = false): Mask {
    if (this.docSpace(L)) return cloneMask(sel);
    const F = forMask ? this.maskFrame(L) : L;
    const cw = L.canvas.width, ch = L.canvas.height, c = makeCanvas(cw, ch), x = c.getContext('2d')!;
    const m = new DOMMatrix().translate(F.cx, F.cy).rotate((F.rot * 180) / Math.PI).scale(F.sx, F.sy).translate(-cw / 2, -ch / 2).inverse();
    x.setTransform(m); x.imageSmoothingEnabled = true; x.drawImage(maskToCanvas(sel), 0, 0);
    const d = x.getImageData(0, 0, cw, ch); return alphaToMask(d.data, cw, ch);
  }
  private selectionLocalCanvas(L: Layer): HTMLCanvasElement | null {
    if (!this.doc.sel) return null;
    const m = this.selectionToLayerMask(L), c = maskToCanvas(m); return c;
  }

  private lastRotClick = 0; private lastZoomClick = 0;
  /** Half-width and half-height of a layer's bounding box in document pixels (scaled and turned as drawn). */
  private layerHalfExtent(L: Layer): { ex: number; ey: number } {
    const f = this.layerXf(L), c = Math.cos(f.rot), sn = Math.sin(f.rot), hw = (f.cw * f.sx) / 2, hh = (f.ch * f.sy) / 2;
    return { ex: Math.abs(c) * hw + Math.abs(sn) * hh, ey: Math.abs(sn) * hw + Math.abs(c) * hh };
  }
  /** The layer list with real content sizes filled in, so alignment, distribution and Fit Layers measure edges instead of centres. */
  boundsMetas(): TreeMeta[] {
    return this.doc.layers.map(L => { if (L.kind === 'group') return L; const { ex, ey } = this.layerHalfExtent(L); return { ...L, cw: ex * 2, ch: ey * 2 } as TreeMeta; });
  }
  /** Snaps geometry-defining tools (marquees, crop, shapes, text box) to guides, and to the grid if it is shown. Painting is never snapped. */
  private snapPoint(p: Pt, t: ToolId): Pt {
    if (!this.snapOn || !['marquee', 'ellipse', 'crop', 'shape', 'text', 'straighten'].includes(t)) return p;
    const tol = 8 / Math.max(0.1, this.view.zoom); let x = p.x, y = p.y;
    for (const g of this.guideList) { if (g.axis === 'v' && Math.abs(p.x - g.pos) < tol) x = g.pos; if (g.axis === 'h' && Math.abs(p.y - g.pos) < tol) y = g.pos; }
    if (this.snapBounds) { for (const e of [0, this.doc.w]) if (x === p.x && Math.abs(p.x - e) < tol) x = e; for (const e of [0, this.doc.h]) if (y === p.y && Math.abs(p.y - e) < tol) y = e; }
    if (this.snapSlices) {
      for (const sl of this.doc.slices) {
        for (const e of [sl.x, sl.x + sl.w]) if (x === p.x && Math.abs(p.x - e) < tol) x = e;
        for (const e of [sl.y, sl.y + sl.h]) if (y === p.y && Math.abs(p.y - e) < tol) y = e;
      }
    }
    if (this.snapLayers) {
      const act = new Set(this.targetIds);
      for (const L of this.doc.layers) {
        if (!L.visible || L.kind === 'group' || act.has(L.id)) continue;
        const { ex, ey } = this.layerHalfExtent(L), f = this.layerXf(L);
        if (!(ex > 0 && ey > 0)) continue;
        for (const e of [f.cx - ex, f.cx + ex]) if (x === p.x && Math.abs(p.x - e) < tol) x = e;
        for (const e of [f.cy - ey, f.cy + ey]) if (y === p.y && Math.abs(p.y - e) < tol) y = e;
      }
    }
    if (this.snapGrid) { const gsp = getPrefs().gridSpacing || 10, gx = Math.round(p.x / gsp) * gsp, gy = Math.round(p.y / gsp) * gsp; if (x === p.x && Math.abs(p.x - gx) < tol) x = gx; if (y === p.y && Math.abs(p.y - gy) < tol) y = gy; }
    return x === p.x && y === p.y ? p : { x, y };
  }
  /** Magnetic lasso: the border follows the pointer's path along the strongest nearby edges (the upstream project tracer); a fastening point is set every so often. */
  private magneticMove(p: Pt) {
    const m = this.mag!, t = this.tracer!, s = this.magSettings(), q: P2 = [p.x, p.y];
    if (Math.hypot(q[0] - m.anchor[0], q[1] - m.anchor[1]) < 1 / this.view.zoom) return;
    m.guide.push(q);
    if (pathLength([m.anchor, ...m.guide]) > Math.max(60, 120 / this.view.zoom)) {   // fasten: freeze the border so far
      const target = t.snap(q, s) ?? q, seg = t.trace(m.anchor, target, m.guide, s);
      for (const [x, y] of seg.slice(1)) m.committed.push({ x, y });
      m.anchor = target; m.guide = [];
    }
    const live = t.trace(m.anchor, q, m.guide, s);
    this.preview = { kind: 'lasso', pts: [...m.committed, ...live.slice(1).map(([x, y]) => ({ x, y }))] };
  }
  /** Last pen/touch/mouse sample (for the Pen Test Pad and the "pen detected" hint). */
  lastPen: PenSample | null = null;
  private penErase = false;
  private pressureOf(e: PointerEvent): number {
    const k = getPrefs(), s = readPen(e, { gamma: k.penGamma, floor: k.penFloor });
    this.lastPen = s; this.pointerTilt = { x: s.tiltX, y: s.tiltY }; return s.value;
  }
  /** Size / opacity multipliers for the mask and retouch tools (the Brush and Eraser use the engine's own dynamics). */
  pressureMul(): { size: number; opacity: number } { const p = this.pointerPressure; return { size: this.opt.pressure ? withMin(p, 0.05) : 1, opacity: this.opt.pressureOpacity ? withMin(p, 0.05) : 1 }; }

  /* ------------------------------------------------------------ quick mask */
  get quickMaskOn() { return this.qm !== null; }
  /** Q: enter / leave Quick Mask. Leaving turns the painted mask back into the selection. */
  toggleQuickMask() {
    if (!this.qm) {
      this.qm = this.doc.sel ? cloneMask(this.doc.sel) : newMask(this.doc.w, this.doc.h, 255);
      this.qmVer++; if (!['brush', 'pencil', 'eraser'].includes(this.tool)) this.setTool('brush');
      this.message('Quick Mask: paint dark to remove from the selection, light to add. Press Q again to finish.', 'info');
    } else {
      const m = this.qm; this.qm = null; this.qmCanvas = null;
      const full = m.data.every(v => v === 255);
      this.doc.setSelection(maskIsEmpty(m) || full ? null : m); this.doc.commit('Quick mask'); this.markDirty();
    }
    this.emit();
  }
  private qmAdd(e: { altKey: boolean }): boolean {
    const [r, g, b] = rgb(this.opt.fg), light = 0.299 * r + 0.587 * g + 0.114 * b >= 128; return e.altKey ? !light : light;
  }
  private qmDab(p: Pt, m: Mask, add = (this.drag?.kind === 'qm' ? this.drag.add : true)) { dabMask(m, p.x, p.y, this.opt.size / 2, this.opt.hardness, this.opt.opacity, !add); this.qmVer++; }
  private drawQuickMask(c: CanvasRenderingContext2D) {
    const m = this.qm; if (!m) return;
    if (!this.qmCanvas || this.qmCanvas.v !== this.qmVer || this.qmCanvas.c.width !== m.w) {
      const cv = this.qmCanvas?.c && this.qmCanvas.c.width === m.w && this.qmCanvas.c.height === m.h ? this.qmCanvas.c : makeCanvas(m.w, m.h), x = cv.getContext('2d')!, id = x.createImageData(m.w, m.h);
      for (let i = 0; i < m.data.length; i++) { id.data[i * 4] = 255; id.data[i * 4 + 1] = 40; id.data[i * 4 + 2] = 60; id.data[i * 4 + 3] = 255 - m.data[i]; }
      x.putImageData(id, 0, 0); this.qmCanvas = { c: cv, v: this.qmVer };
    }
    c.globalAlpha = 0.5; c.drawImage(this.qmCanvas.c, 0, 0); c.globalAlpha = 1;
  }

  /* ---------------------------------------------------------- view tools / straighten */
  /** Rotates every layer about the centre of the picture (used by Straighten and Image ▸ Rotate). */
  rotateAllLayers(rad: number, label = 'Rotate image') {
    const cx0 = this.doc.w / 2, cy0 = this.doc.h / 2, c = Math.cos(rad), n = Math.sin(rad);
    for (const L of this.doc.layers) { const dx = L.cx - cx0, dy = L.cy - cy0; L.cx = cx0 + dx * c - dy * n; L.cy = cy0 + dx * n + dy * c; L.rot += rad; this.doc.bump(L); }
    this.doc.commit(label); this.markDirty(); this.emit();
  }
  /** Ruler readout: length in pixels and angle in degrees (0 = right, counter-clockwise positive like a protractor). */
  measureInfo(): { len: number; angle: number; dx: number; dy: number } | null {
    const m = this.measure; if (!m) return null;
    const dx = m.b.x - m.a.x, dy = m.b.y - m.a.y; return { len: Math.hypot(dx, dy), angle: (-Math.atan2(dy, dx) * 180) / Math.PI, dx, dy };
  }
  /** Colour under each sampler point, from the composed picture. */
  samplerInfo(): { n: number; x: number; y: number; hex: string; rgb: [number, number, number] }[] {
    if (!this.samplers.length) return [];
    const cv = this.recompose(), x = cv.getContext('2d')!;
    return this.samplers.map((p, i) => { const px = clamp(Math.floor(p.x), 0, cv.width - 1), py = clamp(Math.floor(p.y), 0, cv.height - 1), d = x.getImageData(px, py, 1, 1).data; return { n: i + 1, x: px, y: py, rgb: [d[0], d[1], d[2]] as [number, number, number], hex: '#' + [d[0], d[1], d[2]].map(v => v.toString(16).padStart(2, '0')).join('') }; });
  }
  clearMarks() { this.samplers = []; this.measure = null; this.counts = []; this.emit(); }
  setNote(id: string, text: string) { const n = this.doc.notes.find(q => q.id === id); if (n) { n.text = text; this.markDirty(); this.emit(); } }
  /** Top-most visible Frame placeholder under a point. */
  frameAt(p: Pt): Layer | null {
    for (let i = this.doc.layers.length - 1; i >= 0; i--) { const L = this.doc.layers[i]; if (L.visible && L.shape?.frame && hitLayer(L, L.canvas.width, L.canvas.height, p)) return L; }
    return null;
  }
  /** Lets the user pick a picture and fits it into the frame (cover), clipped to the frame's shape. Replaces a picture placed before. */
  async placeInFrame(F: Layer) {
    const file = await new Promise<File | null>(res => {
      const inp = document.createElement('input'); inp.type = 'file'; inp.accept = 'image/*'; let done = false;
      inp.onchange = () => { done = true; res(inp.files?.[0] ?? null); }; window.addEventListener('focus', () => setTimeout(() => { if (!done) res(null); }, 600), { once: true }); inp.click();
    });
    if (!file) return;
    let img: HTMLImageElement; try { img = await loadImage(await fileToDataUrl(file)); } catch { this.message('That file could not be read as a picture.', 'error'); return; }
    const i0 = this.doc.layers.indexOf(F);
    while (this.doc.layers[i0 + 1]?.clip && this.doc.layers[i0 + 1].name === 'Frame picture') this.doc.layers.splice(i0 + 1, 1);
    this.doc.activeId = F.id;
    const L = this.doc.addImage(img, 'Frame picture', 'image', false), fw = F.canvas.width * Math.abs(F.sx), fh = F.canvas.height * Math.abs(F.sy), s = Math.max(fw / img.width, fh / img.height);
    L.cx = F.cx; L.cy = F.cy; L.sx = s; L.sy = s; L.rot = F.rot; L.clip = true; this.doc.bump(L);
    this.doc.commit('Place in frame'); this.markDirty(); this.emit();
  }
  renameSlice(id: string) {
    const s = this.doc.slices.find(q => q.id === id); if (!s) return;
    ui.askValues({ title: 'Slice name', note: 'Used as the file name inside the exported ZIP.', okLabel: 'Rename', fields: [{ id: 'name', label: 'Name', value: s.name }], onOk: v => { const n = String(v.name || '').trim(); if (n) { s.name = n.slice(0, 60); this.markDirty(); this.emit(); } } });
  }
  deleteSlice(id: string | null = this.sliceSel) { if (!id) return false; const n = this.doc.slices.length; this.doc.slices = this.doc.slices.filter(s => s.id !== id); if (this.sliceSel === id) this.sliceSel = null; const had = this.doc.slices.length !== n; if (had) { this.markDirty(); this.emit(); } return had; }
  clearSlices() { if (this.doc.slices.length) { this.doc.slices = []; this.sliceSel = null; this.markDirty(); this.emit(); } }
  /** Delete on the Slice select tool removes the selected slice. */
  sliceKey(e: { key: string }): boolean { return this.tool === 'sliceselect' && (e.key === 'Delete' || e.key === 'Backspace') && this.deleteSlice(); }
  deleteNote(id: string) { this.doc.notes = this.doc.notes.filter(n => n.id !== id); if (this.noteSel === id) this.noteSel = null; this.markDirty(); this.emit(); }

  /* ---------------------------------------------------- brush / stamp */
  private beginStroke(p: Pt, e: PointerEvent): boolean {
    const t = this.tool;
    if (t === 'stamp' && e.altKey) { this.stampSrc = p; this.emit(); return false; }
    let L = this.doc.active;
    if (!L) { L = this.doc.addPaint('Paint'); this.emit(); }
    if (L.locked) { this.message('That layer is locked. Unlock it first.', 'info'); return false; }
    if (!L.visible) { this.message('That layer is hidden.', 'info'); return false; }
    if (t === 'stamp' && !this.stampSrc) { this.message('Alt-click first to choose the area to copy from.', 'info'); return false; }
    if (L.kind === 'text' || L.kind === 'shape') { this.doc.rasterize(L); this.message('The layer was converted to pixels so it can be painted on.', 'info'); }
    const cw = L.canvas.width, ch = L.canvas.height;
    const before = makeCanvas(cw, ch); before.getContext('2d')!.drawImage(L.canvas, 0, 0);
    const k = Math.abs(L.sx) || 1;
    let offset: Pt = { x: 0, y: 0 }, map: Mapping | null = null, srcData: ImageData | null = null;
    const all = this.opt.cloneSample === 'all';
    if (t === 'stamp' && this.stampSrc) {
      map = this.cloneMapFor(p);
      if (map && isTranslation(map) && !all && !this.opt.cloneWrap) { const o = offsetOf(map), a = docToLocal(L, cw, ch, { x: 0, y: 0 }), b = docToLocal(L, cw, ch, o); offset = { x: b.x - a.x, y: b.y - a.y }; }
      else if (map) srcData = all ? this.compositeData() : before.getContext('2d', { willReadFrequently: true })!.getImageData(0, 0, cw, ch);
    }
    const er = t === 'eraser' || this.penErase, brush = this.brushSettings(er, k), engine = new StrokeEngine(brush, this.view.zoom || 1);
    this.stroke = { L, before, buf: makeCanvas(cw, ch), masked: makeCanvas(cw, ch), selLocal: this.selectionLocalCanvas(L), erase: er, stamp: t === 'stamp', offset, carry: 0, last: p, r: this.opt.size / 2 / k, map: srcData ? map : null, srcData, all, wrap: !!srcData && this.opt.cloneWrap, engine, brush, k, scratch: null };
    this.strokeFeed(p); this.strokeRefresh();
    return true;
  }
  /** Brush engine settings for a stroke on a layer scaled by `k` (the engine works in layer pixels). */
  brushSettings(erase: boolean, k = 1): BrushSettings {
    const o = this.opt, x = o.bx, sm = x.smoothing, c = rgb(o.fg), bg = rgb(o.bg);
    return { size: o.size / k, hardness: o.hardness, spacing: Math.max(0.01, o.spacing), flow: clamp(o.flow, 0.02, 1), opacity: o.opacity, pressureSize: o.pressure, pressureOpacity: o.pressureOpacity,
      color: [c[0] / 255, c[1] / 255, c[2] / 255, 1], background: [bg[0] / 255, bg[1] / 255, bg[2] / 255, 1], erase, tip: x.tip, angle: o.angle, roundness: clamp(o.roundness, 0.05, 1), flipX: x.flipX, flipY: x.flipY, aliased: x.aliased, seed: x.seed,
      shapeDynamics: x.shapeDynamics, scattering: x.scattering, texture: x.texture, colorDynamics: x.colorDynamics, transfer: x.transfer, dual: x.dual, wetEdges: x.wetEdges,
      smoothing: sm.enabled ? sm : { ...sm, enabled: o.stabilization > 0, amount: clamp(o.stabilization, 0, 0.95) } };
  }
  private toStrokePoint(p: Pt): StrokePoint {
    const s = this.stroke!, l = docToLocal(s.L, s.L.canvas.width, s.L.canvas.height, p), q = strokePt(l.x, l.y, performance.now(), this.pointerPressure);
    q.tiltX = this.pointerTilt.x; q.tiltY = this.pointerTilt.y; return q;
  }
  private strokeFeed(p: Pt) { const s = this.stroke!; this.paintDabs(s.engine.push(this.toStrokePoint(p))); }
  /** Rasterises engine dabs into the stroke buffer: coloured brush dabs, or (Clone stamp) the source picture through each dab. */
  private paintDabs(dabs: Dab[]) {
    const s = this.stroke!, L = s.L, bx = s.buf.getContext('2d')!;
    for (const d of dabs) {
      const tile = rasterDab(d, s.brush); if (!tile) continue;
      const { x0, y0, w, h, cov } = tile, img = new ImageData(w, h), out = img.data; let any = false;
      if (s.stamp) {
        const lw = L.canvas.width, lh = L.canvas.height, q: [number, number, number, number] = [0, 0, 0, 0];
        let src: ImageData | null = null;
        if (!(s.map && s.srcData)) src = s.before.getContext('2d', { willReadFrequently: true })!.getImageData(Math.round(x0 - s.offset.x), Math.round(y0 - s.offset.y), w, h);
        for (let v = 0; v < h; v++) for (let u = 0; u < w; u++) {
          const c = cov[v * w + u]; if (c <= 0) continue; const i = (v * w + u) * 4;
          if (src) { out[i] = src.data[i]; out[i + 1] = src.data[i + 1]; out[i + 2] = src.data[i + 2]; out[i + 3] = Math.round(src.data[i + 3] * c * d.opacity); }
          else {
            const dp = localToDoc(L, lw, lh, { x: x0 + u + 0.5, y: y0 + v + 0.5 }), sp = mapPoint(s.map!, dp.x, dp.y), at = s.all ? sp : docToLocal(L, lw, lh, sp);
            sampleBilinear(s.srcData!, at.x, at.y, q, s.wrap); out[i] = q[0]; out[i + 1] = q[1]; out[i + 2] = q[2]; out[i + 3] = Math.round(q[3] * c * d.opacity);
          }
          any = true;
        }
      } else {
        const col = s.erase ? [0, 0, 0] : [d.color[0] * 255, d.color[1] * 255, d.color[2] * 255];
        for (let i = 0; i < w * h; i++) { const c = cov[i]; if (c <= 0) continue; out[i * 4] = col[0]; out[i * 4 + 1] = col[1]; out[i * 4 + 2] = col[2]; out[i * 4 + 3] = Math.round(255 * c * d.opacity); any = true; }
      }
      if (!any) continue;
      if (!s.scratch || s.scratch.width !== w || s.scratch.height !== h) s.scratch = makeCanvas(w, h);
      s.scratch.getContext('2d')!.putImageData(img, 0, 0); bx.drawImage(s.scratch, x0, y0);
      { const dr = s.dirty ?? (s.dirty = { x0, y0, x1: x0 + w, y1: y0 + h }); dr.x0 = Math.min(dr.x0, x0); dr.y0 = Math.min(dr.y0, y0); dr.x1 = Math.max(dr.x1, x0 + w); dr.y1 = Math.max(dr.y1, y0 + h); }
      if (s.wrap) { const cw = L.canvas.width, ch = L.canvas.height; for (const ox of [-cw, 0, cw]) for (const oy of [-ch, 0, ch]) if ((ox || oy) && x0 + ox < cw && x0 + ox + w > 0 && y0 + oy < ch && y0 + oy + h > 0) bx.drawImage(s.scratch, x0 + ox, y0 + oy); }
    }
  }
  private strokeRefresh() {
    const s = this.stroke!, L = s.L, ctx = L.canvas.getContext('2d')!;
    ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 1; ctx.clearRect(0, 0, L.canvas.width, L.canvas.height); ctx.drawImage(s.before, 0, 0);
    let src: HTMLCanvasElement = s.buf;
    if (s.brush.wetEdges?.enabled && s.dirty && !s.stamp) src = this.wetStroke(s);
    if (s.selLocal) { const m = s.masked.getContext('2d')!; m.globalCompositeOperation = 'source-over'; m.clearRect(0, 0, s.masked.width, s.masked.height); m.drawImage(s.buf, 0, 0); m.globalCompositeOperation = 'destination-in'; m.drawImage(s.selLocal, 0, 0); src = s.masked; }
    ctx.globalAlpha = this.opt.opacity; ctx.globalCompositeOperation = s.erase ? 'destination-out' : compositeOp(this.opt.brushBlend); ctx.drawImage(src, 0, 0);
    ctx.restore(); this.doc.bump(L);
  }
  /** Wet Edges: the stroke's alpha is passed through the wet-edge curve (edges build up, centre thins) inside the touched area. */
  private wetStroke(s: NonNullable<EditorController['stroke']>): HTMLCanvasElement {
    const cw = s.buf.width, ch = s.buf.height, x0 = clamp(Math.floor(s.dirty!.x0), 0, cw), y0 = clamp(Math.floor(s.dirty!.y0), 0, ch), x1 = clamp(Math.ceil(s.dirty!.x1), 0, cw), y1 = clamp(Math.ceil(s.dirty!.y1), 0, ch);
    if (!s.wet) s.wet = makeCanvas(cw, ch);
    const wc = s.wet.getContext('2d')!; wc.clearRect(0, 0, cw, ch);
    if (x1 <= x0 || y1 <= y0) return s.wet;
    const img = s.buf.getContext('2d', { willReadFrequently: true })!.getImageData(x0, y0, x1 - x0, y1 - y0), d = img.data, amt = s.brush.wetEdges.amount;
    const lut = new Uint8ClampedArray(256); for (let i = 0; i < 256; i++) lut[i] = Math.round(wetEdgeAlpha(i / 255, amt) * 255);
    for (let i = 3; i < d.length; i += 4) d[i] = lut[d[i]];
    wc.putImageData(img, x0, y0); return s.wet;
  }
  private continueStroke(p: Pt) { if (!this.stroke) return; this.strokeFeed(p); this.stroke.last = p; this.strokeRefresh(); }
  private endStroke() {
    if (!this.stroke) return; this.paintDabs(this.stroke.engine.finish()); this.strokeRefresh(); this.doc.commit(this.tool === 'eraser' || this.stroke.erase ? 'Erase' : this.tool === 'stamp' ? 'Clone stamp' : 'Brush'); this.stroke = null; this.markDirty(); this.emit();
  }
  private dabInpaint(p: Pt, erase: boolean) { if (this.inpaintMask) { dabMask(this.inpaintMask, p.x, p.y, this.opt.size / 2, this.opt.hardness, 1, erase); this.maskTouched.add('inpaint'); } }
  clearInpaint() { this.inpaintMask = null; this.emit(); }
  setInpaintFromSelection() { if (this.doc.sel) { this.inpaintMask = cloneMask(this.doc.sel); this.maskTouched.add('inpaint'); this.emit(); } }

  /* ------------------------------------------------------------ misc tools */
  private eyedrop(p: Pt, bg: boolean) {
    const c = this.recompose(), x = clamp(Math.floor(p.x), 0, c.width - 1), y = clamp(Math.floor(p.y), 0, c.height - 1);
    const d = c.getContext('2d')!.getImageData(x, y, 1, 1).data, hex = '#' + [d[0], d[1], d[2]].map(v => v.toString(16).padStart(2, '0')).join('');
    this.setOpt(bg ? 'bg' : 'fg', hex);
  }
  /** Content-aware move: lifts the selected pixels, drops them where the drag ended and refills the gap (Alt = copy instead). */
  contentAwareMove(from: Pt, to: Pt, extend: boolean) {
    const L = this.doc.active, sel = this.doc.sel; if (!L || !sel) return;
    const dx = to.x - from.x, dy = to.y - from.y; if (Math.hypot(dx, dy) < 2) return;
    if (L.kind === 'text' || L.kind === 'shape') this.doc.rasterize(L);
    const cw = L.canvas.width, ch = L.canvas.height, ctx = L.canvas.getContext('2d', { willReadFrequently: true })!, img = ctx.getImageData(0, 0, cw, ch);
    const a = docToLocal(L, cw, ch, from), b = docToLocal(L, cw, ch, to), moved = R.contentAwareMove(img, this.selectionToLayerMask(L), b.x - a.x, b.y - a.y, extend);
    ctx.putImageData(img, 0, 0); this.doc.bump(L);
    // the selection follows the moved pixels (doc space)
    const nm = newMask(this.doc.w, this.doc.h), sx = Math.round(dx), sy = Math.round(dy);
    for (let y = 0; y < sel.h; y++) for (let x = 0; x < sel.w; x++) { const v = sel.data[y * sel.w + x]; if (!v) continue; const tx = x + sx, ty = y + sy; if (tx >= 0 && ty >= 0 && tx < nm.w && ty < nm.h) nm.data[ty * nm.w + tx] = v; }
    void moved; this.doc.setSelection(nm);
    this.doc.commit(extend ? 'Content-aware copy' : 'Content-aware move'); this.markDirty(); this.emit();
  }
  /** Old one-click behaviour, kept for the Vertical Type tool: drops a placeholder layer to edit in the Character panel. */
  private async textClick(p: Pt, vertical = false) {
    const hit = this.pickLayer(p);
    if (hit && hit.kind === 'text') { this.doc.activeId = hit.id; this.setTool('move'); return; }
    const L = await this.doc.addText('Your text', { x: clamp(p.x / this.doc.w - 0.1, 0, 0.8), y: clamp(p.y / this.doc.h - 0.04, 0, 0.9), w: 0.5, size: this.opt.textSize, ...(vertical ? { vertical: true, text: 'Your text' } : {}) } as never);
    if (L.text) { L.text.fx = { ...L.text.fx, color: this.opt.fg }; await this.doc.paintText(L); }
    this.doc.commit('Text'); this.markDirty(); this.emit();
  }
  /* ---- Typing on the canvas (Type tool): click = point text, drag = text box, click on text = edit it */
  /** The text layer being typed into; the canvas overlay shows the editor and the layer itself is hidden meanwhile. */
  textEdit: { id: string; isNew: boolean; original: string } | null = null;
  /** Registered by the canvas editor: returns what is typed right now. */
  textEditRead: (() => string) | null = null;
  private textBoxCache = new WeakMap<HTMLCanvasElement, { rev: number; box: { x0: number; y0: number; x1: number; y1: number } | null }>();
  /** The visible text layer whose letters (their bounding box, a little padded) contain the point. Glyph gaps still count as the text. */
  textLayerAt(p: Pt): Layer | null {
    for (let i = this.doc.layers.length - 1; i >= 0; i--) {
      const L = this.doc.layers[i]; if (L.kind !== 'text' || !L.visible || !L.text) continue;
      let c = this.textBoxCache.get(L.canvas);
      if (!c || c.rev !== L.pixRev) {
        const w = L.canvas.width, h = L.canvas.height, d = L.canvas.getContext('2d', { willReadFrequently: true })!.getImageData(0, 0, w, h).data;
        let x0 = w, y0 = h, x1 = -1, y1 = -1;
        for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (d[(y * w + x) * 4 + 3] > 8) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
        c = { rev: L.pixRev, box: x1 < 0 ? null : { x0, y0, x1, y1 } }; this.textBoxCache.set(L.canvas, c);
      }
      if (!c.box) continue;
      const q = docToLocal(L, L.canvas.width, L.canvas.height, p), pad = 8;
      if (q.x >= c.box.x0 - pad && q.x <= c.box.x1 + pad && q.y >= c.box.y0 - pad && q.y <= c.box.y1 + pad) return L;
    }
    return null;
  }
  private textDown(p: Pt) {
    const hit = this.textLayerAt(p);
    if (hit) { this.startTextEdit(hit.id); return; }
    this.preview = { kind: 'box', a: p, b: p }; this.drag = { kind: 'tbox' };
  }
  private async textCreate(a: Pt, b: Pt) {
    const W = this.doc.w, H = this.doc.h, boxed = Math.abs(b.x - a.x) * this.view.zoom > 14;
    const x = clamp(Math.min(a.x, b.x) / W, 0, 0.98), size = Math.max(1, this.opt.textSize);   // textSize is a % of the picture height, like the layer's own size
    const w = boxed ? clamp(Math.abs(b.x - a.x) / W, 0.04, 1 - x) : clamp(1 - x - 0.01, 0.08, 0.9);
    const y = clamp((boxed ? Math.min(a.y, b.y) : a.y - (size / 100) * H * 0.8) / H, 0, 0.98);
    const o = this.opt, L = await this.doc.addText('', { x, y, w, size, align: o.textAlign, ...(o.textFont !== 'custom' ? { fontId: o.textFont } : {}), bold: o.textBold, italic: o.textItalic } as never);
    if (L.text) L.text.fx = { ...L.text.fx, color: this.opt.fg };
    this.startTextEdit(L.id, true);
  }
  /** Begins typing into a text layer (Type tool click, double-click with any tool, Layer > Type > Edit Text). */
  startTextEdit(id: string, isNew = false) {
    const L = this.doc.byId(id); if (!L || L.kind !== 'text' || !L.text) return false;
    if (L.locked) { this.message('That layer is locked.', 'info'); return false; }
    if (this.textEdit) this.endTextEdit(true);
    this.textEdit = { id, isNew, original: L.text.text }; this.doc.activeId = id; this.doc.editingId = id; this.doc.touch(); this.emit(); return true;
  }
  /** Double-click on a text layer with any tool edits it. */
  editTextAt(p: Pt): boolean { const hit = this.textLayerAt(p); return Boolean(hit && this.startTextEdit(hit.id)); }
  get canEditText() { return this.doc.active?.kind === 'text'; }
  /** Ends typing. Commit keeps what was typed (an empty new layer is dropped); cancel (Esc) restores the text from before. */
  endTextEdit(commit: boolean) {
    const te = this.textEdit; if (!te) return;
    const typed = this.textEditRead ? this.textEditRead() : null;
    this.textEdit = null; this.textEditRead = null; this.doc.editingId = null;
    const L = this.doc.byId(te.id);
    if (!L || !L.text) { this.doc.touch(); this.emit(); return; }
    const text = commit && typed !== null ? typed : te.original;
    if (te.isNew && (!commit || !text.trim())) { this.doc.remove(te.id); this.doc.touch(); this.emit(); return; }
    const changed = text !== te.original || te.isNew;
    L.text.text = text;
    void this.doc.paintText(L).then(() => { if (changed) { this.doc.commit(te.isNew ? 'Text' : 'Edit text'); this.markDirty(); } this.emit(); });
  }
  /** Changes a field of the text layer being edited / selected (bold, size, alignment…) as one undo step. */
  patchText(p: Partial<import('../design/types').TextLayer> | ((t: import('../design/types').TextLayer) => Partial<import('../design/types').TextLayer> | void), label: string) {
    const cur = this.doc.active; if (!cur || cur.kind !== 'text' || !cur.text) return;
    const r = typeof p === 'function' ? p(cur.text) : p; if (r) Object.assign(cur.text, r);
    if (this.textEdit) { this.emit(); return; }   // while typing, the overlay shows the change; the layer is painted when typing ends
    void this.doc.paintText(cur).then(() => { this.doc.commit(label); this.markDirty(); this.emit(); });
  }
  applyCrop(): boolean {
    const pv = this.preview; if (!pv || pv.kind !== 'crop') return false;
    const x = Math.max(0, Math.min(pv.a.x, pv.b.x)), y = Math.max(0, Math.min(pv.a.y, pv.b.y)), w = Math.min(this.doc.w, Math.max(pv.a.x, pv.b.x)) - x, h = Math.min(this.doc.h, Math.max(pv.a.y, pv.b.y)) - y;
    if (w < 8 || h < 8) return false;
    this.preview = null; this.doc.crop(x, y, w, h); this.doc.commit('Crop'); this.markDirty(); this.composedKey = ''; this.fit(); this.emit(); return true;
  }
  cancelCrop() { if (this.preview?.kind === 'crop') { this.preview = null; this.render(); } }
  get hasCrop() { return this.preview?.kind === 'crop'; }
  /* ---- Perspective crop: four corners, drag to adjust, Enter applies */
  pcPts: Pt[] = [];
  get hasPerspective() { return this.pcPts.length === 4; }
  cancelPerspective() { if (this.pcPts.length) { this.pcPts = []; this.render(); this.emit(); } }
  applyPerspective(): boolean {
    if (this.pcPts.length !== 4) { this.message('Click the four corners first.', 'info'); return false; }
    const q = orderQuad(this.pcPts), { w, h } = quadSize(q);
    let out: Uint8ClampedArray;
    try { const fc = this.doc.flatten(false), src = fc.getContext('2d', { willReadFrequently: true })!.getImageData(0, 0, fc.width, fc.height); out = warpQuad(src, q, w, h); }
    catch (err) { this.message(err instanceof Error ? err.message : 'Could not straighten that area.', 'error'); return false; }
    const cv = makeCanvas(w, h); cv.getContext('2d')!.putImageData(new ImageData(new Uint8ClampedArray(out), w, h), 0, 0);
    this.pcPts = [];
    this.doc.layers.length = 0; this.doc.setSelection(null);
    this.doc.resizeCanvas(w, h);
    this.doc.addCover(cv, 'Perspective crop');
    this.doc.commit('Perspective crop'); this.markDirty(); this.composedKey = ''; this.fit(); this.emit(); return true;
  }
  private pcHit(p: Pt): number { const z = this.view.zoom; return this.pcPts.findIndex(q => Math.hypot(q.x - p.x, q.y - p.y) * z < 11); }
  /** Type mask: ask for the words, then turn the letter shapes into a selection (respects Shift/Alt add/subtract). */
  private typeMaskClick(p: Pt, e: PointerEvent, vertical = false) {
    ui.askValues({ title: vertical ? 'Vertical type mask' : 'Type mask', note: 'The letters become a selection. Click where the text should start.', okLabel: 'Make selection',
      fields: [{ id: 'text', label: 'Text', value: 'Text' }, { id: 'size', label: 'Size (px)', value: this.opt.textSize, min: 6, max: 2000 }],
      onOk: v => {
        const text = String(v.text || '').trim(); if (!text) return;
        const size = Math.max(6, Number(v.size) || 64), w = this.doc.w, h = this.doc.h, cv = makeCanvas(w, h), x = cv.getContext('2d')!;
        x.font = `700 ${size}px sans-serif`; x.textBaseline = 'alphabetic'; x.fillStyle = '#fff';
        if (vertical) { x.textAlign = 'center'; verticalColumns(text).forEach((col, i) => Array.from(col.text.split('\n')).forEach((ch, j) => x.fillText(ch, p.x - i * size * 1.25, p.y + size * 0.8 + j * size * 1.2))); }
        else text.split('\n').forEach((ln, i) => x.fillText(ln, p.x, p.y + size * 0.8 + i * size * 1.2));
        const d = x.getImageData(0, 0, w, h).data, m = newMask(w, h); for (let i = 0; i < w * h; i++) m.data[i] = d[i * 4 + 3];
        if (maskIsEmpty(m)) { this.message('The text falls outside the picture. Click inside it.', 'info'); return; }
        this.applySelection(m, e, vertical ? 'Vertical type mask' : 'Type mask');
      } });
  }
  /** Reselect: brings back the selection removed by the last Deselect (only if the document size is unchanged). */
  reselect(): boolean {
    const m = this.lastSel;
    if (!m || m.w !== this.doc.w || m.h !== this.doc.h) { this.message('There is no previous selection to restore.', 'info'); return false; }
    this.doc.setSelection(cloneMask(m)); this.doc.commit('Reselect'); this.emit(); return true;
  }
  /** Scales the whole image (every layer) to w×h. Non-destructive: layers keep their own pixels and are scaled by their transform. */
  resizeImage(w: number, h: number) {
    const d = this.doc, W = Math.max(16, Math.min(16384, Math.round(w))), H = Math.max(16, Math.min(16384, Math.round(h)));
    if (W === d.w && H === d.h) return;
    const kx = W / d.w, ky = H / d.h;
    for (const L of d.layers) { L.cx *= kx; L.cy *= ky; L.sx *= kx; L.sy *= ky; }
    d.slices = []; d.w = W; d.h = H; d.sel = null; this.lastSel = null; this.rawMatte.clear();
    this.docCanvas = makeCanvas(W, H); this.composedKey = '';
    d.touch(); d.commit('Image size'); this.markDirty(); this.fit(); this.emit();
  }
  /** Blur / Sharpen / Noise reduction / Auto enhance on the active layer's pixels (limited to the selection when there is one). */
  /** The filter run most recently (name + how to run it again), for Filter > Last Filter. */
  lastFilter: { label: string; again: () => void } | null = null;
  applyFilter(kind: FilterKind, amount: number) {
    this.lastFilter = { label: `${kind} filter`, again: () => { this.applyFilter(kind, amount); } };
    const L = this.doc.active;
    if (!L) { this.message('Select a picture layer first.', 'info'); return false; }
    if (L.locked) { this.message('That layer is locked.', 'info'); return false; }
    if (L.kind === 'group' || L.kind === 'adjust' || L.kind === 'fill') { this.message('Select a picture, paint, text or shape layer for this filter.', 'info'); return false; }
    if (L.so && !L.smartFx) L.smartFx = newSmartFx();   // a smart object always filters non-destructively
    if (L.smartFx) return this.addSmartFilter(makeBasicFilter(kind, amount));
    if (L.kind === 'text' || L.kind === 'shape') this.doc.rasterize(L);
    const c = L.canvas, x = c.getContext('2d')!, src = x.getImageData(0, 0, c.width, c.height);
    let out = runFilter(kind, src, amount);
    if (this.doc.sel) out = blendByMask(src, out, this.selectionToLayerMask(L).data);
    x.putImageData(new ImageData(out.data as unknown as Uint8ClampedArray<ArrayBuffer>, c.width, c.height), 0, 0);
    this.doc.bump(L); this.doc.commit(FILTER_LABEL[kind]); this.markDirty(); this.emit(); return true;
  }
  /** A filter from the registry: stored as a smart filter when the layer has Smart Filters on, otherwise applied to the pixels. */
  applyRegFilter(d: FilterDef, vals: Record<string, number>) {
    const hex = (s: string): [number, number, number] => { const m = /^#?([0-9a-f]{6})$/i.exec(s); const n = m ? parseInt(m[1], 16) : 0; return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
    const fg = hex(this.opt.fg), bg = hex(this.opt.bg), L = this.doc.active;
    this.lastFilter = { label: d.title, again: () => { this.applyRegFilter(d, vals); } };
    if (L?.so && !L.smartFx && !L.locked) L.smartFx = newSmartFx();
    if (L?.smartFx && !L.locked) { const f = makeRegFilter(d.id, vals, fg, bg); return f ? this.addSmartFilter(f) : false; }
    return this.applyImgFilter(d.title, img => d.run(img, vals, { fg, bg }));
  }
  /* ---- Smart filters: a non-destructive filter stack on a layer, with its own filter mask */
  get smartEligible() { const L = this.doc.active; return Boolean(L && ['image', 'paint', 'text', 'shape'].includes(L.kind)); }
  /* ---- Smart objects: original contents kept aside; geometry transforms recorded; Edit Contents opens them in their own tab */
  openDocTab: ((d: EditorDoc) => void) | null = null;
  focusDoc: ((d: EditorDoc) => boolean) | null = null;
  private soLinks = new WeakMap<EditorDoc, { origin: EditorDoc; layerId: string; name: string }>();
  get smartObject() { return this.doc.active?.so ?? null; }
  /** Edit Contents tabs know which smart object they belong to. */
  get soContentFor(): { name: string } | null { const k = this.soLinks.get(this.doc); return k ? { name: k.name } : null; }
  convertToSmartObject(): boolean {
    const L = this.doc.active;
    if (!L || L.kind === 'adjust' || L.kind === 'fill') { this.message('Select a picture, paint, text, shape or group layer.', 'info'); return false; }
    if (L.so) { this.message('This layer is already a smart object.', 'info'); return false; }
    if (L.locked) { this.message('That layer is locked.', 'info'); return false; }
    if (L.smartFx && L.kind !== 'group') { this.message('Layers with Smart Filters keep them: apply or clear them first, then convert.', 'info'); return false; }
    const d = this.doc, ids = new Set<string>([L.id]);
    if (L.kind === 'group') { const add = (id: string) => { for (const c of d.childrenOf(id)) { ids.add(c.id); if (c.kind === 'group') add(c.id); } }; add(L.id); }
    const withDoc = L.kind === 'group' || L.kind === 'text' || L.kind === 'shape';
    const docJson = withDoc ? serializeProject(d, ids, L.name, L.id) : undefined;
    if (L.kind === 'group') {
      const flat = d.renderLayer(L, true), idx = d.layers.findIndex(x => x.id === L.id), parent = L.parent, name = L.name;
      const N = d.addImage(flat, name, 'image', false);            // doc-sized, centred
      d.layers.splice(d.layers.indexOf(N), 1); d.layers.splice(idx, 0, N); N.parent = parent;
      N.opacity = L.opacity; N.blend = L.blend; N.visible = L.visible;
      for (const id of ids) d.remove(id);
      d.activeId = N.id; const src = registerSource({ canvas: copyCanvas(N.canvas), docJson });
      N.so = { src, name, ops: [], w: N.canvas.width, h: N.canvas.height, hasDoc: true };
      this.doc.touch(); this.doc.commit('Convert to Smart Object'); this.markDirty(); this.emit(); return true;
    }
    if (L.kind === 'text' || L.kind === 'shape') d.rasterize(L);
    L.so = { src: registerSource({ canvas: copyCanvas(L.canvas), docJson }), name: L.name, ops: [], w: L.canvas.width, h: L.canvas.height, hasDoc: Boolean(docJson) };
    this.doc.touch(); this.doc.commit('Convert to Smart Object'); this.markDirty(); this.emit(); return true;
  }
  /** Opens the original contents in their own tab. Use Update Smart Object there to send the changes back. */
  async editSmartContents(): Promise<boolean> {
    const L = this.doc.active, so = L?.so; if (!L || !so) { this.message('Select a smart object first.', 'info'); return false; }
    const s = getSource(so.src); if (!s) { this.message('The original contents of this smart object are missing (the project file was damaged). Rasterize it to keep the pixels.', 'error'); return false; }
    if (!this.openDocTab) { this.message('Opening contents needs the editor window.', 'info'); return false; }
    let cd: EditorDoc;
    if (s.docJson) { try { cd = await parseProject(s.docJson); } catch (e) { this.message(e instanceof Error ? e.message : String(e), 'error'); return false; } }
    else { cd = new EditorDoc(s.canvas.width, s.canvas.height, null); cd.addImage(copyCanvas(s.canvas), so.name, 'image', false); cd.resetHistory('Smart object contents'); }
    cd.name = `${so.name} (smart object)`;
    this.soLinks.set(cd, { origin: this.doc, layerId: L.id, name: so.name }); this.openDocTab(cd); return true;
  }
  /** Sends the edited contents back to the document the smart object lives in. */
  updateSmartObject(): boolean {
    const link = this.soLinks.get(this.doc); if (!link) { this.message('This is not a smart object contents tab. Use Edit Contents on a smart object first.', 'info'); return false; }
    const flat = this.doc.flatten(true), docJson = serializeProject(this.doc);
    if (!this.focusDoc || !this.focusDoc(link.origin)) { this.message('The document this smart object belongs to is closed.', 'error'); return false; }
    const ok = this.replaceSmartSource(link.layerId, flat, docJson, 'Update smart object');
    return ok;
  }
  /** Replaces the original contents. The new picture is fitted into the old one's size, then every recorded transform runs again. */
  replaceSmartSource(layerId: string, img: CanvasImageSource & { width: number; height: number }, docJson?: string, label = 'Replace contents'): boolean {
    const L = this.doc.layers.find(l => l.id === layerId), so = L?.so; if (!L || !so) { this.message('The smart object no longer exists.', 'error'); return false; }
    const old = getSource(so.src), w = old?.canvas.width ?? so.w, h = old?.canvas.height ?? so.h;
    const tmp = makeCanvas(img.width, img.height); tmp.getContext('2d')!.drawImage(img, 0, 0);
    const data = tmp.getContext('2d')!.getImageData(0, 0, tmp.width, tmp.height);
    const fitted = tmp.width === w && tmp.height === h ? { data: new Uint8ClampedArray(data.data), width: w, height: h } : fitInto({ data: data.data, width: data.width, height: data.height }, w, h);
    let out; try { out = replayOps(fitted, so.ops); } catch (e) { this.message(e instanceof Error ? e.message : String(e), 'error'); return false; }
    const fc = makeCanvas(w, h); fc.getContext('2d')!.putImageData(new ImageData(new Uint8ClampedArray(fitted.data), w, h), 0, 0);
    const nc = makeCanvas(out.width, out.height); nc.getContext('2d')!.putImageData(new ImageData(new Uint8ClampedArray(out.data), out.width, out.height), 0, 0);
    const id = registerSource({ canvas: fc, ...(docJson ? { docJson } : {}) });
    L.canvas = nc; L.so = { ...so, src: id, w, h, hasDoc: Boolean(docJson) };
    this.doc.bump(L); this.doc.commit(label); this.markDirty(); this.emit(); return true;
  }
  async replaceSmartContents(file: File): Promise<boolean> {
    const L = this.doc.active; if (!L?.so) { this.message('Select a smart object first.', 'info'); return false; }
    try { const im = await loadImage(await fileToDataUrl(file)); return this.replaceSmartSource(L.id, im as unknown as CanvasImageSource & { width: number; height: number }, undefined, 'Replace contents'); }
    catch (e) { this.message(e instanceof Error ? e.message : 'That picture could not be opened.', 'error'); return false; }
  }
  /** Removes every recorded transform: the layer shows the original contents again. */
  resetSmartTransform(): boolean {
    const L = this.doc.active, so = L?.so; if (!L || !so) { this.message('Select a smart object first.', 'info'); return false; }
    if (!so.ops.length) { this.message('Nothing to reset: no skew, distort, warp or similar was applied.', 'info'); return false; }
    const s = getSource(so.src); if (!s) { this.message('The original contents are missing.', 'error'); return false; }
    const ex = -L.sx * (so.shx ?? 0), ey = -L.sy * (so.shy ?? 0); L.cx += ex * Math.cos(L.rot) - ey * Math.sin(L.rot); L.cy += ex * Math.sin(L.rot) + ey * Math.cos(L.rot);
    L.canvas = copyCanvas(s.canvas); L.so = { ...so, ops: [], shx: 0, shy: 0 }; this.doc.bump(L); this.doc.commit('Reset smart object transform'); this.markDirty(); this.emit(); return true;
  }
  /** Turns a smart object into an ordinary layer (the pixels stay as they are). */
  rasterizeSmartObject(): boolean {
    const L = this.doc.active; if (!L?.so) { this.message('Select a smart object first.', 'info'); return false; }
    delete L.so; this.doc.touch(); this.doc.commit('Rasterize smart object'); this.markDirty(); this.emit(); return true;
  }
  setSmartFilters(on: boolean) {
    const L = this.doc.active; if (!L || !this.smartEligible) { this.message('Select a picture, paint, text or shape layer.', 'info'); return; }
    if (on && !L.smartFx) L.smartFx = newSmartFx(); else if (L.smartFx) L.smartFx.on = on;
    this.doc.touch(); this.doc.commit(on ? 'Smart Filters on' : 'Smart Filters off'); this.markDirty(); this.emit();
  }
  private addSmartFilter(f: SmartFilter) {
    const L = this.doc.active!; L.smartFx!.on = true; L.smartFx!.filters.push(f);
    if (this.doc.sel && !L.fmask) { L.fmask = this.selectionToLayerMask(L); this.doc.bump(L, 'fmask'); }   // a selection becomes the filter mask, like other layered editors
    this.doc.touch(); this.doc.commit(f.label + ' (smart filter)'); this.markDirty(); this.emit(); return true;
  }
  editSmartFilter(id: string, change: (f: SmartFilter) => void, commit = true) {
    const L = this.doc.active, f = L?.smartFx?.filters.find(x => x.id === id); if (!L || !f) return;
    change(f); this.doc.touch(); if (commit) { this.doc.commit('Edit smart filter'); this.markDirty(); } this.emit();
  }
  clearSmartFilters() { const L = this.doc.active; if (!L?.smartFx) return; L.smartFx.filters = []; this.doc.touch(); this.doc.commit('Clear smart filters'); this.markDirty(); this.emit(); }
  removeSmartFilter(id: string) { const L = this.doc.active; if (!L?.smartFx) return; L.smartFx.filters = L.smartFx.filters.filter(f => f.id !== id); this.doc.touch(); this.doc.commit('Remove smart filter'); this.markDirty(); this.emit(); }
  moveSmartFilter(id: string, dir: -1 | 1) {
    const L = this.doc.active, a = L?.smartFx?.filters; if (!L || !a) return; const i = a.findIndex(f => f.id === id), j = i + dir; if (i < 0 || j < 0 || j >= a.length) return;
    [a[i], a[j]] = [a[j], a[i]]; this.doc.touch(); this.doc.commit('Reorder smart filters'); this.markDirty(); this.emit();
  }
  /** Bakes the filter stack into the layer's pixels and removes it (Layer > Smart Filters > Apply). */
  applySmartFilters() {
    const L = this.doc.active; if (!L?.smartFx) return;
    if (L.locked) { this.message('That layer is locked.', 'info'); return; }
    if (L.kind === 'text' || L.kind === 'shape') this.doc.rasterize(L);
    const c = L.canvas, x = c.getContext('2d')!, src = x.getImageData(0, 0, c.width, c.height);
    const out = runSmartStack({ data: src.data, width: c.width, height: c.height }, L.smartFx, L.fmask && L.fmask.w === c.width && L.fmask.h === c.height ? L.fmask.data : null);
    x.putImageData(new ImageData(new Uint8ClampedArray(out.data), c.width, c.height), 0, 0);
    delete L.smartFx; L.fmask = null; this.maskEditFilter = false; this.doc.bump(L); this.doc.commit('Apply smart filters'); this.markDirty(); this.emit();
  }
  addFilterMask(kind: 'reveal' | 'hide' | 'selection') {
    const L = this.doc.active; if (!L?.smartFx) return; const w = L.canvas.width, h = L.canvas.height;
    if (kind === 'selection') { if (!this.doc.sel) { this.message('Make a selection first.', 'info'); return; } L.fmask = this.selectionToLayerMask(L); }
    else L.fmask = newMask(w, h, kind === 'reveal' ? 255 : 0);
    this.doc.bump(L, 'fmask'); this.doc.commit('Add filter mask'); this.markDirty(); this.emit();
  }
  deleteFilterMask() { const L = this.doc.active; if (!L?.fmask) return; L.fmask = null; this.maskEditFilter = false; this.doc.bump(L, 'fmask'); this.doc.commit('Delete filter mask'); this.markDirty(); this.emit(); }
  invertFilterMask() { const L = this.doc.active; if (!L?.fmask) return; for (let i = 0; i < L.fmask.data.length; i++) L.fmask.data[i] = 255 - L.fmask.data[i]; this.doc.bump(L, 'fmask'); this.doc.commit('Invert filter mask'); this.markDirty(); this.emit(); }
  fillFilterMask(v: 0 | 255) {
    const L = this.doc.active; if (!L?.smartFx) return; if (!L.fmask) L.fmask = newMask(L.canvas.width, L.canvas.height, 255);
    const sel = this.doc.sel ? this.selectionToLayerMask(L) : null, m = L.fmask;
    for (let i = 0; i < m.data.length; i++) { const a = sel ? sel.data[i] / 255 : 1; if (a > 0) m.data[i] = Math.round(m.data[i] + (v - m.data[i]) * a); }
    this.doc.bump(L, 'fmask'); this.doc.commit(v ? 'Fill filter mask white' : 'Fill filter mask black'); this.markDirty(); this.emit();
  }
  /** Painting targets the smart-filter mask instead of the layer mask. */
  maskEditFilter = false;
  /** Runs an image-in image-out filter on the active layer (inside the selection, if any). */
  applyImgFilter(label: string, fn: (img: { data: Uint8ClampedArray; width: number; height: number }) => { data: Uint8ClampedArray; width: number; height: number }) {
    const L = this.doc.active;
    if (!L) { this.message('Select a picture layer first.', 'info'); return false; }
    if (L.locked) { this.message('That layer is locked.', 'info'); return false; }
    if (L.kind === 'group' || L.kind === 'adjust' || L.kind === 'fill') { this.message('Select a picture, paint, text or shape layer for this filter.', 'info'); return false; }
    if (L.so) { this.message('This is a smart object: use a Filter menu filter (kept editable) or Rasterize it first.', 'info'); return false; }
    if (L.kind === 'text' || L.kind === 'shape') this.doc.rasterize(L);
    const c = L.canvas, x = c.getContext('2d')!, src = x.getImageData(0, 0, c.width, c.height);
    let out = fn({ data: new Uint8ClampedArray(src.data), width: c.width, height: c.height });
    if (this.doc.sel) out = blendByMask(src, out, this.selectionToLayerMask(L).data);
    x.putImageData(new ImageData(new Uint8ClampedArray(out.data), c.width, c.height), 0, 0);
    this.doc.bump(L); this.doc.commit(label); this.markDirty(); this.emit(); return true;
  }
  /** Resamples the active layer's pixels (skew, distort, perspective, warp). The canvas may grow; the layer is re-centred so the picture stays where it was. */
  applyGeomOp(label: string, fn: (img: { data: Uint8ClampedArray; width: number; height: number }) => { img: { data: Uint8ClampedArray; width: number; height: number }; ox: number; oy: number }, op?: SoOp) {
    const L = this.doc.active;
    if (!L) { this.message('Select a picture layer first.', 'info'); return false; }
    if (L.locked) { this.message('That layer is locked.', 'info'); return false; }
    if (L.kind === 'group' || L.kind === 'adjust' || L.kind === 'fill') { this.message('Select a picture, paint, text or shape layer to transform.', 'info'); return false; }
    if (L.mask) { this.message('Apply or delete the layer mask first: this transform cannot reshape a mask.', 'info'); return false; }
    if (L.so && !op) { this.message('This transform cannot be recorded on a smart object. Rasterize it first.', 'info'); return false; }
    if (L.kind === 'text' || L.kind === 'shape') this.doc.rasterize(L);
    const c = L.canvas, w = c.width, h = c.height, src = c.getContext('2d')!.getImageData(0, 0, w, h);
    let res; try { res = fn({ data: new Uint8ClampedArray(src.data), width: w, height: h }); } catch (e) { this.message(e instanceof Error ? e.message : String(e), 'error'); return false; }
    const nc = makeCanvas(res.img.width, res.img.height);
    nc.getContext('2d')!.putImageData(new ImageData(new Uint8ClampedArray(res.img.data), res.img.width, res.img.height), 0, 0);
    const dx = res.ox + res.img.width / 2 - w / 2, dy = res.oy + res.img.height / 2 - h / 2, ex = L.sx * dx, ey = L.sy * dy;
    L.cx += ex * Math.cos(L.rot) - ey * Math.sin(L.rot); L.cy += ex * Math.sin(L.rot) + ey * Math.cos(L.rot);
    L.canvas = nc; if (L.so && op) L.so = { ...L.so, ops: [...L.so.ops, op], shx: (L.so.shx ?? 0) + dx, shy: (L.so.shy ?? 0) + dy };   // a smart object keeps the transform as a step it can replay on new contents
    this.doc.bump(L); this.doc.commit(label); this.markDirty(); this.emit(); return true;
  }
  /* ---- interactive Skew / Distort / Perspective: drag handles on the canvas, Enter applies */
  qx: null | { layerId: string; kind: 'distort' | 'skew' | 'perspective'; q: Pt[] } = null;
  get inQuad() { return this.qx !== null; }
  beginQuad(kind: 'distort' | 'skew' | 'perspective') {
    const L = this.doc.active;
    if (!L || L.locked || L.kind === 'group' || L.kind === 'adjust' || L.kind === 'fill') { this.message('Select an unlocked picture, paint, text or shape layer first.', 'info'); return; }
    if (L.mask) { this.message('Apply or delete the layer mask first: this transform cannot reshape a mask.', 'info'); return; }
    const w = L.canvas.width, h = L.canvas.height;
    this.qx = { layerId: L.id, kind, q: [{ x: 0, y: 0 }, { x: w, y: 0 }, { x: w, y: h }, { x: 0, y: h }] };
    this.message(`${kind[0].toUpperCase()}${kind.slice(1)}: drag the handles, Enter applies, Esc cancels.`, 'info'); this.render(); this.emit();
  }
  /** Handle positions in layer pixels: the four corners, or (skew) the four edge midpoints. */
  quadHandles(L: Layer): Pt[] {
    const q = this.qx?.q ?? []; void L;
    if (this.qx?.kind !== 'skew') return q;
    return [0, 1, 2, 3].map(i => { const a = q[i], b = q[(i + 1) % 4]; return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }; });
  }
  private hitQuad(p: Pt, L: Layer): number {
    const hs = this.quadHandles(L), cw = L.canvas.width, ch = L.canvas.height; let best = -1, bd = 12 / this.view.zoom;
    hs.forEach((h, i) => { const d = Math.hypot(localToDoc(L, cw, ch, h).x - p.x, localToDoc(L, cw, ch, h).y - p.y); if (d < bd) { bd = d; best = i; } });
    return best;
  }
  applyQuad(): boolean {
    const x = this.qx; if (!x) return false;
    const q = x.q.map(a => ({ ...a })) as [Pt, Pt, Pt, Pt], label = x.kind[0].toUpperCase() + x.kind.slice(1);
    const off = [0, 1, 2, 3].flatMap(i => { const w = this.doc.active?.canvas.width ?? 0, h = this.doc.active?.canvas.height ?? 0, base = [{ x: 0, y: 0 }, { x: w, y: 0 }, { x: w, y: h }, { x: 0, y: h }][i]; return [q[i].x - base.x, q[i].y - base.y]; });
    this.qx = null; const ok = this.applyGeomOp(label, img => quadTransform(img, q), { k: 'quad', q: q.map(a => ({ x: a.x, y: a.y })) });
    if (ok) this.rememberTransform(label, () => this.applyGeomOp(label, img => distortOp(img, off), { k: 'distort', off }));
    return ok;
  }
  cancelQuad() { if (this.qx) { this.qx = null; this.render(); this.emit(); } }
  /* ---- Define Brush Tip: the selection (or the whole layer) becomes a brush tip: dark and opaque paints, light and transparent does not */
  defineBrushTip(): boolean {
    const L = this.doc.active; if (!L || L.kind === 'group' || L.kind === 'adjust' || L.kind === 'fill') { this.message('Select a picture, paint, text or shape layer to take the tip from.', 'info'); return false; }
    const cw = L.canvas.width, ch = L.canvas.height; let x0 = 0, y0 = 0, x1 = cw, y1 = ch;
    if (this.doc.sel) { const m = this.selectionToLayerMask(L); let a = cw, b = ch, c = 0, d = 0; for (let y = 0; y < m.h; y++) for (let x = 0; x < m.w; x++) if (m.data[y * m.w + x] > 127) { if (x < a) a = x; if (y < b) b = y; if (x + 1 > c) c = x + 1; if (y + 1 > d) d = y + 1; } if (c > a && d > b) { x0 = a; y0 = b; x1 = c; y1 = d; } }
    const w = x1 - x0, h = y1 - y0; if (w < 2 || h < 2) { this.message('That area is too small for a brush tip.', 'info'); return false; }
    const img = L.canvas.getContext('2d', { willReadFrequently: true })!.getImageData(x0, y0, w, h);
    let any = false; for (let i = 3; i < img.data.length; i += 4) if (img.data[i] > 8) { any = true; break; }
    if (!any) { this.message('That area is empty (fully transparent), so there is no shape to use.', 'info'); return false; }
    const g = tipFromPixels(img.data, w, h); setCustomTip(g);
    try { const c = makeCanvas(g.w, g.h), id = c.getContext('2d')!.createImageData(g.w, g.h); for (let i = 0; i < g.data.length; i++) { id.data[i * 4 + 3] = Math.round(g.data[i] * 255); } c.getContext('2d')!.putImageData(id, 0, 0); localStorage.setItem('studio.customBrushTip', c.toDataURL('image/png')); } catch { /* not remembered across sessions */ }
    this.opt.bx.tip = 'custom'; this.message('Brush tip defined from the picture. It is selected in Brush Settings > Tip.', 'ok'); this.emit(); return true;
  }
  get hasCustomTip() { return hasCustomTip(); }
  /* ---- Puppet Warp: pins on the active layer; dragging a pin bends the picture around the others */
  pup: null | { layerId: string; pins: Pin[]; rigid: boolean; mesh?: number } = null;
  get inPuppet() { return this.pup !== null; }
  /** Mesh Warp = Puppet Warp that starts with a grid of pins (mesh x mesh) over the layer; dragging a grid point bends the picture smoothly around it. */
  beginPuppet(mesh?: number) {
    const L = this.doc.active;
    if (!L || L.locked || L.kind === 'group' || L.kind === 'adjust' || L.kind === 'fill') { this.message('Select an unlocked picture, paint, text or shape layer first.', 'info'); return; }
    if (L.mask) { this.message('Apply or delete the layer mask first: this transform cannot reshape a mask.', 'info'); return; }
    this.pup = { layerId: L.id, pins: [], rigid: true }; if (mesh) { this.pup.mesh = mesh; this.pup.rigid = false; this.seedMesh(L); }
    this.message(mesh ? 'Mesh Warp: drag any grid point to bend the picture, Enter applies, Esc cancels.' : 'Puppet Warp: click to add pins, drag a pin to bend, Enter applies, Esc cancels.', 'info'); this.render(); this.emit();
  }
  private seedMesh(L: Layer) {
    const n = this.pup!.mesh!, cw = L.canvas.width, ch = L.canvas.height, pins: Pin[] = [];
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const x = (cw * i) / (n - 1), y = (ch * j) / (n - 1); pins.push({ sx: x, sy: y, dx: x, dy: y }); }
    this.pup!.pins = pins;
  }
  /** Changes the grid density (3..8). Starts the grid again. */
  setMeshSize(n: number) { const L = this.doc.active; if (!this.pup?.mesh || !L) return; this.pup.mesh = Math.max(3, Math.min(8, Math.round(n))); this.seedMesh(L); this.render(); this.emit(); }
  private pupDown(p: Pt, alt: boolean, L: Layer) {
    const pup = this.pup!, cw = L.canvas.width, ch = L.canvas.height, tol = 10 / this.view.zoom;
    let best = -1, bd = tol;
    pup.pins.forEach((pn, i) => { const q = localToDoc(L, cw, ch, { x: pn.dx, y: pn.dy }), d = Math.hypot(q.x - p.x, q.y - p.y); if (d < bd) { bd = d; best = i; } });
    if (best >= 0) { if (alt && !pup.mesh) { pup.pins.splice(best, 1); this.render(); this.emit(); } else if (!alt) this.drag = { kind: 'pin', i: best }; return; }
    if (alt || pup.mesh) return;   // a mesh has a fixed set of grid points
    const l = docToLocal(L, cw, ch, p); if (l.x < 0 || l.y < 0 || l.x > cw || l.y > ch) { this.message('Click on the picture to add a pin.', 'info'); return; }
    pup.pins.push({ sx: l.x, sy: l.y, dx: l.x, dy: l.y }); this.drag = { kind: 'pin', i: pup.pins.length - 1 }; this.render(); this.emit();
  }
  setPuppetRigid(v: boolean) { if (this.pup) { this.pup.rigid = v; this.emit(); } }
  clearPuppetPins() { if (this.pup) { const L = this.doc.layers.find(l => l.id === this.pup!.layerId); if (this.pup.mesh && L) this.seedMesh(L); else this.pup.pins = []; this.render(); this.emit(); } }
  applyPuppet(): boolean {
    const x = this.pup; if (!x) return false;
    const pins = x.pins.map(a => ({ ...a })), rigid = x.rigid, label = x.mesh ? 'Mesh Warp' : 'Puppet Warp';
    if (!pins.some(a => Math.hypot(a.dx - a.sx, a.dy - a.sy) > 0.5)) { this.message(x.mesh ? 'Drag a grid point to bend the picture first (Esc cancels).' : 'Drag a pin to bend the picture first (Esc cancels).', 'info'); return false; }
    this.pup = null; const op: SoOp = { k: 'puppet', pins, rigid }, ok = this.applyGeomOp(label, img => puppetWarp(img, pins, { rigid }), op);
    if (ok) this.rememberTransform(label, () => this.applyGeomOp(label, img => puppetWarp(img, pins, { rigid }), op));
    this.render(); this.emit(); return ok;
  }
  cancelPuppet() { if (this.pup) { this.pup = null; this.render(); this.emit(); } }
  /* ---- Transform Again: repeats the last transform on the active layer */
  lastTransform: { label: string; run: () => boolean } | null = null;
  rememberTransform(label: string, run: () => boolean) { this.lastTransform = { label, run }; }
  /** Runs `run` and remembers it so Edit > Transform > Again repeats it. */
  doTransform(label: string, run: () => boolean) { const ok = run(); if (ok) this.rememberTransform(label, run); return ok; }
  repeatTransform(): boolean {
    const t = this.lastTransform; if (!t) { this.message('Nothing to repeat: do a transform first.', 'info'); return false; }
    return t.run();
  }
  /** Content-Aware Scale: resizes the active layer by seam carving. A selection (if any) is protected. Amount 0..100 is the share done content-aware. */
  contentAwareScaleLayer(w: number, h: number, amount = 100, protectSel = true): boolean {
    const L = this.doc.active; let prot: Uint8ClampedArray | undefined;
    if (L && protectSel && this.doc.sel && L.kind !== 'group' && L.kind !== 'adjust') {
      const m = this.selectionToLayerMask(L); if (m.w === L.canvas.width && m.h === L.canvas.height) prot = m.data;
    }
    const wasSmart = Boolean(L?.so && prot);
    if (wasSmart) this.message('Protected areas are not recorded on a smart object: replaying on new contents scales without protection.', 'info');
    return this.applyGeomOp('Content-Aware Scale', img => ({ img: contentAwareScale(img, w, h, { amount: amount / 100, protect: prot && prot.length === img.width * img.height ? prot : undefined }), ox: Math.round((img.width - w) / 2), oy: Math.round((img.height - h) / 2) }), { k: 'cas', w, h, amount });
  }
  /** Moves each corner by offsets: used by Transform Again for the handle-based Skew / Distort / Perspective. */
  distortByOffsets(label: string, off: number[]) { return this.applyGeomOp(label, img => distortOp(img, off), { k: 'distort', off }); }
  /** Sets Blend If on the active layer (the object is replaced, never edited in place, so history snapshots stay intact). */
  setBlendIf(b: BlendIf | undefined, label = 'Blend If', commit = true) {
    const L = this.doc.active; if (!L || L.kind === 'group' || L.kind === 'adjust') return false;
    L.blendIf = b && !isDefaultBlendIf(b) ? JSON.parse(JSON.stringify(b)) : undefined;
    this.doc.touch(); if (commit) { this.doc.commit(label); this.markDirty(); } this.render(); this.emit(); return true;
  }
  /** Turns the active layer by `deg` degrees, or scales it by the given factors (non-destructive: only the layer transform changes). */
  rotateLayer(deg: number) { const L = this.doc.active; if (!L || L.kind === 'group') return; L.rot += (deg * Math.PI) / 180; this.doc.commit('Rotate'); this.markDirty(); this.emit(); }
  scaleLayer(px: number, py: number) { const L = this.doc.active; if (!L || L.kind === 'group') return; L.sx *= px; L.sy *= py; this.doc.commit('Scale'); this.markDirty(); this.emit(); }
  /** Runs a per-pixel tone operation on the active layer (inside the selection, if any). */
  applyPixelOp(label: string, op: (d: Uint8ClampedArray) => void) {
    const L = this.doc.active;
    if (!L) { this.message('Select a picture layer first.', 'info'); return false; }
    if (L.locked) { this.message('That layer is locked.', 'info'); return false; }
    if (L.kind === 'group' || L.kind === 'adjust' || L.kind === 'fill') { this.message('Select a picture, paint, text or shape layer for this.', 'info'); return false; }
    if (L.so) { this.message('This is a smart object: this command would change its pixels. Use a filter (kept editable), an adjustment layer, or Rasterize it first.', 'info'); return false; }
    if (L.kind === 'text' || L.kind === 'shape') this.doc.rasterize(L);
    const c = L.canvas, x = c.getContext('2d')!, src = x.getImageData(0, 0, c.width, c.height), out = new Uint8ClampedArray(src.data);
    op(out);
    let res: { data: Uint8ClampedArray } = { data: out };
    if (this.doc.sel) res = blendByMask(src, { data: out } as never, this.selectionToLayerMask(L).data) as never;
    x.putImageData(new ImageData(new Uint8ClampedArray(res.data), c.width, c.height), 0, 0);
    this.doc.bump(L); this.doc.commit(label); this.markDirty(); this.emit(); return true;
  }
  /** Grows/trims the canvas with explicit layer offsets (used by Outpainting to extend one side). */
  expandCanvas(w: number, h: number, offX: number, offY: number, label = 'Canvas size') {
    this.doc.resizeCanvas(w, h, offX, offY); this.lastSel = null; this.docCanvas = makeCanvas(this.doc.w, this.doc.h);
    this.doc.commit(label); this.markDirty(); this.composedKey = ''; this.fit(); this.emit();
  }
  resizeCanvas(w: number, h: number, anchor: 'center' | 'top-left') {
    const ox = anchor === 'center' ? (w - this.doc.w) / 2 : 0, oy = anchor === 'center' ? (h - this.doc.h) / 2 : 0;
    this.doc.resizeCanvas(w, h, ox, oy); this.doc.commit('Canvas size'); this.markDirty(); this.composedKey = ''; this.fit(); this.emit();
  }

  /* ----------------------------------------------- layer-level operations */
  /** Copy (or cut) the selected pixels of the active layer into a new layer. */
  layerFromSelection(cut: boolean) {
    const L = this.doc.active; if (!L || !this.doc.sel) { this.message('Make a selection first.', 'info'); return; }
    const src = this.doc.renderLayer(L, true), c = makeCanvas(this.doc.w, this.doc.h), x = c.getContext('2d')!;
    x.drawImage(src, 0, 0); x.globalCompositeOperation = 'destination-in'; x.drawImage(maskToCanvas(this.doc.sel), 0, 0);
    const b = maskBounds(this.doc.sel, 8); const name = `${L.name} cut`;
    const N = this.doc.addPaint(name); N.canvas.getContext('2d')!.drawImage(c, 0, 0); N.kind = 'cutout'; this.doc.bump(N);
    if (cut) this.eraseSelection(L, false);
    void b; this.doc.commit(cut ? 'Cut to layer' : 'Copy to layer'); this.markDirty(); this.emit();
  }
  eraseSelection(L: Layer | null = this.doc.active, commit = true) {
    if (!L || !this.doc.sel || L.locked) return;
    if (L.kind === 'text' || L.kind === 'shape') this.doc.rasterize(L);
    const m = this.selectionToLayerMask(L), x = L.canvas.getContext('2d')!, d = x.getImageData(0, 0, L.canvas.width, L.canvas.height);
    for (let i = 0; i < m.data.length; i++) d.data[i * 4 + 3] = Math.round((d.data[i * 4 + 3] * (255 - m.data[i])) / 255);
    x.putImageData(d, 0, 0); this.doc.bump(L); if (commit) { this.doc.commit('Delete selection'); this.markDirty(); this.emit(); }
  }
  fillSelection(color = this.opt.fg) {
    const L = this.doc.active; if (!L || L.locked) return;
    if (L.kind === 'text' || L.kind === 'shape') this.doc.rasterize(L);
    const sel = this.doc.sel ? this.selectionToLayerMask(L) : newMask(L.canvas.width, L.canvas.height, 255);
    const t = makeCanvas(L.canvas.width, L.canvas.height), x = t.getContext('2d')!; x.fillStyle = color; x.fillRect(0, 0, t.width, t.height); x.globalCompositeOperation = 'destination-in'; x.drawImage(maskToCanvas(sel), 0, 0);
    L.canvas.getContext('2d')!.drawImage(t, 0, 0); this.doc.bump(L); this.doc.commit('Fill'); this.markDirty(); this.emit();
  }
  /** Image ▸ Rotate: turns the whole picture. Selections, paths and saved selections are cleared (they would no longer line up). */
  rotateImage(deg: 90 | -90 | 180) { this.doc.rotateImage(deg); this.doc.commit(`Rotate image ${deg}°`); this.markDirty(); this.composedKey = ''; this.fit(); this.emit(); }
  /** Edit ▸ Stroke: draws a line of `px` pixels centred on the selection edge with the foreground colour. */
  strokeSelection(px: number, color = this.opt.fg) {
    const L = this.doc.active; if (!L || L.locked || !this.doc.sel) { this.message('Select an area and a layer first.', 'info'); return; }
    if (L.kind === 'text' || L.kind === 'shape') this.doc.rasterize(L);
    const band = borderMask(this.selectionToLayerMask(L), Math.max(1, Math.round(px / 2)));
    const t = makeCanvas(L.canvas.width, L.canvas.height), x = t.getContext('2d')!; x.fillStyle = color; x.fillRect(0, 0, t.width, t.height); x.globalCompositeOperation = 'destination-in'; x.drawImage(maskToCanvas(band), 0, 0);
    L.canvas.getContext('2d')!.drawImage(t, 0, 0); this.doc.bump(L); this.doc.commit('Stroke selection'); this.markDirty(); this.emit();
  }
  /** Image ▸ Mode ▸ Grayscale: removes colour from every pixel layer (undoable). */
  convertToGrayscale() {
    for (const L of this.doc.layers) {
      if (L.kind === 'group' || L.kind === 'adjust' || L.kind === 'fill') continue;
      const c = L.canvas.getContext('2d')!, d = c.getImageData(0, 0, L.canvas.width, L.canvas.height);
      for (let i = 0; i < d.data.length; i += 4) { const g = Math.round(0.299 * d.data[i] + 0.587 * d.data[i + 1] + 0.114 * d.data[i + 2]); d.data[i] = d.data[i + 1] = d.data[i + 2] = g; }
      c.putImageData(d, 0, 0); this.doc.bump(L);
    }
    this.doc.commit('Convert to grayscale'); this.markDirty(); this.emit();
  }
  flip(axis: 'h' | 'v') { const L = this.doc.active; if (!L) return; if (axis === 'h') L.sx = -L.sx; else L.sy = -L.sy; this.doc.commit('Flip'); this.emit(); }
  rotate90(dir: 1 | -1) { const L = this.doc.active; if (!L) return; L.rot += (dir * Math.PI) / 2; this.doc.commit('Rotate'); this.emit(); }
  fitLayerToCanvas(mode: 'fit' | 'fill') {
    const L = this.doc.active; if (!L) return; const cw = L.canvas.width, ch = L.canvas.height, r = Math.abs(L.rot) % Math.PI > 1 ? [ch, cw] : [cw, ch];
    const s = mode === 'fit' ? Math.min(this.doc.w / r[0], this.doc.h / r[1]) : Math.max(this.doc.w / r[0], this.doc.h / r[1]);
    L.sx = Math.sign(L.sx || 1) * s; L.sy = Math.sign(L.sy || 1) * s; L.cx = this.doc.w / 2; L.cy = this.doc.h / 2; this.doc.commit('Fit layer'); this.emit();
  }
  /** Moves the active layer's pixels toward the colours of what is below it (simple statistics transfer). */
  matchColors(strength: number) {
    const L = this.doc.active; if (!L) return;
    const i = this.doc.layers.indexOf(L), under = makeCanvas(this.doc.w, this.doc.h), ux = under.getContext('2d')!;
    if (this.doc.bg) { ux.fillStyle = this.doc.bg; ux.fillRect(0, 0, under.width, under.height); }
    for (let j = 0; j < i; j++) if (this.doc.layers[j].visible) this.doc.drawLayerTo(ux, this.doc.layers[j]);
    const ref = ux.getImageData(0, 0, under.width, under.height);
    if (L.kind === 'text' || L.kind === 'shape') this.doc.rasterize(L);
    const x = L.canvas.getContext('2d')!, d = x.getImageData(0, 0, L.canvas.width, L.canvas.height);
    // reference = the part of the scene behind the layer's bounds
    const b = layerBounds(L, L.canvas.width, L.canvas.height), bx = clamp(Math.floor(b.x), 0, under.width - 1), by = clamp(Math.floor(b.y), 0, under.height - 1);
    const bw = clamp(Math.ceil(b.w), 1, under.width - bx), bh = clamp(Math.ceil(b.h), 1, under.height - by);
    const part = ux.getImageData(bx, by, bw, bh);
    void ref; colorMatch(d.data, part.data, strength);
    x.putImageData(d, 0, 0); this.doc.bump(L); this.doc.commit('Match colours'); this.markDirty(); this.emit();
  }
  applyShadowPreset(kind: 'contact' | 'soft' | 'long') {
    const L = this.doc.active; if (!L) return;
    L.shadow = kind === 'contact' ? { on: true, color: '#000000', opacity: 0.6, blur: 8, x: 2, y: 6 } : kind === 'soft' ? { on: true, color: '#000000', opacity: 0.45, blur: 28, x: 10, y: 18 } : { on: true, color: '#000000', opacity: 0.4, blur: 14, x: 40, y: 30 };
    this.doc.commit('Shadow'); this.emit();
  }
  /** Softens the cut-out's edge by 1-2 px and removes colour fringes (edge blend). */
  blendEdges(px = 1.5) {
    const L = this.doc.active; if (!L) return;
    const m = L.mask ? L.mask : alphaToMask(L.canvas.getContext('2d')!.getImageData(0, 0, L.canvas.width, L.canvas.height).data, L.canvas.width, L.canvas.height);
    L.mask = blurMask(morphMask(m, -1), px); L.maskOn = true; this.doc.bump(L, 'mask'); this.doc.commit('Blend edges'); this.markDirty(); this.emit();
  }

  /* --------------------------------------------------------- gradient tool */
  /** Rasterises the current gradient into the active layer (or a new paint layer) between two document points. */
  applyGradient(a: Pt, b: Pt) {
    const doc = this.doc;
    if (this.maskEditing(doc.active)) { this.gradientToMask(a, b); return; }
    const fill: GradientFill = {
      kind: this.opt.gradKind, a, b,
      stops: styleStops(this.opt.gradStyle as GradientStyle, this.opt.fg, this.opt.bg),
      reverse: this.opt.gradReverse,
    };
    const rgba = rasterizeGradient(doc.w, doc.h, fill);
    const src = makeCanvas(doc.w, doc.h);
    src.getContext('2d')!.putImageData(new ImageData(rgba as unknown as Uint8ClampedArray<ArrayBuffer>, doc.w, doc.h), 0, 0);
    if (doc.sel) { const x = src.getContext('2d')!; x.globalCompositeOperation = 'destination-in'; x.drawImage(maskToCanvas(doc.sel), 0, 0); }
    let L = doc.active;
    if (!L || L.locked || L.kind === 'text' || L.kind === 'shape' || L.kind === 'group' || L.kind === 'adjust') {
      L = doc.addPaint('Gradient');
    }
    if (L.kind === 'fill') L.kind = 'paint';
    if (L.canvas.width === doc.w && L.canvas.height === doc.h) {
      L.canvas.getContext('2d')!.drawImage(src, 0, 0);
    } else {
      const c = makeCanvas(doc.w, doc.h), x = c.getContext('2d')!;
      x.drawImage(L.canvas, (doc.w - L.canvas.width) / 2, (doc.h - L.canvas.height) / 2);
      x.drawImage(src, 0, 0);
      L.canvas = c; L.cx = doc.w / 2; L.cy = doc.h / 2; L.sx = 1; L.sy = 1; L.rot = 0;
    }
    doc.bump(L); doc.activeId = L.id; doc.commit('Gradient'); this.markDirty(); this.emit();
  }

  /* ------------------------------------------------------------ bucket fill */
  /** Flood-fills the active layer with the foreground colour from a seed point (respects the selection). */
  /* ------------------------------------------------------------------ paths (Pen tool) */
  private penMods(e: { shiftKey: boolean; altKey: boolean; ctrlKey: boolean; metaKey: boolean }): Mods { return { shift: e.shiftKey, alt: e.altKey, ctrl: e.ctrlKey || e.metaKey }; }
  /** Pen-related keys (Enter / Esc / Delete / arrows). Returns true when the key was used. */
  penKey(e: KeyboardEvent): boolean {
    if (this.sliceKey(e)) return true;
    if (!isPenTool(this.tool)) return false;
    if (this.pen.key(e, this.tool as PenToolId)) { this.syncVectorMask(); return true; }
    return (e.key === 'Delete' || e.key === 'Backspace') && !e.ctrlKey && !e.metaKey;   // never delete the layer while a pen tool is active
  }
  get activePath(): VPath | null { return this.pen.active; }
  /** Path ▸ Make Selection (Ctrl+Enter): the inside of the active path becomes the selection, optionally feathered. */
  pathToSelection(feather = 0, e?: { shiftKey?: boolean; altKey?: boolean }) {
    const p = this.activePath;
    if (!p || !p.subs.some(s => s.pts.length > 2)) { this.message('Draw a path with at least three points first.', 'info'); return false; }
    let m = pathToMask(p, this.doc.w, this.doc.h);
    if (feather > 0) m = blurMask(m, feather);
    if (maskIsEmpty(m)) { this.message('The path is outside the picture.', 'info'); return false; }
    this.pen.finish(); this.applySelection(m, e, 'Selection from path'); return true;
  }
  /** Select ▸ Make Work Path: turns the current selection into an editable path of corner points. */
  workPathFromSelection(tolerance = 1) {
    const s = this.doc.sel; if (!s) { this.message('Make a selection first.', 'info'); return false; }
    const p = maskToPath(s, tolerance); if (!p) { this.message('The selection is empty.', 'info'); return false; }
    const st = this.doc.paths; st.paths = st.paths.filter(x => x.name !== 'Work Path'); st.paths.push(p); st.activeId = p.id;
    this.pen.reset(); this.doc.commit('Make work path'); this.markDirty(); this.emit(); return true;
  }
  /** Draws with the active path on the active pixel layer (respecting the selection), or on a new layer when the layer is rotated or scaled. */
  private paintPath(label: string, draw: (c: CanvasRenderingContext2D, path: Path2D) => void) {
    const p = this.activePath;
    if (!p || !p.subs.some(s => s.pts.length > 1)) { this.message('Draw a path first.', 'info'); return false; }
    const doc = this.doc, L = doc.active;
    const tmp = makeCanvas(doc.w, doc.h), x = tmp.getContext('2d')!, p2 = new Path2D(); trace(p2, p);
    draw(x, p2);
    if (doc.sel) { x.globalCompositeOperation = 'destination-in'; x.drawImage(maskToCanvas(doc.sel), 0, 0); x.globalCompositeOperation = 'source-over'; }
    const plain = L && !L.locked && ['image', 'cutout', 'paint'].includes(L.kind) && L.sx === 1 && L.sy === 1 && L.rot === 0;
    if (plain && L) {
      L.canvas.getContext('2d')!.drawImage(tmp, -(L.cx - L.canvas.width / 2), -(L.cy - L.canvas.height / 2));
      doc.bump(L);
    } else {
      const N = doc.addImage(tmp, label, 'paint', false); N.cx = doc.w / 2; N.cy = doc.h / 2; doc.reorder(N.id, doc.layers.length); doc.activeId = N.id;
    }
    doc.commit(label); this.markDirty(); this.emit(); return true;
  }
  /** Fill Path with the foreground colour. */
  fillPath() { return this.paintPath('Fill path', (c, p) => { c.fillStyle = this.opt.fg; c.fill(p, 'evenodd'); }); }
  /** Stroke Path with the foreground colour at the brush size. */
  strokePath(width = this.opt.size) { return this.paintPath('Stroke path', (c, p) => { c.strokeStyle = this.opt.fg; c.lineWidth = Math.max(1, width); c.lineJoin = 'round'; c.lineCap = 'round'; c.stroke(p); }); }
  selectPath(id: string | null) { this.pen.setActive(id); }
  renamePath(id: string, name: string) { const p = this.doc.paths.paths.find(x => x.id === id); if (!p || !name.trim()) return; p.name = name.trim(); this.doc.commit('Rename path'); this.markDirty(); this.emit(); }
  deletePath(id: string) {
    const st = this.doc.paths; st.paths = st.paths.filter(x => x.id !== id); if (st.activeId === id) st.activeId = st.paths[st.paths.length - 1]?.id ?? null;
    this.pen.reset(); this.doc.commit('Delete path'); this.markDirty(); this.emit();
  }
  duplicatePath(id: string) {
    const p = this.doc.paths.paths.find(x => x.id === id); if (!p) return;
    const c: VPath = JSON.parse(JSON.stringify(p)); c.id = pathId(); c.name = `${p.name} copy`; this.doc.paths.paths.push(c); this.doc.paths.activeId = c.id;
    this.pen.reset(); this.doc.commit('Duplicate path'); this.markDirty(); this.emit();
  }
  /** Turns the "Work Path" into a saved path with a proper name (so a later pen drawing starts a new Work Path). */
  savePath(id: string, name?: string) {
    const st = this.doc.paths, p = st.paths.find(x => x.id === id); if (!p) return;
    const n = st.paths.filter(x => /^Path \d+$/.test(x.name)).length + 1; p.name = name?.trim() || `Path ${n}`;
    if (st.activeId === id) st.activeId = null;   // the next pen click starts a new Work Path
    this.pen.reset(); this.doc.commit('Save path'); this.markDirty(); this.emit();
  }
  newPath() { this.doc.paths.activeId = null; this.pen.reset(); this.emit(); }

  bucketFill(p: Pt) {
    const doc = this.doc, L = doc.active;
    if (!L || L.locked) { this.message('Select an unlocked layer to fill.', 'info'); return; }
    if (L.kind === 'text' || L.kind === 'shape') doc.rasterize(L);
    if (L.kind === 'group' || L.kind === 'adjust') { this.message('Pick a pixel layer to fill.', 'info'); return; }
    const local = docToLocal(L, L.canvas.width, L.canvas.height, p);
    const seed = wandMask(L.canvas.getContext('2d')!.getImageData(0, 0, L.canvas.width, L.canvas.height).data, L.canvas.width, L.canvas.height,
      Math.floor(local.x), Math.floor(local.y), this.opt.tolerance, true);
    if (maskIsEmpty(seed)) return;
    const target = doc.sel ? combineMask(seed, this.selectionToLayerMask(L), 'intersect') : seed;
    const c = makeCanvas(L.canvas.width, L.canvas.height), x = c.getContext('2d')!;
    x.fillStyle = this.opt.fg; x.fillRect(0, 0, c.width, c.height);
    x.globalCompositeOperation = 'destination-in'; x.drawImage(maskToCanvas(target), 0, 0);
    L.canvas.getContext('2d')!.drawImage(c, 0, 0);
    doc.bump(L); doc.commit('Fill'); this.markDirty(); this.emit();
  }

  /* ------------------------------------------------------- free transform */
  /** Enters the modal Free Transform state (Ctrl+T). */
  beginTransform() {
    const L = this.doc.active;
    if (!L || L.kind === 'group' || L.kind === 'adjust') { this.message('Select a layer to transform.', 'info'); return; }
    this.xf = { layerId: L.id, origXf: { cx: L.cx, cy: L.cy, sx: L.sx, sy: L.sy, rot: L.rot } };
    this.setTool('move'); this.emit();
  }
  /** Applies the modal transform (Enter / ✓). */
  commitTransform() {
    if (!this.xf) return;
    this.xf = null; this.doc.commit('Transform'); this.markDirty(); this.emit();
  }
  /** Cancels the modal transform and restores the original placement (Esc). */
  cancelTransform() {
    const xf = this.xf; if (!xf) return;
    const L = this.doc.byId(xf.layerId);
    if (L) { L.cx = xf.origXf.cx; L.cy = xf.origXf.cy; L.sx = xf.origXf.sx; L.sy = xf.origXf.sy; L.rot = xf.origXf.rot; this.doc.touch(); }
    this.xf = null; this.emit();
  }
  /** Numeric transform fields (options bar). */
  setXf(patch: Partial<Xf0>) {
    const L = this.doc.active; if (!L) return;
    Object.assign(L, patch); this.doc.touch(); this.markDirty(); this.emit();
  }
  get inTransform() { return this.xf !== null; }

  /* ---------------------------------------------------- groups / multi-select */
  /** Selects several layers: click = replace, ctrl = toggle, shift = range in panel order. */
  /** The ids plus every layer linked to any of them (Layer > Link Layers). */
  withLinked(ids: string[]): string[] {
    const out = new Set(ids), links = new Set(ids.map(id => this.doc.byId(id)?.link).filter((x): x is string => Boolean(x)));
    if (links.size) for (const l of this.doc.layers) if (l.link && links.has(l.link)) out.add(l.id);
    return [...out];
  }
  selectLayers(ids: string[], mode: 'replace' | 'toggle' | 'range' = 'replace') {
    const valid = ids.filter(id => this.doc.byId(id));
    if (!valid.length) return;
    if (valid[valid.length - 1] !== this.doc.activeId) { this.maskEdit = false; this.maskEditFilter = false; this.vmaskEditId = null; }
    if (mode === 'replace') { this.selectedIds = new Set(this.withLinked(valid)); this.doc.activeId = valid[valid.length - 1]; }
    else if (mode === 'toggle') {
      for (const id of valid) {
        const group = this.withLinked([id]);
        if (this.selectedIds.has(id)) { if (this.selectedIds.size > group.length) for (const g of group) this.selectedIds.delete(g); }   // the last group stays selected
        else for (const g of group) this.selectedIds.add(g);
      }
      if (!this.selectedIds.size) this.selectedIds.add(valid[0]);
      if (!this.selectedIds.has(this.doc.activeId ?? '')) this.doc.activeId = [...this.selectedIds].pop() ?? null;
    } else {
      const order = this.doc.layers.map(l => l.id);
      const a = order.indexOf(this.doc.activeId ?? valid[0]), b = order.indexOf(valid[0]);
      if (a >= 0 && b >= 0) {
        const [lo, hi] = a < b ? [a, b] : [b, a];
        this.selectedIds = new Set(order.slice(lo, hi + 1));
      }
    }
    this.emit();
  }
  /** The layers the next bulk operation applies to. */
  get targetIds(): string[] {
    const ids = [...this.selectedIds].filter(id => this.doc.byId(id));
    if (ids.length) return ids;
    return this.doc.activeId ? [this.doc.activeId] : [];
  }
  clearLayerSelection() { this.selectedIds = new Set(); this.emit(); }
  groupSelected() {
    const ids = this.targetIds;
    if (ids.length < 1) { this.message('Select layers to group.', 'info'); return; }
    this.change(() => { this.doc.groupLayers(ids); }, 'Group layers');
  }
  ungroupSelected() {
    const L = this.doc.active; if (!L || L.kind !== 'group') return;
    this.change(() => { this.doc.ungroup(L.id); }, 'Ungroup');
  }
  /** Aligns the selected layers within their combined bounds. */
  alignLayers(mode: string) {
    const metas = this.targetIds.map(id => layerBoundsOf(this.boundsMetas(), id)).filter(Boolean) as BoundsMeta[];
    const off = alignOffsets(metas, mode);
    if (!Object.keys(off).length) { this.message('Select two or more layers to align.', 'info'); return; }
    this.change(() => {
      for (const [id, d] of Object.entries(off)) { const L = this.doc.byId(id); if (L) { L.cx += d.dx; L.cy += d.dy; } }
    }, 'Align layers');
  }
  distributeEdges(mode: 'top' | 'centerV' | 'bottom' | 'left' | 'centerH' | 'right') {
    const metas = this.targetIds.map(id => layerBoundsOf(this.boundsMetas(), id)).filter(Boolean) as BoundsMeta[];
    const off = distributeByEdge(metas, mode);
    if (!Object.keys(off).length) { this.message(metas.length < 3 ? 'Select three or more layers to distribute.' : 'Those layers are already evenly spaced.', 'info'); return; }
    this.change(() => { for (const [id, d] of Object.entries(off)) { const L = this.doc.byId(id); if (L) { L.cx += d.dx; L.cy += d.dy; } } }, 'Distribute layers');
  }
  /** Layer-style clipboard (the effects list and shadow/outline of one layer). */
  private styleClip: { effects: Layer['effects'] } | null = null;
  copyLayerStyle() { const L = this.doc.active; if (!L) return; this.styleClip = { effects: L.effects.map(cloneEffect) }; this.message('Layer style copied.', 'info'); }
  /** Edit > Purge > Clipboard: forgets the copied layer style and overwrites the system clipboard with empty text. */
  async purgeClipboard(): Promise<boolean> { this.styleClip = null; try { await navigator.clipboard.writeText(''); return true; } catch { return false; } }
  hasLayerStyleClip() { return this.styleClip !== null; }
  pasteLayerStyle() {
    if (!this.styleClip) { this.message('Copy a layer style first.', 'info'); return; }
    const clip = this.styleClip, ids = this.targetIds.filter(id => this.doc.byId(id)?.kind !== 'group');
    this.change(() => { for (const id of ids) { const L = this.doc.byId(id)!; L.effects = clip.effects.map(cloneEffect); } }, 'Paste layer style');
  }
  /** Window > Styles: put a saved set of effects on the selected layers (one undo step). */
  applyStyleEffects(effects: LayerEffect[], name: string) {
    const ids = this.targetIds.filter(id => this.doc.byId(id)?.kind !== 'group'); if (!ids.length) { this.message('Select a layer first.', 'info'); return; }
    this.change(() => { for (const id of ids) this.doc.byId(id)!.effects = effects.map(cloneEffect); }, `Apply style: ${name}`);
  }
  clearLayerStyle() { const L = this.doc.active; if (!L) return; this.change(() => { L.effects = createDefaultEffects(); }, 'Clear layer style'); }
  private hiddenFx = new WeakMap<object, boolean[]>();
  hideAllEffects() {
    const L = this.doc.active; if (!L) return;
    const on = L.effects.some(e => e.enabled), prior = this.hiddenFx.get(L);
    if (!on && !prior) { this.message('This layer has no layer styles turned on.', 'info'); return; }
    this.change(() => { if (on) { this.hiddenFx.set(L, L.effects.map(e => e.enabled)); for (const e of L.effects) e.enabled = false; } else if (prior) { L.effects.forEach((e, i) => { e.enabled = prior[i] ?? false; }); this.hiddenFx.delete(L); } }, on ? 'Hide all effects' : 'Show all effects');
  }
  deleteHiddenLayers() {
    const hidden = this.doc.layers.filter(l => !l.visible && l.kind !== 'group');
    if (!hidden.length) { this.message('There are no hidden layers.', 'info'); return; }
    this.change(() => { for (const l of hidden) this.doc.remove(l.id); }, 'Delete hidden layers');
  }
  toggleSelectedVisibility() { const ids = this.targetIds; if (!ids.length) return; const anyOn = ids.some(id => this.doc.byId(id)?.visible); this.change(() => { for (const id of ids) { const L = this.doc.byId(id); if (L) L.visible = !anyOn; } }, anyOn ? 'Hide layers' : 'Show layers'); }
  /** Reverses the stacking order of the selected layers among the positions they occupy. */
  reverseSelectedOrder() {
    const ids = this.targetIds; if (ids.length < 2) { this.message('Select two or more layers to reverse.', 'info'); return; }
    this.change(() => {
      const pos = ids.map(id => this.doc.layers.findIndex(l => l.id === id)).sort((a, b) => a - b), items = pos.map(i => this.doc.layers[i]).reverse();
      pos.forEach((p, k) => { this.doc.layers[p] = items[k]; });
    }, 'Reverse layer order');
  }
  rasterizeAll() { const t = this.doc.layers.filter(l => l.kind === 'text' || l.kind === 'shape'); if (!t.length) { this.message('No text or shape layers to rasterize.', 'info'); return; } this.change(() => { for (const l of t) this.doc.rasterize(l); }, 'Rasterize all layers'); }
  toggleMask() { const L = this.doc.active; if (!L?.mask) { this.message('This layer has no mask.', 'info'); return; } this.change(() => { L.maskOn = !L.maskOn; }, L.maskOn ? 'Disable layer mask' : 'Enable layer mask'); }
  distributeLayers(axis: 'h' | 'v') {
    const metas = this.targetIds.map(id => layerBoundsOf(this.boundsMetas(), id)).filter(Boolean) as BoundsMeta[];
    const off = distributeOffsets(metas, axis);
    if (!Object.keys(off).length) { this.message('Select three or more layers to distribute.', 'info'); return; }
    this.change(() => {
      for (const [id, d] of Object.entries(off)) { const L = this.doc.byId(id); if (L) { L.cx += d.dx; L.cy += d.dy; } }
    }, 'Distribute layers');
  }
  /** Merges all selected layers into one paint layer (Ctrl+E with a multi-selection). */
  mergeSelected() {
    const ids = this.targetIds.filter(id => { const L = this.doc.byId(id); return L && L.kind !== 'group' && L.kind !== 'adjust'; });
    if (ids.length < 2) { if (this.doc.activeId) { this.doc.mergeDown(this.doc.activeId); this.doc.commit('Merge down'); this.markDirty(); this.emit(); } return; }
    const c = makeCanvas(this.doc.w, this.doc.h), x = c.getContext('2d')!;
    const ordered = this.doc.layers.filter(l => ids.includes(l.id));
    for (const L of ordered) if (L.visible && L.kind !== 'group') this.doc.drawLayerTo(x, L);
    const name = ordered.map(l => l.name).slice(0, 3).join(' + ') + (ordered.length > 3 ? '…' : '');
    this.change(() => {
      const first = this.doc.layers.indexOf(ordered[0]);
      for (const L of ordered) { this.doc.layers = this.doc.layers.filter(l => l.id !== L.id); }
      const M = this.doc.addPaint(name);
      M.canvas.getContext('2d')!.drawImage(c, 0, 0);
      this.doc.layers = this.doc.layers.filter(l => l.id !== M.id);
      this.doc.layers.splice(Math.max(0, first), 0, M);
      this.doc.activeId = M.id;
      this.selectedIds = new Set([M.id]);
    }, 'Merge layers');
  }
  /** Toggles the clipping mask on the active layer (clips it to the layer below). */
  toggleClip() {
    const L = this.doc.active; if (!L) return;
    const i = this.doc.layers.indexOf(L);
    if (!L.clip && i <= 0) { this.message('A clipping mask needs a layer below to clip to.', 'info'); return; }
    this.change(() => { L.clip = !L.clip; }, L.clip ? 'Release clipping mask' : 'Clipping mask');
  }
  /** Checks if a mask is empty (all zeros). */
  isMaskEmpty(mask: Mask | null): boolean { return !mask || maskIsEmpty(mask); }
}

interface Xf0 { cx: number; cy: number; sx: number; sy: number; rot: number }
function yy0(m: Mask, x: number, y: number) { return x < 0 || y < 0 || x >= m.w || y >= m.h || m.data[y * m.w + x] <= 127; }
