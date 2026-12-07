/**
 * Editor workspace UI state: which docks are open, rulers/grid, panel widths, active tabs, dialogs.
 * One small external store so that menu commands, shortcuts and React components all share the same
 * switches (before this, View ▸ Rulers and Window ▸ Layers were empty stubs).
 * Pure module: no React import, localStorage access is guarded, so it is unit-testable in Node.
 */

import { bringToFront, cleanFloats, dockPanelBack, floatPanel, setDetached, updateFloat, type FloatPanel } from './floatPanels.ts';
import { DEFAULT_LAYOUT, BUILTIN_WORKSPACES, hidePanel, movePanel, showPanel, sanitizeLayout, isPanelId, type DockId, type Layout, type Workspace } from './panels.ts';

export type AiTab = string;
export type LayersTab = string;   // a panel id from panels.ts
export type BottomTab = 'history' | 'actions';
export type AiSection = 'prompt' | 'background' | 'blend' | 'fill' | 'removebg' | 'select' | 'inpaint' | 'outpaint' | 'i2i' | 'refedit' | 'enhance';

/** A small "enter a few values" dialog (Electron has no window.prompt). */
export interface AskField { id: string; label: string; value: number | string; min?: number; max?: number; step?: number; options?: [string, string][] }
export interface AskSpec { title: string; note?: string; okLabel?: string; fields: AskField[]; onOk: (v: Record<string, number | string>) => void }

export interface UiState {
  ask: AskSpec | null;
  layersDock: boolean;       // Layers / Channels + Properties column
  aiDock: boolean;           // AI Tools / Properties column
  bottomDock: boolean;       // filmstrip + History / Actions
  taskBar: boolean;          // floating contextual bar
  rulers: boolean;
  grid: boolean;
  guides: boolean;
  snap: boolean;             // snap moves to guides, grid and edges
  selEdges: boolean;         // show marching ants
  aiW: number;               // px
  layersW: number;           // px
  layersSplit: string | null; aiSplit: string | null;   // second panel shown under the active one in each dock
  layersSplitH: number; aiSplitH: number;                // height of the lower panel (px)
  aiTab: AiTab;
  layersTab: LayersTab;
  bottomTab: BottomTab;
  aiSection: AiSection | null;   // card to open (and scroll to) in the AI Tools dock
  hiddenPanels: string[];        // panel ids that are closed
  collapsed: string[];           // dock areas folded down to their tab strip: 'a', 'b', 'a2', 'b2' (the lower panel of each dock)
  panelDock: Record<string, DockId>;   // panels moved to the other dock
  floating: FloatPanel[];        // panels taken out of the docks and shown as windows (last = on top)
  iconDock: string[];
  panelsLocked: boolean;         // Lock Workspace: panels cannot be dragged, floated or moved            // docks shown as a thin icon strip: 'a', 'b'
  toolsWide: boolean;            // toolbar in two columns (false: one column)
  toolsVisible: boolean;         // Window > Tools: the toolbox on the left
  optionsVisible: boolean;       // Window > Options: the tool settings in the top bar
  dockStack: boolean;            // true: every panel is a collapsible section (classic); false: tabs
  openPanels: string[];          // panels whose section is expanded in stack mode
  workspace: string;
  workspaces: Workspace[];       // saved by the user
  depthFx: string | null;        // depth effect the Depth Map panel should preselect
  dialog: string | null;         // name of the open dialog
  promptTick: number;            // bumps when something asks the prompt box to take focus
}

export const WIDTH_LIMITS = { aiW: [200, 900], layersW: [180, 800] } as const;
const KEY = 'ai-image-studio.workspace.v1';
const PERSISTED: (keyof UiState)[] = ['floating', 'iconDock', 'panelsLocked', 'layersDock', 'aiDock', 'bottomDock', 'taskBar', 'rulers', 'grid', 'guides', 'snap', 'selEdges', 'toolsVisible', 'optionsVisible', 'aiW', 'layersW', 'layersSplit', 'aiSplit', 'layersSplitH', 'aiSplitH', 'aiTab', 'layersTab', 'bottomTab', 'hiddenPanels', 'collapsed', 'panelDock', 'dockStack', 'toolsWide', 'openPanels', 'workspace', 'workspaces'];

const DEFAULTS: UiState = {
  ask: null,  layersDock: true, aiDock: true, bottomDock: true, taskBar: true, rulers: false, grid: false, guides: true, snap: true, selEdges: true,
  aiW: 300, layersW: 270, layersSplit: null, aiSplit: null, layersSplitH: 240, aiSplitH: 240, aiTab: 'tools', layersTab: 'layers', hiddenPanels: DEFAULT_LAYOUT.hidden, collapsed: [], panelDock: {}, floating: [], iconDock: [], panelsLocked: false, dockStack: true, toolsWide: false, toolsVisible: true, optionsVisible: true, openPanels: ['layers', 'tools'], workspace: 'Essentials', workspaces: [], bottomTab: 'history', aiSection: null, depthFx: null, dialog: null, promptTick: 0,
};

const clamp = (v: number, [lo, hi]: readonly [number, number]) => Math.max(lo, Math.min(hi, Math.round(v)));

/** Accepts only known keys with the right type; anything else in saved data is ignored. */
export function sanitize(raw: unknown): Partial<UiState> {
  const out: Record<string, unknown> = {};
  if (!raw || typeof raw !== 'object') return out;
  const r = raw as Record<string, unknown>;
  for (const k of PERSISTED) {
    const v = r[k], d = DEFAULTS[k];
    if (typeof d === 'boolean' && typeof v === 'boolean') out[k] = v;
    else if (k === 'aiW' && typeof v === 'number' && Number.isFinite(v)) out[k] = clamp(v, WIDTH_LIMITS.aiW);
    else if (k === 'layersW' && typeof v === 'number' && Number.isFinite(v)) out[k] = clamp(v, WIDTH_LIMITS.layersW);
    else if ((k === 'layersSplit' || k === 'aiSplit') && (v === null || isPanelId(v))) out[k] = v as string | null;
    else if ((k === 'layersSplitH' || k === 'aiSplitH') && typeof v === 'number' && Number.isFinite(v)) out[k] = Math.min(1200, Math.max(90, v));
    else if ((k === 'aiTab' || k === 'layersTab') && isPanelId(v)) out[k] = v;
    else if (k === 'collapsed' && Array.isArray(v)) out[k] = v.filter(x => x === 'a' || x === 'b' || x === 'a2' || x === 'b2' || x === 'bottom');
    else if (k === 'floating') out[k] = cleanFloats(v, isPanelId);
    else if (k === 'iconDock' && Array.isArray(v)) out[k] = v.filter(x => x === 'a' || x === 'b');
    else if (k === 'hiddenPanels' && Array.isArray(v)) out[k] = v.filter(isPanelId);
    else if (k === 'panelDock' && v && typeof v === 'object') out[k] = Object.fromEntries(Object.entries(v as Record<string, unknown>).filter(([a, b]) => isPanelId(a) && (b === 'a' || b === 'b'))) as Record<string, DockId>;
    else if (k === 'workspace' && typeof v === 'string' && v.length < 60) out[k] = v;
    else if (k === 'workspaces' && Array.isArray(v)) out[k] = v.filter(w => w && typeof w.name === 'string' && w.name.length < 60).map(w => ({ name: String(w.name), layout: { ...DEFAULT_LAYOUT, ...sanitizeLayout(w.layout) } })).slice(0, 12);
    else if (k === 'toolsWide' || k === 'toolsVisible' || k === 'optionsVisible') { if (typeof v === 'boolean') out[k] = v; }
    else if (k === 'dockStack') { if (typeof v === 'boolean') out[k] = v; }
    else if (k === 'openPanels' && Array.isArray(v)) out[k] = v.filter(isPanelId);
    else if (k === 'bottomTab' && (v === 'history' || v === 'actions')) out[k] = v;
  }
  return out as Partial<UiState>;
}

type Listener = () => void;
type Storage = { getItem(k: string): string | null; setItem(k: string, v: string): void };

export class WorkspaceUi {
  private state: UiState;
  private listeners = new Set<Listener>();
  private handlers = new Map<string, () => void>();
  private storage: Storage | null;
  constructor(storage: Storage | null = null) {
    this.storage = storage;
    let saved: Partial<UiState> = {};
    try { const t = storage?.getItem(KEY); if (t) saved = sanitize(JSON.parse(t)); } catch { /* corrupt or blocked storage: use defaults */ }
    this.state = { ...DEFAULTS, ...saved };
  }
  get = (): UiState => this.state;
  subscribe = (fn: Listener) => { this.listeners.add(fn); return () => { this.listeners.delete(fn); }; };

  set(patch: Partial<UiState>) {
    const next = { ...this.state, ...patch };
    next.aiW = clamp(next.aiW, WIDTH_LIMITS.aiW); next.layersW = clamp(next.layersW, WIDTH_LIMITS.layersW);
    this.state = next;
    try { const o: Record<string, unknown> = {}; for (const k of PERSISTED) o[k] = next[k]; this.storage?.setItem(KEY, JSON.stringify(o)); } catch { /* storage full or blocked */ }
    this.listeners.forEach(f => f());
  }
  toggle(k: 'layersDock' | 'aiDock' | 'bottomDock' | 'taskBar' | 'rulers' | 'grid' | 'guides' | 'snap' | 'selEdges') { this.set({ [k]: !this.state[k] } as Partial<UiState>); }
  resetLayout() { this.set({ toolsVisible: true, optionsVisible: true, collapsed: [], floating: [], iconDock: [], layersDock: true, aiDock: true, bottomDock: true, aiW: DEFAULTS.aiW, layersW: DEFAULTS.layersW, hiddenPanels: DEFAULT_LAYOUT.hidden, panelDock: {}, layersTab: 'layers', aiTab: 'tools', workspace: 'Essentials' }); }
  /* panels and workspaces */
  private layout(): Layout { const s = this.state; return { hidden: s.hiddenPanels, dock: s.panelDock, layersDock: s.layersDock, aiDock: s.aiDock, bottomDock: s.bottomDock, layersTab: s.layersTab, aiTab: s.aiTab, floating: s.floating.map(f => ({ ...f, detached: false })) }; }
  private applyLayout(l: Layout) { this.set({ hiddenPanels: l.hidden, panelDock: l.dock, layersDock: l.layersDock, aiDock: l.aiDock, bottomDock: l.bottomDock, layersTab: l.layersTab, aiTab: l.aiTab, floating: l.floating ?? [] }); this.reveal(l.layersTab); this.reveal(l.aiTab); }
  isPanelVisible(id: string) { return !this.state.hiddenPanels.includes(id); }
  /** Show a panel and make it the active tab of its dock. */
  openPanel(id: string) { this.applyLayout(showPanel(this.layout(), id)); this.reveal(id); }
  togglePanelOpen(id: string) { const o = this.get().openPanels; this.set({ openPanels: o.includes(id) ? o.filter(x => x !== id) : [...o, id] }); }
  private reveal(id: string) { if (!this.get().openPanels.includes(id)) this.set({ openPanels: [...this.get().openPanels, id] }); }
  toggleCollapsed(key: 'a' | 'b' | 'a2' | 'b2' | 'bottom') { const c = this.get().collapsed; this.set({ collapsed: c.includes(key) ? c.filter(x => x !== key) : [...c, key] }); }
  togglePanel(id: string) { this.applyLayout(this.isPanelVisible(id) ? hidePanel(this.layout(), id) : showPanel(this.layout(), id)); }
  /* floating panels */
  private vp() { return { w: typeof window === 'undefined' ? 1280 : window.innerWidth, h: typeof window === 'undefined' ? 720 : window.innerHeight }; }
  /** Takes a panel out of its dock and shows it as a window at (x, y). */
  floatPanelAt(id: string, x: number, y: number) { if (!isPanelId(id)) return; const v = this.vp(); this.set({ floating: floatPanel(this.state.floating, id, { x, y }, v.w, v.h), hiddenPanels: this.state.hiddenPanels.filter(h => h !== id) }); }
  /** Puts a floating panel back in a dock (its own dock unless one is given). */
  dockFloating(id: string, dock?: DockId) { this.set({ floating: dockPanelBack(this.state.floating, id) }); if (dock) this.movePanelTo(id, dock); else this.openPanel(id); }
  moveFloat(id: string, patch: { x?: number; y?: number; w?: number; h?: number }) { const v = this.vp(); this.set({ floating: updateFloat(this.state.floating, id, patch, v.w, v.h) }); }
  raiseFloat(id: string) { const n = bringToFront(this.state.floating, id); if (n !== this.state.floating) this.set({ floating: n }); }
  setDetached(id: string, on: boolean) { this.set({ floating: setDetached(this.state.floating, id, on) }); }
  closeFloat(id: string) { this.set({ floating: dockPanelBack(this.state.floating, id), hiddenPanels: this.state.hiddenPanels.includes(id) ? this.state.hiddenPanels : [...this.state.hiddenPanels, id] }); }
  toggleIconDock(d: 'a' | 'b') { const c = this.state.iconDock; this.set({ iconDock: c.includes(d) ? c.filter(x => x !== d) : [...c, d] }); }
  movePanelTo(id: string, dock: DockId) { if (this.state.floating.some(f => f.id === id)) this.set({ floating: dockPanelBack(this.state.floating, id) }); this.applyLayout(movePanel(this.layout(), id, dock)); }
  /** Show or hide every dock at once (Tab key / Window ▸ Toggle Panels). */
  toggleAllDocks() { const any = this.state.layersDock || this.state.aiDock || this.state.bottomDock; this.set({ layersDock: !any, aiDock: !any, bottomDock: !any }); }
  allWorkspaces(): Workspace[] { return [...BUILTIN_WORKSPACES, ...this.state.workspaces]; }
  saveWorkspace(name: string) {
    const n = name.trim().slice(0, 40); if (!n || BUILTIN_WORKSPACES.some(w => w.name === n)) return false;
    const w: Workspace = { name: n, layout: this.layout() };
    this.set({ workspaces: [...this.state.workspaces.filter(x => x.name !== n), w].slice(-12), workspace: n }); return true;
  }
  switchWorkspace(name: string) { const w = this.allWorkspaces().find(x => x.name === name); if (!w) return false; this.applyLayout(w.layout); this.set({ workspace: name }); return true; }
  deleteWorkspace(name: string) { this.set({ workspaces: this.state.workspaces.filter(w => w.name !== name), ...(this.state.workspace === name ? { workspace: 'Essentials' } : {}) }); }

  /** Open the value dialog. */
  askValues(spec: AskSpec) { this.set({ ask: spec }); }
  openDialog(name: string | null) { this.set({ dialog: name }); }
  /** Show the AI Tools dock with one card opened. */
  openAi(section: AiSection) { this.set({ aiDock: true, aiTab: 'tools', aiSection: section }); this.reveal('tools'); }
  openProperties() { this.set({ aiDock: true, aiTab: 'properties' }); this.reveal('properties'); }
  focusPrompt(fill = true) { this.set({ aiDock: true, aiTab: 'tools', ...(fill ? { aiSection: 'fill' as const } : {}), promptTick: this.state.promptTick + 1 }); this.reveal('tools'); }

  /** The editor page registers what "close tab", "new document"… mean while it is mounted. */
  register(name: string, fn: () => void) { this.handlers.set(name, fn); return () => { if (this.handlers.get(name) === fn) this.handlers.delete(name); }; }
  has(name: string) { return this.handlers.has(name); }
  run(name: string): boolean { const h = this.handlers.get(name); if (!h) return false; h(); return true; }
}

const browserStorage = (): Storage | null => { try { return typeof localStorage !== 'undefined' ? localStorage : null; } catch { return null; } };
export const ui = new WorkspaceUi(browserStorage());
