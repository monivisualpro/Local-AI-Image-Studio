import assert from 'node:assert/strict';
import { renderFill, defaultFill, effectiveMask, isDefaultMaskProps, maskPropsKey, luminosityMask, vectorMaskKey, cloneFill } from '../src/editor/fillMask.ts';
import { newMask } from '../src/editor/pixels.ts';
import { cornerAnchor } from '../src/editor/paths.ts';
import { applyAdjust, NEUTRAL_ADJUST, isNeutralAdjust, cloneAdjust } from '../src/editor/adjust.ts';
import { parseCube, registerLut, getLut, cubeToB64, cubeFromB64 } from '../src/editor/tone.ts';
let n = 0; const t = (name, fn) => { fn(); n++; console.log('ok -', name); };
const px = (d, w, x, y) => [...d.slice((y * w + x) * 4, (y * w + x) * 4 + 4)];

t('solid fill covers every pixel with the colour', () => { const d = renderFill({ type: 'solid', color: '#102030' }, 3, 2); assert.deepEqual(px(d, 3, 2, 1), [16, 32, 48, 255]); assert.equal(d.length, 24); });
t('linear gradient goes from the first to the last stop (left to right at 90 degrees)', () => {
  const g = { type: 'gradient', kind: 'linear', stops: [{ t: 0, color: '#000000' }, { t: 1, color: '#ffffff' }], angle: 90, scale: 100, reverse: false };
  const d = renderFill(g, 100, 10); assert.ok(px(d, 100, 0, 5)[0] < 8); assert.ok(px(d, 100, 99, 5)[0] > 247); assert.ok(Math.abs(px(d, 100, 50, 5)[0] - 128) < 8);
  assert.equal(px(d, 100, 50, 0)[0], px(d, 100, 50, 9)[0]);
});
t('gradient angle 0 runs bottom to top; reverse flips it', () => {
  const g = { type: 'gradient', kind: 'linear', stops: [{ t: 0, color: '#000000' }, { t: 1, color: '#ffffff' }], angle: 0, scale: 100, reverse: false };
  const d = renderFill(g, 10, 100); assert.ok(px(d, 10, 5, 99)[0] < 8); assert.ok(px(d, 10, 5, 0)[0] > 247);
  const r = renderFill({ ...g, reverse: true }, 10, 100); assert.ok(px(r, 10, 5, 99)[0] > 247);
});
t('radial gradient is symmetric about the centre', () => {
  const g = { type: 'gradient', kind: 'radial', stops: [{ t: 0, color: '#ffffff' }, { t: 1, color: '#000000' }], angle: 0, scale: 100, reverse: false };
  const d = renderFill(g, 41, 41); assert.ok(px(d, 41, 20, 20)[0] > 240); assert.equal(px(d, 41, 10, 20)[0], px(d, 41, 30, 20)[0]); assert.ok(px(d, 41, 20, 20)[0] > px(d, 41, 5, 20)[0]);
});
t('stop alpha gives a transparent end', () => {
  const g = { type: 'gradient', kind: 'linear', stops: [{ t: 0, color: '#ff0000', alpha: 0 }, { t: 1, color: '#ff0000' }], angle: 90, scale: 100, reverse: false };
  const d = renderFill(g, 50, 4); assert.ok(px(d, 50, 0, 1)[3] < 10); assert.ok(px(d, 50, 49, 1)[3] > 245);
});
t('pattern fill tiles the pattern and scales it', () => {
  const tile = { w: 2, h: 1, data: new Uint8ClampedArray([255, 0, 0, 255, 0, 0, 255, 255]) }, of = () => tile;
  const d = renderFill({ type: 'pattern', id: 'x', scale: 100 }, 6, 1, of); assert.deepEqual([px(d, 6, 0, 0)[0], px(d, 6, 1, 0)[2], px(d, 6, 2, 0)[0], px(d, 6, 5, 0)[2]], [255, 255, 255, 255]);
  const s = renderFill({ type: 'pattern', id: 'x', scale: 200 }, 8, 1, of); assert.deepEqual([px(s, 8, 0, 0)[0], px(s, 8, 1, 0)[0], px(s, 8, 2, 0)[2], px(s, 8, 3, 0)[2]], [255, 255, 255, 255]);
});
t('built-in pattern resolves without a resolver', () => { const d = renderFill({ type: 'pattern', id: 'checker', scale: 100 }, 64, 64); assert.equal(d.length, 64 * 64 * 4); assert.equal(px(d, 64, 0, 0)[3], 255); });
t('default fills and clone are independent', () => { const a = defaultFill('gradient'), b = cloneFill(a); b.stops[0].color = '#000000'; assert.notEqual(a.stops[0].color, '#000000'); assert.equal(defaultFill('solid', '#fff').type, 'solid'); });

t('default mask properties change nothing', () => { const m = newMask(4, 4, 200); assert.equal(effectiveMask(m, { density: 1, feather: 0 }), m); assert.ok(isDefaultMaskProps(null)); assert.equal(maskPropsKey({ density: 1, feather: 0 }), ''); });
t('density 0 lets everything through, 0.5 halves the hidden part', () => {
  const m = newMask(2, 1, 0); m.data[1] = 255;
  assert.deepEqual([...effectiveMask(m, { density: 0, feather: 0 }).data], [255, 255]);
  const h = effectiveMask(m, { density: 0.5, feather: 0 }); assert.ok(Math.abs(h.data[0] - 128) <= 1); assert.equal(h.data[1], 255);
});
t('feather softens a hard edge and leaves the stored mask untouched', () => {
  const m = newMask(40, 1, 0); for (let x = 20; x < 40; x++) m.data[x] = 255; const before = [...m.data];
  const f = effectiveMask(m, { density: 1, feather: 6 }); assert.ok(f.data[19] > 0 && f.data[19] < 255 && f.data[20] > 0 && f.data[20] < 255); assert.deepEqual([...m.data], before);
});
t('vector mask key changes with the path and with on/off', () => {
  const p = { id: 'a', name: 'p', subs: [{ pts: [cornerAnchor(0, 0), cornerAnchor(10, 0), cornerAnchor(10, 10)], closed: true }] };
  const a = vectorMaskKey({ path: p, on: true }); p.subs[0].pts[2].y = 11;
  assert.notEqual(a, vectorMaskKey({ path: p, on: true })); assert.notEqual(vectorMaskKey({ path: p, on: true }), vectorMaskKey({ path: p, on: false })); assert.equal(vectorMaskKey(null), '');
});

const ramp = new Uint8ClampedArray([0, 0, 0, 255, 128, 128, 128, 255, 255, 255, 255, 255, 255, 255, 255, 0]);
t('lights mask is high for bright, low for dark; darks is the opposite; transparent stays 0', () => {
  const L = luminosityMask(ramp, 4, 1, { zone: 'lights', threshold: 128, softness: 40 }), D = luminosityMask(ramp, 4, 1, { zone: 'darks', threshold: 128, softness: 40 });
  assert.ok(L.data[0] === 0 && L.data[2] === 255 && Math.abs(L.data[1] - 128) <= 2 && L.data[3] === 0);
  assert.ok(D.data[0] === 255 && D.data[2] === 0 && D.data[3] === 0);
});
t('midtones mask peaks in the middle and is low at both ends', () => {
  const M = luminosityMask(ramp, 4, 1, { zone: 'mids', threshold: 128, softness: 40 }); assert.equal(M.data[1], 255); assert.ok(M.data[0] < 30 && M.data[2] < 30);
});
t('hard threshold (softness 0) splits at the threshold', () => {
  const d = new Uint8ClampedArray([99, 99, 99, 255, 101, 101, 101, 255]), m = luminosityMask(d, 2, 1, { zone: 'lights', threshold: 100, softness: 0 }); assert.deepEqual([...m.data], [0, 255]);
});

const idCube = (n, f = v => v) => { const a = []; for (let b = 0; b < n; b++) for (let g = 0; g < n; g++) for (let r = 0; r < n; r++) a.push(f(r / (n - 1)), f(g / (n - 1)), f(b / (n - 1))); return `LUT_3D_SIZE ${n}\n` + a.map(v => v.toFixed(6)).join(' ').replace(/((?:\S+ ){2}\S+) /g, '$1\n'); };
t('colour lookup adjustment: identity table changes nothing, an inverting table inverts', () => {
  const idc = parseCube(idCube(5)), inv = parseCube(idCube(5, v => 1 - v)), a = registerLut(idc), b = registerLut(inv);
  const d = new Uint8ClampedArray([200, 100, 50, 255]); applyAdjust(d, { ...NEUTRAL_ADJUST, lookup: { id: a, name: 'id', strength: 100 } }); assert.ok(Math.abs(d[0] - 200) <= 1 && Math.abs(d[1] - 100) <= 1 && Math.abs(d[2] - 50) <= 1 && d[3] === 255);
  const e = new Uint8ClampedArray([200, 100, 50, 255]); applyAdjust(e, { ...NEUTRAL_ADJUST, lookup: { id: b, name: 'inv', strength: 100 } }); assert.ok(Math.abs(e[0] - 55) <= 2 && Math.abs(e[1] - 155) <= 2 && Math.abs(e[2] - 205) <= 2);
  const h = new Uint8ClampedArray([200, 100, 50, 255]); applyAdjust(h, { ...NEUTRAL_ADJUST, lookup: { id: b, name: 'inv', strength: 50 } }); assert.ok(Math.abs(h[0] - 127) <= 3);
});
t('lookup counts as non-neutral only while it has strength; clone copies it', () => {
  assert.equal(isNeutralAdjust({ ...NEUTRAL_ADJUST, lookup: { id: 'x', name: 'x', strength: 0 } }), true); assert.equal(isNeutralAdjust({ ...NEUTRAL_ADJUST, lookup: { id: 'x', name: 'x', strength: 40 } }), false);
  const p = { ...NEUTRAL_ADJUST, lookup: { id: 'x', name: 'x', strength: 40 } }, c = cloneAdjust(p); c.lookup.strength = 1; assert.equal(p.lookup.strength, 40);
});
t('lookup table survives the base64 round trip used by project files', () => {
  const c = parseCube(idCube(4, v => v * v)), r = cubeFromB64(cubeToB64(c)); assert.equal(r.size, 4); assert.deepEqual([...r.data], [...c.data]); assert.ok(getLut(registerLut(r, 'fixed')) && getLut('fixed'));
});
console.log(n, 'passed');
import { pathDocToLayer, pathLayerToDoc, docToLayerPt, layerToDocPt, rectPath } from '../src/editor/fillMask.ts';
const xf = { cx: 300, cy: 200, sx: 2, sy: -1.5, rot: 0.6, cw: 100, ch: 80 };
t('document <-> layer coordinates round trip, including rotation, scale and flip', () => {
  for (const [x, y] of [[0, 0], [100, 80], [37, 11], [300, 200]]) { const d = layerToDocPt(xf, x, y), b = docToLayerPt(xf, d.x, d.y); assert.ok(Math.abs(b.x - x) < 1e-9 && Math.abs(b.y - y) < 1e-9); }
  const c = layerToDocPt(xf, 50, 40); assert.ok(Math.abs(c.x - 300) < 1e-9 && Math.abs(c.y - 200) < 1e-9);   // layer centre sits at (cx, cy)
});
t('a path with handles survives doc -> layer -> doc', () => {
  const p = { id: 'a', name: 'p', subs: [{ pts: [{ x: 280, y: 190, hin: { x: -10, y: 4 }, hout: { x: 12, y: -3 }, smooth: true }, { x: 340, y: 220, hin: { x: 0, y: 0 }, hout: { x: 0, y: 0 }, smooth: false }], closed: true }] };
  const back = pathLayerToDoc(pathDocToLayer(p, xf), xf); for (let i = 0; i < 2; i++) { const a = p.subs[0].pts[i], b = back.subs[0].pts[i]; for (const k of ['x', 'y']) assert.ok(Math.abs(a[k] - b[k]) < 1e-6); for (const h of ['hin', 'hout']) for (const k of ['x', 'y']) assert.ok(Math.abs(a[h][k] - b[h][k]) < 1e-6); }
  assert.notEqual(pathDocToLayer(p, xf).subs[0].pts[0].x, p.subs[0].pts[0].x);
});
t('rectPath is a closed rectangle of the given size', () => { const r = rectPath(30, 20); assert.equal(r.subs[0].pts.length, 4); assert.ok(r.subs[0].closed); assert.deepEqual([r.subs[0].pts[2].x, r.subs[0].pts[2].y], [30, 20]); });
console.log(n, 'passed (with geometry)');
