/** Undo / redo stack. Snapshots are opaque; the owner decides how to build and restore them. */
export class History<T> {
  private past: T[] = [];
  private future: T[] = [];
  private current: T;
  private limit: number;
  constructor(current: T, limit = 40) { this.current = current; this.limit = limit; }
  get now(): T { return this.current; }
  get canUndo() { return this.past.length > 0; }
  get canRedo() { return this.future.length > 0; }
  /** Change how many undo steps are kept (older ones are dropped at once). */
  setLimit(n: number) { this.limit = Math.max(2, Math.floor(n)); while (this.past.length > this.limit) this.past.shift(); }
  get depth() { return this.past.length; }
  push(next: T) {
    this.past.push(this.current);
    if (this.past.length > this.limit) this.past.shift();
    this.current = next;
    this.future = [];
  }
  undo(): T | null { const p = this.past.pop(); if (p === undefined) return null; this.future.push(this.current); this.current = p; return p; }
  redo(): T | null { const n = this.future.pop(); if (n === undefined) return null; this.past.push(this.current); this.current = n; return n; }
  /** Every state, oldest first: [...past, current, ...future in redo order]. */
  list(): T[] { return [...this.past, this.current, ...[...this.future].reverse()]; }
  /** Index of the current state inside list(). */
  get index() { return this.past.length; }
  /** Jump to the state at list() index i (undo/redo as many steps as needed). Returns the new current state, or null if out of range. */
  goto(i: number): T | null {
    const all = this.list();
    if (!Number.isInteger(i) || i < 0 || i >= all.length) return null;
    this.past = all.slice(0, i); this.current = all[i]; this.future = all.slice(i + 1).reverse();
    return this.current;
  }
  reset(snapshot: T) { this.past = []; this.future = []; this.current = snapshot; }
}

/** Memory the undo stack may use for changed pictures (bytes). Big pictures keep fewer steps instead of exhausting memory. */
export const HISTORY_BUDGET_BYTES = 1.5 * 1024 ** 3;
/** Undo steps to keep, from the size of the largest layer (w*h*4 bytes, plus its mask w*h when present). Between 5 and 40. */
export function historyLimitFor(largestLayerPixels: number, hasMask = false, budget = HISTORY_BUDGET_BYTES): number {
  const perStep = Math.max(1, largestLayerPixels * (hasMask ? 5 : 4));
  return Math.max(5, Math.min(40, Math.floor(budget / perStep)));
}
