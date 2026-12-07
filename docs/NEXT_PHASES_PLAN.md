# Next phases plan (2026-12-05): classic editor, Help clean-up, pen pressure, Batch grid, software guide

Status: PLAN ONLY. Nothing below is built yet. Standing rule still applies: no zip is sent until all phases are done, one by one.

## What the code has today (checked 2026-12-05)
- **Menus:** the editor already has the classic menu bar (File, Edit, Image, Layer, Type, Select, Filter, View, Window, Help) with sub-menus and sub-sub-menus. 527 of 665 items are live, 138 are marked "not planned".
- **Panels:** about 25 panels (`src/editor/panels.ts`) live in three fixed docks: left/right column "a" (Layers, Channels, Paths, Info, Navigator, Histogram), column "b" (Properties, Adjustments, Color, Swatches, Brushes, Patterns, ...), and a bottom dock. Panels can be hidden and moved between docks; each dock is a stack of collapsible sections or tabs. There is no icon-only collapsed dock, no free floating panel, no drag-to-dock, and Electron opens one window only (`setWindowOpenHandler` denies pop-ups).
- **Pen pressure:** partly there. `controller.pressureOf` reads `PointerEvent.pressure` and tilt for any non-mouse pointer, and the brush engine has a "pressure" switch (default off). Missing: pressure curves, pressure on size/opacity/flow for every tool, eraser end, smoothing from coalesced events, and a visible "pen detected" state.
- **Help menu:** "Tool Reference…" (`help-tool-reference`) and "Documentation…" (`help-docs`) exist as dialogs. The Menu Catalogue is a separate dialog (and Edit > Search opens it).
- **Batch Prompt:** its own top tab (`BatchPage.tsx`); results are a list of rows with a 64 x 48 px thumbnail. A full-screen `Lightbox` component already exists (used by the Gallery) and can be reused.

## Honest limits to agree first
1. **"100% copy of classic editors" cannot be literal.** I will copy the layout, panel behaviour, menu structure and workflow, but no third-party artwork, icons, names, trademarks or code. The palette stays the Studio Navy dark theme. the standard features that depend on its engine (16/32-bit, video, RAW, Vanishing Point...) stay "not planned".
2. **Research.** Vendor help pages were hard to reach in earlier sessions. I will research the The reference behaviour workspace (docks, panel groups, tab docking, floating panels, options bar, contextual task bar, workspaces, panel menus) first and write down what I could verify and what I am reproducing from general knowledge.
3. **No tablet here.** I can test pressure only with simulated pointer events. Real Wacom/Huion/XP-Pen behaviour on your computer will be unverified until you try it.

## Phase 1: classic AI Editor workspace (largest; about 2-3 weeks)
1. **Research and spec (2-3 days):** a short spec of the The reference behaviour workspace behaviour to match, with a checklist.
2. **Panel groups and docks:** panels become tabs inside groups; groups sit in dock columns (left and right) and the bottom dock; drag a tab to another group, to a column edge (new group) or out of the window (float).
3. **Collapse to icons:** a dock folds to a thin icon-only strip; click an icon to open the panel as a fly-out; double-click the title bar to expand/collapse (classic editors behaviour).
4. **Floating panels in the page:** drag a tab out of a dock; free-floating panel with title bar, resize, close, snap-to-dock. Saved in workspaces (the existing Workspace commands keep working and save floating positions).
5. **Detach to a real window (Electron):** recommended method: open a child window with `window.open` and render the panel into it with a React portal. Because the child shares the editor's JavaScript context, it keeps live state (layers, history) with no state syncing. Needs: allow the pop-up in `electron/main.cjs`, copy styles into the child, close children with the main window, remember positions. Alternative (a separate renderer per window with IPC state sync) is much harder; not recommended.
6. **Panel menus and options bar:** each panel gets its "≡" menu (classic), the options bar follows the active tool, and a contextual task bar sits under the canvas.
7. **Menu structure:** keep the existing categories and sub-sub-menus; check every menu against the classic editors structure and fix ordering, separators, shortcuts and missing submenu nesting.
8. **Tests:** unit tests for the dock layout model (drag, merge, split, collapse, serialise); browser tests for drag/drop, collapse, float, workspace save/restore, keyboard access; the axe audit must stay at 0; detach tested in Chromium with `window.open`, packaged Electron unverified.
Risks: drag/drop with touch and keyboard access; floating panels over the canvas must not steal pen input; detached windows on multi-monitor setups. The older tab/section layout stays as a fallback switch until the new one passes every existing suite.

## Phase 2: Help clean-up (small; 1 day)
- Remove Help > Tool Reference and Help > Documentation: menu rows, commands, dialogs, shortcuts, and the tests and text that mention them (the `toolRegistry` comment, catalogue aliases, Edit > Search hints).
- Remove the **Menu Catalogue dialog** after the remaining unplanned items are settled. **Decision needed:** 138 items are "not planned" (video, 16/32-bit, RAW, scripting, Select > Sky, ...). Either (a) build only the ones that are possible (Select > Sky needs a model with a verified licence; a few reduced versions are possible) and then remove the dialog, or (b) remove the dialog now and keep the not-planned list only in the docs. I need to check whether the menu bar itself reads the same catalogue data (I believe it does, so only the dialog goes, not the data).
- The "not planned" reasons must stay somewhere honest (docs) so no fake menu item appears.

## Phase 3: Pen-pressure drawing with a graphics tablet (about 1 week)
1. **Input layer:** use Pointer Events only (`pressure`, `tiltX/Y`, `twist`, `pointerType = pen`), read coalesced and predicted events for smooth strokes, set `touch-action: none`, handle pen eraser end and barrel buttons, ignore palm touch while the pen is near.
2. **Pressure dynamics:** Brush, Pencil, Eraser, Mixer, Clone, Healing, Dodge/Burn, Smudge and mask painting get pressure control of size, opacity and flow (on by default for a pen, off for a mouse), plus tilt for angle.
3. **Pressure curve:** a curve editor in Preferences (and per brush) with presets (soft, linear, firm); a live pressure meter in Brush Settings that shows the value coming from the pen.
4. **Pen status:** a small "Pen detected" indicator; a message when the browser reports pressure as always 0.5 (driver problem).
5. **Tests:** unit tests for the curve and dynamics maths; browser tests that send synthetic pen events with changing pressure and check stroke width/opacity along the stroke. **Real-tablet testing is on you:** please tell me your tablet model and operating system. On Windows, Chromium reads Windows Ink, so Wacom/Huion drivers need "Use Windows Ink" enabled; this goes in the guide.

## Phase 4: Batch Prompt results as a grid with preview (small; 1-2 days)
- Results become a responsive thumbnail grid with a size slider (small, medium, large), status badge per picture (queued, running, done, failed), and failed items shown with the reason.
- Click a picture to open the existing `Lightbox` (large preview, next/previous with arrows and keyboard, Esc to close, show prompt and seed, save/download, "send to editor"). Keyboard-accessible (Enter opens).
- Tests: unit test for grid sizing/state mapping; browser test with mocked results (grid count, click opens preview, arrows move, Esc closes); axe audit rerun.

## Phase 5: Software guide / prompt document (about 3-4 days, last, so it matches the final UI)
- **Question for you:** do you want (a) a user manual, (b) an "AI build prompt" (a specification someone could paste into an AI to rebuild the software), or (c) one document that serves as both? I plan (c): a single `.md` and a PDF made from it.
- **Contents:** purpose and architecture; every page (Create, Thumbnail Creator, AI Editor, Batch Prompt, Gallery, Models, Settings) and every button, tool, panel and menu group with what it does, why it exists and how it works; every model with its licence and size; poster/thumbnail text workflow (Hindi/Urdu/English routing); file formats; keyboard shortcuts; limits and "not planned" list; palette and branding rules.
- **Accuracy:** tool, command and model tables are generated from the code (tool registry, command registry, model list) so they cannot drift; explanations are written by hand. 
- **System requirements:** taken from what the code and model list state (Electron version, engine build, OS support in the packaging config, model file sizes) and clearly labelled "from the model list / not measured". I cannot measure real GPU speed or VRAM here, so I will not invent minimum specs: I will list "needed to run" (OS, CPU/GPU path the engine supports, disk, RAM guidance from model file sizes) and mark every figure as estimated or unverified.
- **Delivery:** `docs/SOFTWARE_GUIDE.md` plus `SOFTWARE_GUIDE.pdf`, checked by opening the PDF.

## Order, checkpoints and effort
Suggested order: 1, 2, 3, 4, 5 as you listed (Phase 2 and 4 are quick and could go first if you prefer wins early). After each phase: type check, build, all unit tests, all browser suites, axe audit, docs and Project docs updated, honest report. Final zip only after Phase 5.
Rough effort: Phase 1 two to three weeks, Phase 3 one week, Phases 2, 4 and 5 about a week together. These are estimates, not promises.

## Decisions (2026-12-05)
1. Phase 1: floating panels inside the window AND detach into real separate windows (portal method above).
2. Phase 2: build the possible "not planned" items first (reduced, honest versions; Select > Sky only after a model licence check), then remove the Menu Catalogue dialog. Items that stay impossible keep their reason in the docs.
3. Phase 5: a **User Guide for someone new to the software**: what they can achieve and which values to use (for example steps, CFG, sizes, strengths, text sizes, print bleed), with plain-language reasons. It also covers each button and tool, and the system needed to run. Not an AI build prompt.
4. Phase 3: still needed: tablet brand/model and operating system.

Waiting for your "start" before any building.

## Phase 1 status (2026-12-05): done, with limits
Built and tested: floating panels (drag out a tab or section header onto the canvas, "Float as a window" button, Window > Float Layers Panel), move and resize, double-click title to dock, close; **detach to a real window** (child window drawn by the editor, same live state; verified in Chromium with a pop-up, Electron handler added but not run here); icon-only docks (button on each dock, Window > Collapse Panels to Icons) with a fly-out panel; per-panel "≡" menu (float, dock, own window, move to the other column, collapse to icons, close); highlighted drop target while dragging a panel; saved workspaces keep floating windows; floating state survives reload (a detached OS window comes back as an in-page window).
Tests: `tests/floatpanels.test.mjs` (6), `tests/browser/float-phase1.py` (36 of 36), axe audit with the new states: 0 violations; older panel suites re-run clean (22, 11, 67).
Menu structure check: the menu bar already has the three-level classic editors structure (for example Type > OpenType > Stylistic Sets, Layer > Smart Objects > Stack Mode); no change needed.
Limits: The vendor help pages of the reference editor could not be read, so behaviour follows general knowledge; panels float one at a time (no tab groups inside a floating window, no snapping of windows to each other); double-click on a dock title still folds the dock (the icon strip has its own button); Electron's real window opening is unverified here; touch drag and keyboard-only floating are not built (menu buttons give a keyboard route).

## Phase 2 status (2026-12-06): done
**Removed:** Help > Tool Reference, Help > Documentation and Help > Full Menu Catalogue (menu rows, commands, dialogs and their code). Edit > Search (Ctrl+F) stays: it is now a plain Search dialog (live commands you can run; items that are not available appear in a separate "Not available in this app" list with the reason).
**Built from the "not planned" list (all tested):** Preferences > Units & Rulers (px, in, cm, mm, pt with a resolution setting; rulers redraw in the unit; does not change exports), View > Print Size (zoom for the chosen resolution on a 96 dpi screen), View > Snap To > Slices, Window > Workspace > Lock Workspace (panels cannot be dragged, floated or moved), File > Exit, Preferences > File Handling (recovery copy while there are unsaved changes: Off, 1, 5, 10 or 30 minutes; offered back when the app starts; removed after saving).
**Catalogue now:** 533 live, 132 not planned, 665 in total. The rest cannot be built honestly here: video (about 30 items), 16/32-bit and other colour modes, RAW/HDR/panorama and perspective engines, artboards (your decision is still open), linked smart objects, scripting, Windows-only or old-standard options, document windows side by side. Each keeps a written reason (shown in Search and in `src/editor/menuNotPlanned.ts`).
**Not built, still possible later:** Select > Sky (needs a sky model; the bundled Segment Anything model could be tried but I cannot test real model quality here), Export > Color Lookup Tables, Smart Filter blending options, selecting single guides.
Tests: `tests/units.test.mjs` (5), `tests/autosave.test.mjs` (4), `tests/browser/phase2-unplanned.py` (17 of 17), `tests/browser/autosave-phase2.py` (14 of 14), `tests/browser/search-phase2.py` (9 of 9), `tests/browser/preview-search-phase5.py` (6 of 6); menucatalog test passes; tsc clean.
Limits: the ruler labels themselves are canvas drawings (the maths is unit-tested and the ruler strip is checked to redraw, labels not read back); recovery copies are per computer and hold one picture (the one being edited); Exit only closes the window in a browser tab that the page did not open; Electron's quit path is unverified here.

## Phase 3 status: pen pressure (done in software, real tablet NOT tested)
Built (`src/editor/pressure.ts`, `PenTestDialog.tsx`, controller, `pixelTools.ts`, `ToolOptions.tsx`):
- Pressure curve (gamma 30-300, minimum 0-50 %), presets Soft / Linear / Firm, saved in preferences (`penGamma`, `penFloor`, `penEraserEnd`).
- Pressure -> size and -> opacity for Brush, Eraser, Clone Stamp (engine), and for Pencil, Dodge, Burn, Sponge, Smudge, Blur, Sharpen, Mixer, History / Art History brush, Colour Replacement, Background Eraser and mask painting. Healing / Spot Healing / Patch / Liquify do not use pressure.
- Opacity pressure builds up where dabs overlap (like the standard Opacity Jitter), so it is stated on the checkbox.
- Pen eraser end erases while the Brush is active (can be switched off); tilt and coalesced (high-rate) pen points are used.
- Edit > Preferences > Pen & Tablet… (also "Pen settings and test pad…" in Brush options): live readout of device type, raw and curved pressure, tilt, twist, eraser end, barrel button; warns when a pen always reports 0.5 (driver not in Windows Ink mode).
Tests: `tests/pressure.test.mjs` (12), `tests/browser/pen-phase3.py` (22, synthetic pen Pointer Events), axe audit (0 violations, includes the new dialog).
Limits: no physical tablet was available, so real Wacom / Huion / XP-Pen / Apple Pencil behaviour is untested; drivers that do not expose pressure through the OS (Windows Ink / libinput) show a flat 0.5 and cannot be fixed inside the app. Pressure is not used by Healing, Spot Healing, Patch and Liquify.

## Phase 1 correction (7 Dec): real nested menus
The first Phase 1 pass left the editor's top menu bar as one flat list per menu (Edit had 34 items); the classic tree existed only in the Search dialog. Fixed:
- `src/editor/menuTree.ts` builds menu -> submenu -> sub-submenu from the menu catalogue; `EXTRA_PLACEMENT` puts this app's own commands in sensible submenus (File > Export, Layer > Layer Mask, Window > Workspace ...). `MenuBar.tsx` renders it with side flyouts (fixed-position, never clipped), hover/click, arrow-key navigation, check items kept.
- Order: File, Edit, Image, Layer, Type, Select, Filter, AI, View, Window, Help. AI and Help stay the app's own flat menus.
- Not-built items are left out of the menus and stay in Edit > Search with their reason.
- Four floating-panel commands (collapse to icons, dock all floating, float / detach Layers) had no menu entry; now in Window > Workspace / Arrange.
- Tests: `tests/menutree.test.mjs` (8), `tests/browser/menutree-phase1b.py` (21, includes "every command from the old flat menus is still in a menu" and an axe run with a nested menu open).

## Phase 4 status: Batch Prompt grid (done)
The one-row-per-prompt list is gone. Every prompt is a grid cell (`src/batch/grid.ts`, `BatchPage.tsx`): picture or failure reason, number, status badge, editable prompt (title / subtitle in poster mode), remove, Add text / Edit in Design; filter All / Made / Failed, size slider (remembered), + Add, Run everything again, Clear list. Clicking a picture opens the existing viewer (arrow keys follow batch order, skipping failed / pending). Editing a finished cell sets it back to pending. Tests: `tests/batchgrid.test.mjs` (6), `tests/browser/batchgrid-phase4.py` (18, includes axe).

## Phase 5 status: User Guide (done)
`docs/SOFTWARE_GUIDE.md` and `docs/SOFTWARE_GUIDE.pdf` (39 pages): what you can make, system requirements, first ten minutes, values per model / size / strength / print format, every page and control, pen tablet setup, the editor (layout, docking, layers, tools, AI commands, helpers, saving, shortcuts), troubleshooting, limits; appendices A models, B tools, C menu commands + not-planned reasons, D licences. Rebuild with `docs/guide/build.sh` (needs pandoc + Playwright Chromium). Appendices are generated from `electron/imageModels.json`, `toolRegistry.ts` and the live menu tree. The PDF's first pages and sample pages were rendered and looked at; the text was checked against the code (this found and fixed two wrong claims: CMYK profile is bundled; Search is in Edit not Help).
Limits: hardware numbers are the app's data, not benchmarks; stable-diffusion.cpp's licence is not copied into NOTICES.md (engine is downloaded, not bundled).

## Final test results (7 Dec)
- `tsc --noEmit` clean; `npm run build` succeeds.
- Unit test files run one by one: 119 of 120 pass. `tests/sdEngine.test.cjs` fails only in this build machine (the engine binary needs a newer GLIBC than installed here); not a code result.
- Every file in `tests/browser/*.py` was run: all passed (filters-phase2 timed out once while the machine was busy and passed 61/61 when re-run alone). axe audit: 0 violations.
- Not tested: a physical pen tablet, Electron window opening / quit, macOS / Linux builds, real screen readers.
