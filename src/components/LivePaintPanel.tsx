import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Button, inputCls, cx } from './ui';
import { useStudio } from '../state/StudioContext';
import { studio, imageUrl } from '../services/studio';
import { loadImage } from '../utils/images';
import { createLiveRunner, type LiveRunner } from '../services/liveRunner';
import type { EditorController } from '../editor/controller';
import type { CatalogModel } from '../types/studio';

/** Live painting: while "Live" is on, every pause in your painting sends a small copy of the picture through image-to-image and shows the result here.
 *  It is a repeated image-to-image pass, not a special real-time mode: it only feels live with a fast model on a good GPU. */
export const liveSize = (w: number, h: number, longSide: number): { width: number; height: number } => {
  const k = longSide / Math.max(w, h), r = (v: number) => Math.min(1024, Math.max(256, Math.round((v * k) / 64) * 64)); return { width: r(w), height: r(h) };
};
const FAST = /klein|turbo|schnell|lightning|lcm/i;
const pickModel = (models: CatalogModel[]) => { const ok = models.filter(m => m.state === 'installed' && m.tasks.includes('img2img')); return ok.find(m => FAST.test(m.name)) || ok[0]; };

export const LivePaintPanel: React.FC<{ ctl: EditorController; onClose: () => void }> = ({ ctl, onClose }) => {
  const { models, toast } = useStudio();
  const installed = useMemo(() => models.filter(m => m.state === 'installed' && m.tasks.includes('img2img')), [models]);
  const [modelId, setModelId] = useState(() => pickModel(models)?.id || '');
  const [prompt, setPrompt] = useState('');
  const [strength, setStrength] = useState(0.55);
  const [side, setSide] = useState(512);
  const [seed, setSeed] = useState(1234);
  const [live, setLive] = useState(false);
  const [status, setStatus] = useState('Off');
  const [shown, setShown] = useState<{ id: string; url: string } | null>(null);
  const [runs, setRuns] = useState(0);
  const model = installed.find(m => m.id === modelId) || installed[0];
  const cfg = useRef({ model, prompt, strength, side, seed }); cfg.current = { model, prompt, strength, side, seed };
  const runner = useRef<LiveRunner | null>(null);
  const kept = useRef(new Set<string>()), lastId = useRef<string | null>(null);

  const once = async () => {
    const c = cfg.current; if (!studio || !c.model) return; if (!c.prompt.trim()) { setStatus('Type what the picture should become.'); return; }
    const doc = ctl.doc, flat = doc.flatten(false), { width, height } = liveSize(doc.w, doc.h, c.side);
    const small = document.createElement('canvas'); small.width = width; small.height = height; small.getContext('2d')!.drawImage(flat, 0, 0, width, height);
    setStatus('Painting…'); const t0 = Date.now();
    const r = await studio.generate.start({ modelId: c.model.id, params: { mode: 'img2img', prompt: c.prompt.trim(), negative: '', width, height, steps: c.model.defaults.steps, cfg: c.model.defaults.cfg, sampler: c.model.defaults.sampler, seed: c.seed, count: 1, strength: c.strength, initImage: small.toDataURL('image/png') } });
    if (r.cancelled) { setStatus('Stopped'); return; }
    if (!r.ok || !r.items?.length) { setStatus(r.error || 'The model returned no picture.'); throw new Error(r.error || 'no picture'); }
    const id = r.items[0].id;
    if (lastId.current && !kept.current.has(lastId.current)) void studio.gallery.remove({ ids: [lastId.current] });   // keep the gallery clean: only the newest live result stays (unless you keep it)
    lastId.current = id; setShown({ id, url: imageUrl(id) }); setRuns(n => n + 1); setStatus(`Updated in ${((Date.now() - t0) / 1000).toFixed(1)} s`);
  };
  const onceRef = useRef(once); onceRef.current = once;

  useEffect(() => {
    if (!live) { setStatus(s => (s === 'Painting…' ? s : 'Off')); return; }
    const rn = createLiveRunner({ delayMs: 900, run: () => onceRef.current(), onError: e => toast(e instanceof Error ? e.message : 'Live painting failed.', 'error') });
    runner.current = rn; let last = ctl.doc.version, doc = ctl.doc; setStatus('Waiting for you to paint…');
    const off = ctl.subscribe(() => { if (ctl.doc !== doc) { doc = ctl.doc; last = doc.version; rn.poke(); return; } if (doc.version !== last) { last = doc.version; rn.poke(); } });
    rn.poke();
    return () => { off(); rn.stop(); runner.current = null; void studio?.generate.cancel(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [live]);
  useEffect(() => { runner.current?.poke(); }, [prompt, strength, side, seed, modelId]);
  useEffect(() => () => { if (lastId.current && !kept.current.has(lastId.current)) void studio?.gallery.remove({ ids: [lastId.current] }); }, []);

  const keep = () => { if (lastId.current) { kept.current.add(lastId.current); toast('Kept in your gallery.', 'ok'); } };
  const addLayer = async () => {
    if (!shown) return; kept.current.add(shown.id);
    try { const img = await loadImage(shown.url); const c = document.createElement('canvas'); c.width = ctl.doc.w; c.height = ctl.doc.h; c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height); ctl.change(() => { ctl.doc.addImage(c, 'Live paint', 'image', true); }, 'Live paint result'); toast('Added as a new layer.', 'ok'); }
    catch (e) { toast(e instanceof Error ? e.message : 'Could not add the layer.', 'error'); }
  };
  const blocker = !studio ? 'Needs the desktop app.' : !installed.length ? 'Needs an installed image-to-image model (a fast one such as FLUX.2 klein is best).' : '';

  return (
    <div className="fixed right-4 bottom-4 z-40 w-[340px] rounded-[14px] bg-panel border border-line shadow-2xl p-3 space-y-2.5" role="dialog" aria-label="Live painting" data-testid="live-panel">
      <div className="flex items-center justify-between"><div className="text-xs font-semibold">Live painting</div><button aria-label="Close live painting" onClick={onClose} className="text-faint hover:text-ink text-lg leading-none">×</button></div>
      {blocker ? <div className="text-[11px] text-dim">{blocker}</div> : (<>
        <select aria-label="Model" data-testid="live-model" value={model?.id || ''} onChange={e => setModelId(e.target.value)} className={inputCls}>{installed.map(m => <option key={m.id} value={m.id}>{m.name}{FAST.test(m.name) ? ' (fast)' : ''}</option>)}</select>
        <textarea data-testid="live-prompt" value={prompt} onChange={e => setPrompt(e.target.value)} rows={2} placeholder="What should the picture look like?" className={cx(inputCls, 'text-xs')} />
        <div className="grid grid-cols-2 gap-2 text-[11px] text-faint">
          <label>Change {Math.round(strength * 100)}%<input type="range" min={0.2} max={0.9} step={0.05} value={strength} onChange={e => setStrength(Number(e.target.value))} className="w-full" /></label>
          <label>Size<select data-testid="live-size" value={side} onChange={e => setSide(Number(e.target.value))} className={cx(inputCls, 'mt-0.5')}>{[384, 512, 768].map(s => <option key={s} value={s}>{s}px long side</option>)}</select></label>
        </div>
        <div className="flex gap-1.5 items-center">
          <Button size="sm" variant={live ? 'primary' : undefined} data-testid="live-toggle" onClick={() => setLive(v => !v)}>{live ? 'Live: on' : 'Live: off'}</Button>
          <Button size="sm" data-testid="live-now" onClick={() => { if (runner.current) runner.current.runNow(); else void once().catch(e => toast(e instanceof Error ? e.message : 'Failed.', 'error')); }}>Update now</Button>
          <Button size="sm" data-testid="live-seed" onClick={() => setSeed(Math.floor(Math.random() * 1e9))} title="A fixed seed keeps the result steady while you paint. Change it for a different variation.">New seed</Button>
        </div>
        <div className="text-[11px] text-dim" data-testid="live-status">{status}{runs ? ` · ${runs} update${runs > 1 ? 's' : ''}` : ''}</div>
        {shown && <div className="space-y-1.5"><img data-testid="live-result" src={shown.url} alt="Live result" className="w-full rounded-[10px] border border-line/70" />
          <div className="flex gap-1.5"><Button size="sm" data-testid="live-layer" onClick={() => void addLayer()}>Add as layer</Button><Button size="sm" data-testid="live-keep" onClick={keep}>Keep in gallery</Button></div></div>}
        <div className="text-[10px] text-faint leading-relaxed">Each pause in painting sends a small copy of your picture through image-to-image. A slow model means seconds per update. Only the newest result stays in your gallery unless you keep it.</div>
      </>)}
    </div>
  );
};
