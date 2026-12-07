// Picture clean-up before OCR: pixel unit tests, then a MEASURED comparison on degraded pictures (real offline OCR).
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { median3, otsu, autoLevels, darkTextOnLight, adaptiveThreshold, scaleUp, toGray, fromGray, prepVariants, betterReading } from '../src/design/ocrPrep.ts';
import { checkText } from '../src/design/ocrCheck.ts';
import { decodePng, encodePng } from './helpers_png.mjs';
const ocr = createRequire(import.meta.url)('../electron/ocr.cjs');
let n = 0; const t = async (name, f) => { await f(); n++; console.log('ok', name); };
await t('median3 removes a single bright speck but keeps a straight edge', () => {
  const w = 7, h = 7, g = new Uint8ClampedArray(w * h).fill(20); g[3 * w + 3] = 255; assert.equal(median3(g, w, h)[3 * w + 3], 20);
  const e = new Uint8ClampedArray(w * h); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) e[y * w + x] = x < 4 ? 0 : 255; const m = median3(e, w, h); assert.equal(m[3 * w + 1], 0); assert.equal(m[3 * w + 6], 255);
});
await t('otsu finds the gap between two grey levels; autoLevels stretches a flat range', () => {
  const g = new Uint8ClampedArray(200); for (let i = 0; i < 200; i++) g[i] = i < 100 ? 60 : 180; const th = otsu(g); assert.ok(th >= 60 && th < 180, 'thr ' + th);
  const f = new Uint8ClampedArray(100); for (let i = 0; i < 100; i++) f[i] = i < 50 ? 110 : 150; const a = autoLevels(f); assert.ok(Math.min(...a) === 0 && Math.max(...a) === 255);
});
await t('darkTextOnLight flips dark pictures only', () => {
  assert.equal(darkTextOnLight(new Uint8ClampedArray([10, 10, 240, 10]))[0], 245); assert.equal(darkTextOnLight(new Uint8ClampedArray([250, 250, 10, 250]))[0], 250);
});
await t('adaptiveThreshold separates dark ink on a brightness ramp that a single cut-off cannot', () => {
  const w = 60, h = 20, g = new Uint8ClampedArray(w * h); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) g[y * w + x] = 100 + x * 2 - (y === 10 && x % 6 < 3 ? 60 : 0);
  const b = adaptiveThreshold(g, w, h, 15, 12); assert.equal(b[10 * w + 31], 0); assert.equal(b[10 * w + 34], 255); assert.equal(b[5 * w + 55], 255); assert.equal(b[5 * w + 2], 255);   // ink at x%6<3 on row 10
});
await t('scaleUp doubles size; PNG helper round-trips pixels', () => {
  const p = fromGray(new Uint8ClampedArray([0, 255, 255, 0]), 2, 2), s = scaleUp(p, 2); assert.equal(s.width, 4); assert.equal(s.height, 4);
  const back = decodePng(encodePng(p)); assert.deepEqual([...back.data], [...p.data]);
});
await t('betterReading prefers fewer problems, then higher confidence', () => {
  assert.ok(betterReading({ problems: 1, confidence: 10 }, { problems: 2, confidence: 99 })); assert.ok(!betterReading({ problems: 2, confidence: 99 }, { problems: 1, confidence: 10 }));
  assert.ok(betterReading({ problems: 1, confidence: 90 }, { problems: 1, confidence: 80 })); assert.ok(betterReading({ problems: 5, confidence: 1 }, null));
});

// Measured: how many requested words are found on degraded pictures, plain vs best-of (plain + clean-ups), as the app does it.
const want = { en: ['*SUMMER* SALE', 'Up to 50% off today'], hi: ['भारत की सुंदरता', 'विद्यार्थी शिक्षा'] };
const found = (lang, r) => { const rep = checkText(want[lang], r.text); return rep.checked - rep.problems; };
const table = [];
for (const lang of ['en', 'hi']) for (const v of ['noise', 'noise2', 'busy', 'tiny']) {
  await t(`degraded ${lang}/${v}: clean-up is never worse, and rescues noisy pictures`, async () => {
    const buf = fs.readFileSync(new URL(`./fixtures/ocrdeg_${lang}_${v}.png`, import.meta.url)), L = lang === 'en' ? 'eng' : 'hin';
    const plain = await ocr.recognize(buf, L); let best = found(lang, plain), total = checkText(want[lang], plain.text).checked, used = 'original';
    if (best < total) for (const { name, pixels } of prepVariants(decodePng(buf))) { const f = found(lang, await ocr.recognize(encodePng(pixels), L)); if (f > best) { best = f; used = name; } if (best === total) break; }
    table.push(`${lang}/${v}: plain ${found(lang, plain)}/${total} -> with clean-up ${best}/${total} (${used})`);
    assert.ok(best >= found(lang, plain));
    if (v.startsWith('noise')) assert.equal(best, total, `${lang}/${v} should be fully read after clean-up`);
    if (v === 'noise2') assert.ok(best > found(lang, plain), 'clean-up must beat the plain reading on heavy noise');
  });
}
console.log(table.join('\n')); console.log(n + ' passed');
