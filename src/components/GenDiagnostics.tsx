import React, { useEffect, useState } from 'react';
import { studio } from '../services/studio';
import { useStudio } from '../state/StudioContext';
import type { ServerDiagnostics } from '../types/studio';
import { Button } from './ui';

/**
 * Shown while an image is being made. Answers "is it stuck, or just slow?": which engine build and device are in use,
 * whether any sampling step has happened, and the engine's own log, with concrete fixes.
 */
export const GenDiagnostics: React.FC<{ elapsed: number }> = ({ elapsed }) => {
  const { engine, settings, patchSettings, cancelGeneration, toast } = useStudio();
  const [d, setD] = useState<ServerDiagnostics | null>(null);
  const [showLog, setShowLog] = useState(false);

  useEffect(() => {
    if (!studio) return;
    let alive = true;
    const tick = () => { void studio!.server.diagnostics().then(x => { if (alive) setD(x); }).catch(() => {}); };
    tick();
    const t = setInterval(tick, 4000);
    return () => { alive = false; clearInterval(t); };
  }, []);

  const variant = engine?.installed?.variant || '';
  const onCpu = d?.backend === 'cpu' || (variant === 'cpu' && d?.backend !== 'cuda' && d?.backend !== 'vulkan');
  const slowStep = d?.progress && d.progress.secPerIt > 45;
  const noStep = !d?.progress && elapsed > 180;
  const warn = onCpu || slowStep || noStep;
  if (!warn && !showLog && elapsed < 20) return null;

  return (
    <div className="space-y-2 text-[11px] text-dim">
      <div>Engine: <b className="text-ink">{engine?.installed?.variantLabel || 'unknown'}</b>{d && d.backend !== 'unknown' ? <> · using <b className="text-ink">{d.backend.toUpperCase()}</b>{d.device ? ` (${d.device})` : ''}</> : null}{d?.progress ? <> · {d.progress.secPerIt.toFixed(1)} s per step</> : null}</div>
      {d?.phase && d.phase !== 'done' && <div>App is now: <b className="text-ink">{d.phase}</b> ({d.phaseSeconds ?? 0} s){(d.phaseSeconds ?? 0) > 20 && d.phase.startsWith('saving') ? <span className="text-[#FFB547]"> — writing to this folder is slow or blocked. Set another output folder in Models ▸ Environment.</span> : null}</div>}
      {warn && (
        <div className="rounded-[12px] border border-[#FFB547]/30 bg-[#FFB547]/[0.06] p-3 space-y-2 text-ink">
          <div>
            {onCpu ? <><b>The engine is running on your CPU, not your graphics card.</b> A 1024×1024 image can take 30+ minutes this way. </>
              : slowStep ? <><b>Each step takes {Math.round(d!.progress!.secPerIt)} s.</b> The model probably does not fit in GPU memory and is being swapped. </>
              : <><b>No drawing step has started after {Math.round(elapsed / 60)} minutes.</b> The model is probably still loading or swapping memory. </>}
            Fixes, in this order:
          </div>
          <ol className="list-decimal pl-4 space-y-0.5 text-dim">
            {onCpu && <li>Models ▸ Environment → reinstall the engine as <b>NVIDIA GPU (CUDA 12)</b> (GeForce/RTX) or <b>GPU (Vulkan)</b> and update your graphics driver.</li>}
            <li>Cancel, then turn on <b>Low memory mode</b> and try a smaller size (the <b>Draft</b> quality, or 768×768).</li>
            <li>Use the smaller <b>Q4</b> download of the model (Models page).</li>
          </ol>
          <div className="flex gap-2 flex-wrap">
            <Button size="sm" variant="danger" onClick={cancelGeneration}>Cancel now</Button>
            {settings && settings.memoryMode !== 'low' && <Button size="sm" variant="warn" onClick={() => { void patchSettings({ memoryMode: 'low' }); toast('Low memory mode on. Cancel and generate again.', 'ok'); }}>Turn on Low memory mode</Button>}
          </div>
        </div>
      )}
      <button className="text-accent hover:underline" onClick={() => setShowLog(v => !v)}>{showLog ? 'Hide' : 'Show'} engine log</button>
      {showLog && <pre className="max-h-48 overflow-auto rounded-[10px] bg-black/60 p-2 text-[10px] leading-snug whitespace-pre-wrap text-dim">{d?.tail || '(no output yet)'}</pre>}
    </div>
  );
};
