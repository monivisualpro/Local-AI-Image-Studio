import React, { useEffect, useMemo, useRef, useState } from 'react';
import type { EditorController } from '../../editor/controller';
import { makeCanvas } from '../../editor/doc';
import { studio } from '../../services/studio';
import { useStudio } from '../../state/StudioContext';
import { ui } from '../../editor/uiState';
import { useVision } from '../../state/useVision';
import { applyDepthEdit, depthBlur, depthFog, depthGrade, depthHistogram, depthMask, depthMetadata, depthMetadataFields, falseColor, grayToRgba, NEUTRAL_EDIT, normalize, toGray16, toGray8, type DepthEdit, type DepthMap } from '../../editor/depth';
import { DEPTH_MODEL_ID, DEPTH_RESOLUTIONS, DepthCancelled, estimateDepth, validateDepthModel } from '../../editor/depthEngine';
import { encodePng16Gray, encodeTiffGray16, browserDeflate } from '../../editor/encoders';
import { saveBytes, MIME } from '../../editor/exportImage';
import { Button, Chip, Modal, cx } from '../ui';

/** One depth session lives here so closing and reopening the panel keeps the result (it is not saved in the project file; "Send to layers" is how you keep it). */
interface Session { map: DepthMap; src: Uint8ClampedArray; w: number; h: number; resolution: number; seconds: number; docName: string; sha?: string }
let session: Session | null = null;
/** Set by the Editor page when a picture is sent here with "Generate depth map": the panel starts as soon as it can. */
let autoStart = false;
export const requestDepthAutoStart = () => { autoStart = true; };

const Sl: React.FC<{ label: string; value: number; min: number; max: number; step?: number; onChange: (v: number) => void; onCommit?: () => void; fmt?: (v: number) => string }> = ({ label, value, min, max, step = 1, onChange, onCommit, fmt }) => (
  <label className="flex items-center gap-2 text-[11px] text-dim"><span className="w-[84px] shrink-0">{label}</span>
    <input type="range" aria-label={label} min={min} max={max} step={step} value={value} onChange={e => onChange(Number(e.target.value))} onPointerUp={onCommit} onKeyUp={onCommit} className="flex-1 accent-[#247BFF]" />
    <span className="w-10 text-right font-mono text-ink">{fmt ? fmt(value) : value}</span></label>
);
const Sec: React.FC<{ title: string; children: React.ReactNode }> = ({ title, children }) => (<section className="space-y-1.5"><h4 className="text-[10px] uppercase tracking-wide text-faint font-semibold">{title}</h4>{children}</section>);
const hexRgb = (h: string): [number, number, number] => { const n = parseInt(h.slice(1), 16) || 0; return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };

function toCanvas(rgba: Uint8ClampedArray, w: number, h: number): HTMLCanvasElement { const c = makeCanvas(w, h); c.getContext('2d')!.putImageData(new ImageData(new Uint8ClampedArray(rgba), w, h), 0, 0); return c; }
function shrink(rgba: Uint8ClampedArray, w: number, h: number, max: number) {
  const k = Math.min(1, max / Math.max(w, h)); if (k === 1) return { rgba, w, h, k };
  const nw = Math.max(1, Math.round(w * k)), nh = Math.max(1, Math.round(h * k)), c = makeCanvas(nw, nh), x = c.getContext('2d')!; x.imageSmoothingQuality = 'high'; x.drawImage(toCanvas(rgba, w, h), 0, 0, nw, nh);
  return { rgba: x.getImageData(0, 0, nw, nh).data, w: nw, h: nh, k };
}
function shrinkMap(d: Float32Array, w: number, h: number, nw: number, nh: number): Float32Array { const o = new Float32Array(nw * nh); for (let y = 0; y < nh; y++) for (let x = 0; x < nw; x++) o[y * nw + x] = d[Math.min(h - 1, Math.floor(y * h / nh)) * w + Math.min(w - 1, Math.floor(x * w / nw))]; return o; }

type View = 'side' | 'depth' | 'source' | 'color' | 'fx';
type Fx = 'blur' | 'background' | 'foreground' | 'fog' | 'grade' | 'mask';

export const DepthPanel: React.FC<{ ctl: EditorController }> = ({ ctl }) => {
  const { toast, setPage } = useStudio();
  const v = useVision(), model = v.models.find(m => m.id === DEPTH_MODEL_ID);
  const [, bump] = useState(0), rerender = () => bump(n => n + 1);
  const [source, setSource] = useState<'composite' | 'layer'>('composite');
  const [res, setRes] = useState(518), [busy, setBusy] = useState(''), [pct, setPct] = useState(0), cancelRef = useRef(false);
  const [view, setView] = useState<View>('side');
  const [draft, setDraft] = useState<DepthEdit>(NEUTRAL_EDIT), [committed, setCommitted] = useState<DepthEdit>(NEUTRAL_EDIT), [undo, setUndo] = useState<DepthEdit[]>([]);
  const [info, setInfo] = useState(false), [check, setCheck] = useState('');
  const [fx, setFx] = useState<Fx>('blur'), [fp, setFp] = useState({ focus: 0.7, range: 0.12, radius: 10, density: 0.6, fog: '#cfd8e6', near: '#ffb070', far: '#5a78c8', strength: 0.5, from: 0.3, to: 0.7, feather: 0.08 });
  const wsFx = React.useSyncExternalStore(ui.subscribe, () => ui.get().depthFx);
  useEffect(() => { if (wsFx) { setFx(wsFx as Fx); setView('fx'); ui.set({ depthFx: null }); } }, [wsFx]);
  const S = session, cv = useRef<HTMLCanvasElement>(null), hist = useRef<HTMLCanvasElement>(null);

  const norm = useMemo(() => S ? normalize(S.map) : null, [S?.map]);
  const base = useMemo(() => (S && norm) ? applyDepthEdit(norm, S.w, S.h, { ...NEUTRAL_EDIT, blur: committed.blur, edgeSmooth: committed.edgeSmooth }, S.src) : null, [norm, committed.blur, committed.edgeSmooth, S]);
  const edited = useMemo(() => (S && base) ? applyDepthEdit(base, S.w, S.h, { ...draft, blur: 0, edgeSmooth: 0 }) : null, [base, draft.black, draft.white, draft.gamma, draft.contrast, draft.invert, S]);
  const sm = useMemo(() => S ? shrink(S.src, S.w, S.h, 480) : null, [S]);
  const dsm = useMemo(() => (S && sm && edited) ? shrinkMap(edited, S.w, S.h, sm.w, sm.h) : null, [S, sm, edited]);

  const fxPreview = useMemo(() => {
    if (view !== 'fx' || !sm || !dsm) return null;
    if (fx === 'blur' || fx === 'background' || fx === 'foreground') return depthBlur(sm.rgba, sm.w, sm.h, dsm, { focus: fp.focus, range: fp.range, maxRadius: Math.max(1, Math.round(fp.radius * sm.k)), mode: fx === 'blur' ? 'depth' : fx });
    if (fx === 'fog') return depthFog(sm.rgba, dsm, hexRgb(fp.fog), fp.density * 1.6);
    if (fx === 'grade') return depthGrade(sm.rgba, dsm, hexRgb(fp.near), hexRgb(fp.far), fp.strength);
    const m = depthMask(dsm, sm.w, sm.h, fp.from, fp.to, fp.feather), o = new Uint8ClampedArray(sm.rgba); for (let i = 0; i < m.data.length; i++) { const a = m.data[i] / 255; o[i * 4] = o[i * 4] * (1 - a * 0.6) + 255 * a * 0.6; o[i * 4 + 1] *= 1 - a * 0.6; o[i * 4 + 2] *= 1 - a * 0.6; }
    return o;
  }, [view, fx, fp, sm, dsm]);

  useEffect(() => {
    const c = cv.current; if (!c || !sm || !dsm) return; const x = c.getContext('2d')!, w = 232, h = Math.round(w * sm.h / sm.w);
    const side = view === 'side'; c.width = side ? w * 2 + 4 : w; c.height = h; x.fillStyle = '#080F1C'; x.fillRect(0, 0, c.width, c.height);
    const draw = (rgba: Uint8ClampedArray, ox: number) => x.drawImage(toCanvas(rgba, sm.w, sm.h), ox, 0, w, h);
    const grey = grayToRgba(toGray8(dsm));
    if (view === 'side') { draw(sm.rgba, 0); draw(grey, w + 4); } else if (view === 'depth') draw(grey, 0); else if (view === 'source') draw(sm.rgba, 0); else if (view === 'color') draw(falseColor(dsm), 0); else if (fxPreview) draw(fxPreview, 0);
  });
  useEffect(() => {
    const c = hist.current; if (!c || !edited) return; const x = c.getContext('2d')!, hh = depthHistogram(edited); x.clearRect(0, 0, c.width, c.height);
    const mx = Math.max(...Array.from(hh).slice(1, 255), 1); x.fillStyle = '#36C8FF'; for (let i = 0; i < 256; i++) { const bh = Math.min(1, hh[i] / mx) * c.height; x.fillRect(i * (c.width / 256), c.height - bh, Math.max(1, c.width / 256), bh); }
    x.fillStyle = '#247BFF'; x.fillRect(draft.black * c.width - 1, 0, 2, c.height); x.fillRect(draft.white * c.width - 1, 0, 2, c.height);
  });

  const grabSource = () => {
    if (!ctl.doc.layers.length) throw new Error('Open or create a picture first.');
    const L = ctl.doc.active; if (source === 'layer' && !L) throw new Error('Select a layer first.');
    const c = source === 'layer' && L ? ctl.doc.renderLayer(L, true) : ctl.recompose();
    return { c, d: c.getContext('2d')!.getImageData(0, 0, c.width, c.height) };
  };
  const generate = async () => {
    cancelRef.current = false; setBusy('Starting…'); setPct(2);
    try {
      const { d } = grabSource(), t0 = performance.now();
      const map = await estimateDepth({ data: d.data, width: d.width, height: d.height }, { resolution: res, onStage: (s, p) => { setBusy(s); setPct(p); }, cancelled: () => cancelRef.current });
      session = { map, src: new Uint8ClampedArray(d.data), w: d.width, h: d.height, resolution: res, seconds: (performance.now() - t0) / 1000, docName: ctl.doc.name, sha: model?.imported?.sha256 };
      setDraft(NEUTRAL_EDIT); setCommitted(NEUTRAL_EDIT); setUndo([]); setView('side'); toast('Depth map ready.', 'ok');
    } catch (e) { if (e instanceof DepthCancelled) toast('Depth estimation cancelled.', 'info'); else toast(e instanceof Error ? e.message : String(e), 'error'); }
    finally { setBusy(''); setPct(0); rerender(); }
  };
  const commit = (n: Partial<DepthEdit> = {}) => { const e = { ...draft, ...n }; if (JSON.stringify(e) !== JSON.stringify(committed)) setUndo(u => [...u.slice(-19), committed]); setDraft(e); setCommitted(e); };
  const upd = (n: Partial<DepthEdit>) => setDraft(d => ({ ...d, ...n }));
  const editsText = () => JSON.stringify({ ...draft, blur: committed.blur, edgeSmooth: committed.edgeSmooth });

  const addLayer = (rgba: Uint8ClampedArray, name: string) => ctl.change(() => { const c = toCanvas(rgba, ctl.doc.w, ctl.doc.h), N = ctl.doc.addImage(c, name, 'paint', false); N.cx = ctl.doc.w / 2; N.cy = ctl.doc.h / 2; ctl.doc.reorder(N.id, ctl.doc.layers.length); ctl.doc.activeId = N.id; }, name);
  const meta = () => ({ model: model?.name ?? 'Depth Anything V2 Small', sha256: S?.sha, date: new Date().toISOString(), normalization: 'min-max over the whole picture, 1 = nearest', edits: editsText() });
  const fname = () => `${(S?.docName || 'image').replace(/\.[a-z0-9]+$/i, '')}-depth`;
  const exp = async (kind: 'png8' | 'png16' | 'tif16' | 'color') => {
    if (!S || !edited) return;
    try {
      let bytes: Uint8Array, ext: string, suffix = '';
      if (kind === 'png16') { bytes = await encodePng16Gray(toGray16(edited), S.w, S.h, browserDeflate, depthMetadataFields(meta())); ext = 'png'; suffix = '-16bit'; }
      else if (kind === 'tif16') { bytes = encodeTiffGray16(toGray16(edited), S.w, S.h, depthMetadata(meta())); ext = 'tif'; suffix = '-16bit'; }
      else { const c = toCanvas(kind === 'color' ? falseColor(edited) : grayToRgba(toGray8(edited)), S.w, S.h); const b = await new Promise<Blob | null>(r => c.toBlob(r, 'image/png')); if (!b) throw new Error('PNG encoding failed.'); bytes = new Uint8Array(await b.arrayBuffer()); ext = 'png'; suffix = kind === 'color' ? '-falsecolor' : '-8bit'; }
      const r = await saveBytes(bytes, fname() + suffix, ext, MIME[ext]);
      if (r.ok) toast(`Saved ${r.path ?? 'file'}${kind === 'color' ? ' (false-colour picture for viewing only, not depth data)' : ''}.`, 'ok'); else if (r.error) toast(r.error, 'error');
    } catch (e) { toast(e instanceof Error ? e.message : String(e), 'error'); }
  };
  const toGallery = async () => {
    if (!S || !edited || !studio) { toast('Saving to the gallery needs the desktop app.', 'info'); return; }
    const r = await studio.editor.save({ dataUrl: toCanvas(grayToRgba(toGray8(edited)), S.w, S.h).toDataURL('image/png'), prompt: `Depth map (relative) of ${S.docName}` });
    toast(r.ok ? 'Saved to the gallery.' : r.error || 'Could not save.', r.ok ? 'ok' : 'error');
  };
  const fromLayer = () => {
    const L = ctl.doc.active; if (!L) { toast('Select a depth layer first.', 'info'); return; }
    const c = ctl.doc.renderLayer(L, true), d = c.getContext('2d')!.getImageData(0, 0, c.width, c.height), raw = new Float32Array(c.width * c.height);
    for (let i = 0; i < raw.length; i++) raw[i] = d.data[i * 4] / 255;
    const src = ctl.recompose().getContext('2d')!.getImageData(0, 0, c.width, c.height);
    session = { map: { w: c.width, h: c.height, raw, min: 0, max: 1 }, src: new Uint8ClampedArray(src.data), w: c.width, h: c.height, resolution: 0, seconds: 0, docName: ctl.doc.name };
    setDraft(NEUTRAL_EDIT); setCommitted(NEUTRAL_EDIT); setUndo([]); rerender(); toast('Loaded the active layer as a depth map (grayscale, bright = near).', 'ok');
  };
  const applyFx = () => {
    if (!S || !edited) return; const w = S.w, h = S.h;
    if (fx === 'mask') { const m = depthMask(edited, w, h, fp.from, fp.to, fp.feather); ctl.doc.setSelection(m); ctl.doc.commit('Selection from depth'); ctl.emit(); toast('Selection created from the depth range. Use Layer ▸ Add Mask from Selection to make a layer mask.', 'ok'); return; }
    const out = fx === 'fog' ? depthFog(S.src, edited, hexRgb(fp.fog), fp.density * 1.6) : fx === 'grade' ? depthGrade(S.src, edited, hexRgb(fp.near), hexRgb(fp.far), fp.strength) : depthBlur(S.src, w, h, edited, { focus: fp.focus, range: fp.range, maxRadius: fp.radius, mode: fx === 'blur' ? 'depth' : fx });
    const name = { blur: 'Depth blur', background: 'Background blur', foreground: 'Foreground blur', fog: 'Depth fog', grade: 'Depth colour grade' }[fx];
    addLayer(out, name); toast(`${name} added as a new layer. Delete or hide it to restore the original.`, 'ok');
  };

  const installed = model?.state === 'installed';
  useEffect(() => { if (autoStart && installed && !busy && ctl.doc.layers.length) { autoStart = false; void generate(); } }); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div className="p-3 space-y-3 text-[11px]" data-testid="depth-panel">
      <Sec title="Model">
        <div className="flex items-center gap-2"><div className="flex-1 text-ink font-semibold">Depth Anything V2 Small</div>{installed ? <Chip tone="good">Imported</Chip> : <Chip tone="warn">Not imported</Chip>}</div>
        <div className="text-dim">Relative depth, Apache-2.0 licence. Runs on this computer only. The Base and Large versions are CC-BY-NC-4.0 (non-commercial) and are not enabled.</div>
        <div className="flex gap-1.5 flex-wrap">
          <Button size="sm" onClick={() => setInfo(true)} data-testid="depth-details">Model details</Button>
          {!installed && <Button size="sm" variant="primary" onClick={() => setPage('models')}>Import in Models…</Button>}
          {installed && <Button size="sm" onClick={async () => { setCheck('Checking…'); try { const r = await validateDepthModel(); setCheck(`OK: input “${r.input}” ${r.inputDims.length ? `[${r.inputDims.join(', ')}]` : ''}, output “${r.output}”.`); } catch (e) { setCheck(e instanceof Error ? e.message : String(e)); } }}>Validate</Button>}
        </div>
        {check && <div className="text-dim break-words" data-testid="depth-check">{check}</div>}
      </Sec>

      <Sec title="Generate">
        <div className="grid grid-cols-[60px_minmax(0,1fr)] gap-x-2 gap-y-1.5 items-center">
          <span className="text-dim">Input</span>
          <select aria-label="Input" value={source} onChange={e => setSource(e.target.value as 'composite' | 'layer')} className="w-full min-w-0 rounded-md bg-inset border border-line-soft px-2 py-1 text-ink"><option value="composite">Visible picture</option><option value="layer">Selected layer only</option></select>
          <span className="text-dim">Device</span><select aria-label="Device" className="w-full min-w-0 rounded-md bg-inset border border-line-soft px-2 py-1 text-ink" value="cpu" onChange={() => undefined}><option value="cpu">CPU (WebAssembly)</option><option value="gpu" disabled>GPU: not available in this build</option></select>
          <span className="text-dim">Precision</span><select aria-label="Precision" disabled className="w-full min-w-0 rounded-md bg-inset border border-line-soft px-2 py-1 text-faint"><option>As stored in the model file</option></select>
          <span className="text-dim">Quality</span><select aria-label="Quality" value={res} onChange={e => setRes(Number(e.target.value))} className="w-full min-w-0 rounded-md bg-inset border border-line-soft px-2 py-1 text-ink">{DEPTH_RESOLUTIONS.map(r => <option key={r.v} value={r.v}>{r.label}</option>)}</select>
        </div>
        <div className="flex gap-1.5">
          <Button size="sm" variant="primary" disabled={!installed || Boolean(busy) || !ctl.doc.layers.length} onClick={() => void generate()} data-testid="depth-generate">Generate depth map</Button>
          {busy && <Button size="sm" variant="danger" onClick={() => { cancelRef.current = true; setBusy('Cancelling after the current step…'); }}>Cancel</Button>}
          <Button size="sm" onClick={fromLayer} title="Use the selected layer (grayscale, bright = near) as the depth map">Use layer as depth</Button>
        </div>
        {busy && <div><div className="h-1.5 rounded bg-inset overflow-hidden"><div className="h-full bg-brand" style={{ width: `${pct}%` }} /></div><div className="text-dim mt-1">{busy}</div></div>}
        {!installed && <div className="text-dim">Import the model first (Models page). Nothing is downloaded automatically because its checksum could not be verified for this build.</div>}
      </Sec>

      {S && edited && <>
        <Sec title="Depth map">
          <div className="flex gap-1 flex-wrap">{([['side', 'Side by side'], ['depth', 'Depth'], ['source', 'Source'], ['color', 'False colour'], ['fx', 'Effect preview']] as [View, string][]).map(([k, l]) => <button key={k} onClick={() => setView(k)} aria-pressed={view === k} data-view={k} className={cx('px-2 py-1 rounded-md border', view === k ? 'bg-brand/25 border-brand text-ink' : 'border-line-soft text-dim hover:text-ink')}>{l}</button>)}</div>
          <canvas ref={cv} className="w-full rounded border border-line-soft bg-base" data-testid="depth-canvas" />
          <div className="text-faint">{S.w} × {S.h}px · raw range {S.map.min.toFixed(3)} to {S.map.max.toFixed(3)} (relative, not metres){S.resolution ? ` · ${S.resolution}px model input · ${S.seconds.toFixed(1)}s` : ' · loaded from a layer'}. Bright = near.</div>
          <canvas ref={hist} width={232} height={44} className="w-full rounded bg-inset" aria-label="Depth histogram" />
        </Sec>
        <Sec title="Edit depth">
          <Sl label="Black point" value={draft.black} min={0} max={0.95} step={0.01} onChange={x => upd({ black: Math.min(x, draft.white - 0.02) })} onCommit={() => commit()} fmt={x => x.toFixed(2)} />
          <Sl label="White point" value={draft.white} min={0.05} max={1} step={0.01} onChange={x => upd({ white: Math.max(x, draft.black + 0.02) })} onCommit={() => commit()} fmt={x => x.toFixed(2)} />
          <Sl label="Gamma" value={draft.gamma} min={0.2} max={3} step={0.05} onChange={x => upd({ gamma: x })} onCommit={() => commit()} fmt={x => x.toFixed(2)} />
          <Sl label="Contrast" value={draft.contrast} min={-0.8} max={3} step={0.05} onChange={x => upd({ contrast: x })} onCommit={() => commit()} fmt={x => x.toFixed(2)} />
          <Sl label="Blur" value={draft.blur} min={0} max={30} onChange={x => upd({ blur: x })} onCommit={() => commit()} fmt={x => `${x}px`} />
          <Sl label="Edge-aware" value={draft.edgeSmooth} min={0} max={6} onChange={x => upd({ edgeSmooth: x })} onCommit={() => commit()} fmt={x => `${x}px`} />
          <div className="flex gap-1.5 flex-wrap">
            <label className="flex items-center gap-1.5 text-dim"><input type="checkbox" checked={draft.invert} onChange={e => commit({ invert: e.target.checked })} data-testid="depth-invert" />Invert</label>
            <Button size="sm" disabled={!undo.length} onClick={() => { const p = undo[undo.length - 1]; setUndo(u => u.slice(0, -1)); setDraft(p); setCommitted(p); }}>Undo edit</Button>
            <Button size="sm" onClick={() => { setUndo(u => [...u, committed]); setDraft(NEUTRAL_EDIT); setCommitted(NEUTRAL_EDIT); }}>Reset to model output</Button>
          </div>
          <div className="text-faint">The model's raw output is kept untouched; these edits only change the normalised copy.</div>
        </Sec>
        <Sec title="Use the depth map">
          <div className="flex gap-1.5 flex-wrap">
            <Button size="sm" variant="primary" onClick={() => addLayer(grayToRgba(toGray8(edited)), 'Depth map')} data-testid="depth-to-layer">Send to layers</Button>
            <Button size="sm" onClick={() => addLayer(falseColor(edited), 'Depth map (false colour)')}>False-colour layer</Button>
            <Button size="sm" onClick={() => void toGallery()}>Save to gallery</Button>
          </div>
          <div className="flex gap-1.5 flex-wrap">
            <Button size="sm" onClick={() => void exp('png8')}>PNG 8-bit</Button><Button size="sm" onClick={() => void exp('png16')} data-testid="depth-png16">PNG 16-bit</Button>
            <Button size="sm" onClick={() => void exp('tif16')}>TIFF 16-bit</Button><Button size="sm" onClick={() => void exp('color')}>False-colour PNG</Button>
          </div>
          <div className="text-faint">16-bit files hold the edited depth at full 16-bit precision (the model itself outputs float values). OpenEXR is not available. Exports carry the model, checkpoint SHA-256, date, normalisation and a “relative, not metric” note.</div>
        </Sec>
        <Sec title="Depth effects">
          <select aria-label="Depth effect" value={fx} onChange={e => { setFx(e.target.value as Fx); setView('fx'); }} className="w-full rounded-md bg-inset border border-line-soft px-2 py-1 text-ink" data-testid="depth-fx">
            <option value="blur">Depth blur (lens)</option><option value="background">Background blur</option><option value="foreground">Foreground blur</option><option value="fog">Atmospheric depth (haze)</option><option value="grade">Depth colour grading</option><option value="mask">Depth mask (selection)</option>
          </select>
          {(fx === 'blur' || fx === 'background' || fx === 'foreground') && <>
            <Sl label="Focus depth" value={fp.focus} min={0} max={1} step={0.01} onChange={x => setFp(p => ({ ...p, focus: x }))} fmt={x => x.toFixed(2)} />
            <Sl label="Sharp range" value={fp.range} min={0} max={0.6} step={0.01} onChange={x => setFp(p => ({ ...p, range: x }))} fmt={x => x.toFixed(2)} />
            <Sl label="Max blur" value={fp.radius} min={1} max={40} onChange={x => setFp(p => ({ ...p, radius: x }))} fmt={x => `${x}px`} /></>}
          {fx === 'fog' && <><Sl label="Density" value={fp.density} min={0} max={1} step={0.01} onChange={x => setFp(p => ({ ...p, density: x }))} fmt={x => x.toFixed(2)} />
            <label className="flex items-center gap-2 text-dim">Haze colour <input type="color" value={fp.fog} onChange={e => setFp(p => ({ ...p, fog: e.target.value }))} /></label></>}
          {fx === 'grade' && <><Sl label="Strength" value={fp.strength} min={0} max={1} step={0.01} onChange={x => setFp(p => ({ ...p, strength: x }))} fmt={x => x.toFixed(2)} />
            <div className="flex gap-3 text-dim"><label className="flex items-center gap-1.5">Near <input type="color" value={fp.near} onChange={e => setFp(p => ({ ...p, near: e.target.value }))} /></label><label className="flex items-center gap-1.5">Far <input type="color" value={fp.far} onChange={e => setFp(p => ({ ...p, far: e.target.value }))} /></label></div></>}
          {fx === 'mask' && <><Sl label="From depth" value={fp.from} min={0} max={1} step={0.01} onChange={x => setFp(p => ({ ...p, from: x }))} fmt={x => x.toFixed(2)} /><Sl label="To depth" value={fp.to} min={0} max={1} step={0.01} onChange={x => setFp(p => ({ ...p, to: x }))} fmt={x => x.toFixed(2)} /><Sl label="Feather" value={fp.feather} min={0} max={0.4} step={0.01} onChange={x => setFp(p => ({ ...p, feather: x }))} fmt={x => x.toFixed(2)} /></>}
          <div className="flex gap-1.5"><Button size="sm" onClick={() => setView('fx')}>Preview</Button><Button size="sm" onClick={() => setView('side')}>Restore view</Button><Button size="sm" variant="primary" onClick={applyFx} data-testid="depth-fx-apply">{fx === 'mask' ? 'Make selection' : 'Apply as new layer'}</Button></div>
          <div className="text-faint">Effects never change your picture: they create a new layer (or a selection). The preview is a smaller copy.</div>
        </Sec>
      </>}

      <Modal open={info} onClose={() => setInfo(false)} title="Depth Anything V2: model details" wide>
        <div className="text-sm text-dim leading-relaxed space-y-2 max-h-[60vh] overflow-auto" data-testid="depth-model-details">
          <table className="w-full text-[12px]"><tbody>
            <tr className="border-t border-line/40"><td className="py-1 pr-3 text-ink w-40">Small</td><td>24.8M parameters · <b className="text-emerald-300">Apache-2.0</b> · enabled</td></tr>
            <tr className="border-t border-line/40"><td className="py-1 pr-3 text-ink">Base</td><td>97.5M parameters · <b className="text-amber-300">CC-BY-NC-4.0</b> (non-commercial) · <b>not enabled</b></td></tr>
            <tr className="border-t border-line/40"><td className="py-1 pr-3 text-ink">Large</td><td>335.3M parameters · <b className="text-amber-300">CC-BY-NC-4.0</b> (non-commercial) · <b>not enabled</b></td></tr>
          </tbody></table>
          <p>Source of these facts: the official Depth-Anything-V2 README (licences, parameter counts, official checkpoint names <span className="font-mono">depth_anything_v2_vits/vitb/vitl.pth</span>). The official checkpoints are PyTorch files. This app runs an <b className="text-ink">ONNX</b> export, for example the community conversion <span className="font-mono">onnx-community/depth-anything-v2-small</span> (Apache-2.0 according to its model card).</p>
          <p><b className="text-ink">Not verified:</b> the exact file size and SHA-256 of any ONNX file, because they could not be checked from the build environment. For that reason the app has no automatic download. You import a file yourself, and the app then records its real size and SHA-256 (shown below) so you can compare them with the source page.</p>
          <p><b className="text-ink">Input:</b> RGB, longest side resized to the chosen quality (default 518 px) and each side rounded up to a multiple of 14, ImageNet mean/std normalisation. <b className="text-ink">Output:</b> relative inverse depth: larger = nearer. It is not metric distance and is rescaled per picture, so two pictures cannot be compared by value.</p>
          {model?.imported ? <p className="font-mono text-[11px] break-all">Imported file: {model.imported.importedFrom} · {model.imported.bytes.toLocaleString()} bytes · SHA-256 {model.imported.sha256} · {model.imported.importedAt}</p> : <p>No file imported yet.</p>}
          <div className="flex gap-3 flex-wrap text-[12px]">{model?.links && Object.entries({ 'Official repository': model.links.repo, 'Licence text': model.links.licence, 'Official checkpoint page': model.links.model, 'ONNX conversion page': model.links.onnx }).map(([k, u]) => <a key={k} href={u} target="_blank" rel="noreferrer" className="text-accent hover:underline">{k}</a>)}</div>
        </div>
        <div className="flex justify-end"><Button onClick={() => setInfo(false)}>Close</Button></div>
      </Modal>
    </div>
  );
};
