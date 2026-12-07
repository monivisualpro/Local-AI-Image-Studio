import assert from 'node:assert/strict';
import { applyOp, replayOps, fitInto, cleanOps, registerSource, getSource, hasSource, newSourceId } from '../src/editor/smartObject.ts';
import { skew, distort } from '../src/editor/transformOps.ts';
let n = 0; const t = (name, f) => { f(); n++; console.log('ok', name); };
const img = (w, h, f) => { const d = new Uint8ClampedArray(w * h * 4); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) d.set([...f(x, y), 255], (y * w + x) * 4); return { data: d, width: w, height: h }; };
const a = img(40, 30, (x, y) => [x * 6, y * 8, 100]);
t('replaying ops equals doing them one by one', () => {
  const ops = [{ k: 'skew', h: 15, v: 0 }, { k: 'distort', off: [3, 0, -3, 0, 0, 2, 0, -2] }];
  const direct = distort(skew(a, 15, 0).img, [3, 0, -3, 0, 0, 2, 0, -2]).img, re = replayOps(a, ops);
  assert.equal(re.width, direct.width); assert.equal(re.height, direct.height); assert.deepEqual([...re.data], [...direct.data]);
});
t('every op kind runs', () => {
  for (const o of [{ k: 'skew', h: 10, v: 5 }, { k: 'distort', off: [1, 1, 0, 0, 0, 0, 0, 0] }, { k: 'perspective', h: 20, v: 0 }, { k: 'warp', s: 1, b: 30 }, { k: 'quad', q: [{ x: 2, y: 0 }, { x: 40, y: 0 }, { x: 40, y: 30 }, { x: 0, y: 30 }] },
    { k: 'puppet', pins: [{ sx: 20, sy: 15, dx: 24, dy: 15 }], rigid: true }, { k: 'cas', w: 30, h: 30, amount: 100 }]) { const r = applyOp(a, o); assert.ok(r.width > 0 && r.height > 0, o.k); }
});
t('replay on a replacement source keeps the same canvas size when the sources have the same size', () => {
  const ops = [{ k: 'warp', s: 1, b: 40 }], b = img(40, 30, () => [255, 0, 0]);
  assert.equal(replayOps(a, ops).height, replayOps(b, ops).height);
});
t('fitInto keeps size, centres and keeps aspect', () => {
  const wide = img(80, 20, () => [255, 255, 255]), r = fitInto(wide, 40, 30);
  assert.equal(r.width, 40); assert.equal(r.height, 30);
  const px = (x, y) => r.data[(y * 40 + x) * 4 + 3];
  assert.equal(px(20, 15), 255); assert.equal(px(20, 2), 0); assert.equal(px(20, 28), 0);
});
t('cleanOps drops junk', () => { assert.deepEqual(cleanOps([{ k: 'skew', h: 1, v: 2 }, { k: 'evil' }, null, 5]), [{ k: 'skew', h: 1, v: 2 }]); assert.deepEqual(cleanOps('x'), []); });
t('registry stores and finds sources by id', () => { const id = registerSource({ canvas: { width: 4 }, docJson: '{}' }); assert.ok(hasSource(id)); assert.equal(getSource(id).docJson, '{}'); assert.notEqual(newSourceId(), newSourceId()); assert.equal(hasSource('nope'), false); });
console.log(n + ' passed');
