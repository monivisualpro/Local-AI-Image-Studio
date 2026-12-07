import assert from 'node:assert/strict';
import { statOf, stackLayers, STACK_MODES } from '../src/editor/stackModes.ts';
let n = 0; const t = (name, f) => { f(); n++; console.log('ok -', name); };
const one = (r, g, b, a = 255) => new Uint8ClampedArray([r, g, b, a]);
t('mean, median (odd and even), minimum, maximum, range, summation', () => {
  const v = [10, 40, 200];
  assert.equal(statOf(v, 'mean'), 83); assert.equal(statOf(v, 'median'), 40); assert.equal(statOf([10, 20, 30, 100], 'median'), 25);
  assert.equal(statOf(v, 'minimum'), 10); assert.equal(statOf(v, 'maximum'), 200); assert.equal(statOf(v, 'range'), 190); assert.equal(statOf(v, 'summation'), 250); assert.equal(statOf([200, 200], 'summation'), 255);
});
t('variance and standard deviation: a 0/255 split gives full scale, equal values give 0', () => {
  assert.equal(statOf([0, 255], 'variance'), 255); assert.equal(statOf([0, 255], 'stddev'), 255); assert.equal(statOf([90, 90, 90], 'variance'), 0); assert.equal(statOf([90, 90, 90], 'stddev'), 0);
  assert.equal(statOf([100, 120], 'stddev'), 20);      // population sd 10 × 2
});
t('skewness: symmetric is 128, a long bright tail goes above, a long dark tail below; kurtosis of equal values is 0', () => {
  assert.equal(statOf([50, 100, 150], 'skewness'), 128); assert.ok(statOf([10, 10, 10, 200], 'skewness') > 128); assert.ok(statOf([200, 200, 200, 10], 'skewness') < 128);
  assert.equal(statOf([7, 7, 7], 'skewness'), 128); assert.equal(statOf([7, 7, 7], 'kurtosis'), 0);
  assert.equal(statOf([0, 255], 'kurtosis'), 40);      // two equal masses: kurtosis 1
  assert.ok(statOf([100, 100, 100, 100, 100, 100, 100, 100, 100, 0], 'kurtosis') > statOf([0, 255], 'kurtosis'));
});
t('entropy: 0 when equal, 255 when all different, in between for mixes', () => {
  assert.equal(statOf([5, 5, 5, 5], 'entropy'), 0); assert.equal(statOf([1, 2, 3, 4], 'entropy'), 255); const m = statOf([1, 1, 2, 3], 'entropy'); assert.ok(m > 0 && m < 255); assert.equal(statOf([9], 'entropy'), 0);
});
t('stackLayers works per pixel and channel and ignores transparent pixels', () => {
  const a = new Uint8ClampedArray([10, 100, 200, 255, 0, 0, 0, 0]), b = new Uint8ClampedArray([30, 120, 100, 255, 50, 60, 70, 255]), c = new Uint8ClampedArray([20, 110, 150, 255, 0, 0, 0, 0]);
  const mean = stackLayers([a, b, c], 'mean'); assert.deepEqual([...mean], [20, 110, 150, 255, 50, 60, 70, 255]);
  const mx = stackLayers([a, b, c], 'maximum'); assert.deepEqual([...mx.slice(0, 4)], [30, 120, 200, 255]);
  assert.deepEqual([...stackLayers([a, c], 'mean').slice(4)], [0, 0, 0, 0]);      // nothing opaque there: stays transparent
  assert.deepEqual([...stackLayers([one(9, 9, 9, 128)], 'median')], [9, 9, 9, 128]);
});
t('stackLayers rejects empty and mismatched stacks; every mode is listed with a note', () => {
  assert.throws(() => stackLayers([], 'mean')); assert.throws(() => stackLayers([one(1, 1, 1), new Uint8ClampedArray(8)], 'mean')); assert.equal(STACK_MODES.length, 11); assert.ok(STACK_MODES.every(m => m.note.length > 8));
  for (const m of STACK_MODES) assert.ok(stackLayers([one(10, 20, 30), one(200, 100, 50)], m.id).every(v => v >= 0 && v <= 255));
});
console.log(n + ' tests passed');
