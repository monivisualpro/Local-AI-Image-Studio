// Accessibility regression checks that run without a browser: palette contrast, focus ring, and a few markup rules.
// The browser-level audit (axe-core on every page, menus and dialogs) is tests/a11y/axe-audit.py.
import fs from 'node:fs';
import assert from 'node:assert/strict';
const css = fs.readFileSync('src/index.css', 'utf8');
const tok = n => css.match(new RegExp(`--color-${n}:\\s*(#[0-9A-Fa-f]{6})`))[1];
const lum = h => { const [r, g, b] = [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255).map(c => c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
let n = 0; const ok = (name, cond, extra = '') => { assert.ok(cond, name + ' ' + extra); n++; };

// 1. Text colours reach WCAG AA (4.5:1) on every surface they are used on.
const surfaces = ['base', 'inset', 'panel', 'raised'];
for (const t of ['ink', 'dim', 'faint', 'accent', 'ok', 'warn', 'bad'])
  for (const s of surfaces) ok(`${t} on ${s}`, ratio(tok(t), tok(s)) >= 4.5, ratio(tok(t), tok(s)).toFixed(2));
ok('faint on raised-2 (hover)', ratio(tok('faint'), tok('raised-2')) >= 4.5, ratio(tok('faint'), tok('raised-2')).toFixed(2));
ok('dim on raised-2 (hover)', ratio(tok('dim'), tok('raised-2')) >= 4.5);
ok('ink on brand-selected rows', ratio(tok('ink'), '#163464') >= 4.5);
// Dark text on the cyan accent (the only readable pairing; white on cyan is 1.9:1)
ok('base text on accent', ratio(tok('base'), tok('accent')) >= 4.5);

// 2. Keyboard focus ring is always visible (important beats focus:outline-none utilities).
ok('focus ring rule', /:focus-visible\s*{[^}]*outline:[^;]*!important/.test(css));

// 3. Markup rules found by the audit.
const walk = d => fs.readdirSync(d, { withFileTypes: true }).flatMap(e => e.isDirectory() ? walk(d + '/' + e.name) : /\.tsx$/.test(e.name) ? [d + '/' + e.name] : []);
const files = walk('src'); const src = Object.fromEntries(files.map(f => [f, fs.readFileSync(f, 'utf8')]));
for (const [f, s] of Object.entries(src)) {
  ok(`${f}: no white text on the cyan accent`, !/bg-accent(?![/\w-])[^>]*text-white|text-white[^>]*bg-accent(?![/\w-])/.test(s));
  ok(`${f}: tables keep their native role`, !/<table[^>]*role="list"/.test(s));
}
ok('Field ties label to control', /htmlFor=\{controlId\}/.test(src['src/components/ui.tsx']));
ok('Slider is named', /type="range" aria-label=/.test(src['src/components/ui.tsx']));
ok('page has an h1', /<h1 className="sr-only">/.test(src['src/App.tsx']));
ok('nav landmark', /<nav aria-label="Section modes">/.test(src['src/App.tsx']));
ok('menubar items sit in role=none wrappers', /role="none" className="relative"/.test(src['src/components/editor/MenuBar.tsx']));
ok('zoom button name includes its visible text', /aria-label=\{`Zoom \$\{Math\.round/.test(src['src/components/editor/MenuBar.tsx']));
ok('inactive sections are inert', src['src/pages/DesignPage.tsx'].includes('inert: true'));
// Every icon-only <button> written with an inline <svg>/icon child but no text needs an aria-label or title: spot check the known ones.
ok('close-document button named', /aria-label=\{`Close \$\{t\.doc\.name\}`\}/.test(src['src/pages/EditorPage.tsx']));
console.log(`a11y: ${n} checks passed`);
