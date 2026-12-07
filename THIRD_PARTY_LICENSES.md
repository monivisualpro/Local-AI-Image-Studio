# Third-party licences

**Local AI Image Studio** is developed by Moni Visual Pro. This file lists the third-party software, fonts, profiles and models the application bundles, downloads or depends on, with their licences. The licence of the application's own code is in `LICENSE`. Credits for the PhotoCraft-derived algorithms are in `NOTICES.md` (full texts in `licenses/`).

How this file was made: the npm table and texts are read from the installed packages (`node_modules`, runtime dependency tree of the packages the app ships). The font, profile and model lists are read from the project files. It is a good-faith inventory, **not legal advice**; regenerate it after you change dependencies. Items I could not verify are marked.

## 1. Bundled with the application (not npm)

| Item | Licence | Source / notes |
|---|---|---|
| Font: Anton | SIL Open Font License 1.1 | Copyright 2020 The Anton Project Authors (https://github.com/googlefonts/AntonFont.git); copyright line read from the bundled font file; the licence is OFL-1.1 as published for these Google Fonts families, text in section 5 |
| Font: Bebas Neue | SIL Open Font License 1.1 | Copyright 2019 The Bebas Neue Project Authors (https://github.com/dharmatype/Bebas-Neue); copyright line read from the bundled font file; the licence is OFL-1.1 as published for these Google Fonts families, text in section 5 |
| Font: Cairo | SIL Open Font License 1.1 | Copyright 2009 The Cairo Project Authors (https://github.com/Gue3bara/Cairo); copyright line read from the bundled font file; the licence is OFL-1.1 as published for these Google Fonts families, text in section 5 |
| Font: Montserrat | SIL Open Font License 1.1 | Copyright 2011 The Montserrat Project Authors (https://github.com/JulietaUla/Montserrat); copyright line read from the bundled font file; the licence is OFL-1.1 as published for these Google Fonts families, text in section 5 |
| Font: Noto Naskh Arabic | SIL Open Font License 1.1 | Copyright 2022 The Noto Project Authors (https://github.com/notofonts/arabic); copyright line read from the bundled font file; the licence is OFL-1.1 as published for these Google Fonts families, text in section 5 |
| Font: Noto Nastaliq Urdu | SIL Open Font License 1.1 | Copyright 2022 The Noto Project Authors (https://github.com/notofonts/nastaliq); copyright line read from the bundled font file; the licence is OFL-1.1 as published for these Google Fonts families, text in section 5 |
| Font: Noto Sans Devanagari | SIL Open Font License 1.1 | Copyright 2022 The Noto Project Authors (https://github.com/notofonts/devanagari); copyright line read from the bundled font file; the licence is OFL-1.1 as published for these Google Fonts families, text in section 5 |
| Font: Oswald | SIL Open Font License 1.1 | Copyright 2016 The Oswald Project Authors (https://github.com/googlefonts/OswaldFont); copyright line read from the bundled font file; the licence is OFL-1.1 as published for these Google Fonts families, text in section 5 |
| Font: Playfair Display | SIL Open Font License 1.1 | Copyright 2017 The Playfair Display Project Authors (with Reserved Font Name) (https://github.com/clauseggers/Playfair-Display); copyright line read from the bundled font file; the licence is OFL-1.1 as published for these Google Fonts families, text in section 5 |
| Font: Poppins | SIL Open Font License 1.1 | Copyright 2020 The Poppins Project Authors (https://github.com/itfoundry/Poppins); copyright line read from the bundled font file; the licence is OFL-1.1 as published for these Google Fonts families, text in section 5 |
| CMYK profile FOGRA39L Coated (`src/assets/profiles/FOGRA39L_coated.icc`) | Free of known copyright restrictions (ECI) | Profile by ECI (European Color Initiative) |
| Little CMS (inside `lcms-wasm`) | MIT | https://www.littlecms.com |
| ONNX Runtime Web WASM (`onnxruntime-web`) | MIT | https://github.com/microsoft/onnxruntime |
| Tesseract OCR engine and language data (`tesseract.js`, `tesseract.js-core`, `@tesseract.js-data/*`) | Apache-2.0 (engine, tesseract.js); the language packages declare MIT in package.json, the upstream Tesseract training data is Apache-2.0 | https://github.com/tesseract-ocr |
| Algorithms ported from PhotoCraft | MIT OR Apache-2.0 (used under MIT) | See `NOTICES.md`, `licenses/PhotoCraft-LICENSE-*.txt` |
| Spell-check dictionary `dictionary-en` | MIT AND BSD | `licenses/dictionary-en-LICENSE.txt` |
| Icons: Lucide (`lucide-react`) | ISC | https://lucide.dev |
| Electron and Chromium (the app shell) | MIT (Electron); Chromium and its components under their own licences | Every packaged installer contains `LICENSE.electron.txt` and `LICENSES.chromium.html` created by Electron; keep them when redistributing. Not inspected from here (no installer was built here) |

## 2. Downloaded by the user on first use (not shipped in the installer)

The engine and the models are downloaded from their publishers when you ask for them. Their licences apply to those files, not to this app.

| Item | Licence | Source |
|---|---|---|
| stable-diffusion.cpp (image engine) | MIT upstream (**not verified from here**: the licence page could not be fetched; check the repository before redistributing it) | https://github.com/leejet/stable-diffusion.cpp |
| FLUX.2 [klein] 4B | Apache-2.0 (commercial use allowed) | https://huggingface.co/black-forest-labs/FLUX.2-klein-4B |
| FLUX.2 [klein] 4B Base | Apache-2.0 (commercial use allowed) | https://huggingface.co/black-forest-labs/FLUX.2-klein-base-4B |
| Qwen-Image Edit 2511 | Apache-2.0 (commercial use allowed) | https://huggingface.co/Qwen/Qwen-Image-Edit-2511 |
| Z-Image Turbo | Apache-2.0 (commercial use allowed) | https://huggingface.co/Tongyi-MAI/Z-Image-Turbo |
| Z-Image (Base) | Apache-2.0 (commercial use allowed) | https://huggingface.co/Tongyi-MAI/Z-Image |
| Stable Diffusion XL 1.0 | CreativeML OpenRAIL++-M (commercial use allowed) | https://huggingface.co/stabilityai/stable-diffusion-xl-base-1.0 |
| FLUX.1 [schnell] | Apache-2.0 (commercial use allowed) | https://huggingface.co/black-forest-labs/FLUX.1-schnell |
| Ovis-Image 7B | Apache-2.0 (commercial use allowed) | https://huggingface.co/AIDC-AI/Ovis-Image-7B |
| Chroma1-HD | Apache-2.0 (commercial use allowed) | https://huggingface.co/lodestones/Chroma1-HD |
| MOSS-Image SFT (5B) | Apache-2.0 (commercial use allowed) | https://huggingface.co/OpenMOSS-Team/MOSS-Image-SFT |
| Depth Anything V2 Small (depth) | Apache-2.0 | https://github.com/DepthAnything/Depth-Anything-V2 |
| Segment Anything ONNX export (object selection) | Apache-2.0 | https://github.com/facebookresearch/segment-anything |
| U-2-Net and DIS ONNX exports (background removal) | Apache-2.0 | https://github.com/xuebinqin/U-2-Net , https://github.com/xuebinqin/DIS |
| Real-ESRGAN x4plus and x4plus anime 6B (upscaler) | BSD-3-Clause | https://github.com/xinntao/Real-ESRGAN |

The model licences above are the ones recorded in the app's model list (`electron/imageModels.json`, `electron/vision.cjs`, `electron/upscaler.cjs`). SDXL uses the CreativeML OpenRAIL++-M licence, which carries use restrictions you must pass on if you redistribute the model.

## 3. npm packages the app ships

175 packages (direct and transitive runtime dependencies). Development-only tools (TypeScript, Vite, Tailwind, Electron Builder, axe-core and so on) are not listed. A few packages in this list (for example `tape` or `@types/node`) are pulled in by the declared dependencies of runtime packages and may not end up in the built app; they are listed to be safe.

| Package | Version | Licence |
|---|---|---|
| @ljharb/now | 1.0.1 | MIT |
| @ljharb/resumer | 0.1.3 | MIT |
| @ljharb/through | 2.3.14 | MIT |
| @protobufjs/aspromise | 1.1.2 | BSD-3-Clause |
| @protobufjs/base64 | 1.1.2 | BSD-3-Clause |
| @protobufjs/codegen | 2.0.5 | BSD-3-Clause |
| @protobufjs/eventemitter | 1.1.1 | BSD-3-Clause |
| @protobufjs/fetch | 1.1.1 | BSD-3-Clause |
| @protobufjs/float | 1.0.2 | BSD-3-Clause |
| @protobufjs/path | 1.1.2 | BSD-3-Clause |
| @protobufjs/pool | 1.1.0 | BSD-3-Clause |
| @protobufjs/utf8 | 1.1.2 | BSD-3-Clause |
| @tesseract.js-data/ara | 1.0.0 | MIT |
| @tesseract.js-data/eng | 1.0.0 | MIT |
| @tesseract.js-data/hin | 1.0.0 | MIT |
| @tesseract.js-data/urd | 1.0.0 | MIT |
| @types/node | 22.20.5 | MIT |
| ag-psd | 34.1.0 | MIT |
| array-buffer-byte-length | 1.0.2 | MIT |
| array.prototype.every | 1.1.7 | MIT |
| array.prototype.flatmap | 1.3.3 | MIT |
| arraybuffer.prototype.slice | 1.0.4 | MIT |
| async-function | 1.0.0 | MIT |
| available-typed-arrays | 1.0.7 | MIT |
| balanced-match | 1.0.2 | MIT |
| base64-js | 1.5.1 | MIT |
| bmp-js | 0.1.0 | MIT |
| brace-expansion | 1.1.22 | MIT |
| call-bind | 1.0.9 | MIT |
| call-bind-apply-helpers | 1.0.2 | MIT |
| call-bound | 1.0.4 | MIT |
| concat-map | 0.0.1 | MIT |
| data-view-buffer | 1.0.2 | MIT |
| data-view-byte-length | 1.0.2 | MIT |
| data-view-byte-offset | 1.0.1 | MIT |
| deep-equal | 2.2.3 | MIT |
| define-data-property | 1.1.4 | MIT |
| define-properties | 1.2.1 | MIT |
| defined | 1.0.1 | MIT |
| dictionary-en | 4.0.0 | (MIT AND BSD) |
| dotignore | 0.1.2 | MIT |
| dunder-proto | 1.0.1 | MIT |
| es-abstract | 1.24.2 | MIT |
| es-abstract-get | 1.0.0 | MIT |
| es-define-property | 1.0.1 | MIT |
| es-errors | 1.3.0 | MIT |
| es-get-iterator | 1.1.3 | MIT |
| es-object-atoms | 1.1.2 | MIT |
| es-set-tostringtag | 2.1.0 | MIT |
| es-shim-unscopables | 1.1.0 | MIT |
| es-to-primitive | 1.3.4 | MIT |
| flatbuffers | 25.9.23 | Apache-2.0 |
| for-each | 0.3.5 | MIT |
| fs.realpath | 1.0.0 | ISC |
| function-bind | 1.1.2 | MIT |
| function.prototype.name | 1.2.0 | MIT |
| functions-have-names | 1.2.3 | MIT |
| generator-function | 2.0.1 | MIT |
| get-intrinsic | 1.3.0 | MIT |
| get-package-type | 0.1.0 | MIT |
| get-proto | 1.0.1 | MIT |
| get-symbol-description | 1.1.0 | MIT |
| glob | 7.2.3 | ISC |
| globalthis | 1.0.4 | MIT |
| gopd | 1.2.0 | MIT |
| guid-typescript | 1.0.9 | ISC |
| has-bigints | 1.1.0 | MIT |
| has-dynamic-import | 2.1.1 | MIT |
| has-property-descriptors | 1.0.2 | MIT |
| has-proto | 1.2.0 | MIT |
| has-symbols | 1.1.0 | MIT |
| has-tostringtag | 1.0.2 | MIT |
| hasown | 2.0.4 | MIT |
| idb-keyval | 6.3.0 | Apache-2.0 |
| inflight | 1.0.6 | ISC |
| inherits | 2.0.4 | ISC |
| internal-slot | 1.1.0 | MIT |
| is-arguments | 1.2.0 | MIT |
| is-array-buffer | 3.0.5 | MIT |
| is-async-function | 2.1.1 | MIT |
| is-bigint | 1.1.0 | MIT |
| is-boolean-object | 1.2.2 | MIT |
| is-buffer | 2.0.5 | MIT |
| is-callable | 1.2.7 | MIT |
| is-core-module | 2.18.0 | MIT |
| is-data-view | 1.0.2 | MIT |
| is-date-object | 1.1.0 | MIT |
| is-document.all | 1.0.0 | MIT |
| is-finalizationregistry | 1.1.1 | MIT |
| is-generator-function | 1.1.2 | MIT |
| is-map | 2.0.3 | MIT |
| is-negative-zero | 2.0.3 | MIT |
| is-number-object | 1.1.1 | MIT |
| is-regex | 1.2.1 | MIT |
| is-set | 2.0.3 | MIT |
| is-shared-array-buffer | 1.0.4 | MIT |
| is-string | 1.1.1 | MIT |
| is-symbol | 1.1.1 | MIT |
| is-typed-array | 1.1.15 | MIT |
| is-url | 1.2.4 | MIT |
| is-weakmap | 2.0.2 | MIT |
| is-weakref | 1.1.1 | MIT |
| is-weakset | 2.0.4 | MIT |
| isarray | 2.0.5 | MIT |
| lcms-wasm | 1.0.5 | MIT |
| long | 5.3.2 | Apache-2.0 |
| lucide-react | 1.59.0 | ISC |
| math-intrinsics | 1.1.0 | MIT |
| minimatch | 3.1.5 | ISC |
| minimist | 1.2.8 | MIT |
| mock-property | 1.1.2 | MIT |
| node-exports-info | 1.6.2 | MIT |
| node-fetch | 2.7.0 | MIT |
| nspell | 2.1.5 | MIT |
| object-inspect | 1.14.0 | MIT |
| object-is | 1.1.6 | MIT |
| object-keys | 1.1.1 | MIT |
| object.assign | 4.1.7 | MIT |
| object.entries | 1.1.9 | MIT |
| once | 1.4.0 | ISC |
| onnxruntime-common | 1.30.0 | MIT |
| onnxruntime-web | 1.30.0 | MIT |
| opencollective-postinstall | 2.0.3 | MIT |
| own-keys | 1.0.2 | MIT |
| pako | 2.1.0 | (MIT AND Zlib) |
| path-is-absolute | 1.0.1 | MIT |
| path-parse | 1.0.7 | MIT |
| platform | 1.3.6 | MIT |
| polygon-clipping | 0.15.7 | MIT |
| possible-typed-array-names | 1.1.0 | MIT |
| protobufjs | 7.6.6 | BSD-3-Clause |
| react | 19.3.0 | MIT |
| react-dom | 19.3.0 | MIT |
| reflect.getprototypeof | 1.0.10 | MIT |
| regenerator-runtime | 0.13.11 | MIT |
| regexp.prototype.flags | 1.5.4 | MIT |
| resolve | 2.0.0-next.7 | MIT |
| robust-predicates | 3.0.3 | Unlicense |
| safe-array-concat | 1.1.4 | MIT |
| safe-push-apply | 1.0.0 | MIT |
| safe-regex-test | 1.1.0 | MIT |
| scheduler | 0.28.0 | MIT |
| semver | 6.3.2 | ISC |
| set-function-length | 1.2.2 | MIT |
| set-function-name | 2.0.2 | MIT |
| set-proto | 1.0.0 | MIT |
| side-channel | 1.1.1 | MIT |
| side-channel-list | 1.0.1 | MIT |
| side-channel-map | 1.0.1 | MIT |
| side-channel-weakmap | 1.0.2 | MIT |
| splaytree | 3.2.4 | MIT |
| stop-iteration-iterator | 1.1.0 | MIT |
| string.prototype.trim | 1.2.11 | MIT |
| string.prototype.trimend | 1.0.10 | MIT |
| string.prototype.trimstart | 1.0.8 | MIT |
| supports-preserve-symlinks-flag | 1.0.0 | MIT |
| tape | 5.11.0 | MIT |
| tesseract.js | 7.0.0 | Apache-2.0 |
| tesseract.js-core | 7.0.0 | Apache-2.0 |
| tr46 | 0.0.3 | MIT |
| typed-array-buffer | 1.0.3 | MIT |
| typed-array-byte-length | 1.0.3 | MIT |
| typed-array-byte-offset | 1.0.5 | MIT |
| typed-array-length | 1.0.8 | MIT |
| unbox-primitive | 1.1.0 | MIT |
| undici-types | 6.21.0 | MIT |
| wasm-feature-detect | 1.10.1 | Apache-2.0 |
| webidl-conversions | 3.0.1 | BSD-2-Clause |
| whatwg-url | 5.0.0 | MIT |
| which-boxed-primitive | 1.1.1 | MIT |
| which-builtin-type | 1.2.1 | MIT |
| which-collection | 1.0.2 | MIT |
| which-typed-array | 1.1.24 | MIT |
| wrappy | 1.0.2 | ISC |
| zlibjs | 0.3.1 | MIT |

## 4. Licence texts of the npm packages

Each licence text appears **once**; the packages that use it are listed under it with their copyright notice (name and year as written in the package). Where a package states no copyright line, the author from its `package.json` is given.

### MIT (145 packages)

```text
Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the "Software"), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.
```

Packages and their copyright notices:

| Package | Version | Copyright notice |
|---|---|---|
| @ljharb/now | 1.0.1 | Copyright (c) 2026 Jordan Harband |
| @ljharb/resumer | 0.1.3 | Copyright (c) 2013 contributors |
| @ljharb/through | 2.3.14 | Copyright (c) 2011 Dominic Tarr |
| @tesseract.js-data/ara | 1.0.0 | Copyright Balearica <admin@scribeocr.com> |
| @tesseract.js-data/eng | 1.0.0 | Copyright Balearica <admin@scribeocr.com> |
| @tesseract.js-data/hin | 1.0.0 | Copyright Balearica <admin@scribeocr.com> |
| @tesseract.js-data/urd | 1.0.0 | Copyright Balearica <admin@scribeocr.com> |
| @types/node | 22.20.5 | Copyright (c) Microsoft Corporation. |
| ag-psd | 34.1.0 | Copyright (c) 2016 Agamnentzar |
| array-buffer-byte-length | 1.0.2 | Copyright (c) 2023 Inspect JS |
| array.prototype.every | 1.1.7 | Copyright (c) 2016 Jordan Harband |
| array.prototype.flatmap | 1.3.3 | Copyright (c) 2017 ECMAScript Shims |
| arraybuffer.prototype.slice | 1.0.4 | Copyright (c) 2023 ECMAScript Shims |
| async-function | 1.0.0 | Copyright (c) 2016 EduardoRFS |
| available-typed-arrays | 1.0.7 | Copyright (c) 2020 Inspect JS |
| balanced-match | 1.0.2 | Copyright (c) 2013 Julian Gruber &lt;julian@juliangruber.com&gt; |
| base64-js | 1.5.1 | Copyright (c) 2014 Jameson Little |
| bmp-js | 0.1.0 | Copyright (c) 2014 @丝刀口 |
| brace-expansion | 1.1.22 | Copyright (c) 2013 Julian Gruber <julian@juliangruber.com> |
| call-bind | 1.0.9 | Copyright (c) 2020 Jordan Harband |
| call-bind-apply-helpers | 1.0.2 | Copyright (c) 2024 Jordan Harband |
| call-bound | 1.0.4 | Copyright (c) 2024 Jordan Harband |
| concat-map | 0.0.1 | James Halliday (package author field; no year stated) |
| data-view-buffer | 1.0.2 | Copyright (c) 2023 Jordan Harband |
| data-view-byte-length | 1.0.2 | Copyright (c) 2024 Jordan Harband |
| data-view-byte-offset | 1.0.1 | Copyright (c) 2024 Jordan Harband |
| deep-equal | 2.2.3 | Copyright (c) 2012, 2013, 2014 James Halliday <mail@substack.net>, 2009 Thomas Robinson <280north.com> |
| define-data-property | 1.1.4 | Copyright (c) 2023 Jordan Harband |
| define-properties | 1.2.1 | Copyright (C) 2015 Jordan Harband |
| defined | 1.0.1 | James Halliday (package author field; no year stated) |
| dotignore | 0.1.2 | Copyright bradleymeck |
| dunder-proto | 1.0.1 | Copyright (c) 2024 ECMAScript Shims |
| es-abstract | 1.24.2 | Copyright (C) 2015 Jordan Harband |
| es-abstract-get | 1.0.0 | Copyright (c) 2026 Jordan Harband |
| es-define-property | 1.0.1 | Copyright (c) 2024 Jordan Harband |
| es-errors | 1.3.0 | Copyright (c) 2024 Jordan Harband |
| es-get-iterator | 1.1.3 | Copyright (c) 2019 Jordan Harband |
| es-object-atoms | 1.1.2 | Copyright (c) 2024 Jordan Harband |
| es-set-tostringtag | 2.1.0 | Copyright (c) 2022 ECMAScript Shims |
| es-shim-unscopables | 1.1.0 | Copyright (c) 2022 Jordan Harband |
| es-to-primitive | 1.3.4 | Copyright (c) 2015 Jordan Harband |
| for-each | 0.3.5 | Copyright (c) 2012 Raynos. |
| function-bind | 1.1.2 | Copyright (c) 2013 Raynos. |
| function.prototype.name | 1.2.0 | Copyright (c) 2016 Jordan Harband |
| functions-have-names | 1.2.3 | Copyright (c) 2019 Jordan Harband |
| generator-function | 2.0.1 | Copyright (c) 2015 Tiancheng “Timothy” Gu |
| get-intrinsic | 1.3.0 | Copyright (c) 2020 Jordan Harband |
| get-package-type | 0.1.0 | Copyright (c) 2020 CFWare, LLC |
| get-proto | 1.0.1 | Copyright (c) 2025 Jordan Harband |
| get-symbol-description | 1.1.0 | Copyright (c) 2021 Inspect JS |
| globalthis | 1.0.4 | Copyright (c) 2016 Jordan Harband |
| gopd | 1.2.0 | Copyright (c) 2022 Jordan Harband |
| has-bigints | 1.1.0 | Copyright (c) 2019 Jordan Harband |
| has-dynamic-import | 2.1.1 | Copyright (c) 2021 Inspect JS |
| has-property-descriptors | 1.0.2 | Copyright (c) 2022 Inspect JS |
| has-proto | 1.2.0 | Copyright (c) 2022 Inspect JS |
| has-symbols | 1.1.0 | Copyright (c) 2016 Jordan Harband |
| has-tostringtag | 1.0.2 | Copyright (c) 2021 Inspect JS |
| hasown | 2.0.4 | Copyright (c) Jordan Harband and contributors |
| internal-slot | 1.1.0 | Copyright (c) 2019 Jordan Harband |
| is-arguments | 1.2.0 | Copyright (c) 2014 Jordan Harband |
| is-array-buffer | 3.0.5 | Copyright (c) 2015 Chen Gengyuan, Inspect JS |
| is-async-function | 2.1.1 | Copyright (c) 2021 Jordan Harband |
| is-bigint | 1.1.0 | Copyright (c) 2018 Jordan Harband |
| is-boolean-object | 1.2.2 | Copyright (c) 2015 Jordan Harband |
| is-buffer | 2.0.5 | Copyright (c) Feross Aboukhadijeh |
| is-callable | 1.2.7 | Copyright (c) 2015 Jordan Harband |
| is-core-module | 2.18.0 | Copyright (c) 2014 Dave Justice |
| is-data-view | 1.0.2 | Copyright (c) 2024 Inspect JS |
| is-date-object | 1.1.0 | Copyright (c) 2015 Jordan Harband |
| is-document.all | 1.0.0 | Copyright (c) 2026 Inspect JS |
| is-finalizationregistry | 1.1.1 | Copyright (c) 2020 Inspect JS |
| is-generator-function | 1.1.2 | Copyright (c) 2014 Jordan Harband |
| is-map | 2.0.3 | Copyright (c) 2019 Inspect JS |
| is-negative-zero | 2.0.3 | Copyright (c) 2014 Jordan Harband |
| is-number-object | 1.1.1 | Copyright (c) 2015 Jordan Harband |
| is-regex | 1.2.1 | Copyright (c) 2014 Jordan Harband |
| is-set | 2.0.3 | Copyright (c) 2019 Inspect JS |
| is-shared-array-buffer | 1.0.4 | Copyright (c) 2021 Inspect JS |
| is-string | 1.1.1 | Copyright (c) 2015 Jordan Harband |
| is-symbol | 1.1.1 | Copyright (c) 2015 Jordan Harband |
| is-typed-array | 1.1.15 | Copyright (c) 2015 Jordan Harband |
| is-url | 1.2.4 | The is-url authors (https://github.com/segmentio/is-url); the package states no year |
| is-weakmap | 2.0.2 | Copyright (c) 2019 Inspect JS |
| is-weakref | 1.1.1 | Copyright (c) 2020 Inspect JS |
| is-weakset | 2.0.4 | Copyright (c) 2019 Inspect JS |
| isarray | 2.0.5 | Copyright (c) 2013 Julian Gruber <julian@juliangruber.com> |
| lcms-wasm | 1.0.5 | Copyright (c) 2024 Matt DesLauriers |
| math-intrinsics | 1.1.0 | Copyright (c) 2024 ECMAScript Shims |
| minimist | 1.2.8 | James Halliday (package author field; no year stated) |
| mock-property | 1.1.2 | Copyright (c) 2022 Jordan Harband |
| node-exports-info | 1.6.2 | Copyright (c) 2022 Inspect JS |
| node-fetch | 2.7.0 | Copyright (c) 2016 David Frank |
| nspell | 2.1.5 | Copyright (c) 2016 Titus Wormer <tituswormer@gmail.com> |
| object-inspect | 1.14.0 | Copyright (c) 2013 James Halliday |
| object-is | 1.1.6 | Copyright (c) 2014 Jordan Harband |
| object-keys | 1.1.1 | Copyright (C) 2013 Jordan Harband |
| object.assign | 4.1.7 | Copyright (c) 2014 Jordan Harband |
| object.entries | 1.1.9 | Copyright (c) 2015 Jordan Harband |
| onnxruntime-common | 1.30.0 | Microsoft Corporation (ONNX Runtime); package author field: fs-eire |
| onnxruntime-web | 1.30.0 | Microsoft Corporation (ONNX Runtime); package author field: fs-eire |
| opencollective-postinstall | 2.0.3 | Copyright (c) 2018 Open Collective |
| own-keys | 1.0.2 | Copyright (c) 2024 Jordan Harband |
| path-is-absolute | 1.0.1 | Copyright (c) Sindre Sorhus <sindresorhus@gmail.com> (sindresorhus.com) |
| path-parse | 1.0.7 | Copyright (c) 2015 Javier Blanco |
| platform | 1.3.6 | Copyright 2014-2020 Benjamin Tan ; Copyright 2011-2013 John-David Dalton |
| polygon-clipping | 0.15.7 | Copyright (c) 2018 Mike Fogel <mike@fogel.ca> - covers everything not specially attributed to others below. ; Copyright (c) 2016 Alexander Milevski <info@w8r.name> - covers all portions originally part of github:w8r/martinez, from which this project was forked on Febuary 2, 2018. |
| possible-typed-array-names | 1.1.0 | Copyright (c) 2024 Jordan Harband |
| react | 19.3.0 | Copyright (c) Meta Platforms, Inc. and affiliates. |
| react-dom | 19.3.0 | Copyright (c) Meta Platforms, Inc. and affiliates. |
| reflect.getprototypeof | 1.0.10 | Copyright (c) 2021 ECMAScript Shims |
| regenerator-runtime | 0.13.11 | Copyright (c) 2014-present, Facebook, Inc. |
| regexp.prototype.flags | 1.5.4 | Copyright (C) 2014 Jordan Harband |
| resolve | 2.0.0-next.7 | Copyright (c) 2012 James Halliday |
| safe-array-concat | 1.1.4 | Copyright (c) 2023 Jordan Harband |
| safe-push-apply | 1.0.0 | Copyright (c) 2024 Jordan Harband |
| safe-regex-test | 1.1.0 | Copyright (c) 2022 Jordan Harband |
| scheduler | 0.28.0 | Copyright (c) Meta Platforms, Inc. and affiliates. |
| set-function-length | 1.2.2 | Copyright (c) Jordan Harband and contributors |
| set-function-name | 2.0.2 | Copyright (c) Jordan Harband and contributors |
| set-proto | 1.0.0 | Copyright (c) 2024 Jordan Harband |
| side-channel | 1.1.1 | Copyright (c) 2019 Jordan Harband |
| side-channel-list | 1.0.1 | Copyright (c) 2024 Jordan Harband |
| side-channel-map | 1.0.1 | Copyright (c) 2024 Jordan Harband |
| side-channel-weakmap | 1.0.2 | Copyright (c) 2019 Jordan Harband |
| splaytree | 3.2.4 | Copyright Alexander Milevski <alex@milevski.co> |
| stop-iteration-iterator | 1.1.0 | Copyright (c) 2023 Jordan Harband |
| string.prototype.trim | 1.2.11 | Copyright (c) 2015 Jordan Harband |
| string.prototype.trimend | 1.0.10 | Copyright (c) 2017 Khaled Al-Ansari |
| string.prototype.trimstart | 1.0.8 | Copyright (c) 2017 Khaled Al-Ansari |
| supports-preserve-symlinks-flag | 1.0.0 | Copyright (c) 2022 Inspect JS |
| tape | 5.11.0 | Copyright (c) 2012 James Halliday |
| tr46 | 0.0.3 | Copyright Sebastian Mayr <npm@smayr.name> |
| typed-array-buffer | 1.0.3 | Copyright (c) 2023 Jordan Harband |
| typed-array-byte-length | 1.0.3 | Copyright (c) 2020 Inspect JS |
| typed-array-byte-offset | 1.0.5 | Copyright (c) 2020 Inspect JS |
| typed-array-length | 1.0.8 | Copyright (c) 2020 Inspect JS |
| unbox-primitive | 1.1.0 | Copyright (c) 2019 Jordan Harband |
| undici-types | 6.21.0 | Copyright (c) Matteo Collina and Undici contributors |
| whatwg-url | 5.0.0 | Copyright (c) 2015–2016 Sebastian Mayr |
| which-boxed-primitive | 1.1.1 | Copyright (c) 2019 Jordan Harband |
| which-builtin-type | 1.2.1 | Copyright (c) 2020 ECMAScript Shims |
| which-collection | 1.0.2 | Copyright (c) 2019 Inspect JS |
| which-typed-array | 1.1.24 | Copyright (c) 2015 Jordan Harband |
| zlibjs | 0.3.1 | Copyright Yuta Imaya |

### BSD-3-Clause (10 packages)

```text
Redistribution and use in source and binary forms, with or without modification, are permitted provided that the following conditions are met:

1. Redistributions of source code must retain the above copyright notice, this list of conditions and the following disclaimer.
2. Redistributions in binary form must reproduce the above copyright notice, this list of conditions and the following disclaimer in the documentation and/or other materials provided with the distribution.
3. Neither the name of the copyright holder nor the names of its contributors may be used to endorse or promote products derived from this software without specific prior written permission.

THIS SOFTWARE IS PROVIDED BY THE COPYRIGHT HOLDERS AND CONTRIBUTORS "AS IS" AND ANY EXPRESS OR IMPLIED WARRANTIES, INCLUDING, BUT NOT LIMITED TO, THE IMPLIED WARRANTIES OF MERCHANTABILITY AND FITNESS FOR A PARTICULAR PURPOSE ARE DISCLAIMED. IN NO EVENT SHALL THE COPYRIGHT HOLDER OR CONTRIBUTORS BE LIABLE FOR ANY DIRECT, INDIRECT, INCIDENTAL, SPECIAL, EXEMPLARY, OR CONSEQUENTIAL DAMAGES (INCLUDING, BUT NOT LIMITED TO, PROCUREMENT OF SUBSTITUTE GOODS OR SERVICES; LOSS OF USE, DATA, OR PROFITS; OR BUSINESS INTERRUPTION) HOWEVER CAUSED AND ON ANY THEORY OF LIABILITY, WHETHER IN CONTRACT, STRICT LIABILITY, OR TORT (INCLUDING NEGLIGENCE OR OTHERWISE) ARISING IN ANY WAY OUT OF THE USE OF THIS SOFTWARE, EVEN IF ADVISED OF THE POSSIBILITY OF SUCH DAMAGE.
```

Packages and their copyright notices:

| Package | Version | Copyright notice |
|---|---|---|
| @protobufjs/aspromise | 1.1.2 | Copyright (c) 2016, Daniel Wirtz  All rights reserved. |
| @protobufjs/base64 | 1.1.2 | Copyright (c) 2016, Daniel Wirtz  All rights reserved. |
| @protobufjs/codegen | 2.0.5 | Copyright (c) 2016, Daniel Wirtz  All rights reserved. |
| @protobufjs/eventemitter | 1.1.1 | Copyright (c) 2016, Daniel Wirtz  All rights reserved. |
| @protobufjs/fetch | 1.1.1 | Copyright (c) 2016, Daniel Wirtz  All rights reserved. |
| @protobufjs/float | 1.0.2 | Copyright (c) 2016, Daniel Wirtz  All rights reserved. |
| @protobufjs/path | 1.1.2 | Copyright (c) 2016, Daniel Wirtz  All rights reserved. |
| @protobufjs/pool | 1.1.0 | Copyright (c) 2016, Daniel Wirtz  All rights reserved. |
| @protobufjs/utf8 | 1.1.2 | Copyright (c) 2016, Daniel Wirtz  All rights reserved. |
| protobufjs | 7.6.6 | Copyright (c) 2016, Daniel Wirtz  All rights reserved. |

### Apache-2.0 (6 packages)

Full text in section 6 of this file. Notices:

| Package | Version | Copyright notice |
|---|---|---|
| flatbuffers | 25.9.23 | The FlatBuffers project (Google), per package author field |
| idb-keyval | 6.3.0 | Copyright 2016, Jake Archibald |
| long | 5.3.2 | Daniel Wirtz (package author field) |
| tesseract.js | 7.0.0 | tesseract.js contributors (https://github.com/naptha/tesseract.js) |
| tesseract.js-core | 7.0.0 | antimatter15 (package author field); contains the Tesseract OCR engine, Apache-2.0 |
| wasm-feature-detect | 1.10.1 | Surma (package author field) |

### ISC (10 packages)

```text
Permission to use, copy, modify, and/or distribute this software for any purpose with or without fee is hereby granted, provided that the above copyright notice and this permission notice appear in all copies.

THE SOFTWARE IS PROVIDED "AS IS" AND THE AUTHOR DISCLAIMS ALL WARRANTIES WITH REGARD TO THIS SOFTWARE INCLUDING ALL IMPLIED WARRANTIES OF MERCHANTABILITY AND FITNESS. IN NO EVENT SHALL THE AUTHOR BE LIABLE FOR ANY SPECIAL, DIRECT, INDIRECT, OR CONSEQUENTIAL DAMAGES OR ANY DAMAGES WHATSOEVER RESULTING FROM LOSS OF USE, DATA OR PROFITS, WHETHER IN AN ACTION OF CONTRACT, NEGLIGENCE OR OTHER TORTIOUS ACTION, ARISING OUT OF OR IN CONNECTION WITH THE USE OR PERFORMANCE OF THIS SOFTWARE.
```

Packages and their copyright notices:

| Package | Version | Copyright notice |
|---|---|---|
| fs.realpath | 1.0.0 | Copyright (c) Isaac Z. Schlueter and Contributors ; Copyright Joyent, Inc. and other Node contributors. |
| glob | 7.2.3 | Copyright (c) Isaac Z. Schlueter and Contributors |
| guid-typescript | 1.0.9 | Copyright nicolas |
| inflight | 1.0.6 | Copyright (c) Isaac Z. Schlueter |
| inherits | 2.0.4 | Copyright (c) Isaac Z. Schlueter |
| lucide-react | 1.59.0 | Copyright (c) 2026 Lucide Icons and Contributors ; Copyright (c) 2013-present Cole Bemis |
| minimatch | 3.1.5 | Copyright (c) Isaac Z. Schlueter and Contributors |
| once | 1.4.0 | Copyright (c) Isaac Z. Schlueter and Contributors |
| semver | 6.3.2 | Copyright (c) Isaac Z. Schlueter and Contributors |
| wrappy | 1.0.2 | Copyright (c) Isaac Z. Schlueter and Contributors |

### BSD-2-Clause (1 packages)

```text
Redistribution and use in source and binary forms, with or without modification, are permitted provided that the following conditions are met:

1. Redistributions of source code must retain the above copyright notice, this list of conditions and the following disclaimer.
2. Redistributions in binary form must reproduce the above copyright notice, this list of conditions and the following disclaimer in the documentation and/or other materials provided with the distribution.

THIS SOFTWARE IS PROVIDED BY THE COPYRIGHT HOLDERS AND CONTRIBUTORS "AS IS" AND ANY EXPRESS OR IMPLIED WARRANTIES, INCLUDING, BUT NOT LIMITED TO, THE IMPLIED WARRANTIES OF MERCHANTABILITY AND FITNESS FOR A PARTICULAR PURPOSE ARE DISCLAIMED. IN NO EVENT SHALL THE COPYRIGHT HOLDER OR CONTRIBUTORS BE LIABLE FOR ANY DIRECT, INDIRECT, INCIDENTAL, SPECIAL, EXEMPLARY, OR CONSEQUENTIAL DAMAGES (INCLUDING, BUT NOT LIMITED TO, PROCUREMENT OF SUBSTITUTE GOODS OR SERVICES; LOSS OF USE, DATA, OR PROFITS; OR BUSINESS INTERRUPTION) HOWEVER CAUSED AND ON ANY THEORY OF LIABILITY, WHETHER IN CONTRACT, STRICT LIABILITY, OR TORT (INCLUDING NEGLIGENCE OR OTHERWISE) ARISING IN ANY WAY OUT OF THE USE OF THIS SOFTWARE, EVEN IF ADVISED OF THE POSSIBILITY OF SUCH DAMAGE.
```

Packages and their copyright notices:

| Package | Version | Copyright notice |
|---|---|---|
| webidl-conversions | 3.0.1 | Copyright (c) 2014, Domenic Denicola |

### Packages with their own licence text

#### dictionary-en@4.0.0 — MIT AND BSD

Copyright: COPYRIGHT, SOURCES, and CREDITS: ; Copyright 2000-2018 by Kevin Atkinson ; Copyright (c) J Ross Beresford 1993-1999. All Rights Reserved.

```text
en_US Hunspell Dictionary
Version 2020.12.07
Mon Dec 7 20:14:35 2020 -0500 [5ef55f9]
http://wordlist.sourceforge.net

README file for English Hunspell dictionaries derived from SCOWL.

These dictionaries are created using the speller/make-hunspell-dict
script in SCOWL.

The following dictionaries are available:

  en_US (American)
  en_CA (Canadian)
  en_GB-ise (British with "ise" spelling)
  en_GB-ize (British with "ize" spelling)
  en_AU (Australian)

  en_US-large
  en_CA-large
  en_GB-large (with both "ise" and "ize" spelling)
  en_AU-large

The normal (non-large) dictionaries correspond to SCOWL size 60 and,
to encourage consistent spelling, generally only include one spelling
variant for a word.  The large dictionaries correspond to SCOWL size
70 and may include multiple spelling for a word when both variants are
considered almost equal.  The larger dictionaries however (1) have not
been as carefully checked for errors as the normal dictionaries and
thus may contain misspelled or invalid words; and (2) contain
uncommon, yet valid, words that might cause problems as they are
likely to be misspellings of more common words (for example, "ort" and
"calender").

To get an idea of the difference in size, here are 25 random words
only found in the large dictionary for American English:

  Bermejo Freyr's Guenevere Hatshepsut Nottinghamshire arrestment
  crassitudes crural dogwatches errorless fetial flaxseeds godroon
  incretion jalapeño's kelpie kishkes neuroglias pietisms pullulation
  stemwinder stenoses syce thalassic zees

The en_US, en_CA and en_AU are the official dictionaries for Hunspell.
The en_GB and large dictionaries are made available on an experimental
basis.  If you find them useful please send me a quick email at
kevina@gnu.org.

If none of these dictionaries suite you (for example, maybe you want
the normal dictionary that also includes common variants) additional
dictionaries can be generated at http://app.aspell.net/create or by
modifying speller/make-hunspell-dict in SCOWL.  Please do let me know
if you end up publishing a customized dictionary.

If a word is not found in the dictionary or a word is there you think
shouldn't be, you can lookup the word up at http://app.aspell.net/lookup
to help determine why that is.

General comments on these list can be sent directly to me at
kevina@gnu.org or to the wordlist-devel mailing lists
(https://lists.sourceforge.net/lists/listinfo/wordlist-devel).  If you
have specific issues with any of these dictionaries please file a bug
report at https://github.com/kevina/wordlist/issues.

IMPORTANT CHANGES INTRODUCED In 2016.11.20:

New Australian dictionaries thanks to the work of Benjamin Titze
(btitze@protonmail.ch).

IMPORTANT CHANGES INTRODUCED IN 2016.04.24:

The dictionaries are now in UTF-8 format instead of ISO-8859-1.  This
was required to handle smart quotes correctly.

IMPORTANT CHANGES INTRODUCED IN 2016.01.19:

"SET UTF8" was changes to "SET UTF-8" in the affix file as some
versions of Hunspell do not recognize "UTF8".

ADDITIONAL NOTES:

The NOSUGGEST flag was added to certain taboo words.  While I made an
honest attempt to flag the strongest taboo words with the NOSUGGEST
flag, I MAKE NO GUARANTEE THAT I FLAGGED EVERY POSSIBLE TABOO WORD.
The list was originally derived from Németh László, however I removed
some words which, while being considered taboo by some dictionaries,
are not really considered swear words in today's society.

COPYRIGHT, SOURCES, and CREDITS:

The English dictionaries come directly from SCOWL
and is thus under the same copyright of SCOWL.  The affix file is
a heavily modified version of the original english.aff file which was
released as part of Geoff Kuenning's Ispell and as such is covered by
his BSD license.  Part of SCOWL is also based on Ispell thus the
Ispell copyright is included with the SCOWL copyright.

The collective work is Copyright 2000-2018 by Kevin Atkinson as well
as any of the copyrights mentioned below:

  Copyright 2000-2018 by Kevin Atkinson

  Permission to use, copy, modify, distribute and sell these word
  lists, the associated scripts, the output created from the scripts,
  and its documentation for any purpose is hereby granted without fee,
  provided that the above copyright notice appears in all copies and
  that both that copyright notice and this permission notice appear in
  supporting documentation. Kevin Atkinson makes no representations
  about the suitability of this array for any purpose. It is provided
  "as is" without express or implied warranty.

Alan Beale <biljir@pobox.com> also deserves special credit as he has,
in addition to providing the 12Dicts package and being a major
contributor to the ENABLE word list, given me an incredible amount of
feedback and created a number of special lists (those found in the
Supplement) in order to help improve the overall quality of SCOWL.

The 10 level includes the 1000 most common English words (according to
the Moby (TM) Words II [MWords] package), a subset of the 1000 most
common words on the Internet (again, according to Moby Words II), and
frequently class 16 from Brian Kelk's "UK English Wordlist
with Frequency Classification".

The MWords package was explicitly placed in the public domain:

    The Moby lexicon project is complete and has
    been place into the public domain. Use, sell,
    rework, excerpt and use in any way on any platform.

    Placing this material on internal or public servers is
    also encouraged. The compiler is not aware of any
    export restrictions so freely distribute world-wide.

    You can verify the public domain status by contacting

    Grady Ward
    3449 Martha Ct.
    Arcata, CA  95521-4884

    grady@netcom.com
    grady@northcoast.com

The "UK English Wordlist With Frequency Classification" is also in the
Public Domain:

  Date: Sat, 08 Jul 2000 20:27:21 +0100
  From: Brian Kelk <Brian.Kelk@cl.cam.ac.uk>

  > I was wondering what the copyright status of your "UK English
  > Wordlist With Frequency Classification" word list as it seems to
  > be lacking any copyright notice.

  There were many many sources in total, but any text marked
  "copyright" was avoided. Locally-written documentation was one
  source. An earlier version of the list resided in a filespace called
  PUBLIC on the University mainframe, because it was considered public
  domain.

  Date: Tue, 11 Jul 2000 19:31:34 +0100

  > So are you saying your word list is also in the public domain?

  That is the intention.

The 20 level includes frequency classes 7-15 from Brian's word list.

The 35 level includes frequency classes 2-6 and words appearing in at
least 11 of 12 dictionaries as indicated in the 12Dicts package.  All
words from the 12Dicts package have had likely inflections added via
my inflection database.

The 12Dicts package and Supplement is in the Public Domain.

The WordNet database, which was used in the creation of the
Inflections database, is under the following copyright:

  This software and database is being provided to you, the LICENSEE,
  by Princeton University under the following license.  By obtaining,
  using and/or copying this software and database, you agree that you
  have read, understood, and will comply with these terms and
  conditions.:

  Permission to use, copy, modify and distribute this software and
  database and its documentation for any purpose and without fee or
  royalty is hereby granted, provided that you agree to comply with
  the following copyright notice and statements, including the
  disclaimer, and that the same appear on ALL copies of the software,
  database and documentation, including modifications that you make
  for internal use or for distribution.

  WordNet 1.6 Copyright 1997 by Princeton University.  All rights
  reserved.

  THIS SOFTWARE AND DATABASE IS PROVIDED "AS IS" AND PRINCETON
  UNIVERSITY MAKES NO REPRESENTATIONS OR WARRANTIES, EXPRESS OR
  IMPLIED.  BY WAY OF EXAMPLE, BUT NOT LIMITATION, PRINCETON
  UNIVERSITY MAKES NO REPRESENTATIONS OR WARRANTIES OF MERCHANT-
  ABILITY OR FITNESS FOR ANY PARTICULAR PURPOSE OR THAT THE USE OF THE
  LICENSED SOFTWARE, DATABASE OR DOCUMENTATION WILL NOT INFRINGE ANY
  THIRD PARTY PATENTS, COPYRIGHTS, TRADEMARKS OR OTHER RIGHTS.

  The name of Princeton University or Princeton may not be used in
  advertising or publicity pertaining to distribution of the software
  and/or database.  Title to copyright in this software, database and
  any associated documentation shall at all times remain with
  Princeton University and LICENSEE agrees to preserve same.

The 40 level includes words from Alan's 3esl list found in version 4.0
of his 12dicts package.  Like his other stuff the 3esl list is also in the
public domain.

The 50 level includes Brian's frequency class 1, words appearing
in at least 5 of 12 of the dictionaries as indicated in the 12Dicts
package, and uppercase words in at least 4 of the previous 12
dictionaries.  A decent number of proper names is also included: The
top 1000 male, female, and Last names from the 1990 Census report; a
list of names sent to me by Alan Beale; and a few names that I added
myself.  Finally a small list of abbreviations not commonly found in
other word lists is included.

The name files form the Census report is a government document which I
don't think can be copyrighted.

The file special-jargon.50 uses common.lst and word.lst from the
"Unofficial Jargon File Word Lists" which is derived from "The Jargon
File".  All of which is in the Public Domain.  This file also contain
a few extra UNIX terms which are found in the file "unix-terms" in the
special/ directory.

The 55 level includes words from Alan's 2of4brif list found in version
4.0 of his 12dicts package.  Like his other stuff the 2of4brif is also
in the public domain.

The 60 level includes all words appearing in at least 2 of the 12
dictionaries as indicated by the 12Dicts package.

The 70 level includes Brian's frequency class 0 and the 74,550 common
dictionary words from the MWords package.  The common dictionary words,
like those from the 12Dicts package, have had all likely inflections
added.  The 70 level also included the 5desk list from version 4.0 of
the 12Dics package which is in the public domain.

The 80 level includes the ENABLE word list, all the lists in the
ENABLE supplement package (except for ABLE), the "UK Advanced Cryptics
Dictionary" (UKACD), the list of signature words from the YAWL package,
and the 10,196 places list from the MWords package.

The ENABLE package, mainted by M\Cooper <thegrendel@theriver.com>,
is in the Public Domain:

  The ENABLE master word list, WORD.LST, is herewith formally released
  into the Public Domain. Anyone is free to use it or distribute it in
  any manner they see fit. No fee or registration is required for its
  use nor are "contributions" solicited (if you feel you absolutely
  must contribute something for your own peace of mind, the authors of
  the ENABLE list ask that you make a donation on their behalf to your
  favorite charity). This word list is our gift to the Scrabble
  community, as an alternate to "official" word lists. Game designers
  may feel free to incorporate the WORD.LST into their games. Please
  mention the source and credit us as originators of the list. Note
  that if you, as a game designer, use the WORD.LST in your product,
  you may still copyright and protect your product, but you may *not*
  legally copyright or in any way restrict redistribution of the
  WORD.LST portion of your product. This *may* under law restrict your
  rights to restrict your users' rights, but that is only fair.

UKACD, by J Ross Beresford <ross@bryson.demon.co.uk>, is under the
following copyright:

  Copyright (c) J Ross Beresford 1993-1999. All Rights Reserved.

  The following restriction is placed on the use of this publication:
  if The UK Advanced Cryptics Dictionary is used in a software package
  or redistributed in any form, the copyright notice must be
  prominently displayed and the text of this document must be included
  verbatim.

  There are no other restrictions: I would like to see the list
  distributed as widely as possible.

The 95 level includes the 354,984 single words, 256,772 compound
words, 4,946 female names and the 3,897 male names, and 21,986 names
from the MWords package, ABLE.LST from the ENABLE Supplement, and some
additional words found in my part-of-speech database that were not
found anywhere else.

Accent information was taken from UKACD.

The VarCon package was used to create the American, British, Canadian,
and Australian word list.  It is under the following copyright:

  Copyright 2000-2016 by Kevin Atkinson

  Permission to use, copy, modify, distribute and sell this array, the
  associated software, and its documentation for any purpose is hereby
  granted without fee, provided that the above copyright notice appears
  in all copies and that both that copyright notice and this permission
  notice appear in supporting documentation. Kevin Atkinson makes no
  representations about the suitability of this array for any
  purpose. It is provided "as is" without express or implied warranty.

  Copyright 2016 by Benjamin Titze

  Permission to use, copy, modify, distribute and sell this array, the
  associated software, and its documentation for any purpose is hereby
  granted without fee, provided that the above copyright notice appears
  in all copies and that both that copyright notice and this permission
  notice appear in supporting documentation. Benjamin Titze makes no
  representations about the suitability of this array for any
  purpose. It is provided "as is" without express or implied warranty.

  Since the original words lists come from the Ispell distribution:

  Copyright 1993, Geoff Kuenning, Granada Hills, CA
  All rights reserved.

  Redistribution and use in source and binary forms, with or without
  modification, are permitted provided that the following conditions
  are met:

  1. Redistributions of source code must retain the above copyright
     notice, this list of conditions and the following disclaimer.
  2. Redistributions in binary form must reproduce the above copyright
     notice, this list of conditions and the following disclaimer in the
     documentation and/or other materials provided with the distribution.
  3. All modifications to the source code must be clearly marked as
     such.  Binary redistributions based on modified source code
     must be clearly marked as modified versions in the documentation
     and/or other materials provided with the distribution.
  (clause 4 removed with permission from Geoff Kuenning)
  5. The name of Geoff Kuenning may not be used to endorse or promote
     products derived from this software without specific prior
     written permission.

  THIS SOFTWARE IS PROVIDED BY GEOFF KUENNING AND CONTRIBUTORS ``AS IS'' AND
  ANY EXPRESS OR IMPLIED WARRANTIES, INCLUDING, BUT NOT LIMITED TO, THE
  IMPLIED WARRANTIES OF MERCHANTABILITY AND FITNESS FOR A PARTICULAR PURPOSE
  ARE DISCLAIMED.  IN NO EVENT SHALL GEOFF KUENNING OR CONTRIBUTORS BE LIABLE
  FOR ANY DIRECT, INDIRECT, INCIDENTAL, SPECIAL, EXEMPLARY, OR CONSEQUENTIAL
  DAMAGES (INCLUDING, BUT NOT LIMITED TO, PROCUREMENT OF SUBSTITUTE GOODS
  OR SERVICES; LOSS OF USE, DATA, OR PROFITS; OR BUSINESS INTERRUPTION)
  HOWEVER CAUSED AND ON ANY THEORY OF LIABILITY, WHETHER IN CONTRACT, STRICT
  LIABILITY, OR TORT (INCLUDING NEGLIGENCE OR OTHERWISE) ARISING IN ANY WAY
  OUT OF THE USE OF THIS SOFTWARE, EVEN IF ADVISED OF THE POSSIBILITY OF
  SUCH DAMAGE.

Build Date: Mon Dec  7 20:19:27 EST 2020
Wordlist Command: mk-list --accents=strip en_US 60
```

#### pako@2.1.0 — MIT AND Zlib

Copyright: Copyright (C) 2014-2017 by Vitaly Puzrin and Andrei Tuputcyn

```text
(The MIT License)

Copyright (C) 2014-2017 by Vitaly Puzrin and Andrei Tuputcyn

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in
all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN
THE SOFTWARE.
```

#### robust-predicates@3.0.3 — Unlicense

Copyright: Copyright Vladimir Agafonkin

```text
This is free and unencumbered software released into the public domain.

Anyone is free to copy, modify, publish, use, compile, sell, or
distribute this software, either in source code form or as a compiled
binary, for any purpose, commercial or non-commercial, and by any
means.

In jurisdictions that recognize copyright laws, the author or authors
of this software dedicate any and all copyright interest in the
software to the public domain. We make this dedication for the benefit
of the public at large and to the detriment of our heirs and
successors. We intend this dedication to be an overt act of
relinquishment in perpetuity of all present and future rights to this
software under copyright law.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND,
EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF
MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT.
IN NO EVENT SHALL THE AUTHORS BE LIABLE FOR ANY CLAIM, DAMAGES OR
OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE,
ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR
OTHER DEALINGS IN THE SOFTWARE.

For more information, please refer to <http://unlicense.org>
```

## 5. SIL Open Font License 1.1 (fonts)

Each font above is Copyright by its Project Authors (named in section 1) and is licensed under the SIL Open Font License, Version 1.1. Text (from the Google Fonts distribution of Anton):

```text
This Font Software is licensed under the SIL Open Font License, Version 1.1.
This license is copied below, and is also available with a FAQ at:
http://scripts.sil.org/OFL


-----------------------------------------------------------
SIL OPEN FONT LICENSE Version 1.1 - 26 February 2007
-----------------------------------------------------------

PREAMBLE
The goals of the Open Font License (OFL) are to stimulate worldwide
development of collaborative font projects, to support the font creation
efforts of academic and linguistic communities, and to provide a free and
open framework in which fonts may be shared and improved in partnership
with others.

The OFL allows the licensed fonts to be used, studied, modified and
redistributed freely as long as they are not sold by themselves. The
fonts, including any derivative works, can be bundled, embedded, 
redistributed and/or sold with any software provided that any reserved
names are not used by derivative works. The fonts and derivatives,
however, cannot be released under any other type of license. The
requirement for fonts to remain under this license does not apply
to any document created using the fonts or their derivatives.

DEFINITIONS
"Font Software" refers to the set of files released by the Copyright
Holder(s) under this license and clearly marked as such. This may
include source files, build scripts and documentation.

"Reserved Font Name" refers to any names specified as such after the
copyright statement(s).

"Original Version" refers to the collection of Font Software components as
distributed by the Copyright Holder(s).

"Modified Version" refers to any derivative made by adding to, deleting,
or substituting -- in part or in whole -- any of the components of the
Original Version, by changing formats or by porting the Font Software to a
new environment.

"Author" refers to any designer, engineer, programmer, technical
writer or other person who contributed to the Font Software.

PERMISSION & CONDITIONS
Permission is hereby granted, free of charge, to any person obtaining
a copy of the Font Software, to use, study, copy, merge, embed, modify,
redistribute, and sell modified and unmodified copies of the Font
Software, subject to the following conditions:

1) Neither the Font Software nor any of its individual components,
in Original or Modified Versions, may be sold by itself.

2) Original or Modified Versions of the Font Software may be bundled,
redistributed and/or sold with any software, provided that each copy
contains the above copyright notice and this license. These can be
included either as stand-alone text files, human-readable headers or
in the appropriate machine-readable metadata fields within text or
binary files as long as those fields can be easily viewed by the user.

3) No Modified Version of the Font Software may use the Reserved Font
Name(s) unless explicit written permission is granted by the corresponding
Copyright Holder. This restriction only applies to the primary font name as
presented to the users.

4) The name(s) of the Copyright Holder(s) or the Author(s) of the Font
Software shall not be used to promote, endorse or advertise any
Modified Version, except to acknowledge the contribution(s) of the
Copyright Holder(s) and the Author(s) or with their explicit written
permission.

5) The Font Software, modified or unmodified, in part or in whole,
must be distributed entirely under this license, and must not be
distributed under any other license. The requirement for fonts to
remain under this license does not apply to any document created
using the Font Software.

TERMINATION
This license becomes null and void if any of the above conditions are
not met.

DISCLAIMER
THE FONT SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND,
EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO ANY WARRANTIES OF
MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT
OF COPYRIGHT, PATENT, TRADEMARK, OR OTHER RIGHT. IN NO EVENT SHALL THE
COPYRIGHT HOLDER BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY,
INCLUDING ANY GENERAL, SPECIAL, INDIRECT, INCIDENTAL, OR CONSEQUENTIAL
DAMAGES, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING
FROM, OUT OF THE USE OR INABILITY TO USE THE FONT SOFTWARE OR FROM
OTHER DEALINGS IN THE FONT SOFTWARE.
```

## 6. Apache License 2.0 (full text)

Applies to the Apache-2.0 packages, models and tools listed above.

```text
Apache License
                           Version 2.0, January 2004
                        http://www.apache.org/licenses/

   TERMS AND CONDITIONS FOR USE, REPRODUCTION, AND DISTRIBUTION

   1. Definitions.

      "License" shall mean the terms and conditions for use, reproduction,
      and distribution as defined by Sections 1 through 9 of this document.

      "Licensor" shall mean the copyright owner or entity authorized by
      the copyright owner that is granting the License.

      "Legal Entity" shall mean the union of the acting entity and all
      other entities that control, are controlled by, or are under common
      control with that entity. For the purposes of this definition,
      "control" means (i) the power, direct or indirect, to cause the
      direction or management of such entity, whether by contract or
      otherwise, or (ii) ownership of fifty percent (50%) or more of the
      outstanding shares, or (iii) beneficial ownership of such entity.

      "You" (or "Your") shall mean an individual or Legal Entity
      exercising permissions granted by this License.

      "Source" form shall mean the preferred form for making modifications,
      including but not limited to software source code, documentation
      source, and configuration files.

      "Object" form shall mean any form resulting from mechanical
      transformation or translation of a Source form, including but
      not limited to compiled object code, generated documentation,
      and conversions to other media types.

      "Work" shall mean the work of authorship, whether in Source or
      Object form, made available under the License, as indicated by a
      copyright notice that is included in or attached to the work
      (an example is provided in the Appendix below).

      "Derivative Works" shall mean any work, whether in Source or Object
      form, that is based on (or derived from) the Work and for which the
      editorial revisions, annotations, elaborations, or other modifications
      represent, as a whole, an original work of authorship. For the purposes
      of this License, Derivative Works shall not include works that remain
      separable from, or merely link (or bind by name) to the interfaces of,
      the Work and Derivative Works thereof.

      "Contribution" shall mean any work of authorship, including
      the original version of the Work and any modifications or additions
      to that Work or Derivative Works thereof, that is intentionally
      submitted to Licensor for inclusion in the Work by the copyright owner
      or by an individual or Legal Entity authorized to submit on behalf of
      the copyright owner. For the purposes of this definition, "submitted"
      means any form of electronic, verbal, or written communication sent
      to the Licensor or its representatives, including but not limited to
      communication on electronic mailing lists, source code control systems,
      and issue tracking systems that are managed by, or on behalf of, the
      Licensor for the purpose of discussing and improving the Work, but
      excluding communication that is conspicuously marked or otherwise
      designated in writing by the copyright owner as "Not a Contribution."

      "Contributor" shall mean Licensor and any individual or Legal Entity
      on behalf of whom a Contribution has been received by Licensor and
      subsequently incorporated within the Work.

   2. Grant of Copyright License. Subject to the terms and conditions of
      this License, each Contributor hereby grants to You a perpetual,
      worldwide, non-exclusive, no-charge, royalty-free, irrevocable
      copyright license to reproduce, prepare Derivative Works of,
      publicly display, publicly perform, sublicense, and distribute the
      Work and such Derivative Works in Source or Object form.

   3. Grant of Patent License. Subject to the terms and conditions of
      this License, each Contributor hereby grants to You a perpetual,
      worldwide, non-exclusive, no-charge, royalty-free, irrevocable
      (except as stated in this section) patent license to make, have made,
      use, offer to sell, sell, import, and otherwise transfer the Work,
      where such license applies only to those patent claims licensable
      by such Contributor that are necessarily infringed by their
      Contribution(s) alone or by combination of their Contribution(s)
      with the Work to which such Contribution(s) was submitted. If You
      institute patent litigation against any entity (including a
      cross-claim or counterclaim in a lawsuit) alleging that the Work
      or a Contribution incorporated within the Work constitutes direct
      or contributory patent infringement, then any patent licenses
      granted to You under this License for that Work shall terminate
      as of the date such litigation is filed.

   4. Redistribution. You may reproduce and distribute copies of the
      Work or Derivative Works thereof in any medium, with or without
      modifications, and in Source or Object form, provided that You
      meet the following conditions:

      (a) You must give any other recipients of the Work or
          Derivative Works a copy of this License; and

      (b) You must cause any modified files to carry prominent notices
          stating that You changed the files; and

      (c) You must retain, in the Source form of any Derivative Works
          that You distribute, all copyright, patent, trademark, and
          attribution notices from the Source form of the Work,
          excluding those notices that do not pertain to any part of
          the Derivative Works; and

      (d) If the Work includes a "NOTICE" text file as part of its
          distribution, then any Derivative Works that You distribute must
          include a readable copy of the attribution notices contained
          within such NOTICE file, excluding those notices that do not
          pertain to any part of the Derivative Works, in at least one
          of the following places: within a NOTICE text file distributed
          as part of the Derivative Works; within the Source form or
          documentation, if provided along with the Derivative Works; or,
          within a display generated by the Derivative Works, if and
          wherever such third-party notices normally appear. The contents
          of the NOTICE file are for informational purposes only and
          do not modify the License. You may add Your own attribution
          notices within Derivative Works that You distribute, alongside
          or as an addendum to the NOTICE text from the Work, provided
          that such additional attribution notices cannot be construed
          as modifying the License.

      You may add Your own copyright statement to Your modifications and
      may provide additional or different license terms and conditions
      for use, reproduction, or distribution of Your modifications, or
      for any such Derivative Works as a whole, provided Your use,
      reproduction, and distribution of the Work otherwise complies with
      the conditions stated in this License.

   5. Submission of Contributions. Unless You explicitly state otherwise,
      any Contribution intentionally submitted for inclusion in the Work
      by You to the Licensor shall be under the terms and conditions of
      this License, without any additional terms or conditions.
      Notwithstanding the above, nothing herein shall supersede or modify
      the terms of any separate license agreement you may have executed
      with Licensor regarding such Contributions.

   6. Trademarks. This License does not grant permission to use the trade
      names, trademarks, service marks, or product names of the Licensor,
      except as required for reasonable and customary use in describing the
      origin of the Work and reproducing the content of the NOTICE file.

   7. Disclaimer of Warranty. Unless required by applicable law or
      agreed to in writing, Licensor provides the Work (and each
      Contributor provides its Contributions) on an "AS IS" BASIS,
      WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or
      implied, including, without limitation, any warranties or conditions
      of TITLE, NON-INFRINGEMENT, MERCHANTABILITY, or FITNESS FOR A
      PARTICULAR PURPOSE. You are solely responsible for determining the
      appropriateness of using or redistributing the Work and assume any
      risks associated with Your exercise of permissions under this License.

   8. Limitation of Liability. In no event and under no legal theory,
      whether in tort (including negligence), contract, or otherwise,
      unless required by applicable law (such as deliberate and grossly
      negligent acts) or agreed to in writing, shall any Contributor be
      liable to You for damages, including any direct, indirect, special,
      incidental, or consequential damages of any character arising as a
      result of this License or out of the use or inability to use the
      Work (including but not limited to damages for loss of goodwill,
      work stoppage, computer failure or malfunction, or any and all
      other commercial damages or losses), even if such Contributor
      has been advised of the possibility of such damages.

   9. Accepting Warranty or Additional Liability. While redistributing
      the Work or Derivative Works thereof, You may choose to offer,
      and charge a fee for, acceptance of support, warranty, indemnity,
      or other liability obligations and/or rights consistent with this
      License. However, in accepting such obligations, You may act only
      on Your own behalf and on Your sole responsibility, not on behalf
      of any other Contributor, and only if You agree to indemnify,
      defend, and hold each Contributor harmless for any liability
      incurred by, or claims asserted against, such Contributor by reason
      of your accepting any such warranty or additional liability.

   END OF TERMS AND CONDITIONS

   APPENDIX: How to apply the Apache License to your work.

      To apply the Apache License to your work, attach the following
      boilerplate notice, with the fields enclosed by brackets "[]"
      replaced with your own identifying information. (Don't include
      the brackets!)  The text should be enclosed in the appropriate
      comment syntax for the file format. We also recommend that a
      file or class name and description of purpose be included on the
      same "printed page" as the copyright notice for easier
      identification within third-party archives.

   Copyright [yyyy] [name of copyright owner]

   Licensed under the Apache License, Version 2.0 (the "License");
   you may not use this file except in compliance with the License.
   You may obtain a copy of the License at

       http://www.apache.org/licenses/LICENSE-2.0

   Unless required by applicable law or agreed to in writing, software
   distributed under the License is distributed on an "AS IS" BASIS,
   WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
   See the License for the specific language governing permissions and
   limitations under the License.
```
