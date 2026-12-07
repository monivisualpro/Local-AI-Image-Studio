// Unit tests for the poster / thumbnail logic that has no DOM: text markup, bidi order, wrapping, prompt building, sizes.
// Run: node tests/design.test.mjs   (Node 22.18+ runs the .ts sources directly)
import assert from 'node:assert/strict';
import { parseMarkup, tokenize, resolveDirections, visualOrder, wrap, detectDirection, scriptsIn, isUrdu } from '../src/design/textLayout.ts';
import { buildDesignPrompt, textZone, needsOverlay, shapeWords } from '../src/design/prompt.ts';
import { bestGenSize, FORMATS, getFormat } from '../src/design/formats.ts';
import { makeLayer } from '../src/design/styles.ts';

let failed = 0;
const test = (name, fn) => { try { fn(); console.log(`PASS  ${name}`); } catch (e) { failed++; console.log(`FAIL  ${name}\n      ${e.message}`); } };
const words = (tokens) => tokens.filter(t => !t.space).map(t => t.text);

test('markup: *word* toggles highlight, unpaired star stays text', () => {
  assert.deepEqual(parseMarkup('a *b c* d'), [{ text: 'a ', accent: false }, { text: 'b c', accent: true }, { text: ' d', accent: false }]);
  assert.deepEqual(parseMarkup('5 * 3'), [{ text: '5 * 3', accent: false }]);
});

test('script + direction detection', () => {
  assert.equal(detectDirection('60 سال کے بعد'), 'rtl');
  assert.equal(detectDirection('Hello سال'), 'ltr');
  assert.equal(detectDirection('12345'), 'ltr');
  assert.deepEqual(scriptsIn('नमस्ते'), ['devanagari']);
  assert.equal(scriptsIn('你好世界')[0], 'cjk');
  assert.equal(isUrdu('پھل کھانے'), true);
  assert.equal(isUrdu('مرحبا'), false);
});

test('RTL paragraph: logical order is placed right-to-left, so the first word is visually rightmost', () => {
  const toks = resolveDirections(tokenize('60 سال کے بعد'), 'rtl');
  const line = wrap(toks, 1e6, t => t.length * 10)[0];
  const vis = words(visualOrder(line, 'rtl'));
  // visual left-to-right = reverse of logical for an RTL line with an LTR number at the start
  assert.deepEqual(vis, ['بعد', 'کے', 'سال', '60']);
});

test('RTL paragraph keeps an English phrase readable left-to-right', () => {
  const toks = resolveDirections(tokenize('یہ Hello World ہے'), 'rtl');
  const vis = words(visualOrder(wrap(toks, 1e6, t => t.length * 10)[0], 'rtl'));
  assert.deepEqual(vis, ['ہے', 'Hello', 'World', 'یہ']);
});

test('LTR paragraph with an Arabic-script phrase reverses only that phrase', () => {
  const toks = resolveDirections(tokenize('Say سال کے now'), 'ltr');
  const vis = words(visualOrder(wrap(toks, 1e6, t => t.length * 10)[0], 'ltr'));
  assert.deepEqual(vis, ['Say', 'کے', 'سال', 'now']);
});

test('wrapping respects width, explicit newlines and never starts a line with a space', () => {
  const toks = resolveDirections(tokenize('one two three four\nfive'), 'ltr');
  const lines = wrap(toks, 90, t => t.length * 10);
  assert.deepEqual(lines.map(l => l.map(t => t.text).join('')), ['one two', 'three', 'four', 'five']);
  assert.ok(lines.every(l => !l[0].space && !l[l.length - 1].space));
});

test('wrapping splits an over-long Latin word but never an Arabic-script word', () => {
  const lat = wrap(resolveDirections(tokenize('Supercalifragilistic'), 'ltr'), 60, t => t.length * 10);
  assert.ok(lat.length > 1);
  const ar = wrap(resolveDirections(tokenize('پھلوںکےفائدے'), 'rtl'), 30, t => t.length * 10);
  assert.equal(ar.length, 1);
});

test('highlight flag survives tokenising across words', () => {
  const toks = tokenize('x *60 سال* y');
  assert.deepEqual(toks.filter(t => !t.space).map(t => [t.text, t.accent]), [['x', false], ['60', true], ['سال', true], ['y', false]]);
});

test('Chinese text is segmented and wrapped', () => {
  const toks = resolveDirections(tokenize('今天我们一起学习人工智能技术'), 'ltr');
  const lines = wrap(toks, 100, t => [...t].length * 20);
  assert.ok(lines.length >= 2, 'should wrap');
  assert.equal(lines.flat().map(t => t.text).join(''), '今天我们一起学习人工智能技术');
});

test('prompt: text on the right asks for the subject on the left and no rendered words', () => {
  const title = makeLayer('title', { text: 'Big title here', x: 0.52, y: 0.08, w: 0.44, size: 12 });
  const sub = makeLayer('subtitle', { text: 'Sub', x: 0.52, y: 0.5, w: 0.44, size: 7 });
  assert.equal(textZone([title, sub], 16 / 9), 'right');
  const p = buildDesignPrompt({ brief: 'A woman with fruit', styleText: 'neon', format: getFormat('yt-thumb'), layers: [title, sub], textMode: 'overlay', hasCharacter: true, extraRefs: 0 });
  assert.match(p.prompt, /left side of the frame/);
  assert.match(p.prompt, /first reference image/);
  assert.match(p.prompt, /no words, no letters/);
  assert.match(p.negative, /text/);
  assert.ok(!p.prompt.includes('Big title here'));
});

test('prompt: title top + subtitle bottom -> middle band for the subject', () => {
  const t = makeLayer('title', { text: 'Top title', x: 0.05, y: 0.06, w: 0.9, size: 13 });
  const s = makeLayer('subtitle', { text: 'Bottom line of text', x: 0.05, y: 0.8, w: 0.9, size: 8 });
  assert.equal(textZone([t, s], 16 / 9), 'bands');
});

test('prompt: AI mode quotes the exact text and tells the model where it goes', () => {
  const t = makeLayer('title', { text: 'Summer *Sale*', x: 0.05, y: 0.06, w: 0.9, size: 13 });
  const p = buildDesignPrompt({ brief: 'beach', styleText: '', format: getFormat('poster-2x3'), layers: [t], textMode: 'ai', hasCharacter: false, extraRefs: 0 });
  assert.match(p.prompt, /title "Summer Sale" at the top/);
  assert.match(p.prompt, /Spell every word exactly/);
});

test('needsOverlay: non-Latin scripts must be drawn by the app', () => {
  assert.equal(needsOverlay('Summer Sale 50%'), false);
  assert.equal(needsOverlay('Café déjà vu'), false);
  assert.equal(needsOverlay('ضرور جان لیں'), true);
  assert.equal(needsOverlay('नमस्ते'), true);
  assert.equal(needsOverlay('你好'), true);
});

test('generation sizes: multiples of 64, close to the requested shape and budget', () => {
  for (const f of FORMATS) {
    for (const base of [768, 1024, 1280, 1536]) {
      const { width, height } = bestGenSize(f.ratio[0], f.ratio[1], base);
      assert.equal(width % 64, 0); assert.equal(height % 64, 0);
      assert.ok(width >= 256 && width <= 2048 && height >= 256 && height <= 2048, `${f.id}@${base}: ${width}x${height}`);
      const shapeErr = Math.abs(width / height / (f.ratio[0] / f.ratio[1]) - 1);
      assert.ok(shapeErr < 0.08, `${f.id}@${base}: shape error ${(shapeErr * 100).toFixed(1)}% (${width}x${height})`);
    }
  }
  assert.deepEqual(bestGenSize(16, 9, 1024), { width: 1344, height: 768 });
  assert.deepEqual(bestGenSize(1, 1, 1024), { width: 1024, height: 1024 });
});

test('shape words', () => {
  assert.equal(shapeWords(16, 9), 'wide landscape');
  assert.equal(shapeWords(9, 16), 'tall vertical');
  assert.equal(shapeWords(3, 1), 'ultra-wide banner');
});

console.log(failed ? `\n${failed} FAILED` : '\nAll design tests passed');
process.exit(failed ? 1 : 0);
