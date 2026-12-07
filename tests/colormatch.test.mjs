import assert from 'node:assert/strict';
import * as C from '../src/editor/colorMatch.ts';
let n = 0; const t = (name, f) => { f(); n++; console.log('ok -', name); };
const mk = (w, h, f) => { const d = new Uint8ClampedArray(w * h * 4); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const v = f(x, y), i = (y * w + x) * 4; d[i] = v[0]; d[i + 1] = v[1]; d[i + 2] = v[2]; d[i + 3] = v[3] ?? 255; } return { data: d, width: w, height: h }; };
const px = (im, x, y) => [...im.data.slice((y * im.width + x) * 4, (y * im.width + x) * 4 + 3)];
t('Lab conversion round trips and knows white, black and mid grey', () => {
  const w = C.rgbToLab(255, 255, 255); assert.ok(Math.abs(w[0] - 100) < 0.1 && Math.abs(w[1]) < 0.1 && Math.abs(w[2]) < 0.1); assert.ok(C.rgbToLab(0, 0, 0)[0] < 0.01); assert.ok(Math.abs(C.rgbToLab(119, 119, 119)[0] - 50) < 0.6);
  for (const c of [[255, 0, 0], [12, 200, 90], [30, 60, 250], [200, 180, 10]]) { const r = C.labToRgb(...C.rgbToLab(...c)); assert.ok(r.every((v, i) => Math.abs(v - c[i]) <= 1), `${c} -> ${r}`); }
  assert.ok(C.rgbToLab(255, 0, 0)[1] > 70);       // red is strongly +a
});
t('match color moves the average colour to the source and keeps shape', () => {
  const warm = mk(32, 32, (x, y) => [200 + (x % 4) * 4, 120 + (y % 4) * 4, 60]), cool = mk(32, 32, (x, y) => [40, 90 + (x % 4) * 4, 190 + (y % 4) * 4]);
  const o = C.matchColor(warm, cool, { luminance: 100, intensity: 100, fade: 0, neutralize: false }), a = C.labStats(o), b = C.labStats(cool);
  for (let c = 0; c < 3; c++) assert.ok(Math.abs(a.mean[c] - b.mean[c]) < 2.5, `mean ${c}: ${a.mean[c]} vs ${b.mean[c]}`);
  assert.ok(px(o, 5, 5)[2] > px(o, 5, 5)[0], 'ends up blue-ish like the source'); assert.notDeepEqual(px(o, 1, 1), px(o, 2, 3));      // detail survives
});
t('fade 100 changes nothing, intensity 0 keeps the colours but matches brightness, neutralize removes the cast', () => {
  const warm = mk(16, 16, () => [210, 140, 80]), cool = mk(16, 16, (x, y) => [40 + x, 100 + y, 200]);
  assert.deepEqual(C.matchColor(warm, cool, { luminance: 100, intensity: 100, fade: 100, neutralize: false }).data, warm.data);
  const mixed = mk(16, 16, (x, y) => [180 + x * 3, 120 + y * 3, 70]); const ni = C.matchColor(mixed, cool, { luminance: 100, intensity: 0, fade: 0, neutralize: false }); const ai = C.labStats(ni), ta = C.labStats(mixed); assert.ok(Math.abs(ai.mean[1] - ta.mean[1]) < 2 && Math.abs(ai.mean[0] - C.labStats(cool).mean[0]) < 3);
  const nz = C.matchColor(mixed, cool, { luminance: 100, intensity: 100, fade: 0, neutralize: true }), s = C.labStats(nz); assert.ok(Math.abs(s.mean[1]) < 3 && Math.abs(s.mean[2]) < 3, `${s.mean}`);
});
t('match color ignores transparent pixels and leaves their alpha', () => {
  const tg = mk(8, 8, (x, y) => (x < 4 ? [200, 50, 50, 255] : [0, 255, 0, 0])), src = mk(8, 8, () => [30, 30, 220]); const o = C.matchColor(tg, src, { luminance: 100, intensity: 100, fade: 0, neutralize: false });
  assert.equal(o.data[(0 * 8 + 6) * 4 + 3], 0); assert.deepEqual(px(o, 6, 0), [0, 255, 0]); assert.equal(C.matchColor(mk(2, 2, () => [1, 1, 1, 0]), src, { luminance: 100, intensity: 100, fade: 0, neutralize: false }).data[0], 1);
});
t('HDR toning: neutral settings are exact; strength flattens big brightness differences and keeps detail', () => {
  const img = mk(64, 32, (x, y) => { const base = x < 32 ? 30 : 200, d = ((x + y) % 2) * 12; return [base + d, base + d, base + d]; });
  const same = C.hdrTone(img, { radius: 8, strength: 0, detail: 100, exposure: 0, gamma: 1, saturation: 100 }); assert.deepEqual(same.data, img.data);
  const o = C.hdrTone(img, { radius: 8, strength: 80, detail: 100, exposure: 0, gamma: 1, saturation: 100 });
  const gap = im => px(im, 48, 10)[0] - px(im, 12, 10)[0]; assert.ok(gap(o) < gap(img) * 0.7, `${gap(o)} vs ${gap(img)}`);
  const ripple = im => Math.abs(px(im, 12, 10)[0] - px(im, 13, 10)[0]); assert.ok(ripple(o) > 4, `detail kept: ${ripple(o)}`);
  const flat = C.hdrTone(img, { radius: 8, strength: 80, detail: 0, exposure: 0, gamma: 1, saturation: 100 }); assert.ok(Math.abs(px(flat, 12, 10)[0] - px(flat, 13, 10)[0]) <= 1);
});
t('HDR toning: exposure brightens, saturation 0 gives grey, gamma darkens above 1... and alpha stays', () => {
  const img = mk(8, 8, () => [100, 60, 40, 200]); const up = C.hdrTone(img, { radius: 4, strength: 0, detail: 100, exposure: 1, gamma: 1, saturation: 100 }); assert.ok(px(up, 1, 1)[0] > 100 && up.data[3] === 200);
  const g = C.hdrTone(img, { radius: 4, strength: 0, detail: 100, exposure: 0, gamma: 1, saturation: 0 }); const q = px(g, 1, 1); assert.ok(Math.abs(q[0] - q[1]) <= 1 && Math.abs(q[1] - q[2]) <= 1);
  const dk = C.hdrTone(img, { radius: 4, strength: 0, detail: 100, exposure: 0, gamma: 2, saturation: 100 }); assert.ok(px(dk, 1, 1)[0] > 100, 'gamma > 1 lifts mid tones in this convention');
});
console.log(n + ' tests passed');
