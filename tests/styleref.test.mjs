import assert from 'node:assert/strict';
import { styleRefPrompt, STYLE_MAX } from '../src/services/styleRef.ts';
let n = 0; const t = (name, f) => { f(); n++; console.log('ok', name); };
t('no pictures leaves the prompt alone (trimmed)', () => assert.equal(styleRefPrompt('  a red fox ', 0), 'a red fox'));
t('one picture names image 1 and keeps the user prompt at the end', () => { const s = styleRefPrompt('a red fox', 1); assert.ok(s.includes('style of image 1:')); assert.ok(s.endsWith('New picture: a red fox')); assert.ok(!s.includes('image 2')); });
t('two and three pictures are listed correctly', () => {
  assert.ok(styleRefPrompt('x', 2).includes('image 1 and image 2'));
  const s = styleRefPrompt('x', 3); assert.ok(s.includes('image 1, image 2 and image 3')); assert.ok(!s.includes('image 4'));
});
t('more than the maximum is capped', () => { assert.equal(STYLE_MAX, 3); assert.ok(!styleRefPrompt('x', 9).includes('image 4')); });
t('tells the model not to copy the content', () => assert.match(styleRefPrompt('x', 2), /Do not copy the subject/));
console.log(n + ' passed');
