/**
 * Menu bar layout for the Editor.
 * Every id here is a command registered in commands.ts (createDefaultDefs), so a menu item can never be a dead
 * button. `check` binds a toggle item to a workspace UI switch so it shows a tick.
 * The test in tests/editor.test.mjs fails if an id here has no command behind it.
 */
import type { UiState } from './uiState.ts';
import { FILTER_DEFS } from './filterRegistry.ts';
import { ADJUST_GROUPS, adjustKind } from './adjustKinds.ts';

export type MenuEntry = '-' | { id: string; label?: string; check?: keyof UiState; panel?: string; danger?: boolean };
export interface MenuDef { label: string; items: MenuEntry[] }

export const MENU_BAR: MenuDef[] = [
  { label: 'File', items: [
    { id: 'file-new' }, { id: 'file-open' }, { id: 'file-open-project' }, { id: 'file-open-psd' }, { id: 'file-open-tiff' }, { id: 'file-open-recent' }, '-',
    { id: 'file-import' }, { id: 'file-import-gallery' }, '-',
    { id: 'file-save' }, { id: 'file-save-as' }, { id: 'file-save-copy' }, { id: 'file-save-gallery' }, '-',
    { id: 'file-export' }, { id: 'file-export-as' }, { id: 'file-export-jpg' }, { id: 'file-export-psd' }, { id: 'file-export-tiff' }, { id: 'file-export-bmp' }, { id: 'file-export-svg' }, { id: 'file-export-gif' }, { id: 'file-export-pdf' }, { id: 'file-export-slices' }, { id: 'file-clear-slices' }, { id: 'file-send-design' }, '-',
    { id: 'file-close' },
  ] },
  { label: 'Edit', items: [
    { id: 'edit-undo' }, { id: 'edit-redo' }, { id: 'edit-step-backward' }, { id: 'edit-step-forward' }, '-',
    { id: 'edit-cut' }, { id: 'edit-copy' }, { id: 'edit-copy-merged' }, { id: 'edit-paste' }, '-',
    { id: 'edit-delete' }, { id: 'edit-fill' }, { id: 'edit-define-pattern' }, { id: 'edit-stroke' }, '-',
    { id: 'edit-free-transform' }, { id: 'edit-transform-scale' }, { id: 'edit-transform-rotate' }, { id: 'edit-transform-skew' }, { id: 'edit-transform-skew-numeric' }, { id: 'edit-transform-distort' }, { id: 'edit-transform-distort-numeric' }, { id: 'edit-transform-perspective' }, { id: 'edit-transform-perspective-numeric' }, { id: 'edit-transform-warp' }, { id: 'edit-transform-rotate-180' }, { id: 'edit-transform-rotate-90-cw' }, { id: 'edit-transform-rotate-90-ccw' }, { id: 'edit-transform-flip-h' }, { id: 'edit-transform-flip-v' }, { id: 'edit-transform-again' }, '-', { id: 'edit-define-brush-tip' }, { id: 'edit-content-aware-scale' }, { id: 'edit-transform-puppet-warp' }, { id: 'edit-transform-mesh-warp' }, '-', { id: 'edit-keyboard-shortcuts' }, { id: 'edit-preferences' },
  ] },
  { label: 'Image', items: [
    { id: 'image-adjustments' }, ...ADJUST_GROUPS.flatMap((g, i): MenuEntry[] => [...(i ? ['-' as const] : []), ...g.kinds.map((id): MenuEntry => ({ id: `image-adjust-${id}`, label: `Adjustment layer: ${adjustKind(id).label}` }))]), { id: 'image-shadows-highlights' }, { id: 'image-replace-color' }, { id: 'image-color-lookup' }, { id: 'image-auto-tone' }, { id: 'image-auto-contrast' }, { id: 'image-auto-color' }, { id: 'image-equalize' }, { id: 'image-mode' }, { id: 'image-grayscale' }, '-',
    { id: 'image-image-size' }, { id: 'image-canvas-size' }, '-',
    { id: 'image-rotate-90-cw' }, { id: 'image-rotate-90-ccw' }, { id: 'image-rotate-180' }, { id: 'image-rotate-arbitrary' }, '-',
    { id: 'image-flip-h' }, { id: 'image-flip-v' }, '-', { id: 'tool-crop', label: 'Crop' }, '-', { id: 'image-metadata' },
  ] },
  { label: 'Layer', items: [
    { id: 'layer-new' }, { id: 'layer-new-fill-solid' }, { id: 'layer-new-fill-gradient' }, { id: 'layer-new-fill-pattern' }, { id: 'layer-new-adjust' }, { id: 'layer-new-colorlookup' }, { id: 'layer-duplicate', label: 'Duplicate Layer' }, { id: 'layer-delete', danger: true }, '-',
    { id: 'layer-mask-reveal' }, { id: 'layer-mask-hide' }, { id: 'layer-mask-selection' }, { id: 'layer-mask-invert' }, { id: 'layer-mask-apply' }, { id: 'layer-mask-delete' }, { id: 'layer-smart-object-convert' }, { id: 'layer-smart-object-edit' }, { id: 'layer-smart-object-update' }, { id: 'layer-smart-object-replace' }, { id: 'layer-smart-object-reset' }, { id: 'layer-smart-object-rasterize' }, { id: 'layer-mask-all-objects' }, { id: 'layer-smart-on' }, { id: 'layer-smart-apply' }, { id: 'layer-smart-mask-add' }, { id: 'layer-smart-mask-sel' }, { id: 'layer-smart-mask-delete' }, '-', { id: 'layer-mask-link' }, { id: 'layer-mask-unlink' }, { id: 'layer-mask-edit' }, { id: 'layer-mask-edit-pixels' }, { id: 'layer-mask-fill-black' }, { id: 'layer-mask-fill-white' }, { id: 'layer-mask-fill-fg' }, { id: 'layer-mask-fill-bg' }, '-',
    { id: 'layer-vmask-reveal' }, { id: 'layer-vmask-hide' }, { id: 'layer-vmask-path' }, { id: 'layer-vmask-edit-canvas' }, { id: 'layer-vmask-edit' }, { id: 'layer-vmask-toggle' }, { id: 'layer-vmask-rasterize' }, { id: 'layer-vmask-delete' }, '-',
    { id: 'layer-via-copy' }, { id: 'layer-via-cut' }, '-',
    { id: 'layer-group' }, { id: 'layer-ungroup' }, { id: 'layer-rasterize' }, { id: 'layer-blend-if' }, { id: 'type-edit-text' }, { id: 'type-paste-lorem-ipsum' }, { id: 'type-update-all-text-layers' }, { id: 'layer-clip' }, { id: 'layer-lock' }, '-',
    { id: 'layer-match-colors' }, { id: 'layer-blend-edges' }, { id: 'layer-effects' }, { id: 'layer-shadow-contact' }, { id: 'layer-shadow-soft' }, { id: 'layer-shadow-long' }, '-',
    { id: 'layer-align-left' }, { id: 'layer-align-center-h' }, { id: 'layer-align-right' }, { id: 'layer-align-top' }, { id: 'layer-align-center-v' }, { id: 'layer-align-bottom' }, '-',
    { id: 'layer-distribute-h' }, { id: 'layer-distribute-v' }, { id: 'layer-distribute-left' }, { id: 'layer-distribute-center-h' }, { id: 'layer-distribute-right' }, { id: 'layer-distribute-top' }, { id: 'layer-distribute-center-v' }, { id: 'layer-distribute-bottom' }, '-',
    { id: 'layer-style-copy' }, { id: 'layer-style-paste' }, { id: 'layer-style-clear' }, { id: 'layer-style-hide' }, '-',
    { id: 'layer-rename' }, { id: 'layer-toggle-visibility' }, { id: 'layer-delete-hidden' }, { id: 'layer-arrange-reverse' }, { id: 'layer-rasterize-all' }, '-',
    { id: 'layer-mask-toggle' }, { id: 'layer-mask-hide-selection' }, { id: 'layer-mask-from-alpha' }, '-',
    { id: 'matting-remove-black' }, { id: 'matting-remove-white' }, { id: 'matting-defringe' }, '-',
    { id: 'layer-arrange-front' }, { id: 'layer-arrange-forward' }, { id: 'layer-arrange-backward' }, { id: 'layer-arrange-back' }, '-',
    { id: 'layer-merge-down' }, { id: 'layer-merge-selected' }, { id: 'layer-merge-visible' }, { id: 'layer-flatten' },
  ] },
  { label: 'Select', items: [
    { id: 'edit-select-all' }, { id: 'edit-deselect' }, { id: 'edit-reselect' }, { id: 'edit-inverse', label: 'Invert Selection' }, '-',
    { id: 'select-subject', label: 'Select Subject (AI)' }, { id: 'select-color-range' }, { id: 'select-layer-pixels' }, '-',
    { id: 'select-modify-expand' }, { id: 'select-modify-contract' }, { id: 'select-modify-feather' }, { id: 'select-modify-smooth' }, { id: 'select-modify-border' }, '-',
    { id: 'select-grow' }, { id: 'select-similar' }, { id: 'quick-mask' }, '-', { id: 'select-save' }, { id: 'select-load' }, { id: 'select-refine-edge' },
  ] },
  { label: 'Path', items: [
    { id: 'tool-pen', label: 'Pen Tool' }, { id: 'tool-pen-add', label: 'Add Anchor Point' }, { id: 'tool-pen-delete', label: 'Delete Anchor Point' }, { id: 'tool-pen-convert', label: 'Convert Point' }, '-',
    { id: 'tool-pathsel', label: 'Path Selection' }, { id: 'tool-direct', label: 'Direct Selection' }, '-',
    { id: 'path-make-selection' }, { id: 'path-from-selection' }, '-', { id: 'path-fill' }, { id: 'path-stroke' }, '-', { id: 'path-new' }, { id: 'path-delete', danger: true },
  ] },
  { label: 'Filter', items: [
    { id: 'filter-blur' }, { id: 'filter-blur-strong' }, { id: 'filter-sharpen' }, '-',
    { id: 'filter-denoise' }, { id: 'filter-noise' }, '-',
    { id: 'filter-pixelate' }, { id: 'filter-emboss' }, { id: 'filter-edges' }, '-',
    { id: 'filter-sepia' }, { id: 'filter-solarize' }, { id: 'filter-vignette' }, '-',
    { id: 'filter-ripple' }, { id: 'filter-twirl' }, '-',
    ...FILTER_DEFS.map((d): MenuEntry => ({ id: `filter-x-${d.id}`, label: `${d.catalog.split('/')[1].replace('…', '')}: ${d.title}${d.fields.length ? '…' : ''}` })), '-',
    { id: 'filter-enhance', label: 'AI Filters: Auto Enhance' }, { id: 'ai-remove-background', label: 'AI Filters: Remove Background' }, { id: 'filter-ai-depth' }, '-',
    { id: 'filter-depth-blur' }, { id: 'filter-depth-fog' }, { id: 'filter-depth-grade' },
  ] },
  { label: 'AI', items: [
    { id: 'ai-prompt-to-edit' }, { id: 'ai-generative-fill' }, { id: 'ai-generative-expand' }, { id: 'ai-new-background' }, { id: 'ai-edit-with-references' }, { id: 'ai-image-to-image' }, { id: 'ai-upscale' }, { id: 'ai-live-paint' }, '-',
    { id: 'ai-remove-background' }, { id: 'ai-select-subject' }, { id: 'ai-blend-in' }, '-',
    { id: 'ai-selection-to-area' }, { id: 'ai-clear-area' },
  ] },
  { label: 'View', items: [
    { id: 'view-zoom-in' }, { id: 'view-zoom-out' }, { id: 'view-zoom-fit' }, { id: 'view-zoom100' }, '-',
    { id: 'view-rulers', check: 'rulers' }, { id: 'view-grid', check: 'grid' }, { id: 'view-guides', check: 'guides' }, { id: 'view-snap', check: 'snap' }, { id: 'view-selection-edges', check: 'selEdges' }, '-', { id: 'view-fullscreen' }, '-',
    { id: 'view-theme-navy' }, { id: 'view-theme-darkgrey' }, { id: 'view-theme-midgrey' }, { id: 'view-theme-lightgrey' },
  ] },
  { label: 'Window', items: [
    { id: 'window-layers', check: 'layersDock' }, { id: 'window-channels', panel: 'channels' }, { id: 'path-panel', label: 'Paths', panel: 'paths' }, { id: 'window-masks', panel: 'masks' }, { id: 'window-brushsettings', panel: 'brushsettings' }, { id: 'window-character', panel: 'character' }, { id: 'window-paragraph', panel: 'paragraph' }, { id: 'window-clonesource', panel: 'clonesource' }, { id: 'window-properties', panel: 'properties' }, { id: 'window-adjustments', panel: 'adjustments' }, '-',
    { id: 'window-color', panel: 'color' }, { id: 'window-swatches', panel: 'swatches' }, { id: 'window-brushes', panel: 'brushes' }, { id: 'window-info', panel: 'info' }, { id: 'window-navigator', panel: 'navigator' }, { id: 'window-histogram', panel: 'histogram' }, '-',
    { id: 'window-ai-assistant', check: 'aiDock' }, { id: 'window-depth', panel: 'depth' }, { id: 'window-export', panel: 'export' }, { id: 'window-history', check: 'bottomDock' }, { id: 'window-contextual-task-bar', check: 'taskBar' }, '-',
    { id: 'window-toggle-panels' }, { id: 'window-manage-panels' }, { id: 'window-save-workspace' }, { id: 'window-switch-workspace' }, { id: 'view-reset-layout', label: 'Reset Workspace' }, { id: 'window-arrange' },
  ] },
  { label: 'Help', items: [{ id: 'edit-keyboard-shortcuts', label: 'Keyboard Shortcuts' }, '-', { id: 'help-model-manager' }, { id: 'help-model-licenses' }, { id: 'help-diagnostics' }, '-', { id: 'help-about' }] },
];

export function menuIds(menu: MenuDef[] = MENU_BAR): string[] {
  const out: string[] = [];
  for (const m of menu) for (const it of m.items) if (it !== '-') out.push(it.id);
  return out;
}
