import assert from 'node:assert/strict';
import * as S from '../src/editor/customShape.ts';
let n = 0; const t = (name, f) => { f(); n++; console.log('ok -', name); };
const mask = (w, h, f) => { const d = new Uint8ClampedArray(w * h); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) d[y * w + x] = f(x, y) ? 255 : 0; return { data: d, w, h }; };
t('a rectangle selection becomes one ring in 0..1 with the right aspect', () => {
  const d = S.shapeFromSelection(mask(100, 80, (x, y) => x >= 10 && x < 70 && y >= 20 && y < 50), 'R');
  assert.equal(d.rings.length, 1); assert.equal(d.rings[0].length, 4); assert.ok(Math.abs(d.aspect - 2) < 0.01);
  for (const [x, y] of d.rings[0]) assert.ok(x >= 0 && x <= 1 && y >= 0 && y <= 1); assert.equal(d.name, 'R');
});
t('a ring-shaped selection keeps its hole as a second ring', () => {
  const d = S.shapeFromSelection(mask(60, 60, (x, y) => { const dx = x - 30, dy = y - 30, r = Math.hypot(dx, dy); return r < 25 && r > 10; }));
  assert.equal(d.rings.length, 2); assert.ok(d.rings.every(r => r.length >= 6)); assert.ok(Math.abs(d.aspect - 1) < 0.05);
});
t('two separate blobs give two rings; empty or tiny selections give nothing', () => {
  assert.equal(S.shapeFromSelection(mask(50, 20, (x, y) => (x < 10 || x > 30 && x < 45) && y > 3 && y < 15)).rings.length, 2);
  assert.equal(S.shapeFromSelection(mask(20, 20, () => false)), null);
  assert.equal(S.shapeFromSelection(mask(20, 20, (x, y) => x === 5 && y === 5)), null);
});
t('library: without storage it does not throw', () => { assert.deepEqual(S.loadLibrary(), []); assert.equal(S.saveToLibrary({ name: 'a', rings: [], aspect: 1 }).length, 1); });
console.log(n + ' tests passed');
