import { studio } from '../services/studio';

/**
 * Makes sure a local helper model (object selection, background removal) is on this computer.
 * If it is missing it is downloaded first (resumable, SHA-256 verified), so the tools work on first use
 * without the user having to visit the Models page. Outside the desktop app there is nothing to download.
 */
export async function ensureVision(id: string, onStage?: (s: string) => void): Promise<void> {
  if (!studio) return;
  const cur = (await studio.vision.list())?.models?.find(m => m.id === id);
  if (!cur) throw new Error('Unknown helper model.');
  if (cur.state === 'installed') return;
  onStage?.(`Downloading ${cur.name}…`);
  const off = studio.vision.onProgress(p => { if (p.id === id) onStage?.(p.status === 'verifying' ? `Verifying ${cur.name}…` : `Downloading ${cur.name}… ${Math.round(p.percent ?? 0)}%`); });
  try {
    const r = await studio.vision.download(id);
    if (!r.ok) throw new Error(r.paused ? 'The download was paused. Press the tool again to finish it.' : r.error || 'The helper model could not be downloaded. Check your internet connection and try again.');
  } finally { off(); }
}

/** Preferred background-removal model for "Select subject": best installed one, otherwise the small fast one. */
export async function pickRemover(): Promise<string> {
  if (!studio) return 'u2netp';
  const all = (await studio.vision.list())?.models?.filter(m => m.role === 'remove-bg') ?? [];
  return (all.find(m => m.state === 'installed') ?? all.find(m => m.id === 'u2netp') ?? all[0])?.id ?? 'u2netp';
}
