/** Phase 4 menu commands: Type > Warp Text, Convert to Point / Paragraph Text, Create Work Path, Convert to Shape; Select > Convert to Shape. */
import type { EditorController } from './controller';
import type { CommandDef } from './commandRegistry';
import type { Layer } from './doc';
import { ui } from './uiState';
import { maskToPath, pathId } from './paths';
import { shapeFromSelection } from './customShape';
import { maskBounds, type Mask } from './pixels';
import { WARP_STYLES, cleanWarp } from './warpText';
import { allFonts, featureSupport } from '../design/fonts';
import { cleanAA } from './antiAlias';
import { cleanFeatures, hasFeature, setNumerals, toggleFeature } from '../design/otFeatures';
import { addPersonal, findMisses, loadChecker, replaceAt } from './spell';
import { applyStyleTo, captureStyle, loadLib, missingFont, saveLib, setPreview } from './typeStyles';

const hex = (r: number, g: number, b: number) => '#' + [r, g, b].map(v => Math.round(v).toString(16).padStart(2, '0')).join('');
/** Alpha of a text layer as drawn in the picture (transform included), thresholded into a selection-style mask. */
export function textMask(render: HTMLCanvasElement): { mask: Mask; color: string } {
  const W = render.width, H = render.height, d = render.getContext('2d', { willReadFrequently: true })!.getImageData(0, 0, W, H).data, data = new Uint8ClampedArray(W * H);
  let r = 0, g = 0, b = 0, n = 0;
  for (let p = 0; p < W * H; p++) { if (d[p * 4 + 3] > 127) { data[p] = 255; if (n < 4000) { r += d[p * 4]; g += d[p * 4 + 1]; b += d[p * 4 + 2]; n++; } } }
  return { mask: { data, w: W, h: H }, color: n ? hex(r / n, g / n, b / n) : '#000000' };
}

export function typeDefs(ctl: EditorController): CommandDef[] {
  const doc = () => ctl.doc, text = (): Layer | null => { const L = doc().active; return L && L.kind === 'text' && L.text ? L : null; };
  const edit = async (L: Layer, label: string, fn: () => void) => { fn(); await doc().paintText(L); doc().commit(label); ctl.markDirty(); ctl.emit(); };
  const otEdit = (label: string, f: (cur: string[]) => string[]) => { const L = text(); if (!L?.text) return; void edit(L, label, () => { const n = f(cleanFeatures(L.text!.ot)); if (n.length) L.text!.ot = n; else delete L.text!.ot; }).then(() => { const st = featureSupport(L.text!); ctl.message(st === 'unavailable' ? 'This font cannot carry OpenType features (system fonts and fonts typed by name cannot). Pick a bundled font or one you uploaded.' : label + '.', st === 'unavailable' ? 'info' : 'ok'); }); };
  const aaEdit = (id: string, label: string) => { const L = text(); if (!L?.text) return; void edit(L, 'Anti-alias: ' + label, () => { if (id === 'smooth') delete L.text!.aa; else L.text!.aa = cleanAA(id); }).then(() => ctl.message('Anti-alias: ' + label + '. It reshapes the edge of everything drawn on this text layer, including its shadow.', 'ok')); };
  return [
    { id: 'type-warp-text', title: 'Warp Text…', category: 'Type', enabled: () => Boolean(text()), run: () => {
      const L = text(); if (!L?.text) return; const w = cleanWarp(L.text.warp);
      ui.askValues({ title: 'Warp Text', note: 'Bends the text as a whole. The text stays editable; the warp is applied each time it is drawn. Choose None to remove it.', fields: [{ id: 'style', label: 'Style', value: w?.style ?? 'arc', options: [['none', 'None'], ...WARP_STYLES.map((s): [string, string] => [s[0], s[1]])] }, { id: 'bend', label: 'Bend %', value: w?.bend ?? 50, min: -100, max: 100, step: 1 }, { id: 'h', label: 'Horizontal distortion %', value: w?.h ?? 0, min: -100, max: 100, step: 1 }, { id: 'v', label: 'Vertical distortion %', value: w?.v ?? 0, min: -100, max: 100, step: 1 }], onOk: v => {
          void edit(L, 'Warp text', () => { if (v.style === 'none') delete L.text!.warp; else L.text!.warp = { style: String(v.style), bend: Number(v.bend), h: Number(v.h), v: Number(v.v) }; });
        } });
    } },
    { id: 'type-convert-to-point-text', title: 'Convert to Point Text', category: 'Type', enabled: () => Boolean(text()), run: () => { void (async () => {
      const L = text(); if (!L?.text) return; const t = L.text, W = L.canvas.width, align = t.align, centre = t.x + t.w / 2, right = t.x + t.w;
      await edit(L, 'Convert to point text', () => { delete t.areaPts; t.w = Math.max(0.05, 1 - Math.max(0, Math.min(0.95, t.x))); });
      const c = L.canvas.getContext('2d', { willReadFrequently: true })!.getImageData(0, 0, W, L.canvas.height).data; let x0 = W, x1 = -1;
      for (let i = 0; i < c.length; i += 4) if (c[i + 3] > 0) { const x = (i / 4) % W; if (x < x0) x0 = x; if (x > x1) x1 = x; }
      if (x1 < 0) return; const bw = Math.min(1, (x1 - x0 + 1) / W + 0.02);
      await edit(L, 'Point text box', () => { t.w = bw; if (align === 'center') t.x = Math.max(0, centre - bw / 2); else if (align === 'right') t.x = Math.max(0, right - bw); });
      ctl.message('The text is now point text: it keeps to its own width and does not wrap.', 'ok');
    })(); } },
    { id: 'type-convert-to-paragraph-text', title: 'Convert to Paragraph Text', category: 'Type', enabled: () => Boolean(text()), run: () => {
      const L = text(); if (!L?.text) return;
      ui.askValues({ title: 'Convert to Paragraph Text', note: 'Gives the text a fixed box so it wraps inside it. Drag the box handles later to resize it.', fields: [{ id: 'w', label: 'Box width % of the picture', value: Math.round(Math.max(0.1, Math.min(1, L.text.w)) * 100), min: 10, max: 100, step: 1 }], onOk: v => {
        void edit(L, 'Convert to paragraph text', () => { L.text!.w = Math.max(0.1, Math.min(1, Number(v.w) / 100)); if (L.text!.x + L.text!.w > 1) L.text!.x = Math.max(0, 1 - L.text!.w); }); ctl.message('The text is now paragraph text: it wraps inside its box.', 'ok');
      } });
    } },
    { id: 'type-create-work-path', title: 'Create Work Path', category: 'Type', enabled: () => Boolean(text()), run: () => {
      const L = text(); if (!L) return; const { mask } = textMask(doc().renderLayer(L, true)), p = maskToPath(mask, 0.8, 'Work Path');
      if (!p) { ctl.message('The text has no visible outline to trace.', 'info'); return; }
      const st = doc().paths; st.paths = st.paths.filter(x => x.name !== 'Work Path'); p.id = pathId(); st.paths.push(p); st.activeId = p.id; doc().commit('Create work path'); ctl.markDirty(); ctl.emit();
      ctl.message('Work path created from the text outline (traced from the drawn letters, so curves are made of many small segments).', 'ok');
    } },
    { id: 'type-convert-to-shape', title: 'Convert to Shape', category: 'Type', enabled: () => Boolean(text()), run: () => {
      const L = text(); if (!L) return; const { mask, color } = textMask(doc().renderLayer(L, true)), def = shapeFromSelection(mask, L.name, 0.8), b = maskBounds(mask, 127);
      if (!def || !b) { ctl.message('The text has no visible outline to convert.', 'info'); return; }
      ctl.change(() => { doc().addShape({ type: 'custom', rings: def.rings, fill: color, stroke: '#000000', strokeWidth: 0, radius: 0 }, b.w, b.h, b.x + b.w / 2, b.y + b.h / 2, L.name); doc().remove(L.id); }, 'Convert text to shape');
      ctl.message('The text is now a vector shape (traced from the drawn letters). It can no longer be edited as text.', 'ok');
    } },
    { id: 'type-save-default-type-styles', title: 'Save Default Type Styles', category: 'Type', enabled: () => Boolean(text()), run: () => {
      const L = text(); if (!L?.text) return; const lib = loadLib(); lib.defChar = captureStyle(L.text as never, 'char', 'Default'); lib.defPara = captureStyle(L.text as never, 'para', 'Default'); saveLib(lib);
      ctl.message('Saved. New text layers will start with this font, size, spacing and paragraph settings.', 'ok');
    } },
    { id: 'type-load-default-type-styles', title: 'Load Default Type Styles', category: 'Type', enabled: () => Boolean(text()), run: () => {
      const L = text(), lib = loadLib(); if (!L?.text) return; if (!lib.defChar && !lib.defPara) { ctl.message('No default type style is saved yet. Use Save Default Type Styles first.', 'info'); return; }
      let n = 0; void edit(L, 'Load default type styles', () => { if (lib.defChar) n += applyStyleTo(L.text as never, lib.defChar, 'char'); if (lib.defPara) n += applyStyleTo(L.text as never, lib.defPara, 'para'); }).then(() => ctl.message(`Applied the default type style (${n} setting${n === 1 ? '' : 's'} changed).`, 'ok'));
    } },
    { id: 'edit-check-spelling', title: 'Check Spelling…', category: 'Edit', enabled: () => doc().layers.some(l => l.kind === 'text' && l.text), run: () => { void (async () => {
      const layers = doc().layers.filter(l => l.kind === 'text' && l.text), sp = await loadChecker();
      const texts = layers.map(l => l.text!.text), misses = findMisses(sp, texts).slice(0, 200);
      if (!misses.length) { ctl.message('No spelling mistakes found in the text layers. (English dictionary; names, acronyms and words with digits are skipped.)', 'ok'); return; }
      const fixes: { layer: number; start: number; word: string; to: string }[] = []; let added = 0;
      const next = (i: number) => {
        if (i >= misses.length) {
          const touched = new Set<number>();
          for (const f of [...fixes].sort((a, b) => b.start - a.start)) { const r = replaceAt(layers[f.layer].text!.text, f.start, f.word, f.to); if (r) { layers[f.layer].text!.text = r.text; touched.add(f.layer); } }
          if (!touched.size) { ctl.message(added ? `Added ${added} word${added === 1 ? '' : 's'} to your dictionary. No text was changed.` : 'No text was changed.', 'info'); return; }
          void (async () => { for (const k of touched) await doc().paintText(layers[k]); doc().commit('Check spelling'); ctl.markDirty(); ctl.emit(); ctl.message(`Fixed ${fixes.length} word${fixes.length === 1 ? '' : 's'} in ${touched.size} text layer${touched.size === 1 ? '' : 's'}.`, 'ok'); })();
          return;
        }
        const m = misses[i], sug = sp.suggest(m.word).slice(0, 8);
        const ctx = texts[m.layer].slice(Math.max(0, m.start - 20), m.start + m.word.length + 20).replace(/\s+/g, ' ');
        ui.askValues({ title: `Check spelling (${i + 1} of ${misses.length})`, note: `Not in the dictionary: "${m.word}". In context: …${ctx}…  Press Cancel to stop; changes chosen so far are then not applied.`, okLabel: i + 1 === misses.length ? 'Finish' : 'Next', fields: [{ id: 'a', label: 'Change to', value: 'skip', options: [['skip', 'Leave as it is'], ['add', 'Add to my dictionary'], ...sug.map((w): [string, string] => [`w:${w}`, w])] }], onOk: v => {
          const a = String(v.a);
          if (a === 'add') { sp.add?.(m.word); addPersonal(m.word); added++; for (let j = i + 1; j < misses.length; j++) if (misses[j].word === m.word) misses[j].word = ''; }
          else if (a.startsWith('w:')) { fixes.push({ layer: m.layer, start: m.start, word: m.word, to: a.slice(2) }); }
          let k = i + 1; while (k < misses.length && !misses[k].word) k++; next(k);
        } });
      };
      next(0);
    })().catch(e => { ctl.message(`Could not check spelling: ${e instanceof Error ? e.message : e}`, 'error'); }); } },
    { id: 'type-replace-all-missing-fonts', title: 'Replace All Missing Fonts', category: 'Type', enabled: () => doc().layers.some(l => l.kind === 'text'), run: () => { void (async () => {
      const known = new Set(allFonts().map(f => f.id)), bad = doc().layers.filter(l => l.kind === 'text' && l.text && missingFont(l.text.fontId, known));
      if (!bad.length) { ctl.message('No missing fonts found. (Fonts typed by name cannot be checked, so they are not counted.)', 'ok'); return; }
      for (const L of bad) { L.text!.fontId = 'auto'; await doc().paintText(L); } doc().commit('Replace missing fonts'); ctl.markDirty(); ctl.emit(); ctl.message(`Replaced the font on ${bad.length} text layer${bad.length === 1 ? '' : 's'} with Auto (matches the language).`, 'ok');
    })(); } },
    { id: 'type-resolve-missing-fonts', title: 'Resolve Missing Fonts…', category: 'Type', enabled: () => doc().layers.some(l => l.kind === 'text'), run: () => {
      const fonts = allFonts(), known = new Set(fonts.map(f => f.id)), bad = doc().layers.filter(l => l.kind === 'text' && l.text && missingFont(l.text.fontId, known));
      if (!bad.length) { ctl.message('No missing fonts found. (Fonts typed by name cannot be checked, so they are not counted.)', 'ok'); return; }
      const ids = [...new Set(bad.map(l => l.text!.fontId))];
      ui.askValues({ title: 'Resolve missing fonts', note: `${bad.length} text layer${bad.length === 1 ? ' uses' : 's use'} fonts this app cannot find: ${ids.join(', ')}. Pick one font to use instead; the text itself is not changed.`, fields: [{ id: 'f', label: 'Replace with', value: 'auto', options: [['auto', 'Auto (matches the language)'], ...fonts.map((f): [string, string] => [f.id, f.label ?? f.family])] }], onOk: v => {
        void (async () => { for (const L of bad) { L.text!.fontId = String(v.f); await doc().paintText(L); } doc().commit('Resolve missing fonts'); ctl.markDirty(); ctl.emit(); ctl.message(`Changed ${bad.length} text layer${bad.length === 1 ? '' : 's'}.`, 'ok'); })();
      } });
    } },
    { id: 'type-font-preview-small', title: 'Font Preview Size: Small', category: 'Type', run: () => { setPreview('small'); ctl.emit(); ctl.message('Font list preview: small.', 'ok'); } },
    { id: 'type-font-preview-medium', title: 'Font Preview Size: Medium', category: 'Type', run: () => { setPreview('medium'); ctl.emit(); ctl.message('Font list preview: medium.', 'ok'); } },
    { id: 'type-font-preview-large', title: 'Font Preview Size: Large', category: 'Type', run: () => { setPreview('large'); ctl.emit(); ctl.message('Font list preview: large.', 'ok'); } },
    { id: 'type-font-preview-xl', title: 'Font Preview Size: Extra Large', category: 'Type', run: () => { setPreview('xl'); ctl.emit(); ctl.message('Font list preview: extra large.', 'ok'); } },
    { id: 'type-font-preview-huge', title: 'Font Preview Size: Huge', category: 'Type', run: () => { setPreview('huge'); ctl.emit(); ctl.message('Font list preview: huge.', 'ok'); } },
    { id: 'type-ot-liga', title: 'OpenType: Standard Ligatures', category: 'Type', enabled: () => Boolean(text()), run: () => otEdit('OpenType Standard Ligatures' + (hasFeature(text()?.text?.ot, 'liga') ? ' off' : ' on'), c => toggleFeature(c, 'liga')) },
    { id: 'type-ot-calt', title: 'OpenType: Contextual Alternates', category: 'Type', enabled: () => Boolean(text()), run: () => otEdit('OpenType Contextual Alternates' + (hasFeature(text()?.text?.ot, 'calt') ? ' off' : ' on'), c => toggleFeature(c, 'calt')) },
    { id: 'type-ot-dlig', title: 'OpenType: Discretionary Ligatures', category: 'Type', enabled: () => Boolean(text()), run: () => otEdit('OpenType Discretionary Ligatures' + (hasFeature(text()?.text?.ot, 'dlig') ? ' off' : ' on'), c => toggleFeature(c, 'dlig')) },
    { id: 'type-ot-swsh', title: 'OpenType: Swash', category: 'Type', enabled: () => Boolean(text()), run: () => otEdit('OpenType Swash' + (hasFeature(text()?.text?.ot, 'swsh') ? ' off' : ' on'), c => toggleFeature(c, 'swsh')) },
    { id: 'type-ot-onum', title: 'OpenType: Oldstyle', category: 'Type', enabled: () => Boolean(text()), run: () => otEdit('OpenType Oldstyle' + (hasFeature(text()?.text?.ot, 'onum') ? ' off' : ' on'), c => toggleFeature(c, 'onum')) },
    { id: 'type-ot-salt', title: 'OpenType: Stylistic Alternates', category: 'Type', enabled: () => Boolean(text()), run: () => otEdit('OpenType Stylistic Alternates' + (hasFeature(text()?.text?.ot, 'salt') ? ' off' : ' on'), c => toggleFeature(c, 'salt')) },
    { id: 'type-ot-titl', title: 'OpenType: Titling Alternates', category: 'Type', enabled: () => Boolean(text()), run: () => otEdit('OpenType Titling Alternates' + (hasFeature(text()?.text?.ot, 'titl') ? ' off' : ' on'), c => toggleFeature(c, 'titl')) },
    { id: 'type-ot-ornm', title: 'OpenType: Ornaments', category: 'Type', enabled: () => Boolean(text()), run: () => otEdit('OpenType Ornaments' + (hasFeature(text()?.text?.ot, 'ornm') ? ' off' : ' on'), c => toggleFeature(c, 'ornm')) },
    { id: 'type-ot-ordn', title: 'OpenType: Ordinals', category: 'Type', enabled: () => Boolean(text()), run: () => otEdit('OpenType Ordinals' + (hasFeature(text()?.text?.ot, 'ordn') ? ' off' : ' on'), c => toggleFeature(c, 'ordn')) },
    { id: 'type-ot-frac', title: 'OpenType: Fractions', category: 'Type', enabled: () => Boolean(text()), run: () => otEdit('OpenType Fractions' + (hasFeature(text()?.text?.ot, 'frac') ? ' off' : ' on'), c => toggleFeature(c, 'frac')) },
    { id: 'type-numerals-default', title: 'OpenType Numerals: Default', category: 'Type', enabled: () => Boolean(text()), run: () => otEdit('Numerals: Default', c => setNumerals(c, 'default')) },
    { id: 'type-numerals-lining', title: 'OpenType Numerals: Lining', category: 'Type', enabled: () => Boolean(text()), run: () => otEdit('Numerals: Lining', c => setNumerals(c, 'lining')) },
    { id: 'type-numerals-oldstyle', title: 'OpenType Numerals: Oldstyle', category: 'Type', enabled: () => Boolean(text()), run: () => otEdit('Numerals: Oldstyle', c => setNumerals(c, 'oldstyle')) },
    { id: 'type-numerals-proportional', title: 'OpenType Numerals: Proportional', category: 'Type', enabled: () => Boolean(text()), run: () => otEdit('Numerals: Proportional', c => setNumerals(c, 'proportional')) },
    { id: 'type-numerals-tabular', title: 'OpenType Numerals: Tabular', category: 'Type', enabled: () => Boolean(text()), run: () => otEdit('Numerals: Tabular', c => setNumerals(c, 'tabular')) },
    { id: 'type-numerals-prop-lining', title: 'OpenType Numerals: Proportional Lining', category: 'Type', enabled: () => Boolean(text()), run: () => otEdit('Numerals: Proportional Lining', c => setNumerals(c, 'prop-lining')) },
    { id: 'type-numerals-tab-lining', title: 'OpenType Numerals: Tabular Lining', category: 'Type', enabled: () => Boolean(text()), run: () => otEdit('Numerals: Tabular Lining', c => setNumerals(c, 'tab-lining')) },
    { id: 'type-numerals-prop-oldstyle', title: 'OpenType Numerals: Proportional Oldstyle', category: 'Type', enabled: () => Boolean(text()), run: () => otEdit('Numerals: Proportional Oldstyle', c => setNumerals(c, 'prop-oldstyle')) },
    { id: 'type-numerals-tab-oldstyle', title: 'OpenType Numerals: Tabular Oldstyle', category: 'Type', enabled: () => Boolean(text()), run: () => otEdit('Numerals: Tabular Oldstyle', c => setNumerals(c, 'tab-oldstyle')) },
    { id: 'type-ss-01', title: 'OpenType Stylistic Set 1', category: 'Type', enabled: () => Boolean(text()), run: () => otEdit('Stylistic set 1' + (hasFeature(text()?.text?.ot, 'ss01') ? ' off' : ' on'), c => toggleFeature(c, 'ss01')) },
    { id: 'type-ss-02', title: 'OpenType Stylistic Set 2', category: 'Type', enabled: () => Boolean(text()), run: () => otEdit('Stylistic set 2' + (hasFeature(text()?.text?.ot, 'ss02') ? ' off' : ' on'), c => toggleFeature(c, 'ss02')) },
    { id: 'type-ss-03', title: 'OpenType Stylistic Set 3', category: 'Type', enabled: () => Boolean(text()), run: () => otEdit('Stylistic set 3' + (hasFeature(text()?.text?.ot, 'ss03') ? ' off' : ' on'), c => toggleFeature(c, 'ss03')) },
    { id: 'type-ss-04', title: 'OpenType Stylistic Set 4', category: 'Type', enabled: () => Boolean(text()), run: () => otEdit('Stylistic set 4' + (hasFeature(text()?.text?.ot, 'ss04') ? ' off' : ' on'), c => toggleFeature(c, 'ss04')) },
    { id: 'type-ss-05', title: 'OpenType Stylistic Set 5', category: 'Type', enabled: () => Boolean(text()), run: () => otEdit('Stylistic set 5' + (hasFeature(text()?.text?.ot, 'ss05') ? ' off' : ' on'), c => toggleFeature(c, 'ss05')) },
    { id: 'type-ss-06', title: 'OpenType Stylistic Set 6', category: 'Type', enabled: () => Boolean(text()), run: () => otEdit('Stylistic set 6' + (hasFeature(text()?.text?.ot, 'ss06') ? ' off' : ' on'), c => toggleFeature(c, 'ss06')) },
    { id: 'type-ss-07', title: 'OpenType Stylistic Set 7', category: 'Type', enabled: () => Boolean(text()), run: () => otEdit('Stylistic set 7' + (hasFeature(text()?.text?.ot, 'ss07') ? ' off' : ' on'), c => toggleFeature(c, 'ss07')) },
    { id: 'type-ss-08', title: 'OpenType Stylistic Set 8', category: 'Type', enabled: () => Boolean(text()), run: () => otEdit('Stylistic set 8' + (hasFeature(text()?.text?.ot, 'ss08') ? ' off' : ' on'), c => toggleFeature(c, 'ss08')) },
    { id: 'type-ss-09', title: 'OpenType Stylistic Set 9', category: 'Type', enabled: () => Boolean(text()), run: () => otEdit('Stylistic set 9' + (hasFeature(text()?.text?.ot, 'ss09') ? ' off' : ' on'), c => toggleFeature(c, 'ss09')) },
    { id: 'type-ss-10', title: 'OpenType Stylistic Set 10', category: 'Type', enabled: () => Boolean(text()), run: () => otEdit('Stylistic set 10' + (hasFeature(text()?.text?.ot, 'ss10') ? ' off' : ' on'), c => toggleFeature(c, 'ss10')) },
    { id: 'type-ss-11', title: 'OpenType Stylistic Set 11', category: 'Type', enabled: () => Boolean(text()), run: () => otEdit('Stylistic set 11' + (hasFeature(text()?.text?.ot, 'ss11') ? ' off' : ' on'), c => toggleFeature(c, 'ss11')) },
    { id: 'type-ss-12', title: 'OpenType Stylistic Set 12', category: 'Type', enabled: () => Boolean(text()), run: () => otEdit('Stylistic set 12' + (hasFeature(text()?.text?.ot, 'ss12') ? ' off' : ' on'), c => toggleFeature(c, 'ss12')) },
    { id: 'type-ss-13', title: 'OpenType Stylistic Set 13', category: 'Type', enabled: () => Boolean(text()), run: () => otEdit('Stylistic set 13' + (hasFeature(text()?.text?.ot, 'ss13') ? ' off' : ' on'), c => toggleFeature(c, 'ss13')) },
    { id: 'type-ss-14', title: 'OpenType Stylistic Set 14', category: 'Type', enabled: () => Boolean(text()), run: () => otEdit('Stylistic set 14' + (hasFeature(text()?.text?.ot, 'ss14') ? ' off' : ' on'), c => toggleFeature(c, 'ss14')) },
    { id: 'type-ss-15', title: 'OpenType Stylistic Set 15', category: 'Type', enabled: () => Boolean(text()), run: () => otEdit('Stylistic set 15' + (hasFeature(text()?.text?.ot, 'ss15') ? ' off' : ' on'), c => toggleFeature(c, 'ss15')) },
    { id: 'type-ss-16', title: 'OpenType Stylistic Set 16', category: 'Type', enabled: () => Boolean(text()), run: () => otEdit('Stylistic set 16' + (hasFeature(text()?.text?.ot, 'ss16') ? ' off' : ' on'), c => toggleFeature(c, 'ss16')) },
    { id: 'type-ss-17', title: 'OpenType Stylistic Set 17', category: 'Type', enabled: () => Boolean(text()), run: () => otEdit('Stylistic set 17' + (hasFeature(text()?.text?.ot, 'ss17') ? ' off' : ' on'), c => toggleFeature(c, 'ss17')) },
    { id: 'type-ss-18', title: 'OpenType Stylistic Set 18', category: 'Type', enabled: () => Boolean(text()), run: () => otEdit('Stylistic set 18' + (hasFeature(text()?.text?.ot, 'ss18') ? ' off' : ' on'), c => toggleFeature(c, 'ss18')) },
    { id: 'type-ss-19', title: 'OpenType Stylistic Set 19', category: 'Type', enabled: () => Boolean(text()), run: () => otEdit('Stylistic set 19' + (hasFeature(text()?.text?.ot, 'ss19') ? ' off' : ' on'), c => toggleFeature(c, 'ss19')) },
    { id: 'type-ss-20', title: 'OpenType Stylistic Set 20', category: 'Type', enabled: () => Boolean(text()), run: () => otEdit('Stylistic set 20' + (hasFeature(text()?.text?.ot, 'ss20') ? ' off' : ' on'), c => toggleFeature(c, 'ss20')) },
    { id: 'type-aa-none', title: 'Anti-Alias: None', category: 'Type', enabled: () => Boolean(text()), run: () => aaEdit('none', 'None') },
    { id: 'type-aa-sharp', title: 'Anti-Alias: Sharp', category: 'Type', enabled: () => Boolean(text()), run: () => aaEdit('sharp', 'Sharp') },
    { id: 'type-aa-crisp', title: 'Anti-Alias: Crisp', category: 'Type', enabled: () => Boolean(text()), run: () => aaEdit('crisp', 'Crisp') },
    { id: 'type-aa-strong', title: 'Anti-Alias: Strong', category: 'Type', enabled: () => Boolean(text()), run: () => aaEdit('strong', 'Strong') },
    { id: 'type-aa-smooth', title: 'Anti-Alias: Smooth', category: 'Type', enabled: () => Boolean(text()), run: () => aaEdit('smooth', 'Smooth') },
    { id: 'select-convert-to-shape', title: 'Selection: Convert to Shape', category: 'Select', enabled: () => Boolean(doc().sel), run: () => {
      const s = doc().sel; if (!s) return; const def = shapeFromSelection(s, 'Selection shape'), b = maskBounds(s, 127);
      if (!def || !b) { ctl.message('The selection is too small to make a shape.', 'info'); return; }
      ctl.change(() => { doc().addShape({ type: 'custom', rings: def.rings, fill: ctl.opt.fg, stroke: '#000000', strokeWidth: 0, radius: 0 }, b.w, b.h, b.x + b.w / 2, b.y + b.h / 2, 'Selection shape'); }, 'Selection to shape');
    } },
  ];
}
