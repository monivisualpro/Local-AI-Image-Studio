import React, { useEffect, useRef, useState } from 'react';
import { studio } from '../services/studio';
import { useStudio } from '../state/StudioContext';
import { useUpscalers } from '../state/useUpscalers';
import { Button, Card, Chip, Modal, ProgressBar, cx } from './ui';
import { formatBytes, formatSpeed } from '../utils/format';
import type { UpscalerInfo } from '../types/studio';

/** Model list with download / pause / delete. Used on the Models page and inside the upscale dialog. */
export const UpscalerModels: React.FC<{ selected?: string; onSelect?: (id: string) => void; api: ReturnType<typeof useUpscalers> }> = ({ selected, onSelect, api }) => {
  const { models, progress, download, pause, remove } = api;
  return (
    <div className="space-y-2">
      {models.map((m: UpscalerInfo) => {
        const p = progress[m.id];
        const busy = Boolean(p && (p.status === 'downloading' || p.status === 'verifying'));
        const pick = m.state === 'installed' && onSelect;
        return (
          <Card key={m.id} className={cx('p-3 space-y-2', pick && 'cursor-pointer', selected === m.id && m.state === 'installed' && 'ring-1 ring-accent/70')}>
            <div role={pick ? 'button' : undefined} onClick={() => pick && onSelect!(m.id)} className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <div className="text-sm font-semibold text-ink">{m.name}</div>
                <div className="text-xs text-dim">{m.tagline}</div>
                <div className="flex gap-1.5 mt-1.5 flex-wrap"><Chip tone="accent">{m.native}× native</Chip><Chip>{formatBytes(m.bytes)}</Chip><Chip>{m.license}</Chip>{m.state === 'installed' && <Chip tone="good">Installed</Chip>}</div>
              </div>
              <div className="flex gap-2 shrink-0">
                {m.state === 'installed' && <Button size="sm" variant="danger" onClick={e => { e.stopPropagation(); void remove(m); }}>Delete</Button>}
                {m.state !== 'installed' && !busy && <Button size="sm" variant="primary" onClick={() => void download(m)}>{m.state === 'partial' ? 'Resume' : 'Download'}</Button>}
                {busy && <Button size="sm" variant="warn" onClick={() => pause(m)}>Pause</Button>}
              </div>
            </div>
            {busy && p && (
              <div className="space-y-1">
                <ProgressBar percent={p.percent || 0} busy />
                <div className="text-[11px] text-dim">{p.status === 'verifying' ? 'Checking the file…' : `${formatBytes(p.downloadedBytes || 0)} / ${formatBytes(p.totalBytes)}${p.speedBps ? ` · ${formatSpeed(p.speedBps)}` : ''}`}</div>
              </div>
            )}
          </Card>
        );
      })}
    </div>
  );
};

interface Props {
  open: boolean;
  onClose: () => void;
  /** Gallery image to upscale. */
  itemId?: string;
  /** Or: a function that produces the image (used by the Design page for the finished composition). */
  getDataUrl?: () => Promise<string>;
  size?: { width: number; height: number };
  onDone?: (item: import('../types/studio').GalleryItem) => void;
}

export const UpscaleDialog: React.FC<Props> = ({ open, onClose, itemId, getDataUrl, size, onDone }) => {
  const { toast, setPage, engine } = useStudio();
  const api = useUpscalers();
  const [modelId, setModelId] = useState('');
  const [scale, setScale] = useState(2);
  const [running, setRunning] = useState(false);
  const [message, setMessage] = useState('');
  const [secs, setSecs] = useState(0);
  const [result, setResult] = useState<import('../types/studio').GalleryItem | null>(null);
  const timer = useRef<number | null>(null);

  useEffect(() => { if (open) { setResult(null); setMessage(''); void api.refresh(); } /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [open]);
  useEffect(() => {
    if (!api.models.length) return;
    const installed = api.models.filter(m => m.state === 'installed');
    if (!installed.find(m => m.id === modelId)) setModelId(installed[0]?.id || '');
  }, [api.models, modelId]);
  useEffect(() => {
    if (!studio) return;
    return studio.upscale.onEvent(e => { if (e.type === 'stage') setMessage(e.message); });
  }, []);

  const hasEngine = api.engineReady && (engine ? engine.hasEngine : true);
  const out = size ? `${Math.round(size.width * scale)}×${Math.round(size.height * scale)}` : '';

  const start = async () => {
    if (!studio || !modelId) return;
    setRunning(true); setResult(null); setSecs(0); setMessage('Starting…');
    const t0 = Date.now();
    timer.current = window.setInterval(() => setSecs(Math.round((Date.now() - t0) / 1000)), 500);
    try {
      const payload = itemId ? { modelId, scale, itemId } : { modelId, scale, dataUrl: await getDataUrl!() };
      const r = await studio.upscale.run(payload);
      if (r.ok && r.item) { setResult(r.item); onDone?.(r.item); toast(`Upscaled ${scale}× and saved to your gallery.`, 'ok'); }
      else if (r.cancelled) toast('Upscale cancelled.', 'info');
      else toast(r.error || 'Upscaling failed.', 'error');
    } catch (e) { toast(e instanceof Error ? e.message : 'Upscaling failed.', 'error'); } finally {
      if (timer.current) window.clearInterval(timer.current);
      setRunning(false);
    }
  };

  return (
    <Modal open={open} onClose={() => { if (!running) onClose(); }} title="Upscale image" wide>
      {!studio ? <div className="text-sm text-dim">Upscaling needs the desktop app.</div> : (<>
        {!hasEngine && (
          <div className="rounded-[12px] border border-[#FFB547]/40 bg-[#FFB547]/10 p-3 text-xs text-[#FFD28A] flex items-center justify-between gap-3">
            <span>The image engine is not installed yet. Upscaling uses it, so install it first.</span>
            <Button size="sm" onClick={() => { onClose(); setPage('settings'); }}>Open Settings</Button>
          </div>
        )}
        <div className="space-y-1.5">
          <div className="text-[11px] uppercase tracking-wide text-faint">1 · Upscaler model</div>
          <UpscalerModels api={api} selected={modelId} onSelect={setModelId} />
          {!api.models.some(m => m.state === 'installed') && <div className="text-[11px] text-[#FFB547]">Download a model above (one time, then it works offline).</div>}
        </div>
        <div className="space-y-1.5">
          <div className="text-[11px] uppercase tracking-wide text-faint">2 · Scale</div>
          <div className="flex gap-2 items-center flex-wrap">
            {api.scales.map(s => <Button key={s} size="sm" variant={scale === s ? 'primary' : 'ghost'} onClick={() => setScale(s)}>{s}×</Button>)}
            {size && <span className="text-xs text-dim">{size.width}×{size.height} → <b className="text-ink">{out}</b></span>}
          </div>
          <div className="text-[11px] text-faint">8× runs the model twice and takes much longer. Your drawing model is unloaded while upscaling and reloads on the next generation.</div>
        </div>
        {running && (
          <div className="space-y-1">
            <ProgressBar percent={100} busy />
            <div className="text-xs text-dim">{message} · {secs}s</div>
          </div>
        )}
        {result && (
          <div className="rounded-[12px] border border-[#2BD67B]/40 bg-[#2BD67B]/10 p-3 text-xs text-[#9CF0C4] flex items-center justify-between gap-3">
            <span>Done: {result.width}×{result.height} saved to your gallery.</span>
            <span className="flex gap-2"><Button size="sm" onClick={() => void studio!.gallery.export(result.id)}>Save as…</Button><Button size="sm" onClick={() => { onClose(); setPage('gallery'); }}>Open gallery</Button></span>
          </div>
        )}
        <div className="flex justify-end gap-2">
          {running ? <Button variant="danger" onClick={() => void studio!.upscale.cancel()}>Cancel</Button> : <Button onClick={onClose}>Close</Button>}
          <Button variant="primary" disabled={running || !modelId || !hasEngine} onClick={() => void start()}>{running ? 'Upscaling…' : `Upscale ${scale}×`}</Button>
        </div>
      </>)}
    </Modal>
  );
};
