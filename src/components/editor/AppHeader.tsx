import React from 'react';
import { Boxes, ImageIcon, Images, Sparkles, Wand2, Type, Layers3, SlidersHorizontal, Cpu } from 'lucide-react';
import { useStudio, type Page } from '../../state/StudioContext';
import { cx } from '../ui';

/** The five top-level areas. Create and Models each own a second row of tabs (see SubTabs). */
export type Area = 'create' | 'design' | 'editor' | 'gallery' | 'models';
export const AREA_OF: Record<Page, Area> = { create: 'create', batch: 'create', design: 'design', editor: 'editor', gallery: 'gallery', models: 'models', settings: 'models' };
const AREAS: { area: Area; label: string; icon: React.ReactNode; page: Page }[] = [
  { area: 'create', label: 'Create', icon: <Sparkles size={15} />, page: 'create' },
  { area: 'design', label: 'Thumbnail Creator', icon: <ImageIcon size={15} />, page: 'design' },
  { area: 'editor', label: 'AI Editor', icon: <Wand2 size={15} />, page: 'editor' },
  { area: 'gallery', label: 'Gallery', icon: <Images size={15} />, page: 'gallery' },
  { area: 'models', label: 'Models', icon: <Boxes size={15} />, page: 'models' },
];

export const AppHeader: React.FC = () => {
  const { page, setPage } = useStudio();
  const here = AREA_OF[page];
  return (
    <header className="h-[52px] shrink-0 bg-panel border-b border-line-soft px-3 flex items-center gap-3 select-none" data-testid="app-header">
      <div className="flex items-center gap-2.5 pr-3 border-r border-line-soft h-8">
        <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-brand to-accent flex items-center justify-center shadow-[0_0_18px_rgba(36,123,255,0.35)]" aria-hidden>
          <ImageIcon size={18} className="text-white" />
        </div>
        <span className="text-[13px] font-extrabold tracking-wide text-ink whitespace-nowrap">AI IMAGE STUDIO</span>
      </div>
      <nav className="flex-1 flex justify-center min-w-0" aria-label="Main">
        <div role="tablist" className="flex items-center gap-1 p-1 rounded-xl bg-inset border border-line-soft overflow-x-auto">
          {AREAS.map(a => (
            <button key={a.area} role="tab" aria-selected={here === a.area} aria-label={a.label} title={a.label} onClick={() => setPage(a.page)}
              className={cx('flex items-center gap-2 px-4 h-8 rounded-lg text-[13px] font-medium whitespace-nowrap transition-colors',
                here === a.area ? 'bg-brand/25 text-ink ring-1 ring-brand/70 shadow-[inset_0_0_12px_rgba(36,123,255,0.25)]' : 'text-dim hover:text-ink hover:bg-raised')}>
              <span className={here === a.area ? 'text-accent' : ''}>{a.icon}</span><span className="hidden min-[900px]:inline">{a.label}</span>
            </button>
          ))}
        </div>
      </nav>
      <div className="w-[190px] shrink-0 hidden xl:block" aria-hidden />
    </header>
  );
};

type Sub = { key: string; label: string; icon: React.ReactNode; page: Page; create?: 't2i' | 'i2i' };
const CREATE_SUBS: Sub[] = [
  { key: 't2i', label: 'Text to Image', icon: <Type size={14} />, page: 'create', create: 't2i' },
  { key: 'i2i', label: 'Image to Image', icon: <Sparkles size={14} />, page: 'create', create: 'i2i' },
  { key: 'batch', label: 'Batch Prompt', icon: <Layers3 size={14} />, page: 'batch' },
];
const MODEL_SUBS: Sub[] = [
  { key: 'models', label: 'Models', icon: <Boxes size={14} />, page: 'models' },
  { key: 'env', label: 'Environment', icon: <Cpu size={14} />, page: 'settings' },
];

/** Second row of tabs for the Create and Models areas. Shows nothing for the other areas. */
export const SubTabs: React.FC = () => {
  const { page, setPage, createTab, setCreateTab } = useStudio();
  const area = AREA_OF[page];
  const subs = area === 'create' ? CREATE_SUBS : area === 'models' ? MODEL_SUBS : null;
  if (!subs) return null;
  const on = (s: Sub) => page === s.page && (!s.create || createTab === s.create);
  return (
    <div role="tablist" aria-label={area === 'create' ? 'Create modes' : 'Models and environment'} className="h-11 shrink-0 bg-panel border-b border-line-soft px-4 flex items-center gap-1.5" data-testid="sub-tabs">
      {subs.map(s => (
        <button key={s.key} role="tab" aria-selected={on(s)} onClick={() => { if (s.create) setCreateTab(s.create); setPage(s.page); }}
          className={cx('flex items-center gap-2 px-4 h-8 rounded-lg text-[13px] font-medium whitespace-nowrap transition-colors', on(s) ? 'bg-brand/25 text-ink ring-1 ring-brand/70' : 'text-dim hover:text-ink hover:bg-raised')}>
          <span className={on(s) ? 'text-accent' : ''}>{s.icon}</span>{s.label}
        </button>
      ))}
    </div>
  );
};
