import { getPrefs, withAlpha } from '../../editor/prefs';
import React, { useEffect, useRef, useState } from 'react';
import type { EditorController } from '../../editor/controller';

export interface Guide { axis: 'h' | 'v'; pos: number }
const R = 18;                                   // ruler thickness in px

import { pxPerUnit, unitLabel, unitStep } from '../../editor/units';
const niceStep = (zoom: number) => { const raw = 60 / zoom; const p = Math.pow(10, Math.floor(Math.log10(raw))); for (const m of [1, 2, 5, 10]) if (m * p >= raw) return m * p; return 10 * p; };

/**
 * Rulers, pixel grid and guides drawn over the canvas. Guides are a view aid (kept per session, not saved in the file
 * or exported). Marquee, crop, shape and text tools snap to guides (and to a 10 px grid when it is shown) when View ▸ Snap is on.
 */
export const CanvasOverlays: React.FC<{ ctl: EditorController; box: React.RefObject<HTMLDivElement | null>; rulers: boolean; grid: boolean; guides: boolean; list: Guide[]; onGuides: (g: Guide[]) => void }> = ({ ctl, box, rulers: rulersOn, grid: gridOn, guides: guidesOn, list, onGuides }) => {
  // the overlays are axis-aligned, so they are hidden while Rotate View is active
  const rotated = Math.abs(ctl.view.rot || 0) > 1e-6, rulers = rulersOn && !rotated, grid = gridOn && !rotated, guides = guidesOn && !rotated;
  const pixelGrid = ctl.showPixelGrid && !rotated;
  const cv = useRef<HTMLCanvasElement>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const [drag, setDrag] = useState<{ i: number; axis: 'h' | 'v' } | null>(null);
  useEffect(() => {
    const el = box.current; if (!el) return;
    const ro = new ResizeObserver(() => setSize({ w: el.clientWidth, h: el.clientHeight })); ro.observe(el); setSize({ w: el.clientWidth, h: el.clientHeight });
    return () => ro.disconnect();
  }, [box]);

  const v = ctl.view, doc = ctl.doc;
  useEffect(() => {
    const c = cv.current; if (!c) return; const dpr = window.devicePixelRatio || 1;
    c.width = size.w * dpr; c.height = size.h * dpr; const x = c.getContext('2d')!; x.scale(dpr, dpr); x.clearRect(0, 0, size.w, size.h);
    if (grid) {
      const pf = getPrefs(), step = pf.gridSpacing > 0 ? pf.gridSpacing : niceStep(v.zoom);
      const gs = Math.max(1, step); x.strokeStyle = withAlpha(pf.gridColor, 0.3); x.lineWidth = 1; x.beginPath();
      if (gs * v.zoom >= 4) {
        for (let gx = 0; gx <= doc.w; gx += gs) { const sx = Math.round(gx * v.zoom + v.ox) + 0.5; x.moveTo(sx, v.oy); x.lineTo(sx, doc.h * v.zoom + v.oy); }
        for (let gy = 0; gy <= doc.h; gy += gs) { const sy = Math.round(gy * v.zoom + v.oy) + 0.5; x.moveTo(v.ox, sy); x.lineTo(doc.w * v.zoom + v.ox, sy); }
      }
      x.stroke();
    }
    if (pixelGrid && v.zoom >= 8) {   // one line per picture pixel, only when zoomed in far enough to be useful
      x.strokeStyle = 'rgba(255,255,255,0.22)'; x.lineWidth = 1; x.beginPath();
      const x0 = Math.max(0, Math.floor(-v.ox / v.zoom)), x1 = Math.min(doc.w, Math.ceil((size.w - v.ox) / v.zoom)), y0 = Math.max(0, Math.floor(-v.oy / v.zoom)), y1 = Math.min(doc.h, Math.ceil((size.h - v.oy) / v.zoom));
      for (let gx = x0; gx <= x1; gx++) { const sx = Math.round(gx * v.zoom + v.ox) + 0.5; x.moveTo(sx, Math.max(0, y0 * v.zoom + v.oy)); x.lineTo(sx, Math.min(size.h, y1 * v.zoom + v.oy)); }
      for (let gy = y0; gy <= y1; gy++) { const sy = Math.round(gy * v.zoom + v.oy) + 0.5; x.moveTo(Math.max(0, x0 * v.zoom + v.ox), sy); x.lineTo(Math.min(size.w, x1 * v.zoom + v.ox), sy); }
      x.stroke();
    }
    if (guides) {
      x.strokeStyle = getPrefs().guideColor; x.lineWidth = 1; x.beginPath();
      for (const g of list) { if (g.axis === 'v') { const sx = Math.round(g.pos * v.zoom + v.ox) + 0.5; x.moveTo(sx, 0); x.lineTo(sx, size.h); } else { const sy = Math.round(g.pos * v.zoom + v.oy) + 0.5; x.moveTo(0, sy); x.lineTo(size.w, sy); } }
      x.stroke();
    }
    if (rulers) {
      x.fillStyle = '#111D30'; x.fillRect(0, 0, size.w, R); x.fillRect(0, 0, R, size.h);
      x.strokeStyle = '#34507A'; x.fillStyle = '#8BA4CF'; x.font = '9px ui-monospace, monospace'; x.lineWidth = 1;
      const pf = getPrefs(), ppu = pxPerUnit(pf.rulerUnit, pf.docPpi), step = unitStep(v.zoom * ppu), minor = step / 5;   // in ruler units
      x.beginPath();
      for (let n = Math.floor(-v.ox / v.zoom / ppu / minor) * minor; n * ppu * v.zoom + v.ox < size.w; n += minor) { const sx = Math.round(n * ppu * v.zoom + v.ox) + 0.5; if (sx < R) continue; const major = Math.abs(n / step - Math.round(n / step)) < 1e-6; x.moveTo(sx, R); x.lineTo(sx, major ? 4 : R - 5); if (major) x.fillText(unitLabel(n, step), sx + 2, 10); }
      for (let n = Math.floor(-v.oy / v.zoom / ppu / minor) * minor; n * ppu * v.zoom + v.oy < size.h; n += minor) { const sy = Math.round(n * ppu * v.zoom + v.oy) + 0.5; if (sy < R) continue; const major = Math.abs(n / step - Math.round(n / step)) < 1e-6; x.moveTo(R, sy); x.lineTo(major ? 4 : R - 5, sy); if (major) { x.save(); x.translate(10, sy + 2); x.rotate(-Math.PI / 2); x.fillText(unitLabel(n, step), 0, 0); x.restore(); } }
      x.stroke(); x.strokeStyle = '#2A3F5E'; x.strokeRect(0.5, 0.5, size.w, R); x.strokeRect(0.5, 0.5, R, size.h);
    }
  });

  const startDrag = (axis: 'h' | 'v') => (e: React.PointerEvent) => {
    if (ctl.guidesLocked) { ctl.message('Guides are locked. Use View > Lock Guides to unlock them.', 'info'); return; }
    (e.target as HTMLElement).setPointerCapture(e.pointerId);
    const b = box.current!.getBoundingClientRect(), pos = axis === 'v' ? (e.clientX - b.left - v.ox) / v.zoom : (e.clientY - b.top - v.oy) / v.zoom;
    onGuides([...list, { axis, pos }]); setDrag({ i: list.length, axis });
  };
  const move = (e: React.PointerEvent) => {
    if (!drag) return; const b = box.current!.getBoundingClientRect();
    const pos = drag.axis === 'v' ? (e.clientX - b.left - v.ox) / v.zoom : (e.clientY - b.top - v.oy) / v.zoom;
    onGuides(list.map((g, i) => i === drag.i ? { ...g, pos } : g));
  };
  const end = (e: React.PointerEvent) => {
    if (!drag) return; const b = box.current!.getBoundingClientRect(), g = list[drag.i];
    const outside = e.clientX - b.left < (drag.axis === 'v' ? R : 0) || e.clientY - b.top < (drag.axis === 'h' ? R : 0) || e.clientX > b.right || e.clientY > b.bottom;
    if (g && outside) onGuides(list.filter((_, i) => i !== drag.i));
    setDrag(null);
  };
  if (!rulers && !grid && !pixelGrid && !(guides && list.length)) return null;
  return (
    <>
      <canvas ref={cv} style={{ width: size.w, height: size.h }} className="absolute inset-0 pointer-events-none" aria-hidden />
      {rulers && <>
        <div className="absolute top-0 left-[18px] right-0 h-[18px] cursor-row-resize" onPointerDown={startDrag('h')} onPointerMove={move} onPointerUp={end} title="Drag down to add a guide" />
        <div className="absolute left-0 top-[18px] bottom-0 w-[18px] cursor-col-resize" onPointerDown={startDrag('v')} onPointerMove={move} onPointerUp={end} title="Drag right to add a guide" />
      </>}
    </>
  );
};
