import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { TOOL_ICON_NAMES } from '../src/components/editor/toolIconNames.ts';
let n = 0; const t = (name, f) => { f(); n++; console.log('ok', name); };
const ids = [...readFileSync(new URL('../src/editor/toolRegistry.ts', import.meta.url), 'utf8').matchAll(/\{ id: '(\w+)', group/g)].map(m => m[1]);
t('every registered tool has an icon', () => { assert.ok(ids.length > 60); assert.deepEqual(ids.filter(i => !TOOL_ICON_NAMES[i]), []); });
t('no two tools share an icon', () => {
  const seen = new Map(); for (const id of ids) { const ic = TOOL_ICON_NAMES[id]; assert.ok(!seen.has(ic), `${id} and ${seen.get(ic)} both use ${ic}`); seen.set(ic, id); }
});
t('no tool uses the "no entry" sign', () => assert.ok(!Object.values(TOOL_ICON_NAMES).includes('Ban')));
console.log(n + ' passed');
