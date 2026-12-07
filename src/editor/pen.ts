/**
 * The Pen tool family, behaving like the standard:
 *   Pen (P)            click = corner point, click-drag = smooth point, click the first point to close, click an end to continue a path.
 *                      Shift = 45° steps. Alt on a point = Convert Point. Ctrl = temporary Direct Selection. Over a path it adds a point,
 *                      over a point it deletes it (Auto Add/Delete). Enter / Esc finishes an open path.
 *   Add / Delete Anchor, Convert Point
 *   Path Selection (A) click a path to select it, drag to move it, Alt-drag copies it.
 *   Direct Selection (Shift+A) select / drag points, drag handles (Alt breaks a smooth handle), drag a segment to reshape it, drag a box to select several points.
 * The engine only edits plain data (paths.ts) and tells its host when something changed or should become an undo step.
 */
import {
  type Anchor, type PathStore, type Pt, type Sub, type VPath,
  cornerAnchor, deleteAnchor, convertAnchor, dist, flatten, hasHandle, hitAnchor, hitHandle, hitSegment, movePath, pathId, pointInPath,
  reshapeSegment, segCount, segEnds, segPoints, splitSegment, trace,
} from './paths.ts';
import { autoHandles, fitFreeform } from './penAuto.ts';

export type PenToolId = 'pen' | 'penfree' | 'pencurve' | 'penadd' | 'pendel' | 'penconv' | 'pathsel' | 'direct';
export const PEN_TOOLS: PenToolId[] = ['pen', 'penfree', 'pencurve', 'penadd', 'pendel', 'penconv', 'pathsel', 'direct'];
export const isPenTool = (t: string): t is PenToolId => (PEN_TOOLS as string[]).includes(t);
export interface Mods { shift: boolean; alt: boolean; ctrl: boolean }
export interface PenHost { store(): PathStore; changed(): void; commit(label: string): void }
export interface Ref { path: string; sub: number; idx: number }

type Drag =
  | { kind: 'new'; ref: Ref; origin: Pt }
  | { kind: 'anchor'; start: Pt; orig: { ref: Ref; x: number; y: number }[] }
  | { kind: 'handle'; ref: Ref; which: 'in' | 'out'; breakIt: boolean }
  | { kind: 'conv'; ref: Ref; start: Pt; moved: boolean }
  | { kind: 'seg'; path: string; sub: number; seg: number; t: number; last: Pt }
  | { kind: 'path'; start: Pt; orig: VPath; id: string }
  | { kind: 'marquee'; a: Pt; add: boolean }
  | { kind: 'free'; pts: Pt[] }
  | { kind: 'none' };

/** Snaps the vector from `from` to `to` to the nearest 45°. */
export function constrain45(from: Pt, to: Pt): Pt {
  const dx = to.x - from.x, dy = to.y - from.y, len = Math.hypot(dx, dy), ang = Math.round(Math.atan2(dy, dx) / (Math.PI / 4)) * (Math.PI / 4);
  return { x: from.x + Math.cos(ang) * len, y: from.y + Math.sin(ang) * len };
}
const rev = (s: Sub) => { s.pts.reverse(); for (const a of s.pts) { const t = a.hin; a.hin = a.hout; a.hout = t; } };

export class PenEngine {
  sel: Ref[] = [];
  cur: { path: string; sub: number } | null = null;     // the open sub-path the Pen is appending to
  cursor: Pt | null = null;
  marquee: { a: Pt; b: Pt } | null = null;
  pathSelected: string | null = null;
  autoAddDelete = true;
  private drag: Drag = { kind: 'none' };
  private label = '';
  private zoom = 1;

  private host: PenHost;
  constructor(host: PenHost) { this.host = host; }

  get dragging() { return this.drag.kind !== 'none'; }
  get paths(): VPath[] { return this.host.store().paths; }
  get active(): VPath | null { const s = this.host.store(); return s.paths.find(p => p.id === s.activeId) ?? null; }
  isSelected(path: string, sub: number, idx: number) { return this.sel.some(r => r.path === path && r.sub === sub && r.idx === idx); }
  private anchorOf(r: Ref): Anchor | null { return this.paths.find(p => p.id === r.path)?.subs[r.sub]?.pts[r.idx] ?? null; }

  /** The active path, or a new "Work Path" when there is none yet. */
  ensureActive(): VPath {
    const st = this.host.store(); let p = this.active;
    if (!p) { p = { id: pathId(), name: 'Work Path', subs: [] }; st.paths.push(p); st.activeId = p.id; }
    return p;
  }
  /** Forget what is selected / being drawn (e.g. when the document changes or undo runs). */
  reset() { this.sel = []; this.cur = null; this.drag = { kind: 'none' }; this.marquee = null; this.pathSelected = null; }
  setActive(id: string | null) { this.host.store().activeId = id; this.reset(); this.host.changed(); }
  finish() { const had = Boolean(this.cur); this.cur = null; this.host.changed(); return had; }

  /* ----------------------------------------------------------- pointer */
  down(tool: PenToolId, p: Pt, m: Mods, zoom: number) {
    this.zoom = zoom; const r = 7 / zoom;
    let t = tool;
    if (m.ctrl && (t === 'pen' || t === 'penfree' || t === 'pencurve' || t === 'penadd' || t === 'pendel' || t === 'penconv')) t = 'direct';   // Ctrl = temporary Direct Selection
    this.label = '';
    switch (t) {
      case 'pen': this.penDown(p, m, r); break;
      case 'penfree': this.drag = { kind: 'free', pts: [p] }; this.cur = null; break;
      case 'pencurve': this.curveDown(p, m, r); break;
      case 'penadd': this.addDown(p, r); break;
      case 'pendel': this.delDown(p, r); break;
      case 'penconv': this.convDown(p, r); break;
      case 'direct': this.directDown(p, m, r); break;
      case 'pathsel': this.pathselDown(p, m, r); break;
    }
    this.host.changed();
  }

  move(p: Pt, m: Mods) {
    this.cursor = p; const d = this.drag;
    switch (d.kind) {
      case 'new': {
        const a = this.anchorOf(d.ref); if (!a) break;
        const q = m.shift ? constrain45(d.origin, p) : p;
        const off = { x: q.x - a.x, y: q.y - a.y };
        a.hout = off; if (!m.alt) { a.hin = { x: -off.x, y: -off.y }; a.smooth = true; } else a.smooth = false;   // Alt: only the outgoing handle follows (cusp)
        this.label = 'Add anchor point'; break;
      }
      case 'anchor': {
        let dx = p.x - d.start.x, dy = p.y - d.start.y;
        if (m.shift) { if (Math.abs(dx) > Math.abs(dy)) dy = 0; else dx = 0; }
        for (const o of d.orig) { const a = this.anchorOf(o.ref); if (a) { a.x = o.x + dx; a.y = o.y + dy; } }
        this.label = 'Move anchor points'; break;
      }
      case 'handle': {
        const a = this.anchorOf(d.ref); if (!a) break;
        let q = p; if (m.shift) q = constrain45({ x: a.x, y: a.y }, p);
        const off = { x: q.x - a.x, y: q.y - a.y }, other = d.which === 'out' ? 'hin' : 'hout';
        if (d.which === 'out') a.hout = off; else a.hin = off;
        if (d.breakIt || m.alt) a.smooth = false;
        else if (a.smooth) {   // keep the opposite handle on the same line, with its own length
          const len = Math.hypot(a[other].x, a[other].y) || Math.hypot(off.x, off.y), l = Math.hypot(off.x, off.y) || 1;
          a[other] = { x: (-off.x / l) * len, y: (-off.y / l) * len };
        }
        this.label = 'Move handle'; break;
      }
      case 'conv': {
        const a = this.anchorOf(d.ref); if (!a) break;
        if (!d.moved && dist(p, d.start) * this.zoom < 3) break;
        d.moved = true;
        const off = { x: p.x - a.x, y: p.y - a.y }; a.hout = off; a.hin = { x: -off.x, y: -off.y }; a.smooth = true;
        this.label = 'Convert point'; break;
      }
      case 'seg': {
        const path = this.paths.find(x => x.id === d.path); const s = path?.subs[d.sub]; if (!s) break;
        const dx = p.x - d.last.x, dy = p.y - d.last.y; d.last = p;
        const [a, b] = segEnds(s, d.seg);
        if (hasHandle(a.hout) || hasHandle(b.hin)) reshapeSegment(s, d.seg, d.t, { x: dx, y: dy });
        else { a.x += dx; a.y += dy; b.x += dx; b.y += dy; }   // a straight segment moves as a whole
        this.label = 'Reshape segment'; break;
      }
      case 'path': {
        const cur = this.paths.find(x => x.id === d.id); if (!cur) break;
        const fresh: VPath = JSON.parse(JSON.stringify(d.orig));
        movePath(fresh, p.x - d.start.x, p.y - d.start.y);
        cur.subs = fresh.subs; this.label = 'Move path'; break;
      }
      case 'marquee': this.marquee = { a: d.a, b: p }; break;
      case 'free': { const l = d.pts[d.pts.length - 1]; if (dist(l, p) * this.zoom >= 2) d.pts.push(p); break; }
    }
    this.host.changed();
  }

  up(m: Mods) {
    const d = this.drag; this.drag = { kind: 'none' };
    if (d.kind === 'marquee' && this.marquee) {
      const { a, b } = this.marquee, x0 = Math.min(a.x, b.x), x1 = Math.max(a.x, b.x), y0 = Math.min(a.y, b.y), y1 = Math.max(a.y, b.y);
      const hits: Ref[] = [], path = this.active;
      path?.subs.forEach((s, si) => s.pts.forEach((q, i) => { if (q.x >= x0 && q.x <= x1 && q.y >= y0 && q.y <= y1) hits.push({ path: path.id, sub: si, idx: i }); }));
      this.sel = d.add || m.shift ? [...this.sel, ...hits.filter(h => !this.isSelected(h.path, h.sub, h.idx))] : hits;
      this.marquee = null; this.host.changed(); return;
    }
    if (d.kind === 'free') {
      const sub = fitFreeform(d.pts, 2.5 / this.zoom, 10 / this.zoom);
      if (sub) { const target = this.ensureActive(); target.subs.push(sub); this.sel = []; this.label = 'Freeform path'; }
    }
    if (d.kind === 'anchor' && this.curveSub) { const s = this.paths.find(x => x.id === this.curveSub!.path)?.subs[this.curveSub.sub]; if (s) autoHandles(s); }
    if (d.kind === 'conv' && !d.moved) {
      const path = this.paths.find(x => x.id === d.ref.path), s = path?.subs[d.ref.sub];
      if (s) { convertAnchor(s, d.ref.idx); this.label = 'Convert point'; }
    }
    if (this.label) this.host.commit(this.label);
    this.label = '';
    this.host.changed();
  }

  hover(p: Pt) { this.cursor = p; if (this.cur) this.host.changed(); }

  /* ---------------------------------------------------------- the tools */
  private curveSub: { path: string; sub: number } | null = null;
  /** Curvature Pen: every click adds a smooth point and the curve flows through them. Alt-click adds a corner. Click the first point to close. */
  private curveDown(p: Pt, m: Mods, r: number) {
    const path = this.active;
    if (path) {
      const h = hitAnchor(path, p, r);
      if (h) {
        const sub = path.subs[h.sub], isCur = this.cur?.path === path.id && this.cur.sub === h.sub;
        if (isCur && h.idx === 0 && sub.pts.length > 2 && !sub.closed) { sub.closed = true; this.cur = null; autoHandles(sub); this.sel = [{ path: path.id, sub: h.sub, idx: 0 }]; this.label = 'Close path'; return; }
        if (m.alt) { const a = sub.pts[h.idx]; a.smooth = !a.smooth; if (!a.smooth) { a.hin = { x: 0, y: 0 }; a.hout = { x: 0, y: 0 }; } autoHandles(sub); this.label = 'Convert point'; return; }
        const ref = { path: path.id, sub: h.sub, idx: h.idx }; this.sel = [ref]; this.curveSub = { path: path.id, sub: h.sub };
        this.drag = { kind: 'anchor', start: p, orig: [{ ref, x: sub.pts[h.idx].x, y: sub.pts[h.idx].y }] }; this.label = 'Move anchor points'; return;
      }
    }
    const target = this.ensureActive();
    let sub: Sub, si: number;
    if (this.cur && this.cur.path === target.id && target.subs[this.cur.sub] && !target.subs[this.cur.sub].closed) { si = this.cur.sub; sub = target.subs[si]; }
    else { sub = { pts: [], closed: false }; target.subs.push(sub); si = target.subs.length - 1; this.cur = { path: target.id, sub: si }; }
    const a = cornerAnchor(p.x, p.y); a.smooth = !m.alt; sub.pts.push(a);
    autoHandles(sub, sub.pts.length - 2, sub.pts.length - 1);
    this.curveSub = { path: target.id, sub: si };
    this.sel = [{ path: target.id, sub: si, idx: sub.pts.length - 1 }]; this.pathSelected = null; this.label = 'Add anchor point';
  }

  private penDown(p: Pt, m: Mods, r: number) {
    const path = this.active;
    if (path) {
      const h = hitAnchor(path, p, r);
      if (h && m.alt) { this.convDown(p, r); return; }                        // Alt on a point = Convert Point
      if (h) {
        const sub = path.subs[h.sub], isCur = this.cur?.path === path.id && this.cur.sub === h.sub;
        if (isCur && h.idx === 0 && sub.pts.length > 2 && !sub.closed) {       // click the first point: close the path
          sub.closed = true; this.cur = null; this.sel = [{ path: path.id, sub: h.sub, idx: 0 }];
          this.drag = { kind: 'new', ref: this.sel[0], origin: { x: sub.pts[0].x, y: sub.pts[0].y } }; this.label = 'Close path'; return;
        }
        if (!sub.closed && (h.idx === sub.pts.length - 1 || h.idx === 0) && !isCur && sub.pts.length >= 1) {   // continue an open path from its end
          if (h.idx === 0 && sub.pts.length > 1) rev(sub);
          this.cur = { path: path.id, sub: h.sub }; this.sel = [{ path: path.id, sub: h.sub, idx: sub.pts.length - 1 }]; return;
        }
        if (!this.cur && this.autoAddDelete) {                                  // Auto Delete: click a point of a finished path
          deleteAnchor(sub, h.idx); if (!sub.pts.length) path.subs.splice(h.sub, 1);
          this.sel = []; this.label = 'Delete anchor point'; return;
        }
      }
      if (!this.cur && this.autoAddDelete) {                                    // Auto Add: click on the path
        const sh = hitSegment(path, p, r);
        if (sh) {
          const sub = path.subs[sh.sub], idx = splitSegment(sub, sh.seg, sh.t), ref = { path: path.id, sub: sh.sub, idx };
          this.sel = [ref]; this.label = 'Add anchor point';
          this.drag = { kind: 'anchor', start: p, orig: [{ ref, x: sub.pts[idx].x, y: sub.pts[idx].y }] }; return;
        }
      }
    }
    const target = this.ensureActive();
    let sub: Sub, si: number;
    if (this.cur && this.cur.path === target.id && target.subs[this.cur.sub] && !target.subs[this.cur.sub].closed) { si = this.cur.sub; sub = target.subs[si]; }
    else { sub = { pts: [], closed: false }; target.subs.push(sub); si = target.subs.length - 1; this.cur = { path: target.id, sub: si }; }
    const q = m.shift && sub.pts.length ? constrain45(sub.pts[sub.pts.length - 1], p) : p;
    sub.pts.push(cornerAnchor(q.x, q.y));
    const ref = { path: target.id, sub: si, idx: sub.pts.length - 1 };
    this.sel = [ref]; this.pathSelected = null; this.label = 'Add anchor point';
    this.drag = { kind: 'new', ref, origin: q };
  }

  private addDown(p: Pt, r: number) {
    const path = this.active; if (!path) return;
    const sh = hitSegment(path, p, r); if (!sh) return;
    const sub = path.subs[sh.sub], idx = splitSegment(sub, sh.seg, sh.t), ref = { path: path.id, sub: sh.sub, idx };
    this.sel = [ref]; this.label = 'Add anchor point';
    this.drag = { kind: 'anchor', start: p, orig: [{ ref, x: sub.pts[idx].x, y: sub.pts[idx].y }] };
  }

  private delDown(p: Pt, r: number) {
    const path = this.active; if (!path) return;
    const h = hitAnchor(path, p, r); if (!h) return;
    const sub = path.subs[h.sub]; deleteAnchor(sub, h.idx); if (!sub.pts.length) path.subs.splice(h.sub, 1);
    this.sel = []; this.cur = null; this.label = 'Delete anchor point';
  }

  private convDown(p: Pt, r: number) {
    const path = this.active; if (!path) return;
    const h = hitAnchor(path, p, r);
    // a handle of a selected point: drag it on its own (breaks the symmetry)
    for (const ref of this.sel) { const a = this.anchorOf(ref); const w = a && hitHandle(a, p, r); if (a && w) { this.drag = { kind: 'handle', ref, which: w, breakIt: true }; return; } }
    if (h) { const ref = { path: path.id, sub: h.sub, idx: h.idx }; this.sel = [ref]; this.drag = { kind: 'conv', ref, start: p, moved: false }; }
  }

  private directDown(p: Pt, m: Mods, r: number) {
    this.cur = null;
    // pick the path under the pointer if it is not the active one
    let path = this.active;
    if (!path || (!hitAnchor(path, p, r) && !hitSegment(path, p, r))) {
      const other = [...this.paths].reverse().find(x => hitAnchor(x, p, r) || hitSegment(x, p, r));
      if (other) { this.host.store().activeId = other.id; path = other; if (!m.shift) this.sel = []; }
    }
    if (!path) { this.marqueeStart(p, m); return; }
    for (const ref of this.sel) {                                                // handles of selected points
      const a = this.anchorOf(ref); const w = a && hitHandle(a, p, r);
      if (a && w) { this.drag = { kind: 'handle', ref, which: w, breakIt: false }; return; }
    }
    const h = hitAnchor(path, p, r);
    if (h) {
      const ref = { path: path.id, sub: h.sub, idx: h.idx }, was = this.isSelected(ref.path, ref.sub, ref.idx);
      if (m.shift && was) { this.sel = this.sel.filter(x => !(x.path === ref.path && x.sub === ref.sub && x.idx === ref.idx)); return; }
      if (!was) this.sel = m.shift ? [...this.sel, ref] : [ref];
      this.pathSelected = null;
      this.drag = { kind: 'anchor', start: p, orig: this.sel.map(s => { const a = this.anchorOf(s)!; return { ref: s, x: a.x, y: a.y }; }) };
      return;
    }
    const sh = hitSegment(path, p, r);
    if (sh) {
      const s = path.subs[sh.sub], n = s.pts.length;
      this.sel = [{ path: path.id, sub: sh.sub, idx: sh.seg }, { path: path.id, sub: sh.sub, idx: (sh.seg + 1) % n }];
      this.drag = { kind: 'seg', path: path.id, sub: sh.sub, seg: sh.seg, t: sh.t, last: p }; return;
    }
    this.marqueeStart(p, m);
  }
  private marqueeStart(p: Pt, m: Mods) { if (!m.shift) this.sel = []; this.pathSelected = null; this.drag = { kind: 'marquee', a: p, add: m.shift }; this.marquee = { a: p, b: p }; }

  private pathselDown(p: Pt, m: Mods, r: number) {
    this.cur = null;
    const hit = [...this.paths].reverse().find(x => hitSegment(x, p, r) || hitAnchor(x, p, r) || pointInPath(x, p));
    if (!hit) { this.sel = []; this.pathSelected = null; return; }
    let target = hit;
    if (m.alt) {                                                                   // Alt-drag copies the path
      target = JSON.parse(JSON.stringify(hit)); target.id = pathId(); target.name = `${hit.name} copy`;
      this.host.store().paths.push(target);
    }
    this.host.store().activeId = target.id; this.pathSelected = target.id;
    this.sel = target.subs.flatMap((s, si) => s.pts.map((_, i) => ({ path: target.id, sub: si, idx: i })));
    this.drag = { kind: 'path', start: p, orig: JSON.parse(JSON.stringify(target)), id: target.id };
    this.label = m.alt ? 'Duplicate path' : '';
  }

  /* ---------------------------------------------------------- keyboard */
  /** Pen-related keys. Returns true when the key was used. */
  key(e: { key: string; shiftKey: boolean; ctrlKey?: boolean; metaKey?: boolean }, tool: PenToolId): boolean {
    if (e.ctrlKey || e.metaKey) return false;
    if (e.key === 'Enter' || e.key === 'Escape') { const had = this.finish(); if (e.key === 'Escape') { this.sel = []; this.pathSelected = null; } return had || e.key === 'Escape'; }
    if (e.key === 'Delete' || e.key === 'Backspace') return this.deleteSelected();
    if (e.key.startsWith('Arrow') && (this.sel.length || this.pathSelected)) {
      const s = e.shiftKey ? 10 : 1, dx = e.key === 'ArrowLeft' ? -s : e.key === 'ArrowRight' ? s : 0, dy = e.key === 'ArrowUp' ? -s : e.key === 'ArrowDown' ? s : 0;
      for (const r of this.sel) { const a = this.anchorOf(r); if (a) { a.x += dx; a.y += dy; } }
      this.host.commit('Nudge anchor points'); this.host.changed(); return true;
    }
    void tool; return false;
  }

  /** Delete / Backspace: removes the selected points, or the whole selected path. */
  deleteSelected(): boolean {
    const st = this.host.store();
    if (this.pathSelected) {
      st.paths = st.paths.filter(p => p.id !== this.pathSelected); if (st.activeId === this.pathSelected) st.activeId = st.paths[st.paths.length - 1]?.id ?? null;
      this.reset(); this.host.commit('Delete path'); this.host.changed(); return true;
    }
    if (!this.sel.length) return false;
    const bySub = new Map<string, Ref[]>();
    for (const r of this.sel) { const k = `${r.path}:${r.sub}`; bySub.set(k, [...(bySub.get(k) ?? []), r]); }
    for (const refs of bySub.values()) {
      const path = st.paths.find(p => p.id === refs[0].path); const sub = path?.subs[refs[0].sub]; if (!sub) continue;
      for (const r of [...refs].sort((a, b) => b.idx - a.idx)) deleteAnchor(sub, r.idx);
    }
    for (const p of st.paths) p.subs = p.subs.filter(s => s.pts.length > 0);
    st.paths = st.paths.filter(p => p.subs.length > 0 || p.id === st.activeId);
    this.sel = []; this.cur = null;
    this.host.commit('Delete anchor points'); this.host.changed(); return true;
  }

  /* ----------------------------------------------------------- drawing */
  draw(c: CanvasRenderingContext2D, zoom: number, tool: PenToolId) {
    const st = this.host.store(), z = zoom, px = (n: number) => n / z;
    c.save(); c.lineJoin = 'round'; c.lineCap = 'round';
    for (const path of st.paths) {
      const act = path.id === st.activeId, p2 = new Path2D(); trace(p2, path);
      if (act) { c.fillStyle = 'rgba(54,200,255,0.08)'; c.fill(p2, 'evenodd'); }
      c.lineWidth = px(act ? 3.4 : 2.4); c.strokeStyle = 'rgba(0,0,0,0.65)'; c.stroke(p2);
      c.lineWidth = px(act ? 1.6 : 1.1); c.strokeStyle = act ? '#36C8FF' : 'rgba(140,200,255,0.75)'; c.stroke(p2);
    }
    const path = this.active;
    if (path) {
      // rubber band from the last point to the pointer while drawing
      if ((tool === 'pen' || tool === 'pencurve') && this.cur && this.cursor && this.drag.kind === 'none') {
        const sub = path.subs[this.cur.sub], a = sub?.pts[sub.pts.length - 1];
        if (a && !sub.closed) {
          const b = cornerAnchor(this.cursor.x, this.cursor.y), p = segPoints(a, b);
          c.beginPath(); c.moveTo(p[0].x, p[0].y); c.bezierCurveTo(p[1].x, p[1].y, p[2].x, p[2].y, p[3].x, p[3].y);
          c.lineWidth = px(1.4); c.strokeStyle = 'rgba(54,200,255,0.75)'; c.setLineDash([px(5), px(4)]); c.stroke(); c.setLineDash([]);
          const first = sub.pts[0];
          if (sub.pts.length > 2 && dist(first, this.cursor) * z < 8) { c.beginPath(); c.arc(first.x, first.y, px(8), 0, Math.PI * 2); c.lineWidth = px(1.6); c.strokeStyle = '#fff'; c.stroke(); }
        }
      }
      const showAll = tool === 'direct' || tool === 'pathsel' || tool === 'penconv' || tool === 'penadd' || tool === 'pendel' || tool === 'pen' || tool === 'penfree' || tool === 'pencurve';
      path.subs.forEach((s, si) => {
        if (!showAll) return;
        s.pts.forEach((a, i) => {
          const selected = this.isSelected(path.id, si, i);
          const n = s.pts.length, neighbour = this.sel.some(r => r.path === path.id && r.sub === si && (r.idx === (i + 1) % n || r.idx === (i - 1 + n) % n));
          if (selected || (neighbour && tool === 'direct')) {
            for (const h of [a.hin, a.hout]) {
              if (!hasHandle(h)) continue;
              const hx = a.x + h.x, hy = a.y + h.y;
              c.beginPath(); c.moveTo(a.x, a.y); c.lineTo(hx, hy); c.lineWidth = px(1); c.strokeStyle = 'rgba(255,255,255,0.8)'; c.stroke();
              c.beginPath(); c.arc(hx, hy, px(3.5), 0, Math.PI * 2); c.fillStyle = '#fff'; c.fill(); c.lineWidth = px(1); c.strokeStyle = '#0B1526'; c.stroke();
            }
          }
          const s7 = px(7);
          c.fillStyle = selected ? '#36C8FF' : '#ffffff'; c.strokeStyle = '#0B1526'; c.lineWidth = px(1.2);
          c.beginPath(); c.rect(a.x - s7 / 2, a.y - s7 / 2, s7, s7); c.fill(); c.stroke();
        });
      });
    }
    if (this.drag.kind === 'free') {
      const f = this.drag.pts; c.beginPath(); f.forEach((q, i) => (i ? c.lineTo(q.x, q.y) : c.moveTo(q.x, q.y)));
      c.lineWidth = px(1.6); c.strokeStyle = '#36C8FF'; c.stroke();
    }
    if (this.marquee) {
      const { a, b } = this.marquee; c.setLineDash([px(4), px(3)]); c.lineWidth = px(1); c.strokeStyle = '#fff';
      c.strokeRect(Math.min(a.x, b.x), Math.min(a.y, b.y), Math.abs(a.x - b.x), Math.abs(a.y - b.y)); c.setLineDash([]);
    }
    c.restore();
  }
}

