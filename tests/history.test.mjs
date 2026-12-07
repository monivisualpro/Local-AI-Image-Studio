import assert from 'node:assert/strict';
import { historyLimitFor, HISTORY_BUDGET_BYTES, History } from '../src/editor/history.ts';
let n = 0; const t = (name, fn) => { fn(); n++; console.log('ok -', name); };
t('normal pictures keep the full 40 steps', () => { assert.equal(historyLimitFor(1920 * 1080), 40); assert.equal(historyLimitFor(3840 * 2160), 40); assert.equal(historyLimitFor(0), 40); });
t('very large pictures keep fewer steps, never below 5', () => { assert.ok(historyLimitFor(8000 * 8000) < 10); assert.equal(historyLimitFor(30000 * 30000), 5); });
t('a mask makes each step a little more expensive', () => { assert.ok(historyLimitFor(8000 * 8000, true) <= historyLimitFor(8000 * 8000, false)); });
t('the budget is respected', () => { const px = 6000 * 4000, k = historyLimitFor(px); assert.ok(k * px * 4 <= HISTORY_BUDGET_BYTES || k === 5); });
t('lowering the limit drops the oldest steps at once', () => { const h = new History(0, 40); for (let i = 1; i <= 30; i++) h.push(i); h.setLimit(5); assert.equal(h.depth, 5); h.undo(); assert.equal(h.now, 29); });
console.log(`${n} tests passed`);
