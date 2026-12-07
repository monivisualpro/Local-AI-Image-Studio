import React, { useEffect, useRef, useState } from 'react';
import { Anchor, Aperture, Ban, Bandage, Blend, Bolt, Brain, Brush, ChevronsLeft, ChevronsRight, Circle, CircleDashed, CircleDot, CircleMinus, CirclePlus, Columns3, Crop, Crosshair, Diamond, Dot, Droplet, Droplets, Eclipse, Eraser, Eye, Fingerprint, Frame, Grid3x3, Hand, Hexagon, History, Lasso, LetterText, ListOrdered, Magnet, Moon, MousePointer, MousePointer2, Move, PaintBucket, PaintbrushVertical, Palette, PenLine, PenTool, Pencil, Pentagon, Pipette, RectangleHorizontal, Replace, RotateCw, Rows3, Ruler, RulerDimensionLine, Scan, ScanSearch, ScanText, ScissorsLineDashed, Shapes, Slash, Slice, Sparkles, Spline, SquareDashed, SquareMousePointer, Stamp, Star, StickyNote, Sun, SwatchBook, TextSelect, Triangle, Type, Wand, WandSparkles, Waves, ZoomIn, Search, ArrowLeftRight, RotateCcw } from 'lucide-react';
import { TOOL_ICON_NAMES } from './toolIconNames';
import type { ToolId } from '../../editor/types';
import { TOOL_DEFS, GROUP_ORDER, GROUP_LABEL, groupTools, findTools, type ToolDef, type GroupId } from '../../editor/toolRegistry';
import { cx } from '../ui';

const I = 17;
const COMPONENTS: Record<string, React.ComponentType<{ size?: number }>> = { Anchor, Aperture, Bandage, Blend, Bolt, Brain, Brush, Circle, CircleDashed, CircleDot, CircleMinus, CirclePlus, Columns3, Crop, Crosshair, Diamond, Droplet, Droplets, Eclipse, Eraser, Eye, Fingerprint, Frame, Grid3x3, Hand, Hexagon, History, Lasso, LetterText, ListOrdered, Magnet, Moon, MousePointer, MousePointer2, Move, PaintBucket, PaintbrushVertical, Palette, PenLine, PenTool, Pencil, Pentagon, Pipette, RectangleHorizontal, Replace, RotateCw, Rows3, Ruler, RulerDimensionLine, Scan, ScanSearch, ScanText, ScissorsLineDashed, Shapes, Slash, Slice, Sparkles, Spline, SquareDashed, SquareMousePointer, Stamp, Star, StickyNote, Sun, SwatchBook, TextSelect, Triangle, Type, Wand, WandSparkles, Waves, ZoomIn };
const iconOf = (id: string) => { const C = COMPONENTS[TOOL_ICON_NAMES[id]]; return C ? <C size={I} /> : <Dot size={I} />; };   // an unknown tool gets a neutral dot, never a "no entry" sign

export interface ToolInfo { id: ToolId; icon: React.ReactNode; label: string; key: string; hint: string; group: string; status: ToolDef['status']; note?: string }
/** Real, selectable tools (derived from the shared tool registry). */
export const TOOLS: ToolInfo[] = TOOL_DEFS.filter(t => t.status !== 'unavailable' && !String(t.id).startsWith('x-') && t.id !== 'colorRange')
  .map(t => ({ id: t.id as ToolId, icon: iconOf(String(t.id)), label: t.name, key: t.key, hint: t.tip + (t.note ? ` (${t.note})` : ''), group: t.group, status: t.status, note: t.note }));

/** Toolbar groups in display order; a group with several tools gets a flyout. */
const SEP_BEFORE = new Set<GroupId>(['select', 'sample', 'paint', 'pen', 'ai']);

export const Toolbar: React.FC<{ tool: ToolId; lastInGroup?: Record<string, string>; onTool: (t: ToolId) => void; fg: string; bg: string; onFg: (c: string) => void; onBg: (c: string) => void; onSwap: () => void; onReset: () => void; wide?: boolean; onWide?: () => void }> = ({ tool, lastInGroup, onTool, fg, bg, onFg, onBg, onSwap, onReset, wide = false, onWide }) => {
  const [open, setOpen] = useState<string | null>(null);
  const [pos, setPos] = useState<{ top: number; left: number }>({ top: 0, left: 0 });
  const [last, setLast] = useState<Record<string, ToolId>>({});
  const [find, setFind] = useState(false);
  const [q, setQ] = useState('');
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => { if (!root.current?.contains(e.target as Node)) setOpen(null); };
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(null); };
    window.addEventListener('mousedown', close); window.addEventListener('keydown', esc);
    return () => { window.removeEventListener('mousedown', close); window.removeEventListener('keydown', esc); };
  }, [open]);
  const pick = (g: string, id: ToolId) => { setLast(l => ({ ...l, [g]: id })); onTool(id); setOpen(null); };

  return (
    <div ref={root} data-testid="toolbar" data-wide={wide} className={cx(wide ? 'w-[92px]' : 'w-[52px]', 'shrink-0 bg-panel border-r border-line-soft py-1 flex flex-col items-center overflow-visible relative z-20')} role="toolbar" aria-label="Tools" aria-orientation="vertical">
      <button data-testid="toolbar-width" onClick={onWide} aria-pressed={wide} aria-label={wide ? 'Collapse toolbar to one column' : 'Expand toolbar to two columns'} title={wide ? 'Collapse to one column' : 'Expand to two columns'} className="shrink-0 w-full h-5 flex items-center justify-center text-faint hover:text-ink hover:bg-raised">{wide ? <ChevronsLeft size={13} /> : <ChevronsRight size={13} />}</button>
      <div className={cx('flex-1 min-h-0 w-full overflow-y-auto overflow-x-hidden grid content-start justify-items-center gap-0.5 py-1', wide ? 'grid-cols-2' : 'grid-cols-1')} data-testid="toolbar-tools">
      {GROUP_ORDER.map(g => {
        const items = TOOLS.filter(t => t.group === g);
        const blocked = TOOL_DEFS.filter(t => t.group === g && t.status === 'unavailable');
        if (!items.length) return null;
        const effTool = tool === 'shape' ? (lastInGroup?.shape ?? 'rectangle') : tool;
        const activeIn = items.find(t => t.id === effTool);
        const shown = activeIn ?? items.find(t => t.id === (lastInGroup?.[g] ?? last[g])) ?? items[0];
        const multi = items.length > 1 || blocked.length > 0;
        const toggle = (el: HTMLElement) => { const r = el.getBoundingClientRect(); setPos({ top: Math.min(r.top, window.innerHeight - 40 - (items.length + blocked.length) * 32), left: (root.current?.getBoundingClientRect().right ?? r.right) + 4 }); setOpen(open === g ? null : g); };
        return (
          <React.Fragment key={g}>
            {SEP_BEFORE.has(g) && <div className="col-span-full flex justify-center my-1"><div className="w-7 h-px bg-line-soft" /></div>}
            <div className="relative">
              <button onClick={() => pick(g, shown.id)} onContextMenu={e => { if (multi) { e.preventDefault(); toggle(e.currentTarget); } }}
                title={`${shown.label} (${shown.key})${multi ? '\nRight-click or use the corner arrow for more tools' : ''}\n${shown.hint}`} aria-label={shown.label} aria-pressed={Boolean(activeIn)} data-tool={shown.id}
                className={cx('w-9 h-9 rounded-lg flex items-center justify-center transition-colors', activeIn ? 'bg-brand text-white shadow-[0_0_14px_rgba(36,123,255,0.45)]' : 'text-dim hover:bg-raised hover:text-ink')}>
                {shown.icon}
              </button>
              {multi && (
                <button aria-label={`More ${g} tools`} aria-expanded={open === g} onClick={e => toggle(e.currentTarget)}
                  className="absolute right-0 bottom-0 w-3.5 h-3.5 flex items-end justify-end text-faint hover:text-accent">
                  <svg width="7" height="7" viewBox="0 0 7 7" aria-hidden><path d="M7 0 L7 7 L0 7 Z" fill="currentColor" /></svg>
                </button>
              )}
              {open === g && (
                <div role="menu" style={{ position: 'fixed', top: pos.top, left: pos.left }} className="z-50 w-64 rounded-xl bg-panel border border-line shadow-[0_12px_40px_rgba(0,0,0,0.55)] p-1.5">
                  {items.map(t => (
                    <button key={t.id} role="menuitem" onClick={() => pick(g, t.id)} data-tool={t.id}
                      className={cx('w-full flex items-center gap-2.5 px-2.5 py-1.5 rounded-lg text-[12px] text-left', t.id === effTool ? 'bg-brand/25 text-ink' : 'text-dim hover:bg-raised hover:text-ink')}>
                      <span className="w-5 flex justify-center">{t.icon}</span><span className="flex-1">{t.label}</span><kbd className="text-[10px] text-faint font-mono">{t.key}</kbd>
                    </button>
                  ))}
                  {blocked.map(t => (
                    <div key={t.id} role="menuitem" aria-disabled="true" data-tool-unavailable={t.id} title={`${t.name}: not available. ${t.note ?? ''}`}
                      className="w-full flex items-center gap-2.5 px-2.5 py-1.5 rounded-lg text-[12px] text-faint cursor-not-allowed">
                      <span className="w-5 flex justify-center"><Ban size={14} /></span><span className="flex-1 truncate">{t.name}</span><span className="text-[9px] uppercase tracking-wide">unavailable</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </React.Fragment>
        );
      })}
      </div>
      <div className="shrink-0 flex flex-col items-center pt-1 border-t border-line-soft w-full">
      <button onClick={() => setFind(f => !f)} title="Find a tool (search by name or shortcut)" aria-label="Find a tool" data-testid="tool-finder-btn" className="w-9 h-8 rounded-lg flex items-center justify-center text-dim hover:bg-raised hover:text-ink mb-1"><Search size={15} /></button>
      {find && (
        <div className="fixed left-[60px] bottom-4 z-50 w-72 rounded-xl bg-panel border border-line shadow-[0_12px_40px_rgba(0,0,0,0.55)] p-2" data-testid="tool-finder">
          <input autoFocus value={q} onChange={e => setQ(e.target.value)} onKeyDown={e => { e.stopPropagation(); if (e.key === 'Escape') setFind(false); }} placeholder="Find a tool… (name, key, group)" aria-label="Find a tool"
            className="w-full h-8 rounded-lg bg-inset border border-line px-2.5 text-[12px] text-ink placeholder:text-faint outline-none focus:border-accent" />
          <div className="mt-1.5 max-h-72 overflow-y-auto">
            {findTools(q).map(t => (
              <button key={String(t.id)} disabled={t.status === 'unavailable'} onClick={() => { onTool(t.id as ToolId); setFind(false); }} data-find={t.id}
                title={t.note ? `${t.tip} — ${t.note}` : t.tip}
                className={cx('w-full flex items-center gap-2 px-2 py-1 rounded-lg text-[12px] text-left', t.status === 'unavailable' ? 'text-faint cursor-not-allowed' : 'text-dim hover:bg-raised hover:text-ink')}>
                <span className="w-5 flex justify-center">{iconOf(String(t.id))}</span><span className="flex-1 truncate">{t.name}</span>
                <span className="text-[10px] text-faint">{t.status === 'unavailable' ? 'unavailable' : t.status === 'partial' ? 'partial' : ''}</span><kbd className="text-[10px] text-faint font-mono w-5 text-right">{t.key}</kbd>
              </button>
            ))}
          </div>
          <div className="px-1 pt-1 text-[10px] text-faint">Press a tool's key to pick it; Shift+key cycles the tools in its group.</div>
        </div>
      )}
      {/* foreground / background colours */}
      <div className="relative w-10 h-10 mb-1" title="Foreground / background colour">
        <label className="absolute left-4 top-4 w-5 h-5 rounded-sm border border-line cursor-pointer" style={{ background: bg }}><input type="color" value={bg} onChange={e => onBg(e.target.value)} aria-label="Background colour" className="opacity-0 w-full h-full cursor-pointer" /></label>
        <label className="absolute left-0 top-0 w-5 h-5 rounded-sm border border-ink/70 cursor-pointer shadow" style={{ background: fg }}><input type="color" value={fg} onChange={e => onFg(e.target.value)} aria-label="Foreground colour" className="opacity-0 w-full h-full cursor-pointer" /></label>
      </div>
      <div className="flex gap-1 mb-1">
        <button onClick={onSwap} title="Swap colours (X)" aria-label="Swap colours" className="w-6 h-6 rounded flex items-center justify-center text-dim hover:text-ink hover:bg-raised"><ArrowLeftRight size={13} /></button>
        <button onClick={onReset} title="Default colours (D)" aria-label="Reset colours" className="w-6 h-6 rounded flex items-center justify-center text-dim hover:text-ink hover:bg-raised"><RotateCcw size={13} /></button>
      </div>
      </div>
    </div>
  );
};
