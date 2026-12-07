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
