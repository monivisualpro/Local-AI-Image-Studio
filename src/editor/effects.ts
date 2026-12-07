/**
 * Layer Effects System - Non-destructive layer styles (Drop Shadow, Glow, Stroke, etc.)
 * Applied in doc.ts during composition, similar to adjustment layers.
 */

import type { BlendMode } from './types';

export type EffectType = 
  | 'dropShadow' 
  | 'innerShadow' 
  | 'outerGlow' 
  | 'innerGlow' 
  | 'bevelEmboss' 
  | 'stroke' 
  | 'colorOverlay' 
  | 'gradientOverlay' 
  | 'patternOverlay' 
  | 'satin';

export interface BaseEffect {
  type: EffectType;
  enabled: boolean;
  opacity: number;        // 0..1
  blendMode: BlendMode;
}

export interface DropShadowEffect extends BaseEffect {
  type: 'dropShadow';
  distance: number;       // pixels
  angle: number;          // degrees (0 = right, 90 = down)
  spread: number;         // 0..100%
  size: number;           // blur radius in pixels
  color: string;          // hex color
  noise: number;          // 0..100%
  layerKnocksOutDropShadow: boolean;
}

export interface InnerShadowEffect extends BaseEffect {
  type: 'innerShadow';
  distance: number;
  angle: number;
  choke: number;          // 0..100%
  size: number;
  color: string;
  noise: number;
}

export interface OuterGlowEffect extends BaseEffect {
  type: 'outerGlow';
  spread: number;         // 0..100%
  size: number;           // blur radius
  color: string;          // or gradient
  noise: number;
  technique: 'softer' | 'precise';
  source: 'center' | 'edge';
}

export interface InnerGlowEffect extends BaseEffect {
  type: 'innerGlow';
  choke: number;
  size: number;
  color: string;
  noise: number;
  technique: 'softer' | 'precise';
  source: 'center' | 'edge';
}

export interface BevelEmbossEffect extends BaseEffect {
  type: 'bevelEmboss';
  style: 'outer' | 'inner' | 'emboss' | 'pillow' | 'stroke';
  technique: 'smooth' | 'chiselHard' | 'chiselSoft';
  depth: number;          // 0..1000%
  direction: 'up' | 'down';
  size: number;           // pixels
  soften: number;         // 0..16px
  angle: number;          // degrees
  altitude: number;       // 0..90 degrees
  highlightMode: BlendMode;
  highlightColor: string;
  highlightOpacity: number;
  shadowMode: BlendMode;
  shadowColor: string;
  shadowOpacity: number;
  useGlobalLight: boolean;
  contour: string;        // contour name
  texture?: string;       // pattern name
}

export interface StrokeEffect extends BaseEffect {
  type: 'stroke';
  size: number;           // pixels
  position: 'outside' | 'inside' | 'center';
  fillType: 'color' | 'gradient' | 'pattern';
  color: string;
  gradient?: string;      // gradient name
  pattern?: string;       // pattern name
}

export interface ColorOverlayEffect extends BaseEffect {
  type: 'colorOverlay';
  color: string;
}

export interface GradientOverlayEffect extends BaseEffect {
  type: 'gradientOverlay';
  gradient: string;       // gradient name
  style: 'linear' | 'radial' | 'angle' | 'reflected' | 'diamond';
  angle: number;
  scale: number;          // 10..150%
  offsetX: number;        // percentage
  offsetY: number;
  dither: boolean;
  reverse: boolean;
  alignWithLayer: boolean;
}

export interface PatternOverlayEffect extends BaseEffect {
  type: 'patternOverlay';
  pattern: string;        // pattern name
  scale: number;          // 1..1000%
  offsetX: number;
  offsetY: number;
  linkWithLayer: boolean;
}

export interface SatinEffect extends BaseEffect {
  type: 'satin';
  distance: number;
  angle: number;
  size: number;
  contour: string;
  color: string;
}

export type LayerEffect = 
  | DropShadowEffect 
  | InnerShadowEffect 
  | OuterGlowEffect 
  | InnerGlowEffect 
  | BevelEmbossEffect 
  | StrokeEffect 
  | ColorOverlayEffect 
  | GradientOverlayEffect 
  | PatternOverlayEffect 
  | SatinEffect;

/** Default effect factories */
export const createDropShadow = (): DropShadowEffect => ({
  type: 'dropShadow', enabled: true, opacity: 0.75, blendMode: 'multiply',
  distance: 12, angle: 120, spread: 0, size: 16, color: '#000000', noise: 0,
  layerKnocksOutDropShadow: true,
});

export const createInnerShadow = (): InnerShadowEffect => ({
  type: 'innerShadow', enabled: true, opacity: 0.75, blendMode: 'multiply',
  distance: 10, angle: 120, choke: 0, size: 10, color: '#000000', noise: 0,
});

export const createOuterGlow = (): OuterGlowEffect => ({
  type: 'outerGlow', enabled: true, opacity: 0.75, blendMode: 'screen',
  spread: 0, size: 16, color: '#FFFFFF', noise: 0, technique: 'softer', source: 'center',
});

export const createInnerGlow = (): InnerGlowEffect => ({
  type: 'innerGlow', enabled: true, opacity: 0.75, blendMode: 'screen',
  choke: 0, size: 16, color: '#FFFFFF', noise: 0, technique: 'softer', source: 'center',
});

export const createBevelEmboss = (): BevelEmbossEffect => ({
  type: 'bevelEmboss', enabled: true, opacity: 1, blendMode: 'normal',
  style: 'inner', technique: 'smooth', depth: 100, direction: 'up',
  size: 10, soften: 0, angle: 120, altitude: 30,
  highlightMode: 'screen', highlightColor: '#FFFFFF', highlightOpacity: 0.75,
  shadowMode: 'multiply', shadowColor: '#000000', shadowOpacity: 0.75,
  useGlobalLight: true, contour: 'linear',
});

export const createStroke = (): StrokeEffect => ({
  type: 'stroke', enabled: true, opacity: 1, blendMode: 'normal',
  size: 3, position: 'outside', fillType: 'color', color: '#000000',
});

export const createColorOverlay = (): ColorOverlayEffect => ({
  type: 'colorOverlay', enabled: true, opacity: 1, blendMode: 'normal', color: '#FF0000',
});

export const createGradientOverlay = (): GradientOverlayEffect => ({
  type: 'gradientOverlay', enabled: true, opacity: 1, blendMode: 'normal',
  gradient: 'fg-bg', style: 'linear', angle: 90, scale: 100,
  offsetX: 0, offsetY: 0, dither: true, reverse: false, alignWithLayer: true,
});

export const createPatternOverlay = (): PatternOverlayEffect => ({
  type: 'patternOverlay', enabled: true, opacity: 1, blendMode: 'normal',
  pattern: 'default', scale: 100, offsetX: 0, offsetY: 0, linkWithLayer: true,
});

export const createSatin = (): SatinEffect => ({
  type: 'satin', enabled: true, opacity: 0.5, blendMode: 'multiply',
  distance: 10, angle: 19, size: 10, contour: 'linear', color: '#000000',
});

/** Effect type display info for UI */
export const EFFECT_INFO: Record<EffectType, { label: string; icon: string; default: () => LayerEffect }> = {
  dropShadow: { label: 'Drop Shadow', icon: '🌑', default: createDropShadow },
  innerShadow: { label: 'Inner Shadow', icon: '🌒', default: createInnerShadow },
  outerGlow: { label: 'Outer Glow', icon: '✨', default: createOuterGlow },
  innerGlow: { label: 'Inner Glow', icon: '💫', default: createInnerGlow },
  bevelEmboss: { label: 'Bevel & Emboss', icon: '💎', default: createBevelEmboss },
  stroke: { label: 'Stroke', icon: '⬜', default: createStroke },
  colorOverlay: { label: 'Color Overlay', icon: '🎨', default: createColorOverlay },
  gradientOverlay: { label: 'Gradient Overlay', icon: '🌈', default: createGradientOverlay },
  patternOverlay: { label: 'Pattern Overlay', icon: '🔲', default: createPatternOverlay },
  satin: { label: 'Satin', icon: '🧵', default: createSatin },
};

/** Order of effect rendering (bottom to top) */
export const EFFECT_RENDER_ORDER: EffectType[] = [
  'dropShadow',
  'innerShadow',
  'outerGlow',
  'innerGlow',
  'bevelEmboss',
  'colorOverlay',
  'gradientOverlay',
  'patternOverlay',
  'stroke',
  'satin',
];

/** Check if an effect has any visible impact */
export function isEffectVisible(effect: LayerEffect): boolean {
  return effect.enabled && effect.opacity > 0;
}

/** Deep clone an effect */
export function cloneEffect(effect: LayerEffect): LayerEffect {
  return JSON.parse(JSON.stringify(effect));
}

/** Create default effects array (empty) */
export const createDefaultEffects = (): LayerEffect[] => [];