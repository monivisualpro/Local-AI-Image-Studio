import assert from 'node:assert/strict';
import { findObjects, maskIou, mostlyInside, maskArea } from '../src/editor/objectFinder.ts';
let n = 0; const t = async (name, fn) => { await fn(); n++; console.log('ok -', name); };
const W = 60, H = 60, img = { data: new Uint8ClampedArray(W * H * 4), width: W, height: H };
const rect = (x0, y0, x1, y1) => { const d = new Uint8ClampedArray(W * H); for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) d[y * W + x] = 255; return { w: W, h: H, data: d }; };
// stand-in model: three objects (two separate, one nested inside a bigger one), the rest is background
const objs = [{ m: rect(5, 5, 25, 25), s: 0.95 }, { m: rect(35, 30, 55, 55), s: 0.9 }, { m: rect(40, 35, 50, 45), s: 0.88 }];
let calls = 0;
const model = { async segment(_i, p) { calls++; const { x, y } = p.points[0]; const hit = objs.filter(o => o.m.data[y * W + x] > 127).pop(); return hit ? { mask: hit.m, score: hit.s } : { mask: rect(0, 0, W, H), score: 0.5 }; } };
await t('finds the separate objects, one mask each, and not the background', async () => {
  const r = await findObjects(model, img, { grid: 8, minArea: 0.01 });
  assert.equal(r.length, 2, 'two objects (the nested one is part of the big one)'); assert.ok(r[0].area >= r[1].area);
  assert.ok(r.every(o => o.score >= 0.8));
});
await t('low-confidence and whole-picture masks are dropped', async () => {
  const bad = { async segment() { return { mask: rect(0, 0, W, H), score: 0.99 }; } };
  assert.equal((await findObjects(bad, img, { grid: 4 })).length, 0, 'covers the whole picture');
  const weak = { async segment() { return { mask: rect(10, 10, 30, 30), score: 0.4 }; } };
  assert.equal((await findObjects(weak, img, { grid: 4 })).length, 0, 'low score');
});
await t('points already inside a found object are not asked again (fewer model runs)', async () => {
  calls = 0; await findObjects(model, img, { grid: 8, minArea: 0.01 }); assert.ok(calls < 64, 'calls ' + calls);
});
await t('stop request and cap are respected', async () => {
  assert.equal((await findObjects(model, img, { grid: 8, minArea: 0.01, shouldStop: () => true })).length, 0);
  assert.equal((await findObjects(model, img, { grid: 8, minArea: 0.01, maxObjects: 1 })).length, 1);
});
await t('mask helpers', () => {
  assert.equal(maskArea(rect(0, 0, 10, 10)), 100); assert.equal(maskIou(rect(0, 0, 10, 10), rect(0, 0, 10, 10)), 1); assert.equal(maskIou(rect(0, 0, 10, 10), rect(20, 20, 30, 30)), 0);
  assert.ok(mostlyInside(rect(2, 2, 5, 5), rect(0, 0, 10, 10))); assert.ok(!mostlyInside(rect(0, 0, 10, 10), rect(2, 2, 5, 5)));
});
console.log(`${n} tests passed`);
