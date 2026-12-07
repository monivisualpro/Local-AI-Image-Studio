# Improvement roadmap (2026-11-22)

Scope: what to improve in the whole app (icons, UI, features) and which features other image tools have that ours lacks. Local/offline only, licences checked before any model is added.

How this was made: I read the source (Toolbar icons, model list `electron/imageModels.json`, engine catalog, pages) and fetched the Krita AI Diffusion README and InvokeAI's release page (v6.14.3, 2026-11-01). The comparison with classic editors/Firefly, Ideogram, Midjourney and Canva is from general knowledge, not re-checked today. Blog rankings of local models (VRAM figures) are rough and unverified.

## A. What we have (so gaps are fair)
- 10 local models: FLUX.2 klein 4B and Base, Qwen-Image Edit 2511, Z-Image Turbo and Base, SDXL, FLUX.1 schnell, Ovis-Image 7B, Chroma1-HD, MOSS-Image SFT. All Apache-2.0 except SDXL (OpenRAIL++-M, commercial allowed).
- Create, Thumbnail Creator, AI Editor (layers, masks, smart objects, 255+ menu commands live), Batch, Gallery, Models, Settings.
- Multi-reference edit (FLUX.2 up to 10, Qwen 3), inpaint, outpaint, generative fill, SAM object selection, background removal, depth, upscale dialog (Thumbnail Creator).

## B. Icons and UI: what to fix
Found by reading `Toolbar.tsx`:
1. **Same icon for different tools** (people cannot tell them apart in the toolbar): Spot Heal and Healing both Bandage; Straighten and Ruler both Ruler; Brush and Mixer both Brush; Pencil and Freeform Pen both Pencil; Slice and Pattern Stamp both Grid; Frame and Shape both Square; Slice Select and Direct Select both MousePointer; Horizontal and Vertical Type both Type; Type Mask and Vertical Type Mask both TextSelect; Blur and Sponge both Droplets; Sharpen and Pocket Crop both Scan; Curve Pen and Convert Point both Spline; History Brush and Art History both History; Move and the second move tool (`camove`) both Move. 14 pairs. Fix: distinct icons, or the same icon with a small corner badge.
2. **Missing icon falls back to a "no entry" icon**, which reads as "disabled". Replace the fallback with a neutral dot and add a test that every registered tool has its own icon.
3. **Icons are 17 px stroke icons from one set (lucide)**; menu items have no icons at all, so the 665-row catalogue is text only. Add icons to the top 40 commands and keep the rest text.
4. **Unavailable items**: 9 "Not available yet" notes and a large number of catalogue rows. Add a filter "Show only working" (default on) so the user is not shown dead entries.
5. ~~Light theme~~ dropped by the owner (2026-11-23); the dark palette `#080F1C` / `#247BFF` / `#36C8FF` stays the only theme. A compact density option is still open.
6. Keyboard-shortcut hints in tooltips for every tool; a first-run "tour" of the four tabs.
7. Accessibility: focus rings, screen-reader labels on icon-only buttons, minimum 4.5:1 text contrast in the dim/faint text colours (not measured yet).

## C. Features other tools have that we do not (ranked)
Effort: S = days, M = 1-2 weeks, L = a month or more. "Engine" = needs the local engine to support it (not verified for our pinned engine unless stated).

| # | Feature | Seen in | Why it matters here | Effort | Notes |
|---|---|---|---|---|---|
| 1 | **LoRA picker** (choose, stack, set strength, import file) | Krita AI, InvokeAI, ComfyUI | The engine call already accepts `loras` (`catalog.cjs`) but there is no screen for it; fastest win | S | Need LoRA compatibility per model family; per-LoRA licence note |
| 2 | **Job queue with cancel and preview** | Krita AI, InvokeAI | Generate several different prompts and keep working | M | Some queue code exists in StudioContext; check what is real |
| 3 | **Structure control (edges, depth, pose, line art) / ControlNet-style guidance** | Krita AI, InvokeAI | Poster layouts: keep a layout or a hand sketch while generating | L | Depends on engine and model support; we already compute depth locally |
| 4 | **Regional prompts** (different prompt per area) | Krita AI, InvokeAI (Flux.2 Dev, Anima) | Poster zones: headline area vs product area | L | Only some models support it upstream |
| 5 | **Style/IP reference (image prompt for style, not edit)** | Krita AI (IP-Adapter), InvokeAI (Krea-2 style transfer) | Brand look from one reference | M-L | Edit models (FLUX.2, Qwen) already take references; a separate "style" mode is mostly UI plus prompt wording |
| 6 | **Live painting** (result updates while you paint) | Krita AI | Fast iteration | L | Needs a few-step model (FLUX.2 klein 4B is the candidate) |
| 7 | **Tiled / big upscaling to 4K-8K without running out of memory** inside the editor and Create | Krita AI, InvokeAI | Posters at print size | M | Upscale dialog exists only in Thumbnail Creator |
| 8 | **Prompt history, favourites, wildcards, prompt enhancer (local LLM)** | InvokeAI, ComfyUI | Daily speed | S-M | Enhancer needs a local text model; verify licence |
| 9 | **Seamless tiling mode** (patterns, textures) | InvokeAI, SD tools | Backgrounds | S-M | Engine support not verified |
| 10 | **Video generation (text/image to video, short clips)** | InvokeAI (Wan 2.2) | Not needed for still YouTube thumbnails, which already work. Only for making moving clips; optional | L | Heavy VRAM; separate model downloads |
| 11 | **Editable vector layers** | InvokeAI 6.14.3 | We have shapes and paths already; export to SVG missing | M | Check SVG export |
| 12 | ~~Qwen-Image 2.1~~ | | | | Dropped by the owner (2026-11-23): not wanted (non-commercial licence) |
| 13 | **Face restore / face-aware tools** | many | Portraits | M | Licence of restore models varies (many are non-commercial) |
| 14 | **Metadata round trip** (drag a PNG back to recover prompt and settings) | InvokeAI, A1111 | Repeating good results | S | Check what the Gallery already stores |

### Poster and thumbnail specific (this Project's goal)
- Text-in-image checker: **built (2026-11-26)** with Tesseract OCR (Apache-2.0), offline. Reliable for English; Arabic/Urdu read poorly; packaged-app OCR unverified.
- Template packs (YouTube, Instagram, posters, A-sizes with bleed): **built (2026-11-26)**; print PDF with crop marks and a CMYK TIFF without a colour profile (not colour-managed).
- Brand kit (fonts, colours, logo) applied across Thumbnail Creator and Batch. Colours, fonts, **logo and a Batch option are built (2026-11-26)**; Batch use is unit-tested, not run end to end.
- Multilingual layout presets: **Arabic and Urdu sample templates built (2026-11-26)**.
- Layered export: keep generated text as live text layers rather than pixels (partly there via the text engine).

## D. Suggested order
1. Icon fixes (B1-B2) and "show only working" filter: 1-2 days, no risk.
2. LoRA picker (C1) and metadata round trip (C14).
3. Queue (C2) and prompt history/enhancer (C8).
4. Upscale everywhere (C7) and print templates.
5. Structure control (C3) and regional prompts (C4) after checking what the pinned engine supports (style reference C5 is done, 2026-11-25).
6. Live painting and video only if hardware allows.

## E. What I did not verify
- Whether the pinned engine supports ControlNet, IP-Adapter, regions or seamless tiling.
- Real-world quality or speed of any model on your hardware.
- Screen-reader behaviour (NVDA/VoiceOver/Narrator), forced-colours mode, 200% text zoom. (Contrast ratios and axe-core rules were checked 2026-11-29: 0 violations.)
- Competitor features beyond Krita AI and InvokeAI were not re-checked today.

## F. Status (updated 2026-11-25)
- Done: B1 and B2. Every toolbar tool now has its own icon (14 duplicate pairs fixed; 7 tools that showed the "no entry" sign now have icons); unknown tools get a neutral dot. Data lives in `src/components/editor/toolIconNames.ts`; `tests/toolicons.test.mjs` (3 tests) fails if a tool has no icon, shares an icon, or uses the no-entry sign. Browser check on the production build: toolbar renders icons, none is the no-entry sign. Not judged: whether each new icon is the best-looking choice (only that they are distinct); screenshot not reviewed by a designer.
- Done (2026-11-23, later): C1 LoRA picker (Create > Advanced > LoRA add-ons): add .safetensors/.gguf/.sft files from disk, switch on up to 4, strength -1..2, remove (file not deleted), saved between sessions; sent to the engine as `lora: [{path, multiplier}]`; the engine bridge refuses missing files, wrong extensions and more than 4 with a readable message. **Not verified:** that the pinned sd-server build (master-929) accepts that `lora` field and applies it, and whether a given LoRA matches the chosen model; I could not run the engine here. The screen says so. LoRAs are not yet recorded in the gallery metadata, and there is no LoRA download/browse, preview or per-model compatibility detection.
- Done (2026-11-23, later), all tested:
  - **Prompt history and favourites** (C8, part): Create page keeps the last 40 prompts (+ negative), star to keep (stars are never dropped), search, click to reuse, delete; stored on this computer only. **Not built here:** a local-LLM prompt enhancer (wildcards were added 2026-11-24, below).
  - **Generation queue** (C2): while a job runs, "Add to queue" keeps the job (up to 10); jobs run one after another, can be reordered or removed; a failure or cancel pauses the queue and keeps the jobs, "Resume" continues. Runs the same engine path as Generate. Limits: the queue lives in the open window only (lost when the app closes); no live preview thumbnails of queued jobs.
  - **Read settings from a PNG** (C14): fills prompt, negative, size, steps, CFG, sampler, seed (and picks the model if one with that name is installed) from the "parameters" text in a PNG made by this app or tools that use the same layout; clear message if none. Compressed text chunks are not read. LoRAs are not recorded in image metadata.
  - **Design guides** (poster/thumbnail): Thumbnail Creator > Guides: 5 % safe margin and/or rule-of-thirds overlay, preview only, never exported; remembered. The 5 % margin is a general rule of thumb, not a platform rule (YouTube/Instagram UI zones were not checked, so none are drawn).
  - B4 "show only working": the Menu catalogue already had a "Live only" checkbox (default off); left as is so coverage stays visible. B6/B7 for the toolbar already exist (tool tooltips with shortcut and hint, aria-labels, tool finder); not audited elsewhere.
- Done (2026-11-24): **Wildcards** (rest of C8 except the prompt enhancer), **Mesh Warp** (editor), **Brand kit** (colours + heading/body fonts for Thumbnail Creator text layers; not yet shared with Batch, no logo). See `docs/FEATURE_STATUS.md` for tests. Not built: Perspective Warp, live preview for warps.
- Done (2026-11-25): **C5 style reference** (prompt-wording based, edit-capable models only, not run on a real model), **C11 SVG export** (shapes vector; pictures and text embedded), **C9-style seamless tile** as an image filter (not an engine tiling mode), **C7** tiled upscale now also in the editor (AI menu).
- Video (C10), Wan 2.2 image-to-video: **not built**. Wan runs through the engine's separate `sd-cli -M vid_gen` command, not the `sd-server` path the app uses; flag names, output format and support in the pinned build were not confirmed, and I had no model files or GPU. Needs: your GPU/VRAM, your model file names, and one real test run.
- (Superseded in part by the 2026-11-26 lines below.) Not built (needs engine support I cannot verify here, a download, or is large): structure control/ControlNet-style guidance (C3), regional prompts (C4), live painting (C6), prompt enhancer (rest of C8), engine-side seamless tiling (C9), video (C10, skipped), face restore (C13), OCR text checker, brand logo/Batch sharing, CMYK/print export, light theme, menu-item icons (B3, B5).
- Done (2026-11-26): LoRA names in PNG metadata, compressed PNG text, queue saved across restarts (paused), templates and print/CMYK export, brand logo + Batch option, OCR spelling check, **C3 structure reference** (line drawing + wording; not ControlNet), **C4/C8 prompt helpers** (fixed look phrases and a layout-sentence builder; no region masks, no local text model). Details and real test counts: `docs/FEATURE_STATUS.md` (Batch 2026-11-26).
- Still not built: live painting (C6), engine-side seamless tiling (C9; the editor filter exists), face restore (C13: licence of common restore models is non-commercial in parts, no runnable model verified), regional prompts with real masks, video (C10, skipped by the owner), Qwen-Image 2.1 (C12, dropped by the owner).
- Done (2026-11-28): colour-managed CMYK (FOGRA39L or your own .icc, embedded in TIFF/PDF), Batch logo verified end to end, Batch upscaling, seamless tile via masked repaint (C9, no engine flag exists), regional prompts with masks (C4, one pass per area), live painting (C6, repeated image-to-image), OCR packaging check. Details: `docs/FEATURE_STATUS.md` (Addendum 2026-11-28).
- Still not built: face restore (C13; licences of common models are non-commercial in parts, no model could be verified), video (C10, skipped by the owner), Qwen-Image 2.1 (C12, dropped by the owner). Unverified in this sandbox: anything needing a real model, GPU, Electron or an installer.
- Done (2026-11-29): Hindi/Urdu/English on every model through the app's text engine (routing note, Hindi templates, Hindi OCR; the models themselves are NOT reliable at these scripts), accessibility audit (axe 0 violations, contrast fixed, dialogs trap focus), OCR clean-up retries (measured gains on noisy pictures only), live-text SVG export (matches canvas in Chromium), queue keeps pictures with thumbnails. Details: `docs/FEATURE_STATUS.md` (Addendum 2026-11-29).
- Remaining limits: see the end of that addendum. Unverified: real models/GPU/Electron/installer, screen readers, SVG in Illustrator/Inkscape/Figma.
- Done (2026-12-05): **Menu completion.** All 665 catalogue items are now live (527) or marked not planned with a reason (138). Phases 4, 5 and 6 finished: type styles, view and proofing, workspaces and panels, preferences, Image Assets, Select Data Points, Check Spelling (nspell + dictionary-en, MIT), OpenType features and anti-alias modes. Align/Distribute bug fixed. Remaining open choice: Select > Sky (needs a model with a verified licence). Details: `docs/MENU_COMPLETION_PLAN.md` and `docs/FEATURE_STATUS.md`.

## Addendum 7 Dec 2026
- Menu catalogue now **534 working, 132 not planned = 666** (665 classic editors entries + this app's Edit > Preferences > Pen & Tablet…). Earlier counts in this file (527 / 138) are out of date.
- Help no longer has Tool Reference, Documentation or Menu Catalogue; Edit > Search finds every command and shows the reason for the unavailable ones; `docs/SOFTWARE_GUIDE.md/.pdf` replaces the documentation.
- Editor menus are real nested menus (up to three submenu levels); panels can float and detach into OS windows; pen pressure (size and opacity, curve, tilt, eraser end, test pad); Batch Prompt results grid with click-to-preview. Details and test numbers: `docs/NEXT_PHASES_PLAN.md`.
