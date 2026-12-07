import React, { useEffect, useMemo, useState } from 'react';
import { studio } from '../services/studio';
import { useStudio } from '../state/StudioContext';
import { Button, Card, Chip, Modal, TransferPanel, cx, inputCls, Field } from '../components/ui';
import { formatBytes } from '../utils/format';
import type { CatalogModel, Choices, InspectResult } from '../types/studio';


/** Licence and usage details of one model: what you may do with it, the conditions, and how to get good results. */
const LicenseInfo: React.FC<{ m: CatalogModel; open?: boolean }> = ({ m, open }) => (
  <details open={open} className="rounded-[12px] bg-inset border border-line/70 p-3 text-[11px] leading-relaxed text-dim" data-testid="license-info">
    <summary className="cursor-pointer font-semibold text-ink">Licence &amp; usage: {m.license.name} · {m.license.commercial ? 'commercial use OK' : 'non-commercial only'}</summary>
    <div className="space-y-2 pt-2">
      {m.license.summary && <div><b className="text-ink">What you may do: </b>{m.license.summary}</div>}
      {m.license.conditions && m.license.conditions.length > 0 && <div><b className="text-ink">Conditions</b><ul className="list-disc pl-4 space-y-0.5">{m.license.conditions.map(c => <li key={c}>{c}</li>)}</ul></div>}
      {m.usage && <div><b className="text-ink">How to use it: </b>{m.usage}</div>}
      {m.contentNote && <div className="text-[#FFB547]">{m.contentNote}</div>}
      {m.minEngineBuild ? <div className="text-[#FFB547]" data-testid="engine-needed">Needs image engine build {m.minEngineBuild} or newer (Settings: engine channel "Latest", then Install engine).</div> : null}
      <div className="flex gap-3 pt-0.5">
        {m.license.url && <a href={m.license.url} target="_blank" rel="noreferrer" className="text-accent hover:underline">Read the licence</a>}
        {m.license.source && <a href={m.license.source} target="_blank" rel="noreferrer" className="text-accent hover:underline">Model page</a>}
      </div>
    </div>
  </details>
);

const fitTone = { great: 'good', ok: 'accent', slow: 'warn', no: 'bad' } as const;

function defaultGB(m: CatalogModel, choices: Choices = {}): number {
  let sum = 0;
  for (const [key, c] of Object.entries(m.components)) {
    if (c.optional && choices.optional && choices.optional[key] === false) continue;
    if (c.quants && c.quants.length) {
      const id = (choices.quants && choices.quants[key]) || c.default;
      sum += (c.quants.find(q => q.id === id) || c.quants[0]).gb;
    } else sum += c.gb || 0;
  }
  return sum;
}

/* --------------------------------- download dialog --------------------------------- */

const DownloadDialog: React.FC<{ model: CatalogModel | null; onClose: () => void; onStart: (m: CatalogModel, c: Choices) => void }> = ({ model, onClose, onStart }) => {
  const [info, setInfo] = useState<InspectResult | null>(null);
  const [choices, setChoices] = useState<Choices>({});
  const [loading, setLoading] = useState(false);
  const [understood, setUnderstood] = useState(false);

  useEffect(() => {
    if (!model || !studio) return;
    setInfo(null); setUnderstood(false);
    const start: Choices = { quants: model.choices?.quants || {}, optional: model.choices?.optional || {} };
    setChoices(start);
    setLoading(true);
    void studio.models.inspect({ modelId: model.id, choices: start }).then(r => { setInfo(r); setLoading(false); });
  }, [model]);

  if (!model) return null;
  const set = (patch: Choices) => {
    const next: Choices = { quants: { ...(choices.quants || {}), ...(patch.quants || {}) }, optional: { ...(choices.optional || {}), ...(patch.optional || {}) } };
    setChoices(next);
    if (studio) void studio.models.inspect({ modelId: model.id, choices: next }).then(setInfo);
  };
  const totalGB = info?.plan ? info.plan.totalGB : defaultGB(model, choices);
  const needsAck = Boolean(model.contentNote);
  const gated = info?.problems.find(p => p.code === 'gated');

  return (
    <Modal open={Boolean(model)} onClose={onClose} title={`Download ${model.name}`} wide>
      <div className="space-y-4 text-xs">
        <div className="flex flex-wrap gap-1.5">
          <Chip tone={model.license.commercial ? 'good' : 'warn'}>{model.license.name}{model.license.commercial ? ' · commercial use OK' : ' · non-commercial'}</Chip>
          <Chip tone={fitTone[model.fit.level]} title={model.fit.detail}>{model.fit.label}</Chip>
          <Chip>needs ≥ {model.hardware.minVramGB} GB GPU · {model.hardware.minRamGB} GB RAM</Chip>
        </div>
        {model.contentNote && <div className="rounded-[12px] border border-[#FFB547]/30 bg-[#FFB547]/[0.06] p-3 text-ink">{model.contentNote}</div>}
        <LicenseInfo m={model} open />

        {loading && <div className="text-dim">Reading the repositories on Hugging Face…</div>}
        {info?.problems.map(p => (
          <div key={p.repo} className="rounded-[12px] border border-[#FF5C70]/30 bg-[#FF5C70]/[0.06] p-3 text-ink">
            <b>{p.repo}</b>: {p.message}
            {p.code === 'gated' && <div className="pt-2"><Button size="sm" onClick={() => void studio?.app.openExternal(`https://huggingface.co/${p.repo}`)}>Open the licence page</Button></div>}
          </div>
        ))}
        {info?.planError && (
          <div className="rounded-[12px] border border-[#FF5C70]/30 bg-[#FF5C70]/[0.06] p-3 text-ink space-y-1">
            <div>{info.planError.message}</div>
            {info.planError.available.length > 0 && <div className="text-dim">Files found there: {info.planError.available.slice(0, 8).join(', ')}</div>}
          </div>
        )}

        {info && Object.entries(info.options).map(([key, c]) => (
          <div key={key} className="rounded-[14px] bg-inset border border-line/70 p-3 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <div className="font-semibold text-ink">{c.label}</div>
              {c.optional && (
                <label className="flex items-center gap-1.5 text-dim"><input type="checkbox" className="accent-accent" checked={choices.optional?.[key] !== false} onChange={e => set({ optional: { [key]: e.target.checked } })} />Include</label>
              )}
            </div>
            {c.fixed ? (
              <div className="text-dim">{(c.gb || 0).toFixed(2)} GB{c.available === false ? ' — not found in the repository' : ''}</div>
            ) : (
              <div className="grid gap-1.5">
                {c.options.map(o => {
                  const active = (choices.quants?.[key] || c.default) === o.id;
                  return (
                    <label key={o.id} className={cx('flex items-center gap-3 rounded-[10px] border px-3 py-2 cursor-pointer', active ? 'border-accent/50 bg-accent/5' : 'border-line/70', o.available === false && 'opacity-40 cursor-not-allowed')}>
                      <input type="radio" name={`${model.id}-${key}`} className="accent-accent" disabled={o.available === false} checked={active} onChange={() => set({ quants: { [key]: o.id } })} />
                      <span className="font-mono text-ink w-16">{o.id}</span>
                      <span className="text-dim w-16">{o.gb.toFixed(1)} GB</span>
                      <span className="text-faint flex-1">{o.available === false ? 'not in the repository' : o.note}</span>
                    </label>
                  );
                })}
              </div>
            )}
          </div>
        ))}

        {needsAck && (
          <label className="flex items-start gap-2 text-ink"><input type="checkbox" className="accent-accent mt-0.5" checked={understood} onChange={e => setUnderstood(e.target.checked)} />I understand and I will follow the law and the model's licence.</label>
        )}

        <div className="flex items-center justify-between pt-1">
          <div className="text-dim">Total download: <b className="text-ink">{totalGB.toFixed(1)} GB</b> · resumable, files already on disk are kept{gated ? ' · needs a Hugging Face token' : ''}</div>
          <div className="flex gap-2">
            <Button onClick={onClose}>Cancel</Button>
            <Button variant="primary" disabled={loading || !info?.plan || (needsAck && !understood)} onClick={() => { onStart(model, choices); onClose(); }}>Download</Button>
          </div>
        </div>
      </div>
    </Modal>
  );
};

/* --------------------------------- custom model dialog --------------------------------- */

const CustomDialog: React.FC<{ open: boolean; onClose: () => void; onAdded: () => void }> = ({ open, onClose, onAdded }) => {
  const { toast } = useStudio();
  const [name, setName] = useState('My model');
  const [type, setType] = useState<'single' | 'split'>('single');
  const [files, setFiles] = useState<Record<string, string>>({});
  const pick = async (key: string) => { const p = await studio?.app.selectModelFile(key); if (p) setFiles(f => ({ ...f, [key]: p })); };
  const fields = type === 'single' ? [['model', 'Checkpoint (.safetensors / .ckpt / .gguf)']] : [['diffusion', 'Diffusion model (.gguf / .safetensors)'], ['vae', 'VAE (optional)'], ['llm', 'Text encoder / LLM (optional)'], ['llm_vision', 'Vision encoder (optional)'], ['clip_l', 'CLIP-L (optional)'], ['t5xxl', 'T5-XXL (optional)']];
  const required = type === 'single' ? ['model'] : ['diffusion'];
  const ok = required.every(k => files[k]);
  return (
    <Modal open={open} onClose={onClose} title="Add my own model">
      <div className="space-y-3 text-xs">
        <div className="text-dim">Use model files you already have. Any model supported by the engine works (FLUX, SDXL, SD 1.x/3.x, Z-Image, Chroma and more).</div>
        <Field label="Name"><input value={name} onChange={e => setName(e.target.value)} className={inputCls} /></Field>
        <div className="grid grid-cols-2 gap-1 p-1 rounded-[12px] bg-inset border border-line/70">
          {([['single', 'One file'], ['split', 'Separate parts']] as const).map(([id, l]) => <button key={id} onClick={() => { setType(id); setFiles({}); }} className={cx('py-1.5 rounded-[8px] font-semibold', type === id ? 'bg-raised text-accent' : 'text-faint')}>{l}</button>)}
        </div>
        {fields.map(([key, label]) => (
          <Field key={key} label={label}>
            <div className="flex gap-2"><div className={cx(inputCls, 'flex-1 truncate text-dim')}>{files[key] || 'No file chosen'}</div><Button size="sm" onClick={() => void pick(key)}>Browse…</Button></div>
          </Field>
        ))}
        <div className="flex justify-end gap-2 pt-1">
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="primary" disabled={!ok} onClick={async () => { const r = await studio?.models.addCustom({ name, files }); if (r?.ok) { toast('Model added.', 'ok'); onAdded(); onClose(); } }}>Add</Button>
        </div>
      </div>
    </Modal>
  );
};

/* ------------------------------------- page ------------------------------------- */

import { UpscalerModels } from '../components/UpscaleDialog';
import { useUpscalers } from '../state/useUpscalers';
import { useVision } from '../state/useVision';
import { ModelCard as VisionCard } from '../components/editor/AiToolsDock';

export const ModelsPage: React.FC = () => {
  const { models, refreshModels, downloads, toast, settings, setPage } = useStudio();
  const [filter, setFilter] = useState<'all' | 'installed' | 'fits' | 'commercial'>('all');
  const [dialog, setDialog] = useState<CatalogModel | null>(null);
  const [customOpen, setCustomOpen] = useState(false);
  const [disk, setDisk] = useState<{ bytes: number; path: string } | null>(null);
  const [busy, setBusy] = useState<Record<string, boolean>>({});
  const upscalers = useUpscalers();
  const vision = useVision();

  useEffect(() => { if (studio) void studio.models.disk().then(setDisk); }, [models]);

  const shown = useMemo(() => models.filter(m => (
    filter === 'installed' ? m.state === 'installed' : filter === 'fits' ? m.fit.level === 'great' || m.fit.level === 'ok' : filter === 'commercial' ? m.license.commercial : true
  )), [models, filter]);

  const start = async (m: CatalogModel, choices: Choices) => {
    setBusy(b => ({ ...b, [m.id]: true }));
    const r = await studio!.models.download({ modelId: m.id, choices });
    setBusy(b => ({ ...b, [m.id]: false }));
    await refreshModels();
    if (r.ok) toast(`${m.name} is ready.`, 'ok');
    else if (!r.paused) toast(r.error || 'Download failed.', 'error');
  };

  const remove = async (m: CatalogModel) => {
    if (!window.confirm(`Delete ${m.name} from your computer? You can download it again later.`)) return;
    await (m.custom ? studio!.models.removeCustom(m.id) : studio!.models.remove(m.id));
    await refreshModels();
  };

  return (
    <div className="h-full overflow-auto p-6 space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-ink">Models</h1>
          <div className="text-xs text-dim pt-1">Pick the model that fits your PC. Downloads are fast (several connections), verified, and resume where they stopped.</div>
        </div>
        <div className="flex items-center gap-2">
          {disk && <span className="text-[11px] text-faint">{formatBytes(disk.bytes)} used · <button className="hover:text-accent underline" onClick={() => void studio?.app.reveal(disk.path)}>open folder</button></span>}
          <Button size="sm" onClick={() => setCustomOpen(true)}>+ Add my own model</Button>
        </div>
      </div>

      {settings && !settings.hasToken && <div className="text-[11px] text-faint">Some repositories need a free Hugging Face token. Add it in <button className="text-accent hover:underline" onClick={() => setPage('settings')}>Environment</button> if a download says it needs permission.</div>}

      <div className="flex gap-1.5">
        {([['all', 'All'], ['installed', 'Installed'], ['fits', 'Fits my PC'], ['commercial', 'Commercial OK']] as const).map(([id, label]) => (
          <button key={id} onClick={() => setFilter(id)} className={cx('px-3 py-1.5 rounded-full text-xs font-semibold border', filter === id ? 'bg-accent/10 border-accent/40 text-accent' : 'bg-raised border-line text-dim')}>{label}</button>
        ))}
      </div>

      <div className="grid gap-4" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(380px, 1fr))' }}>
        {shown.map(m => {
          const p = downloads[m.id];
          const active = (busy[m.id] || m.downloading) && p && p.status === 'downloading';
          return (
            <Card key={m.id} className="p-5 space-y-3 flex flex-col">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <div className="text-sm font-bold text-ink">{m.name}</div>
                  <div className="text-[11px] text-faint">{m.vendor}</div>
                </div>
                {m.state === 'installed' ? <Chip tone="good">Installed</Chip> : m.state === 'partial' ? <Chip tone="warn">Incomplete</Chip> : <Chip>~{defaultGB(m).toFixed(1)} GB</Chip>}
              </div>
              <div className="text-xs text-dim leading-relaxed">{m.tagline}</div>
              <div className="flex flex-wrap gap-1.5">
                {m.badges.map(b => <Chip key={b} tone={b === 'Recommended' ? 'accent' : 'neutral'}>{b}</Chip>)}
                <Chip tone={m.license.commercial ? 'good' : 'warn'}>{m.license.name}</Chip>
                {m.tasks.includes('edit') && <Chip tone="accent">Image editing</Chip>}
                <Chip tone={fitTone[m.fit.level]} title={m.fit.detail}>{m.fit.label}</Chip>
              </div>
              <LicenseInfo m={m} />
              {m.state === 'partial' && !active && <div className="text-[11px] text-[#FFB547]">Some parts are missing or unfinished ({m.missing.slice(0, 2).join(', ')}{m.missing.length > 2 ? '…' : ''}). Press Download to finish — finished files are kept.</div>}
              {active && p && <TransferPanel p={p} running />}
              {p && p.status === 'error' && !active && <div className="text-[11px] text-[#FF5C70]">{p.error}</div>}
              <div className="flex gap-2 mt-auto pt-1">
                {active ? (
                  <Button size="sm" variant="warn" onClick={() => void studio?.models.pause(m.id)}>Pause</Button>
                ) : m.state === 'installed' ? (
                  <>
                    <Button size="sm" variant="primary" onClick={() => setPage('create')}>Use</Button>
                    {!m.custom && <Button size="sm" onClick={() => setDialog(m)}>Change version</Button>}
                    <Button size="sm" variant="danger" onClick={() => void remove(m)}>Delete</Button>
                  </>
                ) : m.custom ? (
                  <Button size="sm" variant="danger" onClick={() => void remove(m)}>Remove</Button>
                ) : (
                  <>
                    <Button size="sm" variant="primary" onClick={() => setDialog(m)}>{m.state === 'partial' ? 'Finish download' : 'Download'}</Button>
                    {m.state === 'partial' && <Button size="sm" variant="danger" onClick={() => void remove(m)}>Delete</Button>}
                  </>
                )}
              </div>
            </Card>
          );
        })}
      </div>

      <div className="space-y-2 pt-2">
        <div>
          <h2 className="text-base font-bold text-ink">Upscalers</h2>
          <div className="text-xs text-dim">Make any image 2×–8× larger and sharper. They run on the same engine as your image models, so there is nothing else to install. Open an image in the Gallery and press Upscale.</div>
        </div>
        <UpscalerModels api={upscalers} />
      </div>

      <div className="space-y-2 pt-2" data-testid="editor-helpers">
        <div>
          <h2 className="text-base font-bold text-ink">Editor AI helpers</h2>
          <div className="text-xs text-dim">Small models used by the AI Editor for object selection and background removal. They run on this computer. They also download automatically the first time you use those tools, so this is optional.</div>
        </div>
        <div className="grid gap-3" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(320px, 1fr))' }}>
          {vision.models.map(m => <VisionCard key={m.id} m={m} v={vision} />)}
        </div>
      </div>

      <DownloadDialog model={dialog} onClose={() => setDialog(null)} onStart={(m, c) => void start(m, c)} />
      <CustomDialog open={customOpen} onClose={() => setCustomOpen(false)} onAdded={() => void refreshModels()} />
    </div>
  );
};
