/**
 * AI-chat intent routing: turns a natural-language instruction into a structured
 * editing operation the engine can actually execute. Pure and unit-testable.
 * A separate "reasoning model" is NOT required: these rules cover the common
 * conversational editing vocabulary; an optional LLM can be plugged in later by
 * returning the same ChatIntent shape.
 */

export type ChatOp =
  | 'fill'          // Generative Fill inside a selection / painted mask (empty prompt = removal)
  | 'remove'        // remove objects inside the region (empty-prompt inpaint)
  | 'edit'          // Prompt-to-Edit on the whole image or active layer
  | 'expand'        // Generative Expand beyond the canvas
  | 'generate'      // plain text-to-image layer
  | 'bgRemove'      // background removal via the vision model
  | 'selectSubject' // subject selection via the vision model
  | 'undoAI'        // undo the last AI edit
  | 'help';

export type RegionHint = 'auto' | 'selection' | 'painted' | 'whole';

export interface ChatIntent {
  op: ChatOp;
  prompt: string;
  region: RegionHint;
  variations: number;         // requested result count 1..4
  strength?: number;          // 0..1 when the user asks for a strong/subtle change
  note?: string;              // explanation shown in the chat ("using your selection…")
}

export interface RouteCtx {
  hasSelection: boolean;
  hasPaintedMask: boolean;
  hasActiveLayer: boolean;
  hasInstalledEditModel: boolean;
}

const REMOVE_WORDS = /\b(remove|delete|erase|get rid of|clean up|take out)\b/i;
const FILL_WORDS = /\b(fill|generative fill|add|insert|place|put|paint inside)\b/i;
const EXPAND_WORDS = /\b(expand|extend|outpaint|widen|grow the canvas)\b/i;
const GENERATE_WORDS = /\b(generate (an? )?(image|picture|photo|background)|create (an? )?(image|picture)|make a (new )?(image|picture))\b/i;
const BGREMOVE_WORDS = /\b(remove (the )?background|cut ?out|background removal|make (it|the (image|photo)) transparent)\b/i;
const SUBJECT_WORDS = /\b(select (the )?(subject|person|object)|select the main)\b/i;
const UNDO_WORDS = /\b(undo (the )?(last|previous) (ai|edit|change)|revert (the )?(last|ai) edit)\b/i;
const HELP_WORDS = /^(\?|help|what can you do|commands)\b/i;

const countFrom = (text: string): number => {
  const m = text.match(/\b(\d{1,2})\s*(variations?|versions?|options?|results?|images?)\b/i)
    || text.match(/\b(two|three|four)\s*(variations?|versions?|options?|results?|images?)\b/i);
  if (!m) return 2;
  const word: Record<string, number> = { two: 2, three: 3, four: 4 };
  const n = word[m[1].toLowerCase()] ?? parseInt(m[1], 10);
  return Math.max(1, Math.min(4, n || 2));
};

const strengthFrom = (text: string): number | undefined => {
  if (/\b(slight(ly)?|subtle|gently|a little|barely)\b/i.test(text)) return 0.35;
  if (/\b(strong(ly)?|dramatic(ally)?|completely|totally|major)\b/i.test(text)) return 0.9;
  return undefined;
};

/** Strip the "control words" so only the real instruction is sent to the model. */
export function cleanPrompt(text: string): string {
  let t = text.trim().replace(/\s+/g, ' ');
  t = t.replace(/(\d+|two|three|four)\s*(variations?|versions?|options?|results?|images?)\s*(,|and)?\s*/i, '');
  t = t.replace(/\b(please|could you|can you|i want you to|kindly)\b\s*/ig, '');
  return t.trim();
}

/**
 * Route one user message to an executable intent. Order matters: explicit words
 * (remove background, expand…) win over the generic fill/edit fallbacks.
 */
export function routePrompt(text: string, ctx: RouteCtx): ChatIntent {
  const raw = text.trim();
  const variations = countFrom(raw);
  const strength = strengthFrom(raw);
  const region: RegionHint = ctx.hasSelection ? 'selection' : ctx.hasPaintedMask ? 'painted' : 'whole';

  if (HELP_WORDS.test(raw)) return { op: 'help', prompt: '', region: 'whole', variations: 1 };
  if (UNDO_WORDS.test(raw)) return { op: 'undoAI', prompt: '', region: 'whole', variations: 1 };
  if (EXPAND_WORDS.test(raw)) return { op: 'expand', prompt: cleanPrompt(raw), region: 'whole', variations: 1, note: 'Extends the canvas and paints the new area.' };
  if (BGREMOVE_WORDS.test(raw)) return { op: 'bgRemove', prompt: '', region: 'whole', variations: 1 };
  if (SUBJECT_WORDS.test(raw)) return { op: 'selectSubject', prompt: '', region: 'whole', variations: 1 };
  if (GENERATE_WORDS.test(raw)) return { op: 'generate', prompt: cleanPrompt(raw), region: 'whole', variations };

  const isRemove = REMOVE_WORDS.test(raw);
  const prompt = cleanPrompt(raw);

  if (ctx.hasSelection || ctx.hasPaintedMask) {
    if (isRemove && !prompt.replace(REMOVE_WORDS, '').trim()) {
      return { op: 'remove', prompt: '', region, variations, strength, note: 'Removing inside your selection using the surrounding scene.' };
    }
    // a region exists: edits target the region by default (Generative Fill)
    return {
      op: isRemove ? 'remove' : 'fill',
      prompt: isRemove ? '' : prompt,
      region, variations, strength,
      note: ctx.hasSelection ? 'Using your current selection as the area to change.' : 'Using the area you painted with the AI brush.',
    };
  }
  // no region: whole-image work
  if (!ctx.hasActiveLayer) return { op: 'generate', prompt, region: 'whole', variations, note: 'No layer is selected, so a picture will be generated.' };
  return { op: 'edit', prompt, region: 'whole', variations, strength, note: 'Editing the whole image with an instruction-based model.' };
}

/** One-line status message shown in the chat before a run starts. */
export function describeIntent(i: ChatIntent): string {
  switch (i.op) {
    case 'fill': return i.prompt ? `Generative Fill: "${i.prompt}"` : 'Generative Fill';
    case 'remove': return 'Removing objects in the region…';
    case 'edit': return `Editing the image: "${i.prompt}"`;
    case 'expand': return 'Expanding the canvas…';
    case 'generate': return `Generating an image: "${i.prompt}"`;
    case 'bgRemove': return 'Removing the background…';
    case 'selectSubject': return 'Finding the subject…';
    case 'undoAI': return 'Undoing the last AI edit…';
    case 'help': return 'Help';
  }
}
