import test from 'node:test';
import assert from 'node:assert/strict';
import { newSlot, transformMatrix, resolveMapping, mapPoint, isTranslation, offsetOf, sampleBilinear, overlayBlend, patchSlot } from '../src/editor/algo/cloneSource.ts';

const close = (a, b, e = 1e-9) => assert.ok(Math.abs(a - b) < e, `${a} vs ${b}`);
const img = (w, h, f) => { const d = new Uint8ClampedArray(w * h * 4); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) d.set(f(x, y), (y * w + x) * 4); return { data: d, width: w, height: h }; };

test('identity transform is a pure translation; offset = anchor - source', () => {
  const s = { ...newSlot(), source: { x: 10, y: 20 } }, r = resolveMapping(s, true, { x: 50, y: 60 });
  assert.ok(isTranslation(r.map)); assert.deepEqual(offsetOf(r.map), { x: 40, y: 40 });
  const p = mapPoint(r.map, 55, 62); close(p.x, 15); close(p.y, 22);
});
test('aligned strokes keep the slot anchor; non-aligned pair each stroke start', () => {
  const s = { ...newSlot(), source: { x: 0, y: 0 }, anchor: { x: 100, y: 100 } };
  assert.deepEqual(resolveMapping(s, true, { x: 300, y: 300 }).map.anchor, { x: 100, y: 100 });
  const na = resolveMapping(s, false, { x: 300, y: 300 }); assert.deepEqual(na.map.anchor, { x: 300, y: 300 }); assert.equal(na.anchor, null);
  assert.equal(resolveMapping(newSlot(), true, { x: 1, y: 1 }), null);
});
test('scale 200% reads the source at half the distance; flipH mirrors; 90° rotation turns counter-clockwise on screen', () => {
  const sc = { source: { x: 0, y: 0 }, anchor: { x: 0, y: 0 }, m: transformMatrix([200, 200], 0, false, false) };
  close(mapPoint(sc, 10, 0).x, 5);
  const fl = { source: { x: 0, y: 0 }, anchor: { x: 0, y: 0 }, m: transformMatrix([100, 100], 0, true, false) };
  close(mapPoint(fl, 10, 4).x, -10); close(mapPoint(fl, 10, 4).y, 4);
  // source rotated 90° CCW on screen: the source's up (0,-1) lands to the left of the destination's centre, so a point right of the anchor reads from below... check by round trip
  const ro = { source: { x: 0, y: 0 }, anchor: { x: 0, y: 0 }, m: transformMatrix([100, 100], 90, false, false) };
  const q = mapPoint(ro, 10, 0); close(q.x, 0, 1e-9); close(q.y, 10, 1e-9);   // CCW: source-down lands on destination-right
  const back = { source: { x: 0, y: 0 }, anchor: { x: 0, y: 0 }, m: transformMatrix([100, 100], -90, false, false) };
  close(mapPoint(back, 10, 0).y, -q.y, 1e-9);
});
test('bilinear sampling is exact at pixel centres, blends between, premultiplies alpha, and is transparent outside', () => {
  const im = img(2, 1, x => (x === 0 ? [255, 0, 0, 255] : [0, 0, 255, 255]));
  assert.deepEqual(sampleBilinear(im, 0.5, 0.5).map(Math.round), [255, 0, 0, 255]);
  assert.deepEqual(sampleBilinear(im, 1, 0.5).map(Math.round), [128, 0, 128, 255]);
  assert.equal(sampleBilinear(im, -5, 0.5)[3], 0);
  const a = img(2, 1, x => (x === 0 ? [200, 0, 0, 255] : [0, 255, 0, 0]));   // transparent green must not bleed into the red edge
  const m = sampleBilinear(a, 1, 0.5); assert.equal(Math.round(m[0]), 200); assert.equal(Math.round(m[1]), 0); assert.equal(Math.round(m[3]), 128);
});
test('overlay blend modes', () => {
  assert.deepEqual(overlayBlend('normal', [10, 20, 30, 255], [100, 100, 100, 255]), [10, 20, 30, 255]);
  assert.deepEqual(overlayBlend('darken', [10, 200, 30, 255], [100, 100, 100, 255]).slice(0, 3), [10, 100, 30]);
  assert.deepEqual(overlayBlend('lighten', [10, 200, 30, 255], [100, 100, 100, 255]).slice(0, 3), [100, 200, 100]);
  assert.deepEqual(overlayBlend('difference', [10, 200, 30, 255], [100, 100, 100, 255]).slice(0, 3), [90, 100, 70]);
  assert.deepEqual(overlayBlend('difference', [10, 200, 30, 255], [100, 100, 100, 0]).slice(0, 3), [10, 200, 30]);   // transparent image: source shows unchanged
});
test('patchSlot: linked W/H keep the ratio, offset moves the source around the anchor', () => {
  let s = newSlot(); s = patchSlot(s, { linked: true }); s = patchSlot(s, { width: 200 }); assert.deepEqual(s.scale, [200, 200]);
  s = patchSlot(s, { height: 100 }); assert.deepEqual(s.scale, [100, 100]);
  s = patchSlot(newSlot(), { width: 50 }); assert.deepEqual(s.scale, [50, 100]);
  let t = { ...newSlot(), source: { x: 10, y: 10 }, anchor: { x: 0, y: 0 } }; t = patchSlot(t, { offsetX: 25 }); assert.deepEqual(t.source, { x: 25, y: 10 });
  assert.equal(patchSlot(newSlot(), { rotation: 270 }).rotation, -90);
});

test('wrap sampling repeats the picture in both directions', () => {
  const img = { width: 4, height: 2, data: new Uint8ClampedArray(4 * 2 * 4) }; for (let x = 0; x < 4; x++) for (let y = 0; y < 2; y++) img.data.set([x * 60, 0, 0, 255], (y * 4 + x) * 4);
  const r = (x, y, wrap) => sampleBilinear(img, x, y, [0, 0, 0, 0], wrap).map(Math.round);
  assert.deepEqual(r(5.5, 0.5, true), [60, 0, 0, 255]);      // x=5 wraps to 1
  assert.deepEqual(r(0, 0.5, true), [90, 0, 0, 255]);        // halfway between x=3 and x=0
  assert.equal(r(5.5, 0.5, false)[3], 0);                    // without wrap the outside is empty
  assert.deepEqual(r(1.5, 3.5, true), [60, 0, 0, 255]);      // y wraps too
});
