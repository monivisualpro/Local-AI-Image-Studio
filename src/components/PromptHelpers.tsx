import { useState } from 'react';
import { ENHANCE_PRESETS, ZONES, enhancePrompt, layoutPrompt, type Zone } from '../services/promptTools';

/** Prompt helpers under the prompt box: add look phrases, or turn "what goes where" boxes into layout sentences. No AI model involved. */
export function PromptHelpers({ prompt, setPrompt }: { prompt: string; setPrompt: (p: string) => void }) {
  const [zones, setZones] = useState<Partial<Record<Zone, string>>>({});
  const filled = ZONES.some(z => (zones[z.id] || '').trim());
  return (
    <details className="rounded-[10px] bg-inset border border-line/70 p-2.5" data-testid="prompt-helpers">
      <summary className="cursor-pointer text-[11px] font-semibold">Prompt helpers <span className="font-normal text-faint">(add a look · place things)</span></summary>
      <div className="mt-2 space-y-3">
        <div className="space-y-1.5">
          <div className="text-[11px] text-faint">Add a look. These are fixed, hand-written phrases appended to your prompt, not an AI rewrite. Pressing one twice does nothing.</div>
          <div className="flex flex-wrap gap-1">
            {ENHANCE_PRESETS.map(p => <button key={p.id} data-testid={`enh-${p.id}`} disabled={!prompt.trim()} title={p.phrases.join(', ')} onClick={() => setPrompt(enhancePrompt(prompt, p.id))} className="px-2 py-1 rounded-[8px] text-[11px] border border-line bg-raised text-dim hover:text-ink disabled:opacity-40">{p.label}</button>)}
          </div>
        </div>
        <div className="space-y-1.5">
          <div className="text-[11px] text-faint">Place things. Write what belongs in each part; the button adds a "Layout:" sentence to your prompt. Models follow position words only loosely: it is wording, not a guaranteed region mask.</div>
          <div className="grid grid-cols-2 gap-1.5">
            {ZONES.map(z => (
              <label key={z.id} className="text-[10px] text-faint space-y-0.5">{z.label}
                <input data-testid={`zone-${z.id}`} value={zones[z.id] || ''} onChange={e => setZones(s => ({ ...s, [z.id]: e.target.value }))} placeholder="nothing" className="w-full rounded-[8px] bg-base border border-line px-2 py-1 text-[11px] text-ink" />
              </label>
            ))}
          </div>
          <div className="flex gap-1.5">
            <button data-testid="layout-add" disabled={!filled} onClick={() => setPrompt(layoutPrompt(prompt, zones))} className="px-2 py-1 rounded-[8px] text-[11px] border border-line bg-raised text-accent disabled:opacity-40">Add layout to prompt</button>
            <button disabled={!filled} onClick={() => setZones({})} className="px-2 py-1 rounded-[8px] text-[11px] border border-line text-faint disabled:opacity-40">Clear boxes</button>
          </div>
        </div>
      </div>
    </details>
  );
}
