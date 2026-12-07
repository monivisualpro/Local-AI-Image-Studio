import React, { useEffect, useState } from 'react';
import { studio } from '../services/studio';
import type { StudioApi } from '../types/studio';
import { useStudio } from '../state/StudioContext';
import { Button, Card, Chip, Field, TransferPanel, cx, inputCls } from '../components/ui';
import { formatBytes } from '../utils/format';

const Section: React.FC<{ title: string; hint?: string; children: React.ReactNode }> = ({ title, hint, children }) => (
  <Card className="p-5 space-y-4">
    <div>
      <div className="text-sm font-bold text-ink">{title}</div>
      {hint && <div className="text-[11px] text-dim pt-0.5">{hint}</div>}
    </div>
    {children}
  </Card>
);

const Seg: React.FC<{ value: string; options: [string, string][]; onChange: (v: string) => void }> = ({ value, options, onChange }) => (
  <div className="flex gap-1 p-1 rounded-[12px] bg-inset border border-line/70">
    {options.map(([id, label]) => <button key={id} onClick={() => onChange(id)} className={cx('flex-1 py-1.5 rounded-[8px] text-[11px] font-semibold', value === id ? 'bg-raised text-accent' : 'text-faint hover:text-ink')}>{label}</button>)}
  </div>
);

export const SettingsPage: React.FC = () => {
  const { engine, refreshEngine, engineProgress, hw, settings, patchSettings, toast } = useStudio();
  const [variant, setVariant] = useState('auto');
  const [token, setToken] = useState('');
  const [net, setNet] = useState<{ name: string; host: string; ok: boolean; ms: number; error?: string }[] | null>(null);
  const [testing, setTesting] = useState(false);
  const [devices, setDevices] = useState<{ backend: string; name: string }[]>([]);
  const [update, setUpdate] = useState<{ latest: string | null; updateAvailable: boolean } | null>(null);
  const [customPath, setCustomPath] = useState('');

  useEffect(() => { void refreshEngine(); }, [refreshEngine]);
  useEffect(() => { if (engine?.installed && studio) void studio.engine.devices().then(setDevices); }, [engine?.installed?.tag]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (settings) setCustomPath(settings.customServerPath); }, [settings?.customServerPath]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!studio) return <div className="p-6 text-sm text-dim">Settings are available in the desktop app.</div>;
  if (!settings || !engine) return <div className="p-6 text-sm text-dim">Loading…</div>;
  const api = studio as StudioApi;

  const installing = engineProgress?.state === 'running' && !engineProgress.type?.includes('finished');
  const paused = engineProgress?.state === 'paused';

  const install = async (channel?: string) => {
    const r = await api.engine.install({ variant, channel });
    await refreshEngine();
    if (r.ok) toast('Engine installed.', 'ok');
    else if (!r.paused && r.error) toast(r.error, 'error');
  };
  const pickFolder = async (key: 'modelsPath' | 'outputsPath') => {
    const p = await api.app.selectFolder();
    if (p) { await patchSettings({ [key]: p }); toast('Saved. New downloads and images use this folder.', 'ok'); }
  };
  const limitMB = Math.round(settings.downloadLimitBps / 1048576);

  return (
    <div className="h-full overflow-auto p-6">
      <div className="max-w-[900px] mx-auto space-y-5">
        <h1 className="text-xl font-bold text-ink">Environment</h1>

        {/* ----------------------------- engine ----------------------------- */}
        <Section title="Image engine" hint="stable-diffusion.cpp does the drawing. It is one small download: no Python, no PyTorch.">
          {engine.installed ? (
            <div className="space-y-2">
              <div className="flex flex-wrap items-center gap-2">
                <Chip tone="good">Installed</Chip>
                <Chip tone="accent">{engine.installed.variantLabel}</Chip>
                <Chip>{engine.installed.tag}{engine.installed.tag === engine.testedTag ? ' (tested)' : ''}</Chip>
                {engine.server.state === 'ready' && <Chip tone="good">Model loaded</Chip>}
              </div>
              {devices.length > 0 && <div className="text-[11px] text-dim">Devices the engine can use: {devices.map(d => `${d.name} [${d.backend}]`).join(' · ')}</div>}
              <div className="flex flex-wrap gap-2 pt-1">
                <Button size="sm" onClick={async () => setUpdate(await api.engine.checkUpdate())}>Check for a newer engine</Button>
                {update && update.updateAvailable && <Button size="sm" variant="warn" onClick={() => void install('latest')}>Update to {update.latest}</Button>}
                {update && !update.updateAvailable && <span className="text-[11px] text-[#32D583] self-center">You have the latest.</span>}
                {engine.server.state === 'ready' && <Button size="sm" onClick={async () => { await api.server.unload(); await refreshEngine(); }}>Unload model (free GPU memory)</Button>}
                <Button size="sm" variant="danger" onClick={async () => { if (window.confirm('Remove the engine? You can install it again.')) { await api.engine.remove(); await refreshEngine(); } }}>Remove</Button>
              </div>
              {update?.updateAvailable && <div className="text-[11px] text-faint">Newer engines add new models but may change behaviour. The tested version is {engine.testedTag}.</div>}
            </div>
          ) : (
            <div className="space-y-3">
              <div className="text-xs text-ink">Not installed yet. Recommended for this PC:</div>
              <div className="grid gap-2">
                <label className={cx('flex items-center gap-3 rounded-[12px] border px-3 py-2 cursor-pointer', variant === 'auto' ? 'border-accent/50 bg-accent/5' : 'border-line/70')}>
                  <input type="radio" className="accent-accent" checked={variant === 'auto'} onChange={() => setVariant('auto')} />
                  <div className="text-xs"><div className="font-semibold text-ink">Automatic (recommended)</div><div className="text-dim">Picks the fastest build for your hardware and falls back if it cannot start.</div></div>
                </label>
                {engine.recommended.map(v => (
                  <label key={v.id} className={cx('flex items-center gap-3 rounded-[12px] border px-3 py-2 cursor-pointer', variant === v.id ? 'border-accent/50 bg-accent/5' : 'border-line/70')}>
                    <input type="radio" className="accent-accent" checked={variant === v.id} onChange={() => setVariant(v.id)} />
                    <div className="text-xs"><div className="font-semibold text-ink">{v.label}</div><div className="text-dim">{v.detail}</div></div>
                  </label>
                ))}
                {engine.recommended.length === 0 && <div className="text-xs text-[#FFB547]">No prebuilt engine exists for this system. Build stable-diffusion.cpp yourself and set its path under "Use my own engine" below.</div>}
              </div>
            </div>
          )}

          {engineProgress && (installing || paused || engineProgress.state === 'error') && (
            <div className="space-y-2">
              <div className="text-xs text-dim">{engineProgress.step === 'extract' ? 'Unpacking…' : engineProgress.step === 'verify' ? 'Checking the engine starts…' : engineProgress.step === 'resolve' ? 'Looking up the engine…' : 'Downloading the engine…'}</div>
              <TransferPanel p={engineProgress} running={installing} />
              {engineProgress.note && <div className="text-[11px] text-[#FFB547]">{engineProgress.note}</div>}
              {engineProgress.state === 'error' && <div className="text-xs text-[#FF5C70]">{engineProgress.message}</div>}
            </div>
          )}

          {!engine.installed && (
            <div className="flex gap-2">
              {installing ? <Button variant="warn" onClick={() => void api.engine.pause()}>Pause</Button> : <Button variant="primary" onClick={() => void install()}>{paused ? 'Resume' : 'Install engine'}</Button>}
            </div>
          )}
        </Section>

        {/* ---------------------------- performance ---------------------------- */}
        <Section title="Performance & memory" hint="The engine places the model on your GPU, RAM or disk automatically. Change this only if you run out of memory.">
          <Field label="Memory mode">
            <Seg value={settings.memoryMode} onChange={v => void patchSettings({ memoryMode: v as 'auto' | 'low' | 'high' })} options={[['auto', 'Automatic'], ['low', 'Low memory (slower)'], ['high', 'Fast (needs lots of VRAM)']]} />
          </Field>
          <Field label="Unload the model when idle" hint="Frees GPU memory for games and other apps. The next image reloads it.">
            <Seg value={String(settings.idleMinutes)} onChange={v => void patchSettings({ idleMinutes: Number(v) })} options={[['0', 'Never'], ['5', '5 min'], ['15', '15 min'], ['60', '1 hour']]} />
          </Field>
        </Section>

        {/* ------------------------------ hardware ------------------------------ */}
        {hw && (
          <Section title="This computer">
            <div className="grid grid-cols-2 gap-x-6 gap-y-1.5 text-xs">
              <div className="text-faint">Processor</div><div className="text-ink">{hw.cpu} ({hw.cores} threads)</div>
              <div className="text-faint">Memory</div><div className="text-ink">{hw.ramGB} GB{hw.unified ? ' (shared with the GPU)' : ''}</div>
              <div className="text-faint">Graphics</div>
              <div className="text-ink">{hw.gpus.length ? hw.gpus.map(g => `${g.name}${g.vramMB ? ` (${Math.round(g.vramMB / 1024)} GB)` : ''}`).join(', ') : 'No GPU found — CPU only'}</div>
            </div>
          </Section>
        )}

        {/* ------------------------------- storage ------------------------------ */}
        <Section title="Storage">
          {(['modelsPath', 'outputsPath'] as const).map(k => (
            <Field key={k} label={k === 'modelsPath' ? 'Model files (large)' : 'Generated images'}>
              <div className="flex gap-2 items-center">
                <div className={cx(inputCls, 'flex-1 truncate text-dim')}>{settings[k] || (k === 'modelsPath' ? 'Default (app data folder)' : 'Default (Pictures / Local AI Image Studio)')}</div>
                <Button size="sm" onClick={() => void pickFolder(k)}>Change…</Button>
                <Button size="sm" onClick={() => void api.app.reveal(settings[k] || '')}>Open</Button>
              </div>
            </Field>
          ))}
          <div className="text-[11px] text-faint">Existing models and images are not moved. Put models on a drive with plenty of free space.</div>
        </Section>

        {/* ------------------------------ downloads ----------------------------- */}
        <Section title="Downloads" hint="Several connections per file, verified, and resumable. Hugging Face mirrors: set the HF_ENDPOINT environment variable before starting.">
          <Field label="Hugging Face access token" hint="Only needed for models that require accepting a licence. Stored on this computer; it is never shown again.">
            <div className="flex gap-2">
              <input type="password" value={token} onChange={e => setToken(e.target.value)} placeholder={settings.hasToken ? '•••••••• (saved)' : 'hf_…'} className={inputCls} />
              <Button size="sm" disabled={!token.trim()} onClick={async () => { await patchSettings({ hfToken: token }); setToken(''); toast('Token saved.', 'ok'); }}>Save</Button>
              {settings.hasToken && <Button size="sm" variant="danger" onClick={async () => { await patchSettings({ hfToken: '' }); toast('Token removed.', 'ok'); }}>Remove</Button>}
            </div>
            <button className="text-[11px] text-accent hover:underline" onClick={() => void api.app.openExternal('https://huggingface.co/settings/tokens')}>Create a token →</button>
          </Field>
          <Field label="Download speed limit">
            <Seg value={String(limitMB)} onChange={v => void patchSettings({ downloadLimitBps: Number(v) * 1048576 })} options={[['0', 'Unlimited'], ['5', '5 MB/s'], ['10', '10 MB/s'], ['25', '25 MB/s']]} />
          </Field>
          <div className="space-y-2">
            <Button size="sm" disabled={testing} onClick={async () => { setTesting(true); setNet(null); setNet(await api.network.check()); setTesting(false); }}>{testing ? 'Testing…' : 'Test connection'}</Button>
            {net && (
              <div className="rounded-[10px] bg-black/30 border border-line/70 p-2 space-y-1">
                {net.map(r => <div key={r.host} className="flex gap-2 text-[11px]"><span className={r.ok ? 'text-[#32D583]' : 'text-[#FF5C70]'}>{r.ok ? '✓' : '✗'}</span><span className="text-ink">{r.name}</span><span className="text-faint">{r.ok ? `${r.ms} ms` : r.error}</span></div>)}
              </div>
            )}
          </div>
        </Section>

        {/* ------------------------------ advanced ------------------------------ */}
        <Section title="Advanced">
          <Field label="Engine version" hint="The tested version is what this app was verified with. The latest version may support newer models but can change its options.">
            <Seg value={settings.engineChannel} onChange={v => void patchSettings({ engineChannel: v as 'tested' | 'latest' })} options={[['tested', `Tested (${engine.testedTag})`], ['latest', 'Latest']]} />
          </Field>
          <Field label="Use my own engine" hint="Path to your own sd-server executable (leave empty to use the installed engine).">
            <div className="flex gap-2">
              <input value={customPath} onChange={e => setCustomPath(e.target.value)} placeholder="C:\tools\sd-server.exe" className={inputCls} />
              <Button size="sm" onClick={async () => { await patchSettings({ customServerPath: customPath }); await refreshEngine(); toast('Saved.', 'ok'); }}>Save</Button>
            </div>
          </Field>
        </Section>

        <Section title="Using this app responsibly">
          <div className="text-[11px] text-dim leading-relaxed space-y-2">
            <p>Everything runs on your computer. Prompts and images are never uploaded; only model and engine files are downloaded.</p>
            <p>Models have licences: some allow commercial use (Apache-2.0, OpenRAIL++), others are non-commercial or research-only. The Models page shows each one.</p>
            <p>You are responsible for what you create. Do not generate sexual content involving minors, or realistic images of real people without their consent, and follow the laws where you live. Community models may have no content filter.</p>
          </div>
          {!settings.acknowledgedNotice && <Button size="sm" variant="primary" onClick={() => void patchSettings({ acknowledgedNotice: true })}>I understand</Button>}
          <div className="text-[11px] text-faint">Disk used by models: <button className="underline hover:text-accent" onClick={async () => { const d = await api.models.disk(); toast(`${formatBytes(d.bytes)} in ${d.path}`, 'info'); }}>check</button></div>
        </Section>
      </div>
    </div>
  );
};
