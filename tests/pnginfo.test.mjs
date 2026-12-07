import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import zlib from 'node:zlib';
import { readPngText, readPngTextAsync, settingsFromPngAsync, parseLoras, parseParameters, settingsFromPng } from '../src/services/pngInfo.ts';
const g = createRequire(import.meta.url)('../electron/gallery.cjs');
let n = 0; const t = (name, f) => { f(); n++; console.log('ok', name); };
const crcT = (() => { const c = []; for (let i = 0; i < 256; i++) { let x = i; for (let k = 0; k < 8; k++) x = x & 1 ? 0xedb88320 ^ (x >>> 1) : x >>> 1; c[i] = x >>> 0; } return c; })();
const crc = b => { let x = 0xffffffff; for (const v of b) x = crcT[(x ^ v) & 255] ^ (x >>> 8); return (x ^ 0xffffffff) >>> 0; };
const chunk = (type, data) => { const h = Buffer.alloc(8); h.writeUInt32BE(data.length, 0); h.write(type, 4, 'latin1'); const td = Buffer.concat([h.subarray(4), data]); const c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([h, data, c]); };
const png = () => { const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(1, 0); ihdr.writeUInt32BE(1, 4); ihdr[8] = 8; ihdr[9] = 2; return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(Buffer.from([0, 1, 2, 3]))), chunk('IEND', Buffer.alloc(0))]); };
const meta = { prompt: 'a red fox, poster', negative: 'blurry', steps: 8, sampler: 'euler', cfg: 3.5, seed: 1234, width: 768, height: 512, modelName: 'FLUX.2 [klein] 4B', mode: 'txt2img' };
t('round trip through the app\'s own PNG writer (tEXt)', () => {
  const s = settingsFromPng(new Uint8Array(g.embedPngText(png(), 'parameters', g.describeParams(meta))));
  assert.equal(s.prompt, 'a red fox, poster'); assert.equal(s.negative, 'blurry'); assert.deepEqual([s.steps, s.sampler, s.cfg, s.seed, s.width, s.height, s.model], [8, 'euler', 3.5, 1234, 768, 512, 'FLUX.2 [klein] 4B']);
});
t('non-Latin prompt (iTXt) survives', () => {
  const s = settingsFromPng(new Uint8Array(g.embedPngText(png(), 'parameters', g.describeParams({ ...meta, prompt: 'پوسٹر — 海报 🦊' }))));
  assert.equal(s.prompt, 'پوسٹر — 海报 🦊'); assert.equal(s.seed, 1234);
});
t('multi-line prompt and negative are kept; commas inside the model name do not break the fields', () => {
  const s = parseParameters('line one\nline two\nNegative prompt: bad\nworse\nSteps: 20, Sampler: DPM++ 2M, CFG scale: 7, Seed: 5, Size: 512x768, Model: A, B v2, Mode: img2img');
  assert.equal(s.prompt, 'line one\nline two'); assert.equal(s.negative, 'bad\nworse'); assert.equal(s.sampler, 'DPM++ 2M'); assert.equal(s.mode, 'img2img'); assert.equal(s.model, 'A, B v2'); assert.equal(s.height, 768);
});
t('not a PNG, no settings chunk, truncated file and non-settings text give null', () => {
  assert.equal(settingsFromPng(new Uint8Array([1, 2, 3])), null); assert.equal(settingsFromPng(new Uint8Array(png())), null);
  assert.equal(readPngText(new Uint8Array(png().subarray(0, 40)), 'parameters'), null); assert.equal(parseParameters('just some text'), null);
});
const withChunk = (c) => { const b = png(); const i = b.length - 12; return new Uint8Array(Buffer.concat([b.subarray(0, i), c, b.subarray(i)])); };
const text = 'a blue owl\nNegative prompt: blurry\nSteps: 9, Sampler: euler, CFG scale: 2, Seed: 77, Size: 640x384, Model: Z-Image Turbo, LoRA: ink_style:0.8|paper:1';
const ta = async (name, f) => { await f(); n++; console.log('ok', name); };
await ta('zTXt (compressed text) chunk is read', async () => {
  const c = chunk('zTXt', Buffer.concat([Buffer.from('parameters\0\0', 'latin1'), zlib.deflateSync(Buffer.from(text, 'latin1'))]));
  assert.equal(readPngText(withChunk(c), 'parameters'), null, 'the sync reader still skips it');
  assert.equal(await readPngTextAsync(withChunk(c), 'parameters'), text);
  const st = await settingsFromPngAsync(withChunk(c)); assert.equal(st.prompt, 'a blue owl'); assert.equal(st.seed, 77); assert.equal(st.width, 640);
});
await ta('compressed iTXt chunk is read, including non-Latin text', async () => {
  const t2 = text.replace('a blue owl', 'نیلا الو');
  const c = chunk('iTXt', Buffer.concat([Buffer.from('parameters\0\x01\0\0\0', 'latin1'), zlib.deflateSync(Buffer.from(t2, 'utf8'))]));
  assert.equal(await readPngTextAsync(withChunk(c), 'parameters'), t2);
});
await ta('plain chunks still work through the async reader; wrong key and corrupt data give null', async () => {
  assert.equal(await readPngTextAsync(withChunk(chunk('tEXt', Buffer.from('parameters\0hello', 'latin1'))), 'parameters'), 'hello');
  assert.equal(await readPngTextAsync(withChunk(chunk('zTXt', Buffer.concat([Buffer.from('other\0\0', 'latin1'), zlib.deflateSync(Buffer.from('x'))]))), 'parameters'), null);
  assert.equal(await readPngTextAsync(withChunk(chunk('zTXt', Buffer.concat([Buffer.from('parameters\0\0', 'latin1'), Buffer.from([1, 2, 3, 4])]))), 'parameters'), null);
});
t('LoRAs are parsed from the parameters line', () => {
  assert.deepEqual(parseLoras('ink_style:0.8|paper:1'), [{ name: 'ink_style', multiplier: 0.8 }, { name: 'paper', multiplier: 1 }]);
  assert.equal(parseLoras(''), undefined); assert.equal(parseLoras('nonsense'), undefined);
  assert.deepEqual(parseParameters(text).loras.map(l => l.name), ['ink_style', 'paper']);
});
t('the gallery writes LoRAs in the parameters text and they read back', () => {
  const d = g.describeParams({ ...meta, loras: [{ name: 'a:b,c.safetensors', multiplier: 0.7 }, { name: 'p.gguf', multiplier: 1 }] });
  assert.match(d, /, LoRA: a_b_c\.safetensors:0\.7\|p\.gguf:1$/);
  const st = parseParameters(d); assert.equal(st.steps, 8); assert.deepEqual(st.loras, [{ name: 'a_b_c.safetensors', multiplier: 0.7 }, { name: 'p.gguf', multiplier: 1 }]);
  assert.ok(!/LoRA/.test(g.describeParams(meta)) && !/LoRA/.test(g.describeParams({ ...meta, loras: [] })));
});
console.log(n + ' passed');
