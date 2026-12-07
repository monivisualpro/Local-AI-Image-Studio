import assert from 'node:assert/strict';
import { cellWidth, filterRows, previewList, caption, GRID_SIZES } from '../src/batch/grid.ts';
const t = (n, f) => { try { f(); console.log('ok   ' + n); } catch (e) { console.log('FAIL ' + n + '\n' + e.message); process.exitCode = 1; } };
const rows = [
  { id: 'a', prompt: 'cabin', status: 'done', itemId: 'i1' }, { id: 'b', prompt: 'fox', status: 'error' }, { id: 'c', prompt: 'city', status: 'done', itemId: 'i3' },
  { id: 'd', prompt: 'sea', status: 'pending' }, { id: 'e', prompt: 'gone', status: 'done', itemId: 'zzz' },
];
const gallery = [{ id: 'i3' }, { id: 'i1' }];
t('cellWidth maps slider steps and survives bad input', () => { assert.equal(cellWidth(0), GRID_SIZES[0]); assert.equal(cellWidth(4), GRID_SIZES[4]); assert.equal(cellWidth(-1), GRID_SIZES[2]); assert.equal(cellWidth(1.5), GRID_SIZES[2]); assert.equal(cellWidth(NaN), GRID_SIZES[2]); });
t('filters keep batch order', () => { assert.deepEqual(filterRows(rows, 'all').map(r => r.id), ['a', 'b', 'c', 'd', 'e']); assert.deepEqual(filterRows(rows, 'done').map(r => r.id), ['a', 'c', 'e']); assert.deepEqual(filterRows(rows, 'failed').map(r => r.id), ['b']); });
t('previewList follows batch order, not gallery order', () => { const p = previewList(rows, gallery); assert.deepEqual(p.list.map(x => x.id), ['i1', 'i3']); assert.equal(p.indexOfRow.get('a'), 0); assert.equal(p.indexOfRow.get('c'), 1); });
t('rows without a picture are skipped and a deleted picture is counted', () => { const p = previewList(rows, gallery); assert.equal(p.indexOfRow.has('b'), false); assert.equal(p.indexOfRow.has('d'), false); assert.equal(p.indexOfRow.has('e'), false); assert.equal(p.missing, 1); });
t('empty input is fine', () => { const p = previewList([], []); assert.equal(p.list.length, 0); assert.equal(p.missing, 0); });
t('caption prefers the title, trims and cuts long text', () => { assert.equal(caption({ prompt: 'x', title: ' Big  Sale ' }), 'Big Sale'); assert.equal(caption({ prompt: 'a   b' }), 'a b'); const c = caption({ prompt: 'x'.repeat(100) }, 20); assert.equal(c.length, 20); assert.ok(c.endsWith('…')); });
