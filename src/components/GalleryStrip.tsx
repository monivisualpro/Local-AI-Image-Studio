import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ImagePlus, RefreshCw, Search } from 'lucide-react';
import { imageUrl, studio } from '../services/studio';
import type { GalleryItem } from '../types/studio';
import { useIsActive } from '../state/PageActive';
import { cx } from './ui';

/** Drag type used when a gallery picture is dragged onto a canvas or a layers panel. */
export const GALLERY_MIME = 'application/x-studio-gallery';

export interface GalleryDrag { id: string; prompt: string; item?: GalleryItem }
export function readGalleryDrag(dt: DataTransfer | null): GalleryDrag | null {
  if (!dt || !Array.from(dt.types).includes(GALLERY_MIME)) return null;
  try { const o = JSON.parse(dt.getData(GALLERY_MIME)); return o && typeof o.id === 'string' ? { id: o.id, prompt: String(o.prompt ?? ''), item: o.item && o.item.id === o.id ? o.item as GalleryItem : undefined } : null; } catch { return null; }
}
export const hasGalleryDrag = (dt: DataTransfer | null) => Boolean(dt && Array.from(dt.types).includes(GALLERY_MIME));

interface Props {
  /** Click (or Enter) on a picture. */
  onPick: (item: GalleryItem) => void;
  /** What a click does, shown as the tooltip and the hint. */
  action: string;
  /** Extra first tile, e.g. "Add image from your computer". */
  leading?: React.ReactNode;
  tile?: number;
  className?: string;
  /** Wrap onto several rows instead of one scrolling row. */
  wrap?: boolean;
}

/** Your generated pictures as a strip of thumbnails. Click to use one, or drag it onto the canvas / layers. */
export const GalleryStrip: React.FC<Props> = ({ onPick, action, leading, tile = 64, className, wrap }) => {
  const active = useIsActive();
  const [items, setItems] = useState<GalleryItem[]>([]);
  const [total, setTotal] = useState(0);
  const [query, setQuery] = useState('');
  const [state, setState] = useState<'idle' | 'loading' | 'error'>('idle');
  const seq = useRef(0);
  const load = useCallback(async () => {
    if (!studio) return;
    const my = ++seq.current; setState('loading');
    try {
      const r = await studio.gallery.list({ limit: 80, query: query.trim() || undefined });
      if (my === seq.current) { setItems(r.items); setTotal(r.total); setState('idle'); }
    } catch { if (my === seq.current) setState('error'); }
  }, [query]);
  // Reload when the search changes (after a short pause), when this page becomes visible again, and when the window regains focus.
  useEffect(() => { if (!active) return; const t = window.setTimeout(() => void load(), query ? 250 : 0); return () => window.clearTimeout(t); }, [load, active, query]);
  useEffect(() => { if (!active) return; const f = () => void load(); window.addEventListener('focus', f); return () => window.removeEventListener('focus', f); }, [load, active]);

  return (
    <div className={cx('flex flex-col min-h-0 min-w-0', className)} data-testid="gallery-strip">
      <div className="flex items-center gap-2 px-1 pb-1">
        <span className="text-[10px] uppercase tracking-wide text-faint font-semibold">Gallery</span>
        <span className="text-[10px] text-faint" data-testid="gallery-count">{studio ? `${total} picture${total === 1 ? '' : 's'}` : ''}</span>
        <label className="ml-auto flex items-center gap-1 h-6 px-1.5 rounded-md bg-inset border border-line-soft text-faint focus-within:border-accent/50">
          <Search size={11} /><input value={query} onChange={e => setQuery(e.target.value)} placeholder="Search prompts" aria-label="Search gallery" className="w-28 bg-transparent outline-none text-[11px] text-ink placeholder:text-faint" />
        </label>
        <button onClick={() => void load()} aria-label="Refresh gallery" title="Refresh gallery" className="w-6 h-6 rounded-md text-dim hover:text-ink hover:bg-raised flex items-center justify-center"><RefreshCw size={12} className={state === 'loading' ? 'animate-spin' : ''} /></button>
      </div>
      {!studio ? (
        <div className="text-[11px] text-faint px-1 py-2">Your gallery is available in the desktop app.</div>
      ) : (
        <div className={cx('flex gap-2 px-1 pb-1 min-h-0', wrap ? 'flex-wrap overflow-y-auto' : 'overflow-x-auto items-center')} role="list" aria-label="Gallery pictures">
          {leading && <div role="listitem" className="shrink-0">{leading}</div>}
          {items.map(it => (
            <div key={it.id} role="listitem" className="shrink-0">
              <button draggable data-testid="gallery-tile" data-id={it.id} title={`${it.prompt.slice(0, 80) || 'Picture'}\n${action}. Drag to place it.`} aria-label={`${action}: ${it.prompt.slice(0, 40) || 'picture'}`}
                onClick={() => onPick(it)}
                onDragStart={e => { e.dataTransfer.setData(GALLERY_MIME, JSON.stringify({ id: it.id, prompt: it.prompt, item: it })); e.dataTransfer.setData('text/plain', it.prompt); e.dataTransfer.effectAllowed = 'copy'; }}
                style={{ width: tile, height: tile }} className="rounded-lg overflow-hidden bg-black border border-line hover:border-accent focus:border-accent cursor-grab active:cursor-grabbing">
                <img src={imageUrl(it.id, 'thumb')} alt="" draggable={false} loading="lazy" className="w-full h-full object-cover" />
              </button>
            </div>
          ))}
          {state === 'error' && <div role="listitem" className="text-[11px] text-bad">Could not read the gallery.</div>}
          {state !== 'loading' && !items.length && state !== 'error' && <div role="listitem" className="text-[11px] text-faint">{query ? 'No pictures match.' : 'Nothing here yet. Pictures you create appear here.'}</div>}
        </div>
      )}
    </div>
  );
};

export const AddFileTile: React.FC<{ onClick: () => void; size?: number }> = ({ onClick, size = 64 }) => (
  <button onClick={onClick} aria-label="Add image from your computer" title="Add image from your computer" style={{ width: size, height: size }} className="shrink-0 rounded-lg border border-dashed border-line text-dim hover:text-ink hover:border-dim flex items-center justify-center"><ImagePlus size={18} /></button>
);
