import assert from 'node:assert/strict';
import fs from 'node:fs';
import { THEMES, DEFAULT_THEME, isThemeId, loadTheme } from '../src/theme.ts';
import { MENU_BAR } from '../src/editor/menuBar.ts';

assert.equal(DEFAULT_THEME, 'navy');
assert.equal(THEMES.length, 4);
assert.equal(loadTheme(), 'navy', 'no storage in Node → default');
assert.ok(isThemeId('darkgrey') && !isThemeId('photocraft'));
const css = fs.readFileSync(new URL('../src/index.css', import.meta.url), 'utf8');
for (const t of THEMES.filter(t => t.id !== 'navy')) assert.ok(css.includes(`html[data-theme='${t.id}']`), `css block for ${t.id}`);
const ids = MENU_BAR.flatMap(m => m.items).filter(i => i !== '-').map(i => i.id);
for (const t of THEMES) assert.ok(ids.includes(`view-theme-${t.id}`), `menu item for ${t.id}`);
// naming rule: no third-party product names in the UI-facing theme list
assert.ok(!THEMES.some(t => /photocraft|photoshop|adobe/i.test(t.name + t.note)));
console.log('theme tests passed');
