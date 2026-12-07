import assert from 'node:assert/strict';
import { simplify, autoHandles, fitFreeform } from '../src/editor/penAuto.ts';
import { TOOL_DEFS } from '../src/editor/toolRegistry.ts';
import { isPenTool } from '../src/editor/pen.ts';
let failed = 0;
const test = (n, f) => { try { f(); console.log('PASS  ' + n); } catch (e) { failed++; console.log('FAIL  ' + n + '\n      ' + e.message); } };

test('simplify drops collinear points and keeps corners', () => {
  const line = Array.from({ length: 50 }, (_, i) => ({ x: i, y: 0 }));
  assert.equal(simplify(line, 0.5).length, 2);
  const L = [...Array.from({ length: 20 }, (_, i) => ({ x: i, y: 0 })), ...Array.from({ length: 20 }, (_, i) => ({ x: 19, y: i + 1 }))];
  const s = simplify(L, 0.5); assert.equal(s.length, 3); assert.deepEqual(s[1], { x: 19, y: 0 });
});
test('autoHandles: smooth anchor handles run parallel to its neighbours and are opposite', () => {
  const sub = { closed: false, pts: [0, 1, 2].map(i => ({ x: i * 10, y: i === 1 ? 10 : 0, hin: { x: 0, y: 0 }, hout: { x: 0, y: 0 }, smooth: true })) };
  autoHandles(sub);
  const m = sub.pts[1]; assert.ok(Math.abs(m.hout.y) < 1e-9 && m.hout.x > 0); assert.deepEqual({ x: -m.hout.x, y: -m.hout.y }, m.hin);
});
test('autoHandles leaves corner anchors without handles', () => {
  const sub = { closed: false, pts: [0, 1, 2].map(i => ({ x: i * 10, y: i % 2 * 10, hin: { x: 0, y: 0 }, hout: { x: 0, y: 0 }, smooth: i === 1 })) };
  sub.pts[1].smooth = false; autoHandles(sub); assert.deepEqual(sub.pts[1].hout, { x: 0, y: 0 });
});
test('fitFreeform: circle stroke closes into a smooth closed path with far fewer anchors', () => {
  const stroke = Array.from({ length: 200 }, (_, i) => ({ x: 100 + 50 * Math.cos(i / 199 * Math.PI * 2), y: 100 + 50 * Math.sin(i / 199 * Math.PI * 2) }));
  const s = fitFreeform(stroke, 2.5, 10); assert.ok(s.closed && s.pts.length < 40 && s.pts.length >= 4, String(s.pts.length)); assert.ok(s.pts.every(a => a.smooth));
});
test('fitFreeform: open stroke keeps open with corner ends; 1-point stroke is rejected', () => {
  const s = fitFreeform(Array.from({ length: 30 }, (_, i) => ({ x: i * 5, y: Math.sin(i / 4) * 20 })), 1.5, 4); assert.ok(!s.closed && !s.pts[0].smooth);
  assert.equal(fitFreeform([{ x: 1, y: 1 }], 1, 1), null);
});
test('registry: freeform + curvature pen are pen tools and implemented', () => {
  for (const id of ['penfree', 'pencurve']) { assert.equal(TOOL_DEFS.find(t => t.id === id)?.status, 'implemented'); assert.ok(isPenTool(id)); }
});
if (failed) { console.log(failed + ' failed'); process.exit(1); } else console.log('all pen-auto tests passed');
