import type { DesignDoc, LayerRole, TextEffects, TextLayer } from './types.ts';
import { getFormat } from './formats.ts';

export const baseFx = (): TextEffects => ({
  fill: 'solid', color: '#FFFFFF', color2: '#FFD25E', angle: 90, accent: '#22FF66',
  stroke: 0, strokeColor: '#000000',
  shadow: 0.55, shadowColor: '#000000', shadowBlur: 10, shadowX: 0, shadowY: 4,
  glow: 0, glowColor: '#22FF66',
  plate: 0, plateColor: '#000000', platePad: 28, plateRadius: 18,
});

/** One-click looks for a text layer. They only change effects and (optionally) the font. */
export interface TextStyle { id: string; label: string; fontId?: string; bold?: boolean; fx: Partial<TextEffects>; uppercase?: boolean }

export const TEXT_STYLES: TextStyle[] = [
  { id: 'yt-bold', label: 'Bold outline', fx: { color: '#FFFFFF', stroke: 7, strokeColor: '#000000', shadow: 0.6, shadowBlur: 8, shadowY: 5, glow: 0, plate: 0 } },
  { id: 'neon', label: 'Neon glow', fx: { color: '#FFFFFF', stroke: 0, shadow: 0.0, glow: 55, glowColor: '#22FF66', accent: '#22FF66', plate: 0 } },
  { id: 'danger', label: 'Red glow', fx: { color: '#FFFFFF', stroke: 0, shadow: 0.4, glow: 45, glowColor: '#FF2A2A', accent: '#FF4D4D', plate: 0 } },
  { id: 'gold', label: 'Gold gradient', fx: { fill: 'gradient', color: '#FFF0A8', color2: '#E0961A', angle: 90, stroke: 5, strokeColor: '#3A1D00', shadow: 0.6, shadowBlur: 10, shadowY: 6, glow: 0, plate: 0 } },
  { id: 'clean', label: 'Clean shadow', fx: { fill: 'solid', color: '#FFFFFF', stroke: 0, shadow: 0.55, shadowBlur: 14, shadowY: 4, glow: 0, plate: 0 } },
  { id: 'retro', label: 'Retro shadow', fx: { color: '#FFF3D6', stroke: 3, strokeColor: '#2B1408', shadow: 1, shadowColor: '#D6362B', shadowBlur: 0, shadowX: 6, shadowY: 6, glow: 0, plate: 0 } },
  { id: 'plate', label: 'Label plate', fx: { color: '#101010', stroke: 0, shadow: 0, glow: 0, plate: 1, plateColor: '#FFD21F', platePad: 26, plateRadius: 16, accent: '#E5002B' } },
  { id: 'dark-plate', label: 'Dark plate', fx: { color: '#FFFFFF', stroke: 0, shadow: 0, glow: 0, plate: 0.72, plateColor: '#000000', platePad: 30, plateRadius: 22, accent: '#22FF66' } },
];

export function applyTextStyle(layer: TextLayer, style: TextStyle): TextLayer {
  return {
    ...layer,
    fontId: style.fontId ?? layer.fontId,
    bold: style.bold ?? layer.bold,
    uppercase: style.uppercase ?? layer.uppercase,
    fx: { ...layer.fx, ...style.fx },
  };
}

let counter = 0;
export const newLayerId = () => `L${Date.now().toString(36)}${(counter++).toString(36)}`;

const ROLE_DEFAULTS: Record<LayerRole, Partial<TextLayer> & { styleId: string; text: string }> = {
  title: { text: 'Your *Title* Here', size: 15, x: 0.05, y: 0.08, w: 0.9, align: 'center', styleId: 'yt-bold', fontId: 'auto', lineHeight: null },
  subtitle: { text: 'A short subtitle', size: 7, x: 0.05, y: 0.62, w: 0.9, align: 'center', styleId: 'clean', fontId: 'auto', lineHeight: null },
  badge: { text: 'NEW', size: 5, x: 0.05, y: 0.04, w: 0.3, align: 'left', styleId: 'plate', fontId: 'auto', lineHeight: null, uppercase: true },
  footer: { text: 'By Your Name', size: 4, x: 0.05, y: 0.9, w: 0.9, align: 'left', styleId: 'clean', fontId: 'auto', lineHeight: null },
  custom: { text: 'Text', size: 6, x: 0.1, y: 0.4, w: 0.8, align: 'center', styleId: 'clean', fontId: 'auto', lineHeight: null },
};

export function makeLayer(role: LayerRole, over: Partial<TextLayer> = {}): TextLayer {
  const d = ROLE_DEFAULTS[role];
  const style = TEXT_STYLES.find(s => s.id === d.styleId) || TEXT_STYLES[0];
  const { styleId: _s, ...rest } = d;
  void _s;
  const layer: TextLayer = {
    id: newLayerId(), role, visible: true, fontId: 'auto', customFont: '', bold: true, italic: false,
    size: 8, x: 0.1, y: 0.1, w: 0.8, align: 'center', dir: 'auto', lineHeight: null, letterSpacing: 0, uppercase: false, rotation: 0, opacity: 1,
    fx: baseFx(),
    ...rest,
    ...over,
  };
  return applyTextStyle({ ...layer, fx: { ...layer.fx, ...(over.fx || {}) } }, { ...style, fx: { ...style.fx, ...(over.fx || {}) } });
}

export function newDoc(formatId: string): DesignDoc {
  const f = getFormat(formatId);
  return {
    version: 1, formatId: f.id, width: f.final[0], height: f.final[1],
    layers: [makeLayer('title'), makeLayer('subtitle')],
    scrim: { side: 'none', strength: 0.55, color: '#000000' },
  };
}

/** Moves layers to sensible places when the shape changes (portrait vs wide), keeping the user's text and styling. */
export function relayoutForFormat(doc: DesignDoc, formatId: string): DesignDoc {
  const f = getFormat(formatId);
  const portrait = f.ratio[1] > f.ratio[0] * 1.15;
  const ultraWide = f.ratio[0] / f.ratio[1] > 2.4;
  const place = (l: TextLayer): TextLayer => {
    if (l.role === 'title') return portrait ? { ...l, x: 0.07, y: 0.08, w: 0.86, size: 9.5 } : ultraWide ? { ...l, x: 0.08, y: 0.18, w: 0.84, size: 26 } : { ...l, x: 0.05, y: 0.08, w: 0.9, size: 15 };
    if (l.role === 'subtitle') return portrait ? { ...l, x: 0.07, y: 0.74, w: 0.86, size: 4.2 } : ultraWide ? { ...l, x: 0.08, y: 0.62, w: 0.84, size: 12 } : { ...l, x: 0.05, y: 0.62, w: 0.9, size: 7 };
    if (l.role === 'badge') return portrait ? { ...l, x: 0.07, y: 0.035, w: 0.3 } : { ...l, x: 0.05, y: 0.04, w: 0.3 };
    if (l.role === 'footer') return { ...l, y: ultraWide ? 0.82 : 0.9 };
    return l;
  };
  return { ...doc, formatId: f.id, width: f.final[0], height: f.final[1], layers: doc.layers.map(place) };
}

/* ------------------------------- design styles ------------------------------- */

export interface DesignStyle { id: string; label: string; prompt: string }

export const DESIGN_STYLES: DesignStyle[] = [
  { id: 'none', label: 'No preset', prompt: '' },
  { id: 'youtube', label: 'Bold YouTube', prompt: 'high-impact YouTube thumbnail style, saturated punchy colours, strong contrast, glowing rim light on the subject, dramatic dark vignette, ultra sharp' },
  { id: 'cinematic', label: 'Cinematic', prompt: 'cinematic movie-poster look, dramatic lighting, teal and orange colour grade, shallow depth of field, film grain, epic composition' },
  { id: 'neon', label: 'Neon tech', prompt: 'dark futuristic neon style, glowing green and cyan light accents, subtle holographic HUD graphics, clean digital atmosphere' },
  { id: 'minimal', label: 'Clean minimal', prompt: 'clean minimal modern design, soft studio lighting, generous empty space, refined muted palette, high-end editorial feel' },
  { id: 'vintage', label: 'Vintage print', prompt: 'vintage printed poster, screen-print texture, limited warm colour palette, retro illustration style, slightly worn paper' },
  { id: 'glossy3d', label: 'Glossy 3D', prompt: 'glossy 3D rendered scene, soft global illumination, rounded shapes, vibrant gradients, premium product-ad look' },
  { id: 'health', label: 'Health / medical', prompt: 'modern health and wellness style, dark green background with soft glowing medical graphic accents, fresh and trustworthy, professional' },
];
