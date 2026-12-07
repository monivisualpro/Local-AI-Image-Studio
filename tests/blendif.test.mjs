import assert from 'node:assert/strict';
import { weight, isDefault, clampQuad, applyBlendIf } from '../src/editor/blendIf.ts';
let n = 0; const t = (name, fn) => { fn(); n++; console.log('ok -', name); };
const px = (r, g, b, a = 255) => new Uint8ClampedArray([r, g, b, a]);
t('full range shows everything', () => { for (const v of [0, 1, 128, 254, 255]) assert.equal(weight([0, 0, 255, 255], v), 1); });
t('unsplit black point hides darker values', () => { assert.equal(weight([100, 100, 255, 255], 99), 0); assert.equal(weight([100, 100, 255, 255], 100), 1); });
t('unsplit white point hides lighter values', () => { assert.equal(weight([0, 0, 200, 200], 201), 0); assert.equal(weight([0, 0, 200, 200], 200), 1); });
t('a split black point ramps linearly', () => { const q = [50, 150, 255, 255]; assert.equal(weight(q, 50), 0); assert.ok(Math.abs(weight(q, 100) - 0.5) < 1e-9); assert.equal(weight(q, 150), 1); });
t('a split white point ramps linearly', () => { const q = [0, 0, 100, 200]; assert.equal(weight(q, 100), 1); assert.ok(Math.abs(weight(q, 150) - 0.5) < 1e-9); assert.equal(weight(q, 200), 0); });
t('clampQuad keeps the four values in order', () => { assert.deepEqual(clampQuad([200, 100, 255, 255], 0), [200, 200, 255, 255]); assert.deepEqual(clampQuad([200, 100, 255, 255], 1), [100, 100, 255, 255]); });
t('this-layer range hides the dark pixels of the layer', () => {
  const layer = new Uint8ClampedArray([10, 10, 10, 255, 240, 240, 240, 255]), under = new Uint8ClampedArray(8).fill(128);
  assert.ok(applyBlendIf(layer, under, { gray: { this: [100, 100, 255, 255], under: [0, 0, 255, 255] } }));
  assert.equal(layer[3], 0); assert.equal(layer[7], 255);
});
t('underlying range hides the layer where the backdrop is bright', () => {
  const layer = new Uint8ClampedArray([200, 0, 0, 255, 200, 0, 0, 255]), under = new Uint8ClampedArray([20, 20, 20, 255, 250, 250, 250, 255]);
  applyBlendIf(layer, under, { gray: { this: [0, 0, 255, 255], under: [0, 0, 200, 200] } });
  assert.equal(layer[3], 255); assert.equal(layer[7], 0);
});
t('colour-channel ranges work and a default setting changes nothing', () => {
  const layer = px(255, 10, 10), under = px(0, 0, 0);
  assert.ok(applyBlendIf(layer, under, { r: { this: [0, 0, 200, 200], under: [0, 0, 255, 255] } })); assert.equal(layer[3], 0);
  const l2 = px(1, 2, 3); assert.equal(applyBlendIf(l2, under, { gray: { this: [0, 0, 255, 255], under: [0, 0, 255, 255] } }), false); assert.equal(l2[3], 255); assert.ok(isDefault({}));
});
t('transparent pixels stay transparent', () => { const l = px(10, 10, 10, 0); applyBlendIf(l, px(0, 0, 0), { gray: { this: [100, 100, 255, 255], under: [0, 0, 255, 255] } }); assert.equal(l[3], 0); });
console.log(n, 'tests passed');
