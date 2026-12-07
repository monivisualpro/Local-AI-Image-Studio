// Unit tests for the Editor's pure logic: masks, selections, transforms, history, colour matching.
// Run: node tests/editor.test.mjs
import assert from 'node:assert/strict';
import * as P from '../src/editor/pixels.ts';
import * as G from '../src/editor/geometry.ts';
import { planInpaint, inpaintMasks, cropMask } from '../src/editor/inpaint.ts';
import { History } from '../src/editor/history.ts';
import * as A from '../src/editor/adjust.ts';
import * as Gr from '../src/editor/gradient.ts';
import * as T from '../src/editor/groups.ts';
import * as C from '../src/editor/commandRegistry.ts';
import { routePrompt, cleanPrompt } from '../src/editor/aiChat.ts';
import * as F from '../src/editor/filters.ts';
import { DocTabs } from '../src/editor/docTabs.ts';
import { barKind, barActions } from '../src/editor/taskBar.ts';
import { planExpand, expandMask } from '../src/editor/outpaint.ts';
import { WorkspaceUi, sanitize, WIDTH_LIMITS } from '../src/editor/uiState.ts';

let failed = 0;
const test = (name, fn) => { try { fn(); console.log(`PASS  ${name}`); } catch (e) { failed++; console.log(`FAIL  ${name}\n      ${e.message}`); } };
const count = (m) => m.data.reduce((a, v) => a + (v > 127 ? 1 : 0), 0);
const near = (a, b, eps = 1e-6) => assert.ok(Math.abs(a - b) < eps, `${a} !~ ${b}`);

test('rect / ellipse masks', () => {
  assert.equal(count(P.rectMask(20, 20, 2, 2, 12, 7)), 50);
  const e = count(P.rectMask(40, 40, 0, 0, 40, 40, true));
  assert.ok(Math.abs(e - Math.PI * 400) < 40, `ellipse area ${e}`);
});
test('combine ops', () => {
  const a = P.rectMask(10, 10, 0, 0, 6, 10), b = P.rectMask(10, 10, 4, 0, 10, 10);
  assert.equal(count(P.combineMask(a, b, 'add')), 100);
  assert.equal(count(P.combineMask(a, b, 'subtract')), 40);
  assert.equal(count(P.combineMask(a, b, 'intersect')), 20);
  assert.equal(count(P.combineMask(a, b, 'replace')), 60);
  assert.equal(count(P.invertMask(a)), 40);
});
test('grow and shrink', () => {
  const m = P.rectMask(40, 40, 15, 15, 25, 25);
  const g = P.morphMask(m, 3), s = P.morphMask(m, -2);
  assert.ok(count(g) > count(m) + 100);
  assert.deepEqual(P.maskBounds(s), { x: 17, y: 17, w: 6, h: 6 });
  assert.equal(P.maskBounds(P.morphMask(m, 3)).w, 16);
});
test('feather keeps total mass roughly and softens edge', () => {
  const m = P.rectMask(60, 60, 20, 20, 40, 40);
  const f = P.blurMask(m, 4);
  const sum = (x) => x.data.reduce((a, v) => a + v, 0);
  assert.ok(Math.abs(sum(f) - sum(m)) / sum(m) < 0.03);
  assert.ok(f.data[30 * 60 + 20] > 0 && f.data[30 * 60 + 20] < 255);
});
test('lasso polygon fills a triangle', () => {
  const m = P.polygonMask(20, 20, [{ x: 0, y: 0 }, { x: 20, y: 0 }, { x: 0, y: 20 }]);
  assert.ok(Math.abs(count(m) - 200) < 25);
  assert.equal(m.data[19 * 20 + 19], 0);
  assert.equal(P.maskIsEmpty(P.polygonMask(5, 5, [{ x: 0, y: 0 }, { x: 1, y: 1 }])), true);
});
test('magic wand: contiguous vs global', () => {
  const w = 10, h = 4, px = new Uint8ClampedArray(w * h * 4).fill(255);
  for (let y = 0; y < h; y++) { const i = (y * w + 5) * 4; px[i] = px[i + 1] = px[i + 2] = 0; }   // black wall at x=5
  assert.equal(count(P.wandMask(px, w, h, 0, 0, 10, true)), 20);
  assert.equal(count(P.wandMask(px, w, h, 0, 0, 10, false)), 36);
  assert.equal(count(P.wandMask(px, w, h, 5, 1, 10, true)), 4);
  assert.equal(count(P.wandMask(px, w, h, -1, 0, 10)), 0);
});
test('brush dab and erase', () => {
  const m = P.newMask(30, 30); P.dabMask(m, 15, 15, 8, 1, 1, false);
  assert.equal(m.data[15 * 30 + 15], 255); assert.equal(m.data[0], 0);
  P.dabMask(m, 15, 15, 8, 1, 1, true); assert.equal(P.maskIsEmpty(m), true);
});
test('stroke interpolation spaces dabs', () => {
  const pts = []; P.strokeSegment({ x: 0, y: 0 }, { x: 100, y: 0 }, 10, 0.5, (x, y) => pts.push([x, y]));
  assert.ok(pts.length >= 20 && pts.length <= 22); near(pts[1][0], 5);
});
test('refine edge feathers and shrinks', () => {
  const m = P.rectMask(50, 50, 10, 10, 40, 40);
  const r = P.refineEdge(m, { shrink: 2, feather: 3 });
  assert.ok(P.maskBounds(r, 200).w < 30);
});
test('colour match moves the mean toward the reference', () => {
  const mk = (r, g, b, n = 64) => { const a = new Uint8ClampedArray(n * 4); for (let i = 0; i < n; i++) { a[i * 4] = r + (i % 8); a[i * 4 + 1] = g + (i % 8); a[i * 4 + 2] = b + (i % 8); a[i * 4 + 3] = 255; } return a; };
  const s = mk(40, 40, 40), r = mk(180, 120, 60);
  P.colorMatch(s, r, 1);
  assert.ok(s[0] > 150 && s[2] < 100, `${s[0]},${s[2]}`);
  const t = mk(40, 40, 40); P.colorMatch(t, r, 0); assert.equal(t[0], 40);
});
test('alpha bounds / mask to alpha', () => {
  const px = new Uint8ClampedArray(6 * 6 * 4); px[(2 * 6 + 3) * 4 + 3] = 255; px[(4 * 6 + 4) * 4 + 3] = 9;
  assert.deepEqual(P.alphaBounds(px, 6, 6), { x: 3, y: 2, w: 2, h: 3 });
  const m = P.rectMask(4, 4, 0, 0, 2, 2); const rgba = new Uint8ClampedArray(4 * 4 * 4).fill(200); P.applyMaskToAlpha(rgba, m);
  assert.equal(rgba[3], 200); assert.equal(rgba[(3 * 4 + 3) * 4 + 3], 0);
});
test('defringe pulls border colour from solid pixels', () => {
  const w = 5, h = 1, a = new Uint8ClampedArray(w * 4);
  for (let x = 0; x < 3; x++) { a[x * 4] = 200; a[x * 4 + 3] = 255; }
  a[3 * 4] = 0; a[3 * 4 + 3] = 128;
  P.defringe(a, w, h, 2); assert.equal(Math.round(a[12]), 200);
});

const xf = { cx: 100, cy: 100, sx: 2, sy: 1, rot: Math.PI / 6 };
test('geometry: local <-> doc roundtrip, hit test', () => {
  const p = G.localToDoc(xf, 50, 40, { x: 10, y: 33 }), b = G.docToLocal(xf, 50, 40, p);
  near(b.x, 10, 1e-9); near(b.y, 33, 1e-9);
  assert.ok(G.hitLayer(xf, 50, 40, { x: 100, y: 100 })); assert.ok(!G.hitLayer(xf, 50, 40, { x: 400, y: 100 }));
  const bb = G.layerBounds({ cx: 50, cy: 50, sx: 1, sy: 1, rot: 0 }, 20, 10); assert.deepEqual([bb.x, bb.y, bb.w, bb.h], [40, 45, 20, 10]);
});
test('geometry: dragging a corner keeps the opposite corner fixed', () => {
  const t = { cx: 100, cy: 100, sx: 1, sy: 1, rot: 0 };
  const out = G.resizeByHandle(t, 100, 80, 'se', { x: 250, y: 140 }, false);
  const nw = G.localToDoc(out, 100, 80, { x: 0, y: 0 }); near(nw.x, 50); near(nw.y, 60);
  near(out.sx, 2); near(out.sy, 1);
  const rot = { ...t, rot: Math.PI / 3 }, anchor = G.localToDoc(rot, 100, 80, { x: 0, y: 0 });
  const o2 = G.resizeByHandle(rot, 100, 80, 'se', G.localToDoc({ ...rot, sx: 1.7, sy: 1.7 }, 100, 80, { x: 100, y: 80 }), true);
  const a2 = G.localToDoc(o2, 100, 80, { x: 0, y: 0 }); near(a2.x, anchor.x, 1e-6); near(a2.y, anchor.y, 1e-6); near(o2.sx, o2.sy, 1e-9);
});
test('geometry: edge handle changes one axis only; alt scales from centre; rotate snaps', () => {
  const t = { cx: 100, cy: 100, sx: 1, sy: 1, rot: 0 };
  const e = G.resizeByHandle(t, 100, 80, 'e', { x: 250, y: 999 }, true); near(e.sx, 2); near(e.sy, 1); near(e.cy, 100);
  const c = G.resizeByHandle(t, 100, 80, 'e', { x: 200, y: 100 }, false, true); near(c.sx, 2); near(c.cx, 100);
  near(G.rotateTo(t, { x: 100, y: 0 }, true).rot, 0, 1e-9);
  const r = G.rotateTo(t, { x: 190, y: 120 }, true).rot; near(r / (Math.PI / 12), Math.round(r / (Math.PI / 12)), 1e-9);
});
test('geometry: fitInside never upscales past max', () => {
  const f = G.fitInside(4000, 2000, 1000, 1000); near(f.sx, 0.25);
  assert.equal(G.fitInside(10, 10, 1000, 1000).sx, 1);
});

test('history: undo/redo/limit', () => {
  const h = new History('a', 3);
  h.push('b'); h.push('c'); h.push('d'); h.push('e');
  assert.equal(h.depth, 3); assert.equal(h.undo(), 'd'); assert.equal(h.undo(), 'c'); assert.equal(h.redo(), 'd');
  h.push('x'); assert.equal(h.canRedo, false); assert.equal(h.now, 'x');
  const z = new History(0); assert.equal(z.undo(), null); assert.equal(z.redo(), null);
});

test('inpaint plan: context crop, multiples of 64, inside the document', () => {
  const m = P.rectMask(2000, 1200, 900, 500, 1000, 600);
  const p = planInpaint(m);
  assert.ok(p.x >= 0 && p.y >= 0 && p.x + p.w <= 2000 && p.y + p.h <= 1200);
  assert.ok(p.x < 900 && p.x + p.w > 1000 && p.y < 500 && p.y + p.h > 600);
  assert.equal(p.tw % 64, 0); assert.equal(p.th % 64, 0); assert.ok(Math.max(p.tw, p.th) <= 1024);
  assert.equal(planInpaint(P.newMask(100, 100)), null);
  const edge = planInpaint(P.rectMask(800, 800, 0, 0, 40, 40)); assert.ok(edge.x === 0 && edge.y === 0 && edge.w >= 512);
  const small = planInpaint(P.rectMask(300, 200, 100, 80, 140, 120)); assert.ok(small.w <= 300 && small.h <= 200);
});
test('inpaint masks: grown for the model, feathered for paste-back, cropping keeps alignment', () => {
  const m = P.rectMask(100, 100, 40, 40, 60, 60);
  const { send, paste } = inpaintMasks(m, 4, 6);
  assert.ok(count(send) > count(m)); assert.ok(paste.data[50 * 100 + 36] > 0 && paste.data[50 * 100 + 36] < 255);
  const c = cropMask(m, { x: 30, y: 30, w: 40, h: 40 }); assert.equal(c.data[15 * 40 + 15], 255); assert.equal(c.data[5 * 40 + 5], 0);
  const out = cropMask(m, { x: 80, y: 80, w: 40, h: 40 }); assert.equal(count(out), 0);
});
test('level mask hardens a soft matte', () => {
  const m = P.newMask(4, 1); m.data.set([10, 90, 160, 250]);
  const l = P.levelsMask(m, 80, 180); assert.deepEqual([...l.data], [0, 26, 204, 255]);
});

/* ------------------------------------------------- adjustments (LUT maths) */
test('adjust: neutral set changes nothing', () => {
  const buf = new Uint8ClampedArray([10, 200, 90, 255, 5, 5, 5, 128]);
  const before = new Uint8ClampedArray(buf);
  A.applyAdjust(buf, A.NEUTRAL_ADJUST);
  assert.deepEqual([...buf], [...before]);
});
test('adjust: invert and black & white', () => {
  const buf = new Uint8ClampedArray([10, 200, 90, 255]);
  A.applyAdjust(buf, { ...A.NEUTRAL_ADJUST, invert: true });
  assert.deepEqual([buf[0], buf[1], buf[2]], [245, 55, 165]);
  const bw = new Uint8ClampedArray([255, 0, 0, 255]);
  A.applyAdjust(bw, { ...A.NEUTRAL_ADJUST, blackWhite: true });
  assert.equal(bw[0], bw[1]); assert.equal(bw[1], bw[2]);
  assert.ok(bw[0] > 40 && bw[0] < 120, `red luminance ~76, got ${bw[0]}`);
});
test('adjust: levels clamps and gamma lifts midtones', () => {
  const lut = A.buildLevelsLut({ inLow: 50, inHigh: 200, gamma: 1 });
  assert.equal(lut[30], 0); assert.equal(lut[220], 255);
  assert.ok(lut[125] > 110 && lut[125] < 145);
  const g = A.buildLevelsLut({ inLow: 0, inHigh: 255, gamma: 2 });
  assert.ok(g[128] > 160, `gamma 2 lifts midtones, got ${g[128]}`);
});
test('adjust: curves map endpoints and midpoints', () => {
  const lut = A.buildCurvesLut([{ x: 0, y: 0 }, { x: 1, y: 1 }]);
  assert.equal(lut[0], 0); assert.equal(lut[255], 255); assert.equal(lut[128], 128);
  const s = A.buildCurvesLut([{ x: 0, y: 0 }, { x: 0.5, y: 0.25 }, { x: 1, y: 1 }]);
  assert.ok(s[128] < 100, `shadow pull, got ${s[128]}`);
});
test('adjust: hue rotation preserves the hue offset', () => {
  const px = new Uint8ClampedArray([200, 60, 60, 255]);
  A.applyAdjust(px, { ...A.NEUTRAL_ADJUST, hue: 120 });
  const [h] = A.rgbToHsl(px[0], px[1], px[2]);
  const [h0] = A.rgbToHsl(200, 60, 60);
  assert.ok(Math.abs(((h - h0) % 360 + 360) % 360 - 120) < 4, `hue shift 120, got ${((h - h0) % 360 + 360) % 360}`);
});
test('adjust: threshold makes pure black & white', () => {
  const px = new Uint8ClampedArray([100, 100, 100, 255, 200, 200, 200, 255]);
  A.applyAdjust(px, { ...A.NEUTRAL_ADJUST, threshold: 128 });
  assert.deepEqual([px[0], px[4]], [0, 255]);
});
test('adjust: gradient map maps luminance to the ramp', () => {
  const lut = A.buildGradientLut([{ t: 0, r: 0, g: 0, b: 0 }, { t: 1, r: 255, g: 0, b: 0 }]);
  assert.deepEqual([lut[0][0], lut[1][0], lut[2][0]], [0, 0, 0]);
  assert.deepEqual([lut[0][255], lut[1][255], lut[2][255]], [255, 0, 0]);
  const px = new Uint8ClampedArray([255, 255, 255, 255]);
  A.applyAdjust(px, { ...A.NEUTRAL_ADJUST, gradientMap: [{ t: 0, r: 0, g: 0, b: 255 }, { t: 1, r: 255, g: 255, b: 0 }] });
  assert.deepEqual([px[0], px[1], px[2]], [255, 255, 0]);
});
test('adjust: HSL round trip', () => {
  const [h, s, l] = A.rgbToHsl(120, 60, 180);
  const [r, g, b] = A.hslToRgb(h, s, l);
  assert.ok(Math.abs(r - 120) <= 2 && Math.abs(g - 60) <= 2 && Math.abs(b - 180) <= 2);
});

/* ---------------------------------------------------------- gradients */
test('gradient: linear ramp across the canvas', () => {
  const buf = Gr.rasterizeGradient(4, 1, { kind: 'linear', a: { x: 0, y: 0 }, b: { x: 4, y: 0 }, stops: Gr.fgBgStops('#000000', '#ffffff') });
  // leftmost/second pixel centre (t=0.125) vs rightmost (t=0.875): t ramps 0 -> 1
  assert.ok(buf[0] > 0 && buf[0] < 40, `left pixel ~ t*255, got ${buf[0]}`);
  assert.ok(buf[3 * 4] > 210 && buf[3 * 4] < 255, `right pixel ~ 255-(1-t)*255, got ${buf[3 * 4]}`);
  assert.ok(buf[0] < buf[3 * 4], 'ramp increases L -> R');
});
test('gradient: radial is centred on the start point', () => {
  const buf = Gr.rasterizeGradient(3, 3, { kind: 'radial', a: { x: 1.5, y: 1.5 }, b: { x: 3, y: 1.5 }, stops: Gr.fgBgStops('#000000', '#ffffff') });
  const centre = (1 * 3 + 1) * 4, corner = 0;
  assert.ok(buf[centre] < buf[corner], 'centre darker than the corner');
});
test('gradient: fade goes opaque -> transparent', () => {
  const stops = Gr.fadeStops('#ff0000');
  assert.equal(stops[0].a, 255); assert.equal(stops[1].a, 0);
  const buf = Gr.rasterizeGradient(2, 1, { kind: 'linear', a: { x: 0, y: 0 }, b: { x: 2, y: 0 }, stops });
  assert.ok(buf[3] > 190, `first pixel alpha ~255*(1-0.25), got ${buf[3]}`);
  assert.ok(buf[7] >= 60 && buf[7] <= 68, `last pixel alpha ~255*(1-0.75), got ${buf[7]}`);
});
test('gradient: style presets produce ramps', () => {
  for (const style of ['fg-bg', 'fg-transparent', 'black-white', 'spectrum', 'copper']) {
    assert.ok(Gr.styleStops(style, '#123456', '#abcdef').length >= 2, style);
  }
});

/* --------------------------------------------------------- layer groups */
const mkLayers = () => ([
  { id: 'g1', parent: null, kind: 'group', name: 'G', visible: true, cx: 0, cy: 0 },
  { id: 'a', parent: 'g1', kind: 'paint', name: 'A', visible: true, cx: 10, cy: 10, cw: 20, ch: 20 },
  { id: 'b', parent: 'g1', kind: 'paint', name: 'B', visible: true, cx: 50, cy: 50, cw: 10, ch: 10 },
  { id: 'c', parent: null, kind: 'paint', name: 'C', visible: true, cx: 100, cy: 100, cw: 30, ch: 30 },
]);
test('groups: childrenOf / subtreeIds / isAncestor', () => {
  const L = mkLayers();
  assert.deepEqual(T.childrenOf(L, null), ['g1', 'c']);
  assert.deepEqual(T.childrenOf(L, 'g1'), ['a', 'b']);
  assert.deepEqual(T.subtreeIds(L, 'g1'), ['g1', 'a', 'b']);
  assert.equal(T.isAncestor(L, 'g1', 'a'), true);
  assert.equal(T.isAncestor(L, 'a', 'g1'), false);
});
test('groups: normalizeParents drops orphans', () => {
  const L = [...mkLayers(), { id: 'x', parent: 'ghost', kind: 'paint', name: 'X', visible: true, cx: 0, cy: 0 }];
  assert.equal(T.normalizeParents(L).find(l => l.id === 'x').parent, null);
});
test('groups: dropParent refuses drops into own subtree', () => {
  const L = mkLayers();
  assert.equal(T.dropParent(L, ['g1'], 'g1'), null);
  assert.equal(T.dropParent(L, ['g1'], 'a'), null);
  assert.equal(T.dropParent(L, ['a', 'b'], 'g1'), 'g1');
  assert.equal(T.dropParent(L, ['c'], 'g1'), 'g1');
});
test('groups: reorderDrop places the block above the drop target', () => {
  const out = T.reorderDrop(mkLayers(), ['g1'], 'c');
  assert.deepEqual(out.map(l => l.id), ['c', 'g1', 'a', 'b']);
  assert.equal(T.dropParent(out, ['g1'], 'g1'), null);                 // no self-drop now
  assert.equal(T.dropParent(out, ['c'], null), null);                   // null parent legal
  assert.deepEqual(T.dropParent(out, ['c', 'a'], 'g1'), 'g1');         // children into parent fine
});
test('align: left / bottom / distribute', () => {
  const items = [
    { id: '1', x: 0, y: 0, w: 10, h: 10 },
    { id: '2', x: 20, y: 5, w: 10, h: 10 },
    { id: '3', x: 60, y: 10, w: 10, h: 10 },
  ];
  assert.equal(T.alignOffsets(items, 'left')['2'].dx, -20);
  assert.equal(T.alignOffsets(items, 'bottom')['1'].dy, 10);
  const dist = T.distributeOffsets(items, 'h');
  assert.equal(dist['2'].dx, 10);               // middle moves to midpoint of span
  assert.equal(dist['1'], undefined);           // endpoints stay in place
});

/* ------------------------------------------------------- command registry */
test('commands: chord normalisation', () => {
  assert.equal(C.normalizeChord('ctrl+shift+z'), 'Ctrl+Shift+Z');
  assert.equal(C.normalizeChord('Ctrl + Shift + Z'), 'Ctrl+Shift+Z');
  assert.equal(C.normalizeChord('b'), 'B');
  assert.equal(C.normalizeChord('alt'), 'Alt');
});
test('commands: chordOf builds canonical chords', () => {
  const k = (key, ctrlKey = false, shiftKey = false, altKey = false) => ({ key, ctrlKey, metaKey: false, altKey, shiftKey });
  assert.equal(C.chordOf(k('z', true)), 'Ctrl+Z');
  assert.equal(C.chordOf(k('Z', true, true)), 'Ctrl+Shift+Z');
  assert.equal(C.chordOf(k('b')), 'B');
  assert.equal(C.chordOf(k(' ')), 'Space');
  assert.equal(C.chordOf(k('ArrowLeft')), 'Left');
});
test('commands: conflict detection and lookup', () => {
  const map = C.bindingsToChordMap({ copy: 'Ctrl+C', paste: 'Ctrl+V', duplicate: 'Ctrl+C' });
  const conflicts = C.chordConflicts(map);
  assert.equal(conflicts.length, 1);
  assert.deepEqual(conflicts[0].cmdIds.sort(), ['copy', 'duplicate']);
  assert.equal(C.commandForChord({ copy: 'Ctrl+C' }, 'Ctrl+C'), 'copy');
});
test('commands: typing target suppression', () => {
  assert.equal(C.isTypingTarget({ tagName: 'INPUT' }), true);
  assert.equal(C.isTypingTarget({ tagName: 'TEXTAREA' }), true);
  assert.equal(C.isTypingTarget({ tagName: 'DIV', isContentEditable: true }), true);
  assert.equal(C.isTypingTarget({ tagName: 'CANVAS' }), false);
  assert.equal(C.isTypingTarget(null), false);
});
test('commands: registry runs commands, respects enabled, persists bindings', () => {
  const store = new Map();
  const reg = new C.CommandRegistry({ get: () => store.get('kb') ?? null, set: v => store.set('kb', v) });
  let ran = 0;
  reg.register([
    { id: 'a', title: 'A', category: 'Edit', keys: ['Ctrl+A'], run: () => { ran++; } },
    { id: 'b', title: 'B', category: 'Edit', keys: ['Ctrl+B'], run: () => { ran += 10; }, enabled: () => false },
    { id: 'c', title: 'C', category: 'Edit', keys: [], run: () => { ran += 100; } },
  ]);
  assert.equal(reg.run('a'), true); assert.equal(ran, 1);
  assert.equal(reg.run('b'), false); assert.equal(ran, 1);
  assert.equal(reg.handleKey({ key: 'a', ctrlKey: true, metaKey: false, altKey: false, shiftKey: false }), true);
  assert.equal(ran, 2);
  reg.setBinding('c', 'Ctrl+Shift+K');
  assert.equal(reg.handleKey({ key: 'K', ctrlKey: true, metaKey: false, altKey: false, shiftKey: true }), true);
  assert.equal(ran, 102);
  assert.ok(store.get('kb').includes('Ctrl+Shift+K'), 'binding persisted');
  reg.resetAll();
  assert.equal(reg.bindings.c, undefined);       // 'c' has no default chord, reset drops the custom one
  assert.equal(reg.bindings.a, 'Ctrl+A');
});

/* ------------------------------------------------------------- AI chat */
test('chat: remove background wins over generic remove', () => {
  const i = routePrompt('remove the background please', { hasSelection: true, hasPaintedMask: false, hasActiveLayer: true, hasInstalledEditModel: true });
  assert.equal(i.op, 'bgRemove');
});
test('chat: selection turns an edit into generative fill', () => {
  const i = routePrompt('add realistic black glasses', { hasSelection: true, hasPaintedMask: false, hasActiveLayer: true, hasInstalledEditModel: true });
  assert.equal(i.op, 'fill');
  assert.equal(i.region, 'selection');
  assert.equal(i.prompt.includes('glasses'), true);
});
test('chat: no selection -> whole-image edit', () => {
  const i = routePrompt('change the lighting to a warm sunset', { hasSelection: false, hasPaintedMask: false, hasActiveLayer: true, hasInstalledEditModel: true });
  assert.equal(i.op, 'edit');
  assert.equal(i.region, 'whole');
});
test('chat: variations and strength words are parsed out of the prompt', () => {
  const i = routePrompt('make the skin slightly warmer, 3 variations', { hasSelection: true, hasPaintedMask: false, hasActiveLayer: true, hasInstalledEditModel: true });
  assert.equal(i.variations, 3);
  assert.equal(i.strength, 0.35);
  assert.equal(i.prompt.includes('3'), false);
  assert.equal(i.prompt.includes('variations'), false);
});
test('chat: expand / generate / undo / help intents', () => {
  const base = { hasSelection: false, hasPaintedMask: false, hasActiveLayer: true, hasInstalledEditModel: true };
  assert.equal(routePrompt('expand the canvas to the right', base).op, 'expand');
  assert.equal(routePrompt('generate an image of a mountain lake', base).op, 'generate');
  assert.equal(routePrompt('undo the last AI edit', base).op, 'undoAI');
  assert.equal(routePrompt('help', base).op, 'help');
});
test('chat: painted mask routes fill like a selection', () => {
  const i = routePrompt('put a red hat on him', { hasSelection: false, hasPaintedMask: true, hasActiveLayer: true, hasInstalledEditModel: true });
  assert.equal(i.op, 'fill');
  assert.equal(i.region, 'painted');
});

/* ------------------------------------------------------------------ filters */
const mkImg = (w, h, fn) => { const data = new Uint8ClampedArray(w * h * 4); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const [r, g, b, a = 255] = fn(x, y); const i = (y * w + x) * 4; data[i] = r; data[i + 1] = g; data[i + 2] = b; data[i + 3] = a; } return { data, width: w, height: h }; };
const lum = (img, x, y) => img.data[(y * img.width + x) * 4];
test('filters: blur keeps a flat image flat and never touches alpha', () => {
  const img = mkImg(12, 12, () => [90, 120, 200, 180]);
  const o = F.gaussianBlur(img, 4);
  for (let i = 0; i < img.data.length; i += 4) { assert.ok(Math.abs(o.data[i] - 90) <= 1 && Math.abs(o.data[i + 1] - 120) <= 1 && Math.abs(o.data[i + 2] - 200) <= 1); assert.equal(o.data[i + 3], 180); }
});
test('filters: blur softens a hard edge, sharpen restores contrast', () => {
  const img = mkImg(24, 8, (x) => x < 12 ? [40, 40, 40] : [210, 210, 210]);
  const b = F.gaussianBlur(img, 4);
  assert.ok(lum(b, 11, 4) > 40 && lum(b, 12, 4) < 210, 'edge is softened');
  const sh = F.unsharpMask(b, 1.5, 2);
  assert.ok(lum(sh, 10, 4) < lum(b, 10, 4) && lum(sh, 13, 4) > lum(b, 13, 4), 'sharpen increases local contrast');
});
test('filters: blur radius 0 is a plain copy', () => {
  const img = mkImg(6, 6, (x, y) => [x * 30, y * 30, 7]);
  const o = F.gaussianBlur(img, 0); assert.deepEqual([...o.data], [...img.data]); assert.notEqual(o.data, img.data);
});
test('filters: blur does not bleed colour out of transparent pixels (no dark halo)', () => {
  const img = mkImg(16, 8, (x) => x < 8 ? [255, 200, 50, 255] : [0, 0, 0, 0]);
  const o = F.gaussianBlur(img, 4);
  assert.ok(o.data[(4 * 16 + 7) * 4] > 240, 'opaque edge pixel keeps its colour');
});
test('filters: median noise reduction removes a hot pixel but keeps a hard edge', () => {
  const img = mkImg(16, 16, (x) => x < 8 ? [20, 20, 20] : [220, 220, 220]);
  img.data[(8 * 16 + 3) * 4] = 255; img.data[(8 * 16 + 3) * 4 + 1] = 255; img.data[(8 * 16 + 3) * 4 + 2] = 255;
  const o = F.denoise(img, 1);
  assert.ok(lum(o, 3, 8) <= 30, 'hot pixel removed: ' + lum(o, 3, 8));
  assert.ok(lum(o, 6, 4) <= 25 && lum(o, 9, 4) >= 215, 'edge preserved');
  assert.deepEqual([...F.denoise(img, 0).data], [...img.data], 'strength 0 = no change');
});
test('filters: auto enhance widens a flat, low-contrast image and keeps alpha', () => {
  const img = mkImg(32, 32, (x) => { const v = 100 + Math.round((x / 31) * 40); return [v, v, v, 255]; });
  const o = F.autoEnhance(img, 1);
  const range = (im) => { let lo = 255, hi = 0; for (let i = 0; i < im.data.length; i += 4) { lo = Math.min(lo, im.data[i]); hi = Math.max(hi, im.data[i]); } return hi - lo; };
  assert.ok(range(o) > range(img) * 2, `range ${range(img)} -> ${range(o)}`);
  assert.ok(o.data.every((v, i) => i % 4 !== 3 || v === 255));
  assert.deepEqual([...F.autoEnhance(img, 0).data], [...img.data], 'strength 0 = no change');
});
test('filters: selection-limited blend only changes masked pixels', () => {
  const orig = mkImg(4, 1, () => [0, 0, 0]); const filt = mkImg(4, 1, () => [200, 200, 200]);
  const mask = new Uint8ClampedArray([0, 255, 128, 0]);
  const o = F.blendByMask(orig, filt, mask);
  assert.deepEqual([o.data[0], o.data[4], Math.round(o.data[8]), o.data[12]], [0, 200, 100, 0]);
});
test('filters: runFilter dispatches every kind', () => {
  const img = mkImg(8, 8, (x, y) => [x * 30, y * 30, 90]);
  for (const k of ['blur', 'sharpen', 'denoise', 'enhance']) assert.equal(F.runFilter(k, img, k === 'blur' ? 2 : 0.5).data.length, img.data.length);
});

/* ------------------------------------------------------------ history panel */
test('history: list() is oldest-first with the current state marked', () => {
  const h = new History('a'); h.push('b'); h.push('c');
  assert.deepEqual(h.list(), ['a', 'b', 'c']); assert.equal(h.index, 2);
  h.undo(); assert.deepEqual(h.list(), ['a', 'b', 'c']); assert.equal(h.index, 1);
});
test('history: goto() jumps back and forward and keeps redo available', () => {
  const h = new History('a'); h.push('b'); h.push('c'); h.push('d');
  assert.equal(h.goto(1), 'b'); assert.equal(h.now, 'b'); assert.ok(h.canUndo && h.canRedo);
  assert.equal(h.redo(), 'c'); assert.equal(h.goto(3), 'd'); assert.equal(h.canRedo, false);
  assert.equal(h.goto(0), 'a'); assert.equal(h.canUndo, false);
  assert.equal(h.goto(9), null); assert.equal(h.goto(-1), null); assert.equal(h.now, 'a');
});
test('history: pushing after goto drops the abandoned future', () => {
  const h = new History('a'); h.push('b'); h.push('c'); h.goto(0); h.push('x');
  assert.deepEqual(h.list(), ['a', 'x']);
});

/* ------------------------------------------------------------ workspace UI */
const memStore = () => { const m = new Map(); return { getItem: k => m.get(k) ?? null, setItem: (k, v) => m.set(k, v), m }; };
test('workspace: toggles flip, notify and persist', () => {
  const st = memStore(), w = new WorkspaceUi(st); let n = 0; w.subscribe(() => n++);
  assert.equal(w.get().rulers, false); w.toggle('rulers'); assert.equal(w.get().rulers, true); assert.equal(n, 1);
  w.toggle('aiDock'); assert.equal(w.get().aiDock, false);
  const w2 = new WorkspaceUi(st); assert.equal(w2.get().rulers, true); assert.equal(w2.get().aiDock, false, 'restored on next launch');
});
test('workspace: widths are clamped and corrupt saved data is ignored', () => {
  const w = new WorkspaceUi(memStore()); w.set({ aiW: 9999, layersW: 1 });
  assert.equal(w.get().aiW, WIDTH_LIMITS.aiW[1]); assert.equal(w.get().layersW, WIDTH_LIMITS.layersW[0]);
  const bad = memStore(); bad.setItem('ai-image-studio.workspace.v1', '{not json'); assert.equal(new WorkspaceUi(bad).get().aiDock, true);
  assert.deepEqual(sanitize({ rulers: 'yes', aiW: 'wide', aiTab: 'evil', dialog: 'x', grid: true }), { floating: [], grid: true });
});
test('workspace: dialogs and AI sections open the right dock', () => {
  const w = new WorkspaceUi(null); w.set({ aiDock: false });
  w.openAi('outpaint'); assert.equal(w.get().aiDock, true); assert.equal(w.get().aiSection, 'outpaint'); assert.equal(w.get().aiTab, 'tools');
  w.openProperties(); assert.equal(w.get().aiTab, 'properties');
  const t = w.get().promptTick; w.focusPrompt(); assert.equal(w.get().promptTick, t + 1); assert.equal(w.get().aiSection, 'fill');
  w.openDialog('image-size'); assert.equal(w.get().dialog, 'image-size'); w.openDialog(null); assert.equal(w.get().dialog, null);
});
test('workspace: handlers run only while registered', () => {
  const w = new WorkspaceUi(null); let hit = 0;
  assert.equal(w.run('close-tab'), false); assert.equal(w.has('close-tab'), false);
  const off = w.register('close-tab', () => { hit++; });
  assert.equal(w.run('close-tab'), true); assert.equal(hit, 1); off(); assert.equal(w.run('close-tab'), false);
});

/* ---------------------------------------------------------------- outpainting */
test('outpaint: plans growth on one side or all sides', () => {
  const r = planExpand(1000, 800, 'right', 256); assert.deepEqual([r.w, r.h, r.offX, r.offY], [1256, 800, 0, 0]);
  const l = planExpand(1000, 800, 'left', 256); assert.deepEqual([l.w, l.offX], [1256, 256]);
  const a = planExpand(1000, 800, 'all', 100); assert.deepEqual([a.w, a.h, a.offX, a.offY], [1200, 1000, 100, 100]);
  assert.equal(planExpand(8000, 100, 'right', 2000).w, 8192, 'capped at 8192');
});
test('outpaint: mask covers the new border and a seam overlap, never the middle of the old picture', () => {
  const p = planExpand(100, 100, 'right', 50), m = expandMask(p, 10);
  const at = (x, y) => m.data[y * m.w + x];
  assert.equal(at(120, 50), 255, 'new area generated');
  assert.equal(at(95, 50), 255, 'overlap near the seam is regenerated so it blends');
  assert.equal(at(40, 50), 0, 'old picture kept');
  assert.equal(m.w, 150);
});

/* ------------------------------------------------------------- contextual bar */
test('task bar: kind follows selection first, then the active layer', () => {
  const mk = (layers, active, sel = null, inpaintMask = null) => ({ doc: { layers, active, sel }, inpaintMask });
  assert.equal(barKind(mk([], null)), 'none');
  assert.equal(barKind(mk([1], { kind: 'image' }, {})), 'selection');
  assert.equal(barKind(mk([1], { kind: 'text' }, {})), 'selection', 'a selection wins over a text layer');
  assert.equal(barKind(mk([1], { kind: 'image' }, null, {})), 'selection', 'AI-brush area counts as a selection');
  assert.equal(barKind(mk([1], { kind: 'text' })), 'text');
  assert.equal(barKind(mk([1], { kind: 'cutout', mask: {}, maskOn: true })), 'cutout');
  assert.equal(barKind(mk([1], { kind: 'image' })), 'layer');
});
test('task bar: every context offers only real, labelled actions', () => {
  for (const k of ['selection', 'cutout', 'text', 'layer']) { const a = barActions(k); assert.ok(a.length >= 4, k); assert.ok(a.every(x => x.label && typeof x.run === 'function')); assert.equal(new Set(a.map(x => x.id)).size, a.length); }
  assert.deepEqual(barActions('none'), []);
  assert.ok(barActions('layer').some(a => a.label === 'Enhance Image') && barActions('text').some(a => a.label === 'Edit Text'));
});
test('menu: every menu item has a command behind it (no dead buttons)', async () => {
  const { MENU_BAR, menuIds } = await import('../src/editor/menuBar.ts');
  const fs = await import('node:fs');
  const src = fs.readFileSync(new URL('../src/editor/commands.ts', import.meta.url), 'utf8');
  const { TOOL_DEFS } = await import('../src/editor/toolRegistry.ts');
  const ids = new Set([...src.matchAll(/\{ id: '([a-z0-9-]+)', title:/g)].map(m => m[1]));
  for (const k of (await import('../src/editor/adjustKinds.ts')).ADJUST_KINDS) ids.add(`image-adjust-${k.id}`);
  for (const d of (await import('../src/editor/filterRegistry.ts')).FILTER_DEFS) ids.add(`filter-x-${d.id}`);   // generated from the filter registry
  for (const t of TOOL_DEFS) if (t.status !== 'unavailable' && !String(t.id).startsWith('x-')) ids.add(`tool-${t.id}`);   // generated by toolCommands()
  const missing = menuIds().filter(i => !ids.has(i));
  assert.deepEqual(missing, [], 'menu ids without a command: ' + missing.join(', '));
  assert.ok(MENU_BAR.length >= 9);
});

/* ------------------------------------------------------------ document tabs */
const fakeCtl = (name = 'one') => { const c = { doc: { name }, filePath: null, dirty: false, view: { zoom: 1, ox: 0, oy: 0 }, fits: 0, setDoc(d, p = null) { this.doc = d; this.filePath = p; this.dirty = false; }, fit() { this.fits++; }, emit() {} }; return c; };
test('tabs: open adds a tab, switching keeps each document, dirty flag and zoom', () => {
  const c = fakeCtl('one'), t = new DocTabs(c, () => ({ name: 'blank' }));
  c.dirty = true; c.view = { zoom: 2, ox: 5, oy: 6 };
  const two = t.open({ name: 'two' }, '/x/two.lasproj');
  assert.equal(t.tabs.length, 2); assert.equal(c.doc.name, 'two'); assert.equal(c.filePath, '/x/two.lasproj'); assert.equal(c.dirty, false);
  const first = t.tabs[0]; t.switchTo(first.id);
  assert.equal(c.doc.name, 'one'); assert.equal(c.dirty, true, 'unsaved flag restored'); assert.deepEqual(c.view, { zoom: 2, ox: 5, oy: 6 }, 'zoom restored');
  t.switchTo(two.id); assert.equal(c.doc.name, 'two');
});
test('tabs: a document replaced by other code stays in the same tab', () => {
  const c = fakeCtl('one'), t = new DocTabs(c, () => ({ name: 'blank' }));
  c.setDoc({ name: 'replaced' }); t.sync();
  assert.equal(t.tabs.length, 1); assert.equal(t.active.doc.name, 'replaced');
});
test('tabs: closing selects a neighbour; closing the last tab leaves a blank document', () => {
  const c = fakeCtl('a'), t = new DocTabs(c, () => ({ name: 'blank' }));
  const b = t.open({ name: 'b' }), cc = t.open({ name: 'c' });
  t.close(cc.id); assert.equal(t.tabs.length, 2); assert.equal(c.doc.name, 'b');
  t.close(t.tabs[0].id); assert.equal(t.tabs.length, 1); assert.equal(c.doc.name, 'b', 'closing an inactive tab keeps the active one');
  t.close(b.id); assert.equal(t.tabs.length, 1); assert.equal(c.doc.name, 'blank');
});
test('tabs: isDirty reflects the live controller for the active tab', () => {
  const c = fakeCtl('a'), t = new DocTabs(c, () => ({ name: 'blank' }));
  assert.equal(t.isDirty(t.activeId), false); c.dirty = true; assert.equal(t.isDirty(t.activeId), true);
});

test('mask density: 1 keeps the mask, 0 shows everything, 0.5 halves the hiding', () => {
  const m = { w: 3, h: 1, data: new Uint8ClampedArray([0, 128, 255]) };
  assert.deepEqual([...P.maskDensity(m, 1).data], [0, 128, 255]);
  assert.deepEqual([...P.maskDensity(m, 0).data], [255, 255, 255]);
  assert.deepEqual([...P.maskDensity(m, 0.5).data], [128, 192, 255]);
});

if (failed) { console.log(`\n${failed} test(s) failed`); process.exit(1); } else console.log('\nAll editor tests passed');
