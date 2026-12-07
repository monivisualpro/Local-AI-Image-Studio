import React, { useState } from 'react';
import { Button, cx, inputCls } from './ui';
import { allFonts } from '../design/fonts';
import type { LogoSpec, TextLayer } from '../design/types';
import { LOGO_CORNERS, defaultLogo, preloadLogo } from '../design/logo';
import { addColor, applyColor, applyFonts, removeColor, saveKit, type BrandKit } from '../services/brandKit';

interface Props { kit: BrandKit; setKit: (k: BrandKit) => void; layers: TextLayer[]; selected: TextLayer | null; onLayers: (l: TextLayer[]) => void; onToast: (m: string) => void; docLogo?: LogoSpec; onDocLogo: (l: LogoSpec | undefined) => void }
/** Saved colours + fonts for this computer. Colours apply to the selected text layer; fonts to all layers by role. */
export const BrandKitPanel: React.FC<Props> = ({ kit, setKit, layers, selected, onLayers, onToast, docLogo, onDocLogo }) => {
  const [pick, setPick] = useState('#247bff'); const [err, setErr] = useState('');
  const fonts = allFonts(); const groups = [...new Set(fonts.map(f => f.group))];
  const commit = (k: BrandKit) => { setKit(k); saveKit(k); };
  const add = () => { try { commit(addColor(kit, pick)); setErr(''); } catch (e) { setErr((e as Error).message); } };
  const fontSelect = (label: string, value: string, key: 'headingFont' | 'bodyFont') => (
    <label className="block text-[11px] text-dim">{label}
      <select aria-label={label} value={value} onChange={e => commit({ ...kit, [key]: e.target.value })} className={cx(inputCls, 'mt-0.5')}>
        <option value="keep">Leave as is</option><option value="auto">Auto — matches the language</option>
        {groups.map(g => <optgroup key={g} label={g}>{fonts.filter(f => f.group === g).map(f => <option key={f.id} value={f.id}>{f.label}</option>)}</optgroup>)}
      </select>
    </label>);
  const pickLogo = async (f: File | undefined) => {
    if (!f) return;
    try {
      if (!/^image\/(png|jpeg|webp|gif)$/.test(f.type)) throw new Error('Use a PNG, JPG, WebP or GIF picture (SVG logos: export a PNG first).');
      const url = await new Promise<string>((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result)); r.onerror = () => rej(new Error('Could not read that file.')); r.readAsDataURL(f); });
      const img = await preloadLogo(url), k = Math.min(1, 512 / Math.max(img.naturalWidth, img.naturalHeight));
      const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(img.naturalWidth * k)); c.height = Math.max(1, Math.round(img.naturalHeight * k));
      c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height);
      const small = c.toDataURL('image/png'); await preloadLogo(small);
      commit({ ...kit, logo: { ...(kit.logo ?? defaultLogo(small)), src: small } }); setErr('');
      onToast('Logo saved to the brand kit (shrunk to 512 px).');
    } catch (e) { setErr((e as Error).message); }
  };
  const setLogo = (patch: Partial<LogoSpec>) => { if (!kit.logo) return; const l = { ...kit.logo, ...patch }; commit({ ...kit, logo: l }); if (docLogo) onDocLogo({ ...docLogo, ...patch }); };
  const run = () => { const r = applyFonts(layers, kit, id => fonts.some(f => f.id === id)); onLayers(r.layers); onToast(r.changed ? `Brand fonts applied to ${r.changed} text layer${r.changed === 1 ? '' : 's'}` : 'No text layer needed a font change'); };
  return (
    <details className="rounded-[14px] bg-inset border border-line/70 p-3" data-testid="brand-kit">
      <summary className="cursor-pointer text-sm font-semibold">Brand kit</summary>
      <div className="mt-2 space-y-2.5">
        <div className="text-[11px] text-faint">Saved on this computer only. Click a colour to use it as the fill of the selected text layer.</div>
        <div className="flex flex-wrap gap-1.5" data-testid="brand-colors">
          {kit.colors.length === 0 && <span className="text-[11px] text-faint">No colours saved yet.</span>}
          {kit.colors.map(c => (
            <span key={c} className="inline-flex items-center rounded-md border border-line overflow-hidden">
              <button disabled={!selected} data-testid="brand-swatch" onClick={() => selected && onLayers(layers.map(l => l.id === selected.id ? applyColor(l, c) : l))} title={selected ? `Use ${c} for the selected text` : 'Select a text layer first'} aria-label={`Use ${c}`} className="w-7 h-7 disabled:opacity-40" style={{ background: c }} />
              <button onClick={() => commit(removeColor(kit, c))} aria-label={`Remove ${c}`} title="Remove from kit" className="px-1.5 text-xs text-faint hover:text-text">×</button>
            </span>))}
        </div>
        <div className="flex items-center gap-1.5">
          <input type="color" aria-label="Brand colour to add" value={pick} onChange={e => setPick(e.target.value)} className="w-8 h-7 rounded-[6px] bg-transparent border border-line p-0 cursor-pointer" />
          <input aria-label="Brand colour hex" value={pick} onChange={e => setPick(e.target.value)} className={cx(inputCls, 'w-24')} />
          <Button size="sm" onClick={add} data-testid="brand-add">Add colour</Button>
        </div>
        {err && <div className="text-[11px] text-[#FF8A8A]" data-testid="brand-error">{err}</div>}
        {fontSelect('Heading font (title layers)', kit.headingFont, 'headingFont')}
        {fontSelect('Body font (all other layers)', kit.bodyFont, 'bodyFont')}
        <Button size="sm" onClick={run} disabled={layers.length === 0} data-testid="brand-apply-fonts">Apply fonts to all text</Button>
        <div className="border-t border-line/60 pt-2.5 space-y-2" data-testid="brand-logo">
          <div className="text-[11px] font-semibold text-dim">Logo</div>
          {kit.logo ? (
            <div className="flex items-center gap-2"><img src={kit.logo.src} alt="Brand logo" className="h-9 max-w-[90px] object-contain rounded bg-black/30 p-0.5" />
              <Button size="sm" onClick={() => { const { logo: _l, ...rest } = kit; void _l; commit(rest); }}>Remove from kit</Button></div>
          ) : <div className="text-[11px] text-faint">No logo yet. Choose a PNG with a transparent background for the best result.</div>}
          <label className="inline-block"><span className="sr-only">Choose a logo picture</span><input type="file" accept="image/png,image/jpeg,image/webp,image/gif" data-testid="brand-logo-file" onChange={e => { void pickLogo(e.target.files?.[0]); e.target.value = ''; }} className="text-[11px] text-dim file:mr-2 file:rounded-[8px] file:border file:border-line file:bg-raised file:px-2 file:py-1 file:text-xs file:text-ink" /></label>
          {kit.logo && (<>
            <div className="grid grid-cols-2 gap-1.5">
              <label className="text-[11px] text-dim">Position<select aria-label="Logo position" value={kit.logo.corner} onChange={e => setLogo({ corner: e.target.value as LogoSpec['corner'] })} className={cx(inputCls, 'mt-0.5')}>{LOGO_CORNERS.map(c => <option key={c.id} value={c.id}>{c.label}</option>)}</select></label>
              <label className="text-[11px] text-dim">Size {kit.logo.sizePct}%<input type="range" aria-label="Logo size" min={4} max={40} value={kit.logo.sizePct} onChange={e => setLogo({ sizePct: Number(e.target.value) })} className="w-full" /></label>
            </div>
            <div className="flex gap-1.5">
              <Button size="sm" data-testid="logo-add" onClick={() => { onDocLogo({ ...kit.logo! }); onToast('Logo added to this design.'); }}>{docLogo ? 'Update logo on this design' : 'Add logo to this design'}</Button>
              {docLogo && <Button size="sm" data-testid="logo-remove" onClick={() => onDocLogo(undefined)}>Remove from design</Button>}
            </div>
          </>)}
        </div>
      </div>
    </details>
  );
};
