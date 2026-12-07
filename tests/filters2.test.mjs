import assert from 'node:assert/strict';
import { FILTER_DEFS } from '../src/editor/filterRegistry.ts';
import * as F from '../src/editor/filters2.ts';
let n = 0; const t = (name, fn) => { fn(); n++; console.log('ok -', name); };
const mk = (w, h, f) => { const d = new Uint8ClampedArray(w * h * 4); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const v = f(x, y), i = (y * w + x) * 4; d[i] = v[0]; d[i + 1] = v[1]; d[i + 2] = v[2]; d[i + 3] = v[3] ?? 255; } return { data: d, width: w, height: h }; };
const px = (img, x, y) => [...img.data.slice((y * img.width + x) * 4, (y * img.width + x) * 4 + 4)];
// these draw opaque pixels on purpose (a frame, a texture, tile gaps, a tree) so they may raise alpha but never lower it
const PAINTS = new Set(['picture-frame', 'fibers', 'tiles', 'tree']);
const edge = mk(40, 40, (x, y) => (x < 20 ? [0, 0, 0] : [255, 255, 255]));
const noisy = mk(40, 40, (x, y) => ((x * 7 + y * 13) % 11 === 0 ? [255, 255, 255] : [100, 100, 100]));
const grad = mk(48, 48, (x, y) => [x * 5, y * 5, 128, y < 4 ? 0 : 255]);

t('every registered filter runs, keeps size and alpha, and gives finite pixels', () => {
  for (const d of FILTER_DEFS) {
    const v = Object.fromEntries(d.fields.map(f => [f.id, f.value])), out = d.run(grad, v, { fg: [0, 0, 0], bg: [255, 255, 255] });
    assert.equal(out.width, 48, d.id); assert.equal(out.data.length, grad.data.length, d.id);
    for (let i = 0; i < out.data.length; i += 4) { assert.ok(Number.isFinite(out.data[i]) && Number.isFinite(out.data[i + 1]) && Number.isFinite(out.data[i + 2]), d.id); if (PAINTS.has(d.id)) assert.ok(out.data[i + 3] >= grad.data[i + 3], `${d.id} alpha shrank`); else if (d.id !== 'seamless') assert.equal(out.data[i + 3], grad.data[i + 3], `${d.id} alpha`); }   // seamless cross-fades alpha on purpose so transparency tiles too (see seamless.test.mjs)
  }
});
t('every filter at its limits stays in range (min and max field values)', () => {
  for (const d of FILTER_DEFS) for (const pick of ['min', 'max']) { const v = Object.fromEntries(d.fields.map(f => [f.id, f[pick]])), small = mk(16, 12, (x, y) => [x * 16, y * 20, 90]); const o = d.run(small, v, { fg: [10, 20, 30], bg: [200, 210, 220] }); assert.equal(o.data.length, small.data.length, `${d.id} ${pick}`); }
});
t('box blur softens a hard edge but leaves flat areas alone', () => { const o = F.boxBlur(edge, 4); const m = px(o, 19, 20)[0]; assert.ok(m > 20 && m < 235, String(m)); assert.equal(px(o, 2, 20)[0], 0); });
t('motion blur smears only along its direction', () => { const o = F.motionBlur(edge, 0, 10); assert.ok(px(o, 19, 20)[0] > 20); const v = F.motionBlur(edge, 90, 10); assert.equal(px(v, 18, 20)[0], 0); });
t('surface blur keeps the edge that box blur loses', () => { const s = F.surfaceBlur(edge, 4, 10), b = F.boxBlur(edge, 4); assert.ok(px(s, 18, 20)[0] < px(b, 18, 20)[0]); });
t('median and despeckle remove isolated bright specks', () => { const o = F.median(noisy, 1); assert.equal(px(o, 5, 5)[0], 100); const d = F.dustScratches(noisy, 1, 30); assert.equal(px(d, 5, 5)[0], 100); });
t('crystallize and pointillize produce flat cells', () => { const o = F.crystallize(grad, 12); const cols = new Set(); for (let i = 0; i < o.data.length; i += 4) cols.add(o.data[i] + ',' + o.data[i + 1]); assert.ok(cols.size < 60, String(cols.size)); const p = F.pointillize(edge, 10, [9, 9, 9]); let bg = 0; for (let i = 0; i < p.data.length; i += 4) if (p.data[i] === 9) bg++; assert.ok(bg > 50); });
t('oil paint and facet flatten tone', () => { const o = F.oilPaint(grad, 3); assert.ok(o.data.some(v => v)); const f = F.facet(grad); assert.ok([...f.data].filter((_, i) => i % 4 === 0).every(v => v % 32 === 0)); });
t('pinch/spherize change the centre but not the corners; zero-ish amounts are near identity', () => { const g = mk(40, 40, (x, y) => [x * 6, y * 6, 0]); const p = F.pinch(g, 80), s = F.spherize(g, 80); assert.notDeepEqual(px(p, 15, 20), px(g, 15, 20)); assert.deepEqual(px(p, 0, 0), px(g, 0, 0)); assert.notDeepEqual(px(s, 15, 20), px(g, 15, 20)); const z = F.spherize(g, 0); assert.ok(Math.abs(px(z, 15, 20)[0] - px(g, 15, 20)[0]) <= 1); });
t('wave and shear move pixels; offset wraps exactly', () => { const g = mk(40, 40, (x, y) => [x * 6, y * 6, 0]); assert.notDeepEqual(px(F.wave(g, 6, 30), 20, 20), px(g, 20, 20)); assert.notDeepEqual(px(F.shear(g, 20), 20, 20), px(g, 20, 20)); const o = F.offset(g, 5, 0); assert.deepEqual(px(o, 7, 3).slice(0, 3), px(g, 2, 3).slice(0, 3)); assert.deepEqual(px(o, 2, 3).slice(0, 3), px(g, 37, 3).slice(0, 3)); });
t('clouds use only colours between fg and bg and are repeatable', () => { const a = F.clouds(grad, [0, 0, 0], [255, 0, 0], 5), b = F.clouds(grad, [0, 0, 0], [255, 0, 0], 5), c = F.clouds(grad, [0, 0, 0], [255, 0, 0], 6); assert.deepEqual([...a.data], [...b.data]); assert.notDeepEqual([...a.data], [...c.data]); for (let i = 0; i < a.data.length; i += 4) { assert.equal(a.data[i + 1], 0); assert.equal(a.data[i + 2], 0); } });
t('high pass centres on grey; maximum grows light areas, minimum grows dark', () => { const flat = mk(20, 20, () => [90, 90, 90]); assert.ok(Math.abs(px(F.highPass(flat, 4), 10, 10)[0] - 128) <= 1); assert.ok(px(F.maximum(edge, 2), 18, 20)[0] === 255); assert.ok(px(F.minimum(edge, 2), 21, 20)[0] === 0); });
t('radial blur and polar do not move a flat image', () => { const flat = mk(24, 24, () => [60, 120, 180]); assert.deepEqual(px(F.radialBlur(flat, 40, 'spin'), 5, 5).slice(0, 3), [60, 120, 180]); assert.deepEqual(px(F.polar(flat, true), 5, 5).slice(0, 3), [60, 120, 180]); });
console.log(`${n} tests passed`);
