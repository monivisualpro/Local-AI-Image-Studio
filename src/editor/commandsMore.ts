/** Phase 1 menu commands: housekeeping, selection, image and layer-style items (pure logic lives in phase1Ops.ts). */
import type { EditorController } from './controller';
import type { CommandDef } from './commandRegistry';
import { EditorDoc } from './doc';
import { ui } from './uiState';
import { newMask } from './pixels';
import * as P from './phase1Ops';
import { displace } from './filters3';
import { matchColor, hdrTone } from './colorMatch';
import { shapeFromSelection, saveToLibrary, loadLibrary, type CustomShapeDef } from './customShape';
import { maskBounds } from './pixels';

const LAYER_KINDS: [string, string][] = [['', 'Any kind'], ['image', 'Picture'], ['cutout', 'Cut-out'], ['paint', 'Paint'], ['text', 'Text'], ['shape', 'Shape'], ['fill', 'Fill'], ['group', 'Group'], ['adjust', 'Adjustment']];
const CH: [string, string][] = [['4', 'Luminosity'], ['0', 'Red'], ['1', 'Green'], ['2', 'Blue'], ['3', 'Transparency']];
const MODES: [string, string][] = [['normal', 'Normal'], ['multiply', 'Multiply'], ['screen', 'Screen'], ['add', 'Add'], ['subtract', 'Subtract'], ['difference', 'Difference'], ['darken', 'Darken'], ['lighten', 'Lighten']];
const pixelsOf = (c: HTMLCanvasElement) => c.getContext('2d')!.getImageData(0, 0, c.width, c.height);

/** Remembered visibility for Select > Isolate Layers (second use puts it back). */
const isolated = new Map<EditorController, Map<string, boolean>>();

export function moreDefs(ctl: EditorController): CommandDef[] {
  const doc = () => ctl.doc;
  const need = (ok: boolean, msg: string) => { if (!ok) ctl.message(msg, 'info'); return ok; };
  const picks = (): [string, string][] => [['merged', 'Whole picture (merged)'], ...doc().layers.filter(l => l.kind !== 'group').map((l): [string, string] => [l.id, l.name])];
  const placeCustom = (d: CustomShapeDef, cx: number, cy: number, w: number, h: number, label: string) => {
    ctl.change(() => { const pw = Math.max(2, Math.ceil(w)), ph = Math.max(2, Math.ceil(h)); doc().addShape({ type: 'custom', rings: d.rings, fill: ctl.opt.fg, stroke: '#000000', strokeWidth: 0, radius: 0 }, pw, ph, cx, cy, d.name); }, label);
  };
  const sourceCanvas = (id: string) => (id === 'merged' ? doc().flatten(true) : (() => { const L = doc().layers.find(l => l.id === id); return L ? doc().renderLayer(L) : null; })());
  return [
    { id: 'file-close-all', title: 'Close All', category: 'File', keys: ['Ctrl+Alt+W'], enabled: () => ui.has('close-all-tabs'), run: () => { ui.run('close-all-tabs'); } },
    { id: 'file-close-others', title: 'Close Others', category: 'File', keys: ['Ctrl+Alt+P'], enabled: () => ui.has('close-other-tabs'), run: () => { ui.run('close-other-tabs'); } },
    { id: 'script-delete-empty-layers', title: 'Delete All Empty Layers', category: 'File', run: () => {
      const dead = doc().layers.filter(l => (l.kind === 'image' || l.kind === 'cutout' || l.kind === 'paint') && !l.so && !l.locked && P.isEmptyPixels(pixelsOf(l.canvas).data));
      if (!need(dead.length > 0, 'There are no empty layers.')) return;
      ctl.change(() => { for (const l of dead) doc().remove(l.id); }, 'Delete empty layers'); ctl.message(`Deleted ${dead.length} empty layer${dead.length === 1 ? '' : 's'}.`, 'ok');
    } },
    { id: 'script-flatten-all-masks', title: 'Flatten All Masks', category: 'File', run: () => {
      const L = doc().layers.filter(l => l.mask && l.kind !== 'group' && l.kind !== 'adjust' && l.kind !== 'fill' && !l.locked && !l.so);
      if (!need(L.length > 0, 'No picture, text or shape layer has a mask to apply.')) return;
      const keep = doc().activeId; for (const l of L) { if (l.kind === 'text' || l.kind === 'shape') doc().rasterize(l); doc().activeId = l.id; ctl.bakeMask(false); }
      doc().activeId = keep; ctl.message(`Applied ${L.length} mask${L.length === 1 ? '' : 's'} into their layers (each is one undo step).`, 'ok');
    } },
    { id: 'edit-toggle-last-state', title: 'Toggle Last State', category: 'Edit', keys: ['Ctrl+Alt+Z'], run: () => { if (doc().canRedo) ctl.redo(); else ctl.undo(); } },
    { id: 'edit-fade', title: 'Fade…', category: 'Edit', keys: ['Ctrl+Shift+F'], enabled: () => doc().canUndo && Boolean(doc().active), run: () => {
      const L = doc().active, h = doc().historyList(), cur = h.find(x => x.current);
      if (!L || !cur || cur.index < 1) { ctl.message('Nothing to fade yet.', 'info'); return; }
      const before = doc().historyLayerCanvas(cur.index - 1, L.id);
      if (!before || before.width !== L.canvas.width || before.height !== L.canvas.height) { ctl.message('The last step changed this layer’s size or it did not touch it, so it cannot be faded.', 'info'); return; }
      const b = pixelsOf(before).data;
      ui.askValues({ title: `Fade: ${cur.label}`, note: '100 keeps the result, 0 brings back what it was before.', fields: [{ id: 'pct', label: 'Opacity %', value: 50, min: 0, max: 100, step: 1 }], onOk: v => {
        const keep = new Uint8ClampedArray(pixelsOf(L.canvas).data); ctl.applyPixelOp(`Fade ${cur.label}`, d => d.set(P.fade(b, keep, Number(v.pct))));
      } });
    } },
    { id: 'edit-purge-undo', title: 'Purge: Undo History', category: 'Edit', run: () => { doc().resetHistory(doc().historyList().find(h => h.current)?.label ?? 'Opened'); ctl.emit(); ctl.message('Undo history cleared. This cannot be undone.', 'ok'); } },
    { id: 'edit-purge-histories', title: 'Purge: Histories', category: 'Edit', run: () => { doc().resetHistory(doc().historyList().find(h => h.current)?.label ?? 'Opened'); ctl.emit(); ctl.message('History cleared.', 'ok'); } },
    { id: 'edit-purge-all', title: 'Purge: All', category: 'Edit', run: () => { doc().resetHistory(doc().historyList().find(h => h.current)?.label ?? 'Opened'); ctl.lastSel = null; ctl.emit(); ctl.message('History and the remembered selection were cleared.', 'ok'); } },
    { id: 'edit-find-replace-text', title: 'Find and Replace Text…', category: 'Edit', enabled: () => doc().layers.some(l => l.kind === 'text'), run: () => {
      ui.askValues({ title: 'Find and replace text', note: 'Looks through every text layer. Case-sensitive match is off.', fields: [{ id: 'find', label: 'Find', value: '' }, { id: 'rep', label: 'Replace with', value: '' }], onOk: v => {
        const f = String(v.find); if (!f) return; const re = new RegExp(f.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi');
        const hit = doc().layers.filter(l => l.kind === 'text' && l.text && re.test(l.text.text)); re.lastIndex = 0;
        if (!hit.length) { ctl.message(`“${f}” was not found in any text layer.`, 'info'); return; }
        void Promise.all(hit.map(async l => { l.text!.text = l.text!.text.replace(re, () => String(v.rep)); await doc().paintText(l); })).then(() => { doc().commit('Replace text'); ctl.markDirty(); ctl.emit(); ctl.message(`Changed ${hit.length} text layer${hit.length === 1 ? '' : 's'}.`, 'ok'); });
      } });
    } },
    { id: 'filter-last', title: 'Last Filter', category: 'Filter', keys: ['Ctrl+Alt+F'], enabled: () => Boolean(ctl.lastFilter) && Boolean(doc().active), run: () => { if (ctl.lastFilter) ctl.lastFilter.again(); } },
    { id: 'filter-displace', title: 'Displace…', category: 'Filter', enabled: () => Boolean(doc().active) && doc().layers.length > 1, run: () => {
      const L = doc().active; if (!L) return; const opts = picks().filter(([id]) => id !== L.id);
      ui.askValues({ title: 'Displace', note: 'Moves the selected layer’s pixels by the colours of a map: red pushes sideways, green up and down, mid-grey does nothing.', fields: [{ id: 'map', label: 'Displacement map', value: opts[0]?.[0] ?? 'merged', options: opts }, { id: 'h', label: 'Horizontal scale', value: 10, min: -200, max: 200, step: 1 }, { id: 'v', label: 'Vertical scale', value: 10, min: -200, max: 200, step: 1 }, { id: 'tile', label: 'Map fit', value: 'stretch', options: [['stretch', 'Stretch to fit'], ['tile', 'Tile']] }], onOk: v => {
        const mc = String(v.map) === 'merged' ? doc().flatten(true) : doc().layers.find(l => l.id === v.map)?.canvas; if (!mc) return;
        const m = pixelsOf(mc); ctl.applyImgFilter('Displace', img => displace(img, { data: m.data, width: m.width, height: m.height }, Number(v.h), Number(v.v), v.tile === 'tile'));
      } });
    } },
    { id: 'filter-liquify', title: 'Liquify…', category: 'Filter', keys: ['Ctrl+Shift+X'], enabled: () => Boolean(doc().active), run: () => { ui.openDialog('liquify'); } },
    { id: 'filter-gallery', title: 'Filter Gallery…', category: 'Filter', enabled: () => Boolean(doc().active), run: () => { ui.openDialog('filter-gallery'); } },
    { id: 'image-trim', title: 'Trim…', category: 'Image', run: () => {
      ui.askValues({ title: 'Trim', note: 'Cuts away border rows and columns that match.', fields: [{ id: 'basis', label: 'Based on', value: 'transparent', options: [['transparent', 'Transparent pixels'], ['topLeft', 'Top-left pixel colour'], ['bottomRight', 'Bottom-right pixel colour']] }, { id: 'tol', label: 'Tolerance (0–60)', value: 0, min: 0, max: 60, step: 1 }], onOk: v => {
        const c = doc().flatten(basisIsTransparent(v.basis)), d = pixelsOf(c), r = P.trimRect(d.data, c.width, c.height, v.basis as P.TrimBasis, Number(v.tol));
        if (!r) { ctl.message('Nothing would be left after trimming.', 'info'); return; }
        if (r.w === c.width && r.h === c.height) { ctl.message('There is nothing to trim.', 'info'); return; }
        ctl.change(() => { doc().crop(r.x, r.y, r.w, r.h); ctl.lastSel = null; }, 'Trim'); ctl.fit();
      } });
    } },
    { id: 'image-crop', title: 'Crop to Selection', category: 'Image', enabled: () => Boolean(doc().sel), run: () => {
      const s = doc().sel; if (!s) return; let x0 = s.w, y0 = s.h, x1 = -1, y1 = -1;
      for (let y = 0; y < s.h; y++) for (let x = 0; x < s.w; x++) if (s.data[y * s.w + x]) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
      if (x1 < 0) return; ctl.change(() => { doc().crop(x0, y0, x1 - x0 + 1, y1 - y0 + 1); doc().setSelection(null); ctl.lastSel = null; }, 'Crop'); ctl.fit();
    } },
    { id: 'image-reveal-all', title: 'Reveal All', category: 'Image', run: () => {
      let x0 = 0, y0 = 0, x1 = doc().w, y1 = doc().h;
      for (const l of doc().layers) { if (l.kind === 'group' || l.kind === 'adjust' || !l.visible) continue; const hw = l.canvas.width * Math.abs(l.sx) / 2, hh = l.canvas.height * Math.abs(l.sy) / 2, c = Math.abs(Math.cos(l.rot)), s = Math.abs(Math.sin(l.rot)), ex = hw * c + hh * s, ey = hw * s + hh * c;
        x0 = Math.min(x0, l.cx - ex); x1 = Math.max(x1, l.cx + ex); y0 = Math.min(y0, l.cy - ey); y1 = Math.max(y1, l.cy + ey); }
      x0 = Math.floor(x0); y0 = Math.floor(y0); x1 = Math.ceil(x1); y1 = Math.ceil(y1);
      if (!need(x0 < 0 || y0 < 0 || x1 > doc().w || y1 > doc().h, 'Every layer is already inside the canvas.')) return;
      ctl.expandCanvas(x1 - x0, y1 - y0, -x0, -y0, 'Reveal all');
    } },
    { id: 'image-duplicate', title: 'Duplicate Image', category: 'Image', enabled: () => Boolean(ctl.openDocTab), run: () => {
      const d = new EditorDoc(doc().w, doc().h, null); d.name = `${doc().name} copy`; d.addImage(doc().flatten(false), 'Flattened copy', 'image', false); d.resetHistory('Duplicated'); ctl.openDocTab?.(d);
    } },
    { id: 'image-apply-image', title: 'Apply Image…', category: 'Image', enabled: () => Boolean(doc().active), run: () => {
      const L = doc().active; if (!L) return;
      ui.askValues({ title: 'Apply Image', note: 'Blends another layer, or the whole picture, into the selected layer. The selected layer must cover the whole canvas.', fields: [{ id: 'src', label: 'Source', value: 'merged', options: picks() }, { id: 'mode', label: 'Blending', value: 'multiply', options: MODES }, { id: 'ch', label: 'Channel', value: 'rgb', options: [['rgb', 'RGB (colour)'], ...CH] }, { id: 'inv', label: 'Invert source', value: 'no', options: [['no', 'No'], ['yes', 'Yes']] }, { id: 'op', label: 'Opacity %', value: 100, min: 0, max: 100, step: 1 }], onOk: v => {
        if (L.canvas.width !== doc().w || L.canvas.height !== doc().h || L.sx !== 1 || L.sy !== 1 || L.rot) { ctl.message('Apply Image needs a layer that covers the whole canvas, unscaled and unrotated.', 'info'); return; }
        const sc = sourceCanvas(String(v.src)); if (!sc) return; const s = pixelsOf(sc).data;
        ctl.applyPixelOp('Apply Image', d => P.applyImage(d, s, { mode: v.mode as P.ApplyMode, opacity: Number(v.op) / 100, channel: v.ch === 'rgb' ? 'rgb' : (Number(v.ch) as 0 | 1 | 2 | 3 | 4), invert: v.inv === 'yes' }));
      } });
    } },
    { id: 'image-match-color', title: 'Match Color…', category: 'Image', enabled: () => Boolean(doc().active), run: () => {
      const L = doc().active; if (!L) return;
      ui.askValues({ title: 'Match Color', note: 'Moves the colours of the selected layer towards another layer or the whole picture (average and spread in Lab colour).', fields: [{ id: 'src', label: 'Source', value: doc().layers.find(l => l.id !== L.id && l.kind !== 'group')?.id ?? 'merged', options: picks().filter(([id]) => id !== L.id) }, { id: 'lum', label: 'Luminance %', value: 100, min: 0, max: 200, step: 1 }, { id: 'int', label: 'Colour intensity %', value: 100, min: 0, max: 200, step: 1 }, { id: 'fade', label: 'Fade %', value: 0, min: 0, max: 100, step: 1 }, { id: 'neu', label: 'Neutralize', value: 'no', options: [['no', 'No'], ['yes', 'Yes (remove colour cast)']] }], onOk: v => {
        const sc = sourceCanvas(String(v.src)); if (!sc) return; const src = pixelsOf(sc);
        ctl.applyImgFilter('Match Color', img => matchColor(img, { data: src.data, width: src.width, height: src.height }, { luminance: Number(v.lum), intensity: Number(v.int), fade: Number(v.fade), neutralize: v.neu === 'yes' }));
      } });
    } },
    { id: 'image-hdr-toning', title: 'HDR Toning…', category: 'Image', enabled: () => Boolean(doc().active), run: () => {
      ui.askValues({ title: 'HDR Toning', note: 'Compresses large brightness differences while keeping detail, on a single picture.', fields: [{ id: 'r', label: 'Radius px', value: 24, min: 1, max: 200, step: 1 }, { id: 's', label: 'Strength %', value: 60, min: 0, max: 100, step: 1 }, { id: 'd', label: 'Detail %', value: 130, min: 0, max: 300, step: 1 }, { id: 'e', label: 'Exposure (stops)', value: 0, min: -3, max: 3, step: 0.1 }, { id: 'g', label: 'Gamma', value: 1, min: 0.2, max: 3, step: 0.05 }, { id: 'sat', label: 'Saturation %', value: 100, min: 0, max: 200, step: 1 }], onOk: v => {
        ctl.applyImgFilter('HDR Toning', img => hdrTone(img, { radius: Number(v.r), strength: Number(v.s), detail: Number(v.d), exposure: Number(v.e), gamma: Number(v.g), saturation: Number(v.sat) }));
      } });
    } },
    { id: 'edit-define-custom-shape', title: 'Define Custom Shape…', category: 'Edit', enabled: () => Boolean(doc().sel), run: () => {
      const sel = doc().sel; if (!sel) { ctl.message('Make a selection first. Its outline becomes the shape.', 'info'); return; }
      ui.askValues({ title: 'Define Custom Shape', note: 'Saves the outline of the selection as a reusable vector shape and adds it to the picture as a shape layer. Holes stay holes.', fields: [{ id: 'name', label: 'Name', value: 'Custom shape' }], onOk: v => {
        const name = String(v.name || 'Custom shape').trim() || 'Custom shape', def = shapeFromSelection(sel, name), b = maskBounds(sel, 127);
        if (!def || !b) { ctl.message('The selection is too small or empty to make a shape.', 'info'); return; }
        saveToLibrary(def); placeCustom(def, b.x + b.w / 2, b.y + b.h / 2, b.w, b.h, 'Defined custom shape');
      } });
    } },
    { id: 'edit-insert-custom-shape', title: 'Insert Custom Shape…', category: 'Edit', run: () => {
      const lib = loadLibrary(); if (!lib.length) { ctl.message('No custom shapes yet. Select an area and use Edit > Define Custom Shape first.', 'info'); return; }
      ui.askValues({ title: 'Insert Custom Shape', note: 'Adds one of your saved shapes in the middle of the picture.', fields: [{ id: 'n', label: 'Shape', value: lib[0].name, options: lib.map((d): [string, string] => [d.name, d.name]) }, { id: 'size', label: 'Height % of picture', value: 40, min: 5, max: 100, step: 1 }], onOk: v => {
        const d = lib.find(x => x.name === v.n); if (!d) return; const h = doc().h * Number(v.size) / 100; placeCustom(d, doc().w / 2, doc().h / 2, h * d.aspect, h, 'Inserted custom shape');
      } });
    } },
    { id: 'image-calculations', title: 'Calculations…', category: 'Image', run: () => {
      ui.askValues({ title: 'Calculations', note: 'Combines two channels into a selection.', fields: [{ id: 's1', label: 'Source 1', value: 'merged', options: picks() }, { id: 'c1', label: 'Channel 1', value: '4', options: CH }, { id: 's2', label: 'Source 2', value: 'merged', options: picks() }, { id: 'c2', label: 'Channel 2', value: '4', options: CH }, { id: 'inv', label: 'Invert channel 2', value: 'no', options: [['no', 'No'], ['yes', 'Yes']] }, { id: 'mode', label: 'Blending', value: 'multiply', options: MODES }, { id: 'op', label: 'Opacity %', value: 100, min: 0, max: 100, step: 1 }], onOk: v => {
        const a = sourceCanvas(String(v.s1)), b = sourceCanvas(String(v.s2)); if (!a || !b) return;
        const m = P.calculate(P.channelOf(pixelsOf(a).data, Number(v.c1) as 0), P.channelOf(pixelsOf(b).data, Number(v.c2) as 0, v.inv === 'yes'), doc().w, doc().h, v.mode as P.ApplyMode, Number(v.op) / 100);
        doc().setSelection(m); doc().commit('Calculations'); ctl.emit(); ctl.message('The result is now the selection.', 'ok');
      } });
    } },
    { id: 'layer-from-background', title: 'Layer from Background', category: 'Layer', enabled: () => Boolean(doc().bg), run: () => {
      const bg = doc().bg; if (!bg) return;
      ctl.change(() => { const L = doc().addFill(bg, 'Layer 0'); doc().reorder(L.id, 0); doc().bg = null; }, 'Layer from background');
    } },
    { id: 'layer-copy-css', title: 'Copy CSS', category: 'Layer', enabled: () => ['text', 'shape'].includes(doc().active?.kind ?? ''), run: () => {
      const L = doc().active; if (!L) return;
      const css = P.cssFor({ name: L.name, opacity: L.opacity, kind: L.kind, w: L.canvas.width * Math.abs(L.sx), h: L.canvas.height * Math.abs(L.sy),
        text: L.text ? { text: L.text.text, size: L.text.size * doc().h / 100, fx: { color: (L.text as unknown as { color?: string }).color }, align: L.text.align } : undefined,
        shape: L.shape ? { kind: L.shape.type, fill: L.shape.fill, stroke: L.shape.stroke, strokeW: (L.shape as unknown as { strokeW?: number }).strokeW, radius: (L.shape as unknown as { radius?: number }).radius } : undefined });
      void navigator.clipboard?.writeText(css).then(() => ctl.message('CSS copied. It covers size, colour, opacity and corners only.', 'ok'), () => ctl.message(css, 'info'));
    } },
    { id: 'layer-style-global-light', title: 'Global Light…', category: 'Layer', run: () => {
      ui.askValues({ title: 'Global Light', note: 'Sets one light angle for the shadows and bevels of every layer.', fields: [{ id: 'a', label: 'Angle °', value: 120, min: -180, max: 180, step: 1 }, { id: 'alt', label: 'Altitude °', value: 30, min: 0, max: 90, step: 1 }], onOk: v => {
        let n = 0; ctl.change(() => { for (const l of doc().layers) n += P.setGlobalLight(l.effects, Number(v.a), Number(v.alt)); }, 'Global light');
        ctl.message(n ? `Light angle set on ${n} effect${n === 1 ? '' : 's'}.` : 'No layer has an effect with a light angle.', n ? 'ok' : 'info');
      } });
    } },
    { id: 'layer-style-scale-effects', title: 'Scale Effects…', category: 'Layer', enabled: () => ctl.targetIds.some(id => (doc().layers.find(l => l.id === id)?.effects.length ?? 0) > 0), run: () => {
      ui.askValues({ title: 'Scale Effects', note: 'Makes the sizes and distances of the selected layers’ effects bigger or smaller.', fields: [{ id: 'pct', label: 'Scale %', value: 100, min: 1, max: 1000, step: 1 }], onOk: v => {
        let n = 0; ctl.change(() => { for (const id of ctl.targetIds) { const l = doc().layers.find(x => x.id === id); if (l) n += P.scaleEffects(l.effects, Number(v.pct)); } }, 'Scale effects');
        ctl.message(`Scaled ${n} effect${n === 1 ? '' : 's'}.`, 'ok');
      } });
    } },
    { id: 'select-all-layers', title: 'Select All Layers', category: 'Select', keys: ['Ctrl+Alt+A'], run: () => { ctl.selectLayers(doc().layers.filter(l => l.kind !== 'group' || true).map(l => l.id), 'replace'); } },
    { id: 'select-deselect-layers', title: 'Deselect Layers', category: 'Select', run: () => { ctl.clearLayerSelection(); } },
    { id: 'select-find-layers', title: 'Find Layers…', category: 'Select', keys: ['Ctrl+Alt+Shift+F'], run: () => {
      ui.askValues({ title: 'Find layers', note: 'Selects every layer whose name contains the text.', fields: [{ id: 'q', label: 'Name contains', value: '' }, { id: 'k', label: 'Kind', value: '', options: LAYER_KINDS }], onOk: v => {
        const ids = P.findLayers(doc().layers, String(v.q), String(v.k) || undefined);
        if (!ids.length) { ctl.message('No layer matches.', 'info'); return; } ctl.selectLayers(ids, 'replace'); ctl.message(`${ids.length} layer${ids.length === 1 ? '' : 's'} selected.`, 'ok');
      } });
    } },
    { id: 'select-isolate-layers', title: 'Isolate Layers', category: 'Select', run: () => {
      const prev = isolated.get(ctl);
      if (prev) { ctl.change(() => { for (const l of doc().layers) if (prev.has(l.id)) l.visible = prev.get(l.id)!; }, 'Show all layers again'); isolated.delete(ctl); return; }
      const keep = new Set(ctl.targetIds); if (!need(keep.size > 0, 'Select a layer to isolate.')) return;
      const memo = new Map<string, boolean>(); ctl.change(() => { for (const l of doc().layers) { memo.set(l.id, l.visible); l.visible = keep.has(l.id) || (l.kind === 'group' && doc().layers.some(c => c.parent === l.id && keep.has(c.id))); } }, 'Isolate layers'); isolated.set(ctl, memo);
      ctl.message('Only the selected layers are visible. Run Isolate Layers again to put everything back.', 'info');
    } },
    { id: 'select-focus-area', title: 'Focus Area…', category: 'Select', run: () => {
      ui.askValues({ title: 'Focus Area', note: 'Selects the parts of the picture that are sharp. Works on the whole visible picture.', fields: [{ id: 'r', label: 'In-focus range', value: 50, min: 0, max: 100, step: 1 }], onOk: v => {
        const c = doc().flatten(false), d = pixelsOf(c), m = P.focusAreaMask(d.data, c.width, c.height, Number(v.r));
        if (m.data.every(x => x === 0)) { ctl.message('No part of the picture stood out as sharper than the rest.', 'info'); return; }
        doc().setSelection(m); doc().commit('Focus area'); ctl.emit();
      } });
    } },
    { id: 'select-transform', title: 'Transform Selection…', category: 'Select', enabled: () => Boolean(doc().sel), run: () => {
      ui.askValues({ title: 'Transform Selection', note: 'Only the selection outline changes, not the pixels.', fields: [{ id: 's', label: 'Scale %', value: 100, min: 1, max: 1000, step: 1 }, { id: 'r', label: 'Rotate °', value: 0, min: -180, max: 180, step: 1 }, { id: 'x', label: 'Move right px', value: 0, min: -5000, max: 5000, step: 1 }, { id: 'y', label: 'Move down px', value: 0, min: -5000, max: 5000, step: 1 }], onOk: v => {
        const s = doc().sel; if (!s) return; const m = P.transformMask(s, { sx: Number(v.s) / 100, sy: Number(v.s) / 100, rot: Number(v.r), dx: Number(v.x), dy: Number(v.y) });
        doc().setSelection(m.data.some(x => x) ? m : newMask(s.w, s.h)); doc().commit('Transform selection'); ctl.emit();
      } });
    } },
  ];
}
const basisIsTransparent = (b: unknown) => b === 'transparent';
