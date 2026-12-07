import assert from 'node:assert/strict';
import { routeText, promptScripts } from '../src/design/textRouting.ts';
import { buildTemplate } from '../src/design/templates.ts';
import { buildDesignPrompt, needsOverlay } from '../src/design/prompt.ts';
import { getFormat } from '../src/design/formats.ts';
import { scriptsIn, isUrdu } from '../src/design/textLayout.ts';
import fs from 'node:fs';
let n = 0; const t = (name, f) => { f(); n++; console.log('ok', name); };
const L = (text, visible = true) => ({ id: text, role: 'title', text, visible, x: 0, y: 0, w: 1, size: 8, align: 'center' });
t('Latin text goes to the model, Hindi/Urdu/Arabic/CJK to the app', () => {
  const r = routeText([L('SALE 50%'), L('भारत की सुंदरता'), L('پاکستان'), L('ورشة'), L('你好')]);
  assert.deepEqual(r.model.map(x => x.text), ['SALE 50%']); assert.equal(r.app.length, 4);
  assert.ok(r.scripts.includes('Hindi (Devanagari)') && r.scripts.includes('Urdu / Arabic') && r.scripts.includes('Chinese / Japanese'));
});
t('hidden and empty layers are ignored; markup stars do not count as text', () => {
  const r = routeText([L('hello', false), L('   '), L('*SALE*')]); assert.equal(r.model.length, 1); assert.equal(r.app.length, 0); assert.deepEqual(r.scripts, []);
});
t('mixed layer (Hindi + English words) is drawn by the app, never sent to the model as typography', () => {
  assert.ok(needsOverlay('आज SALE है')); const r = routeText([L('आज SALE है')]); assert.equal(r.app.length, 1); assert.equal(r.model.length, 0);
});
t('"Let the AI draw it" never puts Hindi or Urdu letters into the model prompt', () => {
  for (const id of ['yt-hindi', 'poster-hindi', 'yt-urdu', 'poster-arabic']) {
    const x = buildTemplate(id); const layers = x.doc.layers.filter(l => !needsOverlay(l.text));
    const p = buildDesignPrompt({ brief: x.brief || 'scene', styleText: '', format: getFormat(x.doc.formatId), layers, textMode: 'ai', hasCharacter: false, extraRefs: 0 });
    assert.ok(!/[ऀ-ॿ؀-ۿ]/.test(p.prompt), id); assert.match(p.prompt, /no words, no letters|Typography/);
  }
});
t('Hindi layers are detected as Devanagari, Urdu as Arabic script with Urdu letters, and the matching fonts are bundled and mapped', () => {
  for (const l of buildTemplate('poster-hindi').doc.layers) assert.equal(scriptsIn(l.text)[0], 'devanagari', l.text);
  assert.equal(scriptsIn('پاکستان کے بہترین')[0], 'arabic'); assert.ok(isUrdu('پاکستان کے بہترین'));
  const fonts = fs.readFileSync('src/design/fonts.ts', 'utf8');
  assert.match(fonts, /main === 'devanagari'\) return 'devanagari'/); assert.match(fonts, /isUrdu\(text\) \? 'nastaliq'/);
  for (const f of ['noto-sans-devanagari-devanagari-800-normal.woff2', 'noto-nastaliq-urdu-arabic-700-normal.woff2']) assert.ok(fs.statSync('src/assets/fonts/' + f).size > 10000, f);
});
t('promptScripts finds non-Latin scripts in a Create prompt', () => {
  assert.deepEqual(promptScripts('a poster that says भारत'), ['Hindi (Devanagari)']); assert.deepEqual(promptScripts('a red car'), []);
  assert.deepEqual(promptScripts('banner with پاکستان and भारत').sort(), ['Hindi (Devanagari)', 'Urdu / Arabic'].sort());
});
console.log(n + ' passed');
