'use strict';
const fs = require('fs'), os = require('os'), path = require('path'), crypto = require('crypto');
const { execFileSync } = require('child_process');
const { extractZip } = require('../electron/unzip.cjs');
let ok = true;
const check = (l, c, x = '') => { console.log(`${c ? 'PASS' : 'FAIL'}  ${l}${x ? '  - ' + x : ''}`); if (!c) ok = false; };
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'uz-'));
const sha = (f) => crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex');

(async () => {
  // 1. synthetic archive made by Python: deflate + stored, nested dirs, exec bit, symlink, empty file, zip-slip
  const py = `
import zipfile, os
z = zipfile.ZipFile('${tmp}/t.zip', 'w')
z.writestr('a/hello.txt', 'hello world ' * 5000, zipfile.ZIP_DEFLATED)
z.writestr('stored.bin', bytes(range(256)) * 100, zipfile.ZIP_STORED)
zi = zipfile.ZipInfo('bin/tool'); zi.external_attr = (0o100755 << 16); zi.create_system = 3
z.writestr(zi, '#!/bin/sh\\necho hi\\n')
zl = zipfile.ZipInfo('lib/libx.so'); zl.external_attr = (0o120777 << 16); zl.create_system = 3
z.writestr(zl, 'libx.so.1')
z.writestr('lib/libx.so.1', 'binary')
z.writestr('empty.txt', '')
z.writestr('dir/', '')
z.close()
z2 = zipfile.ZipFile('${tmp}/evil.zip', 'w'); z2.writestr('../../escape.txt', 'x'); z2.close()
`;
  execFileSync('python3', ['-c', py]);
  const out = path.join(tmp, 'out');
  const files = await extractZip(path.join(tmp, 't.zip'), out);
  check('extracts nested deflated file correctly', fs.readFileSync(path.join(out, 'a/hello.txt'), 'utf8') === 'hello world '.repeat(5000));
  check('extracts stored file correctly', Buffer.compare(fs.readFileSync(path.join(out, 'stored.bin')), Buffer.from(Array.from({ length: 25600 }, (_, i) => i % 256))) === 0);
  check('keeps the executable bit', (fs.statSync(path.join(out, 'bin/tool')).mode & 0o111) !== 0);
  check('recreates symlinks', fs.lstatSync(path.join(out, 'lib/libx.so')).isSymbolicLink() && fs.readlinkSync(path.join(out, 'lib/libx.so')) === 'libx.so.1');
  check('handles empty file and directory entries', fs.statSync(path.join(out, 'empty.txt')).size === 0 && fs.statSync(path.join(out, 'dir')).isDirectory());
  let evil = null; try { await extractZip(path.join(tmp, 'evil.zip'), path.join(tmp, 'out2')); } catch (e) { evil = e; }
  check('zip-slip path is rejected', evil && /Unsafe path/.test(evil.message) && !fs.existsSync(path.join(tmp, '..', 'escape.txt')));

  // 2. the REAL engine archive, compared byte-for-byte with unzip
  const real = '/tmp/sdcpp/bin/linux.zip';
  if (fs.existsSync(real)) {
    const mine = path.join(tmp, 'real-mine'), ref = path.join(tmp, 'real-ref');
    let prog = 0;
    await extractZip(real, mine, { onProgress: (d, t) => { prog = d / t; } });
    execFileSync('unzip', ['-oq', real, '-d', ref]);
    const names = fs.readdirSync(ref).filter((n) => fs.statSync(path.join(ref, n)).isFile());
    check('real stable-diffusion.cpp archive: every file identical to unzip', names.length > 5 && names.every((n) => sha(path.join(mine, n)) === sha(path.join(ref, n))), `${names.length} files`);
    check('progress reaches 100%', Math.abs(prog - 1) < 1e-9);
    check('sd-server keeps its exec bit', (fs.statSync(path.join(mine, 'sd-server')).mode & 0o111) !== 0);
    const v = execFileSync(path.join(mine, 'sd-cli'), ['--version']).toString();
    check('extracted engine actually runs', /stable-diffusion|version|master/i.test(v), v.trim().slice(0, 60));
  } else console.log('SKIP  real archive not present');

  fs.rmSync(tmp, { recursive: true, force: true });
  process.exit(ok ? 0 : 1);
})().catch((e) => { console.error('FATAL', e); process.exit(1); });
