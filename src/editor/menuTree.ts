/**
 * The editor's menu bar as a tree: menu -> submenu -> sub-submenu (up to three levels), laid out like the classic menus.
 * Built from the menu catalogue (src/editor/menuCatalogData.ts) so every command that exists is reachable at the place
 * where an experienced user looks for it. Catalogue entries with no working command are left out of the menus (Edit > Search
 * still lists them with the reason). Commands that have no counterpart in other editors (this app's own) are placed by EXTRA_PLACEMENT.
 */
import type { CatalogItem } from './menuCatalog.ts';

export interface MenuNode { label: string; cmd?: string; shortcut?: string; children?: MenuNode[]; separator?: boolean }

/** command id -> "Menu/Submenu/Sub-submenu" where it is listed (items are added at the end of that submenu). */
export const EXTRA_PLACEMENT: Record<string, string> = {
  'file-open-project': 'File', 'file-open-psd': 'File', 'file-open-tiff': 'File', 'file-open-recent': 'File', 'file-save-gallery': 'File', 'file-send-design': 'File',
  'file-import-gallery': 'File/Import',
  'file-export-jpg': 'File/Export', 'file-export-psd': 'File/Export', 'file-export-tiff': 'File/Export', 'file-export-bmp': 'File/Export', 'file-export-svg': 'File/Export', 'file-export-gif': 'File/Export', 'file-export-pdf': 'File/Export', 'file-export-slices': 'File/Export', 'file-clear-slices': 'File/Export',
  'edit-step-backward': 'Edit', 'edit-step-forward': 'Edit',
  'edit-transform-skew-numeric': 'Edit/Transform', 'edit-transform-distort-numeric': 'Edit/Transform', 'edit-transform-perspective-numeric': 'Edit/Transform', 'edit-transform-mesh-warp': 'Edit/Transform',
  'image-adjustments': 'Image/Adjustments', 'image-mode': 'Image/Mode', 'tool-crop': 'Image',
  'layer-new-adjust': 'Layer/New Adjustment Layer', 'layer-merge-down': 'Layer',
  'layer-mask-invert': 'Layer/Layer Mask', 'layer-mask-link': 'Layer/Layer Mask', 'layer-mask-unlink': 'Layer/Layer Mask', 'layer-mask-edit': 'Layer/Layer Mask', 'layer-mask-edit-pixels': 'Layer/Layer Mask',
  'layer-mask-fill-black': 'Layer/Layer Mask', 'layer-mask-fill-white': 'Layer/Layer Mask', 'layer-mask-fill-fg': 'Layer/Layer Mask', 'layer-mask-fill-bg': 'Layer/Layer Mask',
  'layer-smart-on': 'Layer/Smart Filter', 'layer-smart-apply': 'Layer/Smart Filter', 'layer-smart-mask-add': 'Layer/Smart Filter', 'layer-smart-mask-sel': 'Layer/Smart Filter',
  'layer-vmask-edit-canvas': 'Layer/Vector Mask', 'layer-vmask-edit': 'Layer/Vector Mask', 'layer-blend-if': 'Layer/Layer Style',
  'layer-match-colors': 'Layer/Blend In', 'layer-blend-edges': 'Layer/Blend In', 'layer-shadow-contact': 'Layer/Blend In', 'layer-shadow-soft': 'Layer/Blend In', 'layer-shadow-long': 'Layer/Blend In',
  'type-edit-text': 'Type',
  'select-layer-pixels': 'Select',
  'tool-pen': 'Layer/Paths', 'tool-pen-add': 'Layer/Paths', 'tool-pen-delete': 'Layer/Paths', 'tool-pen-convert': 'Layer/Paths', 'tool-pathsel': 'Layer/Paths', 'tool-direct': 'Layer/Paths',
  'path-new': 'Layer/Paths', 'path-delete': 'Layer/Paths', 'path-fill': 'Layer/Paths', 'path-stroke': 'Layer/Paths', 'path-make-selection': 'Layer/Paths', 'path-from-selection': 'Layer/Paths',
  'filter-x-radial-zoom': 'Filter/Blur', 'filter-x-seamless': 'Filter/Other',
  'filter-blur-strong': 'Filter/Quick Effects', 'filter-sepia': 'Filter/Quick Effects', 'filter-vignette': 'Filter/Quick Effects',
  'filter-enhance': 'Filter/AI Filters', 'ai-remove-background': 'Filter/AI Filters', 'filter-ai-depth': 'Filter/AI Filters', 'filter-depth-blur': 'Filter/AI Filters', 'filter-depth-fog': 'Filter/AI Filters', 'filter-depth-grade': 'Filter/AI Filters',
  'view-fullscreen': 'View/Screen Mode', 'view-theme-navy': 'View/Theme', 'view-theme-darkgrey': 'View/Theme', 'view-theme-midgrey': 'View/Theme', 'view-theme-lightgrey': 'View/Theme',
  'window-masks': 'Window', 'window-ai-assistant': 'Window', 'window-depth': 'Window', 'window-export': 'Window',
  'window-toggle-panels': 'Window/Workspace', 'window-manage-panels': 'Window/Workspace', 'window-switch-workspace': 'Window/Workspace', 'window-panels-to-icons': 'Window/Workspace', 'window-dock-all-floating': 'Window/Workspace',
  'window-arrange': 'Window/Arrange', 'window-float-layers': 'Window/Arrange', 'window-detach-layers': 'Window/Arrange',
};

const SEP: MenuNode = { label: '', separator: true };
const node = (label: string): MenuNode => ({ label, children: [] });

function child(parent: MenuNode, label: string): MenuNode {
  let c = parent.children!.find(x => x.children && x.label === label);
  if (!c) { c = node(label); parent.children!.push(c); }
  return c;
}
/** Remove leading, trailing and doubled separators and empty submenus. */
export function tidy(list: MenuNode[]): MenuNode[] {
  const out: MenuNode[] = [];
  for (const n of list) {
    if (n.separator) { if (out.length && !out[out.length - 1].separator) out.push(n); continue; }
    if (n.children) { const kids = tidy(n.children); if (kids.length) out.push({ ...n, children: kids }); continue; }
    out.push(n);
  }
  while (out.length && out[out.length - 1].separator) out.pop();
  return out;
}
/**
 * @param items resolved catalogue rows (`resolveCatalog`)
 * @param have  ids of the commands that exist (registry.allIds())
 * @param titleOf title of a command id (for entries placed by EXTRA_PLACEMENT)
 * @param order top-level menu order
 */
export function buildMenuTree(items: CatalogItem[], have: Set<string>, titleOf: (id: string) => string, order: string[]): MenuNode[] {
  const root = node('root'), used = new Set<string>();
  let lastBox: MenuNode | null = null;
  for (const it of items) {
    if (it.separator) { if (lastBox) lastBox.children!.push(SEP); continue; }
    let box = child(root, it.path[0]);
    for (const p of it.path.slice(1)) box = child(box, p);
    lastBox = box;
    if (!it.cmd) continue;
    box.children!.push({ label: it.label, cmd: it.cmd, shortcut: it.shortcut });
    used.add(it.cmd);
  }
  for (const [id, where] of Object.entries(EXTRA_PLACEMENT)) {
    if (!have.has(id) || used.has(id)) continue;
    let box = root; for (const p of where.split('/')) box = child(box, p);
    if (box.children!.length && !box.children![box.children!.length - 1].separator && !box.children!.some(c => c.cmd && EXTRA_PLACEMENT[c.cmd] === where)) box.children!.push(SEP);
    box.children!.push({ label: titleOf(id).replace(/…$/, '…'), cmd: id });
    used.add(id);
  }
  const rank = (l: string) => { const i = order.indexOf(l); return i < 0 ? 999 : i; };
  return tidy(root.children!.slice().sort((a, b) => rank(a.label) - rank(b.label)));
}
/** Every command id in a tree (for tests). */
export function treeIds(list: MenuNode[]): string[] { return list.flatMap(n => (n.children ? treeIds(n.children) : n.cmd ? [n.cmd] : [])); }
/** Deepest nesting: a top-level menu is level 1. */
export function treeDepth(list: MenuNode[]): number { return list.reduce((m, n) => Math.max(m, n.children ? 1 + treeDepth(n.children) : 1), 0); }
