import assert from 'node:assert/strict';
import { buildSvg, shapeMarkup, docToSvg } from '../src/editor/svgExport.ts';
let n = 0; const t = (name, f) => { f(); n++; console.log('ok', name); };
const sh = (o = {}) => ({ type: 'rect', fill: '#ff0000', stroke: '#000000', strokeWidth: 4, radius: 10, ...o });
const base = { name: 'L', opacity: 1, blend: 'normal', cx: 100, cy: 50, sx: 1, sy: 1, rot: 0, cw: 200, ch: 100 };
t('rect: stroke inset by half the width, fill and stroke written', () => {
  const m = shapeMarkup(sh(), 200, 100); assert.match(m, /translate\(2 2\)/); assert.match(m, /<rect x="0" y="0" width="196" height="96" fill="#ff0000" stroke="#000000" stroke-width="4"/);
});
t('rounded radius is clamped to half the smaller side', () => assert.match(shapeMarkup(sh({ type: 'rounded', radius: 999, strokeWidth: 0 }), 200, 100), /rx="50" ry="50"/));
t('ellipse, line (both directions) and star use the right elements', () => {
  assert.match(shapeMarkup(sh({ type: 'ellipse' }), 200, 100), /<ellipse cx="98" cy="48" rx="98" ry="48"/);
  assert.match(shapeMarkup(sh({ type: 'line' }), 200, 100), /<line x1="0" y1="0" x2="196" y2="96" fill="none"/);
  assert.match(shapeMarkup(sh({ type: 'line', flip: true }), 200, 100), /x1="0" y1="96" x2="196" y2="0"/);
  const star = shapeMarkup(sh({ type: 'star', sides: 5 }), 200, 100); assert.equal(star.match(/points="([^"]+)"/)[1].split(' ').length, 10);
});
t('transparent fill and zero stroke produce fill="none" and no stroke attributes; dashed adds a dash array', () => {
  const m = shapeMarkup(sh({ fill: 'transparent', strokeWidth: 0 }), 50, 50); assert.match(m, /fill="none"/); assert.ok(!m.includes('stroke'));
  assert.match(shapeMarkup(sh({ dash: 'dashed', strokeWidth: 2 }), 50, 50), /stroke-dasharray="6 4"/);
});
t('buildSvg: counts, transform, opacity, blend, background, escaped names', () => {
  const r = buildSvg(400, 300, '#ffffff', [{ ...base, name: 'A & <B>', shape: sh(), opacity: 0.5, blend: 'multiply', rot: Math.PI / 2 }, { ...base, href: 'data:image/png;base64,AAAA' }]);
  assert.equal(r.vector, 1); assert.equal(r.embedded, 1);
  assert.match(r.svg, /viewBox="0 0 400 300"/); assert.match(r.svg, /<rect width="400" height="300" fill="#ffffff"\/>/);
  assert.match(r.svg, /id="A &amp; &lt;B&gt;"/); assert.match(r.svg, /rotate\(90\)/); assert.match(r.svg, /opacity:0\.5;mix-blend-mode:multiply/);
  assert.match(r.svg, /<image width="200" height="100" href="data:image\/png;base64,AAAA"\/>/);
});
t('transparent document has no background rect; empty items still valid svg', () => {
  const r = buildSvg(10, 10, null, []); assert.ok(!r.svg.includes('<rect')); assert.ok(r.svg.trim().endsWith('</svg>'));
});
const L = (o) => ({ id: o.id, kind: 'image', name: o.id, visible: true, parent: null, opacity: 1, blend: 'normal', cx: 5, cy: 5, sx: 1, sy: 1, rot: 0, canvas: { width: 10, height: 10, toDataURL: () => 'data:image/png;base64,ZZ' }, ...o });
t('docToSvg: hidden layers and hidden-group children are left out; shapes vector; fills/adjustments/masks reported', () => {
  const r = docToSvg({ w: 100, h: 100, bg: null, layers: [
    L({ id: 'g', kind: 'group', visible: false }), L({ id: 'kid', parent: 'g' }),
    L({ id: 'pic' }), L({ id: 'shape', kind: 'shape', shape: sh() }), L({ id: 'hid', visible: false }),
    L({ id: 'fill', kind: 'fill' }), L({ id: 'adj', kind: 'adjust' }), L({ id: 'masked', maskOn: true, mask: {}, effects: [{}] }), L({ id: 'nomask', maskOn: true, mask: null }),
  ] });
  assert.equal(r.vector, 1); assert.equal(r.embedded, 3); // pic + masked + nomask (maskOn without a mask is not a mask)
  assert.ok(!r.svg.includes('id="kid"') && !r.svg.includes('id="hid"'));
  assert.equal(r.skipped.length, 3); assert.ok(r.skipped.some(s => /masked: mask, layer styles not applied/.test(s)));
});
t('a smart-object shape is embedded as a picture, not re-created as vector', () => {
  const r = docToSvg({ w: 10, h: 10, bg: null, layers: [L({ id: 's', kind: 'shape', shape: sh(), so: {} })] }); assert.equal(r.vector, 0); assert.equal(r.embedded, 1);
});
console.log(n + ' passed');
// --- live text (v25) ---
import { liveTextBlocker } from '../src/design/svgBlock.ts';
const fx = { fill: 'solid', stroke: 0, shadow: 0, glow: 0, plate: 0 };
const tl = (o = {}) => ({ text: 'Hi', fx: { ...fx, ...(o.fx || {}) }, ...o, fx: { ...fx, ...(o.fx || {}) } });
t('live text: plain layers qualify; effects, paths, area, vertical, underline and run styling stay pictures', () => {
  assert.equal(liveTextBlocker(tl()), null);
  for (const [o, why] of [[{ fx: { fill: 'gradient' } }, /gradient/], [{ fx: { stroke: 3 } }, /outline/], [{ fx: { shadow: 0.5 } }, /shadow/], [{ fx: { plate: 1 } }, /plate/], [{ areaPts: [0, 0, 1, 0, 1, 1] }, /area/], [{ pathKind: 'arc' }, /path/], [{ vertical: true }, /vertical/], [{ underline: true }, /underline/], [{ text: 'a [u]b[/u]' }, /run styling/]])
    assert.match(liveTextBlocker(tl(o)), why);
});
t('buildSvg writes live markup, counts it, embeds font css and lists fonts', () => {
  const r = buildSvg(100, 50, null, [{ ...base, markup: '<g><text x="1" y="2">Hi</text></g>' }], [], { fonts: ['Anton'], primary: ['Anton'], fontCss: '@font-face{font-family:Anton}' });
  assert.equal(r.live, 1); assert.equal(r.embedded, 0); assert.match(r.svg, /<defs><style>@font-face\{font-family:Anton\}<\/style><\/defs>/); assert.match(r.svg, /<text x="1" y="2">Hi<\/text>/); assert.deepEqual(r.primary, ['Anton']);
});
t('docToSvg uses the liveText callback for text layers and falls back to a picture when it returns null', () => {
  const mkL = id => ({ id, kind: 'text', name: id, visible: true, parent: null, opacity: 1, blend: 'normal', cx: 5, cy: 5, sx: 1, sy: 1, rot: 0, canvas: { width: 10, height: 10, toDataURL: () => 'data:image/png;base64,QQ==' }, text: { text: id } });
  const r = docToSvg({ w: 10, h: 10, bg: null, layers: [mkL('a'), mkL('b')] }, { liveText: l => (l.id === 'a' ? { markup: '<g><text>a</text></g>', fonts: ['X', 'Y'], primary: ['X'] } : null) });
  assert.equal(r.live, 1); assert.equal(r.embedded, 1); assert.deepEqual(r.fonts, ['X', 'Y']); assert.deepEqual(r.primary, ['X']);
  assert.equal(docToSvg({ w: 10, h: 10, bg: null, layers: [mkL('a')] }).live, 0);   // no callback: unchanged behaviour
});
