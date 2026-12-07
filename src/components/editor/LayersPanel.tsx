import React, { useEffect, useRef, useState } from 'react';
import { Brush, ChevronDown, ChevronRight, Copy, Eye, EyeOff, Folder, Image as ImageIcon, Lock, LockOpen, PaintBucket, Plus, Scissors, SlidersHorizontal, Square, Trash2, Type, Link2, Eclipse, Layers as LayersIcon } from 'lucide-react';
import type { EditorController } from '../../editor/controller';
import type { Layer } from '../../editor/doc';
import { maskToCanvas } from '../../editor/doc';
import { BLEND_MODES, type BlendMode, type LayerKind } from '../../editor/types';
import { ui } from '../../editor/uiState';
import type { CommandRegistry } from '../../editor/commandRegistry';
import { cx } from '../ui';
import { hasGalleryDrag, readGalleryDrag } from '../GalleryStrip';

const KIND_ICON: Record<LayerKind, React.ReactNode> = {
  image: <ImageIcon size={11} />, cutout: <Scissors size={11} />, paint: <Brush size={11} />, text: <Type size={11} />, shape: <Square size={11} />,
  fill: <PaintBucket size={11} />, group: <Folder size={11} />, adjust: <SlidersHorizontal size={11} />,
};
const KIND_LABEL: Record<LayerKind, string> = { image: 'Image', cutout: 'Cut-out', paint: 'Paint', text: 'Text', shape: 'Shape', fill: 'Fill', group: 'Group', adjust: 'Adjustment' };

const Thumb: React.FC<{ L: Layer; size?: number }> = ({ L, size = 36 }) => {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current; if (!c) return; const x = c.getContext('2d')!;
    x.clearRect(0, 0, c.width, c.height);
    const s = Math.min(c.width / L.canvas.width, c.height / L.canvas.height), w = L.canvas.width * s, h = L.canvas.height * s;
    x.drawImage(L.canvas, (c.width - w) / 2, (c.height - h) / 2, w, h);
  }, [L.pixRev, L.canvas]);
  return <canvas ref={ref} width={size * 2} height={size * 2} style={{ width: size, height: size }} className="rounded border border-line checker shrink-0" />;
};
const MaskThumb: React.FC<{ L: Layer; size?: number }> = ({ L, size = 36 }) => {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current; if (!c || !L.mask) return; const x = c.getContext('2d')!;
    x.fillStyle = '#000'; x.fillRect(0, 0, c.width, c.height);
    const m = maskToCanvas(L.mask), s = Math.min(c.width / m.width, c.height / m.height), w = m.width * s, h = m.height * s;
    x.save(); x.beginPath(); x.rect((c.width - w) / 2, (c.height - h) / 2, w, h); x.clip(); x.fillStyle = '#000'; x.fillRect(0, 0, c.width, c.height);
    x.drawImage(m, (c.width - w) / 2, (c.height - h) / 2, w, h); x.restore();
  }, [L.maskRev, L.mask]);
  return <canvas ref={ref} width={size * 2} height={size * 2} style={{ width: size, height: size }} className="rounded border border-line bg-black shrink-0" />;
};

const IconBtn: React.FC<{ title: string; onClick: () => void; disabled?: boolean; children: React.ReactNode; danger?: boolean }> = ({ title, onClick, disabled, children, danger }) => (
  <button title={title} aria-label={title} onClick={onClick} disabled={disabled}
    className={cx('w-7 h-7 rounded-md flex items-center justify-center disabled:opacity-30 disabled:cursor-not-allowed', danger ? 'text-bad hover:bg-bad/15' : 'text-dim hover:text-ink hover:bg-raised')}>{children}</button>
);

const depthOf = (doc: EditorController['doc'], L: Layer): number => { let d = 0, p = L.parent; while (p && d < 20) { d++; p = doc.byId(p)?.parent ?? null; } return d; };

export const LayersPanel: React.FC<{ ctl: EditorController; registry: CommandRegistry; onAddImage: () => void; onDropGallery?: (g: { id: string; prompt: string }) => void; onDropFiles?: (f: File[]) => void }> = ({ ctl, registry, onAddImage, onDropGallery, onDropFiles }) => {
  const [extOver, setExtOver] = useState(false);
  const doc = ctl.doc, A = doc.active;
  const [dragId, setDragId] = useState<string | null>(null);
  const [overId, setOverId] = useState<string | null>(null);
  const [renaming, setRenaming] = useState<string | null>(null);
  const [menu, setMenu] = useState<{ x: number; y: number; id: string } | null>(null);
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  useEffect(() => { if (!menu) return; const c = () => setMenu(null); window.addEventListener('mousedown', c); window.addEventListener('keydown', c); return () => { window.removeEventListener('mousedown', c); window.removeEventListener('keydown', c); }; }, [menu]);

  const hiddenByGroup = (L: Layer): boolean => { let p = L.parent; while (p) { if (collapsed.has(p)) return true; p = doc.byId(p)?.parent ?? null; } return false; };
  const [q, setQ] = useState(''), [kindF, setKindF] = useState('all');
  const searching = q.trim() !== '' || kindF !== 'all';
  const rows = [...doc.layers].reverse().filter(L => searching ? (L.name.toLowerCase().includes(q.trim().toLowerCase()) && (kindF === 'all' || L.kind === kindF || (kindF === 'mask' && Boolean(L.mask)))) : !hiddenByGroup(L));
  const opacity = Math.round((A?.opacity ?? 1) * 100), fill = Math.round((A?.fillOpacity ?? 1) * 100);
  const cmd = (id: string) => { registry.run(id); setMenu(null); };

  return (
    <div className={cx('flex flex-col min-h-0 h-full', extOver && 'ring-2 ring-inset ring-accent')} data-testid="layers-panel"
      onDragOver={e => { if (hasGalleryDrag(e.dataTransfer) || Array.from(e.dataTransfer.types).includes('Files')) { e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; setExtOver(true); } }}
      onDragLeave={e => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setExtOver(false); }}
      onDrop={e => {
        setExtOver(false);
        const g = readGalleryDrag(e.dataTransfer); if (g && onDropGallery) { e.preventDefault(); onDropGallery(g); return; }
        const f = Array.from(e.dataTransfer.files).filter(x => x.type.startsWith('image/')); if (f.length && onDropFiles) { e.preventDefault(); onDropFiles(f); }
      }}>
      <div className="px-2.5 pt-2 pb-1.5 space-y-1.5 border-b border-line-soft">
        <div className="flex items-center gap-2">
          <select value={A?.blend ?? 'normal'} disabled={!A} onChange={e => ctl.change(() => { if (A) A.blend = e.target.value as BlendMode; }, 'Blend mode')} className="flex-1 min-w-0 h-7 rounded-md bg-inset border border-line-soft px-2 text-[11px] text-ink disabled:opacity-50" aria-label="Blend mode">
            {BLEND_MODES.map(b => <option key={b.id} value={b.id}>{b.label}</option>)}
          </select>
          <label className="flex items-center gap-1 text-[11px] text-dim whitespace-nowrap">Opacity
            <input type="number" min={0} max={100} value={opacity} disabled={!A} aria-label="Layer opacity" onChange={e => ctl.change(() => { if (A) A.opacity = Math.max(0, Math.min(100, Number(e.target.value))) / 100; })} onBlur={() => ctl.change(() => undefined, 'Opacity')} className="w-12 h-7 rounded-md bg-inset border border-line-soft px-1.5 text-[11px] text-ink text-right font-mono disabled:opacity-50" />%
          </label>
        </div>
        <div className="flex items-center gap-2">
          <div className="flex items-center gap-0.5 text-dim" role="group" aria-label="Lock">
            <IconBtn title={A?.locked ? 'Unlock layer' : 'Lock layer'} disabled={!A} onClick={() => ctl.change(() => { if (A) A.locked = !A.locked; }, 'Lock')}>{A?.locked ? <Lock size={14} className="text-warn" /> : <LockOpen size={14} />}</IconBtn>
            <IconBtn title={A?.clip ? 'Release clipping mask' : 'Clip to layer below'} disabled={!A} onClick={() => ctl.toggleClip()}><Link2 size={14} className={A?.clip ? 'text-accent' : ''} /></IconBtn>
          </div>
          <label className="flex items-center gap-1 text-[11px] text-dim ml-auto whitespace-nowrap">Fill
            <input type="number" min={0} max={100} value={fill} disabled={!A} aria-label="Layer fill" onChange={e => ctl.change(() => { if (A) A.fillOpacity = Math.max(0, Math.min(100, Number(e.target.value))) / 100; })} onBlur={() => ctl.change(() => undefined, 'Fill')} className="w-12 h-7 rounded-md bg-inset border border-line-soft px-1.5 text-[11px] text-ink text-right font-mono disabled:opacity-50" />%
          </label>
        </div>
      </div>

      <div className="px-2.5 py-1.5 flex gap-1.5 border-b border-line-soft">
        <input value={q} onChange={e => setQ(e.target.value)} placeholder="Search layers" aria-label="Search layers" data-testid="layer-search" className="flex-1 min-w-0 h-7 rounded-md bg-inset border border-line-soft px-2 text-[11px] text-ink" />
        <select value={kindF} onChange={e => setKindF(e.target.value)} aria-label="Filter layers by kind" className="h-7 rounded-md bg-inset border border-line-soft px-1 text-[11px] text-ink">
          <option value="all">All kinds</option><option value="image">Picture</option><option value="paint">Paint</option><option value="text">Text</option><option value="shape">Shape</option><option value="adjust">Adjustment</option><option value="fill">Fill</option><option value="group">Group</option><option value="mask">With mask</option>
        </select>
      </div>
      <div className="flex-1 min-h-[120px] overflow-auto p-1.5 space-y-0.5" role="list">
        {rows.length === 0 && <div role="listitem" className="text-xs text-faint p-3 leading-relaxed">{searching ? 'No layer matches.' : 'No layers yet. Add an image, or drop one onto the canvas.'}</div>}
        {rows.map(L => {
          const sel = ctl.selectedIds.has(L.id) || L.id === doc.activeId, depth = depthOf(doc, L);
          return (
            <div key={L.id} role="listitem" data-layer={L.id} draggable aria-current={L.id === doc.activeId ? 'true' : undefined}
              onDragStart={() => setDragId(L.id)} onDragEnd={() => { setDragId(null); setOverId(null); }}
              onDragOver={e => { e.preventDefault(); setOverId(L.id); }}
              onDrop={() => { if (dragId && dragId !== L.id) ctl.change(() => doc.reorder(dragId, doc.layers.indexOf(L)), 'Reorder layers'); setDragId(null); setOverId(null); }}
              onClick={e => { ctl.selectLayers([L.id], e.ctrlKey || e.metaKey ? 'toggle' : e.shiftKey ? 'range' : 'replace'); doc.touch(); ctl.emit(); }}
              onContextMenu={e => { e.preventDefault(); ctl.selectLayers([L.id]); setMenu({ x: e.clientX, y: e.clientY, id: L.id }); }}
              style={{ marginLeft: depth * 12 }}
              className={cx('group flex items-center gap-2 rounded-lg px-1.5 py-1 border cursor-pointer', sel ? (L.id === doc.activeId ? 'bg-brand/25 border-brand/70' : 'bg-brand/10 border-brand/40') : 'bg-inset/60 border-transparent hover:border-line', overId === L.id && dragId && dragId !== L.id && 'ring-1 ring-accent', !L.visible && 'opacity-60')}>
              <button aria-label={L.visible ? 'Hide layer' : 'Show layer'} title={L.visible ? 'Hide' : 'Show'} onClick={e => { e.stopPropagation(); ctl.change(() => { L.visible = !L.visible; }, 'Visibility'); }} className={cx('w-6 h-6 flex items-center justify-center rounded', L.visible ? 'text-ink' : 'text-faint')}>{L.visible ? <Eye size={14} /> : <EyeOff size={14} />}</button>
              {L.kind === 'group' && <button aria-label="Collapse group" onClick={e => { e.stopPropagation(); setCollapsed(s => { const n = new Set(s); n.has(L.id) ? n.delete(L.id) : n.add(L.id); return n; }); }} className="text-dim -mr-1">{collapsed.has(L.id) ? <ChevronRight size={13} /> : <ChevronDown size={13} />}</button>}
              <span onClick={() => { if (L.id === doc.activeId) ctl.setMaskEdit(false); }} className={cx('rounded', L.id === doc.activeId && L.mask && !ctl.maskEdit && 'ring-2 ring-accent')} data-testid="layer-thumb"><Thumb L={L} /></span>
              {L.link && <span data-testid="link-badge" title="Linked: selecting this layer also selects the layers it is linked with" aria-label="Linked layer" className="w-5 h-5 rounded border border-line-soft text-[9px] leading-5 text-center text-accent bg-inset">&#8734;</span>}
              {L.so && <span data-testid="so-badge" title="Smart object" className="w-5 h-5 rounded border border-line-soft text-[8px] leading-5 text-center text-accent bg-inset">SO</span>}
              {L.smartFx && L.fmask && (
                <button title="Smart-filter mask — click to paint it (black = unfiltered, white = filtered)" aria-label="Filter mask" data-testid="fmask-thumb" onClick={e => { e.stopPropagation(); ctl.selectLayers([L.id]); ctl.setMaskEdit(true, true); }}
                  className={cx('w-5 h-5 rounded border border-line-soft text-[8px] leading-none text-dim bg-inset', L.id === doc.activeId && ctl.maskEdit && ctl.maskEditFilter && 'ring-2 ring-accent')}>fx</button>
              )}
              {(L.mask || L.vmask) && L.kind !== 'adjust' && L.kind !== 'group' && (
                <button aria-label={L.maskXf ? 'Link mask to layer' : 'Unlink mask from layer'} data-testid="mask-link" title={L.maskXf ? 'Mask is unlinked (stays in place when the layer moves) — click to link' : 'Mask is linked (moves with the layer) — click to unlink'}
                  onClick={e => { e.stopPropagation(); ctl.selectLayers([L.id]); ctl.setMaskLinked(Boolean(L.maskXf)); }} className={cx('w-4 h-4 flex items-center justify-center text-[11px] leading-none rounded', L.maskXf ? 'text-faint' : 'text-accent')}>{L.maskXf ? '⛓︎̸' : '⛓︎'}</button>
              )}
              {L.mask && (
                <button title={(L.maskOn ? 'Layer mask on' : 'Layer mask off') + ' — click to paint on the mask, Shift+click to switch it on/off'} aria-label="Layer mask" data-testid="mask-thumb"
                  onClick={e => { if (e.shiftKey) { e.stopPropagation(); ctl.change(() => { L.maskOn = !L.maskOn; doc.bump(L, 'mask'); }, 'Mask on/off'); } else { ctl.selectLayers([L.id]); ctl.setMaskEdit(true); e.stopPropagation(); doc.touch(); ctl.emit(); } }}
                  className={cx('relative rounded', !L.maskOn && 'opacity-40', L.id === doc.activeId && ctl.maskEdit && 'ring-2 ring-accent')}>
                  <MaskThumb L={L} />{!L.maskOn && <span className="absolute inset-0 flex items-center justify-center text-bad text-lg leading-none">×</span>}
                </button>
              )}
              <div className="flex-1 min-w-0">
                {renaming === L.id
                  ? <input autoFocus onFocus={e => e.target.select()} defaultValue={L.name} onClick={e => e.stopPropagation()} onBlur={e => { const v = e.target.value.trim(); ctl.change(() => { if (v) L.name = v; }, 'Rename'); setRenaming(null); }} onKeyDown={e => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); if (e.key === 'Escape') setRenaming(null); }} className="w-full bg-inset border border-accent rounded px-1 text-xs text-ink outline-none" aria-label="Layer name" />
                  : <div onDoubleClick={() => setRenaming(L.id)} className="truncate text-xs text-ink" title="Double-click to rename">{L.name}</div>}
                <div className="flex items-center gap-1 text-[10px] text-faint">{KIND_ICON[L.kind]}{KIND_LABEL[L.kind]}{L.ai ? ' · AI' : ''}{L.blend !== 'normal' ? ` · ${L.blend}` : ''}{L.opacity < 1 ? ` · ${Math.round(L.opacity * 100)}%` : ''}{L.clip ? ' · clipped' : ''}{L.effects?.some(e => e.enabled) ? ' · fx' : ''}</div>
              </div>
              {L.locked && <Lock size={12} className="text-warn shrink-0" aria-label="Locked" />}
            </div>
          );
        })}
      </div>

      <div className="flex items-center gap-0.5 px-2 py-1.5 border-t border-line-soft">
        <IconBtn title="Add image…" onClick={onAddImage}><ImageIcon size={15} /></IconBtn>
        <IconBtn title="New layer (Ctrl+Shift+N)" onClick={() => registry.run('layer-new')}><Plus size={16} /></IconBtn>
        <IconBtn title="Add layer mask (reveal all)" disabled={!A || Boolean(A.mask)} onClick={() => registry.run('layer-mask-reveal')}><Eclipse size={15} /></IconBtn>
        <IconBtn title="Group layers (Ctrl+G)" disabled={!A} onClick={() => registry.run('layer-group')}><Folder size={15} /></IconBtn>
        <IconBtn title="New adjustment layer" onClick={() => registry.run('layer-new-adjust')}><SlidersHorizontal size={15} /></IconBtn>
        <IconBtn title="Duplicate layer (Ctrl+J)" disabled={!A} onClick={() => registry.run('layer-duplicate')}><Copy size={15} /></IconBtn>
        <div className="flex-1" />
        <IconBtn title="Delete layer" danger disabled={!A} onClick={() => registry.run('layer-delete')}><Trash2 size={15} /></IconBtn>
      </div>

      {menu && (
        <div role="menu" style={{ left: Math.min(menu.x, window.innerWidth - 220), top: Math.min(menu.y, window.innerHeight - 330) }} onMouseDown={e => e.stopPropagation()} className="fixed z-[80] w-52 rounded-xl bg-panel border border-line shadow-[0_12px_40px_rgba(0,0,0,0.55)] p-1.5">
          {([['layer-duplicate', 'Duplicate'], ['layer-delete', 'Delete'], ['-', ''], ['layer-mask-reveal', 'Add mask'], ['layer-mask-invert', 'Invert mask'], ['layer-mask-apply', 'Apply mask'], ['layer-mask-delete', 'Delete mask'], ['-', ''], ['layer-group', 'Group'], ['layer-ungroup', 'Ungroup'], ['layer-rasterize', 'Rasterize'], ['layer-merge-down', 'Merge down'], ['-', ''], ['layer-arrange-front', 'Bring to front'], ['layer-arrange-back', 'Send to back']] as const).map(([id, label], i) => id === '-'
            ? <div key={i} className="h-px bg-line-soft my-1" />
            : <button key={id} role="menuitem" disabled={!registry.isEnabled(id)} onClick={() => cmd(id)} className="w-full text-left px-3 py-1.5 rounded-lg text-[12px] text-ink hover:bg-raised disabled:opacity-35 disabled:hover:bg-transparent">{label}</button>)}
          <div className="h-px bg-line-soft my-1" />
          <button role="menuitem" onClick={() => { setRenaming(menu.id); setMenu(null); }} className="w-full text-left px-3 py-1.5 rounded-lg text-[12px] text-ink hover:bg-raised">Rename</button>
          <button role="menuitem" onClick={() => { ui.openProperties(); setMenu(null); }} className="w-full text-left px-3 py-1.5 rounded-lg text-[12px] text-ink hover:bg-raised">Layer properties…</button>
        </div>
      )}
    </div>
  );
};

/** Channels: the real alpha channels of this editor: the composite, the active layer's mask, the selection and the AI-brush area. */
export const ChannelsPanel: React.FC<{ ctl: EditorController }> = ({ ctl }) => {
  const doc = ctl.doc, L = doc.active;
  const cv = useRef<HTMLCanvasElement>(null), sv = useRef<HTMLCanvasElement>(null);
  useEffect(() => { const c = cv.current; if (!c) return; const x = c.getContext('2d')!; x.clearRect(0, 0, c.width, c.height); const s = ctl.recompose(); const k = Math.min(c.width / s.width, c.height / s.height); x.drawImage(s, 0, 0, s.width * k, s.height * k); });
  useEffect(() => { const c = sv.current; if (!c || !doc.sel) return; const x = c.getContext('2d')!; x.fillStyle = '#000'; x.fillRect(0, 0, c.width, c.height); const m = maskToCanvas(doc.sel), k = Math.min(c.width / m.width, c.height / m.height); x.drawImage(m, 0, 0, m.width * k, m.height * k); });
  const row = 'flex items-center gap-2 rounded-lg bg-inset/60 border border-line-soft px-2 py-1.5';
  return (
    <div className="p-2 space-y-1.5 overflow-auto" data-testid="channels-panel">
      <div className={row} data-testid="ch-rgb"><canvas ref={cv} width={72} height={72} style={{ width: 36, height: 36 }} className="rounded border border-line checker" /><div className="flex-1 text-xs text-ink">Composite<div className="text-[10px] text-faint">{doc.w} × {doc.h}px</div></div></div>
      {(['r', 'g', 'b'] as const).map((c, i) => (
        <div key={c} className={row} data-testid={`ch-${c}`}>
          <div className="w-9 h-9 rounded border border-line flex items-center justify-center text-xs font-bold" style={{ background: ['#4a1d1d', '#1d4a25', '#1d2d4a'][i], color: ['#ff8a8a', '#7be28f', '#8ab4ff'][i] }}>{c.toUpperCase()}</div>
          <div className="flex-1 text-xs text-ink">{['Red', 'Green', 'Blue'][i]}<div className="text-[10px] text-faint">{ctl.channelView === c ? 'Showing on canvas' : 'Colour channel'}</div></div>
          <button onClick={() => ctl.setChannelView(ctl.channelView === c ? 'rgb' : c)} aria-pressed={ctl.channelView === c} className="h-7 px-2 rounded-md text-[11px] bg-raised text-ink hover:bg-raised-2">{ctl.channelView === c ? 'Show RGB' : 'View'}</button>
          <button onClick={() => ctl.channelToSelection(i as 0 | 1 | 2)} className="h-7 px-2 rounded-md text-[11px] bg-raised text-ink hover:bg-raised-2" title="Use this channel as a selection (bright = selected)">Select</button>
        </div>
      ))}
      <div className={row}>
        {L?.mask ? <MaskThumb L={L} /> : <div className="w-9 h-9 rounded border border-dashed border-line" />}
        <div className="flex-1 text-xs text-ink min-w-0"><div className="truncate">{L ? `${L.name} mask` : 'Layer mask'}</div><div className="text-[10px] text-faint">{L?.mask ? (L.maskOn ? 'On' : 'Off') : 'No mask on the active layer'}</div></div>
        <button disabled={!L?.mask} onClick={() => ctl.layerMaskToSelection()} className="h-7 px-2 rounded-md text-[11px] bg-raised text-ink hover:bg-raised-2 disabled:opacity-35">Load selection</button>
      </div>
      <div className={row}>
        {doc.sel ? <canvas ref={sv} width={72} height={72} style={{ width: 36, height: 36 }} className="rounded border border-line bg-black" /> : <div className="w-9 h-9 rounded border border-dashed border-line" />}
        <div className="flex-1 text-xs text-ink"><div>Selection</div><div className="text-[10px] text-faint">{doc.sel ? 'Active' : 'Nothing selected'}</div></div>
        <button disabled={!doc.sel || !L} onClick={() => ctl.addMask('selection')} className="h-7 px-2 rounded-md text-[11px] bg-raised text-ink hover:bg-raised-2 disabled:opacity-35">To mask</button>
      </div>
      <div className="pt-1 text-[10px] uppercase tracking-wide text-faint flex items-center justify-between">Saved selections (alpha)
        <button disabled={!doc.sel} onClick={() => ctl.saveSelection()} data-testid="save-selection" className="h-6 px-2 rounded-md text-[11px] normal-case tracking-normal bg-raised text-ink hover:bg-raised-2 disabled:opacity-35">Save selection</button></div>
      {doc.alpha.length === 0 && <div className="text-[11px] text-dim px-1">No saved selections. Make a selection and press Save selection.</div>}
      {doc.alpha.map(a => (
        <div key={a.id} className={row} data-alpha={a.id}>
          <input value={a.name} onChange={e => ctl.renameAlpha(a.id, e.target.value)} aria-label="Channel name" className="flex-1 min-w-0 bg-transparent text-xs text-ink outline-none border-b border-transparent focus:border-accent" />
          {([['replace', 'Load'], ['add', '+'], ['subtract', '−'], ['intersect', '∩']] as const).map(([op, l]) => <button key={op} onClick={() => ctl.loadSelection(a.id, op)} title={op === 'replace' ? 'Load as selection' : `${op} to the current selection`} className="h-7 min-w-7 px-1.5 rounded-md text-[11px] bg-raised text-ink hover:bg-raised-2">{l}</button>)}
          <button onClick={() => ctl.deleteAlpha(a.id)} aria-label="Delete channel" className="text-faint hover:text-ink px-1">✕</button>
        </div>
      ))}
      <div className={row}>
        <div className="w-9 h-9 rounded border border-dashed border-line flex items-center justify-center"><LayersIcon size={14} className="text-faint" /></div>
        <div className="flex-1 text-xs text-ink"><div>AI brush area</div><div className="text-[10px] text-faint">{ctl.inpaintMask ? 'Painted' : 'Empty'}</div></div>
        <button disabled={!ctl.inpaintMask} onClick={() => ctl.clearInpaint()} className="h-7 px-2 rounded-md text-[11px] bg-raised text-ink hover:bg-raised-2 disabled:opacity-35">Clear</button>
      </div>
    </div>
  );
};
