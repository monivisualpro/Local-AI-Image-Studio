import assert from 'node:assert/strict';
import * as L from '../src/editor/liquify.ts';
let n = 0; const t = (name, fn) => { fn(); n++; console.log('ok -', name); };
const mk = (w, h, f) => { const d = new Uint8ClampedArray(w * h * 4); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const v = f(x, y), i = (y * w + x) * 4; d[i] = v[0]; d[i + 1] = v[1]; d[i + 2] = v[2]; d[i + 3] = 255; } return { data: d, width: w, height: h }; };
const ramp = mk(60, 60, x => [x * 4, 100, 100]); const px = (im, x, y) => im.data[(y * im.width + x) * 4];
const O = { size: 30, density: 50, rate: 60, pressure: 100 };
t('a new field changes nothing and render returns an exact copy', () => { const f = L.newField(60, 60); assert.ok(L.isFlat(f)); assert.deepEqual(L.renderField(ramp, f).data, ramp.data); assert.throws(() => L.renderField(ramp, L.newField(10, 10))); });
t('forward warp drags pixels along the stroke direction', () => {
  const f = L.newField(60, 60); L.stroke(f, 'push', 20, 30, 40, 30, O); const o = L.renderField(ramp, f);
  assert.ok(px(o, 34, 30) < px(ramp, 34, 30), `${px(o, 34, 30)} vs ${px(ramp, 34, 30)}`);      // content that was left of the brush now sits further right
  assert.equal(px(o, 2, 5), px(ramp, 2, 5)); assert.equal(px(o, 30, 58), px(ramp, 30, 58));    // away from the stroke nothing moves
});
t('twirl rotates content around the brush; clockwise and anticlockwise are opposites', () => {
  const cw = L.newField(60, 60), ccw = L.newField(60, 60); for (let i = 0; i < 8; i++) { L.dab(cw, 'twirl-cw', 30, 30, 0, 0, O); L.dab(ccw, 'twirl-ccw', 30, 30, 0, 0, O); }
  const a = L.renderField(ramp, cw), b = L.renderField(ramp, ccw); assert.notDeepEqual(a.data, ramp.data); assert.notDeepEqual(a.data, b.data); assert.equal(px(a, 30, 30), px(ramp, 30, 30));
  let s = 0; for (let p = 0; p < 3600; p++) s += cw.dx[p] + ccw.dx[p]; assert.ok(Math.abs(s) < 1, `mirror sum ${s}`);
});
t('pucker pulls content towards the centre and bloat pushes it out', () => {
  const pk = L.newField(60, 60), bl = L.newField(60, 60); for (let i = 0; i < 6; i++) { L.dab(pk, 'pucker', 30, 30, 0, 0, O); L.dab(bl, 'bloat', 30, 30, 0, 0, O); }
  const a = L.renderField(ramp, pk), b = L.renderField(ramp, bl);
  assert.ok(px(a, 36, 30) > px(ramp, 36, 30), 'pucker reads from farther out, so the right side looks brighter'); assert.ok(px(b, 36, 30) < px(ramp, 36, 30), 'bloat reads from nearer the middle');
});
t('reconstruct fades a warp back towards the original', () => {
  const f = L.newField(60, 60); L.stroke(f, 'push', 20, 30, 40, 30, O); const before = L.renderField(ramp, f); let e0 = 0; for (let i = 0; i < before.data.length; i += 4) e0 += Math.abs(before.data[i] - ramp.data[i]);
  for (let i = 0; i < 30; i++) L.dab(f, 'reconstruct', 30, 30, 0, 0, { ...O, size: 60, rate: 100 }); const after = L.renderField(ramp, f); let e1 = 0; for (let i = 0; i < after.data.length; i += 4) e1 += Math.abs(after.data[i] - ramp.data[i]);
  assert.ok(e1 < e0 * 0.5, `${e1} vs ${e0}`);
});
t('freeze protects an area from every tool and thaw lifts the protection', () => {
  const f = L.newField(60, 60); for (let i = 0; i < 5; i++) L.dab(f, 'freeze', 30, 30, 0, 0, { ...O, size: 20 }); assert.ok(f.frozen[30 * 60 + 30] > 200);
  L.stroke(f, 'push', 25, 30, 35, 30, { ...O, size: 14 }); assert.ok(Math.abs(f.dx[30 * 60 + 30]) < 0.5, 'frozen centre barely moves');
  for (let i = 0; i < 10; i++) L.dab(f, 'thaw', 30, 30, 0, 0, { ...O, size: 20 }); assert.equal(f.frozen[30 * 60 + 30], 0); L.stroke(f, 'push', 25, 30, 35, 30, { ...O, size: 14 }); assert.ok(Math.abs(f.dx[30 * 60 + 30]) > 1);
});
t('brush size, pressure and density change how much moves', () => {
  const run = o => { const f = L.newField(60, 60); L.stroke(f, 'push', 20, 30, 40, 30, o); let s = 0; for (const v of f.dx) s += Math.abs(v); return s; };
  assert.ok(run({ ...O, size: 40 }) > run({ ...O, size: 12 })); assert.ok(run({ ...O, pressure: 100 }) > run({ ...O, pressure: 30 })); assert.ok(run({ ...O, density: 100 }) > run({ ...O, density: 0 }));
  assert.equal(run({ ...O, pressure: 0 }), 0);
});
t('scaleField carries a warp to a bigger picture with offsets scaled', () => {
  const f = L.newField(30, 30); L.stroke(f, 'push', 8, 15, 22, 15, { ...O, size: 14 }); const big = L.scaleField(f, 90, 90);
  assert.equal(big.w, 90); const i = 15 * 30 + 15, j = 45 * 90 + 45; assert.ok(Math.abs(big.dx[j] - f.dx[i] * 3) < Math.abs(f.dx[i] * 3) * 0.2 + 0.2, `${big.dx[j]} vs ${f.dx[i] * 3}`);
  const small = mk(30, 30, x => [x * 8, 0, 0]), large = mk(90, 90, x => [Math.round(x * 8 / 3), 0, 0]); const a = L.renderField(small, f), b = L.renderField(large, big);
  assert.ok(Math.abs(px(a, 15, 15) - px(b, 45, 45)) < 12, `${px(a, 15, 15)} vs ${px(b, 45, 45)}`);
});
t('alpha is warped with the colours and values stay in range', () => {
  const im = mk(40, 40, x => [255, 0, 0]); for (let i = 0; i < im.data.length; i += 4) im.data[i + 3] = (i / 4) % 40 < 20 ? 255 : 0; const f = L.newField(40, 40); L.stroke(f, 'push', 10, 20, 30, 20, { ...O, size: 20 });
  const o = L.renderField(im, f); assert.ok(o.data.every(v => v >= 0 && v <= 255)); assert.notDeepEqual(o.data, im.data); assert.ok(o.data[(20 * 40 + 22) * 4 + 3] > 0, 'opaque content was dragged over the transparent side'); assert.equal(o.data[(20 * 40 + 2) * 4 + 3], 255);
});
console.log(n + ' tests passed');
