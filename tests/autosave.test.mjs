import assert from 'node:assert/strict';
import { cleanMinutes, dueForSave, ago, validSnapshot } from '../src/editor/autosave.ts';
let n = 0; const t = (name, f) => { f(); n++; console.log('ok -', name); };
t('due only when dirty, on, and the time has passed', () => {
  assert.equal(dueForSave(true, 0, 5 * 60_000, 5), true); assert.equal(dueForSave(true, 0, 5 * 60_000 - 1, 5), false);
  assert.equal(dueForSave(false, 0, 1e9, 5), false); assert.equal(dueForSave(true, 0, 1e9, 0), false);
});
t('minutes: only the offered choices', () => { assert.equal(cleanMinutes(10), 10); assert.equal(cleanMinutes(0), 0); assert.equal(cleanMinutes(7), 5); assert.equal(cleanMinutes('5'), 5); });
t('ago text', () => { assert.equal(ago(10_000), 'less than a minute ago'); assert.equal(ago(60_000), '1 minute ago'); assert.equal(ago(5 * 60_000), '5 minutes ago'); assert.equal(ago(3 * 3600_000), '3 hours ago'); assert.equal(ago(72 * 3600_000), '3 days ago'); });
t('snapshot validation', () => { assert.equal(validSnapshot({ name: 'a', time: 1, json: '{"a":1}' }), true); for (const b of [null, {}, { name: 'a', time: 'x', json: '{}x' }, { name: 'a', time: 1, json: '' }]) assert.equal(validSnapshot(b), false); });
console.log(n + ' tests passed');
