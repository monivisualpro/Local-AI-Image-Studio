import assert from 'node:assert/strict';
import { expand, rngFrom, hasWildcards, missingLists, parseLines, NAME_RE } from '../src/services/wildcards.ts';
let n = 0; const t = (name, f) => { f(); n++; console.log('ok', name); };
const lists = { color: ['red', 'blue', 'green'], animal: ['fox', 'owl'], scene: ['a {day|night} __animal__'] };
t('plain text is unchanged and not flagged', () => { assert.equal(expand('a cat', lists, rngFrom(1)), 'a cat'); assert.equal(hasWildcards('a {cat} {dog}'), false); assert.equal(hasWildcards('x {a|b}'), true); assert.equal(hasWildcards('__color__'), true); });
t('inline choices pick one option', () => { const seen = new Set(); for (let i = 1; i < 60; i++) seen.add(expand('{red|blue|green} car', lists, rngFrom(i))); assert.deepEqual([...seen].sort(), ['blue car', 'green car', 'red car']); });
t('same seed gives same result, different seeds vary', () => { const a = expand('__color__ __animal__', lists, rngFrom(5)), b = expand('__color__ __animal__', lists, rngFrom(5)); assert.equal(a, b); const all = new Set(); for (let i = 1; i < 80; i++) all.add(expand('__color__ __animal__', lists, rngFrom(i))); assert.equal(all.size, 6); });
t('lists can contain choices and other lists', () => { for (let i = 1; i < 30; i++) assert.match(expand('__scene__', lists, rngFrom(i)), /^a (day|night) (fox|owl)$/); });
t('unknown wildcard is an error; missingLists finds it; names are case-insensitive', () => {
  assert.throws(() => expand('a __nope__', lists, rngFrom(1)), /Unknown wildcard __nope__/); assert.deepEqual(missingLists('__color__ __nope__ __Nope__', lists), ['nope']); assert.equal(expand('__COLOR__', lists, () => 0), 'red');
});
t('self-referencing list stops at the depth limit instead of looping', () => { const r = expand('__loop__', { loop: ['x __loop__'] }, rngFrom(1)); assert.ok(r.startsWith('x x x') && r.length < 100); });
t('parseLines and name rule', () => { assert.deepEqual(parseLines(' a \n\n b\r\nc '), ['a', 'b', 'c']); assert.ok(NAME_RE.test('my-list_2')); assert.ok(!NAME_RE.test('bad name')); assert.ok(!NAME_RE.test('_x')); });
console.log(n + ' passed');
import { loadLists, saveLists } from '../src/services/wildcards.ts';
const mem = () => { const m = new Map(); return { getItem: k => m.get(k) ?? null, setItem: (k, v) => m.set(k, v) }; };
t('lists persist; bad names and non-text entries are dropped; corrupt storage is empty', () => {
  const s = mem(); saveLists({ Color: ['red', ' ', 5, 'blue'] , 'bad name': ['x'] }, s); assert.deepEqual(loadLists(s), { color: ['red', 'blue'] });
  assert.deepEqual(loadLists({ getItem: () => '[[', setItem() {} }), {});
});
console.log('+1 persistence');
