import React from 'react';
import { cx } from './ui';
import { REF_MEMORY_NOTE, REF_PRESETS, missingRefMentions } from '../editor/refEdit';

/** Quick prompts and warnings for editing with several pictures (shared by Create and the AI Editor). */
export const RefHelper: React.FC<{ count: number; max: number; prompt: string; onPrompt: (p: string) => void; modelName?: string }> = ({ count, max, prompt, onPrompt, modelName }) => {
  const missing = missingRefMentions(prompt, count);
  return (
    <div className="space-y-2" data-testid="ref-helper">
      <div className="text-[11px] text-faint">{modelName ?? 'This model'} takes up to {max} picture{max === 1 ? '' : 's'} at once. Refer to them as "image 1", "image 2"… in your instruction.</div>
      {max > 1 && (
        <div className="flex gap-1.5 flex-wrap" aria-label="Quick prompts">
          {REF_PRESETS.map(p => (
            <button key={p.id} type="button" data-testid={`cref-preset-${p.id}`} disabled={count < p.minRefs} title={count < p.minRefs ? `Needs ${p.minRefs} pictures` : ''} onClick={() => onPrompt(p.prompt)}
              className={cx('h-7 px-2 rounded-[8px] bg-inset border border-line text-[11px] text-ink hover:border-accent/50 disabled:opacity-40')}>{p.label}</button>
          ))}
        </div>
      )}
      {count > max && <div className="text-[11px] text-warn">{count} pictures added but this model takes {max}. Remove {count - max}.</div>}
      {missing.length > 0 && <div className="text-[11px] text-warn">Your text mentions image {missing.join(', ')}, but only {count} picture{count === 1 ? ' is' : 's are'} added.</div>}
      {count > 4 && <div className="text-[11px] text-warn">{REF_MEMORY_NOTE}</div>}
    </div>
  );
};
