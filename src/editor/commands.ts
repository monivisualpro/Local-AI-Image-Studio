/**
 * Centralised command + keyboard-shortcut engine for the editor.
 * Every menu item, toolbar button, contextual-bar action and key press runs the
 * SAME CommandDef, so behaviour can never diverge between entry points.
 * Pure module (storage injected) so it is unit-testable in Node.
 */

import { fileToDataUrl, loadImage } from '../utils/images';
import type { CatalogModel, GenParams, StudioApi } from '../types/studio';
import { studio, imageUrl } from '../services/studio';
import type { EditorController } from './controller';
import { EditorDoc } from './doc';
import { makeCanvas } from './doc';
import { alphaToMask, cloneMask, invertMask, maskBounds, newMask, type Mask } from './pixels';
import { cropMask, inpaintMasks, planInpaint } from './inpaint';
import { getRemover, getSam } from './vision';
import { exportSlicesZip } from './exportImage';
import { setTheme } from '../theme';
import { fillRegion, maskToPng, softMask } from './regionFill';
import type { Rgba, SamPrompt } from './segmentation';
import { serializeProject } from './project';
import { ADJUST_KINDS } from './adjustKinds';

/** Opens a file chooser for a 3D .cube table and hands the parsed table to `done`. */
export function pickCube(ctl: { message: (t: string, k?: 'info' | 'ok' | 'error') => void }, done: (name: string, cube: ReturnType<typeof parseCube>) => void) {
  const i = document.createElement('input'); i.type = 'file'; i.accept = '.cube';
  i.onchange = async () => { const f = i.files?.[0]; if (!f) return; try { done(f.name, parseCube(await f.text())); } catch (e) { ctl.message(e instanceof Error ? e.message : 'Could not read that .cube file.', 'error'); } };
  i.click();
}
import { skew as skewOp, distort as distortOp, perspective as perspectiveOp, warp as warpOp } from './transformOps';
import { FILTER_DEFS } from './filterRegistry';
import { defringe, removeMatte } from './matte';
import { applyCube, parseCube, replaceColor, shadowsHighlights } from './tone';
import { autoTone, autoContrast, autoColor, equalize } from './algo/autoTone';
import { ui } from './uiState';
import { moreDefs } from './commandsMore';
import { layerDefs } from './commandsLayers';
import { dataDefs } from './commandsData';
import { batchDefs } from './commandsBatch';
import { measureDefs } from './commandsMeasure';
import { extraDefs } from './commandsExtra';
import { typeDefs } from './commandsType';
import { TOOL_DEFS, groupTools, toolForKey } from './toolRegistry';
import { CommandRegistry, LocalShortcutStorage, type CommandDef } from './commandRegistry';
export * from './commandRegistry';

/* -------------------------------------------------------------------------------------------- */
/* Default commands and their run bodies                                                    */
/* -------------------------------------------------------------------------------------------- */


/** One command per tool, one per shortcut letter (activates the group's remembered tool) and one per Shift+letter (cycles the group). */
export function toolCommands(ctl: EditorController): CommandDef[] {
  const defs: CommandDef[] = [];
  for (const t of TOOL_DEFS) {
    if (t.status === 'unavailable' || String(t.id).startsWith('x-') || t.id === 'colorRange') continue;
    defs.push({ id: `tool-${t.id}`, title: t.name, category: 'Tool', run: () => { ctl.setTool(t.id as never); } });
  }
  // legacy ids used by the Path menu
  defs.push({ id: 'tool-pen-add', title: 'Add Anchor Point Tool', category: 'Tool', run: () => { ctl.setTool('penadd'); } });
  defs.push({ id: 'tool-pen-delete', title: 'Delete Anchor Point Tool', category: 'Tool', run: () => { ctl.setTool('pendel'); } });
  defs.push({ id: 'tool-pen-convert', title: 'Convert Point Tool', category: 'Tool', run: () => { ctl.setTool('penconv'); } });
  const letters = [...new Set(TOOL_DEFS.filter(t => t.key && t.status !== 'unavailable' && !String(t.id).startsWith('x-')).map(t => t.key))];
  for (const key of letters) {
    const names = groupTools(TOOL_DEFS.find(t => t.key === key && t.status !== 'unavailable')!.group).filter(t => t.key === key).map(t => t.name).join(' / ');
    defs.push({ id: `tool-key-${key}`, title: names, category: 'Tool', keys: [key], run: () => { const id = toolForKey(key, false, ctl.tool, ctl.lastInGroup); if (id) ctl.setTool(id as never); } });
    defs.push({ id: `tool-cycle-${key}`, title: `Cycle: ${names}`, category: 'Tool', keys: [`Shift+${key}`], run: () => { const id = toolForKey(key, true, ctl.tool, ctl.lastInGroup); if (id) ctl.setTool(id as never); } });
  }
  return defs;
}

type C = EditorController;

/** Minimal stand-in for the editor controller, enough for engine / keyboard tests. */
interface FakeCtl {
  doc: { canUndo: boolean; canRedo: boolean; w: number; h: number; activeId: string | null; sel: unknown; active: unknown; layers: unknown[] };
  filePath: string | null;
  change: (fn: () => void, label?: string) => void;
  emit: () => void;
  markDirty: () => void;
  setDoc: (d: EditorDoc) => void;
  redo: () => void;
  undo: () => void;
  fit: () => void;
  zoomAt: (n: number) => void;
  selectAll: () => void;
  selectNone: () => void;
  eraseSelection: () => void;
  flip: (axis: 'h' | 'v') => void;
  beginFreeTransform: (id: string) => void;
  addImage: (src: unknown, name: string, kind: string, fit: boolean) => void;
  remove: (id: string) => void;
  duplicate: (id: string) => void;
  recompose: () => HTMLCanvasElement;
  inpaintMask: Mask | null;
}

async function dataUrlFromBlob(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader(); r.onload = () => resolve(String(r.result)); r.onerror = () => reject(new Error('Could not read clipboard image.'));
    r.readAsDataURL(blob);
  });
}

async function readClipboardImages(): Promise<string[]> {
  const items = await navigator.clipboard.read();
  const out: string[] = [];
  for (const item of items) {
    try {
      for (const type of item.types) {
        if (!type.startsWith('image/')) continue;
        const blob = await item.getType(type);
        out.push(await dataUrlFromBlob(blob));
      }
    } catch { /* skip unsupported clipboard data */ }
  }
  return out;
}

function copyToClipboardPng(ctl: C, dataUrl: string) {
  void (async () => {
    try {
      const res = await fetch(dataUrl);
      const blob = await res.blob();
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
    } catch { /* clipboard may be unavailable — the run body reports failure to the caller */ }
  })();
}

function copySelectionToClipboard(ctl: C) {
  const sel = ctl.doc.sel; if (!sel) return;
  const bounds = maskBounds(sel); if (!bounds) return;
  const comp = ctl.recompose();
  const c = makeCanvas(bounds.w, bounds.h); const x = c.getContext('2d')!;
  x.imageSmoothingQuality = 'high'; x.drawImage(comp, -bounds.x, -bounds.y);
  copyToClipboardPng(ctl, c.toDataURL('image/png'));
}

function copyActiveLayerToClipboard(ctl: C) {
  const L = ctl.doc.active; if (!L) return;
  copyToClipboardPng(ctl, L.canvas.toDataURL('image/png'));
}





/** Build the official set of default commands. `ctl` is captured into the run bodies. */
export function createDefaultDefs(ctl: C): CommandDef[] {
  return [
    ...moreDefs(ctl),
    ...layerDefs(ctl),
    ...dataDefs(ctl),
    ...batchDefs(ctl),
    ...measureDefs(ctl),
    ...extraDefs(ctl),
    ...typeDefs(ctl),
    // File
    { id: 'file-new', title: 'New…', category: 'File', keys: ['Ctrl+N'], run: () => { if (!ui.run('new-doc')) ctl.setDoc(new EditorDoc(1280, 720)); } },
    { id: 'file-open', title: 'Open Image…', category: 'File', keys: ['Ctrl+O'], enabled: () => ui.has('open-image'), run: () => { ui.run('open-image'); } },
    { id: 'file-save', title: 'Save Project', category: 'File', keys: ['Ctrl+S'], run: () => { if (!ui.run('save-project')) void (ctl.filePath ? fileSave(ctl) : fileSaveAs(ctl)); } },
    { id: 'file-save-as', title: 'Save Project As…', category: 'File', keys: ['Ctrl+Shift+S'], run: () => { if (!ui.run('save-project-as')) void fileSaveAs(ctl); } },
    { id: 'file-export', title: 'Export PNG…', category: 'File', keys: ['Ctrl+Shift+E'], run: () => { if (!ui.run('export-png')) void fileExport(ctl); } },
    { id: 'file-close', title: 'Close', category: 'File', keys: ['Ctrl+W'], run: () => { if (!ui.run('close-tab')) ctl.setDoc(new EditorDoc(1280, 720)); } },
    { id: 'file-open-project', title: 'Open Project…', category: 'File', enabled: () => ui.has('open-project'), run: () => { ui.run('open-project'); } },
    { id: 'file-import', title: 'Place Image as Layer…', category: 'File', keys: ['Ctrl+Shift+O'], enabled: () => ui.has('add-image'), run: () => { ui.run('add-image'); } },
    { id: 'file-import-gallery', title: 'Place from Gallery…', category: 'File', enabled: () => ui.has('import-gallery'), run: () => { ui.run('import-gallery'); } },
    { id: 'file-export-slices', title: 'Export Slices…', category: 'File', enabled: () => ctl.doc.slices.length > 0, run: () => { void exportSlicesZip(ctl).then(r => ctl.message(r.ok ? (r.path ? `Saved ${r.count} slice${r.count === 1 ? '' : 's'}.` : 'Export cancelled.') : (r.error ?? 'Could not export the slices.'), r.ok ? 'info' : 'error')); } },
    { id: 'file-clear-slices', title: 'Clear All Slices', category: 'File', enabled: () => ctl.doc.slices.length > 0, run: () => { ctl.clearSlices(); } },
    { id: 'file-open-psd', title: 'Open PSD file…', category: 'File', enabled: () => ui.has('open-psd'), run: () => { ui.run('open-psd'); } },
    { id: 'file-export-psd', title: 'Export as PSD…', category: 'File', enabled: () => ui.has('export-psd'), run: () => { ui.run('export-psd'); } },
    ...ADJUST_KINDS.map(k => ({ id: `image-adjust-${k.id}`, title: `Adjustments: ${k.label}`, category: 'Image', run: () => { ctl.change(() => { ctl.doc.addAdjust(k.make(), k.label); }, k.label); ui.openPanel('adjustments'); } })),
    ...(['horizontal', 'vertical'] as const).map(o => ({ id: `type-orient-${o}`, title: `Type: ${o === 'vertical' ? 'Vertical' : 'Horizontal'} orientation`, category: 'Type', enabled: () => ctl.doc.active?.kind === 'text', run: () => { const L = ctl.doc.active; if (!L || L.kind !== 'text' || !L.text) return; L.text.vertical = o === 'vertical'; void ctl.doc.paintText(L).then(() => { ctl.doc.commit('Text direction'); ctl.markDirty(); ctl.emit(); }); } })),
    { id: 'image-auto-tone', title: 'Auto Tone', category: 'Image', enabled: () => Boolean(ctl.doc.active), run: () => { ctl.applyPixelOp('Auto Tone', autoTone); } },
    { id: 'image-auto-contrast', title: 'Auto Contrast', category: 'Image', enabled: () => Boolean(ctl.doc.active), run: () => { ctl.applyPixelOp('Auto Contrast', autoContrast); } },
    { id: 'image-auto-color', title: 'Auto Color', category: 'Image', enabled: () => Boolean(ctl.doc.active), run: () => { ctl.applyPixelOp('Auto Color', autoColor); } },
    { id: 'image-equalize', title: 'Adjustments: Equalize', category: 'Image', enabled: () => Boolean(ctl.doc.active), run: () => { ctl.applyPixelOp('Equalize', equalize); } },
    ...FILTER_DEFS.map(d => ({ id: `filter-x-${d.id}`, title: d.title + (d.fields.length ? '…' : ''), category: 'Filter', enabled: () => Boolean(ctl.doc.active), run: () => {
      const hex = (s: string): [number, number, number] => { const m = /^#?([0-9a-f]{6})$/i.exec(s); const n = m ? parseInt(m[1], 16) : 0; return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
      void hex; const go = (v: Record<string, number>) => { ctl.applyRegFilter(d, v); };
      if (!d.fields.length) { go({}); return; }
      ui.askValues({ title: d.title, note: 'Applies to the selected layer (inside the selection if there is one). Undo restores it.', fields: d.fields.map(f => ({ id: f.id, label: f.label, value: f.value, min: f.min, max: f.max })), onOk: v => { go(Object.fromEntries(d.fields.map(f => [f.id, Number(v[f.id])]))); } });
    } })),
    { id: 'type-edit-text', title: 'Type: Edit Text on Canvas', category: 'Type', enabled: () => ctl.doc.active?.kind === 'text', run: () => { const L = ctl.doc.active; if (L) ctl.startTextEdit(L.id); } },
    { id: 'type-paste-lorem-ipsum', title: 'Type: Paste Lorem Ipsum', category: 'Type', enabled: () => ctl.doc.active?.kind === 'text', run: () => { const L = ctl.doc.active; if (!L || L.kind !== 'text' || !L.text) return; L.text.text = 'Lorem ipsum dolor sit amet, consectetur adipiscing elit, sed do eiusmod tempor incididunt ut labore et dolore magna aliqua.'; void ctl.doc.paintText(L).then(() => { ctl.doc.commit('Paste Lorem Ipsum'); ctl.markDirty(); ctl.emit(); }); } },
    { id: 'type-update-all-text-layers', title: 'Type: Update All Text Layers', category: 'Type', enabled: () => ctl.doc.layers.some(l => l.kind === 'text'), run: () => { const all = ctl.doc.layers.filter(l => l.kind === 'text' && l.text); void Promise.all(all.map(l => ctl.doc.paintText(l))).then(() => { ctl.doc.commit('Update All Text Layers'); ctl.markDirty(); ctl.emit(); ctl.message(`Re-rendered ${all.length} text layer${all.length === 1 ? '' : 's'}.`, 'ok'); }); } },
    { id: 'layer-blend-if', title: 'Layer: Blend If…', category: 'Layer', enabled: () => { const k = ctl.doc.active?.kind; return Boolean(k) && k !== 'group' && k !== 'adjust'; }, run: () => { ui.openDialog('blend-if'); } },
    { id: 'edit-transform-scale', title: 'Transform: Scale…', category: 'Edit', enabled: () => Boolean(ctl.doc.active) && ctl.doc.active?.kind !== 'group', run: () => { ui.askValues({ title: 'Scale layer', note: 'Percent of the current size. Non-destructive: the layer keeps its pixels.', fields: [{ id: 'x', label: 'Width (%)', value: 100, min: 5, max: 800 }, { id: 'y', label: 'Height (%)', value: 100, min: 5, max: 800 }], onOk: v => { const a = Number(v.x) / 100, b = Number(v.y) / 100; ctl.doTransform('Scale', () => { ctl.scaleLayer(a, b); return true; }); } }); } },
    { id: 'edit-transform-rotate', title: 'Transform: Rotate…', category: 'Edit', enabled: () => Boolean(ctl.doc.active) && ctl.doc.active?.kind !== 'group', run: () => { ui.askValues({ title: 'Rotate layer', note: 'Clockwise degrees around the layer centre.', fields: [{ id: 'a', label: 'Angle (°)', value: 15, min: -360, max: 360 }], onOk: v => { const a = Number(v.a); ctl.doTransform('Rotate', () => { ctl.rotateLayer(a); return true; }); } }); } },
    { id: 'edit-transform-skew', title: 'Transform: Skew', category: 'Edit', enabled: () => Boolean(ctl.doc.active), run: () => { ctl.beginQuad('skew'); } },
    { id: 'edit-transform-skew-numeric', title: 'Transform: Skew (numeric)…', category: 'Edit', enabled: () => Boolean(ctl.doc.active), run: () => { ui.askValues({ title: 'Skew layer', note: 'Resamples the layer pixels (text and shapes are rasterised). Undo restores it.', fields: [{ id: 'h', label: 'Horizontal (°)', value: 20, min: -80, max: 80 }, { id: 'v', label: 'Vertical (°)', value: 0, min: -80, max: 80 }], onOk: v => { const h = Number(v.h), vv = Number(v.v); ctl.doTransform('Skew', () => ctl.applyGeomOp('Skew', img => skewOp(img, h, vv), { k: 'skew', h, v: vv })); } }); } },
    { id: 'edit-transform-distort', title: 'Transform: Distort', category: 'Edit', enabled: () => Boolean(ctl.doc.active), run: () => { ctl.beginQuad('distort'); } },
    { id: 'edit-transform-distort-numeric', title: 'Transform: Distort (numeric)…', category: 'Edit', enabled: () => Boolean(ctl.doc.active), run: () => { const f = (id: string, label: string) => ({ id, label, value: 0, min: -2000, max: 2000 }); ui.askValues({ title: 'Distort layer', note: 'Move each corner by this many layer pixels. Resamples the pixels; Undo restores them.', fields: [f('a', 'Top-left X'), f('b', 'Top-left Y'), f('c', 'Top-right X'), f('d', 'Top-right Y'), f('e', 'Bottom-right X'), f('f', 'Bottom-right Y'), f('g', 'Bottom-left X'), f('h', 'Bottom-left Y')], onOk: v => { const off = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'].map(k => Number(v[k])); ctl.doTransform('Distort', () => ctl.applyGeomOp('Distort', img => distortOp(img, off), { k: 'distort', off })); } }); } },
    { id: 'edit-transform-perspective', title: 'Transform: Perspective', category: 'Edit', enabled: () => Boolean(ctl.doc.active), run: () => { ctl.beginQuad('perspective'); } },
    { id: 'edit-transform-perspective-numeric', title: 'Transform: Perspective (numeric)…', category: 'Edit', enabled: () => Boolean(ctl.doc.active), run: () => { ui.askValues({ title: 'Perspective', note: 'Positive horizontal narrows the top edge, negative the bottom; vertical does the same for the left or right edge.', fields: [{ id: 'h', label: 'Horizontal (%)', value: 30, min: -90, max: 90 }, { id: 'v', label: 'Vertical (%)', value: 0, min: -90, max: 90 }], onOk: v => { const h = Number(v.h), vv = Number(v.v); ctl.doTransform('Perspective', () => ctl.applyGeomOp('Perspective', img => perspectiveOp(img, h, vv), { k: 'perspective', h, v: vv })); } }); } },
    { id: 'edit-transform-warp', title: 'Transform: Warp…', category: 'Edit', enabled: () => Boolean(ctl.doc.active), run: () => { ui.askValues({ title: 'Warp layer', note: 'Style 1 = Arc, 2 = Bulge, 3 = Flag. Preset warps only; free-form mesh warp is not available.', fields: [{ id: 's', label: 'Style (1-3)', value: 1, min: 1, max: 3 }, { id: 'b', label: 'Bend (%)', value: 40, min: -100, max: 100 }], onOk: v => { const st = Number(v.s), b = Number(v.b); ctl.doTransform('Warp', () => ctl.applyGeomOp('Warp', img => warpOp(img, st, b), { k: 'warp', s: st, b })); } }); } },
    { id: 'edit-transform-rotate-180', title: 'Transform: Rotate 180°', category: 'Edit', enabled: () => Boolean(ctl.doc.active), run: () => { ctl.doTransform('Rotate 180°', () => { ctl.rotateLayer(180); return true; }); } },
    { id: 'edit-transform-rotate-90-cw', title: 'Transform: Rotate 90° Clockwise', category: 'Edit', enabled: () => Boolean(ctl.doc.active), run: () => { ctl.doTransform('Rotate 90°', () => { ctl.rotateLayer(90); return true; }); } },
    { id: 'edit-transform-rotate-90-ccw', title: 'Transform: Rotate 90° Counter Clockwise', category: 'Edit', enabled: () => Boolean(ctl.doc.active), run: () => { ctl.doTransform('Rotate 90° CCW', () => { ctl.rotateLayer(-90); return true; }); } },
    { id: 'edit-transform-flip-h', title: 'Transform: Flip Horizontal', category: 'Edit', enabled: () => Boolean(ctl.doc.active), run: () => { ctl.doTransform('Flip H', () => { ctl.flip('h'); return true; }); } },
    { id: 'edit-transform-flip-v', title: 'Transform: Flip Vertical', category: 'Edit', enabled: () => Boolean(ctl.doc.active), run: () => { ctl.doTransform('Flip V', () => { ctl.flip('v'); return true; }); } },
    { id: 'layer-smart-object-convert', title: 'Convert to Smart Object', category: 'Layer', enabled: () => Boolean(ctl.doc.active) && !ctl.doc.active?.so && !['adjust', 'fill'].includes(ctl.doc.active?.kind ?? ''), run: () => { ctl.convertToSmartObject(); } },
    { id: 'layer-smart-object-edit', title: 'Edit Contents', category: 'Layer', enabled: () => Boolean(ctl.doc.active?.so), run: () => { void ctl.editSmartContents(); } },
    { id: 'layer-smart-object-update', title: 'Update Smart Object (from contents tab)', category: 'Layer', enabled: () => ctl.soContentFor !== null, run: () => { ctl.updateSmartObject(); } },
    { id: 'layer-smart-object-replace', title: 'Replace Contents…', category: 'Layer', enabled: () => Boolean(ctl.doc.active?.so), run: () => { const i = document.createElement('input'); i.type = 'file'; i.accept = 'image/*'; i.onchange = () => { const f = i.files?.[0]; if (f) void ctl.replaceSmartContents(f); }; i.click(); } },
    { id: 'layer-smart-object-reset', title: 'Reset Transform', category: 'Layer', enabled: () => Boolean(ctl.doc.active?.so?.ops.length), run: () => { ctl.resetSmartTransform(); } },
    { id: 'layer-smart-object-rasterize', title: 'Rasterize Smart Object', category: 'Layer', enabled: () => Boolean(ctl.doc.active?.so), run: () => { ctl.rasterizeSmartObject(); } },
    { id: 'edit-define-brush-tip', title: 'Define Brush Tip from Layer or Selection', category: 'Edit', enabled: () => Boolean(ctl.doc.active) && !['group', 'adjust', 'fill'].includes(ctl.doc.active?.kind ?? ''), run: () => { ctl.defineBrushTip(); } },
    { id: 'edit-transform-again', title: 'Transform: Again', category: 'Edit', keys: ['Ctrl+Shift+T'], enabled: () => Boolean(ctl.doc.active) && ctl.lastTransform !== null, run: () => { ctl.repeatTransform(); } },
    { id: 'edit-transform-puppet-warp', title: 'Puppet Warp', category: 'Edit', enabled: () => Boolean(ctl.doc.active) && ctl.doc.active?.kind !== 'group', run: () => { ctl.beginPuppet(); } },
    { id: 'edit-transform-mesh-warp', title: 'Mesh Warp', category: 'Edit', enabled: () => Boolean(ctl.doc.active) && ctl.doc.active?.kind !== 'group', run: () => { ctl.beginPuppet(4); } },
    { id: 'edit-content-aware-scale', title: 'Content-Aware Scale…', category: 'Edit', keys: ['Ctrl+Alt+Shift+C'], enabled: () => Boolean(ctl.doc.active) && ctl.doc.active?.kind !== 'group', run: () => { const L = ctl.doc.active!; ui.askValues({ title: 'Content-Aware Scale', note: 'Resizes the layer by removing or adding the least noticeable pixel paths. A selection is kept intact. Amount is the share done content-aware; the rest is a plain stretch. Resamples the pixels; Undo restores them.', fields: [{ id: 'w', label: 'Width (px)', value: L.canvas.width, min: 1, max: 8000 }, { id: 'h', label: 'Height (px)', value: L.canvas.height, min: 1, max: 8000 }, { id: 'a', label: 'Amount (%)', value: 100, min: 0, max: 100 }], onOk: v => { const w = Number(v.w), h = Number(v.h), a = Number(v.a); ctl.doTransform('Content-Aware Scale', () => ctl.contentAwareScaleLayer(w, h, a)); } }); } },
    { id: 'layer-align-left', title: 'Align Left Edges', category: 'Layer', enabled: () => ctl.selectedIds.size > 1, run: () => { ctl.alignLayers('left'); } },
    { id: 'layer-align-center-h', title: 'Align Horizontal Centers', category: 'Layer', enabled: () => ctl.selectedIds.size > 1, run: () => { ctl.alignLayers('centerH'); } },
    { id: 'layer-align-right', title: 'Align Right Edges', category: 'Layer', enabled: () => ctl.selectedIds.size > 1, run: () => { ctl.alignLayers('right'); } },
    { id: 'layer-align-top', title: 'Align Top Edges', category: 'Layer', enabled: () => ctl.selectedIds.size > 1, run: () => { ctl.alignLayers('top'); } },
    { id: 'layer-align-center-v', title: 'Align Vertical Centers', category: 'Layer', enabled: () => ctl.selectedIds.size > 1, run: () => { ctl.alignLayers('centerV'); } },
    { id: 'layer-align-bottom', title: 'Align Bottom Edges', category: 'Layer', enabled: () => ctl.selectedIds.size > 1, run: () => { ctl.alignLayers('bottom'); } },
    { id: 'layer-distribute-left', title: 'Distribute Left Edges', category: 'Layer', enabled: () => ctl.selectedIds.size > 2, run: () => { ctl.distributeEdges('left'); } },
    { id: 'layer-distribute-center-h', title: 'Distribute Horizontal Centers', category: 'Layer', enabled: () => ctl.selectedIds.size > 2, run: () => { ctl.distributeEdges('centerH'); } },
    { id: 'layer-distribute-right', title: 'Distribute Right Edges', category: 'Layer', enabled: () => ctl.selectedIds.size > 2, run: () => { ctl.distributeEdges('right'); } },
    { id: 'layer-distribute-top', title: 'Distribute Top Edges', category: 'Layer', enabled: () => ctl.selectedIds.size > 2, run: () => { ctl.distributeEdges('top'); } },
    { id: 'layer-distribute-center-v', title: 'Distribute Vertical Centers', category: 'Layer', enabled: () => ctl.selectedIds.size > 2, run: () => { ctl.distributeEdges('centerV'); } },
    { id: 'layer-distribute-bottom', title: 'Distribute Bottom Edges', category: 'Layer', enabled: () => ctl.selectedIds.size > 2, run: () => { ctl.distributeEdges('bottom'); } },
    { id: 'layer-style-copy', title: 'Copy Layer Style', category: 'Layer', enabled: () => Boolean(ctl.doc.active), run: () => { ctl.copyLayerStyle(); } },
    { id: 'layer-style-paste', title: 'Paste Layer Style', category: 'Layer', enabled: () => ctl.hasLayerStyleClip(), run: () => { ctl.pasteLayerStyle(); } },
    { id: 'layer-style-clear', title: 'Clear Layer Style', category: 'Layer', enabled: () => Boolean(ctl.doc.active), run: () => { ctl.clearLayerStyle(); } },
    { id: 'layer-style-hide', title: 'Hide All Effects', category: 'Layer', enabled: () => Boolean(ctl.doc.active), run: () => { ctl.hideAllEffects(); } },
    { id: 'layer-rename', title: 'Rename Layer…', category: 'Layer', enabled: () => Boolean(ctl.doc.active), run: () => { const L = ctl.doc.active; if (!L) return; ui.askValues({ title: 'Rename layer', fields: [{ id: 'n', label: 'Name', value: L.name }], onOk: v => { const n = String(v.n).trim().slice(0, 80); if (n) ctl.change(() => { L.name = n; }, 'Rename layer'); } }); } },
    { id: 'layer-delete-hidden', title: 'Delete Hidden Layers', category: 'Layer', enabled: () => ctl.doc.layers.some(l => !l.visible), run: () => { ctl.deleteHiddenLayers(); } },
    { id: 'layer-toggle-visibility', title: 'Hide/Show Layers', category: 'Layer', enabled: () => Boolean(ctl.doc.active), run: () => { ctl.toggleSelectedVisibility(); } },
    { id: 'layer-arrange-reverse', title: 'Reverse Layer Order', category: 'Layer', enabled: () => ctl.selectedIds.size > 1, run: () => { ctl.reverseSelectedOrder(); } },
    { id: 'layer-rasterize-all', title: 'Rasterize All Layers', category: 'Layer', enabled: () => ctl.doc.layers.some(l => l.kind === 'text' || l.kind === 'shape'), run: () => { ctl.rasterizeAll(); } },
    { id: 'layer-mask-toggle', title: 'Enable/Disable Layer Mask', category: 'Layer', enabled: () => Boolean(ctl.doc.active?.mask), run: () => { ctl.toggleMask(); } },
    { id: 'layer-mask-hide-selection', title: 'Hide Selection from Mask', category: 'Layer', enabled: () => Boolean(ctl.doc.active && ctl.doc.sel), run: () => { ctl.maskWithSelection('subtract'); } },
    { id: 'layer-mask-from-alpha', title: 'Mask from Transparency', category: 'Layer', enabled: () => Boolean(ctl.doc.active && !ctl.doc.active.mask), run: () => { ctl.maskFromTransparency(); } },
    { id: 'matting-remove-black', title: 'Remove Black Matte', category: 'Layer', enabled: () => Boolean(ctl.doc.active), run: () => { ctl.applyPixelOp('Remove black matte', d => removeMatte(d, [0, 0, 0])); } },
    { id: 'matting-remove-white', title: 'Remove White Matte', category: 'Layer', enabled: () => Boolean(ctl.doc.active), run: () => { ctl.applyPixelOp('Remove white matte', d => removeMatte(d, [255, 255, 255])); } },
    { id: 'matting-defringe', title: 'Defringe…', category: 'Layer', enabled: () => Boolean(ctl.doc.active), run: () => { ui.askValues({ title: 'Defringe', note: 'Replaces the colour of soft edge pixels with the colour of solid pixels nearby. Undo restores it.', fields: [{ id: 'w', label: 'Width (px)', value: 1, min: 1, max: 10 }], onOk: v => { const L = ctl.doc.active; if (!L) return; const w = L.canvas.width, h = L.canvas.height; ctl.applyPixelOp('Defringe', d => defringe(d, w, h, Number(v.w))); } }); } },
    { id: 'image-shadows-highlights', title: 'Adjustments: Shadows/Highlights…', category: 'Image', enabled: () => Boolean(ctl.doc.active), run: () => { ui.askValues({ title: 'Shadows/Highlights', note: 'Lifts dark areas and tames bright ones. Applies to the selected layer (inside the selection if there is one). Undo restores it.', fields: [{ id: 's', label: 'Shadows (0-100)', value: 35, min: 0, max: 100 }, { id: 'h', label: 'Highlights (0-100)', value: 0, min: 0, max: 100 }, { id: 'r', label: 'Radius (px)', value: 30, min: 1, max: 200 }], onOk: v => { const L = ctl.doc.active; if (!L) return; const w = L.canvas.width, h = L.canvas.height; ctl.applyPixelOp('Shadows/Highlights', d => shadowsHighlights(d, w, h, Number(v.s), Number(v.h), Number(v.r))); } }); } },
    { id: 'image-replace-color', title: 'Adjustments: Replace Color…', category: 'Image', enabled: () => Boolean(ctl.doc.active), run: () => { ui.askValues({ title: 'Replace Color', note: 'Pick the hue to change (0 red, 60 yellow, 120 green, 180 cyan, 240 blue, 300 magenta), then shift it.', fields: [{ id: 'c', label: 'Hue to replace (0-360)', value: 0, min: 0, max: 360 }, { id: 'f', label: 'Fuzziness (degrees)', value: 30, min: 5, max: 90 }, { id: 'dh', label: 'Hue shift', value: 60, min: -180, max: 180 }, { id: 'ds', label: 'Saturation', value: 0, min: -100, max: 100 }, { id: 'dl', label: 'Lightness', value: 0, min: -100, max: 100 }], onOk: v => { ctl.applyPixelOp('Replace color', d => replaceColor(d, Number(v.c), Number(v.f), Number(v.dh), Number(v.ds), Number(v.dl))); } }); } },
    { id: 'image-color-lookup', title: 'Adjustments: Color Lookup (.cube)…', category: 'Image', enabled: () => Boolean(ctl.doc.active), run: () => {
      const i = document.createElement('input'); i.type = 'file'; i.accept = '.cube';
      i.onchange = async () => { const f = i.files?.[0]; if (!f) return; try { const cube = parseCube(await f.text()); ctl.applyPixelOp(`Color lookup: ${f.name}`, d => applyCube(d, cube)); } catch (e) { ctl.message(e instanceof Error ? e.message : 'Could not read that .cube file.', 'error'); } };
      i.click(); } },
    { id: 'file-open-tiff', title: 'Open TIFF…', category: 'File', enabled: () => ui.has('open-tiff'), run: () => { ui.run('open-tiff'); } },
    { id: 'file-export-svg', title: 'Export as SVG (shapes stay vector)…', category: 'File', enabled: () => ui.has('export-svg'), run: () => { ui.run('export-svg'); } },
    { id: 'file-export-bmp', title: 'Export as BMP…', category: 'File', enabled: () => ui.has('export-bmp'), run: () => { ui.run('export-bmp'); } },
    { id: 'file-export-tiff', title: 'Export as TIFF…', category: 'File', enabled: () => ui.has('export-tiff'), run: () => { ui.run('export-tiff'); } },
    { id: 'file-export-gif', title: 'Export as GIF…', category: 'File', enabled: () => ui.has('export-gif'), run: () => { ui.run('export-gif'); } },
    { id: 'file-export-pdf', title: 'Export as PDF…', category: 'File', enabled: () => ui.has('export-pdf'), run: () => { ui.run('export-pdf'); } },
    { id: 'file-export-jpg', title: 'Export JPG…', category: 'File', enabled: () => ui.has('export-jpg'), run: () => { ui.run('export-jpg'); } },
    { id: 'file-save-gallery', title: 'Save to Gallery', category: 'File', enabled: () => ui.has('save-gallery'), run: () => { ui.run('save-gallery'); } },
    { id: 'file-send-design', title: 'Add Text Design…', category: 'File', enabled: () => ui.has('save-gallery-design'), run: () => { ui.run('save-gallery-design'); } },

    // Edit
    { id: 'edit-undo', title: 'Undo', category: 'Edit', keys: ['Ctrl+Z'], enabled: () => ctl.doc.canUndo, run: () => { if (ctl.doc.canUndo) ctl.undo(); } },
    { id: 'edit-redo', title: 'Redo', category: 'Edit', keys: ['Ctrl+Shift+Z'], enabled: () => ctl.doc.canRedo, run: () => { if (ctl.doc.canRedo) ctl.redo(); } },
    { id: 'edit-cut', title: 'Cut', category: 'Edit', keys: ['Ctrl+X'], run: () => { if (ctl.doc.sel) { copySelectionToClipboard(ctl); ctl.eraseSelection(); } else if (ctl.doc.active) copyActiveLayerToClipboard(ctl); } },
    { id: 'edit-copy', title: 'Copy', category: 'Edit', keys: ['Ctrl+C'], run: () => { if (ctl.doc.sel) copySelectionToClipboard(ctl); else if (ctl.doc.active) copyActiveLayerToClipboard(ctl); } },
    { id: 'edit-copy-merged', title: 'Copy Merged', category: 'Edit', keys: ['Ctrl+Shift+C'], run: () => { copyToClipboardPng(ctl, ctl.recompose().toDataURL('image/png')); } },
    { id: 'edit-paste', title: 'Paste', category: 'Edit', keys: ['Ctrl+V'], run: () => { void pasteImages(ctl); } },
    { id: 'edit-paste-into', title: 'Paste Into', category: 'Edit', keys: ['Ctrl+Alt+Shift+V'], enabled: () => Boolean(ctl.doc.sel), run: () => { void pasteImages(ctl, 'into'); } },
    { id: 'edit-paste-outside', title: 'Paste Outside', category: 'Edit', enabled: () => Boolean(ctl.doc.sel), run: () => { void pasteImages(ctl, 'outside'); } },
    { id: 'edit-paste-in-place', title: 'Paste in Place', category: 'Edit', keys: ['Ctrl+Shift+V'], run: () => { void pasteImages(ctl); } },
    { id: 'edit-delete', title: 'Delete', category: 'Edit', keys: ['Delete', 'Backspace'], run: () => { if (ctl.penKey({ key: 'Delete', ctrlKey: false, metaKey: false } as KeyboardEvent)) return;   // pen tools: Delete removes the selected points / path
      if (ctl.doc.sel) ctl.eraseSelection(); else if (ctl.doc.active) ctl.change(() => { ctl.doc.remove(ctl.doc.active!.id); }, 'Delete layer'); } },
    { id: 'edit-define-pattern', title: 'Define Pattern from Selection', category: 'Edit', run: () => { ctl.definePattern(); } },
    { id: 'edit-fill', title: 'Fill…', category: 'Edit', keys: ['Shift+F5'], run: () => { if (ctl.doc.active) ctl.fillSelection(); } },
    { id: 'edit-select-all', title: 'Select All', category: 'Edit', keys: ['Ctrl+A'], run: () => { ctl.selectAll(); } },
    { id: 'edit-deselect', title: 'Deselect', category: 'Edit', keys: ['Ctrl+D'], run: () => { ctl.selectNone(); } },
    { id: 'edit-reselect', title: 'Reselect', category: 'Edit', keys: ['Ctrl+Shift+D'], enabled: () => Boolean(ctl.lastSel) && !ctl.doc.sel, run: () => { ctl.reselect(); } },
    { id: 'edit-inverse', title: 'Inverse', category: 'Edit', keys: ['Ctrl+Shift+I'], run: () => { ctl.invertSelection(); } },
    { id: 'edit-free-transform', title: 'Free Transform', category: 'Edit', keys: ['Ctrl+T'], enabled: () => Boolean(ctl.doc.active), run: () => { if (ctl.doc.active) ctl.beginTransform(); } },
    { id: 'edit-keyboard-shortcuts', title: 'Keyboard Shortcuts…', category: 'Edit', keys: ['Ctrl+Alt+Shift+K'], run: () => { ui.openDialog('shortcuts'); } },

    // Image
    { id: 'image-image-size', title: 'Image Size…', category: 'Image', keys: ['Ctrl+Alt+I'], run: () => { ui.openDialog('image-size'); } },
    { id: 'image-canvas-size', title: 'Canvas Size…', category: 'Image', keys: ['Ctrl+Alt+C'], run: () => { ui.openDialog('canvas-size'); } },
    { id: 'image-flip-h', title: 'Flip Horizontal', category: 'Image', keys: ['Ctrl+Alt+H'], enabled: () => Boolean(ctl.doc.active), run: () => { if (ctl.doc.active) ctl.flip('h'); } },
    { id: 'image-flip-v', title: 'Flip Vertical', category: 'Image', keys: ['Ctrl+Alt+V'], enabled: () => Boolean(ctl.doc.active), run: () => { if (ctl.doc.active) ctl.flip('v'); } },
    { id: 'image-rotate-180', title: 'Rotate Image 180°', category: 'Image', run: () => { ctl.rotateImage(180); } },
    { id: 'image-rotate-90-cw', title: 'Rotate Image 90° Clockwise', category: 'Image', run: () => { ctl.rotateImage(90); } },
    { id: 'image-rotate-90-ccw', title: 'Rotate Image 90° Counter-clockwise', category: 'Image', run: () => { ctl.rotateImage(-90); } },
    { id: 'image-rotate-arbitrary', title: 'Rotate Image Arbitrary…', category: 'Image', run: () => { ui.askValues({ title: 'Rotate all layers', note: 'Turns every layer about its own centre by this angle. The canvas size does not change.', fields: [{ id: 'deg', label: 'Angle (degrees, + = clockwise)', value: 15, min: -180, max: 180 }], onOk: v => ctl.rotateAllLayers(Number(v.deg)) }); } },
    { id: 'image-adjustments', title: 'Adjustments (panel)', category: 'Image', run: () => { ui.openPanel('adjustments'); } },
    { id: 'image-mode', title: 'Color Mode…', category: 'Image', run: () => { ui.openDialog('color-mode'); } },
    { id: 'image-grayscale', title: 'Mode: Convert to Grayscale', category: 'Image', run: () => { ctl.convertToGrayscale(); } },
    { id: 'image-metadata', title: 'Document Info / Metadata…', category: 'Image', run: () => { ui.openDialog('metadata'); } },

    // Layer
    { id: 'layer-new', title: 'New Layer', category: 'Layer', keys: ['Ctrl+Shift+N'], run: () => { ctl.change(() => { ctl.doc.addPaint('Layer'); }, 'New layer'); } },
    { id: 'layer-duplicate', title: 'Duplicate Layer…', category: 'Layer', keys: ['Ctrl+J'], enabled: () => Boolean(ctl.doc.active), run: () => { if (ctl.doc.active) ctl.change(() => { ctl.doc.duplicate(ctl.doc.active!.id); }, 'Duplicate'); } },
    { id: 'layer-delete', title: 'Delete Layer', category: 'Layer', keys: ['Ctrl+Shift+Delete'], enabled: () => Boolean(ctl.doc.active), run: () => { if (ctl.doc.active) ctl.change(() => { ctl.doc.remove(ctl.doc.active!.id); }, 'Delete layer'); } },
    { id: 'layer-group', title: 'Group Layers', category: 'Layer', keys: ['Ctrl+G'], enabled: () => Boolean(ctl.selectedIds.size > 1 || ctl.doc.active), run: () => { if (ctl.selectedIds.size > 1) { ctl.change(() => { ctl.doc.groupLayers([...ctl.selectedIds]); }, 'Group layers'); } else if (ctl.doc.active) { ctl.change(() => { ctl.doc.groupLayers([ctl.doc.active!.id]); }, 'Group layer'); } } },
    { id: 'layer-ungroup', title: 'Ungroup Layers', category: 'Layer', keys: ['Ctrl+Shift+G'], enabled: () => Boolean(ctl.doc.active?.kind === 'group'), run: () => { if (ctl.doc.active?.kind === 'group') ctl.change(() => { ctl.doc.ungroup(ctl.doc.active!.id); }, 'Ungroup'); } },
    { id: 'layer-merge-down', title: 'Merge Down', category: 'Layer', keys: ['Ctrl+E'], enabled: () => Boolean(ctl.doc.active && ctl.doc.layers.indexOf(ctl.doc.active) > 0), run: () => { if (ctl.doc.active) ctl.change(() => { ctl.doc.mergeDown(ctl.doc.active!.id); }, 'Merge down'); } },
    { id: 'layer-merge-visible', title: 'Merge Visible', category: 'Layer', keys: ['Ctrl+Shift+E'], run: () => { ctl.change(() => { ctl.doc.mergeVisible(); }, 'Merge visible'); } },
    { id: 'layer-flatten', title: 'Flatten Image', category: 'Layer', run: () => { ctl.change(() => { ctl.doc.mergeVisible(); }, 'Flatten'); } },
    { id: 'layer-arrange-front', title: 'Bring to Front', category: 'Layer', keys: ['Ctrl+Shift+]'], enabled: () => Boolean(ctl.doc.active), run: () => { if (ctl.doc.active) ctl.change(() => { ctl.doc.reorder(ctl.doc.active!.id, ctl.doc.layers.length - 1); }, 'Bring to front'); } },
    { id: 'layer-arrange-forward', title: 'Bring Forward', category: 'Layer', keys: ['Ctrl+]'], enabled: () => Boolean(ctl.doc.active), run: () => { if (ctl.doc.active) ctl.change(() => { ctl.doc.reorder(ctl.doc.active!.id, ctl.doc.layers.indexOf(ctl.doc.active!) + 1); }, 'Bring forward'); } },
    { id: 'layer-arrange-backward', title: 'Send Backward', category: 'Layer', keys: ['Ctrl+['], enabled: () => Boolean(ctl.doc.active), run: () => { if (ctl.doc.active) ctl.change(() => { ctl.doc.reorder(ctl.doc.active!.id, ctl.doc.layers.indexOf(ctl.doc.active!) - 1); }, 'Send backward'); } },
    { id: 'layer-arrange-back', title: 'Send to Back', category: 'Layer', keys: ['Ctrl+Shift+['], enabled: () => Boolean(ctl.doc.active), run: () => { if (ctl.doc.active) ctl.change(() => { ctl.doc.reorder(ctl.doc.active!.id, 0); }, 'Send to back'); } },

    // Select
    { id: 'select-subject', title: 'Subject', category: 'Select', enabled: () => ui.has('select-subject'), run: () => { ui.run('select-subject'); } },
    { id: 'select-color-range', title: 'Color Range…', category: 'Select', run: () => { ui.openDialog('color-range'); } },
    { id: 'select-refine-edge', title: 'Select and Mask…', category: 'Select', keys: ['Ctrl+Alt+R'], run: () => { ui.openDialog('select-mask'); } },
    { id: 'select-modify-expand', title: 'Expand…', category: 'Select', enabled: () => Boolean(ctl.doc.sel), run: () => { ui.askValues({ title: 'Expand selection', fields: [{ id: 'px', label: 'Expand by (px)', value: 8, min: 1, max: 200 }], onOk: v => ctl.growSelection(Number(v.px)) }); } },
    { id: 'select-modify-contract', title: 'Contract…', category: 'Select', enabled: () => Boolean(ctl.doc.sel), run: () => { ui.askValues({ title: 'Contract selection', fields: [{ id: 'px', label: 'Contract by (px)', value: 8, min: 1, max: 200 }], onOk: v => ctl.growSelection(-Number(v.px)) }); } },
    { id: 'select-modify-feather', title: 'Feather…', category: 'Select', keys: ['Shift+F6'], enabled: () => Boolean(ctl.doc.sel), run: () => { ui.askValues({ title: 'Feather selection', fields: [{ id: 'px', label: 'Feather radius (px)', value: 8, min: 1, max: 200 }], onOk: v => ctl.featherSelection(Number(v.px)) }); } },
    { id: 'select-modify-smooth', title: 'Smooth…', category: 'Select', enabled: () => Boolean(ctl.doc.sel), run: () => { ui.askValues({ title: 'Smooth selection', fields: [{ id: 'px', label: 'Sample radius (px)', value: 4, min: 1, max: 100 }], onOk: v => ctl.smoothSelection(Number(v.px)) }); } },
    { id: 'select-modify-border', title: 'Border…', category: 'Select', enabled: () => Boolean(ctl.doc.sel), run: () => { ui.askValues({ title: 'Border selection', fields: [{ id: 'px', label: 'Border width (px)', value: 6, min: 1, max: 100 }], onOk: v => ctl.borderSelection(Number(v.px)) }); } },
    { id: 'select-grow', title: 'Grow…', category: 'Select', enabled: () => Boolean(ctl.doc.sel), run: () => { ui.askValues({ title: 'Grow selection', note: 'Spreads over touching pixels of a similar colour.', fields: [{ id: 'tol', label: 'Tolerance (0-100)', value: 24, min: 1, max: 100 }], onOk: v => ctl.growSelectionByColor(Number(v.tol) * 2.55) }); } },
    { id: 'select-similar', title: 'Similar…', category: 'Select', enabled: () => Boolean(ctl.doc.sel), run: () => { ui.askValues({ title: 'Select similar', note: 'Selects every pixel in the picture with a colour like the selected ones.', fields: [{ id: 'tol', label: 'Tolerance (0-100)', value: 20, min: 1, max: 100 }], onOk: v => ctl.similarSelection(Number(v.tol) * 2.55) }); } },
    { id: 'select-save', title: 'Save Selection…', category: 'Select', enabled: () => Boolean(ctl.doc.sel), run: () => { ui.askValues({ title: 'Save selection', fields: [{ id: 'name', label: 'Channel name', value: `Alpha ${ctl.doc.alpha.length + 1}` }], onOk: v => ctl.saveSelection(String(v.name)) }); } },
    { id: 'select-load', title: 'Load Selection…', category: 'Select', enabled: () => ctl.doc.alpha.length > 0, run: () => { ui.askValues({ title: 'Load selection', fields: [{ id: 'ch', label: 'Channel', value: ctl.doc.alpha[0]?.id ?? '', options: ctl.doc.alpha.map(a => [a.id, a.name] as [string, string]) }, { id: 'op', label: 'Combine', value: 'replace', options: [['replace', 'New selection'], ['add', 'Add to selection'], ['subtract', 'Subtract from selection'], ['intersect', 'Intersect with selection']] }], onOk: v => ctl.loadSelection(String(v.ch), String(v.op) as 'replace') }); } },

    // View
    { id: 'view-zoom-in', title: 'Zoom In', category: 'View', keys: ['Ctrl+Plus', 'Ctrl+='], run: () => { ctl.zoomAt(ctl.view.zoom * 1.25); } },
    { id: 'view-zoom-out', title: 'Zoom Out', category: 'View', keys: ['Ctrl+Minus'], run: () => { ctl.zoomAt(ctl.view.zoom / 1.25); } },
    { id: 'view-zoom100', title: '100%', category: 'View', keys: ['Ctrl+1'], run: () => { ctl.zoomAt(1); } },
    { id: 'view-zoom-fit', title: 'Fit on Screen', category: 'View', keys: ['Ctrl+0'], run: () => { ctl.fit(); } },
    { id: 'view-rulers', title: 'Rulers', category: 'View', keys: ['Ctrl+R'], run: () => { ui.toggle('rulers'); } },
    { id: 'view-guides', title: 'Guides', category: 'View', keys: ['Ctrl+;'], run: () => { ui.toggle('guides'); } },
    { id: 'view-grid', title: 'Grid', category: 'View', keys: ['Ctrl+\\'], run: () => { ui.toggle('grid'); } },

    // Window
    { id: 'window-layers', title: 'Layers', category: 'Window', keys: ['F7'], run: () => { ui.toggle('layersDock'); } },
    { id: 'window-properties', title: 'Properties', category: 'Window', run: () => { ui.openProperties(); } },
    { id: 'window-history', title: 'History', category: 'Window', run: () => { ui.toggle('bottomDock'); } },
    { id: 'window-contextual-task-bar', title: 'Contextual Task Bar', category: 'Window', run: () => { ui.toggle('taskBar'); } },
    { id: 'window-ai-assistant', title: 'AI Tools', category: 'Window', keys: ['F8'], run: () => { ui.toggle('aiDock'); } },

    // Tools (single letter keys - handled in EditorPage.tsx keyboard handler)

    // Tools: generated from the shared tool registry so toolbar, menus, shortcuts and tests agree.
    ...toolCommands(ctl),
    { id: 'quick-mask', title: 'Edit in Quick Mask Mode', category: 'Select', keys: ['Q'], run: () => { ctl.toggleQuickMask(); } },

    // AI
    { id: 'ai-generative-fill', title: 'Generative Fill', category: 'AI', run: () => { ui.focusPrompt(); } },
    { id: 'ai-generative-expand', title: 'Generative Expand (Outpainting)', category: 'AI', run: () => { ui.openAi('outpaint'); } },
    { id: 'ai-prompt-to-edit', title: 'Prompt to Edit…', category: 'AI', run: () => { ui.openAi('prompt'); } },
    { id: 'ai-edit-with-references', title: 'Edit with References…', category: 'AI', run: () => { ui.openAi('refedit'); } },
    { id: 'ai-upscale', title: 'Upscale (2×–8×, tiled)…', category: 'AI', run: () => { ui.openDialog('upscale'); } },
    { id: 'ai-live-paint', title: 'Live Painting…', category: 'AI', run: () => { ui.openDialog('live'); } },
    { id: 'ai-image-to-image', title: 'Image to Image…', category: 'AI', run: () => { ui.openAi('i2i'); } },
    { id: 'ai-new-background', title: 'New Background / Image Layer…', category: 'AI', run: () => { ui.openAi('background'); } },
    { id: 'ai-blend-in', title: 'Blend It In…', category: 'AI', run: () => { ui.openAi('blend'); } },
    { id: 'ai-selection-to-area', title: 'Selection → AI Area', category: 'AI', enabled: () => Boolean(ctl.doc.sel), run: () => { ctl.setInpaintFromSelection(); } },
    { id: 'ai-clear-area', title: 'Clear AI Area', category: 'AI', enabled: () => Boolean(ctl.inpaintMask), run: () => { ctl.clearInpaint(); } },
    { id: 'ai-remove-background', title: 'Remove Background', category: 'AI', enabled: () => ui.has('remove-bg') && Boolean(ctl.doc.active), run: () => { ui.run('remove-bg'); } },
    { id: 'ai-select-subject', title: 'Select Subject', category: 'AI', enabled: () => ui.has('select-subject'), run: () => { ui.run('select-subject'); } },

    // Filter (real pixel operations on the active layer; limited to the selection when there is one)
    { id: 'filter-blur', title: 'Blur', category: 'Filter', enabled: () => Boolean(ctl.doc.active), run: () => { ctl.applyFilter('blur', 4); } },
    { id: 'filter-blur-strong', title: 'Strong Blur', category: 'Filter', enabled: () => Boolean(ctl.doc.active), run: () => { ctl.applyFilter('blur', 12); } },
    { id: 'filter-sharpen', title: 'Sharpen', category: 'Filter', enabled: () => Boolean(ctl.doc.active), run: () => { ctl.applyFilter('sharpen', 1); } },
    { id: 'filter-denoise', title: 'Noise Reduction', category: 'Filter', enabled: () => Boolean(ctl.doc.active), run: () => { ctl.applyFilter('denoise', 0.85); } },
    { id: 'filter-enhance', title: 'Auto Enhance', category: 'Filter', enabled: () => Boolean(ctl.doc.active), run: () => { ctl.applyFilter('enhance', 1); } },
    // Layer masks and rasterize
    { id: 'layer-mask-reveal', title: 'Add Mask: Reveal All', category: 'Layer', enabled: () => Boolean(ctl.doc.active), run: () => { ctl.addMask('reveal'); } },
    { id: 'layer-mask-hide', title: 'Add Mask: Hide All', category: 'Layer', enabled: () => Boolean(ctl.doc.active), run: () => { ctl.addMask('hide'); } },
    { id: 'layer-mask-selection', title: 'Add Mask from Selection', category: 'Layer', enabled: () => Boolean(ctl.doc.active && ctl.doc.sel), run: () => { ctl.addMask('selection'); } },
    { id: 'layer-mask-fill-black', title: 'Fill Mask with Black (hide)', category: 'Layer', enabled: () => Boolean(ctl.doc.active), run: () => { ctl.fillMask('black'); } },
    { id: 'layer-mask-fill-white', title: 'Fill Mask with White (reveal)', category: 'Layer', enabled: () => Boolean(ctl.doc.active), run: () => { ctl.fillMask('white'); } },
    { id: 'layer-mask-fill-fg', title: 'Fill Mask with Foreground Colour', category: 'Layer', enabled: () => Boolean(ctl.doc.active), run: () => { ctl.fillMask('fg'); } },
    { id: 'layer-mask-fill-bg', title: 'Fill Mask with Background Colour', category: 'Layer', enabled: () => Boolean(ctl.doc.active), run: () => { ctl.fillMask('bg'); } },
    { id: 'layer-mask-edit', title: 'Paint on Layer Mask', category: 'Layer', enabled: () => Boolean(ctl.doc.active?.mask), run: () => { ctl.setMaskEdit(true); } },
    { id: 'layer-mask-edit-pixels', title: 'Paint on Layer Pixels', category: 'Layer', enabled: () => Boolean(ctl.doc.active), run: () => { ctl.setMaskEdit(false); } },
    { id: 'layer-mask-link', title: 'Link Mask to Layer', category: 'Layer', enabled: () => Boolean(ctl.canUnlinkMask && ctl.doc.active?.maskXf), run: () => { ctl.setMaskLinked(true); } },
    { id: 'layer-mask-unlink', title: 'Unlink Mask from Layer', category: 'Layer', enabled: () => Boolean(ctl.canUnlinkMask && !ctl.doc.active?.maskXf), run: () => { ctl.setMaskLinked(false); } },
    { id: 'layer-smart-on', title: 'Smart Filters: Convert for Smart Filters', category: 'Layer', enabled: () => ctl.smartEligible && !ctl.doc.active?.smartFx, run: () => { ctl.setSmartFilters(true); } },
    { id: 'layer-smart-apply', title: 'Smart Filters: Apply (flatten into pixels)', category: 'Layer', enabled: () => Boolean(ctl.doc.active?.smartFx), run: () => { ctl.applySmartFilters(); } },
    { id: 'layer-smart-mask-add', title: 'Smart Filters: Add Filter Mask (reveal all)', category: 'Layer', enabled: () => Boolean(ctl.doc.active?.smartFx), run: () => { ctl.addFilterMask('reveal'); } },
    { id: 'layer-smart-mask-sel', title: 'Smart Filters: Filter Mask from Selection', category: 'Layer', enabled: () => Boolean(ctl.doc.active?.smartFx && ctl.doc.sel), run: () => { ctl.addFilterMask('selection'); } },
    { id: 'layer-smart-mask-delete', title: 'Smart Filters: Delete Filter Mask', category: 'Layer', enabled: () => Boolean(ctl.doc.active?.fmask), run: () => { ctl.deleteFilterMask(); } },
    { id: 'layer-mask-all-objects', title: 'Mask All Objects', category: 'Layer', enabled: () => Boolean(ctl.doc.active && ['image', 'paint', 'text', 'shape'].includes(ctl.doc.active.kind)), run: () => { void ctl.maskAllObjects(); } },
    { id: 'layer-smart-disable', title: 'Smart Filters: Disable / Enable', category: 'Layer', enabled: () => Boolean(ctl.doc.active?.smartFx), run: () => { ctl.setSmartFilters(!ctl.doc.active?.smartFx?.on); } },
    { id: 'layer-smart-clear', title: 'Smart Filters: Clear Smart Filters', category: 'Layer', enabled: () => Boolean(ctl.doc.active?.smartFx?.filters.length), run: () => { ctl.clearSmartFilters(); } },
    { id: 'layer-mask-link-toggle', title: 'Link / Unlink Layer Mask', category: 'Layer', enabled: () => Boolean(ctl.canUnlinkMask), run: () => { ctl.setMaskLinked(Boolean(ctl.doc.active?.maskXf)); } },
    { id: 'layer-mask-invert', title: 'Invert Mask', category: 'Layer', enabled: () => Boolean(ctl.doc.active?.mask), run: () => { ctl.invertLayerMask(); } },
    { id: 'layer-mask-apply', title: 'Apply Mask', category: 'Layer', enabled: () => Boolean(ctl.doc.active?.mask), run: () => { ctl.removeMask(true); } },
    { id: 'layer-mask-delete', title: 'Delete Mask', category: 'Layer', enabled: () => Boolean(ctl.doc.active?.mask), run: () => { ctl.removeMask(false); } },
    { id: 'layer-rasterize', title: 'Rasterize Layer', category: 'Layer', enabled: () => ctl.doc.active?.kind === 'text' || ctl.doc.active?.kind === 'shape', run: () => { if (ctl.doc.active) ctl.change(() => { ctl.doc.rasterize(ctl.doc.active!); }, 'Rasterize'); } },
    { id: 'layer-new-fill', title: 'New Fill Layer', category: 'Layer', run: () => { ctl.addFillLayer('solid'); ui.openPanel('adjustments'); } },
    { id: 'layer-new-fill-solid', title: 'New Fill Layer: Solid Color', category: 'Layer', run: () => { ctl.addFillLayer('solid'); ui.openPanel('adjustments'); } },
    { id: 'layer-new-fill-gradient', title: 'New Fill Layer: Gradient', category: 'Layer', run: () => { ctl.addFillLayer('gradient'); ui.openPanel('adjustments'); } },
    { id: 'layer-new-fill-pattern', title: 'New Fill Layer: Pattern', category: 'Layer', run: () => { ctl.addFillLayer('pattern'); ui.openPanel('adjustments'); } },
    { id: 'layer-new-colorlookup', title: 'New Adjustment Layer: Color Lookup (.cube)', category: 'Layer', run: () => { pickCube(ctl, (name, cube) => { ctl.addColorLookup(name, cube); ui.openPanel('adjustments'); }); } },
    { id: 'layer-vmask-reveal', title: 'Vector Mask: Reveal All', category: 'Layer', enabled: () => Boolean(ctl.doc.active), run: () => { ctl.addVectorMask('reveal'); } },
    { id: 'layer-vmask-hide', title: 'Vector Mask: Hide All', category: 'Layer', enabled: () => Boolean(ctl.doc.active), run: () => { ctl.addVectorMask('hide'); } },
    { id: 'layer-vmask-path', title: 'Vector Mask: Current Path', category: 'Layer', enabled: () => Boolean(ctl.doc.active && ctl.activePath), run: () => { ctl.addVectorMask('path'); } },
    { id: 'layer-vmask-delete', title: 'Vector Mask: Delete', category: 'Layer', enabled: () => Boolean(ctl.doc.active?.vmask), run: () => { ctl.deleteVectorMask(); } },
    { id: 'layer-vmask-toggle', title: 'Vector Mask: Enable/Disable', category: 'Layer', enabled: () => Boolean(ctl.doc.active?.vmask), run: () => { ctl.toggleVectorMask(); } },
    { id: 'layer-vmask-rasterize', title: 'Rasterize Vector Mask', category: 'Layer', enabled: () => Boolean(ctl.doc.active?.vmask), run: () => { ctl.rasterizeVectorMask(); } },
    { id: 'layer-vmask-edit-canvas', title: 'Vector Mask: Edit on Canvas', category: 'Layer', enabled: () => Boolean(ctl.doc.active?.vmask?.path), run: () => { ctl.editVectorMask(true); } },
    { id: 'layer-vmask-edit', title: 'Vector Mask: Edit as Work Path', category: 'Layer', enabled: () => Boolean(ctl.doc.active?.vmask?.path), run: () => { ctl.vectorMaskToWorkPath(); } },
    { id: 'layer-new-adjust', title: 'New Adjustment Layer', category: 'Layer', run: () => { ctl.change(() => { ctl.doc.addAdjust(); }, 'Adjustment layer'); ui.openProperties(); } },
    // More tools, selections and compositing that already exist in the editor engine
    { id: 'path-make-selection', title: 'Make Selection from Path', category: 'Path', keys: ['Ctrl+Enter'], enabled: () => Boolean(ctl.activePath), run: () => { ctl.pathToSelection(0); } },
    { id: 'path-fill', title: 'Fill Path', category: 'Path', enabled: () => Boolean(ctl.activePath), run: () => { ctl.fillPath(); } },
    { id: 'path-stroke', title: 'Stroke Path', category: 'Path', enabled: () => Boolean(ctl.activePath), run: () => { ctl.strokePath(); } },
    { id: 'path-from-selection', title: 'Make Work Path from Selection', category: 'Path', enabled: () => Boolean(ctl.doc.sel), run: () => { ctl.workPathFromSelection(); } },
    { id: 'path-new', title: 'New Path', category: 'Path', run: () => { ctl.newPath(); } },
    { id: 'path-delete', title: 'Delete Path', category: 'Path', enabled: () => Boolean(ctl.activePath), run: () => { const p = ctl.activePath; if (p) ctl.deletePath(p.id); } },
    { id: 'path-panel', title: 'Paths Panel', category: 'Window', run: () => { ui.set({ layersDock: true, layersTab: 'paths' }); } },
    { id: 'select-layer-pixels', title: 'Load Layer Pixels as Selection', category: 'Select', enabled: () => Boolean(ctl.doc.active), run: () => { ctl.selectLayerPixels(); } },
    { id: 'layer-via-copy', title: 'New Layer via Copy', category: 'Layer', enabled: () => Boolean(ctl.doc.sel && ctl.doc.active), run: () => { ctl.layerFromSelection(false); } },
    { id: 'layer-via-cut', title: 'New Layer via Cut', category: 'Layer', enabled: () => Boolean(ctl.doc.sel && ctl.doc.active), run: () => { ctl.layerFromSelection(true); } },
    { id: 'layer-merge-selected', title: 'Merge Selected Layers', category: 'Layer', enabled: () => ctl.selectedIds.size > 1, run: () => { ctl.mergeSelected(); } },
    { id: 'layer-clip', title: 'Clip to Layer Below', category: 'Layer', enabled: () => Boolean(ctl.doc.active), run: () => { ctl.toggleClip(); } },
    { id: 'layer-lock', title: 'Lock / Unlock Layer', category: 'Layer', enabled: () => Boolean(ctl.doc.active), run: () => { const L = ctl.doc.active; if (L) ctl.change(() => { L.locked = !L.locked; }, 'Lock'); } },
    { id: 'layer-distribute-h', title: 'Distribute Horizontally', category: 'Layer', enabled: () => ctl.selectedIds.size > 2, run: () => { ctl.distributeLayers('h'); } },
    { id: 'layer-distribute-v', title: 'Distribute Vertically', category: 'Layer', enabled: () => ctl.selectedIds.size > 2, run: () => { ctl.distributeLayers('v'); } },
    { id: 'layer-match-colors', title: 'Match Colours to Layers Below', category: 'Layer', enabled: () => Boolean(ctl.doc.active) && ctl.doc.layers.indexOf(ctl.doc.active!) > 0, run: () => { ctl.matchColors(0.6); } },
    { id: 'layer-blend-edges', title: 'Blend Edges', category: 'Layer', enabled: () => Boolean(ctl.doc.active), run: () => { ctl.blendEdges(1.5); } },
    { id: 'layer-shadow-contact', title: 'Shadow: Contact', category: 'Layer', enabled: () => Boolean(ctl.doc.active), run: () => { ctl.applyShadowPreset('contact'); } },
    { id: 'layer-shadow-soft', title: 'Shadow: Soft', category: 'Layer', enabled: () => Boolean(ctl.doc.active), run: () => { ctl.applyShadowPreset('soft'); } },
    { id: 'layer-shadow-long', title: 'Shadow: Long', category: 'Layer', enabled: () => Boolean(ctl.doc.active), run: () => { ctl.applyShadowPreset('long'); } },
    // View / Help
    { id: 'view-theme-navy', title: 'Theme: Studio Navy', category: 'View', run: () => { setTheme('navy'); } },
    { id: 'view-theme-darkgrey', title: 'Theme: Dark Grey', category: 'View', run: () => { setTheme('darkgrey'); } },
    { id: 'view-theme-midgrey', title: 'Theme: Medium Grey', category: 'View', run: () => { setTheme('midgrey'); } },
    { id: 'view-theme-lightgrey', title: 'Theme: Light Grey', category: 'View', run: () => { setTheme('lightgrey'); } },
    { id: 'view-reset-layout', title: 'Reset Panel Layout', category: 'View', run: () => { ui.resetLayout(); } },
    // Filter ▸ Noise / Stylize / Color Effects / Distort (each asks for one value, then runs a real pixel filter on the selected layer)
    { id: 'filter-noise', title: 'Add Noise…', category: 'Filter', enabled: () => Boolean(ctl.doc.active), run: () => { ui.askValues({ title: 'Add noise', note: 'Applies to the selected layer (inside the selection if there is one). Undo restores it.', fields: [{ id: 'v', label: 'Amount (0-100)', value: 25, min: 1, max: 100 }], onOk: v => { ctl.applyFilter('noise', Number(v.v)); } }); } },
    { id: 'filter-pixelate', title: 'Pixelate…', category: 'Filter', enabled: () => Boolean(ctl.doc.active), run: () => { ui.askValues({ title: 'Pixelate', note: 'Applies to the selected layer (inside the selection if there is one). Undo restores it.', fields: [{ id: 'v', label: 'Cell size (px)', value: 12, min: 1, max: 200 }], onOk: v => { ctl.applyFilter('pixelate', Number(v.v)); } }); } },
    { id: 'filter-emboss', title: 'Emboss…', category: 'Filter', enabled: () => Boolean(ctl.doc.active), run: () => { ui.askValues({ title: 'Emboss', note: 'Applies to the selected layer (inside the selection if there is one). Undo restores it.', fields: [{ id: 'v', label: 'Strength (0-100)', value: 40, min: 1, max: 100 }], onOk: v => { ctl.applyFilter('emboss', Number(v.v)); } }); } },
    { id: 'filter-edges', title: 'Find Edges…', category: 'Filter', enabled: () => Boolean(ctl.doc.active), run: () => { ui.askValues({ title: 'Find edges', note: 'Applies to the selected layer (inside the selection if there is one). Undo restores it.', fields: [{ id: 'v', label: 'Strength (0-100)', value: 40, min: 1, max: 100 }], onOk: v => { ctl.applyFilter('edges', Number(v.v)); } }); } },
    { id: 'filter-sepia', title: 'Sepia…', category: 'Filter', enabled: () => Boolean(ctl.doc.active), run: () => { ui.askValues({ title: 'Sepia', note: 'Applies to the selected layer (inside the selection if there is one). Undo restores it.', fields: [{ id: 'v', label: 'Amount (0-100)', value: 100, min: 1, max: 100 }], onOk: v => { ctl.applyFilter('sepia', Number(v.v)); } }); } },
    { id: 'filter-solarize', title: 'Solarize…', category: 'Filter', enabled: () => Boolean(ctl.doc.active), run: () => { ui.askValues({ title: 'Solarize', note: 'Applies to the selected layer (inside the selection if there is one). Undo restores it.', fields: [{ id: 'v', label: 'Threshold (0-100)', value: 50, min: 1, max: 100 }], onOk: v => { ctl.applyFilter('solarize', Number(v.v)); } }); } },
    { id: 'filter-vignette', title: 'Vignette…', category: 'Filter', enabled: () => Boolean(ctl.doc.active), run: () => { ui.askValues({ title: 'Vignette', note: 'Applies to the selected layer (inside the selection if there is one). Undo restores it.', fields: [{ id: 'v', label: 'Amount (0-100)', value: 50, min: 1, max: 100 }], onOk: v => { ctl.applyFilter('vignette', Number(v.v)); } }); } },
    { id: 'filter-ripple', title: 'Ripple…', category: 'Filter', enabled: () => Boolean(ctl.doc.active), run: () => { ui.askValues({ title: 'Ripple', note: 'Applies to the selected layer (inside the selection if there is one). Undo restores it.', fields: [{ id: 'v', label: 'Amount (0-100)', value: 40, min: 1, max: 100 }], onOk: v => { ctl.applyFilter('ripple', Number(v.v)); } }); } },
    { id: 'filter-twirl', title: 'Twirl…', category: 'Filter', enabled: () => Boolean(ctl.doc.active), run: () => { ui.askValues({ title: 'Twirl', note: 'Applies to the selected layer (inside the selection if there is one). Undo restores it.', fields: [{ id: 'v', label: 'Amount (0-100)', value: 50, min: 1, max: 100 }], onOk: v => { ctl.applyFilter('twirl', Number(v.v)); } }); } },
    { id: 'filter-depth-blur', title: 'Depth Effects: Depth Blur…', category: 'Filter', run: () => { ui.set({ depthFx: 'blur' }); ui.openPanel('depth'); } },
    { id: 'filter-depth-fog', title: 'Depth Effects: Atmospheric Depth…', category: 'Filter', run: () => { ui.set({ depthFx: 'fog' }); ui.openPanel('depth'); } },
    { id: 'filter-depth-grade', title: 'Depth Effects: Depth Colour Grade…', category: 'Filter', run: () => { ui.set({ depthFx: 'grade' }); ui.openPanel('depth'); } },
    { id: 'filter-ai-depth', title: 'AI Filters: Generate Depth Map…', category: 'Filter', run: () => { ui.openPanel('depth'); } },
    { id: 'layer-effects', title: 'Layer Effects (shadow, stroke…)', category: 'Layer', enabled: () => Boolean(ctl.doc.active), run: () => { ui.openProperties(); } },
    // Phase 4 additions
    { id: 'file-open-recent', title: 'Open Recent Project…', category: 'File', enabled: () => ui.has('open-recent'), run: () => { ui.run('open-recent'); } },
    { id: 'file-save-copy', title: 'Save a Copy…', category: 'File', keys: ['Ctrl+Alt+S'], run: () => { if (!ui.run('save-copy')) void fileSaveAs(ctl); } },
    { id: 'file-export-as', title: 'Export As…', category: 'File', keys: ['Ctrl+Alt+Shift+W'], run: () => { ui.run('export-as'); ui.openPanel('export'); } },
    { id: 'edit-step-backward', title: 'Step Backward', category: 'Edit', keys: ['Ctrl+Alt+Z'], enabled: () => ctl.doc.canUndo, run: () => { if (ctl.doc.canUndo) ctl.undo(); } },
    { id: 'edit-step-forward', title: 'Step Forward', category: 'Edit', keys: ['Ctrl+Shift+Alt+Z'], enabled: () => ctl.doc.canRedo, run: () => { if (ctl.doc.canRedo) ctl.redo(); } },
    { id: 'edit-stroke', title: 'Stroke Selection…', category: 'Edit', enabled: () => Boolean(ctl.doc.sel), run: () => { ui.askValues({ title: 'Stroke selection', note: 'Draws a line on the selection edge with the foreground colour.', fields: [{ id: 'px', label: 'Width (px)', value: 4, min: 1, max: 100 }], onOk: v => ctl.strokeSelection(Number(v.px)) }); } },
    { id: 'edit-preferences', title: 'Preferences…', category: 'Edit', keys: ['Ctrl+K'], run: () => { ui.askValues({ title: 'Preferences', note: 'Undo steps are kept per document. Lowering the number drops the oldest steps immediately.', fields: [{ id: 'hist', label: 'History states to keep (2-200)', value: 30, min: 2, max: 200 }], onOk: v => ctl.doc.setHistoryLimit(Number(v.hist)) }); } },
    { id: 'view-snap', title: 'Snap to Guides', category: 'View', run: () => { ui.toggle('snap'); } },
    { id: 'view-selection-edges', title: 'Selection Edges', category: 'View', keys: ['Ctrl+H'], run: () => { ui.toggle('selEdges'); } },
    { id: 'view-fullscreen', title: 'Full Screen', category: 'View', keys: ['F11'], run: () => { void (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen()).catch(() => ctl.message('Full screen is not available here.', 'info')); } },
    { id: 'window-toggle-panels', title: 'Toggle Panels', category: 'Window', keys: ['Tab'], run: () => { ui.toggleAllDocks(); } },
    { id: 'window-save-workspace', title: 'Save Workspace…', category: 'Window', run: () => { ui.askValues({ title: 'Save workspace', fields: [{ id: 'name', label: 'Name', value: 'My workspace' }], onOk: v => { if (!ui.saveWorkspace(String(v.name))) ctl.message('Choose a different name (built-in names cannot be replaced).', 'info'); } }); } },
    { id: 'window-switch-workspace', title: 'Switch Workspace…', category: 'Window', run: () => { const all = ui.allWorkspaces(); ui.askValues({ title: 'Switch workspace', fields: [{ id: 'w', label: 'Workspace', value: ui.get().workspace, options: all.map(w => [w.name, w.name] as [string, string]) }], onOk: v => { ui.switchWorkspace(String(v.w)); } }); } },
    { id: 'window-manage-panels', title: 'Manage Panels…', category: 'Window', run: () => { ui.openDialog('panels'); } },
    { id: 'window-arrange', title: 'Arrange Documents (unavailable: documents are tabs)', category: 'Window', enabled: () => ui.has('arrange-docs'), run: () => { ui.run('arrange-docs'); } },
    { id: 'help-model-manager', title: 'Model Manager', category: 'Help', enabled: () => ui.has('goto-models'), run: () => { ui.run('goto-models'); } },
    { id: 'help-model-licenses', title: 'Model Licenses', category: 'Help', enabled: () => ui.has('goto-models'), run: () => { ui.run('goto-models'); } },
    { id: 'help-diagnostics', title: 'Environment Diagnostics…', category: 'Help', run: () => { ui.openDialog('diagnostics'); } },
    { id: 'window-channels', title: 'Channels', category: 'Window', run: () => { ui.togglePanel('channels'); } },
    { id: 'window-info', title: 'Info', category: 'Window', run: () => { ui.togglePanel('info'); } },
    { id: 'window-navigator', title: 'Navigator', category: 'Window', run: () => { ui.togglePanel('navigator'); } },
    { id: 'window-histogram', title: 'Histogram', category: 'Window', run: () => { ui.togglePanel('histogram'); } },
    { id: 'window-adjustments', title: 'Adjustments', category: 'Window', run: () => { ui.togglePanel('adjustments'); } },
    { id: 'window-color', title: 'Color', category: 'Window', run: () => { ui.togglePanel('color'); } },
    { id: 'window-swatches', title: 'Swatches', category: 'Window', run: () => { ui.togglePanel('swatches'); } },
    { id: 'window-brushes', title: 'Brushes', category: 'Window', run: () => { ui.togglePanel('brushes'); } },
    { id: 'window-character', title: 'Character', category: 'Window', run: () => { ui.togglePanel('character'); } },
    { id: 'window-character-styles', title: 'Character Styles', category: 'Window', run: () => { ui.togglePanel('charstyles'); } },
    { id: 'window-paragraph-styles', title: 'Paragraph Styles', category: 'Window', run: () => { ui.togglePanel('parastyles'); } },
    { id: 'window-tool-presets', title: 'Tool Presets', category: 'Window', run: () => { ui.togglePanel('toolpresets'); } },
    { id: 'window-gradients', title: 'Gradients', category: 'Window', run: () => { ui.togglePanel('gradients'); } },
    { id: 'window-notes', title: 'Notes', category: 'Window', run: () => { ui.togglePanel('notes'); } },
    { id: 'window-styles', title: 'Styles', category: 'Window', run: () => { ui.togglePanel('layerstyles'); } },
    { id: 'window-tools', title: 'Tools', category: 'Window', run: () => { ui.set({ toolsVisible: !ui.get().toolsVisible }); } },
    { id: 'window-options', title: 'Options', category: 'Window', run: () => { ui.set({ optionsVisible: !ui.get().optionsVisible }); } },
    { id: 'window-patterns', title: 'Patterns', category: 'Window', run: () => { ui.togglePanel('patterns'); } },
    { id: 'window-shapes', title: 'Shapes', category: 'Window', run: () => { ui.togglePanel('shapes'); } },
    { id: 'window-glyphs', title: 'Glyphs', category: 'Window', run: () => { ui.togglePanel('glyphs'); } },
    { id: 'window-paragraph', title: 'Paragraph', category: 'Window', run: () => { ui.togglePanel('paragraph'); } },
    { id: 'window-brushsettings', title: 'Brush Settings', category: 'Window', run: () => { ui.togglePanel('brushsettings'); } },
    { id: 'window-clonesource', title: 'Clone Source', category: 'Window', run: () => { ui.togglePanel('clonesource'); } },
    { id: 'window-masks', title: 'Masks', category: 'Window', run: () => { ui.togglePanel('masks'); } },
    { id: 'window-export', title: 'Export', category: 'Window', run: () => { ui.togglePanel('export'); } },
    { id: 'window-depth', title: 'Depth Map', category: 'Window', run: () => { ui.togglePanel('depth'); } },
    { id: 'help-about', title: 'About AI Image Studio', category: 'Help', run: () => { ui.openDialog('about'); } },
  ];
}

/** Build a ready-made registry with the default bindings (user bindings load from storage). */
export function makeDefaultRegistry(ctl: C): CommandRegistry {
  const reg = new CommandRegistry(new LocalShortcutStorage());
  reg.register(createDefaultDefs(ctl));
  return reg;
}




export type RegionHint = 'selection' | 'painted' | 'whole';

export interface FillOptions { prompt: string; region: RegionHint; strength?: number }
export interface EditOptions { prompt: string; region?: RegionHint; strength?: number }
export interface ExpandOptions { prompt?: string }
export interface RemoveOptions { prompt?: string }
export interface SubjectOptions { prompt?: string }

export async function runFill(ctl: C, api: StudioApi, model: CatalogModel, o: FillOptions): Promise<{ ok: boolean; error?: string; layerId?: string }> {
  const mask = o.region === 'painted' ? ctl.inpaintMask : (ctl.doc.sel ? cloneMask(ctl.doc.sel) : null);
  if (!mask) return { ok: false, error: 'Select an area or paint with the AI brush first.' };
  if (!planInpaint(mask)) return { ok: false, error: 'The selection cannot be used for a fill.' };
  const prompt = (o.prompt || '').trim();
  if (!prompt) return { ok: false, error: 'Describe what should appear in the selected area.' };
  const r = await fillRegion(api, model, { image: ctl.recompose(), mask, prompt, strength: o.strength ?? 0.6 });
  if (!r.ok) return { ok: false, error: r.error };
  const { canvas: out, x: px, y: py } = r.patch, plan = { x: px, y: py, w: out.width, h: out.height };
  const L = ctl.doc.addImage(out, 'AI fill', 'image', false);
  L.cx = plan.x + plan.w / 2; L.cy = plan.y + plan.h / 2;
  ctl.doc.reorder(L.id, ctl.doc.layers.length); ctl.doc.activeId = L.id;
  ctl.doc.commit('AI fill'); ctl.markDirty(); ctl.emit();
  return { ok: true, layerId: L.id };
}

export async function runEdit(ctl: C, api: StudioApi, model: CatalogModel, o: EditOptions): Promise<{ ok: boolean; error?: string; layerId?: string }> {
  const prompt = (o.prompt || '').trim();
  if (!prompt) return { ok: false, error: 'Describe the edit you want.' };
  if (o.region === 'selection' && ctl.doc.sel) return runFill(ctl, api, model, { prompt, region: 'selection', strength: o.strength ?? 0.6 });
  const mode = model.tasks.includes('edit') ? 'edit' : 'img2img';
  const comp = ctl.recompose();
  const params: GenParams = {
    mode, prompt, negative: 'text, watermark, blurry, artifacts', width: comp.width, height: comp.height,
    steps: model.defaults.steps, cfg: model.defaults.cfg, sampler: model.defaults.sampler, seed: -1, count: 1,
    strength: o.strength ?? 0.6, initImage: comp.toDataURL('image/png'),
  };
  const r = await api.generate.start({ modelId: model.id, params });
  if (!r.ok || !r.items?.length) return { ok: false, error: r.cancelled ? 'Cancelled.' : r.error || 'The engine did not return a picture.' };
  const img = await loadImage(imageUrl(r.items[0].id));
  const L = ctl.doc.addImage(img, 'AI edit', 'image', false);
  L.cx = ctl.doc.w / 2; L.cy = ctl.doc.h / 2;
  ctl.doc.reorder(L.id, ctl.doc.layers.length); ctl.doc.activeId = L.id;
  ctl.doc.commit('AI edit'); ctl.markDirty(); ctl.emit();
  return { ok: true, layerId: L.id };
}


/* -------------------------------------------------------------------------------------------- */
/* File / clipboard helpers (used by the command run bodies)                                  */
/* -------------------------------------------------------------------------------------------- */

async function fileSave(ctl: C): Promise<void> {
  const doc = ctl.doc;
  const json = serializeProject(doc);
  if (!studio) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([json], { type: 'application/json' }));
    a.download = `${doc.name}.lasproj`;
    a.click();
    return;
  }
  const r = await studio.editor.projectSave({ json, defaultName: doc.name, path: ctl.filePath });
  if (r.ok && r.path) {
    ctl.filePath = r.path; ctl.dirty = false;
    doc.name = r.path.split(/[\\/]/).pop()!.replace(/\.lasproj$/, '');
    ctl.emit();
  } else if (!r.ok) toast(ctl, r.error || 'Could not save the project.');
}

async function fileSaveAs(ctl: C): Promise<void> {
  const doc = ctl.doc;
  if (!studio) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([await serializeProject(doc)], { type: 'application/json' }));
    a.download = `${doc.name || 'Untitled'}.lasproj`;
    a.click(); return;
  }
  const r = await studio.editor.projectSave({ json: await serializeProject(doc), defaultName: doc.name || 'Untitled', path: null });
  if (r.ok && r.path) { ctl.filePath = r.path; ctl.dirty = false; doc.name = r.path.split(/[\\/]/).pop()!.replace(/\.lasproj$/, ''); ctl.emit(); }
  else if (!r.ok) toast(ctl, r.error || 'Could not save the project.');
}

async function fileExport(ctl: C): Promise<void> {
  const doc = ctl.doc;
  if (!studio) {
    const a = document.createElement('a');
    a.href = doc.flatten(false).toDataURL('image/png');
    a.download = `${doc.name || 'Untitled'}.png`;
    a.click(); return;
  }
  const r = await studio.design.export({ dataUrl: doc.flatten(false).toDataURL('image/png'), defaultName: doc.name || 'Untitled', format: 'png' });
  if (r.ok && r.path) toast(ctl, `Saved to ${r.path}`);
  else if (!r.ok) toast(ctl, r.error || 'Export failed.');
}

/** Paste Into / Paste Outside need a selection: the pasted picture gets a layer mask from it (or from its inverse). */
export async function pasteImageUrls(ctl: C, urls: string[], mode: 'normal' | 'into' | 'outside' = 'normal'): Promise<number> {
  if (mode !== 'normal' && !ctl.doc.sel) { ctl.message(mode === 'into' ? 'Paste Into needs a selection. Make one first.' : 'Paste Outside needs a selection. Make one first.', 'info'); return 0; }
  let n = 0;
  for (const dataUrl of urls) {
    try {
      const img = await loadImage(dataUrl);
      ctl.change(() => {
        const L = ctl.doc.addImage(img, 'Pasted image'), sel = ctl.doc.sel;
        if (mode !== 'normal' && sel) { L.mask = ctl.docMaskToLayerMask(L, mode === 'into' ? sel : invertMask(sel), true); L.maskOn = true; ctl.doc.bump(L, 'mask'); }
      }, mode === 'into' ? 'Paste into' : mode === 'outside' ? 'Paste outside' : 'Paste image'); n++;
    } catch { /* skip unreadable image data */ }
  }
  ctl.fit(); return n;
}
async function pasteImages(ctl: C, mode: 'normal' | 'into' | 'outside' = 'normal'): Promise<void> {
  await pasteImageUrls(ctl, await readClipboardImages(), mode);
}

export async function runExpand(ctl: C, api: StudioApi, model: CatalogModel, o: ExpandOptions): Promise<{ ok: boolean; error?: string }> {
  const w = Math.max(64, Math.round(ctl.doc.w * 1.25));
  const h = Math.max(64, Math.round(ctl.doc.h * 1.25));
  const padX = Math.round((w - ctl.doc.w) / 2), padY = Math.round((h - ctl.doc.h) / 2);
  const orig = ctl.recompose();
  ctl.doc.resizeCanvas(w, h, -padX, -padY);          // content stays, canvas grows
  ctl.doc.activeId = ctl.doc.activeId ?? null;
  const base = ctl.recompose();                      // extended composite, content in place
  const d = base.getContext('2d')!.getImageData(0, 0, w, h).data;
  const origAlpha = alphaToMask(d, w, h);            // 0/255 per pixel of the ORIGINAL content
  const border = newMask(w, h);
  for (let i = 0; i < border.data.length; i++) border.data[i] = 0;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      const inOriginal = x >= padX && x < w - padX && y >= padY && y < h - padY;
      border.data[i] = inOriginal ? (origAlpha.data[i] > 127 ? 0 : 255) : 255;
    }
  }
  ctl.inpaintMask = border;                          // reuse the AI-brush pipeline for the new area
  const prompt = (o.prompt || '').trim() || 'Extend the picture seamlessly and blend with the edges.';
  const params: GenParams = {
    mode: 'img2img', prompt, negative: 'text, watermark, blurry, artifacts', width: w, height: h,
    steps: model.defaults.steps, cfg: model.defaults.cfg, sampler: model.defaults.sampler, seed: -1, count: 1,
    strength: 0.85, initImage: base.toDataURL('image/png'),
  };
  const r = await api.generate.start({ modelId: model.id, params });
  if (!r.ok || !r.items?.length) { ctl.inpaintMask = null; return { ok: false, error: r.cancelled ? 'Cancelled.' : r.error || 'The engine did not return a picture.' };
  }
  const img = await loadImage(imageUrl(r.items[0].id));
  const out = makeCanvas(w, h), ox = out.getContext('2d')!;
  ox.imageSmoothingQuality = 'high'; ox.drawImage(img, 0, 0, w, h);
  ox.globalCompositeOperation = 'destination-in';
  ox.drawImage(softMask(border), 0, 0);
  const L = ctl.doc.addImage(out, 'AI extend', 'image', false);
  ctl.doc.reorder(L.id, ctl.doc.layers.length); ctl.doc.activeId = L.id;
  ctl.doc.commit('AI expand'); ctl.markDirty(); ctl.emit();
  ctl.inpaintMask = null;
  return { ok: true };
}

export async function runBgRemove(ctl: C, api: StudioApi, model: CatalogModel, o: RemoveOptions): Promise<{ ok: boolean; error?: string; layerId?: string }> {
  const remover = await getRemover(model.id);
  const src = ctl.recompose();
  const d = src.getContext('2d')!.getImageData(0, 0, src.width, src.height);
  const rgba: Rgba = { data: d.data, width: src.width, height: src.height };
  const matte = await remover.matte(rgba);
  const out = makeCanvas(matte.w, matte.h), x = out.getContext('2d')!;
  x.imageSmoothingEnabled = false; x.drawImage(src, 0, 0);
  const id = x.createImageData(matte.w, matte.h);
  for (let i = 0; i < matte.data.length; i++) { id.data[i * 4] = d.data[i * 4]; id.data[i * 4 + 1] = d.data[i * 4 + 1]; id.data[i * 4 + 2] = d.data[i * 4 + 2]; id.data[i * 4 + 3] = matte.data[i]; }
  x.putImageData(id, 0, 0);
  const L = ctl.doc.addImage(out, 'AI background remove', 'image', false);
  L.cx = ctl.doc.w / 2; L.cy = ctl.doc.h / 2; L.sx = 1; L.sy = 1;
  const active = ctl.doc.activeId;
  ctl.doc.reorder(L.id, ctl.doc.layers.length); ctl.doc.activeId = active ?? L.id;
  ctl.doc.commit('AI background remove'); ctl.markDirty(); ctl.emit();
  return { ok: true, layerId: L.id };
}

function toast(ctl: C, text: string) {
  // ctl.message is only wired by the app component; callers without a toast
  // (e.g. node tests) simply lose the message instead of crashing.
  const m = (ctl as unknown as { message?: (t: string, k?: string) => void }).message;
  if (m) m(text, 'info');
}


export async function runSelectSubject(ctl: C, api: StudioApi, model: CatalogModel, o: SubjectOptions): Promise<{ ok: boolean; error?: string; layerId?: string }> {
  const sam = await getSam();
  const src = ctl.recompose();
  const d = src.getContext('2d')!.getImageData(0, 0, src.width, src.height);
  const rgba: Rgba = { data: d.data, width: src.width, height: src.height };
  let prompt: SamPrompt = { points: [{ x: ctl.doc.w / 2, y: ctl.doc.h / 2, fg: true }] };
  if (ctl.doc.sel) {
    prompt = { points: [{ x: ctl.doc.sel.w / 2, y: ctl.doc.sel.h / 2, fg: true }] };
  } else if (ctl.doc.active) {
    prompt = { points: [{ x: ctl.doc.active!.cx, y: ctl.doc.active!.cy, fg: true }] };
  }
  const p = await sam.segment(rgba, prompt);
  const m = p.mask;
  const out = makeCanvas(m.w, m.h), x = out.getContext('2d')!;
  x.imageSmoothingEnabled = false; x.drawImage(src, 0, 0);
  const id = x.createImageData(m.w, m.h);
  for (let i = 0; i < m.data.length; i++) { id.data[i * 4] = d.data[i * 4]; id.data[i * 4 + 1] = d.data[i * 4 + 1]; id.data[i * 4 + 2] = d.data[i * 4 + 2]; id.data[i * 4 + 3] = m.data[i]; }
  x.putImageData(id, 0, 0);
  const L = ctl.doc.addImage(out, 'AI subject', 'cutout', false);
  L.cx = ctl.doc.w / 2; L.cy = ctl.doc.h / 2;
  ctl.doc.reorder(L.id, ctl.doc.layers.length); ctl.doc.activeId = L.id;
  ctl.doc.commit('AI subject selection'); ctl.markDirty(); ctl.emit();
  return { ok: true, layerId: L.id };
}

export async function runUndoAI(ctl: C, api: StudioApi, model: CatalogModel, o: unknown): Promise<{ ok: boolean; label?: string; error?: string }> {
  // AI operations are committed with labels that start with 'AI'. Undoing
  // past them is safe because redo() restores the non-AI steps.
  const prev = ctl.doc.undo();
  if (prev === null) return { ok: false, error: 'Nothing to undo.' };
  if (!/^AI/.test(prev)) { ctl.doc.redo(); return { ok: false, error: 'The last change was not an AI operation.' };
  }
  return { ok: true, label: prev };
}

/* -------------------------------------------------------------------------------------------- */
/* Small shared visuals for the AI run bodies (aiOps private)                                 */
/* -------------------------------------------------------------------------------------------- */

// re-export the shared typing shape used across the AI run bodies
export type { Rgba, SamPrompt };
