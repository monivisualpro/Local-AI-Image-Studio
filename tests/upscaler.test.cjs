'use strict';
// Unit tests for the upscaler module (no Electron, no real engine: a tiny fake "sd-cli" stands in).
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const up = require('../electron/upscaler.cjs');

let failed = 0;
const tests = [];
const test = (n, f) => tests.push([n, f]);

test('scale plan: 4x native, 2x/3x shrink afterwards, 8x runs twice', () => {
  assert.deepStrictEqual(up.planScale(4), { repeats: 1, produced: 4, resize: false });
  assert.deepStrictEqual(up.planScale(2), { repeats: 1, produced: 4, resize: true });
  assert.deepStrictEqual(up.planScale(3), { repeats: 1, produced: 4, resize: true });
  assert.deepStrictEqual(up.planScale(8), { repeats: 2, produced: 16, resize: true });
  assert.throws(() => up.planScale(5));
});

test('output size + limits', () => {
  assert.deepStrictEqual(up.outputSize(1344, 768, 3), { width: 4032, height: 2304 });
});

test('cli arguments', () => {
  const a = up.buildUpscaleArgs({ modelFile: 'm.pth', input: 'i.png', output: 'o.png', repeats: 2, tile: 256, threads: 4 });
  assert.deepStrictEqual(a, ['-M', 'upscale', '--upscale-model', 'm.pth', '-i', 'i.png', '-o', 'o.png', '--upscale-repeats', '2', '--upscale-tile-size', '256', '-t', '4']);
  assert.ok(!up.buildUpscaleArgs({ modelFile: 'm', input: 'i', output: 'o' }).includes('-t'));
});

test('catalog is pinned (size + sha256) and never leaks the url to the page', async () => {
  for (const u of up.UPSCALERS) { assert.match(u.sha256, /^[0-9a-f]{64}$/); assert.ok(u.bytes > 1e6); assert.match(u.url, /^https:\/\/github\.com\//); }
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'up-'));
  let l = await up.list(root);
  assert.ok(l.every((m) => m.state === 'none' && !('url' in m) && !('sha256' in m)));
  fs.mkdirSync(up.dirOf(root), { recursive: true });
  fs.writeFileSync(up.fileOf(root, up.UPSCALERS[0]) + '.part', Buffer.alloc(10));
  fs.writeFileSync(up.fileOf(root, up.UPSCALERS[1]), Buffer.alloc(5)); // wrong size -> not installed
  l = await up.list(root);
  assert.strictEqual(l[0].state, 'partial'); assert.strictEqual(l[1].state, 'none');
  await up.remove(root, up.UPSCALERS[0].id);
  assert.ok(!fs.existsSync(up.fileOf(root, up.UPSCALERS[0]) + '.part'));
});

const fake = (dir, body) => {
  const f = path.join(dir, 'fake-cli.js');
  fs.writeFileSync(f, `#!/usr/bin/env node\n${body}`);
  fs.chmodSync(f, 0o755);
  return f;
};

test('runUpscale: success when the output file appears; failure explains itself; abort kills it', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'up-'));
  const out = path.join(dir, 'out.png');
  const ok = fake(dir, `const a=process.argv;fs=require('fs');console.log('upscaling');fs.writeFileSync(a[a.indexOf('-o')+1],'x');`);
  const lines = [];
  await up.runUpscale({ cli: ok, args: ['-o', out], output: out, onLine: (l) => lines.push(l) });
  assert.ok(lines.includes('upscaling'));

  fs.rmSync(out, { force: true });
  const bad = fake(dir, `console.error('ggml_backend_cuda: out of memory');process.exit(3);`);
  await assert.rejects(up.runUpscale({ cli: bad, args: [], output: out }), /code 3.*out of memory.*smaller scale/);

  const slow = fake(dir, `setTimeout(()=>{},60000);`);
  const c = new AbortController();
  const p = up.runUpscale({ cli: slow, args: [], output: out, signal: c.signal });
  setTimeout(() => c.abort(), 300);
  await assert.rejects(p, (e) => e.aborted === true);
});

(async () => {
  for (const [n, f] of tests) {
    try { await f(); console.log(`PASS  ${n}`); } catch (e) { failed++; console.log(`FAIL  ${n}\n      ${e.message}`); }
  }
  console.log(failed ? `\n${failed} FAILED` : '\nAll upscaler tests passed');
  process.exit(failed ? 1 : 0);
})();
