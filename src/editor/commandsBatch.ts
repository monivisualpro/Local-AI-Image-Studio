/** Phase 3 menu commands that work on several pictures: Fit Image, Layers to Files, Image Processor / Batch, Contact Sheet, Load Files into Stack, Statistics (pure rules in batchOps.ts). */
import type { EditorController } from './controller';
import type { CommandDef } from './commandRegistry';
import { EditorDoc } from './doc';
import { ui } from './uiState';
import { fileToDataUrl, loadImage } from '../utils/images';
import { exportAssetsZip, exportBlobsZip, exportCanvasesZip } from './exportImage';
import { MIME, planAssets } from './imageAssets';
import { autoTone } from './algo/autoTone';
import { STACK_MODES, stackLayers, type StackMode } from './stackModes';
import { detectPhotos } from './cropStraighten';
import { estimateShift, focusMasks } from './autoAlign';
import { bitmap, duotone, indexed, type BitmapMethod } from './modeOps';
import { clampInt, containIn, fitSize, gridLayout, numberedNames, outputNames } from './batchOps';

const mkCanvas = (w: number, h: number) => { const c = document.createElement('canvas'); c.width = Math.max(1, w); c.height = Math.max(1, h); return c; };
export async function fileToCanvas(f: Blob): Promise<HTMLCanvasElement> {
  const img = await loadImage(await fileToDataUrl(f)), w = (img as HTMLImageElement).naturalWidth || img.width, h = (img as HTMLImageElement).naturalHeight || img.height, c = mkCanvas(w, h);
  c.getContext('2d')!.drawImage(img, 0, 0); return c;
}
export function pickFiles(multiple = true, accept = 'image/*'): Promise<File[]> {
  return new Promise(res => { const i = document.createElement('input'); i.type = 'file'; i.accept = accept; i.multiple = multiple; i.onchange = () => res([...(i.files ?? [])]); i.oncancel = () => res([]); i.click(); });
}
const scaled = (c: HTMLCanvasElement, w: number, h: number) => { if (c.width === w && c.height === h) return c; const o = mkCanvas(w, h), x = o.getContext('2d')!; x.imageSmoothingQuality = 'high'; x.drawImage(c, 0, 0, w, h); return o; };

export interface ProcessOpts { maxW: number; maxH: number; upscale: boolean; gray: boolean; auto: boolean; format: 'png' | 'jpg' | 'webp'; quality: number }
/** Image Processor core: size, optional Auto Tone and grayscale, then encode. */
export async function processCanvas(src: HTMLCanvasElement, o: ProcessOpts): Promise<Blob> {
  const s = fitSize(src.width, src.height, o.maxW, o.maxH, o.upscale); let c = scaled(src, s.w, s.h);
  if (o.format === 'jpg') { const f = mkCanvas(c.width, c.height), x = f.getContext('2d')!; x.fillStyle = '#ffffff'; x.fillRect(0, 0, f.width, f.height); x.drawImage(c, 0, 0); c = f; }
  if (o.gray || o.auto) {
    const x = c.getContext('2d', { willReadFrequently: true })!, d = x.getImageData(0, 0, c.width, c.height);
    if (o.auto) autoTone(d as never);
    if (o.gray) for (let i = 0; i < d.data.length; i += 4) { const g = Math.round(0.299 * d.data[i] + 0.587 * d.data[i + 1] + 0.114 * d.data[i + 2]); d.data[i] = d.data[i + 1] = d.data[i + 2] = g; }
    x.putImageData(d, 0, 0);
  }
  const type = o.format === 'jpg' ? 'image/jpeg' : `image/${o.format}`;
  return new Promise((res, rej) => c.toBlob(b => (b ? res(b) : rej(new Error(`This browser could not encode ${o.format}.`))), type, Math.min(1, Math.max(0.05, o.quality / 100))));
}
export async function processFiles(files: File[], o: ProcessOpts): Promise<{ items: { name: string; blob: Blob }[]; failed: string[] }> {
  const names = outputNames(files.map(f => f.name), o.format), items: { name: string; blob: Blob }[] = [], failed: string[] = [];
  for (let i = 0; i < files.length; i++) { try { items.push({ name: names[i], blob: await processCanvas(await fileToCanvas(files[i]), o) }); } catch { failed.push(files[i].name); } }
  return { items, failed };
}
export interface SheetOpts { cols: number; cellW: number; cellH: number; gap: number; margin: number; bg: string }
/** Contact sheet: one document, one layer per picture, each fitted into its cell. */
export function contactSheetDoc(pics: { name: string; canvas: HTMLCanvasElement }[], o: SheetOpts): EditorDoc {
  const g = gridLayout({ count: pics.length, cols: o.cols, cellW: o.cellW, cellH: o.cellH, gap: o.gap, margin: o.margin }), d = new EditorDoc(g.w, g.h, o.bg);
  pics.forEach((p, i) => { const f = containIn(p.canvas.width, p.canvas.height, o.cellW, o.cellH), L = d.addImage(scaled(p.canvas, f.w, f.h), p.name.replace(/\.[^.]+$/, ''), 'image', false); L.cx = g.cells[i].x + f.x + f.w / 2; L.cy = g.cells[i].y + f.y + f.h / 2; });
  d.commit('Contact sheet'); return d;
}
/** Load Files into Stack: every picture becomes a layer, scaled to the first picture's size. With `mode`, the statistic of the stack is added on top. */
export function stackDoc(pics: { name: string; canvas: HTMLCanvasElement }[], mode?: StackMode): EditorDoc {
  const w = pics[0].canvas.width, h = pics[0].canvas.height, d = new EditorDoc(w, h, null), layers = pics.map(p => d.addImage(scaled(p.canvas, w, h), p.name.replace(/\.[^.]+$/, ''), 'image', false));
  if (mode) {
    const bufs = layers.map(L => L.canvas.getContext('2d')!.getImageData(0, 0, w, h).data), out = stackLayers(bufs, mode), c = mkCanvas(w, h), x = c.getContext('2d')!, id = x.createImageData(w, h); id.data.set(out); x.putImageData(id, 0, 0);
    layers.forEach(L => { L.visible = false; }); d.addImage(c, `${STACK_MODES.find(m => m.id === mode)!.label} of ${pics.length} files`, 'image', false);
  }
  d.commit(mode ? 'Statistics' : 'Load files into stack'); return d;
}

/** One straightened picture per photo found on the page (the page is the flattened document). */
export function straightenedPhotos(page: HTMLCanvasElement, tol = 24): HTMLCanvasElement[] {
  const d = page.getContext('2d', { willReadFrequently: true })!.getImageData(0, 0, page.width, page.height);
  return detectPhotos({ data: d.data, width: d.width, height: d.height }, { tol }).map(b => {
    const w = Math.max(1, Math.round(b.w)), h = Math.max(1, Math.round(b.h)), c = mkCanvas(w, h), x = c.getContext('2d')!;
    x.imageSmoothingQuality = 'high'; x.translate(w / 2, h / 2); x.rotate(-b.angle * Math.PI / 180); x.translate(-b.cx, -b.cy); x.drawImage(page, 0, 0); return c;
  });
}

export function batchDefs(ctl: EditorController): CommandDef[] {
  const doc = () => ctl.doc;
  const pixelLayers = () => ctl.targetIds.map(id => doc().layers.find(l => l.id === id)).filter((l): l is NonNullable<typeof l> => Boolean(l) && ['image', 'cutout', 'paint', 'fill', 'shape'].includes(l!.kind) && !l!.so);
  const need = async (min: number, what: string) => { const f = await pickFiles(); if (f.length < min) { if (f.length) ctl.message(`${what} needs at least ${min} pictures.`, 'info'); return null; } return f; };
  const loadAll = async (files: File[]) => { const pics: { name: string; canvas: HTMLCanvasElement }[] = []; for (const f of files) { try { pics.push({ name: f.name, canvas: await fileToCanvas(f) }); } catch { ctl.message(`“${f.name}” could not be read and was skipped.`, 'info'); } } return pics; };
  const open = (d: EditorDoc) => { if (ctl.openDocTab) ctl.openDocTab(d); else ctl.message('Opening a new picture needs the editor window.', 'info'); };
  const runProcessor = (title: string, note: string) => {
    ui.askValues({ title, note, fields: [{ id: 'w', label: 'Fit width px (0 = any)', value: 1920, min: 0, max: 20000, step: 1 }, { id: 'h', label: 'Fit height px (0 = any)', value: 1080, min: 0, max: 20000, step: 1 }, { id: 'up', label: 'Enlarge small pictures', value: 'no', options: [['no', 'No'], ['yes', 'Yes']] }, { id: 'fmt', label: 'Save as', value: 'jpg', options: [['jpg', 'JPEG'], ['png', 'PNG'], ['webp', 'WebP']] }, { id: 'q', label: 'Quality %', value: 90, min: 5, max: 100, step: 1 }, { id: 'auto', label: 'Auto Tone', value: 'no', options: [['no', 'No'], ['yes', 'Yes']] }, { id: 'gray', label: 'Convert to grayscale', value: 'no', options: [['no', 'No'], ['yes', 'Yes']] }], onOk: async v => {
      const files = await pickFiles(); if (!files.length) return;
      ctl.message(`Processing ${files.length} picture${files.length === 1 ? '' : 's'}…`, 'info');
      const r = await processFiles(files, { maxW: clampInt(Number(v.w), 0, 20000), maxH: clampInt(Number(v.h), 0, 20000), upscale: v.up === 'yes', gray: v.gray === 'yes', auto: v.auto === 'yes', format: v.fmt as ProcessOpts['format'], quality: Number(v.q) });
      const s = await exportBlobsZip(r.items, 'processed-pictures');
      ctl.message(s.ok ? (s.path ? `Saved ${s.count} picture${s.count === 1 ? '' : 's'}.${r.failed.length ? ` Could not read: ${r.failed.join(', ')}.` : ''}` : 'Export cancelled.') : (s.error ?? 'Nothing was processed.'), s.ok ? 'ok' : 'error');
    } });
  };
  return [
    { id: 'file-automate-crop-straighten', title: 'Crop and Straighten Photos', category: 'File', enabled: () => doc().layers.length > 0, run: () => {
      ui.askValues({ title: 'Crop and Straighten Photos', note: 'Finds each photo on a scanned page (flat background, photos not touching), cuts it out and turns it upright. Each photo opens in its own tab.', fields: [{ id: 'tol', label: 'Background tolerance', value: 24, min: 4, max: 120, step: 1 }], onOk: v => {
        const pics = straightenedPhotos(doc().flatten(false), Number(v.tol));
        if (!pics.length) { ctl.message('No separate photos were found. Raise the tolerance if the background is uneven, and keep the photos from touching.', 'info'); return; }
        pics.forEach((c, i) => { const d = new EditorDoc(c.width, c.height, null); d.addImage(c, `Photo ${i + 1}`, 'image', false); d.commit('Straightened photo'); open(d); });
        ctl.message(`Found ${pics.length} photo${pics.length === 1 ? '' : 's'}.`, 'ok');
      } });
    } },
    { id: 'edit-auto-align-layers', title: 'Auto-Align Layers…', category: 'Edit', enabled: () => pixelLayers().length >= 2, run: () => {
      ui.askValues({ title: 'Auto-Align Layers', note: 'Moves the other selected layers so they line up with the first selected layer. Handles shifts only (hand-held shots of the same scene); rotation and scale are not corrected.', fields: [{ id: 'max', label: 'Search up to px', value: 40, min: 4, max: 300, step: 1 }], onOk: v => {
        const ls = pixelLayers(), pix = ls.map(l => { const c = doc().renderLayer(l, true), d = c.getContext('2d', { willReadFrequently: true })!.getImageData(0, 0, c.width, c.height); return { data: d.data, width: d.width, height: d.height }; });
        const moves = ls.map((_, i) => (i === 0 ? { dx: 0, dy: 0, score: 0 } : estimateShift(pix[0], pix[i], Number(v.max))));
        ctl.change(() => { ls.forEach((l, i) => { l.cx += moves[i].dx; l.cy += moves[i].dy; }); }, 'Auto-align layers');
        ctl.message(`Aligned ${ls.length - 1} layer${ls.length === 2 ? '' : 's'}: ${moves.slice(1).map(m => `${m.dx}, ${m.dy}`).join(' | ')} px.`, 'ok');
      } });
    } },
    { id: 'edit-auto-blend-layers', title: 'Auto-Blend Layers…', category: 'Edit', enabled: () => pixelLayers().length >= 2, run: () => {
      ui.askValues({ title: 'Auto-Blend Layers (focus stack)', note: 'For shots of the same scene with different focus: every layer gets a mask that shows it only where it is the sharpest. Align the layers first if the camera moved.', fields: [{ id: 'r', label: 'Smoothing px', value: 4, min: 1, max: 30, step: 1 }], onOk: v => {
        const ls = pixelLayers(), W = doc().w, H = doc().h, pix = ls.map(l => { const c = doc().renderLayer(l, true), d = c.getContext('2d', { willReadFrequently: true })!.getImageData(0, 0, c.width, c.height); return { data: d.data, width: d.width, height: d.height }; });
        const ms = focusMasks(pix, Number(v.r));
        ctl.change(() => { ls.forEach((l, i) => { l.mask = ctl.docMaskToLayerMask(l, { data: ms[i], w: W, h: H }, true); l.maskOn = true; doc().bump(l, 'mask'); }); }, 'Auto-blend layers');
        ctl.message(`Blended ${ls.length} layers by sharpness.`, 'ok');
      } });
    } },
    { id: 'image-mode-bitmap', title: 'Mode: Bitmap…', category: 'Image', enabled: () => Boolean(doc().active), run: () => {
      ui.askValues({ title: 'Bitmap', note: 'Turns the selected layer into pure black and white. The picture stays an RGB document; only the pixels become 1-bit.', fields: [{ id: 'm', label: 'Method', value: 'diffusion', options: [['threshold', '50% threshold style (cut at the level)'], ['diffusion', 'Diffusion dither'], ['pattern', 'Pattern dither (8 x 8)']] }, { id: 't', label: 'Threshold', value: 128, min: 1, max: 254, step: 1 }], onOk: v => { ctl.applyImgFilter('Bitmap', img => bitmap(img, v.m as BitmapMethod, Number(v.t))); } });
    } },
    { id: 'image-mode-duotone', title: 'Mode: Duotone…', category: 'Image', enabled: () => Boolean(doc().active), run: () => {
      ui.askValues({ title: 'Duotone', note: 'Maps the brightness of the selected layer between two inks (and an optional middle ink). Leave Middle empty for two colours.', fields: [{ id: 'a', label: 'Shadow ink', value: '#0A1F44' }, { id: 'b', label: 'Highlight ink', value: '#FFD479' }, { id: 'm', label: 'Middle ink (optional)', value: '' }, { id: 'c', label: 'Curve', value: 1, min: 0.2, max: 5, step: 0.1 }], onOk: v => {
        const ok = (s: unknown) => /^#?[0-9a-f]{6}$/i.test(String(s).trim()); if (!ok(v.a) || !ok(v.b) || (String(v.m).trim() && !ok(v.m))) { ctl.message('Type inks as six-digit hex colours like #0A1F44.', 'info'); return; }
        ctl.applyImgFilter('Duotone', img => duotone(img, String(v.a).trim(), String(v.b).trim(), String(v.m).trim() || undefined, Number(v.c)));
      } });
    } },
    { id: 'image-mode-indexed', title: 'Mode: Indexed Color…', category: 'Image', enabled: () => Boolean(doc().active), run: () => {
      ui.askValues({ title: 'Indexed Color', note: 'Reduces the selected layer to a small palette chosen from its own colours. The picture stays an RGB document.', fields: [{ id: 'n', label: 'Colours', value: 32, min: 2, max: 256, step: 1 }, { id: 'd', label: 'Dither', value: 'no', options: [['no', 'None'], ['yes', 'Diffusion']] }], onOk: v => { ctl.applyImgFilter('Indexed color', img => indexed(img, Number(v.n), v.d === 'yes').img); } });
    } },
    { id: 'file-open-as-smart-object', title: 'Open as Smart Object…', category: 'File', run: () => { void (async () => {
      const files = await pickFiles(false); if (!files.length) return; const c = await fileToCanvas(files[0]), d = new EditorDoc(c.width, c.height, null);
      d.addImage(c, files[0].name.replace(/\.[^.]+$/, ''), 'image', false); d.commit('Open'); open(d);
      for (let i = 0; i < 40 && ctl.doc !== d; i++) await new Promise(r => setTimeout(r, 50));
      if (ctl.doc === d && ctl.convertToSmartObject()) ctl.message('Opened as a smart object.', 'ok'); else ctl.message('The picture opened, but it could not be turned into a smart object. Use Layer > Smart Objects > Convert to Smart Object.', 'info');
    })().catch(e => { ctl.message(`Could not open the picture: ${e instanceof Error ? e.message : e}`, 'error'); }); } },
    { id: 'file-automate-fit-image', title: 'Fit Image…', category: 'File', run: () => {
      ui.askValues({ title: 'Fit Image', note: 'Scales the whole picture down (or up) to fit inside the size you give, keeping its proportions.', fields: [{ id: 'w', label: 'Width px', value: doc().w, min: 1, max: 20000, step: 1 }, { id: 'h', label: 'Height px', value: doc().h, min: 1, max: 20000, step: 1 }, { id: 'up', label: 'Enlarge small pictures', value: 'no', options: [['no', 'No'], ['yes', 'Yes']] }], onOk: v => {
        const s = fitSize(doc().w, doc().h, Number(v.w), Number(v.h), v.up === 'yes'); if (s.w === doc().w && s.h === doc().h) { ctl.message('The picture already fits.', 'info'); return; } ctl.resizeImage(s.w, s.h);
      } });
    } },
    { id: 'file-generate-image-assets', title: 'Image Assets', category: 'File', enabled: () => planAssets(doc().layers.map(l => l.name)).length > 0, run: () => { void (async () => {
      const ls = doc().layers, plan = planAssets(ls.map(l => l.name));
      if (!plan.length) { ctl.message('No layer is named like a file. Rename a layer to something like logo.png, icon@2x.jpg or hero.webp, then try again.', 'info'); return; }
      const items = plan.map(a => {
        const src = doc().renderLayer(ls[a.layer], true), c = document.createElement('canvas');
        c.width = Math.max(1, Math.round(src.width * a.scale)); c.height = Math.max(1, Math.round(src.height * a.scale));
        const x = c.getContext('2d')!; x.imageSmoothingQuality = 'high'; x.drawImage(src, 0, 0, c.width, c.height);
        return { name: a.file, canvas: c, mime: MIME[a.ext] };
      });
      const r = await exportAssetsZip(items, `${doc().name || 'image'}-assets`);
      ctl.message(r.ok ? (r.path ? `Saved ${r.count} image asset${r.count === 1 ? '' : 's'} in a ZIP.` : 'Export cancelled.') : (r.error ?? 'Could not export the assets.'), r.ok ? 'ok' : 'error');
    })().catch(e => { ctl.message(`Could not export the assets: ${e instanceof Error ? e.message : e}`, 'error'); }); } },
    { id: 'file-export-layers-to-files', title: 'Layers to Files…', category: 'File', enabled: () => doc().layers.some(l => !['group', 'adjust'].includes(l.kind)), run: () => { void (async () => {
      const ls = doc().layers.filter(l => !['group', 'adjust'].includes(l.kind)), names = numberedNames(ls.map(l => l.name));
      const r = await exportCanvasesZip(ls.map((l, i) => ({ name: names[i], canvas: doc().renderLayer(l, true) })), `${doc().name || 'image'}-layers`);
      ctl.message(r.ok ? (r.path ? `Saved ${r.count} layer${r.count === 1 ? '' : 's'} as separate PNG files.` : 'Export cancelled.') : (r.error ?? 'Could not export the layers.'), r.ok ? 'ok' : 'error');
    })().catch(e => { ctl.message(`Could not export the layers: ${e instanceof Error ? e.message : e}`, 'error'); }); } },
    { id: 'file-scripts-image-processor', title: 'Image Processor…', category: 'File', run: () => runProcessor('Image Processor', 'Pick several pictures; each is resized to fit, optionally auto-toned or turned grayscale, and saved into one ZIP.') },
    { id: 'file-automate-batch', title: 'Batch…', category: 'File', run: () => runProcessor('Batch', 'Runs the same steps on every picture you pick: fit to size, Auto Tone, grayscale, save as. Recorded actions are not available, so these fixed steps are what Batch does here.') },
    { id: 'file-automate-contact-sheet', title: 'Contact Sheet…', category: 'File', run: () => {
      ui.askValues({ title: 'Contact Sheet', note: 'Pick several pictures; they are laid out in a grid in a new document, one layer each.', fields: [{ id: 'cols', label: 'Columns', value: 4, min: 1, max: 20, step: 1 }, { id: 'cw', label: 'Cell width px', value: 300, min: 20, max: 4000, step: 1 }, { id: 'ch', label: 'Cell height px', value: 300, min: 20, max: 4000, step: 1 }, { id: 'gap', label: 'Gap px', value: 16, min: 0, max: 400, step: 1 }, { id: 'bg', label: 'Background', value: '#FFFFFF' }], onOk: async v => {
        const files = await need(1, 'Contact Sheet'); if (!files) return; const pics = await loadAll(files); if (!pics.length) return;
        open(contactSheetDoc(pics, { cols: clampInt(Number(v.cols), 1, 20), cellW: clampInt(Number(v.cw), 20, 4000), cellH: clampInt(Number(v.ch), 20, 4000), gap: clampInt(Number(v.gap), 0, 400), margin: clampInt(Number(v.gap), 0, 400), bg: /^#[0-9a-f]{6}$/i.test(String(v.bg)) ? String(v.bg) : '#FFFFFF' }));
      } });
    } },
    { id: 'file-scripts-load-stack', title: 'Load Files into Stack…', category: 'File', run: () => { void (async () => { const files = await need(1, 'Load Files into Stack'); if (!files) return; const pics = await loadAll(files); if (pics.length) open(stackDoc(pics)); })(); } },
    { id: 'file-scripts-statistics', title: 'Statistics…', category: 'File', run: () => {
      ui.askValues({ title: 'Statistics', note: 'Pick several pictures of the same scene; they are stacked (scaled to the first picture) and the chosen statistic is calculated per pixel.', fields: [{ id: 'm', label: 'Statistic', value: 'median', options: STACK_MODES.map((m): [string, string] => [m.id, `${m.label} (${m.note})`]) }], onOk: async v => {
        const files = await need(2, 'Statistics'); if (!files) return; const pics = await loadAll(files); if (pics.length < 2) return; open(stackDoc(pics, v.m as StackMode));
      } });
    } },
  ];
}
