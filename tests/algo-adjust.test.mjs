// Channel Mixer, Selective Color, Black & White weights, Hue/Saturation ranges and their use in adjustment layers.
import assert from 'node:assert/strict';
import * as A from '../src/editor/algo/adjustOps.ts';
import { applyAdjust, NEUTRAL_ADJUST, isNeutralAdjust, cloneAdjust } from '../src/editor/adjust.ts';
let n = 0; const t = (name, fn) => { fn(); n++; console.log('ok -', name); };
const px = (r, g, b) => new Uint8ClampedArray([r, g, b, 255]);
const near = (a, b, e = 1.5) => assert.ok(a.every((v, i) => Math.abs(v - b[i]) <= e), `${a} vs ${b}`);

t('neutral mixer is identity and neutral', () => { assert.ok(A.isNeutralMixer(A.NEUTRAL_MIXER())); near(A.channelMix(10, 200, 90, A.NEUTRAL_MIXER()), [10, 200, 90], 0); });
t('channel mixer swaps, mixes, adds a constant and goes monochrome', () => {
  near(A.channelMix(255, 0, 0, { monochrome: false, matrix: [[0, 0, 100, 0], [0, 100, 0, 0], [100, 0, 0, 0]] }), [0, 0, 255], 0);
  near(A.channelMix(100, 100, 100, { monochrome: false, matrix: [[50, 50, 0, 0], [0, 0, 0, 100], [0, 0, 0, -100]] }), [100, 255, 0], 0);
  near(A.channelMix(255, 0, 0, { monochrome: true, matrix: [[30, 59, 11, 0]] }), [76.5, 76.5, 76.5], 0.6);
  assert.ok(A.channelMix(250, 250, 250, { monochrome: false, matrix: [[200, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]] })[0] === 255);
});
t('selective color: zero is identity, ranges are local, relative vs absolute', () => {
  assert.ok(A.isNeutralSelective(A.NEUTRAL_SELECTIVE()));
  const s = A.NEUTRAL_SELECTIVE(); s.adj[0] = [-100, 0, 0, 0];   // reds: less cyan -> redder reds
  const red = A.selectiveColor(200, 60, 60, s), blue = A.selectiveColor(60, 60, 200, s), grey = A.selectiveColor(128, 128, 128, s);
  assert.ok(red[0] > 200, `red ${red}`); near(blue, [60, 60, 200], 0.5); near(grey, [128, 128, 128], 0.5);
  const k = A.NEUTRAL_SELECTIVE(); k.adj[8] = [0, 0, 0, 100];   // blacks +100% black
  assert.ok(A.selectiveColor(20, 20, 20, k)[0] < 20); near(A.selectiveColor(240, 240, 240, k), [240, 240, 240], 0.5);
  const abs = A.NEUTRAL_SELECTIVE(); abs.relative = false; abs.adj[7] = [0, 0, 0, -50]; assert.ok(A.selectiveColor(128, 128, 128, abs)[0] > 128);
  const wsum = A.selectiveWeights([0.8, 0.3, 0.3]); assert.ok(wsum[0] > 0 && wsum[2] === 0 && wsum[4] === 0);
});
t('black and white weights: pure colours follow their weights, greys stay put', () => {
  const w = [100, 0, 0, 0, 0, 0];
  assert.equal(A.blackWhiteGray(255, 0, 0, w), 255); assert.equal(A.blackWhiteGray(0, 255, 0, w), 0); assert.equal(A.blackWhiteGray(0, 0, 255, w), 0);
  assert.equal(A.blackWhiteGray(128, 128, 128, w), 128);
  const d = A.DEFAULT_BW_WEIGHTS(); assert.ok(A.blackWhiteGray(255, 255, 0, d) > A.blackWhiteGray(0, 0, 255, d));
});
t('hue ranges: trapezoid weights, wrap-around reds, only the chosen colours move', () => {
  const rs = A.defaultHueRanges(); assert.equal(A.rangeWeight(rs[0], 0), 1); assert.equal(A.rangeWeight(rs[0], 355), 1); assert.equal(A.rangeWeight(rs[0], 350) > 0.5, true); assert.equal(A.rangeWeight(rs[0], 120), 0); assert.equal(A.rangeWeight(rs[2], 120), 1);
  assert.ok(Math.abs(A.rangeWeight(rs[0], 30) - 0.5) < 1e-9 || A.rangeWeight(rs[0], 30) === 0.5);
  rs[2].saturation = -100; const [, ds] = A.rangeEdit(rs, 120); assert.equal(ds, -1); assert.deepEqual(A.rangeEdit(rs, 0), [0, 0, 0]);
});
t('applyAdjust: new adjustments run through the layer pipeline and stay neutral when untouched', () => {
  assert.ok(isNeutralAdjust({ ...NEUTRAL_ADJUST, channelMixer: A.NEUTRAL_MIXER(), selectiveColor: A.NEUTRAL_SELECTIVE(), hsl: A.NEUTRAL_HSL() }));
  const d = px(255, 0, 0); applyAdjust(d, { ...NEUTRAL_ADJUST, channelMixer: { monochrome: false, matrix: [[0, 0, 100, 0], [0, 100, 0, 0], [100, 0, 0, 0]] } }); near([...d.slice(0, 3)], [0, 0, 255], 0);
  const s = A.NEUTRAL_SELECTIVE(); s.adj[0] = [100, 0, 0, 0]; const e = px(200, 60, 60); applyAdjust(e, { ...NEUTRAL_ADJUST, selectiveColor: s }); assert.ok(e[0] < 200);
  const f = px(255, 0, 0); applyAdjust(f, { ...NEUTRAL_ADJUST, blackWhite: true, bwWeights: [100, 0, 0, 0, 0, 0] }); near([...f.slice(0, 3)], [255, 255, 255], 0);
  const g = px(0, 0, 255); applyAdjust(g, { ...NEUTRAL_ADJUST, blackWhite: true, bwWeights: [100, 0, 0, 0, 0, 0] }); near([...g.slice(0, 3)], [0, 0, 0], 0);
  const h = A.NEUTRAL_HSL(); h.ranges[2].saturation = -100; const green = px(30, 200, 30), red = px(200, 30, 30); applyAdjust(green, { ...NEUTRAL_ADJUST, hsl: h }); applyAdjust(red, { ...NEUTRAL_ADJUST, hsl: h });
  assert.ok(Math.max(...green.slice(0, 3)) - Math.min(...green.slice(0, 3)) < 12, `green ${[...green]}`); near([...red.slice(0, 3)], [200, 30, 30], 2);
  const c = A.NEUTRAL_HSL(); c.colorize = true; c.colorizeHue = 0; c.colorizeSaturation = 100; const m = px(100, 200, 100); applyAdjust(m, { ...NEUTRAL_ADJUST, hsl: c }); assert.ok(m[0] > m[1] && m[0] > m[2], `colorized ${[...m]}`);
  const l = A.NEUTRAL_HSL(); l.lightness = 50; const lp = px(100, 100, 100); applyAdjust(lp, { ...NEUTRAL_ADJUST, hsl: l }); assert.ok(lp[0] > 100);
  assert.equal(d[3], 255);
});
t('cloneAdjust deep-copies the new fields', () => {
  const a = { ...NEUTRAL_ADJUST, channelMixer: A.NEUTRAL_MIXER(), selectiveColor: A.NEUTRAL_SELECTIVE(), hsl: A.NEUTRAL_HSL(), bwWeights: A.DEFAULT_BW_WEIGHTS() }, b = cloneAdjust(a);
  b.channelMixer.matrix[0][0] = 5; b.selectiveColor.adj[0][0] = 5; b.hsl.ranges[0].hue = 5; b.bwWeights[0] = 5;
  assert.equal(a.channelMixer.matrix[0][0], 100); assert.equal(a.selectiveColor.adj[0][0], 0); assert.equal(a.hsl.ranges[0].hue, 0); assert.equal(a.bwWeights[0], 40);
});
console.log(`${n} tests passed`);
