/** Phase 3 menu commands: Image > Variables / Data Sets and File > Export > Data Sets as Files (pure rules in dataSets.ts). */
import type { EditorController } from './controller';
import type { CommandDef } from './commandRegistry';
import type { Layer } from './doc';
import { ui } from './uiState';
import { loadImage } from '../utils/images';
import { exportCanvasesZip } from './exportImage';
import { cleanName, dataSetFileNames, isVarKind, planApply, setsFromCsv, uniqueName, type DataSet, type LayerVariable } from './dataSets';

/** Layers declared as variables. If a duplicated layer repeats a name, the first one wins. */
export const variablesOf = (layers: Layer[]): (LayerVariable & { layer: Layer })[] => { const seen = new Set<string>(); return layers.filter(l => l.variable && !seen.has(l.variable.name.toLowerCase()) && seen.add(l.variable.name.toLowerCase())).map(l => ({ ...l.variable!, layer: l })); };

interface Saved { L: Layer; visible: boolean; text?: string; canvas?: HTMLCanvasElement }
/** Fills the variable layers from a data set. Returns what changed and what was skipped (with a reason) plus a function that puts everything back. */
export async function applyDataSet(ctl: EditorController, set: DataSet): Promise<{ applied: string[]; skipped: string[]; restore: () => Promise<void> }> {
  const doc = ctl.doc, vars = variablesOf(doc.layers), plan = planApply(vars, set), applied: string[] = [], skipped: string[] = [], saved: Saved[] = [];
  for (const step of plan) {
    const L = vars.find(v => v.name === step.name)!.layer;
    if ('skip' in step) { skipped.push(`${step.name}: ${step.skip}`); continue; }
    const sv: Saved = { L, visible: L.visible }; saved.push(sv);
    if (step.kind === 'visibility') L.visible = Boolean(step.value);
    else if (step.kind === 'text') { if (!L.text) { skipped.push(`${step.name}: not a text layer`); continue; } sv.text = L.text.text; L.text.text = String(step.value); await doc.paintText(L); }
    else {
      let img: HTMLImageElement | ImageBitmap; try { img = await loadImage(String(step.value)); } catch { skipped.push(`${step.name}: the picture could not be read`); continue; }
      const c = L.canvas, copy = document.createElement('canvas'); copy.width = c.width; copy.height = c.height; copy.getContext('2d')!.drawImage(c, 0, 0); sv.canvas = copy;
      const x = c.getContext('2d')!, iw = (img as HTMLImageElement).naturalWidth || img.width, ih = (img as HTMLImageElement).naturalHeight || img.height, k = Math.max(c.width / iw, c.height / ih);
      x.clearRect(0, 0, c.width, c.height); x.drawImage(img, (c.width - iw * k) / 2, (c.height - ih * k) / 2, iw * k, ih * k); doc.bump(L);
    }
    applied.push(step.name);
  }
  const restore = async () => {
    for (const sv of saved) {
      sv.L.visible = sv.visible;
      if (sv.text !== undefined && sv.L.text) { sv.L.text.text = sv.text; await doc.paintText(sv.L); }
      if (sv.canvas) { const x = sv.L.canvas.getContext('2d')!; x.clearRect(0, 0, sv.L.canvas.width, sv.L.canvas.height); x.drawImage(sv.canvas, 0, 0); doc.bump(sv.L); }
    }
  };
  return { applied, skipped, restore };
}

export function dataDefs(ctl: EditorController): CommandDef[] {
  const doc = () => ctl.doc, sets = () => doc().dataSets;
  const kindsFor = (L: Layer): [string, string][] => [['none', 'Not a variable'], ['visibility', 'Visibility (shown or hidden)'], ...(L.kind === 'text' ? [['text', 'Text replacement'] as [string, string]] : []), ...(['image', 'cutout', 'paint', 'shape'].includes(L.kind) ? [['pixel', 'Picture replacement'] as [string, string]] : [])];
  const summary = () => { const v = variablesOf(doc().layers); return v.length ? v.map(x => `${x.name} (${x.kind})`).join(', ') : 'none yet'; };
  return [
    { id: 'image-variables-define', title: 'Variables: Define…', category: 'Image', enabled: () => Boolean(doc().active) && doc().active!.kind !== 'group', run: () => {
      const L = doc().active; if (!L) return;
      ui.askValues({ title: 'Define variable', note: `Marks the selected layer so a data set can change it. Variables now: ${summary()}.`, fields: [{ id: 'kind', label: 'Variable type', value: L.variable?.kind ?? 'none', options: kindsFor(L) }, { id: 'name', label: 'Variable name', value: L.variable?.name ?? cleanName(L.name) }], onOk: v => {
        const kind = String(v.kind), name = cleanName(v.name);
        if (kind === 'none') { ctl.change(() => { delete L.variable; }, 'Remove variable'); ctl.message('This layer is no longer a variable.', 'ok'); return; }
        if (!isVarKind(kind) || !name) { ctl.message('Give the variable a name (letters and digits).', 'info'); return; }
        if (variablesOf(doc().layers).some(x => x.layer !== L && x.name.toLowerCase() === name.toLowerCase())) { ctl.message(`Another layer already uses the variable name “${name}”.`, 'info'); return; }
        ctl.change(() => { L.variable = { name, kind }; }, 'Define variable'); ctl.message(`“${L.name}” is now the ${kind} variable “${name}”.`, 'ok');
      } });
    } },
    { id: 'image-data-sets', title: 'Data Sets…', category: 'Image', run: () => {
      const vars = variablesOf(doc().layers); if (!vars.length) { ctl.message('Define at least one variable first (Image > Variables > Define).', 'info'); return; }
      const list = sets().map(s => s.name).join(', ') || 'none yet';
      ui.askValues({ title: 'Data sets', note: `Data sets: ${list}. Variables: ${summary()}.`, fields: [{ id: 'act', label: 'Action', value: 'capture', options: [['capture', 'Save the current values as a data set'], ['import', 'Import data sets from a CSV file'], ['delete', 'Delete the named data set'], ['rename', 'Rename a data set (old name | new name)']] }, { id: 'name', label: 'Name', value: uniqueName(sets().map(s => s.name), 'Data Set') }], onOk: async v => {
        const name = cleanName(v.name), act = String(v.act);
        if (act === 'capture') {
          if (!name) return; if (sets().some(s => s.name.toLowerCase() === name.toLowerCase())) { ctl.message(`A data set named “${name}” already exists.`, 'info'); return; }
          const values: Record<string, string> = {};
          for (const x of vars) values[x.name] = x.kind === 'visibility' ? (x.layer.visible ? 'true' : 'false') : x.kind === 'text' ? (x.layer.text?.text ?? '') : x.layer.canvas.toDataURL('image/png');
          doc().dataSets = [...sets(), { name, values }]; ctl.markDirty(); ctl.emit(); ctl.message(`Saved the data set “${name}”.`, 'ok');
        } else if (act === 'delete') {
          const n = sets().length; doc().dataSets = sets().filter(s => s.name.toLowerCase() !== name.toLowerCase()); ctl.markDirty(); ctl.emit();
          ctl.message(sets().length < n ? `Deleted “${name}”.` : `There is no data set named “${name}”.`, sets().length < n ? 'ok' : 'info');
        } else if (act === 'rename') {
          const [from, to] = String(v.name).split('|').map(s => cleanName(s)); const s = sets().find(x => x.name.toLowerCase() === (from ?? '').toLowerCase());
          if (!s || !to) { ctl.message('Type the old and new name like: Old name | New name.', 'info'); return; }
          if (sets().some(x => x !== s && x.name.toLowerCase() === to.toLowerCase())) { ctl.message(`“${to}” is already taken.`, 'info'); return; }
          s.name = to; ctl.markDirty(); ctl.emit(); ctl.message(`Renamed to “${to}”.`, 'ok');
        } else {
          const i = document.createElement('input'); i.type = 'file'; i.accept = '.csv,text/csv,text/plain';
          i.onchange = async () => { const f = i.files?.[0]; if (!f) return; const r = setsFromCsv(await f.text(), vars.map(x => x.name), sets().map(s => s.name));
            if (r.error) { ctl.message(r.error, 'error'); return; } doc().dataSets = [...sets(), ...r.sets]; ctl.markDirty(); ctl.emit();
            ctl.message(`Imported ${r.sets.length} data set${r.sets.length === 1 ? '' : 's'}.${r.ignored.length ? ` Ignored columns: ${r.ignored.join(', ')}.` : ''}`, 'ok'); };
          i.click();
        }
      } });
    } },
    { id: 'image-apply-data-set', title: 'Apply Data Set…', category: 'Image', enabled: () => sets().length > 0 && variablesOf(doc().layers).length > 0, run: () => {
      ui.askValues({ title: 'Apply data set', note: 'Fills the variable layers with the values of the chosen data set. Undo goes back.', fields: [{ id: 'set', label: 'Data set', value: sets()[0]?.name ?? '', options: sets().map((s): [string, string] => [s.name, s.name]) }], onOk: async v => {
        const s = sets().find(x => x.name === v.set); if (!s) return;
        const res = await applyDataSet(ctl, s);
        doc().commit(`Apply data set ${s.name}`); ctl.markDirty(); ctl.emit();
        ctl.message(res.applied.length ? `Applied “${s.name}” to ${res.applied.length} variable${res.applied.length === 1 ? '' : 's'}.${res.skipped.length ? ` Skipped: ${res.skipped.join('; ')}.` : ''}` : `Nothing changed. ${res.skipped.join('; ')}`, res.applied.length ? 'ok' : 'info');
      } });
    } },
    { id: 'file-export-data-sets', title: 'Data Sets as Files…', category: 'File', enabled: () => sets().length > 0, run: () => { void (async () => {
      const list = sets(), names = dataSetFileNames(list), items: { name: string; canvas: HTMLCanvasElement }[] = [];
      for (let i = 0; i < list.length; i++) {
        const r = await applyDataSet(ctl, list[i]); const c = document.createElement('canvas'); const f = doc().flatten(true); c.width = f.width; c.height = f.height; c.getContext('2d')!.drawImage(f, 0, 0); items.push({ name: names[i], canvas: c }); await r.restore();
      }
      ctl.emit();
      const r = await exportCanvasesZip(items, `${doc().name || 'image'}-data-sets`);
      ctl.message(r.ok ? (r.path ? `Saved ${r.count} picture${r.count === 1 ? '' : 's'}, one per data set.` : 'Export cancelled.') : (r.error ?? 'Could not export the data sets.'), r.ok ? 'ok' : 'error');
    })(); } },
  ];
}
