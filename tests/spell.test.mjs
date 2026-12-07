import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { findMisses, replaceAt, words } from '../src/editor/spell.ts';
const nspell = createRequire(import.meta.url)('nspell');
const sp = nspell(readFileSync('src/assets/dict-en/index.aff', 'utf8'), readFileSync('src/assets/dict-en/index.dic', 'utf8'));
let n = 0; const t = (name, f) => { f(); n++; console.log('ok -', name); };
t('words: offsets, apostrophes, no digits-only tokens', () => {
  assert.deepEqual(words("Don't stop 24 now").map(w => w.word), ["Don't", 'stop', 'now']);
  assert.equal(words('a *big* sale')[1].start, 3);
});
t('finds real mistakes and offers suggestions', () => {
  const m = findMisses(sp, ['Grand opning today', 'Fine text']);
  assert.deepEqual(m.map(x => [x.layer, x.word, x.start]), [[0, 'opning', 6]]);
  assert.ok(sp.suggest('opning').includes('opening'));
});
t('skips acronyms, single letters, words touching digits, @ and # tags', () => {
  assert.deepEqual(findMisses(sp, ['NASA xyz123 a @moni #sale2024 4k']), []);
});
t('accepts correct words incl. curly apostrophes', () => assert.deepEqual(findMisses(sp, ['It’s the best']), []));
t('replaceAt: replaces in place, refuses a stale offset', () => {
  assert.deepEqual(replaceAt('Grand opning', 6, 'opning', 'opening'), { text: 'Grand opening', delta: 1 });
  assert.equal(replaceAt('Grand sale', 6, 'opning', 'opening'), null);
});
t('personal words are accepted once added', () => { sp.add('Moniverse'); assert.deepEqual(findMisses(sp, ['Moniverse']), []); });
console.log(n + ' tests passed');
