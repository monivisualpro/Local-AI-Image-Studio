import React, { useEffect, useRef, useState } from 'react';
import { ChevronDown, ChevronRight, Crop, Eraser, Expand, Image as ImageIcon, MousePointerClick, Paintbrush, Scissors, Sparkles, Wand2, Zap } from 'lucide-react';
import type { EditorController } from '../../editor/controller';
import type { CommandRegistry } from '../../editor/commandRegistry';
import type { AiSection } from '../../editor/uiState';
import type { ExpandSide } from '../../editor/outpaint';
import { ui } from '../../editor/uiState';
import { useAi } from './useAi';
import { describeIntent, routePrompt } from '../../editor/aiChat';
import { addRefs, FUTURE_MODEL_NOTE, maxRefsFor, REF_MEMORY_NOTE, missingRefMentions, moveRef, presetById, refProblem, REF_PRESETS, type RefImage } from '../../editor/refEdit';
import { fileToDataUrl } from '../../utils/images';
import { aiSession } from '../../editor/aiSession';
import { useVision } from '../../state/useVision';
import { useStudio } from '../../state/StudioContext';
import { formatBytes } from '../../utils/format';
import { Button, Chip, ProgressBar, cx, inputCls } from '../ui';
import type { VisionModelInfo } from '../../types/studio';

const Card: React.FC<{ id: AiSection; title: string; icon: React.ReactNode; open: boolean; onToggle: () => void; badge?: React.ReactNode; children: React.ReactNode }> = ({ id, title, icon, open, onToggle, badge, children }) => (
  <section data-card={id} className={cx('rounded-xl border', open ? 'bg-raised/50 border-line' : 'bg-inset/60 border-line-soft')}>
    <button onClick={onToggle} aria-expanded={open} className="w-full flex items-center gap-2 px-3 py-2.5 text-left">
      <span className="text-accent">{icon}</span><span className="flex-1 text-[13px] font-semibold text-ink">{title}</span>{badge}
      {open ? <ChevronDown size={14} className="text-dim" /> : <ChevronRight size={14} className="text-dim" />}
    </button>
    {open && <div className="px-3 pb-3 space-y-2.5">{children}</div>}
  </section>
);
const Hint: React.FC<{ children: React.ReactNode; warn?: boolean }> = ({ children, warn }) => <div className={cx('text-[11px] leading-relaxed', warn ? 'text-warn' : 'text-dim')}>{children}</div>;
const Sl: React.FC<{ label: string; value: number; min: number; max: number; step?: number; onChange: (v: number) => void; onCommit?: () => void; fmt?: (v: number) => string }> = ({ label, value, min, max, step = 1, onChange, onCommit, fmt }) => (
  <label className="flex items-center gap-2 text-[11px] text-dim"><span className="w-20 shrink-0">{label}</span>
    <input type="range" min={min} max={max} step={step} value={value} aria-label={label} onChange={e => onChange(Number(e.target.value))} onPointerUp={onCommit} onKeyUp={onCommit} className="flex-1 accent-accent" />
    <span className="w-12 text-right font-mono text-ink">{fmt ? fmt(value) : value}</span></label>
);

export const ModelCard: React.FC<{ m: VisionModelInfo; v: ReturnType<typeof useVision> }> = ({ m, v }) => {
  const p = v.progress[m.id], busy = p && (p.status === 'downloading' || p.status === 'verifying');
  return (
    <div className="rounded-lg bg-inset border border-line-soft p-2.5 space-y-1.5" data-model={m.id}>
      <div className="flex items-center gap-2"><div className="text-xs font-semibold text-ink flex-1">{m.name}</div>
        {m.state === 'installed' ? <Chip tone="good">Ready</Chip> : m.state === 'partial' ? <Chip tone="warn">Partial</Chip> : <Chip>Not downloaded</Chip>}</div>
      <div className="text-[11px] text-dim leading-relaxed">{m.tagline}</div>
      <div className="text-[10px] text-faint">{m.importOnly ? (m.imported ? `${formatBytes(m.totalBytes)} · SHA-256 ${m.imported.sha256.slice(0, 16)}…` : 'No automatic download (checksum could not be verified): import a file') : formatBytes(m.totalBytes)} · Licence {m.license}</div>
      {m.links && <div className="text-[10px] flex gap-2">{m.links.repo && <a className="text-accent hover:underline" target="_blank" rel="noreferrer" href={m.links.repo}>Repository</a>}{m.links.licence && <a className="text-accent hover:underline" target="_blank" rel="noreferrer" href={m.links.licence}>Licence</a>}</div>}
      {busy && <><ProgressBar percent={p.percent ?? 0} /><div className="text-[10px] text-dim">{p.status === 'verifying' ? 'Verifying…' : `${(p.percent ?? 0).toFixed(0)}%`}</div></>}
      <div className="flex gap-1.5">
        {m.importOnly && m.state !== 'installed' && <Button size="sm" variant="primary" onClick={() => void v.importModel(m)}>Import .onnx file…</Button>}
        {!m.importOnly && m.state !== 'installed' && !busy && <Button size="sm" variant="primary" onClick={() => void v.download(m)}>{m.state === 'partial' ? 'Resume' : `Download ${formatBytes(m.totalBytes)}`}</Button>}
        {busy && <Button size="sm" onClick={() => v.pause(m)}>Pause</Button>}
        {m.state !== 'none' && !busy && <Button size="sm" variant="danger" onClick={() => void v.remove(m)}>Delete</Button>}
      </div>
    </div>
  );
};

const SIDES: { id: ExpandSide; label: string }[] = [{ id: 'all', label: 'All sides' }, { id: 'left', label: 'Left' }, { id: 'right', label: 'Right' }, { id: 'top', label: 'Top' }, { id: 'bottom', label: 'Bottom' }];

export const AiToolsDock: React.FC<{ ctl: EditorController; registry: CommandRegistry }> = ({ ctl, registry }) => {
  const ai = useAi(ctl), v = useVision(), { sendToCreate, setCreateTab } = useStudio();
  const wsUi = React.useSyncExternalStore(ui.subscribe, ui.get);
  const [open, setOpen] = useState<Set<AiSection>>(new Set(['prompt']));
  const root = useRef<HTMLDivElement>(null), promptRef = useRef<HTMLTextAreaElement>(null);
  const sam = v.models.find(m => m.role === 'select'), removers = v.models.filter(m => m.role === 'remove-bg'), readyRemovers = removers.filter(m => m.state === 'installed');
  const [rm, setRm] = useState('');
  useEffect(() => { if (!rm || (readyRemovers.length && !readyRemovers.find(r => r.id === rm))) setRm(readyRemovers.find(r => r.id === 'isnet-general-use')?.id || readyRemovers[0]?.id || (removers.find(r => r.id === 'u2netp') || removers[0])?.id || ''); }, [readyRemovers, removers, rm]);
  const [edge, setEdge] = useState({ threshold: 0, shrink: 0, feather: 1, smooth: 0 });
  const A = ctl.doc.active, hasMatte = Boolean(A && ctl.rawMatte.get(A.id));
  const refine = (n: Partial<typeof edge>, commit = false) => { const e = { ...edge, ...n }; setEdge(e); ctl.refineEdge(e, commit); };
  const [side, setSide] = useState<ExpandSide>('all');
  const [amount, setAmount] = useState(256);
  const [outPrompt, setOutPrompt] = useState('');
  const { s, set, installed, model, problem, busy, gen, cancel, goModels } = ai;
  const [refs, setRefs] = useState<RefImage[]>([]), [refPrompt, setRefPrompt] = useState(''), [refMsg, setRefMsg] = useState(''), [refOver, setRefOver] = useState(false);
  const refCount = useRef(0), refInput = useRef<HTMLInputElement>(null);
  const [chat, setChat] = useState(''), [chatNote, setChatNote] = useState(''), [bgPrompt, setBgPrompt] = useState(''), [match, setMatch] = useState(0.6);
  const chatRef = useRef<HTMLTextAreaElement>(null);
  const hasDoc = ctl.doc.layers.length > 0;

  useEffect(() => { const sec = wsUi.aiSection; if (!sec) return; setOpen(o => new Set(o).add(sec)); requestAnimationFrame(() => { root.current?.querySelector(`[data-card="${sec}"]`)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); if (sec === 'prompt') chatRef.current?.focus(); }); ui.set({ aiSection: null }); }, [wsUi.aiSection]);
  useEffect(() => { if (wsUi.promptTick) requestAnimationFrame(() => promptRef.current?.focus()); }, [wsUi.promptTick]);

  /** Prompt to Edit: understands plain-language instructions and runs the matching real operation. */
  const runChat = async () => {
    const text = chat.trim(); if (!text) return;
    const intent = routePrompt(text, { hasSelection: Boolean(ctl.doc.sel), hasPaintedMask: Boolean(ctl.inpaintMask), hasActiveLayer: Boolean(ctl.doc.active), hasInstalledEditModel: installed.length > 0 });
    setChatNote(`${describeIntent(intent)}${intent.note ? ' · ' + intent.note : ''}${intent.variations > 1 && ['fill', 'edit', 'generate'].includes(intent.op) ? ' (one result is made at a time)' : ''}`);
    const needsModel = ['fill', 'remove', 'edit', 'expand', 'generate'].includes(intent.op);
    if (needsModel && problem) { setChatNote(problem); return; }
    switch (intent.op) {
      case 'fill': await ai.fill(intent.prompt, intent.strength); break;
      case 'remove': if (ctl.doc.sel) ctl.setInpaintFromSelection(); await ai.remove(); break;
      case 'edit': ctl.selectAll(); await ai.fill(intent.prompt, intent.strength ?? 0.6); ctl.selectNone(); break;
      case 'expand': await ai.outpaint({ side: 'all', amount: 256, prompt: intent.prompt || 'continue the scene naturally' }); break;
      case 'generate': await ai.layer(true, intent.prompt); break;
      case 'bgRemove': registry.run('ai-remove-background') || ui.run('remove-bg'); break;
      case 'selectSubject': registry.run('ai-select-subject') || ui.run('select-subject'); break;
      case 'undoAI': if (aiSession.get().lastAi) { ctl.undo(); aiSession.set({ lastAi: false }); } else setChatNote('There is no AI result to undo.'); break;
      case 'help': setChatNote('Try: "remove the object" (with a selection), "add a red balloon" (with a selection), "make it look like night", "expand the picture with a beach", "generate a background of a city street", "remove background", "select the subject".'); break;
    }
  };
  const tog = (id: AiSection) => setOpen(o => { const n = new Set(o); n.has(id) ? n.delete(id) : n.add(id); return n; });
  const O = (id: AiSection) => open.has(id);
  const progress = busy && <div className="flex items-center gap-2 text-[11px] text-accent">{gen.stage === 'sampling' && gen.step ? `Drawing… step ${gen.step}/${gen.total}` : gen.stage === 'loading-model' ? 'Loading the model…' : 'Working…'}<Button size="sm" variant="danger" onClick={() => cancel()}>Cancel</Button></div>;
  const afterAi = s.lastAi && !s.working && <div className="flex items-center gap-2 text-[11px] text-ok">Added as a new layer.<Button size="sm" onClick={() => { ctl.clearInpaint(); set({ lastAi: false }); }}>Keep</Button><Button size="sm" variant="danger" onClick={() => { ctl.undo(); set({ lastAi: false }); }}>Discard</Button></div>;
  const refMax = maxRefsFor(ai.refModel);
  const addRefFiles = async (files: File[]) => {
    const imgs = files.filter(f => f.type.startsWith('image/'));
    if (!imgs.length) { setRefMsg('Please drop picture files (PNG, JPG or WEBP).'); return; }
    const made: RefImage[] = [];
    for (const f of imgs) made.push({ id: `ref${++refCount.current}`, name: f.name || 'pasted picture', dataUrl: await fileToDataUrl(f) });
    setRefs(cur => { const r = addRefs(cur, made, refMax); setRefMsg(r.dropped ? `Only ${refMax} pictures can be used with this model; ${r.dropped} not added.` : ''); return r.list; });
  };
  const addCanvasRef = () => {
    const c = ctl.doc.flatten(false);
    setRefs(cur => { const r = addRefs(cur, [{ id: `ref${++refCount.current}`, name: 'Current picture', dataUrl: c.toDataURL('image/png') }], refMax); setRefMsg(r.dropped ? `Only ${refMax} pictures can be used with this model.` : ''); return r.list; });
  };
  const refIssue = refProblem({ refs: refs.length, prompt: refPrompt, modelReady: Boolean(ai.refModel), engineReady: ai.refEngineReady, busy, max: refMax });
  const refMissing = missingRefMentions(refPrompt, refs.length);
  const modelPicker = (
    <select value={model?.id ?? ''} onChange={e => set({ modelId: e.target.value })} className={inputCls} aria-label="Image model" disabled={!installed.length}>
      {installed.length ? installed.map(m => <option key={m.id} value={m.id}>{m.name}</option>) : <option value="">No Image → Image model installed</option>}
    </select>
  );
  const problemLine = problem && <div className="flex items-center gap-2"><Hint warn>{problem}</Hint><Button size="sm" onClick={goModels}>Models</Button></div>;
  const quick = (id: string, label: string, icon: React.ReactNode) => <button key={id} disabled={!registry.isEnabled(id)} onClick={() => registry.run(id)} className="flex items-center gap-2 h-9 px-2.5 rounded-lg bg-inset border border-line-soft text-[12px] text-ink hover:bg-raised hover:border-line disabled:opacity-35 disabled:hover:bg-inset">{icon}{label}</button>;

  return (
    <div ref={root} className="p-2.5 space-y-2 overflow-auto h-full" data-testid="ai-tools-dock">
      <Card id="prompt" title="Prompt to Edit" icon={<Wand2 size={15} />} open={O('prompt')} onToggle={() => tog('prompt')}>
        <Hint>Say what you want in plain words. It uses your selection or AI-brush area if you have one, otherwise the whole picture.</Hint>
        <textarea ref={chatRef} value={chat} onChange={e => setChat(e.target.value)} onKeyDown={e => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); void runChat(); } }} rows={2} placeholder='e.g. "remove the car", "make it night", "expand with a beach"' className={cx(inputCls, 'resize-y text-xs')} aria-label="Prompt to edit" />
        {modelPicker}
        {problemLine}
        <div className="flex gap-1.5 flex-wrap"><Button size="sm" variant="primary" disabled={busy || !chat.trim()} onClick={() => void runChat()}>Run (Ctrl+Enter)</Button><Button size="sm" onClick={() => { setChat('help'); }}>Examples</Button></div>
        {chatNote && <Hint>{chatNote}</Hint>}
        {progress}{afterAi}
      </Card>

      <Card id="fill" title="Generative Fill" icon={<Sparkles size={15} />} open={O('fill')} onToggle={() => tog('fill')}>
        <Hint>Select an area (or paint with the AI brush), describe what you want, then Generate. The result arrives as a new layer.</Hint>
        {modelPicker}
        <textarea ref={promptRef} value={s.prompt} onChange={e => set({ prompt: e.target.value })} rows={3} placeholder="Describe what to add or change…" className={cx(inputCls, 'resize-y text-xs')} aria-label="Generative fill prompt" />
        <Sl label="Strength" value={s.strength} min={0.3} max={1} step={0.05} onChange={v2 => set({ strength: v2 })} fmt={v2 => v2.toFixed(2)} />
        {problemLine}
        <div className="flex gap-1.5 flex-wrap">
          <Button size="sm" variant="primary" disabled={Boolean(problem) || busy || !s.prompt.trim() || !(ctl.doc.sel || ctl.inpaintMask)} onClick={() => void ai.fill()}>Generate</Button>
          <Button size="sm" onClick={() => ctl.setTool('inpaint')}>AI brush</Button>
          <Button size="sm" disabled={!ctl.doc.sel} onClick={() => ctl.setInpaintFromSelection()}>Selection → AI area</Button>
        </div>
        {!ctl.doc.sel && !ctl.inpaintMask && <Hint>Nothing is selected yet. Use a selection tool or the AI brush first.</Hint>}
        {progress}{afterAi}
      </Card>

      <Card id="removebg" title="Remove Background" icon={<Scissors size={15} />} open={O('removebg')} onToggle={() => tog('removebg')} badge={readyRemovers.length ? <Chip tone="good">Ready</Chip> : <Chip>Model needed</Chip>}>
        <Hint>Cuts the subject out of the selected picture layer as a <b>layer mask</b>, so nothing is destroyed.</Hint>
        {v.models.length === 0 && <Hint>Model downloads are available in the desktop app.</Hint>}
        {removers.filter(m => m.state !== 'installed').map(m => <ModelCard key={m.id} m={m} v={v} />)}
        <select value={rm} onChange={e => setRm(e.target.value)} className={inputCls} aria-label="Background removal model" disabled={!removers.length}>
          {removers.length ? removers.map(m => <option key={m.id} value={m.id}>{m.name}{m.state === 'installed' ? '' : ' (downloads on first use)'}</option>) : <option value="">Not available</option>}
        </select>
        <Button size="sm" variant="primary" disabled={!rm || !A || Boolean(ctl.busy)} onClick={() => void ctl.removeBackground(rm)}>{ctl.busy ? ctl.busy : 'Remove background'}</Button>
        {hasMatte && <div className="space-y-1.5 pt-1"><div className="text-[11px] font-semibold text-ink">Refine edge</div>
          <Sl label="Cut threshold" value={edge.threshold} min={0} max={200} onChange={x => refine({ threshold: x })} onCommit={() => refine({}, true)} />
          <Sl label="Shrink / grow" value={-edge.shrink} min={-10} max={10} onChange={x => refine({ shrink: -x })} onCommit={() => refine({}, true)} fmt={x => `${x}px`} />
          <Sl label="Feather" value={edge.feather} min={0} max={20} onChange={x => refine({ feather: x })} onCommit={() => refine({}, true)} fmt={x => `${x}px`} />
          <Sl label="Smooth" value={edge.smooth} min={0} max={10} onChange={x => refine({ smooth: x })} onCommit={() => refine({}, true)} fmt={x => `${x}px`} />
          <div className="flex gap-1.5 flex-wrap"><Button size="sm" onClick={() => ctl.bakeMask(true)}>Apply cut-out</Button><Button size="sm" onClick={() => ctl.blendEdges(1.5)}>Blend edges</Button></div></div>}
      </Card>

      <Card id="select" title="Object Selection" icon={<MousePointerClick size={15} />} open={O('select')} onToggle={() => tog('select')} badge={sam?.state === 'installed' ? <Chip tone="good">Ready</Chip> : <Chip>Downloads on first use</Chip>}>
        <Hint>Choose the AI object-select tool, then click an object or drag a box around it. Click again to add parts, right-click to exclude.</Hint>
        {sam && sam.state !== 'installed' && <div className="text-[11px] text-dim">The small selection model ({formatBytes(sam.totalBytes)}) downloads automatically the first time you use a selection tool. You can also download it now:</div>}
        {sam && sam.state !== 'installed' && <ModelCard m={sam} v={v} />}
        <div className="flex gap-1.5 flex-wrap">
          <Button size="sm" variant="primary" onClick={() => ctl.setTool('quick')}>Object select tool</Button>
          <Button size="sm" disabled={!hasDoc || Boolean(ctl.busy)} onClick={() => void ctl.selectSubject(readyRemovers[0]?.id)}>Select subject</Button>
        </div>
      </Card>

      <Card id="inpaint" title="Inpainting" icon={<Paintbrush size={15} />} open={O('inpaint')} onToggle={() => tog('inpaint')}>
        <Hint>Paint over a part with the AI brush, then remove it or change it. Only the painted area changes.</Hint>
        <div className="flex gap-1.5 flex-wrap"><Button size="sm" onClick={() => ctl.setTool('inpaint')}>AI brush</Button><Button size="sm" disabled={!ctl.doc.sel} onClick={() => ctl.setInpaintFromSelection()}>Use selection</Button><Button size="sm" disabled={!ctl.inpaintMask} onClick={() => ctl.clearInpaint()}>Clear</Button></div>
        {modelPicker}
        <Sl label="Grow mask" value={s.grow} min={0} max={40} onChange={x => set({ grow: x })} fmt={x => `${x}px`} />
        <Sl label="Feather" value={s.feather} min={0} max={40} onChange={x => set({ feather: x })} fmt={x => `${x}px`} />
        {problemLine}
        <div className="flex gap-1.5 flex-wrap">
          <Button size="sm" variant="primary" disabled={Boolean(problem) || busy || !(ctl.inpaintMask || ctl.doc.sel)} onClick={() => void ai.remove()}><Eraser size={13} className="mr-1 inline" />Remove it</Button>
          <Button size="sm" disabled={Boolean(problem) || busy || !ctl.inpaintMask || !s.prompt.trim()} onClick={() => void ai.change()}>Change it (uses the Fill prompt)</Button>
        </div>
        {progress}{afterAi}
      </Card>

      <Card id="outpaint" title="Outpainting" icon={<Expand size={15} />} open={O('outpaint')} onToggle={() => tog('outpaint')}>
        <Hint>Grows the canvas and asks the local model to fill only the new border. Undo restores the old size.</Hint>
        <div className="flex gap-1 flex-wrap">{SIDES.map(x => <button key={x.id} onClick={() => setSide(x.id)} aria-pressed={side === x.id} className={cx('h-7 px-2.5 rounded-md text-[11px] border', side === x.id ? 'bg-brand/25 border-brand/70 text-ink' : 'bg-inset border-line-soft text-dim hover:text-ink')}>{x.label}</button>)}</div>
        <Sl label="Amount" value={amount} min={64} max={1024} step={32} onChange={setAmount} fmt={x => `${x}px`} />
        {modelPicker}
        <textarea value={outPrompt} onChange={e => setOutPrompt(e.target.value)} rows={2} placeholder="What should the new area contain?" className={cx(inputCls, 'resize-y text-xs')} aria-label="Outpaint prompt" />
        {problemLine}
        <Button size="sm" variant="primary" disabled={Boolean(problem) || busy || !hasDoc || !outPrompt.trim()} onClick={() => void ai.outpaint({ side, amount, prompt: outPrompt })}>Expand &amp; fill</Button>
        {progress}
      </Card>

      <Card id="background" title="New Background / Image Layer" icon={<ImageIcon size={15} />} open={O('background')} onToggle={() => tog('background')}>
        <Hint>Generate a picture from text behind everything (a new background) or as a new layer on top.</Hint>
        {modelPicker}
        <textarea value={bgPrompt} onChange={e => setBgPrompt(e.target.value)} rows={2} placeholder="e.g. sunlit modern kitchen, blurred background, warm light" className={cx(inputCls, 'resize-y text-xs')} aria-label="Background prompt" />
        {problemLine}
        <div className="flex gap-1.5 flex-wrap"><Button size="sm" variant="primary" disabled={Boolean(problem) || busy || !bgPrompt.trim()} onClick={() => void ai.layer(true, bgPrompt)}>Generate behind everything</Button><Button size="sm" disabled={Boolean(problem) || busy || !bgPrompt.trim()} onClick={() => void ai.layer(false, bgPrompt)}>As new layer</Button></div>
        <Hint>Workflow: cut out your subject (Remove Background), generate a background behind it, then use Blend It In.</Hint>
        {progress}{afterAi}
      </Card>

      <Card id="blend" title="Blend It In" icon={<Sparkles size={15} />} open={O('blend')} onToggle={() => tog('blend')}>
        <Hint>Make the active layer sit naturally in the scene.</Hint>
        <Sl label="Colour match" value={match} min={0.1} max={1} step={0.05} onChange={setMatch} fmt={x => `${Math.round(x * 100)}%`} />
        <div className="flex gap-1.5 flex-wrap"><Button size="sm" disabled={!A || ctl.doc.layers.indexOf(A) < 1} onClick={() => ctl.matchColors(match)}>Match colours to what is below</Button><Button size="sm" disabled={!A} onClick={() => ctl.blendEdges(1.5)}>Blend edges</Button></div>
        <div className="flex gap-1.5 flex-wrap items-center text-[11px] text-dim">Shadow:{(['contact', 'soft', 'long'] as const).map(k => <Button key={k} size="sm" disabled={!A} onClick={() => ctl.applyShadowPreset(k)}>{k}</Button>)}</div>
      </Card>

      <Card id="refedit" title="Edit with References" icon={<ImageIcon size={15} />} open={O('refedit')} onToggle={() => tog('refedit')} badge={ai.refModel ? <Chip tone="good">{ai.refModel.name}</Chip> : <Chip>No editing model</Chip>}>
        <Hint>Add up to {refMax} pictures with this model, then say what to do: blend them, swap a character, place a subject in a scene… The result arrives as a new layer. Refer to the pictures as "image 1", "image 2"…</Hint>
        <div data-testid="ref-drop" tabIndex={0} onDragOver={e => { e.preventDefault(); setRefOver(true); }} onDragLeave={() => setRefOver(false)}
          onDrop={e => { e.preventDefault(); setRefOver(false); void addRefFiles([...e.dataTransfer.files]); }}
          onPaste={e => { const f = [...e.clipboardData.files]; if (f.length) { e.preventDefault(); void addRefFiles(f); } }}
          className={cx('rounded-xl border-2 border-dashed p-2 outline-none', refOver ? 'border-accent bg-accent/5' : 'border-line bg-inset focus:border-accent/50')}>
          {refs.length === 0 ? <div className="py-4 text-center text-[11px] text-dim">Drop pictures here, paste (Ctrl+V), or use the buttons below.</div> : (
            <div className="grid grid-cols-3 gap-2">
              {refs.map((r, i) => (
                <div key={r.id} data-testid="ref-item" className="relative rounded-lg overflow-hidden bg-black group">
                  <img src={r.dataUrl} alt={r.name} className="w-full h-16 object-cover" />
                  <span className="absolute left-1 top-1 px-1.5 rounded bg-black/70 text-[10px] text-white font-mono">image {i + 1}</span>
                  <div className="absolute right-1 top-1 flex gap-1 opacity-0 group-hover:opacity-100 focus-within:opacity-100">
                    <button aria-label={`Move image ${i + 1} earlier`} disabled={i === 0} onClick={() => setRefs(moveRef(refs, i, i - 1))} className="w-5 h-5 rounded bg-black/70 text-white text-xs disabled:opacity-30">‹</button>
                    <button aria-label={`Move image ${i + 1} later`} disabled={i === refs.length - 1} onClick={() => setRefs(moveRef(refs, i, i + 1))} className="w-5 h-5 rounded bg-black/70 text-white text-xs disabled:opacity-30">›</button>
                    <button aria-label={`Remove image ${i + 1}`} onClick={() => setRefs(refs.filter(x => x.id !== r.id))} className="w-5 h-5 rounded bg-black/70 text-white text-xs">×</button>
                  </div>
                  <div className="px-1.5 py-0.5 text-[10px] text-dim truncate">{r.name}</div>
                </div>
              ))}
            </div>
          )}
        </div>
        <div className="flex gap-1.5 flex-wrap">
          <Button size="sm" disabled={refs.length >= refMax} onClick={async () => { const st = (window as unknown as { studio?: { app: { selectImages(): Promise<{ name: string; dataUrl: string }[]> } } }).studio; if (st) { const p = await st.app.selectImages(); setRefs(cur => addRefs(cur, p.map(x => ({ id: `ref${++refCount.current}`, name: x.name, dataUrl: x.dataUrl })), refMax).list); } else refInput.current?.click(); }}>Add pictures…</Button>
          <Button size="sm" disabled={!hasDoc || refs.length >= refMax} onClick={addCanvasRef}>Use current picture</Button>
          <Button size="sm" disabled={!refs.length} onClick={() => { setRefs([]); setRefMsg(''); }}>Clear</Button>
          <input ref={refInput} type="file" accept="image/*" multiple className="hidden" data-testid="ref-file" onChange={e => { void addRefFiles([...(e.target.files ?? [])]); e.target.value = ''; }} />
        </div>
        <div className="flex gap-1.5 flex-wrap" aria-label="Quick prompts">
          {REF_PRESETS.map(p => <button key={p.id} data-testid={`ref-preset-${p.id}`} disabled={refs.length < p.minRefs} title={refs.length < p.minRefs ? `Needs ${p.minRefs} pictures` : ''} onClick={() => setRefPrompt(presetById(p.id)!.prompt)} className="h-7 px-2 rounded-lg bg-inset border border-line-soft text-[11px] text-ink hover:border-accent/50 disabled:opacity-40">{p.label}</button>)}
        </div>
        <textarea value={refPrompt} onChange={e => setRefPrompt(e.target.value)} onKeyDown={e => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey) && !refIssue) { e.preventDefault(); void ai.refEdit(refPrompt, refs); } }} rows={3} placeholder='e.g. "Replace the person in image 1 with the person from image 2"' aria-label="Reference edit instruction" className={cx(inputCls, 'resize-y text-xs')} />
        {refMissing.length > 0 && <Hint warn>Your text mentions image {refMissing.join(', ')}, but only {refs.length} picture{refs.length === 1 ? ' is' : 's are'} added.</Hint>}
        <select value={ai.refModel?.id ?? ''} onChange={e => set({ refModelId: e.target.value })} className={inputCls} aria-label="Editing model" disabled={!ai.refInstalled.length}>
          {ai.refInstalled.length ? ai.refInstalled.map(m => <option key={m.id} value={m.id}>{m.name}</option>) : <option value="">No editing model installed</option>}
        </select>
        {refIssue && refs.length > 0 && refPrompt.trim() && <div className="flex items-center gap-2"><Hint warn>{refIssue}</Hint>{!ai.refModel && <Button size="sm" onClick={goModels}>Models</Button>}</div>}
        {refMsg && <Hint warn>{refMsg}</Hint>}
        <div className="flex gap-1.5 flex-wrap"><Button size="sm" variant="primary" disabled={Boolean(refIssue)} onClick={() => void ai.refEdit(refPrompt, refs)}>Generate (Ctrl+Enter)</Button>{busy && <Button size="sm" onClick={cancel}>Cancel</Button>}</div>
        {progress}{afterAi}
        {refs.length > 4 && <Hint warn>{REF_MEMORY_NOTE}</Hint>}
        <Hint>Works with FLUX.2 [klein] (up to 10 pictures) and Qwen-Image Edit (best with 1 to 3). Both Apache-2.0. {FUTURE_MODEL_NOTE}</Hint>
      </Card>

      <Card id="i2i" title="Image to Image" icon={<ImageIcon size={15} />} open={O('i2i')} onToggle={() => tog('i2i')}>
        <Hint>Sends the flattened picture to the Image to Image tab to restyle or rework the whole image.</Hint>
        <Button size="sm" variant="primary" disabled={!hasDoc} onClick={() => { const c = ctl.doc.flatten(false); setCreateTab('i2i'); sendToCreate({ mode: 'img2img', initImage: c.toDataURL('image/png') }); }}>Open in Image to Image</Button>
      </Card>

      <Card id="enhance" title="Quick Actions" icon={<Zap size={15} />} open={O('enhance')} onToggle={() => tog('enhance')}>
        <div className="grid grid-cols-2 gap-1.5">
          {quick('filter-enhance', 'Auto Enhance', <Wand2 size={14} className="text-accent" />)}
          {quick('filter-denoise', 'Noise Reduction', <Sparkles size={14} className="text-accent" />)}
          {quick('filter-sharpen', 'Sharpen', <Sparkles size={14} className="text-accent" />)}
          {quick('filter-blur', 'Blur', <Sparkles size={14} className="text-accent" />)}
          {quick('image-image-size', 'Resize…', <Expand size={14} className="text-accent" />)}
          {quick('image-canvas-size', 'Canvas size…', <Crop size={14} className="text-accent" />)}
        </div>
        <Hint>Filters work on the active layer, limited to the selection if there is one. They are normal pixel filters, not AI.</Hint>
        <button onClick={() => ui.openDialog('shortcuts')} className="text-[11px] text-accent hover:underline">Keyboard shortcuts…</button>
      </Card>
    </div>
  );
};
