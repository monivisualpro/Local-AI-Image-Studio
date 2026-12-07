import assert from 'node:assert/strict';
import * as D from '../src/editor/dataSets.ts';
let n = 0; const t = (name, f) => { f(); n++; console.log('ok -', name); };
t('csv parser: quotes, commas, doubled quotes, CRLF, blank lines', () => {
  assert.deepEqual(D.parseCsv('a,b\r\n"x, y","he said ""hi"""\r\n\r\n'), [['a', 'b'], ['x, y', 'he said "hi"']]);
  assert.deepEqual(D.parseCsv('a,b\n1,2'), [['a', 'b'], ['1', '2']]); assert.deepEqual(D.parseCsv('a,"multi\nline"'), [['a', 'multi\nline']]); assert.deepEqual(D.parseCsv(''), []);
});
t('sets from csv: header names match variables ignoring case, optional name column, unknown columns reported', () => {
  const r = D.setsFromCsv('Data Set,TITLE,Show badge,Extra\nSale,Big sale,yes,x\n,Small,no,y', ['Title', 'Show badge']);
  assert.equal(r.sets.length, 2); assert.equal(r.sets[0].name, 'Sale'); assert.deepEqual(r.sets[0].values, { Title: 'Big sale', 'Show badge': 'yes' });
  assert.equal(r.sets[1].name, 'Data Set 2'); assert.deepEqual(r.ignored, ['Extra']);
});
t('sets from csv: errors and unique names against existing sets', () => {
  assert.ok(D.setsFromCsv('a\n1', ['x']).error); assert.ok(D.setsFromCsv('only header', ['x']).error);
  const r = D.setsFromCsv('name,t\nA,1\nA,2', ['t'], ['A']); assert.deepEqual(r.sets.map(s => s.name), ['A 2', 'A 3']);
});
t('sanitize: drops malformed, duplicate and non-string values; cleans names', () => {
  const s = D.sanitizeDataSets([{ name: ' One! ', values: { 'T<>': 'a', n: 5 } }, { name: 'one', values: {} }, { name: '', values: {} }, null, { name: 'Two' }, { name: 'Three', values: { a: 'b' } }]);
  assert.deepEqual(s, [{ name: 'One', values: { T: 'a' } }, { name: 'Three', values: { a: 'b' } }]); assert.deepEqual(D.sanitizeDataSets('x'), []);
});
t('file names are safe and unique', () => {
  assert.deepEqual(D.dataSetFileNames([{ name: 'A b', values: {} }, { name: 'A_b', values: {} }, { name: '!!!', values: {} }]), ['A_b.png', 'A_b_2.png', 'data-set-3.png']);
});
t('plan: visibility parses words, pixel needs image data, missing values are skipped with a reason', () => {
  const vars = [{ name: 'Badge', kind: 'visibility' }, { name: 'Title', kind: 'text' }, { name: 'Photo', kind: 'pixel' }, { name: 'Gone', kind: 'text' }];
  const p = D.planApply(vars, { name: 's', values: { Badge: 'Yes', Title: 'Hi', Photo: 'nope' } });
  assert.equal(p[0].value, true); assert.equal(p[1].value, 'Hi'); assert.match(p[2].skip, /image data/); assert.match(p[3].skip, /no value/);
  assert.equal(D.planApply([vars[0]], { name: 's', values: { Badge: 'off' } })[0].value, false);
});
t('names and kinds', () => { assert.equal(D.cleanName(' a/b*c '), 'abc'); assert.ok(D.isVarKind('text') && !D.isVarKind('x')); assert.equal(D.uniqueName(['A'], 'a'), 'a 2'); });
console.log(n + ' tests passed');
