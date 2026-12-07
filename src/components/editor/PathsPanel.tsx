import React, { useEffect, useRef, useState } from 'react';
import { Copy, FilePlus2, PaintBucket, PenLine, Save, Trash2, Wand2, Spline } from 'lucide-react';
import type { EditorController } from '../../editor/controller';
import { pathBounds, trace, type VPath } from '../../editor/paths';

/** Small preview of a path, scaled to fit. */
const Thumb: React.FC<{ path: VPath }> = ({ path }) => {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current; if (!c) return; const x = c.getContext('2d')!; x.clearRect(0, 0, c.width, c.height);
    const b = pathBounds(path); if (!b) return;
    const pad = 6, k = Math.min((c.width - pad * 2) / Math.max(1, b.w), (c.height - pad * 2) / Math.max(1, b.h));
    x.save(); x.translate((c.width - b.w * k) / 2 - b.x * k, (c.height - b.h * k) / 2 - b.y * k); x.scale(k, k);
    const p = new Path2D(); trace(p, path); x.fillStyle = 'rgba(54,200,255,0.18)'; x.fill(p, 'evenodd'); x.lineWidth = 1.6 / k; x.strokeStyle = '#36C8FF'; x.stroke(p); x.restore();
  });
  return <canvas ref={ref} width={72} height={72} style={{ width: 36, height: 36 }} className="rounded border border-line bg-black" />;
};

const btn = 'h-7 px-2 rounded-md text-[11px] bg-raised text-ink hover:bg-raised-2 disabled:opacity-35 flex items-center gap-1';

/** Paths: every path drawn with the Pen. Fill, stroke, make a selection, turn a selection back into a path. */
export const PathsPanel: React.FC<{ ctl: EditorController }> = ({ ctl }) => {
  const st = ctl.doc.paths, active = ctl.activePath;
  const [feather, setFeather] = useState(0);
  const [editing, setEditing] = useState<string | null>(null);
  const canDraw = Boolean(active && active.subs.some(s => s.pts.length > 1));
  return (
    <div className="flex flex-col min-h-0 flex-1" data-testid="paths-panel">
      <div className="flex-1 min-h-0 overflow-auto p-2 space-y-1.5">
        {st.paths.length === 0 && <div className="text-[11px] text-faint leading-relaxed px-1 py-3">No paths yet. Choose the Pen tool (P) and click on the picture to start one. Click-drag makes a curve; click the first point to close the shape.</div>}
        {st.paths.map(p => (
          <div key={p.id} onClick={() => ctl.selectPath(p.id)} data-path={p.id} role="button" tabIndex={0}
            className={'flex items-center gap-2 rounded-lg border px-2 py-1.5 cursor-pointer ' + (p.id === st.activeId ? 'bg-brand/20 border-brand/60' : 'bg-inset/60 border-line-soft hover:bg-raised/60')}>
            <Thumb path={p} />
            <div className="flex-1 min-w-0 text-xs text-ink">
              {editing === p.id
                ? <input autoFocus defaultValue={p.name} onClick={e => e.stopPropagation()} onFocus={e => e.target.select()} onBlur={e => { ctl.renamePath(p.id, e.target.value); setEditing(null); }} onKeyDown={e => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); if (e.key === 'Escape') setEditing(null); }} className="w-full bg-base border border-line rounded px-1 py-0.5 text-xs" />
                : <div className="truncate" onDoubleClick={() => setEditing(p.id)} title="Double-click to rename">{p.name}</div>}
              <div className="text-[10px] text-faint">{p.subs.length} shape{p.subs.length === 1 ? '' : 's'} · {p.subs.reduce((n, s) => n + s.pts.length, 0)} points{p.name === 'Work Path' ? ' · not saved' : ''}</div>
            </div>
            {p.name === 'Work Path' && <button aria-label="Save path" title="Save path" onClick={e => { e.stopPropagation(); ctl.savePath(p.id); }} className="text-dim hover:text-accent"><Save size={13} /></button>}
          </div>
        ))}
      </div>
      <div className="border-t border-line-soft p-2 space-y-1.5 shrink-0">
        <div className="flex flex-wrap gap-1">
          <button className={btn} disabled={!canDraw} onClick={() => ctl.fillPath()} title="Fill the path with the foreground colour"><PaintBucket size={12} />Fill</button>
          <button className={btn} disabled={!canDraw} onClick={() => ctl.strokePath()} title="Stroke the path with the foreground colour at the brush size"><PenLine size={12} />Stroke</button>
          <button className={btn} disabled={!canDraw} onClick={() => ctl.pathToSelection(feather)} title="Make selection from path (Ctrl+Enter)"><Wand2 size={12} />Selection</button>
          <button className={btn} disabled={!ctl.doc.sel} onClick={() => ctl.workPathFromSelection()} title="Turn the current selection into a path"><Spline size={12} />From selection</button>
        </div>
        <div className="flex items-center gap-1">
          <button className={btn} onClick={() => ctl.newPath()} title="Start a new path"><FilePlus2 size={12} />New</button>
          <button className={btn} disabled={!active} onClick={() => active && ctl.duplicatePath(active.id)}><Copy size={12} />Copy</button>
          <button className={btn + ' hover:text-danger'} disabled={!active} onClick={() => active && ctl.deletePath(active.id)}><Trash2 size={12} />Delete</button>
          <label className="ml-auto flex items-center gap-1 text-[10px] text-faint">Feather
            <input type="number" min={0} max={250} value={feather} onChange={e => setFeather(Math.max(0, Math.min(250, Number(e.target.value) || 0)))} aria-label="Selection feather in pixels" className="w-12 bg-base border border-line rounded px-1 py-0.5 text-[11px]" />px</label>
        </div>
      </div>
    </div>
  );
};
