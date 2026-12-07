import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Eraser, GripVertical, Loader2, MoreHorizontal, Sparkles, SlidersHorizontal, Wand2, X } from 'lucide-react';
import type { EditorController } from '../../editor/controller';
import { barActions, barKind } from '../../editor/taskBar';
import { maskBounds } from '../../editor/pixels';
import { ui } from '../../editor/uiState';
import { useAi } from './useAi';
import { cx } from '../ui';

const BTN = 'h-8 px-3 rounded-lg text-[12px] font-medium whitespace-nowrap transition-colors disabled:opacity-40 disabled:cursor-not-allowed';

/**
 * Floating contextual bar. With a selection it becomes the Generative Fill bar (prompt + Generate + Remove);
 * otherwise it offers the quick actions that make sense for the active layer. Draggable, always kept inside the canvas.
 */
export const FloatingBar: React.FC<{ ctl: EditorController; box: React.RefObject<HTMLDivElement | null> }> = ({ ctl, box }) => {
  const ai = useAi(ctl);
  const kind = barKind(ctl);
  const ref = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const [drag, setDrag] = useState<{ dx: number; dy: number }>({ dx: 0, dy: 0 });
  const [more, setMore] = useState(false);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const [hidden, setHidden] = useState<string>('');           // key of the context the user dismissed
  const dragging = useRef<{ x: number; y: number; dx: number; dy: number } | null>(null);
  const tick = ui.get().promptTick;

  const ctxKey = `${kind}:${ctl.doc.active?.id ?? ''}`;
  useEffect(() => { setDrag({ dx: 0, dy: 0 }); setMore(false); }, [kind]);
  useEffect(() => { if (tick) input.current?.focus(); }, [tick]);
  useLayoutEffect(() => { const r = ref.current?.getBoundingClientRect(); if (r && (Math.abs(r.width - size.w) > 1 || Math.abs(r.height - size.h) > 1)) setSize({ w: r.width, h: r.height }); });

  if (!ui.get().taskBar || kind === 'none' || hidden === ctxKey) return null;
  const b = box.current?.getBoundingClientRect();
  if (!b) return null;

  // anchor: just under the selection, else bottom-centre of the canvas
  const v = ctl.view, sel = ctl.doc.sel ?? ctl.inpaintMask, sb = sel ? maskBounds(sel) : null;
  let x = b.width / 2 - size.w / 2, y = b.height - size.h - 56;
  if (sb) { x = (sb.x + sb.w / 2) * v.zoom + v.ox - size.w / 2; y = (sb.y + sb.h) * v.zoom + v.oy + 14; }
  x = Math.max(8, Math.min(b.width - size.w - 8, x + drag.dx));
  y = Math.max(8, Math.min(b.height - size.h - 8, y + drag.dy));

  const actions = barActions(kind);
  const generate = () => { if (ai.s.prompt.trim()) void ai.fill(); else input.current?.focus(); };
  const onDown = (e: React.PointerEvent) => { dragging.current = { x: e.clientX, y: e.clientY, dx: drag.dx, dy: drag.dy }; (e.target as HTMLElement).setPointerCapture(e.pointerId); };
  const onMove = (e: React.PointerEvent) => { const d = dragging.current; if (d) setDrag({ dx: d.dx + e.clientX - d.x, dy: d.dy + e.clientY - d.y }); };
  const onUp = () => { dragging.current = null; };

  return (
    <div ref={ref} role="toolbar" aria-label="Contextual task bar" data-testid="floating-bar" data-kind={kind}
      className="absolute z-30 flex items-center gap-1.5 p-1.5 rounded-xl bg-panel/95 backdrop-blur border border-line shadow-[0_12px_36px_rgba(0,0,0,0.55)]"
      style={{ left: x, top: y, maxWidth: Math.max(280, b.width - 16) }}>
      <button aria-label="Move bar" title="Drag to move" onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} className="h-8 w-5 flex items-center justify-center text-faint hover:text-ink cursor-grab active:cursor-grabbing touch-none"><GripVertical size={14} /></button>

      {kind === 'selection' ? (<>
        <div className="flex items-center gap-1.5 h-8 px-2.5 rounded-lg bg-brand/15 text-ink text-[12px] font-semibold whitespace-nowrap"><Sparkles size={14} className="text-accent" />Generative Fill</div>
        <input ref={input} value={ai.s.prompt} onChange={e => ai.set({ prompt: e.target.value })} onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); generate(); } if (e.key === 'Escape') (e.target as HTMLInputElement).blur(); }}
          placeholder="Describe what to generate…" aria-label="Generative fill prompt" disabled={ai.busy}
          className="h-8 w-[220px] max-w-[40vw] rounded-lg bg-inset border border-line-soft px-3 text-[12px] text-ink placeholder:text-faint focus:border-accent outline-none" />
        {ai.busy ? (
          <button onClick={ai.cancel} className={cx(BTN, 'bg-bad/15 text-bad border border-bad/40 flex items-center gap-1.5')}><Loader2 size={13} className="animate-spin" />Cancel</button>
        ) : (
          <button onClick={generate} disabled={!ai.s.prompt.trim()} title={ai.problem || 'Generate into the selection (Enter)'} className={cx(BTN, 'bg-brand text-white hover:bg-brand-2')}>Generate</button>
        )}
        <button onClick={() => void ai.remove()} disabled={ai.busy || Boolean(ai.problem)} title={ai.problem || 'Remove the selected content and fill in the background'} className={cx(BTN, 'bg-raised text-ink hover:bg-raised-2 flex items-center gap-1.5')}><Eraser size={13} />Remove</button>
      </>) : (
        <div className="flex items-center gap-1 flex-wrap">
          {actions.slice(0, 5).map(a => (
            <button key={a.id} onClick={() => a.run(ctl)} disabled={a.enabled ? !a.enabled(ctl) : false}
              className={cx(BTN, a.danger ? 'bg-raised text-bad hover:bg-bad/15' : 'bg-raised text-ink hover:bg-raised-2')}>{a.label}</button>
          ))}
        </div>
      )}

      {kind === 'selection' && (
        <div className="relative">
          <button aria-label="More options" aria-expanded={more} onClick={() => setMore(m => !m)} className="h-8 w-8 rounded-lg flex items-center justify-center text-dim hover:text-ink hover:bg-raised"><MoreHorizontal size={16} /></button>
          {more && (
            <div role="menu" className="absolute right-0 bottom-10 w-52 rounded-xl bg-panel border border-line shadow-[0_12px_40px_rgba(0,0,0,0.55)] p-1.5">
              {actions.map(a => (
                <button key={a.id} role="menuitem" disabled={a.enabled ? !a.enabled(ctl) : false} onClick={() => { a.run(ctl); setMore(false); }}
                  className="w-full text-left px-3 py-1.5 rounded-lg text-[12px] text-ink hover:bg-raised disabled:opacity-40">{a.label}</button>
              ))}
              <div className="h-px bg-line-soft my-1" />
              <button role="menuitem" onClick={() => { ui.openAi('inpaint'); setMore(false); }} className="w-full flex items-center gap-2 px-3 py-1.5 rounded-lg text-[12px] text-ink hover:bg-raised"><SlidersHorizontal size={13} />Fill settings…</button>
              <button role="menuitem" disabled={ai.busy || !ai.s.prompt.trim()} onClick={() => { void ai.change(); setMore(false); }} className="w-full flex items-center gap-2 px-3 py-1.5 rounded-lg text-[12px] text-ink hover:bg-raised disabled:opacity-40"><Wand2 size={13} />Replace content (strength {Math.round(ai.s.strength * 100)}%)</button>
            </div>
          )}
        </div>
      )}
      <button aria-label="Hide bar" title="Hide until the context changes" onClick={() => setHidden(ctxKey)} className="h-8 w-7 rounded-lg flex items-center justify-center text-faint hover:text-ink hover:bg-raised"><X size={14} /></button>
    </div>
  );
};
