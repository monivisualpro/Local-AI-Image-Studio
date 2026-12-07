/**
 * PSD (.psd) import and export, built on the MIT-licensed ag-psd library (bundled, works offline).
 * Layers keep their name, opacity, visibility, blend mode, clipping, masks and group nesting. Pixels are written
 * as they look in the document (layer styles and text are baked in); simple adjustment layers stay adjustment layers.
 * Anything that cannot be carried over is listed in `notes` so the caller can tell the person.
 */
import { readPsd, writePsd, type Layer as PsdLayer } from 'ag-psd';
import { BLEND_TO_PSD, PSD_TO_BLEND, adjustToPsd, adjustFromPsd } from './psdMap';
import { EditorDoc, makeCanvas, layerMaskCanvas, type Layer } from './doc';
import { newMask } from './pixels';
import { pathToPsd, psdToPath } from './psdPaths';
import { pathLayerToDoc, pathDocToLayer, rectPath, type LayerXf } from './fillMask';

export { BLEND_TO_PSD, PSD_TO_BLEND, adjustToPsd, adjustFromPsd };

const ctx = (c: HTMLCanvasElement) => c.getContext('2d', { willReadFrequently: true }) as CanvasRenderingContext2D;

/** The layer as it appears in the document, without its mask, opacity or blend mode (those are written separately). */
function rasterise(doc: EditorDoc, L: Layer): HTMLCanvasElement {
  const c = makeCanvas(doc.w, doc.h);
  doc.drawLayerTo(ctx(c), { ...L, opacity: 1, fillOpacity: L.fillOpacity ?? 1, blend: 'normal', maskOn: false, shadow: { ...L.shadow, on: L.shadow.on } });
  return c;
}
/** The layer's mask in document space as a grey canvas (white = visible). */
function maskCanvas(doc: EditorDoc, L: Layer): HTMLCanvasElement {
  let a: HTMLCanvasElement;
  if (L.kind === 'adjust' && L.mask) { a = makeCanvas(doc.w, doc.h); ctx(a).drawImage(layerMaskCanvas(L)!, 0, 0, doc.w, doc.h); }   // adjustment masks are stretched over the document
  else {
  const white = makeCanvas(L.canvas.width, L.canvas.height); const x = ctx(white); x.fillStyle = '#fff'; x.fillRect(0, 0, white.width, white.height);
  const probe: Layer = { ...L, kind: 'paint', canvas: white, opacity: 1, fillOpacity: 1, blend: 'normal', maskOn: true, adj: { brightness: 1, contrast: 1, saturation: 1, hue: 0, blur: 0 }, outline: { ...L.outline, on: false }, shadow: { ...L.shadow, on: false }, effects: [], pixRev: L.pixRev + 7919, maskRev: L.maskRev };
  a = makeCanvas(doc.w, doc.h); doc.drawLayerTo(ctx(a), probe);
  }
  const src = ctx(a).getImageData(0, 0, doc.w, doc.h), out = makeCanvas(doc.w, doc.h), o = ctx(out), dst = o.createImageData(doc.w, doc.h);
  for (let i = 0; i < src.data.length; i += 4) { const v = src.data[i + 3]; dst.data[i] = dst.data[i + 1] = dst.data[i + 2] = v; dst.data[i + 3] = 255; }
  o.putImageData(dst, 0, 0); return out;
}

/** The frame a layer's vector mask path lives in (see EditorController.layerXf). */
function frameOf(doc: EditorDoc, L: Layer): LayerXf {
  if (L.maskXf) return L.maskXf;
  return L.kind === 'adjust' || L.kind === 'group' ? { cx: doc.w / 2, cy: doc.h / 2, sx: 1, sy: 1, rot: 0, cw: doc.w, ch: doc.h } : { cx: L.cx, cy: L.cy, sx: L.sx, sy: L.sy, rot: L.rot, cw: L.canvas.width, ch: L.canvas.height };
}
/** A real PSD vector mask for the layer (document-pixel coordinates), or null when there is none. */
export function vectorMaskFor(doc: EditorDoc, L: Layer): { paths: ReturnType<typeof pathToPsd>; fillStartsWithAllPixels: boolean; disable: boolean; notLink: boolean } | null {
  if (!L.vmask) return null;
  const paths = L.vmask.path ? pathToPsd(pathLayerToDoc(L.vmask.path, frameOf(doc, L))) : [];
  return { paths, fillStartsWithAllPixels: false, disable: !L.vmask.on, notLink: Boolean(L.maskXf) };
}

export interface PsdResult { bytes: Uint8Array; notes: string[] }

export function exportPsd(doc: EditorDoc): PsdResult {
  const notes: string[] = [];
  const build = (parent: string | null): PsdLayer[] => {
    const out: PsdLayer[] = [];
    for (const L of doc.layers.filter(l => (l.parent ?? null) === parent)) {
      const base: PsdLayer = { name: L.name, opacity: L.opacity, hidden: !L.visible, blendMode: BLEND_TO_PSD[L.blend] ?? 'normal', clipping: L.clip };
      if (L.kind === 'group') { const g: PsdLayer = { ...base, blendMode: L.blend === 'normal' ? 'pass through' : base.blendMode, children: build(L.id), opened: true }; const vm = vectorMaskFor(doc, L); if (vm) g.vectorMask = vm; out.push(g); continue; }
      if (L.kind === 'adjust') {
        const adj = L.adjust ? adjustToPsd(L.adjust) : null;
        if (!adj) { notes.push(`Adjustment layer "${L.name}" has no PSD equivalent and was not written.`); continue; }
        const pl: PsdLayer = { ...base, adjustment: adj }; const avm = vectorMaskFor(doc, L); if (avm) pl.vectorMask = avm;
        if (L.mask) pl.mask = { canvas: maskCanvas(doc, L), left: 0, top: 0, right: doc.w, bottom: doc.h, defaultColor: 0 };
        out.push(pl); continue;
      }
      if (L.kind === 'fill' && L.fill) notes.push(`Fill layer "${L.name}" was written as pixels (not an editable fill layer).`);
      if (L.maskProps) notes.push(`Mask Density/Feather on "${L.name}" was applied to the exported mask.`);
      if (L.kind === 'text') notes.push(`Text layer "${L.name}" was written as pixels (not editable as text in other editors).`);
      if (L.effects.some(e => e.enabled !== false)) notes.push(`Layer styles on "${L.name}" were baked into its pixels.`);
      if (L.smartFx && L.smartFx.on && L.smartFx.filters.some(f => f.on)) notes.push(`Smart filters on "${L.name}" were baked into its pixels (PSD smart filters are not written).`);
      const pl: PsdLayer = { ...base, canvas: rasterise(doc, { ...L, vmask: undefined }), left: 0, top: 0, right: doc.w, bottom: doc.h };
      const vm = vectorMaskFor(doc, L); if (vm) pl.vectorMask = vm;
      if (L.mask) pl.mask = { canvas: maskCanvas(doc, L), left: 0, top: 0, right: doc.w, bottom: doc.h, defaultColor: 0 };
      out.push(pl);
    }
    return out;
  };
  const children = build(null);
  const psd = { width: doc.w, height: doc.h, canvas: doc.flatten(true), children };
  const buf = writePsd(psd as never, { generateThumbnail: true, trimImageData: true });
  return { bytes: new Uint8Array(buf), notes: [...new Set(notes)] };
}

export interface PsdImport { doc: EditorDoc; notes: string[] }

export function importPsd(data: ArrayBuffer | Uint8Array, name = 'PSD file'): PsdImport {
  const bytes = data instanceof Uint8Array ? data : new Uint8Array(data);
  const psd = readPsd(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer, { skipThumbnail: true });
  const notes: string[] = [];
  const doc = new EditorDoc(psd.width, psd.height, null); doc.name = name;
  if (psd.colorMode !== undefined && psd.colorMode !== 3) notes.push('This file is not RGB; colours were converted to RGB by the reader.');
  if (psd.bitsPerChannel && psd.bitsPerChannel !== 8) notes.push(`${psd.bitsPerChannel}-bit channels were reduced to 8-bit.`);
  const add = (list: PsdLayer[], parent: string | null) => {
    for (const pl of list) {   // PSD lists layers bottom to top, the same order as doc.layers
      const nm = pl.name || 'Layer';
      const blend = pl.blendMode ? (PSD_TO_BLEND[pl.blendMode] ?? (notes.push(`Blend mode "${pl.blendMode}" on "${nm}" is not supported and became Normal.`), 'normal')) : 'normal';
      let L: Layer | null = null;
      if (pl.children) { L = doc.addGroup(nm); L.parent = parent; add(pl.children, L.id); }
      else if (pl.adjustment) {
        const p = adjustFromPsd(pl.adjustment);
        if (!p) { notes.push(`Adjustment layer "${nm}" (${pl.adjustment.type}) has no equivalent here and was skipped.`); continue; }
        L = doc.addAdjust(p, nm); L.parent = parent;
      } else if (pl.canvas && pl.canvas.width > 0 && pl.canvas.height > 0) {
        const c = makeCanvas(pl.canvas.width, pl.canvas.height); ctx(c).drawImage(pl.canvas, 0, 0);
        L = doc.addImage(c, nm, 'paint', false); L.parent = parent;
        L.cx = (pl.left ?? 0) + c.width / 2; L.cy = (pl.top ?? 0) + c.height / 2;
      } else { notes.push(`Layer "${nm}" has no pixels and was skipped.`); continue; }
      L.opacity = pl.opacity ?? 1; L.visible = !pl.hidden; L.blend = blend; L.clip = Boolean(pl.clipping);
      const m = pl.mask;
      if (m && m.canvas && L.kind !== 'group') {
        const cw = L.kind === 'adjust' ? psd.width : L.canvas.width, ch = L.kind === 'adjust' ? psd.height : L.canvas.height;
        const ox = L.kind === 'adjust' ? 0 : (pl.left ?? 0), oy = L.kind === 'adjust' ? 0 : (pl.top ?? 0);
        const mk = newMask(cw, ch, m.defaultColor ?? 255), mx = ctx(m.canvas).getImageData(0, 0, m.canvas.width, m.canvas.height);
        const ml = m.left ?? 0, mt = m.top ?? 0;
        for (let y = 0; y < ch; y++) for (let x = 0; x < cw; x++) {
          const mxp = ox + x - ml, myp = oy + y - mt;
          if (mxp >= 0 && myp >= 0 && mxp < m.canvas.width && myp < m.canvas.height) mk.data[y * cw + x] = mx.data[(myp * m.canvas.width + mxp) * 4];
        }
        L.mask = mk; L.maskOn = !m.disabled;
      }
      if (pl.vectorMask) {
        const vm = pl.vectorMask, { path, unsupported } = psdToPath(vm.paths as never);
        const ds = L.kind === 'adjust' || L.kind === 'group', cw = ds ? doc.w : L.canvas.width, ch = ds ? doc.h : L.canvas.height;
        const xf: LayerXf = ds ? { cx: doc.w / 2, cy: doc.h / 2, sx: 1, sy: 1, rot: 0, cw, ch } : { cx: L.cx, cy: L.cy, sx: 1, sy: 1, rot: 0, cw, ch };
        // no shapes: "hide all" normally, "reveal all" when the file says the mask starts with every pixel
        L.vmask = { path: path.subs.length ? pathDocToLayer(path, xf) : vm.fillStartsWithAllPixels ? rectPath(cw, ch) : null, on: !vm.disable };
        if (unsupported.length) notes.push(`Vector mask on "${nm}" uses path operations (${unsupported.join(', ')}) that are not supported; its shapes were combined.`);
        if (vm.invert) notes.push(`Vector mask on "${nm}" is inverted in other editors; the inversion was not imported.`);
      }
      if (pl.effects) notes.push(`Layer styles on "${nm}" were not imported (the pixels keep their look only if the file stores them baked).`);
      if (pl.text) notes.push(`Text layer "${nm}" was imported as pixels, not editable text.`);
    }
  };
  if (psd.children && psd.children.length) add(psd.children, null);
  else if (psd.canvas) { doc.addCover(psd.canvas, 'Background'); }
  if (!doc.layers.length) throw new Error('This PSD file has no readable layers or image.');
  doc.activeId = doc.layers[doc.layers.length - 1].id;
  doc.resetHistory('Opened PSD');
  return { doc, notes: [...new Set(notes)] };
}
