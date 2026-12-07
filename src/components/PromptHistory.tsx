import { useEffect, useState } from 'react';
import { FileImage, History, Star, X } from 'lucide-react';
import { loadHistory, removePrompt, saveHistory, toggleFav, view, type PromptEntry } from '../services/promptHistory';
import { cx } from './ui';

/** Past prompts: click to reuse, star to keep. `list` and `setList` live in the page so it can add a prompt when you generate. */
export const PromptHistory: React.FC<{ list: PromptEntry[]; setList: (l: PromptEntry[]) => void; onUse: (e: PromptEntry) => void; onPng?: (file: File) => void }> = ({ list, setList, onUse, onPng }) => {
  const [open, setOpen] = useState(false), [q, setQ] = useState('');
  useEffect(() => { saveHistory(list); }, [list]);
  const rows = view(list, q);
  return (
    <div data-testid="prompt-history">
      {onPng && <label className="float-right flex items-center gap-1 text-[11px] text-accent hover:underline cursor-pointer" title="Fill the form from a PNG made by this app or by other tools that store settings in the file"><FileImage size={12} /> Read settings from a PNG…<input type="file" accept="image/png" className="sr-only" data-testid="ph-png" onChange={e => { const f = e.target.files?.[0]; e.target.value = ''; if (f) onPng(f); }} /></label>}
      <button type="button" aria-expanded={open} onClick={() => setOpen(o => !o)} className="flex items-center gap-1 text-[11px] text-accent hover:underline" data-testid="ph-toggle"><History size={12} /> Prompt history{list.length ? ` (${list.length})` : ''}</button>
      {open && (
        <div className="mt-1.5 rounded-lg bg-inset border border-line/70 p-2 space-y-1.5" data-testid="ph-panel">
          <input value={q} onChange={e => setQ(e.target.value)} placeholder="Search past prompts…" aria-label="Search past prompts" className="w-full rounded-md bg-raised border border-line/60 px-2 py-1 text-xs" />
          {rows.length === 0 && <div className="text-[11px] text-faint" data-testid="ph-empty">{list.length ? 'No prompt matches.' : 'Prompts you generate with are kept here.'}</div>}
          <div className="max-h-48 overflow-y-auto space-y-1">
            {rows.map(e => (
              <div key={e.text} className="flex items-start gap-1.5 rounded-md hover:bg-raised/70 p-1" data-testid="ph-row">
                <button type="button" aria-label={e.fav ? 'Remove star' : 'Star this prompt'} aria-pressed={e.fav} onClick={() => setList(toggleFav(list, e.text))} className={cx('mt-0.5', e.fav ? 'text-warn' : 'text-dim hover:text-text')}><Star size={13} fill={e.fav ? 'currentColor' : 'none'} /></button>
                <button type="button" className="flex-1 min-w-0 text-left text-xs leading-snug line-clamp-3" title="Use this prompt" onClick={() => { onUse(e); setOpen(false); }}>{e.text}</button>
                <button type="button" aria-label="Delete from history" className="mt-0.5 text-dim hover:text-text" onClick={() => setList(removePrompt(list, e.text))}><X size={13} /></button>
              </div>
            ))}
          </div>
          <div className="text-[10px] text-faint">Kept on this computer only. Stars are never dropped when old prompts are cleared.</div>
        </div>
      )}
    </div>
  );
};
