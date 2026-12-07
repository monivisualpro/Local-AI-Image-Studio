# Notices and credits

**Local AI Image Studio** — developed by Moni Visual Pro.

## PhotoCraft

Parts of the AI Editor are **ports to TypeScript of algorithms from PhotoCraft**
(<https://github.com/storytold/photocraft>), which is Copyright (c) 2026 ArtCraft Team and the PhotoCraft
contributors and is licensed under **MIT OR Apache-2.0**, at the user's option. We use it under the MIT licence.
The full texts are in `licenses/PhotoCraft-LICENSE-MIT.txt` and `licenses/PhotoCraft-LICENSE-APACHE.txt`.

What was ported (the list is also shown in Help ▸ About; source is in `src/editor/photocraft/`):

| Port | Files |
|---|---|
| Poisson seamless-clone solver with multigrid membrane — Healing brush, Patch | `poisson.ts`, `retouchOps.ts` |
| PatchMatch / EM content-aware fill, proximity match, texture synthesis — Spot healing, Remove, Content-aware move | `inpaint.ts`, `retouchOps.ts` |
| Clone Source model — five slots, scale / rotation / flips, aligned anchor, bilinear resample, overlay blends (Clone Stamp, Healing brush) | `cloneSource.ts` |
| Select and Mask edge refinement — guided filter, smart radius, smooth / feather / contrast / shift edge, decontaminate | `matting.ts` |
| Magnetic lasso — live-wire edge tracing, sub-pixel edge snapping | `magnetic.ts` |
| Brush engine — dynamics, curves, smoothing, tips, textures | `brushEngine.ts`, `brushExtras.ts` |
| Quick Selection — graph-cut selection from a brush stroke, BK max-flow | `segment.ts`, `maxflow.ts` |
| Refine Edge Brush in Select and Mask | `matting.ts` |
| Clone Stamp wrap (periodic sampling) | `cloneSource.ts` |
| Channel Mixer, Selective Color, Hue/Saturation ranges, Black & White weights | `adjustOps.ts` |

These are re-implementations in TypeScript following PhotoCraft's algorithm structure (single-threaded, no SIMD, no
colour adaptation, a different random-number generator), not copies of its Rust source. Each file's header says so.

**Not used:** the PhotoCraft and ArtCraft names, wordmarks, logos and `docs/brand/` assets are trademarks / not open
source and are not part of this application. No PhotoCraft fonts, icons, translations or documentation are bundled.

## Other

- Icons: Lucide (ISC) via the `lucide-react` package.
- Models and their licences are listed in the app's model catalogue and Help ▸ Licences.

### MIT licence (PhotoCraft)

See `licenses/PhotoCraft-LICENSE-MIT.txt`.


## Other third-party code

- **ag-psd** (MIT, https://github.com/Agamnentzar/ag-psd) reads and writes .psd files. It is bundled and runs offline.
- **Tesseract OCR** via **tesseract.js** and **tesseract.js-core** (Apache-2.0, https://github.com/naptha/tesseract.js) plus the `@tesseract.js-data` English, Arabic, Urdu and Hindi language files (npm packages marked MIT; the trained data comes from Tesseract's tessdata_best set, which is Apache-2.0). They run fully offline and power "Check spelling in the picture".
- **lcms-wasm** (MIT, by Matt DesLauriers) wraps **Little CMS** (MIT, https://www.littlecms.com) for ICC colour conversion in print export. The bundled CMYK press profile **FOGRA39L Coated** (ECI) is shipped as `src/assets/profiles/FOGRA39L_coated.icc`; its own copyright tag reads "This profile is free of known copyright restrictions".
- The menu catalogue (`src/editor/menuCatalogData.ts`) follows the menu structure listed in PhotoCraft's `menu_catalog.rs` (MIT OR Apache-2.0): names, order and grouping only. It was last synced with PhotoCraft release v0.23.1 (tagged 2026-11-11; the licence is unchanged, still MIT OR Apache-2.0).
- **polygon-clipping** 0.15.7 (MIT, Copyright (c) 2018 Mike Fogel; contains portions of **martinez** (MIT, Copyright (c) 2016 Alexander Milevski)) does the boolean maths behind Layer > Combine Shapes (unite, subtract, intersect, exclude). Licence text: `node_modules/polygon-clipping/LICENSE.md`.
- **nspell** 2.1.5 (MIT, Copyright (c) 2015 Titus Wormer, https://github.com/wooorm/nspell) checks spelling in Edit > Check Spelling. Licence: `licenses/nspell-LICENSE.txt`.
- **dictionary-en** 4.0.0 (MIT AND BSD, en_US Hunspell dictionary derived from SCOWL, https://github.com/wooorm/dictionaries) is the word list for the spell checker. Its `index.aff` and `index.dic` are copied to `src/assets/dict-en/` and loaded only when the checker runs. Licence: `licenses/dictionary-en-LICENSE.txt`.
