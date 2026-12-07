/** Editable project file (.lasproj): plain JSON with every layer's pixels as PNG. Not a PSD. */
import { cleanSlices } from './slices.ts';
import { sanitizeDataSets } from './dataSets.ts';
import { sanitizeScale, sanitizeLog } from './measure.ts';
import { sanitizeComps } from './layerComps.ts';
import { EditorDoc, type Layer, makeCanvas, newId } from './doc';
import { maskToCanvas } from './doc';
import { alphaToMask } from './pixels';
import { normalizeParents } from './groups';
import type { LayerMeta } from './types';
import { cubeFromB64, cubeToB64, getLut, registerLut } from './tone.ts';
import { registerSource, getSource, cleanOps } from './smartObject';

const VERSION = 1;
interface FileLayer { meta: LayerMeta; png: string; mask?: string; fmask?: string }
interface FileDoc { smartSources?: Record<string, { png: string; docJson?: string }>; luts?: Record<string, { size: number; b64: string }>; app: 'local-ai-image-studio'; version: number; name: string; w: number; h: number; bg: string | null; activeIndex: number; layers: FileLayer[]; paths?: unknown; notes?: unknown; slices?: unknown; meta?: unknown; dataSets?: unknown; measureScale?: unknown; measureLog?: unknown; comps?: unknown; alpha?: { id: string; name: string; png: string }[] }

/** Saves only the given layers (a smart object's contents made from a group or a text layer). The layers keep their order and parents. */
export function serializeLayers(doc: EditorDoc, ids: Set<string>, name: string, activeId: string | null): string {
  return serializeProject(doc, ids, name, activeId);
}
export function serializeProject(doc: EditorDoc, only?: Set<string>, nameOverride?: string, activeOverride?: string | null): string {
  const src = only ? doc.layers.filter(l => only.has(l.id)) : doc.layers;
  const layers: FileLayer[] = src.map(L => {
    const { canvas: _c, mask: _m, pixRev: _p, maskRev: _r, fmask: _fm, fmaskRev: _fr, ...meta } = L;   // eslint-disable-line @typescript-eslint/no-unused-vars
    return { meta: JSON.parse(JSON.stringify(meta)), png: L.canvas.toDataURL('image/png'), mask: L.mask ? maskToCanvas(L.mask).toDataURL('image/png') : undefined, fmask: L.fmask ? maskToCanvas(L.fmask).toDataURL('image/png') : undefined };
  });
  const f: FileDoc = { app: 'local-ai-image-studio', version: VERSION, name: nameOverride ?? doc.name, w: doc.w, h: doc.h, bg: only ? null : doc.bg, activeIndex: Math.max(0, src.findIndex(l => l.id === (only ? activeOverride ?? null : doc.activeId))), layers, paths: doc.paths, notes: doc.notes, slices: doc.slices, meta: doc.meta, dataSets: doc.dataSets.length ? doc.dataSets : undefined, comps: doc.comps.length ? doc.comps : undefined, measureScale: doc.measureScale ?? undefined, measureLog: doc.measureLog.length ? doc.measureLog : undefined, alpha: doc.alpha.map(a => ({ id: a.id, name: a.name, png: maskToCanvas(a.mask).toDataURL('image/png') })) };
  const luts: Record<string, { size: number; b64: string }> = {};   // Color Lookup tables used by adjustment layers travel with the project
  const sources: Record<string, { png: string; docJson?: string }> = {};   // smart object originals travel with the project
  for (const L of src) { const sid = L.so?.src, so = sid ? getSource(sid) : undefined; if (sid && so && !sources[sid]) sources[sid] = { png: so.canvas.toDataURL('image/png'), ...(so.docJson ? { docJson: so.docJson } : {}) }; }
  if (Object.keys(sources).length) f.smartSources = sources;
  for (const L of src) { const id = L.adjust?.lookup?.id; const cube = id ? getLut(id) : undefined; if (id && cube && !luts[id]) luts[id] = cubeToB64(cube); }
  if (Object.keys(luts).length) f.luts = luts;
  return JSON.stringify(f);
}

const loadImg = (src: string) => new Promise<HTMLImageElement>((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => rej(new Error('A layer image inside the project is damaged.')); i.src = src; });

export async function parseProject(json: string): Promise<EditorDoc> {
  let f: FileDoc;
  try { f = JSON.parse(json); } catch { throw new Error('This file is not a valid editor project.'); }
  if (!f || f.app !== 'local-ai-image-studio' || !Array.isArray(f.layers)) throw new Error('This file is not an editor project from this app.');
  if (f.version > VERSION) throw new Error('This project was saved by a newer version of the app.');
  if (f.luts && typeof f.luts === 'object') for (const [id, o] of Object.entries(f.luts)) { try { registerLut(cubeFromB64(o), id); } catch { /* a damaged table is skipped; the layer then shows the picture unchanged */ } }
  if (f.smartSources && typeof f.smartSources === 'object') for (const [id, o] of Object.entries(f.smartSources)) {
    if (!o || typeof o.png !== 'string') continue;
    try { const im = await loadImg(o.png), c = makeCanvas(im.naturalWidth, im.naturalHeight); c.getContext('2d')!.drawImage(im, 0, 0); registerSource({ canvas: c, ...(typeof o.docJson === 'string' ? { docJson: o.docJson } : {}) }, id); } catch { /* a damaged original: the layer keeps its pixels but cannot be edited or replaced */ }
  }
  const doc = new EditorDoc(f.w, f.h, f.bg);
  doc.name = f.name || 'Project';
  // defensive: drop parent references to missing layers (older files have none at all)
  const fixedParents = new Map(normalizeParents(f.layers.map(fl => ({ id: fl.meta.id, parent: (fl.meta.parent ?? null) as string | null, kind: fl.meta.kind, name: fl.meta.name, visible: fl.meta.visible, cx: fl.meta.cx, cy: fl.meta.cy }))).map(t => [t.id, t.parent]));
  for (const fl of f.layers) {
    const img = await loadImg(fl.png);
    const canvas = makeCanvas(img.naturalWidth, img.naturalHeight);
    canvas.getContext('2d')!.drawImage(img, 0, 0);
    let mask = null;
    if (fl.mask) {
      const mi = await loadImg(fl.mask), mc = makeCanvas(mi.naturalWidth, mi.naturalHeight), x = mc.getContext('2d')!;
      x.drawImage(mi, 0, 0); const d = x.getImageData(0, 0, mc.width, mc.height);
      mask = alphaToMask(d.data, mc.width, mc.height);
    }
    let fmask = null;
    if (fl.fmask) { const fi = await loadImg(fl.fmask), fc = makeCanvas(fi.naturalWidth, fi.naturalHeight), fx = fc.getContext('2d')!; fx.drawImage(fi, 0, 0); fmask = alphaToMask(fx.getImageData(0, 0, fc.width, fc.height).data, fc.width, fc.height); }
    if (fl.meta.so) fl.meta.so = { ...fl.meta.so, ops: cleanOps(fl.meta.so.ops) };
    const L: Layer = { ...fl.meta, fmask, fmaskRev: Math.floor(Math.random() * 1e9), parent: fixedParents.get(fl.meta.id) ?? null, id: fl.meta.id || newId(), canvas, mask, pixRev: Math.floor(Math.random() * 1e9), maskRev: Math.floor(Math.random() * 1e9) };
    doc.layers.push(L);
  }
  doc.activeId = doc.layers[Math.max(0, Math.min(doc.layers.length - 1, f.activeIndex))]?.id ?? null;
  const fp = f.paths as { paths?: unknown; activeId?: unknown } | undefined;
  if (f.meta && typeof f.meta === 'object') { const m = f.meta as Record<string, unknown>; for (const k of ['title', 'author', 'copyright', 'description'] as const) if (typeof m[k] === 'string') doc.meta[k] = (m[k] as string).slice(0, 2000); }
  if (Array.isArray(f.notes)) doc.notes = (f.notes as { id?: unknown; x?: unknown; y?: unknown; text?: unknown }[]).filter(n => typeof n.x === 'number' && typeof n.y === 'number').map((n, i) => ({ id: typeof n.id === 'string' ? n.id : `n${i}`, x: n.x as number, y: n.y as number, text: typeof n.text === 'string' ? n.text : '' }));
  doc.slices = cleanSlices(f.slices, doc.w, doc.h);
  doc.dataSets = sanitizeDataSets(f.dataSets); doc.measureScale = sanitizeScale(f.measureScale); doc.measureLog = sanitizeLog(f.measureLog); doc.comps = sanitizeComps(f.comps);
  if (fp && Array.isArray(fp.paths)) doc.paths = { paths: fp.paths as never, activeId: typeof fp.activeId === 'string' ? fp.activeId : null };
  if (Array.isArray(f.alpha)) for (const a of f.alpha) {
    if (!a || typeof a.png !== 'string') continue;
    try { const mi = await loadImg(a.png), mc = makeCanvas(mi.naturalWidth, mi.naturalHeight), x = mc.getContext('2d')!; x.drawImage(mi, 0, 0); doc.alpha.push({ id: String(a.id || newId()), name: String(a.name || 'Alpha'), mask: alphaToMask(x.getImageData(0, 0, mc.width, mc.height).data, mc.width, mc.height) }); } catch { /* skip a damaged channel */ }
  }
  doc.resetHistory('Opened project');
  return doc;
}
