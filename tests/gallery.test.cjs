'use strict';
const fs = require('fs'), os = require('os'), path = require('path'), zlib = require('zlib');
const { Gallery, embedPngText, readPngText } = require('../electron/gallery.cjs');
const { Config } = require('../electron/config.cjs');
let ok = true;
const check = (l, c, x = '') => { console.log(`${c ? 'PASS' : 'FAIL'}  ${l}${x ? '  - ' + x : ''}`); if (!c) ok = false; };
const crcTable = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc = (b) => { let c = 0xffffffff; for (const x of b) c = crcTable[(c ^ x) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
function png(w = 4, h = 4) {
  const ch = (t, d) => { const T = Buffer.from(t), l = Buffer.alloc(4); l.writeUInt32BE(d.length); const c = Buffer.alloc(4); c.writeUInt32BE(crc(Buffer.concat([T, d]))); return Buffer.concat([l, T, d, c]); };
  const ih = Buffer.alloc(13); ih.writeUInt32BE(w, 0); ih.writeUInt32BE(h, 4); ih[8] = 8; ih[9] = 2;
  const raw = Buffer.concat(Array.from({ length: h }, () => Buffer.concat([Buffer.from([0]), Buffer.alloc(w * 3, 99)])));
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), ch('IHDR', ih), ch('IDAT', zlib.deflateSync(raw)), ch('IEND', Buffer.alloc(0))]);
}
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'gal-'));

(async () => {
  // PNG metadata
  const base = png();
  const withText = embedPngText(base, 'parameters', 'a cat\nSteps: 4, Seed: 7');
  check('metadata embedded and read back', readPngText(withText, 'parameters') === 'a cat\nSteps: 4, Seed: 7');
  check('image data untouched (still a valid PNG, same header)', withText.subarray(0, 33).equals(base.subarray(0, 33)) && withText.includes(Buffer.from('IEND')) && withText.length > base.length);
  check('non-Latin prompts (Hindi/Urdu/Chinese) survive via iTXt', readPngText(embedPngText(base, 'parameters', 'ایک بلی 猫 बिल्ली'), 'parameters') === 'ایک بلی 猫 बिल्ली');
  check('non-PNG input is returned unchanged', embedPngText(Buffer.from('hello'), 'k', 'v').toString() === 'hello');

  // gallery
  const g = new Gallery({ indexPath: path.join(tmp, 'idx.json'), outputsDir: () => path.join(tmp, 'out'), thumbsDir: path.join(tmp, 'th'), makeThumb: () => Buffer.from('JPG') });
  const meta = (p, extra = {}) => ({ prompt: p, negative: '', modelId: 'flux2-klein-4b', modelName: 'FLUX.2 [klein] 4B', mode: 'txt2img', width: 512, height: 512, seed: 5, steps: 4, cfg: 1, sampler: 'euler', ...extra });
  const a = await g.add(png(), meta('a red fox in snow'));
  const b = await g.add(png(), meta('city at night', { modelId: 'sdxl-base', modelName: 'SDXL' }));
  await g.add(png(), meta('red car'));
  check('images saved under outputs/<date>/ and thumbnails written', fs.existsSync(a.file) && /out[\\/]\d{4}-\d{2}-\d{2}[\\/]/.test(a.file) && fs.existsSync(a.thumb));
  check('saved PNG carries the generation parameters', /Seed: 5/.test(readPngText(fs.readFileSync(a.file), 'parameters')) && /a red fox in snow/.test(readPngText(fs.readFileSync(a.file), 'parameters')));
  check('newest first, listing hides disk paths', g.list().items[0].prompt === 'red car' && !('file' in g.list().items[0]));
  check('search by prompt text', g.list({ query: 'RED' }).total === 2);
  check('filter by model', g.list({ modelId: 'sdxl-base' }).total === 1);
  g.setFavorite(b.id, true);
  check('favourites filter', g.list({ favorites: true }).items.map((i) => i.id).join() === b.id);
  check('paging', g.list({ offset: 1, limit: 1 }).items.length === 1 && g.list({ offset: 1, limit: 1 }).total === 3);
  const g2 = new Gallery({ indexPath: path.join(tmp, 'idx.json'), outputsDir: () => path.join(tmp, 'out'), thumbsDir: path.join(tmp, 'th') });
  check('index survives restart', g2.list().total === 3 && g2.list({ favorites: true }).total === 1);
  fs.rmSync(a.file);
  check('prune removes entries whose file was deleted outside the app', g2.prune() === 1 && g2.list().total === 2);
  await g2.remove([b.id]);
  check('delete removes image + thumbnail files', !fs.existsSync(b.file) && !fs.existsSync(b.thumb) && g2.list().total === 1);

  // config
  const c = new Config(path.join(tmp, 'cfg', 'config.json'));
  check('defaults', c.get().memoryMode === 'auto' && c.get().engineChannel === 'tested' && c.get().idleMinutes === 15);
  c.patch({ memoryMode: 'low', idleMinutes: 99999, hfToken: ' hf_abc ', engineChannel: 'bogus', downloadLimitBps: -5, junk: 1 });
  check('patch validates values (clamped, junk ignored)', c.get().memoryMode === 'low' && c.get().idleMinutes === 1440 && c.get().engineChannel === 'tested' && c.get().downloadLimitBps === 0 && !('junk' in c.get()));
  check('token stored trimmed but never exposed to the renderer', c.get().hfToken === 'hf_abc' && !('hfToken' in c.view()) && c.view().hasToken === true);
  check('settings persist', new Config(path.join(tmp, 'cfg', 'config.json')).get().memoryMode === 'low');
  fs.rmSync(tmp, { recursive: true, force: true });
  process.exit(ok ? 0 : 1);
})();
