import React, { useEffect, useRef, useState } from 'react';
import type { EditorController } from '../../editor/controller';
import { LIQUIFY_TOOLS, newField, stroke, renderField, scaleField, isFlat, type LiquifyField, type LiquifyTool } from '../../editor/liquify';
import { Button, Modal, Slider, cx } from '../ui';

const MAX_W = 760, MAX_H = 520;
/** Liquify: push, twirl, pucker and bloat the selected layer on a preview, then apply it to the full-size layer. Freeze Mask protects areas. */
export const LiquifyDialog: React.FC<{ open: boolean; onClose: () => void; ctl: EditorController }> = ({ open, onClose, ctl }) => {
  const [tool, setTool] = useState<LiquifyTool>('push');
  const [size, setSize] = useState(80), [density, setDensity] = useState(50), [rate, setRate] = useState(50), [pressure, setPressure] = useState(100);
  const [ring, setRing] = useState<{ x: number; y: number } | null>(null);
  const [changed, setChanged] = useState(false);
  const cv = useRef<HTMLCanvasElement>(null), field = useRef<LiquifyField | null>(null), src = useRef<ImageData | null>(null), last = useRef<{ x: number; y: number } | null>(null), scale = useRef(1);
  const L = ctl.doc.active;
  const usable = Boolean(L && ['image', 'cutout', 'paint', 'text', 'shape'].includes(L.kind) && !L.locked);

  const paint = () => {
    const c = cv.current, f = field.current, s = src.current; if (!c || !f || !s) return;
    const out = renderField({ data: s.data, width: s.width, height: s.height }, f), x = c.getContext('2d')!, id = new ImageData(new Uint8ClampedArray(out.data), s.width, s.height); x.putImageData(id, 0, 0);
    // frozen areas show as a red tint so the protected part is visible
    let any = false; for (let i = 0; i < f.frozen.length; i++) if (f.frozen[i]) { any = true; break; }
    if (any) { const t = x.getImageData(0, 0, s.width, s.height); for (let i = 0; i < f.frozen.length; i++) { const z = f.frozen[i] / 255 * 0.45; if (z) { t.data[i * 4] = t.data[i * 4] * (1 - z) + 255 * z; t.data[i * 4 + 1] *= 1 - z; t.data[i * 4 + 2] *= 1 - z; } } x.putImageData(t, 0, 0); }
  };
  useEffect(() => {
    if (!open || !usable || !L) return;
    const c = cv.current; if (!c) return;
    const sc = Math.min(1, MAX_W / L.canvas.width, MAX_H / L.canvas.height), w = Math.max(1, Math.round(L.canvas.width * sc)), h = Math.max(1, Math.round(L.canvas.height * sc));
    scale.current = sc; c.width = w; c.height = h;
    const tmp = document.createElement('canvas'); tmp.width = w; tmp.height = h; const tx = tmp.getContext('2d')!; tx.imageSmoothingQuality = 'high'; tx.drawImage(L.canvas, 0, 0, w, h);
    src.current = tx.getImageData(0, 0, w, h); field.current = newField(w, h); setChanged(false); paint();
  }, [open, L?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!open) return null;

  const at = (e: React.PointerEvent) => { const r = cv.current!.getBoundingClientRect(); return { x: ((e.clientX - r.left) / r.width) * cv.current!.width, y: ((e.clientY - r.top) / r.height) * cv.current!.height, rx: e.clientX - r.left, ry: e.clientY - r.top, k: r.width / cv.current!.width }; };
  const opts = () => ({ size: size * scale.current, density, rate, pressure });
  const down = (e: React.PointerEvent) => { if (!usable) return; (e.target as Element).setPointerCapture(e.pointerId); const p = at(e); last.current = { x: p.x, y: p.y }; stroke(field.current!, tool, p.x, p.y, p.x, p.y, opts()); setChanged(true); paint(); };
  const move = (e: React.PointerEvent) => { const p = at(e); setRing({ x: p.rx, y: p.ry }); if (!last.current || !(e.buttons & 1)) return; stroke(field.current!, tool, last.current.x, last.current.y, p.x, p.y, opts()); last.current = { x: p.x, y: p.y }; setChanged(true); paint(); };
  const up = () => { last.current = null; };
  const reset = () => { if (field.current) { field.current = newField(field.current.w, field.current.h); setChanged(false); paint(); } };
  const apply = () => {
    const f = field.current; if (!f || !L) { onClose(); return; }
    if (isFlat(f)) { onClose(); return; }
    const big = scaleField(f, L.canvas.width, L.canvas.height); ctl.applyImgFilter('Liquify', img => renderField(img, big)); onClose();
  };
  const ringPx = size * scale.current * (cv.current ? cv.current.getBoundingClientRect().width / cv.current.width : 1);
  return (
    <Modal open={open} onClose={onClose} title="Liquify" wide>
      {!usable ? <div className="text-xs text-dim p-2">Select a picture, paint, text or shape layer that is not locked.</div> : (
        <div className="flex gap-3" data-testid="liquify-dialog">
          <div className="w-[170px] shrink-0 space-y-2">
            <div role="radiogroup" aria-label="Liquify tool" className="grid gap-1">
              {LIQUIFY_TOOLS.map(t => <button key={t.id} type="button" role="radio" aria-checked={tool === t.id} data-testid={`liquify-tool-${t.id}`} onClick={() => setTool(t.id)} className={cx('text-left px-2.5 py-1.5 rounded-md text-xs font-semibold border', tool === t.id ? 'bg-[var(--cyan-accent)] text-(color:--bg-main) border-transparent' : 'border-line text-dim hover:text-ink')}>{t.label}</button>)}
            </div>
            <div className="space-y-1.5 text-[11px] text-dim">
              <div>Brush size</div><Slider label="Brush size" value={size} min={10} max={400} step={1} onChange={setSize} />
              <div>Density (edge softness)</div><Slider label="Brush density" value={density} min={0} max={100} step={1} onChange={setDensity} />
              <div>Rate (twirl / pucker / bloat / reconstruct)</div><Slider label="Brush rate" value={rate} min={1} max={100} step={1} onChange={setRate} />
              <div>Pressure (warp / freeze strength)</div><Slider label="Brush pressure" value={pressure} min={1} max={100} step={1} onChange={setPressure} />
            </div>
          </div>
          <div className="flex-1 min-w-0">
            <div className="relative inline-block rounded-md overflow-hidden border border-line" style={{ background: 'repeating-conic-gradient(#1B2A42 0% 25%, #111D30 0% 50%) 0 0/16px 16px' }}>
              <canvas ref={cv} data-testid="liquify-canvas" aria-label="Liquify preview. Drag to warp." className="block max-w-full touch-none cursor-crosshair" onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onPointerLeave={() => { setRing(null); up(); }} />
              {ring && <div className="pointer-events-none absolute rounded-full border border-white/80 mix-blend-difference" style={{ left: ring.x - ringPx / 2, top: ring.y - ringPx / 2, width: ringPx, height: ringPx }} />}
            </div>
            <div className="text-[10px] text-faint mt-1.5">Warps a preview; OK applies the same warp to the full-size layer (inside the selection if there is one). Undo restores it. Freeze Mask areas show red and do not move.</div>
          </div>
        </div>
      )}
      <div className="flex justify-between pt-3"><Button size="sm" onClick={reset} disabled={!changed} data-testid="liquify-reset">Reset</Button><span className="flex gap-2"><Button size="sm" onClick={onClose}>Cancel</Button><Button size="sm" variant="primary" onClick={apply} disabled={!usable || !changed} data-testid="liquify-ok">OK</Button></span></div>
    </Modal>
  );
};
