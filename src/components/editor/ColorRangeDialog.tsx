import React, { useState, useEffect, useRef } from 'react';
import type { EditorController } from '../../editor/controller';
import { Button, cx, inputCls } from '../ui';
import { Modal } from '../ui';

interface ColorRangeDialogProps {
  open: boolean;
  onClose: () => void;
  ctl: EditorController;
}

export const ColorRangeDialog: React.FC<ColorRangeDialogProps> = ({ open, onClose, ctl }) => {
  const [fuzziness, setFuzziness] = useState(40);
  const [selectionPreview, setSelectionPreview] = useState<'selection' | 'image' | 'white-matte' | 'black-matte' | 'quick-mask'>('selection');
  const [invert, setInvert] = useState(false);
  const [sampleColors, setSampleColors] = useState<{ x: number; y: number }[]>([]);
  const [localized, setLocalized] = useState(false);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const previewRef = useRef<HTMLCanvasElement>(null);

  const updatePreview = () => {
    if (!canvasRef.current || !previewRef.current) return;
    const doc = ctl.doc;
    const src = ctl.recompose();
    const previewCtx = previewRef.current.getContext('2d')!;
    const cw = previewRef.current.width;
    const ch = previewRef.current.height;
    
    // Draw source scaled to preview
    previewCtx.clearRect(0, 0, cw, ch);
    previewCtx.drawImage(src, 0, 0, cw, ch);
    
    // If we have sample colors, create a mask
    if (sampleColors.length > 0) {
      const srcData = src.getContext('2d')!.getImageData(0, 0, src.width, src.height);
      const mask = ctl.createColorRangeMask(srcData, sampleColors, fuzziness, localized, invert);
      
      // Apply mask to preview
      if (selectionPreview === 'selection') {
        previewCtx.globalCompositeOperation = 'destination-in';
        previewCtx.drawImage(ctl.maskToPreviewCanvas(mask, cw, ch), 0, 0);
      } else if (selectionPreview === 'white-matte') {
        previewCtx.fillStyle = '#fff';
        previewCtx.globalCompositeOperation = 'destination-in';
        previewCtx.drawImage(ctl.maskToPreviewCanvas(mask, cw, ch), 0, 0);
      } else if (selectionPreview === 'black-matte') {
        previewCtx.fillStyle = '#000';
        previewCtx.globalCompositeOperation = 'destination-in';
        previewCtx.drawImage(ctl.maskToPreviewCanvas(mask, cw, ch), 0, 0);
      } else if (selectionPreview === 'quick-mask') {
        // Quick mask overlay (red)
        const temp = document.createElement('canvas');
        temp.width = cw; temp.height = ch;
        const tctx = temp.getContext('2d')!;
        tctx.drawImage(ctl.maskToPreviewCanvas(mask, cw, ch), 0, 0);
        tctx.globalCompositeOperation = 'source-in';
        tctx.fillStyle = 'rgba(255,0,0,0.5)';
        tctx.fillRect(0, 0, cw, ch);
        previewCtx.globalCompositeOperation = 'destination-out';
        previewCtx.drawImage(temp, 0, 0);
      }
    }
  };

  useEffect(() => {
    if (open) updatePreview();
  }, [open, fuzziness, invert, localized, sampleColors, selectionPreview]);

  const handleCanvasClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const scaleX = ctl.doc.w / rect.width;
    const scaleY = ctl.doc.h / rect.height;
    const x = (e.clientX - rect.left) * scaleX;
    const y = (e.clientY - rect.top) * scaleY;
    
    if (e.shiftKey) {
      setSampleColors(prev => [...prev, { x, y }]);
    } else if (e.altKey) {
      // Remove closest sample color
      // For simplicity, just clear all
      setSampleColors([]);
    } else {
      setSampleColors([{ x, y }]);
    }
  };

  const handleOK = () => {
    if (sampleColors.length === 0) return;
    const src = ctl.recompose();
    const srcData = src.getContext('2d')!.getImageData(0, 0, src.width, src.height);
    const mask = ctl.createColorRangeMask(srcData, sampleColors, fuzziness, localized, invert);
    ctl.applySelection(mask);
    onClose();
  };

  return (
    <Modal open={open} onClose={onClose} title="Color Range" wide>
      <div className="flex flex-col h-[500px]">
        <div className="flex gap-4 p-4">
          {/* Source preview */}
          <div className="flex-1">
            <div className="text-xs text-dim mb-1">Source</div>
            <canvas 
              ref={canvasRef} 
              width={300} 
              height={200} 
              className="bg-black rounded-[4px] border border-line"
              onClick={handleCanvasClick}
            />
            <div className="flex gap-2 mt-2 text-[11px] text-dim">
              <label className="flex items-center gap-1"><input type="checkbox" checked={localized} onChange={e => setLocalized(e.target.checked)} className="accent-accent" /> Localized Color Clusters</label>
            </div>
          </div>
          
          {/* Selection preview */}
          <div className="flex-1">
            <div className="flex items-center justify-between mb-1">
              <span className="text-xs text-dim">Selection Preview</span>
              <label className="flex items-center gap-1"><input type="checkbox" checked={invert} onChange={e => setInvert(e.target.checked)} className="accent-accent" /> Invert</label>
            </div>
            <canvas 
              ref={previewRef} 
              width={300} 
              height={200} 
              className="bg-black rounded-[4px] border border-line"
            />
            <div className="flex gap-2 mt-2">
              {(['selection', 'image', 'white-matte', 'black-matte', 'quick-mask'] as const).map(mode => (
                <button
                  key={mode}
                  onClick={() => setSelectionPreview(mode)}
                  className={cx('px-2 py-1 text-[11px] rounded-[4px]', selectionPreview === mode ? 'bg-accent/20 text-accent border border-accent/40' : 'bg-raised text-dim hover:text-ink border border-line')}
                >
                  {mode.replace('-', ' ')}
                </button>
              ))}
            </div>
          </div>
        </div>
        
        {/* Fuzziness slider */}
        <div className="px-4 pb-4">
          <label className="flex items-center gap-2 text-[11px] text-dim">
            <span className="w-20 shrink-0">Fuzziness</span>
            <input type="range" min={0} max={200} value={fuzziness} onChange={e => { setFuzziness(Number(e.target.value)); updatePreview(); }} className="flex-1 accent-accent" />
            <span className="w-12 text-right font-mono text-ink">{fuzziness}</span>
          </label>
        </div>
        
        {/* Sample colors display */}
        <div className="px-4 pb-4 border-t border-line/70">
          <div className="text-xs text-dim mb-1">Sample Colors (Shift-click to add, Alt-click to clear)</div>
          <div className="flex gap-1 flex-wrap">
            {sampleColors.map((c, i) => (
              <div key={i} className="w-6 h-6 rounded border border-line" style={{ background: `rgb(${Math.round(c.x)}, ${Math.round(c.y)}, 0)` }} title={`x: ${Math.round(c.x)}, y: ${Math.round(c.y)}`} />
            ))}
          </div>
        </div>
        
        <div className="flex justify-end gap-2 p-4 border-t border-line/70">
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="primary" onClick={handleOK} disabled={sampleColors.length === 0}>OK</Button>
        </div>
      </div>
    </Modal>
  );
};