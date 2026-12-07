import { useCallback, useEffect, useState } from 'react';
import { studio } from '../services/studio';
import { useStudio } from './StudioContext';
import type { UpscalerInfo, UpscalerProgress } from '../types/studio';

/** Upscaler model files: what is installed, download progress, and the actions on them. */
export function useUpscalers() {
  const { toast } = useStudio();
  const [models, setModels] = useState<UpscalerInfo[]>([]);
  const [scales, setScales] = useState<number[]>([2, 3, 4, 8]);
  const [engineReady, setEngineReady] = useState(true);
  const [progress, setProgress] = useState<Record<string, UpscalerProgress>>({});

  const refresh = useCallback(async () => {
    if (!studio) return;
    const r = await studio.upscale.list();
    if (r && Array.isArray(r.models)) { setModels(r.models); setScales(Array.isArray(r.scales) && r.scales.length ? r.scales : [2, 3, 4, 8]); setEngineReady(r.engineReady); }
  }, []);

  useEffect(() => {
    void refresh();
    if (!studio) return;
    return studio.upscale.onProgress(p => {
      setProgress(old => ({ ...old, [p.id]: p }));
      if (p.status === 'complete' || p.status === 'error' || p.status === 'paused') void refresh();
    });
  }, [refresh]);

  const download = useCallback(async (m: UpscalerInfo) => {
    if (!studio) return;
    setProgress(o => ({ ...o, [m.id]: { id: m.id, status: 'downloading', totalBytes: m.bytes, downloadedBytes: m.downloadedBytes, percent: 0 } }));
    const r = await studio.upscale.download(m.id);
    await refresh();
    if (r.ok) toast(`${m.name} is ready.`, 'ok'); else if (!r.paused) toast(r.error || 'Download failed.', 'error');
    setProgress(o => { const n = { ...o }; delete n[m.id]; return n; });
  }, [refresh, toast]);

  const pause = useCallback((m: UpscalerInfo) => { void studio?.upscale.pause(m.id); }, []);
  const remove = useCallback(async (m: UpscalerInfo) => {
    if (!window.confirm(`Delete ${m.name} from your computer? You can download it again later.`)) return;
    await studio?.upscale.remove(m.id);
    await refresh();
  }, [refresh]);

  return { models, scales, engineReady, progress, refresh, download, pause, remove };
}
