import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import * as S from '../src/editor/slices.ts';
import { TOOL_DEFS } from '../src/editor/toolRegistry.ts';
let failed = 0;
const test = (n, f) => { try { f(); console.log('PASS  ' + n); } catch (e) { failed++; console.log('FAIL  ' + n + '\n      ' + e.message); } };

test('sliceFromDrag clips to the picture and rejects tiny drags', () => {
  assert.deepEqual(S.sliceFromDrag({ x: 90, y: 10 }, { x: 10, y: 50 }, 100, 100), { x: 10, y: 10, w: 80, h: 40 });
  assert.deepEqual(S.sliceFromDrag({ x: -20, y: -5 }, { x: 150, y: 30 }, 100, 100), { x: 0, y: 0, w: 100, h: 30 });
  assert.equal(S.sliceFromDrag({ x: 5, y: 5 }, { x: 6, y: 40 }, 100, 100), null);
});
test('sliceAt returns the top-most slice; moveInside keeps it on the picture', () => {
  const a = { id: 'a', name: 'a', x: 0, y: 0, w: 50, h: 50 }, b = { id: 'b', name: 'b', x: 25, y: 25, w: 50, h: 50 };
  assert.equal(S.sliceAt([a, b], { x: 30, y: 30 }).id, 'b'); assert.equal(S.sliceAt([a, b], { x: 10, y: 10 }).id, 'a'); assert.equal(S.sliceAt([a, b], { x: 90, y: 90 }), null);
  assert.deepEqual(S.moveInside(b, 100, -100, 100, 100), { ...b, x: 50, y: 0 });
});
test('file names are safe and unique', () => {
  const n = S.sliceFileNames([{ name: 'a/b', x: 0, y: 0, w: 1, h: 1, id: '1' }, { name: 'A/B', x: 0, y: 0, w: 1, h: 1, id: '2' }, { name: '', x: 0, y: 0, w: 1, h: 1, id: '3' }]);
  assert.deepEqual(n, ['a_b.png', 'A_B-2.png', 'slice-03.png']);
});
test('cleanSlices drops junk and clamps to the picture', () => {
  const r = S.cleanSlices([{ x: 10, y: 10, w: 500, h: 20, name: 'x' }, { x: 'a' }, null, { x: 0, y: 0, w: 0, h: 5 }], 100, 100);
  assert.equal(r.length, 1); assert.equal(r[0].w, 90);
});
test('crc32 matches the standard check value', () => assert.equal(S.crc32(new TextEncoder().encode('123456789')), 0xcbf43926));
test('zipStore writes a ZIP that the system unzip accepts, with identical contents', () => {
  const files = [{ name: 'one.png', data: new Uint8Array([1, 2, 3, 4, 5]) }, { name: 'two.png', data: crypto.getRandomValues(new Uint8Array(5000)) }];
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'zip-')), zip = path.join(dir, 't.zip'); fs.writeFileSync(zip, S.zipStore(files));
  try { execFileSync('unzip', ['-tq', zip], { stdio: 'pipe' }); } catch (e) { throw new Error('unzip -t failed: ' + (e.stdout || e.message)); }
  execFileSync('unzip', ['-qo', zip, '-d', path.join(dir, 'out')]);
  for (const f of files) assert.deepEqual(new Uint8Array(fs.readFileSync(path.join(dir, 'out', f.name))), f.data);
});
test('registry: Slice and Slice select are implemented', () => { for (const id of ['slice', 'sliceselect']) assert.equal(TOOL_DEFS.find(t => t.id === id)?.status, 'implemented', id); });
if (failed) { console.log(failed + ' failed'); process.exit(1); } else console.log('all slice tests passed');
