'use strict';
/** Local text recognition (Tesseract, via tesseract.js; Apache-2.0). Runs fully offline: the engine (WASM) and the English, Arabic,
 *  Urdu and Hindi language files ship inside the app. Used to check that text drawn INTO a picture (by an image model) is spelled as requested. */
const path = require('node:path');
const fs = require('node:fs');
const LANGS = { eng: '@tesseract.js-data/eng', ara: '@tesseract.js-data/ara', urd: '@tesseract.js-data/urd', hin: '@tesseract.js-data/hin' };
const unpacked = p => p.replace(`${path.sep}app.asar${path.sep}`, `${path.sep}app.asar.unpacked${path.sep}`);

function langDir(lang) {
  const pkg = LANGS[lang]; if (!pkg) throw new Error(`OCR language "${lang}" is not included. Available: ${Object.keys(LANGS).join(', ')}.`);
  return unpacked(path.join(path.dirname(require.resolve(`${pkg}/package.json`)), '4.0.0_best_int'));
}
let busy = false;
/** @param {Buffer|Uint8Array} png @param {string} lang one of eng, ara, urd, hin, or a "+" list such as "urd+eng" */
async function recognize(png, lang = 'eng', opts = {}) {
  const langs = String(lang).split('+').filter(Boolean); if (!langs.length) throw new Error('Choose an OCR language.');
  const dirs = [...new Set(langs.map(langDir))];
  let langPath = dirs[0];
  if (dirs.length > 1) {   // each language ships in its own package folder; tesseract wants one folder, so gather the files in a temp folder
    langPath = path.join(require('node:os').tmpdir(), 'studio-ocr-langs');
    fs.mkdirSync(langPath, { recursive: true });
    for (const l of langs) { const dest = path.join(langPath, `${l}.traineddata.gz`); if (!fs.existsSync(dest)) fs.copyFileSync(path.join(langDir(l), `${l}.traineddata.gz`), dest); }
  }
  if (busy) throw new Error('A text check is already running. Wait for it to finish.');
  busy = true;
  const { createWorker } = require('tesseract.js');
  let worker;
  try {
    worker = await createWorker(langs, 1, { langPath, gzip: true, cacheMethod: 'none', ...(opts.workerOptions || {}) });
    const r = await worker.recognize(Buffer.from(png), {}, { text: true, blocks: true });
    const words = [];
    for (const b of r.data.blocks || []) for (const p of b.paragraphs || []) for (const l of p.lines || []) for (const w of l.words || []) words.push({ text: w.text, confidence: w.confidence, bbox: w.bbox });
    return { text: r.data.text, confidence: r.data.confidence, words };
  } finally { busy = false; if (worker) await worker.terminate().catch(() => {}); }
}
module.exports = { _unpacked: unpacked, recognize, LANGS, langDir };
