import assert from 'node:assert/strict';
import { FILTER_DEFS } from '../src/editor/filterRegistry.ts';
import { runSmartStack, newSmartFx, makeBasicFilter, makeRegFilter, smartKey } from '../src/editor/smartFx.ts';
let n = 0; const t = (name, fn) => { fn(); n++; console.log('ok -', name); };
const W = 8, H = 8, mk = () => { const d = new Uint8ClampedArray(W * H * 4); for (let i = 0; i < W * H; i++) { const x = i % W; d[i * 4] = x < 4 ? 0 : 255; d[i * 4 + 1] = x < 4 ? 0 : 255; d[i * 4 + 2] = x < 4 ? 0 : 255; d[i * 4 + 3] = 255; } return { data: d, width: W, height: H }; };
t('an empty stack changes nothing', () => { const s = mk(), o = runSmartStack(s, newSmartFx(), null); assert.deepEqual([...o.data], [...s.data]); });
t('a blur filter changes the picture and never the source', () => {
  const s = mk(), before = [...s.data], fx = newSmartFx(); fx.filters.push(makeBasicFilter('blur', 2));
  const o = runSmartStack(s, fx, null); assert.notDeepEqual([...o.data], before); assert.deepEqual([...s.data], before);
});
t('switching a filter off restores the source exactly', () => { const s = mk(), fx = newSmartFx(), f = makeBasicFilter('blur', 2); f.on = false; fx.filters.push(f); assert.deepEqual([...runSmartStack(s, fx, null).data], [...s.data]); });
t('filter mask: black keeps the original, white filters', () => {
  const s = mk(), fx = newSmartFx(); fx.filters.push(makeBasicFilter('blur', 3));
  const full = runSmartStack(s, fx, null), black = runSmartStack(s, fx, new Uint8Array(W * H)), white = runSmartStack(s, fx, new Uint8Array(W * H).fill(255));
  assert.deepEqual([...black.data], [...s.data]); assert.deepEqual([...white.data], [...full.data]);
  const half = new Uint8Array(W * H); for (let i = 0; i < W * H; i++) half[i] = (i % W) < 4 ? 0 : 255;
  const o = runSmartStack(s, fx, half); assert.equal(o.data[(0 * W + 1) * 4], s.data[(0 * W + 1) * 4]); assert.equal(o.data[(0 * W + 5) * 4], full.data[(0 * W + 5) * 4]);
});
t('every registry filter can be stored and run as a smart filter', () => {
  let ran = 0;
  for (const d of FILTER_DEFS) {
    const vals = Object.fromEntries(d.fields.map(f => [f.id, f.value])), f = makeRegFilter(d.id, vals, [0, 0, 0], [255, 255, 255]);
    assert.ok(f, d.id); const fx = newSmartFx(); fx.filters.push(f); const src = mk(), before = [...src.data];
    const o = runSmartStack(src, fx, null); assert.equal(o.width, W); assert.equal(o.data.length, W * H * 4); assert.deepEqual([...src.data], before, d.id + ' must not touch the source'); ran++;
  }
  assert.ok(ran >= 20, 'ran ' + ran);
});
t('order matters and the cache key reflects it', () => {
  const a = newSmartFx(), b = newSmartFx(); a.filters.push(makeBasicFilter('blur', 2), makeBasicFilter('sepia', 1)); b.filters.push(...a.filters.slice().reverse());
  assert.notEqual(smartKey(a), smartKey(b)); assert.equal(smartKey(newSmartFx()), '');
});
console.log(`${n} tests passed`);
