import assert from 'node:assert/strict';
import { parseAssetName, planAssets } from '../src/editor/imageAssets.ts';
let n = 0; const t = (name, f) => { f(); n++; console.log('ok -', name); };
t('parses name, format and scale', () => {
  assert.deepEqual(parseAssetName('logo.png'), { base: 'logo', ext: 'png', scale: 1 });
  assert.deepEqual(parseAssetName('Icon@2x.JPEG'), { base: 'Icon', ext: 'jpg', scale: 2 });
  assert.deepEqual(parseAssetName(' hero@1.5x.webp '), { base: 'hero', ext: 'webp', scale: 1.5 });
});
t('rejects names that are not assets', () => {
  for (const bad of ['Layer 1', 'photo.gif', '.png', 'a@0x.png', 'a@99x.png', '']) assert.equal(parseAssetName(bad), null, bad);
});
t('unsafe characters are replaced', () => assert.equal(parseAssetName('a/b:c.png').base, 'a_b_c'));
t('plan: comma lists, skipped layers, duplicate names', () => {
  const p = planAssets(['Background', 'hero.png, hero@2x.png', 'hero.png', 'x.jpg']);
  assert.deepEqual(p.map(a => a.file), ['hero.png', 'hero@2x.png', 'hero-2.png', 'x.jpg']);
  assert.deepEqual(p.map(a => a.layer), [1, 1, 2, 3]); assert.equal(p[1].scale, 2);
  assert.deepEqual(planAssets(['a', 'b']), []);
});
console.log(n + ' tests passed');
