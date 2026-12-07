// Unit tests for retouching maths. Run: node tests/retouch.test.mjs
import assert from 'node:assert/strict';
import * as R from '../src/editor/retouch.ts';
import * as P from '../src/editor/pixels.ts';
import * as A from '../src/editor/adjust.ts';
import { histogram, histStats } from '../src/editor/histogram.ts';
import { BUILTIN_BRUSHES, serializePresets, parsePresets, cleanPreset } from '../src/editor/brushPresets.ts';
import * as PN from '../src/editor/panels.ts';
import { shapePoints, polygonPoints, dashArray } from '../src/editor/shapes.ts';
import { edgeMap, snapToEdge } from '../src/editor/edges.ts';

let failed = 0;
const test = (name, fn) => { try { fn(); console.log(`PASS  ${name}`); } catch (e) { failed++; console.log(`FAIL  ${name}\n      ${e.message}`); } };
const mk = (w, h, rgba) => { const data = new Uint8ClampedArray(w * h * 4); for (let i = 0; i < w * h; i++) data.set(rgba, i * 4); return { data, width: w, height: h }; };
const px = (img, x, y) => Array.from(img.data.slice((y * img.width + x) * 4, (y * img.width + x) * 4 + 4));

test('dodge lightens, burn darkens midtones', () => {
  const a = mk(9, 9, [120, 120, 120, 255]), b = mk(9, 9, [120, 120, 120, 255]);
  R.dodgeBurn(a, 4.5, 4.5, 4, 1, 0.5, 'dodge', 'midtones'); R.dodgeBurn(b, 4.5, 4.5, 4, 1, 0.5, 'burn', 'midtones');
  assert.ok(px(a, 4, 4)[0] > 120); assert.ok(px(b, 4, 4)[0] < 120);
});
test('dodge range "shadows" barely touches highlights', () => {
  const a = mk(9, 9, [250, 250, 250, 255]); R.dodgeBurn(a, 4.5, 4.5, 4, 1, 1, 'burn', 'shadows');
  assert.ok(px(a, 4, 4)[0] >= 249);
});
test('selection weight 0 blocks changes', () => {
  const a = mk(9, 9, [120, 120, 120, 255]); R.dodgeBurn(a, 4.5, 4.5, 4, 1, 1, 'dodge', 'midtones', () => 0);
  assert.deepEqual(px(a, 4, 4), [120, 120, 120, 255]);
});
test('sponge desaturates and saturates', () => {
  const a = mk(9, 9, [200, 100, 100, 255]), b = mk(9, 9, [200, 100, 100, 255]);
  R.sponge(a, 4.5, 4.5, 4, 1, 1, 'desaturate'); R.sponge(b, 4.5, 4.5, 4, 1, 1, 'saturate');
  assert.ok(px(a, 4, 4)[0] - px(a, 4, 4)[1] < 100); assert.ok(px(b, 4, 4)[0] - px(b, 4, 4)[1] > 100);
});
test('smudge drags colour across a boundary', () => {
  const img = mk(40, 11, [0, 0, 0, 255]); for (let y = 0; y < 11; y++) for (let x = 0; x < 10; x++) img.data.set([255, 255, 255, 255], (y * 40 + x) * 4);
  const carry = R.startCarry(img, 8, 5, 4);
  for (let x = 9; x < 24; x++) R.smudgeDab(img, x, 5, 4, 0.8, 0.8, carry);
  assert.ok(px(img, 14, 5)[0] > 20, 'white pulled into the black area');
});
test('colour replace keeps lightness and respects tolerance', () => {
  const img = mk(9, 9, [200, 40, 40, 255]); img.data.set([0, 0, 255, 255], 0);
  R.colorReplaceDab(img, 4.5, 4.5, 4, 1, [200, 40, 40], 0.2, [0, 255, 0]);
  const p = px(img, 4, 4); assert.ok(p[1] > p[0] && p[1] > p[2], 'turned green');
  assert.deepEqual(px(img, 0, 0), [0, 0, 255, 255]);
});
test('history brush restores pixels from source', () => {
  const img = mk(9, 9, [0, 0, 0, 255]), src = mk(9, 9, [255, 0, 0, 255]);
  R.restoreDab(img, src, 4.5, 4.5, 4, 1, 1); assert.deepEqual(px(img, 4, 4), [255, 0, 0, 255]);
});
test('background eraser removes similar colour but keeps others', () => {
  const img = mk(11, 11, [255, 255, 255, 255]); img.data.set([0, 0, 0, 255], (5 * 11 + 5) * 4);
  R.eraseBackgroundDab(img, 5.5, 5.5, 5, 1, [255, 255, 255], 0.2);
  assert.equal(px(img, 3, 5)[3], 0); assert.equal(px(img, 5, 5)[3], 255);
});
test('magic eraser clears masked pixels', () => {
  const img = mk(4, 4, [1, 2, 3, 255]), m = new Uint8ClampedArray(16); m[5] = 255;
  R.eraseMask(img, m); assert.equal(px(img, 1, 1)[3], 0); assert.equal(px(img, 0, 0)[3], 255);
});
test('heal copies texture but matches colour', () => {
  const img = mk(30, 10, [50, 50, 50, 255]);
  for (let y = 0; y < 10; y++) for (let x = 15; x < 30; x++) img.data.set([200 + (x % 2) * 10, 200, 200, 255], (y * 30 + x) * 4);
  R.healDab(img, { data: new Uint8ClampedArray(img.data), width: 30, height: 10 }, 15, 0, 5, 5, 3, 1);
  const p = px(img, 5, 5); assert.ok(p[0] < 80, `colour matched to target, got ${p[0]}`);
});
test('patch fills with shifted source, colour matched', () => {
  const img = mk(20, 10, [40, 40, 40, 255]); for (let y = 0; y < 10; y++) for (let x = 10; x < 20; x++) img.data.set([180, 180, 180, 255], (y * 20 + x) * 4);
  const m = new Uint8ClampedArray(200); m[5 * 20 + 3] = 255; R.patchFill(img, m, 10, 0);
  assert.ok(Math.abs(px(img, 3, 5)[0] - 40) < 3);
});
test('inpaint fills a hole from surroundings', () => {
  const img = mk(15, 15, [90, 140, 200, 255]), m = new Uint8ClampedArray(225);
  for (let y = 6; y < 9; y++) for (let x = 6; x < 9; x++) { m[y * 15 + x] = 255; img.data.set([255, 0, 0, 255], (y * 15 + x) * 4); }
  R.inpaintMasked(img, m);
  const p = px(img, 7, 7); assert.ok(Math.abs(p[0] - 90) < 3 && Math.abs(p[2] - 200) < 3 && p[3] === 255, JSON.stringify(p));
});
test('red eye reduces red only where it is red', () => {
  const img = mk(11, 11, [220, 40, 40, 255]); img.data.set([120, 120, 120, 255], 0);
  const n = R.removeRedEye(img, 5.5, 5.5, 5, 1);
  assert.ok(n > 0 && px(img, 5, 5)[0] < 120); assert.deepEqual(px(img, 0, 0), [120, 120, 120, 255]);
});
test('pencil is hard-edged and honours opacity', () => {
  const img = mk(9, 9, [0, 0, 0, 0]); R.pencilDab(img, 4.5, 4.5, 2, [255, 0, 0], 1);
  assert.deepEqual(px(img, 4, 4), [255, 0, 0, 255]); assert.equal(px(img, 0, 0)[3], 0);
});
test('inpaintRegion only works on a window around the mask, not the whole picture', () => {
  const img = mk(200, 200, [10, 200, 10, 255]), m = { w: 200, h: 200, data: new Uint8ClampedArray(40000) };
  for (let y = 100; y < 103; y++) for (let x = 100; x < 103; x++) { m.data[y * 200 + x] = 255; img.data.set([255, 0, 0, 255], (y * 200 + x) * 4); }
  const r = R.inpaintRegion(img, m); assert.ok(r && r.w < 80 && r.h < 80);
  const p = px(img, 101, 101); assert.ok(p[0] < 30 && p[1] > 170, JSON.stringify(p));
});
test('magnetic lasso snaps to a nearby edge and ignores flat areas', () => {
  const img = mk(40, 20, [0, 0, 0, 255]); for (let y = 0; y < 20; y++) for (let x = 20; x < 40; x++) img.data.set([255, 255, 255, 255], (y * 40 + x) * 4);
  const m = edgeMap(img.data, 40, 20), s = snapToEdge(m, 17, 10, 6);
  assert.ok(Math.abs(s.x - 20.5) <= 1.6, `snapped to ${s.x}`);
  const flat = snapToEdge(m, 5, 10, 3); assert.deepEqual(flat, { x: 5, y: 10 });
});
test('shape geometry: polygon, star, arrow, heart stay inside the box', () => {
  assert.equal(polygonPoints(100, 100, 6).length, 6); assert.equal(shapePoints('star', 100, 100, 5).length, 10);
  assert.equal(shapePoints('rect', 10, 10), null);
  for (const k of ['polygon', 'star', 'arrow', 'heart']) for (const p of shapePoints(k, 200, 100, 5)) assert.ok(p.x >= -0.01 && p.x <= 200.01 && p.y >= -0.01 && p.y <= 100.01, k);
  assert.deepEqual(dashArray('solid', 4), []); assert.equal(dashArray('dashed', 4).length, 2);
});
test('selection: smooth, border, grow, similar, channel', () => {
  const w = 40, h = 40, img = mk(w, h, [200, 0, 0, 255]);
  for (let y = 0; y < h; y++) for (let x = 20; x < w; x++) img.data.set([0, 0, 200, 255], (y * w + x) * 4);
  const m = P.newMask(w, h); for (let y = 10; y < 30; y++) for (let x = 5; x < 10; x++) m.data[y * w + x] = 255;
  const g = P.growByColor(img.data, w, h, m, 10), cnt = a => a.data.filter(v => v > 127).length;
  assert.equal(g.data[20 * w + 19] > 127, true); assert.equal(g.data[20 * w + 20] > 127, false, 'grow stops at the colour edge');
  assert.ok(cnt(g) > cnt(m));
  const s = P.similarByColor(img.data, w, h, m, 10); assert.equal(s.data[0] > 127, true); assert.equal(s.data[39] > 127, false);
  const b = P.borderMask(m, 2); assert.ok(cnt(b) > 0 && b.data[20 * w + 7] === 0, 'border is hollow in the middle');
  const sm = P.smoothMask(m, 2); assert.ok(cnt(sm) > 0);
  assert.equal(P.channelMask(img.data, w, h, 0).data[0], 200); assert.equal(P.channelMask(img.data, w, h, 2).data[39], 200);
});
test('colour balance pushes midtones toward red; neutral does nothing; photo filter warms', () => {
  const grey = () => new Uint8ClampedArray([128, 128, 128, 255]);
  const n = grey(); A.applyAdjust(n, { ...A.NEUTRAL_ADJUST }); assert.deepEqual(Array.from(n), [128, 128, 128, 255]);
  const cb = A.NEUTRAL_BALANCE(); cb.midtones.r = 60; cb.preserveLuminosity = false;
  const a = grey(); A.applyAdjust(a, { ...A.NEUTRAL_ADJUST, colorBalance: cb }); assert.ok(a[0] > 128 + 20 && a[1] === 128, Array.from(a).join());
  const w = grey(); A.applyAdjust(w, { ...A.NEUTRAL_ADJUST, photoFilter: { color: '#ec8a00', density: 60, preserveLuminosity: true } }); assert.ok(w[0] > w[2] + 15, Array.from(w).join());
  const z = grey(); A.applyAdjust(z, { ...A.NEUTRAL_ADJUST, photoFilter: { color: '#ec8a00', density: 0, preserveLuminosity: true } }); assert.deepEqual(Array.from(z), [128, 128, 128, 255]);
});
test('histogram counts channels and ignores transparent pixels', () => {
  const d = new Uint8ClampedArray([255, 0, 0, 255, 255, 0, 0, 255, 0, 0, 255, 255, 9, 9, 9, 0]); const h = histogram(d);
  assert.equal(h.count, 3); assert.equal(h.r[255], 2); assert.equal(h.b[255], 1); assert.equal(histStats(h.r).median, 255);
});
test('brush presets: round trip, validation, wrong file', () => {
  const back = parsePresets(serializePresets(BUILTIN_BRUSHES)); assert.equal(back.presets.length, BUILTIN_BRUSHES.length); assert.equal(back.skipped, 0);
  assert.deepEqual(back.presets[3], BUILTIN_BRUSHES[3]);
  const bad = parsePresets(JSON.stringify({ kind: 'brush-presets', version: 1, presets: [{ name: 'x', size: 99999, blend: 'nope' }, { size: 3 }, 5] }));
  assert.equal(bad.presets.length, 1); assert.equal(bad.skipped, 2); assert.equal(bad.presets[0].size, 1000); assert.equal(bad.presets[0].blend, 'normal');
  assert.throws(() => parsePresets('{"hello":1}')); assert.throws(() => parsePresets('not json')); assert.equal(cleanPreset(null), null);
});
test('panels: hide/show/move keep a valid active tab; workspaces sanitise saved data', () => {
  let l = PN.DEFAULT_LAYOUT; assert.ok(PN.panelsIn(l, 'a').some(p => p.id === 'layers'));
  l = PN.hidePanel(l, 'layers'); assert.notEqual(l.layersTab, 'layers'); assert.ok(PN.panelsIn(l, 'a').some(p => p.id === l.layersTab));
  l = PN.showPanel(l, 'histogram'); assert.equal(l.layersTab, 'histogram'); assert.equal(l.hidden.includes('histogram'), false);
  l = PN.movePanel(l, 'histogram', 'b'); assert.equal(l.aiTab, 'histogram'); assert.ok(PN.panelsIn(l, 'b').some(p => p.id === 'histogram')); assert.equal(PN.panelsIn(l, 'a').some(p => p.id === 'histogram'), false);
  const s = PN.sanitizeLayout({ hidden: ['layers', 'evil'], dock: { layers: 'z', paths: 'b' }, layersTab: 'nope', aiDock: false }); assert.deepEqual(s.hidden, ['layers']); assert.deepEqual(s.dock, { paths: 'b' }); assert.equal(s.layersTab, undefined); assert.equal(s.aiDock, false);
  for (const w of PN.BUILTIN_WORKSPACES) assert.ok(PN.panelsIn(w.layout, 'a').some(p => p.id === w.layout.layersTab) && PN.panelsIn(w.layout, 'b').some(p => p.id === w.layout.aiTab), w.name);
});
if (failed) { console.log(`\n${failed} failed`); process.exit(1); } else console.log('\nall retouch tests passed');
