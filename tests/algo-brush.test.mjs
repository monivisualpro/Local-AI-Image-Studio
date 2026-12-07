// Brush engine port: curve, RNG, tip profile, dynamics, scatter, transfer, colour, texture, smoothing, stroke walking.
import assert from 'node:assert/strict';
import * as B from '../src/editor/algo/brushEngine.ts';
let n = 0; const t = (name, fn) => { fn(); n++; console.log('ok -', name); };
const stroke = (brush, pts, zoom = 1) => { const e = new B.StrokeEngine(brush, zoom), out = []; for (const p of pts) out.push(...e.push(p)); out.push(...e.finish()); return out; };
const line = (x0, x1, y = 50, pressure = 1) => Array.from({ length: 11 }, (_, i) => B.pt(x0 + (x1 - x0) * i / 10, y, i * 16, pressure));

t('rng is deterministic, stream-separated and uniform-ish', () => {
  assert.equal(B.rand01(7, 3, 1), B.rand01(7, 3, 1)); assert.notEqual(B.rand01(7, 3, 1), B.rand01(8, 3, 1)); assert.notEqual(B.rand01(7, 3, 1), B.rand01(7, 3, 2));
  let s = 0; for (let i = 0; i < 10000; i++) { const v = B.rand01(1, i, 0); assert.ok(v >= 0 && v < 1); s += v; } assert.ok(Math.abs(s / 10000 - 0.5) < 0.02);
});
t('response curve is monotone, sanitised, hits its control points', () => {
  assert.ok(new B.ResponseCurve().linear); assert.ok(new B.ResponseCurve([[NaN, 0.3]]).linear);
  const c = new B.ResponseCurve([[1, 1], [0.5, 0.2], [0, 0]]); assert.ok(Math.abs(c.eval(0.5) - 0.2) < 1e-9);
  let prev = 0; for (let i = 0; i <= 100; i++) { const y = c.eval(i / 100); assert.ok(y >= prev - 1e-9 && y <= 1); prev = y; }
  assert.equal(new B.ResponseCurve(Array.from({ length: 40 }, (_, i) => [i / 40, 0.5])).points().length, 16);
});
t('round tip: solid core, soft shoulder, hardness 1 is a ~1px edge disc', () => {
  assert.equal(B.tipFalloff(0, 20, 0), 1); assert.ok(B.tipFalloff(20, 20, 0) < 0.4 && B.tipFalloff(20, 20, 0) > 0.02);
  assert.equal(B.tipFalloff(18, 20, 1), 1); assert.ok(B.tipFalloff(22, 20, 1) < 0.01);
  for (let h = 0; h < 1; h += 0.1) assert.ok(B.tipFalloff(15, 20, h) >= B.tipFalloff(15, 20, h - 0.1 < 0 ? 0 : h - 0.1) - 1e-6);
});
t('dabs are spaced by spacing × diameter along the path, first dab at the start', () => {
  const b = B.defaultBrush(); b.size = 20; b.spacing = 0.5; const d = stroke(b, line(10, 110));
  assert.equal(d[0].cx, 10); for (let i = 1; i < d.length; i++) assert.ok(Math.abs(Math.hypot(d[i].cx - d[i - 1].cx, d[i].cy - d[i - 1].cy) - 10) < 1e-6);
  assert.equal(d.length, 11);
});
t('a single click still makes one dab', () => { const b = B.defaultBrush(); assert.equal(stroke(b, [B.pt(5, 5, 0)]).length, 1); });
t('pen pressure drives size through shape dynamics (with minimum)', () => {
  const b = B.defaultBrush(); b.size = 40; b.shapeDynamics.enabled = true; b.shapeDynamics.size = B.dyn({ control: 'penPressure', minimum: 0.25 });
  const hi = stroke(b, [B.pt(0, 0, 0, 1)])[0], lo = stroke(b, [B.pt(0, 0, 0, 0)])[0], mid = stroke(b, [B.pt(0, 0, 0, 0.5)])[0];
  assert.equal(hi.radius, 20); assert.equal(lo.radius, 5); assert.ok(mid.radius > lo.radius && mid.radius < hi.radius);
});
t('a pen curve reshapes the response', () => {
  const b = B.defaultBrush(); b.size = 40; b.shapeDynamics.enabled = true; b.shapeDynamics.size = B.dyn({ control: 'penPressure', curve: new B.ResponseCurve([[0, 0], [0.5, 0.9], [1, 1]]) });
  assert.ok(stroke(b, [B.pt(0, 0, 0, 0.5)])[0].radius > 17);
});
t('fade ramps size down over fadeSteps', () => {
  const b = B.defaultBrush(); b.size = 40; b.spacing = 0.25; b.shapeDynamics.enabled = true; b.shapeDynamics.size = B.dyn({ control: 'fade', fadeSteps: 10 });
  const d = stroke(b, [B.pt(0, 0, 0), B.pt(300, 0, 100)]); assert.ok(d[0].radius > d[5].radius && d[5].radius > d[9].radius); assert.ok(d[12].radius <= 0.5 + 1e-9);
});
t('size/angle/roundness jitter is deterministic per seed and varies per dab', () => {
  const b = B.defaultBrush(); b.shapeDynamics.enabled = true; b.shapeDynamics.size.jitter = 1; b.shapeDynamics.angle.jitter = 1; b.shapeDynamics.roundness = B.dyn({ jitter: 1, minimum: 0.1 });
  const a = stroke(b, line(0, 200)), c = stroke(b, line(0, 200)); assert.deepEqual(a.map(d => d.radius), c.map(d => d.radius));
  assert.ok(new Set(a.map(d => d.radius.toFixed(3))).size > 5); assert.ok(a.some(d => d.angle !== 0)); assert.ok(a.some(d => d.roundness < 1));
  b.seed = 99; assert.notDeepEqual(stroke(b, line(0, 200)).map(d => d.radius), a.map(d => d.radius));
});
t('direction control points the tip along the stroke', () => {
  const b = B.defaultBrush(); b.shapeDynamics.enabled = true; b.shapeDynamics.angle = B.dyn({ control: 'direction' });
  const d = stroke(b, [B.pt(0, 0, 0), B.pt(100, 100, 100)]); assert.ok(Math.abs(d[1].angle - (-Math.PI / 4)) < 1e-6);
});
t('scatter moves dabs off the path; count multiplies dabs', () => {
  const b = B.defaultBrush(); b.size = 20; b.scattering.enabled = true; b.scattering.scatter = B.dyn({ jitter: 3 }); b.scattering.count = 3;
  const d = stroke(b, line(10, 210)); assert.ok(d.length >= 3 * 5); assert.ok(d.some(x => Math.abs(x.cy - 50) > 5));
  b.scattering.bothAxes = false; assert.ok(d.every(x => Math.abs(x.cy - 50) < 31));
});
t('transfer: opacity and flow jitter; pressure opacity', () => {
  const b = B.defaultBrush(); b.transfer.enabled = true; b.transfer.opacity = B.dyn({ jitter: 1 }); b.transfer.flow = B.dyn({ jitter: 1 });
  const d = stroke(b, line(0, 300)); assert.ok(d.some(x => x.opacity < 0.9)); assert.ok(d.some(x => x.alpha < 0.9));
  const p = B.defaultBrush(); p.pressureOpacity = true; assert.ok(Math.abs(stroke(p, [B.pt(0, 0, 0, 0.3)])[0].opacity - 0.3) < 1e-9);
});
t('colour dynamics: fg/bg jitter, hue jitter, per-stroke colour stays fixed', () => {
  const b = B.defaultBrush(); b.color = [1, 0, 0, 1]; b.background = [0, 0, 1, 1]; b.colorDynamics.enabled = true; b.colorDynamics.fgBg = B.dyn({ jitter: 1 });
  const d = stroke(b, line(0, 300)); assert.ok(d.some(x => x.color[2] > 0.3) && d.some(x => x.color[0] > 0.3));
  b.colorDynamics.perTip = false; const e = stroke(b, line(0, 300)); assert.ok(e.every(x => x.color.every((v, i) => v === e[0].color[i])));
  assert.deepEqual(B.hsvToRgb(...B.rgbToHsv([0.2, 0.6, 0.4])).map(v => +v.toFixed(6)), [0.2, 0.6, 0.4]);
});
t('rasterised round dab: centre full, outside empty, flow scales, roundness squashes', () => {
  const b = B.defaultBrush(); b.hardness = 1; const dab = { cx: 50, cy: 50, radius: 10, alpha: 0.5, angle: 0, roundness: 1, flipX: false, flipY: false, opacity: 1, color: [0, 0, 0, 1], depth: 1, index: 0 };
  const at = (tile, x, y) => tile.cov[(y - tile.y0) * tile.w + (x - tile.x0)];
  let tile = B.rasterDab(dab, b); assert.ok(Math.abs(at(tile, 50, 50) - 0.5) < 1e-6); assert.ok((at(tile, 65, 50) || 0) < 0.01);
  tile = B.rasterDab({ ...dab, alpha: 1, roundness: 0.3, angle: 0 }, b); assert.ok(at(tile, 55, 50) > 0.9); assert.ok(at(tile, 50, 56) < 0.05);
  tile = B.rasterDab({ ...dab, alpha: 1, roundness: 0.3, angle: Math.PI / 2 }, b); assert.ok(at(tile, 50, 55) > 0.9 && at(tile, 56, 50) < 0.05);
});
t('sampled tips paint (chalk/spatter/star), flipping mirrors them', () => {
  for (const id of ['chalk', 'spatter', 'bristle', 'charcoal', 'star', 'sponge', 'leaf']) {
    const b = B.defaultBrush(); b.tip = id; const tile = B.rasterDab({ cx: 40, cy: 40, radius: 20, alpha: 1, angle: 0, roundness: 1, flipX: false, flipY: false, opacity: 1, color: [0, 0, 0, 1], depth: 1, index: 0 }, b);
    let s = 0; for (const v of tile.cov) s += v; assert.ok(s > 20, `${id} area ${s}`);
  }
  const b = B.defaultBrush(); b.tip = 'leaf'; const mk = f => B.rasterDab({ cx: 40, cy: 40, radius: 20, alpha: 1, angle: 0, roundness: 1, flipX: f, flipY: false, opacity: 1, color: [0, 0, 0, 1], depth: 1, index: 0 }, b), a = mk(false), c = mk(true);
  for (let y = 0; y < a.h; y++) for (let x = 0; x < a.w - 1; x++) assert.ok(Math.abs(a.cov[y * a.w + x] - c.cov[y * a.w + (a.w - 2 - x)]) < 0.05);
});
t('texture breaks the tip up; depth 0 leaves it intact; every mode stays in 0..1', () => {
  const b = B.defaultBrush(); b.hardness = 1; const dab = { cx: 50, cy: 50, radius: 20, alpha: 1, angle: 0, roundness: 1, flipX: false, flipY: false, opacity: 1, color: [0, 0, 0, 1], depth: 1, index: 0 };
  const sum = tile => tile.cov.reduce((a, v) => a + v, 0), plain = sum(B.rasterDab(dab, b));
  b.texture.enabled = true; const tex = sum(B.rasterDab(dab, b)); assert.ok(tex < plain * 0.95, `${tex} vs ${plain}`);
  assert.ok(Math.abs(sum(B.rasterDab({ ...dab, depth: 0 }, b)) - plain) < 1e-3);
  for (const m of ['multiply', 'subtract', 'darken', 'overlay', 'colorDodge', 'colorBurn', 'linearBurn', 'hardMix']) for (const v of [0, 0.4, 1]) for (const tl of [0, 0.5, 1]) { const r = B.textureBlend(m, v, tl, 1); assert.ok(r >= -1e-9 && r <= 1 + 1e-9, `${m} ${v} ${tl} ${r}`); }
});
t('patterns are tileable-size, deterministic and cached', () => { const a = B.pattern('canvas', 64, 3), c = B.pattern('canvas', 64, 3); assert.equal(a, c); assert.equal(a.w, 64); assert.ok(a.data.every(v => v >= 0 && v <= 1)); });
t('smoothing lags behind the pointer; catch-up on end reaches it; pulled string keeps a gap', () => {
  const b = B.defaultBrush(); b.spacing = 0.05; b.smoothing = { enabled: true, amount: 0.8, pulledString: false, catchUp: false, catchUpOnEnd: true, adjustForZoom: true };
  const pts = Array.from({ length: 6 }, (_, i) => B.pt(i * 20, 0, i * 16)); const raw = new B.StrokeEngine({ ...b, smoothing: { ...b.smoothing, enabled: false } }), sm = new B.StrokeEngine(b);
  let lastRaw = 0, lastSm = 0; for (const p of pts) { for (const d of raw.push(p)) lastRaw = Math.max(lastRaw, d.cx); for (const d of sm.push(p)) lastSm = Math.max(lastSm, d.cx); }
  assert.ok(lastSm < lastRaw - 10, `${lastSm} vs ${lastRaw}`);
  for (const d of sm.finish()) lastSm = Math.max(lastSm, d.cx); assert.ok(lastSm > lastRaw - 2, `after finish ${lastSm}`);
  b.smoothing = { enabled: true, amount: 0.5, pulledString: true, catchUp: false, catchUpOnEnd: false, adjustForZoom: false }; const ps = stroke(b, pts); assert.ok(Math.max(...ps.map(d => d.cx)) <= 100 - 49);
});
t('cloneBrush deep-copies including curves', () => {
  const b = B.defaultBrush(); b.shapeDynamics.size = B.dyn({ control: 'penPressure', curve: new B.ResponseCurve([[0, 0], [0.5, 0.9], [1, 1]]) }); const c = B.cloneBrush(b);
  assert.notEqual(c.shapeDynamics, b.shapeDynamics); assert.ok(Math.abs(c.shapeDynamics.size.curve.eval(0.5) - 0.9) < 1e-9);
});
import { extrasFromJson, extrasToJson, defaultExtras } from '../src/editor/algo/brushExtras.ts';
import { BUILTIN_BRUSHES, cleanPreset, parsePresets, serializePresets } from '../src/editor/brushPresets.ts';
t('settings survive a JSON round trip (curves included) and hostile JSON is clamped', () => {
  const e = defaultExtras(); e.tip = 'chalk'; e.shapeDynamics.enabled = true; e.shapeDynamics.size = B.dyn({ control: 'penPressure', minimum: 0.3, curve: new B.ResponseCurve([[0, 0], [0.5, 0.9], [1, 1]]) }); e.scattering.scatter.jitter = 4;
  const back = extrasFromJson(JSON.parse(JSON.stringify(extrasToJson(e)))); assert.equal(back.tip, 'chalk'); assert.equal(back.shapeDynamics.size.minimum, 0.3); assert.ok(Math.abs(back.shapeDynamics.size.curve.eval(0.5) - 0.9) < 1e-9); assert.equal(back.scattering.scatter.jitter, 4);
  const bad = extrasFromJson({ tip: 'evil', seed: 1e99, scattering: { enabled: true, count: 9999, scatter: { jitter: 1e9, control: 'zzz' } }, texture: { size: -5, scale: 1e6, mode: 'x' }, smoothing: { amount: 99 } });
  assert.equal(bad.tip, 'round'); assert.equal(bad.scattering.count, 16); assert.equal(bad.scattering.scatter.jitter, 10); assert.equal(bad.scattering.scatter.control, 'off'); assert.equal(bad.texture.size, 8); assert.equal(bad.texture.scale, 10); assert.equal(bad.texture.mode, 'multiply'); assert.equal(bad.smoothing.amount, 1);
  assert.deepEqual(extrasFromJson(null), extrasFromJson(undefined)); assert.equal(extrasFromJson('x').tip, 'round');
});
t('engine presets are grouped, unique, load back through the file format and drive the engine', () => {
  const eng = BUILTIN_BRUSHES.filter(p => p.group); assert.ok(eng.length >= 12); assert.equal(new Set(BUILTIN_BRUSHES.map(p => p.name)).size, BUILTIN_BRUSHES.length);
  assert.deepEqual(new Set(eng.map(p => p.group)), new Set(['General', 'Dry Media', 'Wet Media', 'Special Effects']));
  const { presets, skipped } = parsePresets(serializePresets(eng)); assert.equal(skipped, 0); assert.equal(presets.length, eng.length);
  for (const p of presets) { const bx = extrasFromJson(p.bx), b = B.defaultBrush(); Object.assign(b, bx, { size: p.size, hardness: p.hardness, spacing: p.spacing, roundness: p.roundness, angle: p.angle, flow: p.flow }); const d = stroke(b, line(10, 150)); assert.ok(d.length > 0, p.name); assert.ok(d.some(dab => { const tile = B.rasterDab(dab, b); return tile && tile.cov.some(v => v > 0.05); }), `${p.name} paints nothing`); }
  const star = presets.find(p => p.name === 'Star scatter'), sb = B.defaultBrush(); Object.assign(sb, extrasFromJson(star.bx), { size: star.size, spacing: star.spacing }); assert.ok(stroke(sb, line(10, 300)).some(d => Math.abs(d.cy - 50) > 10));
  assert.equal(cleanPreset({ name: 'x', bx: { tip: 'nope' } }).bx.tip, 'round');
});
console.log(`${n} tests passed`);
