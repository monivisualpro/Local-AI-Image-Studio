import React, { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { Check, ChevronDown, ChevronRight } from 'lucide-react';
import type { CommandRegistry } from '../../editor/commandRegistry';
import { MENU_BAR, type MenuEntry } from '../../editor/menuBar';
import { resolveCatalog } from '../../editor/menuCatalog';
import { buildMenuTree, type MenuNode } from '../../editor/menuTree';
import { ui } from '../../editor/uiState';
import type { EditorController } from '../../editor/controller';
import { MAX_ZOOM, MIN_ZOOM } from '../../editor/controller';
import { cx } from '../ui';

const pretty = (c: string) => c.replace(/\bMeta\b/g, '⌘').replace(/\+/g, '+');
const ORDER = ['File', 'Edit', 'Image', 'Layer', 'Type', 'Select', 'Filter', 'AI', 'View', 'Window', 'Help'];
type Meta = Extract<MenuEntry, object>;
interface Ctx { registry: CommandRegistry; st: ReturnType<typeof ui.get>; meta: Map<string, Meta>; run: (id: string) => void }

/** One menu panel. Submenus open to the side as fixed-position panels so a scrolling parent never clips them. */
const MenuList: React.FC<{ nodes: MenuNode[]; ctx: Ctx; level: number; onBack?: () => void; style?: React.CSSProperties; label: string; focusFirst?: boolean }> = ({ nodes, ctx, level, onBack, style, label, focusFirst }) => {
  const [sub, setSub] = useState<{ i: number; x: number; y: number; focus: boolean } | null>(null);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => { if (focusFirst) box.current?.querySelector<HTMLElement>(':scope > [data-mi]:not([disabled])')?.focus(); }, [focusFirst]);
  const open = (i: number, el: HTMLElement, focus = false) => {
    const r = el.getBoundingClientRect(), w = 250, flip = r.right + w > window.innerWidth;
    setSub({ i, x: flip ? Math.max(4, r.left - w + 4) : r.right - 4, y: Math.min(r.top - 6, Math.max(8, window.innerHeight - 120)), focus });
  };
  const focusables = () => Array.from(box.current?.querySelectorAll<HTMLElement>(':scope > [data-mi]:not([disabled])') ?? []);
  const key = (e: React.KeyboardEvent) => {
    const f = focusables(), at = f.indexOf(document.activeElement as HTMLElement);
    if (e.key === 'ArrowDown') { e.preventDefault(); f[(at + 1) % f.length]?.focus(); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); f[(at - 1 + f.length) % f.length]?.focus(); }
    else if (e.key === 'Home') { e.preventDefault(); f[0]?.focus(); }
    else if (e.key === 'End') { e.preventDefault(); f[f.length - 1]?.focus(); }
    else if (e.key === 'ArrowLeft' && onBack) { e.preventDefault(); e.stopPropagation(); onBack(); }
    else if (e.key === 'ArrowRight' && at >= 0 && f[at].getAttribute('aria-haspopup')) { e.preventDefault(); e.stopPropagation(); f[at].click(); }
  };
  return (
    <div ref={box} role="menu" aria-label={label} onKeyDown={key} style={style} data-testid={level === 0 ? 'menu-panel' : 'submenu-panel'}
      className="min-w-[230px] rounded-xl bg-panel border border-line shadow-[0_12px_40px_rgba(0,0,0,0.55)] p-1.5 max-h-[78vh] overflow-y-auto overflow-x-hidden">
      {nodes.map((it, i) => {
        if (it.separator) return <div key={i} role="separator" className="h-px bg-line-soft my-1" />;
        if (it.children) {
          const on = sub?.i === i;
          return (
            <React.Fragment key={it.label + i}>
              <button data-mi role="menuitem" aria-haspopup="menu" aria-expanded={on} data-testid={`submenu-${it.label}`} onMouseEnter={e => open(i, e.currentTarget)}
                onClick={e => open(i, e.currentTarget, true)}
                className={cx('w-full flex items-center gap-2 pl-6 pr-2 py-1.5 rounded-lg text-left text-ink', on ? 'bg-raised' : 'hover:bg-raised')}>
                <span className="flex-1 whitespace-nowrap">{it.label}</span><ChevronRight size={13} className="text-faint" />
              </button>
              {on && sub && (
                <div data-sub-wrap="1" style={{ position: 'fixed', left: sub.x, top: sub.y, zIndex: 80 + level }}>
                  <MenuList nodes={it.children} ctx={ctx} level={level + 1} label={it.label} focusFirst={sub.focus} onBack={() => { setSub(null); (box.current?.querySelectorAll<HTMLElement>(':scope > [data-mi]')[i])?.focus(); }} style={{ maxHeight: `calc(100vh - ${sub.y + 8}px)` }} />
                </div>
              )}
            </React.Fragment>
          );
        }
        const id = it.cmd!, m = ctx.meta.get(id), isCheck = Boolean(m?.check || m?.panel);
        const on = m?.check ? Boolean(ctx.st[m.check]) : m?.panel ? !ctx.st.hiddenPanels.includes(m.panel) : false, en = ctx.registry.isEnabled(id), chord = ctx.registry.chordFor(id) || it.shortcut;
        return (
          <button key={id + i} data-mi role={isCheck ? 'menuitemcheckbox' : 'menuitem'} aria-checked={isCheck ? on : undefined} disabled={!en} onMouseEnter={() => setSub(null)} onClick={() => ctx.run(id)}
            className={cx('w-full flex items-center gap-2 pl-2 pr-3 py-1.5 rounded-lg text-left disabled:opacity-35', m?.danger ? 'text-bad hover:bg-bad/15' : 'text-ink hover:bg-raised disabled:hover:bg-transparent')}>
            <span className="w-4 shrink-0 text-accent">{on && <Check size={13} />}</span>
            <span className="flex-1 whitespace-nowrap">{it.label}</span>
            {chord && <span className="text-[10px] text-faint font-mono ml-4">{pretty(chord)}</span>}
          </button>
        );
      })}
    </div>
  );
};

/** In-app menu bar: File, Edit, Image, Layer, Type, Select, Filter, View, Window come from the classic menu tree (3 levels); AI and Help are this app's own. Disabled commands are greyed out. */
export const MenuBar: React.FC<{ registry: CommandRegistry; ctl: EditorController }> = ({ registry, ctl }) => {
  const st = useSyncExternalStore(ui.subscribe, ui.get);
  const [open, setOpen] = useState<number | null>(null);
  const [zoomMenu, setZoomMenu] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (open === null && !zoomMenu) return;
    const close = (e: MouseEvent) => { const t = e.target as Node; if (!root.current?.contains(t) && !(t as HTMLElement).closest?.('[data-testid=submenu-panel]')) { setOpen(null); setZoomMenu(false); } };
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') { setOpen(null); setZoomMenu(false); } };
    window.addEventListener('mousedown', close); window.addEventListener('keydown', esc);
    return () => { window.removeEventListener('mousedown', close); window.removeEventListener('keydown', esc); };
  }, [open, zoomMenu]);

  const meta = useMemo(() => { const m = new Map<string, Meta>(); for (const mm of MENU_BAR) for (const it of mm.items) if (it !== '-') m.set(it.id, it); return m; }, []);
  const menus = useMemo<MenuNode[]>(() => {
    const ids = registry.allIds(), have = new Set(ids);
    const tree = buildMenuTree(resolveCatalog(ids, id => registry.titleFor(id)), have, id => registry.titleFor(id), ORDER);
    const own = MENU_BAR.filter(m => m.label === 'AI' || m.label === 'Help').map((m): MenuNode => ({ label: m.label, children: m.items.flatMap((it): MenuNode[] => (it === '-' ? [{ label: '', separator: true }] : have.has(it.id) ? [{ label: it.label ?? registry.titleFor(it.id), cmd: it.id }] : [])) }));
    return [...tree, ...own].sort((a, b) => ORDER.indexOf(a.label) - ORDER.indexOf(b.label));
  }, [registry]);
  const ctx: Ctx = { registry, st, meta, run: id => { setOpen(null); registry.run(id); } };
  const z = ctl.view.zoom;
  return (
    <div ref={root} className="h-8 shrink-0 bg-panel border-b border-line-soft px-2 flex items-center text-[12px] select-none" role="menubar" data-testid="menu-bar">
      {menus.map((m, mi) => (
        <div key={m.label} role="none" className="relative">
          <button role="menuitem" aria-haspopup="menu" aria-expanded={open === mi} data-testid={`menu-${m.label}`} onClick={() => setOpen(open === mi ? null : mi)} onMouseEnter={() => open !== null && setOpen(mi)}
            onKeyDown={e => { if (e.key === 'ArrowDown') { e.preventDefault(); setOpen(mi); setTimeout(() => document.querySelector<HTMLElement>('[data-testid=menu-panel] [data-mi]')?.focus(), 0); } }}
            className={cx('h-8 px-2.5 rounded-md', open === mi ? 'bg-raised text-ink' : 'text-dim hover:text-ink hover:bg-raised/70')}>{m.label}</button>
          {open === mi && <div className="absolute left-0 top-8 z-[70]"><MenuList nodes={m.children!} ctx={ctx} level={0} label={m.label} /></div>}
        </div>
      ))}
      <div className="flex-1" />
      <div role="none" className="relative">
        <button role="menuitem" onClick={() => setZoomMenu(v => !v)} aria-haspopup="menu" aria-expanded={zoomMenu} aria-label={`Zoom ${Math.round(z * 100)}%`} className="h-7 px-2 rounded-md text-dim hover:text-ink hover:bg-raised flex items-center gap-1 font-mono">{Math.round(z * 100)}%<ChevronDown size={12} /></button>
        {zoomMenu && (
          <div role="menu" className="absolute right-0 top-8 z-[70] w-36 rounded-xl bg-panel border border-line shadow-[0_12px_40px_rgba(0,0,0,0.55)] p-1.5">
            {[0.25, 0.5, 1, 2, 4].map(v => <button key={v} role="menuitem" onClick={() => { ctl.zoomAt(Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, v))); setZoomMenu(false); }} className="w-full text-left px-3 py-1.5 rounded-lg text-ink hover:bg-raised">{v * 100}%</button>)}
            <div className="h-px bg-line-soft my-1" />
            <button role="menuitem" onClick={() => { ctl.fit(); setZoomMenu(false); }} className="w-full text-left px-3 py-1.5 rounded-lg text-ink hover:bg-raised">Fit on screen</button>
          </div>
        )}
      </div>
    </div>
  );
};
