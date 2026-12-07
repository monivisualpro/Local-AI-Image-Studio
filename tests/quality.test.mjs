// Realism options: presets, refine size, params. Run: node tests/quality.test.mjs
import assert from 'node:assert/strict';
import { DEFAULT_QUALITY, applyPreset, activePreset, qualityParams, refinedSize, refineWarning } from '../src/services/quality.ts';
import { createRequire } from 'node:module';
const cat = createRequire(import.meta.url)('../electron/catalog.cjs');

let failed = 0;
const test = (name, fn) => { try { fn(); console.log(`PASS  ${name}`); } catch (e) { failed++; console.log(`FAIL  ${name}\n      ${e.message}`); } };
const ovis = cat.getModel('ovis-image-7b'), moss = cat.getModel('moss-image-sft');

test('preset sets steps/cfg/sampler and switches the refine pass on or off', () => {
  const r = applyPreset(moss.presets.find(p => p.id === 'realistic'), DEFAULT_QUALITY);
  assert.deepEqual([r.steps, r.cfg, r.sampler, r.quality.hires.enabled, r.quality.hires.scale, r.quality.hires.denoise], [30, 3, 'euler', true, 1.5, 0.35]);
  const d = applyPreset(moss.presets.find(p => p.id === 'draft'), r.quality);
  assert.equal(d.quality.hires.enabled, false); assert.equal(d.steps, 20);
});
test('the active preset is recognised from the numbers, and goes away when one is changed', () => {
  const p = ovis.presets.find(x => x.id === 'poster-text'), r = applyPreset(p, DEFAULT_QUALITY);
  assert.equal(activePreset(ovis.presets, r.steps, r.cfg, r.sampler, r.quality), 'poster-text');
  assert.equal(activePreset(ovis.presets, r.steps + 1, r.cfg, r.sampler, r.quality), null);
});
test('refined size follows the scale and never exceeds 4096 px (same rule as the engine request)', () => {
  assert.deepEqual(refinedSize(1024, 1024, { ...DEFAULT_QUALITY.hires, enabled: true, scale: 1.5 }), { width: 1536, height: 1536, scale: 1.5 });
  assert.deepEqual(refinedSize(1024, 1024, DEFAULT_QUALITY.hires), { width: 1024, height: 1024, scale: 1 });
  const big = refinedSize(2048, 1280, { ...DEFAULT_QUALITY.hires, enabled: true, scale: 3 });
  assert.ok(Math.max(big.width, big.height) <= 4096 && big.scale < 3);
  // the UI preview and the real request must agree
  const rq = cat.buildGenerateRequest(moss, { prompt: 'x', width: 2048, height: 1280, hires: { enabled: true, scale: 3, denoise: 0.3, upscaler: 'Lanczos' } });
  const ui = refinedSize(2048, 1280, { ...DEFAULT_QUALITY.hires, enabled: true, scale: 3 }), eng = cat.outputSize(rq);
  assert.ok(Math.abs(ui.width - eng.width) <= 1 && Math.abs(ui.height - eng.height) <= 1, `${JSON.stringify(ui)} vs ${JSON.stringify(eng)}`);
});
test('params: nothing extra by default; refine only for text-to-image', () => {
  assert.deepEqual(qualityParams(DEFAULT_QUALITY, 'txt2img'), {});
  const q = { ...DEFAULT_QUALITY, scheduler: 'karras', vaeMode: 'tiled', hires: { ...DEFAULT_QUALITY.hires, enabled: true } };
  assert.deepEqual(Object.keys(qualityParams(q, 'txt2img')).sort(), ['hires', 'scheduler', 'vaeMode']);
  assert.equal(qualityParams(q, 'img2img').hires, undefined);
});
test('warnings: memory, cap and strong denoise are explained', () => {
  assert.equal(refineWarning(1024, 1024, DEFAULT_QUALITY.hires), null);
  assert.match(refineWarning(2048, 2048, { ...DEFAULT_QUALITY.hires, enabled: true, scale: 2 }), /memory/);
  assert.match(refineWarning(1024, 1024, { ...DEFAULT_QUALITY.hires, enabled: true, denoise: 0.7 }), /denoise/);
  assert.match(refineWarning(3000, 3000, { ...DEFAULT_QUALITY.hires, enabled: true, scale: 2 }), /Limited/);
});
if (failed) { console.log(`\n${failed} failed`); process.exit(1); } else console.log('\nall quality tests passed');
