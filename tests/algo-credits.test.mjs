import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { ADAPTED } from '../src/editor/algo/notices.ts';

test('every ported file exists, points to NOTICES.md in its header, and is listed in NOTICES.md', () => {
  const notices = fs.readFileSync('NOTICES.md', 'utf8');
  for (const p of ADAPTED.ported) for (const f of p.files) {
    assert.ok(fs.existsSync(f), f + ' missing');
    assert.match(fs.readFileSync(f, 'utf8').slice(0, 1200), /NOTICES\.md/, f + ' header does not point to NOTICES.md');
    assert.ok(notices.includes(f.split('/').pop()), f + ' not listed in NOTICES.md');
  }
  assert.match(notices, /MIT OR Apache-2\.0/);
});
test('licence texts are bundled and brand assets are not', () => {
  assert.match(fs.readFileSync('licenses/PhotoCraft-LICENSE-MIT.txt', 'utf8'), /MIT License/);
  assert.ok(fs.existsSync('licenses/PhotoCraft-LICENSE-APACHE.txt'));
  for (const f of fs.readdirSync('public')) assert.ok(!/artcraft|photocraft/i.test(f), 'brand file in public/: ' + f);
});
