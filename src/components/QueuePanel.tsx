import { ArrowDown, ArrowUp, Play, X } from 'lucide-react';
import type { QueueState } from '../services/genQueue';
import { Button } from './ui';

export const QueuePanel: React.FC<{ q: QueueState; onRemove: (id: number) => void; onMove: (id: number, d: -1 | 1) => void; onResume: () => void; onClear: () => void; busy: boolean }> = ({ q, onRemove, onMove, onResume, onClear, busy }) => {
  if (!q.jobs.length && !q.paused) return null;
  return (
    <div className="rounded-lg bg-inset border border-line/70 p-2 space-y-1.5" data-testid="queue-panel">
      <div className="flex items-center justify-between"><span className="text-xs font-semibold text-dim">Queue ({q.jobs.length})</span>
        <button className="text-[11px] text-accent hover:underline" onClick={onClear} data-testid="queue-clear">Clear</button></div>
      {q.paused && <div className="text-[11px] text-warn" data-testid="queue-paused">{q.note ?? 'Paused because the last job failed or was cancelled. Jobs are kept.'}{!busy && q.jobs.length > 0 && <> <button className="underline" onClick={onResume} data-testid="queue-resume">Resume</button></>}</div>}
      {q.jobs.map((j, i) => (
        <div key={j.id} className="flex items-center gap-1.5 text-xs" data-testid="queue-row">
          <span className="w-4 text-faint">{i + 1}</span>{j.thumbs?.map((t, k) => <img key={k} src={t} alt="" className="w-7 h-7 rounded object-cover border border-line/70" data-testid="queue-thumb" />)}<span className="flex-1 min-w-0 truncate" title={j.label}>{j.label}</span><span className="text-[10px] text-faint">{j.modelName}</span>
          <button aria-label="Move up" disabled={i === 0} onClick={() => onMove(j.id, -1)} className="text-dim disabled:opacity-30"><ArrowUp size={12} /></button>
          <button aria-label="Move down" disabled={i === q.jobs.length - 1} onClick={() => onMove(j.id, 1)} className="text-dim disabled:opacity-30"><ArrowDown size={12} /></button>
          <button aria-label="Remove from queue" onClick={() => onRemove(j.id)} className="text-dim hover:text-text"><X size={12} /></button>
        </div>
      ))}
      {q.paused && q.jobs.length > 0 && !busy && <Button size="sm" onClick={onResume}><Play size={12} /> Resume queue</Button>}
    </div>
  );
};
