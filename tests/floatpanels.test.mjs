import assert from 'node:assert/strict';
import { floatPanel, dockPanelBack, bringToFront, updateFloat, setDetached, cleanFloats, fit } from '../src/editor/floatPanels.ts';
let n = 0; const t = (name, f) => { f(); n++; console.log('ok -', name); };
const V = [1280, 720];
t('float puts the window near the pointer and inside the screen', () => {
  const l = floatPanel([], 'layers', { x: 500, y: 300 }, ...V); assert.deepEqual([l[0].id, l[0].x, l[0].y, l[0].w, l[0].h], ['layers', 460, 288, 300, 360]);
  const e = floatPanel([], 'info', { x: 5000, y: 5000 }, ...V); assert.ok(e[0].x <= 1200 && e[0].y <= 688);
});
t('floating the same panel twice keeps one window and its size', () => {
  let l = floatPanel([], 'a', { x: 100, y: 100 }, ...V); l = updateFloat(l, 'a', { w: 500, h: 400 }, ...V); l = floatPanel(l, 'a', { x: 200, y: 200 }, ...V);
  assert.equal(l.length, 1); assert.equal(l[0].w, 500);
});
t('dock back removes it; newest is on top; bringToFront reorders', () => {
  let l = floatPanel(floatPanel([], 'a', { x: 1, y: 1 }, ...V), 'b', { x: 1, y: 1 }, ...V);
  assert.deepEqual(l.map(f => f.id), ['a', 'b']); assert.deepEqual(bringToFront(l, 'a').map(f => f.id), ['b', 'a']);
  assert.deepEqual(dockPanelBack(l, 'a').map(f => f.id), ['b']); assert.equal(dockPanelBack(l, 'zz').length, 2);
});
t('size limits and at most 8 windows', () => {
  assert.equal(fit({ id: 'a', x: 0, y: 0, w: 10, h: 10 }, ...V).w, 200); assert.equal(fit({ id: 'a', x: 0, y: 0, w: 99999, h: 99999 }, ...V).h, 720);
  let l = []; for (let i = 0; i < 12; i++) l = floatPanel(l, 'p' + i, { x: 10, y: 10 }, ...V); assert.equal(l.length, 8); assert.equal(l[0].id, 'p4');
});
t('detached flag', () => assert.equal(setDetached(floatPanel([], 'a', { x: 9, y: 9 }, ...V), 'a', true)[0].detached, true));
t('clean: unknown ids, duplicates, junk numbers; detached not restored', () => {
  const c = cleanFloats([{ id: 'a', x: 'x', y: -5, w: 9999, h: 1, detached: true }, { id: 'a' }, { id: 'zz' }, null, 3], v => v === 'a');
  assert.deepEqual(c, [{ id: 'a', x: 80, y: 0, w: 900, h: 120 }]); assert.deepEqual(cleanFloats('no', () => true), []);
});
console.log(n + ' tests passed');
