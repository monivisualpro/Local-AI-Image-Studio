import assert from 'node:assert/strict';
import { emptyQueue, enqueue, serializeQueue, jobPictures } from '../src/services/genQueue.ts';
import { saveQueueTo, loadQueueFrom } from '../src/services/queueStore.ts';
let n = 0; const t = async (name, f) => { await f(); n++; console.log('ok', name); };
const mem = () => { const m = new Map(); return { get: async k => m.get(k) ?? null, set: async (k, v) => { m.set(k, v); }, m }; };
const job = (p, extra = {}) => ({ modelId: 'm', modelName: 'M', label: p.slice(0, 20), params: { prompt: p, negative: '', width: 512, height: 512, steps: 20, cfg: 5, sampler: 'euler', seed: 1, count: 1, ...extra } });
await t('jobPictures lists start picture, references, mask in order and skips empty ones', () => {
  assert.deepEqual(jobPictures(job('x', { initImage: 'data:a', refImages: ['data:b', 'data:c'], maskImage: 'data:d' }).params), ['data:a', 'data:b', 'data:c', 'data:d']); assert.deepEqual(jobPictures(job('x').params), []);
});
await t('without the pictures option jobs with pictures are still dropped (local-storage copy)', () => {
  const q = enqueue(enqueue(emptyQueue, job('a', { initImage: 'data:image/png;base64,AA' }), 1), job('b'), 2);
  const r = serializeQueue(q); assert.equal(r.dropped, 1); assert.ok(!r.json.includes('data:'));
});
await t('with the pictures option nothing is dropped and the pictures are kept', () => {
  const q = enqueue(enqueue(emptyQueue, job('a', { initImage: 'data:image/png;base64,AA', maskImage: 'data:image/png;base64,BB' }), 1), job('b', { refImages: ['data:image/png;base64,CC'] }), 2);
  const r = serializeQueue(q, { pictures: true }); assert.equal(r.dropped, 0); assert.ok(r.json.includes('AA') && r.json.includes('BB') && r.json.includes('CC'));
});
await t('saved to a store and loaded back: same jobs, pictures and thumbnails intact, comes back paused, never starts by itself', async () => {
  const kv = mem(); let q = enqueue(emptyQueue, { ...job('a', { initImage: 'data:image/png;base64,AA' }), thumbs: ['data:image/jpeg;base64,TT'] }, 7); q = enqueue(q, job('b'), 8);
  await saveQueueTo(kv, q); const back = await loadQueueFrom(kv);
  assert.deepEqual(back.jobs.map(j => j.id), [7, 8]); assert.equal(back.jobs[0].params.initImage, 'data:image/png;base64,AA'); assert.deepEqual(back.jobs[0].thumbs, ['data:image/jpeg;base64,TT']); assert.equal(back.paused, true); assert.ok(!back.note.includes('could not be kept'));
});
await t('an empty or damaged store gives an empty queue', async () => {
  assert.deepEqual(await loadQueueFrom(mem()), emptyQueue); const kv = mem(); await kv.set('studio.queue', '{broken'); assert.deepEqual(await loadQueueFrom(kv), emptyQueue);
});
console.log(n + ' passed');
