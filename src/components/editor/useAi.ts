import { useMemo, useSyncExternalStore } from 'react';
import type { EditorController } from '../../editor/controller';
import { aiSession } from '../../editor/aiSession';
import { runFill } from '../../editor/commands';
import { runInpaint, runGenerateLayer } from '../../editor/aiOps';
import { runOutpaint, type OutpaintOptions } from '../../editor/aiActions';
import { refModels, type RefImage } from '../../editor/refEdit';
import { runRefEdit } from '../../editor/refEditRun';
import { requireStudio } from '../../services/studio';
import { useStudio } from '../../state/StudioContext';

/** Everything the Generative Fill bar and the AI Tools dock need: the picked model, readiness, and the real runners. */
export function useAi(ctl: EditorController) {
  const s = useSyncExternalStore(aiSession.subscribe, aiSession.get);
  const { models, gen, cancelGeneration, toast, engine, setPage } = useStudio();
  const installed = useMemo(() => models.filter(m => m.state === 'installed' && m.tasks.includes('img2img')), [models]);
  const model = installed.find(m => m.id === s.modelId) ?? installed[0];
  const engineReady = Boolean(engine?.hasEngine);
  const problem = !engineReady ? 'Install the image engine in Models ▸ Environment first.' : !model ? 'Download an Image → Image model on the Models page first.' : '';
  const refInstalled = useMemo(() => refModels(models), [models]);
  const refModel = refInstalled.find(m => m.id === s.refModelId) ?? refInstalled[0];
  const busy = Boolean(s.working) || gen.running;

  const run = async (label: string, fn: () => Promise<{ ok: boolean; error?: string }>, needModel = true) => {
    const pr = needModel ? problem : (!engineReady ? problem : '');
    if (pr || (needModel && !model)) { toast(pr || 'No model available.', 'error'); return; }
    aiSession.set({ working: label, lastAi: false });
    try {
      const r = await fn();
      if (!r.ok && r.error !== 'Cancelled.') toast(r.error || 'That did not work.', 'error');
      else if (r.ok) aiSession.set({ lastAi: true });
    } catch (e) { toast(e instanceof Error ? e.message : String(e), 'error'); }
    finally { aiSession.set({ working: null }); }
  };

  return {
    s, set: aiSession.set.bind(aiSession), installed, model, engineReady, problem, busy, gen, cancel: cancelGeneration, goModels: () => setPage('models'),
    /** Generative Fill on the selection (or the AI-brush area). */
    fill: (prompt?: string, strength?: number) => model && run('fill', () => runFill(ctl, requireStudio(), model, { prompt: prompt ?? s.prompt, region: ctl.doc.sel ? 'selection' : 'painted', strength: strength ?? s.strength })),
    /** Remove the selected content and fill it with matching background. */
    remove: () => {
      if (!model) return;
      if (ctl.doc.sel) ctl.setInpaintFromSelection();
      return run('remove', () => runInpaint(ctl, requireStudio(), model, { modelId: model.id, prompt: '', remove: true, strength: 1, grow: s.grow, feather: s.feather }));
    },
    change: () => model && run('change', () => runInpaint(ctl, requireStudio(), model, { modelId: model.id, prompt: s.prompt, remove: false, strength: s.strength, grow: s.grow, feather: s.feather })),
    layer: (behind: boolean, prompt?: string) => model && run('layer', () => runGenerateLayer(ctl, requireStudio(), model, { modelId: model.id, prompt: prompt ?? s.prompt, behind })),
    refInstalled, refModel, refEngineReady: engineReady,
    refEdit: (prompt: string, refs: RefImage[]) => refModel && run('refedit', () => runRefEdit(ctl, requireStudio(), refModel, { modelId: refModel.id, prompt, refs }), false),
    outpaint: (o: OutpaintOptions) => model && run('outpaint', () => runOutpaint(ctl, requireStudio(), model, o)),
  };
}
