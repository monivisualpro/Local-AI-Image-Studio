import assert from 'node:assert/strict';
import * as C from '../src/editor/layerComps.ts';
let n = 0; const t = (name, f) => { f(); n++; console.log('ok -', name); };
const mk = () => [{ id: 'a', visible: true, cx: 10, cy: 20, sx: 1, sy: 1, rot: 0, opacity: 1, blend: 'normal' }, { id: 'b', visible: false, cx: 50, cy: 60, sx: 2, sy: 2, rot: 0.5, opacity: 0.5, blend: 'multiply' }];
t('capture then apply restores every saved property', () => {
  const ls = mk(), comp = { name: 'One', note: '', states: C.captureStates(ls) }; ls[0].visible = false; ls[0].cx = 99; ls[1].opacity = 1; ls[1].blend = 'normal'; ls[1].rot = 0;
  const r = C.applyComp(comp, ls); assert.deepEqual(r, { changed: 2, untouched: 0, missing: 0 }); assert.deepEqual(ls, mk());
});
t('layers added later are untouched; deleted layers are counted', () => {
  const ls = mk(), comp = { name: 'One', note: '', states: C.captureStates(ls) }; const later = { id: 'c', visible: true, cx: 1, cy: 1, sx: 1, sy: 1, rot: 0, opacity: 1, blend: 'normal' };
  const r = C.applyComp(comp, [ls[0], later]); assert.deepEqual(r, { changed: 0, untouched: 1, missing: 1 }); assert.equal(later.cx, 1);
});
t('comps are independent copies of the state', () => { const ls = mk(), s = C.captureStates(ls); ls[0].cx = 5; assert.equal(s.a.cx, 10); });
t('sanitise: drops bad and duplicate comps, repairs bad numbers', () => {
  const r = C.sanitizeComps([{ name: ' A! ', states: { x: { visible: 1, cx: 'q', opacity: 7 } } }, { name: 'a', states: {} }, { name: '', states: {} }, null, { name: 'B' }]);
  assert.equal(r.length, 1); assert.equal(r[0].name, 'A'); assert.deepEqual(r[0].states.x, { visible: true, cx: 0, cy: 0, sx: 1, sy: 1, rot: 0, opacity: 1, blend: 'normal' }); assert.deepEqual(C.sanitizeComps(5), []);
});
t('unique names', () => { assert.equal(C.uniqueCompName(['Layer Comp'], 'layer comp'), 'layer comp 2'); assert.equal(C.uniqueCompName([], ''), 'Layer Comp'); });
console.log(n + ' tests passed');
