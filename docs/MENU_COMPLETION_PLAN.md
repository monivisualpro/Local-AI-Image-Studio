# Menu catalogue completion plan (2026-11-29)

Source of the numbers: the app's own Help > Menu Catalogue. On 2026-11-29 **277 of 665 items were live**; on 2026-12-05 **527 are live and 138 are marked not planned** (see the Phase 5 and 6 status below). The phase sections further down are the original plan.

## What the catalogue is, and how items get completed
The catalogue is only a list of menu names, order and shortcuts. An item is "live" only when the app has a real command behind it. So "importing" an item does not mean copying a menu entry: every item needs a real implementation. Three sources, in this order:
1. **Our own code**, using parts the app already has (layer model, selections, smart objects, filters, colour engine, depth map, Batch engine).
2. **Algorithms adapted from the upstream open-source editor (MIT OR Apache-2.0)** where it already implements the same thing: read its source for that item first, adapt it, keep its licence notice in NOTICES.md and in the file header (as done for the brush, matting and selection code).
3. **Permissive libraries** only when needed (each licence checked and added to NOTICES.md before use).
Every item ships with: a real command, a test that actually runs (unit test for logic, numeric test for filters, browser test for screens), and the catalogue flips to "live" automatically only when the command exists. Items I cannot do honestly stay marked, with the reason.

## Summary
| Phase | What | Items | Effort (my estimate) | Risk |
|---|---|---|---|---|
| Phase 1 | housekeeping and structure | 71 | about 1 week | Low |
| Phase 2 | filters | 28 | 1-2 weeks | Medium |
| Phase 3 | layers, shapes, smart objects, export, automation | 53 | 2-3 weeks | Medium to high (artboards, layer comps, linked smart objects, auto-align) |
| Phase 4 | type tools (non-engine) | 21 | 1 week | Low to medium |
| Phase 5 | workspace, view and preferences | 119 | 1-2 weeks | Low, but many items |
| Phase 6 | type engine v2 (OpenType, anti-alias) | 46 | 3-4 weeks | High |
| Decision | Items that cannot be honest here (see below) | 50 | - | - |

The six phases and the decision group add up to the 388 missing items. Effort is a rough estimate of working time with testing, not a promise; Phase 3 and Phase 6 can grow.

## Phase 1 status (2026-11-29): 28 of 71 done, 43 re-sorted
Catalogue live count went from 277 to 305 of 665. Real code: `src/editor/phase1Ops.ts` (pure, 12 Node tests in `tests/phase1ops.test.mjs`), `src/editor/commandsMore.ts` (the commands), Close All / Close Others hooks in `EditorPage.tsx`, Playwright check `tests/browser/phase1-commands.py` (29 checks, drives each command in the real editor and reads the result back).

**Done and working (28):** Close All, Close Others, Delete All Empty Layers, Flatten All Masks, File Info (opens Document Info), Toggle Last State, Fade, Find and Replace Text, Purge Undo / Histories / All, Crop (to selection), Trim, Reveal All, Duplicate (new tab), Apply Image, Calculations (result becomes a selection), Layer from Background, Copy CSS, Global Light, Scale Effects, Smart Objects > Rasterize, Select All Layers, Deselect Layers, Find Layers, Isolate Layers (second use restores), Focus Area, Transform Selection.

**Honest notes on these:** Purge All clears history and the remembered selection only (there is no separate clipboard store to clear). Apply Image / Calculations work in the whole-canvas size and need an unscaled layer. Focus Area is an edge-detail measure, not the standard model; it selects nothing on a smooth picture and says so. Copy CSS covers size, colour, opacity, corners, font size and alignment only. Fade works on the selected layer when the last step kept its size.

**Not done in Phase 1; moved so each has a real home (43):**
  - To Phase 3 (needs layer-model work, not just a command): Background from Layer, Artboard…, Artboard from Group, Artboard from Layers… (still pending your decision on Artboards), Frame from Layers, Create Layer (effects to layers), Flatten All Layer Effects, Disable Filter Mask, Blending Options (smart filter), Layer Content Options, Link Vector Mask, Link Layers, Select Linked Layers, New Smart Object via Copy, Update All Modified Content, Embed Linked, Embed All Linked, Convert to Linked…, Convert to Layers, Relink to File…, Export Contents…, Reveal in Finder, Rasterize (video layer row), Color Decontaminate…, Image Processor…, Statistics…, Variable Data Sets…, Open As…, Open as Smart Object…
  - To Phase 4: Select > Convert to Shape.
  - To Phase 5: Revert, Print…, Print One Copy, Notes…, Search…, Purge Clipboard, Paste Into, Paste Outside, Check Spelling…, Match Color…, Perspective Warp, Content-Aware Fill… (decision: a diffusion-based AI Fill already exists; it is not the patch-based classic editors algorithm), Select > Sky (needs a sky model; licence check first).
  - Not planned: Open EXR Parts… (EXR is not supported by the app's image pipeline).

## Phase 1: housekeeping and structure (71 items, about 1 week)
**What:** Wire up things the app already has the parts for (document list, layer model, smart objects, guides, selections). Small, pure logic, each with a unit test; browser check for the ones that change the screen.

**How:** Own code. No new libraries. Close All/Others, Revert, Layer from Background, Trim, Apply Image, Link Layers, Smart Object to layers, Find/Isolate Layers, Last Filter, Print, Purge, Fade, Paste Into, Find and Replace Text, Check Spelling (offline word list, licence to be verified).

**Risk:** Low. A few (Apply Image, Calculations, Check Spelling) need a small design decision each.

**Items:**
  - **File** (16): Open As…, Open as Smart Object…, Open EXR Parts…, Close All, Close Others, Revert, Image Processor…, Delete All Empty Layers, Flatten All Layer Effects, Flatten All Masks, Statistics…, Variable Data Sets…, Notes…, File Info…, Print…, Print One Copy
  - **Edit** (13): Toggle Last State, Fade…, Paste Into, Paste Outside, Search…, Check Spelling…, Find and Replace Text…, Content-Aware Fill…, Perspective Warp, Undo, Clipboard, Histories, All
  - **Image** (7): Match Color…, Crop, Trim…, Reveal All, Duplicate…, Apply Image…, Calculations…
  - **Layer** (27): Layer from Background…, Background from Layer, Artboard…, Artboard from Group, Artboard from Layers…, Frame from Layers, Copy CSS, Global Light…, Create Layer, Scale Effects…, Disable Filter Mask, Blending Options…, Layer Content Options…, Link Vector Mask, New Smart Object via Copy, Reveal in Finder, Update All Modified Content, Relink to File…, Export Contents…, Embed Linked, Embed All Linked, Convert to Linked…, Convert to Layers, Rasterize, Link Layers, Select Linked Layers, Color Decontaminate…
  - **Select** (8): Convert to Shape, All Layers, Deselect Layers, Find Layers, Isolate Layers, Focus Area…, Sky, Transform Selection

## Phase 2 status (2026-11-30): 27 of 28 done, 1 not planned
Catalogue live count: 305 to 334 of 665 (this phase and the Phase 1 leftovers it touched). Real code: `src/editor/filters3.ts` (pure pixel algorithms), `src/editor/liquify.ts` (displacement-field engine), `LiquifyDialog.tsx`, `FilterGalleryDialog.tsx`, registry entries in `filterRegistry.ts`, Last Filter in the controller. Tests: `tests/filters3.test.mjs` (24 numeric tests), `tests/liquify.test.mjs` (9), the existing `filters2.test.mjs` generic checks now cover every new filter at its limits, and `tests/browser/filters-phase2.py` (61 checks: each filter run through its real dialog on a real layer, changed pixels, undone; Last Filter; Displace; Liquify drag/Cancel/OK/undo; Gallery search/select/apply).

**Done and working (27):** Last Filter, Convert for Smart Filters (same as Convert to Smart Object), Filter Gallery, Lens Correction, Liquify, Lens Blur, Shape Blur, Smart Blur, Field Blur, Iris Blur, Tilt-Shift, Path Blur, Spin Blur, Displace, Fragment, Mezzotint, Picture Frame, Tree, Fibers, Lighting Effects, Sharpen Edges, Smart Sharpen, Extrude, Tiles, Trace Contour, Custom, HSB/HSL.

**Honest notes:**
  - **Blur Gallery (Field, Iris, Tilt-Shift, Spin, Path):** position, size and angle are sliders in the filter dialog. There are no draggable on-canvas pins and no several-pins-at-once. Path Blur follows a straight line at an angle you choose, not a drawn curve.
  - **Lens Blur:** one even blur over the layer with a highlight boost; it does not use a depth map.
  - **Lens Correction:** manual sliders only (distortion, vignette, red/blue fringe, perspective, straighten, scale). There is no camera or lens profile database, and edges are stretched, not filled.
  - **Liquify:** Forward Warp, Twirl, Pucker, Bloat, Reconstruct, Freeze/Thaw. You warp a reduced preview and OK applies the same warp to the full layer. No face-aware tools, no mesh view, no saving a mesh.
  - **Filter Gallery:** lists the 55 registry filters one at a time with live sliders on a reduced preview. It does not stack several effects, and the older built-in filters (Blur, Sharpen, Add Noise, and so on) stay in the Filter menu only.
  - **Lighting Effects:** one omni or spot light plus a relief made from the picture's brightness; not multiple lights or texture channels.
  - **Mezzotint, Tiles, Fibers, Tree** are seeded, so the same settings give the same picture.
  - **HSB/HSL** stores each channel in 8 bits, so a round trip can be off by up to about 4 levels.
  - **Smart Filters:** every new registry filter can be stored as a smart filter on a smart object like the existing ones.

**Not planned (1):** Filter > Render > Flame. the standard Flame draws along a path you provide; a real version needs the path-to-shape tools of Phase 3/4 and has little use for posters and thumbnails.

## Phase 2: filters (28 items, 1-2 weeks)
**What:** Real pixel algorithms, each with a numeric test (same style as the existing 75 filters) and a visual check.

**How:** Own implementations. Blur Gallery (Field, Iris, Tilt-Shift, Path, Spin) share one mask-driven blur; Lens Blur can use the depth map the app already computes; Smart Sharpen, Displace, Mezzotint, Tiles, Extrude, Trace Contour, Picture Frame, Fibers, Lighting Effects, Liquify (push/twirl/bloat on a mesh), Lens Correction (adjustable distortion sliders, no camera database). Flame and Tree are procedural art: built last, low value.

**Risk:** Medium. Liquify and Lighting Effects are the big ones. Lens Correction has no lens profile database, so it is manual only.

**Items:**
  - **Filter** (28): Last Filter, Convert for Smart Filters, Filter Gallery…, Lens Correction…, Liquify…, Lens Blur…, Shape Blur…, Smart Blur…, Field Blur…, Iris Blur…, Tilt-Shift…, Path Blur…, Spin Blur…, Displace…, Fragment, Mezzotint…, Flame…, Picture Frame…, Tree…, Fibers…, Lighting Effects…, Sharpen Edges, Smart Sharpen…, Extrude…, Tiles…, Trace Contour…, Custom…, HSB/HSL

## Phase 3: layers, shapes, smart objects, export, automation (53 items, 2-3 weeks)
**What:** The structural features. Each needs a model change plus save/load (.lasproj) and undo support.

**How:** Combine Shapes uses a boolean polygon library (polygon-clipping, MIT; to be checked and added to NOTICES). Stack Modes are per-pixel statistics over a layer stack (Mean, Median, Range, Variance, ...). Split Warp extends the mesh warp. Auto-Align/Auto-Blend Layers: feature matching on small previews, simple cases only. Artboards need a document-model change and are the riskiest item here. Batch, Image Processor, Fit Image, Contact Sheet, Crop and Straighten Photos, Conditional Mode Change reuse the Batch engine. Export: Layers to Files, Artboards to Files/PDF, Layer Comps. Measurement tools and Variables/Data Sets are small.

**Risk:** Medium to high (artboards, layer comps, linked smart objects, auto-align).

**Items:**
  - **File** (17): Image Assets, Place Linked…, Package…, Batch…, Crop and Straighten Photos, Contact Sheet II…, Conditional Mode Change…, Fit Image…, Lens Correction…, Export Preferences…, Save for Web (Legacy)…, Artboards to Files…, Artboards to PDF…, Layers to Files…, Layer Comps to Files…, Color Lookup Tables…, Data Sets as Files…
  - **Edit** (12): Split Warp Horizontally, Split Warp Vertically, Split Warp Crosswise, Remove Warp Split, Auto-Align Layers…, Auto-Blend Layers…, Define Custom Shape…, Preset Manager…, Export/Import Presets…, Color Settings…, Assign Profile…, Convert to Profile…
  - **Image** (10): Define…, Data Sets…, Apply Data Set…, Trap…, Set Measurement Scale…, Select Data Points…, Record Measurements, Ruler Tool, Count Tool, Place Scale Marker…
  - **Layer** (14): Entropy, Kurtosis, Mean, Range, Skewness, Standard Deviation, Summation, Variance, New Layer Based Slice, Unite Shapes, Subtract Front Shape, Unite Shapes at Overlap, Subtract Shapes at Overlap, Merge Shape Components

**Phase 3 status (2026-12-02): built and tested, not yet shipped.**
- **Live (new):** Stack Modes (11), Combine Shapes (4: Unite, Subtract Front, Unite at Overlap, Subtract at Overlap), Flatten All Layer Effects, Create Layer, Link/Unlink/Select Linked Layers, New Smart Object via Copy, Export Contents, Convert to Layers, Match Color, HDR Toning, Paste Into, Paste Outside, Define Custom Shape (+ Insert Custom Shape), Variables > Define, Data Sets, Apply Data Set, Data Sets as Files, Fit Image, Layers to Files, Image Processor, Batch (fixed steps, no recorded actions), Contact Sheet, Load Files into Stack, Statistics, Crop and Straighten Photos, Auto-Align Layers (shift only), Auto-Blend Layers (focus stacking), Mode > Bitmap / Duotone / Indexed Color (real pixel conversions; the document stays RGB), Ruler Tool, Count Tool, Set Measurement Scale, Record Measurements, Measurement Log (CSV), Place Scale Marker, Layer Comps (+ Layer Comps to Files), Print, Revert (desktop app), Color Decontaminate, Disable Filter Mask, Layer Content Options, New Layer Based Slice, Open as Smart Object, and aliases for Open As, Save for Web (Legacy), Export Preferences and Content-Aware Fill (the last one runs AI Generative Fill, which is a different method from the standard).
- **Not planned (66 items in the whole catalogue so far, each with its reason shown in the Menu catalogue):** video items, linked smart objects, Place Linked, Package, colour modes other than RGB 8-bit, Trap, Artboards (waiting for your decision), Split Warp x4, Perspective Warp, Vanishing Point / Adaptive Wide Angle / RAW Develop, Photomerge / Merge to HDR Pro, Create Droplet, Script Events Manager, Bridge Browse, WIA, Print One Copy, Exit, Paths to Illustrator, Color Lookup Tables export, Merge Shape Components, Background from Layer, Link Vector Mask, Smart Filter Blending Options.
- **Still open from this phase's list:** Image Assets (Generate) is not built yet, Select Data Points (no data-point concept) and Select > Sky (needs a model; licence check first) wait for decisions.
- **Catalogue count now:** 395 of 665 live (was 277 at the start of the menu-completion work).
- **Tests run:** unit tests colormatch 6, customshape 4, datasets 7, batchops 4, cropstraighten 4, autoalign 5, modeops 6, measure 6, layercomps 5, stackmodes, shapebool; Playwright suites color-phase3 14/14, datasets-phase3 11/11, batch-phase3 21/21, measure-phase3 13/13, extras-phase3 14/14, catalogue-phase3 5/5, layers-phase3 67/67. The whole-repo regression (all suites, build, axe) has not been re-run yet; it is planned for the end.
- **Limits:** Data sets and layer comps are saved with the project but adding or deleting them is not part of undo (applying them is). Auto-Align corrects shifts only, not rotation or scale. Batch and Image Processor use fixed steps. Revert only works in the desktop app.

## Phase 4: type tools (non-engine) (21 items, 1 week)
**What:** Things that work with the current canvas text engine.

**How:** Glyphs panel (character grid by script, helpful for Hindi/Urdu), Character and Paragraph Styles panels, Create Work Path / Convert to Shape (glyph outlines read from the bundled fonts, opentype.js, MIT, to be added), Convert to Paragraph/Point Text, Warp Text, Language options (default direction/shaping for Middle Eastern and South Asian text), Font Preview Size, default type styles, Replace/Resolve Missing Fonts.

**Risk:** Low to medium.

**Items:**
  - **Type** (21): Glyphs Panel, Character Styles Panel, Paragraph Styles Panel, Small, Medium, Large, Extra Large, Huge, Default Features, East Asian Features, Middle Eastern Features, Middle Eastern & South Asian Composer, Replace All Missing Fonts, Resolve Missing Fonts…, Load Default Type Styles, Save Default Type Styles, Create Work Path, Convert to Shape, Convert to Paragraph Text, Convert to Point Text, Warp Text…

## Phase 4 status (2026-12-03)

At the Phase 4 checkpoint 416 of 665 menu items were live and 70 were marked not planned (final numbers are in the Phase 5 and 6 status below).

Done: Warp Text (9 styles), Convert to Point/Paragraph Text, Create Work Path, Convert to Shape (text and selection), Character Styles, Paragraph Styles and Glyphs panels, Save/Load Default Type Styles (new text layers start from the saved default), Replace All / Resolve Missing Fonts, Font Preview Size (5 sizes).
Not planned: the 4 Language Options items (shaping and right-to-left layout are automatic).
Tests: `warptext`, `typestyles` unit tests; browser checks `tests/browser/type-phase4.py` (13) and `tests/browser/type-styles-phase4.py` (12).
Limits: text to path/shape is traced from the rendered pixels, not exact font outlines. Type styles live in this app's storage, not in the project. Missing-font detection only knows catalogue and uploaded fonts, not system fonts typed by name.
Moved to Phase 6: OpenType features, numerals, stylistic sets, anti-alias modes.

## Phase 5 and 6 status (2026-12-05): every item is live or marked not planned

Measured from the app's own catalogue code with a script that lists every row without a real command: **527 of 665 items are live. 138 are marked "not planned" with a written reason. 527 + 138 = 665, so nothing is left in "not built yet".** The 138 list is in `src/editor/menuNotPlanned.ts` and is shown in Help > Menu Catalogue.

Phase 5 done (view, workspace, preferences): zoom and fit commands, pixel grid, screen modes, guides (new, layout, from shape, lock, clear, snap to picture edges and to other layers), Show/Extras toggles, Pattern and Pixel Art preview, Search (Ctrl+F), proof setup and gamut warning (display only; exports unchanged), colour-blindness proofs, workspaces (Essentials, Photography, Painting, Pixel Art, Graphic and Web), panels for Patterns, Shapes, Tool Presets, Gradients, Notes and Styles, preferences pages (Guides and Grid, Transparency, Performance, Interface, Workspace, Type, Cursors, History Log), Export/Import Presets, Purge Clipboard, Select Data Points (choose which log columns are saved), Image Assets (layers named like `logo.png`, `icon@2x.jpg`, `hero.webp` saved to one ZIP), Check Spelling (English).
Phase 6 done (type engine v2): OpenType feature toggles (10), numeral styles (9), stylistic sets 01-20, anti-alias modes (none, sharp, crisp, strong, smooth).
New library: **nspell** (MIT) and **dictionary-en** (MIT AND BSD), both in NOTICES.md and `licenses/`. The 550 KB dictionary loads only when Check Spelling runs.
Bug fixed on the way: Align Left/Right/Top/Bottom and Distribute ignored real layer sizes (they treated every layer as a point), so differently sized layers did not move. Two catalogue rows (Import > Notes, Preferences > Tools) had been counted as live because their names matched a panel toggle; they are now correctly not planned.
Not planned (new reasons written): Preset Manager, Color Settings, Assign Profile, Convert to Profile, Menus, Toolbar, AI Integrations, File Handling, Preferences Export, Units & Rulers, Preferences Tools, Select > Sky, Filter > Render > Flame.
Select > Sky is the one item that could still be built: it needs a sky-segmentation model with a verified licence. Say so if you want it and I will check licences first.
Limits: proofing is a screen preview only; Clear Slices cannot be undone (slices are not in history); Lock Guides is tested through its flag, not by dragging; OpenType features work on bundled and uploaded fonts, not on system fonts typed by name, and the uploaded-font path is not browser-tested; Anti-Alias reshapes the whole text layer edge including its shadow; spell-check is English only and Cancel discards the choices made so far.

## Phase 5: workspace, view and preferences (119 items, 1-2 weeks)
**What:** The biggest group by count, but each item is small.

**How:** Guides, grid, snap, show/hide extras, screen modes (Electron full screen), Arrange (tile/cascade/2-up of open documents), Workspaces (saved dock layouts: Essentials, Photography, Painting, Pixel Art, Graphic and Web), panel toggles, preference pages (only pages with real settings: Interface, Units and Rulers, Guides/Grid, Performance, History, File Handling, Type, Cursors, Tools). Soft proofing (Proof Setup, Proof Colours, Gamut Warning, colour-blindness previews) is built on the colour engine already in the app (lcms-wasm, FOGRA39L). Pixel Aspect Ratio and Pixel Art Preview are display transforms.

**Risk:** Low, but many items. A preference page with nothing to set will be left out rather than faked.

**Items:**
  - **Edit** (14): Interface…, Workspace…, Tools…, History Log…, File Handling…, Export…, Performance…, Scratch Disks…, Cursors…, Transparency & Gamut…, Units & Rulers…, Guides, Grid & Slices…, Type…, Enhanced Controls…
  - **View** (63): Custom…, Working CMYK, Working Cyan Plate, Working Magenta Plate, Working Yellow Plate, Working Black Plate, Working CMY Plates, Legacy Macintosh RGB (Gamma 1.8), Internet Standard RGB (sRGB), Monitor RGB, Color Blindness - Protanopia-type, Color Blindness - Deuteranopia-type, Proof Colors, Gamut Warning, Custom Pixel Aspect Ratio…, Square, D1/DV NTSC (0.91), D1/DV PAL (1.09), D1/DV NTSC Widescreen (1.21), HDV 1080/DVCPRO HD 720 (1.33), D1/DV PAL Widescreen (1.46), DVCPRO HD 1080/HDV 1080 (1.5), Anamorphic 2:1 (2), Pixel Aspect Ratio Correction, Fit Layer(s) on Screen, Fit Artboard on Screen, 200%, Print Size, Flip Horizontal, Standard Screen Mode, Full Screen Mode With Menu Bar, Full Screen Mode, Extras, Layer Edges, Target Path, Canvas Guides, Artboard Guides, Count, Smart Guides, Slices, Notes, Pixel Grid, Brush Preview, Mesh, Edit Pins, All, Show Extras Options…, Slices, Document Bounds, All, Edit Selected Guides, Lock Guides, Clear Guides, Clear Selected Guides, Clear Selected Artboard Guides, Clear Canvas Guides, New Guide…, New Guide Layout…, New Guides From Shape, Lock Slices, Clear Slices, Pattern Preview, Pixel Art Preview
  - **Window** (42): Tile All Vertically, Tile All Horizontally, 2-up Vertical, 2-up Horizontal, 3-up Vertical, 3-up Horizontal, 3-up Stacked, 4-up, 6-up, Consolidate All to Tabs, Cascade, Tile, Float in Window, Float All in Windows, New Window, Match Zoom, Match Location, Match Rotation, Match All, Essentials, Photography, Painting, Pixel Art, Graphic and Web, Motion, Delete Workspace…, Lock Workspace, Actions, Character Styles, Glyphs, Gradients, Layer Comps, Measurement Log, Modifier Keys, Notes, Paragraph Styles, Patterns, Shapes, Styles, Tool Presets, Options, Tools

## Phase 6: type engine v2 (OpenType, anti-alias) (46 items, 3-4 weeks)
**What:** These cannot be done with the browser canvas text API (it has no control of OpenType features, stylistic sets, numerals or anti-aliasing mode). They need our own text shaper.

**How:** Add HarfBuzz compiled to WebAssembly (harfbuzzjs, MIT) and draw text from glyph outlines. That gives ligatures, stylistic sets, numeral styles, fractions, ordinals, swash, and correct Hindi/Urdu shaping under our control. Anti-Alias modes then become real settings of our own renderer. It is a rewrite of the drawing core of text; every existing text test must keep passing, and SVG/PSD/OCR must be re-checked.

**Risk:** High. Biggest single risk; do it last, behind a switch until the old and new renderers give matching results.

**Items:**
  - **Type** (46): None, Sharp, Crisp, Strong, Smooth, Windows LCD, Windows, Standard Ligatures, Contextual Alternates, Discretionary Ligatures, Swash, Oldstyle, Stylistic Alternates, Titling Alternates, Ornaments, Ordinals, Fractions, Default, Lining, Oldstyle, Proportional, Tabular, Proportional Lining, Tabular Lining, Proportional Oldstyle, Tabular Oldstyle, Set 1, Set 2, Set 3, Set 4, Set 5, Set 6, Set 7, Set 8, Set 9, Set 10, Set 11, Set 12, Set 13, Set 14, Set 15, Set 16, Set 17, Set 18, Set 19, Set 20

## Items that cannot honestly be "working" in this app (50)
I recommend relabelling these in the catalogue as **"not planned"** (with the reason) instead of "not available yet", unless you decide otherwise. Your call for each group:

- **Video and timeline** (19): Video generation was skipped by you; video layers, frames and Render Video need a timeline engine and a video encoder. Option: build only a short animated GIF/frames export later.
  - Render Video…, Video Frames to Layers…, Video Cache, New Blank Video Layer, New Video Layer from File…, Insert Blank Frame, Duplicate Frame, Delete Frame, Replace Footage…, Interpret Footage…, Show Altered Video, Restore Frame, Restore All Frames, Reload Frame, Rasterize, Video, De-Interlace…, NTSC Colors, Timeline
- **Colour modes and 16/32-bit** (12): The editor works on 8-bit RGB canvases. 16/32-bit needs a float pipeline for the whole app (rewrite). Bitmap, Indexed and Duotone could be offered as one-way pixel conversions (document stays RGB) if you want them; Lab, Multichannel and true CMYK/16-bit documents would not be real.
  - Bitmap, Duotone, Indexed Color, RGB Color, CMYK Color, Lab Color, Multichannel, 8 Bits/Channel, 16 Bits/Channel, 32 Bits/Channel, Color Table…, 32-bit Preview Options…
- **OS, scripting and proprietary formats** (12): Droplets, scanner (WIA), script events, vector-editor paths, plug-in loading, menu/toolbar editors and third-party AI integrations belong to another product's ecosystem, or would run foreign code. Exit and Browse are trivial and can be done if you want them.
  - Paths to Illustrator…, Create Droplet…, Script Events Manager…, Load Files into Stack…, Browse…, WIA Support…, Exit, Migrate Presets, Menus…, Toolbar…, AI Integrations…, Plugins…
- **RAW, HDR, panorama, perspective tools** (7): Each is a separate large engine: RAW decoding (LibRaw has GPL/LGPL licence questions), HDR merge, panorama stitching, Vanishing Point and Adaptive Wide Angle. Quality would not match the originals; they can be revisited one by one after Phase 6 if you need them.
  - Merge to HDR Pro…, Photomerge…, RAW Defaults…, HDR Toning…, RAW Develop Filter…, Adaptive Wide Angle…, Vanishing Point…

## Order and checkpoints
Order: 1, 2, 3, 4, 5, 6, then decisions. After each phase: full test run (unit, browser, accessibility audit), catalogue count updated from the running app, FEATURE_STATUS, roadmap and Project docs updated, and a zip delivered with an honest report. Expected end state if all phases succeed: about 615 of 665 live; the rest "not planned" with a stated reason.

## What I need from you
1. Confirm the order (or say which phase first: for posters and thumbnails I suggest 2 and 4 early).
2. Decide the four "cannot be honest" groups: keep as not planned, or build a reduced version.
3. Artboards (Phase 3) change the document model: confirm you want them.

## Addendum 7 Dec 2026
- Menu catalogue now **534 working, 132 not planned = 666** (665 classic editors entries + this app's Edit > Preferences > Pen & Tablet…). Earlier counts in this file (527 / 138) are out of date.
- Help no longer has Tool Reference, Documentation or Menu Catalogue; Edit > Search finds every command and shows the reason for the unavailable ones; `docs/SOFTWARE_GUIDE.md/.pdf` replaces the documentation.
- Editor menus are real nested menus (up to three submenu levels); panels can float and detach into OS windows; pen pressure (size and opacity, curve, tilt, eraser end, test pad); Batch Prompt results grid with click-to-preview. Details and test numbers: `docs/NEXT_PHASES_PLAN.md`.
