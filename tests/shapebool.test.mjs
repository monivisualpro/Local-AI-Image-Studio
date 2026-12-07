import assert from 'node:assert/strict';
import * as B from '../src/editor/shapeBool.ts';
let n = 0; const t = (name, f) => { f(); n++; console.log('ok -', name); };
const rect = (x, y, w, h) => [[x, y], [x + w, y], [x + w, y + h], [x, y + h]];
const near = (a, b, tol = 0.5) => assert.ok(Math.abs(a - b) <= tol, `${a} vs ${b}`);
t('outlines: rect, rounded (smaller area), ellipse (about pi/4 of the box), polygon, line has none', () => {
  const sq = { type: 'rect', strokeWidth: 0, radius: 0 }; near(B.area([[[...B.outlineOf(sq, 100, 50), B.outlineOf(sq, 100, 50)[0]]]]), 5000);
  const A = o => { const r = B.outlineOf(o, 100, 100); return B.area([[[...r, r[0]]]]); };
  assert.ok(A({ type: 'rounded', strokeWidth: 0, radius: 20 }) < 10000 && A({ type: 'rounded', strokeWidth: 0, radius: 20 }) > 9500); near(A({ type: 'ellipse', strokeWidth: 0, radius: 0 }), Math.PI * 2500, 40);
  assert.ok(A({ type: 'star', strokeWidth: 0, radius: 0, sides: 5 }) < A({ type: 'polygon', strokeWidth: 0, radius: 0, sides: 5 })); assert.equal(B.outlineOf({ type: 'line', strokeWidth: 4, radius: 0 }, 10, 10), null);
  assert.deepEqual(B.outlineOf({ type: 'rect', strokeWidth: 10, radius: 0 }, 100, 100)[0], [5, 5]);        // stroke padding like the painter
});
t('toDoc applies centre, scale and rotation like the compositor', () => {
  const sq = rect(0, 0, 10, 10); const a = B.toDoc(sq, { cx: 100, cy: 100, sx: 2, sy: 1, rot: 0, w: 10, h: 10 }); assert.deepEqual(a[0], [90, 95]); assert.deepEqual(a[2], [110, 105]);
  const r = B.toDoc(sq, { cx: 0, cy: 0, sx: 1, sy: 1, rot: Math.PI / 2, w: 10, h: 10 }); near(r[0][0], 5); near(r[0][1], -5);
});
t('unite, intersect, subtract and exclude on two overlapping squares give the right areas', () => {
  const a = rect(0, 0, 100, 100), b = rect(50, 50, 100, 100);
  near(B.area(B.combine('unite', [a, b])), 17500); near(B.area(B.combine('intersect', [a, b])), 2500); near(B.area(B.combine('subtract', [a, b])), 7500); near(B.area(B.combine('exclude', [a, b])), 15000);
});
t('subtract takes everything in front from the back shape and can make a hole; unite of three joins them', () => {
  const back = rect(0, 0, 100, 100), hole = rect(25, 25, 50, 50); const m = B.combine('subtract', [back, hole]); assert.equal(m.length, 1); assert.equal(m[0].length, 2); near(B.area(m), 7500);
  near(B.area(B.combine('subtract', [back, rect(0, 0, 50, 100), rect(50, 0, 50, 50)])), 2500);
  const u = B.combine('unite', [rect(0, 0, 10, 10), rect(20, 0, 10, 10), rect(5, 0, 20, 10)]); assert.equal(u.length, 1); near(B.area(u), 300);
});
t('disjoint shapes: intersect is empty, unite keeps both parts', () => {
  assert.equal(B.combine('intersect', [rect(0, 0, 10, 10), rect(50, 50, 10, 10)]).length, 0); assert.equal(B.combine('unite', [rect(0, 0, 10, 10), rect(50, 50, 10, 10)]).length, 2);
});
t('pack normalises rings to the bounding box; a hole stays a second ring', () => {
  const m = B.combine('subtract', [rect(10, 20, 100, 60), rect(40, 40, 20, 20)]), p = B.pack(m); assert.deepEqual([p.x, p.y, p.w, p.h], [10, 20, 100, 60]); assert.equal(p.rings.length, 2);
  for (const r of p.rings) for (const [x, y] of r) assert.ok(x >= 0 && x <= 1 && y >= 0 && y <= 1); assert.equal(B.pack([]), null);
});
t('fewer than two shapes is an error', () => { assert.throws(() => B.combine('unite', [rect(0, 0, 1, 1)])); });
console.log(n + ' tests passed');
