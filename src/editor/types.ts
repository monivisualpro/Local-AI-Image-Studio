import type { TextLayer } from '../design/types';
import type { AdjustParams } from './adjust';
import type { LayerEffect } from './effects';

export type BlendMode = 'normal' | 'multiply' | 'screen' | 'overlay' | 'soft-light' | 'darken' | 'lighten' | 'color-dodge' | 'color-burn' | 'hard-light' | 'difference' | 'exclusion' | 'hue' | 'saturation' | 'color' | 'luminosity';
export type LayerKind = 'image' | 'cutout' | 'paint' | 'text' | 'shape' | 'fill' | 'group' | 'adjust';

export interface Adjustments { brightness: number; contrast: number; saturation: number; hue: number; blur: number }   // 1,1,1,0,0 = neutral
export interface Shadow { on: boolean; color: string; opacity: number; blur: number; x: number; y: number }
export interface Outline { on: boolean; color: string; width: number }
export interface ShapeData {
  type: 'rect' | 'rounded' | 'ellipse' | 'polygon' | 'star' | 'line' | 'heart' | 'arrow' | 'triangle' | 'custom'; /** custom (combined) shapes: closed rings in 0..1 of the box, filled even-odd so holes stay holes */ rings?: [number, number][][]; fill: string; stroke: string; strokeWidth: number; radius: number;
  sides?: number; dash?: 'solid' | 'dashed' | 'dotted'; /** line only: false = top-left to bottom-right, true = bottom-left to top-right */ flip?: boolean; /** Frame tool placeholder: an image can be placed into it and is clipped to its shape */ frame?: boolean;
}
/** Provenance of an AI-generated layer: enough to show what made it and (while the app runs) regenerate. */
export interface AiMeta { op: string; prompt: string; modelId: string; modelName: string; strength?: number; seed?: number; createdAt: number }

/** Everything about a layer except its pixels (which live in canvases). Plain JSON. */
export interface LayerMeta {
  id: string;
  name: string;
  kind: LayerKind;
  visible: boolean;
  locked: boolean;
  opacity: number;          // 0..1
  blendIf?: import('./blendIf').BlendIf;   // Blend If ranges (this layer / underlying)
  fillOpacity?: number;     // 0..1, like opacity but ignores layer effects (default 1)
  blend: BlendMode;
  cx: number; cy: number;   // centre of the layer in document pixels
  sx: number; sy: number;   // scale (negative = flipped)
  rot: number;              // radians
  parent: string | null;    // id of the containing group layer, null = document root
  clip: boolean;            // clipping mask: shown only where the layer below has alpha
  fmaskOff?: boolean;   // smart-filter mask switched off (kept, but not applied)
  variable?: { name: string; kind: 'visibility' | 'text' | 'pixel' };   // Image > Variables: this layer's visibility, text or picture is filled from a data set
  link?: string;            // layers with the same link id are selected together, so move / transform / align act on all of them
  adj: Adjustments;
  adjust?: AdjustParams;    // adjustment layers only: what they do to the layers below
  shadow: Shadow;
  outline: Outline;
  effects: LayerEffect[];   // layer styles (drop shadow, glow, stroke, etc.)
  maskOn: boolean;
  maskProps?: import('./fillMask').MaskProps;   // stored Density / Feather, applied when the mask is drawn
  maskXf?: import('./fillMask').LayerXf | null;   // set = mask UNLINKED: it keeps this document position while the layer moves
  so?: import('./smartObject').SoMeta;       // smart object: original contents (in the source registry) plus the transforms done to it
  smartFx?: import('./smartFx').SmartFx;   // non-destructive filter stack (see smartFx.ts)
  vmask?: import('./fillMask').VectorMask;       // vector (path) mask in the layer's own pixel space
  fill?: import('./fillMask').FillSpec;          // fill layers: what the layer is filled with (pixels are re-rendered from this)
  ai?: AiMeta;              // set on layers produced by the AI assistant
  text?: TextLayer;         // text layers: editable settings (pixels are re-rendered from this)
  shape?: ShapeData;
}

export const NEUTRAL_ADJ: Adjustments = { brightness: 1, contrast: 1, saturation: 1, hue: 0, blur: 0 };
export const NO_SHADOW: Shadow = { on: false, color: '#000000', opacity: 0.55, blur: 18, x: 10, y: 14 };
export const NO_OUTLINE: Outline = { on: false, color: '#ffffff', width: 6 };

export const BLEND_MODES: { id: BlendMode; label: string }[] = [
  { id: 'normal', label: 'Normal' }, { id: 'multiply', label: 'Multiply' }, { id: 'screen', label: 'Screen' },
  { id: 'overlay', label: 'Overlay' }, { id: 'soft-light', label: 'Soft light' }, { id: 'hard-light', label: 'Hard light' },
  { id: 'darken', label: 'Darken' }, { id: 'lighten', label: 'Lighten' }, { id: 'color-dodge', label: 'Colour dodge' },
  { id: 'color-burn', label: 'Colour burn' }, { id: 'difference', label: 'Difference' }, { id: 'exclusion', label: 'Exclusion' },
  { id: 'hue', label: 'Hue' }, { id: 'saturation', label: 'Saturation' }, { id: 'color', label: 'Color' }, { id: 'luminosity', label: 'Luminosity' },
];

export type ToolId =
  | 'move' | 'marquee' | 'ellipse' | 'lasso' | 'polygon' | 'wand' | 'quick' | 'selbrush'
  | 'brush' | 'eraser' | 'stamp' | 'maskbrush' | 'inpaint' | 'eyedropper' | 'text' | 'shape' | 'crop' | 'hand'
  | 'gradient' | 'bucket' | 'colorRange'
  | 'pen' | 'penfree' | 'pencurve' | 'penadd' | 'pendel' | 'penconv' | 'pathsel' | 'direct'
  | 'rotate' | 'zoom' | 'row' | 'col' | 'magnetic' | 'straighten' | 'sampler' | 'ruler' | 'note' | 'count'
  | 'spot' | 'heal' | 'patch' | 'redeye' | 'pencil' | 'colorreplace' | 'smudge' | 'dodge' | 'burn' | 'sponge' | 'histbrush' | 'bgeraser' | 'magiceraser'
  | 'frame' | 'slice' | 'sliceselect' | 'camove' | 'vtext' | 'vtypemask' | 'blur' | 'sharpen' | 'arthistory' | 'mixer' | 'patternstamp' | 'liquify' | 'pcrop' | 'typemask';
