import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AppWindow, Menu, PanelLeftClose, X } from 'lucide-react';
import { ui } from '../../editor/uiState';
import type { FloatPanel } from '../../editor/floatPanels';
import { panelById } from '../../editor/panels';

/** Copies the editor's styles into a new window so a detached panel looks the same. */
function copyStyles(from: Document, to: Document) {
  to.head.innerHTML = '';
  from.head.querySelectorAll('link[rel="stylesheet"], style').forEach(n => to.head.appendChild(n.cloneNode(true)));
  to.documentElement.className = from.documentElement.className; to.body.className = from.body.className;
  to.body.style.margin = '0'; to.body.style.background = '#111D30';
}

/** A panel shown in its own operating-system window. The editor draws into it, so it shares the same live state. */
const DetachedWindow: React.FC<{ f: FloatPanel; title: string; children: React.ReactNode }> = ({ f, title, children }) => {
  const [host, setHost] = useState<HTMLElement | null>(null);
  const win = useRef<Window | null>(null);
  useEffect(() => {
    let w: Window | null = null, cancelled = false, closedHandler: (() => void) | null = null;
    const closeAll = () => { try { w?.close(); } catch { /* already closed */ } };
    // Opened on the next tick so a React dev double-mount does not open (and close) a window twice.
    const timer = setTimeout(() => {
      try { w = window.open('', `panel-${f.id}`, `popup=yes,width=${f.w},height=${f.h + 32},left=${Math.round(window.screenX + f.x)},top=${Math.round(window.screenY + f.y)}`); } catch { w = null; }
      if (!w) { ui.setDetached(f.id, false); return; }
      win.current = w; w.document.title = `${title} · Local AI Image Studio`;
      copyStyles(document, w.document);
      const el = w.document.createElement('div'); el.dataset.testid = `detached-${f.id}`; el.className = 'bg-panel text-ink'; el.style.height = '100vh'; el.style.overflow = 'auto';
      w.document.body.appendChild(el);
      closedHandler = () => { if (!cancelled) ui.setDetached(f.id, false); };
      w.addEventListener('pagehide', closedHandler);
      setHost(el);
    }, 0);
    window.addEventListener('pagehide', closeAll);
    return () => { cancelled = true; clearTimeout(timer); window.removeEventListener('pagehide', closeAll); if (w && closedHandler) w.removeEventListener('pagehide', closedHandler); closeAll(); setHost(null); };
  }, [f.id]); // eslint-disable-line react-hooks/exhaustive-deps
  return host ? createPortal(children, host) : null;
};

export const FloatingPanels: React.FC<{ floats: FloatPanel[]; hidden: string[]; renderPanel: (id: string) => React.ReactNode }> = ({ floats, hidden, renderPanel }) => {
  const drag = useRef<{ id: string; mode: 'move' | 'size'; sx: number; sy: number; f: FloatPanel } | null>(null);
  const start = (e: React.PointerEvent, f: FloatPanel, mode: 'move' | 'size') => {
    if (ui.get().panelsLocked || ((e.target as HTMLElement).closest('button') && mode === 'move')) return;
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId); drag.current = { id: f.id, mode, sx: e.clientX, sy: e.clientY, f }; ui.raiseFloat(f.id);
  };
  const move = (e: React.PointerEvent) => {
    const d = drag.current; if (!d) return; const dx = e.clientX - d.sx, dy = e.clientY - d.sy;
    ui.moveFloat(d.id, d.mode === 'move' ? { x: d.f.x + dx, y: d.f.y + dy } : { w: d.f.w + dx, h: d.f.h + dy });
  };
  const end = () => { drag.current = null; };
  return <>
    {floats.filter(f => !hidden.includes(f.id)).map(f => {
      const title = panelById(f.id)?.title ?? f.id;
      if (f.detached) return <DetachedWindow key={f.id} f={f} title={title}>{renderPanel(f.id)}</DetachedWindow>;
      return (
        <section key={f.id} role="group" aria-label={`${title} (floating panel)`} data-testid={`float-${f.id}`} style={{ left: f.x, top: f.y, width: f.w, height: f.h }}
          className="fixed z-40 flex flex-col rounded-lg border border-line bg-panel shadow-2xl shadow-black/60 min-h-0" onPointerDown={() => ui.raiseFloat(f.id)}>
          <header className="h-8 shrink-0 flex items-center gap-1 pl-2 pr-1 bg-raised rounded-t-lg cursor-move select-none touch-none" onPointerDown={e => start(e, f, 'move')} onPointerMove={move} onPointerUp={end} onPointerCancel={end} onDoubleClick={() => ui.dockFloating(f.id)} title="Drag to move. Double-click to dock.">
            <span className="flex-1 truncate text-[12px] font-semibold text-ink">{title}</span>
            <PanelMenu id={f.id} floating dock="a" />
            <button data-testid={`float-detach-${f.id}`} aria-label={`Open ${title} in its own window`} title="Open in its own window" onClick={() => ui.setDetached(f.id, true)} className="w-6 h-6 grid place-items-center rounded text-dim hover:text-ink hover:bg-inset"><AppWindow size={14} /></button>
            <button data-testid={`float-dock-${f.id}`} aria-label={`Dock ${title}`} title="Put back in the dock" onClick={() => ui.dockFloating(f.id)} className="w-6 h-6 grid place-items-center rounded text-dim hover:text-ink hover:bg-inset"><PanelLeftClose size={14} /></button>
            <button data-testid={`float-close-${f.id}`} aria-label={`Close ${title}`} title="Close" onClick={() => ui.closeFloat(f.id)} className="w-6 h-6 grid place-items-center rounded text-dim hover:text-ink hover:bg-inset"><X size={14} /></button>
          </header>
          <div className="flex-1 min-h-0 overflow-auto" data-testid={`float-body-${f.id}`}>{renderPanel(f.id)}</div>
          <div role="separator" aria-label={`Resize ${title}`} className="absolute right-0 bottom-0 w-4 h-4 cursor-nwse-resize touch-none" style={{ background: 'linear-gradient(135deg,transparent 55%,#8AA0C6 55%,#8AA0C6 62%,transparent 62%,transparent 72%,#8AA0C6 72%,#8AA0C6 79%,transparent 79%)' }} onPointerDown={e => start(e, f, 'size')} onPointerMove={move} onPointerUp={end} onPointerCancel={end} />
        </section>
      );
    })}
  </>;
};

/** The panel's "≡" menu: float, dock, own window, move to the other dock, close. Works for docked and floating panels. */
export const PanelMenu: React.FC<{ id: string; floating: boolean; dock: 'a' | 'b' }> = ({ id, floating, dock }) => {
  const [open, setOpen] = useState(false);
  const title = panelById(id)?.title ?? id;
  const item = (label: string, tid: string, fn: () => void) => <button role="menuitem" data-testid={`pm-${tid}-${id}`} onClick={() => { setOpen(false); fn(); }} className="w-full text-left px-3 py-1.5 text-[12px] text-ink hover:bg-inset">{label}</button>;
  return (
    <span className="relative shrink-0">
      <button data-testid={`panel-menu-${id}`} aria-haspopup="menu" aria-expanded={open} aria-label={`${title} panel menu`} title="Panel menu" onClick={() => setOpen(o => !o)} className="w-6 h-6 grid place-items-center rounded text-dim hover:text-ink hover:bg-inset"><Menu size={14} /></button>
      {open && <>
        <div className="fixed inset-0 z-50" onPointerDown={() => setOpen(false)} />
        <div role="menu" aria-label={`${title} panel menu`} onKeyDown={e => { if (e.key === 'Escape') setOpen(false); }} className="absolute right-0 top-7 z-50 w-56 rounded-lg border border-line bg-panel shadow-2xl shadow-black/60 py-1">
          {floating ? item('Dock in the panel column', 'dock', () => ui.dockFloating(id)) : item('Float as a window', 'float', () => ui.floatPanelAt(id, Math.max(40, window.innerWidth - 700), 140))}
          {item('Open in its own window', 'detach', () => { if (!ui.get().floating.some(f => f.id === id)) ui.floatPanelAt(id, Math.max(40, window.innerWidth - 700), 140); ui.setDetached(id, true); })}
          {!floating && item(dock === 'a' ? 'Move to the AI column' : 'Move to the Layers column', 'move', () => ui.movePanelTo(id, dock === 'a' ? 'b' : 'a'))}
          {!floating && item('Collapse columns to icons', 'icons', () => ui.set({ iconDock: ['a', 'b'] }))}
          <div role="separator" className="my-1 border-t border-line-soft" />
          {item('Close', 'close', () => (floating ? ui.closeFloat(id) : ui.togglePanel(id)))}
        </div>
      </>}
    </span>
  );
};
