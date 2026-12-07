# Browser checks (Python Playwright)

These need a running dev server (`npx vite --port 4174`), `pip install playwright && playwright install chromium`, and use a mocked studio bridge (`tests/a11y/mock.js`), so no models or engine are required.

| Script | What it checks |
| --- | --- |
| `tests/a11y/axe-audit.py` | axe-core (WCAG 2 A/AA + best practice) on every page, editor menus and dialogs. Must report 0 violations. |
| `tests/a11y/modal-keyboard.py` | Dialog focus moves in, Tab/Shift+Tab stay inside, visible focus ring. |
| `tests/browser/svg-live-text.py` | Live-text SVG export renders identically to the canvas (English, Hindi, Urdu, rotated). |
| `tests/browser/script-routing.py` | Hindi/Urdu templates, "app draws this text" note, Create-page script hint. |
| `tests/browser/queue-persist.py` | Queue with pictures survives a restart (IndexedDB); thumbnails shown. |
| `tests/browser/*-phase3.py`, `*-phase4.py`, `*-phase5.py`, `opentype-phase6.py`, `filters-phase2.py`, `phase1-commands.py` | One script per menu-completion phase: each runs the new commands in the real editor (dialogs, undo, exports, canvas probes). Run them from `tests/browser`. Each prints `N / N` when everything passes. New in the last stretch: `datapoints-phase5.py`, `assets-phase5.py`, `spell-phase5.py`, `snaplayers-phase5.py` (also covers Align). |
| `tests/browser/pen-phase3.py` | Pen pressure with synthetic pen events: size/opacity, curve, eraser end, Pen settings dialog. |
| `tests/browser/batchgrid-phase4.py` | Batch Prompt grid: cells, filter, size, click to preview, old list gone, axe. |
| `tests/browser/menutree-phase1b.py` | Nested menus: submenus, keyboard, every old command still reachable, axe with a menu open. |

The unit tests (`npm test`) need none of this. `npm test` stops at the first failing file; `tests/sdEngine.test.cjs` needs a system C library new enough for the downloaded engine, so on an old system run the other files one by one.
