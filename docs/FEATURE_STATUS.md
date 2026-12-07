# Feature status: Local AI Image Studio (Editor upgrade)

Developed by Moni Visual Pro. This file lists what the Editor really does. **Implemented** = works and was exercised in the automated tests; **Partial** = works with the stated limit; **Unavailable** = not built, shown in the UI as disabled with a reason (never as a working control).

## How this was verified
- `npm test` (Node unit/integration tests: maths, registry, encoders, depth, filters, catalog, downloads, etc.).
- Browser tests (Playwright driving the built app in Chromium): tools, menus, dialogs, panels, depth pipeline.
- **Not run in the build sandbox:** the Electron shell (file dialogs, IPC, protocol handler, real model import), real GPU use, and the real Depth Anything model. The depth pipeline was exercised with a tiny *synthetic* ONNX model (channel average) that only proves the mechanics (load, tensor shape, output handling, editing, export), not depth quality.

## Interface
| Area | Status | Notes |
|---|---|---|
| Menu bar File / Edit / Image / Layer / Select / Path / Filter / AI / View / Window / Help | Implemented | Every item is a registered command; a test fails if a menu id has no command. |
| File ▸ Open Recent, Save a Copy, Export As | Implemented | Recent list and export dialogs are in the desktop app (browser falls back to a download). |
| Edit ▸ Step Backward / Forward | Partial | Same as Undo / Redo (linear history). the standard non-linear stepping is not built. |
| Edit ▸ Stroke, Preferences | Implemented / Partial | Stroke draws on the selection edge. Preferences only holds the history-state limit. |
| Image ▸ Rotate 90/180, Rotate arbitrary, Flip, Canvas / Image size | Implemented | Whole-image rotate clears selections, paths and saved selections (they would no longer line up). |
| Image ▸ Color Mode / Bit Depth | Partial | Documents are RGB 8-bit sRGB only. The dialog says so; Grayscale conversion works. CMYK, Lab, 16/32-bit editing and ICC profiles are **unavailable**. |
| Image ▸ Metadata | Implemented | Title, author, copyright, description saved in the project file. |
| Filter ▸ Blur, Sharpen, Noise, Stylize, Color Effects, Distort | Implemented | Real pixel filters (noise, pixelate, emboss, find edges, sepia, solarize, vignette, ripple, twirl). Distort keeps transparency. |
| Filter ▸ AI Filters / Depth Effects | Implemented | Open the real AI / Depth panels. |
| View ▸ Snap, Selection Edges, Full Screen, Rulers, Grid, Guides | Implemented | Snap applies to marquee, crop, shape, text and straighten, to guides and (when shown) a 10 px grid. Rulers/grid hide while the view is rotated. |
| Window ▸ panels, Toggle Panels (Tab), Manage Panels, Save / Switch Workspace, Reset | Implemented | 15 dockable panels, two docks, 4 built-in workspaces + your own. |
| Window ▸ Arrange Documents | Unavailable | Documents are tabs; there is no floating-window mode. |
| Help ▸ Tool Reference, Shortcuts, Model Manager, Model Licenses, Environment Diagnostics, Documentation, About | Implemented | |
| Toolbar flyouts, tooltips, shortcut letters, Shift+letter cycling, tool finder | Implemented | |
| Toolbar re-ordering / customisation | Unavailable | The order is fixed. |
| Shortcut registry, conflict detection, searchable reference | Implemented | Win/mac labels are shown according to the platform; there is no manual profile switch. |
| Layers: all kinds, masks, clipping, 16 blend modes, effects, multi-select, search and kind filter | Implemented | |
| Channels (R/G/B view, saved selections as alpha channels) | Implemented | Individual-channel *editing* is Unavailable. |
| Paths, History (snapshots), Navigator, Histogram, Color, Swatches, Brushes, Masks, Adjustments, Export, Info | Implemented | Brush tips are round only; custom / texture tips are Unavailable. |
| Status bar: size, zoom, tool | Implemented | Colour-profile and GPU/CPU indicators are in Environment Diagnostics, not the status bar. |
| Side docks (v19) | Implemented | Drag the dock edge to resize (180–900 px, double-click resets, arrow keys nudge). The ▭ button under the tabs shows a second panel in the same dock with a draggable height divider. Drag a tab onto the other dock to move that panel. The tool strip on the far left stays one column wide. |

## Depth Map (Depth Anything V2)
| Item | Status | Notes |
|---|---|---|
| Model verification | Done | Official README: **Small 24.8M params, Apache-2.0**; **Base 97.5M and Large 335.3M, CC-BY-NC-4.0**; official checkpoints are PyTorch `.pth` files. Preprocessing (518 px long side, multiple of 14, ImageNet mean/std, output `predicted_depth`) taken from the published ONNX model card. |
| Small ONNX | Partial | Enabled, **import only**. The size and SHA-256 of an ONNX file could **not** be verified from the build environment, so no download URL, size or hash is hard-coded. You import a file; the app records its real size and SHA-256 and shows them in Model details. |
| Base / Large | Unavailable | Non-commercial licence: not enabled. |
| Model manager | Implemented | Import, details, licence/repository links, validate (loads the file and checks tensors), remove with confirmation. Pause/resume does not apply (no download). |
| Depth Map panel | Implemented | Input (visible picture / selected layer), device, precision (shown, fixed), quality (resolution), progress, cancel (takes effect after the current step; the model pass itself cannot be interrupted). |
| Device | Partial | CPU (WebAssembly) only. GPU / WebGPU is shown as not available in this build. |
| Output | Implemented | Raw output kept separate from the normalised copy (min-max, near = bright). Invert, black/white point, gamma, contrast, blur, edge-aware smoothing, histogram, side-by-side / before-after / false-colour views, edit undo and reset. |
| Export | Implemented | PNG 8-bit, **PNG 16-bit** (true 16-bit values of the edited map), TIFF 16-bit, false-colour PNG (viewing only), send to layers, save to gallery. Metadata: model, checkpoint SHA-256, date, normalisation, "relative, not metric". |
| EXR / float export | Unavailable | The pipeline is not float end-to-end in the editor. |
| Depth effects | Implemented | Depth blur, background / foreground blur, atmospheric haze, depth colour grade, depth mask (selection). Each previews on a smaller copy and applies as a **new layer** (or selection), so the original is untouched. |
| AI Create actions | Implemented | Open in Editor, Generate depth map, Send to depth effects, Create mask (opens Remove Background), Save as… (existing). |
| Metric depth | Unavailable | Values are relative only and are never presented as distances. |

## Environment diagnostics
Read-only report: window engine, WebAssembly/threads/WebGPU, graphics, OS, CPU, memory, disk space, model files, graphics card (desktop app). Recheck, Copy report, Show logs (last 200 console lines, kept in memory only), and a button to Environment settings for engine install/repair. Python / PyTorch / CUDA are **not used** by this app, so nothing of yours is touched. Automatic install/repair of those is Unavailable by design.

## Tools
Every tool in the toolbar is real. Unavailable tools remaining: 0.
Added in v19: Pattern stamp, Liquify, Perspective crop, Type mask.
Added in v21 (tool set aligned with the reference editor): Blur, Sharpen, Rectangle / Ellipse / Triangle / Polygon / Line / Custom shape (one Shape engine with presets), Freeform pen, Curvature pen, Vertical type, Vertical type mask, Art history brush, Mixer brush, Content-aware move, Frame, Slice, Slice select.
Not built: Artboard (needs layers nested inside several canvases and per-artboard export; a slice rectangle would be a misleading stand-in). Remove is the existing AI brush.

| Group | Tool | Key | Status | Note |
|---|---|---|---|---|
| Move | Move / Transform | V | implemented |  |
| Navigation | Hand (pan) | H | implemented |  |
| Navigation | Rotate view | R | implemented |  |
| Navigation | Zoom | Z | implemented |  |
| Marquee | Rectangular marquee | M | implemented |  |
| Marquee | Elliptical marquee | M | implemented |  |
| Marquee | Single row marquee | M | implemented |  |
| Marquee | Single column marquee | M | implemented |  |
| Lasso | Lasso | L | implemented |  |
| Lasso | Polygonal lasso | L | implemented |  |
| Lasso | Magnetic lasso | L | implemented | the upstream open-source editor's live-wire tracer: the path follows image edges to the pointer, with automatic fastening points (width and contrast set in the options bar). Unit-tested and browser-tested; not tested with a real pen/Electron build. |
| Object selection | Object selection (AI) | W | implemented |  |
| Object selection | Quick selection brush | W | implemented |  |
| Object selection | Magic wand | W | implemented |  |
| Crop | Crop | C | implemented |  |
| Crop | Straighten | C | implemented |  |
| Crop | Frame | C | implemented |  |
| Crop | Slice | C | implemented |  |
| Crop | Slice select | C | implemented |  |
| Crop | Perspective crop | C | implemented |  |
| Sampling | Eyedropper | I | implemented |  |
| Sampling | Color sampler | I | implemented |  |
| Sampling | Ruler | I | implemented |  |
| Sampling | Note | I | implemented |  |
| Sampling | Count | I | implemented |  |
| Retouching | Spot healing brush | J | partial | Classic edge-inward fill, not AI. Best for dust and small marks. For objects use the AI brush. |
| Retouching | Healing brush | J | implemented |  |
| Retouching | Patch | J | implemented |  |
| Retouching | Content-aware move | J | implemented | The refill is a classic neighbourhood fill: it works best on plain backgrounds. Use the AI Brush for complex scenes. |
| Retouching | Red eye | J | implemented |  |
| Painting | Brush | B | implemented |  |
| Painting | Pencil | B | implemented |  |
| Painting | Color replacement | B | implemented |  |
| Painting | Mixer brush | B | implemented |  |
| Tone & smudge | Dodge | O | implemented |  |
| Tone & smudge | Burn | O | implemented |  |
| Tone & smudge | Sponge | O | implemented |  |
| Tone & smudge | Blur | O | implemented |  |
| Tone & smudge | Sharpen | O | implemented |  |
| Tone & smudge | Smudge | O | implemented |  |
| Clone | Clone stamp | S | implemented |  |
| Clone | Pattern stamp | S | implemented |  |
| History | History brush | Y | implemented |  |
| History | Art history brush | Y | implemented |  |
| Erasing | Eraser | E | implemented |  |
| Erasing | Background eraser | E | implemented |  |
| Erasing | Magic eraser | E | implemented |  |
| Gradient & fill | Gradient | G | implemented |  |
| Gradient & fill | Paint bucket | G | implemented |  |
| Pen | Pen | P | implemented |  |
| Pen | Freeform pen | P | implemented |  |
| Pen | Curvature pen | P | implemented |  |
| Pen | Add anchor point | P | implemented |  |
| Pen | Delete anchor point | P | implemented |  |
| Pen | Convert point | P | implemented |  |
| Path selection | Path selection | A | implemented |  |
| Path selection | Direct selection | A | implemented |  |
| Type | Horizontal type | T | implemented |  |
| Type | Vertical type | T | implemented |  |
| Type | Vertical type mask | T | implemented |  |
| Type | Type mask | T | implemented |  |
| Shapes | Rectangle | U | implemented |  |
| Shapes | Ellipse | U | implemented |  |
| Shapes | Triangle | U | implemented |  |
| Shapes | Polygon | U | implemented |  |
| Shapes | Line | U | implemented |  |
| Shapes | Custom shape | U | implemented |  |
| AI brushes | Mask brush | K | implemented |  |
| AI brushes | AI brush (remove / edit) | K | implemented |  |
| Tone & smudge | Liquify (warp) | O | implemented |  |


## v21: tool-set alignment and themes
Built from a feature checklist of a public open-source editor (its README and docs were read; **no code, assets or names were copied**, everything here is written fresh in TypeScript).
- **Themes** (View ▸ Theme): Studio Navy (default), Dark Grey, Medium Grey, Light Grey. Stored in localStorage; the canvas surround follows the theme. Light Grey recolours the shared tokens; a few one-off dark overlays (lightbox, floating badges) stay dark by design.
- **New tools**: Blur, Sharpen, six shape tools, Freeform pen, Curvature pen, Vertical type (+ mask), Art history brush, Mixer brush, Content-aware move, Frame, Slice, Slice select.
- **Content-aware move** refills the hole with a classic neighbourhood fill (not AI): good on plain backgrounds, visibly soft on busy ones.
- **Frame**: a placeholder shape; clicking it asks for a picture, which is scaled to fill and clipped to the frame (uses the existing clipping-mask layer feature).
- **Slices** are saved in the project file, are not part of undo history, and are cleared when the canvas is resized, cropped or rotated. File ▸ Export Slices… writes one ZIP of PNGs (own small ZIP writer, checked against the system `unzip`).
- **Vertical text**: characters stacked upright, each text line is a new column to the left; rotation is ignored for vertical text.
- Not built: Artboard.
- **Not yet done from the parity plan**: the full 630-item menu catalogue (we have ~180 real menu items), the 16 non-destructive adjustment-layer types beyond those already present, extra layer-style types, PSD/PSB/TIFF-layer read/write, CMYK/Lab/16-bit documents. These are separate, large phases.

## Known limits
- Rotate View rotates the drawing only; rectangle/ellipse previews are still drawn axis-aligned while the view is rotated.
- Dense large documents use a lot of memory (every layer is a full bitmap).
- Depth quality on real photos, import of a real Depth Anything ONNX file, and Electron-only paths were not run in the build sandbox.

## v22: the upstream open-source editor ports (retouching and masking)

Credit: the upstream open-source editor (https://github.com/storytold/photocraft, MIT OR Apache-2.0). See NOTICES.md and Help > About. Re-implemented in TypeScript (single-threaded; not a copy of the Rust).

| Area | Status | Where |
|---|---|---|
| Healing brush: Poisson seamless clone (multigrid membrane) over the whole stroke | Implemented | photocraft/poisson.ts, retouchOps.ts |
| Patch tool: same seamless clone | Implemented | pixelTools.ts |
| Spot healing: Content-aware (PatchMatch/EM), Create texture (min-cut quilting), Proximity match | Implemented | photocraft/inpaint.ts |
| Content-aware move / fill use the PatchMatch fill | Implemented | retouch.ts |
| Clone Stamp and Healing brush: Clone Source panel (5 slots, W/H, rotation, flips, offset, linked ratio), Aligned, Sample current / all layers, overlay with blend | Implemented | photocraft/cloneSource.ts, Panels.tsx |
| Select and Mask (Ctrl+Alt+R): guided-filter radius, Smart radius, Smooth, Feather, Contrast, Shift edge, Decontaminate colours; selection or layer mask; live preview, Cancel restores | Implemented | photocraft/matting.ts, SelectMaskDialog.tsx |
| Clone Stamp Wrap (tile) option | Implemented (periodic sampling; with rotation/scale the seam is not perfectly periodic) | photocraft/cloneSource.ts |
| Refine Edge Brush (Add / Restore) in Select and Mask | Implemented | photocraft/matting.ts, SelectMaskDialog.tsx |
| Brush engine: tip, shape/scatter/transfer/colour dynamics, texture, smoothing, 8 procedural tips, 4 patterns, preset groups, Brush Settings panel | Implemented. Dual Brush, Wet Edges, Mixer brush, tilt projection and custom image tips are not ported | photocraft/brushEngine.ts, BrushSettingsPanel.tsx |
| Quick Selection (graph cut) | Ported: the Quick selection brush grows a stroke to the object edges (single-threaded, so very large images at full brush may pause during live preview) | |
| Magnetic lasso tracer | Ported (see Lasso table) | |

Tests: tests/photocraft-{poisson,inpaint,retouch,clone,matting,credits}.test.mjs, all in `npm test`.

## Adjustments, text panels, PSD, menu catalogue

| Area | Status | Where |
|---|---|---|
| Adjustment layers: Channel Mixer, Selective Color, Hue/Saturation (6 colour ranges, colorize, lightness), Black & White weights, plus the 13 earlier kinds | Implemented, editable, saved in projects | photocraft/adjustOps.ts, adjustKinds.ts, Panels.tsx |
| Auto Tone, Auto Contrast, Auto Color, Equalize (Image menu, destructive, respect the selection, undoable) | Implemented | photocraft/autoTone.ts |
| Color Lookup, Gradient Map, Shadows/Highlights, HDR Toning, Replace/Match Color, per-channel Levels/Curves | Not built | |
| Character panel (font, size, leading, tracking, colour, bold, italic, all caps) and Paragraph panel (align left/centre/right, direction, vertical, box width) | Implemented, edits the whole text layer | TextPanels.tsx |
| Per-character formatting, underline, small caps, baseline, justify, indents, paragraph spacing, OpenType features | Not built (listed as unavailable in the panels) | |
| PSD open and export (layers, groups, names, opacity, blend, visibility, clipping, masks, simple adjustment layers) | Implemented via ag-psd. Text and layer styles are written as pixels; adjustments without a PSD equivalent are skipped and reported. Tested only with files this app wrote | psd.ts, psdMap.ts |
| Other formats (TIFF, EXR, RAW, PDF import, GIF) | Not built | |
| Full menu catalogue (Help > Full Menu Catalogue) | 632 items listed; about 170 live, the rest shown as "not available yet". Counts are computed at run time from real commands | menuCatalog.ts, MenuCatalogDialog.tsx |

Tests: tests/photocraft-{quickselect,brush,edgebrush,adjust}.test.mjs, psd.test.mjs, menucatalog.test.mjs.

## Collapsible panels and mask properties

| Area | Status | Where |
|---|---|---|
| Every dock (and its stacked lower panel) collapses to its tab strip with a chevron or a double-click on the tab bar; remembered between sessions; Reset Panel Layout expands all | Implemented. Panel sections that use headers (Properties) were already collapsible | EditorPage.tsx, uiState.ts |
| Masks panel: add selection to / subtract from / intersect with the mask, mask from layer transparency, Select and Mask on the mask, plus the existing density, feather, grow/shrink, invert, apply, delete, view modes | Implemented | Panels.tsx, controller.ts |
| Density and feather as stored, non-destructive mask properties; mask linking; vector masks | Not built (density/feather are applied to the mask pixels when you release the slider) | |

## Batch: filters, layer operations, tone tools, file formats, type engine

Implemented (unit-tested and browser-tested in Chromium; Electron shell not run in this environment):
- **Filters** – 32 more filters (box/motion/radial/surface blur, median, dust & scratches, crystallize, pointillize, colour halftone, facet, oil paint, diffuse, wind, pinch, spherize, wave, zigzag, shear, polar coordinates, clouds, difference clouds, lens flare, high pass, maximum, minimum, offset …), each with a real dialog. `tests/filters2.test.mjs`.
- **Layer operations** – align and distribute, copy/paste/clear/hide layer style, rename, delete hidden, rasterize all, reverse order, mask toggle / hide selection / from transparency, remove black/white matte, defringe. `tests/matte.test.mjs`.
- **Tone tools** – Auto Tone/Contrast/Color, Equalize, Shadows/Highlights, Replace Color, Color Lookup (.cube; applied destructively). Adjustment layers now include Channel Mixer, Selective Color, Gradient Map (editable stops). `tests/tone.test.mjs`, `tests/autotone.test.mjs`.
- **File formats** – export BMP, TIFF, GIF (single frame, 256 colours), PDF (one flattened JPEG page); open TIFF. `tests/formats.test.mjs`.
- **Type engine** – justify, first-line / left / right indents, space before / after, underline, strikethrough, small caps in the shared text renderer and the Character / Paragraph panels. `tests/typeengine.test.mjs`.

Not available: per-character (mixed) formatting, super/subscript, baseline shift, horizontal/vertical scale, hyphenation, per-paragraph formatting; Edit ▸ Transform modes (scale/rotate/skew/distort/perspective/warp as separate commands); link layers, smart objects, artboards, vector masks, video layers; GIF animation; multi-page PDF.
Menu catalogue: 241 of 632 items are live commands.

## Batch: Edit ▸ Transform
Implemented: Scale…, Rotate… (numeric, non-destructive), Rotate 180°/90° CW/90° CCW, Flip Horizontal/Vertical, and pixel-resampling Skew…, Distort… (per-corner offsets), Perspective…, Warp… (Arc, Bulge, Flag presets with Bend). Resampled results are bilinear, the layer canvas grows as needed and the layer stays in place; text and shapes are rasterised; Undo restores. `tests/transformops.test.mjs` (10), browser check `tf.py` (11 steps).
Skew, Distort and Perspective are also interactive: choosing them shows handles on the canvas (corners for Distort and Perspective, edge midpoints for Skew), Enter or the Apply button commits, Esc or Cancel aborts; the numeric versions stay as “(numeric)…” commands. Perspective moves the opposite corner symmetrically.
Not available: free-form mesh Warp, Split Warp, Transform Again, Content-Aware Scale, Puppet Warp, Perspective Warp; these transforms are refused on layers that have a layer mask. Menu catalogue: 252 of 632 live.

## Batch: per-character text formatting and the upstream open-source editor v0.23.1 sync
Implemented: style tags inside the text – [b], [i], [u], [s], [color=#hex], [size=1.5] (multiplier) – drawn per run by the shared renderer (each run is measured and wrapped with its own font); the Character panel starts with a visual text box: select characters and press B, I, U, S, Colour or Size× and the text is shown styled (pressing again removes it); typing keeps the styles; the stored text uses the tags (`src/design/richText.ts`). Tags are not drawn and are ignored for script/direction detection. Size / leading / tracking preset menus. Type ▸ Paste Lorem Ipsum and Update All Text Layers. Menu catalogue synced with the upstream open-source editor v0.23.1 (665 rows).
Limits: styling is chosen in the panel's text box, not by selecting text on the canvas; a line's height follows the layer size, not the biggest run; no per-run font family or tracking; no super/subscript, baseline shift or scale; OpenType numerals and stylistic sets are not available.

## Batch: type on a path, Blend If, Select and Mask selection tools
Implemented (unit- and browser-tested in Chromium):
- **Type on a path** – Character panel ▸ Text on a path: Arc (bend), Circle, Wave (height), or the active Pen path; Start offset, Flip direction, alignment decides where the text sits on the curve. Text is placed character by character with the baseline on the curve (Arabic-script text word by word); text beyond the end of the path is clipped. All effects (stroke, shadow, glow, plate) follow the glyphs. `src/design/textPath.ts`, `tests/textpath.test.mjs` (6), `tests/typeengine.test.mjs`.
- **Blend If** – Layer ▸ Blend If…: Gray / Red / Green / Blue ranges for this layer and the underlying layer, with split points that fade; live preview, OK / Cancel / Reset, undoable. Applied in the compositor (layer styles included). `src/editor/blendIf.ts`, `tests/blendif.test.mjs` (10), browser `bi.py` (10 steps).
- **Select and Mask** – Select Subject, Invert and Clear selection inside the panel; the refinement restarts from the new selection.
Limits: Blend If is not written to or read from PSD files and is not applied to groups or adjustment layers; the full "Blending Options…" dialog (knockout, channels, advanced blending) is not built, so that catalogue row stays "not available"; type on a path is one line and presets do not re-fit when the layer width changes until you press them again; Select Subject needs a downloaded model and was not run here; the in-panel Quick Selection / Brush / Object tools of the upstream workspace are not duplicated (the toolbox tools remain usable while the panel is open).

## Batch: Edit with References (AI Editor ▸ AI ▸ Edit with References…, 2026-11-16)
- **Implemented** – card in the AI Tools dock: drop, paste or browse up to 10 pictures (numbered "image 1…10", reorder, remove), "Use current picture" adds the flattened canvas, quick prompts (swap the character, blend, place subject, copy style, change outfit, edit one image), instruction box, editing-model picker, Ctrl+Enter, progress/cancel. The result is added as a new layer. Uses the existing engine `edit` mode with FLUX.2 [klein] 4B / 4B Base (Apache-2.0).
- **Unavailable** – FLUX.3: no open weights and no public API yet (licence undisclosed), so it cannot run locally; the card says so. FLUX.2 [klein] 9B is non-commercial and is not in the model list.
- **Tested** – tests/refedit.test.mjs (9, logic) and a Playwright suite (18, drop zone, ordering, cap, presets, warnings, menu entry). The real generation (Electron + engine + downloaded model) was NOT run here.
- Upstream sync 2026-11-16: still the upstream open-source editor v0.23.1, licences unchanged; menu label "Artboard from Group" lost its ellipsis (applied).
- Update 2026-11-16 (later): limit raised from 4 to 10 pictures (FLUX.2 allows up to 10 in the BFL playground, 8 via API, per docs.bfl.ml). Each picture is sent smaller as the count grows (1536 px up to 4, 1024 up to 6, 768 beyond) and a memory warning shows above 4. Ten pictures locally is untested and may run out of memory; the Create page's Edit mode also accepts 10 now.

## Batch: more edit models + references in Create (2026-11-16, later)
- **Implemented** – model list gains **Qwen-Image Edit 2511** (Apache-2.0, Unsloth GGUF, Qwen2.5-VL text and vision encoders, Qwen-Image VAE; about 19 GB at Q4_K_M). Every model has its own picture limit (`maxRefs`): FLUX.2 [klein] 10, Qwen-Image Edit 3. Both the AI Editor card and Create ▸ Image to Image ▸ Edit by instruction use it: numbered pictures, reorder, remove, quick prompts (swap character, blend, place, style, outfit), "image N" mention check (now handles 10+), over-limit message that blocks Generate, memory warning above 4 pictures.
- **Why only FLUX before** – it was the only model in the list with an edit mode. Other models (Z-Image, SDXL, FLUX.1, Chroma, Ovis, MOSS) have no instruction/reference editing in the engine.
- **Not verified** – the Qwen file names for the diffusion GGUF, the VAE and `Qwen2.5-VL-7B-Instruct-UD-Q4_K_XL.gguf` were checked against Hugging Face pages; the vision-encoder file `mmproj-F16.gguf` in `unsloth/Qwen2.5-VL-7B-Instruct-GGUF` could not be listed from here. The downloader checks real file lists and will show a clear error if it is named differently. Qwen-Image Edit was never run (no GPU/engine here). Passing several references to the pinned engine for Qwen is assumed to work like FLUX (same `ref_images` request) but is untested; the sd.cpp docs show one reference per example, and Qwen's own limit is about 3.
- **Not added** – FLUX.3 (no weights/API), FLUX.2 klein 9B (non-commercial), Qwen-Image 2.1 (earlier removed as non-commercial).
- **Tests** – tests/refedit.test.mjs (11), catalog test updated to 10 models, Playwright: Create ▸ Image to Image with a mocked engine (15 checks incl. the request sent to the engine) and AI Editor (18 + 3 new checks).

## Fix: tabs lost their work, crashes (2026-11-16)
- **Cause 1** – Create, Thumbnail Creator, AI Editor and Batch were unmounted each time you changed tab, so typed text, chosen images, results and layouts were thrown away (the editor kept its documents but not its view).
- **Fix** – those four tabs now stay alive after their first visit (hidden, not destroyed; hidden tabs ignore the keyboard). Gallery, Models and Settings still reload on each visit.
- **Cause 2 (likely)** – undo history always kept 40 full-size steps, which can exhaust memory with big pictures. It now scales with the largest layer (1.5 GB budget; 40 steps for normal sizes, fewer for very large, never below 5).
- **Crash guard** – each tab has its own error screen with "Try again", so one tab's error no longer blanks the app. The Electron window restarts itself with a message if its page process dies.
- **Not solved** – if the page process really runs out of memory, the in-memory work of that run is still lost; there is no autosave/recovery of editor documents yet. Save projects (.lasproj) often. I could not reproduce your crashes here, so the memory cause is an inference, not a confirmed diagnosis.
- Tests: tests/history.test.mjs (5), Playwright keep-alive suite (11), all earlier suites still pass.

## Batch: Gallery strip, collapsible panels (2026-11-17)
- **AI Editor bottom dock** – the layer-thumbnail strip is replaced by a **Gallery strip** (your generated pictures, search box, refresh, "add image from your computer" tile). Click a picture to add it as a layer, or drag it onto the canvas (placed where you drop it) or onto the Layers panel. The Layers panel also accepts dropped image files. The dock folds down to its title bar (chevron or double-click). History / Actions stay on the right. Layers are still listed in the Layers panel.
- **classic panels** – every side panel is now a collapsible section: click a header to fold or unfold it, keep several open at once, drag a header to the other side to move it. The ☰ / ▦ button in each dock's title bar switches back to the old tab layout. Open/closed state is remembered. Opening a panel from a menu (Properties, Depth, AI cards…) unfolds its section.
- **Thumbnail Creator** – a Gallery strip under the canvas: click a picture, or drag it onto the canvas, to use it as the background. Your own files still go in through the Design panel's drop area.
- **Not done** – the Thumbnail Creator only has one background picture plus text layers, so a gallery picture replaces the background; it cannot add several picture layers there. No icon-only collapsed dock like the standard. I did not research the standard current UI online this time; the panel behaviour follows what I know of its collapsible panel groups.
- **Tests** – tests/dockstack.test.mjs (5), Playwright gallery/panels suite 23/23 (strip replaces thumbnails, click/drag to canvas with position, drop on Layers, search, collapse/expand/persist, tab mode switch, Thumbnail Creator gallery click and drop), all earlier browser suites re-run in tab mode and pass; the earlier keep-alive and reference suites pass. Electron shell with the real gallery was not run here (mocked gallery and images).

## Batch: two-column toolbar, grouped adjustments (2026-11-17, later)
- **Toolbar** – the » / « button at the top of the tool column switches between one column (default) and two columns (wider bar, same tools, groups with separators, flyouts open beside the bar). The choice is remembered.
- **Adjustments panel** – grouped like the standard: Tone (Brightness/Contrast, Levels, Curves, Exposure), Colour (Vibrance, Hue/Saturation, Color Balance, Black & White, Photo Filter, Channel Mixer, Desaturate), Special & creative (Invert, Posterize, Threshold, Gradient Map, Selective Color). Each group folds; each adjustment is an icon button; fold state is remembered. The Image menu lists the same groups with separators.
- **Research note** – the vendor help pages I could reach did not describe the panel layout or the toolbar toggle, so the grouping and the single/double-column behaviour follow what I know of classic editors, not a page I could check. Third-party icons and artwork are not used (open-source icons).
- **Not done** – no icon-only collapsed side docks, no classic adjustment presets; filter effects in the Filter menu are unchanged (already separated by section).
- **Tests** – Playwright toolbar/adjustment suite 19/19, dock/gallery 23/23 and all earlier suites re-run clean, tests/dockstack.test.mjs 7, tsc clean.

## Batch: Thumbnail Creator layout (2026-11-18)
- **Bigger canvas** – the stage no longer scrolls; the canvas takes all the free height and fits the window (it was small because it shared a scrolling column with the other controls).
- **Actions at the bottom** – hints, shape warning and Save to gallery / Export PNG / Export JPG / Upscale… now sit directly under the canvas, with the "Backgrounds – click to use" strip below them.
- **Gallery dock** – the Gallery is the last element at the bottom of the page, like the AI Editor's. Chevron or double-click on its bar folds it to a thin bar (the canvas then grows); the choice is remembered. Click a picture or drag it onto the canvas to use it as the background.
- **Not done** – a gallery picture still replaces the single background (no multi-picture layers there). If the status cards plus controls are taller than ~40% of the stage they scroll inside their own area.
- **Tests** – new Playwright suite dgal 15/15 (dock at page bottom, canvas ≥45% of window and ≥400 px, buttons between canvas and dock, collapse/expand/remember, reload, drop, 1280×720 fit); gal 23/23, keep 11/11, tbx 19/19, tests/dockstack.test.mjs 7, tests/design.test.mjs pass, tsc clean. Electron shell and real gallery not run here (mocked).
- **Upstream check** – the upstream open-source editor still v0.23.1 (Nov 12, 2026); nothing new to port.

## Batch: masking techniques and adjustment layers (2026-11-19)
**Implemented (browser-tested)**
- **Adjustment-layer masks work.** They were stored as 1x1 pixels (could not be painted). Adjustment-layer and group masks are now document-sized, paintable with the Mask brush, selection tools, Select and Mask; old 1x1 masks are stretched on first use; they shift correctly on canvas resize/crop.
- **Mask view menu is real.** It did nothing before. Now: Normal, Ignore mask, Mask only (grey), Red overlay on hidden, On black, On white (view only).
- **Stored mask Density and Feather** (Masks panel): kept on the layer, applied when drawn, painted mask untouched; Grow/shrink still edits the mask (undoable).
- **Vector masks** (Layer > Vector Mask and Masks panel): Reveal All, Hide All, Current Path (closed Pen shapes), Edit as path (back to Work Path), Enable/Disable, Rasterize, Delete. Shape lives in the layer's own pixel space so it moves/scales/rotates with the layer. Saved in .lasproj.
- **Luminosity masks** (Masks panel): lights / midtones / darks with threshold and softness, measured on the layer or on the picture below; "Make mask" or "Select only".
- **Clip adjustment to layer**: checkbox on every adjustment layer ("Affects only the layer below").
- **Clipping-mask bug fixed**: clipping masks were clipped to everything below instead of the nearest layer below, so did nothing over a full-size picture.
- **Color Lookup adjustment layer** (.cube): strength slider, replace table; tables are saved inside the project.
- **Fill layers**: Solid colour, Gradient (linear/radial, angle, scale, reverse, up to 8 stops with opacity) and Pattern (built-ins and custom patterns, scale); editable after creation, re-rendered on canvas resize. The catalogue items Layer > New Fill Layer > Gradient… / Pattern… used to create a plain colour fill; they now create the real thing.
- PSD export notes: vector masks and fill layers are baked to pixels, mask density/feather applied; Color Lookup layers are not written as PSD adjustment layers (reported in the export notes).

**Not built / unavailable** (this batch's earlier list; see the Nov 20 batch below for what has since been built): Mask All Objects (needs an object-segmentation model) and smart-filter masks (no smart filters).
**Tests run**: tests/fillmask.test.mjs 21 pass; menucatalog 3, refedit 11, history 5, dockstack 7 pass; Playwright (new, this batch): masks/clip/views 11/11, density/feather/vector/luminosity/fill/lookup 31/31, project round trip + panels 17/17; tsc clean; production build ok.
**Not re-run**: the earlier Playwright suites (their scripts were lost when the workspace was reset), so older browser behaviour is covered only by the unit tests above. Electron shell, real models, GPU, classic editors-made PSDs untested.
- Upstream check (Nov 19): the upstream open-source editor latest release still v0.23.1 (Nov 12); nothing new.

## Batch: black/white mask painting, link/unlink, vector-mask editing, PSD vector masks (2026-11-20)
**Implemented (browser-tested)**
- **classic mask painting.** Click the mask thumbnail in Layers (or tick "Paint on the mask" in the Masks panel / Layer > Paint on Layer Mask); the mask gets a highlight ring and Brush, Pencil, Eraser and Gradient now paint it with the foreground / background colour's brightness: black hides, white reveals, grey is partial. Eraser paints the background colour. X swaps and D resets the colours. Click the layer thumbnail (or Layer > Paint on Layer Pixels) to go back to the pixels. Shift+click the mask thumbnail switches the mask on/off. The Mask Brush has a new "Foreground colour" mode next to Hide / Reveal (default stays Hide).
- **Fill mask** with Black, White, Foreground or Background (Masks panel and Layer menu), limited to the selection when there is one.
- **Link / Unlink mask** (chain button in Layers, checkbox in Masks panel, Layer menu). Unlinked: the mask (raster and vector) keeps its document position while the layer moves; painting, fills, selections and Apply Mask all follow the mask's own position. Re-linking attaches the mask to the layer's current position. Limit: while unlinked, the layer is only visible inside the area the mask covers (outside it the layer is cut), and layer styles outside the mask area are cut too. Adjustment layers and groups are always in document space, so there is nothing to unlink.
- **Vector masks on groups** (and adjustment layers) in document space.
- **Edit vector mask on canvas**: Masks panel "Edit on canvas" / Layer > Vector Mask > Edit on Canvas shows the shape; Direct Selection and Pen edits update the mask live and are undoable. "Done editing" stops following.
- **PSD export/import of real vector masks** (ag-psd): written as PSD vector masks with Bezier paths, enabled/disabled and unlinked flags; hide-all and reveal-all survive; groups and adjustment layers too. Raster masks keep working as before. Layers are no longer baked when they have a vector mask.

**Not built / unavailable**
- **Mask All Objects** – needs an object-segmentation model; none is bundled, so it is not offered.
- **Smart-filter masks** – this editor has no smart filters (filters are applied destructively), so there is nothing to mask.
- PSD: fill layers are still written as pixels; classic editors boolean path operations other than "combine" and inverted vector masks are not imported (reported in the import notes); the paths are written non-zero fill. I could not open an exported file in other editors here, so compatibility is verified only by an ag-psd write/read round trip.

**Tests run**: unit: fillmask 21, psdpaths 6 (new, includes a real ag-psd write then read), psd 3, menucatalog 3, refedit 11, history 5, dockstack 7, pen, editor all pass. Playwright (Chromium): masks/clip/views 11/11, density/feather/vector/luminosity/fill/lookup 31/31, 17/17, new black-white painting 16/16, new link/unlink 13/13, new vector-mask canvas editing + PSD round trip 15/15. tsc clean, production build ok. Not run: full `npm test` (a pre-existing engine test aborts it), older browser suites that were lost, Electron shell, real models, GPU.
- Upstream check (Nov 20): the upstream open-source editor latest release still v0.23.1 (Nov 12); nothing new.

## Batch: gap fill (2026-11-20, later): typing on the canvas, Smart Filters, Mask All Objects
**Implemented (browser-tested)**
- **Type tool works like other layered editors.** Click = point text, drag = text box (width follows the drag), click on existing text (or double-click it with any tool, or Layer > Type > Edit Text) = edit in place. A real text box with a caret sits over the layer while typing (the layer is hidden meanwhile). Ctrl+Enter applies, Esc cancels (an empty new layer is discarded), clicking elsewhere applies. Ctrl+B/I/U style the selection (written as [b]/[i]/[u] runs) or the whole layer when nothing is selected; Ctrl+Shift+> / < change size; Alt+Left/Right tracking; Alt+Up/Down leading; Ctrl+Shift+L/C/R/J align; Ctrl+Shift+K all caps. The options bar has Font, Size, alignment, Bold and Italic and they act on the text being typed. One undo step per edit. Limits: the editor is an HTML text box, so line breaks can differ by a pixel or two from the final render; layer effects (shadow, stroke) and rotation are not shown while typing; vertical text still uses the Character panel box; no on-canvas selection of characters from the canvas after applying (double-click re-enters editing).
- **Smart Filters** (Masks panel > Smart filters, Layer > Smart Filters): "Convert for Smart Filters" on a picture/paint/text/shape layer; from then on Filter-menu commands (all built-in and registry filters) are stored as an editable stack instead of changing pixels: switch each filter off, change its settings live, reorder, remove, Disable all, Clear, Apply (flatten into pixels). A **filter mask** (Add all/none/from selection, paint black/white with the Brush while it is the target, fill, invert, delete; a selection at the time a filter is added becomes the mask) limits the whole stack. Saved in .lasproj, kept by undo/redo and duplicate. Limits: Adjustments (Levels, Curves...), Auto commands and geometry ops still change pixels; no per-filter masks or blending options; PSD export bakes the filtered result and says so; it is not a smart object (no embedded source, no Replace Contents).
- **Mask All Objects** (Masks panel, Layer > Mask All Objects): runs the local Segment Anything model over the active layer (6x6 grid of points, confident masks only, duplicates and nested parts dropped, at most 24), then creates a group with one layer per object, each with its own mask; the original layer is hidden; one undo step. The object-finding logic is tested in Node and the layer/mask/group creation in the browser, both with a stand-in model. **The real model was NOT run here** (downloads on first use in the desktop app; time per layer depends on your computer); quality on real photos is untested.

**Still not available**: classic editors smart objects; smart-filter blending options; vector (vertical) type editing on canvas.

**Tests run**: unit: smartfx 6 (new), objectfinder 5 (new), fillmask 21, psdpaths 6, psd 3, menucatalog 3 (updated: Link Layer Mask, Mask All Objects, Smart Filter items are now live), refedit 11, history 5, dockstack 7, typeengine 13, textpath 6, blendif 10, design all pass. Playwright (Chromium): on-canvas typing 25/25 (new), Smart Filters 25/25 (new), Mask All Objects 11/11 (new, stand-in model); earlier mask suites 11/11, 31/31, 17/17, 16/16, 13/13, 15/15 all still pass. tsc clean, build ok. Not run: full `npm test`, Electron, real models, GPU, classic editors.
- Fixed while testing: the picture cache did not notice smart-filter changes (filters seemed to do nothing until another edit); click-to-edit text lost focus to the canvas; text clicks missed text between letters (hit test now uses the text's bounding box).
- Upstream check (Nov 20): see Project doc.

## Batch: remaining tools (2026-11-21): Transform extras, Smart objects, Brush extras, Type extras
**Implemented (real, tested)**
- **Transform Again** (Edit > Transform > Again, Ctrl+Shift+T): repeats the last Scale, Rotate, Rotate 90/180, Flip, Skew, Distort, Perspective, Warp, Puppet Warp or Content-Aware Scale on the active layer (handle-based Skew/Distort/Perspective repeat as the same corner offsets). Free Transform itself is not repeatable.
- **Content-Aware Scale** (Edit menu, Ctrl+Alt+Shift+C): seam carving on the active layer (shrink and enlarge, width and height, Amount % = share done content-aware, the rest a plain stretch). A selection is protected. Limit: layers over 16 megapixels are refused; the protected area is not recorded when used on a smart object.
- **Puppet Warp** (Edit menu): click adds pins, drag a pin to bend, Alt+click removes, Rigid option, Enter applies, Esc cancels. Moving-least-squares warp; the canvas grows so nothing is clipped. Limit: no live preview while dragging (the bend appears on Apply), no mesh density/expansion options.
- **Smart objects** (Layer > Smart Objects, Masks/Properties panel): Convert to Smart Object (picture, paint, text, shape, group), Edit Contents (opens the original in its own tab; text and groups come back as real layers), Update Smart Object (sends the edit back), Replace Contents… (new picture is fitted into the old size and the recorded transforms run again), Reset Transform, Rasterize. Skew/Distort/Perspective/Warp/Puppet/Content-Aware Scale are recorded as steps and replayed; Scale/Rotate/Flip stay non-destructive layer transforms. Filters on a smart object are always Smart Filters. Painting tools and pixel commands (adjustment menu commands) are blocked with a message. Originals are saved inside .lasproj.
- **Brush extras** (Window > Brush Settings): Dual Brush (second tip as a stamp field over the page: tip, size, spacing, scatter, count, mode, depth), Wet Edges (edges build up, centre thins; amount), Define Brush Tip from Layer or Selection (dark/opaque paints; remembered across sessions). The Mixer brush tool already existed.
- **Type extras:** per-character Superscript, Subscript and Baseline shift (`[sup]` `[sub]` `[shift=n]` runs, Character panel buttons, Ctrl+Shift+= / Ctrl+Alt+Shift+= while typing); vertical text can now be edited on the canvas (double-click) in vertical writing mode.

**Not implemented / limits**
- Smart objects: no classic editors-compatible placed/linked objects, no multi-instance linking (a duplicate shares the original but an edit updates only the layer you sent it to), no smart-filter blending options, PSD export still bakes the pixels.
- Mesh warp / split warp, Perspective Warp, Liquify-style puppet meshes: not built.
- OpenType numerals and stylistic sets: not possible with the canvas text API; area type and type fill path not built; per-run font family/tracking and horizontal/vertical scale not built.
- Dual Brush does not follow pen dynamics of its own (no separate pressure curves for the second tip); Wet Edges is not applied to the Clone stamp.
- Vertical on-canvas typing uses browser vertical writing mode, so glyph spacing can differ slightly from the final render.

**Tests run:** unit seamcarve 10, smartobject 6, brushextras 9, runstyles 6 (all new), plus fillmask 21, menucatalog 3, psdpaths 6, smartfx 6, objectfinder 5, psd 3, refedit 11, history 5, dockstack 7, typeengine 13, textpath 6, blendif 10, transformops 10, photocraft-brush 21, photocraft-edgebrush 4, design all pass. Browser (Playwright, Chromium): transform extras 16/16, smart objects 19/19, brush Wet/Dual 7/7, custom tip 5/5, type extras 10/10 (new); earlier mask/typing/smart-filter suites mk 11, mk2 31, mk3 17, mk4 16, mk5 13, mk6 15, tx1 25, sf1 25, mao 11 all pass. tsc clean; build ok. Not run: full `npm test` (a pre-existing Vulkan fallback test aborts it), Electron, GPU, real AI models, classic editors.
**Noticed, not fixed:** React logs a dev-mode "Maximum update depth exceeded" warning when the editor tab opens (present without any of this batch's code; cause not traced).

## Batch: remaining tools, round 2 (2026-11-22): per-run tracking/font/scale, area type
**Implemented (real, tested)**
- **Per-character tracking, font and horizontal/vertical scale** (Character panel text box: select characters, pick Track, H%, V%, Font): stored as `[track=n]` (-100..500, thousandths of an em), `[hs=n]` / `[vs=n]` (10..500 %), `[font=id]` runs. The renderer measures and wraps with the scaled widths; a font id that is not in the font list is ignored (the layer font is used); per-run fonts are loaded before drawing. Tracking is not applied to Arabic-script text (it would break the joins). Scaled glyphs are scaled around the run's baseline start. The on-canvas editor shows tracking, font and scale; no keyboard shortcuts for them.
- **Area type** (Character panel > Area type): text wraps inside a closed shape: Ellipse, Triangle, Diamond, Hexagon, Rounded, or the active Pen path (3+ points). Each line gets the room the shape has at its height (narrowest of top/middle/bottom of the line); lines where the shape is too narrow stay empty; text that does not fit is hidden and the panel says so. Alignment, indents and justify work per line. "Box type" turns it off. Saved with the layer.

**Not implemented / limits**
- Area type: the shape cannot be edited after applying (press a preset or Pen shape again); not combined with text on a path or vertical text; no "type fill path" (text filling a shape with different sizes); hidden overflow is not shown with a classic overflow marker.
- Mesh warp: added 2026-11-24 (see below). Split warp and Perspective Warp: not built.
- OpenType numerals and stylistic sets: not possible with the canvas text API.

**Tests run:** unit runstyles 8 (2 new), areatype 6 (new), seamcarve 10, smartobject 6, typeengine 13, textpath 6, plus every other tests/*.test.mjs individually (no failures; the Vulkan engine test excluded as before). Browser (Chromium, dev server): per-run type 5/5, area type 7/7 (new); type extras 10/10, transform extras 16/16, smart objects 19/19, brush 7/7 and 5/5 still pass. tsc clean; build ok. Not run: full `npm test`, Electron, GPU, real AI models, classic editors.
- Upstream check (2026-11-22): the upstream open-source editor latest release still v0.23.1 (Nov 12), nothing new.

## Toolbar icons (2026-11-23)
Implemented: unique icon per tool, no-entry fallback replaced by a neutral dot, test `tests/toolicons.test.mjs`. Limits: icon choice is subjective; menu items still have no icons. See docs/IMPROVEMENT_ROADMAP.md.

## LoRA picker (2026-11-23)
Implemented: Create > Advanced > LoRA add-ons (add file, on/off, strength, remove, remembered; max 4), request validation in `electron/catalog.cjs` (`sanitizeLoras`). Unavailable/unverified: engine acceptance of the `lora` field in the pinned build and real generation with a LoRA (engine not run here); no compatibility check, no gallery metadata for LoRAs, no browsing/downloading LoRAs. Tests: tests/loras.test.mjs 6; Playwright (component mounted on the dev server) 10/10; tsc clean; build ok.

## Batch (2026-11-23): history, queue, PNG settings, design guides
Implemented: prompt history + favourites; generation queue with reorder/pause/resume; read settings from a PNG; design guides (safe margin, thirds). Limits: queue is not saved across restarts; PNG reader skips compressed text chunks; LoRAs are not stored in metadata; guides are generic (no platform zones).
Tests: new unit queue 7, pnginfo 4, guides 4 (plus loras 6, toolicons 3); all other tests/*.test.mjs pass individually (54 files; Vulkan engine test excluded); Playwright (Chromium, mocked engine): queue+history 17/17, PNG settings 5/5, guides 6/6, LoRA picker 10/10, toolbar icons 2/2, area type 7/7, per-run type 5/5, plus type extras 10/10, transform extras 16/16, smart objects 19/19, brush 7/7 and 5/5 re-run clean. tsc clean; build ok. Not run: full `npm test`, Electron, real engine/models/GPU, classic editors.
Upstream check (2026-11-23): the upstream open-source editor still v0.23.1 (Nov 12).

## Batch (2026-11-24): wildcards, Mesh Warp, brand kit
Implemented:
- **Wildcards** (Create): `{a|b|c}` picks one option, `__name__` picks a random line from your own list; editor for lists under the prompt; expanded when you press Generate (history keeps what you typed, the engine and gallery get the expanded prompt, a toast shows it); unknown list name stops with a clear message. Lists saved on this computer.
- **Mesh Warp** (Editor > Edit > "Transform: Mesh Warp"): n×n grid of control points (3-8, default 4) over the layer; drag points, Apply (one undo step "Mesh Warp"), Esc cancels. Built on the Puppet Warp engine; Puppet Warp unchanged.
- **Brand kit** (Thumbnail Creator > 2 · Text > Brand kit): up to 8 saved colours (click = solid fill on the selected text layer), a heading font (title layers) and a body font (other layers) applied to all text; saved on this computer.
Not built: true Perspective Warp (the classic one), live preview while dragging Mesh/Puppet points, brand logos/templates shared with Batch (kit only affects text layers in Thumbnail Creator), prompt enhancer (needs a local LLM).
Tests actually run: unit wildcards 8, brandkit 8 (new); tsc clean; production build OK; 66 of 67 `tests/*.test.*` files pass individually. The one failure, `tests/sdEngine.test.cjs` "resume completes the install", tries to start a downloaded engine binary that needs GLIBC 2.43, which this Linux sandbox does not have (environment, not changed code; the other cases in that file pass). Playwright (Chromium, mocked engine, dev server): wildcards 8/8, Mesh Warp 10/10, brand kit 10/10, and re-runs of LoRA 10/10, queue+history 17/17, PNG settings 5/5, guides 6/6, text frames 16/16, smart objects 19/19, area type 7/7, type 5/5 + 10/10, brushes 7/7 + 5/5; toolbar icons 2/2 on the production build. The brand-kit "apply fonts" check only confirms the action runs and reports; font-by-role logic is covered by the unit tests.
Upstream check (2026-11-24): the upstream open-source editor still v0.23.1 (Nov 12).

Wan 2.2 image-to-video (2026-11-24): **not built.** Checked the engine documentation (DeepWiki page for stable-diffusion.cpp's Wan models): Wan runs through `sd-cli -M vid_gen` (not the `sd-server` path this app uses), needs a start image (`-i`), the Wan 2.1 VAE, a UMT5 text encoder and, for I2V, a CLIP-vision model, with high-noise and low-noise GGUF files for A14B. I could not confirm the exact flag names, the output format, or that the pinned build master-929 handles it, and I have neither your Q6_K files nor a GPU here, so any screen would be untested guesswork. Your two ComfyUI workflows are not used by the app (they cannot be run by sd.cpp). Needed to build it for real: your GPU/VRAM, the file names of the models you have, and one test run on your machine.

## Batch (2026-11-25): style reference, SVG export, seamless tile, upscale in editor
See Project doc `claude/ui-redesign-v24.md` (Addendum Nov 25) for the full text. Summary: Create > Style reference (up to 3 pictures, prompt-wording based; not run on a real model); File > Export as SVG (shapes vector; pictures and text embedded as PNG; masks/layer styles/fill+adjustment layers not exported); Filter > Other > Make Seamless Tile (cross-fade method); AI > Upscale (tiled) in the editor (needs desktop app). Tests actually run: unit styleref 5, svgexport 8, seamless 5; Playwright style reference 6/6, SVG 5/5 (incl. render comparison with Chromium), seamless 5/5, upscale command 3/3; earlier suites re-run clean; 68 of 70 test files pass, the remaining failure is sdEngine (GLIBC, sandbox). Upstream: the upstream open-source editor v0.24.0-rc.1 (pre-release, Nov 23) not ported.
Wan 2.2 image-to-video: skipped by the owner on 2026-11-24.

## Batch (2026-11-26): queue saved, templates and print, brand logo, OCR check, structure reference, prompt helpers
Implemented (each has real tests, see below):
- **LoRA in metadata**: the LoRAs used are written into the PNG "parameters" text (`, LoRA: a:0.8|b:1`) and the gallery record; reading a PNG restores them (toast). PNG reader now also reads compressed text chunks (zTXt/iTXt).
- **Queue survives restart**: waiting jobs are saved and come back paused with a note. Limits: jobs that contain pictures are dropped on restart (pictures are not stored); no preview thumbnails.
- **Templates** (Thumbnail Creator > Template, 11 packs: YouTube, Instagram, poster, Arabic and Urdu samples). Applying one asks first because it replaces your layout.
- **Print**: 4 print formats (A-sizes) with bleed and crop marks; Export print PDF (RGB) and CMYK TIFF. CMYK is a plain mathematical conversion with NO colour profile, so it is not colour-managed; ask your printer. PDF verified with a real PDF reader (page size, TrimBox).
- **Brand logo**: logo image + corner + size in the brand kit, drawn on the design, and a "Use brand kit" option in Batch posters (Batch path is unit-tested and wired but was not run end to end).
- **Check spelling in the picture (OCR)** (Thumbnail Creator > "Let the AI draw it"): reads the finished picture with Tesseract (tesseract.js, offline, English/Arabic/Urdu data bundled) and compares with the requested words: found / close (shows what it read) / missing. Reliable for clear English only (95% confidence on the test image); Arabic partly (71%); Urdu poorly (42% on a Naskh-style test font). A recognition slip can look like a misspelling, so the panel says "look here", not "wrong". Packaging entries for electron-builder (`files`, `asarUnpack`) and NOTICES.md are added but a Windows/macOS installer could not be built here, so **packaged-app OCR is unverified**.
- **Structure reference** (Create > Structure reference, editing models only): the picture is turned into a black-on-white line drawing locally (Sobel edges) and sent as image 1 with "follow these lines" wording; can be combined with style pictures. Not ControlNet or a depth adapter; not run on a real model, layout is followed loosely.
- **Prompt helpers** (Create > Prompt helpers): look buttons (Photo, Cinematic, Illustration, Product, Poster) that append fixed phrases (not an AI rewrite; safe to press twice), and Layout boxes (left/centre/right/top/bottom) that add a "Layout:" sentence. This is the honest version of "prompt enhancer" and "regional prompts": wording only, no region masks, no local text model.
Not built: **live painting** (needs a few-step model run in a loop while painting; cannot be tested here); **seamless mode in the engine** (no verified tiling option in the sd-server request; the editor's Seamless filter is used instead); **face restore** (GFPGAN-family exports pull in NVIDIA StyleGAN2 and DFDNet components with non-commercial terms, and no runnable local model was verified); regional prompts with real masks; video (skipped by the owner); Qwen-Image 2.1 (dropped by the owner).
Tests actually run: tsc clean; production build OK; 75 of 76 `tests/*.test.*` files pass individually (new: ocrcheck 10, ocr 5 on real images, structureref 7, prompttools 9, print 7, templates 5, brandkit 12, seamless 5, svgexport 8, styleref 5; queue and pnginfo extended). The one failure is `tests/sdEngine.test.cjs` "resume completes the install" (downloaded engine needs a newer glibc than this sandbox; not related to the app code). Playwright (Chromium, mocked engine): up1 3, sr1 6, sv1 5, se1 5, qp1 7, tp1 12, lg1 11, lo1 10, qh1 17, pi1 5, gd1 6, wc1 8, mw1 10, bk1 10, tf2 16, so1 19, ar1 7, ty3 5, ty2 10, br2 7, br3 5, ic1 2, oc1 10, st1 7, ph1 7, all passing. A dev-mode React "Maximum update depth" warning is still unresolved (tests filter it).
Upstream check (2026-11-26): the upstream open-source editor v0.24.0-rc.2 (2026-11-25) is a pre-release; latest stable still v0.23.1. Not ported.

## Addendum (2026-11-28): colour-managed CMYK, Batch logo + upscale, seamless tile, regional prompts, live painting, OCR packaging check
Implemented (real tests below):
- **CMYK with a real colour profile**: Thumbnail Creator print export converts RGB to CMYK with Little CMS (lcms-wasm) and the bundled **FOGRA39L Coated** press profile, or any CMYK `.icc` the user chooses (non-CMYK files are refused with a message). The profile is embedded in the TIFF (tag 34675) and in the PDF (ICCBased, 4 channels). Intent: relative colorimetric with black point compensation; transparency is flattened onto white paper. "No profile" keeps the old basic formula (PDF stays RGB). Verified by reading the files back with PIL and poppler and by a production-build browser run. Limits: still no soft proofing, no PDF/X conformance or output-intent marking, and only a printer's proof confirms colour.
- **Batch brand logo, end to end**: a mocked Batch run saves a poster whose bottom-right contains the brand logo pixels, with a negative control (box unticked: no logo).
- **Batch image upscaling**: option "Upscale every result" (installed upscaler + 2x/4x/...) runs on each finished picture before export; blocked with a reason if no upscaler is installed. Tested with a mocked upscaler (right model, scale, item; the upscaled picture is what gets exported). Real upscaling not run here.
- **Seamless tile (gallery > Make seamless tile)**: the sd-server API has no tiling option (checked its documentation), so this uses image-to-image with a mask: roll the picture by half, repaint the cross where the old joins sit, blend, roll back, save as a new picture. Pixel maths tested (seam score drops more than 3x with a stand-in repainter); browser flow checks the exact request (rolled init picture, cross mask) and the saved result. Real model quality unverified; pictures over 2048 px are refused.
- **Regional prompts with real masks (gallery > Regional prompts...)**: draw up to 6 rectangles/ellipses, each with its own prompt; each is repainted through the existing region-fill path (mask, crop, feather), one model pass per area, rest of the picture untouched. Checked: masks, prompt order, per-area requests, final pixels inside/outside the shapes. Not one pass that understands all regions at once; real model behaviour unverified.
- **Live painting (AI > Live Painting...)**: a floating panel; after each pause in painting (0.9 s) a small flattened copy goes through image-to-image and the result shows in the panel (Add as layer / Keep). One pass at a time, strokes during a pass merge into one follow-up, only the newest result stays in the gallery unless kept. Honest limits: it is repeated image-to-image, not a real-time mode; speed depends on a fast model and GPU, not tested on real hardware.
- **OCR packaging check**: new tests/packaging.test.mjs verifies every runtime dependency of tesseract.js is in electron-builder `files`, that a folder holding only the packaged file set still runs OCR (English, Urdu+English), that removing a package breaks it, and the asar path rewrite. Not verified: Electron's own asar loader and a real installer build.
Not built: **face restore** (no verified runnable model: GFPGAN-family models mix Apache code with NVIDIA StyleGAN2 parts under non-commercial terms, CodeFormer is non-commercial; model downloads could not be tested here). Practical workaround that exists now: Regional prompts over a face with a prompt such as "detailed natural face". Also not built: engine-side tiling flag (not in the server API), video (skipped by the owner), Qwen-Image 2.1 (dropped by the owner).
Tests actually run: tsc clean; production build OK; 80 of 81 `tests/*.test.*` files pass individually (new: icc 9, seamlessmath 9, regions 7, liverunner 5, packaging 4; the one failure is `sdEngine.test.cjs`, a downloaded engine needing a newer glibc than this sandbox). Playwright (Chromium, mocked engine), all passing: up1 3, sr1 6, sv1 5, se1 5, qp1 7, tp1 12, lg1 11, lo1 10, qh1 17, pi1 5, gd1 6, wc1 8, mw1 10, bk1 10, tf2 16, so1 19, ar1 7, ty3 5, ty2 10, br2 7, br3 5, ic1 2, oc1 10, st1 7, ph1 7, cm1 10, bt1 8, sm1 8, rg1 12, lp1 13. Real generation, upscaling, Electron and GPU were not run.

## Addendum (2026-11-29): Hindi / Urdu / English on every model, accessibility audit, OCR clean-up, live-text SVG, queue pictures
**Can every model draw Hindi, Urdu and English text?** Not natively: image models are not reliable at spelling Devanagari or Arabic-script letters, and no model bundled with the app has been verified for them. What works for EVERY model is the app's own text engine: Hindi, Urdu, Arabic and English layers are drawn by the app (shaped, right-to-left where needed, perfectly spelled, editable) on top of the picture. In "Let the AI draw it" any layer with a non-Latin script is still drawn by the app; only pure-Latin layers go to the model.
- **Routing made visible** (Thumbnail Creator): a note names the scripts, the number of layers the app draws, and (in AI mode) how many English layers the model may draw. `src/design/textRouting.ts`.
- **Create page hint**: a prompt containing Devanagari/Arabic-script text shows how to get exact words (make the picture, then "Add text (poster / thumbnail)").
- **Hindi templates** (`yt-hindi`, `poster-hindi`) next to the Urdu/Arabic ones (13 packs). Devanagari font (Noto Sans Devanagari, Poppins Devanagari) was already bundled; the rendered poster was checked by eye for conjuncts.
- **Hindi OCR** (`@tesseract.js-data/hin`): language chosen from the text (`hin`, `hin+eng`, `hin+urd`). Verified on a rendered Hindi picture (conjuncts read back exactly). Limit: only tested on clean, large Noto lettering.
**Accessibility audit** (axe-core 4, WCAG 2 A/AA + best practice, run in Chromium on Create, Image to Image, Batch, Thumbnail Creator (both steps), AI Editor with a picture, Gallery, Models, Environment, every editor menu and 3 editor dialogs): started with real violations; now **0**. Fixed: unlabelled form controls (Field now ties its label to the control; sliders take the field name), wrong list/table/tab roles, menu-bar structure, document tabs (close button no longer nested in a tab), Zoom button name vs visible text, a missing page heading and landmark, white-on-cyan button (1.9:1 -> dark text 9.9:1), faint text on raised/hover/selected rows (#7389AD -> #8AA0C6, now >= 4.5:1 on every surface), dimmed (opacity) sections now `inert` instead of unreadable-but-focusable, keyboard-shortcut rows, focus ring forced visible (`!important` beats `focus:outline-none`), dialogs: `aria-modal`, focus moves in, Tab/Shift+Tab trapped, focus returned on close. Tests: `tests/a11y.test.mjs` (palette contrast + markup rules, no browser), `tests/a11y/axe-audit.py`, `tests/a11y/modal-keyboard.py`. **Not verified:** real screen readers (NVDA/VoiceOver/Narrator), forced-colours mode, text zoom/reflow at 200%, touch targets; axe finds roughly a third of possible problems.
**OCR accuracy** (`src/design/ocrPrep.ts`): when the first reading misses words, the app retries cleaned-up copies (median de-noise + levels, black/white, local threshold, flipped polarity) and keeps the best reading (shown as "Read from a cleaned-up copy"). Measured on degraded fixtures (`tests/fixtures/ocrdeg_*`): English noisy 5/7 -> 7/7 and 3/7 -> 7/7 words; Hindi noisy 2/5 -> 5/5 and 3/5 -> 5/5; busy light-on-texture background English unchanged 5/7, Hindi 2/5 -> 3/5; clean/small pictures unchanged. Never worse than the plain reading. Still not reliable: handwriting, curved text, Urdu Nastaliq (reads less well than Naskh), stylised display fonts.
**SVG live text** (`src/design/svgText.ts`, `svgFonts.ts`): plain text layers (solid colour, no outline/shadow/glow/plate/gradient/underline, not on a path/area/vertical) export as real `<text>` using the editor's own layout, with the bundled fonts embedded as data URIs. Checked by rendering the SVG in Chromium against the canvas: English, Hindi, Urdu (RTL) and rotated text differ in 0 pixels (`tests/browser/svg-live-text.py`). Everything else stays an embedded picture; the toast says how many text layers became live text and which non-bundled fonts must be installed. **Not verified** in Illustrator, Inkscape or Figma (only Chromium).
**Queue pictures** (`src/services/queueStore.ts`): queued jobs with start/reference/mask pictures are now kept in IndexedDB (they used to be dropped), come back paused, and each row shows 48 px thumbnails. Falls back to the picture-less local-storage copy if IndexedDB is blocked. Checked across a page reload in Chromium (`tests/browser/queue-persist.py`); not checked in the packaged Electron app.
Tests actually run: tsc clean; production build OK; 84 of 85 `tests/*.test.*` files pass individually (new: a11y 40+, textrouting 6, ocrprep 14, queuestore 5; svgexport 11, templates, ocrcheck, ocr extended; the one failure is `sdEngine.test.cjs`, the downloaded engine needs a newer glibc than this sandbox); axe audit 0 violations; Playwright suites 31/31 pass (30 earlier + script routing); browser scripts in `tests/browser/`.
Still not possible / not built: native Hindi/Urdu drawing by the models themselves (no verified model), face restore, video, Qwen 2.1; LoRA effect in the pinned engine unverified; no ControlNet/IP-Adapter; regional prompts are one pass per area; live painting speed depends on the model; PDF/X marking.

## Menu completion (2026-12-05): every catalogue item is live or "not planned"
**Catalogue:** 527 of 665 items are live; 138 are marked not planned with a reason (527 + 138 = 665). Measured from the app's own catalogue code. Details per phase: `docs/MENU_COMPLETION_PLAN.md`.
**Added in this stretch (all with tests):**
- **View and screen:** zoom 200 %, Fit Layers, pixel grid, screen modes, guides (new, layout, from shape, lock, clear), snap to picture edges, **snap to other layers**, Show/Extras toggles, Pattern and Pixel Art preview, Search (Ctrl+F).
- **Proofing (display only, exports unchanged):** Working CMYK, plates, gamut warning, custom ICC, protanopia and deuteranopia.
- **Workspaces and panels:** Pixel Art and Graphic and Web workspaces; Patterns, Shapes, Tool Presets, Gradients, Notes and Styles panels; Window > Tools and Options toggles.
- **Preferences:** Guides and Grid, Transparency, Performance, Interface (dark themes only), Workspace, Type, Cursors, History Log; Export/Import Presets, Purge Clipboard.
- **Image > Analysis > Select Data Points:** choose which columns the measurement log saves (stored on this computer).
- **File > Generate > Image Assets:** layers named like `logo.png`, `icon@2x.jpg`, `hero.png, hero@2x.png` are saved to one ZIP (PNG, JPG on white, WebP; `@Nx` scales 0.1 to 8).
- **Edit > Check Spelling:** English, text layers only, one word at a time with suggestions, "Add to my dictionary" (stored on this computer). Uses **nspell** (MIT) and **dictionary-en** (MIT AND BSD); both in NOTICES.md.
- **Type engine v2:** OpenType feature toggles, numeral styles, stylistic sets 01-20, anti-alias modes.
**Bug fixed:** Align and Distribute ignored real layer sizes (every layer was treated as a point), so Align Left/Right/Top/Bottom did nothing for layers of different sizes. Now measured from real bounds (scale and rotation included); browser test `snaplayers-phase5.py`.
**Catalogue correction:** Import > Notes and Preferences > Tools were wrongly counted live (name matched a panel toggle). Now guarded and listed as not planned.
**Tests actually run (2026-12-05):** `tsc --noEmit` clean; `npm run build` OK (the dictionary is a separate lazy chunk). Unit tests: 113 of 114 files in the `npm test` chain pass when run one by one; `sdEngine.test.cjs` fails in this sandbox because the system lacks GLIBC 2.43 for the downloaded engine (environment, not app code; note this also makes `npm test` stop at that file, so run the files individually here). Browser suites (`tests/browser/*.py`, 30 files, 399 numbered checks) all pass; `view-phase5.py` re-run after repairing a missing line in its repo copy (4 of 4). axe audit: 0 violations; modal keyboard checks pass.
**Not planned, new reasons:** Preset Manager, Color Settings, Assign Profile, Convert to Profile, Menus, Toolbar, AI Integrations, File Handling, Preferences Export, Units & Rulers, Preferences Tools, Select > Sky (needs a licensed sky model), Filter > Render > Flame.
**Limits:** Clear Slices cannot be undone; Lock Guides tested through its flag only; OpenType features do not apply to system fonts typed by name, and the uploaded-font path is not browser-tested; Anti-Alias also reshapes a text layer's shadow edge; spell-check is English only and Cancel discards the choices made so far; proof views are previews.

## Addendum 7 Dec 2026
- Menu catalogue now **534 working, 132 not planned = 666** (665 classic editors entries + this app's Edit > Preferences > Pen & Tablet…). Earlier counts in this file (527 / 138) are out of date.
- Help no longer has Tool Reference, Documentation or Menu Catalogue; Edit > Search finds every command and shows the reason for the unavailable ones; `docs/SOFTWARE_GUIDE.md/.pdf` replaces the documentation.
- Editor menus are real nested menus (up to three submenu levels); panels can float and detach into OS windows; pen pressure (size and opacity, curve, tilt, eraser end, test pad); Batch Prompt results grid with click-to-preview. Details and test numbers: `docs/NEXT_PHASES_PLAN.md`.
