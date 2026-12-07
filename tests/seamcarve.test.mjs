import assert from 'node:assert/strict';
import { contentAwareScale } from '../src/editor/seamCarve.ts';
import { puppetWarp, puppetSource } from '../src/editor/puppet.ts';
let n = 0; const t = (name, f) => { f(); n++; console.log('ok', name); };
const img = (w, h, f) => { const d = new Uint8ClampedArray(w * h * 4); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const c = f(x, y); d.set([c[0], c[1], c[2], 255], (y * w + x) * 4); } return { data: d, width: w, height: h }; };
// 60x30 flat grey with a textured red 10x10 square at x 40..49
const scene = () => img(60, 30, (x, y) => (x >= 40 && x < 50 && y >= 10 && y < 20 ? ((x + y) % 2 ? [255, 0, 0] : [120, 0, 0]) : [90, 90, 90]));
const countRed = im => { let c = 0; for (let i = 0; i < im.data.length; i += 4) if (im.data[i] > 100 && im.data[i + 1] < 50) c++; return c; };
t('shrinking width keeps the textured object whole', () => { const r = contentAwareScale(scene(), 40, 30); assert.equal(r.width, 40); assert.equal(r.height, 30); assert.equal(countRed(r), 100); });
t('plain stretch would have squashed it (amount 0)', () => { const r = contentAwareScale(scene(), 40, 30, { amount: 0 }); assert.equal(r.width, 40); assert.notEqual(countRed(r), 100); });
t('enlarging width keeps the object size', () => { const r = contentAwareScale(scene(), 80, 30); assert.equal(r.width, 80); assert.ok(countRed(r) <= 110, 'object grew too much: ' + countRed(r)); });
t('height change works', () => { const r = contentAwareScale(scene(), 60, 20); assert.equal(r.height, 20); assert.equal(r.width, 60); });
t('protected area is kept even if flat', () => {
  const flat = img(40, 20, (x, y) => (x >= 10 && x < 20 ? [200, 50, 50] : [90, 90, 90]));
  const protect = new Uint8ClampedArray(40 * 20); for (let y = 0; y < 20; y++) for (let x = 10; x < 20; x++) protect[y * 40 + x] = 255;
  const r = contentAwareScale(flat, 30, 20, { protect }); const c = (() => { let k = 0; for (let i = 0; i < r.data.length; i += 4) if (r.data[i] === 200) k++; return k; })();
  assert.equal(c, 200);
});
t('bad sizes and mask length are refused', () => { assert.throws(() => contentAwareScale(scene(), 0, 10)); assert.throws(() => contentAwareScale(scene(), 30, 30, { protect: new Uint8ClampedArray(5) })); });
t('puppet: single pin is a translation', () => { const p = puppetSource([{ sx: 10, sy: 10, dx: 20, dy: 15 }], 30, 30); assert.ok(Math.abs(p.x - 20) < 1e-6 && Math.abs(p.y - 25) < 1e-6); });
t('puppet: pin hits its own source', () => { const pins = [{ sx: 5, sy: 5, dx: 5, dy: 5 }, { sx: 20, sy: 5, dx: 25, dy: 9 }]; const p = puppetSource(pins, 25, 9); assert.deepEqual([p.x, p.y], [20, 5]); });
t('puppet: fixed pin keeps neighbourhood, moved pin carries content', () => {
  const a = img(40, 40, (x, y) => (x >= 18 && x < 22 && y >= 18 && y < 22 ? [255, 255, 255] : [0, 0, 0]));
  const r = puppetWarp(a, [{ sx: 20, sy: 20, dx: 30, dy: 20 }, { sx: 2, sy: 2, dx: 2, dy: 2 }, { sx: 38, sy: 2, dx: 38, dy: 2 }, { sx: 2, sy: 38, dx: 2, dy: 38 }, { sx: 38, sy: 38, dx: 38, dy: 38 }]);
  const at = (x, y) => r.img.data[((y - r.oy) * r.img.width + (x - r.ox)) * 4];
  assert.ok(at(30, 20) > 200, 'white block should now be near x=30'); assert.ok(at(20, 20) < 100, 'old position is empty'); assert.ok(r.ox < 0);
});
t('puppet: needs a moved pin', () => { assert.throws(() => puppetWarp(scene(), [])); assert.throws(() => puppetWarp(scene(), [{ sx: 1, sy: 1, dx: 1, dy: 1 }])); });
console.log(n + ' passed');
