import assert from 'node:assert/strict';
import * as T from '../src/editor/warpText.ts';
let n = 0; const t = (name, f) => { f(); n++; console.log('ok -', name); };
const W = 100, H = 60;
const block = () => { const d = new Uint8ClampedArray(W * H * 4); for (let y = 20; y < 40; y++) for (let x = 10; x < 90; x++) { const i = (y * W + x) * 4; d[i] = 200; d[i + 1] = 50; d[i + 2] = 20; d[i + 3] = 255; } return { data: d, width: W, height: H }; };
const topEdge = (im, x) => { for (let y = 0; y < im.height; y++) if (im.data[(y * im.width + x) * 4 + 3] > 128) return y; return -1; };
const bottomEdge = (im, x) => { for (let y = im.height - 1; y >= 0; y--) if (im.data[(y * im.width + x) * 4 + 3] > 128) return y; return -1; };
t('no warp, zero bend and zero distortion return an exact copy', () => {
  const a = block(); assert.deepEqual(T.warpText(a, T.NO_WARP).data, a.data); assert.deepEqual(T.warpText(a, { style: 'arc', bend: 0, h: 0, v: 0 }).data, a.data);
});
t('arc: the middle moves up and the ends stay lower (positive bend lifts the middle by about the bend)', () => {
  const o = T.warpText(block(), { style: 'arc', bend: 50, h: 0, v: 0 }), mid = topEdge(o, 50), end = topEdge(o, 14);
  assert.ok(end - mid >= 4, `mid ${mid} end ${end}`); const o2 = T.warpText(block(), { style: 'arc', bend: -50, h: 0, v: 0 }); assert.ok(topEdge(o2, 50) > topEdge(o2, 14));
});
t('arc lower bends the bottom edge more than the top; arc upper the opposite', () => {
  const lo = T.warpText(block(), { style: 'arc-lower', bend: 60, h: 0, v: 0 }), up = T.warpText(block(), { style: 'arc-upper', bend: 60, h: 0, v: 0 });
  const dl = (im) => ({ top: topEdge(im, 14) - topEdge(im, 50), bot: bottomEdge(im, 14) - bottomEdge(im, 50) });
  assert.ok(Math.abs(dl(lo).bot) > Math.abs(dl(lo).top) + 2, JSON.stringify(dl(lo))); assert.ok(Math.abs(dl(up).top) > Math.abs(dl(up).bot) + 2, JSON.stringify(dl(up)));
});
t('bulge makes the middle taller than the ends; negative bend pinches it', () => {
  const o = T.warpText(block(), { style: 'bulge', bend: 60, h: 0, v: 0 }), hgt = (im, x) => bottomEdge(im, x) - topEdge(im, x);
  assert.ok(hgt(o, 50) > hgt(o, 14) + 3, `${hgt(o, 50)} ${hgt(o, 14)}`); const p = T.warpText(block(), { style: 'bulge', bend: -50, h: 0, v: 0 }); assert.ok(hgt(p, 50) < hgt(p, 14));
});
t('flag and wave move columns up and down in a wave', () => {
  for (const s of ['flag', 'wave']) { const o = T.warpText(block(), { style: s, bend: 60, h: 0, v: 0 }), tops = [14, 30, 50, 70, 86].map(x => topEdge(o, x)); assert.ok(Math.max(...tops) - Math.min(...tops) >= 5, `${s} ${tops}`); }
});
t('rise changes height from one end to the other', () => {
  const o = T.warpText(block(), { style: 'rise', bend: 60, h: 0, v: 0 }), hgt = x => bottomEdge(o, x) - topEdge(o, x); assert.ok(Math.abs(hgt(86) - hgt(14)) >= 4, `${hgt(14)} ${hgt(86)}`);
});
t('fisheye and twist keep the colour, stay inside the picture and change pixels', () => {
  for (const s of ['fisheye', 'twist']) { const a = block(); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (x % 8 >= 4) a.data[(y * W + x) * 4 + 3] = 0; a.data[(30 * W + 10) * 4 + 3] = 255; const o = T.warpText(a, { style: s, bend: 70, h: 0, v: 0 }); assert.notDeepEqual(o.data, a.data); let n2 = 0; for (let i = 0; i < o.data.length; i += 4) if (o.data[i + 3] > 250) { n2++; assert.ok(Math.abs(o.data[i] - 200) <= 2 && Math.abs(o.data[i + 1] - 50) <= 2); } assert.ok(n2 > 200, s); }
});
t('horizontal distortion shears the text sideways', () => {
  const o = T.warpText(block(), { style: 'arc', bend: 1, h: 80, v: 0 }), left = y => { for (let x = 0; x < W; x++) if (o.data[(y * W + x) * 4 + 3] > 128) return x; return -1; }; assert.ok(Math.abs(left(22) - left(37)) >= 6, `${left(22)} ${left(37)}`);
});
t('empty pictures stay empty; cleanWarp repairs input', () => {
  assert.ok(T.warpText({ data: new Uint8ClampedArray(16), width: 2, height: 2 }, { style: 'arc', bend: 50, h: 0, v: 0 }).data.every(v => v === 0));
  assert.deepEqual(T.cleanWarp({ style: 'flag', bend: 500, h: 'x' }), { style: 'flag', bend: 100, h: 0, v: 0 }); assert.equal(T.cleanWarp({ style: 'nope' }), undefined); assert.equal(T.cleanWarp(null), undefined);
});
console.log(n + ' tests passed');
