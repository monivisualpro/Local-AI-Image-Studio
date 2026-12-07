import { useCallback, useEffect, useState } from 'react';
import { studio } from '../services/studio';
import { useStudio } from './StudioContext';
import type { UpscalerProgress, VisionModelInfo } from '../types/studio';

/** The small local AI models used by the Editor (object selection, background removal). */
export function useVision() {
  const { toast } = useStudio();
  const [models, setModels] = useState<VisionModelInfo[]>([]);
  const [progress, setProgress] = useState<Record<string, UpscalerProgress>>({});

  const refresh = useCallback(async () => { if (!studio) return; const r = await studio.vision.list(); if (r && Array.isArray(r.models)) setModels(r.models); }, []);
  useEffect(() => {
    void refresh();
    if (!studio) return;
    return studio.vision.onProgress(p => { setProgress(o => ({ ...o, [p.id]: p })); if (['complete', 'error', 'paused'].includes(p.status)) void refresh(); });
  }, [refresh]);

  const download = useCallback(async (m: VisionModelInfo) => {
    if (!studio) return;
    setProgress(o => ({ ...o, [m.id]: { id: m.id, status: 'downloading', totalBytes: m.totalBytes, downloadedBytes: m.downloadedBytes, percent: 0 } }));
    const r = await studio.vision.download(m.id);
    await refresh();
    if (r.ok) toast(`${m.name} is ready.`, 'ok'); else if (!r.paused) toast(r.error || 'Download failed.', 'error');
    setProgress(o => { const n = { ...o }; delete n[m.id]; return n; });
  }, [refresh, toast]);
  const pause = useCallback((m: VisionModelInfo) => { void studio?.vision.pause(m.id); }, []);
  const remove = useCallback(async (m: VisionModelInfo) => {
    if (!window.confirm(`Delete ${m.name} from your computer? ${m.importOnly ? 'You can import the file again later.' : 'You can download it again later.'}`)) return;
    await studio?.vision.remove(m.id); await refresh();
  }, [refresh]);
  const importModel = useCallback(async (m: VisionModelInfo) => {
    if (!studio) return;
    const r = await studio.vision.importFile(m.id);
    if (r.canceled) return;
    await refresh();
    if (r.ok) toast(`${m.name} imported (SHA-256 ${r.meta?.sha256.slice(0, 12)}…). Press Validate in the Depth Map panel to check it.`, 'ok'); else toast(r.error || 'Import failed.', 'error');
  }, [refresh, toast]);
  return { models, progress, refresh, download, pause, remove, importModel };
}
