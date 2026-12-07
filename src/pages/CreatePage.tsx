import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useIsActive } from '../state/PageActive';
import { useStudio } from '../state/StudioContext';
import { studio, imageUrl } from '../services/studio';
import { Button, Card, Chip, Field, ProgressBar, Slider, inputCls, cx, Modal } from '../components/ui';
import { ImageInput, type InputImage } from '../components/ImageInput';
import { RefHelper } from '../components/RefHelper';
import { PromptHelpers } from '../components/PromptHelpers';
import { STYLE_MAX } from '../services/styleRef';
import { edgesToLineDrawing, refPrompt } from '../services/structureRef';
import { maxRefsFor, refSide } from '../editor/refEdit';
import { RegionFill } from '../components/RegionFill';
import { Lightbox } from '../components/Lightbox';
import { GenDiagnostics } from '../components/GenDiagnostics';
import { ASPECTS, fitToSize, imageSize, limitSize, loadImage, matchAspect, sizeFor, urlToDataUrl, type FitMode } from '../utils/images';
import { formatDuration } from '../utils/format';
import { QualityControls } from '../components/QualityControls';
import { WildcardEditor } from '../components/WildcardEditor';
import { expand, hasWildcards, loadLists, rngFrom, type WildcardLists } from '../services/wildcards';
import { PromptHistory } from '../components/PromptHistory';
import { QueuePanel } from '../components/QueuePanel';
import { settingsFromPngAsync } from '../services/pngInfo';
import { addPrompt, loadHistory, type PromptEntry } from '../services/promptHistory';
import { idbKV, loadQueueFrom, saveQueueTo, makeThumb } from '../services/queueStore';
import { jobPictures, afterRun, emptyQueue, enqueue, moveJob, removeJob, restoreQueue, resume, serializeQueue, QUEUE_KEY, type QueueState } from '../services/genQueue';
import { LoraPicker } from '../components/LoraPicker';
import { promptScripts } from '../design/textRouting';
import { DEFAULT_QUALITY, qualityParams, type Quality } from '../services/quality';
import type { CatalogModel, GalleryItem, GenParams, Mode } from '../types/studio';

const SAMPLERS = ['euler', 'euler_a', 'heun', 'dpm2', 'dpm++2s_a', 'dpm++2m', 'dpm++2mv2', 'ipndm', 'lcm', 'res_multistep', 'er_sde'];
const BASES = [512, 768, 1024, 1280, 1536];
const EXAMPLES = [
  'A cozy cabin in a snowy pine forest at dusk, warm light in the windows, cinematic photo',
  'Studio portrait of an elderly fisherman with deep wrinkles, soft window light, 85mm, shallow depth of field',
  'A neon-lit rainy street in Tokyo at night, reflections on wet asphalt, ultra detailed',
  'Isometric illustration of a tiny floating island with a waterfall and a windmill, pastel colours',
  'A poster that says "OPEN LATE" in bold retro lettering, red and cream, 1970s style',
  'Macro photo of a dewdrop on a spider web at sunrise, bokeh background',
];

const STAGE_TEXT: Record<string, string> = {
  'loading-model': 'Loading the model into memory (only the first image after switching models)…',
  queued: 'Starting…',
  loading: 'Reading your prompt…',
  sampling: 'Drawing the image',
  decoding: 'Finishing up…',
};

const initialPrompt = (): string => { try { return localStorage.getItem('studio.prompt') || ''; } catch { return ''; } };

/** Pick an existing gallery image as the input. */
const GalleryPicker: React.FC<{ open: boolean; onClose: () => void; onPick: (item: GalleryItem) => void }> = ({ open, onClose, onPick }) => {
  const [items, setItems] = useState<GalleryItem[]>([]);
  useEffect(() => { if (open && studio) void studio.gallery.list({ limit: 60 }).then(r => setItems(r.items)); }, [open]);
  return (
    <Modal open={open} onClose={onClose} title="Choose an image from your gallery" wide>
      {items.length === 0 ? <div className="text-sm text-dim">Your gallery is empty. Generate an image first.</div> : (
        <div className="grid grid-cols-4 gap-2">
          {items.map(i => (
            <button key={i.id} onClick={() => { onPick(i); onClose(); }} className="rounded-[12px] overflow-hidden bg-black aspect-square hover:ring-2 ring-accent">
              <img src={imageUrl(i.id, 'thumb')} alt={i.prompt} className="w-full h-full object-cover" />
            </button>
          ))}
        </div>
      )}
    </Modal>
  );
};

export const CreatePage: React.FC = () => {
  const active = useIsActive();
  const { createTab: tab, setCreateTab: setTab, models, settings, engine, gen, lastResults, generate, cancelGeneration, preset, consumePreset, setPage, galleryVersion, patchSettings, toast, clearResults, refreshEngine, refreshModels } = useStudio();

  // always show the true state of the engine and models when this page opens
  useEffect(() => { void refreshEngine(); void refreshModels(); }, [refreshEngine, refreshModels]);

  const installed = useMemo(() => models.filter(m => m.state === 'installed'), [models]);
  const [modelId, setModelId] = useState('');
  const model: CatalogModel | undefined = models.find(m => m.id === modelId);

  const [styleImgs, setStyleImgs] = useState<InputImage[]>([]);
  const [structImgs, setStructImgs] = useState<InputImage[]>([]);   // one picture whose line layout the result should follow
  const [kind, setKind] = useState<'restyle' | 'edit' | 'area' | 'expand'>('restyle');
  const [prompt, setPrompt] = useState(initialPrompt);
  const [negative, setNegative] = useState('');
  const [aspect, setAspect] = useState('1:1');
  const [base, setBase] = useState(1024);
  const [width, setWidth] = useState(1024);
  const [height, setHeight] = useState(1024);
  const [steps, setSteps] = useState(20);
  const [cfg, setCfg] = useState(5);
  const [sampler, setSampler] = useState('euler');
  const [quality, setQuality] = useState<Quality>(DEFAULT_QUALITY);
  const [history, setHistory] = useState<PromptEntry[]>(() => loadHistory());
  const [wild, setWild] = useState<WildcardLists>(() => loadLists());
  const [queue, setQueue] = useState<QueueState>(() => { try { return restoreQueue(localStorage.getItem(QUEUE_KEY)); } catch { return emptyQueue; } });
  const queueId = useRef(queue.jobs.reduce((m, j) => Math.max(m, j.id), 0) + 1);
  const idb = useMemo(() => idbKV(), []);
  const queueLoaded = useRef(false);
  // Saved jobs with their pictures come from IndexedDB (local storage cannot hold pictures); the picture-less copy above is the fallback.
  useEffect(() => { let on = true; (async () => { try { const q = idb ? await loadQueueFrom(idb) : emptyQueue; if (on && q.jobs.length) setQueue(cur => (cur.jobs.length ? cur : q)); } catch { /* IndexedDB unavailable */ } finally { queueLoaded.current = true; } })(); return () => { on = false; }; }, [idb]);
  useEffect(() => {
    try { const r = serializeQueue(queue); localStorage.setItem(QUEUE_KEY, r.json); } catch { /* storage blocked */ }
    if (idb && queueLoaded.current) void saveQueueTo(idb, queue).catch(() => { /* IndexedDB unavailable: the local-storage copy remains */ });
  }, [queue, idb]);
  const [loras, setLoras] = useState<{ path: string; multiplier: number }[]>([]);
  const [randomSeed, setRandomSeed] = useState(true);
  const [seed, setSeed] = useState(0);
  const [count, setCount] = useState(1);
  const [strength, setStrength] = useState(0.7);
  const [fit, setFit] = useState<FitMode>('cover');
  const [inputs, setInputs] = useState<InputImage[]>([]);
  const [inputSize, setInputSize] = useState<{ width: number; height: number } | null>(null);
  const [recent, setRecent] = useState<GalleryItem[]>([]);
  const [viewer, setViewer] = useState<{ items: GalleryItem[]; index: number } | null>(null);
  const [pickGallery, setPickGallery] = useState(false);
  const [elapsed, setElapsed] = useState(0);

  const canEdit = Boolean(model && model.tasks.includes('edit'));
  const regionKind = tab === 'i2i' && (kind === 'area' || kind === 'expand') ? kind : null;   // paint-an-area / expand use the editor's region fill
  const styleOn = tab === 't2i' && canEdit && (styleImgs.length > 0 || structImgs.length > 0);
  const mode: Mode = tab === 't2i' ? (styleOn ? 'edit' : 'txt2img') : kind === 'edit' && canEdit ? 'edit' : 'img2img';

  /* ----- keep a valid model selected ----- */
  useEffect(() => {
    if (model && model.state === 'installed') return;
    const pick = installed.find(m => m.id === settings?.lastModelId) || installed[0];
    if (pick) setModelId(pick.id);
  }, [installed, model, settings?.lastModelId]);

  /* ----- apply a model's recommended settings when it changes ----- */
  const applyDefaults = useCallback((m: CatalogModel) => {
    setSteps(m.defaults.steps); setCfg(m.defaults.cfg); setSampler(m.defaults.sampler); setStrength(m.defaults.strength); setQuality(DEFAULT_QUALITY);
    setBase(m.defaults.width); setWidth(m.defaults.width); setHeight(m.defaults.height); setAspect('1:1');
  }, []);
  useEffect(() => { if (model) { applyDefaults(model); if (!model.tasks.includes('edit')) setKind(k => (k === 'edit' ? 'restyle' : k)); } }, [model?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  /* ----- "send to Create" from the gallery / lightbox ----- */
  useEffect(() => {
    if (!preset || !models.length) return;
    const p = consumePreset();
    if (!p) return;
    const m = models.find(x => x.id === p.modelId && x.state === 'installed');
    if (m) setModelId(m.id);
    if (p.mode === 'img2img' || p.mode === 'edit') { setTab('i2i'); setKind(p.mode === 'edit' ? 'edit' : 'restyle'); } else setTab('t2i');
    setTimeout(() => {
      const q = p.params || {};
      if (q.prompt !== undefined) setPrompt(q.prompt);
      if (q.negative !== undefined) setNegative(q.negative);
      if (q.steps) setSteps(q.steps);
      if (q.cfg !== undefined) setCfg(q.cfg);
      if (q.sampler) setSampler(q.sampler);
      if (q.width) setWidth(q.width);
      if (q.height) setHeight(q.height);
      if (q.seed !== undefined) { setSeed(q.seed); setRandomSeed(false); }
      if (q.strength) setStrength(q.strength);
      if (p.initImage) setInputs([{ id: `g${Date.now()}`, name: 'from gallery', dataUrl: p.initImage }]);
    }, 0);
  }, [preset, models, consumePreset]);

  useEffect(() => { try { localStorage.setItem('studio.prompt', prompt); } catch { /* storage unavailable */ } }, [prompt]);

  /* ----- input image size (for "match shape") ----- */
  useEffect(() => { if (inputs[0]) void imageSize(inputs[0].dataUrl).then(setInputSize).catch(() => setInputSize(null)); else setInputSize(null); }, [inputs]);

  /* ----- recent strip ----- */
  useEffect(() => { if (studio) void studio.gallery.list({ limit: 12 }).then(r => setRecent(r.items)); }, [galleryVersion]);

  /* ----- elapsed timer ----- */
  useEffect(() => {
    if (!gen.running) return;
    const t = setInterval(() => setElapsed(Math.round((Date.now() - (gen.startedAt || Date.now())) / 1000)), 500);
    return () => clearInterval(t);
  }, [gen.running, gen.startedAt]);

  const pickAspect = (id: string, b = base) => {
    const a = ASPECTS.find(x => x.id === id) || ASPECTS[0];
    const s = sizeFor(a, b);
    setAspect(id); setBase(b); setWidth(s.width); setHeight(s.height);
  };

  /* ----- readiness ----- */
  const engineReady = Boolean(engine?.hasEngine);
  const refs = tab === 't2i' ? [...structImgs, ...styleImgs] : inputs;
  const needInput = mode !== 'txt2img' && refs.length === 0;
  const blocker = !studio ? 'Open the desktop app to generate.'
    : !installed.length ? 'Download a model first.'
    : !model ? 'Choose a model.'
    : !engineReady ? 'Install the image engine in Models ▸ Environment.'
    : tab === 't2i' && (styleImgs.length > 0 || structImgs.length > 0) && !canEdit ? 'Style and structure pictures need an editing model (FLUX.2 [klein] or Qwen-Image Edit). Remove them or switch model.'
    : !prompt.trim() ? 'Write a prompt.'
    : needInput ? 'Add an input image.'
    : mode === 'edit' && refs.length > maxRefsFor(model) ? `${model?.name} takes at most ${maxRefsFor(model)} pictures. Remove ${refs.length - maxRefsFor(model)}.`
    : '';
  const megapixels = (width * height) / 1e6;

  const buildParams = async (): Promise<GenParams> => {
    const rng = rngFrom((Math.random() * 2 ** 32) >>> 0);
    const wc = (t: string) => (hasWildcards(t) ? expand(t, wild, rng) : t);   // throws a clear error for an unknown __name__
    const params: GenParams = { mode, prompt: styleOn ? refPrompt(wc(prompt.trim()), { structure: structImgs.length > 0, styleCount: styleImgs.length }) : wc(prompt.trim()), negative: wc(negative.trim()), width, height, steps, cfg, sampler, seed: randomSeed ? -1 : seed, count, ...qualityParams(quality, mode), ...(loras.length ? { loras } : {}) };
    if (mode === 'img2img') { params.strength = strength; params.initImage = await fitToSize(inputs[0].dataUrl, width, height, fit); }
    if (mode === 'edit') params.refImages = await Promise.all(refs.map(async (i, k) => {
      const url = await limitSize(i.dataUrl, refSide(refs.length));
      return tab === 't2i' && k < structImgs.length ? lineDrawingOf(url) : url;   // the structure picture goes to the model as a line drawing
    }));
    return params;
  };
  /** Edge lines of a picture as a black-on-white PNG data URL (local Sobel edge detection). */
  const lineDrawingOf = async (url: string): Promise<string> => {
    const img = await loadImage(url), k = Math.min(1, 768 / Math.max(img.naturalWidth, img.naturalHeight));
    const w = Math.max(1, Math.round(img.naturalWidth * k)), h = Math.max(1, Math.round(img.naturalHeight * k));
    const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d')!; g.drawImage(img, 0, 0, w, h);
    const id = g.getImageData(0, 0, w, h); id.data.set(edgesToLineDrawing(id.data, w, h)); g.putImageData(id, 0, 0);
    return c.toDataURL('image/png');
  };
  const submit = async () => {
    if (!model || blocker || gen.running) return;
    clearResults();
    try { const params = await buildParams(); setHistory(h => addPrompt(h, prompt, negative)); if (params.prompt !== prompt.trim()) toast(`Prompt used: ${params.prompt.slice(0, 160)}`, 'info'); await generate(model.id, params); }
    catch (e) { toast(e instanceof Error ? e.message : 'Could not prepare the images.', 'error'); }
  };
  /** While the engine is busy: keep this job and run it when the current one finishes. */
  const addToQueue = async () => {
    if (!model || blocker) return;
    try {
      const params = await buildParams();
      void (async () => { const thumbs = (await Promise.all(jobPictures(params).slice(0, 3).map(d => makeThumb(d)))).filter(Boolean); setQueue(q => { try { return enqueue(q, { modelId: model.id, modelName: model.name, params, label: params.prompt.slice(0, 80), thumbs }, queueId.current++); } catch (e) { toast(e instanceof Error ? e.message : String(e), "error"); return q; } }); })();
      setHistory(h => addPrompt(h, prompt, negative));
    } catch (e) { toast(e instanceof Error ? e.message : 'Could not queue the job.', 'error'); }
  };
  const readPng = async (file: File) => {
    try {
      const st = await settingsFromPngAsync(new Uint8Array(await file.arrayBuffer()));
      if (!st) { toast('No generation settings found in that PNG.', 'info'); return; }
      setPrompt(st.prompt); setNegative(st.negative);
      if (st.width && st.height && st.width <= 4096 && st.height <= 4096) { setWidth(st.width); setHeight(st.height); }
      if (st.steps && st.steps > 0 && st.steps <= 200) setSteps(st.steps);
      if (st.cfg !== undefined && st.cfg >= 0 && st.cfg <= 30) setCfg(st.cfg);
      if (st.sampler) setSampler(st.sampler);
      if (st.seed !== undefined && st.seed >= 0) { setSeed(Math.floor(st.seed)); setRandomSeed(false); }
      const m = st.model ? installed.find(x => x.name === st.model) : undefined; if (m) setModelId(m.id);
      toast(`Settings loaded${st.loras?.length ? ` (LoRAs used: ${st.loras.map(l => `${l.name} ×${l.multiplier}`).join(', ')}, not switched on automatically)` : ''}${st.model ? ` (made with ${st.model}${m ? '' : ', not installed here: kept the current model'})` : ''}. Check them, then Generate.`, 'ok');
    } catch { toast('Could not read that file.', 'error'); }
  };
  const startJob = (j: { modelId: string; params: GenParams }) => { clearResults(); void generate(j.modelId, j.params); };
  const prevRunning = useRef(false);
  useEffect(() => {   // the engine just became free: start the next queued job, or pause the queue after an error or cancel
    if (prevRunning.current && !gen.running) {
      const r = afterRun(queue, gen.stage); if (r.q !== queue) setQueue(r.q); if (r.start) startJob(r.start);
    }
    prevRunning.current = gen.running;
  }, [gen.running]);   // eslint-disable-line react-hooks/exhaustive-deps
  const resumeQueue = () => { const r = resume(queue); setQueue(r.q); if (r.start) startJob(r.start); };

  const sampling = gen.stage === 'sampling' && gen.total ? Math.round(((gen.step || 0) / gen.total) * 100) : 0;
  const empty = installed.length === 0;

  return (
    <div className="h-full flex min-h-0">
      {/* ------------------------------- controls ------------------------------- */}
      <div className="w-[410px] shrink-0 border-r border-line/70 overflow-auto p-5 space-y-4">
        {/* model */}
        <Field label="Model" right={<button className="text-[11px] text-accent hover:underline" onClick={() => setPage('models')}>Get more…</button>}>
          {empty ? (
            <button onClick={() => setPage('models')} className="w-full rounded-[12px] border border-dashed border-accent/40 bg-accent/5 text-accent text-xs py-3">No models yet — download one →</button>
          ) : (
            <select value={modelId} onChange={e => { setModelId(e.target.value); void patchSettings({ lastModelId: e.target.value }); }} className={inputCls}>
              {installed.map(m => <option key={m.id} value={m.id}>{m.name}</option>)}
            </select>
          )}
        </Field>

        {/* image → image options */}
        {tab === 'i2i' && (
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-1 p-1 rounded-[12px] bg-inset border border-line/70" role="tablist" aria-label="What to do with the image">
              {([['restyle', 'Restyle', true], ['edit', 'Edit by instruction', canEdit], ['area', 'Change an area', true], ['expand', 'Expand picture', true]] as const).filter(x => x[2]).map(([id, label]) => (
                <button key={id} role="tab" aria-selected={kind === id} onClick={() => setKind(id)} className={cx('py-1.5 rounded-[8px] text-[11px] font-semibold', kind === id ? 'bg-raised text-accent' : 'text-faint')}>{label}</button>
              ))}
            </div>
            <div className="text-[11px] text-faint">
              {kind === 'area' ? 'Paint over the part you want to change, write what should be there (or press Remove), and only that part is redrawn.' : kind === 'expand' ? 'Pick a side and how much to add. The AI draws the new border and blends it into your picture.' : mode === 'edit' ? 'Describe the change ("make it night", "replace the sky with sunset"). Add several images to combine them.' : 'Your image guides the layout and colours; the strength decides how much the AI may change.'}
            </div>
            <ImageInput images={inputs} max={mode === 'edit' ? maxRefsFor(model) : 1} onChange={setInputs} onPickGallery={() => setPickGallery(true)} onParams={t => { const m = /^(.*?)(?:\nNegative prompt:|\nSteps:)/s.exec(t); if (m && !prompt) setPrompt(m[1].trim()); }} label={mode === 'edit' ? 'Drop the image(s) to edit' : 'Drop the starting image'} />
            {mode === 'edit' && <RefHelper count={inputs.length} max={maxRefsFor(model)} prompt={prompt} onPrompt={setPrompt} modelName={model?.name} />}
            {kind === 'area' && tab === 'i2i' && (
              <Field label="Strength" hint="Low = painted area stays close to what is there. High = mostly new.">
                <Slider value={strength} min={0.1} max={1} step={0.05} onChange={setStrength} format={v => v.toFixed(2)} />
              </Field>
            )}
            {mode === 'img2img' && !regionKind && (
              <>
                <Field label="Strength" hint="Low = stays close to your image. High = mostly new.">
                  <Slider value={strength} min={0.1} max={1} step={0.05} onChange={setStrength} format={v => v.toFixed(2)} />
                </Field>
                <Field label="Fit image to output">
                  <div className="grid grid-cols-3 gap-1">
                    {(['cover', 'contain', 'stretch'] as FitMode[]).map(f => (
                      <button key={f} onClick={() => setFit(f)} className={cx('py-1.5 rounded-[8px] text-[11px] font-semibold capitalize border', fit === f ? 'bg-accent/10 border-accent/40 text-accent' : 'bg-raised border-line text-dim')}>{f === 'cover' ? 'Fill (crop)' : f === 'contain' ? 'Fit (pad)' : 'Stretch'}</button>
                    ))}
                  </div>
                </Field>
              </>
            )}
          </div>
        )}

        {/* prompt */}
        <Field label={mode === 'edit' && tab === 'i2i' ? 'Instruction' : kind === 'area' && tab === 'i2i' ? 'What should appear in the painted area?' : kind === 'expand' && tab === 'i2i' ? 'What should the new area contain?' : 'Prompt'} right={<button className="text-[11px] text-faint hover:text-accent" onClick={() => setPrompt(EXAMPLES[Math.floor(Math.random() * EXAMPLES.length)])}>Example</button>}>
          <textarea value={prompt} onChange={e => setPrompt(e.target.value)} rows={5} placeholder={mode === 'edit' && tab === 'i2i' ? 'What should change?' : 'Describe the image you want…'} className={cx(inputCls, 'resize-y leading-relaxed')} />
          <PromptHelpers prompt={prompt} setPrompt={setPrompt} />
          {promptScripts(prompt).length > 0 && <div className="text-[11px] text-dim leading-relaxed rounded-[10px] border border-line/70 bg-inset p-2" data-testid="script-hint">Your prompt contains {promptScripts(prompt).join(', ')} text. Image models often misspell or ignore these letters. For exact words, make the picture without the text, then open it and choose <b className="text-ink">Add text (poster / thumbnail)</b>: the app draws Hindi, Urdu, Arabic and English itself.</div>}
          <WildcardEditor lists={wild} setLists={setWild} />
          <PromptHistory onPng={f => void readPng(f)} list={history} setList={setHistory} onUse={e => { setPrompt(e.text); if (e.negative) setNegative(e.negative); }} />
        </Field>
        {model?.defaults.negativePrompt && (
          <Field label="Negative prompt" hint="Things to avoid.">
            <textarea value={negative} onChange={e => setNegative(e.target.value)} rows={2} placeholder="blurry, low quality, extra fingers…" className={cx(inputCls, 'resize-y')} />
          </Field>
        )}

        {tab === 't2i' && canEdit && (
          <details className="rounded-[12px] bg-inset border border-line/70 p-3" data-testid="style-ref" open={styleImgs.length > 0}>
            <summary className="cursor-pointer text-xs font-semibold">Style reference <span className="font-normal text-faint">(optional, up to {STYLE_MAX})</span></summary>
            <div className="mt-2 space-y-2">
              <div className="text-[11px] text-faint">Add pictures whose look you want (colours, lighting, texture). {model?.name} gets them as references plus an instruction to copy only the style, not the content. It is prompt wording, not a dedicated style adapter, so how closely it follows varies by picture and seed.</div>
              <ImageInput images={styleImgs} max={Math.max(1, Math.min(STYLE_MAX, maxRefsFor(model) - structImgs.length))} onChange={setStyleImgs} label="Drop style pictures here" />
            </div>
          </details>
        )}

        {tab === 't2i' && canEdit && (
          <details className="rounded-[12px] bg-inset border border-line/70 p-3" data-testid="structure-ref" open={structImgs.length > 0}>
            <summary className="cursor-pointer text-xs font-semibold">Structure reference <span className="font-normal text-faint">(optional, 1 picture)</span></summary>
            <div className="mt-2 space-y-2">
              <div className="text-[11px] text-faint">Add a picture whose layout you want to keep (a sketch, a photo, an earlier poster). The app turns it into a line drawing on your computer and gives {model?.name} that drawing plus an instruction to follow the lines. It is a drawing and a sentence, not a ControlNet or depth adapter, so the layout is followed loosely and results vary.</div>
              <ImageInput images={structImgs} max={1} onChange={setStructImgs} label="Drop a layout picture here" />
            </div>
          </details>
        )}

        {!regionKind && (<>
        {/* size */}
        <Field label="Size" right={<span className="text-[11px] font-mono text-dim">{width}×{height} · {megapixels.toFixed(2)} MP</span>}>
          <div className="grid grid-cols-4 gap-1">
            {ASPECTS.map(a => (
              <button key={a.id} onClick={() => pickAspect(a.id)} title={a.label} className={cx('py-1.5 rounded-[8px] text-[11px] font-semibold border', aspect === a.id ? 'bg-accent/10 border-accent/40 text-accent' : 'bg-raised border-line text-dim')}>{a.id}</button>
            ))}
          </div>
          <div className="flex gap-1 pt-1">
            {BASES.map(b => (
              <button key={b} onClick={() => pickAspect(aspect, b)} className={cx('flex-1 py-1 rounded-[8px] text-[11px] border', base === b ? 'bg-raised border-accent/40 text-accent' : 'bg-inset border-line/70 text-faint')}>{b}</button>
            ))}
          </div>
          {tab === 'i2i' && inputSize && mode === 'img2img' && (
            <button className="text-[11px] text-accent hover:underline pt-1" onClick={() => { const s = matchAspect(inputSize.width, inputSize.height, base); setWidth(s.width); setHeight(s.height); setAspect(''); }}>Match my image's shape ({matchAspect(inputSize.width, inputSize.height, base).width}×{matchAspect(inputSize.width, inputSize.height, base).height})</button>
          )}
          {megapixels > 1.7 && <div className="text-[11px] text-[#FFB547] pt-1">Large images need much more memory and time. Use "Low memory" in Models ▸ Environment if generation fails.</div>}
        </Field>

        <Field label="Images at once">
          <div className="grid grid-cols-4 gap-1">
            {[1, 2, 3, 4].map(n => <button key={n} onClick={() => setCount(n)} className={cx('py-1.5 rounded-[8px] text-xs font-semibold border', count === n ? 'bg-accent/10 border-accent/40 text-accent' : 'bg-raised border-line text-dim')}>{n}</button>)}
          </div>
        </Field>

        <details className="rounded-[14px] bg-inset border border-line/70 p-3 space-y-3">
          <summary className="cursor-pointer text-xs font-semibold text-dim">Advanced</summary>
          <div className="space-y-3 pt-3">
            <Field label="Steps" hint="More steps = slower, sometimes finer. Distilled models need only 4–8."><Slider value={steps} min={1} max={60} step={1} onChange={setSteps} /></Field>
            <Field label="Guidance (CFG)" hint="How strictly to follow the prompt. Distilled models use 1."><Slider value={cfg} min={0} max={15} step={0.5} onChange={setCfg} format={v => v.toFixed(1)} /></Field>
            <Field label="Sampler"><select value={sampler} onChange={e => setSampler(e.target.value)} className={inputCls}>{SAMPLERS.map(s => <option key={s}>{s}</option>)}</select></Field>
            <QualityControls model={model} width={width} height={height} mode={mode} steps={steps} cfg={cfg} sampler={sampler} quality={quality} onQuality={setQuality} onPreset={v => { setSteps(v.steps); setCfg(v.cfg); setSampler(v.sampler); setQuality(v.quality); }} />
            <LoraPicker canPick={Boolean(studio)} onChange={setLoras} pick={async () => (await studio!.app.selectModelFile('lora')) ?? null} notify={m => toast(m, 'error')} modelName={model?.name} />
            <Field label="Seed" right={<label className="flex items-center gap-1.5 text-[11px] text-dim"><input type="checkbox" checked={randomSeed} onChange={e => setRandomSeed(e.target.checked)} className="accent-accent" />Random</label>}>
              <input type="number" value={seed} min={0} disabled={randomSeed} onChange={e => setSeed(Math.max(0, Math.trunc(Number(e.target.value) || 0)))} className={cx(inputCls, randomSeed && 'opacity-40')} />
            </Field>
            {model && <Button size="sm" onClick={() => applyDefaults(model)}>Reset to this model's recommended settings</Button>}
          </div>
        </details>

        </>)}

        {!regionKind && (
        <div className="sticky bottom-0 pt-2 pb-1 bg-gradient-to-t from-[#080F1C] via-[#080F1C] to-transparent">
          <QueuePanel q={queue} busy={gen.running} onRemove={id => setQueue(q => removeJob(q, id))} onMove={(id, d) => setQueue(q => moveJob(q, id, d))} onResume={resumeQueue} onClear={() => setQueue(emptyQueue)} />
          {gen.running ? (
            <div className="flex gap-2"><Button variant="danger" size="lg" className="flex-1" onClick={cancelGeneration}>Cancel</Button>
              <Button size="lg" className="flex-1" disabled={Boolean(blocker)} onClick={() => void addToQueue()} title={blocker || 'Run this after the current job'} data-testid="add-to-queue">Add to queue</Button></div>
          ) : (
            <Button variant="primary" size="lg" className="w-full" disabled={Boolean(blocker)} onClick={() => void submit()} title={blocker || 'Ctrl+Enter'}>
              {count > 1 ? `Generate ${count} images` : 'Generate'}
            </Button>
          )}
          {blocker && !gen.running && <div className="text-[11px] text-faint text-center pt-1.5">{blocker}</div>}
        </div>
        )}
      </div>

      {/* -------------------------------- stage --------------------------------- */}
      <div className="flex-1 min-w-0 flex flex-col p-5 gap-4 overflow-auto">
        {!engineReady && studio && (
          <Card className="p-4 flex items-center gap-4 border-[#FFB547]/30 bg-[#FFB547]/[0.06]">
            <div className="flex-1 text-xs text-ink"><b>The image engine is not installed.</b> It is a small one-time download (no Python needed) that does the actual drawing.</div>
            <Button variant="warn" size="sm" onClick={() => setPage('settings')}>Install engine</Button>
          </Card>
        )}
        {!studio && (
          <Card className="p-4 text-xs text-ink border-[#FFB547]/30 bg-[#FFB547]/[0.06]">You are viewing the page in a browser. Image generation runs only in the desktop app: start it with <code className="text-accent">npm run electron:dev</code>.</Card>
        )}

        {gen.running && (
          <Card className="p-5 space-y-3">
            <div className="flex items-center justify-between gap-3">
              <div className="text-sm font-semibold text-ink">{STAGE_TEXT[gen.stage] || 'Working…'}{gen.stage === 'sampling' && gen.total ? ` ${gen.step || 0} / ${gen.total}` : ''}</div>
              <div className="text-xs text-dim">{formatDuration(elapsed)}{gen.etaSeconds != null && gen.stage === 'sampling' ? ` · ~${formatDuration(gen.etaSeconds)} left` : ''}</div>
            </div>
            <ProgressBar percent={gen.stage === 'sampling' ? sampling : gen.stage === 'decoding' ? 98 : 4} busy={gen.stage !== 'sampling'} />
            {gen.stage === 'loading-model' && <div className="text-[11px] text-faint">Large models can take a minute to load the first time. After that, images start immediately.</div>}
            <GenDiagnostics elapsed={elapsed} />
          </Card>
        )}

        {gen.stage === 'error' && gen.error && !gen.running && (
          <Card className="p-4 space-y-2 border-[#FF5C70]/30 bg-[#FF5C70]/[0.06]">
            <div className="text-sm font-semibold text-[#FF5C70]">That did not work</div>
            <div className="text-xs text-ink whitespace-pre-wrap">{gen.error}</div>
            <div className="flex gap-2">
              {gen.errorCode === 'model-missing' && <Button size="sm" onClick={() => setPage('models')}>Open Models</Button>}
              {gen.errorCode === 'engine-missing' && <Button size="sm" onClick={() => setPage('settings')}>Open Settings</Button>}
              {gen.error.toLowerCase().includes('memory') && settings && settings.memoryMode !== 'low' && <Button size="sm" variant="warn" onClick={() => { void patchSettings({ memoryMode: 'low' }); toast('Low memory mode on. Try again.', 'ok'); }}>Turn on Low memory mode</Button>}
            </div>
          </Card>
        )}

        {regionKind && (inputs[0] ? (
          <RegionFill image={inputs[0].dataUrl} kind={regionKind} model={model} prompt={prompt} negative={negative} strength={strength}
            blocker={!studio ? 'Open the desktop app to generate.' : !model ? 'Choose a model.' : !model.tasks.includes('img2img') ? 'This model cannot redraw part of a picture. Choose an Image → Image model (for example FLUX.2 [klein] or Z-Image).' : !engineReady ? 'Install the image engine in Models ▸ Environment.' : ''} />
        ) : <div className="text-sm text-dim py-10 text-center">Add a picture on the left to start.</div>)}

        {!regionKind && lastResults.length > 0 && (
          <div className={cx('grid gap-3', lastResults.length === 1 ? 'grid-cols-1' : 'grid-cols-2')}>
            {lastResults.map((it, i) => (
              <button key={it.id} onClick={() => setViewer({ items: lastResults, index: i })} className="rounded-[18px] overflow-hidden bg-black border border-line/70 hover:border-accent/50 group relative">
                <img src={imageUrl(it.id)} alt={it.prompt} className="w-full max-h-[70vh] object-contain mx-auto" />
                <span className="absolute bottom-2 right-2 opacity-0 group-hover:opacity-100 transition-opacity"><Chip tone="accent">seed {it.seed} · click to open</Chip></span>
              </button>
            ))}
          </div>
        )}

        {!regionKind && !gen.running && lastResults.length === 0 && gen.stage !== 'error' && (
          <div className="flex-1 flex flex-col items-center justify-center text-center gap-3 text-faint min-h-[260px]">
            <div className="text-4xl">✦</div>
            <div className="text-sm text-dim">{empty ? 'Download a model to start creating.' : tab === 't2i' ? 'Describe what you want and press Generate.' : mode === 'edit' ? 'Drop an image, describe the change, and press Generate.' : 'Drop a starting image, describe the result, and press Generate.'}</div>
            {model && <div className="text-[11px] max-w-md">{model.name}: {model.tagline}</div>}
          </div>
        )}

        {recent.length > 0 && (
          <div className="space-y-2 pt-2">
            <div className="flex items-center justify-between"><div className="text-[11px] font-semibold uppercase tracking-wide text-faint">Recent</div><button className="text-[11px] text-accent hover:underline" onClick={() => setPage('gallery')}>Open gallery →</button></div>
            <div className="flex gap-2 overflow-x-auto pb-1">
              {recent.map((r, i) => (
                <button key={r.id} onClick={() => setViewer({ items: recent, index: i })} className="shrink-0 w-24 h-24 rounded-[12px] overflow-hidden bg-black border border-line/70 hover:border-accent/50"><img src={imageUrl(r.id, 'thumb')} alt={r.prompt} className="w-full h-full object-cover" /></button>
              ))}
            </div>
          </div>
        )}
      </div>

      {viewer && <Lightbox items={viewer.items} index={viewer.index} onIndex={i => setViewer(v => (v ? { ...v, index: i } : v))} onClose={() => setViewer(null)} onChanged={() => { if (studio) void studio.gallery.list({ limit: 12 }).then(r => setRecent(r.items)); }} />}
      <GalleryPicker open={pickGallery} onClose={() => setPickGallery(false)} onPick={async it => { const d = await urlToDataUrl(imageUrl(it.id)); setInputs([{ id: `g${Date.now()}`, name: 'from gallery', dataUrl: d }]); }} />
    </div>
  );
};
