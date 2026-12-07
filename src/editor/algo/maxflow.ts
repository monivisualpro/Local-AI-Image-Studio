/**
 * Boykov–Kolmogorov min-cut / max-flow, after the upstream project's `algo::segment::maxflow` (https://github.com/storytold/photocraft,
 * Copyright ArtCraft Team and the upstream project (see NOTICES.md) contributors, MIT OR Apache-2.0; see NOTICES.md), implemented from Y. Boykov and
 * V. Kolmogorov, "An Experimental Comparison of Min-Cut/Max-Flow Algorithms for Energy Minimization in Vision", PAMI 26(9), 2004.
 * Two search trees (source S, sink T) grow toward each other; each contact is an augmenting path; saturated tree edges become
 * orphans that are re-adopted or freed. (the upstream project also has a push/relabel path for large graphs; this port uses BK only.)
 */
const NONE = -1, TERMINAL = -2, ORPHAN = -3, INF_D = 0x7fffffff;

export class Graph {
  private first: Int32Array; private trCap: Float64Array; private parent: Int32Array; private isSink: Uint8Array; private ts: Int32Array; private dist: Int32Array; private active: Uint8Array;
  private head: Int32Array; private next: Int32Array; private rCap: Float64Array; private nArcs = 0; flow = 0; private time = 0; private queue: number[] = []; private qi = 0; private orphans: number[] = [];
  readonly nodes: number;
  constructor(nodes: number, edgeHint = nodes * 4) {
    this.nodes = nodes; this.first = new Int32Array(nodes).fill(NONE); this.trCap = new Float64Array(nodes); this.parent = new Int32Array(nodes).fill(NONE);
    this.isSink = new Uint8Array(nodes); this.ts = new Int32Array(nodes); this.dist = new Int32Array(nodes); this.active = new Uint8Array(nodes);
    this.head = new Int32Array(edgeHint * 2); this.next = new Int32Array(edgeHint * 2); this.rCap = new Float64Array(edgeHint * 2);
  }
  /** Terminal capacities: `source` from the source to the node, `sink` from the node to the sink. */
  addTweights(i: number, source: number, sink: number) { this.trCap[i] += source - sink; if (source < sink) this.flow += source; else this.flow += sink; this.trCap[i] = this.trCap[i]; }
  addEdge(i: number, j: number, cap: number, rev: number) {
    if (this.nArcs + 2 > this.head.length) { const n = this.head.length * 2, g = <T extends Int32Array | Float64Array>(a: T, C: new (n: number) => T) => { const b = new C(n); b.set(a); return b; }; this.head = g(this.head, Int32Array); this.next = g(this.next, Int32Array); this.rCap = g(this.rCap, Float64Array); }
    const a = this.nArcs, b = a + 1; this.nArcs += 2;
    this.head[a] = j; this.next[a] = this.first[i]; this.first[i] = a; this.rCap[a] = cap;
    this.head[b] = i; this.next[b] = this.first[j]; this.first[j] = b; this.rCap[b] = rev;
  }
  private setActive(i: number) { if (!this.active[i]) { this.active[i] = 1; this.queue.push(i); } }
  private nextActive(): number {
    while (this.qi < this.queue.length) {
      const i = this.queue[this.qi++]; this.active[i] = 0;
      if (this.qi > 4096 && this.qi * 2 > this.queue.length) { this.queue = this.queue.slice(this.qi); this.qi = 0; }
      if (this.parent[i] !== NONE) return i;
    }
    return NONE;
  }
  /** Runs max-flow; afterwards [inSource] tells each node's side. Returns false if `cancel()` stopped it. */
  maxflow(cancel: () => boolean = () => false): boolean {
    const { first, trCap, parent, isSink, ts, dist, head, next, rCap } = this;
    for (let i = 0; i < this.nodes; i++) if (trCap[i] !== 0) { isSink[i] = trCap[i] > 0 ? 0 : 1; parent[i] = TERMINAL; ts[i] = 0; dist[i] = 1; this.setActive(i); } else parent[i] = NONE;
    let cur = NONE, steps = 0;
    for (;;) {
      if ((++steps & 1023) === 0 && cancel()) return false;
      let i = cur; if (i !== NONE && parent[i] === NONE) i = NONE;
      if (i === NONE) { i = this.nextActive(); if (i === NONE) break; }
      let found = NONE;
      if (!isSink[i]) {
        for (let a = first[i]; a !== NONE; a = next[a]) if (rCap[a] > 0) {
          const j = head[a];
          if (parent[j] === NONE) { isSink[j] = 0; parent[j] = a ^ 1; ts[j] = ts[i]; dist[j] = dist[i] + 1; this.setActive(j); }
          else if (isSink[j]) { found = a; break; }
          else if (ts[j] <= ts[i] && dist[j] > dist[i]) { parent[j] = a ^ 1; ts[j] = ts[i]; dist[j] = dist[i] + 1; }
        }
      } else {
        for (let a = first[i]; a !== NONE; a = next[a]) if (rCap[a ^ 1] > 0) {
          const j = head[a];
          if (parent[j] === NONE) { isSink[j] = 1; parent[j] = a ^ 1; ts[j] = ts[i]; dist[j] = dist[i] + 1; this.setActive(j); }
          else if (!isSink[j]) { found = a ^ 1; break; }
          else if (ts[j] <= ts[i] && dist[j] > dist[i]) { parent[j] = a ^ 1; ts[j] = ts[i]; dist[j] = dist[i] + 1; }
        }
      }
      this.time++;
      if (found !== NONE) { cur = i; this.setActive(i); this.augment(found); while (this.orphans.length) { const o = this.orphans.pop()!; if (isSink[o]) this.adoptSink(o); else this.adoptSource(o); } }
      else cur = NONE;
    }
    return true;
  }
  inSource(i: number): boolean { return this.parent[i] !== NONE && !this.isSink[i]; }

  private augment(mid: number) {
    const { parent, head, rCap, trCap } = this; let b = rCap[mid], i: number, a: number;
    for (i = head[mid ^ 1]; ; i = head[a]) { a = parent[i]; if (a === TERMINAL) break; b = Math.min(b, rCap[a ^ 1]); }
    b = Math.min(b, trCap[i]);
    for (i = head[mid]; ; i = head[a]) { a = parent[i]; if (a === TERMINAL) break; b = Math.min(b, rCap[a]); }
    b = Math.min(b, -trCap[i]);
    rCap[mid ^ 1] += b; rCap[mid] -= b;
    for (i = head[mid ^ 1]; ; i = head[a]) {
      a = parent[i]; if (a === TERMINAL) break;
      rCap[a] += b; rCap[a ^ 1] -= b; if (rCap[a ^ 1] <= 1e-12) { rCap[a ^ 1] = 0; parent[i] = ORPHAN; this.orphans.push(i); }
    }
    trCap[i] -= b; if (trCap[i] <= 1e-12) { trCap[i] = 0; parent[i] = ORPHAN; this.orphans.push(i); }
    for (i = head[mid]; ; i = head[a]) {
      a = parent[i]; if (a === TERMINAL) break;
      rCap[a ^ 1] += b; rCap[a] -= b; if (rCap[a] <= 1e-12) { rCap[a] = 0; parent[i] = ORPHAN; this.orphans.push(i); }
    }
    trCap[i] += b; if (trCap[i] >= -1e-12) { trCap[i] = 0; parent[i] = ORPHAN; this.orphans.push(i); }
    this.flow += b;
  }

  /** Finds the new parent of orphan `i` in its own tree (source: arcs j→i with capacity; sink: arcs i→j). */
  private adopt(i: number, sink: boolean) {
    const { first, parent, isSink, ts, dist, head, next, rCap } = this, want = sink ? 1 : 0, cap = (a: number) => (sink ? rCap[a] : rCap[a ^ 1]);
    let best = NONE, dMin = INF_D;
    for (let a0 = first[i]; a0 !== NONE; a0 = next[a0]) if (cap(a0) > 0) {
      let j = head[a0];
      if (isSink[j] === want && parent[j] !== NONE) {
        let d = 0, a: number;
        for (;;) {
          if (ts[j] === this.time) { d += dist[j]; break; }
          a = parent[j]; d++;
          if (a === TERMINAL) { ts[j] = this.time; dist[j] = 1; break; }
          if (a === ORPHAN || a === NONE) { d = INF_D; break; }
          j = head[a];
        }
        if (d < INF_D) {
          if (d < dMin) { best = a0; dMin = d; }
          for (j = head[a0]; ts[j] !== this.time; j = head[parent[j]]) { ts[j] = this.time; dist[j] = d--; }
        }
      }
    }
    parent[i] = best;
    if (best !== NONE) { ts[i] = this.time; dist[i] = dMin + 1; return; }
    for (let a0 = first[i]; a0 !== NONE; a0 = next[a0]) {
      const j = head[a0], a = parent[j];
      if (isSink[j] === want && a !== NONE) {
        if (cap(a0) > 0) this.setActive(j);
        if (a !== TERMINAL && a !== ORPHAN && head[a] === i) { parent[j] = ORPHAN; this.orphans.push(j); }
      }
    }
  }
  private adoptSource(i: number) { this.adopt(i, false); }
  private adoptSink(i: number) { this.adopt(i, true); }
}
