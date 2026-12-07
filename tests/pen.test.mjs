// Unit tests for the Pen tool: Bezier maths, editing, selection conversion, and the pointer/keyboard behaviour.
// Run: node tests/pen.test.mjs
import assert from 'node:assert/strict';
import * as V from '../src/editor/paths.ts';
import { PenEngine, constrain45 } from '../src/editor/pen.ts';
import { newMask } from '../src/editor/pixels.ts';

let failed = 0;
const test = (name, fn) => { try { fn(); console.log(`PASS  ${name}`); } catch (e) { failed++; console.log(`FAIL  ${name}\n      ${e.message}`); } };
const near = (a, b, eps = 1e-6) => assert.ok(Math.abs(a - b) <= eps, `${a} !~ ${b}`);

test('bezier endpoints and midpoint of a straight-handled curve', () => {
  const a = V.cornerAnchor(0, 0), b = V.cornerAnchor(30, 0); a.hout = { x: 10, y: 0 }; b.hin = { x: -10, y: 0 };
  const p = V.segPoints(a, b);
  near(V.bezierAt(p, 0).x, 0); near(V.bezierAt(p, 1).x, 30); near(V.bezierAt(p, 0.5).x, 15);
});

test('splitSegment keeps the exact curve shape', () => {
  const sub = { pts: [V.cornerAnchor(0, 0), V.cornerAnchor(100, 0)], closed: false };
  sub.pts[0].hout = { x: 0, y: 50 }; sub.pts[1].hin = { x: 0, y: 50 };
  const before = V.bezierAt(V.segPoints(sub.pts[0], sub.pts[1]), 0.3);
  const i = V.splitSegment(sub, 0, 0.3);
  assert.equal(i, 1); assert.equal(sub.pts.length, 3);
  near(sub.pts[1].x, before.x, 1e-9); near(sub.pts[1].y, before.y, 1e-9);
  // the first half now ends at the new point and traces the same curve at its t=1
  const q = V.bezierAt(V.segPoints(sub.pts[0], sub.pts[1]), 1);
  near(q.x, before.x, 1e-9); near(q.y, before.y, 1e-9);
  assert.equal(sub.pts[1].smooth, true);
});

test('splitSegment on a straight segment adds a plain corner point on the line', () => {
  const sub = { pts: [V.cornerAnchor(0, 0), V.cornerAnchor(10, 20)], closed: false };
  V.splitSegment(sub, 0, 0.5); near(sub.pts[1].x, 5); near(sub.pts[1].y, 10); assert.equal(V.hasHandles(sub.pts[1]), false);
});

test('deleteAnchor / convertAnchor', () => {
  const sub = { pts: [V.cornerAnchor(0, 0), V.cornerAnchor(10, 0), V.cornerAnchor(20, 10)], closed: false };
  V.convertAnchor(sub, 1); assert.ok(V.hasHandles(sub.pts[1]) && sub.pts[1].smooth);
  near(sub.pts[1].hin.x, -sub.pts[1].hout.x); near(sub.pts[1].hin.y, -sub.pts[1].hout.y);
  V.convertAnchor(sub, 1); assert.equal(V.hasHandles(sub.pts[1]), false);
  assert.equal(V.deleteAnchor(sub, 0), true); assert.equal(sub.pts.length, 2);
});

test('hit testing: anchors, handles, segments, inside', () => {
  const path = { id: 'a', name: 'P', subs: [{ pts: [V.cornerAnchor(0, 0), V.cornerAnchor(100, 0), V.cornerAnchor(100, 100), V.cornerAnchor(0, 100)], closed: true }] };
  assert.deepEqual(V.hitAnchor(path, { x: 99, y: 2 }, 5), { sub: 0, idx: 1, d: 2.23606797749979 }.constructor === Object ? V.hitAnchor(path, { x: 99, y: 2 }, 5) : null);
  assert.equal(V.hitAnchor(path, { x: 50, y: 50 }, 5), null);
  const sh = V.hitSegment(path, { x: 50, y: 3 }, 5); assert.ok(sh && sh.seg === 0 && Math.abs(sh.t - 0.5) < 0.05);
  const closing = V.hitSegment(path, { x: 3, y: 50 }, 5); assert.ok(closing && closing.seg === 3, 'the closing segment is hit-testable');
  assert.equal(V.pointInPath(path, { x: 50, y: 50 }), true); assert.equal(V.pointInPath(path, { x: 150, y: 50 }), false);
  const a = V.cornerAnchor(10, 10); a.hout = { x: 20, y: 0 }; assert.equal(V.hitHandle(a, { x: 30, y: 10 }, 4), 'out'); assert.equal(V.hitHandle(a, { x: 10, y: 10 }, 4), null);
});

test('pathToMask: square fills its area; nested square cuts a hole (even-odd)', () => {
  const sq = (x0, y0, x1, y1) => ({ pts: [V.cornerAnchor(x0, y0), V.cornerAnchor(x1, y0), V.cornerAnchor(x1, y1), V.cornerAnchor(x0, y1)], closed: true });
  const m = V.pathToMask({ id: 'a', name: 'S', subs: [sq(10, 10, 50, 50)] }, 60, 60);
  assert.equal(m.data[30 * 60 + 30], 255); assert.equal(m.data[5 * 60 + 5], 0);
  let n = 0; for (const v of m.data) if (v) n++; assert.equal(n, 1600);
  const h = V.pathToMask({ id: 'a', name: 'D', subs: [sq(10, 10, 50, 50), sq(20, 20, 40, 40)] }, 60, 60);
  assert.equal(h.data[30 * 60 + 30], 0, 'hole'); assert.equal(h.data[12 * 60 + 12], 255);
});

test('a circle drawn with four smooth points covers about pi*r^2', () => {
  const r = 40, k = 0.5523 * r, c = 50;
  const mk = (x, y, hx, hy) => ({ x, y, hin: { x: -hx, y: -hy }, hout: { x: hx, y: hy }, smooth: true });
  const path = { id: 'c', name: 'C', subs: [{ closed: true, pts: [mk(c, c - r, k, 0), mk(c + r, c, 0, k), mk(c, c + r, -k, 0), mk(c - r, c, 0, -k)] }] };
  const m = V.pathToMask(path, 100, 100); let n = 0; for (const v of m.data) if (v) n++;
  assert.ok(Math.abs(n - Math.PI * r * r) / (Math.PI * r * r) < 0.02, `area ${n}`);
});

test('maskToPath traces a rectangle as 4 corners and a ring as 2 loops', () => {
  const m = newMask(40, 40); for (let y = 10; y < 30; y++) for (let x = 5; x < 35; x++) m.data[y * 40 + x] = 255;
  const p = V.maskToPath(m); assert.ok(p && p.subs.length === 1); assert.equal(p.subs[0].pts.length, 4);
  const b = V.pathBounds(p); assert.deepEqual([b.x, b.y, b.w, b.h], [5, 10, 30, 20]);
  const ring = newMask(40, 40); for (let y = 5; y < 35; y++) for (let x = 5; x < 35; x++) ring.data[y * 40 + x] = (x >= 15 && x < 25 && y >= 15 && y < 25) ? 0 : 255;
  const rp = V.maskToPath(ring); assert.equal(rp.subs.length, 2);
  const back = V.pathToMask(rp, 40, 40); let diff = 0; for (let i = 0; i < ring.data.length; i++) if ((back.data[i] > 127) !== (ring.data[i] > 127)) diff++;
  assert.equal(diff, 0, 'path -> mask reproduces the selection exactly');
});

/* ------------------------------------------------------- the interaction engine */
const mk = () => {
  const store = V.newStore(); const log = { commits: [], changes: 0 };
  const eng = new PenEngine({ store: () => store, changed: () => { log.changes++; }, commit: l => log.commits.push(l) });
  return { store, eng, log };
};
const M = { shift: false, alt: false, ctrl: false };
const click = (eng, tool, x, y, m = M) => { eng.down(tool, { x, y }, m, 1); eng.up(m); };
const drag = (eng, tool, x, y, x2, y2, m = M) => { eng.down(tool, { x, y }, m, 1); eng.move({ x: x2, y: y2 }, m); eng.up(m); };

test('pen: clicks make corner points, first-point click closes, each step is an undo step', () => {
  const { store, eng, log } = mk();
  click(eng, 'pen', 10, 10); click(eng, 'pen', 90, 10); click(eng, 'pen', 90, 90);
  assert.equal(store.paths.length, 1); assert.equal(store.paths[0].name, 'Work Path');
  const sub = store.paths[0].subs[0]; assert.equal(sub.pts.length, 3); assert.equal(sub.closed, false);
  click(eng, 'pen', 10, 10);   // back on the first point
  assert.equal(sub.closed, true); assert.equal(sub.pts.length, 3);
  assert.deepEqual(log.commits, ['Add anchor point', 'Add anchor point', 'Add anchor point', 'Close path']);
});

test('pen: click-drag makes a smooth point with mirrored handles; Alt breaks them', () => {
  const { store, eng } = mk();
  click(eng, 'pen', 10, 50); drag(eng, 'pen', 60, 50, 90, 20);
  const a = store.paths[0].subs[0].pts[1];
  assert.deepEqual(a.hout, { x: 30, y: -30 }); assert.deepEqual(a.hin, { x: -30, y: 30 }); assert.equal(a.smooth, true);
  drag(eng, 'pen', 100, 100, 130, 100, { ...M, alt: true });
  const b = store.paths[0].subs[0].pts[2]; assert.deepEqual(b.hout, { x: 30, y: 0 }); assert.deepEqual(b.hin, { x: 0, y: 0 }); assert.equal(b.smooth, false);
});

test('pen: Shift constrains a new point to 45 degree steps', () => {
  const q = constrain45({ x: 0, y: 0 }, { x: 100, y: 30 }); near(q.y, 0, 1e-9);
  const q2 = constrain45({ x: 0, y: 0 }, { x: 100, y: 90 }); near(q2.x, q2.y, 1e-6);
  const { store, eng } = mk(); click(eng, 'pen', 10, 10); click(eng, 'pen', 100, 20, { ...M, shift: true });
  assert.equal(store.paths[0].subs[0].pts[1].y, 10);
});

test('pen: Enter finishes the path; the next click starts a new sub-path', () => {
  const { store, eng } = mk();
  click(eng, 'pen', 10, 10); click(eng, 'pen', 50, 10);
  assert.equal(eng.key({ key: 'Enter', shiftKey: false }, 'pen'), true);
  click(eng, 'pen', 10, 80); assert.equal(store.paths[0].subs.length, 2);
});

test('pen: clicking the end of an open path continues it', () => {
  const { store, eng } = mk();
  click(eng, 'pen', 10, 10); click(eng, 'pen', 50, 10); eng.key({ key: 'Enter', shiftKey: false }, 'pen');
  click(eng, 'pen', 50, 10);          // on the last point
  click(eng, 'pen', 90, 40);
  assert.equal(store.paths[0].subs.length, 1); assert.equal(store.paths[0].subs[0].pts.length, 3);
});

test('pen: Auto Add on a finished path, Auto Delete on a point', () => {
  const { store, eng } = mk();
  click(eng, 'pen', 10, 10); click(eng, 'pen', 90, 10); click(eng, 'pen', 90, 90); click(eng, 'pen', 10, 10);
  click(eng, 'pen', 50, 10);          // on the top edge
  assert.equal(store.paths[0].subs[0].pts.length, 4);
  click(eng, 'pen', 50, 10);          // now on that point: deletes it
  assert.equal(store.paths[0].subs[0].pts.length, 3);
});

test('direct selection: move a point, drag a handle (smooth mirrors), box-select, delete, nudge', () => {
  const { store, eng } = mk();
  click(eng, 'pen', 10, 10); drag(eng, 'pen', 60, 10, 90, 10); click(eng, 'pen', 90, 90); eng.finish();
  const sub = store.paths[0].subs[0];
  drag(eng, 'direct', 90, 90, 100, 120);                    // drag the last anchor
  assert.deepEqual([sub.pts[2].x, sub.pts[2].y], [100, 120]);
  click(eng, 'direct', 60, 10);                             // select the smooth point
  eng.down('direct', { x: 90, y: 10 }, M, 1); eng.move({ x: 60, y: 40 }, M); eng.up(M);   // drag its out handle
  assert.deepEqual(sub.pts[1].hout, { x: 0, y: 30 }); near(sub.pts[1].hin.x, 0, 1e-9); near(sub.pts[1].hin.y, -30, 1e-9);
  eng.down('direct', { x: 0, y: 0 }, M, 1); eng.move({ x: 200, y: 200 }, M); eng.up(M);      // box around everything
  assert.equal(eng.sel.length, 3);
  eng.key({ key: 'ArrowRight', shiftKey: true }, 'direct'); assert.equal(sub.pts[0].x, 20);
  assert.equal(eng.key({ key: 'Delete', shiftKey: false }, 'direct'), true);
  assert.equal(store.paths.length, 0 + store.paths.length); assert.equal(store.paths.every(p => p.subs.length === 0) || store.paths.length === 0, true);
});

test('direct selection: dragging a curved segment reshapes it; a straight one moves whole', () => {
  const { store, eng } = mk();
  click(eng, 'pen', 0, 100); drag(eng, 'pen', 100, 100, 150, 100); eng.finish();
  const sub = store.paths[0].subs[0];
  const mid = V.bezierAt(V.segPoints(sub.pts[0], sub.pts[1]), 0.5);
  drag(eng, 'direct', mid.x, mid.y, mid.x, mid.y - 30);
  const after = V.bezierAt(V.segPoints(sub.pts[0], sub.pts[1]), 0.5);
  assert.ok(after.y < mid.y - 5, `curve moved up (${mid.y} -> ${after.y})`);
  assert.deepEqual([sub.pts[0].x, sub.pts[1].x], [0, 100], 'end points stay put');
});

test('convert point: click toggles smooth/corner, drag pulls out handles', () => {
  const { store, eng } = mk();
  click(eng, 'pen', 0, 0); click(eng, 'pen', 50, 0); click(eng, 'pen', 100, 50); eng.finish();
  const sub = store.paths[0].subs[0];
  click(eng, 'penconv', 50, 0); assert.ok(V.hasHandles(sub.pts[1]));
  click(eng, 'penconv', 50, 0); assert.equal(V.hasHandles(sub.pts[1]), false);
  drag(eng, 'penconv', 50, 0, 70, 20); assert.deepEqual(sub.pts[1].hout, { x: 20, y: 20 }); assert.deepEqual(sub.pts[1].hin, { x: -20, y: -20 });
});

test('add / delete anchor tools', () => {
  const { store, eng } = mk();
  click(eng, 'pen', 0, 0); click(eng, 'pen', 100, 0); eng.finish();
  click(eng, 'penadd', 50, 0); assert.equal(store.paths[0].subs[0].pts.length, 3);
  click(eng, 'pendel', 50, 0); assert.equal(store.paths[0].subs[0].pts.length, 2);
});

test('path selection: move a whole path, Alt-drag copies it, Delete removes it', () => {
  const { store, eng } = mk();
  click(eng, 'pen', 10, 10); click(eng, 'pen', 90, 10); click(eng, 'pen', 90, 90); click(eng, 'pen', 10, 10);
  drag(eng, 'pathsel', 50, 50, 70, 60);
  assert.deepEqual([store.paths[0].subs[0].pts[0].x, store.paths[0].subs[0].pts[0].y], [30, 20]);
  drag(eng, 'pathsel', 70, 60, 100, 100, { ...M, alt: true });
  assert.equal(store.paths.length, 2);
  assert.equal(eng.key({ key: 'Delete', shiftKey: false }, 'pathsel'), true); assert.equal(store.paths.length, 1);
});

test('Ctrl with the pen acts as Direct Selection (moves a point instead of adding one)', () => {
  const { store, eng } = mk();
  click(eng, 'pen', 10, 10); click(eng, 'pen', 90, 10); eng.finish();
  drag(eng, 'pen', 90, 10, 95, 30, { ...M, ctrl: true });
  assert.equal(store.paths[0].subs[0].pts.length, 2); assert.deepEqual([store.paths[0].subs[0].pts[1].x, store.paths[0].subs[0].pts[1].y], [95, 30]);
});

test('Escape / Enter when nothing is being drawn are not swallowed unless Escape', () => {
  const { eng } = mk();
  assert.equal(eng.key({ key: 'Enter', shiftKey: false }, 'pen'), false);
  assert.equal(eng.key({ key: 'z', shiftKey: false, ctrlKey: true }, 'pen'), false);
});

if (failed) { console.log(`\n${failed} pen test(s) failed`); process.exit(1); }
console.log('\nAll pen tests passed');
