// Packaging check for OCR without building an installer: (1) every runtime dependency of tesseract.js is named in electron-builder.json "files",
// (2) a throw-away app folder containing ONLY what those globs include (no project node_modules reachable) can still run OCR in Node,
// (3) the asar -> asar.unpacked path rewrite works. It does NOT prove Electron's asar loader behaves the same: that needs a real build.
import assert from 'node:assert/strict';
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url), root = path.resolve(new URL('..', import.meta.url).pathname);
const cfg = JSON.parse(fs.readFileSync(path.join(root, 'electron-builder.json'), 'utf8'));
let n = 0; const t = (name, f) => { f(); n++; console.log('ok', name); };
const included = cfg.files.filter(g => g.startsWith('node_modules/') && !g.startsWith('!')).map(g => g.replace(/^node_modules\//, '').replace(/\/\*\*\/\*$/, ''));
const closure = (name, seen = new Set()) => { if (seen.has(name)) return seen; seen.add(name); const j = JSON.parse(fs.readFileSync(require.resolve(name + '/package.json', { paths: [root] }), 'utf8')); for (const d of Object.keys(j.dependencies || {})) closure(d, seen); return seen; };
t('every runtime dependency of tesseract.js is listed in "files"', () => { const need = [...closure('tesseract.js')]; const missing = need.filter(m => !included.includes(m)); assert.deepEqual(missing, []); });
t('language data and wasm core are unpacked from the asar', () => { assert.ok(cfg.asarUnpack.includes('node_modules/tesseract.js-core/**/*') && cfg.asarUnpack.includes('node_modules/@tesseract.js-data/**/*')); });
t('asar path is rewritten to the unpacked folder (and ordinary paths are left alone)', () => {
  const o = require('../electron/ocr.cjs'), s = path.sep; assert.equal(o._unpacked(`${s}r${s}app.asar${s}node_modules${s}x`), `${s}r${s}app.asar.unpacked${s}node_modules${s}x`); assert.equal(o._unpacked(`${s}r${s}node_modules${s}x`), `${s}r${s}node_modules${s}x`);
});
t('a folder holding ONLY the packaged file set runs OCR (English, and Urdu+English)', () => {
  const app = fs.mkdtempSync(path.join(os.tmpdir(), 'pkgtest-')), nm = path.join(app, 'node_modules');
  fs.mkdirSync(path.join(app, 'electron')); fs.copyFileSync(path.join(root, 'electron/ocr.cjs'), path.join(app, 'electron/ocr.cjs')); fs.mkdirSync(nm);
  for (const m of included) { const dest = path.join(nm, m); fs.mkdirSync(path.dirname(dest), { recursive: true }); fs.cpSync(path.join(root, 'node_modules', m), dest, { recursive: true }); }
  const img = path.join(root, 'tests/fixtures/ocr_en.png'), ur = path.join(root, 'tests/fixtures/ocr_ur.png');
  const code = `const o=require('./electron/ocr.cjs'),fs=require('fs');(async()=>{const a=await o.recognize(fs.readFileSync(process.argv[1]),'eng');const b=await o.recognize(fs.readFileSync(process.argv[2]),'urd+eng');console.log(JSON.stringify({en:a.text,ur:b.text}))})().catch(e=>{console.error(e.message);process.exit(2)})`;
  const r = spawnSync(process.execPath, ['-e', code, img, ur], { cwd: app, encoding: 'utf8', env: { ...process.env, NODE_PATH: '' }, timeout: 120000 });
  assert.equal(r.status, 0, r.stderr); const out = JSON.parse(r.stdout.trim().split('\n').pop()); assert.match(out.en, /SUMMER SALE/); assert.match(out.ur, /[؀-ۿ]{3}/);
  // negative control: without tesseract.js-core the same run must fail (proves the test can detect a missing package)
  fs.rmSync(path.join(nm, 'tesseract.js-core'), { recursive: true }); const bad = spawnSync(process.execPath, ['-e', code, img, ur], { cwd: app, encoding: 'utf8', env: { ...process.env, NODE_PATH: '' }, timeout: 120000 }); assert.notEqual(bad.status, 0, 'a missing package must break OCR');
  fs.rmSync(app, { recursive: true, force: true });
});
console.log(n + ' passed');
