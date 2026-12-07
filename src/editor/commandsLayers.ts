/** Phase 3 menu commands: stack modes, shape combining, layer extras (pure logic in stackModes.ts, shapeBool.ts …). */
import type { EditorController } from './controller';
import type { CommandDef } from './commandRegistry';
import { ui } from './uiState';
import { outlineOf, toDoc, combine, pack, type BoolOp } from './shapeBool';
import { getSource, registerSource } from './smartObject';
import { newId } from './doc';
import { parseProject } from './project';
import { STACK_MODES, stackLayers, type StackMode } from './stackModes';

const pixelsOf = (c: HTMLCanvasElement) => c.getContext('2d')!.getImageData(0, 0, c.width, c.height);

export function layerDefs(ctl: EditorController): CommandDef[] {
  const doc = () => ctl.doc;
  const stackSources = () => {
    const picked = ctl.targetIds.map(id => doc().layers.find(l => l.id === id)).filter((l): l is NonNullable<typeof l> => Boolean(l) && l!.kind !== 'group' && l!.kind !== 'adjust');
    return picked.length >= 2 ? picked : doc().layers.filter(l => l.visible && l.kind !== 'group' && l.kind !== 'adjust');
  };
  const stackDef = (id: string, mode: StackMode): CommandDef => { const m = STACK_MODES.find(x => x.id === mode)!; return ({
    id, title: `Stack Mode: ${m.label}`, category: 'Layer', enabled: () => stackSources().length >= 2,
    run: () => {
      const src = stackSources(); if (src.length < 2) { ctl.message('Select two or more layers (or have two or more visible layers) to stack.', 'info'); return; }
      const bufs = src.map(l => pixelsOf(doc().renderLayer(l, true)).data);
      const out = stackLayers(bufs, m.id), c = document.createElement('canvas'); c.width = doc().w; c.height = doc().h; c.getContext('2d')!.putImageData(new ImageData(new Uint8ClampedArray(out), doc().w, doc().h), 0, 0);
      ctl.change(() => { doc().addImage(c, `${m.label} of ${src.length} layers`, 'image', false); }, `Stack mode: ${m.label}`);
      ctl.message(`New layer made from ${src.length} layers (${m.note}). The source layers are unchanged.`, 'ok');
    },
  }); };
  const stack = [
    { id: 'layer-stack-entropy', mode: 'entropy' }, { id: 'layer-stack-kurtosis', mode: 'kurtosis' }, { id: 'layer-stack-maximum', mode: 'maximum' }, { id: 'layer-stack-mean', mode: 'mean' },
    { id: 'layer-stack-median', mode: 'median' }, { id: 'layer-stack-minimum', mode: 'minimum' }, { id: 'layer-stack-range', mode: 'range' }, { id: 'layer-stack-skewness', mode: 'skewness' },
    { id: 'layer-stack-stddev', mode: 'stddev' }, { id: 'layer-stack-summation', mode: 'summation' }, { id: 'layer-stack-variance', mode: 'variance' },
  ].map(x => stackDef(x.id, x.mode as StackMode));
  const shapeSources = () => {
    const sel = ctl.targetIds.map(id => doc().layers.find(l => l.id === id)).filter((l): l is NonNullable<typeof l> => Boolean(l) && l!.kind === 'shape' && Boolean(l!.shape) && l!.shape!.type !== 'line');
    return sel.sort((a, b) => doc().layers.indexOf(a) - doc().layers.indexOf(b));          // back to front
  };
  const boolDef = (id: string, title: string, op: BoolOp): CommandDef => ({
    id, title, category: 'Layer', enabled: () => shapeSources().length >= 2,
    run: () => {
      const src = shapeSources(); if (src.length < 2) { ctl.message('Select two or more shape layers (not lines) first.', 'info'); return; }
      const rings = src.map(l => { if (l.shape!.type === 'custom') return null; const o = outlineOf(l.shape!, l.canvas.width, l.canvas.height); return o ? toDoc(o, { cx: l.cx, cy: l.cy, sx: l.sx, sy: l.sy, rot: l.rot, w: l.canvas.width, h: l.canvas.height }) : null; });
      const custom = src.some(l => l.shape!.type === 'custom'); if (custom || rings.some(r => !r)) { ctl.message('Combine works on basic shapes (rectangle, rounded, ellipse, polygon, star, arrow, heart, triangle). Combined shapes cannot be combined again yet.', 'info'); return; }
      const packed = pack(combine(op, rings as [number, number][][]));
      if (!packed) { ctl.message('Nothing is left after combining: the shapes do not overlap.', 'info'); return; }
      const top = src[src.length - 1], at = doc().layers.indexOf(top);
      ctl.change(() => {
        const sh = { ...top.shape!, type: 'custom' as const, rings: packed.rings, strokeWidth: top.shape!.strokeWidth };
        const pad = sh.strokeWidth, w = Math.ceil(packed.w + pad), h = Math.ceil(packed.h + pad);
        const L = doc().addShape(sh, w, h, packed.x + packed.w / 2, packed.y + packed.h / 2, 'Combined shape');
        // the painter draws inside (w - stroke) x (h - stroke); keep the outline exactly over the old position
        L.sx = (packed.w + pad) / w; L.sy = (packed.h + pad) / h;
        for (const l of src) doc().remove(l.id);
        const i = doc().layers.indexOf(L); if (i > -1) { doc().layers.splice(i, 1); doc().layers.splice(Math.min(at - src.length + 1, doc().layers.length), 0, L); }
        ctl.selectLayers([L.id], 'replace');
      }, title);
    },
  });
  const combos = [
    boolDef('layer-combine-unite', 'Unite Shapes', 'unite'), boolDef('layer-combine-subtract-front', 'Subtract Front Shape', 'subtract'),
    boolDef('layer-combine-intersect', 'Unite Shapes at Overlap', 'intersect'), boolDef('layer-combine-exclude', 'Subtract Shapes at Overlap', 'exclude'),
  ];
  const fxLayers = (ids: string[]) => ids.map(id => doc().layers.find(l => l.id === id)).filter((l): l is NonNullable<typeof l> => Boolean(l) && l!.effects.length > 0 && !l!.so && !['group', 'adjust', 'fill'].includes(l!.kind));
  const setPixels = (L: NonNullable<ReturnType<typeof doc>['active']>, c: HTMLCanvasElement) => { L.canvas = c; L.cx = doc().w / 2; L.cy = doc().h / 2; L.sx = 1; L.sy = 1; L.rot = 0; L.effects = []; L.shadow.on = false; doc().bump(L); };
  const flattenFx = (L: NonNullable<ReturnType<typeof doc>['active']>) => { if (L.kind === 'text' || L.kind === 'shape') doc().rasterize(L); if (L.mask) { doc().activeId = L.id; ctl.bakeMask(false); } setPixels(L, doc().renderLayer(L, true)); };
  const fxCmds: CommandDef[] = [
    { id: 'script-flatten-all-effects', title: 'Flatten All Layer Effects', category: 'File', enabled: () => fxLayers(doc().layers.map(l => l.id)).length > 0, run: () => {
      const all = fxLayers(doc().layers.map(l => l.id)); if (!all.length) { ctl.message('No layer has layer styles.', 'info'); return; }
      const keep = doc().activeId; ctl.change(() => { for (const L of all) flattenFx(L); doc().activeId = keep; }, 'Flatten layer effects');
      ctl.message(`Layer styles were painted into the pixels of ${all.length} layer${all.length === 1 ? '' : 's'}. Text and shape layers became picture layers.`, 'ok');
    } },
    { id: 'layer-style-create-layer', title: 'Create Layer (from layer style)', category: 'Layer', enabled: () => fxLayers(ctl.targetIds).length > 0, run: () => {
      const src = fxLayers(ctl.targetIds); if (!src.length) { ctl.message('Select a layer that has layer styles.', 'info'); return; }
      ctl.change(() => {
        for (const L of src) {
          if (L.kind === 'text' || L.kind === 'shape') doc().rasterize(L); if (L.mask) { doc().activeId = L.id; ctl.bakeMask(false); }
          const withFx = doc().renderLayer(L, true), fx = L.effects, sh = L.shadow.on; L.effects = []; L.shadow.on = false; const bare = doc().renderLayer(L, true); L.effects = fx; L.shadow.on = sh;
          const outside = document.createElement('canvas'); outside.width = doc().w; outside.height = doc().h; const ox = outside.getContext('2d')!; ox.drawImage(withFx, 0, 0); ox.globalCompositeOperation = 'destination-out'; ox.drawImage(bare, 0, 0);
          const inside = document.createElement('canvas'); inside.width = doc().w; inside.height = doc().h; const ix = inside.getContext('2d')!; ix.drawImage(withFx, 0, 0); ix.globalCompositeOperation = 'destination-in'; ix.drawImage(bare, 0, 0);
          const at = doc().layers.indexOf(L), name = L.name, op = L.opacity, bl = L.blend, par = L.parent ?? null;
          setPixels(L, inside);
          const E = doc().addImage(outside, `${name} effects`, 'paint', false); E.opacity = op; E.blend = bl; E.parent = par;
          const i = doc().layers.indexOf(E); doc().layers.splice(i, 1); doc().layers.splice(at, 0, E);       // just below the layer
        }
      }, 'Create layer from layer style');
      ctl.message('Each layer’s styles were split into their own layer below it. Inner effects (inner shadow, overlays) stay in the layer itself.', 'ok');
    } },
    { id: 'layer-link', title: 'Link Layers', category: 'Layer', enabled: () => ctl.targetIds.length >= 2, run: () => {
      const ids = ctl.targetIds; if (ids.length < 2) { ctl.message('Select two or more layers to link.', 'info'); return; }
      const tag = `lk${Date.now().toString(36)}`; ctl.change(() => { for (const id of ids) { const l = doc().layers.find(x => x.id === id); if (l) l.link = tag; } }, 'Link layers');
      ctl.message('Linked. Selecting one of them now selects all of them, so Move, Transform and Align act on the whole set.', 'ok');
    } },
    { id: 'layer-unlink', title: 'Unlink Layers', category: 'Layer', enabled: () => ctl.targetIds.some(id => doc().layers.find(l => l.id === id)?.link), run: () => {
      const ids = new Set(ctl.targetIds); ctl.change(() => { for (const l of doc().layers) if (ids.has(l.id)) delete l.link; }, 'Unlink layers');
    } },
    { id: 'layer-select-linked', title: 'Select Linked Layers', category: 'Layer', enabled: () => Boolean(doc().active?.link), run: () => {
      const a = doc().active; if (!a?.link) return; ctl.selectLayers(doc().layers.filter(l => l.link === a.link).map(l => l.id), 'replace');
    } },
  ];
  const copyC = (c: HTMLCanvasElement) => { const o = document.createElement('canvas'); o.width = c.width; o.height = c.height; o.getContext('2d')!.drawImage(c, 0, 0); return o; };
  const isSo = () => Boolean(doc().active?.so);
  const saveBlob = (blob: Blob, name: string) => { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000); };
  const soCmds: CommandDef[] = [
    { id: 'layer-smart-object-new-copy', title: 'New Smart Object via Copy', category: 'Layer', enabled: isSo, run: () => {
      const L = doc().active; if (!L?.so) return; const s = getSource(L.so.src); if (!s) { ctl.message('The original contents of this smart object are missing.', 'error'); return; }
      ctl.change(() => { const N = doc().duplicate(L.id); if (N?.so) N.so = { ...N.so, src: registerSource({ canvas: copyC(s.canvas), docJson: s.docJson }) }; }, 'New smart object via copy');
      ctl.message('The copy has its own contents: editing one does not change the other.', 'ok');
    } },
    { id: 'layer-smart-object-export', title: 'Export Contents…', category: 'Layer', enabled: isSo, run: () => {
      const L = doc().active; if (!L?.so) return; const s = getSource(L.so.src); if (!s) { ctl.message('The original contents of this smart object are missing.', 'error'); return; }
      const base = (L.so.name || L.name).replace(/[\\/:*?"<>|]+/g, '_');
      if (s.docJson) { saveBlob(new Blob([s.docJson], { type: 'application/json' }), `${base}.lasproj`); ctl.message(`Saved the layered contents as ${base}.lasproj (open it in this editor).`, 'ok'); }
      else s.canvas.toBlob(b => { if (b) { saveBlob(b, `${base}.png`); ctl.message(`Saved the original picture as ${base}.png.`, 'ok'); } });
    } },
    { id: 'layer-smart-object-to-layers', title: 'Convert to Layers', category: 'Layer', enabled: isSo, run: () => {
      const L = doc().active, so = L?.so; if (!L || !so) return; const s = getSource(so.src);
      if (!s?.docJson) { ctl.message('This smart object holds one picture, not layers. Use Rasterize Smart Object instead.', 'info'); return; }
      if (so.ops.length || L.smartFx || Math.abs(L.sx - 1) > 1e-6 || Math.abs(L.sy - 1) > 1e-6 || L.rot) { ctl.message('Reset Transform first (and apply or remove Smart Filters). Converting to layers only works on an object that has not been scaled, rotated or warped.', 'info'); return; }
      void parseProject(s.docJson).then(cd => {
        const dx = L.cx - cd.w / 2, dy = L.cy - cd.h / 2, map = new Map<string, string>(); for (const l of cd.layers) map.set(l.id, newId());
        ctl.change(() => {
          const at = doc().layers.indexOf(L), par = L.parent ?? null, add = cd.layers.map(l => { const c = l; c.id = map.get(l.id)!; c.parent = l.parent ? map.get(l.parent) ?? null : par; c.cx += dx; c.cy += dy; return c; });
          if (L.opacity < 1 || L.blend !== 'normal') for (const c of add) if (!cd.layers.some(x => x.parent === c.id) && c.parent === par) { c.opacity *= L.opacity; }
          doc().layers.splice(at, 1, ...add); doc().activeId = add[add.length - 1]?.id ?? null; ctl.selectLayers(doc().activeId ? [doc().activeId!] : [], 'replace');
        }, 'Convert to layers');
        ctl.message('The smart object was replaced by its own layers.', 'ok');
      }, e => ctl.message(e instanceof Error ? e.message : String(e), 'error'));
    } },
  ];
  void ui;
  return [...stack, ...combos, ...fxCmds, ...soCmds];
}
