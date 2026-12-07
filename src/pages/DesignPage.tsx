import { stripMarkup } from '../design/textLayout';
import { useIsActive } from '../state/PageActive';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useStudio } from '../state/StudioContext';
import { studio, imageUrl } from '../services/studio';
import { Button, Card, Chip, Field, ProgressBar, Slider, inputCls, cx } from '../components/ui';
import { ImageInput, type InputImage } from '../components/ImageInput';
import { DesignCanvas } from '../components/DesignCanvas';
import { GalleryStrip, hasGalleryDrag, readGalleryDrag } from '../components/GalleryStrip';
import { TextInspector } from '../components/TextInspector';
import { BrandKitPanel } from '../components/BrandKitPanel';
import { loadKit, type BrandKit } from '../services/brandKit';
import { Lightbox } from '../components/Lightbox';
import type { GuideMode } from '../design/guides';
import { addBleed, encodeCmykTiff, encodePrintPdf, mmToPx } from '../design/print';
import { BUNDLED_PROFILE_NAME, bundledProfile, checkProfile, convertToCmyk } from '../design/iccBrowser';
import { preloadLogo } from '../design/logo';
import { TEMPLATES, buildTemplate } from '../design/templates';
import { UpscaleDialog } from '../components/UpscaleDialog';
import { GenDiagnostics } from '../components/GenDiagnostics';
import { limitSize, loadImage, urlToDataUrl } from '../utils/images';
import { formatDuration } from '../utils/format';
import { DEFAULT_FORMAT, FORMATS, bestGenSize, getFormat } from '../design/formats';
import { DESIGN_STYLES, applyTextStyle, makeLayer, newDoc, newLayerId, relayoutForFormat, TEXT_STYLES } from '../design/styles';
import { buildDesignPrompt, needsOverlay } from '../design/prompt';
import { routeText } from '../design/textRouting';
import { prepVariants, betterReading, PREP_LABEL, type PrepName } from '../design/ocrPrep';
import { loadUserFont, unregisterUserFont } from '../design/fonts';
import { renderToCanvas } from '../design/render';
import { checkText, ocrLangFor, type OcrReport } from '../design/ocrCheck';
import type { DesignDoc, DesignMeta, LayerRole, TextEffects, TextLayer } from '../design/types';
import { QualityControls } from '../components/QualityControls';
import { DEFAULT_QUALITY, qualityParams, type Quality as Realism } from '../services/quality';
import type { CatalogModel, GalleryItem, GenParams, Mode, UserFontFile } from '../types/studio';

const SAMPLERS = ['euler', 'euler_a', 'heun', 'dpm2', 'dpm++2s_a', 'dpm++2m', 'dpm++2mv2', 'ipndm', 'lcm', 'res_multistep', 'er_sde'];
const QUALITY = [[768, 'Draft'], [1024, 'Standard'], [1280, 'High'], [1536, 'Max']] as const;
const STAGE_TEXT: Record<string, string> = {
  'loading-model': 'Loading the model into memory (only the first image after switching models)…',
  queued: 'Starting…', loading: 'Reading your prompt…', sampling: 'Drawing the background', decoding: 'Finishing up…',
};
const ROLE_LABEL: Record<LayerRole, string> = { title: 'Title', subtitle: 'Subtitle', badge: 'Badge', footer: 'Footer', custom: 'Text' };

const loadStr = (k: string, d: string) => { try { return localStorage.getItem(k) ?? d; } catch { return d; } };
const saveStr = (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* storage unavailable */ } };

interface Background {
  image: HTMLImageElement | null;
  id: string | null;                       // gallery id of the raw (text-free) background, if it is saved
  meta?: Partial<GalleryItem>;             // model / seed info, reused when the finished design is saved
}

const b64ToBuffer = (b64: string): ArrayBuffer => {
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes.buffer;
};

/** An Urdu health-style thumbnail, to try the multilingual text engine straight away. */
function exampleDoc(): { doc: DesignDoc; brief: string } {
  const doc = newDoc('yt-thumb');
  const title = makeLayer('title', {
    text: '*60* سال کے بعد یہ *7* پھل کھانے سے پہلے', x: 0.5, y: 0.07, w: 0.46, size: 9.5, lineHeight: 1.6, align: 'center',
    fx: { ...doc.layers[0].fx, accent: '#2BFF55', color: '#FFFFFF', stroke: 0, shadow: 0.7, shadowBlur: 10, shadowY: 5 },
  });
  const sub = applyTextStyle(makeLayer('subtitle', { text: 'ضرور جان لیں', x: 0.5, y: 0.6, w: 0.46, size: 8, align: 'center' }), TEXT_STYLES.find(s => s.id === 'danger')!);
  const foot = makeLayer('footer', { text: 'DR. *YOUR* NAME', x: 0.05, y: 0.88, w: 0.4, size: 4.2, align: 'left' });
  foot.fx = { ...foot.fx, accent: '#2BFF55' };
  return {
    doc: { ...doc, layers: [title, sub, foot] },
    brief: 'A surprised woman in a navy embroidered kurta touching her cheek and pointing at the viewer, on the left. At the bottom right a pile of fresh fruit (watermelon, mango, pomegranates, bananas, grapes, apple, orange). A glowing red knee-joint X-ray icon and a stomach warning icon. Pure black background with neon green glow and a subtle medical heartbeat HUD.',
  };
}

export const DesignPage: React.FC = () => {
  const active = useIsActive();
  const { models, settings, engine, gen, lastResults, generate, cancelGeneration, designPreset, consumeDesignPreset, setPage, patchSettings, toast, clearResults, refreshEngine, refreshModels } = useStudio();
  useEffect(() => { void refreshEngine(); void refreshModels(); }, [refreshEngine, refreshModels]);

  const installed = useMemo(() => models.filter(m => m.state === 'installed'), [models]);
  const [modelId, setModelId] = useState('');
  const model: CatalogModel | undefined = models.find(m => m.id === modelId);
  const canEdit = Boolean(model && model.tasks.includes('edit'));

  const [panel, setPanel] = useState<'design' | 'text'>('design');
  const [formatId, setFormatId] = useState(DEFAULT_FORMAT);
  const [doc, setDoc] = useState<DesignDoc>(() => newDoc(DEFAULT_FORMAT));
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [brief, setBrief] = useState(() => loadStr('studio.design.brief', ''));
  const [styleId, setStyleId] = useState('youtube');
  const [kit, setKit] = useState<BrandKit>(loadKit);
  const logoSrc = doc.logo?.src;
  useEffect(() => { if (logoSrc) void preloadLogo(logoSrc).then(() => setDoc(d => ({ ...d }))).catch(() => toast('The logo on this design could not be read.', 'error')); }, [logoSrc, toast]);
  const [guides, setGuides] = useState<GuideMode>(() => { try { const v = localStorage.getItem('studio.designGuides'); return v === 'safe' || v === 'thirds' || v === 'both' ? v : 'off'; } catch { return 'off'; } });
  const [textMode, setTextMode] = useState<'overlay' | 'ai'>('overlay');
  const [quality, setQuality] = useState(1024);
  const [count, setCount] = useState(1);
  const [chars, setChars] = useState<InputImage[]>([]);
  const [ownBg, setOwnBg] = useState<InputImage[]>([]);
  const [steps, setSteps] = useState(4);
  const [cfg, setCfg] = useState(1);
  const [sampler, setSampler] = useState('euler');
  const [realism, setRealism] = useState<Realism>(DEFAULT_QUALITY);
  const [randomSeed, setRandomSeed] = useState(true);
  const [seed, setSeed] = useState(0);
  const [bg, setBg] = useState<Background>({ image: null, id: null });
  const [candidates, setCandidates] = useState<GalleryItem[]>([]);
  const [fontsVersion, setFontsVersion] = useState(0);
  const [userFonts, setUserFonts] = useState<UserFontFile[]>([]);
  const [badFonts, setBadFonts] = useState<string[]>([]);
  const [elapsed, setElapsed] = useState(0);
  const [saving, setSaving] = useState(false);
  const [viewer, setViewer] = useState<{ items: GalleryItem[]; index: number } | null>(null);
  const awaiting = useRef(false);

  const fmt = getFormat(formatId);
  const genSize = useMemo(() => bestGenSize(fmt.ratio[0], fmt.ratio[1], quality), [fmt, quality]);

  /* ----- keep a valid model selected, apply its recommended settings ----- */
  useEffect(() => {
    if (model && model.state === 'installed') return;
    const pick = installed.find(m => m.id === settings?.lastModelId) || installed[0];
    if (pick) setModelId(pick.id);
  }, [installed, model, settings?.lastModelId]);
  useEffect(() => { if (model) { setSteps(model.defaults.steps); setCfg(model.defaults.cfg); setSampler(model.defaults.sampler); setRealism(DEFAULT_QUALITY); } }, [model?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { saveStr('studio.design.brief', brief); }, [brief]);

  /* ----- the user's own fonts ----- */
  const registerFonts = useCallback(async (files: UserFontFile[]) => {
    const bad: string[] = [];
    const good: string[] = [];
    for (const f of files) {
      if (f.invalid || !f.data) { bad.push(f.file); continue; }
      try { await loadUserFont(f.family, b64ToBuffer(f.data)); good.push(f.file); } catch { bad.push(f.file); }
    }
    setBadFonts(old => [...old.filter(x => !good.includes(x)), ...bad.filter(x => !old.includes(x))]);
    setFontsVersion(v => v + 1);
  }, [toast]);
  useEffect(() => {
    if (!studio) return;
    void studio.fonts.list().then(async list => { setUserFonts(list); await registerFonts(list); });
  }, [registerFonts]);
  const addFonts = async () => {
    if (!studio) return;
    const { added, skipped } = await studio.fonts.add();
    if (skipped.length) toast(`Skipped ${skipped.length} unsupported file${skipped.length > 1 ? 's' : ''}: ${skipped.slice(0, 3).join(', ')}. Only real .ttf / .otf / .woff / .woff2 fonts work.`, 'error');
    if (!added.length) return;
    setUserFonts(await studio.fonts.list());
    await registerFonts(added);
    toast(`Added ${added.map(f => f.family).join(', ')}. Pick it in the Font menu.`, 'ok');
  };
  const removeFont = async (f: UserFontFile) => { if (!studio) return; await studio.fonts.remove(f.file); unregisterUserFont(`user:${f.family}`); setUserFonts(l => l.filter(x => x.file !== f.file)); setBadFonts(b => b.filter(x => x !== f.file)); setFontsVersion(v => v + 1); };
  const clearFonts = async () => {
    if (!studio || !userFonts.length) return;
    if (!window.confirm(`Remove all ${userFonts.length} added fonts from this app? (Your original font files on the PC are not touched.) Text using them falls back to an automatic font.`)) return;
    for (const f of userFonts) unregisterUserFont(`user:${f.family}`);
    await studio.fonts.clear();
    setUserFonts([]); setBadFonts([]); setFontsVersion(v => v + 1);
    toast('All added fonts were removed.', 'ok');
  };
  const removeBadFonts = async () => {
    if (!studio) return;
    const bad = userFonts.filter(f => badFonts.includes(f.file));
    for (const f of bad) { await studio.fonts.remove(f.file); unregisterUserFont(`user:${f.family}`); }
    setUserFonts(l => l.filter(x => !badFonts.includes(x.file))); setBadFonts([]); setFontsVersion(v => v + 1);
    toast(bad.length ? `Removed ${bad.length} unsupported font${bad.length > 1 ? 's' : ''}.` : 'No unsupported fonts found.', bad.length ? 'ok' : 'info');
  };

  /* ----- document editing ----- */
  const patchLayer = useCallback((id: string, patch: Partial<TextLayer>) => setDoc(d => ({ ...d, layers: d.layers.map(l => (l.id === id ? { ...l, ...patch } : l)) })), []);
  const patchFx = useCallback((id: string, p: Partial<TextEffects>) => setDoc(d => ({ ...d, layers: d.layers.map(l => (l.id === id ? { ...l, fx: { ...l.fx, ...p } } : l)) })), []);
  const replaceLayer = useCallback((layer: TextLayer) => setDoc(d => ({ ...d, layers: d.layers.map(l => (l.id === layer.id ? layer : l)) })), []);
  const addLayer = (role: LayerRole) => {
    const l = makeLayer(role, role === 'custom' ? { y: 0.3 + Math.random() * 0.2 } : {});
    setDoc(d => ({ ...d, layers: [...d.layers, l] }));
    setSelectedId(l.id); setPanel('text');
  };
  const removeLayer = (id: string) => { setDoc(d => ({ ...d, layers: d.layers.filter(l => l.id !== id) })); setSelectedId(s => (s === id ? null : s)); };
  const duplicateLayer = (id: string) => {
    const src = doc.layers.find(l => l.id === id);
    if (!src) return;
    const copy = { ...src, id: newLayerId(), y: Math.min(0.9, src.y + 0.06), x: Math.min(0.9, src.x + 0.02), fx: { ...src.fx } };
    setDoc(d => ({ ...d, layers: [...d.layers, copy] })); setSelectedId(copy.id);
  };
  const moveLayer = (id: string, delta: number) => setDoc(d => {
    const i = d.layers.findIndex(l => l.id === id), j = i + delta;
    if (i < 0 || j < 0 || j >= d.layers.length) return d;
    const layers = [...d.layers];
    [layers[i], layers[j]] = [layers[j], layers[i]];
    return { ...d, layers };
  });
  const selected = doc.layers.find(l => l.id === selectedId) || null;

  const changeFormat = (id: string) => { setFormatId(id); setDoc(d => relayoutForFormat(d, id)); };

  /* ----- background handling ----- */
  const [galFolded, setGalFolded] = useState<boolean>(() => { try { return localStorage.getItem('ai-image-studio.design-gallery-folded') === '1'; } catch { return false; } });
  const toggleGal = () => setGalFolded(f => { const n = !f; try { localStorage.setItem('ai-image-studio.design-gallery-folded', n ? '1' : '0'); } catch { /* storage unavailable */ } return n; });
  const useBackground = useCallback(async (item: GalleryItem) => {
    try {
      const image = await loadImage(await urlToDataUrl(imageUrl(item.id)));
      setBg({ image, id: item.id, meta: item });
    } catch { toast('Could not open that background image.', 'error'); }
  }, [toast]);

  // a finished generation arrives through the shared generation state
  useEffect(() => {
    if (!awaiting.current || gen.running) return;
    awaiting.current = false;
    if (lastResults.length) { setCandidates(lastResults); void useBackground(lastResults[0]) }
  }, [gen.running, lastResults, useBackground]);

  useEffect(() => {
    const own = ownBg[0];
    if (!own) return;
    void loadImage(own.dataUrl).then(image => setBg({ image, id: null })).catch(() => toast('That file is not a readable image.', 'error'));
  }, [ownBg, toast]);

  /* ----- "Edit text design" / "Add text" from the gallery ----- */
  useEffect(() => {
    if (!designPreset) return;
    const p = consumeDesignPreset();
    const item = p?.item;
    if (!item) return;
    void (async () => {
      try {
        const d = item.design;
        if (d && d.doc && Array.isArray(d.doc.layers)) {
          setFormatId(d.doc.formatId); setDoc(d.doc); setTextMode(d.textMode || 'overlay'); setSelectedId(d.doc.layers[0]?.id ?? null);
          if (d.backgroundId) {
            try {
              const image = await loadImage(await urlToDataUrl(imageUrl(d.backgroundId)));
              setBg({ image, id: d.backgroundId, meta: item });
              return;
            } catch { toast('The original background was deleted. Using the finished picture instead.', 'info'); }
          }
          const image = await loadImage(await urlToDataUrl(imageUrl(item.id)));
          setBg({ image, id: null, meta: item });
          setDoc(x => ({ ...x, layers: [] }));
          return;
        }
        const image = await loadImage(await urlToDataUrl(imageUrl(item.id)));
        const ratio = item.width / item.height;
        const best = FORMATS.reduce((a, f) => (Math.abs(Math.log(f.ratio[0] / f.ratio[1] / ratio)) < Math.abs(Math.log(a.ratio[0] / a.ratio[1] / ratio)) ? f : a), FORMATS[0]);
        setFormatId(best.id); setDoc(x => relayoutForFormat(x, best.id));
        setBg({ image, id: item.id, meta: item });
      } catch { toast('Could not open that image.', 'error'); }
    })();
  }, [designPreset, consumeDesignPreset, toast]);

  /* ----- prompt ----- */
  const hasCharacter = canEdit && chars.length > 0;
  const styleText = DESIGN_STYLES.find(s => s.id === styleId)?.prompt || '';
  const routing = useMemo(() => routeText(doc.layers), [doc.layers]);
  const promptLayers = useMemo(() => (textMode === 'ai' ? doc.layers.filter(l => !needsOverlay(l.text)) : doc.layers), [doc.layers, textMode]);
  const built = useMemo(() => buildDesignPrompt({ brief, styleText, format: fmt, layers: promptLayers, textMode, hasCharacter, extraRefs: Math.max(0, chars.length - 1) }), [brief, styleText, fmt, promptLayers, textMode, hasCharacter, chars.length]);
  /** In "AI text" mode the model draws Latin text itself; anything it cannot draw (Urdu, Hindi, Chinese…) is still drawn by the app. */
  const drawDoc = useMemo<DesignDoc>(() => (textMode === 'ai' ? { ...doc, layers: doc.layers.map(l => (needsOverlay(l.text) ? l : { ...l, visible: false })) } : doc), [doc, textMode]);

  const mode: Mode = hasCharacter ? 'edit' : 'txt2img';
  const megapixels = (genSize.width * genSize.height) / 1e6;
  const engineReady = Boolean(engine?.hasEngine);
  const blocker = !studio ? 'Open the desktop app to generate (you can still edit text on any image).'
    : !installed.length ? 'Download a model first.'
    : !model ? 'Choose a model.'
    : !engineReady ? 'Install the image engine in Models ▸ Environment.'
    : !brief.trim() ? 'Describe the picture you want.'
    : '';

  const submit = async () => {
    if (!model || blocker || gen.running) return;
    clearResults();
    try {
      const params: GenParams = { mode, prompt: built.prompt, negative: built.negative, width: genSize.width, height: genSize.height, steps, cfg, sampler, seed: randomSeed ? -1 : seed, count, ...qualityParams(realism, mode) };
      if (mode === 'edit') params.refImages = await Promise.all(chars.map(c => limitSize(c.dataUrl, 1536)));
      awaiting.current = true;
      setCandidates([]);
      await generate(model.id, params);
    } catch (e) { awaiting.current = false; toast(e instanceof Error ? e.message : 'Could not prepare the images.', 'error'); }
  };

  useEffect(() => {
    if (!active) return;
    const h = (e: KeyboardEvent) => { if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') void submit(); };
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  });

  useEffect(() => {
    if (!gen.running) return;
    const t = setInterval(() => setElapsed(Math.round((Date.now() - (gen.startedAt || Date.now())) / 1000)), 500);
    return () => clearInterval(t);
  }, [gen.running, gen.startedAt]);

  /* ----- save / export ----- */
  const [ocr, setOcr] = useState<{ busy: boolean; report?: OcrReport; confidence?: number; error?: string; note?: string; how?: PrepName | 'original' }>({ busy: false });
  useEffect(() => { setOcr({ busy: false }); }, [bg.image, textMode]);   // a result belongs to one picture
  const checkSpelling = async () => {
    if (!studio || !bg.image) return;
    const texts = promptLayers.map(l => l.text).filter(t => t.trim());
    if (!texts.length) { setOcr({ busy: false, error: 'There is no text on the design to check.' }); return; }
    setOcr({ busy: true });
    const c = document.createElement('canvas'); c.width = bg.image.naturalWidth; c.height = bg.image.naturalHeight; const cx2 = c.getContext('2d'); cx2?.drawImage(bg.image, 0, 0);
    const lang = ocrLangFor(texts);
    const r = await studio.ocr.run({ dataUrl: c.toDataURL('image/png'), lang });
    if (!r.ok) { setOcr({ busy: false, error: r.error || 'The text check failed.' }); return; }
    let best = { report: checkText(texts, r.text || ''), confidence: r.confidence ?? 0, how: 'original' as PrepName | 'original' };
    // Not everything was found: try cleaned-up copies of the picture (noise, light-on-dark, uneven background) and keep the best reading.
    if (best.report.problems > 0 && cx2) {
      const src = cx2.getImageData(0, 0, c.width, c.height);
      for (const v of prepVariants({ data: src.data, width: c.width, height: c.height })) {
        setOcr({ busy: true, note: `Trying a cleaned-up copy (${PREP_LABEL[v.name]})…` });
        const vc = document.createElement('canvas'); vc.width = c.width; vc.height = c.height;
        vc.getContext('2d')?.putImageData(new ImageData(new Uint8ClampedArray(v.pixels.data), c.width, c.height), 0, 0);
        const vr = await studio.ocr.run({ dataUrl: vc.toDataURL('image/png'), lang });
        if (!vr.ok) continue;
        const rep = checkText(texts, vr.text || ''), conf = vr.confidence ?? 0;
        if (betterReading({ problems: rep.problems, confidence: conf }, { problems: best.report.problems, confidence: best.confidence })) best = { report: rep, confidence: conf, how: v.name };
        if (best.report.problems === 0) break;
      }
    }
    setOcr({ busy: false, report: best.report, confidence: best.confidence, how: best.how });
  };
  const compose = () => renderToCanvas(bg.image, drawDoc, doc.width, doc.height);

  const ensureBackgroundId = async (): Promise<string | null> => {
    if (bg.id || !bg.image || !studio) return bg.id;
    const c = document.createElement('canvas');
    c.width = bg.image.naturalWidth; c.height = bg.image.naturalHeight;
    c.getContext('2d')?.drawImage(bg.image, 0, 0);
    const r = await studio.design.save({ dataUrl: c.toDataURL('image/png'), meta: { prompt: 'Background image (added from your computer)', modelName: 'Imported' } });
    if (r.ok && r.item) { setBg(b => ({ ...b, id: r.item!.id })); return r.item.id; }
    return null;
  };

  const [upOpen, setUpOpen] = useState(false);
  const saveToGallery = async () => {
    if (!studio || !bg.image) return;
    setSaving(true);
    try {
      const backgroundId = await ensureBackgroundId();
      const dataUrl = (await compose()).toDataURL('image/png');
      const m = bg.meta || {};
      const design: DesignMeta = { version: 1, backgroundId, textMode, doc };
      const r = await studio.design.save({ dataUrl, meta: { prompt: m.prompt || brief, negative: m.negative || '', modelId: m.modelId || model?.id || '', modelName: m.modelName || model?.name || 'Design', mode: m.mode || 'txt2img', seed: m.seed, steps: m.steps, cfg: m.cfg, sampler: m.sampler, refCount: chars.length, design } });
      if (r.ok) { toast('Saved to your gallery. Open it there any time to keep editing the text.', 'ok'); } else toast(r.error || 'Could not save.', 'error');
    } catch (e) { toast(e instanceof Error ? e.message : 'Could not save.', 'error'); } finally { setSaving(false); }
  };

  const exportFile = async (format: 'png' | 'jpeg') => {
    if (!bg.image) return;
    setSaving(true);
    try {
      const canvas = await compose();
      const name = `${fmt.id}-${Date.now().toString(36)}`;
      if (studio) {
        const r = await studio.design.export({ dataUrl: canvas.toDataURL('image/png'), defaultName: name, format, maxBytes: format === 'jpeg' && fmt.group === 'YouTube' && fmt.id.startsWith('yt-thumb') ? 1_950_000 : undefined });
        if (r.ok && r.path) toast(`Saved to ${r.path}${r.bytes ? ` (${(r.bytes / 1048576).toFixed(2)} MB)` : ''}`, 'ok'); else if (!r.ok) toast(r.error || 'Could not export.', 'error');
      } else {
        const blob: Blob | null = await new Promise(res => canvas.toBlob(res, format === 'jpeg' ? 'image/jpeg' : 'image/png', 0.92));
        if (blob) { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `${name}.${format === 'jpeg' ? 'jpg' : 'png'}`; a.click(); }
      }
    } catch (e) { toast(e instanceof Error ? e.message : 'Could not export.', 'error'); } finally { setSaving(false); }
  };

  const [bleedMm, setBleedMm] = useState(3);
  const [printColor, setPrintColor] = useState<'fogra' | 'custom' | 'none'>('fogra');
  const [customIcc, setCustomIcc] = useState<{ name: string; bytes: Uint8Array } | null>(null);
  const pickIcc = async (f: File | undefined) => {
    if (!f) return;
    try { const bytes = new Uint8Array(await f.arrayBuffer()); const info = await checkProfile(bytes); setCustomIcc({ name: info.description || f.name, bytes }); toast(`Using ${info.description || f.name} (${info.colorSpace}).`, 'ok'); }
    catch (e) { setCustomIcc(null); toast(e instanceof Error ? e.message : 'Could not read that profile.', 'error'); }
  };
  const zlibDeflate = async (data: Uint8Array): Promise<Uint8Array> => new Uint8Array(await new Response(new Blob([data as BlobPart]).stream().pipeThrough(new CompressionStream('deflate'))).arrayBuffer());
  const exportPrint = async (kind: 'pdf' | 'tiff') => {
    if (!bg.image || !fmt.dpi) return;
    setSaving(true);
    try {
      const canvas = await compose(); const dpi = fmt.dpi, b = mmToPx(Math.max(0, Math.min(10, bleedMm)), dpi);
      const px = canvas.getContext('2d')!.getImageData(0, 0, canvas.width, canvas.height);
      const big = addBleed({ data: px.data, width: px.width, height: px.height }, b);
      let bytes: Uint8Array, ext: string, mime: string, profName = '';
      let icc: Uint8Array | null = null, cmyk: Uint8Array | null = null;
      if (printColor !== 'none') {
        if (printColor === 'custom' && !customIcc) throw new Error('Choose a CMYK .icc profile first, or pick the bundled FOGRA39L profile.');
        icc = printColor === 'custom' ? customIcc!.bytes : await bundledProfile(); profName = printColor === 'custom' ? customIcc!.name : BUNDLED_PROFILE_NAME;
        cmyk = await convertToCmyk(big.data, icc);
      }
      if (kind === 'tiff') { bytes = encodeCmykTiff(big, dpi, cmyk && icc ? { cmyk, icc } : {}); ext = 'tif'; mime = 'image/tiff'; }
      else if (cmyk && icc) {
        bytes = encodePrintPdf({ jpeg: new Uint8Array(0), cmyk: { flate: await zlibDeflate(cmyk), icc }, trimW: px.width, trimH: px.height, bleed: b, dpi, marks: true }).bytes; ext = 'pdf'; mime = 'application/pdf';
      } else {
        const c = document.createElement('canvas'); c.width = big.width; c.height = big.height;
        c.getContext('2d')!.putImageData(new ImageData(new Uint8ClampedArray(big.data), big.width, big.height), 0, 0);
        const bin = atob(c.toDataURL('image/jpeg', 0.95).split(',')[1]), jpg = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) jpg[i] = bin.charCodeAt(i);
        bytes = encodePrintPdf({ jpeg: jpg, trimW: px.width, trimH: px.height, bleed: b, dpi, marks: true }).bytes; ext = 'pdf'; mime = 'application/pdf';
      }
      const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([bytes as BlobPart], { type: mime })); a.download = `${fmt.id}-${Date.now().toString(36)}.${ext}`; a.click();
      const how = cmyk ? `CMYK converted with ${profName} (relative colorimetric, black point compensation) and the profile is embedded.` : kind === 'pdf' ? 'RGB colours: no profile, convert at the print shop.' : 'Basic CMYK with no colour profile: colours will not match a press.';
      toast(`${kind === 'pdf' ? 'Print PDF' : 'CMYK TIFF'} saved: ${bleedMm} mm bleed${kind === 'pdf' ? ', crop marks, TrimBox/BleedBox set' : ''}. ${how}`, 'ok');
    } catch (e) { toast(e instanceof Error ? e.message : 'Could not write the print file.', 'error'); } finally { setSaving(false); }
  };

  const applyTemplate = (id: string) => {
    if (!id) return;
    if (doc.layers.some(l => l.text.trim()) && !window.confirm('Replace the current text layers with this template? The background picture is kept.')) return;
    try { const t = buildTemplate(id); setFormatId(t.formatId); setDoc(t.doc); setBrief(t.brief); setSelectedId(t.doc.layers[0]?.id ?? null); toast('Template loaded. Replace the sample text with your own, then generate or drop a background.', 'ok'); }
    catch (e) { toast(e instanceof Error ? e.message : 'Could not load the template.', 'error'); }
  };
  const loadExample = () => { const ex = exampleDoc(); setFormatId('yt-thumb'); setDoc(ex.doc); setBrief(ex.brief); setStyleId('health'); setSelectedId(ex.doc.layers[0].id); toast('Example loaded. Generate a background, or open any image and edit the text on it.', 'info'); };

  const sampling = gen.stage === 'sampling' && gen.total ? Math.round(((gen.step || 0) / gen.total) * 100) : 0;
  const bgAspect = bg.image ? bg.image.naturalWidth / bg.image.naturalHeight : 0;
  const shapeMismatch = bg.image ? Math.abs(Math.log(bgAspect / (doc.width / doc.height))) > 0.06 : false;
  const empty = installed.length === 0;
  const zoneText: Record<string, string> = { right: 'right half', left: 'left half', top: 'top', bottom: 'bottom', bands: 'top and bottom', center: 'centre', none: '' };

  return (
    <div className="h-full flex min-h-0">
      {/* ------------------------------- controls ------------------------------- */}
      <div className="w-[410px] shrink-0 border-r border-line/70 flex flex-col min-h-0">
        <div className="p-5 pb-3 shrink-0">
          <div className="grid grid-cols-2 gap-1 p-1 rounded-[14px] bg-inset border border-line/70">
            {([['design', '1 · Design'], ['text', '2 · Text']] as const).map(([id, label]) => (
              <button key={id} onClick={() => setPanel(id)} className={cx('py-2 rounded-[10px] text-xs font-semibold transition-colors', panel === id ? 'bg-accent text-[#080F1C]' : 'text-dim hover:text-ink')}>{label}</button>
            ))}
          </div>
        </div>

        <div className="flex-1 min-h-0 overflow-auto px-5 pb-4 space-y-4">
          {panel === 'design' && (
            <>
              <Field label="Template">
                <select aria-label="Template" data-testid="template-select" value="" onChange={e => applyTemplate(e.target.value)} className={inputCls}>
                  <option value="">Start from a template…</option>
                  {(['YouTube', 'Poster', 'Print', 'Social'] as const).map(g => <optgroup key={g} label={g}>{TEMPLATES.filter(t => t.group === g).map(t => <option key={t.id} value={t.id}>{t.name}{t.lang !== 'en' ? ` (${t.lang === 'ur' ? 'Urdu' : 'Arabic'}, right-to-left)` : ''}</option>)}</optgroup>)}
                </select>
              </Field>
              <Field label="Format" right={<button className="text-[11px] text-accent hover:underline" onClick={loadExample}>Load example</button>}>
                <select value={formatId} onChange={e => changeFormat(e.target.value)} className={inputCls}>
                  {(['YouTube', 'Poster', 'Print', 'Social', 'Banner'] as const).map(g => (
                    <optgroup key={g} label={g}>{FORMATS.filter(f => f.group === g).map(f => <option key={f.id} value={f.id}>{f.label} — {f.final[0]}×{f.final[1]}</option>)}</optgroup>
                  ))}
                </select>
                <div className="text-[11px] text-faint">{fmt.note}. The AI draws at {genSize.width}×{genSize.height} and the result is fitted to {doc.width}×{doc.height}.</div>
              </Field>

              <Field label="Describe the picture" hint="Describe the scene, people and objects — not the text. You add the text in step 2.">
                <textarea value={brief} onChange={e => setBrief(e.target.value)} rows={5} placeholder="A surprised woman pointing at a pile of fresh fruit, dark background with neon green glow…" className={cx(inputCls, 'resize-y leading-relaxed')} />
              </Field>

              <Field label="Look">
                <div className="grid grid-cols-4 gap-1">
                  {DESIGN_STYLES.map(s => (
                    <button key={s.id} onClick={() => setStyleId(s.id)} className={cx('py-1.5 px-1 rounded-[8px] text-[10px] font-semibold border', styleId === s.id ? 'bg-accent/10 border-accent/40 text-accent' : 'bg-raised border-line text-dim')}>{s.label}</button>
                  ))}
                </div>
              </Field>

              <Field label="How the text is made">
                <div className="grid grid-cols-2 gap-1 p-1 rounded-[12px] bg-inset border border-line/70">
                  {([['overlay', 'Sharp text (recommended)'], ['ai', 'Let the AI draw it']] as const).map(([id, label]) => (
                    <button key={id} onClick={() => setTextMode(id)} className={cx('py-1.5 rounded-[8px] text-[11px] font-semibold', textMode === id ? 'bg-raised text-accent' : 'text-faint')}>{label}</button>
                  ))}
                </div>
                <div className="text-[11px] text-faint leading-relaxed">
                  {textMode === 'overlay'
                    ? 'The AI paints the picture and leaves room for the text; the app then draws perfectly spelled, fully editable text in any language (Urdu, Hindi, Arabic, Chinese, English…).'
                    : 'The model draws the words inside the picture. Works for short English text on the larger models (Ovis-Image 7B, Apache-2.0, is best); it can misspell and cannot be edited afterwards. Urdu, Hindi, Arabic and Chinese text is still drawn by the app.'}
                </div>
                {routing.app.length > 0 && (
                  <div className="text-[11px] text-dim leading-relaxed rounded-[10px] border border-line/70 bg-inset p-2" data-testid="text-routing">
                    <b className="text-ink">{routing.app.length} text {routing.app.length === 1 ? 'layer is' : 'layers are'} {routing.scripts.join(', ')}.</b> The app draws {routing.app.length === 1 ? 'it' : 'them'} itself with its own fonts, spelled exactly and editable, on top of the picture from <i>any</i> model{textMode === 'ai' && routing.model.length > 0 ? `; the ${routing.model.length} English ${routing.model.length === 1 ? 'layer' : 'layers'} may be drawn by the model.` : '.'} Image models are not reliable at drawing these scripts.
                  </div>
                )}
                {textMode === 'ai' && (
                  <div className="space-y-1.5" data-testid="ocr-panel">
                    <button data-testid="ocr-run" disabled={!bg.image || ocr.busy} onClick={() => void checkSpelling()} className="w-full py-1.5 rounded-[8px] text-[11px] font-semibold border border-line bg-raised text-accent disabled:opacity-40">
                      {ocr.busy ? (ocr.note || 'Reading the picture…') : 'Check spelling in the picture (OCR)'}
                    </button>
                    {!bg.image && <div className="text-[11px] text-faint">Make the picture first, then check the words the AI drew.</div>}
                    {ocr.error && <div className="text-[11px] text-bad" data-testid="ocr-error">{ocr.error}</div>}
                    {ocr.report && (
                      <div className="rounded-[10px] border border-line/70 bg-inset p-2 space-y-1.5" data-testid="ocr-result">
                        <div className="text-[11px] text-dim">{ocr.report.problems === 0 ? `All ${ocr.report.checked} words were found in the picture.` : `${ocr.report.checked - ocr.report.problems} of ${ocr.report.checked} words found. Check the highlighted ones.`}</div>
                        {ocr.report.blocks.map((b, i) => (
                          <div key={i} className="flex flex-wrap gap-1">
                            {b.words.map((w, j) => <span key={j} data-state={w.state} title={w.state === 'ok' ? 'Found' : w.state === 'close' ? `Picture seems to say “${w.found}”` : 'Not found in the picture'} className={cx('px-1.5 py-0.5 rounded text-[11px] border', w.state === 'ok' ? 'border-line text-dim' : w.state === 'close' ? 'border-warn/50 text-warn' : 'border-bad/50 text-bad')}>{w.expected}{w.state === 'close' ? ` → ${w.found}` : ''}</span>)}
                          </div>
                        ))}
                        {ocr.how && ocr.how !== 'original' && <div className="text-[10px] text-faint" data-testid="ocr-how">Read from a cleaned-up copy: {PREP_LABEL[ocr.how]}.</div>}
                        <div className="text-[10px] text-faint leading-relaxed">Reading confidence {Math.round(ocr.confidence ?? 0)}%. Works well for clear English; Arabic and Urdu are read less reliably, and Hindi was only tested on large, clean lettering, and a recognition slip can look like a misspelling, so treat orange and red words as “look here”, not proof. Runs fully offline.</div>
                      </div>
                    )}
                  </div>
                )}
              </Field>

              <Field label="Model" right={<button className="text-[11px] text-accent hover:underline" onClick={() => setPage('models')}>Get more…</button>}>
                {empty ? (
                  <button onClick={() => setPage('models')} className="w-full rounded-[12px] border border-dashed border-accent/40 bg-accent/5 text-accent text-xs py-3">No models yet — download one →</button>
                ) : (
                  <select value={modelId} onChange={e => { setModelId(e.target.value); void patchSettings({ lastModelId: e.target.value }); }} className={inputCls}>
                    {installed.map(m => <option key={m.id} value={m.id}>{m.name}</option>)}
                  </select>
                )}
              </Field>

              <Field label="Person / character / reference photos" hint={canEdit ? 'The first photo is the main character: the model keeps their face, hair and clothes. Extra photos can be props or style references.' : 'The selected model cannot use reference photos. Choose a FLUX.2 [klein] model.'}>
                <div className={cx(!canEdit && 'opacity-40 pointer-events-none')} {...(!canEdit ? { inert: true, 'aria-disabled': true } : {})}>
                  <ImageInput images={chars} max={4} onChange={setChars} label="Drop a photo of the person (optional)" />
                </div>
              </Field>

              <Field label="Quality">
                <div className="grid grid-cols-4 gap-1">
                  {QUALITY.map(([b, label]) => (
                    <button key={b} onClick={() => setQuality(b)} className={cx('py-1.5 rounded-[8px] text-[11px] font-semibold border', quality === b ? 'bg-accent/10 border-accent/40 text-accent' : 'bg-raised border-line text-dim')}>{label}</button>
                  ))}
                </div>
                {megapixels > 1.7 && <div className="text-[11px] text-[#FFB547]">Large images need much more memory and time. Use "Low memory" in Models ▸ Environment if generation fails.</div>}
              </Field>

              <Field label="Variations">
                <div className="grid grid-cols-4 gap-1">
                  {[1, 2, 3, 4].map(n => <button key={n} onClick={() => setCount(n)} className={cx('py-1.5 rounded-[8px] text-xs font-semibold border', count === n ? 'bg-accent/10 border-accent/40 text-accent' : 'bg-raised border-line text-dim')}>{n}</button>)}
                </div>
              </Field>

              <details className="rounded-[14px] bg-inset border border-line/70 p-3">
                <summary className="cursor-pointer text-xs font-semibold text-dim">Or use your own picture as the background</summary>
                <div className="pt-3"><ImageInput images={ownBg} max={1} onChange={setOwnBg} label="Drop a background image" /></div>
              </details>

              <details className="rounded-[14px] bg-inset border border-line/70 p-3">
                <summary className="cursor-pointer text-xs font-semibold text-dim">Advanced and the exact prompt</summary>
                <div className="space-y-3 pt-3">
                  <Field label="Steps"><Slider value={steps} min={1} max={60} step={1} onChange={setSteps} /></Field>
                  <Field label="Guidance (CFG)"><Slider value={cfg} min={0} max={15} step={0.5} onChange={setCfg} format={v => v.toFixed(1)} /></Field>
                  <Field label="Sampler"><select value={sampler} onChange={e => setSampler(e.target.value)} className={inputCls}>{SAMPLERS.map(s => <option key={s}>{s}</option>)}</select></Field>
                  <QualityControls model={model} width={genSize.width} height={genSize.height} mode={mode} steps={steps} cfg={cfg} sampler={sampler} quality={realism} onQuality={setRealism} onPreset={v => { setSteps(v.steps); setCfg(v.cfg); setSampler(v.sampler); setRealism(v.quality); }} />
                  <Field label="Seed" right={<label className="flex items-center gap-1.5 text-[11px] text-dim"><input type="checkbox" checked={randomSeed} onChange={e => setRandomSeed(e.target.checked)} className="accent-accent" />Random</label>}>
                    <input type="number" value={seed} min={0} disabled={randomSeed} onChange={e => setSeed(Math.max(0, Math.trunc(Number(e.target.value) || 0)))} className={cx(inputCls, randomSeed && 'opacity-40')} />
                  </Field>
                  <Field label="Prompt sent to the model" hint={built.zone !== 'none' ? `Text sits in the ${zoneText[built.zone]}, so the model is told to leave that area calm.` : undefined}>
                    <textarea readOnly value={built.prompt} rows={7} className={cx(inputCls, 'text-[11px] leading-relaxed text-dim')} />
                  </Field>
                </div>
              </details>
            </>
          )}

          {panel === 'text' && (
            <>
              <div className="space-y-2">
                <div className="flex items-center justify-between"><div className="text-[11px] font-semibold uppercase tracking-wide text-dim">Text layers</div></div>
                {doc.layers.length === 0 && <div className="text-xs text-faint">No text yet. Add a title below.</div>}
                <div className="space-y-1">
                  {doc.layers.map(l => (
                    <div key={l.id} onClick={() => setSelectedId(l.id)} className={cx('flex items-center gap-2 rounded-[10px] border px-2 py-1.5 cursor-pointer', selectedId === l.id ? 'bg-accent/10 border-accent/40' : 'bg-inset border-line/70 hover:border-line')}>
                      <button onClick={e => { e.stopPropagation(); patchLayer(l.id, { visible: !l.visible }); }} className={cx('w-6 text-center text-sm', l.visible ? 'text-accent' : 'text-[#4A5F82]')} title={l.visible ? 'Hide' : 'Show'} aria-label={l.visible ? 'Hide layer' : 'Show layer'}>{l.visible ? '◉' : '○'}</button>
                      <Chip>{ROLE_LABEL[l.role]}</Chip>
                      <div dir="auto" className="flex-1 min-w-0 truncate text-xs text-ink">{stripMarkup(l.text) || '(empty)'}</div>
                      <button onClick={e => { e.stopPropagation(); moveLayer(l.id, -1); }} className="text-faint hover:text-ink text-xs px-1" title="Send backward" aria-label="Move layer down">▼</button>
                      <button onClick={e => { e.stopPropagation(); moveLayer(l.id, 1); }} className="text-faint hover:text-ink text-xs px-1" title="Bring forward" aria-label="Move layer up">▲</button>
                      <button onClick={e => { e.stopPropagation(); duplicateLayer(l.id); }} className="text-faint hover:text-ink text-xs px-1" title="Duplicate" aria-label="Duplicate layer">⧉</button>
                      <button onClick={e => { e.stopPropagation(); removeLayer(l.id); }} className="text-faint hover:text-[#FF5C70] text-xs px-1" title="Delete" aria-label="Delete layer">✕</button>
                    </div>
                  ))}
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {(['title', 'subtitle', 'badge', 'footer', 'custom'] as const).map(r => <Button key={r} size="sm" onClick={() => addLayer(r)}>+ {ROLE_LABEL[r]}</Button>)}
                </div>
              </div>

              <BrandKitPanel kit={kit} setKit={setKit} layers={doc.layers} selected={selected} onLayers={ls => setDoc(d => ({ ...d, layers: ls }))} onToast={m => toast(m)} docLogo={doc.logo} onDocLogo={l => setDoc(d => { const { logo: _o, ...rest } = d; void _o; return l ? { ...rest, logo: l } : rest; })} />

              {selected ? (
                <TextInspector layer={selected} bg={bg.image} docW={doc.width} docH={doc.height} onPatch={p => patchLayer(selected.id, p)} onFx={p => patchFx(selected.id, p)} onReplace={replaceLayer} />
              ) : (
                <div className="text-xs text-faint">Select a text layer (here, or by clicking it on the preview) to edit it.</div>
              )}

              <details className="rounded-[14px] bg-inset border border-line/70 p-3">
                <summary className="cursor-pointer text-xs font-semibold text-dim">Readability overlay (darken behind the text)</summary>
                <div className="space-y-3 pt-3">
                  <div className="grid grid-cols-3 gap-1">
                    {([['none', 'Off'], ['left', 'Left'], ['right', 'Right'], ['top', 'Top'], ['bottom', 'Bottom'], ['all', 'All']] as const).map(([id, label]) => (
                      <button key={id} onClick={() => setDoc(d => ({ ...d, scrim: { ...d.scrim, side: id } }))} className={cx('py-1.5 rounded-[8px] text-[11px] font-semibold border', doc.scrim.side === id ? 'bg-accent/10 border-accent/40 text-accent' : 'bg-raised border-line text-dim')}>{label}</button>
                    ))}
                  </div>
                  {doc.scrim.side !== 'none' && <Field label="Strength"><Slider value={doc.scrim.strength} min={0.05} max={1} step={0.05} onChange={v => setDoc(d => ({ ...d, scrim: { ...d.scrim, strength: v } }))} format={v => `${Math.round(v * 100)}%`} /></Field>}
                </div>
              </details>

              <details className="rounded-[14px] bg-inset border border-line/70 p-3">
                <summary className="cursor-pointer text-xs font-semibold text-dim">Your fonts</summary>
                <div className="space-y-2 pt-3">
                  <div className="text-[11px] text-faint leading-relaxed">Add any .ttf / .otf / .woff2 file (for example Jameel Noori Nastaleeq for Urdu). It then appears in the Font menu. Chinese, Japanese and Korean use the fonts already installed on your PC.</div>
                  {userFonts.map(f => (
                    <div key={f.file} className="flex items-center gap-2 text-xs text-ink"><span className={cx('flex-1 truncate', badFonts.includes(f.file) && 'text-[#FF9AA6] line-through')}>{f.family}</span>{badFonts.includes(f.file) && <span className="text-[10px] text-[#FF5C70]" title="This file could not be loaded">unsupported</span>}<button className="text-[#FF5C70] text-[11px]" onClick={() => void removeFont(f)}>Remove</button></div>
                  ))}
                  <div className="flex flex-wrap gap-2">
                    <Button size="sm" onClick={() => void addFonts()} disabled={!studio}>Add font file…</Button>
                    <Button size="sm" onClick={() => void removeBadFonts()} disabled={!studio || !badFonts.length} title="Removes fonts that could not be loaded (broken, renamed or not real font files)">Remove unsupported{badFonts.length ? ` (${badFonts.length})` : ''}</Button>
                    <Button size="sm" variant="danger" onClick={() => void clearFonts()} disabled={!studio || !userFonts.length}>Clear all</Button>
                  </div>
                </div>
              </details>
            </>
          )}
        </div>

        {/* generate */}
        <div className="shrink-0 p-5 pt-3 border-t border-line/70 bg-base">
          {panel === 'design' ? (
            gen.running ? (
              <Button variant="danger" size="lg" className="w-full" onClick={cancelGeneration}>Cancel</Button>
            ) : (
              <Button variant="primary" size="lg" className="w-full" disabled={Boolean(blocker)} onClick={() => void submit()} title={blocker || 'Ctrl+Enter'}>
                {count > 1 ? `Generate ${count} backgrounds` : 'Generate background'}
              </Button>
            )
          ) : (
            <Button variant="primary" size="lg" className="w-full" onClick={() => setPanel('design')}>← Back to the picture</Button>
          )}
          {panel === 'design' && blocker && !gen.running && <div className="text-[11px] text-faint text-center pt-1.5">{blocker}</div>}
        </div>
      </div>

      {/* -------------------------------- stage --------------------------------- */}
      <div className="flex-1 min-w-0 min-h-0 flex flex-col px-5 pt-4 pb-3 gap-2.5 overflow-hidden">
        <div className="shrink-0 space-y-2.5 max-h-[40%] overflow-auto empty:hidden">
        {!engineReady && studio && (
          <Card className="p-4 flex items-center gap-4 border-[#FFB547]/30 bg-[#FFB547]/[0.06]">
            <div className="flex-1 text-xs text-ink"><b>The image engine is not installed.</b> It is a small one-time download that does the actual drawing.</div>
            <Button variant="warn" size="sm" onClick={() => setPage('settings')}>Install engine</Button>
          </Card>
        )}

        {gen.running && (
          <Card className="p-4 space-y-2.5">
            <div className="flex items-center justify-between gap-3">
              <div className="text-sm font-semibold text-ink">{STAGE_TEXT[gen.stage] || 'Working…'}{gen.stage === 'sampling' && gen.total ? ` ${gen.step || 0} / ${gen.total}` : ''}</div>
              <div className="text-xs text-dim">{formatDuration(elapsed)}{gen.etaSeconds != null && gen.stage === 'sampling' ? ` · ~${formatDuration(gen.etaSeconds)} left` : ''}</div>
            </div>
            <ProgressBar percent={gen.stage === 'sampling' ? sampling : gen.stage === 'decoding' ? 98 : 4} busy={gen.stage !== 'sampling'} />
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

        <div className="flex items-center justify-between gap-3 flex-wrap">
          <div className="flex items-center gap-1.5 flex-wrap">
            <Chip tone="accent">{fmt.label}</Chip>
            <Chip>{doc.width}×{doc.height}</Chip>
            {textMode === 'ai' && <Chip tone="warn">AI draws Latin text</Chip>}
          </div>
          <div className="flex items-center gap-1.5">
            <label className="flex items-center gap-1.5 text-[11px] text-dim">Export width
              <input type="number" min={256} max={6000} value={doc.width} onChange={e => { const w = Math.max(256, Math.min(6000, Math.trunc(Number(e.target.value) || fmt.final[0]))); setDoc(d => ({ ...d, width: w, height: Math.round(w * fmt.final[1] / fmt.final[0]) })); }} className={cx(inputCls, '!w-24 !py-1 text-xs')} />
            </label>
          </div>
        </div>
        </div>
        <div data-testid="design-canvas-drop" className="flex-1 min-h-0 flex flex-col" onDragOver={e => { if (hasGalleryDrag(e.dataTransfer)) { e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; } }}
          onDrop={e => { const g = readGalleryDrag(e.dataTransfer); if (g) { e.preventDefault(); void useBackground(g.item ?? ({ id: g.id, prompt: g.prompt } as GalleryItem)); } }}>
          <DesignCanvas guides={guides} doc={drawDoc} bg={bg.image} selectedId={selectedId} fontsVersion={fontsVersion} busy={gen.running}
            onSelect={id => { setSelectedId(id); if (id) setPanel('text'); }} onPatch={patchLayer} />
        </div>
        <div className="shrink-0 space-y-2 max-h-[34%] overflow-auto">
        {!bg.image && !gen.running && (
          <div className="text-center text-xs text-faint">
            {empty ? 'Download a model to generate pictures, or ' : 'Press Generate background, or '}
            <button className="text-accent hover:underline" onClick={() => setPanel('design')}>drop your own picture</button>. The text editor below works on any image.
          </div>
        )}
        {shapeMismatch && <div className="text-[11px] text-[#FFB547] text-center">This background has a different shape from the chosen format, so its edges are cropped. Generate again for a perfect fit.</div>}

        <div className="flex items-center justify-center gap-2 flex-wrap">
          <Button variant="primary" size="sm" disabled={!bg.image || saving || !studio} onClick={() => void saveToGallery()} title={studio ? 'Saves the finished design (and keeps the text editable) in your gallery' : 'Open the desktop app to save to the gallery'}>Save to gallery</Button>
          <select aria-label="Guides" data-testid="guides-select" value={guides} onChange={e => { const v = e.target.value as GuideMode; setGuides(v); try { localStorage.setItem('studio.designGuides', v); } catch { /* storage blocked */ } }} title="Guides are only shown here, never exported. The safe margin is 5 % of each side (a general rule of thumb, not a platform rule)" className="rounded-lg bg-inset border border-line/70 px-2 py-1 text-xs"><option value="off">Guides: off</option><option value="safe">Safe margin</option><option value="thirds">Thirds</option><option value="both">Margin + thirds</option></select>
          <Button size="sm" disabled={!bg.image || saving} onClick={() => void exportFile('png')}>Export PNG</Button>
          <Button size="sm" disabled={!bg.image || saving || !studio} onClick={() => setUpOpen(true)} title="Make the finished design larger (2×–8×) and save it to your gallery">Upscale…</Button>
          <Button size="sm" disabled={!bg.image || saving} onClick={() => void exportFile('jpeg')} title={fmt.id.startsWith('yt-thumb') ? 'Compressed to stay under YouTube’s 2 MB limit' : 'Smaller file'}>Export JPG</Button>
          {fmt.dpi && (<>
            <label className="flex items-center gap-1 text-[11px] text-dim">Bleed <input type="number" min={0} max={10} step={0.5} aria-label="Bleed in millimetres" data-testid="bleed-mm" value={bleedMm} onChange={e => setBleedMm(Number(e.target.value) || 0)} className="w-14 rounded-[8px] bg-inset border border-line px-1.5 py-1 text-xs" /> mm</label>
            <Button size="sm" data-testid="print-pdf" disabled={!bg.image || saving} onClick={() => void exportPrint('pdf')} title="PDF with bleed, crop marks and TrimBox/BleedBox. CMYK with the chosen profile (RGB if no profile).">Print PDF…</Button>
            <Button size="sm" data-testid="print-tiff" disabled={!bg.image || saving} onClick={() => void exportPrint('tiff')} title="CMYK TIFF with bleed, converted with the chosen profile and carrying it inside the file.">CMYK TIFF…</Button>
            <select aria-label="Print colour profile" data-testid="print-profile" value={printColor} onChange={e => setPrintColor(e.target.value as 'fogra' | 'custom' | 'none')} className="rounded-[8px] bg-raised border border-line text-[11px] px-1.5 py-1 text-dim" title="How RGB is converted to CMYK. Check with your printer which profile they want.">
              <option value="fogra">Press profile: {BUNDLED_PROFILE_NAME} (bundled)</option>
              <option value="custom">Press profile: my .icc file…</option>
              <option value="none">No profile (PDF stays RGB, TIFF basic CMYK)</option>
            </select>
            {printColor === 'custom' && <label className="text-[11px] text-dim flex items-center gap-1">{customIcc ? customIcc.name : 'no file'}<input type="file" accept=".icc,.icm" data-testid="icc-file" aria-label="CMYK ICC profile file" onChange={e => void pickIcc(e.target.files?.[0])} className="w-40 text-[10px]" /></label>}
          </>)}
        </div>

        {candidates.length > 1 && (
          <div className="space-y-2">
            <div className="text-[11px] font-semibold uppercase tracking-wide text-faint">Backgrounds — click to use</div>
            <div className="flex gap-2 overflow-x-auto pb-1">
              {candidates.map((c, i) => (
                <button key={c.id} onClick={() => void useBackground(c)} onDoubleClick={() => setViewer({ items: candidates, index: i })} className={cx('shrink-0 h-24 rounded-[12px] overflow-hidden bg-black border', bg.id === c.id ? 'border-accent' : 'border-line/70 hover:border-accent/50')}>
                  <img src={imageUrl(c.id, 'thumb')} alt={`Background ${i + 1}`} className="h-full w-auto object-cover" />
                </button>
              ))}
            </div>
          </div>
        )}
        </div>
        <div className="shrink-0 rounded-[12px] border border-line-soft bg-panel/60" data-testid="design-gallery" data-folded={galFolded ? '1' : '0'}>
          <div className="flex items-center gap-2 px-2 h-7 cursor-pointer select-none" onDoubleClick={() => toggleGal()}>
            <button data-testid="design-gallery-toggle" aria-expanded={!galFolded} aria-label={galFolded ? 'Expand gallery' : 'Collapse gallery'} onClick={() => toggleGal()} className="text-dim hover:text-ink text-xs w-5">{galFolded ? '▸' : '▾'}</button>
            {galFolded
              ? <span className="text-[11px] font-semibold uppercase tracking-wide text-faint">Gallery</span>
              : <span className="text-[10px] text-faint truncate">Click a picture, or drag it onto the canvas, to use it as the background.</span>}
          </div>
          {!galFolded && <div className="px-1.5 pb-1.5"><GalleryStrip action="Use as background" tile={84} onPick={i => void useBackground(i)} /></div>}
        </div>
      </div>
      <UpscaleDialog open={upOpen} onClose={() => setUpOpen(false)} getDataUrl={async () => (await compose()).toDataURL('image/png')} size={{ width: doc.width, height: doc.height }} />
      {viewer && <Lightbox items={viewer.items} index={viewer.index} onIndex={i => setViewer(v => (v ? { ...v, index: i } : v))} onClose={() => setViewer(null)} />}
    </div>
  );
};
