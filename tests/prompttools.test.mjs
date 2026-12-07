import assert from 'node:assert/strict';
import { enhancePrompt, layoutPrompt, ENHANCE_PRESETS, ZONES } from '../src/services/promptTools.ts';
let n = 0; const t = (name, f) => { f(); n++; console.log('ok', name); };
t('enhance appends the preset phrases after the user text', () => { const r = enhancePrompt('a red fox in snow', 'photo'); assert.ok(r.startsWith('a red fox in snow, photorealistic')); assert.ok(r.includes('sharp focus')); });
t('enhance twice changes nothing the second time', () => { const once = enhancePrompt('a fox', 'cinematic'); assert.equal(enhancePrompt(once, 'cinematic'), once); });
t('enhance skips phrases the prompt already has (case and punctuation ignored)', () => { const r = enhancePrompt('A fox, Photorealistic!', 'photo'); assert.equal((r.match(/photorealistic/gi) || []).length, 1); });
t('enhance keeps an empty prompt empty and ignores unknown presets', () => { assert.equal(enhancePrompt('  ', 'photo'), ''); assert.equal(enhancePrompt('a fox', 'nope'), 'a fox'); });
t('enhance does not leave a doubled comma when the prompt ends in punctuation', () => { assert.doesNotMatch(enhancePrompt('a fox,', 'photo'), /,,|, ,/); assert.doesNotMatch(enhancePrompt('a fox.', 'photo'), /\.,/); });
t('every preset has phrases and a label', () => { for (const p of ENHANCE_PRESETS) assert.ok(p.label && p.phrases.length >= 4); });
t('layout builds position sentences in a fixed order and skips empty zones', () => {
  assert.equal(layoutPrompt('A sunny market', { right: 'a vendor', left: ' fruit stall ', center: '' }), 'A sunny market. Layout: on the left side, fruit stall; on the right side, a vendor.');
});
t('layout with no zones returns the scene unchanged; without a scene it starts at Layout', () => { assert.equal(layoutPrompt(' a cat ', {}), 'a cat'); assert.equal(layoutPrompt('', { top: 'a banner' }), 'Layout: across the top, a banner.'); });
t('all five zones are supported', () => { assert.deepEqual(ZONES.map(z => z.id), ['left', 'center', 'right', 'top', 'bottom']); });
console.log(n + ' passed');
