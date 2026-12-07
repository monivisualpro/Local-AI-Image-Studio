
\newpage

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


\newpage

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

\newpage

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

\newpage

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
