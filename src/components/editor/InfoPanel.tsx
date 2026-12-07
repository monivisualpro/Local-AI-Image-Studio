import React from 'react';
import { Trash2 } from 'lucide-react';
import type { EditorController } from '../../editor/controller';
import { unitFormatter } from '../../editor/measure';

/** Info panel: colour sampler readouts, ruler measurement, count total and note texts. */
export const InfoPanel: React.FC<{ ctl: EditorController }> = ({ ctl }) => {
  const samples = ctl.samplerInfo(), m = ctl.measureInfo(), notes = ctl.doc.notes, fmtU = unitFormatter(ctl.doc.measureScale);
  return (
    <div className="p-3 text-[12px] text-ink space-y-4 overflow-y-auto" data-testid="info-panel">
      <section>
        <h4 className="text-[11px] uppercase tracking-wide text-faint mb-1">Colour samplers</h4>
        {samples.length ? samples.map(s => (
          <div key={s.n} className="flex items-center gap-2 py-0.5" data-testid="sampler-row">
            <span className="w-4 text-faint">{s.n}</span><span className="w-4 h-4 rounded border border-line" style={{ background: s.hex }} />
            <span className="font-mono">{s.hex.toUpperCase()}</span><span className="text-dim font-mono">RGB {s.rgb.join(', ')}</span><span className="text-faint ml-auto font-mono">{s.x}, {s.y}</span>
          </div>
        )) : <p className="text-dim">Use the Color sampler tool (I, then Shift+I) and click the picture. Up to 4 points are kept.</p>}
      </section>
      <section>
        <h4 className="text-[11px] uppercase tracking-wide text-faint mb-1">Ruler</h4>
        {m ? <p className="font-mono" data-testid="ruler-readout">Length {fmtU(m.len)} · Angle {m.angle.toFixed(1)}° · W {fmtU(Math.abs(m.dx))} · H {fmtU(Math.abs(m.dy))}</p> : <p className="text-dim">Use the Ruler tool and drag across the picture.</p>}
      </section>
      <section>
        <h4 className="text-[11px] uppercase tracking-wide text-faint mb-1">Count</h4>
        <p data-testid="count-readout">{ctl.counts.length ? `${ctl.counts.length} marks` : <span className="text-dim">Use the Count tool and click each item.</span>}</p>
        {(ctl.counts.length > 0 || samples.length > 0 || m) && <button onClick={() => ctl.clearMarks()} className="mt-1 text-[11px] text-accent hover:underline">Clear samplers, ruler and count</button>}
      </section>
      <section>
        <h4 className="text-[11px] uppercase tracking-wide text-faint mb-1">Notes ({notes.length})</h4>
        {notes.length === 0 && <p className="text-dim">Use the Note tool and click the picture. Notes are saved in the project file.</p>}
        {notes.map((n, i) => (
          <div key={n.id} className="flex items-start gap-2 mb-1.5">
            <span className="mt-1.5 w-4 text-faint">{i + 1}</span>
            <textarea value={n.text} rows={2} onFocus={() => { ctl.noteSel = n.id; ctl.emit(); }} onChange={e => ctl.setNote(n.id, e.target.value)} aria-label={`Note ${i + 1}`} placeholder="Write a note…"
              className="flex-1 rounded-lg bg-inset border border-line px-2 py-1 text-ink placeholder:text-faint outline-none focus:border-accent" />
            <button onClick={() => ctl.deleteNote(n.id)} aria-label={`Delete note ${i + 1}`} className="mt-1 text-faint hover:text-ink"><Trash2 size={14} /></button>
          </div>
        ))}
      </section>
    </div>
  );
};
