import assert from 'node:assert/strict';
import * as B from '../src/editor/presetBundle.ts';
import { PREF_DEFAULTS } from '../src/editor/prefs.ts';
let n = 0; const t = (name, f) => { f(); n++; console.log('ok -', name); };
const style = (name, size) => ({ name, kind: 'char', values: { size } });
const lib = { char: [style('Big', 30)], para: [] };
const shape = { name: 'Tri', aspect: 1, rings: [[[0, 0], [1, 0], [0.5, 1]]] };
t('export then import keeps styles, shapes and prefs', () => { const r = B.parseBundle(B.buildBundle({ typeStyles: lib, customShapes: [shape], prefs: { ...PREF_DEFAULTS, gridSpacing: 30 } })); assert.ok(r.ok); assert.equal(r.bundle.customShapes[0].name, 'Tri'); assert.equal(r.bundle.prefs.gridSpacing, 30); assert.equal(r.bundle.typeStyles.char.length, 1); });
t('invalid JSON is refused with a plain message', () => { const r = B.parseBundle('{nope'); assert.equal(r.ok, false); assert.match(r.error, /not a presets file/); });
t('a file from elsewhere is refused', () => { const r = B.parseBundle('{"hello":1}'); assert.equal(r.ok, false); assert.match(r.error, /not exported from this app/); });
t('a bundle with nothing inside is refused', () => { assert.equal(B.parseBundle('{"app":"local-ai-image-studio"}').ok, false); });
t('bad shapes are dropped: too few points, NaN, no name, duplicate name', () => {
  const s = B.cleanShapes([shape, { ...shape }, { name: '', aspect: 1, rings: shape.rings }, { name: 'Bad', aspect: 1, rings: [[[0, 0], [1, 1]]] }, { name: 'Nan', aspect: NaN, rings: shape.rings }, 5, null]);
  assert.deepEqual(s.map(x => x.name), ['Tri']);
});
t('shape points are clamped into 0..1', () => { const s = B.cleanShapes([{ name: 'C', aspect: 2, rings: [[[-5, 0], [9, 0], [0.5, 1]]] }]); assert.deepEqual(s[0].rings[0][0], [0, 0]); assert.deepEqual(s[0].rings[0][1], [1, 0]); });
t('merge replaces by name and keeps the rest', () => { const m = B.mergeLib({ char: [style('A', 1), style('B', 2)], para: [] }, { char: [style('b', 9)], para: [] }); assert.deepEqual(m.char.map(x => x.name + x.values.size), ['A1', 'b9']); assert.deepEqual(B.mergeShapes([shape], [{ ...shape, aspect: 3 }]).map(x => x.aspect), [3]); });
t('hostile prefs values are cleaned on import', () => { const r = B.parseBundle(JSON.stringify({ app: 'local-ai-image-studio', prefs: { gridColor: 'url(javascript:1)', checkerSize: 1e9 } })); assert.equal(r.bundle.prefs.gridColor, PREF_DEFAULTS.gridColor); assert.equal(r.bundle.prefs.checkerSize, 48); });
console.log(n + ' tests passed');
