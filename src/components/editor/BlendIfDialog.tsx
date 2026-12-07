import React, { useEffect, useState } from 'react';
import type { EditorController } from '../../editor/controller';
import { CHANNELS, FULL, clampQuad, type BlendIf, type BlendIfChannel, type Quad } from '../../editor/blendIf';
import { Button, cx } from '../ui';

const NAMES: Record<BlendIfChannel, string> = { gray: 'Gray', r: 'Red', g: 'Green', b: 'Blue' };
const POINTS = ['Black low', 'Black high', 'White low', 'White high'];

/** Blend If: ranges for the active layer and for what lies beneath it. A split point (low < high) fades over the gap. Live on the canvas; OK keeps it, Cancel restores. */
export const BlendIfDialog: React.FC<{ open: boolean; onClose: () => void; ctl: EditorController }> = ({ open, onClose, ctl }) => {
  const [b, setB] = useState<BlendIf>({});
  const [ch, setCh] = useState<BlendIfChannel>('gray');
  const [orig, setOrig] = useState<BlendIf | undefined>(undefined);
  const L = ctl.doc.active;
  useEffect(() => { if (open) { const cur = ctl.doc.active?.blendIf; setOrig(cur ? JSON.parse(JSON.stringify(cur)) : undefined); setB(cur ? JSON.parse(JSON.stringify(cur)) : {}); setCh('gray'); } }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!open) return null;
  const usable = L && L.kind !== 'group' && L.kind !== 'adjust';
  const pair = b[ch] ?? { this: FULL, under: FULL };
  const set = (which: 'this' | 'under', i: number, v: number) => {
    const q: Quad = [...pair[which]] as Quad; q[i] = v;
    const next: BlendIf = { ...b, [ch]: { ...pair, [which]: clampQuad(q, i) } };
    setB(next); ctl.setBlendIf(next, 'Blend If', false);
  };
  const reset = () => { setB({}); ctl.setBlendIf(undefined, 'Blend If', false); };
  const ok = () => { ctl.setBlendIf(b, 'Blend If'); onClose(); };
  const cancel = () => { ctl.setBlendIf(orig, 'Blend If', false); onClose(); };
  const bar = (which: 'this' | 'under', title: string) => (
    <div className="space-y-1" data-testid={`blendif-${which}`}>
      <div className="text-[11px] font-semibold text-dim">{title}</div>
      <div className="h-3 rounded" style={{ background: ch === 'gray' ? 'linear-gradient(90deg,#000,#fff)' : `linear-gradient(90deg,#000,${ch === 'r' ? '#f00' : ch === 'g' ? '#0f0' : '#00f'})` }} />
      {POINTS.map((n, i) => (
        <label key={n} className="flex items-center gap-2 text-[11px] text-dim"><span className="w-[70px] shrink-0">{n}</span>
          <input type="range" min={0} max={255} value={pair[which][i]} onChange={e => set(which, i, Number(e.target.value))} data-testid={`blendif-${which}-${i}`} className="flex-1" />
          <span className="w-8 text-right tabular-nums text-ink">{pair[which][i]}</span></label>
      ))}
    </div>
  );
  return (
    <div role="dialog" aria-label="Blend If" data-testid="blendif-dialog" className="fixed z-50 right-6 top-24 w-[330px] rounded-xl border border-line bg-panel p-3 shadow-2xl space-y-2.5">
      <div className="flex items-center justify-between"><div className="font-semibold text-ink">Blend If</div><div className="text-[10px] text-faint">{L ? L.name : ''}</div></div>
      {!usable ? <div className="text-xs text-dim">Select a picture, paint, text or shape layer first.</div> : <>
        <div className="flex gap-1.5">{CHANNELS.map(c => <button key={c} type="button" data-testid={`blendif-ch-${c}`} onClick={() => setCh(c)} className={cx('px-2.5 py-1 rounded-md text-[11px] font-semibold border', ch === c ? 'bg-accent/20 border-accent/50 text-ink' : 'bg-inset border-line-soft text-dim')}>{NAMES[c]}</button>)}</div>
        {bar('this', 'This layer')}
        {bar('under', 'Underlying layer')}
        <div className="text-[10px] text-faint">Pixels outside the black / white points are hidden; the gap between "low" and "high" fades smoothly (the standard Alt-split). Layer styles are included. Not saved in PSD files.</div>
      </>}
      <div className="flex justify-between pt-1"><Button size="sm" onClick={reset} data-testid="blendif-reset">Reset</Button><span className="flex gap-2"><Button size="sm" onClick={cancel}>Cancel</Button><Button size="sm" variant="primary" onClick={ok} data-testid="blendif-ok">OK</Button></span></div>
    </div>
  );
};
