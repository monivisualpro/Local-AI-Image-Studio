// Real offline OCR (tesseract.js + bundled language files) on rendered fixture images, then compared with checkText.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { checkText } from '../src/design/ocrCheck.ts';
const require = createRequire(import.meta.url);
const ocr = require('../electron/ocr.cjs');
const img = n => fs.readFileSync(new URL('./fixtures/' + n, import.meta.url));
let n = 0; const t = async (name, f) => { await f(); n++; console.log('ok', name); };
await t('English picture: text read back, exact request passes', async () => {
  const r = await ocr.recognize(img('ocr_en.png'), 'eng'); assert.ok(r.confidence > 80, 'confidence ' + r.confidence); assert.ok(r.words.length >= 6 && r.words[0].bbox);
  assert.equal(checkText(['*SUMMER* SALE', 'Up to 50% off today'], r.text).problems, 0);
});
await t('English picture: a misspelling in the REQUEST is reported against what the picture really shows', async () => {
  const r = await ocr.recognize(img('ocr_en.png'), 'eng'); const rep = checkText(['SUMMRE SALE', 'Up to 50% off tomorrow'], r.text);
  assert.equal(rep.blocks[0].words[0].state, 'close'); assert.equal(rep.blocks[0].words[1].state, 'ok'); assert.equal(rep.blocks[1].words[4].state, 'missing');
});
await t('Arabic picture: recognised as Arabic script (accuracy is only partial — the check is a hint, not proof)', async () => {
  const r = await ocr.recognize(img('ocr_ar.png'), 'ara'); assert.match(r.text, /[؀-ۿ]{3}/); assert.equal(checkText(['ورشة'], r.text).problems, 0);
});
await t('Urdu and Hindi pictures: run offline, Urdu-script and Devanagari text come back (Hindi conjuncts included)', async () => {
  const r = await ocr.recognize(img('ocr_ur.png'), 'urd'); assert.match(r.text, /[؀-ۿ]{3}/); assert.equal(checkText(['مناظر'], r.text).problems, 0);
  const m = await ocr.recognize(img('ocr_ur.png'), 'urd+eng'); assert.match(m.text, /[؀-ۿ]{3}/);
  const h = await ocr.recognize(img('ocr_hi.png'), 'hin'); assert.equal(checkText(['भारत की सुंदरता', 'विद्यार्थी शिक्षा'], h.text).problems, 0);   // Hindi conjuncts read back correctly
  const hm = await ocr.recognize(img('ocr_hi.png'), 'hin+eng'); assert.match(hm.text, /सुंदरता/);
});
await t('unknown language and concurrent runs are refused with a clear message', async () => {
  await assert.rejects(() => ocr.recognize(img('ocr_en.png'), 'fra'), /not included/);
  const a = ocr.recognize(img('ocr_en.png'), 'eng'); await assert.rejects(() => ocr.recognize(img('ocr_en.png'), 'eng'), /already running/); await a;
});
console.log(n + ' passed');
