/**
 * Open-document tabs. The editor controller shows one document at a time; this keeps the others (with their
 * file path, unsaved flag and zoom) so tabs can be switched, opened and closed without losing work.
 * Pure logic over a minimal controller interface, so it is unit-tested in Node.
 */
export interface TabDoc { name: string }
export interface TabCtl<D extends TabDoc> {
  doc: D; filePath: string | null; dirty: boolean; view: { zoom: number; ox: number; oy: number };
  setDoc(doc: D, path?: string | null): void; fit(): void; emit(): void;
}
export interface DocTab<D extends TabDoc> { id: string; doc: D; filePath: string | null; dirty: boolean; view: { zoom: number; ox: number; oy: number } | null }

let n = 0;
export class DocTabs<D extends TabDoc> {
  tabs: DocTab<D>[];
  activeId: string;
  private ctl: TabCtl<D>;
  private blank: () => D;
  constructor(ctl: TabCtl<D>, blank: () => D) {
    this.ctl = ctl; this.blank = blank;
    const first = this.make(ctl.doc, ctl.filePath, ctl.dirty);
    this.tabs = [first]; this.activeId = first.id;
  }
  private make(doc: D, filePath: string | null, dirty = false): DocTab<D> { return { id: `T${++n}`, doc, filePath, dirty, view: null }; }
  get active(): DocTab<D> { return this.tabs.find(t => t.id === this.activeId)!; }

  /** Call after every controller change: the active tab mirrors the controller (also when other code replaces the document). */
  sync() {
    const t = this.active; if (!t) return;
    t.doc = this.ctl.doc; t.filePath = this.ctl.filePath; t.dirty = this.ctl.dirty;
  }
  private stash() { this.sync(); this.active.view = { ...this.ctl.view }; }
  private show(t: DocTab<D>) {
    this.activeId = t.id;
    this.ctl.setDoc(t.doc, t.filePath);
    this.ctl.dirty = t.dirty;
    if (t.view) { this.ctl.view = { ...t.view }; this.ctl.emit(); } else this.ctl.fit();
  }
  open(doc: D, path: string | null = null): DocTab<D> {
    this.stash();
    const t = this.make(doc, path); this.tabs.push(t); this.show(t); return t;
  }
  switchTo(id: string) {
    const t = this.tabs.find(x => x.id === id); if (!t || id === this.activeId) return;
    this.stash(); this.show(t);
  }
  /** Closes a tab. The caller must already have confirmed discarding unsaved changes. */
  close(id: string) {
    const i = this.tabs.findIndex(x => x.id === id); if (i < 0) return;
    if (id !== this.activeId) { this.tabs.splice(i, 1); return; }
    this.tabs.splice(i, 1);
    if (this.tabs.length === 0) { const t = this.make(this.blank(), null); this.tabs.push(t); this.show(t); return; }
    this.show(this.tabs[Math.min(i, this.tabs.length - 1)]);
  }
  isDirty(id: string) { this.sync(); return Boolean(this.tabs.find(t => t.id === id)?.dirty); }
}
