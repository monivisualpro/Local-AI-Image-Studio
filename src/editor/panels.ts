/** Dockable panels and workspaces. Pure data + helpers so the layout rules are unit tested. */
import { cleanFloats, type FloatPanel } from './floatPanels.ts';
export type DockId = 'a' | 'b';
export interface PanelDef { id: string; title: string; dock: DockId; note?: string }

/** Every panel the editor has. Dock a = Layers column, dock b = AI / Properties column. */
export const PANELS: PanelDef[] = [
  { id: 'layers', title: 'Layers', dock: 'a' }, { id: 'channels', title: 'Channels', dock: 'a' }, { id: 'paths', title: 'Paths', dock: 'a' }, { id: 'masks', title: 'Masks', dock: 'a' },
  { id: 'info', title: 'Info', dock: 'a' }, { id: 'navigator', title: 'Navigator', dock: 'a' }, { id: 'histogram', title: 'Histogram', dock: 'a' },
  { id: 'tools', title: 'AI Tools', dock: 'b' }, { id: 'properties', title: 'Properties', dock: 'b' }, { id: 'adjustments', title: 'Adjustments', dock: 'b' },
  { id: 'color', title: 'Color', dock: 'b' }, { id: 'swatches', title: 'Swatches', dock: 'b' }, { id: 'brushes', title: 'Brushes', dock: 'b' },
  { id: 'depth', title: 'Depth Map', dock: 'b' }, { id: 'clonesource', title: 'Clone Source', dock: 'b' }, { id: 'brushsettings', title: 'Brush Settings', dock: 'b' }, { id: 'character', title: 'Character', dock: 'b' }, { id: 'paragraph', title: 'Paragraph', dock: 'b' }, { id: 'charstyles', title: 'Character Styles', dock: 'b' }, { id: 'parastyles', title: 'Paragraph Styles', dock: 'b' }, { id: 'glyphs', title: 'Glyphs', dock: 'b' }, { id: 'patterns', title: 'Patterns', dock: 'b' }, { id: 'shapes', title: 'Shapes', dock: 'b' }, { id: 'toolpresets', title: 'Tool Presets', dock: 'b' }, { id: 'gradients', title: 'Gradients', dock: 'b' }, { id: 'notes', title: 'Notes', dock: 'b' }, { id: 'layerstyles', title: 'Styles', dock: 'b' }, { id: 'export', title: 'Export', dock: 'b' },
];
export const panelById = (id: string) => PANELS.find(p => p.id === id);
export const isPanelId = (v: unknown): v is string => typeof v === 'string' && PANELS.some(p => p.id === v);

export interface Layout { hidden: string[]; dock: Record<string, DockId>; layersDock: boolean; aiDock: boolean; bottomDock: boolean; layersTab: string; aiTab: string; floating?: FloatPanel[] }
export const DEFAULT_LAYOUT: Layout = { hidden: ['masks', 'swatches', 'brushes', 'export', 'navigator', 'histogram', 'depth', 'clonesource', 'brushsettings', 'character', 'paragraph', 'charstyles', 'parastyles', 'glyphs', 'patterns', 'shapes', 'toolpresets', 'gradients', 'notes', 'layerstyles'], dock: {}, layersDock: true, aiDock: true, bottomDock: true, layersTab: 'layers', aiTab: 'tools' };

/** Panels shown in a dock, in registry order. */
export function panelsIn(layout: Pick<Layout, 'hidden' | 'dock'>, dock: DockId): PanelDef[] {
  return PANELS.filter(p => (layout.dock[p.id] ?? p.dock) === dock && !layout.hidden.includes(p.id));
}
/** Layout with one panel shown and made the active tab of its dock (opens the dock if needed). */
export function showPanel(l: Layout, id: string): Layout {
  const p = panelById(id); if (!p) return l;
  const dock = l.dock[id] ?? p.dock;
  return { ...l, hidden: l.hidden.filter(h => h !== id), ...(dock === 'a' ? { layersDock: true, layersTab: id } : { aiDock: true, aiTab: id }) };
}
export function hidePanel(l: Layout, id: string): Layout {
  if (!panelById(id) || l.hidden.includes(id)) return l;
  const hidden = [...l.hidden, id], next = { ...l, hidden };
  // never leave a dock with an active tab that is hidden
  for (const dock of ['a', 'b'] as DockId[]) {
    const tabKey = dock === 'a' ? 'layersTab' : 'aiTab', left = panelsIn(next, dock);
    if (!left.some(p => p.id === next[tabKey]) && left[0]) next[tabKey] = left[0].id;
  }
  return next;
}
export function movePanel(l: Layout, id: string, dock: DockId): Layout {
  if (!panelById(id)) return l;
  const next: Layout = { ...l, dock: { ...l.dock, [id]: dock } };
  for (const d of ['a', 'b'] as DockId[]) { const key = d === 'a' ? 'layersTab' : 'aiTab', left = panelsIn(next, d); if (!left.some(p => p.id === next[key]) && left[0]) next[key] = left[0].id; }
  return showPanel(next, id);
}

export interface Workspace { name: string; layout: Layout; builtin?: boolean }
const L = (over: Partial<Layout>): Layout => ({ ...DEFAULT_LAYOUT, ...over });
export const BUILTIN_WORKSPACES: Workspace[] = [
  { name: 'Essentials', builtin: true, layout: L({}) },
  { name: 'Painting', builtin: true, layout: L({ hidden: ['masks', 'info', 'navigator', 'histogram', 'depth', 'export', 'paths', 'clonesource'], aiTab: 'brushes', layersTab: 'layers' }) },
  { name: 'Photography', builtin: true, layout: L({ hidden: ['masks', 'paths', 'swatches', 'brushes', 'depth', 'export', 'clonesource', 'brushsettings', 'character', 'paragraph', 'charstyles', 'parastyles', 'glyphs', 'patterns', 'shapes', 'toolpresets', 'gradients', 'notes', 'layerstyles'], aiTab: 'adjustments', layersTab: 'histogram' }) },
  { name: 'Pixel Art', builtin: true, layout: L({ hidden: ['masks', 'info', 'histogram', 'depth', 'export', 'paths', 'clonesource', 'charstyles', 'parastyles', 'glyphs', 'patterns', 'shapes', 'toolpresets', 'gradients', 'notes', 'layerstyles'], aiTab: 'brushes', layersTab: 'layers' }) },
  { name: 'Graphic and Web', builtin: true, layout: L({ hidden: ['masks', 'histogram', 'depth', 'brushes', 'brushsettings', 'clonesource'], aiTab: 'tools', layersTab: 'layers' }) },
  { name: 'AI & Depth', builtin: true, layout: L({ hidden: ['masks', 'paths', 'swatches', 'brushes', 'export', 'info', 'clonesource', 'brushsettings', 'character', 'paragraph', 'charstyles', 'parastyles', 'glyphs', 'patterns', 'shapes', 'toolpresets', 'gradients', 'notes', 'layerstyles'], aiTab: 'depth', layersTab: 'layers' }) },
];

/** Accepts only known shapes from saved data. */
export function sanitizeLayout(raw: unknown): Partial<Layout> {
  const out: Partial<Layout> = {}; if (!raw || typeof raw !== 'object') return out;
  const r = raw as Record<string, unknown>;
  if (Array.isArray(r.hidden)) out.hidden = r.hidden.filter(isPanelId);
  if (r.dock && typeof r.dock === 'object') out.dock = Object.fromEntries(Object.entries(r.dock as Record<string, unknown>).filter(([k, v]) => isPanelId(k) && (v === 'a' || v === 'b'))) as Record<string, DockId>;
  for (const k of ['layersDock', 'aiDock', 'bottomDock'] as const) if (typeof r[k] === 'boolean') out[k] = r[k] as boolean;
  if (isPanelId(r.layersTab)) out.layersTab = r.layersTab;
  if (isPanelId(r.aiTab)) out.aiTab = r.aiTab;
  if (Array.isArray(r.floating)) out.floating = cleanFloats(r.floating, isPanelId);
  return out;
}
