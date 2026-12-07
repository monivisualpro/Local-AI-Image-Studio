import assert from 'node:assert/strict';
import * as M from '../src/editor/measure.ts';
let n = 0; const t = (name, f) => { f(); n++; console.log('ok -', name); };
t('scale: 200 px = 10 mm converts both ways; invalid scales are dropped', () => {
  const s = M.sanitizeScale({ pixels: 200, value: 10, unit: 'mm' }); assert.deepEqual(s, { pixels: 200, value: 10, unit: 'mm' }); assert.equal(M.toUnits(50, s), 2.5); assert.equal(M.toUnits(50, null), 50);
  for (const bad of [null, {}, { pixels: 0, value: 1 }, { pixels: 5, value: -1 }, { pixels: 'x', value: 1 }, 'a']) assert.equal(M.sanitizeScale(bad), null); assert.equal(M.sanitizeScale({ pixels: 1, value: 1, unit: '<b>' }).unit, 'b');
});
t('ruler row uses the scale and unit', () => {
  const s = { pixels: 100, value: 1, unit: 'cm' }, r = M.rulerRow(1, { len: 250, angle: 30, dx: -216.5, dy: 125 }, s); assert.equal(r.length, 2.5); assert.equal(r.unit, 'cm'); assert.ok(r.scaled); assert.ok(Math.abs(r.dx - 2.165) < 1e-9);
  const p = M.rulerRow(2, { len: 10, angle: 0, dx: 10, dy: 0 }, null); assert.equal(p.unit, 'px'); assert.ok(!p.scaled);
});
t('number format trims zeros', () => { assert.equal(M.fmt(2.5), '2.5'); assert.equal(M.fmt(3), '3'); assert.equal(M.fmt(123.456), '123.5'); assert.equal(M.fmt(0.125), '0.13'); });
t('csv: header, rows, quoting', () => {
  const csv = M.logCsv([M.rulerRow(1, { len: 100, angle: 45, dx: 70, dy: 70 }, { pixels: 100, value: 2, unit: 'mm' }, 'Edge, left'), M.countRow(2, 7)]).split('\r\n');
  assert.equal(csv[0], 'Number,Kind,Label,Length,Angle,Width,Height,Count,Unit'); assert.equal(csv[1], '1,ruler,"Edge, left",2,45,1.4,1.4,,mm'); assert.equal(csv[2], '2,count,Count,,,,,7,'); assert.equal(csv[3], '');
});
t('scale bar length and refusals', () => {
  const s = { pixels: 100, value: 1, unit: 'cm' }; assert.deepEqual(M.barPixels(2, s, 800), { px: 200 }); assert.ok(M.barPixels(2, null, 800).error); assert.ok(M.barPixels(9, s, 800).error.includes('longer')); assert.ok(M.barPixels(0.01, s, 800).error.includes('smaller'));
});
t('log sanitising keeps only good rows', () => { assert.equal(M.sanitizeLog([{ n: 1, kind: 'count', label: 'x', count: 3, unit: '' }, { kind: 'x' }, null]).length, 1); assert.deepEqual(M.sanitizeLog('no'), []); });
t('log columns: choose, order, fall back to all', () => {
  const rows = [M.countRow(1, 4)];
  assert.equal(M.logCsv(rows, ['Count', 'Number']).split('\r\n')[0], 'Number,Count');
  assert.equal(M.logCsv(rows, ['Count', 'Number']).split('\r\n')[1], '1,4');
  assert.deepEqual(M.cleanColumns([]), [...M.LOG_COLUMNS]); assert.deepEqual(M.cleanColumns(['Bogus']), [...M.LOG_COLUMNS]); assert.deepEqual(M.cleanColumns('x'), [...M.LOG_COLUMNS]);
  assert.equal(M.logCsv(rows).split('\r\n')[0], M.LOG_COLUMNS.join(','));
});
console.log(n + ' tests passed');
