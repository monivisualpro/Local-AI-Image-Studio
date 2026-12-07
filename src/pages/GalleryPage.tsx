import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { studio, imageUrl } from '../services/studio';
import { useStudio } from '../state/StudioContext';
import { Button, Chip, cx, inputCls } from '../components/ui';
import { Lightbox } from '../components/Lightbox';
import { useImageActions } from '../state/useImageActions';
import type { GalleryItem } from '../types/studio';

const PAGE = 60;

export const GalleryPage: React.FC = () => {
  const { galleryVersion, models, settings, toast } = useStudio();
  const act = useImageActions();
  const [items, setItems] = useState<GalleryItem[]>([]);
  const [total, setTotal] = useState(0);
  const [query, setQuery] = useState('');
  const [modelId, setModelId] = useState('');
  const [favorites, setFavorites] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [selecting, setSelecting] = useState(false);
  const [viewer, setViewer] = useState<number | null>(null);
  const [version, setVersion] = useState(0);
  const loading = useRef(false);

  const load = useCallback(async (offset: number) => {
    if (!studio || loading.current) return;
    loading.current = true;
    const r = await studio.gallery.list({ offset, limit: PAGE, query, modelId, favorites });
    setTotal(r.total);
    setItems(prev => (offset === 0 ? r.items : [...prev, ...r.items]));
    loading.current = false;
  }, [query, modelId, favorites]);

  useEffect(() => { const t = setTimeout(() => void load(0), 200); return () => clearTimeout(t); }, [load, galleryVersion, version]);

  const usedModels = useMemo(() => {
    const ids = new Set(items.map(i => i.modelId));
    return models.filter(m => ids.has(m.id));
  }, [items, models]);

  const toggle = (id: string) => setSelected(s => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const deleteSelected = async () => {
    if (!selected.size || !window.confirm(`Delete ${selected.size} image${selected.size > 1 ? 's' : ''} from your computer?`)) return;
    await act.remove(items.filter(i => selected.has(i.id)));
    setSelected(new Set()); setSelecting(false); setVersion(v => v + 1);
    toast('Deleted.', 'ok');
  };

  return (
    <div className="h-full flex flex-col min-h-0">
      <div className="flex flex-wrap items-center gap-3 p-5 border-b border-line/70">
        <input value={query} onChange={e => setQuery(e.target.value)} placeholder="Search prompts…" className={cx(inputCls, 'max-w-xs')} aria-label="Search prompts" />
        <select value={modelId} onChange={e => setModelId(e.target.value)} className={cx(inputCls, 'max-w-[200px]')} aria-label="Filter by model">
          <option value="">All models</option>
          {usedModels.map(m => <option key={m.id} value={m.id}>{m.name}</option>)}
        </select>
        <button onClick={() => setFavorites(f => !f)} className={cx('px-3 py-2 rounded-[12px] text-xs font-semibold border', favorites ? 'bg-[#FFB547]/10 border-[#FFB547]/40 text-[#FFB547]' : 'bg-raised border-line text-dim')}>★ Favourites</button>
        <div className="flex-1" />
        <span className="text-xs text-faint">{total} image{total === 1 ? '' : 's'}</span>
        {selecting ? (<>
          <Button size="sm" variant="danger" disabled={!selected.size} onClick={() => void deleteSelected()}>Delete {selected.size || ''}</Button>
          <Button size="sm" onClick={() => { setSelecting(false); setSelected(new Set()); }}>Done</Button>
        </>) : <Button size="sm" onClick={() => setSelecting(true)}>Select</Button>}
        {settings && <Button size="sm" onClick={() => void studio?.app.reveal(settings.outputsPath || '')}>Open folder</Button>}
      </div>

      <div className="flex-1 overflow-auto p-5">
        {items.length === 0 ? (
          <div className="h-full flex items-center justify-center text-sm text-faint text-center">{query || modelId || favorites ? 'No images match your filters.' : 'Your images will appear here. Go to Create and make your first one.'}</div>
        ) : (
          <>
            <div className="grid gap-3" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(190px, 1fr))' }}>
              {items.map((it, i) => (
                <div key={it.id} className="relative group rounded-[16px] overflow-hidden bg-black border border-line/70 hover:border-accent/50 aspect-square">
                  <button className="w-full h-full" onClick={() => (selecting ? toggle(it.id) : setViewer(i))} aria-label={it.prompt}>
                    <img src={imageUrl(it.id, 'thumb')} alt={it.prompt} loading="lazy" className="w-full h-full object-cover" />
                  </button>
                  {selecting && <span className={cx('absolute top-2 left-2 w-5 h-5 rounded-full border-2 flex items-center justify-center text-[11px]', selected.has(it.id) ? 'bg-accent border-accent text-black' : 'border-white/70')}>{selected.has(it.id) ? '✓' : ''}</span>}
                  {it.favorite && <span className="absolute top-2 right-2 text-[#FFB547] text-sm">★</span>}
                  <div className="absolute inset-x-0 bottom-0 p-2 bg-gradient-to-t from-black/90 to-transparent opacity-0 group-hover:opacity-100 transition-opacity pointer-events-none">
                    <div className="text-[11px] text-white line-clamp-2">{it.prompt}</div>
                    <div className="flex gap-1 pt-1"><Chip>{it.width}×{it.height}</Chip>{it.mode !== 'txt2img' && <Chip tone="warn">{it.mode === 'edit' ? 'edit' : 'img2img'}</Chip>}</div>
                  </div>
                </div>
              ))}
            </div>
            {items.length < total && <div className="flex justify-center pt-5"><Button onClick={() => void load(items.length)}>Load more</Button></div>}
          </>
        )}
      </div>
      {viewer !== null && <Lightbox items={items} index={viewer} onIndex={setViewer} onClose={() => setViewer(null)} onChanged={() => setVersion(v => v + 1)} />}
    </div>
  );
};
