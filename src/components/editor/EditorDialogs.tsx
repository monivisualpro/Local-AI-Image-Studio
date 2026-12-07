import React, { useEffect, useState } from 'react';
import { Link2, Unlink2 } from 'lucide-react';
import { studio, imageUrl } from '../../services/studio';
import { Button, Field, Modal, cx, inputCls } from '../ui';
import type { GalleryItem } from '../../types/studio';

export const PRESETS: [string, number, number][] = [
  ['YouTube thumbnail 1280×720', 1280, 720], ['Full HD 1920×1080', 1920, 1080], ['Square 1080×1080', 1080, 1080], ['Story 1080×1920', 1080, 1920],
  ['Poster 18×24 (1536×2048)', 1536, 2048], ['A4 poster (1240×1754)', 1240, 1754], ['Banner 1500×500', 1500, 500],
];
const clampPx = (n: number) => Math.max(64, Math.min(8192, Math.round(n) || 64));
const chip = (on: boolean) => cx('text-left text-xs rounded-lg px-3 py-2 border', on ? 'border-accent/60 bg-accent/10 text-accent' : 'border-line bg-raised text-dim hover:text-ink');

export const NewDocDialog: React.FC<{ open: boolean; onClose: () => void; onCreate: (w: number, h: number, bg: string | null) => void }> = ({ open, onClose, onCreate }) => {
  const [w, setW] = useState(1280), [h, setH] = useState(720), [bg, setBg] = useState<'white' | 'black' | 'transparent'>('white');
  return (
    <Modal open={open} onClose={onClose} title="New document">
      <div className="grid grid-cols-2 gap-2">{PRESETS.map(([n, pw, ph]) => <button key={n} onClick={() => { setW(pw); setH(ph); }} className={chip(w === pw && h === ph)}>{n}</button>)}</div>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Width (px)"><input type="number" min={64} max={8192} value={w} onChange={e => setW(Number(e.target.value))} className={inputCls} aria-label="Width" /></Field>
        <Field label="Height (px)"><input type="number" min={64} max={8192} value={h} onChange={e => setH(Number(e.target.value))} className={inputCls} aria-label="Height" /></Field>
      </div>
      <Field label="Background"><div className="flex gap-2">{(['white', 'black', 'transparent'] as const).map(b => <button key={b} onClick={() => setBg(b)} className={cx(chip(bg === b), 'capitalize')}>{b}</button>)}</div></Field>
      <div className="flex justify-end gap-2"><Button onClick={onClose}>Cancel</Button>
        <Button variant="primary" onClick={() => { onCreate(clampPx(w), clampPx(h), bg === 'transparent' ? null : bg === 'black' ? '#000000' : '#ffffff'); onClose(); }}>Create</Button></div>
    </Modal>
  );
};

/** Image Size: resamples every layer and the canvas to the new size. */
export const ImageSizeDialog: React.FC<{ open: boolean; w: number; h: number; onClose: () => void; onApply: (w: number, h: number) => void }> = ({ open, w, h, onClose, onApply }) => {
  const [ww, setW] = useState(w), [hh, setH] = useState(h), [lock, setLock] = useState(true);
  useEffect(() => { if (open) { setW(w); setH(h); } }, [open, w, h]);
  const ratio = w / h;
  return (
    <Modal open={open} onClose={onClose} title="Image size">
      <div className="flex items-end gap-2">
        <Field label="Width (px)"><input type="number" min={64} max={8192} value={ww} onChange={e => { const v = Number(e.target.value); setW(v); if (lock) setH(Math.round(v / ratio)); }} className={inputCls} aria-label="Image width" /></Field>
        <button onClick={() => setLock(l => !l)} aria-pressed={lock} aria-label={lock ? 'Unlock aspect ratio' : 'Lock aspect ratio'} title="Keep proportions" className="h-10 w-10 shrink-0 rounded-lg border border-line text-dim hover:text-ink flex items-center justify-center">{lock ? <Link2 size={16} className="text-accent" /> : <Unlink2 size={16} />}</button>
        <Field label="Height (px)"><input type="number" min={64} max={8192} value={hh} onChange={e => { const v = Number(e.target.value); setH(v); if (lock) setW(Math.round(v * ratio)); }} className={inputCls} aria-label="Image height" /></Field>
      </div>
      <div className="text-[11px] text-dim">Currently {w} × {h}px. All layers are resampled. Maximum 8192 px.</div>
      <div className="flex justify-end gap-2"><Button onClick={onClose}>Cancel</Button><Button variant="primary" onClick={() => { onApply(clampPx(ww), clampPx(hh)); onClose(); }}>Apply</Button></div>
    </Modal>
  );
};

export const CanvasSizeDialog: React.FC<{ open: boolean; w: number; h: number; onClose: () => void; onApply: (w: number, h: number, anchor: 'center' | 'top-left') => void }> = ({ open, w, h, onClose, onApply }) => {
  const [ww, setW] = useState(w), [hh, setH] = useState(h), [a, setA] = useState<'center' | 'top-left'>('center');
  useEffect(() => { if (open) { setW(w); setH(h); } }, [open, w, h]);
  return (
    <Modal open={open} onClose={onClose} title="Canvas size">
      <div className="grid grid-cols-2 gap-3">
        <Field label="Width"><input type="number" value={ww} min={64} max={8192} onChange={e => setW(Number(e.target.value))} className={inputCls} aria-label="Canvas width" /></Field>
        <Field label="Height"><input type="number" value={hh} min={64} max={8192} onChange={e => setH(Number(e.target.value))} className={inputCls} aria-label="Canvas height" /></Field>
      </div>
      <Field label="Keep layers at"><div className="flex gap-2">{(['center', 'top-left'] as const).map(x => <button key={x} onClick={() => setA(x)} className={chip(a === x)}>{x === 'center' ? 'Centre' : 'Top-left'}</button>)}</div></Field>
      <div className="text-[11px] text-dim">Layers are never scaled; the canvas grows or is trimmed. To cut a smaller piece, use the Crop tool.</div>
      <div className="flex justify-end gap-2"><Button onClick={onClose}>Cancel</Button><Button variant="primary" onClick={() => { onApply(clampPx(ww), clampPx(hh), a); onClose(); }}>Apply</Button></div>
    </Modal>
  );
};

export const GalleryPick: React.FC<{ open: boolean; onClose: () => void; onPick: (i: GalleryItem) => void }> = ({ open, onClose, onPick }) => {
  const [items, setItems] = useState<GalleryItem[]>([]);
  useEffect(() => { if (open && studio) void studio.gallery.list({ limit: 80 }).then(r => setItems(r.items)); }, [open]);
  return (
    <Modal open={open} onClose={onClose} title="Add a picture from your gallery" wide>
      {items.length === 0 ? <div className="text-sm text-dim">Your gallery is empty.</div> : (
        <div className="grid grid-cols-4 gap-2">{items.map(i => <button key={i.id} onClick={() => { onPick(i); onClose(); }} className="rounded-xl overflow-hidden bg-black aspect-square hover:ring-2 ring-accent"><img src={imageUrl(i.id, 'thumb')} alt={i.prompt} className="w-full h-full object-cover" /></button>)}</div>
      )}
    </Modal>
  );
};

import { ADAPTED } from '../../editor/algo/notices';
export const AboutDialog: React.FC<{ open: boolean; onClose: () => void }> = ({ open, onClose }) => (
  <Modal open={open} onClose={onClose} title="About AI Image Studio">
    <div className="text-sm text-dim leading-relaxed space-y-2">
      <p><b className="text-ink">AI Image Studio</b>: a local, offline image generator and layered editor. Generation, Generative Fill, object selection and background removal all run on this computer with open-licence models.</p>
      <p>Developed by <b className="text-accent">Moni Visual Pro</b>.</p>
      <div className="rounded-lg bg-inset border border-line-soft p-3 text-[12px]" data-testid="about-credits">
        <p className="text-ink font-semibold mb-1">Open-source notices</p>
        <p>Some retouching and selection algorithms were adapted to TypeScript from open-source work licensed {ADAPTED.license}. The interface and everything else are original to this application.</p>
        <ul className="list-disc pl-5 mt-1 space-y-0.5">{ADAPTED.ported.map(x => <li key={x.what}>{x.what}</li>)}</ul>
        <p className="mt-1 text-faint">{ADAPTED.notBundled} Full notices and licence texts: NOTICES.md and the licenses folder.</p>
      </div>
    </div>
    <div className="flex justify-end"><Button onClick={onClose}>Close</Button></div>
  </Modal>
);

/** Generic "enter a few numbers / pick an option" dialog driven by ui.askValues(). */
export const AskDialog: React.FC<{ spec: import('../../editor/uiState').AskSpec | null; onClose: () => void }> = ({ spec, onClose }) => {
  const [vals, setVals] = useState<Record<string, number | string>>({});
  useEffect(() => { if (spec) setVals(Object.fromEntries(spec.fields.map(f => [f.id, f.value]))); }, [spec]);
  if (!spec) return null;
  const go = () => { const out: Record<string, number | string> = {}; for (const f of spec.fields) { const v = vals[f.id] ?? f.value; out[f.id] = typeof f.value === 'number' ? Math.min(f.max ?? Infinity, Math.max(f.min ?? -Infinity, Number(v) || 0)) : v; } onClose(); spec.onOk(out); };
  return (
    <Modal open onClose={onClose} title={spec.title}>
      {spec.note && <div className="text-[12px] text-dim">{spec.note}</div>}
      <div className="grid gap-3" onKeyDown={e => { if (e.key === 'Enter') go(); }}>
        {spec.fields.map(f => (
          <Field key={f.id} label={f.label}>
            {f.options
              ? <select value={String(vals[f.id] ?? f.value)} onChange={e => setVals(v => ({ ...v, [f.id]: e.target.value }))} className={inputCls} aria-label={f.label}>{f.options.map(([id, l]) => <option key={id} value={id}>{l}</option>)}</select>
              : <input type={typeof f.value === 'number' ? 'number' : 'text'} autoFocus min={f.min} max={f.max} step={f.step} value={String(vals[f.id] ?? f.value)} onChange={e => setVals(v => ({ ...v, [f.id]: e.target.value }))} className={inputCls} aria-label={f.label} />}
          </Field>
        ))}
      </div>
      <div className="flex justify-end gap-2"><Button onClick={onClose}>Cancel</Button><Button variant="primary" onClick={go}>{spec.okLabel ?? 'OK'}</Button></div>
    </Modal>
  );
};

/* ---------------- Phase 4 dialogs ---------------- */
import { PANELS } from '../../editor/panels';
import { ui, type UiState } from '../../editor/uiState';
import type { EditorDoc } from '../../editor/doc';

export const MetadataDialog: React.FC<{ open: boolean; doc: EditorDoc; onClose: () => void }> = ({ open, doc, onClose }) => {
  const [m, setM] = useState(doc.meta);
  useEffect(() => { if (open) setM({ ...doc.meta }); }, [open, doc]);
  const set = (k: keyof typeof m) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setM({ ...m, [k]: e.target.value });
  return (
    <Modal open={open} onClose={onClose} title="Document info">
      <div className="text-[12px] text-dim">Saved inside the project file. {doc.w} × {doc.h} px · {doc.layers.length} layers.</div>
      <Field label="Title"><input className={inputCls} value={m.title} onChange={set('title')} /></Field>
      <Field label="Author"><input className={inputCls} value={m.author} onChange={set('author')} /></Field>
      <Field label="Copyright"><input className={inputCls} value={m.copyright} onChange={set('copyright')} /></Field>
      <Field label="Description"><textarea className={inputCls} rows={3} value={m.description} onChange={set('description')} /></Field>
      <div className="flex justify-end gap-2"><Button variant="ghost" onClick={onClose}>Cancel</Button><Button onClick={() => { doc.meta = { ...m }; onClose(); }}>Save</Button></div>
    </Modal>
  );
};

export const ColorModeDialog: React.FC<{ open: boolean; onClose: () => void; onGray: () => void }> = ({ open, onClose, onGray }) => (
  <Modal open={open} onClose={onClose} title="Colour mode and bit depth">
    <div className="text-sm text-dim leading-relaxed space-y-2" data-testid="color-mode-info">
      <p><b className="text-ink">Current mode:</b> RGB colour, 8 bits per channel, sRGB. Documents are edited on browser canvases, which are 8-bit.</p>
      <p><b className="text-ink">Not available:</b> CMYK, Lab, Indexed, 16-bit and 32-bit editing, and embedded ICC profiles. They are not offered because the canvas engine cannot represent them.</p>
      <p><b className="text-ink">Available:</b> converting every pixel layer to grayscale (still stored as RGB, and undoable). Depth maps can be exported as true 16-bit grayscale PNG or TIFF from the Depth Map panel.</p>
    </div>
    <div className="flex justify-end gap-2"><Button variant="ghost" onClick={onClose}>Close</Button><Button onClick={() => { onGray(); onClose(); }}>Convert to grayscale</Button></div>
  </Modal>
);

export const ManagePanelsDialog: React.FC<{ open: boolean; st: UiState; onClose: () => void }> = ({ open, st, onClose }) => (
  <Modal open={open} onClose={onClose} title="Manage panels">
    <div className="grid grid-cols-2 gap-1 text-[12px]" data-testid="manage-panels">
      {PANELS.map(p => (
        <label key={p.id} className="flex items-center gap-2 text-ink"><input type="checkbox" checked={!st.hiddenPanels.includes(p.id)} onChange={() => ui.togglePanel(p.id)} />{p.title}
          <button className="ml-auto text-dim hover:text-ink text-[11px]" onClick={() => ui.movePanelTo(p.id, (st.panelDock[p.id] ?? p.dock) === 'a' ? 'b' : 'a')}>{(st.panelDock[p.id] ?? p.dock) === 'a' ? 'left → right' : 'right → left'}</button></label>
      ))}
    </div>
    <div className="flex justify-end"><Button onClick={onClose}>Close</Button></div>
  </Modal>
);

/* ---------------- Environment diagnostics ---------------- */
import type { HardwareInfo } from '../../types/studio';

type Diag = NonNullable<Awaited<ReturnType<NonNullable<typeof studio>['diagnostics']['get']>>>;
interface Row { k: string; v: string; tone?: 'ok' | 'warn' | 'bad' }

async function gather(): Promise<{ rows: Row[]; text: string }> {
  const rows: Row[] = [], add = (k: string, v: string, tone?: Row['tone']) => rows.push({ k, v, tone });
  const nav = navigator as Navigator & { deviceMemory?: number; gpu?: unknown };
  add('Window engine', nav.userAgent.replace(/^Mozilla\/5.0 /, ''));
  add('CPU threads (window)', String(nav.hardwareConcurrency ?? 'unknown'));
  if (nav.deviceMemory) add('Memory reported to the window', `at least ${nav.deviceMemory} GB`);
  add('WebAssembly', typeof WebAssembly === 'object' ? 'available (used for depth, selection and background removal)' : 'missing', typeof WebAssembly === 'object' ? 'ok' : 'bad');
  add('Threaded WebAssembly', window.crossOriginIsolated ? 'available' : 'off: models run on one thread (slower but works)', window.crossOriginIsolated ? 'ok' : 'warn');
  add('WebGPU', nav.gpu ? 'present in this window, but this build does not use it: depth and selection run on the CPU' : 'not available: CPU is used', 'warn');
  try { const c = document.createElement('canvas'), gl = c.getContext('webgl'), ext = gl?.getExtension('WEBGL_debug_renderer_info'); add('Graphics (window)', gl && ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)) : gl ? 'WebGL available' : 'no WebGL'); } catch { add('Graphics (window)', 'could not be read'); }
  if (studio) {
    try {
      const d = await studio.diagnostics.get() as Diag;
      add('App version', `${d.app} (Electron ${d.electron}, Chromium ${d.chrome}, Node ${d.node})`);
      add('Operating system', `${d.platform} ${d.arch} ${d.osRelease}`);
      add('Processor', `${d.cpuModel || 'unknown'} (${d.cpus} threads)`);
      add('Memory', `${d.ramGB} GB total, ${d.freeRamGB} GB free`, d.freeRamGB < 2 ? 'warn' : 'ok');
      add('Models folder', d.modelsRoot);
      add('Disk space', d.diskFreeGB == null ? 'could not be read' : `${d.diskFreeGB} GB free of ${d.diskTotalGB} GB`, d.diskFreeGB != null && d.diskFreeGB < 5 ? 'warn' : 'ok');
      for (const m of d.vision) add(`Model: ${m.id}`, m.state === 'installed' ? 'present' : m.state === 'partial' ? 'incomplete download' : 'not installed', m.state === 'installed' ? 'ok' : undefined);
    } catch (e) { add('App details', e instanceof Error ? e.message : 'unavailable', 'warn'); }
    try {
      const h = await studio.hardware.get() as HardwareInfo;
      if (h.gpus.length) for (const g of h.gpus) add('Graphics card', `${g.name}${g.vramMB ? `, ${(g.vramMB / 1024).toFixed(1)} GB video memory` : ''}${g.driver ? `, driver ${g.driver}` : ''}`);
      else add('Graphics card', 'none detected: image generation runs on the CPU (slow)', 'warn');
    } catch { add('Graphics card', 'could not be read', 'warn'); }
  } else add('Desktop app', 'not running in the desktop app: model files, disk and graphics card details are unavailable', 'warn');
  add('Python / PyTorch / CUDA', 'not used by this app. Generation uses the bundled engine, depth/selection use ONNX Runtime. Nothing of yours (CUDA, PyTorch, ComfyUI) is touched or replaced.');
  return { rows, text: rows.map(r => `${r.k}: ${r.v}`).join('\n') };
}

export const DiagnosticsDialog: React.FC<{ open: boolean; onClose: () => void; goSettings: () => void }> = ({ open, onClose, goSettings }) => {
  const [rows, setRows] = useState<Row[]>([]), [text, setText] = useState(''), [busy, setBusy] = useState(false), [logs, setLogs] = useState<string[] | null>(null);
  const run = async () => { setBusy(true); try { const g = await gather(); setRows(g.rows); setText(g.text); } finally { setBusy(false); } };
  useEffect(() => { if (open) { setLogs(null); void run(); } }, [open]);
  const tone = { ok: 'text-emerald-300', warn: 'text-amber-300', bad: 'text-red-300' };
  return (
    <Modal open={open} onClose={onClose} title="Environment diagnostics" wide>
      <div className="max-h-[56vh] overflow-auto text-[12px]" data-testid="diagnostics">
        <table className="w-full"><tbody>{rows.map((r, i) => <tr key={i} className="border-t border-line/40 align-top"><td className="py-1 pr-3 text-ink w-52">{r.k}</td><td className={cx('py-1 break-words', r.tone ? tone[r.tone] : 'text-dim')}>{r.v}</td></tr>)}</tbody></table>
        {logs && <pre className="mt-3 p-2 rounded bg-inset text-[10px] text-dim whitespace-pre-wrap" data-testid="diag-logs">{logs.length ? logs.join('\n') : 'No log lines yet.'}</pre>}
      </div>
      <div className="text-[11px] text-dim">Checks are read-only. To install or repair the image engine use Environment settings; it never replaces software you installed yourself.</div>
      <div className="flex flex-wrap justify-end gap-2">
        <Button size="sm" disabled={busy} onClick={() => void run()}>{busy ? 'Checking…' : 'Recheck'}</Button>
        <Button size="sm" onClick={() => void navigator.clipboard?.writeText(text)}>Copy report</Button>
        <Button size="sm" disabled={!studio} onClick={async () => { const r = await studio?.diagnostics.logs(); setLogs(r?.lines ?? []); }}>Show logs</Button>
        <Button size="sm" onClick={() => { onClose(); goSettings(); }}>Environment settings (install / repair)</Button>
        <Button variant="primary" size="sm" onClick={onClose}>Close</Button>
      </div>
    </Modal>
  );
};
