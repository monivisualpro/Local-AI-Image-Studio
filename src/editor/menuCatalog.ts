/**
 * Resolves the full menu catalogue against the commands this app really has.
 * An item is "live" only when a registered command stands behind it (an explicit alias below, or a command whose title
 * is the same words). Everything else stays listed as unavailable, never faked.
 */
import { CATALOG_DATA, type CatalogRow } from './menuCatalogData.ts';

import { NOT_PLANNED } from './menuNotPlanned.ts';
export interface CatalogItem { path: string[]; menu: string; label: string; shortcut: string; cmd: string | null; separator: boolean; notPlanned?: string }
export interface MenuCoverage { menu: string; live: number; total: number; notPlanned: number }

/** Catalogue "path/label" -> our command id, where our title for the same action is worded differently. */
export const ALIASES: Record<string, string> = {
  'File/Open…': 'file-open', 'File/Save': 'file-save', 'File/Save As…': 'file-save-as', 'File/Export/Quick Export as PNG': 'file-export', 'File/Place Embedded…': 'file-import',
  'Edit/Clear': 'edit-delete', 'Edit/Stroke…': 'edit-stroke', 'Edit/Define Pattern…': 'edit-define-pattern', 'Edit/Preferences/Settings…': 'edit-preferences',
  'Image/Mode/Grayscale': 'image-grayscale', 'Image/Image Rotation/180°': 'image-rotate-180', 'Image/Image Rotation/90° Clockwise': 'image-rotate-90-cw',
  'Image/Image Rotation/90° Counter Clockwise': 'image-rotate-90-ccw', 'Image/Image Rotation/Arbitrary…': 'image-rotate-arbitrary',
  'Image/Image Rotation/Flip Canvas Horizontal': 'image-flip-h', 'Image/Image Rotation/Flip Canvas Vertical': 'image-flip-v',
  'Select/All': 'edit-select-all', 'Select/Inverse Selection': 'edit-inverse',
  'Window/Workspace/Essentials': 'workspace-essentials', 'Window/Workspace/Photography': 'workspace-photography', 'Window/Workspace/Painting': 'workspace-painting', 'Window/Workspace/Pixel Art': 'workspace-pixel-art', 'Window/Workspace/Graphic and Web': 'workspace-graphic-web', 'Window/Workspace/Delete Workspace…': 'window-delete-workspace',
  'Window/Patterns': 'window-patterns', 'Window/Tool Presets': 'window-tool-presets', 'Window/Gradients': 'window-gradients', 'Window/Notes': 'window-notes', 'Window/Styles': 'window-styles', 'Window/Tools': 'window-tools', 'Window/Options': 'window-options', 'Window/Shapes': 'window-shapes',
  'Edit/Preferences/Guides, Grid & Slices…': 'prefs-guides-grid', 'Edit/Preferences/Transparency & Gamut…': 'prefs-transparency', 'Edit/Preferences/Performance…': 'prefs-performance',
  'View/Guides/Clear Guides': 'view-clear-guides', 'View/Guides/Clear Canvas Guides': 'view-clear-guides', 'View/Guides/Lock Guides': 'view-lock-guides', 'View/Guides/New Guide…': 'view-new-guide', 'View/Guides/New Guide Layout…': 'view-new-guide-layout', 'View/Guides/New Guides From Shape': 'view-guides-from-shape', 'View/Snap To/Document Bounds': 'view-snap-bounds', 'View/Snap To/Layers': 'view-snap-layers', 'View/Snap To/Slices': 'view-snap-slices', 'File/Exit': 'file-exit', 'Window/Workspace/Lock Workspace': 'window-lock-workspace', 'Edit/Preferences/Units & Rulers…': 'prefs-units-rulers', 'Edit/Preferences/File Handling…': 'prefs-file-handling', 'View/Print Size': 'view-print-size', 'View/Snap To/All': 'view-snap-all',
  'Edit/Purge/Clipboard': 'edit-purge-clipboard', 'Edit/Presets/Export/Import Presets…': 'edit-presets-export-import',
  'View/Show/Pixel Grid': 'view-pixel-grid', 'View/Screen Mode/Standard Screen Mode': 'view-screen-standard', 'View/Screen Mode/Full Screen Mode With Menu Bar': 'view-screen-full-menu', 'View/Screen Mode/Full Screen Mode': 'view-screen-full',
  'Type/OpenType/Standard Ligatures': 'type-ot-liga', 'Type/OpenType/Contextual Alternates': 'type-ot-calt', 'Type/OpenType/Discretionary Ligatures': 'type-ot-dlig', 'Type/OpenType/Swash': 'type-ot-swsh', 'Type/OpenType/Oldstyle': 'type-ot-onum', 'Type/OpenType/Stylistic Alternates': 'type-ot-salt', 'Type/OpenType/Titling Alternates': 'type-ot-titl', 'Type/OpenType/Ornaments': 'type-ot-ornm', 'Type/OpenType/Ordinals': 'type-ot-ordn', 'Type/OpenType/Fractions': 'type-ot-frac', 'Type/OpenType/Numerals/Default': 'type-numerals-default', 'Type/OpenType/Numerals/Lining': 'type-numerals-lining', 'Type/OpenType/Numerals/Oldstyle': 'type-numerals-oldstyle', 'Type/OpenType/Numerals/Proportional': 'type-numerals-proportional', 'Type/OpenType/Numerals/Tabular': 'type-numerals-tabular', 'Type/OpenType/Numerals/Proportional Lining': 'type-numerals-prop-lining', 'Type/OpenType/Numerals/Tabular Lining': 'type-numerals-tab-lining', 'Type/OpenType/Numerals/Proportional Oldstyle': 'type-numerals-prop-oldstyle', 'Type/OpenType/Numerals/Tabular Oldstyle': 'type-numerals-tab-oldstyle', 'Type/OpenType/Stylistic Sets/Set 1': 'type-ss-01', 'Type/OpenType/Stylistic Sets/Set 2': 'type-ss-02', 'Type/OpenType/Stylistic Sets/Set 3': 'type-ss-03', 'Type/OpenType/Stylistic Sets/Set 4': 'type-ss-04', 'Type/OpenType/Stylistic Sets/Set 5': 'type-ss-05', 'Type/OpenType/Stylistic Sets/Set 6': 'type-ss-06', 'Type/OpenType/Stylistic Sets/Set 7': 'type-ss-07', 'Type/OpenType/Stylistic Sets/Set 8': 'type-ss-08', 'Type/OpenType/Stylistic Sets/Set 9': 'type-ss-09', 'Type/OpenType/Stylistic Sets/Set 10': 'type-ss-10', 'Type/OpenType/Stylistic Sets/Set 11': 'type-ss-11', 'Type/OpenType/Stylistic Sets/Set 12': 'type-ss-12', 'Type/OpenType/Stylistic Sets/Set 13': 'type-ss-13', 'Type/OpenType/Stylistic Sets/Set 14': 'type-ss-14', 'Type/OpenType/Stylistic Sets/Set 15': 'type-ss-15', 'Type/OpenType/Stylistic Sets/Set 16': 'type-ss-16', 'Type/OpenType/Stylistic Sets/Set 17': 'type-ss-17', 'Type/OpenType/Stylistic Sets/Set 18': 'type-ss-18', 'Type/OpenType/Stylistic Sets/Set 19': 'type-ss-19', 'Type/OpenType/Stylistic Sets/Set 20': 'type-ss-20', 'Type/Anti-Alias/None': 'type-aa-none', 'Type/Anti-Alias/Sharp': 'type-aa-sharp', 'Type/Anti-Alias/Crisp': 'type-aa-crisp', 'Type/Anti-Alias/Strong': 'type-aa-strong', 'Type/Anti-Alias/Smooth': 'type-aa-smooth', 
  'View/Proof Colors': 'view-proof-colors', 'View/Gamut Warning': 'view-gamut-warning', 'View/Proof Setup/Custom…': 'view-proof-custom', 'View/Proof Setup/Working CMYK': 'view-proof-cmyk', 'View/Proof Setup/Working Cyan Plate': 'view-proof-cyan', 'View/Proof Setup/Working Magenta Plate': 'view-proof-magenta', 'View/Proof Setup/Working Yellow Plate': 'view-proof-yellow', 'View/Proof Setup/Working Black Plate': 'view-proof-black', 'View/Proof Setup/Working CMY Plates': 'view-proof-cmy', 'View/Proof Setup/Internet Standard RGB (sRGB)': 'view-proof-srgb', 'View/Proof Setup/Color Blindness - Protanopia-type': 'view-proof-protan', 'View/Proof Setup/Color Blindness - Deuteranopia-type': 'view-proof-deutan',
  'View/Show/Layer Edges': 'view-show-layer-edges', 'View/Show/Slices': 'view-show-slices', 'View/Show/Count': 'view-show-count', 'View/Show/Notes': 'view-show-notes', 'View/Show/Edit Pins': 'view-show-pins', 'View/Show/Mesh': 'view-show-mesh', 'View/Show/All': 'view-show-all', 'View/Show/Canvas Guides': 'view-guides', 'View/Extras': 'view-extras', 'View/Show/Show Extras Options…': 'view-show-extras-options', 'View/Lock Slices': 'view-lock-slices', 'View/Clear Slices': 'view-clear-slices',
  'View/Pattern Preview': 'view-pattern-preview', 'View/Pixel Art Preview': 'view-pixel-art-preview', 'Edit/Search…': 'edit-search',
  'Edit/Preferences/Pen & Tablet…': 'prefs-pen-tablet', 'Edit/Preferences/Interface…': 'prefs-interface', 'Edit/Preferences/Workspace…': 'prefs-workspace', 'Edit/Preferences/Type…': 'prefs-type', 'Edit/Preferences/Cursors…': 'prefs-cursors', 'Edit/Preferences/History Log…': 'prefs-history-log',
  'View/Snap': 'view-snap',
  'View/200%': 'view-zoom200',
  'View/Fit Layer(s) on Screen': 'view-fit-layers',
  'Window/Paths': 'path-panel', 'Window/Workspace/Reset Workspace': 'view-reset-layout', 'Window/Workspace/New Workspace…': 'window-save-workspace',
  'Layer/New/Layer…': 'layer-new', 'Layer/New/Group…': 'layer-group', 'Layer/New/Group from Layers…': 'layer-group', 'Layer/Delete/Layer': 'layer-delete', 'Layer/Quick Export as PNG': 'file-export',
  'Layer/Export As…': 'file-export-as', 'Layer/Group Layers': 'layer-group', 'Layer/Ungroup Layers': 'layer-ungroup', 'Layer/Merge Layers': 'layer-merge-selected', 'Layer/Merge Visible': 'layer-merge-visible',
  'Layer/Flatten Image': 'layer-flatten', 'Layer/Create Clipping Mask': 'layer-clip', 'Layer/Lock Layers…': 'layer-lock', 'Layer/Rasterize/Layer': 'layer-rasterize', 'Layer/Rasterize/Type': 'layer-rasterize', 'Layer/Rasterize/Shape': 'layer-rasterize',
  'Layer/Rasterize/Fill Content': 'layer-rasterize', 'Layer/Rasterize/Layer Style': 'layer-rasterize',
  'Layer/Arrange/Bring to Front': 'layer-arrange-front', 'Layer/Arrange/Bring Forward': 'layer-arrange-forward', 'Layer/Arrange/Send Backward': 'layer-arrange-backward', 'Layer/Arrange/Send to Back': 'layer-arrange-back',
  'Layer/Distribute/Horizontally': 'layer-distribute-h', 'Layer/Distribute/Vertically': 'layer-distribute-v',
  'Layer/Layer Mask/Reveal All': 'layer-mask-reveal', 'Layer/Layer Mask/Hide All': 'layer-mask-hide', 'Layer/Layer Mask/Reveal Selection': 'layer-mask-selection', 'Layer/Layer Mask/Delete': 'layer-mask-delete', 'Layer/Layer Mask/Apply': 'layer-mask-apply',
  'Layer/New Fill Layer/Solid Color…': 'layer-new-fill', 'Layer/New Fill Layer/Gradient…': 'layer-new-fill', 'Layer/New Fill Layer/Pattern…': 'layer-new-fill',
  'Filter/Blur/Blur': 'filter-blur', 'Filter/Blur/Gaussian Blur…': 'filter-blur', 'Filter/Sharpen/Sharpen': 'filter-sharpen', 'Filter/Noise/Reduce Noise…': 'filter-denoise',
  'Filter/Stylize/Find Edges': 'filter-edges', 'Filter/Stylize/Solarize': 'filter-solarize', 'Filter/Stylize/Emboss…': 'filter-emboss', 'Filter/Pixelate/Mosaic…': 'filter-pixelate',
  'Filter/Distort/Ripple…': 'filter-ripple', 'Filter/Distort/Twirl…': 'filter-twirl', 'Filter/Noise/Add Noise…': 'filter-noise',
};
for (const n of ['Drop Shadow…', 'Inner Shadow…', 'Outer Glow…', 'Inner Glow…', 'Bevel & Emboss…', 'Stroke…', 'Satin…', 'Color Overlay…', 'Gradient Overlay…', 'Pattern Overlay…', 'Blending Options…']) ALIASES[`Layer/Layer Style/${n}`] = 'layer-effects';
ALIASES['Type/Panels/Character Panel'] = 'window-character'; ALIASES['Type/Panels/Paragraph Panel'] = 'window-paragraph'; ALIASES['Type/Orientation/Horizontal'] = 'type-orient-horizontal'; ALIASES['Type/Orientation/Vertical'] = 'type-orient-vertical'; ALIASES['Type/Rasterize Type Layer'] = 'layer-rasterize';
ALIASES['Image/Auto Tone'] = 'image-auto-tone'; ALIASES['Image/Auto Contrast'] = 'image-auto-contrast'; ALIASES['Image/Auto Color'] = 'image-auto-color'; ALIASES['Image/Adjustments/Equalize'] = 'image-equalize';
import { FILTER_DEFS } from './filterRegistry.ts';
for (const d of FILTER_DEFS) ALIASES[d.catalog] = `filter-x-${d.id}`;

for (const [d, id] of [['Top Edges', 'top'], ['Vertical Centers', 'centerV'], ['Bottom Edges', 'bottom'], ['Left Edges', 'left'], ['Horizontal Centers', 'centerH'], ['Right Edges', 'right']]) { ALIASES[`Layer/Align/${d}`] = `layer-align-${id.replace('centerH', 'center-h').replace('centerV', 'center-v')}`; ALIASES[`Layer/Distribute/${d}`] = `layer-distribute-${id.replace('centerH', 'center-h').replace('centerV', 'center-v')}`; }
Object.assign(ALIASES, {
  'Layer/Layer Style/Copy Layer Style': 'layer-style-copy', 'Layer/Layer Style/Paste Layer Style': 'layer-style-paste', 'Layer/Layer Style/Clear Layer Style': 'layer-style-clear', 'Layer/Layer Style/Hide All Effects': 'layer-style-hide',
  'Layer/Delete/Hidden Layers': 'layer-delete-hidden', 'Layer/Rename Layer': 'layer-rename', 'Layer/Hide Layers': 'layer-toggle-visibility', 'Layer/Arrange/Reverse': 'layer-arrange-reverse', 'Layer/Rasterize/All Layers': 'layer-rasterize-all',
  'Layer/Layer Mask/Enable Layer Mask': 'layer-mask-toggle', 'Layer/Layer Mask/Hide Selection': 'layer-mask-hide-selection', 'Layer/Layer Mask/From Transparency': 'layer-mask-from-alpha',
  'Layer/Matting/Remove Black Matte': 'matting-remove-black', 'Layer/Matting/Remove White Matte': 'matting-remove-white', 'Layer/Matting/Defringe…': 'matting-defringe',
  'Layer/New/Layer via Copy': 'layer-via-copy', 'Layer/New/Layer via Cut': 'layer-via-cut',
});
Object.assign(ALIASES, { 'Image/Adjustments/Shadows/Highlights…': 'image-shadows-highlights', 'Image/Adjustments/Replace Color…': 'image-replace-color', 'Image/Adjustments/Color Lookup…': 'image-color-lookup', 'Image/Adjustments/Gradient Map…': 'image-adjust-gradmap', 'Layer/New Adjustment Layer/Gradient Map…': 'image-adjust-gradmap' });
const ADJ: [string, string][] = [['Brightness/Contrast…', 'brightness'], ['Levels…', 'levels'], ['Curves…', 'curves'], ['Exposure…', 'exposure'], ['Vibrance…', 'vibrance'], ['Hue/Saturation…', 'hue'], ['Color Balance…', 'balance'],
  ['Black & White…', 'bw'], ['Photo Filter…', 'filter'], ['Channel Mixer…', 'mixer'], ['Invert', 'invert'], ['Invert…', 'invert'], ['Posterize…', 'posterize'], ['Threshold…', 'threshold'], ['Selective Color…', 'selective'], ['Desaturate', 'desaturate']];
for (const [label, k] of ADJ) { ALIASES[`Image/Adjustments/${label}`] = `image-adjust-${k}`; ALIASES[`Layer/New Adjustment Layer/${label}`] = `image-adjust-${k}`; }

/** Same words, different action: these must not be matched by title. */
const NOT_THE_SAME = new Set(['Edit/Preferences/Tools…', 'File/Import/Notes…', 'Edit/Purge/Undo', 'Edit/Preferences/Export…', 'Layer/Vector Mask/Delete', 'Edit/Transform/Flip Horizontal', 'Edit/Transform/Flip Vertical', 'View/Flip Horizontal', 'View/Flip Vertical']);
// Drop alias spellings that have no catalogue row (the same adjustment is spelled differently in two menus).
{ const rowKeys = new Set(CATALOG_DATA.filter((r): r is CatalogRow => r !== '---').map(r => `${r[0]}/${r[1]}`)); for (const k of Object.keys(ALIASES)) if (!rowKeys.has(k)) delete ALIASES[k]; }

const norm = (s: string) => s.toLowerCase().replace(/…/g, '').replace(/[^a-z0-9]/g, '');

/** `titleOf(id)` is the registry's title for a command id; `ids` every registered id. */
export function resolveCatalog(ids: string[], titleOf: (id: string) => string): CatalogItem[] {
  const have = new Set(ids), byTitle = new Map<string, string>();
  for (const id of ids) { const t = norm(titleOf(id)); if (t && !byTitle.has(t)) byTitle.set(t, id); }
  const out: CatalogItem[] = [];
  for (const r of CATALOG_DATA) {
    if (r === '---') { out.push({ path: [], menu: out.length ? out[out.length - 1].menu : '', label: '', shortcut: '', cmd: null, separator: true }); continue; }
    const [path, label, shortcut] = r as CatalogRow, parts = path.split('/'), key = `${path}/${label}`;
    let cmd: string | null = ALIASES[key] && have.has(ALIASES[key]) ? ALIASES[key] : null;
    if (!cmd && !(key in ALIASES) && !NOT_THE_SAME.has(key)) { const auto = byTitle.get(norm(label)); if (auto && !auto.startsWith('tool-')) cmd = auto; }
    out.push({ path: parts, menu: parts[0], label, shortcut, cmd, separator: false, ...(!cmd && NOT_PLANNED[key] ? { notPlanned: NOT_PLANNED[key] } : {}) });
  }
  return out;
}

export function coverage(items: CatalogItem[]): { live: number; total: number; notPlanned: number; menus: MenuCoverage[] } {
  const m = new Map<string, MenuCoverage>(); let live = 0, total = 0, notPlanned = 0;
  for (const it of items) { if (it.separator) continue; const c = m.get(it.menu) ?? { menu: it.menu, live: 0, total: 0, notPlanned: 0 }; c.total++; total++; if (it.cmd) { c.live++; live++; } else if (it.notPlanned) { c.notPlanned++; notPlanned++; } m.set(it.menu, c); }
  return { live, total, notPlanned, menus: [...m.values()] };
}

for (const [row, id] of [['Scale', 'scale'], ['Rotate', 'rotate'], ['Skew', 'skew'], ['Distort', 'distort'], ['Perspective', 'perspective'], ['Warp', 'warp'], ['Rotate 180°', 'rotate-180'], ['Rotate 90° Clockwise', 'rotate-90-cw'], ['Rotate 90° Counter Clockwise', 'rotate-90-ccw'], ['Flip Horizontal', 'flip-h'], ['Flip Vertical', 'flip-v']]) ALIASES[`Edit/Transform/${row}`] = `edit-transform-${id}`;
ALIASES['Edit/Free Transform'] = 'edit-free-transform';
Object.assign(ALIASES, { 'Layer/Smart Objects/Convert to Smart Object': 'layer-smart-object-convert', 'Layer/Smart Objects/Edit Contents': 'layer-smart-object-edit', 'Layer/Smart Objects/Update Modified Content': 'layer-smart-object-update', 'Layer/Smart Objects/Replace Contents…': 'layer-smart-object-replace', 'Layer/Smart Objects/Reset Transform': 'layer-smart-object-reset', 'Layer/Rasterize/Smart Object': 'layer-smart-object-rasterize' });
Object.assign(ALIASES, { 'Edit/Define Brush Preset…': 'edit-define-brush-tip', 'Edit/Content-Aware Scale': 'edit-content-aware-scale', 'Edit/Puppet Warp': 'edit-transform-puppet-warp', 'Edit/Transform/Again': 'edit-transform-again' });

// rows renamed upstream in v0.23.1 (kept in step with the catalogue data)
Object.assign(ALIASES, {
  'Type/Paste Lorem Ipsum': 'type-paste-lorem-ipsum', 'Type/Update All Text Layers': 'type-update-all-text-layers',
  'Edit/Preferences/General…': 'edit-preferences', 'Select/Inverse': 'edit-inverse', 'Layer/Rename Layer…': 'layer-rename',
  'Layer/New/Layer Via Copy': 'layer-via-copy', 'Layer/New/Layer Via Cut': 'layer-via-cut',
  'Filter/Other/High Pass…': 'filter-x-high-pass', 'Filter/Other/Maximum…': 'filter-x-maximum', 'Filter/Other/Minimum…': 'filter-x-minimum', 'Filter/Other/Offset…': 'filter-x-offset',
});

// masks and fill/adjustment layers added in the masking batch
Object.assign(ALIASES, {
  'Layer/New Fill Layer/Solid Color…': 'layer-new-fill-solid', 'Layer/New Fill Layer/Gradient…': 'layer-new-fill-gradient', 'Layer/New Fill Layer/Pattern…': 'layer-new-fill-pattern',
  'Layer/New Adjustment Layer/Color Lookup…': 'layer-new-colorlookup',
  'Layer/Vector Mask/Reveal All': 'layer-vmask-reveal', 'Layer/Vector Mask/Hide All': 'layer-vmask-hide', 'Layer/Vector Mask/Current Path': 'layer-vmask-path',
  'Layer/Vector Mask/Delete': 'layer-vmask-delete', 'Layer/Vector Mask/Enable Vector Mask': 'layer-vmask-toggle', 'Layer/Rasterize/Vector Mask': 'layer-vmask-rasterize',
});

// Phase 1 additions (commandsMore.ts)
Object.assign(ALIASES, {
  'File/Close All': 'file-close-all', 'Layer/Smart Objects/Stack Mode/Entropy': 'layer-stack-entropy', 'Layer/Smart Objects/Stack Mode/Kurtosis': 'layer-stack-kurtosis', 'Layer/Smart Objects/Stack Mode/Mean': 'layer-stack-mean', 'Layer/Smart Objects/Stack Mode/Median': 'layer-stack-median', 'Layer/Smart Objects/Stack Mode/Range': 'layer-stack-range', 'Layer/Smart Objects/Stack Mode/Skewness': 'layer-stack-skewness', 'Layer/Smart Objects/Stack Mode/Standard Deviation': 'layer-stack-stddev', 'Layer/Smart Objects/Stack Mode/Summation': 'layer-stack-summation', 'Layer/Smart Objects/Stack Mode/Variance': 'layer-stack-variance', 'Layer/Smart Objects/Stack Mode/Maximum': 'layer-stack-maximum', 'Layer/Smart Objects/Stack Mode/Minimum': 'layer-stack-minimum', 'Layer/Combine Shapes/Unite Shapes': 'layer-combine-unite', 'Layer/Combine Shapes/Subtract Front Shape': 'layer-combine-subtract-front', 'Layer/Combine Shapes/Unite Shapes at Overlap': 'layer-combine-intersect', 'Layer/Combine Shapes/Subtract Shapes at Overlap': 'layer-combine-exclude', 'File/Scripts/Flatten All Layer Effects': 'script-flatten-all-effects', 'Layer/Layer Style/Create Layer': 'layer-style-create-layer', 'Layer/Link Layers': 'layer-link', 'Layer/Select Linked Layers': 'layer-select-linked', 'Layer/Smart Objects/New Smart Object via Copy': 'layer-smart-object-new-copy', 'Layer/Smart Objects/Export Contents…': 'layer-smart-object-export', 'Layer/Smart Objects/Convert to Layers': 'layer-smart-object-to-layers', 'Filter/Last Filter': 'filter-last', 'Filter/Filter Gallery…': 'filter-gallery', 'Filter/Liquify…': 'filter-liquify', 'Filter/Distort/Displace…': 'filter-displace', 'Filter/Convert for Smart Filters': 'layer-smart-object-convert', 'File/Close Others': 'file-close-others', 'File/Scripts/Delete All Empty Layers': 'script-delete-empty-layers', 'File/Scripts/Flatten All Masks': 'script-flatten-all-masks', 'File/File Info…': 'image-metadata', 'Layer/Smart Objects/Rasterize': 'layer-smart-object-rasterize',
  'Edit/Toggle Last State': 'edit-toggle-last-state', 'Edit/Fade…': 'edit-fade', 'Edit/Purge/Undo': 'edit-purge-undo', 'Edit/Purge/Histories': 'edit-purge-histories', 'Edit/Purge/All': 'edit-purge-all',
  'Edit/Find and Replace Text…': 'edit-find-replace-text',
  'Image/Trim…': 'image-trim', 'Edit/Check Spelling…': 'edit-check-spelling', 'File/Generate/Image Assets': 'file-generate-image-assets', 'Image/Analysis/Select Data Points…': 'image-analysis-select-data-points', 'Image/Crop': 'image-crop', 'Image/Reveal All': 'image-reveal-all', 'Image/Duplicate…': 'image-duplicate', 'Image/Apply Image…': 'image-apply-image', 'Image/Calculations…': 'image-calculations', 'Edit/Paste Special/Paste Into': 'edit-paste-into', 'Edit/Paste Special/Paste Outside': 'edit-paste-outside', 'File/Automate/Crop and Straighten Photos': 'file-automate-crop-straighten', 'Edit/Auto-Align Layers…': 'edit-auto-align-layers', 'Edit/Auto-Blend Layers…': 'edit-auto-blend-layers', 'Image/Mode/Bitmap': 'image-mode-bitmap', 'Image/Mode/Duotone': 'image-mode-duotone', 'Image/Mode/Indexed Color': 'image-mode-indexed', 'Image/Analysis/Ruler Tool': 'image-analysis-ruler-tool', 'Image/Analysis/Count Tool': 'image-analysis-count-tool', 'Image/Analysis/Set Measurement Scale…': 'image-analysis-set-scale', 'Image/Analysis/Record Measurements': 'image-analysis-record', 'Image/Analysis/Place Scale Marker…': 'image-analysis-scale-marker', 'Window/Measurement Log': 'window-measurement-log', 'Window/Layer Comps': 'window-layer-comps', 'File/Export/Layer Comps to Files…': 'file-export-layer-comps', 'File/Print…': 'file-print', 'File/Revert': 'file-revert', 'Layer/Matting/Color Decontaminate…': 'layer-matting-decontaminate', 'Layer/Smart Filter/Disable Filter Mask': 'layer-smart-filter-mask-toggle', 'Layer/Layer Content Options…': 'layer-content-options', 'File/Open As…': 'file-open', 'Layer/New Layer Based Slice': 'layer-new-layer-based-slice', 'File/Export/Export Preferences…': 'file-export-as', 'File/Open as Smart Object…': 'file-open-as-smart-object', 'File/Export/Save for Web (Legacy)…': 'file-export-as', 'Edit/Content-Aware Fill…': 'ai-generative-fill', 'Type/Panels/Character Styles Panel': 'window-character-styles', 'Window/Character Styles': 'window-character-styles', 'Type/Panels/Paragraph Styles Panel': 'window-paragraph-styles', 'Window/Paragraph Styles': 'window-paragraph-styles', 'Type/Panels/Glyphs Panel': 'window-glyphs', 'Window/Glyphs': 'window-glyphs', 'Type/Save Default Type Styles': 'type-save-default-type-styles', 'Type/Load Default Type Styles': 'type-load-default-type-styles', 'Type/Replace All Missing Fonts': 'type-replace-all-missing-fonts', 'Type/Resolve Missing Fonts…': 'type-resolve-missing-fonts', 'Type/Font Preview Size/Small': 'type-font-preview-small', 'Type/Font Preview Size/Medium': 'type-font-preview-medium', 'Type/Font Preview Size/Large': 'type-font-preview-large', 'Type/Font Preview Size/Extra Large': 'type-font-preview-xl', 'Type/Font Preview Size/Huge': 'type-font-preview-huge', 'Type/Warp Text…': 'type-warp-text', 'Type/Convert to Point Text': 'type-convert-to-point-text', 'Type/Convert to Paragraph Text': 'type-convert-to-paragraph-text', 'Type/Create Work Path': 'type-create-work-path', 'Type/Convert to Shape': 'type-convert-to-shape', 'Select/Convert to Shape': 'select-convert-to-shape', 'File/Automate/Fit Image…': 'file-automate-fit-image', 'File/Export/Layers to Files…': 'file-export-layers-to-files', 'File/Scripts/Image Processor…': 'file-scripts-image-processor', 'File/Automate/Batch…': 'file-automate-batch', 'File/Automate/Contact Sheet II…': 'file-automate-contact-sheet', 'File/Scripts/Load Files into Stack…': 'file-scripts-load-stack', 'File/Scripts/Statistics…': 'file-scripts-statistics', 'Image/Variables/Define…': 'image-variables-define', 'Image/Variables/Data Sets…': 'image-data-sets', 'Image/Apply Data Set…': 'image-apply-data-set', 'File/Export/Data Sets as Files…': 'file-export-data-sets', 'File/Import/Variable Data Sets…': 'image-data-sets', 'Edit/Define Custom Shape…': 'edit-define-custom-shape', 'Image/Adjustments/Match Color…': 'image-match-color', 'Image/Adjustments/HDR Toning…': 'image-hdr-toning',
  'Layer/New/Layer from Background…': 'layer-from-background', 'Layer/Copy CSS': 'layer-copy-css', 'Layer/Layer Style/Global Light…': 'layer-style-global-light', 'Layer/Layer Style/Scale Effects…': 'layer-style-scale-effects',
  'Select/All Layers': 'select-all-layers', 'Select/Deselect Layers': 'select-deselect-layers', 'Select/Find Layers': 'select-find-layers', 'Select/Isolate Layers': 'select-isolate-layers', 'Select/Focus Area…': 'select-focus-area', 'Select/Transform Selection': 'select-transform',
});

Object.assign(ALIASES, {
  'Layer/Mask All Objects': 'layer-mask-all-objects', 'Layer/Layer Mask/Link Layer Mask': 'layer-mask-link-toggle',
  'Layer/Smart Filter/Disable Smart Filters': 'layer-smart-disable', 'Layer/Smart Filter/Delete Filter Mask': 'layer-smart-mask-delete', 'Layer/Smart Filter/Clear Smart Filters': 'layer-smart-clear',
});
