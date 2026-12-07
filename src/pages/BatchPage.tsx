import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useStudio } from '../state/StudioContext';
import { studio, imageUrl } from '../services/studio';
import { Button, Card, Chip, Field, ProgressBar, inputCls, cx } from '../components/ui';
import { ImageInput, type InputImage } from '../components/ImageInput';
import { useUpscalers } from '../state/useUpscalers';
import { GenDiagnostics } from '../components/GenDiagnostics';
import { ASPECTS, limitSize, loadImage, sizeFor, urlToDataUrl } from '../utils/images';
import { formatDuration } from '../utils/format';
import { FORMATS, bestGenSize, getFormat } from '../design/formats';
import { DESIGN_STYLES, TEXT_STYLES } from '../design/styles';
import { buildDesignPrompt } from '../design/prompt';
import { renderToCanvas } from '../design/render';
import { allFonts } from '../design/fonts';
import { applyKitToDoc, loadKit } from '../services/brandKit';
import { parseBatchText, rowId, slug, type BatchKind, type BatchRow } from '../batch/parse';
import { POSTER_LAYOUTS, buildPosterDoc, type PosterLayout } from '../batch/poster';
import { Lightbox } from '../components/Lightbox';
import { caption, cellWidth, DEFAULT_GRID_SIZE, filterRows, previewList, type GridFilter } from '../batch/grid';
import type { DesignMeta } from '../design/types';
import type { CatalogModel, GalleryItem, GenParams } from '../types/studio';

const KEY = 'studio.batch.v1';
const BASES = [768, 1024, 1280];
const EXAMPLE_IMAGES = 'A cozy cabin in a snowy pine forest at dusk\nA red fox sleeping in autumn leaves\nA futuristic city skyline at sunrise, ultra detailed';
const EXAMPLE_POSTERS = '5 Fruits to Avoid | After the age of 60 | A bowl of fresh fruit on a dark green background, neon glow\nSummer *SALE* | Up to 50% off | Sunny beach with palm trees and turquoise water, vibrant colours\nLearn Python | In 30 days | A laptop with glowing code on a dark desk, blue light';

interface Saved { kind: BatchKind; rows: BatchRow[]; runName: string }
const load = (): Saved => {
  try {
    const s = JSON.parse(localStorage.getItem(KEY) || 'null') as Saved | null;
    if (s && Array.isArray(s.rows)) return { ...s, rows: s.rows.map(r => (r.status === 'running' ? { ...r, status: 'pending' as const } : r)) };
  } catch { /* none saved */ }
  return { kind: 'images', rows: [], runName: '' };
};
const stamp = () => { const d = new Date(); const p = (n: number) => String(n).padStart(2, '0'); return `batch-${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}`; };

export const BatchPage: React.FC = () => {
  const { models, settings, engine, gen, setPage, patchSettings, toast, refreshEngine, refreshModels, sendToDesign } = useStudio();
  useEffect(() => { void refreshEngine(); void refreshModels(); }, [refreshEngine, refreshModels]);

  const saved = useMemo(load, []);
  const [kind, setKind] = useState<BatchKind>(saved.kind);
  const [rows, setRows] = useState<BatchRow[]>(saved.rows);
  const [runName, setRunName] = useState(saved.runName);
  const [paste, setPaste] = useState('');
  const [gridSize, setGridSize] = useState<number>(() => { try { const raw = localStorage.getItem('studio.batch.grid'), n = raw === null || raw === '' ? NaN : Number(raw); return Number.isInteger(n) && n >= 0 && n <= 4 ? n : DEFAULT_GRID_SIZE; } catch { return DEFAULT_GRID_SIZE; } });
  const [gridFilter, setGridFilter] = useState<GridFilter>('all');
  const [gallery, setGallery] = useState<GalleryItem[]>([]);
  const [viewerAt, setViewerAt] = useState<number | null>(null);
  const [fileInfo, setFileInfo] = useState('');
  const [running, setRunning] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [runDone, setRunDone] = useState(0);
  const [summary, setSummary] = useState<{ dir: string; done: number; failed: number } | null>(null);
  const stop = useRef(false);
  const rowsRef = useRef(rows);
  rowsRef.current = rows;

  const installed = useMemo(() => models.filter(m => m.state === 'installed'), [models]);
  const [modelId, setModelId] = useState('');
  const model: CatalogModel | undefined = models.find(m => m.id === modelId);
  const canEdit = Boolean(model && model.tasks.includes('edit'));
  useEffect(() => {
    if (model && model.state === 'installed') return;
    const pick = installed.find(m => m.id === settings?.lastModelId) || installed[0];
    if (pick) setModelId(pick.id);
  }, [installed, model, settings?.lastModelId]);

  // image settings
  const [aspect, setAspect] = useState('1:1');
  const [base, setBase] = useState(1024);
  const [count, setCount] = useState(1);
  const [prefix, setPrefix] = useState('');
  const [suffix, setSuffix] = useState('');
  // poster settings
  const [formatId, setFormatId] = useState('yt-thumb');
  const [styleId, setStyleId] = useState('youtube');
  const [layout, setLayout] = useState<PosterLayout>('top-bottom');
  const [titleStyle, setTitleStyle] = useState('yt-bold');
  const [subStyle, setSubStyle] = useState('clean');
  const [accent, setAccent] = useState('#22FF66');
  const [useBrand, setUseBrand] = useState(false);
  const upApi = useUpscalers();
  const [upOn, setUpOn] = useState(false);
  const [upModel, setUpModel] = useState('');
  const [upScale, setUpScale] = useState(2);
  const upInstalled = upApi.models.filter(m => m.state === 'installed');
  const upModelId = upInstalled.find(m => m.id === upModel)?.id || upInstalled[0]?.id || '';
  const brandKit = useMemo(() => loadKit(), [useBrand]);   // re-read when the box is ticked, so changes made in Thumbnail Creator are picked up
  const [chars, setChars] = useState<InputImage[]>([]);

  useEffect(() => { try { localStorage.setItem(KEY, JSON.stringify({ kind, rows, runName } satisfies Saved)); } catch { /* storage full or unavailable */ } }, [kind, rows, runName]);

  const fmt = getFormat(formatId);
  const imgSize = useMemo(() => sizeFor(ASPECTS.find(a => a.id === aspect) || ASPECTS[0], base), [aspect, base]);
  const posterSize = useMemo(() => bestGenSize(fmt.ratio[0], fmt.ratio[1], base), [fmt, base]);
  const size = kind === 'posters' ? posterSize : imgSize;

  /* ----- list editing ----- */
  const patchRow = useCallback((id: string, p: Partial<BatchRow>) => setRows(r => r.map(x => (x.id === id ? { ...x, ...p } : x))), []);
  const addRows = (newRows: BatchRow[]) => { setRows(r => [...r, ...newRows]); setSummary(null); };

  const importFile = async () => {
    if (!studio) return;
    const r = await studio.batch.import();
    if (!r.ok) { toast(r.error || 'Could not read that file.', 'error'); return; }
    if (r.canceled || r.text === undefined) return;
    const parsed = parseBatchText(r.text, kind);
    if (!parsed.length) { toast('No prompts found in that file.', 'error'); return; }
    addRows(parsed);
    setFileInfo(`${r.name}: ${parsed.length} prompts found${r.ext === 'pdf' ? ' — check the list, PDF text can split or merge lines' : ''}`);
  };
  const addPasted = () => {
    const parsed = parseBatchText(paste, kind);
    if (!parsed.length) { toast('Nothing to add. Type or paste one prompt per line.', 'info'); return; }
    addRows(parsed); setPaste(''); setFileInfo(`${parsed.length} prompts added`);
  };

  /* ----- readiness ----- */
  const engineReady = Boolean(engine?.hasEngine);
  const itemKey = rows.map(r => (r.status === 'done' && r.itemId ? r.itemId : '')).join(',');
  useEffect(() => { if (!studio || !itemKey.replace(/,/g, '')) { setGallery([]); return; } let off = false; void studio.gallery.list({ limit: 5000 }).then(l => { if (!off) setGallery(l.items); }).catch(() => { if (!off) setGallery([]); }); return () => { off = true; }; }, [itemKey, running]);
  const preview = useMemo(() => previewList(rows, gallery), [rows, gallery]);
  const setGrid = (n: number) => { setGridSize(n); try { localStorage.setItem('studio.batch.grid', String(n)); } catch { /* storage blocked */ } };
  const pending = rows.filter(r => r.status === 'pending' || r.status === 'error').length;
  const doneCount = rows.filter(r => r.status === 'done').length;
  const blocker = !studio ? 'Open the desktop app to generate.' : !installed.length ? 'Download a model first.' : !model ? 'Choose a model.' : !engineReady ? 'Install the image engine in Models ▸ Environment.' : !rows.length ? 'Add some prompts.' : upOn && !upModelId ? 'Upscaling is switched on but no upscaler is installed. Download one in Models, or switch it off.' : upOn && !upApi.engineReady ? 'Upscaling needs the image engine (Models ▸ Environment).' : !pending ? 'Everything is done.' : '';

  useEffect(() => {
    if (!running) return;
    const t0 = Date.now();
    const t = setInterval(() => setElapsed(Math.round((Date.now() - t0) / 1000)), 1000);
    return () => clearInterval(t);
  }, [running]);

  /* ----- the queue ----- */
  const run = async () => {
    if (!studio || !model || blocker || running) return;
    stop.current = false; setRunning(true); setSummary(null); setElapsed(0); setRunDone(0);
    const name = runName || stamp();
    setRunName(name);
    let refs: string[] | undefined;
    const useChar = kind === 'posters' && canEdit && chars.length > 0;
    try { if (useChar) refs = await Promise.all(chars.map(c => limitSize(c.dataUrl, 1536))); } catch { toast('Could not read the character photo.', 'error'); setRunning(false); return; }

    const tpl = { formatId, layout, titleStyle, subtitleStyle: subStyle, accent };
    const styleText = DESIGN_STYLES.find(s => s.id === styleId)?.prompt || '';
    const kitRun = useBrand ? loadKit() : null;
    let failedInARow = 0, failed = 0, finished = 0, dir = '';

    for (let i = 0; i < rowsRef.current.length; i++) {
      if (stop.current) break;
      const row = rowsRef.current[i];
      if (row.status === 'done' || row.status === 'skipped') continue;
      patchRow(row.id, { status: 'running', error: undefined });
      try {
        const description = [prefix.trim(), row.prompt.trim(), suffix.trim()].filter(Boolean).join(', ');
        const params: GenParams = { mode: 'txt2img', prompt: description, negative: '', width: size.width, height: size.height, steps: model.defaults.steps, cfg: model.defaults.cfg, sampler: model.defaults.sampler, seed: -1, count: kind === 'posters' ? 1 : count };
        let doc = null as ReturnType<typeof buildPosterDoc> | null;
        if (kind === 'posters') {
          doc = buildPosterDoc(tpl, row.title || '', row.subtitle || '');
          if (kitRun) doc = applyKitToDoc(doc, kitRun, id => allFonts().some(f => f.id === id));
          const built = buildDesignPrompt({ brief: description, styleText, format: fmt, layers: doc.layers, textMode: 'overlay', hasCharacter: Boolean(refs), extraRefs: Math.max(0, chars.length - 1) });
          params.prompt = built.prompt; params.negative = built.negative;
          if (refs) { params.mode = 'edit'; params.refImages = refs; }
        }
        const res = await studio.generate.start({ modelId: model.id, params });
        if (res.cancelled) { patchRow(row.id, { status: 'pending' }); break; }
        if (!res.ok || !res.items?.length) throw new Error(res.error || 'No image was returned.');

        let finalItems: GalleryItem[] = res.items;
        if (kind === 'posters' && doc) {
          const raw = res.items[0];
          const image = await loadImage(await urlToDataUrl(imageUrl(raw.id)));
          const canvas = await renderToCanvas(image, doc);
          const design: DesignMeta = { version: 1, backgroundId: raw.id, textMode: 'overlay', doc };
          const saved = await studio.design.save({ dataUrl: canvas.toDataURL('image/png'), meta: { prompt: params.prompt, negative: params.negative, modelId: raw.modelId, modelName: raw.modelName, mode: raw.mode, seed: raw.seed, steps: raw.steps, cfg: raw.cfg, sampler: raw.sampler, refCount: chars.length, design } });
          if (!saved.ok || !saved.item) throw new Error(saved.error || 'Could not save the finished design.');
          finalItems = [saved.item];
        }
        if (upOn && upModelId) {   // optional: enlarge every finished picture before it is exported
          patchRow(row.id, { status: 'running', error: undefined });
          for (let k = 0; k < finalItems.length; k++) {
            const up = await studio.upscale.run({ modelId: upModelId, scale: upScale, itemId: finalItems[k].id });
            if (up.cancelled) { patchRow(row.id, { status: 'pending' }); stop.current = true; break; }
            if (!up.ok || !up.item) throw new Error(`Upscaling failed: ${up.error || 'no image returned'}`);
            finalItems[k] = up.item;
          }
          if (stop.current) break;
        }
        let firstPath = '';
        for (let k = 0; k < finalItems.length; k++) {
          const label = slug(kind === 'posters' ? row.title || row.prompt : row.prompt) + (finalItems.length > 1 ? `-${String.fromCharCode(97 + k)}` : '');
          const ex = await studio.batch.exportItem({ runName: name, index: i + 1, label, itemId: finalItems[k].id });
          if (ex.ok && ex.path) { if (!firstPath) firstPath = ex.path; dir = ex.dir || dir; }
        }
        patchRow(row.id, { status: 'done', itemId: finalItems[0].id, file: firstPath });
        finished++; failedInARow = 0; setRunDone(finished);
      } catch (e) {
        const message = e instanceof Error ? e.message : 'Failed.';
        patchRow(row.id, { status: 'error', error: message });
        failed++; failedInARow++;
        if (failedInARow >= 3) { toast('Stopped after 3 failures in a row. Check the error on the rows, the engine and the model.', 'error'); break; }
      }
    }
    setRunning(false);
    setSummary({ dir, done: finished, failed });
    if (stop.current) toast('Batch paused. Press Resume to continue.', 'info');
  };

  const pause = () => { stop.current = true; void studio?.generate.cancel(); void studio?.upscale.cancel(); };
  const clearAll = () => { if (window.confirm('Remove all prompts from the list? (Images already made stay in your gallery.)')) { setRows([]); setSummary(null); setRunName(''); setFileInfo(''); } };
  const resetStatuses = () => setRows(r => r.map(x => ({ ...x, status: 'pending' as const, error: undefined, itemId: undefined, file: undefined })));

  const etaMin = running && runDone > 0 && pending > 0 ? Math.max(1, Math.round(((elapsed / runDone) * pending) / 60)) : 0;
  const empty = installed.length === 0;
  const pct = rows.length ? Math.round((doneCount / rows.length) * 100) : 0;
  const sampling = gen.stage === 'sampling' && gen.total ? Math.round(((gen.step || 0) / gen.total) * 100) : 0;
  const lock = running ? 'opacity-50 pointer-events-none' : '';

  return (
    <div className="h-full flex min-h-0">
      {/* ------------------------------- controls ------------------------------- */}
      <div className="w-[410px] shrink-0 border-r border-line/70 flex flex-col min-h-0">
        <div className="flex-1 min-h-0 overflow-auto p-5 space-y-4">
          <div className="grid grid-cols-2 gap-1 p-1 rounded-[14px] bg-inset border border-line/70">
            {([['images', 'Plain images'], ['posters', 'Posters & thumbnails']] as const).map(([id, label]) => (
              <button key={id} disabled={running} onClick={() => setKind(id)} className={cx('py-2 rounded-[10px] text-xs font-semibold transition-colors', kind === id ? 'bg-accent text-[#080F1C]' : 'text-dim hover:text-ink')}>{label}</button>
            ))}
          </div>

          <div className={cx('space-y-3', lock)}>
            <Field label="1 · Add prompts" hint={kind === 'images' ? 'One prompt per line (numbers and bullets are removed). A prompt that spans several lines: separate prompts with a blank line. CSV with a "prompt" column also works.' : 'One poster per line: Title | Subtitle | Picture description.  Two parts = Title | Picture description.  CSV columns: prompt, title, subtitle.'}>
              <div className="flex gap-2">
                <Button size="sm" onClick={() => void importFile()} disabled={!studio}>Import file…</Button>
                <span className="text-[11px] text-faint self-center">.txt .csv .docx .pdf</span>
              </div>
              <textarea value={paste} onChange={e => setPaste(e.target.value)} rows={5} dir="auto" placeholder={kind === 'images' ? EXAMPLE_IMAGES : EXAMPLE_POSTERS} className={cx(inputCls, 'resize-y text-xs leading-relaxed mt-2')} />
              <div className="flex gap-2 pt-1">
                <Button size="sm" variant="primary" onClick={addPasted} disabled={!paste.trim()}>Add to list</Button>
                <Button size="sm" onClick={() => setPaste(kind === 'images' ? EXAMPLE_IMAGES : EXAMPLE_POSTERS)}>Example</Button>
              </div>
              {fileInfo && <div className="text-[11px] text-[#32D583] pt-1">{fileInfo}</div>}
            </Field>

            <Field label="Model" right={<button className="text-[11px] text-accent hover:underline" onClick={() => setPage('models')}>Get more…</button>}>
              {empty ? <button onClick={() => setPage('models')} className="w-full rounded-[12px] border border-dashed border-accent/40 bg-accent/5 text-accent text-xs py-3">No models yet — download one →</button> : (
                <select value={modelId} onChange={e => { setModelId(e.target.value); void patchSettings({ lastModelId: e.target.value }); }} className={inputCls}>{installed.map(m => <option key={m.id} value={m.id}>{m.name}</option>)}</select>
              )}
            </Field>

            {kind === 'images' ? (
              <>
                <Field label="Size" right={<span className="text-[11px] font-mono text-dim">{imgSize.width}×{imgSize.height}</span>}>
                  <div className="grid grid-cols-4 gap-1">
                    {ASPECTS.map(a => <button key={a.id} onClick={() => setAspect(a.id)} className={cx('py-1.5 rounded-[8px] text-[11px] font-semibold border', aspect === a.id ? 'bg-accent/10 border-accent/40 text-accent' : 'bg-raised border-line text-dim')}>{a.id}</button>)}
                  </div>
                  <div className="flex gap-1 pt-1">{BASES.map(b => <button key={b} onClick={() => setBase(b)} className={cx('flex-1 py-1 rounded-[8px] text-[11px] border', base === b ? 'bg-raised border-accent/40 text-accent' : 'bg-inset border-line/70 text-faint')}>{b}</button>)}</div>
                </Field>
                <Field label="Images per prompt">
                  <div className="grid grid-cols-4 gap-1">{[1, 2, 3, 4].map(n => <button key={n} onClick={() => setCount(n)} className={cx('py-1.5 rounded-[8px] text-xs font-semibold border', count === n ? 'bg-accent/10 border-accent/40 text-accent' : 'bg-raised border-line text-dim')}>{n}</button>)}</div>
                </Field>
              </>
            ) : (
              <>
                <Field label="Format" right={<span className="text-[11px] font-mono text-dim">AI {posterSize.width}×{posterSize.height}</span>}>
                  <select value={formatId} onChange={e => setFormatId(e.target.value)} className={inputCls}>
                    {(['YouTube', 'Poster', 'Social', 'Banner'] as const).map(g => <optgroup key={g} label={g}>{FORMATS.filter(f => f.group === g).map(f => <option key={f.id} value={f.id}>{f.label} — {f.final[0]}×{f.final[1]}</option>)}</optgroup>)}
                  </select>
                  <div className="flex gap-1 pt-1">{BASES.map(b => <button key={b} onClick={() => setBase(b)} className={cx('flex-1 py-1 rounded-[8px] text-[11px] border', base === b ? 'bg-raised border-accent/40 text-accent' : 'bg-inset border-line/70 text-faint')}>{b === 768 ? 'Draft' : b === 1024 ? 'Standard' : 'High'}</button>)}</div>
                </Field>
                <Field label="Look">
                  <select value={styleId} onChange={e => setStyleId(e.target.value)} className={inputCls}>{DESIGN_STYLES.map(s => <option key={s.id} value={s.id}>{s.label}</option>)}</select>
                </Field>
                <Field label="Text layout">
                  <select value={layout} onChange={e => setLayout(e.target.value as PosterLayout)} className={inputCls}>{POSTER_LAYOUTS.map(l => <option key={l.id} value={l.id}>{l.label}</option>)}</select>
                </Field>
                <div className="grid grid-cols-2 gap-2">
                  <Field label="Title look"><select value={titleStyle} onChange={e => setTitleStyle(e.target.value)} className={inputCls}>{TEXT_STYLES.map(s => <option key={s.id} value={s.id}>{s.label}</option>)}</select></Field>
                  <Field label="Subtitle look"><select value={subStyle} onChange={e => setSubStyle(e.target.value)} className={inputCls}>{TEXT_STYLES.map(s => <option key={s.id} value={s.id}>{s.label}</option>)}</select></Field>
                </div>
                <label className="flex items-start gap-2 text-[11px] text-dim" data-testid="batch-brand"><input type="checkbox" checked={useBrand} disabled={running} onChange={e => setUseBrand(e.target.checked)} className="mt-0.5" />
                  <span>Apply my brand kit to every poster<br /><span className="text-faint">{useBrand ? (brandKit.colors.length || brandKit.logo || brandKit.headingFont !== 'keep' || brandKit.bodyFont !== 'keep' ? `Uses: ${[brandKit.headingFont !== 'keep' || brandKit.bodyFont !== 'keep' ? 'fonts' : '', brandKit.colors[0] ? 'title colour' : '', brandKit.colors[1] ? 'subtitle colour' : '', brandKit.logo ? 'logo' : ''].filter(Boolean).join(', ')}.` : 'Your kit is empty. Set it up in Thumbnail Creator > 2 · Text > Brand kit.') : 'Fonts, first two colours (title, subtitle) and logo, set in Thumbnail Creator.'}</span></span></label>
                <label className="flex items-center gap-2 text-[11px] text-dim"><input type="color" value={accent} onChange={e => setAccent(e.target.value)} className="w-8 h-7 rounded-[6px] bg-transparent border border-line p-0" />Colour of *highlighted* words</label>
                <Field label="Same person in every image (optional)" hint={canEdit ? 'Their face, hair and clothes are kept in every poster.' : 'The selected model cannot use reference photos. Choose a FLUX.2 [klein] model.'}>
                  <div className={cx(!canEdit && 'opacity-40 pointer-events-none')} {...(!canEdit ? { inert: true, 'aria-disabled': true } : {})}><ImageInput images={chars} max={2} onChange={setChars} label="Drop a photo" /></div>
                </Field>
              </>
            )}
            <div className="rounded-[12px] bg-inset border border-line/70 p-3 space-y-2" data-testid="batch-upscale-box">
              <label className="flex items-start gap-2 text-[11px] text-dim"><input type="checkbox" data-testid="batch-upscale" checked={upOn} disabled={running} onChange={e => setUpOn(e.target.checked)} className="mt-0.5" />
                <span>Upscale every result<br /><span className="text-faint">Each finished picture is enlarged with a local upscaler before it is exported. Slower: adds a full upscale per row. The upscaled copy is saved in the gallery next to the original.</span></span></label>
              {upOn && (
                <div className="grid grid-cols-2 gap-2">
                  <select aria-label="Upscaler model" data-testid="batch-upscale-model" value={upModelId} disabled={running || !upInstalled.length} onChange={e => setUpModel(e.target.value)} className={inputCls}>
                    {upInstalled.length ? upInstalled.map(m => <option key={m.id} value={m.id}>{m.name}</option>) : <option value="">No upscaler installed</option>}
                  </select>
                  <select aria-label="Upscale factor" data-testid="batch-upscale-scale" value={upScale} disabled={running} onChange={e => setUpScale(Number(e.target.value))} className={inputCls}>{upApi.scales.map(x => <option key={x} value={x}>{x}×</option>)}</select>
                </div>
              )}
            </div>

            <Field label="Add to every prompt (optional)">
              <input value={prefix} onChange={e => setPrefix(e.target.value)} placeholder="Start: e.g. cinematic photo of" className={inputCls} />
              <input value={suffix} onChange={e => setSuffix(e.target.value)} placeholder="End: e.g. dark background, neon glow, 8k" className={cx(inputCls, 'mt-1.5')} />
            </Field>
          </div>
        </div>

        <div className="shrink-0 p-5 pt-3 border-t border-line/70 bg-base space-y-2">
          {running ? (
            <Button variant="danger" size="lg" className="w-full" onClick={pause}>Pause after this image</Button>
          ) : (
            <Button variant="primary" size="lg" className="w-full" disabled={Boolean(blocker)} onClick={() => void run()} title={blocker}>
              {doneCount > 0 && pending > 0 ? `Resume (${pending} left)` : `Start batch (${pending} ${kind === 'posters' ? 'designs' : 'prompts'})`}
            </Button>
          )}
          {blocker && !running && <div className="text-[11px] text-faint text-center">{blocker}</div>}
        </div>
      </div>

      {/* --------------------------------- list --------------------------------- */}
      <div className="flex-1 min-w-0 flex flex-col p-5 gap-3 overflow-auto">
        {!engineReady && studio && (
          <Card className="p-4 flex items-center gap-4 border-[#FFB547]/30 bg-[#FFB547]/[0.06]">
            <div className="flex-1 text-xs text-ink"><b>The image engine is not installed.</b></div>
            <Button variant="warn" size="sm" onClick={() => setPage('settings')}>Install engine</Button>
          </Card>
        )}

        {(running || rows.length > 0) && (
          <Card className="p-4 space-y-2.5">
            <div className="flex items-center justify-between gap-3 flex-wrap">
              <div className="text-sm font-semibold text-ink">{doneCount} / {rows.length} done{rows.some(r => r.status === 'error') ? ` · ${rows.filter(r => r.status === 'error').length} failed` : ''}</div>
              <div className="text-xs text-dim">{running ? `${formatDuration(elapsed)}${etaMin ? ` · about ${etaMin} min left` : ''}` : ''}</div>
            </div>
            <ProgressBar percent={running && gen.stage === 'sampling' ? Math.min(99, pct + sampling / Math.max(1, rows.length)) : pct} busy={running && gen.stage !== 'sampling'} />
            {running && <div className="text-[11px] text-faint">{gen.stage === 'sampling' && gen.total ? `Drawing step ${gen.step || 0} / ${gen.total}` : gen.stage === 'loading-model' ? 'Loading the model (first image only)…' : 'Working…'}</div>}
            {running && <GenDiagnostics elapsed={elapsed} />}
            {summary && !running && (
              <div className="text-xs text-[#9FEAC4]">Finished: {summary.done} made{summary.failed ? `, ${summary.failed} failed` : ''}.{summary.dir && <> <button className="text-accent hover:underline" onClick={() => void studio?.app.reveal(summary.dir)}>Open the batch folder</button></>}</div>
            )}
          </Card>
        )}

        {rows.length === 0 ? (
          <div className="flex-1 flex flex-col items-center justify-center text-center gap-3 text-faint min-h-[260px]">
            <div className="text-4xl">☰</div>
            <div className="text-sm text-dim">Import a file or paste your prompts, then press Start.</div>
            <div className="text-[11px] max-w-md">Every image is saved in your gallery and also copied into a numbered folder (001_…, 002_…) inside <i>Local AI Image Studio / Batches</i>.</div>
          </div>
        ) : (
          <div data-testid="batch-results" className="space-y-3">
            <div className="flex items-center justify-between gap-3 flex-wrap">
              <div className="text-[11px] font-semibold uppercase tracking-wide text-faint">Prompts ({rows.length})</div>
              <div className="flex items-center gap-3 flex-wrap text-[11px] text-dim">
                <div role="group" aria-label="Show" className="flex gap-1">
                  {([['all', 'All'], ['done', 'Made'], ['failed', 'Failed']] as [GridFilter, string][]).map(([k, l]) => <button key={k} data-testid={`batch-filter-${k}`} aria-pressed={gridFilter === k} onClick={() => setGridFilter(k)} className={cx('rounded-md px-2 py-0.5 border', gridFilter === k ? 'border-accent text-ink bg-raised' : 'border-line-soft hover:text-ink')}>{l}</button>)}
                </div>
                <label className="flex items-center gap-1.5">Size <input type="range" min={0} max={4} step={1} value={gridSize} onChange={e => setGrid(Number(e.target.value))} aria-label="Thumbnail size" data-testid="batch-grid-size" className="w-24" /></label>
                <button className="text-accent hover:underline disabled:opacity-40" disabled={running} onClick={() => setRows(r => [...r, { id: rowId(), prompt: '', status: 'pending' }])}>+ Add</button>
                <button className="text-dim hover:underline disabled:opacity-40" disabled={running} onClick={resetStatuses}>Run everything again</button>
                <button className="text-[#FF5C70] hover:underline disabled:opacity-40" disabled={running} onClick={clearAll}>Clear list</button>
              </div>
            </div>
            {filterRows(rows, gridFilter).length === 0 ? <div className="text-xs text-faint">{gridFilter === 'failed' ? 'No image has failed.' : 'No images have been made yet.'}</div> : (
              <ul data-testid="batch-grid" className="grid gap-3 list-none p-0 m-0 items-start" style={{ gridTemplateColumns: `repeat(auto-fill, minmax(${cellWidth(gridSize)}px, 1fr))` }}>
                {filterRows(rows, gridFilter).map(r => {
                  const n = rows.indexOf(r) + 1, at = preview.indexOfRow.get(r.id), cap = caption(r);
                  const edit = (p: Partial<BatchRow>) => patchRow(r.id, { ...p, status: r.status === 'done' ? 'pending' : r.status });
                  return (
                    <li key={r.id} data-testid="batch-cell" data-status={r.status} className={cx('rounded-[12px] border overflow-hidden bg-inset', r.status === 'error' ? 'border-[#FF5C70]/50' : r.status === 'running' ? 'border-accent/60' : 'border-line/70')}>
                      <div className="relative">
                        {at !== undefined && r.itemId ? (
                          <button onClick={() => setViewerAt(at)} aria-label={`Preview image ${n}: ${cap}`} title="Click to preview" className="block w-full aspect-square bg-black focus:outline-none focus-visible:ring-2 focus-visible:ring-accent">
                            <img src={imageUrl(r.itemId, 'thumb')} alt="" loading="lazy" className="w-full h-full object-contain" />
                          </button>
                        ) : (
                          <div className="w-full aspect-square flex items-center justify-center text-center p-2 text-[11px] bg-[#14233A]">
                            {r.status === 'error' ? <span className="text-[#FF8A98]">{r.error || 'Failed'}</span> : r.status === 'running' ? <span className="text-accent">making…</span> : r.status === 'done' ? <span className="text-faint">Picture was deleted from the gallery</span> : <span className="text-faint">{r.status}</span>}
                          </div>
                        )}
                        <span className="absolute top-1 left-1 text-[10px] font-mono bg-black/70 text-ink rounded px-1 pointer-events-none">{n}</span>
                        <span className="absolute bottom-1 left-1 pointer-events-none"><Chip tone={r.status === 'done' ? 'good' : r.status === 'error' ? 'bad' : r.status === 'running' ? 'accent' : 'neutral'}>{r.status === 'running' ? 'making…' : r.status}</Chip></span>
                        <button disabled={running} onClick={() => setRows(x => x.filter(y => y.id !== r.id))} className="absolute top-1 right-1 w-6 h-6 rounded-full bg-black/70 text-ink hover:text-[#FF5C70] text-xs disabled:opacity-40" aria-label={`Remove prompt ${n}`}>✕</button>
                      </div>
                      <div className="p-2 space-y-1">
                        {kind === 'posters' && (
                          <div className="grid grid-cols-2 gap-1">
                            <input dir="auto" disabled={running} value={r.title || ''} onChange={e => edit({ title: e.target.value })} placeholder="Title" aria-label={`Title ${n}`} className={cx(inputCls, '!py-1 text-xs')} />
                            <input dir="auto" disabled={running} value={r.subtitle || ''} onChange={e => edit({ subtitle: e.target.value })} placeholder="Subtitle" aria-label={`Subtitle ${n}`} className={cx(inputCls, '!py-1 text-xs')} />
                          </div>
                        )}
                        <textarea dir="auto" rows={2} disabled={running} value={r.prompt} onChange={e => edit({ prompt: e.target.value })} placeholder={kind === 'posters' ? 'Picture description' : 'Prompt'} aria-label={`Prompt ${n}`} className={cx(inputCls, '!py-1 text-xs resize-none')} />
                        {r.error && <div className="text-[11px] text-[#FF5C70]">{r.error}</div>}
                        {r.itemId && <button onClick={() => { void studio?.gallery.list({ limit: 5000 }).then(l => { const it = l.items.find(x => x.id === r.itemId); if (it) sendToDesign({ item: it }); }); }} className="text-[10px] text-accent hover:underline">{kind === 'posters' ? 'Edit in Design' : 'Add text'}</button>}
                      </div>
                    </li>);
                })}
              </ul>)}
            {preview.missing > 0 && <div className="text-[11px] text-[#FFB547]">{preview.missing} picture(s) were deleted from the gallery, so they cannot be previewed.</div>}
          </div>
        )}
      </div>
      {viewerAt !== null && preview.list.length > 0 && <Lightbox items={preview.list} index={Math.min(viewerAt, preview.list.length - 1)} onIndex={setViewerAt} onClose={() => setViewerAt(null)} />}
    </div>
  );
};
