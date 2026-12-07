/** Which words of a design are drawn by the image model and which by the app.
 *  Image models cannot be relied on to draw Hindi (Devanagari), Urdu or Arabic letters; none of the models bundled with the app has been verified for them.
 *  So whenever a text layer holds anything other than Latin letters, numbers and punctuation, the app draws it itself with its own type engine
 *  (shaped, right-to-left where needed, perfectly spelled), whichever model made the picture. Latin layers may be drawn by the model in "Let the AI draw it". */
import type { Script, TextLayer } from './types.ts';
import { scriptsIn, stripMarkup } from './textLayout.ts';
import { needsOverlay } from './prompt.ts';

export const SCRIPT_LABEL: Partial<Record<Script, string>> = { devanagari: 'Hindi (Devanagari)', arabic: 'Urdu / Arabic', cjk: 'Chinese / Japanese', hangul: 'Korean', thai: 'Thai', cyrillic: 'Cyrillic', greek: 'Greek', hebrew: 'Hebrew' };

export interface TextRouting {
  /** Layers the app always draws itself (any non-Latin script). */
  app: TextLayer[];
  /** Layers the model may draw when "Let the AI draw it" is chosen (Latin only). */
  model: TextLayer[];
  /** Human names of the non-Latin scripts present, most used first. */
  scripts: string[];
}
export function routeText(layers: TextLayer[]): TextRouting {
  const shown = layers.filter(l => l.visible && stripMarkup(l.text).trim());
  const app = shown.filter(l => needsOverlay(l.text)), model = shown.filter(l => !needsOverlay(l.text));
  const names: string[] = [];
  for (const s of scriptsIn(app.map(l => stripMarkup(l.text)).join(' '))) { const n = SCRIPT_LABEL[s]; if (n && !names.includes(n)) names.push(n); }
  return { app, model, scripts: names };
}
/** Non-Latin scripts found in a plain prompt (for the Create page hint): the model may misspell or ignore letters it never learnt. */
export function promptScripts(prompt: string): string[] {
  const names: string[] = [];
  for (const s of scriptsIn(stripMarkup(prompt))) { const n = SCRIPT_LABEL[s]; if (n && !names.includes(n)) names.push(n); }
  return names;
}
