// Tool registry: shortcuts, groups, cycling, conflicts and the tool finder. Run: node tests/toolRegistry.test.mjs
import assert from 'node:assert/strict';
import { TOOL_DEFS, GROUP_ORDER, groupTools, toolForKey, shortcutConflicts, findTools, platformKey, toolById } from '../src/editor/toolRegistry.ts';

let failed = 0;
const test = (name, fn) => { try { fn(); console.log(`PASS  ${name}`); } catch (e) { failed++; console.log(`FAIL  ${name}\n      ${e.message}`); } };

test('tool ids are unique', () => { const ids = TOOL_DEFS.map(t => t.id); assert.equal(new Set(ids).size, ids.length); });
test('every tool has a name, tooltip and a note when not fully implemented', () => {
  for (const t of TOOL_DEFS) { assert.ok(t.name && t.tip, t.id); if (t.status !== 'implemented') assert.ok(t.note, `${t.id} needs a note`); }
});
test('unavailable tools can never be selected (x- ids) and never take a shortcut', () => {
  for (const t of TOOL_DEFS.filter(t => t.status === 'unavailable')) assert.ok(String(t.id).startsWith('x-'), t.id);
  assert.equal(groupTools('move').some(t => String(t.id).startsWith('x-')), false);
});
test('no letter is shared by two groups', () => assert.deepEqual(shortcutConflicts(), []));
test('photoshop letters map to the expected groups', () => {
  const g = k => toolById(toolForKey(k, false, 'move')).group;
  assert.deepEqual(['M', 'L', 'W', 'C', 'I', 'J', 'B', 'S', 'Y', 'E', 'G', 'O', 'P', 'A', 'T', 'U', 'V', 'H', 'R', 'Z'].map(g),
    ['select', 'lasso', 'smart', 'crop', 'sample', 'heal', 'paint', 'stamp', 'history', 'erase', 'fill', 'tone', 'pen', 'pathsel', 'type', 'shape', 'move', 'nav', 'nav', 'nav']);
});
test('Shift+letter cycles through the group and wraps', () => {
  let cur = 'marquee'; const seen = [cur];
  for (let i = 0; i < 4; i++) { cur = toolForKey('M', true, cur); seen.push(cur); }
  assert.deepEqual(seen, ['marquee', 'ellipse', 'row', 'col', 'marquee']);
});
test('plain letter returns the remembered tool of the group', () => assert.equal(toolForKey('E', false, 'brush', { erase: 'bgeraser' }), 'bgeraser'));
test('finder searches name, key and group', () => {
  assert.ok(findTools('dodge').some(t => t.id === 'dodge'));
  assert.ok(findTools('heal').length >= 2);
  assert.ok(findTools('unavailable').every(t => t.status === 'unavailable'));
  assert.equal(findTools('zzzz-nothing').length, 0);
});
test('mac shortcut labels', () => { assert.equal(platformKey('Ctrl+Alt+Z', true), '⌘⌥Z'); assert.equal(platformKey('Ctrl+Z', false), 'Ctrl+Z'); });
test('toolbar order covers every group that has tools', () => {
  for (const t of TOOL_DEFS) assert.ok(GROUP_ORDER.includes(t.group), t.group);
});
if (failed) { console.log(`\n${failed} failed`); process.exit(1); } else console.log('\nall tool registry tests passed');
