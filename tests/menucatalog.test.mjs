import assert from 'node:assert/strict';
import fs from 'node:fs';
import { ALIASES, resolveCatalog, coverage } from '../src/editor/menuCatalog.ts';
import { CATALOG_DATA } from '../src/editor/menuCatalogData.ts';
import { NOT_PLANNED } from '../src/editor/menuNotPlanned.ts';
import { ADJUST_KINDS } from '../src/editor/adjustKinds.ts';
let n = 0; const t = (name, fn) => { fn(); n++; console.log('ok -', name); };
const src = fs.readFileSync(new URL('../src/editor/commands.ts', import.meta.url), 'utf8') + fs.readFileSync(new URL('../src/editor/commandsMore.ts', import.meta.url), 'utf8') + fs.readFileSync(new URL('../src/editor/commandsLayers.ts', import.meta.url), 'utf8') + fs.readFileSync(new URL('../src/editor/commandsData.ts', import.meta.url), 'utf8') + fs.readFileSync(new URL('../src/editor/commandsBatch.ts', import.meta.url), 'utf8') + fs.readFileSync(new URL('../src/editor/commandsMeasure.ts', import.meta.url), 'utf8') + fs.readFileSync(new URL('../src/editor/commandsExtra.ts', import.meta.url), 'utf8') + fs.readFileSync(new URL('../src/editor/commandsType.ts', import.meta.url), 'utf8');
const ids = new Map([...src.matchAll(/id: '([^']+)', title: '([^']+)'/g)].map(m => [m[1], m[2]]));
for (const k of ADJUST_KINDS) ids.set(`image-adjust-${k.id}`, `Adjustments: ${k.label}`);
for (const k of ['auto-tone', 'auto-contrast', 'auto-color', 'equalize']) ids.set(`image-${k}`, k);
for (const d of (await import('../src/editor/filterRegistry.ts')).FILTER_DEFS) ids.set(`filter-x-${d.id}`, d.title);
for (const id of src.matchAll(/id: '((?:layer|matting)-[a-z-]+)', title: '([^']+)'/g)) ids.set(id[1], id[2]);
for (const id of src.matchAll(/\{ id: '(layer-stack-[a-z]+)', mode: '([a-z]+)' \}/g)) ids.set(id[1], `Stack Mode: ${id[2]}`);   // table-built commands
for (const m of src.matchAll(/boolDef\('([^']+)', '([^']+)'/g)) ids.set(m[1], m[2]);   // helper-built commands
for (const o of ['horizontal', 'vertical']) ids.set(`type-orient-${o}`, `Type: ${o}`);
const rows = CATALOG_DATA.filter(r => r !== '---');
t('the catalogue lists all 666 items (665 from the upstream list plus the Pen & Tablet page) across the nine menus', () => { assert.equal(rows.length, 666); assert.deepEqual([...new Set(rows.map(r => r[0].split('/')[0]))], ['File', 'Edit', 'Image', 'Layer', 'Type', 'Select', 'Filter', 'View', 'Window']); });
t('every alias names a catalogue row and a command that really exists', () => {
  const keys = new Set(rows.map(r => `${r[0]}/${r[1]}`));
  for (const [k, id] of Object.entries(ALIASES)) { assert.ok(keys.has(k), `no catalogue row for alias ${k}`); assert.ok(ids.has(id), `alias ${k} -> missing command ${id}`); }
});
t('coverage is computed from real commands only', () => {
  const items = resolveCatalog([...ids.keys()], id => ids.get(id) ?? '');
  const c = coverage(items); assert.equal(c.total, 666); assert.ok(c.live > 150 && c.live < 666, String(c.live));
  assert.equal(resolveCatalog([], () => '').filter(i => i.cmd).length, 0);   // no commands -> nothing is live
  assert.equal(items.find(i => `${i.path.join('/')}/${i.label}` === 'Edit/Purge/Undo').cmd, 'edit-purge-undo');   // maps to its own command, not to plain Undo
  const wrong = ['Edit/Preferences/Export…', 'File/Import/Notes…', 'Edit/Preferences/Tools…'];
  for (const w of wrong) assert.equal(items.find(i => `${i.path.join('/')}/${i.label}` === w).cmd, null, w);
  const cmdOf = (path) => items.find(i => `${i.path.join('/')}/${i.label}` === path)?.cmd;
  assert.equal(cmdOf('Layer/Vector Mask/Delete'), 'layer-vmask-delete'); assert.equal(cmdOf('Layer/New Fill Layer/Gradient…'), 'layer-new-fill-gradient'); assert.equal(cmdOf('Layer/New Fill Layer/Pattern…'), 'layer-new-fill-pattern');
  assert.equal(cmdOf('Layer/Layer Mask/Link Layer Mask'), 'layer-mask-link-toggle'); assert.equal(cmdOf('Layer/Mask All Objects'), 'layer-mask-all-objects'); assert.equal(cmdOf('Layer/Smart Filter/Disable Smart Filters'), 'layer-smart-disable'); assert.equal(cmdOf('Layer/Smart Filter/Clear Smart Filters'), 'layer-smart-clear');
  assert.equal(cmdOf('Layer/Smart Filter/Blending Options…'), null);   // still not built
  assert.equal(items.find(i => i.label === 'Levels…' && i.path[0] === 'Image').cmd, 'image-adjust-levels');
});
t('not-planned list: every key is a real catalogue row with a real reason, and none of them is an alias', () => {
  const keys = new Set(CATALOG_DATA.filter(r => r !== '---').map(r => `${r[0]}/${r[1]}`));
  for (const [k, why] of Object.entries(NOT_PLANNED)) { assert.ok(keys.has(k), `unknown row ${k}`); assert.ok(why.length >= 25, `reason too short: ${k}`); assert.ok(!ALIASES[k], `${k} is both an alias and not planned`); }
  const items = resolveCatalog(Object.values(ALIASES), () => ''), cov = coverage(items);
  assert.ok(cov.notPlanned > 50 && cov.live + cov.notPlanned <= cov.total); assert.ok(items.filter(i => i.notPlanned).every(i => !i.cmd));
});
console.log(`${n} tests passed`);
