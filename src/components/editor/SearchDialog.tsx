/** Edit > Search (Ctrl+F): type a command name and run it. Commands that are not available in this app are shown separately, with the reason. */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Modal, Button, cx, inputCls } from '../ui';
import type { CommandRegistry } from '../../editor/commandRegistry';
import { resolveCatalog } from '../../editor/menuCatalog';

export const SearchDialog: React.FC<{ open: boolean; onClose: () => void; registry: CommandRegistry }> = ({ open, onClose, registry }) => {
  const [q, setQ] = useState('');
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => { if (!open) return; setQ(''); const t = window.setTimeout(() => ref.current?.focus(), 80); return () => window.clearTimeout(t); }, [open]);
  const items = useMemo(() => resolveCatalog(registry.allIds(), id => registry.titleFor(id)).filter(i => !i.separator), [registry]);
  const q2 = q.trim().toLowerCase();
  const hits = q2 ? items.filter(i => (i.label + ' ' + i.path.join(' ')).toLowerCase().includes(q2)) : [];
  const live = hits.filter(i => i.cmd).slice(0, 40), gone = hits.filter(i => !i.cmd).slice(0, 10);
  const run = (id: string) => { onClose(); setTimeout(() => registry.run(id), 50); };
  return (
    <Modal open={open} onClose={onClose} title="Search" wide>
      <div className="text-[12px] space-y-2" data-testid="search-dialog">
        <input ref={ref} value={q} onChange={e => setQ(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') { const f = live.find(i => registry.isEnabled(i.cmd!)); if (f) run(f.cmd!); } }} placeholder="Type a command, for example Gaussian Blur" aria-label="Search commands" data-testid="search-input" className={cx(inputCls, '!w-full')} />
        <div className="max-h-[52vh] overflow-auto rounded-lg border border-line-soft divide-y divide-line/30" data-testid="search-results">
          {!q2 && <div className="p-3 text-dim">Search every menu command. Press Enter to run the first result.</div>}
          {q2 && hits.length === 0 && <div className="p-3 text-dim">No command matches.</div>}
          {live.map((i, n) => {
            const can = registry.isEnabled(i.cmd!);
            return (
              <div key={`${i.cmd}-${n}`} className="flex items-center gap-2 px-2 py-1">
                <span className="w-56 shrink-0 text-[10px] text-faint truncate">{i.path.join(' ▸ ')}</span>
                <button disabled={!can} onClick={() => run(i.cmd!)} title={can ? `Run: ${registry.titleFor(i.cmd!)}` : 'Needs a document or layer first'} className={cx('flex-1 text-left rounded px-1.5 py-0.5', can ? 'text-ink hover:bg-inset' : 'text-faint cursor-not-allowed')}>{i.label}</button>
                <span className="w-28 text-right font-mono text-[10px] text-faint">{i.shortcut}</span>
              </div>);
          })}
          {gone.length > 0 && <div className="px-2 py-1 text-[10px] uppercase tracking-wide text-faint bg-raised/40">Not available in this app</div>}
          {gone.map((i, n) => (
            <div key={`g${n}`} className="px-2 py-1" data-testid="search-unavailable"><span className="text-faint">{i.path.join(' ▸ ')}</span>{i.notPlanned && <span className="block text-[10px] text-faint/80">{i.notPlanned}</span>}</div>
          ))}
        </div>
      </div>
      <div className="flex justify-end"><Button onClick={onClose}>Close</Button></div>
    </Modal>
  );
};
