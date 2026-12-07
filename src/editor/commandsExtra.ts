/** Phase 3 menu commands, last group: Layer Comps, Print, Revert, Color Decontaminate, Disable Filter Mask, Layer Content Options. */
import type { EditorController } from './controller';
import type { CommandDef } from './commandRegistry';
import { ui } from './uiState';
import { defringe } from './matte';
import { exportCanvasesZip } from './exportImage';
import { applyComp, captureStates, cleanCompName, uniqueCompName } from './layerComps';
import { layerBoundsOf, type BoundsMeta } from './groups';
import { CHECKER_THEMES, COLOR_CHOICES, getPrefs, resetPrefs, setPrefs } from './prefs';
import { AUTOSAVE_CHOICES, ago, clearSnapshot, getSnapshot } from './autosave';
import { cleanPpi, cleanUnit, printSizeZoom, UNIT_NAMES } from './units';
import { guideLayout, guidesFromRect, mergeGuides } from './guideLayout';
import { buildBundle, mergeLib, mergeShapes, parseBundle } from './presetBundle';
import { loadLib, saveLib } from './typeStyles';
import { loadLibrary, saveLibrary } from './customShape';
import { pickFiles } from './commandsBatch';
import { exportTextFile } from './exportImage';
import { checkProfile } from '../design/iccBrowser';
import { currentTheme, setTheme, THEMES, isThemeId } from '../theme';
import { historyLogText } from './historyLog';
import { PREVIEW_SIZES, getPreviewPx, setPreview } from './typeStyles';
import { dataSetFileNames } from './dataSets';
import { defaultSliceName, sliceFromDrag } from './slices';

/** Prints one picture through a hidden page so the app around it is not printed. */

async function recoverFlowImpl(ctl: EditorController, silent: boolean) {
  const s = await getSnapshot();
  if (!s) { if (!silent) ctl.message('There is no recovery copy on this computer.', 'info'); return; }
  ui.askValues({ title: 'Recover unsaved work?', note: `A recovery copy of "${s.name}" was saved ${ago(Date.now() - s.time)}. It exists because the app closed while the picture had unsaved changes.`, okLabel: 'Continue', fields: [{ id: 'a', label: 'What to do', value: 'recover', options: [['recover', 'Open the recovery copy'], ['later', 'Ask me again later'], ['discard', 'Delete the recovery copy']] }], onOk: v => { if (v.a === 'recover') void ctl.recoverSnapshot().then((ok: boolean) => { if (ok) { ctl.message('Recovered. Save the picture to keep it.', 'ok'); void clearSnapshot(); } }); else if (v.a === 'discard') { void clearSnapshot(); ctl.message('Recovery copy deleted.', 'ok'); } } });
}
export function printCanvas(c: HTMLCanvasElement, title: string): boolean {
  const f = document.createElement('iframe'); f.setAttribute('aria-hidden', 'true'); f.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0;';
  f.srcdoc = `<!doctype html><title>${title.replace(/[<&>]/g, '')}</title><style>@page{margin:10mm}html,body{margin:0;background:#fff}img{display:block;max-width:100%;max-height:97vh;margin:0 auto;object-fit:contain}</style><img alt="" src="${c.toDataURL('image/png')}">`;
  f.onload = () => { const w = f.contentWindow; if (!w) return; const img = w.document.images[0], go = () => { w.focus(); w.print(); setTimeout(() => f.remove(), 2000); }; if (img.complete) go(); else img.onload = go; };
  document.body.appendChild(f); return true;
}

export function extraDefs(ctl: EditorController): CommandDef[] {
  const doc = () => ctl.doc, comps = () => doc().comps;
  const proofName = () => { const st = ctl.proofSetup, n = ctl.proofProfile?.name ?? 'FOGRA39L Coated'; return st.kind === 'cvd' ? (st.cvd === 'deutan' ? 'Deuteranopia-type colour blindness' : 'Protanopia-type colour blindness') : st.kind === 'plate' ? `${({ c: 'cyan', m: 'magenta', y: 'yellow', k: 'black', cmy: 'CMY' } as Record<string, string>)[st.plate ?? 'c']} ink of ${n}` : n; };
  const setProof = (st: typeof ctl.proofSetup) => { ctl.proofSetup = st; ctl.proofOn = true; ctl.emit(); ctl.message(`Proof Colors on: ${proofName()}. This only changes what you see; your file and exports are not changed.`, 'ok'); };
  const exportPresets = () => {
      const text = buildBundle({ typeStyles: loadLib(), customShapes: loadLibrary(), prefs: getPrefs() });
      void exportTextFile(text, 'presets', 'json', 'application/json').then(() => ctl.message('Exported your type styles, custom shapes and display preferences.', 'ok'));
  };
  const importPresets = () => { void (async () => {
      const f = (await pickFiles(false, '.json,application/json'))[0]; if (!f) return;
      const r = parseBundle(await f.text()); if (!r.ok) { ctl.message(r.error, 'error'); return; }
      const b = r.bundle; let n = 0;
      if (b.typeStyles) { saveLib(mergeLib(loadLib(), b.typeStyles)); n += b.typeStyles.char.length + b.typeStyles.para.length; }
      if (b.customShapes) { saveLibrary(mergeShapes(loadLibrary(), b.customShapes)); n += b.customShapes.length; }
      if (b.prefs) setPrefs(b.prefs);
      ctl.emit(); ctl.message(`Imported ${n} preset${n === 1 ? '' : 's'}${b.prefs ? ' and the display preferences' : ''}. Reopen the Styles or Shapes panel to see them.`, 'ok');
  })(); };
  return [
    { id: 'window-layer-comps', title: 'Layer Comps…', category: 'Window', enabled: () => doc().layers.length > 0, run: () => {
      const names = comps().map(c => c.name);
      ui.askValues({ title: 'Layer comps', note: `Saved comps: ${names.join(', ') || 'none yet'}. A comp remembers which layers are shown, where they are, their size, turn, opacity and blend mode, so one file can hold several versions of a design.`, fields: [{ id: 'act', label: 'Action', value: names.length ? 'apply' : 'new', options: [['new', 'Save the current state as a new comp'], ['apply', 'Apply the named comp'], ['update', 'Update the named comp with the current state'], ['delete', 'Delete the named comp']] }, { id: 'name', label: 'Comp name', value: names[0] ?? 'Layer Comp' }], onOk: v => {
        const name = cleanCompName(v.name), act = String(v.act), cur = comps().find(c => c.name.toLowerCase() === name.toLowerCase());
        if (act === 'new') { if (!name) return; const nn = uniqueCompName(names, name); doc().comps = [...comps(), { name: nn, note: '', states: captureStates(doc().layers) }]; ctl.markDirty(); ctl.emit(); ctl.message(`Saved the comp “${nn}”.`, 'ok'); return; }
        if (!cur) { ctl.message(`There is no comp named “${name}”.`, 'info'); return; }
        if (act === 'delete') { doc().comps = comps().filter(c => c !== cur); ctl.markDirty(); ctl.emit(); ctl.message(`Deleted “${cur.name}”.`, 'ok'); }
        else if (act === 'update') { cur.states = captureStates(doc().layers); ctl.markDirty(); ctl.emit(); ctl.message(`Updated “${cur.name}”.`, 'ok'); }
        else { let r = { changed: 0, untouched: 0, missing: 0 }; ctl.change(() => { r = applyComp(cur, doc().layers); for (const l of doc().layers) doc().bump(l); }, `Apply comp ${cur.name}`); ctl.message(`Applied “${cur.name}”: ${r.changed} layer${r.changed === 1 ? '' : 's'} changed${r.untouched ? `, ${r.untouched} newer layer${r.untouched === 1 ? '' : 's'} left as they are` : ''}${r.missing ? `, ${r.missing} saved layer${r.missing === 1 ? ' was' : 's were'} deleted since` : ''}.`, 'ok'); }
      } });
    } },
    { id: 'file-export-layer-comps', title: 'Layer Comps to Files…', category: 'File', enabled: () => comps().length > 0, run: () => { void (async () => {
      const list = comps(), names = dataSetFileNames(list.map(c => ({ name: c.name, values: {} }))), before = captureStates(doc().layers), items: { name: string; canvas: HTMLCanvasElement }[] = [];
      for (let i = 0; i < list.length; i++) { applyComp(list[i], doc().layers); for (const l of doc().layers) doc().bump(l); const f = doc().flatten(true), c = document.createElement('canvas'); c.width = f.width; c.height = f.height; c.getContext('2d')!.drawImage(f, 0, 0); items.push({ name: names[i], canvas: c }); }
      applyComp({ name: '', note: '', states: before }, doc().layers); for (const l of doc().layers) doc().bump(l); ctl.emit();
      const r = await exportCanvasesZip(items, `${doc().name || 'image'}-comps`);
      ctl.message(r.ok ? (r.path ? `Saved ${r.count} picture${r.count === 1 ? '' : 's'}, one per layer comp.` : 'Export cancelled.') : (r.error ?? 'Could not export the comps.'), r.ok ? 'ok' : 'error');
    })().catch(e => { ctl.message(`Could not export the comps: ${e instanceof Error ? e.message : e}`, 'error'); }); } },
    { id: 'file-print', title: 'Print…', category: 'File', keys: ['Ctrl+P'], enabled: () => doc().layers.length > 0, run: () => { printCanvas(doc().flatten(false), doc().name || 'Picture'); } },
    { id: 'file-revert', title: 'Revert', category: 'File', enabled: () => Boolean(ctl.filePath), run: () => {
      if (!ctl.filePath) { ctl.message('This picture has not been saved as a project yet, so there is nothing to go back to.', 'info'); return; }
      if (!ui.has('revert-project')) { ctl.message('Revert needs the desktop app, which can read the saved project again.', 'info'); return; }
      ui.askValues({ title: 'Revert', note: ctl.dirty ? 'Go back to the last saved version of this project? Changes since saving are lost.' : 'This project has no unsaved changes. Reload it from the saved file anyway?', fields: [], okLabel: 'Revert', onOk: () => { ui.run('revert-project'); } });
    } },
    { id: 'workspace-essentials', title: 'Workspace: Essentials', category: 'Window', run: () => { ui.switchWorkspace('Essentials'); ctl.message('Workspace: Essentials.', 'ok'); } },
    { id: 'workspace-photography', title: 'Workspace: Photography', category: 'Window', run: () => { ui.switchWorkspace('Photography'); ctl.message('Workspace: Photography.', 'ok'); } },
    { id: 'workspace-painting', title: 'Workspace: Painting', category: 'Window', run: () => { ui.switchWorkspace('Painting'); ctl.message('Workspace: Painting.', 'ok'); } },
    { id: 'workspace-pixel-art', title: 'Workspace: Pixel Art', category: 'Window', run: () => { ui.switchWorkspace('Pixel Art'); ctl.message('Workspace: Pixel Art.', 'ok'); } },
    { id: 'workspace-graphic-web', title: 'Workspace: Graphic and Web', category: 'Window', run: () => { ui.switchWorkspace('Graphic and Web'); ctl.message('Workspace: Graphic and Web.', 'ok'); } },
    { id: 'window-delete-workspace', title: 'Delete Workspace…', category: 'Window', enabled: () => ui.get().workspaces.length > 0, run: () => {
      const mine = ui.get().workspaces; if (!mine.length) { ctl.message('You have not saved any workspaces yet. The built-in ones cannot be deleted.', 'info'); return; }
      ui.askValues({ title: 'Delete workspace', note: 'Only workspaces you saved can be deleted.', fields: [{ id: 'w', label: 'Workspace', value: mine[0].name, options: mine.map((w): [string, string] => [w.name, w.name]) }], okLabel: 'Delete', onOk: v => { ui.deleteWorkspace(String(v.w)); ctl.message(`Deleted workspace "${v.w}".`, 'ok'); } });
    } },
    { id: 'prefs-file-handling', title: 'Preferences: File Handling…', category: 'Edit', run: () => {
      const p = getPrefs();
      ui.askValues({ title: 'File Handling', note: 'While a picture has unsaved changes, a recovery copy is kept on this computer so work survives a crash or power cut. It is removed after you save. It is not a replacement for File > Save.', fields: [
        { id: 'm', label: 'Keep a recovery copy', value: p.autosaveMin, options: AUTOSAVE_CHOICES.map(([m, l]) => [String(m), l] as [string, string]) },
        { id: 'c', label: 'Stored recovery copy', value: 'keep', options: [['keep', 'Keep'], ['delete', 'Delete it now']] },
      ], onOk: v => { setPrefs({ autosaveMin: Number(v.m) }); if (v.c === 'delete') { void clearSnapshot(); ctl.lastAutosave = 0; } ctl.message(Number(v.m) > 0 ? `A recovery copy will be kept ${AUTOSAVE_CHOICES.find(c => c[0] === Number(v.m))?.[1].toLowerCase()} while there are unsaved changes.` : 'Recovery copies are off.', 'ok'); } });
    } },
    { id: 'file-recover-unsaved', title: 'Recover Unsaved Work…', category: 'File', run: () => { void recoverFlowImpl(ctl, false); } },
    { id: 'file-recover-check', title: 'Recover Unsaved Work (on start)', category: 'File', run: () => { void recoverFlowImpl(ctl, true); } },
    { id: 'prefs-pen-tablet', title: 'Preferences: Pen & Tablet…', category: 'Edit', run: () => { ui.openDialog('pentest'); } },
    { id: 'prefs-units-rulers', title: 'Preferences: Units & Rulers…', category: 'Edit', run: () => {
      const p = getPrefs();
      ui.askValues({ title: 'Units & Rulers', note: 'Pictures do not store a resolution, so inches, centimetres, millimetres and points use the pixels-per-inch below. This changes the rulers and View > Print Size only; it does not change any export.', fields: [
        { id: 'u', label: 'Ruler units', value: p.rulerUnit, options: UNIT_NAMES },
        { id: 'ppi', label: 'Resolution (pixels per inch)', value: p.docPpi, min: 1, max: 2400, step: 1 },
      ], onOk: v => { setPrefs({ rulerUnit: cleanUnit(v.u), docPpi: cleanPpi(Number(v.ppi)) }); ctl.emit(); ctl.message(`Rulers now show ${UNIT_NAMES.find(n => n[0] === getPrefs().rulerUnit)?.[1].toLowerCase()} at ${getPrefs().docPpi} pixels per inch.`, 'ok'); } });
    } },
    { id: 'view-print-size', title: 'Print Size', category: 'View', run: () => { const p = getPrefs(); ctl.zoomAt(printSizeZoom(p.docPpi)); ctl.message(`Zoomed so that the picture appears at its printed size for ${p.docPpi} pixels per inch (assumes a 96 dpi screen; real screens differ).`, 'ok'); } },
    { id: 'prefs-guides-grid', title: 'Preferences: Guides, Grid & Slices…', category: 'Edit', run: () => {
      const p = getPrefs();
      ui.askValues({ title: 'Guides, Grid & Slices', note: 'Grid spacing 0 means automatic (changes with zoom). Snapping to the grid uses this spacing too.', fields: [
        { id: 'sp', label: 'Grid spacing (pixels)', value: p.gridSpacing, min: 0, max: 1000, step: 1 },
        { id: 'gc', label: 'Grid colour', value: p.gridColor, options: COLOR_CHOICES },
        { id: 'uc', label: 'Guide colour', value: p.guideColor, options: COLOR_CHOICES },
      ], onOk: v => { setPrefs({ gridSpacing: Number(v.sp), gridColor: String(v.gc), guideColor: String(v.uc) }); ctl.emit(); ctl.message('Guide and grid settings saved.', 'ok'); } });
    } },
    { id: 'prefs-transparency', title: 'Preferences: Transparency…', category: 'Edit', run: () => {
      const p = getPrefs(), cur = CHECKER_THEMES.find(t => t[2][0] === p.checkerLight && t[2][1] === p.checkerDark)?.[0] ?? 'light';
      ui.askValues({ title: 'Transparency', note: 'The checkerboard shown behind transparent areas. It is only a display setting; exported files are not affected.', fields: [
        { id: 'sz', label: 'Checker size (pixels)', value: p.checkerSize, min: 4, max: 48, step: 1 },
        { id: 'th', label: 'Colours', value: cur, options: CHECKER_THEMES.map((t): [string, string] => [t[0], t[1]]) },
      ], onOk: v => { const t = CHECKER_THEMES.find(x => x[0] === v.th) ?? CHECKER_THEMES[0]; setPrefs({ checkerSize: Number(v.sz), checkerLight: t[2][0], checkerDark: t[2][1] }); ctl.emit(); ctl.message('Transparency display saved.', 'ok'); } });
    } },
    { id: 'prefs-performance', title: 'Preferences: Performance…', category: 'Edit', run: () => {
      ui.askValues({ title: 'Performance', note: 'Undo steps are kept per document. Large pictures may keep fewer steps than you ask for, to protect memory. Lowering the number drops the oldest steps now.', fields: [{ id: 'hist', label: 'History states to keep (2-200)', value: 30, min: 2, max: 200 }], onOk: v => { ctl.doc.setHistoryLimit(Number(v.hist)); ctl.message('History limit updated.', 'ok'); } });
    } },
    { id: 'prefs-reset', title: 'Reset Preferences', category: 'Edit', run: () => { resetPrefs(); ctl.emit(); ctl.message('Guide, grid and transparency settings are back to their defaults.', 'ok'); } },
    { id: 'view-clear-guides', title: 'Clear Guides', category: 'View', enabled: () => ctl.guideAll.length > 0, run: () => { const n = ctl.guideAll.length; ctl.setGuidesHook?.([]); ctl.message(n ? `Removed ${n} guide${n === 1 ? '' : 's'}.` : 'There are no guides.', 'ok'); } },
    { id: 'view-lock-guides', title: 'Lock Guides', category: 'View', run: () => { ctl.guidesLocked = !ctl.guidesLocked; ctl.emit(); ctl.message(ctl.guidesLocked ? 'Guides locked: they cannot be added or dragged.' : 'Guides unlocked.', 'ok'); } },
    { id: 'view-new-guide', title: 'New Guide…', category: 'View', run: () => {
      ui.askValues({ title: 'New guide', fields: [{ id: 'o', label: 'Direction', value: 'v', options: [['v', 'Vertical'], ['h', 'Horizontal']] }, { id: 'p', label: 'Position (pixels)', value: Math.round(ctl.doc.w / 2), min: 0, max: 100000, step: 1 }], onOk: v => {
        const axis = v.o === 'h' ? 'h' : 'v', pos = Number(v.p), max = axis === 'v' ? ctl.doc.w : ctl.doc.h;
        if (!(pos >= 0 && pos <= max)) { ctl.message(`Position must be between 0 and ${max}.`, 'info'); return; }
        ctl.setGuidesHook?.(mergeGuides(ctl.guideAll, [{ axis, pos }])); if (!ui.get().guides) ui.toggle('guides');
      } });
    } },
    { id: 'view-new-guide-layout', title: 'New Guide Layout…', category: 'View', run: () => {
      ui.askValues({ title: 'New guide layout', note: 'Adds column and row guides. A gutter makes two guides at each split. Existing guides are kept.', fields: [
        { id: 'c', label: 'Columns', value: 3, min: 0, max: 50, step: 1 }, { id: 'r', label: 'Rows', value: 0, min: 0, max: 50, step: 1 }, { id: 'g', label: 'Gutter (pixels)', value: 20, min: 0, max: 1000, step: 1 }, { id: 'm', label: 'Margin (pixels)', value: 0, min: 0, max: 5000, step: 1 },
      ], onOk: v => {
        const gs = guideLayout({ columns: Number(v.c), rows: Number(v.r), gutter: Number(v.g), margin: Number(v.m), w: ctl.doc.w, h: ctl.doc.h });
        if (!gs.length) { ctl.message('Those numbers leave no room for guides. Try a smaller gutter or margin.', 'info'); return; }
        ctl.setGuidesHook?.(mergeGuides(ctl.guideAll, gs)); if (!ui.get().guides) ui.toggle('guides'); ctl.message(`Added ${gs.length} guides.`, 'ok');
      } });
    } },
    { id: 'view-guides-from-shape', title: 'New Guides From Shape', category: 'View', enabled: () => ctl.targetIds.length > 0, run: () => {
      const bs = ctl.targetIds.map(id => { const b = layerBoundsOf(ctl.boundsMetas(), id), L = ctl.doc.byId(id); return b && b.w === 0 && L?.canvas ? { ...b, x: L.cx - L.canvas.width / 2, y: L.cy - L.canvas.height / 2, w: L.canvas.width, h: L.canvas.height } : b; }).filter((b): b is BoundsMeta => !!b && b.w > 0);
      if (!bs.length) { ctl.message('Select a layer with content first.', 'info'); return; }
      const x0 = Math.min(...bs.map(b => b.x)), y0 = Math.min(...bs.map(b => b.y)), x1 = Math.max(...bs.map(b => b.x + b.w)), y1 = Math.max(...bs.map(b => b.y + b.h));
      ctl.setGuidesHook?.(mergeGuides(ctl.guideAll, guidesFromRect({ x: x0, y: y0, w: x1 - x0, h: y1 - y0 }))); if (!ui.get().guides) ui.toggle('guides'); ctl.message('Added guides along the edges of the selected layer(s).', 'ok');
    } },
    { id: 'view-snap-bounds', title: 'Snap To Document Bounds', category: 'View', run: () => { ctl.snapBounds = !ctl.snapBounds; ctl.message(ctl.snapBounds ? 'Snapping to the picture edges is on (marquee, crop, shape and text tools).' : 'Snapping to the picture edges is off.', 'ok'); } },
    { id: 'window-panels-to-icons', title: 'Collapse Panels to Icons', category: 'Window', run: () => { const on = ui.get().iconDock.length === 0; ui.set({ iconDock: on ? ['a', 'b'] : [] }); ctl.message(on ? 'Panels are now thin icon strips. Click an icon to open its panel.' : 'Panels are expanded.', 'ok'); } },
    { id: 'window-float-layers', title: 'Float Layers Panel', category: 'Window', run: () => { if (ui.get().floating.some(x => x.id === 'layers')) ui.dockFloating('layers'); else ui.floatPanelAt('layers', Math.max(40, window.innerWidth - 640), 140); } },
    { id: 'window-detach-layers', title: 'Open Layers Panel in Its Own Window', category: 'Window', run: () => { if (!ui.get().floating.some(x => x.id === 'layers')) ui.floatPanelAt('layers', Math.max(40, window.innerWidth - 640), 140); ui.setDetached('layers', true); } },
    { id: 'window-dock-all-floating', title: 'Dock All Floating Panels', category: 'Window', enabled: () => ui.get().floating.length > 0, run: () => { for (const f of [...ui.get().floating]) ui.dockFloating(f.id); ctl.message('Floating panels are back in their docks.', 'ok'); } },
    { id: 'view-snap-slices', title: 'Snap To Slices', category: 'View', run: () => { ctl.snapSlices = !ctl.snapSlices; if (ctl.snapSlices && !ui.get().snap) ui.toggle('snap'); ctl.message(ctl.snapSlices ? 'Snapping to the edges of slices is on (marquee, crop, shape and text tools).' : 'Snapping to slice edges is off.', 'ok'); } },
    { id: 'file-exit', title: 'Exit', category: 'File', run: () => { if (ctl.dirty && !window.confirm('The current picture has changes that are not saved. Close the app anyway?')) return; window.close(); } },
    { id: 'window-lock-workspace', title: 'Lock Workspace', category: 'Window', run: () => { const on = !ui.get().panelsLocked; ui.set({ panelsLocked: on }); ctl.message(on ? 'Workspace locked: panels cannot be dragged, floated or moved until you unlock it.' : 'Workspace unlocked.', 'ok'); } },
    { id: 'view-snap-layers', title: 'Snap To Layers', category: 'View', run: () => { ctl.snapLayers = !ctl.snapLayers; if (ctl.snapLayers && !ui.get().snap) ui.toggle('snap'); ctl.message(ctl.snapLayers ? 'Snapping to the edges of other visible layers is on (marquee, crop, shape and text tools).' : 'Snapping to layer edges is off.', 'ok'); } },
    { id: 'view-snap-all', title: 'Snap To All', category: 'View', run: () => { if (!ui.get().snap) ui.toggle('snap'); ctl.snapBounds = true; ctl.snapLayers = true; ctl.snapSlices = true; ctl.message('Snapping is on for guides, the picture edges and other layers. The grid is used when it is shown.', 'ok'); } },
    { id: 'edit-purge-clipboard', title: 'Purge: Clipboard', category: 'Edit', run: () => { void ctl.purgeClipboard().then(ok => ctl.message(ok ? 'Copied layer style forgotten and the system clipboard emptied.' : 'Copied layer style forgotten. The browser did not allow emptying the system clipboard.', ok ? 'ok' : 'info')); } },
    { id: 'edit-export-presets', title: 'Export Presets…', category: 'Edit', run: exportPresets },
    { id: 'edit-import-presets', title: 'Import Presets…', category: 'Edit', run: importPresets },
    { id: 'edit-presets-export-import', title: 'Export/Import Presets…', category: 'Edit', run: () => {
      ui.askValues({ title: 'Presets', note: 'Your type styles, custom shapes and display preferences travel in one file, so you can move them to another computer.', fields: [{ id: 'a', label: 'Action', value: 'export', options: [['export', 'Export to a file'], ['import', 'Import from a file']] }], onOk: v => { if (v.a === 'import') importPresets(); else exportPresets(); } });
    } },
    { id: 'view-pixel-grid', title: 'Pixel Grid', category: 'View', run: () => { ctl.showPixelGrid = !ctl.showPixelGrid; ctl.emit(); ctl.message(ctl.showPixelGrid ? 'Pixel grid on. It appears when you zoom in to 800% or more.' : 'Pixel grid off.', 'ok'); } },
    { id: 'view-screen-standard', title: 'Standard Screen Mode', category: 'View', run: () => { ui.set({ layersDock: true, aiDock: true, bottomDock: true }); if (document.fullscreenElement) void document.exitFullscreen().catch(() => undefined); } },
    { id: 'view-screen-full-menu', title: 'Full Screen Mode With Menu Bar', category: 'View', run: () => { void document.documentElement.requestFullscreen().catch(() => ctl.message('Full screen is not available here.', 'info')); } },
    { id: 'view-screen-full', title: 'Full Screen Mode', category: 'View', run: () => { ui.set({ layersDock: false, aiDock: false, bottomDock: false }); void document.documentElement.requestFullscreen().catch(() => ctl.message('Full screen is not available here. The side panels were hidden; Standard Screen Mode brings them back.', 'info')); } },
    { id: 'view-proof-colors', title: 'Proof Colors', category: 'View', run: () => { ctl.proofOn = !ctl.proofOn; ctl.emit(); ctl.message(ctl.proofOn ? `Proof Colors on: ${proofName()}. This only changes what you see; your file and exports are not changed.` : 'Proof Colors off.', 'ok'); } },
    { id: 'view-gamut-warning', title: 'Gamut Warning', category: 'View', run: () => { ctl.gamutOn = !ctl.gamutOn; ctl.emit(); ctl.message(ctl.gamutOn ? 'Gamut Warning on: grey areas are colours the press (' + (ctl.proofProfile?.name ?? 'FOGRA39L Coated') + ') cannot reproduce.' : 'Gamut Warning off.', 'ok'); } },
    { id: 'view-proof-cmyk', title: 'Proof Setup: Working CMYK', category: 'View', run: () => setProof({ kind: 'cmyk' }) },
    { id: 'view-proof-cyan', title: 'Proof Setup: Working Cyan Plate', category: 'View', run: () => setProof({ kind: 'plate', plate: 'c' }) },
    { id: 'view-proof-magenta', title: 'Proof Setup: Working Magenta Plate', category: 'View', run: () => setProof({ kind: 'plate', plate: 'm' }) },
    { id: 'view-proof-yellow', title: 'Proof Setup: Working Yellow Plate', category: 'View', run: () => setProof({ kind: 'plate', plate: 'y' }) },
    { id: 'view-proof-black', title: 'Proof Setup: Working Black Plate', category: 'View', run: () => setProof({ kind: 'plate', plate: 'k' }) },
    { id: 'view-proof-cmy', title: 'Proof Setup: Working CMY Plates', category: 'View', run: () => setProof({ kind: 'plate', plate: 'cmy' }) },
    { id: 'view-proof-protan', title: 'Proof Setup: Color Blindness - Protanopia-type', category: 'View', run: () => setProof({ kind: 'cvd', cvd: 'protan' }) },
    { id: 'view-proof-deutan', title: 'Proof Setup: Color Blindness - Deuteranopia-type', category: 'View', run: () => setProof({ kind: 'cvd', cvd: 'deutan' }) },
    { id: 'view-proof-srgb', title: 'Proof Setup: Internet Standard RGB (sRGB)', category: 'View', run: () => { ctl.proofOn = false; ctl.emit(); ctl.message('Proof Colors is off. sRGB is the colour space this app already works in, so there is nothing to simulate.', 'ok'); } },
    { id: 'view-proof-custom', title: 'Proof Setup: Custom…', category: 'View', run: () => { void (async () => {
      const f = (await pickFiles(false, '.icc,.icm,application/vnd.iccprofile'))[0]; if (!f) return;
      try { const bytes = new Uint8Array(await f.arrayBuffer()), info = await checkProfile(bytes); ctl.proofProfile = { bytes, name: info.description }; setProof({ kind: 'cmyk' }); }
      catch (e) { ctl.message(e instanceof Error ? e.message : 'That file could not be used as a colour profile.', 'error'); }
    })(); } },
    { id: 'view-show-layer-edges', title: 'Show: Layer Edges', category: 'View', run: () => { ctl.show.layerEdges = !ctl.show.layerEdges; ctl.emit(); ctl.message(ctl.show.layerEdges ? 'Layer edges are shown.' : 'Layer edges are hidden.', 'ok'); } },
    { id: 'view-show-slices', title: 'Show: Slices', category: 'View', run: () => { ctl.show.slices = !ctl.show.slices; ctl.emit(); ctl.message(ctl.show.slices ? 'Slices are shown.' : 'Slices are hidden.', 'ok'); } },
    { id: 'view-show-count', title: 'Show: Count', category: 'View', run: () => { ctl.show.count = !ctl.show.count; ctl.emit(); ctl.message(ctl.show.count ? 'Count are shown.' : 'Count are hidden.', 'ok'); } },
    { id: 'view-show-notes', title: 'Show: Notes', category: 'View', run: () => { ctl.show.notes = !ctl.show.notes; ctl.emit(); ctl.message(ctl.show.notes ? 'Notes are shown.' : 'Notes are hidden.', 'ok'); } },
    { id: 'view-show-pins', title: 'Show: Edit Pins', category: 'View', run: () => { ctl.show.pins = !ctl.show.pins; ctl.emit(); ctl.message(ctl.show.pins ? 'Edit pins are shown.' : 'Edit pins are hidden.', 'ok'); } },
    { id: 'view-show-mesh', title: 'Show: Mesh', category: 'View', run: () => { ctl.show.mesh = !ctl.show.mesh; ctl.emit(); ctl.message(ctl.show.mesh ? 'Mesh are shown.' : 'Mesh are hidden.', 'ok'); } },
    { id: 'view-show-all', title: 'Show: All', category: 'View', run: () => { Object.assign(ctl.show, { layerEdges: true, slices: true, count: true, notes: true, pins: true, mesh: true }); if (!ui.get().guides) ui.toggle('guides'); if (!ui.get().selEdges) ui.toggle('selEdges'); ctl.emit(); ctl.message('All helpers are shown: layer edges, slices, count marks, notes, pins, mesh, guides and selection edges.', 'ok'); } },
    { id: 'view-extras', title: 'Extras', category: 'View', run: () => { const on = !Object.values(ctl.show).every(Boolean); Object.assign(ctl.show, { layerEdges: on, slices: on, count: on, notes: on, pins: on, mesh: on }); ctl.emit(); ctl.message(on ? 'Extras are shown (layer edges, slices, count marks, notes, pins, mesh).' : 'Extras are hidden (layer edges, slices, count marks, notes, pins, mesh).', 'ok'); } },
    { id: 'view-show-extras-options', title: 'Show Extras Options…', category: 'View', run: () => {
      const yn: [string, string][] = [['1', 'Shown'], ['0', 'Hidden']], f = (id: string, label: string, v: boolean) => ({ id, label, value: v ? '1' : '0', options: yn });
      ui.askValues({ title: 'Show extras', note: 'Choose which helpers are drawn on the picture. They are never part of the exported file.', fields: [f('layerEdges', 'Layer edges', ctl.show.layerEdges), f('slices', 'Slices', ctl.show.slices), f('count', 'Count marks', ctl.show.count), f('notes', 'Notes', ctl.show.notes), f('pins', 'Edit pins', ctl.show.pins), f('mesh', 'Mesh', ctl.show.mesh)], onOk: v => { for (const k of Object.keys(ctl.show) as (keyof typeof ctl.show)[]) ctl.show[k] = v[k] === '1'; ctl.emit(); } });
    } },
    { id: 'view-lock-slices', title: 'Lock Slices', category: 'View', run: () => { ctl.slicesLocked = !ctl.slicesLocked; ctl.emit(); ctl.message(ctl.slicesLocked ? 'Slices locked: they cannot be drawn, selected for moving or dragged.' : 'Slices unlocked.', 'ok'); } },
    { id: 'view-clear-slices', title: 'Clear Slices', category: 'View', enabled: () => ctl.doc.slices.length > 0, run: () => { const n = ctl.doc.slices.length; if (!n) { ctl.message('There are no slices.', 'info'); return; } ctl.clearSlices(); ctl.message(`Removed ${n} slice${n === 1 ? '' : 's'}. This cannot be undone; draw them again with the Slice tool.`, 'ok'); } },
    { id: 'view-pattern-preview', title: 'Pattern Preview', category: 'View', run: () => { ui.openDialog('pattern-preview'); } },
    { id: 'view-pixel-art-preview', title: 'Pixel Art Preview', category: 'View', run: () => { ui.openDialog('pixel-preview'); } },
    { id: 'edit-search', title: 'Search…', category: 'Edit', keys: ['Ctrl+F'], run: () => { ui.openDialog('search'); } },
    { id: 'prefs-interface', title: 'Preferences: Interface…', category: 'Edit', run: () => {
      const st = ui.get();
      ui.askValues({ title: 'Interface', note: 'This app is dark only: pick the shade you like best.', fields: [
        { id: 'th', label: 'Colour theme', value: currentTheme() === 'lightgrey' ? 'navy' : currentTheme(), options: THEMES.filter(t => t.id !== 'lightgrey').map((t): [string, string] => [t.id, t.name]) },
        { id: 'tb', label: 'Floating task bar', value: st.taskBar ? '1' : '0', options: [['1', 'Shown'], ['0', 'Hidden']] },
      ], onOk: v => { if (isThemeId(v.th)) setTheme(v.th); ui.set({ taskBar: v.tb === '1' }); ctl.message('Interface preferences saved.', 'ok'); } });
    } },
    { id: 'prefs-workspace', title: 'Preferences: Workspace…', category: 'Edit', run: () => {
      const st = ui.get();
      ui.askValues({ title: 'Workspace', fields: [
        { id: 'ds', label: 'Panels', value: st.dockStack ? 'stack' : 'tabs', options: [['stack', 'Collapsible sections (stacked)'], ['tabs', 'Tabs']] },
        { id: 'tw', label: 'Toolbox columns', value: st.toolsWide ? '2' : '1', options: [['1', 'One column'], ['2', 'Two columns']] },
      ], onOk: v => { ui.set({ dockStack: v.ds === 'stack', toolsWide: v.tw === '2' }); ctl.message('Workspace preferences saved.', 'ok'); } });
    } },
    { id: 'prefs-type', title: 'Preferences: Type…', category: 'Edit', run: () => {
      const cur = PREVIEW_SIZES.find(p => p[2] === getPreviewPx())?.[0] ?? 'off';
      ui.askValues({ title: 'Type', note: 'The font list in the Character panel can show each font name in its own letters.', fields: [{ id: 'pv', label: 'Font list preview', value: cur, options: [['off', 'Names only'], ...PREVIEW_SIZES.map((p): [string, string] => [p[0], p[1]])] }], onOk: v => { if (v.pv === 'off') { try { localStorage.removeItem('fontPreviewSize'); } catch { /* storage blocked */ } } else setPreview(String(v.pv)); ctl.emit(); ctl.message('Type preferences saved.', 'ok'); } });
    } },
    { id: 'prefs-cursors', title: 'Preferences: Cursors…', category: 'Edit', run: () => {
      ui.askValues({ title: 'Cursors', note: 'How the brush, eraser, clone and similar tools show where they will paint.', fields: [{ id: 'c', label: 'Painting cursor', value: getPrefs().cursor, options: [['outline', 'Brush size outline'], ['cross', 'Cross-hair'], ['both', 'Outline and cross-hair']] }], onOk: v => { setPrefs({ cursor: v.c as 'outline' | 'cross' | 'both' }); ctl.emit(); ctl.message('Cursor preference saved.', 'ok'); } });
    } },
    { id: 'prefs-history-log', title: 'Preferences: History Log…', category: 'Edit', run: () => {
      const entries = ctl.doc.historyList();
      void exportTextFile(historyLogText(ctl.doc.meta.title || (ctl.filePath ?? '').split(/[\\/]/).pop() || 'Untitled', entries, new Date()), 'history-log', 'txt', 'text/plain').then(() => ctl.message(`Saved the history log (${entries.length} step${entries.length === 1 ? '' : 's'}).`, 'ok'));
    } },
    { id: 'view-zoom200', title: '200%', category: 'View', run: () => { ctl.zoomAt(2); } },
    { id: 'view-fit-layers', title: 'Fit Layer(s) on Screen', category: 'View', enabled: () => ctl.targetIds.length > 0, run: () => {
      const bs = ctl.targetIds.map(id => {
        const b = layerBoundsOf(ctl.boundsMetas(), id), L = ctl.doc.byId(id);
        return b && b.w === 0 && L?.canvas ? { ...b, x: L.cx - L.canvas.width / 2, y: L.cy - L.canvas.height / 2, w: L.canvas.width, h: L.canvas.height } : b;
      }).filter((b): b is BoundsMeta => !!b && b.w > 0 && b.h > 0);
      if (!bs.length) { ctl.message('Select a layer with content first.', 'info'); return; }
      const x0 = Math.min(...bs.map(b => b.x)), y0 = Math.min(...bs.map(b => b.y)), x1 = Math.max(...bs.map(b => b.x + b.w)), y1 = Math.max(...bs.map(b => b.y + b.h));
      const { w, h } = ctl.size, z = Math.min((w * 0.9) / (x1 - x0), (h * 0.9) / (y1 - y0));
      ctl.zoomAt(z); ctl.centerOn({ x: (x0 + x1) / 2, y: (y0 + y1) / 2 });
    } },
    { id: 'layer-matting-decontaminate', title: 'Matting: Color Decontaminate…', category: 'Layer', enabled: () => Boolean(doc().active), run: () => {
      ui.askValues({ title: 'Color Decontaminate', note: 'Replaces the colour of semi-transparent edge pixels with the colour of solid pixels nearby, which removes halos left by the old background.', fields: [{ id: 'r', label: 'Search radius px', value: 3, min: 1, max: 20, step: 1 }, { id: 'a', label: 'Amount %', value: 100, min: 0, max: 100, step: 1 }], onOk: v => {
        const amt = Number(v.a) / 100; ctl.applyImgFilter('Color decontaminate', img => { const out = { data: new Uint8ClampedArray(img.data), width: img.width, height: img.height }; defringe(out.data, out.width, out.height, Number(v.r)); for (let i = 0; i < out.data.length; i += 4) for (let c = 0; c < 3; c++) out.data[i + c] = img.data[i + c] + (out.data[i + c] - img.data[i + c]) * amt; return out; });
      } });
    } },
    { id: 'layer-smart-filter-mask-toggle', title: 'Smart Filters: Disable / Enable Filter Mask', category: 'Layer', enabled: () => Boolean(doc().active?.fmask), run: () => {
      const L = doc().active; if (!L?.fmask) return; ctl.change(() => { L.fmaskOff = !L.fmaskOff; doc().bump(L, 'fmask'); }, L.fmaskOff ? 'Disable filter mask' : 'Enable filter mask'); ctl.message(L.fmaskOff ? 'Filter mask is off: the filters now apply everywhere.' : 'Filter mask is on.', 'ok');
    } },
    { id: 'layer-new-layer-based-slice', title: 'New Layer Based Slice', category: 'Layer', enabled: () => Boolean(doc().active) && doc().active!.kind !== 'group', run: () => {
      const L = doc().active; if (!L) return; const hw = (L.canvas.width * Math.abs(L.sx)) / 2, hh = (L.canvas.height * Math.abs(L.sy)) / 2, c = Math.cos(L.rot), sn = Math.sin(L.rot);
      const xs = [-1, 1].flatMap(a => [-1, 1].map(b => L.cx + a * hw * c - b * hh * sn)), ys = [-1, 1].flatMap(a => [-1, 1].map(b => L.cy + a * hw * sn + b * hh * c));
      const r = sliceFromDrag({ x: Math.min(...xs), y: Math.min(...ys) }, { x: Math.max(...xs), y: Math.max(...ys) }, doc().w, doc().h);
      if (!r) { ctl.message('This layer is outside the picture or too small to make a slice.', 'info'); return; }
      doc().slices.push({ id: `s${Date.now().toString(36)}${doc().slices.length}`, name: defaultSliceName(doc().slices.length), ...r }); ctl.markDirty(); ctl.emit(); ctl.message(`Slice created around “${L.name}”.`, 'ok');
    } },
    { id: 'layer-content-options', title: 'Layer Content Options…', category: 'Layer', enabled: () => doc().active?.kind === 'fill', run: () => { ui.openPanel('properties'); ctl.message('Change the fill (colour, gradient or pattern) in the Properties panel.', 'info'); } },
  ];
}
