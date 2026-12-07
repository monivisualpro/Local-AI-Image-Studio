// Pure mapping parts of the PSD module (pixel round trip is covered by the browser test).
import assert from 'node:assert/strict';
import { BLEND_TO_PSD, PSD_TO_BLEND, adjustToPsd, adjustFromPsd } from '../src/editor/psdMap.ts';
import { NEUTRAL_ADJUST } from '../src/editor/adjust.ts';
import { BLEND_MODES } from '../src/editor/types.ts';
let n = 0; const t = (name, fn) => { fn(); n++; console.log('ok -', name); };
t('every blend mode has a PSD name and maps back', () => { for (const b of BLEND_MODES) { const p = BLEND_TO_PSD[b.id]; assert.ok(p, b.id); assert.equal(PSD_TO_BLEND[p], b.id); } assert.equal(PSD_TO_BLEND['pass through'], 'normal'); });
t('simple adjustments map to PSD types and back', () => {
  assert.deepEqual(adjustToPsd({ ...NEUTRAL_ADJUST, invert: true }), { type: 'invert' });
  assert.equal(adjustToPsd({ ...NEUTRAL_ADJUST, posterize: 6 }).levels, 6);
  assert.equal(adjustToPsd({ ...NEUTRAL_ADJUST, threshold: 90 }).level, 90);
  const bc = adjustToPsd({ ...NEUTRAL_ADJUST, brightness: 40, contrast: 20 }); assert.equal(bc.type, 'brightness/contrast');
  assert.deepEqual(adjustFromPsd(bc), { brightness: 40, contrast: 20 });
  const hs = adjustToPsd({ ...NEUTRAL_ADJUST, hue: 30, saturation: -20 }); assert.deepEqual(adjustFromPsd(hs), { hue: 30, saturation: -20 });
});
t('adjustments with no exact equivalent are refused instead of faked', () => {
  assert.equal(adjustToPsd({ ...NEUTRAL_ADJUST, hue: 30, exposure: 5 }), null);
  assert.equal(adjustToPsd({ ...NEUTRAL_ADJUST }), null);
  assert.equal(adjustFromPsd({ type: 'hue/saturation', colorize: true, master: { hue: 0, saturation: 0, lightness: 0 } }), null);
  assert.equal(adjustFromPsd({ type: 'curves' }), null);
});
console.log(`${n} tests passed`);
