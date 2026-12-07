import assert from 'node:assert/strict';
import { addPrompt, toggleFav, removePrompt, view, loadHistory, saveHistory, MAX_RECENT } from '../src/services/promptHistory.ts';
import { emptyQueue, enqueue, removeJob, moveJob, afterRun, resume, MAX_QUEUE, serializeQueue, restoreQueue } from '../src/services/genQueue.ts';
let n = 0; const t = (name, f) => { f(); n++; console.log('ok', name); };
const mem = () => { const m = new Map(); return { getItem: k => m.get(k) ?? null, setItem: (k, v) => m.set(k, v) }; };
t('history: newest first, dedupe keeps star, empty ignored', () => {
  let h = addPrompt([], 'a cat', '', 1); h = addPrompt(h, '  ', '', 2); h = addPrompt(h, 'a dog', 'blurry', 3); h = toggleFav(h, 'a cat'); h = addPrompt(h, 'a cat', '', 4);
  assert.deepEqual(h.map(e => e.text), ['a cat', 'a dog']); assert.equal(h[0].fav, true); assert.equal(h[1].negative, 'blurry');
});
t('history: limit drops old unstarred, never stars', () => {
  let h = addPrompt([], 'keep me', '', 0); h = toggleFav(h, 'keep me');
  for (let i = 0; i < MAX_RECENT + 15; i++) h = addPrompt(h, 'p' + i, '', i + 1);
  assert.equal(h.filter(e => !e.fav).length, MAX_RECENT); assert.ok(h.some(e => e.text === 'keep me')); assert.equal(h[0].text, 'p' + (MAX_RECENT + 14));
});
t('history: view puts stars first and filters by every word', () => {
  let h = ['red fox poster', 'blue fox logo', 'red car'].reduce((a, s, i) => addPrompt(a, s, '', i), []); h = toggleFav(h, 'red car');
  assert.deepEqual(view(h).map(e => e.text), ['red car', 'blue fox logo', 'red fox poster']); assert.deepEqual(view(h, 'RED fox').map(e => e.text), ['red fox poster']);
});
t('history: remove, save/load round trip, corrupt storage', () => {
  let h = addPrompt(addPrompt([], 'x', '', 1), 'y', '', 2); h = removePrompt(h, 'x'); const s = mem(); saveHistory(h, s);
  assert.deepEqual(loadHistory(s), h); assert.deepEqual(loadHistory({ getItem: () => 'nope{', setItem() {} }), []);
});
const job = l => ({ modelId: 'm', modelName: 'M', params: { prompt: l }, label: l });
t('queue: runs jobs in order, one at a time', () => {
  let q = enqueue(enqueue(emptyQueue, job('a'), 1), job('b'), 2);
  let r = afterRun(q, 'done'); assert.equal(r.start.label, 'a'); r = afterRun(r.q, 'done'); assert.equal(r.start.label, 'b'); assert.equal(afterRun(r.q, 'done').start, undefined);
});
t('queue: error or cancel pauses and keeps the jobs; resume continues', () => {
  const q = enqueue(enqueue(emptyQueue, job('a'), 1), job('b'), 2);
  const p = afterRun(q, 'error'); assert.equal(p.q.paused, true); assert.equal(p.q.jobs.length, 2); assert.equal(p.start, undefined);
  assert.equal(afterRun(p.q, 'done').start, undefined);
  const r = resume(p.q); assert.equal(r.start.label, 'a'); assert.equal(r.q.paused, false); assert.equal(r.q.jobs.length, 1);
  assert.equal(afterRun(emptyQueue, 'cancelled').q.paused, false);
});
t('queue: remove, reorder, limit', () => {
  let q = enqueue(enqueue(emptyQueue, job('a'), 1), job('b'), 2);
  q = moveJob(q, 2, -1); assert.deepEqual(q.jobs.map(j => j.label), ['b', 'a']); assert.equal(moveJob(q, 2, -1), q); q = removeJob(q, 2); assert.deepEqual(q.jobs.map(j => j.label), ['a']);
  let f = emptyQueue; for (let i = 0; i < MAX_QUEUE; i++) f = enqueue(f, job('x'), i); assert.throws(() => enqueue(f, job('y'), 99), /at most/);
});
t('persistence: jobs without pictures are saved, jobs with pictures are counted as dropped', () => {
  let q = emptyQueue; q = enqueue(q, job('plain'), 1); q = enqueue(q, { ...job('with ref'), params: { ...job('with ref').params, refImages: ['data:image/png;base64,AA'] } }, 2); q = enqueue(q, { ...job('with init'), params: { ...job('with init').params, initImage: 'data:x' } }, 3);
  const r = serializeQueue(q); assert.equal(r.dropped, 2); assert.equal(JSON.parse(r.json).jobs.length, 1); assert.ok(!r.json.includes('data:'));
});
t('restore: comes back paused with a note, never running by itself; ids and order are kept', () => {
  let q = enqueue(emptyQueue, job('a'), 5); q = enqueue(q, job('b'), 6);
  const back = restoreQueue(serializeQueue(q).json); assert.equal(back.paused, true); assert.deepEqual(back.jobs.map(j => j.id), [5, 6]); assert.match(back.note, /Restored 2 jobs/);
  assert.equal(afterRun(back, 'done').start, undefined, 'a restored queue must not start by itself');
  assert.equal(resume(back).start.id, 5);
});
t('restore mentions dropped jobs and survives garbage', () => {
  const q = enqueue(emptyQueue, job('a'), 1); const raw = JSON.stringify({ ...JSON.parse(serializeQueue(q).json), dropped: 2 });
  assert.match(restoreQueue(raw).note, /2 job\(s\) with pictures could not be kept/);
  for (const bad of [null, '', 'nope', '{}', '{"jobs":[{"id":"x"}]}', '{"jobs":5}']) assert.deepEqual(restoreQueue(bad), emptyQueue);
  const many = JSON.stringify({ jobs: Array.from({ length: 30 }, (_, i) => ({ id: i, modelId: 'm', modelName: 'M', label: 'l', params: { prompt: 'p' } })) }); assert.equal(restoreQueue(many).jobs.length, MAX_QUEUE);
});
console.log(n + ' passed');
