import assert from 'node:assert/strict';
import { sanitize, WorkspaceUi } from '../src/editor/uiState.ts';
import { ADJUST_GROUPS, ADJUST_KINDS } from '../src/editor/adjustKinds.ts';
let n = 0; const t = (name, fn) => { fn(); n++; console.log('ok -', name); };
const mem = () => { const m = new Map(); return { getItem: k => m.get(k) ?? null, setItem: (k, v) => m.set(k, v) }; };
t('saved layout accepts the new fields and drops junk', () => {
  const s = sanitize({ dockStack: false, openPanels: ['layers', 'nope', 'tools'], collapsed: ['a', 'bottom', 'x'] });
  assert.equal(s.dockStack, false); assert.deepEqual(s.openPanels, ['layers', 'tools']); assert.deepEqual(s.collapsed, ['a', 'bottom']);
  assert.equal(sanitize({ dockStack: 'yes' }).dockStack, undefined);
});
t('defaults: stacked sections with Layers and AI Tools open', () => {
  const u = new WorkspaceUi(mem()); assert.equal(u.get().dockStack, true); assert.deepEqual(u.get().openPanels, ['layers', 'tools']);
});
t('toggling a section opens and closes it, and the choice is saved', () => {
  const st = mem(); const u = new WorkspaceUi(st);
  u.togglePanelOpen('layers'); assert.ok(!u.get().openPanels.includes('layers'));
  u.togglePanelOpen('info'); assert.ok(u.get().openPanels.includes('info'));
  const again = new WorkspaceUi(st); assert.ok(again.get().openPanels.includes('info') && !again.get().openPanels.includes('layers'));
});
t('opening a panel from a menu also expands its section', () => {
  const u = new WorkspaceUi(mem()); u.set({ openPanels: [] });
  u.openProperties(); assert.ok(u.get().openPanels.includes('properties'));
  u.openAi('removebg'); assert.ok(u.get().openPanels.includes('tools'));
  u.openPanel('histogram'); assert.ok(u.get().openPanels.includes('histogram'));
});
t('the bottom gallery dock can be folded and is remembered', () => {
  const st = mem(); const u = new WorkspaceUi(st); u.toggleCollapsed('bottom'); assert.ok(new WorkspaceUi(st).get().collapsed.includes('bottom'));
});
t('toolbar width is a saved on/off choice, one column by default', () => {
  const st = mem(); const u = new WorkspaceUi(st); assert.equal(u.get().toolsWide, false); u.set({ toolsWide: true }); assert.equal(new WorkspaceUi(st).get().toolsWide, true);
  assert.equal(sanitize({ toolsWide: 'x' }).toolsWide, undefined);
});
t('adjustment groups hold every adjustment exactly once, in classic order', () => {
  const ids = ADJUST_GROUPS.flatMap(g => g.kinds); assert.equal(new Set(ids).size, ids.length);
  assert.deepEqual([...ids].sort(), ADJUST_KINDS.map(k => k.id).sort());
  assert.deepEqual(ADJUST_GROUPS.map(g => g.id), ['tone', 'color', 'special']);
  assert.deepEqual(ADJUST_GROUPS[0].kinds, ['brightness', 'levels', 'curves', 'exposure']);
});
console.log(`${n} tests passed`);
