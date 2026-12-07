import assert from 'node:assert/strict';
import { normHex, addColor, removeColor, applyColor, applyFonts, parseKit, emptyKit, MAX_COLORS, parseLogo, applyKitToDoc, MAX_LOGO_CHARS } from '../src/services/brandKit.ts';
let n = 0; const t = (name, f) => { f(); n++; console.log('ok', name); };
const layer = (id, role, fontId = 'auto', fill = 'gradient') => ({ id, role, fontId, fx: { fill, color: '#fff', color2: '#000' } });
t('normHex accepts 3/6 digits with or without #, rejects junk', () => {
  assert.equal(normHex('247BFF'), '#247bff'); assert.equal(normHex('#abc'), '#aabbcc');
  for (const bad of ['', '#12', 'red', '#12345g', '#1234567']) assert.equal(normHex(bad), null);
});
t('addColor dedupes and rejects bad values', () => {
  let k = addColor(emptyKit(), '#247BFF'); k = addColor(k, '247bff'); assert.deepEqual(k.colors, ['#247bff']);
  assert.throws(() => addColor(k, 'blue'), /Colour must look like/);
});
t('addColor caps at the maximum', () => {
  let k = emptyKit(); for (let i = 0; i < MAX_COLORS; i++) k = addColor(k, '#' + String(i).repeat(6));
  assert.throws(() => addColor(k, '#abcdef'), /up to 8/);
});
t('removeColor', () => assert.deepEqual(removeColor({ ...emptyKit(), colors: ['#111111', '#222222'] }, '#111111').colors, ['#222222']));
t('applyColor sets a solid fill and keeps the rest', () => {
  const r = applyColor(layer('a', 'title'), '#36c8ff'); assert.equal(r.fx.fill, 'solid'); assert.equal(r.fx.color, '#36c8ff'); assert.equal(r.fx.color2, '#000');
});
t('applyFonts: heading to titles, body to the rest, counts only real changes', () => {
  const kit = { ...emptyKit(), headingFont: 'h1', bodyFont: 'b1' };
  const r = applyFonts([layer('a', 'title'), layer('b', 'subtitle'), layer('c', 'badge', 'b1')], kit, id => id === 'h1' || id === 'b1');
  assert.deepEqual(r.layers.map(l => l.fontId), ['h1', 'b1', 'b1']); assert.equal(r.changed, 2);
});
t('applyFonts leaves layers alone for "keep" and for fonts no longer installed', () => {
  const ls = [layer('a', 'title', 'x'), layer('b', 'custom', 'y')];
  assert.equal(applyFonts(ls, emptyKit(), () => true).changed, 0);
  const r = applyFonts(ls, { ...emptyKit(), headingFont: 'gone', bodyFont: 'auto' }, () => false);
  assert.deepEqual(r.layers.map(l => l.fontId), ['x', 'auto']); assert.equal(r.changed, 1);
});
t('parseKit survives garbage and cleans colours', () => {
  assert.deepEqual(parseKit('not json'), emptyKit()); assert.deepEqual(parseKit(null), emptyKit());
  const k = parseKit(JSON.stringify({ colors: ['#ABC', 'zz', '#aabbcc', 5], headingFont: 'h', bodyFont: '' }));
  assert.deepEqual(k, { colors: ['#aabbcc'], headingFont: 'h', bodyFont: 'keep' });
});
import { logoRect, defaultLogo } from '../src/design/logo.ts';
const PNG = 'data:image/png;base64,iVBORw0KGgo=';
t('parseLogo accepts only small data-URL pictures and clamps numbers', () => {
  assert.equal(parseLogo(null), null); assert.equal(parseLogo({ src: 'http://x/y.png' }), null); assert.equal(parseLogo({ src: 'data:text/html;base64,AAAA' }), null);
  assert.equal(parseLogo({ src: 'data:image/png;base64,' + 'A'.repeat(MAX_LOGO_CHARS) }), null, 'too big');
  const l = parseLogo({ src: PNG, corner: 'nope', sizePct: 999, marginPct: -5, opacity: 3 }); assert.deepEqual(l, { src: PNG, corner: 'br', sizePct: 60, marginPct: 0, opacity: 1 });
});
t('kit with a logo survives JSON; a corrupt logo is dropped but colours stay', () => {
  const k = parseKit(JSON.stringify({ colors: ['#112233'], headingFont: 'h', bodyFont: 'b', logo: defaultLogo(PNG) })); assert.equal(k.logo.src, PNG); assert.deepEqual(k.colors, ['#112233']);
  const bad = parseKit(JSON.stringify({ colors: ['#112233'], logo: { src: 'javascript:alert(1)' } })); assert.equal(bad.logo, undefined); assert.deepEqual(bad.colors, ['#112233']);
});
t('applyKitToDoc: fonts by role, colour 1 = title, colour 2 = subtitle, logo; empty kit changes nothing', () => {
  const doc = { width: 100, height: 100, scrim: {}, layers: [layer('t', 'title'), layer('s', 'subtitle'), layer('f', 'footer')] };
  const kit = { colors: ['#112233', '#445566'], headingFont: 'h1', bodyFont: 'b1', logo: defaultLogo(PNG) };
  const out = applyKitToDoc(doc, kit, id => id === 'h1' || id === 'b1');
  assert.deepEqual(out.layers.map(l => l.fontId), ['h1', 'b1', 'b1']); assert.equal(out.layers[0].fx.color, '#112233'); assert.equal(out.layers[1].fx.color, '#445566'); assert.equal(out.layers[2].fx.color, '#fff', 'footer colour untouched'); assert.equal(out.logo.src, PNG);
  assert.deepEqual(doc.layers[0].fx.color, '#fff', 'input not modified');
  const same = applyKitToDoc(doc, emptyKit(), () => true); assert.deepEqual(same.layers, doc.layers); assert.equal(same.logo, undefined);
  assert.equal(applyKitToDoc(doc, { ...emptyKit(), colors: ['#112233'] }, () => true).layers[1].fx.color, '#fff', 'one colour: subtitle untouched');
});
t('logoRect: corners, margin, size, aspect ratio and the height cap', () => {
  const r = logoRect(1000, 500, 200, 100, { corner: 'br', sizePct: 20, marginPct: 5 }); assert.deepEqual(r, { x: 750, y: 350, w: 200, h: 100 });
  assert.deepEqual(logoRect(1000, 500, 200, 100, { corner: 'tl', sizePct: 20, marginPct: 5 }), { x: 50, y: 50, w: 200, h: 100 });
  assert.deepEqual(logoRect(1000, 500, 200, 100, { corner: 'center', sizePct: 20, marginPct: 5 }), { x: 400, y: 200, w: 200, h: 100 });
  const tall = logoRect(1000, 500, 100, 1000, { corner: 'tr', sizePct: 40, marginPct: 0 }); assert.ok(tall.h <= 450.0001 && Math.abs(tall.w / tall.h - 0.1) < 1e-9, 'tall logo is capped to 90% of the height');
  assert.equal(logoRect(1000, 500, 100, 100, { corner: 'tl', sizePct: 0, marginPct: 0 }).w, 20, 'size has a floor of 2%');
});
console.log(n + ' passed');
