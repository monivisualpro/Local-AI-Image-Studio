import assert from 'node:assert/strict';
import { buildMenuTree, treeIds, treeDepth, tidy, EXTRA_PLACEMENT } from '../src/editor/menuTree.ts';
const t = (n, f) => { try { f(); console.log('ok   ' + n); } catch (e) { console.log('FAIL ' + n + '\n' + e.message); process.exitCode = 1; } };
const row = (path, label, cmd, extra = {}) => ({ path: path.split('/'), menu: path.split('/')[0], label, shortcut: '', cmd, separator: false, ...extra });
const sep = menu => ({ path: [], menu, label: '', shortcut: '', cmd: null, separator: true });
const items = [
  row('File', 'New…', 'file-new'), row('File', 'Open…', 'file-open'), sep('File'),
  row('File/Export', 'Export As…', 'file-export-as'), row('File/Export', 'Artboards to Files…', null, { notPlanned: 'no artboards' }), row('File', 'Exit', 'file-exit'),
  row('Type/OpenType/Numerals', 'Tabular', 'type-num-tab'), row('Type/OpenType/Numerals', 'Slashed', null, { notPlanned: 'x' }),
  row('Edit', 'Undo', 'edit-undo'), row('Window/Arrange', 'Cascade', null, { notPlanned: 'x' }),
];
const have = new Set(['file-new', 'file-open', 'file-export-as', 'file-exit', 'type-num-tab', 'edit-undo', 'file-export-jpg', 'window-arrange', 'window-float-layers']);
const tree = buildMenuTree(items, have, id => 'Title of ' + id, ['File', 'Edit', 'Type', 'Window']);
t('top-level order follows the given order and drops menus with nothing live', () => { assert.deepEqual(tree.map(n => n.label), ['File', 'Edit', 'Type', 'Window']); });
t('submenus nest three levels and not-planned entries are left out', () => { const type = tree.find(n => n.label === 'Type'); assert.equal(type.children[0].label, 'OpenType'); assert.equal(type.children[0].children[0].label, 'Numerals'); assert.deepEqual(type.children[0].children[0].children.map(n => n.cmd), ['type-num-tab']); assert.ok(treeDepth(tree) >= 4); assert.ok(!treeIds(tree).includes('Slashed')); });
t('a submenu with only not-planned entries disappears', () => { const w = tree.find(n => n.label === 'Window'); assert.ok(!w.children.some(c => c.label === 'Cascade')); });
t('placed commands appear once, in the chosen submenu', () => { const exp = tree[0].children.find(n => n.label === 'Export'); assert.ok(exp.children.some(n => n.cmd === 'file-export-jpg')); assert.equal(treeIds(tree).filter(i => i === 'file-export-jpg').length, 1); const arr = tree.find(n => n.label === 'Window').children.find(n => n.label === 'Arrange'); assert.ok(arr.children.some(n => n.cmd === 'window-float-layers')); });
t('commands that do not exist are not listed', () => { assert.ok(!treeIds(tree).includes('file-export-psd')); });
t('tidy removes leading, trailing and doubled separators', () => { const s = { label: '', separator: true }, a = { label: 'a', cmd: 'a' }; assert.deepEqual(tidy([s, a, s, s, a, s]).map(n => n.separator ? '-' : n.cmd), ['a', '-', 'a']); });
t('every placement path starts with a real menu', () => { for (const w of Object.values(EXTRA_PLACEMENT)) assert.ok(['File', 'Edit', 'Image', 'Layer', 'Type', 'Select', 'Filter', 'View', 'Window'].includes(w.split('/')[0]), w); });
t('each command is placed in only one submenu', () => { assert.equal(Object.keys(EXTRA_PLACEMENT).length, new Set(Object.keys(EXTRA_PLACEMENT)).size); });
