---
title: "Local AI Image Studio — User Guide"
subtitle: "What you can make, which values to use, and what every button does"
author: "Developed by Moni Visual Pro"
---

# 1. Read this first

**Local AI Image Studio** is a desktop program that makes pictures, posters and thumbnails with AI **on your own computer**. Your prompts and pictures are not sent to any server. After the one-time downloads (the image engine and the models you choose) it works without internet.

It has five main areas, the tabs along the top:

| Tab | What it is for |
|---|---|
| **Create** | Make pictures from a written description (Text to Image), change a picture you already have (Image to Image), or make many pictures from a list (Batch Prompt). |
| **Thumbnail Creator** | Make a YouTube thumbnail, poster, social post or print page: an AI background plus sharp, editable text on top. |
| **AI Editor** | A layered picture editor with a classic layout: layers, masks, brushes, selections, filters, type, vector paths and AI tools. |
| **Gallery** | Everything you have made, with search, favourites, preview and re-use. |
| **Models** | Download, switch and delete the AI models. Also the small helper models used by the editor. |

There is also **Settings** (install the engine, memory mode, storage).

> **How sure is this guide?** Values such as steps, guidance and sizes come from the model data inside the app. System requirements are the minimums and recommendations stored in that same data. They were **not benchmarked on every PC**; where a figure is an estimate the guide says so.

# 2. What you can achieve

| You want… | Do this | Typical result |
|---|---|---|
| A picture from an idea | Create → Text to Image | One to four images, 20 s to a few minutes each depending on your graphics card. |
| A YouTube thumbnail with a big headline | Thumbnail Creator → format *YouTube thumbnail* | 1280×720 JPG under 2 MB, text spelled exactly as you typed. |
| A poster in English, Hindi or Urdu | Thumbnail Creator, **Sharp text** mode | The picture is made by the AI, the letters are drawn by the app, so spelling is always right. |
| 20 pictures or 20 posters from one list | Create → Batch Prompt | A numbered folder of images and a grid you can click through. |
| Change the style or content of a photo | Create → Image to Image → *Restyle* or *Edit by instruction* | A new picture based on yours. |
| Remove something or fill a gap | Image to Image → *Change an area* / editor *Generative Fill* | Only the painted area is redrawn. |
| Make a picture bigger | Upscale (in the picture viewer, or AI → Upscale in the editor) | 2×–8× using a local upscaler. |
| Print-ready A4/A5/A3/Letter | Thumbnail Creator → *Print* formats + bleed and crop marks | PDF with bleed, or a CMYK TIFF (bundled FOGRA39L Coated profile or your own .icc). |
| Cut a person out | Editor → *Remove Background* | Cut-out as a layer mask you can touch up. |
| Draw by hand with a pressure pen | Editor → Brush tools, **Edit → Preferences → Pen & Tablet** | Strokes that get thicker or darker as you press harder. |

# 3. System requirements

The program itself is an Electron desktop application. The numbers below come from the app's own hardware data and its build settings.

## 3.1 Operating system

| System | Status |
|---|---|
| **Windows 10/11, 64-bit** | Installer and portable build are configured. The image engine has CPU, **NVIDIA CUDA 12**, **Vulkan** (NVIDIA / AMD / Intel) and **AMD ROCm** builds. This is the main target. |
| **macOS** (Apple silicon and Intel) | Packaging is configured (dmg / zip). The pinned image engine includes an **Apple silicon (arm64, Metal)** build only; Intel Macs have no matching engine in the pinned list. |
| **Linux x86-64** | AppImage / tar.gz configured. Engine builds: CPU, Vulkan, ROCm. |

macOS and Linux builds have not been tested on real machines for this guide; Windows is the main target.

## 3.2 Memory, graphics card and disk

Every model lists a minimum and a recommended amount of graphics memory (VRAM) and a minimum of system memory (RAM). With less VRAM the engine moves parts of the model to RAM or disk, which is slower. With no graphics card it runs on the CPU, **much** slower.

| If your graphics card has… | Good choices |
|---|---|
| **4–6 GB** VRAM | Stable Diffusion XL; FLUX.2 klein 4B in the Q4 download; Z-Image Turbo in Q3/Q4. |
| **8–12 GB** | FLUX.2 klein 4B, Z-Image, Ovis-Image 7B (Q4), MOSS-Image (Q4/Q5). |
| **16–24 GB** | The above at higher quality; Qwen-Image Edit 2511. |
| **No graphics card** | Works, but slowly. Prefer FLUX.2 klein 4B (Q4) or Z-Image Turbo. |

**System RAM:** 12 GB minimum for most models, 16 GB for FLUX.1 schnell, Ovis-Image, Chroma and MOSS-Image, **32 GB for Qwen-Image Edit 2511**.

**Disk space:** the sizes in Appendix A show each model's download. A model needs its main file, a VAE and a text encoder, so plan for the totals in that table, plus about 0.2 GB for the editor helpers and room for the pictures you make. Keep documents in the editor to about 4096 px on the longest side for smooth work; each layer is a full bitmap held in memory.

**Internet:** needed only to install the engine and to download models and the optional editor helpers. Slow Hugging Face? Set the `HF_ENDPOINT` environment variable to a mirror before starting. Some repositories need a free Hugging Face token (Settings → Downloads).

**Screen:** designed for 1366×768 and larger. The window is resizable.

**Pen tablet:** any pen that Windows (Windows Ink), macOS or Linux exposes to apps as a pen with pressure: Wacom, Huion, XP-Pen, Surface Pen, Apple Pencil on supported systems. See chapter 10.

## 3.3 Starting the program

From the project folder: `npm install --legacy-peer-deps`, then `npm run build`, then start it with `npm run electron:dev` (Windows: double-click **START-WINDOWS.bat**). To make an installer on Windows run **build-windows-exe.bat**.

# 4. First ten minutes

1. **Settings → Image engine → Install engine.** A small one-time download. The right build for your PC is picked for you and checked with a SHA-256 fingerprint.
2. **Models → pick a model → Download.** A good first choice is **FLUX.2 [klein] 4B** (fast, sharp, also edits pictures). The download is resumable: if the program closes, it continues where it stopped. A model counts as installed only when every file is complete.
3. **Create → Text to Image.** Write what you want, press **Generate** (or Ctrl+Enter).
4. Click the picture to open the viewer: arrows move through pictures, **Esc** closes.

If you run out of memory: **Settings → Performance & memory → Low memory (slower)**, or download a smaller version (Q4) of the model.

# 5. Which values should I use?

The app already fills in the right numbers when you pick a model. Use **Reset to this model's recommended settings** whenever you are unsure.

## 5.1 Per model

| Model | Steps | Guidance (CFG) | Sampler | Negative prompt | Use it for |
|---|---|---|---|---|---|
| FLUX.2 [klein] 4B | 4 | 1.0 | euler | not used | Fast, all-round, editing. |
| FLUX.2 [klein] 4B Base | 20 | 4.0 | euler | used | More variety, LoRAs. |
| Z-Image Turbo | 8 | 1.0 | euler | not used | Photoreal, English and Chinese text. |
| Z-Image (Base) | 28 | 5.0 | euler | used | Diversity. |
| Stable Diffusion XL 1.0 | 28 | 7.0 | euler_a | used | Low VRAM, many LoRAs. |
| FLUX.1 [schnell] | 4 | 1.0 | euler | not used | Classic fast FLUX (large download). |
| Ovis-Image 7B | 50 | 5.0 | euler | used | Posters and logos with accurate English text. |
| Chroma1-HD | 40 | 3.0 | euler | used | Creative, varied; works well with LoRAs. |
| MOSS-Image SFT 5B | 30 | 3.0 | euler | used | Long prompts and words in pictures. |
| Qwen-Image Edit 2511 | 20 | 2.5 | euler | not used | Instruction-based editing. |

**Rules of thumb**

- **Steps** = how many refinement passes. *Distilled* models (klein 4B, Z-Image Turbo, schnell) are built for **4–8**; more steps do not help them. Normal models need **20–50**.
- **Guidance (CFG)** = how strictly the model follows the prompt. Distilled models use **1**. For others: 3–5 is natural, 7 is the usual SDXL value; going far above that burns colours.
- **Seed** = the dice roll. The same prompt + same seed + same settings gives the same picture. Untick *Random* and note the seed to repeat a result; change only one thing at a time.
- **Images at once** = 1–4. Four images take roughly four times as long.
- **Sampler** = how the steps are taken. Leave it on the model's default unless you are experimenting.
- **Scheduler / VAE decode** (Quality controls): leave on *default* / *tiled* unless you get seams or run out of memory.

## 5.2 Picture size

Pick a shape (1:1, 4:3, 3:2, 16:9, 3:4, 2:3, 9:16) and a base size (768, 1024, 1280). Sizes are rounded to multiples of 64 and kept between 256 and 2048.

- **1024 base** is what every model was trained for. Use it first.
- **768** for weak graphics cards or quick drafts. **1280** only with plenty of VRAM; above about 1.7 megapixels the app warns you.
- Need a very large picture? Make it at 1024 and **upscale** afterwards: it is faster and cleaner than generating huge.

## 5.3 Image to Image: Strength

*Strength* is how much the AI may change your picture.

| Strength | Effect |
|---|---|
| 0.2–0.35 | Small clean-up; layout and colours stay. |
| 0.4–0.6 | Restyle (e.g. photo → painting) while keeping the composition. |
| 0.7 (default) | Big change, same general idea. |
| 0.85–1.0 | Almost a new picture. |

For **Edit by instruction** (klein, Qwen-Image Edit) there is no strength: write the instruction ("make it night", "replace the sky with a sunset"). You can add up to four reference pictures with klein.

## 5.4 Realistic detail (refine pass)

*Quality controls → Realistic detail* draws the picture, enlarges it, then redraws it lightly so skin, fabric and light get finer detail. Use **Enlarge ×1.25–1.5** and **Redraw strength 0.25–0.40** (the app's own hint). Higher redraw strength changes lettering and faces. It is slower and needs more memory. Ovis-Image has a *poster-text* preset with a very light second pass so quoted words stay readable.

## 5.5 Thumbnails, posters and print

| Format | Final size | Notes |
|---|---|---|
| YouTube thumbnail | 1280×720 | JPG export is kept under 2 MB automatically. |
| YouTube thumbnail Full HD | 1920×1080 | |
| YouTube channel banner | 2560×1440 | Keep text in the centre safe area (the app shows guides). |
| Poster 2:3 / 3:4 / A-series / square | 1600×2400 / 1500×2000 / 1654×2339 / 2000×2000 | |
| Print A5 / A4 / A3 / US Letter | 1748×2480 / 2480×3508 / 3508×4961 / 2550×3300 | 300 dpi with **bleed** and crop marks. Typical bleed is 3 mm. |
| Instagram post / portrait | 1080×1080 / 1080×1350 | |
| Story, Reel, TikTok | 1080×1920 | Keep text away from the top and bottom 250 px. |
| Pinterest pin, link preview | 1000×1500, 1200×630 | |
| X header, Facebook cover, LinkedIn banner | 1500×500, 1640×624, 1584×396 | |

**Text sizes that read well:** a thumbnail headline should be big enough to read on a phone, so 2–4 words, bold condensed fonts (Anton, Bebas Neue, Oswald), a thick outline or shadow, and strong contrast. Keep subtitles and footers to one short line.

# 6. Create

## 6.1 Text to Image

Left panel, top to bottom:

| Control | What it does |
|---|---|
| **Model** | The installed model to use. *Get more…* opens the Models page. |
| **Prompt** | What you want. Be concrete: subject, place, light, style, camera. *Example* inserts a sample. Prompt helpers add style and quality phrases; **history** and **favourites** keep earlier prompts; **wildcards** let one prompt expand into many (`{red|blue}` style choices and word lists). Text typed in Hindi, Urdu, Arabic and other non-Latin scripts triggers a hint, because image models spell those poorly; use the Thumbnail Creator for such text. |
| **Negative prompt** | Things to avoid. Shown only for models that use it. |
| **Style reference** | Optional pictures whose look (colours, lighting, texture) you want. Only for models that accept reference pictures. It works by prompt wording plus references, so results vary. |
| **Structure reference** | One picture whose layout to keep (a sketch, an earlier poster). The app turns it into a line drawing locally and gives the model that. |
| **Size** | Shape and base size (section 5.2). |
| **Images at once** | 1–4. |
| **Steps, Guidance, Sampler, Seed** | Section 5.1. |
| **Quality preset / Realistic detail / VAE decode / Scheduler** | Section 5.4. |
| **LoRA** | Add small style or character add-ons if your model supports them. |
| **Generate** | Starts. While one image is running you can **Add to queue**; the queue survives closing the program and restarts **paused**. |

The right side shows progress (stage, step count, time left), the result, and the last pictures. A diagnostics panel appears if generation is slow or stuck and offers fixes.

## 6.2 Image to Image

Four ways to use a picture:

- **Restyle** — keep the layout, change the look. Use *Strength* (5.3) and *Fit image to output* (cover / contain / stretch).
- **Edit by instruction** — "make it night". Needs an editing model (FLUX.2 klein, Qwen-Image Edit).
- **Change an area** — paint over a part, describe what should appear (or press *Remove painted area*). Only that area is redrawn and blended back.
- **Expand picture** — add pixels on one or all sides; the new border is drawn to match.

Change an area and Expand need an Image-to-Image model (klein, Z-Image, SDXL…). Results are saved to the gallery and can be opened in the AI Editor.

## 6.3 Batch Prompt

Make many pictures (or posters) from a list. Two modes: **Plain images** and **Posters & thumbnails**.

1. **Add prompts:** *Import file* (.txt, .csv, .docx, .pdf) or paste. One prompt per line; numbers and bullets are removed. A prompt that spans several lines is separated by a blank line. For posters use `Title | Subtitle | Picture description` per line, or a CSV/Word table with columns *prompt, title, subtitle*. PDF text can split lines, so check the cells afterwards.
2. Choose **model, size, images per prompt**, optional **Upscale every result**, and the text added to every prompt.
3. Press **Start**. Pictures are made one after another with the model kept loaded. You can pause, close the app and **Resume** later: finished ones are skipped, failed ones retried. It stops by itself after 3 failures in a row.

**The results grid.** Every prompt is a card in a grid:

- The picture (or the reason it failed, or "making…"), its number and a status badge.
- The prompt is editable right in the card (and Title / Subtitle in poster mode). Editing a finished card sets it back to *pending* so it will be made again.
- **✕** removes the card. **Add text** (plain mode) or **Edit in Design** (poster mode) opens the picture in the Thumbnail Creator.
- **Click the picture** to open the full-size viewer. **← →** step through finished pictures in batch order, **Esc** closes. Failed and pending cards are skipped.
- Above the grid: filter **All / Made / Failed**, a **Size** slider (the choice is remembered), **+ Add**, **Run everything again**, **Clear list**.

Output: the gallery, and a numbered folder `Pictures/Local AI Image Studio/Batches/<batch-name>/001_…png, 002_…`.

# 7. Thumbnail Creator

Make a picture and put real, editable text on it.

1. **Format** — pick YouTube thumbnail, poster, print page, social post or banner (section 5.5). A **Template** or **template pack** sets up a ready layout; Hindi, Urdu and English templates exist. **Look** sets the colour mood of the text.
2. **Describe the picture** and press **Generate background**. The prompt sent to the model tells it where your text will sit so that area stays calm (*Prompt sent to the model* shows exactly what was sent). Optionally drop a **photo of the person** (editing models keep face and clothes) or your own **background image**, set **Strength**, **Variations**, **Quality**, **Steps, Guidance, Sampler, Seed**.
3. **Text.** Add title, subtitle, badge, footer or free text. For each layer: content, **font**, size, alignment, colour or gradient (with angle), outline, shadow, glow, background plate (padding, radius), position (drag on the preview or use sliders), rotation, line height, letter spacing, opacity. Wrap words in `*stars*` to highlight them. **Quick looks** apply a ready style. Layers can be duplicated, deleted, moved up/down.
4. **How the text is made:** **Sharp text** (recommended) — the AI paints the picture and the app draws the letters: always spelled correctly, any language, editable. **Let the AI draw it** — asks the model to render short Latin text itself (Ovis-Image is best); non-Latin text is still drawn by the app.
5. **Brand kit:** save your colours and a **logo** (position and size) and apply them to every design and batch.
6. **Guides** show safe areas. **OCR text check** reads the finished picture to see whether the words are legible.
7. **Save to gallery** (text stays editable: open the image in the Gallery → *Edit text design*) or **Export PNG / JPG**. For print: **PDF** with bleed and crop marks, or **CMYK TIFF**. The *Print colour profile* box offers the bundled press profile **FOGRA39L Coated**, your own `.icc` file, or *No profile* (the PDF stays RGB and the TIFF uses a basic CMYK conversion).

**Fonts.** Bundled (open licence): Anton, Bebas Neue, Oswald, Montserrat, Poppins, Playfair, Cairo, Noto Naskh Urdu, Noto Nastaliq Urdu, Noto Sans Devanagari. Chinese, Japanese and Korean use fonts installed on your PC. Add your own .ttf/.otf under *Text → Your fonts*.

## 7.1 Hindi, Urdu and English

Image models cannot be trusted to spell Hindi or Urdu. So the app draws every non-Latin text layer itself with Devanagari or Nastaliq/Naskh fonts, shaped and ordered correctly (right-to-left too), even when scripts are mixed on one line. Use **Sharp text** and type the words as text layers. If your Urdu looks wrong, choose *Noto Nastaliq Urdu* or add a Nastaliq font such as Jameel Noori Nastaleeq.

# 8. Gallery

All pictures are listed newest first. **Search prompts**, **Filter by model**, mark favourites, **Select** several and **Delete**. Open a picture to see its prompt, seed and settings (they are also saved inside every PNG, so an old picture can be reopened and re-used). In the viewer: **Copy prompt**, **Save as…**, **Show in folder**, **Upscale (2×–8×)**, **Make seamless tile**, favourite, send to the Editor or the Thumbnail Creator, generate a depth map. *Load more* shows older pictures.

Upscalers are **Real-ESRGAN x4 Plus** (photos) and **Real-ESRGAN x4 Anime 6B** (illustrations), both BSD-3-Clause. They run on your PC.

# 9. Models and Settings

**Models page:** each card shows size, licence (and whether commercial use is allowed), what it is good at, and a *fit* verdict for your PC. **Download** shows the true size of each version; **Change version** picks Q4 (smallest) up to Q8 (best). **Pause**, **Delete**, **Use**. **+ Add my own model** registers any model file the engine supports. **Editor AI helpers** are the small models used by the editor (section 11.6). **Upscalers** are listed here too.

**Settings:**

| Section | What it controls |
|---|---|
| **Image engine** | Install, engine version (channel), *Use my own engine*. |
| **Performance & memory** | Memory mode: *Automatic*, *Low memory (slower)*, *Fast (needs lots of VRAM)*. *Unload the model when idle* (Never / 5 min / 15 min / 1 hour) frees VRAM for games. |
| **Downloads** | Download speed limit, Hugging Face access token, connection test. |
| **Storage** | Where pictures and models are kept. |
| **This computer** | Detected processor, memory and graphics card. |
| **Advanced** | Extra engine options. |

# 10. Pen tablet and pen pressure

**What works.** In the AI Editor, a pen can control **brush size and opacity** by pressure. The program also reads **tilt**, treats the **pen's eraser end** as an eraser when the Brush is active, and uses the pen's high-rate points so fast strokes stay smooth. A mouse is never affected.

**Setup for your tablet**

1. Install the tablet's driver. **Wacom:** tick *Use Windows Ink* in the Wacom Tablet Properties. **Huion / XP-Pen:** tick *Windows Ink* in the driver. Restart the editor afterwards.
2. In the editor open **Edit → Preferences → Pen & Tablet…** (or *Pen settings and test pad…* in the Brush options).
3. Draw on the **test pad**. You should see *Device: pen*, the pressure number changing from about 0.05 to 1.00 as you press, and the line getting thicker. If it always reports **0.50**, the driver is not in Windows Ink mode and no program can read real pressure: fix the driver setting.
4. Choose a **pressure curve**: *Soft* (a light touch gives more), *Linear*, or *Firm* (needs more pressure), or set the sliders yourself. **Minimum pressure** keeps very light touches from disappearing.
5. In the tool options tick **Pen pressure controls size** and/or **opacity**. Opacity pressure *builds up where dabs overlap*, like the standard Opacity Jitter, so a slow light stroke can still look dense.

**Tools that use pressure:** Brush, Eraser, Clone Stamp, Pencil, Dodge, Burn, Sponge, Smudge, Blur, Sharpen, Mixer Brush, History and Art History Brush, Colour Replacement, Background Eraser and mask painting. **Healing, Spot Healing, Patch and Liquify do not use pressure.**

**Honest limits.** The pressure code was tested with simulated pen events, **not with a physical tablet**. Pressure that never reaches the browser layer (an old driver in mouse-emulation mode) cannot be fixed inside the app.

# 11. The AI Editor

## 11.1 Layout

The editor follows the classic layered-editor layout:

- **Menu bar** — File, Edit, Image, Layer, Type, Select, Filter, **AI** (the app's own generative commands), View, Window and Help. The menus nest like the standard: menu → submenu → sub-submenu (for example *Layer › Smart Objects › Stack Mode*, *Type › OpenType › Stylistic Sets*). Hover or click an item with an arrow to open it; **↑ ↓** move, **→** opens a submenu, **←** goes back, **Esc** closes. Items that cannot run right now are greyed out. classic editors commands that this app does not have are **not** in the menus; they are listed, with the reason, in Edit → Search and in Appendix C.
- **Options bar** — Undo/Redo, the active tool's options, Save and Export.
- **Toolbar** (left) — grouped tools; a small triangle means a flyout with more tools in the group. Foreground and background colours are at the bottom.
- **Document tabs** — several documents open at once; each keeps its own zoom and unsaved flag.
- **Canvas** — rulers, grid, guides and a status bar.
- **Docks and panels** (right and bottom) — Layers, Channels, Paths, Masks, Info, Navigator, Histogram, AI Tools, Properties, Adjustments, Color, Swatches, Brushes, Depth Map, Clone Source, Brush Settings, Character, Paragraph, Character Styles, Paragraph Styles, Glyphs, Patterns, Shapes, Tool Presets, Gradients, Notes, Styles, Export. Open any from the **Window** menu.
- **Floating bar** — appears under a selection: type a prompt and press *Generate* (Generative Fill) or *Remove*.

## 11.2 Docking, floating and detaching panels

- **Drag** a panel's tab or title onto another dock to move it; a blue highlight shows where it will land. Drag the thin dividers to resize docks.
- **Float:** press the float button on a panel, drag it out of a dock, or choose **≡ → Float as a window**. Floating panels can be moved and resized and are kept in front when clicked.
- **Detach:** **≡ → Open in its own window** (or the window button on a floating panel) opens it as its **own operating-system window** (useful on a second monitor). It shares live state with the main window. After reloading, a detached panel returns as an in-page floating panel.
- **Collapse to icons:** *Window › Workspace › Collapse Panels to Icons* shrinks the docks to an icon strip; click an icon for a fly-out and **Esc** closes it.
- **Dock everything back:** *Window › Workspace › Dock All Floating Panels*. *Window › Workspace › Lock Workspace* prevents accidental moves. *Window › Workspace › Reset Workspace* restores the default. *New Workspace…* saves a named layout and *Delete Workspace…* removes one. *Window › Arrange* also has *Float Layers Panel* and *Open Layers Panel in Its Own Window*.

*Not included:* tab groups inside a floating window and window-to-window snapping.

## 11.3 Layers, masks and selections

- **Layer types:** image, cut-out, paint, text, shape, fill/adjustment, group and smart object. Add, duplicate, delete, rename (double-click), reorder by dragging, hide, lock, opacity, fill, blend modes, clipping, multi-select with Ctrl/Shift, right-click menu.
- **Masks** are non-destructive: show all, hide all, from selection; paint them with black/white, invert, apply or delete. Vector masks and linked masks are supported.
- **Selections:** all, none, invert, grow, shrink, feather, from path, **Select and Mask**, colour range, subject (AI). Painting is limited to the selection.
- **Layer styles, adjustment layers, smart filters, layer comps** are available from the Layer menu.

## 11.4 Tools

Appendix B lists every tool with its key. Press the letter to pick a tool; **Shift + letter** cycles through the tools in a group. Highlights:

- **Move/Transform (V)** — drag a layer, drag handles to resize, round handle to rotate; Shift keeps proportions, Alt scales from the centre.
- **Selections:** marquee (M), lasso (L), magnetic lasso, **object selection (AI)**, quick selection brush and magic wand (W).
- **Retouching:** Spot healing, Healing, Patch, Red-eye, Clone stamp with Clone Source panel, Content-aware move.
- **Painting:** Brush, Pencil, Mixer Brush (wet edges, dual brush), Eraser family, Gradient, Paint Bucket, Dodge/Burn/Sponge, Blur/Sharpen/Smudge.
- **Pen and paths (P, A):** Bézier paths, anchor tools, path selection, Paths panel with fill, stroke and make-selection.
- **Type (T):** point and paragraph type, vertical type, type on a path, area type, character and paragraph styles, OpenType features.
- **Shapes:** rectangle, ellipse, triangle, polygon, line, custom shapes.
- **Navigation:** Hand (H), Rotate view (R), Zoom (Z).

## 11.5 AI commands (the AI menu)

| Command | What it does | Needs |
|---|---|---|
| **Prompt to Edit** | Change the picture by instruction. | An editing-capable model. |
| **Generative Fill** | Paint a selection, type what should appear. | An Image-to-Image model. |
| **Generative Expand (Outpainting)** | Enlarge the canvas and fill the new area. | An Image-to-Image model. |
| **New Background / Image Layer…** | Generate a background behind a cut-out. | An Image-to-Image model. |
| **Edit with References** | Edit using up to four reference pictures. | FLUX.2 klein. |
| **Image to Image** | Restyle the active layer. | Any Image-to-Image model. |
| **Upscale (2×–8×, tiled)…** | Enlarge with Real-ESRGAN. | The upscaler (Models page). |
| **Live Painting…** | Paint and see the AI redraw as you go. | A fast model (klein, Z-Image Turbo). |
| **Remove Background** | Cut the subject out as a layer mask. | IS-Net or U²-Net helper. |
| **Select Subject** | Select the main object. | SAM helper. |
| **Blend It In…** | Match colour, blend edges and add a shadow so a cut-out sits in its new background. | None. |
| **Selection → AI Area / Clear AI Area** | Turns the current selection into the *AI area* that the AI commands redraw; *Clear AI Area* removes it. | A selection. |

Inpainting quality depends on the model. The editor sends the picture, a mask and your prompt to the engine; only a crop around the painted area is processed.

## 11.6 Editor helper models

Downloaded once from the Models page, checked by SHA-256, run on the CPU inside the app, nothing uploaded.

| Helper | Download | Used for | Licence |
|---|---|---|---|
| SAM ViT-B (quantised) | 108 MB | AI object select | Apache-2.0 |
| U²-Net-P | 4.6 MB | Fast background removal | Apache-2.0 |
| IS-Net general use | 179 MB | Best-quality background removal | Apache-2.0 |

Expect roughly 3–10 s for background removal and 10–40 s for the first AI selection on a normal CPU (estimates from the build notes, not guarantees). **Depth maps** (Depth Anything V2 Small, Apache-2.0) are supported; there is no automatic download because the ONNX file's size and checksum could not be verified, so you supply the file.

## 11.7 Saving and exporting

**Save project** writes an editable `.lasproj` (layers, masks, text, paths). **Export** to PNG, JPG, TIFF, GIF, BMP, PDF and PSD (layers, masks and type are mapped where PSD allows). **Save to gallery** puts a copy in the Gallery. **Recover unsaved work:** the editor writes a recovery copy every few minutes (File → Preferences → File Handling sets the interval); after a crash it offers to restore it.

## 11.8 Search, Help and preferences

**Edit → Search…** (**Ctrl+F**) finds any command by name, including the ones that are *not planned*, with the reason. **Help** holds Keyboard Shortcuts, the Model manager, Model licences, Diagnostics and About (the old Tool Reference, Documentation and Menu Catalogue pages were removed; this guide replaces them). Edit › Preferences holds Units & Rulers, Guides/Grid/Slices, File Handling, Pen & Tablet and more; items the app does not implement are listed as *not planned* with the reason (Appendix C).

## 11.9 Keyboard shortcuts

Shortcuts follow the common convention where the tool or command exists. Rebind any key in **Edit → Keyboard Shortcuts**. Common ones: **V** move, **M** marquee, **L** lasso, **W** selection tools, **C** crop, **B** brush, **E** eraser, **T** type, **P** pen, **H** hand, **Z** zoom, **Ctrl+Z / Ctrl+Shift+Z** undo / redo, **Ctrl+T** free transform, **Ctrl+D** deselect, **Ctrl+Enter** generate, **Space** drag to pan.

# 12. Where your files are

- Pictures: the **Gallery** (inside the app's data folder), and batches also in `Pictures/Local AI Image Studio/Batches/`.
- Models and engine: the folder shown in **Settings → Storage**.
- Editor projects: wherever you save the `.lasproj`.
- Generation settings are embedded in every PNG.

# 13. Troubleshooting

| Problem | What to do |
|---|---|
| "Not enough memory" | Settings → Memory mode → *Low memory*, or download the Q4 version, or lower the size to 768. |
| Engine will not start | Settings → reinstall with the *GPU (Vulkan)* or *CPU only* build; update the graphics driver. |
| Downloads slow or stuck | Settings → *Test connection* explains what is blocked (DNS, firewall, proxy, certificates). Try `HF_ENDPOINT`. |
| Hindi/Urdu letters wrong in a picture | Use the Thumbnail Creator with **Sharp text**. |
| Pen has no pressure | Chapter 10: enable Windows Ink and check the test pad. |
| Pictures too slow | Use a distilled model (klein 4B, Z-Image Turbo), 768 size, 1 image at a time. |
| Batch stopped | Three failures in a row stop it; read the red message on the failed card, fix it, press **Resume**. |

# 14. Rules, licences and limits

- **Licences.** Only models whose licence was checked are listed. All listed models are **Apache-2.0 or OpenRAIL++ with commercial use allowed**. The Models page shows each licence and its conditions. Non-commercial models were removed. You are responsible for what you create: do not make sexual content involving minors or realistic images of real people without consent, and follow your local law. Community models without a content filter (for example the *Uncensored* builds) exist; use them responsibly.
- **Third-party software** and its licences are listed in `NOTICES.md` and *Help → About*.
- **Not built (the program does not pretend otherwise):** video; macro recording (Actions are fixed built-in workflows); Lab and 16-bit editing; OpenEXR; WebGPU acceleration; artboards (waiting for the owner's decision); Select → Sky; the Colour Lookup table export; the full classic editors menu is mirrored, and each item that is not built is marked *not planned* with a reason in Appendix C.
- **Accessibility.** Checked with an automated tool (axe-core) on every page; not tested with real screen readers.
- **Known limits.** Detached panel windows have not been exercised in the packaged Electron app on real machines. Pen pressure was tested with simulated events only. Vendor help pages could not be read while building, so classic editors behaviour was matched from general knowledge, not from the vendor's documents. The app uses no vendor assets or names.

*Developed by Moni Visual Pro.*

<div class="newpage"></div>

# Appendix A — Models

Sizes are the download sizes stored in the app (GB). A model needs its diffusion file + VAE + text encoder(s); the totals below use the **largest** and **smallest** diffusion version. Minimum / recommended VRAM and minimum RAM are the app's own figures, not benchmarks.

| Model | Licence (commercial) | VRAM min / rec | RAM min | Download, smallest – largest | Tasks |
|---|---|---|---|---|---|
| FLUX.2 [klein] 4B | Apache-2.0 (yes) | 6 / 10 GB | 12 GB | 5.3 – 7.1 GB | text→image, image→image, edit |
| FLUX.2 [klein] 4B Base | Apache-2.0 (yes) | 6 / 10 GB | 12 GB | 5.3 – 7.1 GB | text→image, image→image, edit |
| Qwen-Image Edit 2511 | Apache-2.0 (yes) | 10 / 16 GB | 32 GB | 16.7 – 29.1 GB | text→image, edit |
| Z-Image Turbo | Apache-2.0 (yes) | 6 / 10 GB | 12 GB | 6.1 – 9.5 GB | text→image, image→image |
| Z-Image (Base) | Apache-2.0 (yes) | 6 / 12 GB | 12 GB | 6.7 – 9.5 GB | text→image, image→image |
| Stable Diffusion XL 1.0 | CreativeML OpenRAIL++-M (yes) | 4 / 8 GB | 12 GB | 7.3 – 7.3 GB | text→image, image→image |
| FLUX.1 [schnell] | Apache-2.0 (yes) | 6 / 10 GB | 16 GB | 12.3 – 23.1 GB | text→image, image→image |
| Ovis-Image 7B | Apache-2.0 (yes) | 8 / 12 GB | 16 GB | 9.0 – 12.5 GB | text→image, image→image |
| Chroma1-HD | Apache-2.0 (yes) | 6 / 12 GB | 16 GB | 10.3 – 19.2 GB | text→image, image→image |
| MOSS-Image SFT (5B) | Apache-2.0 (yes) | 8 / 12 GB | 16 GB | 7.1 – 11.6 GB | text→image |

T5 text encoders for FLUX.1 schnell and Chroma come as fp8 (4.9 GB) or fp16 (9.8 GB); the totals above use the smaller one for the smallest version and the larger one for the largest.


<div class="newpage"></div>

# Appendix B — Editor tools

Press the key to pick a tool; **Shift + key** cycles through the tools that share it. *partial* means it works with the limit written in the Notes column.


**Move**

| Tool | Key | What it does |
|---|---|---|
| Move / Transform | V | Drag a layer. Drag handles to resize, the round handle to rotate. Shift keeps proportions or snaps rotation, Alt scales from the centre. |

**Marquee**

| Tool | Key | What it does |
|---|---|---|
| Rectangular marquee | M | Drag to select. Shift adds, Alt subtracts, Shift+Alt intersects. |
| Elliptical marquee | M | Drag to select an oval. Shift adds, Alt subtracts. |
| Single row marquee | M | Click to select the one-pixel row under the pointer. |
| Single column marquee | M | Click to select the one-pixel column under the pointer. |

**Lasso**

| Tool | Key | What it does |
|---|---|---|
| Lasso | L | Draw around an area freehand. |
| Polygonal lasso | L | Click to add vertices. Double-click or Enter to close. Escape cancels. |
| Magnetic lasso | L | Click to start, move along an edge: the line snaps to the strongest nearby edge. Click to fix a point, double-click or Enter to close. *Limit: Snaps to the strongest edge in a small window around the pointer; it does not auto-place anchor points.* |

**Object selection**

| Tool | Key | What it does |
|---|---|---|
| Object selection (AI) | W | Click an object, or drag a box around it. Click more to add parts; Alt-click to exclude. |
| Quick selection brush | W | Paint over an object and the selection grows to its edges (graph cut). Alt subtracts. Brush size sets how much it grabs. |
| Magic wand | W | Click a colour to select similar pixels. |
| Colour range… | — | Select ▸ Colour Range: select by sampled colours. |

**Crop**

| Tool | Key | What it does |
|---|---|---|
| Crop | C | Drag the area to keep, then press Enter (or Apply crop). |
| Straighten | C | Drag a line along something that should be level or upright. The picture is rotated to match. |
| Frame | C | Drag to make a placeholder frame (Alt = ellipse). Click inside a frame to choose a picture: it is scaled to fill the frame and clipped to its shape. |
| Slice | C | Drag to mark a rectangle to export as its own PNG. File ▸ Export Slices… saves all slices in one ZIP. |
| Slice select | C | Click a slice to select it, drag to move it, Delete removes it, double-click renames it. |
| Perspective crop | C | Click the four corners of a slanted page or sign, drag to adjust, then press Enter. The area is straightened into a rectangle. |

**Sampling**

| Tool | Key | What it does |
|---|---|---|
| Eyedropper | I | Click to take a colour. Alt sets the background colour. |
| Color sampler | I | Click to place up to 4 sample points; their colours stay listed in the Info panel. |
| Ruler | I | Drag to measure distance and angle (shown in the Info panel and options bar). |
| Note | I | Click to drop a note pin. Edit the text in the Info panel. Notes are saved in the project file. |
| Count | I | Click to place numbered marks; the total is shown in the Info panel. |

**Retouching**

| Tool | Key | What it does |
|---|---|---|
| Spot healing brush | J | Paint over a blemish; the area is filled from the pixels around it. *Limit: Classic edge-inward fill, not AI. Best for dust and small marks. For objects use the AI brush.* |
| Healing brush | J | Alt-click a clean area, then paint: texture is copied and the colour is matched to the area you paint over. |
| Patch | J | Draw round a flaw, then drag the selection onto a clean area. Texture is copied and colour-matched. |
| Content-aware move | J | Make a selection, then drag it. The area left behind is refilled from its surroundings (classic fill, not AI). Hold Alt when you release to copy instead of move. |
| Red eye | J | Click on a red pupil (size = brush size). |

**Painting**

| Tool | Key | What it does |
|---|---|---|
| Brush | B | Paint on the active layer with the foreground colour. |
| Pencil | B | Hard-edged, aliased lines. |
| Color replacement | B | Paints the foreground colour over colours close to the one under the first click, keeping the lightness. |
| Mixer brush | B | Wet paint: the foreground colour blends into the picture and the brush picks up what it touches. Strength = wetness, Flow = how much it picks up. |

**Clone**

| Tool | Key | What it does |
|---|---|---|
| Clone stamp | S | Alt-click to pick the source, then paint to copy it elsewhere. |
| Pattern stamp | S | Paint with a built-in pattern, or Edit ▸ Define pattern from selection. |

**History**

| Tool | Key | What it does |
|---|---|---|
| History brush | Y | Paints back the picture from an earlier state. Pick the state in the options bar (default: the state when you pressed the mouse; "Opened" = first state). |
| Art history brush | Y | Repaints the picture from a history state as soft impressionist daubs. Choose the source state in the options bar. |

**Erasing**

| Tool | Key | What it does |
|---|---|---|
| Eraser | E | Erase pixels of the active layer. |
| Background eraser | E | Erases pixels close to the colour under the first click (tolerance in the options bar). Other colours stay. |
| Magic eraser | E | Click to erase a whole similar-colour area (tolerance, contiguous). |

**Gradient & fill**

| Tool | Key | What it does |
|---|---|---|
| Gradient | G | Drag to draw a gradient on the active layer. |
| Paint bucket | G | Click to fill a similar-colour area. |

**Tone & smudge**

| Tool | Key | What it does |
|---|---|---|
| Dodge | O | Paint to lighten. Range = shadows, midtones or highlights; Exposure = strength. |
| Burn | O | Paint to darken. Range = shadows, midtones or highlights; Exposure = strength. |
| Sponge | O | Paint to saturate or desaturate. |
| Blur | O | Paint to soften detail under the brush. Strength sets how much. |
| Sharpen | O | Paint to bring out edge detail under the brush. Strength sets how much. |
| Smudge | O | Drag to smear pixels in the direction of the stroke. |
| Liquify (warp) | O | Drag to push pixels. Choose Push, Bloat, Pucker or Twirl in the options bar. |

**Pen**

| Tool | Key | What it does |
|---|---|---|
| Pen | P | Click = corner point, click-drag = smooth curve. Click the first point to close; Enter finishes. Shift = 45°, Ctrl = Direct Selection. Ctrl+Enter makes a selection. |
| Freeform pen | P | Drag to draw freehand; the stroke becomes a smooth editable path. Finish near the start to close it. |
| Curvature pen | P | Click to place points and the curve flows through them. Alt-click a point to switch it between smooth and corner. Click the first point to close. |
| Add anchor point | P | Click on the path to add a point. |
| Delete anchor point | P | Click a point to remove it. |
| Convert point | P | Click a point to switch between corner and smooth. Drag from a point to pull out handles. |

**Path selection**

| Tool | Key | What it does |
|---|---|---|
| Path selection | A | Click a path to select it, drag to move it, Alt-drag to copy it. |
| Direct selection | A | Select and drag points, handles and segments. Shift adds, drag a box to select several. |

**Type**

| Tool | Key | What it does |
|---|---|---|
| Horizontal type | T | Click to add text (any language). Click existing text to edit it. Text stays editable. |
| Vertical type | T | Click and type: characters stack top to bottom, new lines start a new column to the left. |
| Vertical type mask | T | Click, type the words, and the stacked letter shapes become a selection. |
| Type mask | T | Click, type the words, and the letter shapes become a selection. |

**Shapes**

| Tool | Key | What it does |
|---|---|---|
| Rectangle | U | Drag to draw a rectangle (choose Rounded in the options bar for rounded corners). |
| Ellipse | U | Drag to draw an ellipse. Shift keeps it a circle. |
| Triangle | U | Drag to draw a triangle. |
| Polygon | U | Drag to draw a polygon. Set the number of sides in the options bar. |
| Line | U | Drag to draw a straight line. Set the weight with Stroke. |
| Custom shape | U | Drag to draw a star, heart or arrow (choose in the options bar). |

**AI brushes**

| Tool | Key | What it does |
|---|---|---|
| Mask brush | K | Paint the active layer's mask: hides where you paint, Alt reveals. |
| AI brush (remove / edit) | K | Paint over something, then Generate or Remove in the floating bar. |

**Navigation**

| Tool | Key | What it does |
|---|---|---|
| Hand (pan) | H | Drag to pan. Hold Space or use the middle mouse button with any tool. |
| Rotate view | R | Drag to turn the canvas view (the picture is not changed). Double-click to reset. Painting and rulers use the turned view; rulers and grid hide while turned. |
| Zoom | Z | Click to zoom in, Alt-click to zoom out, drag a box to zoom to it. Double-click = 100%. |

<div class="newpage"></div>

# Appendix C — Menu commands

The menu list used by this app has **666** entries. **534** work and appear in the menus; **132** are *not planned* (reason in the second table, also shown in Edit → Search). The app's own **AI** and **Help** menus are described in chapter 11.


## File

**(menu itself):** New… (Ctrl+N); Open… (Ctrl+O); Open As… (Ctrl+O); Open as Smart Object…; Close (Ctrl+W); Close All (Ctrl+Alt+W); Close Others (Ctrl+Alt+P); Save (Ctrl+S); Save As… (Ctrl+Shift+S); Save a Copy… (Ctrl+Alt+S); Revert; Place Embedded… (Ctrl+Shift+O); File Info…; Print… (Ctrl+P); Exit

**Export:** Quick Export as PNG (Ctrl+Shift+E); Export As… (Ctrl+Alt+Shift+W); Export Preferences… (Ctrl+Alt+Shift+W); Save for Web (Legacy)… (Ctrl+Alt+Shift+W); Layers to Files…; Layer Comps to Files…; Data Sets as Files…

**Generate:** Image Assets

**Automate:** Batch…; Crop and Straighten Photos; Contact Sheet II…; Fit Image…; Lens Correction…

**Scripts:** Image Processor…; Delete All Empty Layers; Flatten All Layer Effects; Flatten All Masks; Load Files into Stack…; Statistics…

**Import:** Variable Data Sets…


## Edit

**(menu itself):** Undo (Ctrl+Z); Redo (Ctrl+Shift+Z); Toggle Last State (Ctrl+Alt+Z); Fade… (Ctrl+Shift+F); Cut (Ctrl+X); Copy (Ctrl+C); Copy Merged (Ctrl+Shift+C); Paste (Ctrl+V); Clear (Delete); Search… (Ctrl+F); Check Spelling…; Find and Replace Text…; Fill… (Shift+F5); Stroke…; Content-Aware Fill…; Content-Aware Scale (Ctrl+Alt+Shift+C); Puppet Warp; Free Transform (Ctrl+T); Auto-Align Layers…; Auto-Blend Layers…; Define Brush Preset…; Define Pattern…; Define Custom Shape…; Keyboard Shortcuts… (Ctrl+Alt+Shift+K)

**Paste Special:** Paste in Place (Ctrl+Shift+V); Paste Into (Ctrl+Alt+Shift+V); Paste Outside

**Transform:** Again (Ctrl+Shift+T); Scale; Rotate; Skew; Distort; Perspective; Warp; Rotate 180°; Rotate 90° Clockwise; Rotate 90° Counter Clockwise; Flip Horizontal; Flip Vertical

**Purge:** Undo; Clipboard; Histories; All

**Presets:** Export/Import Presets…

**Preferences:** General… (Ctrl+K); Interface…; Workspace…; History Log…; File Handling…; Performance…; Cursors…; Pen & Tablet…; Transparency & Gamut…; Units & Rulers…; Guides, Grid & Slices…; Type…


## Image

**Mode:** Bitmap; Grayscale; Duotone; Indexed Color

**Adjustments:** Brightness/Contrast…; Levels…; Curves…; Exposure…; Vibrance…; Hue/Saturation…; Color Balance…; Black & White…; Photo Filter…; Channel Mixer…; Color Lookup…; Invert; Posterize…; Threshold…; Gradient Map…; Selective Color…; Shadows/Highlights…; HDR Toning…; Desaturate; Match Color…; Replace Color…; Equalize

**(menu itself):** Auto Tone; Auto Contrast; Auto Color; Image Size… (Ctrl+Alt+I); Canvas Size… (Ctrl+Alt+C); Crop; Trim…; Reveal All; Duplicate…; Apply Image…; Calculations…; Apply Data Set…

**Image Rotation:** 180°; 90° Clockwise; 90° Counter Clockwise; Arbitrary…; Flip Canvas Horizontal (Ctrl+Alt+H); Flip Canvas Vertical (Ctrl+Alt+V)

**Variables:** Define…; Data Sets…

**Analysis:** Set Measurement Scale…; Select Data Points…; Record Measurements; Ruler Tool; Count Tool; Place Scale Marker…


## Layer

**New:** Layer… (Ctrl+Shift+N); Layer from Background…; Group… (Ctrl+G); Group from Layers… (Ctrl+G); Layer Via Copy; Layer Via Cut

**(menu itself):** Copy CSS; Duplicate Layer… (Ctrl+J); Quick Export as PNG (Ctrl+Shift+E); Export As… (Ctrl+Alt+Shift+W); Rename Layer…; Layer Content Options…; Mask All Objects; Create Clipping Mask; New Layer Based Slice; Group Layers (Ctrl+G); Ungroup Layers (Ctrl+Shift+G); Hide Layers; Lock Layers…; Link Layers; Select Linked Layers; Merge Layers; Merge Visible (Ctrl+Shift+E); Flatten Image

**Delete:** Layer (Ctrl+Shift+Delete); Hidden Layers

**Layer Style:** Blending Options…; Bevel & Emboss…; Stroke…; Inner Shadow…; Inner Glow…; Satin…; Color Overlay…; Gradient Overlay…; Pattern Overlay…; Outer Glow…; Drop Shadow…; Copy Layer Style; Paste Layer Style; Clear Layer Style; Global Light…; Create Layer; Hide All Effects; Scale Effects…

**Smart Filter:** Disable Smart Filters; Delete Filter Mask; Disable Filter Mask; Clear Smart Filters

**New Fill Layer:** Solid Color…; Gradient…; Pattern…

**New Adjustment Layer:** Brightness/Contrast…; Levels…; Curves…; Exposure…; Vibrance…; Hue/Saturation…; Color Balance…; Black & White…; Photo Filter…; Channel Mixer…; Color Lookup…; Invert…; Posterize…; Threshold…; Gradient Map…; Selective Color…

**Layer Mask:** Reveal All; Hide All; Reveal Selection; Hide Selection; From Transparency; Delete; Apply; Enable Layer Mask; Link Layer Mask

**Vector Mask:** Reveal All; Hide All; Current Path; Delete; Enable Vector Mask

**Smart Objects:** Convert to Smart Object; New Smart Object via Copy; Update Modified Content; Edit Contents; Reset Transform; Replace Contents…; Export Contents…; Convert to Layers; Rasterize

**Smart Objects › Stack Mode:** Entropy; Kurtosis; Maximum; Mean; Median; Minimum; Range; Skewness; Standard Deviation; Summation; Variance

**Rasterize:** Type; Shape; Fill Content; Vector Mask; Smart Object; Layer Style; Layer; All Layers

**Arrange:** Bring to Front (Ctrl+Shift+]); Bring Forward (Ctrl+]); Send Backward (Ctrl+[); Send to Back (Ctrl+Shift+[); Reverse

**Combine Shapes:** Unite Shapes; Subtract Front Shape; Unite Shapes at Overlap; Subtract Shapes at Overlap

**Align:** Top Edges; Vertical Centers; Bottom Edges; Left Edges; Horizontal Centers; Right Edges

**Distribute:** Top Edges; Vertical Centers; Bottom Edges; Left Edges; Horizontal Centers; Right Edges; Horizontally; Vertically

**Matting:** Color Decontaminate…; Defringe…; Remove Black Matte; Remove White Matte


## Type

**Panels:** Character Panel; Paragraph Panel; Glyphs Panel; Character Styles Panel; Paragraph Styles Panel

**Anti-Alias:** None; Sharp; Crisp; Strong; Smooth

**Orientation:** Horizontal; Vertical

**OpenType:** Standard Ligatures; Contextual Alternates; Discretionary Ligatures; Swash; Oldstyle; Stylistic Alternates; Titling Alternates; Ornaments; Ordinals; Fractions

**OpenType › Numerals:** Default; Lining; Oldstyle; Proportional; Tabular; Proportional Lining; Tabular Lining; Proportional Oldstyle; Tabular Oldstyle

**OpenType › Stylistic Sets:** Set 1; Set 2; Set 3; Set 4; Set 5; Set 6; Set 7; Set 8; Set 9; Set 10; Set 11; Set 12; Set 13; Set 14; Set 15; Set 16; Set 17; Set 18; Set 19; Set 20

**(menu itself):** Create Work Path; Convert to Shape; Rasterize Type Layer; Convert to Paragraph Text; Convert to Point Text; Warp Text…; Update All Text Layers; Replace All Missing Fonts; Resolve Missing Fonts…; Paste Lorem Ipsum; Load Default Type Styles; Save Default Type Styles

**Font Preview Size:** Small; Medium; Large; Extra Large; Huge


## Select

**(menu itself):** All (Ctrl+A); Deselect (Ctrl+D); Reselect (Ctrl+Shift+D); Inverse (Ctrl+Shift+I); Convert to Shape; All Layers (Ctrl+Alt+A); Deselect Layers; Find Layers (Ctrl+Alt+Shift+F); Isolate Layers; Color Range…; Focus Area…; Subject; Select and Mask… (Ctrl+Alt+R); Grow; Similar; Transform Selection; Edit in Quick Mask Mode (Q); Load Selection…; Save Selection…

**Modify:** Border…; Smooth…; Expand…; Contract…; Feather… (Shift+F6)


## Filter

**(menu itself):** Last Filter (Ctrl+Alt+F); Convert for Smart Filters; Filter Gallery…; Lens Correction…; Liquify… (Ctrl+Shift+X)

**Blur:** Average; Blur; Blur More; Box Blur…; Gaussian Blur…; Lens Blur…; Motion Blur…; Radial Blur…; Shape Blur…; Smart Blur…; Surface Blur…

**Blur Gallery:** Field Blur…; Iris Blur…; Tilt-Shift…; Path Blur…; Spin Blur…

**Distort:** Displace…; Pinch…; Polar Coordinates…; Ripple…; Shear…; Spherize…; Twirl…; Wave…; ZigZag…

**Noise:** Add Noise…; Despeckle; Dust & Scratches…; Median…; Reduce Noise…

**Pixelate:** Color Halftone…; Crystallize…; Facet; Fragment; Mezzotint…; Mosaic…; Pointillize…

**Render:** Picture Frame…; Tree…; Clouds; Difference Clouds; Fibers…; Lens Flare…; Lighting Effects…

**Sharpen:** Sharpen; Sharpen Edges; Sharpen More; Smart Sharpen…; Unsharp Mask…

**Stylize:** Diffuse…; Emboss…; Extrude…; Find Edges; Oil Paint…; Solarize; Tiles…; Trace Contour…; Wind…

**Other:** Custom…; HSB/HSL; High Pass…; Maximum…; Minimum…; Offset…


## View

**Proof Setup:** Custom…; Working CMYK; Working Cyan Plate; Working Magenta Plate; Working Yellow Plate; Working Black Plate; Working CMY Plates; Internet Standard RGB (sRGB); Color Blindness - Protanopia-type; Color Blindness - Deuteranopia-type

**(menu itself):** Proof Colors; Gamut Warning; Zoom In (Ctrl+Plus); Zoom Out (Ctrl+Minus); Fit on Screen (Ctrl+0); Fit Layer(s) on Screen; 100% (Ctrl+1); 200%; Print Size; Extras; Rulers (Ctrl+R); Snap; Lock Slices; Clear Slices; Pattern Preview; Pixel Art Preview

**Screen Mode:** Standard Screen Mode; Full Screen Mode With Menu Bar; Full Screen Mode

**Show:** Layer Edges; Selection Edges (Ctrl+H); Grid (Ctrl+\); Guides (Ctrl+;); Canvas Guides (Ctrl+;); Count; Slices; Notes; Pixel Grid; Mesh; Edit Pins; All; Show Extras Options…

**Snap To:** Guides (Ctrl+;); Grid (Ctrl+\); Layers; Slices; Document Bounds; All

**Guides:** Lock Guides; Clear Guides; Clear Canvas Guides; New Guide…; New Guide Layout…; New Guides From Shape


## Window

**Workspace:** Essentials; Photography; Painting; Pixel Art; Graphic and Web; Reset Workspace; New Workspace…; Delete Workspace…; Keyboard Shortcuts… (Ctrl+Alt+Shift+K); Lock Workspace

**(menu itself):** Adjustments; Brush Settings; Brushes; Channels; Character; Character Styles; Clone Source; Color; Glyphs; Gradients; Histogram; History; Info; Layer Comps; Layers (F7); Measurement Log; Navigator; Notes; Paragraph; Paragraph Styles; Paths; Patterns; Properties; Shapes; Styles; Swatches; Tool Presets; Options; Tools; Contextual Task Bar


## Not planned

| Menu path | Item | Reason |
|---|---|---|
| File | Open EXR Parts… | EXR and other high-dynamic-range files are not supported: documents are 8-bit. |
| File › Export | Artboards to Files… | Artboards are not part of this app (one document is one design). Waiting for the owner's decision. |
| File › Export | Artboards to PDF… | Artboards are not part of this app (one document is one design). Waiting for the owner's decision. |
| File › Export | Color Lookup Tables… | Exporting a colour look-up table from adjustments is not built; importing .cube/.3dl look-ups works. |
| File › Export | Paths to Illustrator… | There is no Illustrator path format here; Export > SVG saves vector shapes and paths. |
| File › Export | Render Video… | Video is not part of this app: it is built for still posters and thumbnails. |
| File | Place Linked… | Pictures are always embedded in the project file, so there are no linked files to place or package. |
| File | Package… | Pictures are always embedded in the project file, so there are no linked files to place or package. |
| File › Automate | Create Droplet… | A droplet is a stand-alone program made by the host application; use Image Processor or Batch instead. |
| File › Automate | Conditional Mode Change… | There are no colour modes to change between: documents are always 8-bit RGB. |
| File › Automate | Merge to HDR Pro… | Needs a picture-stitching or 32-bit HDR engine that this app does not have. |
| File › Automate | Photomerge… | Needs a picture-stitching or 32-bit HDR engine that this app does not have. |
| File › Scripts | Script Events Manager… | There is no scripting host or file browser (Bridge) in this app. |
| File › Scripts | Browse… | There is no scripting host or file browser (Bridge) in this app. |
| File › Import | Video Frames to Layers… | Video is not part of this app: it is built for still posters and thumbnails. |
| File › Import | Notes… | Notes cannot be imported from other programs, and scanner (WIA) access is an operating-system feature the app does not use. |
| File › Import | WIA Support… | Notes cannot be imported from other programs, and scanner (WIA) access is an operating-system feature the app does not use. |
| File | Print One Copy | The system print dialog cannot be skipped from inside the app; use File > Print. |
| Edit | Perspective Warp | A perspective-warp mesh editor is not built. |
| Edit › Transform | Split Warp Horizontally | Warp here is a set of presets; its grid cannot be split into custom cells. Mesh Warp gives free-form control. |
| Edit › Transform | Split Warp Vertically | Warp here is a set of presets; its grid cannot be split into custom cells. Mesh Warp gives free-form control. |
| Edit › Transform | Split Warp Crosswise | Warp here is a set of presets; its grid cannot be split into custom cells. Mesh Warp gives free-form control. |
| Edit › Transform | Remove Warp Split | Warp here is a set of presets; its grid cannot be split into custom cells. Mesh Warp gives free-form control. |
| Edit › Purge | Video Cache | Video is not part of this app: it is built for still posters and thumbnails. |
| Edit › Presets | Preset Manager… | Brushes, styles, shapes, gradients, patterns and tool presets each have their own panel with save and delete. A single manager window would repeat them. Use Edit > Presets > Export/Import Presets to move them between computers. |
| Edit › Presets | Migrate Presets | There are no older preset folders to migrate from in this app. |
| Edit | Color Settings… | This app works in sRGB only, so there are no colour working spaces to set up. CMYK is handled by the print export on the Design page and checked on screen with View > Proof Setup. |
| Edit | Assign Profile… | Pictures here are always treated as sRGB, so there is no profile to assign. Use View > Proof Setup > Custom to preview how a picture looks in another ICC profile. |
| Edit | Convert to Profile… | Pictures stay in sRGB inside the editor. Colour conversion to CMYK happens only in the print export on the Design page, so a separate convert step would have no effect on the document. |
| Edit | Menus… | The menu bar is fixed, and every command can be found with Edit > Search (Ctrl+F). Custom menu sets and colours are not built. |
| Edit | Toolbar… | The toolbox can be hidden with Window > Tools and set to one or two columns in Preferences > Workspace. Editing which tools it holds is not built. |
| Edit › Preferences | AI Integrations… | This app is local and offline, so it has no online AI services to connect. The picture engine is set up on the Settings page and models on the Models page. |
| Edit › Preferences | Tools… | Tool behaviour is set in each tool's options bar, and tool settings can be saved in Window > Tool Presets. A separate tool preferences page would repeat them. |
| Edit › Preferences | Export… | The export options are set in each export window (format, quality, size, colour). There is no separate quick-export preference page. |
| Edit › Preferences | Scratch Disks… | Memory is managed automatically by the app, so there are no scratch disks to choose. |
| Edit › Preferences | Plugins… | This app has no plugin system, so there is nothing to configure. |
| Edit › Preferences | Enhanced Controls… | There are no separate enhanced controls to switch: every control is always available. |
| Edit › Preferences | RAW Defaults… | Camera RAW files are not part of this app, so there are no RAW defaults. |
| Image › Mode | RGB Color | Documents are always 8-bit RGB, so this conversion does not exist here. |
| Image › Mode | CMYK Color | Documents are always 8-bit RGB, so this conversion does not exist here. |
| Image › Mode | Lab Color | Documents are always 8-bit RGB, so this conversion does not exist here. |
| Image › Mode | Multichannel | Documents are always 8-bit RGB, so this conversion does not exist here. |
| Image › Mode | 8 Bits/Channel | Documents are always 8-bit RGB, so this conversion does not exist here. |
| Image › Mode | 16 Bits/Channel | Documents are always 8-bit RGB, so this conversion does not exist here. |
| Image › Mode | 32 Bits/Channel | Documents are always 8-bit RGB, so this conversion does not exist here. |
| Image › Mode | Color Table… | Documents are always 8-bit RGB, so this conversion does not exist here. |
| Image | Trap… | Trapping is a CMYK print-separation step; documents here are RGB. |
| Layer › New | Background from Layer | The background here is a colour, not a layer. Fill a layer or use the document background colour. |
| Layer › New | Artboard… | Artboards are not part of this app (one document is one design). Waiting for the owner's decision. |
| Layer › New | Artboard from Group | Artboards are not part of this app (one document is one design). Waiting for the owner's decision. |
| Layer › New | Artboard from Layers… | Artboards are not part of this app (one document is one design). Waiting for the owner's decision. |
| Layer › New | Frame from Layers | Video is not part of this app: it is built for still posters and thumbnails. |
| Layer › Smart Filter | Blending Options… | Smart filters do not have their own blend mode and opacity here. |
| Layer › Vector Mask | Link Vector Mask | Vector masks always move with their layer; there is no link to switch off. |
| Layer › Smart Objects | Reveal in Finder | Every smart object is embedded in the project, so there are no linked files to manage. |
| Layer › Smart Objects | Update All Modified Content | Every smart object is embedded in the project, so there are no linked files to manage. |
| Layer › Smart Objects | Relink to File… | Every smart object is embedded in the project, so there are no linked files to manage. |
| Layer › Smart Objects | Embed Linked | Every smart object is embedded in the project, so there are no linked files to manage. |
| Layer › Smart Objects | Embed All Linked | Every smart object is embedded in the project, so there are no linked files to manage. |
| Layer › Smart Objects | Convert to Linked… | Every smart object is embedded in the project, so there are no linked files to manage. |
| Layer › Video Layers | New Blank Video Layer | Video is not part of this app: it is built for still posters and thumbnails. |
| Layer › Video Layers | New Video Layer from File… | Video is not part of this app: it is built for still posters and thumbnails. |
| Layer › Video Layers | Insert Blank Frame | Video is not part of this app: it is built for still posters and thumbnails. |
| Layer › Video Layers | Duplicate Frame | Video is not part of this app: it is built for still posters and thumbnails. |
| Layer › Video Layers | Delete Frame | Video is not part of this app: it is built for still posters and thumbnails. |
| Layer › Video Layers | Replace Footage… | Video is not part of this app: it is built for still posters and thumbnails. |
| Layer › Video Layers | Interpret Footage… | Video is not part of this app: it is built for still posters and thumbnails. |
| Layer › Video Layers | Show Altered Video | Video is not part of this app: it is built for still posters and thumbnails. |
| Layer › Video Layers | Restore Frame | Video is not part of this app: it is built for still posters and thumbnails. |
| Layer › Video Layers | Restore All Frames | Video is not part of this app: it is built for still posters and thumbnails. |
| Layer › Video Layers | Reload Frame | Video is not part of this app: it is built for still posters and thumbnails. |
| Layer › Video Layers | Rasterize | Video is not part of this app: it is built for still posters and thumbnails. |
| Layer › Rasterize | Video | Video is not part of this app: it is built for still posters and thumbnails. |
| Layer › Combine Shapes | Merge Shape Components | Combine Shapes already returns one merged shape, so there are no components left to merge. |
| Type › Anti-Alias | Windows LCD | LCD sub-pixel text depends on the screen it is shown on. Exported posters are plain pixels, so it would make colour fringes in the file. |
| Type › Anti-Alias | Windows | This is a Windows-only screen style. Exported posters do not depend on the operating system, so it is not offered. |
| Type › Language Options | Default Features | Text shaping and right-to-left layout are applied automatically for every language, so there is no separate feature mode to switch. |
| Type › Language Options | East Asian Features | Text shaping and right-to-left layout are applied automatically for every language, so there is no separate feature mode to switch. |
| Type › Language Options | Middle Eastern Features | Text shaping and right-to-left layout are applied automatically for every language, so there is no separate feature mode to switch. |
| Type › Language Options | Middle Eastern & South Asian Composer | Text shaping and right-to-left layout are applied automatically for every language, so there is no separate feature mode to switch. |
| Select | Sky | Finding the sky needs a segmentation model, and no model with a verified licence is bundled. Use Select > Color Range or the Quick Selection and Magic Wand tools instead. |
| Filter | RAW Develop Filter… | Needs a RAW decoder or a 3-D scene-fitting engine that this app does not have. |
| Filter | Adaptive Wide Angle… | Needs a RAW decoder or a 3-D scene-fitting engine that this app does not have. |
| Filter | Vanishing Point… | Needs a RAW decoder or a 3-D scene-fitting engine that this app does not have. |
| Filter › Render | Flame… | Flame draws branching shapes along a path. It is not built. Render > Tree and Picture Frame are available. |
| Filter › Video | De-Interlace… | Video is not part of this app: it is built for still posters and thumbnails. |
| Filter › Video | NTSC Colors | Video is not part of this app: it is built for still posters and thumbnails. |
| View › Proof Setup | Legacy Macintosh RGB (Gamma 1.8) | This is an old Macintosh screen standard that almost no current file or screen uses, so it is not offered. |
| View › Proof Setup | Monitor RGB | The app cannot read your screen's colour profile, so it cannot simulate it. Your display already shows the picture in its own colours. |
| View › Pixel Aspect Ratio | Custom Pixel Aspect Ratio… | Pixel aspect ratios are for video footage. This app is for still posters and thumbnails and always uses square pixels. |
| View › Pixel Aspect Ratio | Square | Pixel aspect ratios are for video footage. This app is for still posters and thumbnails and always uses square pixels. |
| View › Pixel Aspect Ratio | D1/DV NTSC (0.91) | Pixel aspect ratios are for video footage. This app is for still posters and thumbnails and always uses square pixels. |
| View › Pixel Aspect Ratio | D1/DV PAL (1.09) | Pixel aspect ratios are for video footage. This app is for still posters and thumbnails and always uses square pixels. |
| View › Pixel Aspect Ratio | D1/DV NTSC Widescreen (1.21) | Pixel aspect ratios are for video footage. This app is for still posters and thumbnails and always uses square pixels. |
| View › Pixel Aspect Ratio | HDV 1080/DVCPRO HD 720 (1.33) | Pixel aspect ratios are for video footage. This app is for still posters and thumbnails and always uses square pixels. |
| View › Pixel Aspect Ratio | D1/DV PAL Widescreen (1.46) | Pixel aspect ratios are for video footage. This app is for still posters and thumbnails and always uses square pixels. |
| View › Pixel Aspect Ratio | DVCPRO HD 1080/HDV 1080 (1.5) | Pixel aspect ratios are for video footage. This app is for still posters and thumbnails and always uses square pixels. |
| View › Pixel Aspect Ratio | Anamorphic 2:1 (2) | Pixel aspect ratios are for video footage. This app is for still posters and thumbnails and always uses square pixels. |
| View | Pixel Aspect Ratio Correction | Pixel aspect ratios are for video footage. This app is for still posters and thumbnails and always uses square pixels. |
| View | 32-bit Preview Options… | This app works in 8-bit colour, so there is no 32-bit HDR preview to adjust. |
| View | Fit Artboard on Screen | This app has no artboards. Use Fit on Screen to see the whole picture. |
| View | Flip Horizontal | A mirrored display would make every tool move backwards. Use Image > Image Rotation > Flip Canvas Horizontal to mirror the picture itself. |
| View › Show | Target Path | The selected path is always drawn while the Pen or Path Selection tool is active, so there is no separate switch. |
| View › Show | Artboard Guides | This app has no artboards, so there are no artboard guides. |
| View › Show | Smart Guides | View > Snap already lines things up with guides, the grid and layer edges. Separate pink smart guides are not built. |
| View › Show | Brush Preview | The cursor already shows the brush size as an outline. A paint-coloured tip preview is not built. |
| View › Guides | Edit Selected Guides | Guides cannot be selected one by one here. Drag a guide off the picture to delete it, or use Clear Guides. |
| View › Guides | Clear Selected Guides | Guides cannot be selected one by one here. Drag a guide off the picture to delete it, or use Clear Guides. |
| View › Guides | Clear Selected Artboard Guides | This app has no artboards, so there are no artboard guides. |
| Window › Arrange | Tile All Vertically | Documents are shown as tabs in one window. Side-by-side and floating document windows are not built, so use the tabs to switch. |
| Window › Arrange | Tile All Horizontally | Documents are shown as tabs in one window. Side-by-side and floating document windows are not built, so use the tabs to switch. |
| Window › Arrange | 2-up Vertical | Documents are shown as tabs in one window. Side-by-side and floating document windows are not built, so use the tabs to switch. |
| Window › Arrange | 2-up Horizontal | Documents are shown as tabs in one window. Side-by-side and floating document windows are not built, so use the tabs to switch. |
| Window › Arrange | 3-up Vertical | Documents are shown as tabs in one window. Side-by-side and floating document windows are not built, so use the tabs to switch. |
| Window › Arrange | 3-up Horizontal | Documents are shown as tabs in one window. Side-by-side and floating document windows are not built, so use the tabs to switch. |
| Window › Arrange | 3-up Stacked | Documents are shown as tabs in one window. Side-by-side and floating document windows are not built, so use the tabs to switch. |
| Window › Arrange | 4-up | Documents are shown as tabs in one window. Side-by-side and floating document windows are not built, so use the tabs to switch. |
| Window › Arrange | 6-up | Documents are shown as tabs in one window. Side-by-side and floating document windows are not built, so use the tabs to switch. |
| Window › Arrange | Consolidate All to Tabs | Documents are shown as tabs in one window. Side-by-side and floating document windows are not built, so use the tabs to switch. |
| Window › Arrange | Cascade | Documents are shown as tabs in one window. Side-by-side and floating document windows are not built, so use the tabs to switch. |
| Window › Arrange | Tile | Documents are shown as tabs in one window. Side-by-side and floating document windows are not built, so use the tabs to switch. |
| Window › Arrange | Float in Window | Documents are shown as tabs in one window. Side-by-side and floating document windows are not built, so use the tabs to switch. |
| Window › Arrange | Float All in Windows | Documents are shown as tabs in one window. Side-by-side and floating document windows are not built, so use the tabs to switch. |
| Window › Arrange | New Window | Documents are shown as tabs in one window. Side-by-side and floating document windows are not built, so use the tabs to switch. |
| Window › Arrange | Match Zoom | Match Zoom, Location and Rotation work between document windows shown side by side, and this app shows one document at a time. |
| Window › Arrange | Match Location | Match Zoom, Location and Rotation work between document windows shown side by side, and this app shows one document at a time. |
| Window › Arrange | Match Rotation | Match Zoom, Location and Rotation work between document windows shown side by side, and this app shows one document at a time. |
| Window › Arrange | Match All | Match Zoom, Location and Rotation work between document windows shown side by side, and this app shows one document at a time. |
| Window › Workspace | Motion | Motion layouts are for video, which is not part of this app. |
| Window | Actions | Recorded actions would have to replay commands that ask questions in dialogs, which cannot be replayed reliably. Use File > Automate > Batch and Variables > Data Sets for repeat work. |
| Window | Modifier Keys | On-screen Shift, Ctrl and Alt buttons are for touch screens only. This app is used with a keyboard and mouse. |
| Window | Timeline | The Timeline is for video and frame animation, which is not part of this app. |

<div class="newpage"></div>

# Appendix D — Licences of what is bundled or downloaded

| Item | Licence |
|---|---|
| Image models | see Appendix A (all Apache-2.0 or OpenRAIL++, commercial use allowed) |
| stable-diffusion.cpp image engine | downloaded separately (not bundled); it carries its own licence in its repository |
| Real-ESRGAN upscalers | BSD-3-Clause |
| SAM ViT-B, U²-Net-P, IS-Net, Depth Anything V2 Small | Apache-2.0 |
| Bundled fonts (Anton, Bebas Neue, Oswald, Montserrat, Poppins, Playfair, Cairo, Noto families) | SIL Open Font License |
| ag-psd, lcms-wasm / Little CMS, polygon-clipping, nspell | MIT |
| Tesseract OCR (tesseract.js) | Apache-2.0 |
| dictionary-en | MIT AND BSD |
| FOGRA39L Coated press profile (ECI) | free of known copyright restrictions (per the profile's own tag) |

The complete list with copyright notices is in `NOTICES.md` and the `licenses/` folder, and in Help → About. Check each model's card on the Models page before commercial use.
