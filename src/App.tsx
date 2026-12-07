import React, { useEffect, useState } from 'react';
import { PageActiveProvider, PageErrorBoundary } from './state/PageActive';
import { StudioProvider, useStudio } from './state/StudioContext';
import { AppHeader, SubTabs } from './components/editor/AppHeader';
import { Button, Modal, cx } from './components/ui';
import { CreatePage } from './pages/CreatePage';
import { DesignPage } from './pages/DesignPage';
import { EditorPage } from './pages/EditorPage';
import { BatchPage } from './pages/BatchPage';
import { GalleryPage } from './pages/GalleryPage';
import { ModelsPage } from './pages/ModelsPage';
import { SettingsPage } from './pages/SettingsPage';

const Toasts: React.FC = () => {
  const { toasts } = useStudio();
  return (
    <div className="fixed bottom-5 right-5 z-[60] space-y-2 w-[360px]">
      {toasts.map(t => (
        <div key={t.id} className={cx('rounded-[14px] px-4 py-3 text-xs border shadow-xl', t.kind === 'error' ? 'bg-[#2A1217] border-[#FF5C70]/40 text-[#FFB0BB]' : t.kind === 'ok' ? 'bg-[#10241A] border-[#32D583]/40 text-[#9FEAC4]' : 'bg-[#14233A] border-line text-ink')} role="status">{t.text}</div>
      ))}
    </div>
  );
};

const PAGE_TITLES: Record<string, string> = { create: 'Create', design: 'Thumbnail Creator', editor: 'AI Editor', batch: 'Batch Prompt', gallery: 'Gallery', models: 'Models', settings: 'Settings' };

const Shell: React.FC = () => {
  const { page, settings, patchSettings, desktop } = useStudio();
  useEffect(() => { document.documentElement.classList.add('dark'); }, []);
  // Create, Thumbnail Creator, AI Editor and Batch stay mounted after their first visit (hidden, not destroyed), so switching tabs keeps everything.
  const KEEP = ['create', 'design', 'editor', 'batch'] as const;
  const [visited, setVisited] = useState<Set<string>>(() => new Set([page]));
  useEffect(() => { setVisited(v => (v.has(page) ? v : new Set(v).add(page))); }, [page]);
  const keep: Record<string, [string, React.ReactNode]> = { create: ['Create', <CreatePage />], design: ['Thumbnail Creator', <DesignPage />], editor: ['AI Editor', <EditorPage />], batch: ['Batch', <BatchPage />] };
  const showNotice = desktop && settings && !settings.acknowledgedNotice;
  return (
    <div className="h-screen flex flex-col bg-base text-ink overflow-hidden">
      <AppHeader />
      <nav aria-label="Section modes"><SubTabs /></nav>
      <main className="flex-1 min-w-0 min-h-0 relative">
        <h1 className="sr-only">{PAGE_TITLES[page] ?? 'Local AI Image Studio'}</h1>
        {KEEP.filter(k => visited.has(k) || page === k).map(k => (
          <div key={k} data-page={k} data-active={page === k} aria-hidden={page !== k} {...(page !== k ? { inert: true } : {})} className={cx('absolute inset-0', page !== k && 'invisible pointer-events-none')}>
            <PageActiveProvider value={page === k}><PageErrorBoundary name={keep[k][0]}>{keep[k][1]}</PageErrorBoundary></PageActiveProvider>
          </div>
        ))}
        {page === 'gallery' && <PageErrorBoundary name="Gallery"><GalleryPage /></PageErrorBoundary>}
        {page === 'models' && <PageErrorBoundary name="Models"><ModelsPage /></PageErrorBoundary>}
        {page === 'settings' && <PageErrorBoundary name="Settings"><SettingsPage /></PageErrorBoundary>}
      </main>
      <Toasts />
      <Modal open={Boolean(showNotice)} onClose={() => void patchSettings({ acknowledgedNotice: true })} title="Welcome to Local AI Image Studio">
        <div className="space-y-3 text-xs text-dim leading-relaxed">
          <p>Everything runs <b className="text-ink">on your computer</b>. Your prompts and images never leave it. The only downloads are the engine and the models you choose.</p>
          <p><b className="text-ink">Quick start:</b> 1) Models ▸ Environment → Install engine. 2) Models → download <i>FLUX.2 [klein] 4B</i> (a great first model). 3) Create.</p>
          <p>Every model shows its licence and what you may use it for. You are responsible for what you create: no sexual content involving minors, no realistic images of real people without consent, and follow your local laws. Community models may have no content filter.</p>
          <div className="flex justify-end"><Button variant="primary" onClick={() => void patchSettings({ acknowledgedNotice: true })}>I understand</Button></div>
        </div>
      </Modal>
    </div>
  );
};

export default function App() {
  return <StudioProvider><Shell /></StudioProvider>;
}
