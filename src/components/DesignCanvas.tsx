import { guideGeometry, type GuideMode } from '../design/guides';
import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { drawDesign, hitTest, type LayerLayout } from '../design/render';
import { ensureFonts } from '../design/fonts';
import { ZoomView } from './ZoomView';
import type { DesignDoc, TextLayer } from '../design/types';

interface Props {
  guides?: GuideMode;
  doc: DesignDoc;
  bg: CanvasImageSource | null;
  selectedId: string | null;
  fontsVersion: number;
  onSelect: (id: string | null) => void;
  onPatch: (id: string, patch: Partial<TextLayer>) => void;
  busy?: boolean;
}

/** Live preview of the design. Text can be dragged; the handle on the right edge of the box changes its width. */
export const DesignCanvas: React.FC<Props> = ({ doc, bg, selectedId, fontsVersion, onSelect, onPatch, busy, guides = 'off' }) => {
  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const layouts = useRef<LayerLayout[]>([]);
  const drag = useRef<{ id: string; part: 'move' | 'width'; px: number; py: number; x: number; y: number; w: number } | null>(null);
  const [avail, setAvail] = useState({ w: 600, h: 400 });
  const [cursor, setCursor] = useState('default');
  const [zoom, setZoom] = useState(1);

  useLayoutEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setAvail({ w: Math.max(200, el.clientWidth), h: Math.max(160, el.clientHeight) }));
    ro.observe(el);
    setAvail({ w: Math.max(200, el.clientWidth), h: Math.max(160, el.clientHeight) });
    return () => ro.disconnect();
  }, []);

  const aspect = doc.width / doc.height;
  const cssW = Math.floor(Math.min(avail.w - 8, (avail.h - 8) * aspect));
  const cssH = Math.floor(cssW / aspect);
  const dpr = Math.min(2, typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1);
  // draw sharper when zoomed in (in steps, so it is not redrawn on every wheel tick), but never beyond 4096 px
  const detail = zoom <= 1.01 ? 1 : zoom <= 2 ? 2 : zoom <= 4 ? 4 : 8;
  const k = Math.max(1, Math.min(detail, 4096 / Math.max(1, cssW * dpr), 4096 / Math.max(1, cssH * dpr)));
  const bw = Math.max(64, Math.round(cssW * dpr * k)), bh = Math.max(64, Math.round(cssH * dpr * k));

  const draw = useCallback(() => {
    const c = canvasRef.current;
    const ctx = c?.getContext('2d');
    if (!c || !ctx) return;
    if (c.width !== bw) c.width = bw;
    if (c.height !== bh) c.height = bh;
    layouts.current = drawDesign(ctx, bg, doc, bw, bh, { selectedId, chrome: true });
  }, [bg, doc, bw, bh, selectedId]);

  useEffect(() => {
    let alive = true;
    draw();                                   // immediate, with whatever fonts are ready
    void ensureFonts(doc.layers).then(() => { if (alive) draw(); }); // and again once the right fonts have loaded
    return () => { alive = false; };
  }, [draw, doc.layers, fontsVersion]);

  const toPx = (e: React.PointerEvent) => {
    const r = canvasRef.current!.getBoundingClientRect();
    return { x: ((e.clientX - r.left) / r.width) * bw, y: ((e.clientY - r.top) / r.height) * bh };
  };

  const onDown = (e: React.PointerEvent) => {
    if (e.button !== 0) return; // middle button = pan (handled by the zoom view)
    const p = toPx(e);
    const hit = hitTest(layouts.current, p.x, p.y, bw);
    if (!hit) { onSelect(null); return; }
    const l = doc.layers.find(x => x.id === hit.id);
    if (!l) return;
    onSelect(hit.id);
    drag.current = { id: hit.id, part: hit.part, px: p.x, py: p.y, x: l.x, y: l.y, w: l.w };
    (e.target as Element).setPointerCapture(e.pointerId);
  };

  const onMove = (e: React.PointerEvent) => {
    const p = toPx(e);
    const d = drag.current;
    if (!d) {
      const hit = hitTest(layouts.current, p.x, p.y, bw);
      setCursor(!hit ? 'default' : hit.part === 'width' ? 'ew-resize' : 'move');
      return;
    }
    const l = doc.layers.find(x => x.id === d.id);
    if (!l) return;
    if (d.part === 'move') {
      let x = d.x + (p.x - d.px) / bw;
      const y = d.y + (p.y - d.py) / bh;
      if (Math.abs(x + l.w / 2 - 0.5) < 0.012) x = 0.5 - l.w / 2; // snap to the horizontal centre
      onPatch(d.id, { x: Math.round(x * 1000) / 1000, y: Math.round(y * 1000) / 1000 });
    } else {
      const w = Math.min(1 - Math.max(0, l.x), Math.max(0.08, p.x / bw - l.x));
      onPatch(d.id, { w: Math.round(w * 1000) / 1000 });
    }
  };

  const onUp = (e: React.PointerEvent) => { drag.current = null; try { (e.target as Element).releasePointerCapture(e.pointerId); } catch { /* not captured */ } };

  return (
    <div ref={wrapRef} className="w-full flex-1 min-h-[220px] relative">
     <ZoomView className="absolute inset-0" selectTool onZoom={setZoom} resetKey={`${doc.width}x${doc.height}`}>
      <div className="relative rounded-[14px] overflow-hidden shadow-2xl border border-line bg-black" style={{ width: cssW, height: cssH }}>
        <canvas
          ref={canvasRef}
          width={bw} height={bh}
          style={{ width: cssW, height: cssH, cursor, touchAction: 'none', display: 'block' }}
          onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp}
          aria-label="Design preview. Drag text to move it. Scroll to zoom, middle mouse button to pan."
        />
        {guides !== 'off' && (() => { const g = guideGeometry(guides); return (
          <svg data-testid="design-guides" className="absolute inset-0 w-full h-full pointer-events-none" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
            {g.safe && <rect x={g.safe.x * 100} y={g.safe.y * 100} width={g.safe.w * 100} height={g.safe.h * 100} fill="none" stroke="#36C8FF" strokeWidth="0.4" strokeDasharray="1.5 1" vectorEffect="non-scaling-stroke" />}
            {g.lines.map((l, i) => <line key={i} x1={l.x1 * 100} y1={l.y1 * 100} x2={l.x2 * 100} y2={l.y2 * 100} stroke="#FFFFFF" strokeOpacity="0.55" strokeWidth="0.3" vectorEffect="non-scaling-stroke" />)}
          </svg>); })()}
        {busy && <div className="absolute inset-0 bg-black/55 backdrop-blur-[1px] flex items-center justify-center text-xs text-ink">Generating the background…</div>}
      </div>
     </ZoomView>
    </div>
  );
};
