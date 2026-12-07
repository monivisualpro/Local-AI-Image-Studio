import React, { useEffect, useRef } from 'react';
import { ChevronDown, ChevronRight } from 'lucide-react';
import { AddFileTile, GalleryStrip } from '../GalleryStrip';
import type { GalleryItem } from '../../types/studio';
import type { EditorController } from '../../editor/controller';
import type { CommandRegistry } from '../../editor/commandRegistry';
import type { BottomTab } from '../../editor/uiState';
import { ui } from '../../editor/uiState';
import { cx } from '../ui';

/** Workflows are built from existing commands. They are one-click shortcuts, not a macro recorder. */
const WORKFLOWS: { label: string; hint: string; steps: string[] }[] = [
  { label: 'Clean up photo', hint: 'Noise reduction, then auto enhance', steps: ['filter-denoise', 'filter-enhance'] },
  { label: 'Crisp & enhanced', hint: 'Auto enhance, then sharpen', steps: ['filter-enhance', 'filter-sharpen'] },
  { label: 'Soft focus', hint: 'Blur the active layer', steps: ['filter-blur'] },
  { label: 'Flatten & export PNG', hint: 'Flatten all layers, then export', steps: ['layer-flatten', 'file-export'] },
];

export const BottomDock: React.FC<{ ctl: EditorController; registry: CommandRegistry; tab: BottomTab; onAddImage: () => void; onGallery: (i: GalleryItem) => void; folded: boolean }> = ({ ctl, registry, tab, onAddImage, onGallery, folded }) => {
  const doc = ctl.doc, hist = doc.historyList();
  const cur = useRef<HTMLButtonElement>(null);
  useEffect(() => { cur.current?.scrollIntoView({ block: 'nearest' }); }, [hist.length, doc.version]);
  return (
    <div className={cx('shrink-0 bg-panel border-t border-line-soft flex flex-col min-h-0', folded ? 'h-7' : 'h-[150px]')} data-testid="bottom-dock">
      <div className="h-7 shrink-0 flex items-center border-b border-line-soft" onDoubleClick={() => ui.toggleCollapsed('bottom')}>
        <button data-testid="collapse-bottom" aria-expanded={!folded} aria-label={`${folded ? 'Expand' : 'Collapse'} gallery and history`} title={`${folded ? 'Expand' : 'Collapse'} gallery and history`} onClick={() => ui.toggleCollapsed('bottom')} className="w-7 h-7 flex items-center justify-center text-dim hover:text-ink">{folded ? <ChevronRight size={14} /> : <ChevronDown size={14} />}</button>
        <span className="text-[11px] font-semibold text-ink">Gallery · History</span>
      </div>
      {!folded && <div className="flex-1 min-h-0 flex">
      <div className="flex-1 min-w-0 min-h-0 p-1.5 flex flex-col" data-testid="bottom-gallery">
        <GalleryStrip action="Add as a layer" tile={72} onPick={onGallery} leading={<AddFileTile onClick={onAddImage} size={72} />} className="flex-1" />
      </div>
      <div className="w-[300px] shrink-0 border-l border-line-soft flex flex-col min-h-0">
        <div role="tablist" className="flex border-b border-line-soft">
          {(['history', 'actions'] as const).map(t => <button key={t} role="tab" aria-selected={tab === t} onClick={() => ui.set({ bottomTab: t })} className={cx('flex-1 h-7 text-[11px] font-semibold capitalize', tab === t ? 'text-accent border-b-2 border-accent' : 'text-dim hover:text-ink')}>{t}</button>)}
        </div>
        <div className="flex-1 min-h-0 overflow-auto p-1">
          {tab === 'history' && (hist.length <= 1 && !doc.canUndo
            ? <div className="text-[11px] text-faint p-2">No steps yet.</div>
            : hist.map(h => <button key={h.index} ref={h.current ? cur : undefined} onClick={() => ctl.historyGoto(h.index)} aria-current={h.current} className={cx('w-full text-left px-2 py-0.5 rounded text-[11px] truncate', h.current ? 'bg-brand/25 text-ink' : h.index > hist.findIndex(x => x.current) ? 'text-faint hover:bg-raised' : 'text-dim hover:bg-raised hover:text-ink')}>{h.label}</button>))}
          {tab === 'actions' && <>
            {WORKFLOWS.filter(w => w.steps.every(s => registry.has(s))).map(w => (
              <button key={w.label} title={w.hint} disabled={!registry.isEnabled(w.steps[0])} onClick={() => { for (const s of w.steps) if (!registry.run(s)) break; }} className="w-full text-left px-2 py-1 rounded text-[11px] text-ink hover:bg-raised disabled:opacity-35">{w.label}<span className="block text-[10px] text-faint">{w.hint}</span></button>
            ))}
            <div className="text-[10px] text-faint px-2 pt-1">Built-in one-click workflows. Recording your own actions is not available.</div>
          </>}
        </div>
      </div>
      </div>}
    </div>
  );
};
