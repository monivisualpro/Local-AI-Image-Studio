/**
 * Contextual (floating) task bar: decides what the bar offers for the current selection / layer.
 * Every action calls a real controller method or opens a real panel; nothing here is a placeholder.
 */
import type { EditorController } from './controller';
import { ui } from './uiState.ts';

export type BarKind = 'none' | 'selection' | 'text' | 'cutout' | 'layer';
export interface BarAction { id: string; label: string; run: (ctl: EditorController) => void; enabled?: (ctl: EditorController) => boolean; danger?: boolean }

type Peek = { doc: { layers: unknown[]; active: { kind: string; mask?: unknown; maskOn?: boolean } | null; sel: unknown }; inpaintMask: unknown };

/** What is the user working on right now? A selection (or AI-brush area) wins over the layer type. */
export function barKind(ctl: Peek): BarKind {
  if (ctl.doc.layers.length === 0) return 'none';
  if (ctl.doc.sel || ctl.inpaintMask) return 'selection';
  const a = ctl.doc.active;
  if (!a) return 'none';
  if (a.kind === 'text') return 'text';
  if (a.mask && a.maskOn) return 'cutout';
  return 'layer';
}

const dup = (ctl: EditorController) => { const L = ctl.doc.active; if (L) ctl.change(() => { ctl.doc.duplicate(L.id); }, 'Duplicate'); };
const del = (ctl: EditorController) => { const L = ctl.doc.active; if (L) ctl.change(() => { ctl.doc.remove(L.id); }, 'Delete layer'); };

/** Quick actions shown as buttons next to the prompt / on their own. */
export function barActions(kind: BarKind): BarAction[] {
  switch (kind) {
    case 'selection': return [
      { id: 'invert', label: 'Invert Selection', run: c => c.invertSelection(), enabled: c => Boolean(c.doc.sel) },
      { id: 'refine', label: 'Refine Mask', run: () => ui.openProperties(), enabled: c => Boolean(c.doc.sel) },
      { id: 'feather', label: 'Feather 8 px', run: c => c.featherSelection(8), enabled: c => Boolean(c.doc.sel) },
      { id: 'mask', label: 'Create Layer Mask', run: c => c.addMask('selection'), enabled: c => Boolean(c.doc.sel && c.doc.active) },
      { id: 'copy', label: 'Copy to New Layer', run: c => c.layerFromSelection(false), enabled: c => Boolean(c.doc.sel) },
      { id: 'deselect', label: 'Deselect', run: c => { c.selectNone(); c.clearInpaint(); } },
    ];
    case 'cutout': return [
      { id: 'removebg', label: 'Remove Background', run: () => ui.openAi('removebg') },
      { id: 'replacebg', label: 'Replace Background', run: () => ui.openAi('fill') },
      { id: 'adjust', label: 'Adjust Subject', run: () => ui.openProperties() },
      { id: 'edges', label: 'Refine Edges', run: () => ui.openAi('removebg') },
      { id: 'maskbrush', label: 'Paint Mask', run: c => c.setTool('maskbrush') },
    ];
    case 'text': return [
      { id: 'edit', label: 'Edit Text', run: c => { c.setTool('text'); ui.openProperties(); } },
      { id: 'style', label: 'Change Style', run: () => ui.openProperties() },
      { id: 'dup', label: 'Duplicate', run: dup },
      { id: 'xf', label: 'Transform', run: c => c.beginTransform() },
      { id: 'del', label: 'Delete', run: del, danger: true },
    ];
    case 'layer': return [
      { id: 'enhance', label: 'Enhance Image', run: c => { c.applyFilter('enhance', 1); } },
      { id: 'color', label: 'Color Correction', run: () => ui.openProperties() },
      { id: 'crop', label: 'Crop', run: c => c.setTool('crop') },
      { id: 'resize', label: 'Resize', run: () => ui.openDialog('image-size') },
      { id: 'i2i', label: 'Image-to-Image', run: () => ui.openAi('i2i') },
    ];
    default: return [];
  }
}
