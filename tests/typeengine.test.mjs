import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
// fonts.ts imports a .css file for the bundler; let node treat it (and font files) as empty modules
register('data:text/javascript,' + encodeURIComponent("export async function load(u,c,n){ if(/\\.(css|woff2?|ttf|otf)(\\?|$)/.test(u)) return {format:'module',source:'export default \"\"',shortCircuit:true}; return n(u,c); }"));
const { wrap, tokenize, resolveDirections } = await import('../src/design/textLayout.ts');
const { layoutLayer } = await import('../src/design/render.ts');
const { makeLayer } = await import('../src/design/styles.ts');
const defaultLayer = (r) => makeLayer(r);

const measure = t => t.length * 10;
const toks = txt => resolveDirections(tokenize(txt), 'ltr');
const ctx = () => ({ save() {}, restore() {}, font: '', textAlign: '', textBaseline: '', letterSpacing: '', fontVariantCaps: '', measureText: t => ({ width: t.length * 10, fontBoundingBoxAscent: 8, fontBoundingBoxDescent: 2 }) });
const mk = (o) => ({ ...defaultLayer('custom'), text: 'aaaa bbbb cccc dddd eeee ffff', x: 0, y: 0, w: 1, align: 'left', size: 10, lineHeight: 1, fontId: 'auto', ...o });

test('wrap reports paragraph starts and honours first-line width', () => {
  const starts = [];
  const lines = wrap(toks('aaaa bbbb cccc\ndddd eeee'), 100, measure, { firstWidth: 60, starts });
  assert.equal(lines.length, 4);
  assert.deepEqual(starts, [true, false, true, false]);
  assert.equal(lines[0].map(t => t.text).join(''), 'aaaa');
});
test('justify stretches non-final lines to the full width, last line stays', () => {
  const L = layoutLayer(ctx(), mk({ align: 'justify' }), 100, 100);
  assert.ok(L.lines.length >= 3);
  assert.ok(L.lines[0].justified && Math.abs(L.lines[0].width - 100) < 0.01);
  assert.ok(!L.lines[L.lines.length - 1].justified);
});
test('left, right and first-line indents move the lines', () => {
  const L = layoutLayer(ctx(), mk({ leftIndent: 1, firstIndent: 2, w: 0.1 }), 1000, 100);
  const fontPx = L.fontPx;
  assert.ok(Math.abs(L.lines[0].offset - fontPx * 3) < 0.01);
  assert.ok(Math.abs(L.lines[1].offset - fontPx) < 0.01);
});
test('space before/after paragraph grows the layout height', () => {
  const a = layoutLayer(ctx(), mk({ text: 'one\ntwo\nthree' }), 1000, 100);
  const b = layoutLayer(ctx(), mk({ text: 'one\ntwo\nthree', spaceAfter: 1 }), 1000, 100);
  assert.ok(b.box.h > a.box.h + a.fontPx * 2.9);
  assert.ok(b.lines[1].baseline > a.lines[1].baseline);
});
test('right indent narrows the wrap width', () => {
  const a = layoutLayer(ctx(), mk({ w: 1 }), 400, 100);
  const b = layoutLayer(ctx(), mk({ w: 1, rightIndent: 15 }), 400, 100);
  assert.ok(b.lines.length > a.lines.length);
});

const { parseMarkup, stripMarkup } = await import('../src/design/textLayout.ts');
test('style tags split text into styled runs and are stripped from the visible text', () => {
  const p = parseMarkup('Hello [b]bold [color=#ff0000]red[/color][/b] and [size=1.5]big[/size] [u]under[/u]');
  assert.equal(p.map(x => x.text).join(''), 'Hello bold red and big under');
  assert.deepEqual(p.find(x => x.text === 'red').style, { bold: true, color: '#ff0000' });
  assert.equal(p.find(x => x.text === 'big').style.size, 1.5);
  assert.equal(p.find(x => x.text === ' and ').style, undefined);
  assert.equal(p.find(x => x.text === 'under').style.underline, true);
});
test('unknown or malformed tags stay as literal text; stars still work with tags', () => {
  assert.equal(stripMarkup('a [x]b[/x] [color=red]c [size=99]d'), 'a [x]b[/x] [color=red]c [size=99]d');
  const p = parseMarkup('*hot* [i]x[/i]');
  assert.equal(p[0].accent, true); assert.equal(p[0].text, 'hot');
  assert.equal(stripMarkup('[b]*hi*[/b]'), 'hi');
});
test('a bigger run is measured with its own font and widens the line', () => {
  const c = ctx(); let fonts = [];
  c.measureText = function (t) { fonts.push(this.font); const m = /(\d+(?:\.\d+)?)px/.exec(this.font); return { width: t.length * (m ? Number(m[1]) : 10) / 1, fontBoundingBoxAscent: 8, fontBoundingBoxDescent: 2 }; };
  const plain = layoutLayer(c, mk({ text: 'ab cd', w: 1 }), 1000, 100);
  const big = layoutLayer(c, mk({ text: 'ab [size=2]cd[/size]', w: 1 }), 1000, 100);
  assert.ok(big.lines[0].width > plain.lines[0].width + 15);
  assert.ok(fonts.some(f => /20px/.test(f)));
});

const R = await import('../src/design/richText.ts');
test('rich text round trip keeps text and styles', () => {
  for (const t of ['Hello [b]brave[/b] world', '[color=#ff0000]red [b]and bold[/b][/color] plain', '*hot* [size=2]big[/size]', 'plain']) assert.equal(R.fromChars(R.toChars(t)), t);
});
test('applyStyle toggles booleans and sets colour on a range', () => {
  let c = R.toChars('Hello world');
  c = R.applyStyle(c, 0, 5, { bold: true }); assert.equal(R.fromChars(c), '[b]Hello[/b] world');
  c = R.applyStyle(c, 0, 5, { bold: true }); assert.equal(R.fromChars(c), 'Hello world');
  c = R.applyStyle(c, 6, 11, { color: '#00ff00' }); assert.equal(R.fromChars(c), 'Hello [color=#00ff00]world[/color]');
});
test('editChars keeps styles of untouched text and styles inserted text like its neighbour', () => {
  let c = R.applyStyle(R.toChars('abcd'), 1, 3, { italic: true });
  const e = R.editChars(c, 'abXcd'); assert.equal(R.fromChars(e), 'a[i]bXc[/i]d');
  assert.equal(R.fromChars(R.editChars(c, 'ad')), 'ad');
});

const TP = await import('../src/design/textPath.ts');
test('text on a circle puts one glyph per character on the curve, turning with it', () => {
  const layer = mk({ text: 'ROUND', align: 'left', x: 0.3, y: 0.2, w: 0.4, size: 5 });
  layer.pathPts = TP.circlePoints({ x: layer.x, y: layer.y, w: layer.w, size: 0.05 }, 1000, 100);
  layer.align = 'center';
  const L = layoutLayer(ctx(), layer, 1000, 100);
  assert.equal(L.glyphs.length, 5);
  const cx = 500, r = 200; const cy = L.glyphs[0].y - 0; // first glyph starts at 9 o'clock
  for (const g of L.glyphs) assert.ok(g.a >= -Math.PI && g.a <= Math.PI);
  const mid = L.glyphs[2]; assert.ok(Math.abs(mid.x - cx) < 40 && mid.y < 32 && Math.abs(mid.a) < 0.2, 'centred text sits on top of the circle, upright');
  assert.ok(L.glyphs[4].x > L.glyphs[0].x, 'runs left to right across the top');
  void r;
  void cy;
});
test('text longer than the path is clipped, flip reverses direction, offset shifts the start', () => {
  const pts = [0.1, 0.5, 0.2, 0.5];   // 100 px long on a 1000 px wide doc
  const base = layoutLayer(ctx(), { ...mk({ text: 'abcdefghijklmnopqrstuvwxyz', align: 'left', size: 10 }), pathPts: pts }, 1000, 100);
  assert.ok(base.glyphs.length > 0 && base.glyphs.length < 26);
  const flip = layoutLayer(ctx(), { ...mk({ text: 'abc', align: 'left', size: 10 }), pathPts: pts, pathFlip: true }, 1000, 100);
  assert.ok(Math.abs(Math.abs(flip.glyphs[0].a) - Math.PI) < 1e-6);
  const off = layoutLayer(ctx(), { ...mk({ text: 'abc', align: 'left', size: 10 }), pathPts: pts, pathOffset: 50 }, 1000, 100);
  assert.ok(off.glyphs[0].x > 100 + 40);
});
