# Local AI Image Studio

A private, standalone **text-to-image** and **image-to-image** generator for your own PC.
Everything runs locally: prompts and images never leave your computer. Powered by
[stable-diffusion.cpp](https://github.com/leejet/stable-diffusion.cpp) - one small native engine,
**no Python, no PyTorch, no ComfyUI** to install.

## Quick start

```bash
npm install --legacy-peer-deps
npm run electron:dev        # Windows: double-click START-WINDOWS.bat
```

1. **Settings -> Install engine.** A small one-time download. The right build for your PC is picked
   automatically (NVIDIA CUDA 12 / Vulkan for NVIDIA, AMD, Intel / CPU / Apple Metal) and verified.
2. **Models -> Download** a model. A great first choice is **FLUX.2 [klein] 4B**.
3. **Create** -> write a prompt -> **Generate**.

## What you can do

| | |
|---|---|
| **Text -> Image** | Prompt, size presets, steps, guidance, sampler, seed, 1-4 images at once |
| **Image -> Image: Restyle** | Drop a picture; *Strength* sets how much the AI may change it |
| **Image -> Image: Edit by instruction** | "make it night", "replace the sky"; combine up to 4 reference images (FLUX.2 klein) |
| **Gallery** | Search, favourites, reuse any image's settings, use it as a new input, save, delete |
| **Editor (layers)** | classic layers, masks, brushes, AI object selection, background removal, AI remove/replace, compositing (see below) |
| **Open any old image** | Generation settings are embedded in every PNG |

## Poster & Thumbnail designer (new)

Header tab -> **Thumbnail Creator**. Text-to-Image and Image-to-Image on the Create page are unchanged.

1. **Design**: pick a format (YouTube thumbnail, posters 2:3 / 3:4 / A4, Instagram, Story, X / Facebook / LinkedIn / YouTube banners),
   describe the picture, optionally drop a photo of a person (the FLUX.2 klein editing models keep their face and clothes), press **Generate background**.
   The prompt tells the model where your text will sit, so it leaves that area calm.
2. **Text**: add title, subtitle, badge, footer or free text. Edit content, font, size, colour / gradient, outline, shadow, glow, background plate,
   position (drag on the preview or sliders), alignment, rotation, line height, letter spacing. Wrap words in `*stars*` to highlight them.
   Urdu, Hindi, Arabic, Chinese, Japanese, Korean, Cyrillic and Latin text is shaped and ordered correctly (right-to-left too), even when mixed.
3. **Save to gallery** (the text stays editable: open the image in the Gallery -> *Edit text design*) or **Export PNG / JPG**
   (the JPG for YouTube thumbnails is automatically kept under 2 MB).

*Sharp text* (default) = the AI paints the picture, the app draws the letters: always spelled correctly, any language, editable.
*Let the AI draw it* asks the model to render short Latin text itself (Ovis-Image 7B is best at this); non-Latin text is still drawn by the app.
Bundled fonts (OFL): Anton, Bebas Neue, Oswald, Montserrat, Poppins, Playfair, Cairo, Noto Naskh / Nastaliq Urdu, Noto Sans Devanagari.
CJK uses fonts installed on your PC; add your own .ttf/.otf (e.g. Jameel Noori Nastaleeq) under *Text -> Your fonts*.

While an image is generating, a panel shows which engine build / device is used and offers fixes if it is slow or stuck.

## Batch (many prompts at once)

Header ▸ **Create** ▸ **Batch Prompt**. Two modes: **Plain images** and **Posters & thumbnails**.

- **Add prompts:** *Import file* (.txt, .csv, .docx, .pdf) or paste. One prompt per line (numbers/bullets are removed); multi-line prompts are separated by a blank line.
  Posters: `Title | Subtitle | Picture description` per line, or a CSV/Word table with columns `prompt, title, subtitle`. Edit, add or delete any row before starting.
- **PDF import** uses the optional `pdfjs-dist` package (`npm install` installs it). PDF text can split or merge lines, so check the list.
- **Run:** one after another with the model kept loaded. Pause any time, close the app, and press *Resume* later: finished rows are skipped, failed rows are retried.
  Stops by itself after 3 failures in a row.
- **Output:** everything is in the gallery, and copied to `Pictures/Local AI Image Studio/Batches/<batch-name>/001_<words>.png, 002_...`.
  Poster results keep their editable text (*Edit in Design* on any row).
- Posters use one shared template (format, look, text layout, title/subtitle style, optional same person in every image). Long titles shrink to fit automatically.

## Editor (layers, masks, AI compositing)

Open the **AI Editor** tab at the top, or press *Open in Editor* on any gallery image.

### Create ▸ Image to Image: four ways to use a picture

**Restyle** (strength slider), **Edit by instruction** (models that support editing), **Change an area** and **Expand picture**. The last two use the editor's own inpaint/outpaint code (`src/editor/regionFill.ts`, `inpaint.ts`, `outpaint.ts`):

- *Change an area*: paint over a part of the picture, write what should be there (or press *Remove painted area*). Only that area is redrawn and blended back; the result is saved to the gallery.
- *Expand picture*: choose a side (or all sides) and how many pixels to add; the new border is drawn to match.
- Both need an Image → Image model (FLUX.2 [klein], Z-Image, SDXL, …). Results can be kept working on or opened in the AI Editor.

### Hindi, Urdu and English text (v25)
Image models cannot be relied on to spell Hindi or Urdu. In the Thumbnail Creator the app draws every non-Latin text layer itself (any model), with bundled Devanagari and Nastaliq/Naskh fonts; Hindi and Urdu templates are included. On the Create page, make the picture first, then use "Add text (poster / thumbnail)". OCR check reads English, Arabic, Urdu and Hindi offline.

### Accessibility (v25)
Audited with axe-core on every page (0 violations), palette contrast >= 4.5:1, dialogs trap focus, visible keyboard focus. Not tested with real screen readers. Run `python3 tests/a11y/axe-audit.py` (see `tests/browser/README.md`).

### Retouching and selection (v22)
Healing, Spot healing, Patch, Clone Source and Select and Mask use algorithms adapted from open-source work (MIT OR Apache-2.0). Notices: Help > About and NOTICES.md.

### Themes and the wider tool set (v21)
- **View ▸ Theme**: Studio Navy (default), Dark Grey, Medium Grey, Light Grey.
- New tools: Blur, Sharpen, Rectangle / Ellipse / Triangle / Polygon / Line / Custom shape, Freeform pen, Curvature pen, Vertical type and Vertical type mask, Art history brush, Mixer brush, Content-aware move, Frame, Slice and Slice select (File ▸ Export Slices… saves a ZIP of PNGs). Artboard is not built. Details and limits: `docs/FEATURE_STATUS.md`.

### Pen tool and Paths (new)

classic vector paths with cubic Bezier points, in `src/editor/paths.ts` (maths) and `src/editor/pen.ts` (tools). Paths are part of undo/redo and are saved inside `.lasproj` projects.

| Tool | Key | What it does |
|---|---|---|
| Pen | **P** | Click = corner point. Click-drag = smooth point with curve handles. Click the first point to close; click an end of an open path to continue it. **Shift** = 45° steps. **Alt** on a point = Convert Point (Alt while dragging a new point breaks the handle). **Ctrl** = temporary Direct Selection. Auto Add/Delete (option): click the path to add a point, click a point to remove it. **Enter** / **Esc** finish an open path. |
| Add / Delete Anchor, Convert Point | **Shift+P** cycles | Add a point on a segment, remove a point, toggle corner/smooth (drag from a point pulls out handles). |
| Path Selection | **A** | Click a path to select it, drag to move, **Alt-drag** copies, **Delete** removes. |
| Direct Selection | **Shift+A** | Select/drag points, drag handles (smooth points mirror; Alt breaks them), drag a curve segment to reshape it, drag a box to select several, **Shift** adds, arrow keys nudge (Shift = 10 px), **Delete** removes points. |
| Make Selection from Path | **Ctrl+Enter** | Inside of the active path becomes the selection (feather in the Paths panel). |

Paths panel (Layers dock ▸ **Paths**, or Window ▸ Paths): list, rename (double-click), **Fill**, **Stroke** (foreground colour, brush size, respects the selection, paints on the active pixel layer or a new layer if it is rotated/scaled), **Selection**, **From selection** (traces the selection into corner points, holes included), New, Copy, Delete. The **Path** menu has the same commands.

Shortcut moves to match Convention: Polygonal Lasso is now **Shift+L** (was P) and the Quick Selection Brush **Shift+W** (was A). You can rebind any key in Edit ▸ Keyboard Shortcuts.

Not included: Freeform Pen and Curvature Pen, snapping, path export to SVG, and Space-to-reposition while placing a point.

### The interface

The app uses one dark-navy layout with five header tabs: **Create · Thumbnail Creator · AI Editor · Gallery · Models**. **Create** has sub-tabs **Text to Image · Image to Image · Batch Prompt** (only the selected one is shown). **Models** has sub-tabs **Models** (download / manage, with licence and usage info on every model) and **Environment** (engine, folders, token, memory settings). There is no gear icon and no status pill in the header.

Inside the AI Editor:

- **Menu bar** (File, Edit, Image, Layer, Select, Filter, AI, View, Window, Help) built from the same command list as the keyboard shortcuts. Items that cannot run right now are greyed out; there are no dead menu items (a test enforces this). The zoom dropdown is on the right.
- **Options bar** with Undo/Redo, the active tool's options, Save and Export. **Toolbar** with grouped tools (flyouts) and foreground/background colours.
- **Document tabs**: several documents open at once, each keeps its own zoom and unsaved flag.
- **Floating bar** under your selection: type a prompt and press *Generate* (Generative Fill), or *Remove*. With no selection it offers actions that fit the active layer. Drag it anywhere; hide it from Window ▸ Contextual Task Bar.
- **Right docks** (drag the thin dividers to resize): *Layers* (blend, opacity, fill, lock, clip, drag-reorder, multi-select with Ctrl/Shift, right-click menu, masks) and *Channels* (composite, active layer mask, selection, AI-brush area, with buttons to load a mask as a selection or turn a selection into a mask); *AI Tools* with cards for Generative Fill, Remove Background, Object Selection, Inpainting, Outpainting, Image to Image and Quick Actions, plus *Properties*.
- **Bottom dock**: a thumbnail filmstrip of your layers, a clickable **History** list (jump to any step), and **Actions** (a few built-in one-click workflows).
- Rulers, grid and guides (View menu; drag from a ruler to make a guide), a status bar, and a start screen when no picture is open.

Resetting the layout: menu View ▸ Reset Panel Layout.

**Layers.** Image, cut-out, paint, text, shape and fill layers. Add / duplicate / delete / rename (double-click), drag to reorder, hide, lock, opacity, blend modes (Normal, Multiply, Screen, Overlay, Soft light, Hard light, Darken, Lighten, Colour dodge/burn, Difference), merge down. Per-layer brightness / contrast / saturation / hue / blur, drop shadow and a sticker-style outline. Text layers use the same multilingual engine as the Poster designer (Urdu, Arabic, Hindi, CJK, English…, all fonts, effects), and stay editable.

**Tools** (shortcut in brackets): Move / Transform (V: drag, corner handles, round handle rotates, Shift/Alt modifiers), Hand (H), Rectangle / Ellipse select (M), Lasso (L), Magic wand (W), **AI object select (Q)**, Selection brush (A), Brush (B), Eraser (E), **Clone stamp (S, Alt-click to set the source)**, **Mask brush (K)**, **AI brush (J)**, Colour picker (I), Text (T), Shapes (U), Crop (C). `[` `]` change brush size, `X` swaps colours, Space or middle mouse pans, wheel zooms. Shift / Alt on selections add / subtract. Undo / redo (Ctrl+Z / Ctrl+Shift+Z) covers everything, 30 steps.

**Selections.** All / none / invert / expand / contract / feather, selection → layer mask, copy or cut to a new layer, delete pixels, fill. Brushes only paint inside the selection.

**Masks.** Non-destructive layer masks (show all / hide all / from selection), painted with the Mask brush (Alt reveals), invert, apply or delete.

**Remove background.** Select a picture layer → *AI Tools* → *Remove Background*. The cut-out is added as a layer mask so you can fix edges by hand; *Refine edge* has threshold, shrink/grow, feather and smooth sliders, *Apply cut-out* bakes it in and removes colour fringes.

**AI brush: remove or change a part.** Paint over it (or use a selection), then *Remove it* (fills in the background) or *Change it* (your prompt). Only a crop around the painted area is sent to the engine, and the result is pasted back **only inside the (feathered) mask** as a new layer; the rest of the picture is never touched. *Keep* or *Discard* afterwards.

**New backgrounds & compositing.** Generate a background behind your cut-out (FLUX or any installed Image→Image-capable model), then *Match colours to what is below*, *Blend edges* and shadow presets (contact / soft / long) to make it sit in the scene.

**Saving.** *Save project* writes an editable `.lasproj` file (all layers, masks and text settings; reopen it any time). *Export PNG / JPG*, *Save to gallery*, or *Add text design →* to continue in the Poster & Thumbnail designer. This is **not** a PSD exporter.

### Local AI models for the Editor (downloaded once, run on your PC)

*AI Tools* dock → *Remove Background* and *Object Selection* cards. Nothing is downloaded until you press Download; sizes, licences and sources are shown first. Files are SHA-256 verified and live in `<models folder>/_vision`.

| Model | Size | Used for | Licence |
|---|---|---|---|
| SAM ViT-B (quantised encoder + decoder) | 108 MB | AI object select | Apache-2.0 |
| U²-Net-P | 4.6 MB | Fast background removal | Apache-2.0 |
| IS-Net general use | 179 MB | Best-quality background removal | Apache-2.0 |

They run with ONNX Runtime (WebAssembly, on the CPU) in a background worker inside the app. Nothing is uploaded anywhere. Expect roughly 3–10 s for background removal and 10–40 s for the first AI-select click on a picture (later clicks on the same picture take about a second). GPU (WebGPU) acceleration is not enabled.

### Depth maps (Depth Anything V2 Small)

*Window ▸ Depth Map* (or *Create* lightbox ▸ Generate depth map). Estimates **relative** depth (near = bright), shows it side by side with the picture, lets you edit it (levels, gamma, contrast, blur, edge-aware smoothing, invert), exports it (PNG 8/16-bit, TIFF 16-bit, false-colour PNG), sends it to layers and drives depth effects (depth blur, haze, colour grade, depth mask). Runs on the CPU with ONNX Runtime; nothing is uploaded.

- **Licences:** Small is Apache-2.0. Base and Large are CC-BY-NC-4.0 (non-commercial) and are not enabled.
- **Model file:** there is no automatic download, because the size and SHA-256 of an ONNX export could not be verified when this was built. Get an ONNX export of Depth Anything V2 Small (for example the community conversion `onnx-community/depth-anything-v2-small`, Apache-2.0 per its card), then *Models ▸ Depth Anything V2 Small ▸ Import .onnx file…*. The app records the real size and SHA-256. Compare them with the source page.
- See `docs/FEATURE_STATUS.md` for the full implemented / partial / unavailable matrix of the Editor.
- **User guide:** `docs/SOFTWARE_GUIDE.pdf` (and `.md`) explains every page, button and tool, which values to use, and the system requirements. Rebuild it with `docs/guide/build.sh`.

### Editor limitations (please read)

- **Inpainting quality depends on the model.** The editor sends the picture, a mask and your prompt to stable-diffusion.cpp (`mask_image`). The request, masking, crop, paste-back and layer logic are tested; real inpainting results on your GPU could **not** be tested in the build environment, so try *Remove it* on a small area first. If results ignore the mask, raise Strength, grow the mask a few pixels, or try another model. Models without Image → Image support cannot be used for this.
- **Memory.** Every layer is a full bitmap, so a 4K document with many layers uses a lot of RAM (and 30 undo steps keep copies of changed layers). Keep documents ≤ 4096 px for smooth work.
- **Not available (the UI does not pretend otherwise):** macro *recording* (Actions are fixed built-in workflows), CMYK/Lab/16-bit editing, OpenEXR, WebGPU acceleration, floating document windows, toolbar re-ordering, and the tools marked *unavailable* in `docs/FEATURE_STATUS.md`.
- **Text layers** become plain pixels if you paint on them.

## Models (all verified against their repositories at build time; sizes shown are the download)

| Model | Size | Licence | Good for |
|---|---|---|---|
| **FLUX.2 [klein] 4B** (recommended) | ~7 GB | Apache-2.0, commercial OK | Fast (4 steps), sharp, text->image **and editing** |
| FLUX.2 [klein] 4B Base | ~7 GB | Apache-2.0 | More variety, LoRAs, 20 steps |
| **Z-Image Turbo** | ~9-10 GB | Apache-2.0 | Photoreal, bilingual text, 8 steps |
| Z-Image (Base) | ~9-10 GB | Apache-2.0 | Diversity, negative prompts |
| Stable Diffusion XL 1.0 | ~7.3 GB | OpenRAIL++ (commercial OK) | Low VRAM (4-6 GB), img2img, huge LoRA ecosystem |
| **MOSS-Image SFT 5B** (v20) | see Models page | Apache-2.0, commercial OK | Open 5B model, strong at words in pictures and long prompts. Needs engine build 982+ (Settings: channel Latest). Text encoder Qwen3.5-9B (Apache-2.0), Flux 2 VAE |
| **Ovis-Image 7B** (new) | see Models page | Apache-2.0, commercial OK | Made for posters, banners and logos: very accurate text in images |
| **Chroma1-HD** (new) | see Models page | Apache-2.0, commercial OK | Creative, diverse, great with LoRAs. Little built-in content filtering |
| FLUX.1 [schnell] | ~18-22 GB | Apache-2.0 | Classic fast FLUX |

Any installed model that supports Image → Image can be picked for Generative Fill, Inpainting and Outpainting in the editor; every model above appears in the same picker.

**About FLUX.3.** No FLUX.3 release with open weights and a licence we can verify was found, so none is listed. Only models whose licence and download files were checked are in the catalogue. If you have a FLUX.3 (or any other) file, use *add your own model files*.

**Removed models.** FLUX.2 [dev] 32B, FLUX.2 [klein] 9B and Qwen-Image 2.1 were removed because their licences are non-commercial or not verified as free for commercial use. Shared VAE files now come from the ungated Apache-2.0 `Comfy-Org/z_image_turbo` repository, so downloads no longer need a Hugging Face token (HTTP 401 fix).

You can also **add your own model files** (any model the engine supports) from the Models page.

Quantized (GGUF) versions let big models run on smaller GPUs: pick **Q4** for the smallest download,
**Q8** for best quality. The download dialog reads the live repository and shows the real size of each.

## Hardware guide

| Your GPU memory | Good choices |
|---|---|
| 4-6 GB | SDXL, FLUX.2 klein 4B (Q4), Z-Image Turbo (Q3/Q4) |
| 8-12 GB | FLUX.2 klein 4B, Z-Image, Ovis-Image 7B (Q4), MOSS-Image (Q4_K/Q5_K) |
| 16-24 GB | Everything above at higher quality; FLUX.2 dev (Q4) at 24 GB |
| No GPU | Works on the CPU, much slower. Prefer klein 4B (Q4) or Z-Image Turbo |

The engine places the model on the GPU, RAM or disk automatically. If you still run out of memory,
set **Settings -> Memory mode -> Low memory**. The Models page shows a fit verdict for your PC.

## Downloads

Fast multi-connection, resumable (pause, close the app, crash - it continues where it stopped),
SHA-256 verified, with live speed graph. A model only counts as *installed* when every file is
complete; otherwise the Models page offers to finish it. Some repositories need a free Hugging Face
token (Settings -> Downloads). Slow Hugging Face? Set `HF_ENDPOINT` to a mirror before starting.

## Using it responsibly

Models have licences; some are non-commercial. You are responsible for what you create: do not
generate sexual content involving minors or realistic images of real people without their consent,
and follow your local laws. Community models such as the *Uncensored* build have no content filter.

## Troubleshooting

- **"Not enough memory"** -> Settings -> Memory mode -> Low memory, or download a smaller version (Q4).
- **Engine will not start** -> Settings -> reinstall with the *GPU (Vulkan)* or *CPU only* build; update your GPU driver.
- **Slow or stuck downloads** -> Settings -> *Test connection* explains what is blocked (DNS, firewall, proxy, certificates).
- Logs/process: the engine runs as `sd-server` on a private local port and is stopped when idle or when you quit.

## Build installers

Double-click **build-windows-exe.bat** on Windows. It creates:

| Folder | Contents | Built by |
|---|---|---|
| `output/windows` | Setup installer (.exe) + portable .exe | Windows |
| `output/linux` | `.tar.gz` (AppImage too when built on Linux) | Windows or Linux |
| `output/macOS` | `.dmg` + `.zip` (Apple Silicon and Intel) | **a Mac only** |

Apple only allows macOS apps to be built on a Mac, so on Windows the `output/macOS` folder contains instructions instead. Run `./build-all.sh` on a Mac to fill it, or use the included GitHub Actions workflow (`.github/workflows/build.yml`, Actions tab -> *Build installers* -> *Run workflow*), which type-checks, runs the unit tests and builds all three installers (downloads named `installer-windows`, `installer-macOS`, `installer-linux`). Pushing a tag such as `v1.2.0` also publishes them, with checksums, as a GitHub Release. The workflow has not been run on GitHub from here, so the first run may need small fixes. Builds are unsigned: on a Mac right-click the app > Open the first time; Windows SmartScreen may ask for "More info > Run anyway".

## Tests

```bash
npm run lint                # TypeScript type check
npm test                    # engine, models, downloads, gallery, server, design, batch, upscaler, editor logic (uses real GitHub downloads)
npm run test:electron       # boots the real app headless and drives the UI (Linux: needs xvfb)
```

## Verification notes

Automated tests cover the catalog, downloads (pause/resume/repair), the engine installer against
real GitHub releases, the server protocol (with a faithful mock of the engine API), the gallery,
and the whole UI inside Electron. Real image generation on a GPU, the Windows CUDA build and macOS
Metal build could not be run in the automated environment, so run a first image on your PC and
report anything unexpected.

## Zooming and panning

In the image viewer and the Design preview: scroll the mouse wheel to zoom at the cursor, drag with the **middle mouse button** (or hold **Space**, or pick the ✋ hand tool) to move the picture, double-click to jump between Fit and 1:1. The zoom slider, −/+, Fit and 1:1 buttons are in the bottom-right corner. In the Design preview use the ↖ tool to move text and ✋ to drag the picture.

## Upscaler (2×–8×)

Open any image in the Gallery (or the Design page, for a finished poster/thumbnail) and press **Upscale**.

- **Setup:** nothing extra to install. Upscaling runs on the same stable-diffusion.cpp engine you already installed (`sd-cli -M upscale`). Just download an upscaler model once, in the dialog or under **Models → Upscalers**.
- **Models:** *Real-ESRGAN x4 Plus* (64 MB, best for photos, people, posters) and *Real-ESRGAN x4 Anime 6B* (17 MB, anime/cartoons/flat graphics). Downloads are resumable and SHA-256 verified. They live in `<models folder>/_upscalers`.
- **Scales:** 2×, 3×, 4× and 8×. The models are 4×; 2×/3× are shrunk from the 4× result, 8× runs the model twice. Output is limited to 16384 px on the long side.
- **Result:** saved to the Gallery as a new PNG (the original is untouched).
- **GPU memory:** the drawing model is unloaded while upscaling and reloads automatically for the next generation. Large images are processed in tiles, so VRAM use stays small.

---
Developed by **Moni Visual Pro**.
