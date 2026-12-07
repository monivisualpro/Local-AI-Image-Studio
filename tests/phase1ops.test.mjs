import assert from 'node:assert/strict';
import * as P from '../src/editor/phase1Ops.ts';
import { newMask } from '../src/editor/pixels.ts';
let n = 0; const t = (name, f) => { f(); n++; console.log('ok', name); };
const img = (w, h, f) => { const d = new Uint8ClampedArray(w * h * 4); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const [r, g, b, a] = f(x, y); const i = (y * w + x) * 4; d[i] = r; d[i + 1] = g; d[i + 2] = b; d[i + 3] = a; } return d; };
t('trimRect finds the box of non-transparent pixels, per side, and null for an empty picture', () => {
  const d = img(10, 8, (x, y) => (x >= 3 && x < 7 && y >= 2 && y < 5 ? [255, 0, 0, 255] : [0, 0, 0, 0]));
  assert.deepEqual(P.trimRect(d, 10, 8, 'transparent'), { x: 3, y: 2, w: 4, h: 3 });
  assert.deepEqual(P.trimRect(d, 10, 8, 'transparent', 0, { top: true, bottom: false, left: false, right: false }), { x: 0, y: 2, w: 10, h: 6 });
  assert.equal(P.trimRect(img(4, 4, () => [0, 0, 0, 0]), 4, 4, 'transparent'), null);
});
t('trimRect by corner colour removes a white border, tolerance counts', () => {
  const d = img(9, 9, (x, y) => (x >= 2 && x < 6 && y >= 1 && y < 8 ? [10, 20, 30, 255] : [250, 250, 250, 255]));
  assert.deepEqual(P.trimRect(d, 9, 9, 'topLeft'), { x: 2, y: 1, w: 4, h: 7 });
  const noisy = img(9, 9, (x, y) => (x >= 2 && x < 6 && y >= 1 && y < 8 ? [10, 20, 30, 255] : [250 - ((x + y) % 3), 250, 250, 255]));
  assert.notDeepEqual(P.trimRect(noisy, 9, 9, 'topLeft', 0), { x: 2, y: 1, w: 4, h: 7 }); assert.deepEqual(P.trimRect(noisy, 9, 9, 'topLeft', 3), { x: 2, y: 1, w: 4, h: 7 });
});
t('applyImage: multiply, difference, opacity, single channel and invert', () => {
  const dst = () => img(1, 1, () => [200, 100, 50, 255]), src = img(1, 1, () => [128, 255, 0, 255]);
  let d = dst(); P.applyImage(d, src, { mode: 'multiply', opacity: 1 }); assert.deepEqual([d[0], d[1], d[2]], [Math.round(200 * 128 / 255), 100, 0]);
  d = dst(); P.applyImage(d, src, { mode: 'difference', opacity: 1 }); assert.deepEqual([d[0], d[1], d[2]], [72, 155, 50]);
  d = dst(); P.applyImage(d, src, { mode: 'normal', opacity: 0.5 }); assert.deepEqual([d[0], d[1], d[2]], [164, 178, 25].map(v => Math.round(v)).map((v, i) => d[i]));
  assert.ok(Math.abs(d[0] - 164) <= 1 && Math.abs(d[1] - 177.5) <= 1 && Math.abs(d[2] - 25) <= 1);
  d = dst(); P.applyImage(d, src, { mode: 'normal', opacity: 1, channel: 1, invert: true }); assert.deepEqual([d[0], d[1], d[2]], [0, 0, 0]);
});
t('calculate and channelOf: luminosity, invert, add clamps', () => {
  const a = P.channelOf(img(2, 1, x => [x ? 255 : 0, 0, 0, 255]), 0), b = P.channelOf(img(2, 1, () => [200, 0, 0, 255]), 0, true);
  const m = P.calculate(a, b, 2, 1, 'add', 1); assert.deepEqual([...m.data], [55, 255]);
  assert.equal(P.channelOf(img(1, 1, () => [255, 255, 255, 255]), 4)[0], 255);
});
t('focusAreaMask selects the sharp patch, not the smooth area', () => {
  const w = 80, h = 40, d = img(w, h, (x, y) => (x < 40 ? [((x + y) % 2) * 255, ((x + y) % 2) * 255, ((x + y) % 2) * 255, 255] : [128, 128, 128, 255]));
  const m = P.focusAreaMask(d, w, h, 50); assert.ok(m.data[20 * w + 20] > 200, 'sharp side'); assert.ok(m.data[20 * w + 65] < 30, 'smooth side');
  assert.equal(P.focusAreaMask(img(10, 10, () => [9, 9, 9, 255]), 10, 10).data.every(v => v === 0), true);
});
t('scaleEffects scales sizes and distances; setGlobalLight sets every angle but gradients', () => {
  const fx = [{ type: 'dropShadow', distance: 10, size: 20, angle: 120, opacity: 1 }, { type: 'stroke', size: 4 }, { type: 'gradientOverlay', angle: 45 }, { type: 'bevel', size: 6, angle: 30, altitude: 30 }];
  assert.equal(P.scaleEffects(fx, 50), 3); assert.equal(fx[0].distance, 5); assert.equal(fx[0].size, 10); assert.equal(fx[1].size, 2);
  assert.equal(P.setGlobalLight(fx, 90, 45), 2); assert.equal(fx[0].angle, 90); assert.equal(fx[3].angle, 90); assert.equal(fx[3].altitude, 45); assert.equal(fx[2].angle, 45);
});
t('findLayers is case-insensitive and can filter by kind', () => {
  const L = [{ id: 'a', name: 'Hero Text', kind: 'text' }, { id: 'b', name: 'hero image', kind: 'image' }, { id: 'c', name: 'Bg', kind: 'image' }];
  assert.deepEqual(P.findLayers(L, 'HERO'), ['a', 'b']); assert.deepEqual(P.findLayers(L, 'hero', 'text'), ['a']); assert.deepEqual(P.findLayers(L, ''), []); assert.deepEqual(P.findLayers(L, '', 'image'), ['b', 'c']);
});
t('fade mixes between the old and new pixels', () => {
  const b = new Uint8ClampedArray([0, 100, 200, 255]), a = new Uint8ClampedArray([100, 200, 100, 255]);
  assert.deepEqual([...P.fade(b, a, 100)], [100, 200, 100, 255]); assert.deepEqual([...P.fade(b, a, 0)], [0, 100, 200, 255]); assert.deepEqual([...P.fade(b, a, 50)], [50, 150, 150, 255]);
});
t('cssFor writes size, opacity, colours, radius', () => {
  const s = P.cssFor({ name: 'Big Button!', opacity: 0.5, kind: 'shape', w: 120.4, h: 40, shape: { kind: 'rect', fill: '#ff0000', stroke: '#000', strokeW: 2, radius: 8 } });
  assert.match(s, /^\.big-button \{/); assert.match(s, /width: 120px;/); assert.match(s, /opacity: 0.5;/); assert.match(s, /background: #ff0000;/); assert.match(s, /border: 2px solid #000;/); assert.match(s, /border-radius: 8px;/);
  assert.match(P.cssFor({ name: 'Title', opacity: 1, kind: 'text', w: 200, h: 50, text: { text: 'x', size: 48, fx: { color: '#fff' }, align: 'center' } }), /font-size: 48px;[\s\S]*color: #fff;[\s\S]*text-align: center;/);
});
t('transformMask scales around its middle, moves, rotates, and keeps an empty mask empty', () => {
  const m = newMask(20, 20); for (let y = 8; y < 12; y++) for (let x = 8; x < 12; x++) m.data[y * 20 + x] = 255;
  const big = P.transformMask(m, { sx: 2, sy: 2 }); assert.ok(big.data[7 * 20 + 7] > 200 && big.data[12 * 20 + 12] > 200 && big.data[3 * 20 + 3] === 0);
  const mv = P.transformMask(m, { dx: 5, dy: 0 }); assert.ok(mv.data[9 * 20 + 14] > 200 && mv.data[9 * 20 + 9] === 0);
  const rot = P.transformMask(newMask(20, 20), { rot: 45 }); assert.ok(rot.data.every(v => v === 0));
  const bar = newMask(20, 20); for (let x = 4; x < 16; x++) for (let y = 9; y < 11; y++) bar.data[y * 20 + x] = 255;
  const r90 = P.transformMask(bar, { rot: 90 }); assert.ok(r90.data[5 * 20 + 10] > 128 && r90.data[10 * 20 + 5] < 20);
});
t('isEmptyPixels', () => { assert.equal(P.isEmptyPixels(new Uint8ClampedArray(16)), true); assert.equal(P.isEmptyPixels(new Uint8ClampedArray([0, 0, 0, 1])), false); });
console.log(n + ' passed');
{ const w = 60, h = 60, g = new Uint8ClampedArray(w * h * 4); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = (y * w + x) * 4; g[i] = g[i + 1] = g[i + 2] = Math.round(x * 255 / (w - 1)); g[i + 3] = 255; }
  assert.equal(P.focusAreaMask(g, w, h, 50).data.every(v => v === 0), true); console.log('ok focus area ignores a smooth gradient'); }
