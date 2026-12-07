// Vector mask paths <-> PSD Bezier paths, including a real write/read round trip through the bundled ag-psd library.
import assert from 'node:assert/strict';
import { pathToPsd, psdToPath } from '../src/editor/psdPaths.ts';
import { rectPath, pathDocToLayer, pathLayerToDoc } from '../src/editor/fillMask.ts';
import { writePsd, readPsd } from 'ag-psd';
let n = 0; const t = (name, fn) => { fn(); n++; console.log('ok -', name); };
const z = () => ({ x: 0, y: 0 });
const curved = { id: 'c', name: 'c', subs: [{ closed: true, pts: [
  { x: 10, y: 10, hin: { x: -5, y: 0 }, hout: { x: 5, y: 0 }, smooth: true },
  { x: 90, y: 10, hin: z(), hout: z(), smooth: false },
  { x: 50, y: 70, hin: { x: 8, y: -3 }, hout: { x: -8, y: 3 }, smooth: true }] }, { closed: false, pts: [{ x: 1, y: 1, hin: z(), hout: z(), smooth: false }, { x: 9, y: 9, hin: z(), hout: z(), smooth: false }] }] };
t('a path becomes absolute in/anchor/out knots', () => {
  const p = pathToPsd(curved); assert.equal(p.length, 2);
  assert.deepEqual(p[0].knots[0].points, [5, 10, 10, 10, 15, 10]); assert.equal(p[0].open, false); assert.equal(p[1].open, true); assert.equal(p[0].knots[0].linked, true);
});
t('single-point sub-paths are dropped', () => { assert.equal(pathToPsd({ id: 'x', name: 'x', subs: [{ closed: true, pts: [{ x: 1, y: 1, hin: z(), hout: z(), smooth: false }] }] }).length, 0); });
t('conversion round-trips exactly', () => {
  const { path } = psdToPath(pathToPsd(curved)); assert.deepEqual(path.subs, curved.subs);
});
t('unsupported boolean operations are reported, not hidden', () => {
  const p = pathToPsd(rectPath(10, 10)); p[0].operation = 'subtract'; const r = psdToPath(p); assert.deepEqual(r.unsupported, ['subtract']);
});
t('layer space <-> document space is applied before writing', () => {
  const xf = { cx: 200, cy: 150, sx: 2, sy: 2, rot: 0, cw: 100, ch: 75 };
  const doc = pathLayerToDoc(rectPath(100, 75), xf), k = pathToPsd(doc)[0].knots.map(k => k.points.slice(2, 4));
  assert.deepEqual(k, [[100, 75], [300, 75], [300, 225], [100, 225]]);
  assert.deepEqual(pathDocToLayer(doc, xf).subs, rectPath(100, 75).subs);
});
t('real ag-psd round trip: the vector mask survives write then read', () => {
  const W = 120, H = 90, data = new Uint8ClampedArray(W * H * 4).fill(255);
  const paths = pathToPsd(curved).filter(p => !p.open);
  const buf = writePsd({ width: W, height: H, children: [{ name: 'L', left: 0, top: 0, right: W, bottom: H, imageData: { width: W, height: H, data }, vectorMask: { paths, fillStartsWithAllPixels: false, disable: false, notLink: true } }] }, { generateThumbnail: false });
  const back = readPsd(buf, { skipThumbnail: true, skipLayerImageData: true, skipCompositeImageData: true, useImageData: true });
  const vm = back.children[0].vectorMask; assert.ok(vm, 'vector mask present');
  assert.equal(vm.notLink, true); assert.equal(vm.paths.length, 1);
  const r = psdToPath(vm.paths).path.subs[0];
  assert.equal(r.closed, true); assert.equal(r.pts.length, 3);
  for (let i = 0; i < 3; i++) for (const k of ['x', 'y']) { assert.ok(Math.abs(r.pts[i][k] - curved.subs[0].pts[i][k]) < 0.01, `anchor ${i}${k}`); assert.ok(Math.abs(r.pts[i].hout[k] - curved.subs[0].pts[i].hout[k]) < 0.01, `hout ${i}${k}`); }
});
console.log(`${n} tests passed`);
