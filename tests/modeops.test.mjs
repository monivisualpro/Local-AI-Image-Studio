import assert from 'node:assert/strict';
import * as M from '../src/editor/modeOps.ts';
let n = 0; const t = (name, f) => { f(); n++; console.log('ok -', name); };
const mk = (w, h, f) => { const d = new Uint8ClampedArray(w * h * 4); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const v = f(x, y), i = (y * w + x) * 4; d[i] = v[0]; d[i + 1] = v[1]; d[i + 2] = v[2]; d[i + 3] = v[3] ?? 255; } return { data: d, width: w, height: h }; };
const ramp = mk(64, 8, x => { const v = Math.round(x / 63 * 255); return [v, v, v]; });
const only01 = im => { for (let i = 0; i < im.data.length; i += 4) { if (![0, 255].includes(im.data[i]) || im.data[i] !== im.data[i + 1] || im.data[i] !== im.data[i + 2]) return false; } return true; };
const meanOf = im => { let s = 0; for (let i = 0; i < im.data.length; i += 4) s += im.data[i]; return s / (im.data.length / 4); };
t('bitmap threshold: only black and white, cut at the threshold', () => {
  const o = M.bitmap(ramp, 'threshold', 128); assert.ok(only01(o)); assert.equal(o.data[10 * 4], 0); assert.equal(o.data[60 * 4], 255);
  assert.ok(meanOf(M.bitmap(ramp, 'threshold', 50)) > meanOf(M.bitmap(ramp, 'threshold', 200)));
});
t('bitmap diffusion and pattern keep the overall brightness', () => {
  for (const m of ['diffusion', 'pattern']) { const o = M.bitmap(ramp, m, 128); assert.ok(only01(o), m); assert.ok(Math.abs(meanOf(o) - meanOf(ramp)) < 14, `${m}: ${meanOf(o)} vs ${meanOf(ramp)}`); }
  const mid = mk(32, 32, () => [128, 128, 128]); assert.ok(Math.abs(meanOf(M.bitmap(mid, 'diffusion')) - 128) < 12);
});
t('bitmap keeps alpha and does not touch the input', () => { const a = mk(4, 4, () => [200, 10, 10, 77]), c = new Uint8ClampedArray(a.data); const o = M.bitmap(a, 'threshold'); assert.equal(o.data[3], 77); assert.deepEqual(a.data, c); });
t('duotone: black goes to the dark colour, white to the light colour, grey in between', () => {
  const o = M.duotone(mk(3, 1, x => [[0, 0, 0], [128, 128, 128], [255, 255, 255]][x]), '#102030', '#f0e0d0'); assert.deepEqual([...o.data.slice(0, 3)], [16, 32, 48]); assert.deepEqual([...o.data.slice(8, 11)], [240, 224, 208]);
  assert.ok(o.data[4] > 120 && o.data[4] < 136);
  const m = M.duotone(mk(1, 1, () => [128, 128, 128]), '#000000', '#ffffff', '#ff0000'); assert.ok(m.data[0] > 240 && m.data[1] < 15, [...m.data]);
  assert.ok(M.duotone(mk(1, 1, () => [128, 128, 128]), '#000000', '#ffffff', undefined, 3).data[0] > 128);
});
t('median cut gives the requested number of colours and finds the main ones', () => {
  const im = mk(40, 10, x => (x < 20 ? [250, 10, 10] : [10, 10, 250])), p = M.medianCut(im, 2); assert.equal(p.length, 2);
  assert.ok(p.some(c => c[0] > 240) && p.some(c => c[2] > 240)); assert.ok(M.medianCut(ramp, 16).length <= 16 && M.medianCut(ramp, 16).length >= 8); assert.deepEqual(M.medianCut(mk(2, 2, () => [1, 2, 3, 0]), 4), []);
});
t('indexed color: result uses only palette colours; dithering keeps brightness better', () => {
  const photo = mk(64, 64, (x, y) => [x * 4, y * 4, 128]), r = M.indexed(photo, 8, false), set = new Set(); for (let i = 0; i < r.img.data.length; i += 4) set.add(r.img.data[i] + ',' + r.img.data[i + 1] + ',' + r.img.data[i + 2]);
  assert.ok(set.size <= 8 && r.palette.length <= 8);
  const rd = M.indexed(photo, 4, true), rn = M.indexed(photo, 4, false); const err = im => { let s = 0; for (let by = 0; by < 64; by += 8) for (let bx = 0; bx < 64; bx += 8) { let a = 0, b = 0; for (let y = by; y < by + 8; y++) for (let x = bx; x < bx + 8; x++) { const i = (y * 64 + x) * 4; a += im.data[i]; b += photo.data[i]; } s += Math.abs(a - b); } return s; };
  assert.ok(err(rd.img) < err(rn.img), `${err(rd.img)} vs ${err(rn.img)}`); assert.equal(M.indexed(photo, 4, false, [[0, 0, 0], [255, 255, 255]]).palette.length, 2);
});
console.log(n + ' tests passed');
