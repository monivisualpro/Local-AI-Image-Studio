/**
 * Pure part of the command system: chords, key bindings, shortcut storage and the CommandRegistry.
 * No DOM, Electron or image imports, so it can be unit-tested in plain Node.
 */

export interface CommandDef {
  id: string;
  title: string;
  category: string;             // File | Edit | Image | Layer | Select | Filter | View | Window | Help | Tool | AI
  keys?: string[];              // default chords, e.g. ['Ctrl+Shift+Z']; first is canonical
  run: () => void;              // executes the operation
  enabled?: () => boolean;      // greyed-out predicate (missing = always on)
  danger?: boolean;             // needs confirmation (delete all, flatten…)
}

export interface ShortcutStorage {
  get(): string | null;
  set(v: string): void;
}

export interface KeyEventLike {
  key: string; ctrlKey: boolean; metaKey: boolean; altKey: boolean; shiftKey: boolean;
}

const isMac = () => typeof navigator !== 'undefined' && /Mac|iP(hone|ad)/.test(navigator.platform || navigator.userAgent || '');

/** Canonical chord string for a physical key event, e.g. 'Ctrl+Shift+Z', 'Alt', 'B'. */
export function chordOf(e: KeyEventLike): string {
  const parts: string[] = [];
  const mod = isMac() ? e.metaKey : e.ctrlKey;
  if (mod) parts.push('Ctrl');
  if (isMac() ? e.ctrlKey : e.metaKey) parts.push('Meta');
  if (e.altKey) parts.push('Alt');
  if (e.shiftKey) parts.push('Shift');
  let k = e.key;
  if (k === ' ') k = 'Space';
  else if (k.length === 1) k = k.toUpperCase();
  else k = k.replace(/^Arrow/, '');
  if (!['Control', 'Meta', 'Alt', 'Shift'].includes(k)) parts.push(k);
  return parts.join('+');
}

/** Canonical chord for a stored binding; accepts 'ctrl+z', 'Ctrl + Shift + Z'. */
export function normalizeChord(s: string): string {
  const parts = s.split('+').map(p => p.trim()).filter(Boolean);
  const mods = new Set<string>(), keys: string[] = [];
  for (const raw of parts) {
    const p = raw.toLowerCase();
    if (p === 'ctrl' || p === 'cmdorctrl') mods.add('Ctrl');
    else if (p === 'meta' || p === 'command' || p === 'cmd') mods.add('Meta');
    else if (p === 'alt' || p === 'option') mods.add('Alt');
    else if (p === 'shift') mods.add('Shift');
    else keys.push(raw.length === 1 ? raw.toUpperCase() : raw.replace(/^Arrow/, ''));
  }
  const order = ['Ctrl', 'Meta', 'Alt', 'Shift'].filter(m => mods.has(m));
  return [...order, ...keys].join('+');
}

/** true when the event is only a modifier press (waiting for the full chord). */
export const isModifierKey = (key: string) => ['Control', 'Meta', 'Alt', 'Shift', 'CapsLock'].includes(key);

/** Typing in a text field / chat / editable label must never fire editor commands. */
export function isTypingTarget(t: unknown): boolean {
  const el = t as { tagName?: string; isContentEditable?: boolean } | null;
  return Boolean(el && typeof el === 'object' && (el.isContentEditable === true ||
    (typeof el.tagName === 'string' && /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName))));
}

/** id -> chord map turned around: chord -> every command id bound to it. */
export function bindingsToChordMap(bindings: Record<string, string>): Record<string, string[]> {
  const out: Record<string, string[]> = {};
  for (const [id, c] of Object.entries(bindings)) {
    if (!c) continue;
    const k = normalizeChord(c);
    (out[k] ||= []).push(id);
  }
  return out;
}

/** All chords mapped to more than one command. */
export function chordConflicts(map: Record<string, string[]>): { chord: string; cmdIds: string[] }[] {
  return Object.entries(map)
    .filter(([, ids]) => ids.length > 1)
    .map(([chord, ids]) => ({ chord, cmdIds: ids }));
}

/** Command lookup for a chord (user bindings win over defaults). */
export function commandForChord(bindings: Record<string, string>, chord: string): string | null {
  for (const [id, c] of Object.entries(bindings)) if (normalizeChord(c) === chord) return id;
  return null;
}

/** Merge saved custom bindings over defaults; drops bindings for unknown commands. */
export function mergeBindings(defaults: Record<string, string[]>, saved: Record<string, string> | null): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [id, keys] of Object.entries(defaults)) if (keys[0]) out[id] = normalizeChord(keys[0]);
  if (saved) {
    for (const [id, chord] of Object.entries(saved)) {
      if (id in defaults && chord) out[id] = normalizeChord(chord);
    }
  }
  return out;
}


/** Command definitions, default bindings, storage and AI run bodies are appended below this line. */
/* -------------------------------------------------------------------------------------------- */
/* ShortcutStorage implementations                                                          */
/* -------------------------------------------------------------------------------------------- */

/** In-memory storage for node tests. Exposes `.saved` so tests can assert bindings. */
export class MemoryShortcutStorage implements ShortcutStorage {
  public saved: Record<string, string> | null = null;
  get(): string | null { return this.saved ? JSON.stringify(this.saved) : null; }
  set(v: string): void { try { this.saved = JSON.parse(v); } catch { this.saved = null; } }
}

/** Browser/Electron local storage: 'local-ai-image-studio.shortcuts.v1'. */
export class LocalShortcutStorage implements ShortcutStorage {
  private readonly KEY = 'local-ai-image-studio.shortcuts.v1';
  get(): string | null {
    try { return localStorage.getItem(this.KEY); } catch { return null; }
  }
  set(v: string): void {
    try { localStorage.setItem(this.KEY, v); } catch { /* storage full or blocked — ignore */ }
  }
}

/* -------------------------------------------------------------------------------------------- */
/* CommandRegistry                                                                              */
/* -------------------------------------------------------------------------------------------- */

/**
 * Maps keyboard chords to commands. Persists custom bindings through a
 * ShortcutStorage so user key preferences survive reloads.
 */
export class CommandRegistry {
  private readonly defaults: Map<string, string[]> = new Map();   // id -> default chords
  private readonly runById: Map<string, () => void> = new Map();  // id -> run body
  private readonly enabledById: Map<string, () => boolean> = new Map();
  private readonly titleById: Map<string, string> = new Map();
  public bindings: Record<string, string> = {};                   // id -> resolved chord

  private readonly storage: ShortcutStorage;
  constructor(storage: ShortcutStorage) {
    this.storage = storage;
  }

  /** Register a batch of CommandDefs. User bindings (if saved) override defaults. */
  register(defs: CommandDef[]): void {
    const saved = this.storage.get();
    const savedBindings = saved ? JSON.parse(saved) : {};

    for (const def of defs) {
      this.defaults.set(def.id, def.keys ?? []);
      this.runById.set(def.id, def.run);
      this.titleById.set(def.id, def.title);
      if (def.enabled) this.enabledById.set(def.id, def.enabled);
      const chord = savedBindings && savedBindings[def.id]
        ? normalizeChord(savedBindings[def.id])
        : (def.keys?.[0] ? normalizeChord(def.keys[0]) : '');
      this.bindings[def.id] = chord;
    }
    this.storage.set(JSON.stringify(this.bindings));
  }

  /** True when a command with this id is registered (menus hide items that have no command behind them). */
  has(id: string): boolean { return this.runById.has(id); }
  /** Whether the command can run right now (unknown commands are never enabled). */
  isEnabled(id: string): boolean {
    if (!this.runById.has(id)) return false;
    const e = this.enabledById.get(id);
    return e ? e() : true;
  }
  /** Every registered command id. */
  allIds(): string[] { return [...this.runById.keys()]; }
  /** Display title of a command ('' when unknown). */
  titleFor(id: string): string { return this.titleById.get(id) ?? ''; }
  /** Chord currently bound to a command ('' when none). */
  chordFor(id: string): string { return this.bindings[id] || ''; }
  /** Run a command by id. Returns false if not found or disabled. */
  run(id: string): boolean {
    const run = this.runById.get(id);
    if (!run) return false;
    const enabled = this.enabledById.get(id);
    if (enabled && !enabled()) return false;
    run();
    return true;
  }

  /** Handle a keyboard event. Returns true if a command was matched and ran. */
  handleKey(e: KeyEventLike): boolean {
    const chord = chordOf(e);
    for (const [id, bound] of Object.entries(this.bindings)) {
      if (bound && normalizeChord(bound) === chord) return this.run(id);
    }
    return false;
  }

  /** Override a command's chord and persist it. */
  setBinding(id: string, chord: string): void {
    if (!(id in this.bindings)) return;
    this.bindings[id] = normalizeChord(chord);
    this.storage.set(JSON.stringify(this.bindings));
  }

  /** Drop all custom bindings, restoring defaults. */
  resetAll(): void {
    for (const [id, keys] of this.defaults) {
      if (keys[0]) this.bindings[id] = normalizeChord(keys[0]); else delete this.bindings[id];
    }
    this.storage.set(JSON.stringify(this.bindings));
  }

  /** Reset a single binding to its default. */
  resetBinding(id: string): void {
    const keys = this.defaults.get(id);
    if (keys) {
      if (keys[0]) this.bindings[id] = normalizeChord(keys[0]); else delete this.bindings[id];
      this.storage.set(JSON.stringify(this.bindings));
    }
  }
}

