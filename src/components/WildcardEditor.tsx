import { useEffect, useState } from 'react';
import { Shuffle, X } from 'lucide-react';
import { NAME_RE, parseLines, saveLists, type WildcardLists } from '../services/wildcards';
import { Button } from './ui';

/** Lists for prompt wildcards: write `__name__` in a prompt to pick a random line; `{a|b|c}` picks inline. */
export const WildcardEditor: React.FC<{ lists: WildcardLists; setLists: (l: WildcardLists) => void }> = ({ lists, setLists }) => {
  const [open, setOpen] = useState(false), [name, setName] = useState(''), [text, setText] = useState(''), [err, setErr] = useState('');
  useEffect(() => { saveLists(lists); }, [lists]);
  const save = () => {
    const n = name.trim().toLowerCase(); if (!NAME_RE.test(n)) { setErr('Use letters, numbers, - and _ (up to 32), starting with a letter or number.'); return; }
    const lines = parseLines(text); if (!lines.length) { setErr('Add at least one line.'); return; }
    setErr(''); setLists({ ...lists, [n]: lines }); setName(''); setText('');
  };
  const names = Object.keys(lists).sort();
  return (
    <div data-testid="wildcards">
      <button type="button" aria-expanded={open} onClick={() => setOpen(o => !o)} className="flex items-center gap-1 text-[11px] text-accent hover:underline" data-testid="wc-toggle"><Shuffle size={12} /> Wildcards{names.length ? ` (${names.length})` : ''}</button>
      {open && (
        <div className="mt-1.5 rounded-lg bg-inset border border-line/70 p-2 space-y-1.5" data-testid="wc-panel">
          <div className="text-[10px] text-faint">Write <code>{'{red|blue|green}'}</code> in a prompt to pick one at random, or <code>__name__</code> to pick a random line from a list below. Each Generate picks again; the prompt that was used is what the gallery stores.</div>
          {names.map(n => (
            <div key={n} className="flex items-center gap-2 text-xs" data-testid="wc-row"><code className="text-accent">__{n}__</code><span className="text-faint">{lists[n].length} lines</span>
              <button className="ml-auto text-dim hover:text-text" aria-label={`Edit ${n}`} onClick={() => { setName(n); setText(lists[n].join('\n')); }}>Edit</button>
              <button aria-label={`Delete ${n}`} className="text-dim hover:text-text" onClick={() => { const { [n]: _, ...rest } = lists; setLists(rest); }}><X size={13} /></button></div>
          ))}
          <input value={name} onChange={e => setName(e.target.value)} placeholder="List name, e.g. color" aria-label="Wildcard list name" className="w-full rounded-md bg-raised border border-line/60 px-2 py-1 text-xs" />
          <textarea value={text} onChange={e => setText(e.target.value)} rows={4} placeholder={'One option per line\nred\nblue'} aria-label="Wildcard list lines" className="w-full rounded-md bg-raised border border-line/60 px-2 py-1 text-xs" />
          {err && <div className="text-[11px] text-warn" data-testid="wc-error">{err}</div>}
          <Button size="sm" onClick={save} data-testid="wc-save">Save list</Button>
        </div>
      )}
    </div>
  );
};
