import assert from 'node:assert/strict';
import { parseMarkup, stripTags, stripMarkup } from '../src/design/textLayout.ts';
import { toChars, fromChars, applyStyle, editChars } from '../src/design/richText.ts';
let n = 0; const t = (name, f) => { f(); n++; console.log('ok', name); };
t('[sup] [sub] [shift=n] parse into styles', () => {
  const s = parseMarkup('H[sub]2[/sub]O and x[sup]2[/sup] and [shift=0.2]up[/shift]');
  assert.deepEqual(s.map(x => x.text), ['H', '2', 'O and x', '2', ' and ', 'up']);
  assert.equal(s[1].style.sub, true); assert.equal(s[3].style.sup, true); assert.equal(s[5].style.shift, 0.2); assert.equal(s[0].style, undefined);
});
t('sup and sub exclude each other; bad shift values are kept as plain text', () => {
  const s = parseMarkup('[sup]a[sub]b[/sub]c[/sup]'); assert.equal(s[1].style.sub, true); assert.equal(s[1].style.sup, undefined);
  assert.equal(stripMarkup('[shift=9]x[/shift]'), '[shift=9]x');   // an out-of-range open tag stays as text; the close tag is consumed
});
t('existing tags still work ([s] strike is not mistaken for [sub]/[size])', () => {
  const s = parseMarkup('[s]a[/s][size=2]b[/size][sub]c[/sub]'); assert.equal(s[0].style.strike, true); assert.equal(s[1].style.size, 2); assert.equal(s[2].style.sub, true);
  assert.equal(stripTags('[sup]a[/sup][shift=0.1]b[/shift]'), 'ab');
});
t('round trip text -> chars -> text is stable with sup, sub and shift', () => {
  for (const src of ['H[sub]2[/sub]O', 'x[sup]2[/sup]+y[sup]2[/sup]', 'a[shift=-0.2]b[/shift]c']) assert.equal(fromChars(toChars(src)), src, src);
  const mixed = toChars('[b]E=mc[sup]2[/sup][/b]'); assert.deepEqual(toChars(fromChars(mixed)), mixed);   // tags may close in another order; the meaning is the same
});
t('applyStyle toggles sup, switches sup to sub, and shift toggles', () => {
  let c = toChars('abcd'); c = applyStyle(c, 1, 3, { sup: true }); assert.equal(fromChars(c), 'a[sup]bc[/sup]d');
  c = applyStyle(c, 1, 3, { sub: true }); assert.equal(fromChars(c), 'a[sub]bc[/sub]d');
  c = applyStyle(c, 1, 3, { sub: true }); assert.equal(fromChars(c), 'abcd');
  c = applyStyle(c, 0, 2, { shift: 0.2 }); assert.equal(fromChars(c), '[shift=0.2]ab[/shift]cd'); c = applyStyle(c, 0, 2, { shift: 0.2 }); assert.equal(fromChars(c), 'abcd');
});
t('typing inside a superscript keeps the style', () => { const c = editChars(toChars('x[sup]2[/sup]'), 'x23'); assert.equal(fromChars(c), 'x[sup]23[/sup]'); });
t('[track] [hs] [vs] [font] parse; bad values stay text', () => {
  const s = parseMarkup('a[track=50]b[/track][hs=150][vs=80]c[/vs][/hs][font=anton]d[/font]');
  assert.deepEqual(s.map(x => x.text), ['a', 'b', 'c', 'd']);
  assert.equal(s[1].style.track, 50); assert.equal(s[2].style.hs, 150); assert.equal(s[2].style.vs, 80); assert.equal(s[3].style.font, 'anton');
  assert.equal(stripMarkup('[hs=5]x[/hs]'), '[hs=5]x'); assert.equal(stripMarkup('[font=a b]x[/font]'), '[font=a b]x');
  assert.equal(stripTags('[track=10]a[/track][font=anton]b[/font]'), 'ab');
});
t('round trip and toggles for track, hs, vs, font', () => {
  for (const src of ['a[track=50]bc[/track]d', 'a[hs=150]b[/hs]', 'a[vs=75]b[/vs]c', '[font=anton]ab[/font]c']) assert.equal(fromChars(toChars(src)), src, src);
  let c = toChars('abcd'); c = applyStyle(c, 1, 3, { track: 100 }); assert.equal(fromChars(c), 'a[track=100]bc[/track]d');
  c = applyStyle(c, 1, 3, { track: 100 }); assert.equal(fromChars(c), 'abcd');
  c = applyStyle(c, 0, 2, { hs: 200, font: 'bebas' }); assert.deepEqual(toChars(fromChars(c)), c);
  assert.equal(parseMarkup(fromChars(c))[0].style.hs, 200);
});
console.log(n + ' passed');
