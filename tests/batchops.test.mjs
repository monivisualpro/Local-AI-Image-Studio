import assert from 'node:assert/strict';
import * as B from '../src/editor/batchOps.ts';
let n = 0; const t = (name, f) => { f(); n++; console.log('ok -', name); };
t('fitSize keeps proportions, respects 0 = no limit, only enlarges on request', () => {
  assert.deepEqual(B.fitSize(4000, 3000, 1000, 1000), { w: 1000, h: 750 }); assert.deepEqual(B.fitSize(3000, 4000, 1000, 1000), { w: 750, h: 1000 });
  assert.deepEqual(B.fitSize(4000, 3000, 1000, 0), { w: 1000, h: 750 }); assert.deepEqual(B.fitSize(4000, 3000, 0, 600), { w: 800, h: 600 });
  assert.deepEqual(B.fitSize(400, 300, 1000, 1000), { w: 400, h: 300 }); assert.deepEqual(B.fitSize(400, 300, 1000, 1000, true), { w: 1000, h: 750 }); assert.deepEqual(B.fitSize(400, 300, 0, 0, true), { w: 400, h: 300 });
});
t('containIn centres without cropping', () => {
  assert.deepEqual(B.containIn(200, 100, 100, 100), { x: 0, y: 25, w: 100, h: 50 }); assert.deepEqual(B.containIn(100, 200, 100, 100), { x: 25, y: 0, w: 50, h: 100 });
});
t('grid layout: size and cell positions', () => {
  const g = B.gridLayout({ count: 5, cols: 3, cellW: 100, cellH: 80, gap: 10, margin: 20 }); assert.equal(g.w, 40 + 300 + 20); assert.equal(g.h, 40 + 160 + 10);
  assert.deepEqual(g.cells[3], { x: 20, y: 110 }); assert.deepEqual(g.cells[2], { x: 240, y: 20 });
  assert.equal(B.gridLayout({ count: 2, cols: 9, cellW: 10, cellH: 10, gap: 0, margin: 0 }).w, 20);
});
t('names: numbered layer files and processed output files are unique and safe', () => {
  assert.deepEqual(B.numberedNames(['A/b', 'A/b', '']), ['1 - Ab.png', '2 - Ab.png', '3 - Layer.png']);
  assert.equal(B.numberedNames(Array(12).fill('x'))[0], '01 - x.png');
  assert.deepEqual(B.outputNames(['a.JPG', 'a.png', 'b c.webp'], 'jpg'), ['a.jpg', 'a_2.jpg', 'b c.jpg']);
});
console.log(n + ' tests passed');
