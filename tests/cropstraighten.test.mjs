import assert from 'node:assert/strict';
import * as C from '../src/editor/cropStraighten.ts';
let n = 0; const t = (name, f) => { f(); n++; console.log('ok -', name); };
const page = (W, H, photos) => { const d = new Uint8ClampedArray(W * H * 4); for (let i = 0; i < W * H; i++) { d[i * 4] = d[i * 4 + 1] = d[i * 4 + 2] = 250; d[i * 4 + 3] = 255; }
  for (const p of photos) { const c = Math.cos(p.a * Math.PI / 180), s = Math.sin(p.a * Math.PI / 180); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const dx = x - p.cx, dy = y - p.cy, u = dx * c + dy * s, v = -dx * s + dy * c; if (Math.abs(u) <= p.w / 2 && Math.abs(v) <= p.h / 2) { const i = (y * W + x) * 4; d[i] = 40 + ((x * 7 + y * 3) % 60); d[i + 1] = 90; d[i + 2] = 60 + (y % 50); } } }
  return { data: d, width: W, height: H }; };
t('background is the border colour', () => assert.deepEqual(C.backgroundColor(page(50, 40, [])), [250, 250, 250]));
t('finds two separate photos with their sizes and positions', () => {
  const r = C.detectPhotos(page(300, 200, [{ cx: 80, cy: 100, w: 100, h: 70, a: 0 }, { cx: 220, cy: 100, w: 60, h: 120, a: 0 }]));
  assert.equal(r.length, 2); assert.ok(Math.abs(r[0].cx - 80) < 3 && Math.abs(r[0].cy - 100) < 3 && Math.abs(r[0].w - 100) < 4 && Math.abs(r[0].h - 70) < 4, JSON.stringify(r[0]));
  assert.ok(Math.abs(r[1].cx - 220) < 3 && Math.abs(r[1].w - 60) < 4 && Math.abs(r[1].h - 120) < 4, JSON.stringify(r[1]));
});
t('measures the tilt of a rotated photo', () => {
  const r = C.detectPhotos(page(300, 300, [{ cx: 150, cy: 150, w: 140, h: 90, a: 20 }]));
  assert.equal(r.length, 1); assert.ok(Math.abs(r[0].angle - 20) <= 1.5, `angle ${r[0].angle}`); assert.ok(Math.abs(r[0].w - 140) < 6 && Math.abs(r[0].h - 90) < 6, JSON.stringify(r[0]));
});
t('ignores specks and returns nothing for an empty page', () => {
  assert.equal(C.detectPhotos(page(200, 200, [{ cx: 100, cy: 100, w: 5, h: 5, a: 0 }])).length, 0); assert.equal(C.detectPhotos(page(100, 100, [])).length, 0);
});
console.log(n + ' tests passed');
