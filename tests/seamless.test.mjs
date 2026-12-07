import assert from 'node:assert/strict';
import { makeSeamless } from '../src/editor/filters2.ts';
let n = 0; const t = (name, f) => { f(); n++; console.log('ok', name); };
// smooth non-periodic picture: gradient + slow waves, so left/right and top/bottom edges are far apart before
const mk = (w, h) => { const data = new Uint8ClampedArray(w * h * 4); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = (y * w + x) * 4; data[i] = (x / w) * 255; data[i + 1] = (y / h) * 255; data[i + 2] = 128 + 60 * Math.sin(x / 7) * Math.cos(y / 9); data[i + 3] = 255; } return { data, width: w, height: h }; };
const px = (im, x, y, c) => im.data[(y * im.width + x) * 4 + c];
const wrapErr = (im) => { let a = 0, k = 0; for (let y = 0; y < im.height; y++) for (let c = 0; c < 3; c++) { a += Math.abs(px(im, 0, y, c) - px(im, im.width - 1, y, c)); k++; } for (let x = 0; x < im.width; x++) for (let c = 0; c < 3; c++) { a += Math.abs(px(im, x, 0, c) - px(im, x, im.height - 1, c)); k++; } return a / k; };
const innerErr = (im) => { let a = 0, k = 0; for (let y = 0; y < im.height; y++) for (let c = 0; c < 3; c++) { a += Math.abs(px(im, 20, y, c) - px(im, 21, y, c)); k++; } return a / k; };
t('opposite edges were far apart before and are about as close as ordinary neighbours after', () => {
  const src = mk(64, 64), before = wrapErr(src), out = makeSeamless(src), after = wrapErr(out);
  assert.ok(before > 60, 'test picture must have a hard seam, got ' + before);
  assert.ok(after < 6, 'seam error after: ' + after);
  assert.ok(after < before / 15);
  assert.ok(innerErr(out) < 8, 'interior stays smooth');
});
t('keeps size and alpha; does not modify its input', () => {
  const src = mk(32, 40), copy = Uint8ClampedArray.from(src.data), out = makeSeamless(src);
  assert.equal(out.width, 32); assert.equal(out.height, 40); assert.deepEqual([...src.data], [...copy]);
  for (let i = 3; i < out.data.length; i += 4) assert.equal(out.data[i], 255);
});
t('an already flat colour stays that colour', () => {
  const d = new Uint8ClampedArray(16 * 16 * 4).fill(90); const out = makeSeamless({ data: d, width: 16, height: 16 });
  assert.ok(out.data.every(v => Math.abs(v - 90) <= 1));
});
t('centre pixel keeps the original value', () => { const s = mk(64, 64), o = makeSeamless(s); assert.ok(Math.abs(px(o, 32, 32, 0) - px(s, 32, 32, 0)) < 8); });
t('alpha tiles too: opposite edges of a fading-out picture end up with matching alpha', () => {
  const w = 64, h = 8, d = new Uint8ClampedArray(w * h * 4); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = (y * w + x) * 4; d[i] = d[i + 1] = d[i + 2] = 200; d[i + 3] = Math.round((x / (w - 1)) * 255); }
  const out = makeSeamless({ data: d, width: w, height: h });
  assert.ok(Math.abs(px(out, 0, 3, 3) - px(out, w - 1, 3, 3)) < 12, `alpha edges ${px(out, 0, 3, 3)} vs ${px(out, w - 1, 3, 3)}`);
});
console.log(n + ' passed');
