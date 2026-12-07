import { useEffect, useState } from 'react';
import { Plus, X } from 'lucide-react';
import { activeLoras, addLora, clampStrength, loadLoras, MAX_ACTIVE, saveLoras, type LoraEntry } from '../services/loras';
import { Button, cx } from './ui';

/** LoRA add-ons for the Create page. LoRAs only work with the model family they were trained for; the engine says so if they do not match. */
export const LoraPicker: React.FC<{ canPick: boolean; onChange: (l: { path: string; multiplier: number }[]) => void; pick: () => Promise<string | null>; notify: (m: string) => void; modelName?: string }> = ({ canPick, onChange, pick, notify, modelName }) => {
  const [list, setList] = useState<LoraEntry[]>(() => loadLoras());
  useEffect(() => { saveLoras(list); onChange(activeLoras(list)); }, [list]);   // eslint-disable-line react-hooks/exhaustive-deps
  const on = list.filter(e => e.on).length;
  const patch = (path: string, p: Partial<LoraEntry>) => setList(l => l.map(e => e.path === path ? { ...e, ...p } : e));
  const add = async () => {
    try { const f = await pick(); if (f) { addLora([], f); setList(l => addLora(l, f)); } } catch   // checked first: an error thrown inside the state updater would unmount the panel
     (e) { notify(e instanceof Error ? e.message : 'Could not add the file.'); }
  };
  return (
    <div className="space-y-2" data-testid="lora-picker">
      <div className="flex items-center justify-between"><span className="text-xs font-semibold text-dim">LoRA add-ons</span><span className="text-[11px] text-faint">{on} on (max {MAX_ACTIVE})</span></div>
      {list.length === 0 && <div className="text-[11px] text-faint" data-testid="lora-empty">No LoRA files added yet.</div>}
      {list.map(e => (
        <div key={e.path} className="rounded-lg bg-raised/60 border border-line/60 p-2 space-y-1" data-testid="lora-row">
          <div className="flex items-center gap-2">
            <input type="checkbox" aria-label={`Use ${e.name}`} checked={e.on} disabled={!e.on && on >= MAX_ACTIVE} onChange={ev => patch(e.path, { on: ev.target.checked })} />
            <span className="flex-1 min-w-0 truncate text-xs" title={e.path}>{e.name}</span>
            <button aria-label={`Remove ${e.name}`} title="Remove from the list (the file is not deleted)" className="text-dim hover:text-text" onClick={() => setList(l => l.filter(x => x.path !== e.path))}><X size={14} /></button>
          </div>
          <div className={cx('flex items-center gap-2', !e.on && 'opacity-50')}>
            <input type="range" aria-label={`Strength of ${e.name}`} min={-1} max={2} step={0.05} value={e.strength} onChange={ev => patch(e.path, { strength: clampStrength(ev.target.value) })} className="flex-1" />
            <span className="w-10 text-right text-[11px] font-mono text-dim">{e.strength.toFixed(2)}</span>
          </div>
        </div>
      ))}
      <Button size="sm" disabled={!canPick} onClick={add} title={canPick ? 'Choose a LoRA file on this computer' : 'Open the desktop app to add LoRA files'}><Plus size={13} /> Add LoRA file…</Button>
      <div className="text-[10px] text-faint">A LoRA only works with the model family it was trained for{modelName ? ` (current: ${modelName})` : ''}. If it does not match, the engine reports an error. Check each LoRA's own licence. Not tested with the engine in this build.</div>
    </div>
  );
};
