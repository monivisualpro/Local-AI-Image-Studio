import assert from 'node:assert/strict';
import * as S from '../src/editor/typeStyles.ts';
let n = 0; const t = (name, f) => { f(); n++; console.log('ok -', name); };
const text = () => ({ fontId: 'anton', customFont: '', bold: true, italic: false, size: 12, letterSpacing: 2, uppercase: true, smallCaps: false, underline: false, strike: false, opacity: 1, align: 'center', dir: 'auto', lineHeight: 1.1, firstIndent: 0, leftIndent: 0, rightIndent: 0, spaceBefore: 0, spaceAfter: 0.5, text: 'hello', x: 0.1, fx: { color: '#ffffff', accent: '#ffcc00' } });
t('character style captures only character properties (and colours), not the text or box', () => {
  const s = S.captureStyle(text(), 'char', 'Hero'); assert.equal(s.values.fontId, 'anton'); assert.equal(s.values.size, 12); assert.equal(s.values['fx.color'], '#ffffff'); assert.ok(!('text' in s.values) && !('x' in s.values) && !('align' in s.values));
});
t('paragraph style captures only paragraph properties', () => { const s = S.captureStyle(text(), 'para', 'P'); assert.equal(s.values.align, 'center'); assert.equal(s.values.spaceAfter, 0.5); assert.ok(!('fontId' in s.values) && !('fx.color' in s.values)); });
t('apply writes values onto another text layer and counts the changes', () => {
  const src = S.captureStyle(text(), 'char', 'Hero'), other = { ...text(), fontId: 'auto', size: 20, bold: false, fx: { color: '#000000', accent: '#000000' }, align: 'left' };
  const c = S.applyStyleTo(other, src, 'char'); assert.equal(c, 5); assert.equal(other.fontId, 'anton'); assert.equal(other.size, 12); assert.equal(other.fx.color, '#ffffff'); assert.equal(other.align, 'left');
  assert.equal(S.applyStyleTo(other, src, 'char'), 0);
});
t('a character style cannot change paragraph properties and bad colours are ignored', () => {
  const o = text(), st = { name: 'x', values: { align: 'right', 'fx.color': 'red', size: 30 } }; assert.equal(S.applyStyleTo(o, st, 'char'), 1); assert.equal(o.align, 'center'); assert.equal(o.fx.color, '#ffffff'); assert.equal(o.size, 30);
});
t('library sanitising drops bad entries and unknown keys', () => {
  const l = S.sanitizeLib({ char: [{ name: ' A! ', values: { size: 3, text: 'x', evil: 1 } }, { name: 'a', values: {} }, null], para: 'no', defChar: { name: 'Default', values: { bold: true } } });
  assert.deepEqual(l.char, [{ name: 'A', values: { size: 3 } }]); assert.deepEqual(l.para, []); assert.deepEqual(l.defChar, { name: 'Default', values: { bold: true } }); assert.deepEqual(S.sanitizeLib(5), { char: [], para: [], defChar: undefined, defPara: undefined });
});
t('names and library without storage', () => { assert.equal(S.uniqueStyleName([{ name: 'Hero', values: {} }], 'hero'), 'hero 2'); assert.deepEqual(S.loadLib(), { char: [], para: [] }); });
t('missing fonts: only unknown uploaded or catalogue ids count', () => {
  const known = new Set(['anton', 'user:Mine']); assert.ok(S.missingFont('user:Gone', known)); assert.ok(S.missingFont('old-id', known)); for (const f of ['anton', 'user:Mine', 'auto', 'custom']) assert.ok(!S.missingFont(f, known));
});
t('glyph sets: printable, unique, and the Arabic set has Urdu letters', () => {
  for (const s of S.GLYPH_SETS) { const g = S.glyphsOf(s); assert.ok(g.length > 5, s.id); assert.equal(new Set(g).size, g.length); }
  assert.ok(S.glyphsOf(S.GLYPH_SETS.find(s => s.id === 'arabic')).includes('ٹ')); assert.ok(S.glyphsOf(S.GLYPH_SETS.find(s => s.id === 'devanagari')).includes('अ'));
});
console.log(n + ' tests passed');
