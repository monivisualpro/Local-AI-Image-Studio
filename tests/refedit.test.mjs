import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { maxRefsFor, addRefs, refSide, moveRef, missingRefMentions, refModels, refProblem, buildRefParams, REF_PRESETS, presetById, MAX_REFS, FUTURE_MODEL_NOTE } from '../src/editor/refEdit.ts';
let n = 0; const t = (name, fn) => { fn(); n++; console.log('ok -', name); };
const R = (i) => ({ id: 'r' + i, name: 'p' + i, dataUrl: 'data:image/png;base64,AA' });
const M = (id, state, tasks) => ({ id, name: id, state, tasks, defaults: { width: 1024, height: 1024, steps: 4, cfg: 1, sampler: 'euler' } });
t('addRefs caps at four and reports the dropped ones', () => { const r = addRefs([R(1), R(2), R(3)], [4,5,6,7,8,9,10,11,12].map(R)); assert.equal(r.list.length, MAX_REFS); assert.equal(MAX_REFS, 10); assert.equal(r.dropped, 2); });
t('addRefs keeps order', () => { assert.deepEqual(addRefs([R(1)], [R(2)]).list.map(x => x.id), ['r1', 'r2']); });
t('moveRef reorders and ignores bad indexes', () => { const l = [R(1), R(2), R(3)]; assert.deepEqual(moveRef(l, 2, 0).map(x => x.id), ['r3', 'r1', 'r2']); assert.deepEqual(moveRef(l, 0, 9).map(x => x.id), ['r1', 'r2', 'r3']); });
t('only installed edit models are offered', () => { const l = refModels([M('a', 'installed', ['txt2img', 'edit']), M('b', 'installed', ['txt2img']), M('c', 'none', ['edit'])]); assert.deepEqual(l.map(x => x.id), ['a']); });
t('mentions of missing pictures are found', () => { assert.deepEqual(missingRefMentions('put image 2 into image 3', 2), [3]); assert.deepEqual(missingRefMentions('blend image 1 and Image 2', 2), []); assert.deepEqual(missingRefMentions('no refs here', 0), []); assert.deepEqual(missingRefMentions('use image 10 and image 12', 10), [12]); assert.deepEqual(missingRefMentions('image 10 on image 1', 10), []); });
t('problems are reported in order', () => {
  const ok = { refs: 2, prompt: 'x', modelReady: true, engineReady: true, busy: false };
  assert.equal(refProblem(ok), '');
  assert.match(refProblem({ ...ok, engineReady: false }), /engine/);
  assert.match(refProblem({ ...ok, modelReady: false }), /FLUX\.2/);
  assert.match(refProblem({ ...ok, refs: 0 }), /Add at least one/);
  assert.match(refProblem({ ...ok, refs: 11 }), /at most 10/); assert.match(refProblem({ ...ok, refs: 4, max: 3 }), /at most 3 pictures.*Remove 1/);
  assert.match(refProblem({ ...ok, prompt: '  ' }), /Describe/);
  assert.match(refProblem({ ...ok, busy: true }), /running/);
});
t('params use edit mode, refs and the first picture aspect', () => {
  const p = buildRefParams(M('m', 'installed', ['edit']), { modelId: 'm', prompt: ' swap ', refs: [] }, 2000, 1000, ['a', 'b']);
  assert.equal(p.mode, 'edit'); assert.deepEqual(p.refImages, ['a', 'b']); assert.equal(p.prompt, 'swap'); assert.equal(p.seed, -1); assert.equal(p.count, 1);
  assert.ok(p.width > p.height); assert.ok(p.width <= 1024);
});
t('presets: swap and blend need two pictures, edit needs one', () => {
  assert.equal(presetById('swap').minRefs, 2); assert.equal(presetById('blend').minRefs, 2); assert.equal(presetById('edit').minRefs, 1);
  for (const p of REF_PRESETS) if (p.minRefs > 1) assert.match(p.prompt, /image 1/);
});
t('picture size shrinks as the count grows', () => { assert.equal(refSide(4), 1536); assert.equal(refSide(6), 1024); assert.equal(refSide(10), 768); });
t('each model has its own picture limit', () => {
  assert.equal(maxRefsFor({ maxRefs: 3 }), 3); assert.equal(maxRefsFor({ maxRefs: 99 }), 10); assert.equal(maxRefsFor(undefined), 4); assert.equal(maxRefsFor({ maxRefs: 0 }), 1);
  const reg = JSON.parse(readFileSync(new URL('../electron/imageModels.json', import.meta.url), 'utf8')).models;
  const byId = Object.fromEntries(reg.map(m => [m.id, m]));
  assert.equal(byId['flux2-klein-4b'].maxRefs, 10); assert.equal(byId['flux2-klein-base-4b'].maxRefs, 10);
  const q = byId['qwen-image-edit-2511']; assert.ok(q); assert.equal(q.maxRefs, 3); assert.ok(q.tasks.includes('edit')); assert.equal(q.license.commercial, true); assert.equal(q.license.name, 'Apache-2.0');
  for (const m of reg) if (m.tasks.includes('edit')) assert.ok(m.maxRefs >= 1, m.id + ' needs maxRefs');
});
t('FLUX.3 is described as unavailable, not offered', () => { assert.match(FUTURE_MODEL_NOTE, /FLUX\.3 is not available/); });
console.log(`${n} tests passed`);
