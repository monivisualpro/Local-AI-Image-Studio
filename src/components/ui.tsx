import React, { useEffect, useState } from 'react';
import { formatBytes, formatSpeed, formatMbps, formatDuration } from '../utils/format';
import type { TransferProgress } from '../types/studio';

export const cx = (...a: (string | false | null | undefined)[]) => a.filter(Boolean).join(' ');

export const Card: React.FC<{ className?: string; children: React.ReactNode }> = ({ className, children }) => (
  <div className={cx('rounded-[16px] bg-[var(--bg-raised)] border border-(color:--border-subtle)', className)}>{children}</div>
);

export const Button: React.FC<React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: 'primary' | 'ghost' | 'danger' | 'warn' | 'accent'; size?: 'sm' | 'md' | 'lg' }> = ({ variant = 'ghost', size = 'md', className, ...p }) => (
  <button
    {...p}
    className={cx(
      'rounded-[12px] font-semibold transition-colors disabled:opacity-40 disabled:cursor-not-allowed inline-flex items-center justify-center gap-2',
      size === 'sm' ? 'px-3 py-1.5 text-xs' : size === 'lg' ? 'px-6 py-3.5 text-sm' : 'px-4 py-2 text-xs',
      variant === 'primary' && 'bg-[var(--cyan-accent)] text-(color:--bg-main) hover:bg-[var(--primary-blue)]',
      variant === 'accent' && 'bg-[var(--primary-blue)] text-white hover:bg-[var(--cyan-accent)]',
      variant === 'ghost' && 'bg-[var(--bg-raised)] border border-(color:--border-subtle) text-(color:--text-primary) hover:bg-[var(--bg-panel)]',
      variant === 'danger' && 'bg-[var(--bg-raised)] border border-(color:--error)/30 text-(color:--error) hover:bg-[var(--error)]/10',
      variant === 'warn' && 'bg-[var(--warning)] text-(color:--bg-main) hover:brightness-110',
      className,
    )}
  />
);

export const Chip: React.FC<{ tone?: 'neutral' | 'good' | 'warn' | 'bad' | 'accent'; children: React.ReactNode; title?: string }> = ({ tone = 'neutral', children, title }) => (
  <span
    title={title}
    className={cx(
      'inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold border',
      tone === 'neutral' && 'bg-[var(--bg-raised)] border-(color:--border-subtle) text-(color:--text-secondary)',
      tone === 'good' && 'bg-[var(--success)]/10 border-(color:--success)/30 text-(color:--success)',
      tone === 'warn' && 'bg-[var(--warning)]/10 border-(color:--warning)/30 text-(color:--warning)',
      tone === 'bad' && 'bg-[var(--error)]/10 border-(color:--error)/30 text-(color:--error)',
      tone === 'accent' && 'bg-[var(--cyan-accent)]/10 border-(color:--cyan-accent)/30 text-(color:--cyan-accent)',
    )}
  >{children}</span>
);

const FieldLabelContext = React.createContext<string | undefined>(undefined);

export const Field: React.FC<{ label: string; hint?: string; right?: React.ReactNode; children: React.ReactNode }> = ({ label, hint, right, children }) => {
  // Tie the visible label to the control inside it, so screen readers announce "Sampler, combo box" and clicking the label focuses it.
  const uid = React.useId();
  const kids = React.Children.toArray(children);
  const first = kids[0];
  const isControl = React.isValidElement(first) && typeof first.type === 'string' && ['select', 'input', 'textarea'].includes(first.type);
  const fp = isControl ? (first as React.ReactElement<Record<string, unknown>>).props : null;
  const controlId = fp ? String(fp.id ?? uid) : undefined;
  const named = !!fp && (fp['aria-label'] || fp['aria-labelledby']);
  const shown = isControl ? [React.cloneElement(first as React.ReactElement<Record<string, unknown>>, { id: controlId, ...(hint ? { 'aria-describedby': `${uid}-hint` } : {}) }), ...kids.slice(1)] : kids;
  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between gap-2">
        {named || !isControl
          ? <span className="text-[11px] font-semibold uppercase tracking-wide text-(color:--text-secondary)">{label}</span>
          : <label htmlFor={controlId} className="text-[11px] font-semibold uppercase tracking-wide text-(color:--text-secondary)">{label}</label>}
        {right}
      </div>
      <FieldLabelContext.Provider value={label}>{shown}</FieldLabelContext.Provider>
      {hint && <div id={`${uid}-hint`} className="text-[11px] text-(color:--text-muted)">{hint}</div>}
    </div>
  );
};

export const inputCls = 'w-full rounded-[12px] bg-[var(--bg-main)] border border-(color:--border-subtle) px-3 py-2 text-sm text-(color:--text-primary) placeholder-(color:--text-muted) focus:outline-none focus:border-(color:--cyan-accent)/60';

export const Slider: React.FC<{ label?: string; value: number; min: number; max: number; step: number; onChange: (v: number) => void; format?: (v: number) => string }> = ({ label, value, min, max, step, onChange, format }) => {
  const fieldLabel = React.useContext(FieldLabelContext);
  return (
  <div className="flex items-center gap-3">
    <input type="range" aria-label={label ?? fieldLabel} min={min} max={max} step={step} value={value} onChange={e => onChange(Number(e.target.value))} className="flex-1 accent-[var(--cyan-accent)]" />
    <span className="w-14 text-right text-xs font-mono text-(color:--text-primary)">{format ? format(value) : value}</span>
  </div>
  );
};

export const Modal: React.FC<{ open: boolean; onClose: () => void; title: string; wide?: boolean; children: React.ReactNode }> = ({ open, onClose, title, wide, children }) => {
  const box = React.useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const before = document.activeElement as HTMLElement | null;
    const FOCUSABLE = 'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';
    // Move focus into the dialog (first control, else the dialog itself) and give it back to where it was on close.
    const t = window.setTimeout(() => { const el = box.current?.querySelector<HTMLElement>(FOCUSABLE); (el ?? box.current)?.focus(); }, 0);
    const h = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { onClose(); return; }
      if (e.key !== 'Tab' || !box.current) return;
      const els = [...box.current.querySelectorAll<HTMLElement>(FOCUSABLE)].filter(x => x.offsetParent !== null);
      if (!els.length) { e.preventDefault(); return; }
      const first = els[0], last = els[els.length - 1], cur = document.activeElement;
      if (e.shiftKey && (cur === first || !box.current.contains(cur))) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && (cur === last || !box.current.contains(cur))) { e.preventDefault(); first.focus(); }
    };
    window.addEventListener('keydown', h);
    return () => { window.clearTimeout(t); window.removeEventListener('keydown', h); before?.focus?.(); };
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-6 bg-black/70" onMouseDown={e => { if (e.target === e.currentTarget) onClose(); }}>
      <div className={cx('max-h-[90vh] overflow-auto rounded-[24px] bg-[var(--bg-panel)] border border-(color:--border-subtle) p-6 space-y-4', wide ? 'w-[760px]' : 'w-[560px]')} ref={box} tabIndex={-1} role="dialog" aria-modal="true" aria-label={title}>
        <div className="flex items-center justify-between">
          <h2 className="text-base font-bold text-(color:--heading)">{title}</h2>
          <button onClick={onClose} className="text-(color:--text-secondary) hover:text-(color:--text-primary) text-lg leading-none" aria-label="Close">×</button>
        </div>
        {children}
      </div>
    </div>
  );
};

/** Speed graph like download managers show. */
export const SpeedGraph: React.FC<{ samples: number[] }> = ({ samples }) => {
  const max = Math.max(1, ...samples);
  const w = 240, h = 44;
  const pts = samples.map((v, i) => `${(i / 79) * w},${h - (v / max) * (h - 4) - 2}`).join(' ');
  return (
    <svg viewBox={`0 0 ${w} ${h}`} className="w-full h-11 rounded-[8px] bg-black/40 border border-(color:--border-subtle)" preserveAspectRatio="none">
      {samples.length > 1 && (<>
        <polyline points={`0,${h} ${pts} ${((samples.length - 1) / 79) * w},${h}`} fill="rgba(54,200,255,0.15)" stroke="none" />
        <polyline points={pts} fill="none" stroke="var(--cyan-accent)" strokeWidth="1.5" />
      </>)}
    </svg>
  );
};

export const Stat: React.FC<{ label: string; value: string; accent?: boolean }> = ({ label, value, accent }) => (
  <div className="rounded-[10px] bg-black/30 border border-(color:--border-subtle) px-2.5 py-1.5">
    <div className="text-[10px] uppercase tracking-wide text-(color:--text-muted)">{label}</div>
    <div className={cx('text-xs font-semibold', accent ? 'text-(color:--cyan-accent)' : 'text-(color:--text-primary)')}>{value}</div>
  </div>
);

export const ProgressBar: React.FC<{ percent: number; tone?: 'accent' | 'warn' | 'bad'; busy?: boolean }> = ({ percent, tone = 'accent', busy }) => (
  <div className="relative h-2.5 rounded-full bg-white/10 overflow-hidden">
    <div className={cx('h-full transition-all', tone === 'accent' && 'bg-[var(--cyan-accent)]', tone === 'warn' && 'bg-[var(--warning)]', tone === 'bad' && 'bg-[var(--error)]')} style={{ width: `${Math.max(0, Math.min(100, percent))}%` }} />
    {busy && <div className="absolute inset-0 animate-pulse bg-white/10" />}
  </div>
);

/** Full IDM-style transfer panel (speed graph, stats, per-file bars). */
export const TransferPanel: React.FC<{ p: TransferProgress; running: boolean }> = ({ p, running }) => {
  const [hist, setHist] = useState<number[]>([]);
  useEffect(() => { if (running) setHist(h => [...h.slice(-79), p.speedBps || 0]); }, [p, running]);
  const active = p.files.filter(f => f.status !== 'done');
  return (
    <div className="space-y-2.5 text-xs">
      <ProgressBar percent={p.percent} tone={p.status === 'error' || p.state === 'error' ? 'bad' : p.status === 'paused' || p.state === 'paused' ? 'warn' : 'accent'} busy={running && p.totalBytes === 0} />
      <div className="flex flex-wrap justify-between gap-2 text-(color:--text-secondary)">
        <span className="font-semibold text-(color:--text-primary)">{p.percent.toFixed(1)}%</span>
        {p.totalBytes > 0 && <span>{formatBytes(p.downloadedBytes)} / {formatBytes(p.totalBytes)}</span>}
        {p.message && <span className="truncate text-(color:--cyan-accent)">{p.message}</span>}
      </div>
      {running && p.totalBytes > 0 && (<>
        <SpeedGraph samples={hist} />
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
          <Stat accent label="Speed" value={`${formatSpeed(p.speedBps)}`} />
          <Stat label="Mbit/s" value={formatMbps(p.speedBps)} />
          <Stat label="Time left" value={formatDuration(p.etaSeconds)} />
          <Stat label="Connections" value={String(p.connections || 0)} />
        </div>
        {p.resumedBytes > 0 && <div className="text-(color:--success)">Resumed: {formatBytes(p.resumedBytes)} were already on disk and were not downloaded again.</div>}
        {p.speedBps === 0 && <div className="text-(color:--warning)">No data is arriving right now. The app retries automatically; check your internet, VPN or proxy if this continues.</div>}
      </>)}
      {active.length > 0 && (
        <div className="space-y-1.5 max-h-40 overflow-auto pr-1">
          {active.slice(0, 6).map(f => {
            const pct = f.total ? Math.min(100, (f.done / f.total) * 100) : 0;
            return (
              <div key={f.name}>
                <div className="flex justify-between gap-2 text-[11px] text-(color:--text-secondary)">
                  <span className="truncate">{f.name}</span>
                  <span className="shrink-0">{f.status === 'verifying' ? 'verifying...' : `${pct.toFixed(0)}% - ${formatBytes(f.total)}${f.speed ? ` - ${formatSpeed(f.speed)}` : ''}`}</span>
                </div>
                <div className="h-1 rounded-full bg-white/10 overflow-hidden"><div className="h-full bg-[var(--cyan-accent)]" style={{ width: `${pct}%` }} /></div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
