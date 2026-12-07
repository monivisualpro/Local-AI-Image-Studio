/** Two plain-text prompt helpers. Neither uses a language model: the enhancer appends fixed, hand-written phrases for a chosen look,
 *  and the layout builder turns "what goes where" boxes into sentences. Image models read position words only loosely. Pure. */
export interface EnhancePreset { id: string; label: string; phrases: string[] }
export const ENHANCE_PRESETS: EnhancePreset[] = [
  { id: 'photo', label: 'Photo', phrases: ['photorealistic', 'natural lighting', 'sharp focus', 'fine detail', 'realistic skin and material texture'] },
  { id: 'cinematic', label: 'Cinematic', phrases: ['cinematic lighting', 'dramatic composition', 'shallow depth of field', 'film colour grading', 'high detail'] },
  { id: 'illustration', label: 'Illustration', phrases: ['digital illustration', 'clean linework', 'rich colours', 'detailed', 'professional artwork'] },
  { id: 'product', label: 'Product shot', phrases: ['studio product photography', 'soft box lighting', 'clean background', 'crisp reflections', 'high detail'] },
  { id: 'poster', label: 'Poster / thumbnail', phrases: ['bold composition', 'strong focal point', 'high contrast', 'vibrant colours', 'clear empty space for text'] },
];
const norm = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N} ]+/gu, ' ').replace(/\s+/g, ' ').trim();
/** Appends the preset's phrases that the prompt does not already contain. Safe to press twice. Empty prompt stays empty. */
export function enhancePrompt(prompt: string, presetId: string): string {
  const p = ENHANCE_PRESETS.find(x => x.id === presetId), base = prompt.trim();
  if (!p || !base) return base;
  const have = norm(base), add = p.phrases.filter(ph => !have.includes(norm(ph)));
  return add.length ? `${base.replace(/[,.\s]+$/, '')}, ${add.join(', ')}` : base;
}
export type Zone = 'left' | 'center' | 'right' | 'top' | 'bottom';
export const ZONES: { id: Zone; label: string; words: string }[] = [
  { id: 'left', label: 'Left', words: 'on the left side' }, { id: 'center', label: 'Centre', words: 'in the centre' }, { id: 'right', label: 'Right', words: 'on the right side' },
  { id: 'top', label: 'Top', words: 'across the top' }, { id: 'bottom', label: 'Bottom', words: 'along the bottom' },
];
/** "Scene text. Layout: on the left side, X; in the centre, Y." Empty zones are skipped; with no zones the scene is returned unchanged. */
export function layoutPrompt(scene: string, zones: Partial<Record<Zone, string>>): string {
  const base = scene.trim().replace(/[.\s]+$/, '');
  const parts = ZONES.map(z => ({ z, t: (zones[z.id] || '').trim().replace(/[.;\s]+$/, '') })).filter(x => x.t).map(x => `${x.z.words}, ${x.t}`);
  if (!parts.length) return scene.trim();
  return `${base ? base + '. ' : ''}Layout: ${parts.join('; ')}.`;
}
