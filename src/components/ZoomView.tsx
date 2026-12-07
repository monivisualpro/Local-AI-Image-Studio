import React, { useCallback, useEffect, useImperativeHandle, useLayoutEffect, useRef, useState } from 'react';
import { cx } from './ui';

export const MIN_ZOOM = 0.25;
export const MAX_ZOOM = 16;
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const isTyping = (t: EventTarget | null) => t instanceof HTMLElement && (/^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName) || t.isContentEditable);

export interface ZoomHandle { fit(): void; zoomBy(f: number): void }

interface Props {
  children: React.ReactNode;
  /** Changing this resets the view to "fit" (e.g. when another picture is shown). */
  resetKey?: string | number;
  /** true: the arrow tool (left button is used by the content, e.g. dragging text) and the hand tool are both offered. false: left drag always pans. */
  selectTool?: boolean;
  /** Returns how much bigger than the fitted picture a 1:1 view is (shows the "1:1" button). */
  actualScale?: () => number | null;
  onZoom?: (zoom: number) => void;
  className?: string;
}

/**
 * classic viewer: mouse wheel zooms at the cursor, middle button (or Space, or the hand tool) drags the picture,
 * a slider + buttons sit in the bottom-right corner. The content is centred and simply scaled with CSS.
 */
export const ZoomView = React.forwardRef<ZoomHandle, Props>(({ children, resetKey, selectTool = false, actualScale, onZoom, className }, ref) => {
  const box = useRef<HTMLDivElement>(null);
  const inner = useRef<HTMLDivElement>(null);
  const [v, setV] = useState({ s: 1, x: 0, y: 0 });
  const vRef = useRef(v);
  vRef.current = v;
  const [hand, setHand] = useState(!selectTool);
  const [space, setSpace] = useState(false);
  const [panning, setPanning] = useState(false);
  const hover = useRef(false);
  const pan = useRef<{ px: number; py: number; x: number; y: number } | null>(null);

  const limit = useCallback((n: { s: number; x: number; y: number }) => {
    const b = box.current, c = inner.current?.firstElementChild as HTMLElement | null;
    const s = clamp(n.s, MIN_ZOOM, MAX_ZOOM);
    if (!b || !c) return { s, x: n.x, y: n.y };
    const mx = (c.offsetWidth * s + b.clientWidth) / 2 - 48;
    const my = (c.offsetHeight * s + b.clientHeight) / 2 - 48;
    return { s, x: clamp(n.x, -Math.max(0, mx), Math.max(0, mx)), y: clamp(n.y, -Math.max(0, my), Math.max(0, my)) };
  }, []);

  /** Zooms to `ns` keeping the point (px, py) of the viewport fixed. */
  const zoomAt = useCallback((ns: number, px?: number, py?: number) => {
    const b = box.current;
    if (!b) return;
    const cur = vRef.current;
    const s2 = clamp(ns, MIN_ZOOM, MAX_ZOOM);
    const cx = b.clientWidth / 2, cy = b.clientHeight / 2;
    const ax = (px ?? cx) - cx, ay = (py ?? cy) - cy;
    const k = s2 / cur.s;
    setV(limit({ s: s2, x: ax - (ax - cur.x) * k, y: ay - (ay - cur.y) * k }));
  }, [limit]);

  const fit = useCallback(() => setV({ s: 1, x: 0, y: 0 }), []);
  useImperativeHandle(ref, () => ({ fit, zoomBy: (f: number) => zoomAt(vRef.current.s * f) }), [fit, zoomAt]);
  useEffect(() => { fit(); }, [resetKey, fit]);
  useEffect(() => { onZoom?.(v.s); }, [v.s, onZoom]);

  // wheel needs a non-passive listener so the page does not scroll
  useLayoutEffect(() => {
    const b = box.current;
    if (!b) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const r = b.getBoundingClientRect();
      const dy = e.deltaMode === 1 ? e.deltaY * 16 : e.deltaY;
      zoomAt(vRef.current.s * Math.exp(-dy * (e.ctrlKey ? 0.01 : 0.0016)), e.clientX - r.left, e.clientY - r.top);
    };
    b.addEventListener('wheel', onWheel, { passive: false });
    return () => b.removeEventListener('wheel', onWheel);
  }, [zoomAt]);

  // Space = temporary hand tool (only while the mouse is over the picture)
  useEffect(() => {
    const down = (e: KeyboardEvent) => { if (e.code === 'Space' && hover.current && !isTyping(e.target)) { e.preventDefault(); setSpace(true); } };
    const up = (e: KeyboardEvent) => { if (e.code === 'Space') setSpace(false); };
    window.addEventListener('keydown', down); window.addEventListener('keyup', up);
    return () => { window.removeEventListener('keydown', down); window.removeEventListener('keyup', up); };
  }, []);

  const handActive = hand || space;
  const onPointerDown = (e: React.PointerEvent) => {
    const middle = e.button === 1;
    if (!(middle || (e.button === 0 && handActive))) return;
    e.preventDefault();
    pan.current = { px: e.clientX, py: e.clientY, x: vRef.current.x, y: vRef.current.y };
    setPanning(true);
    try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* ignore */ }
  };
  const onPointerMove = (e: React.PointerEvent) => {
    const p = pan.current;
    if (!p) return;
    setV(old => limit({ s: old.s, x: p.x + e.clientX - p.px, y: p.y + e.clientY - p.py }));
  };
  const end = (e: React.PointerEvent) => { if (!pan.current) return; pan.current = null; setPanning(false); try { e.currentTarget.releasePointerCapture(e.pointerId); } catch { /* not captured */ } };

  const actual = actualScale?.() ?? null;
  const pct = Math.round(v.s * 100);
  const btn = 'w-7 h-7 rounded-[8px] text-sm text-ink hover:bg-white/10 flex items-center justify-center';

  return (
    <div
      ref={box}
      className={cx('overflow-hidden select-none', !/\b(absolute|fixed)\b/.test(className || '') && 'relative', className)}
      style={{ cursor: panning ? 'grabbing' : handActive ? 'grab' : undefined }}
      onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={end} onPointerCancel={end}
      onMouseDown={e => { if (e.button === 1) e.preventDefault(); /* no middle-click autoscroll */ }}
      onAuxClick={e => e.preventDefault()}
      onPointerEnter={() => { hover.current = true; }} onPointerLeave={() => { hover.current = false; }}
      onDoubleClick={e => { if (handActive && !(e.target as HTMLElement).closest('[data-zoom-ui]')) { if (Math.abs(vRef.current.s - 1) < 0.01 && actual) zoomAt(actual); else fit(); } }}
    >
      <div className="absolute inset-0 flex items-center justify-center">
        <div ref={inner} style={{ transform: `translate(${v.x}px, ${v.y}px) scale(${v.s})`, transformOrigin: 'center center', willChange: 'transform', pointerEvents: panning ? 'none' : undefined }} className="w-full h-full flex items-center justify-center">
          {children}
        </div>
      </div>

      <div data-zoom-ui className="absolute right-3 bottom-3 z-10 flex items-center gap-1 rounded-[12px] bg-panel/90 border border-line px-1.5 py-1 backdrop-blur" onPointerDown={e => e.stopPropagation()} onDoubleClick={e => e.stopPropagation()}>
        {selectTool && <button className={cx(btn, !hand && 'bg-accent/20 text-accent')} onClick={() => setHand(false)} title="Select / move text (V)" aria-label="Select tool" aria-pressed={!hand}>↖</button>}
        <button className={cx(btn, hand && 'bg-accent/20 text-accent')} onClick={() => setHand(true)} title="Hand tool: drag the picture. Also: middle mouse button, or hold Space" aria-label="Hand tool" aria-pressed={hand}>✋</button>
        <span className="w-px h-5 bg-white/10 mx-0.5" />
        <button className={btn} onClick={() => zoomAt(vRef.current.s / 1.25)} title="Zoom out" aria-label="Zoom out">−</button>
        <input type="range" min={Math.log(MIN_ZOOM)} max={Math.log(MAX_ZOOM)} step={0.01} value={Math.log(v.s)} onChange={e => zoomAt(Math.exp(Number(e.target.value)))} className="w-28 accent-accent" aria-label="Zoom" />
        <button className={btn} onClick={() => zoomAt(vRef.current.s * 1.25)} title="Zoom in" aria-label="Zoom in">+</button>
        <span className="w-11 text-center text-[11px] tabular-nums text-dim" title="100% = fits the window">{pct}%</span>
        <button className="px-2 h-7 rounded-[8px] text-[11px] text-ink hover:bg-white/10" onClick={fit} title="Fit to window (double-click the picture)">Fit</button>
        {actual && <button className="px-2 h-7 rounded-[8px] text-[11px] text-ink hover:bg-white/10" onClick={() => zoomAt(actual)} title="Actual pixels (1:1)">1:1</button>}
      </div>
    </div>
  );
});
ZoomView.displayName = 'ZoomView';
