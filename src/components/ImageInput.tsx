import React, { useCallback, useRef, useState } from 'react';
import { studio } from '../services/studio';
import { fileToDataUrl } from '../utils/images';
import { cx } from './ui';

export interface InputImage { id: string; name: string; dataUrl: string }

interface Props {
  images: InputImage[];
  max: number;
  onChange: (imgs: InputImage[]) => void;
  onPickGallery?: () => void;
  onParams?: (text: string) => void;
  label?: string;
}

let counter = 0;

/** Drop zone / paste / browse for input images. */
export const ImageInput: React.FC<Props> = ({ images, max, onChange, onPickGallery, onParams, label }) => {
  const [over, setOver] = useState(false);
  const [error, setError] = useState('');
  const ref = useRef<HTMLDivElement>(null);

  const add = useCallback(async (files: File[]) => {
    setError('');
    const imgs = files.filter(f => f.type.startsWith('image/'));
    if (!imgs.length) { setError('Please drop an image file (PNG, JPG or WEBP).'); return; }
    const added: InputImage[] = [];
    for (const f of imgs.slice(0, max - images.length || 1)) added.push({ id: `in${++counter}`, name: f.name || 'pasted image', dataUrl: await fileToDataUrl(f) });
    onChange(max === 1 ? added.slice(0, 1) : [...images, ...added].slice(0, max));
  }, [images, max, onChange]);

  const browse = async () => {
    if (!studio) return;
    const picked = await studio.app.selectImages();
    if (!picked.length) return;
    onChange(max === 1 ? [{ id: `in${++counter}`, name: picked[0].name, dataUrl: picked[0].dataUrl }] : [...images, ...picked.map(p => ({ id: `in${++counter}`, name: p.name, dataUrl: p.dataUrl }))].slice(0, max));
    if (picked[0].params && onParams) onParams(picked[0].params);
  };

  return (
    <div
      ref={ref}
      tabIndex={0}
      onDragOver={e => { e.preventDefault(); setOver(true); }}
      onDragLeave={() => setOver(false)}
      onDrop={e => { e.preventDefault(); setOver(false); void add([...e.dataTransfer.files]); }}
      onPaste={e => { const f = [...e.clipboardData.files]; if (f.length) { e.preventDefault(); void add(f); } }}
      className={cx('rounded-[16px] border-2 border-dashed p-3 transition-colors outline-none', over ? 'border-accent bg-accent/5' : 'border-line bg-inset focus:border-accent/50')}
    >
      {images.length === 0 ? (
        <div className="py-6 text-center space-y-2">
          <div className="text-sm text-ink">{label || 'Drop an image here'}</div>
          <div className="text-[11px] text-faint">or paste (Ctrl+V), or</div>
          <div className="flex justify-center gap-2">
            <button onClick={browse} className="px-3 py-1.5 rounded-[10px] bg-raised border border-line text-xs text-ink hover:bg-raised-2">Browse…</button>
            {onPickGallery && <button onClick={onPickGallery} className="px-3 py-1.5 rounded-[10px] bg-raised border border-line text-xs text-ink hover:bg-raised-2">From gallery</button>}
          </div>
        </div>
      ) : (
        <div className="space-y-2">
          <div className={cx('grid gap-2', max === 1 ? 'grid-cols-1' : 'grid-cols-3')}>
            {images.map(img => (
              <div key={img.id} className="relative group rounded-[12px] overflow-hidden bg-black">
                <img src={img.dataUrl} alt={img.name} className={cx('w-full object-contain', max === 1 ? 'max-h-56' : 'h-24 object-cover')} />
                {max > 1 && <span data-testid="in-num" className="absolute left-1 top-1 px-1.5 rounded bg-black/70 text-[10px] text-white font-mono">image {images.indexOf(img) + 1}</span>}
                {max > 1 && images.length > 1 && (
                  <div className="absolute left-1 bottom-1 flex gap-1 opacity-0 group-hover:opacity-100 focus-within:opacity-100">
                    <button aria-label={`Move image ${images.indexOf(img) + 1} earlier`} disabled={images.indexOf(img) === 0} onClick={() => { const i = images.indexOf(img), n = images.slice(); [n[i - 1], n[i]] = [n[i], n[i - 1]]; onChange(n); }} className="w-5 h-5 rounded bg-black/70 text-white text-xs disabled:opacity-30">‹</button>
                    <button aria-label={`Move image ${images.indexOf(img) + 1} later`} disabled={images.indexOf(img) === images.length - 1} onClick={() => { const i = images.indexOf(img), n = images.slice(); [n[i + 1], n[i]] = [n[i], n[i + 1]]; onChange(n); }} className="w-5 h-5 rounded bg-black/70 text-white text-xs disabled:opacity-30">›</button>
                  </div>
                )}
                <button onClick={() => onChange(images.filter(i => i.id !== img.id))} className="absolute top-1 right-1 w-6 h-6 rounded-full bg-black/70 text-white text-sm opacity-0 group-hover:opacity-100" aria-label={`Remove ${img.name}`}>×</button>
              </div>
            ))}
          </div>
          {images.length < max && (
            <div className="flex gap-2 justify-center">
              <button onClick={browse} className="px-3 py-1 rounded-[10px] bg-raised border border-line text-[11px] text-ink">Add another…</button>
              {onPickGallery && <button onClick={onPickGallery} className="px-3 py-1 rounded-[10px] bg-raised border border-line text-[11px] text-ink">From gallery</button>}
            </div>
          )}
        </div>
      )}
      {error && <div className="mt-2 text-[11px] text-[#FF5C70]">{error}</div>}
    </div>
  );
};
