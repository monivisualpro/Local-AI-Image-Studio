/** View > Pattern Preview and Pixel Art Preview: read-only previews of the current picture. */
import React, { useEffect, useRef } from 'react';
import { Modal } from '../ui';
import type { EditorController } from '../../editor/controller';

export const PreviewDialog: React.FC<{ ctl: EditorController; kind: 'pattern' | 'pixel'; onClose: () => void }> = ({ ctl, kind, onClose }) => {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const out = ref.current; if (!out) return; const src = ctl.doc.flatten(true), cx = out.getContext('2d')!;
    if (kind === 'pattern') {
      const s = Math.min(1, 220 / Math.max(src.width, src.height)), tw = Math.max(1, Math.round(src.width * s)), th = Math.max(1, Math.round(src.height * s)); out.width = tw * 3; out.height = th * 3;
      cx.imageSmoothingQuality = 'high'; for (let y = 0; y < 3; y++) for (let x = 0; x < 3; x++) cx.drawImage(src, x * tw, y * th, tw, th);
    } else { out.width = src.width; out.height = src.height; cx.imageSmoothingEnabled = false; cx.drawImage(src, 0, 0); }
  }, [ctl, kind]);
  return (
    <Modal open onClose={onClose} title={kind === 'pattern' ? 'Pattern preview' : 'Pixel art preview'}>
      <div className="text-[12px] space-y-2" data-testid={`${kind}-preview`}>
        <div className="text-dim">{kind === 'pattern' ? 'The picture repeated 3 × 3, to check that it tiles without visible seams.' : 'The picture at 100%, one screen pixel per picture pixel, whatever the zoom of the editor.'}</div>
        <div className="max-h-[60vh] overflow-auto rounded-lg border border-line-soft bg-inset p-2" style={{ background: 'repeating-conic-gradient(#8a8f9c 0% 25%, #5b6070 0% 50%) 50% / 12px 12px' }}>
          <canvas ref={ref} data-testid="preview-canvas" aria-label={kind === 'pattern' ? 'Pattern preview' : 'Pixel art preview'} style={{ imageRendering: 'pixelated', maxWidth: 'none' }} />
        </div>
      </div>
    </Modal>
  );
};
