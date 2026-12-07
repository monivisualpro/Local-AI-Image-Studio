'use strict';
// Unit tests for the Editor's model catalog (selection / background removal): metadata, state detection, safe file serving.
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const v = require('../electron/vision.cjs');

let failed = 0;
const tests = [];
const test = (n, f) => tests.push([n, f]);

test('catalog: every file has https url, size, sha-256', () => {
  assert.ok(v.VISION.length >= 3);
  for (const m of v.VISION.filter((x) => !x.importOnly)) for (const f of m.files) {
    assert.ok(/^https:\/\/github\.com\//.test(f.url), f.url);
    assert.ok(f.bytes > 1e6 && /^[0-9a-f]{64}$/.test(f.sha256), f.name);
    assert.ok(m.license && m.source, m.id);
  }
  assert.deepStrictEqual(v.VISION.map((m) => m.role).sort(), ['depth', 'remove-bg', 'remove-bg', 'select']);
});

test('depth model: Apache-2.0 Small only, import-only (no unverified download), state follows the imported file', async () => {
  const d = v.get('depth-anything-v2-small');
  assert.strictEqual(d.license, 'Apache-2.0'); assert.ok(d.importOnly); assert.ok(!d.files[0].url && !d.files[0].sha256);
  assert.ok(!v.VISION.some((m) => /base|large|giant/i.test(m.id)), 'CC-BY-NC variants must not be enabled');
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'dep-'));
  assert.strictEqual((await v.list(root)).find((m) => m.id === d.id).state, 'none');
  await assert.rejects(() => v.download({ root, id: d.id }), /no verified download source/);
  const bad = path.join(root, 'bad.onnx'); fs.writeFileSync(bad, Buffer.alloc(5000, 7));
  await assert.rejects(() => v.importFile({ root, id: d.id, src: bad }), /does not look like an ONNX/);
  const good = path.join(root, 'good.onnx'); const b = Buffer.alloc(5000, 1); b[0] = 0x08; fs.writeFileSync(good, b);
  const meta = await v.importFile({ root, id: d.id, src: good });
  assert.strictEqual(meta.bytes, 5000); assert.ok(/^[0-9a-f]{64}$/.test(meta.sha256));
  const e = (await v.list(root)).find((m) => m.id === d.id);
  assert.strictEqual(e.state, 'installed'); assert.strictEqual(e.imported.sha256, meta.sha256); assert.strictEqual(e.totalBytes, 5000);
  assert.strictEqual(await v.remove(root, d.id), true);
  assert.strictEqual((await v.list(root)).find((m) => m.id === d.id).state, 'none');
});

test('state detection: none / partial / installed, and public info hides url + hashes', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'vis-'));
  let l = await v.list(root);
  assert.ok(l.every((m) => m.state === 'none'));
  assert.ok(l.every((m) => !('url' in m) && m.files.every((f) => !('url' in f) && !('sha256' in f))));
  const u2 = v.get('u2netp'), f = u2.files[0];
  fs.mkdirSync(v.dirOf(root), { recursive: true });
  fs.writeFileSync(`${v.fileOf(root, f)}.part`, Buffer.alloc(1000));
  l = await v.list(root);
  assert.strictEqual(l.find((m) => m.id === 'u2netp').state, 'partial');
  fs.writeFileSync(v.fileOf(root, f), Buffer.alloc(f.bytes));
  l = await v.list(root);
  assert.strictEqual(l.find((m) => m.id === 'u2netp').state, 'installed');
  const sam = l.find((m) => m.id === 'sam-vit-b');
  assert.strictEqual(sam.state, 'none');
  fs.writeFileSync(v.fileOf(root, v.get('sam-vit-b').files[0]), Buffer.alloc(v.get('sam-vit-b').files[0].bytes));
  assert.strictEqual((await v.list(root)).find((m) => m.id === 'sam-vit-b').state, 'partial');   // one of two files
  assert.strictEqual(await v.remove(root, 'u2netp'), true);
  assert.strictEqual((await v.list(root)).find((m) => m.id === 'u2netp').state, 'none');
  fs.rmSync(root, { recursive: true, force: true });
});

test('only catalog file names can be served to the page (no path tricks)', () => {
  const root = '/models';
  assert.ok(v.servableFile(root, 'u2netp.onnx').endsWith(path.join('_vision', 'u2netp.onnx')));
  for (const bad of ['../secret', '..\\x', 'u2netp.onnx/../../x', '/etc/passwd', 'other.onnx', '']) assert.strictEqual(v.servableFile(root, bad), null, bad);
});

test('unknown model ids are rejected', async () => {
  await assert.rejects(() => v.download({ root: os.tmpdir(), id: 'nope' }), /Unknown model/);
  assert.strictEqual(await v.remove(os.tmpdir(), 'nope'), false);
});

(async () => {
  for (const [n, f] of tests) { try { await f(); console.log(`PASS  ${n}`); } catch (e) { failed++; console.log(`FAIL  ${n}\n      ${e.message}`); } }
  if (failed) { console.log(`\n${failed} test(s) failed`); process.exit(1); } else console.log('\nAll vision tests passed');
})();
