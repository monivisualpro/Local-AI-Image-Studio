// Batch import + parsing tests. Run: node tests/batch.test.mjs
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { parseBatchText, parseCsv, stripNumbering, slug } from '../src/batch/parse.ts';
import { buildPosterDoc } from '../src/batch/poster.ts';
const require = createRequire(import.meta.url);
const { importPromptFile } = require('../electron/batchImport.cjs');

let failed = 0;
const test = async (name, fn) => { try { await fn(); console.log(`PASS  ${name}`); } catch (e) { failed++; console.log(`FAIL  ${name}\n      ${e.message}`); } };
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'batch-test-'));

await test('numbering and bullets are stripped', () => {
  assert.equal(stripNumbering('1. a cat'), 'a cat');
  assert.equal(stripNumbering('12) a cat'), 'a cat');
  assert.equal(stripNumbering('- a cat'), 'a cat');
  assert.equal(stripNumbering('Prompt 3: a cat'), 'a cat');
  assert.equal(stripNumbering('3D render of a cat'), '3D render of a cat');
});

await test('one prompt per line, blank lines ignored', () => {
  const r = parseBatchText('1. a cat\n2. a dog\n\n3. a bird\n', 'images');
  assert.deepEqual(r.map(x => x.prompt), ['a cat', 'a dog', 'a bird']);
});

await test('multi-line prompts separated by blank lines', () => {
  const r = parseBatchText('A cat sitting\non a red sofa\n\nA dog running\nin a park', 'images');
  assert.deepEqual(r.map(x => x.prompt), ['A cat sitting on a red sofa', 'A dog running in a park']);
});

await test('100 prompts', () => {
  const text = Array.from({ length: 100 }, (_, i) => `${i + 1}. prompt number ${i + 1}`).join('\n');
  const r = parseBatchText(text, 'images');
  assert.equal(r.length, 100); assert.equal(r[99].prompt, 'prompt number 100');
  assert.equal(new Set(r.map(x => x.id)).size, 100);
});

await test('posters: title | subtitle | description (3, 2 and 1 parts, Urdu too)', () => {
  const r = parseBatchText('Big *Sale* | 50% off | beach scene\nOnly title | just a description\nplain description\n۶۰ سال کے بعد | ضرور جان لیں | پھل', 'posters');
  assert.deepEqual(r.map(x => [x.title, x.subtitle, x.prompt]), [['Big *Sale*', '50% off', 'beach scene'], ['Only title', undefined, 'just a description'], [undefined, undefined, 'plain description'], ['۶۰ سال کے بعد', 'ضرور جان لیں', 'پھل']]);
});

await test('csv with header, quotes, commas, newlines and BOM', () => {
  const csv = '﻿title,Subtitle,Prompt\n"Hello, world","He said ""hi""","a cat\non a sofa"\nB,,dog\n';
  const r = parseBatchText(csv, 'posters');
  assert.equal(r.length, 2);
  assert.deepEqual([r[0].title, r[0].subtitle, r[0].prompt], ['Hello, world', 'He said "hi"', 'a cat\non a sofa']);
  assert.deepEqual([r[1].title, r[1].subtitle, r[1].prompt], ['B', '', 'dog']);
  assert.equal(parseBatchText(csv, 'images').length, 2);
  assert.deepEqual(parseCsv('a\tb\n1\t2'), [['a', 'b'], ['1', '2']]);
});

await test('file names are made safe', () => {
  assert.equal(slug('A cat: on a/sofa?!'), 'A-cat-on-a-sofa');
  assert.equal(slug('???'), 'image');
  assert.ok(slug('سال کے بعد').length > 0);
});

await test('poster doc: template applied, empty subtitle hidden, long title shrinks', () => {
  const t = { formatId: 'yt-thumb', layout: 'right', titleStyle: 'neon', subtitleStyle: 'clean', accent: '#ff0000' };
  const short = buildPosterDoc(t, 'Hi', '');
  assert.equal(short.layers[1].visible, false);
  assert.equal(short.layers[0].fx.accent, '#ff0000');
  assert.ok(short.layers[0].x >= 0.5);
  const long = buildPosterDoc(t, 'This is a very long headline that keeps going and going for many many words indeed', 'sub');
  assert.ok(long.layers[0].size < short.layers[0].size);
});

await test('import .txt and .csv files (incl. UTF-16 with BOM)', async () => {
  const a = path.join(tmp, 'a.txt'); fs.writeFileSync(a, 'one\r\ntwo\r\n');
  assert.equal((await importPromptFile(a)).text, 'one\ntwo\n');
  const b = path.join(tmp, 'b.txt'); fs.writeFileSync(b, Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from('urdu: پھل', 'utf16le')]));
  assert.equal((await importPromptFile(b)).text, 'urdu: پھل');
});

await test('import .docx (paragraphs + table rows) built by a real Word library', async () => {
  const docx = require('/opt/npm-tools/node_modules/docx');
  const doc = new docx.Document({ sections: [{ children: [
    new docx.Paragraph('1. A red fox & a "blue" bird'),
    new docx.Paragraph('2. Urdu: پھل کھانے'),
    new docx.Table({ rows: [new docx.TableRow({ children: ['Title A', 'Sub A', 'Scene A'].map(t => new docx.TableCell({ children: [new docx.Paragraph(t)] })) })] }),
    new docx.Paragraph('3. last one'),
  ] }] });
  const f = path.join(tmp, 'p.docx'); fs.writeFileSync(f, await docx.Packer.toBuffer(doc));
  const { text } = await importPromptFile(f);
  assert.equal(text.trim(), '1. A red fox & a "blue" bird\n2. Urdu: پھل کھانے\nTitle A | Sub A | Scene A\n3. last one');
  assert.equal(parseBatchText(text, 'posters').length, 4);
});

await test('import .pdf (text extracted, 100 lines across pages)', async () => {
  const { PDFDocument, StandardFonts } = require('/opt/npm-tools/node_modules/pdf-lib');
  const pdf = await PDFDocument.create(); const font = await pdf.embedFont(StandardFonts.Helvetica);
  let page = pdf.addPage([600, 800]); let y = 760;
  for (let i = 1; i <= 100; i++) { if (y < 40) { page = pdf.addPage([600, 800]); y = 760; } page.drawText(`${i}. prompt about topic ${i}`, { x: 40, y, size: 12, font }); y -= 20; }
  const f = path.join(tmp, 'p.pdf'); fs.writeFileSync(f, await pdf.save());
  const { text } = await importPromptFile(f);
  const rows = parseBatchText(text, 'images');
  assert.equal(rows.length, 100); assert.equal(rows[0].prompt, 'prompt about topic 1'); assert.equal(rows[99].prompt, 'prompt about topic 100');
});

await test('unsupported types give a clear message', async () => {
  const f = path.join(tmp, 'x.doc'); fs.writeFileSync(f, 'x');
  await assert.rejects(() => importPromptFile(f), /\.docx/);
  const g = path.join(tmp, 'x.png'); fs.writeFileSync(g, 'x');
  await assert.rejects(() => importPromptFile(g), /Unsupported/);
});

fs.rmSync(tmp, { recursive: true, force: true });
console.log(failed ? `\n${failed} FAILED` : '\nAll batch tests passed');
process.exit(failed ? 1 : 0);
