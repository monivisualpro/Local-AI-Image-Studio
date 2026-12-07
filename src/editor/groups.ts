/**
 * Layer-tree maths: groups, nesting, ordering, alignment and distribution.
 * Works on the plain meta part of layers (no pixels) so it is unit-testable in Node.
 * The document keeps layers in one flat paint-order array; a group is a meta layer
 * whose children carry `parent = groupId`.
 */

export interface TreeMeta {
  id: string;
  parent: string | null;
  kind: string;             // 'group' marks container layers
  name: string;
  visible: boolean;
  locked?: boolean;
  cx: number; cy: number;   // centre in document pixels (for alignment)
  cw?: number; ch?: number; // content size for alignment bounds; falls back to 0
}

/** Ids directly inside `parent` (null = root), in stack order (array order). */
export function childrenOf(layers: TreeMeta[], parent: string | null): string[] {
  return layers.filter(l => (l.parent ?? null) === parent).map(l => l.id);
}

/** The group plus every descendant at any depth, in stack order. */
export function subtreeIds(layers: TreeMeta[], groupId: string): string[] {
  const out: string[] = [groupId];
  const walk = (pid: string) => {
    for (const l of layers) if ((l.parent ?? null) === pid) { out.push(l.id); walk(l.id); }
  };
  walk(groupId);
  return out;
}

/** True when `maybeAncestor` contains `id` (directly or deeper). */
export function isAncestor(layers: TreeMeta[], maybeAncestor: string, id: string): boolean {
  return id !== maybeAncestor && subtreeIds(layers, maybeAncestor).includes(id);
}

/** Drops parent references pointing at missing layers or forming cycles. */
export function normalizeParents(layers: TreeMeta[]): TreeMeta[] {
  const ids = new Set(layers.map(l => l.id));
  const fixed = layers.map(l => ({ ...l, parent: l.parent && ids.has(l.parent) && l.parent !== l.id ? l.parent : null }));
  const reached = new Set<string>();
  const walk = (pid: string | null) => {
    for (const l of fixed) if ((l.parent ?? null) === pid && !reached.has(l.id)) { reached.add(l.id); walk(l.id); }
  };
  walk(null);
  return fixed.map(l => (reached.has(l.id) ? l : { ...l, parent: null }));
}

/**
 * Parent for a drag target: the group whose interior was dropped on (or null = root).
 * Refuses drops into the dragged subtree; returns null when illegal.
 */
export function dropParent(layers: TreeMeta[], dragIds: string[], targetParent: string | null): string | null {
  if (!dragIds.length) return null;
  if (targetParent !== null) {
    const target = layers.find(l => l.id === targetParent);
    if (!target || target.kind !== 'group') return null;
    for (const id of dragIds) {
      if (id === targetParent) return null;
      if (isAncestor(layers, id, targetParent)) return null;
    }
  }
  return targetParent;
}

/**
 * New flat order after moving `dragIds` (with their subtrees) directly ABOVE
 * `beforeId` in panel order (i.e. after it in paint order). beforeId = null
 * moves the block to the very top of the stack.
 */
export function reorderDrop(layers: TreeMeta[], dragIds: string[], beforeId: string | null): TreeMeta[] {
  const moves = new Set<string>();
  for (const id of dragIds) for (const s of subtreeIds(layers, id)) moves.add(s);
  const moving = layers.filter(l => moves.has(l.id));
  const rest = layers.filter(l => !moves.has(l.id));
  let idx = rest.length;                                     // default: top of the stack
  if (beforeId !== null) {
    const i = rest.findIndex(l => l.id === beforeId);
    if (i >= 0) idx = i + 1;                                 // just above the drop target
  }
  return [...rest.slice(0, idx), ...moving, ...rest.slice(idx)];
}

/* ------------------------------------------------------------ alignment */

export interface BoundsMeta { id: string; x: number; y: number; w: number; h: number }

/**
 * Alignment offsets inside the combined bounding box of `items`.
 * mode: left | centerH | right | top | centerV | bottom. Returns id -> {dx, dy}.
 */
export function alignOffsets(items: BoundsMeta[], mode: string): Record<string, { dx: number; dy: number }> {
  const out: Record<string, { dx: number; dy: number }> = {};
  if (items.length < 2) return out;
  const x0 = Math.min(...items.map(i => i.x)), x1 = Math.max(...items.map(i => i.x + i.w));
  const y0 = Math.min(...items.map(i => i.y)), y1 = Math.max(...items.map(i => i.y + i.h));
  for (const it of items) {
    let dx = 0, dy = 0;
    switch (mode) {
      case 'left': dx = x0 - it.x; break;
      case 'centerH': dx = (x0 + x1) / 2 - (it.x + it.w / 2); break;
      case 'right': dx = x1 - (it.x + it.w); break;
      case 'top': dy = y0 - it.y; break;
      case 'centerV': dy = (y0 + y1) / 2 - (it.y + it.h / 2); break;
      case 'bottom': dy = y1 - (it.y + it.h); break;
    }
    if (dx || dy) out[it.id] = { dx, dy };
  }
  return out;
}

/** Equal gaps along one axis (endpoints stay put). axis: 'h' | 'v'. */
export function distributeOffsets(items: BoundsMeta[], axis: 'h' | 'v'): Record<string, { dx: number; dy: number }> {
  const out: Record<string, { dx: number; dy: number }> = {};
  if (items.length < 3) return out;
  const horiz = axis === 'h';
  const sorted = [...items].sort((a, b) => (horiz ? a.x - b.x : a.y - b.y));
  const first = sorted[0], last = sorted[sorted.length - 1];
  const span = horiz ? (last.x + last.w - first.x) : (last.y + last.h - first.y);
  const total = sorted.reduce((s, i) => s + (horiz ? i.w : i.h), 0);
  const gap = (span - total) / (sorted.length - 1);
  let cursor = horiz ? first.x : first.y;
  for (const it of sorted) {
    const d = cursor - (horiz ? it.x : it.y);
    if (Math.abs(d) > 0.5) out[it.id] = horiz ? { dx: d, dy: 0 } : { dx: 0, dy: d };
    cursor += (horiz ? it.w : it.h) + gap;
  }
  return out;
}

/** Distributes so that the chosen edge or centre of each layer is evenly spaced (first and last stay put). */
export function distributeByEdge(items: BoundsMeta[], mode: 'top' | 'centerV' | 'bottom' | 'left' | 'centerH' | 'right'): Record<string, { dx: number; dy: number }> {
  const out: Record<string, { dx: number; dy: number }> = {};
  if (items.length < 3) return out;
  const horiz = mode === 'left' || mode === 'centerH' || mode === 'right';
  const key = (i: BoundsMeta) => mode === 'left' ? i.x : mode === 'right' ? i.x + i.w : mode === 'centerH' ? i.x + i.w / 2 : mode === 'top' ? i.y : mode === 'bottom' ? i.y + i.h : i.y + i.h / 2;
  const sorted = [...items].sort((a, b) => key(a) - key(b)), k0 = key(sorted[0]), step = (key(sorted[sorted.length - 1]) - k0) / (sorted.length - 1);
  sorted.forEach((it, n) => { const d = k0 + step * n - key(it); if (Math.abs(d) > 0.5) out[it.id] = horiz ? { dx: d, dy: 0 } : { dx: 0, dy: d }; });
  return out;
}

/** Axis-aligned bounds of one layer (groups use the union of their subtree). */
export function layerBoundsOf(layers: TreeMeta[], id: string): BoundsMeta | null {
  const L = layers.find(l => l.id === id); if (!L) return null;
  if (L.kind === 'group') {
    const kids = subtreeIds(layers, id).slice(1).map(k => layerBoundsOf(layers, k)).filter(Boolean) as BoundsMeta[];
    if (!kids.length) return { id, x: L.cx, y: L.cy, w: 0, h: 0 };
    const x0 = Math.min(...kids.map(k => k.x)), y0 = Math.min(...kids.map(k => k.y));
    const x1 = Math.max(...kids.map(k => k.x + k.w)), y1 = Math.max(...kids.map(k => k.y + k.h));
    return { id, x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
  }
  const w = L.cw ?? 0, h = L.ch ?? 0;
  return { id, x: L.cx - w / 2, y: L.cy - h / 2, w, h };
}