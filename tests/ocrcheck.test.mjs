import assert from 'node:assert/strict';
import { checkText, normalizeWord, stripMarkup, editDistance, ocrLangFor, tokens } from '../src/design/ocrCheck.ts';
let n = 0; const t = (name, f) => { f(); n++; console.log('ok', name); };
t('markup and highlight stars are removed before comparing', () => { assert.equal(stripMarkup('*SUMMER* [b]SALE[/b] [color=#fff]now[/color]'), 'SUMMER SALE now'); assert.deepEqual(tokens('Up to 50% OFF!'), ['up', 'to', '50', 'off']); });
t('normalise: case, punctuation, Arabic diacritics/tatweel, Urdu letter variants and digits', () => {
  assert.equal(normalizeWord('SALE!'), 'sale'); assert.equal(normalizeWord('مُحَمَّد'), 'محمد'); assert.equal(normalizeWord('جـمـيـل'), 'جميل');
  assert.equal(normalizeWord('پاکستان'), normalizeWord('پاكستان'), 'Urdu kaf = Arabic kaf'); assert.equal(normalizeWord('۵'), '5'); assert.equal(normalizeWord('٥'), '5');
});
t('editDistance basics', () => { assert.equal(editDistance('kitten', 'sitting'), 3); assert.equal(editDistance('', 'abc'), 3); assert.equal(editDistance('same', 'same'), 0); assert.equal(editDistance('summer', 'summre'), 1); });
t('exact text: everything ok, score 1', () => { const r = checkText(['*SUMMER* SALE', 'Up to 50% off'], 'SUMMER SALE\nUp to 50% off today'); assert.equal(r.problems, 0); assert.equal(r.score, 1); assert.equal(r.checked, 6); });
t('a misspelled word is "close" and shows what was read; a missing word is "missing"', () => {
  const r = checkText(['SUMMER SALE EVENT'], 'SUMMRE SALE'); const w = r.blocks[0].words;
  assert.equal(w[0].state, 'close'); assert.equal(w[0].found, 'summre'); assert.equal(w[1].state, 'ok'); assert.equal(w[2].state, 'missing'); assert.equal(r.problems, 2); assert.ok(Math.abs(r.score - 1 / 3) < 1e-9);
});
t('short words must match exactly (no false "close" for "to" vs "go")', () => { assert.equal(checkText(['go now'], 'to now').blocks[0].words[0].state, 'missing'); });
t('a word glued to its neighbour by the recogniser still counts as found', () => { assert.equal(checkText(['SUMMER SALE'], 'SUMMERSALE').problems, 0); });
t('Arabic: diacritics in the request do not cause false problems; a wrong letter is flagged', () => {
  assert.equal(checkText(['ورشة *التصميم* الإبداعي'], 'ورشة التصميم الإبداعي').problems, 0);
  const r = checkText(['ورشة التصميم'], 'ورشة التصيم'); assert.equal(r.blocks[0].words[1].state, 'close');
});
t('empty request gives score 1 and checked 0; blocks with no words are skipped', () => { const r = checkText(['', '***', '   '], 'anything'); assert.equal(r.checked, 0); assert.equal(r.score, 1); assert.equal(r.blocks.length, 0); });
t('ocrLangFor picks eng / ara / urd and mixes with eng', () => {
  assert.equal(ocrLangFor(['SALE 50%']), 'eng'); assert.equal(ocrLangFor(['ورشة التصميم']), 'ara'); assert.equal(ocrLangFor(['پاکستان کے بہترین']), 'urd'); assert.equal(ocrLangFor(['ورشة', 'SALE']), 'ara+eng'); assert.equal(ocrLangFor(['پاکستان', 'SALE']), 'urd+eng'); assert.equal(ocrLangFor(['भारत की सुंदरता']), 'hin'); assert.equal(ocrLangFor(['भारत', 'SALE']), 'hin+eng'); assert.equal(ocrLangFor(['भारत', 'پاکستان']), 'hin+urd');
});
console.log(n + ' passed');
