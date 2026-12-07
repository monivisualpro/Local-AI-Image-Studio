/**
 * Turns "what the user wants" + "where the text will sit" into the prompt sent to the image model.
 * Pure functions, unit-tested. The key idea for sharp typography: the model is told where the text goes so it
 * leaves that area calm, and the app then draws the letters itself.
 */
import type { FormatPreset, TextLayer } from './types.ts';
import { stripMarkup } from './textLayout.ts';

export type Zone = 'none' | 'left' | 'right' | 'top' | 'bottom' | 'bands' | 'center';

interface Box { x0: number; y0: number; x1: number; y1: number }

const plain = (t: string) => stripMarkup(t).trim();

/** Rough area (in 0..1 page units) each visible text layer will cover. */
export function estimateBoxes(layers: TextLayer[], aspect: number): Box[] {
  const out: Box[] = [];
  for (const l of layers) {
    const text = plain(l.text);
    if (!l.visible || !text) continue;
    const sizeH = l.size / 100;                       // font height as a fraction of the page height
    const lines = text.split('\n');
    const textW = Math.max(...lines.map(s => [...s].length)) * 0.55 * sizeH / aspect; // fraction of page width
    const wrapped = lines.reduce((n, s) => n + Math.max(1, Math.ceil(([...s].length * 0.55 * sizeH / aspect) / Math.max(0.05, l.w))), 0);
    const w = Math.min(textW, l.w);
    const h = wrapped * sizeH * 1.2;
    const x0 = l.align === 'left' ? l.x : l.align === 'right' ? l.x + l.w - w : l.x + (l.w - w) / 2;
    out.push({ x0, y0: l.y, x1: x0 + w, y1: Math.min(1, l.y + h) });
  }
  return out;
}

const overlap = (b: Box, x0: number, y0: number, x1: number, y1: number) =>
  Math.max(0, Math.min(b.x1, x1) - Math.max(b.x0, x0)) * Math.max(0, Math.min(b.y1, y1) - Math.max(b.y0, y0));

/** Which part of the picture the text will occupy. */
export function textZone(layers: TextLayer[], aspect: number): Zone {
  const boxes = estimateBoxes(layers, aspect);
  const area = boxes.reduce((s, b) => s + (b.x1 - b.x0) * (b.y1 - b.y0), 0);
  if (!boxes.length || area < 0.01) return 'none';
  const sum = (x0: number, y0: number, x1: number, y1: number) => boxes.reduce((s, b) => s + overlap(b, x0, y0, x1, y1), 0);
  const L = sum(0, 0, 0.5, 1), R = sum(0.5, 0, 1, 1);
  const T = sum(0, 0, 1, 1 / 3), M = sum(0, 1 / 3, 1, 2 / 3), B = sum(0, 2 / 3, 1, 1);
  const hBias = (R - L) / (R + L || 1);
  const vBias = (B - T) / (B + T || 1);
  if (Math.abs(hBias) > 0.55 && Math.abs(hBias) >= Math.abs(vBias) * 0.8) return hBias > 0 ? 'right' : 'left';
  if (M < 0.2 * (T + M + B) && T > 0 && B > 0) return 'bands';
  if (Math.abs(vBias) > 0.55) return vBias > 0 ? 'bottom' : 'top';
  return 'center';
}

export function shapeWords(ratioW: number, ratioH: number): string {
  const r = ratioW / ratioH;
  if (r >= 2.6) return 'ultra-wide banner';
  if (r >= 1.5) return 'wide landscape';
  if (r >= 1.1) return 'landscape';
  if (r >= 0.9) return 'square';
  if (r >= 0.7) return 'portrait';
  return 'tall vertical';
}

function compositionLine(zone: Zone, hasCharacter: boolean): string {
  const subject = hasCharacter ? 'the person' : 'the main subject';
  switch (zone) {
    case 'right': return `Composition: place ${subject} on the left side of the frame; keep the right half calm, low-detail and darker so large text can be placed there.`;
    case 'left': return `Composition: place ${subject} on the right side of the frame; keep the left half calm, low-detail and darker so large text can be placed there.`;
    case 'top': return `Composition: place ${subject} in the lower part of the frame; keep the top area calm and low-detail for a large headline.`;
    case 'bottom': return `Composition: place ${subject} in the upper and middle part of the frame; keep the bottom area calm and low-detail for text.`;
    case 'bands': return `Composition: place ${subject} in the middle band of the frame; keep the top and bottom areas calm and low-detail for text.`;
    case 'center': return 'Composition: keep the area behind the central text simple, low-detail and slightly darker.';
    default: return 'Composition: strong focal point, clear visual hierarchy.';
  }
}

function positionWords(l: TextLayer): string {
  const cy = l.y + 0.05, cx = l.x + l.w / 2;
  const v = cy < 0.33 ? 'at the top' : cy < 0.66 ? 'in the middle' : 'at the bottom';
  const h = cx < 0.4 ? 'left' : cx > 0.6 ? 'right' : 'centre';
  return `${v}, ${h}-aligned`;
}

export interface PromptInput {
  brief: string;
  styleText: string;
  format: Pick<FormatPreset, 'ratio' | 'label'>;
  layers: TextLayer[];
  textMode: 'overlay' | 'ai';
  hasCharacter: boolean;
  extraRefs: number;           // reference images beyond the first character image
}

export interface BuiltPrompt { prompt: string; negative: string; zone: Zone }

export function buildDesignPrompt(i: PromptInput): BuiltPrompt {
  const [rw, rh] = i.format.ratio;
  const shape = shapeWords(rw, rh);
  const zone = textZone(i.layers, rw / rh);
  const parts: string[] = [];
  parts.push(i.hasCharacter
    ? `Create a professional ${shape} design (${i.format.label}) featuring the person from the first reference image as the main subject: keep exactly the same face, hairstyle and clothing, with a natural expressive pose.`
    : `Create a professional ${shape} design (${i.format.label}).`);
  if (i.extraRefs > 0) parts.push('Use the other reference images as visual elements, props or style to include.');
  const brief = i.brief.trim().replace(/\s+/g, ' ');
  if (brief) parts.push(`Scene: ${brief.replace(/[.\s]+$/, '')}.`);
  if (i.styleText) parts.push(`Style: ${i.styleText}.`);
  parts.push(compositionLine(zone, i.hasCharacter));

  const visible = i.layers.filter(l => l.visible && plain(l.text));
  if (i.textMode === 'ai' && visible.length) {
    const t = visible.map(l => `the ${l.role === 'custom' ? 'text' : l.role} "${plain(l.text)}" ${positionWords(l)}`).join('; ');
    parts.push(`Typography integrated into the design: ${t}. Spell every word exactly as written, in large, bold, perfectly legible lettering with strong contrast.`);
  } else {
    parts.push('The artwork contains no words, no letters, no numbers, no captions and no logos; the text is added afterwards.');
  }
  parts.push('Professional graphic design, sharp focus, balanced composition, high contrast, clean edges.');

  const negative = i.textMode === 'ai'
    ? 'misspelled text, gibberish letters, distorted lettering, watermark, blurry, low quality'
    : 'text, letters, words, numbers, captions, subtitles, watermark, logo, signature, gibberish, blurry, low quality';
  return { prompt: parts.join(' '), negative, zone };
}

/** Text that must not be sent to the model as typography (Latin only works somewhat). */
export function needsOverlay(text: string): boolean {
  return /[^\u0000-ɏ -⁯\s]/.test(stripMarkup(text));
}
