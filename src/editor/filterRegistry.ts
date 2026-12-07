/** Registry of the extra filters: id, title, the catalogue path they fill, dialog fields and how they run. */
import * as F from './filters2.ts';
import * as G from './filters3.ts';
import type { Img } from './filters.ts';

export interface FilterField { id: string; label: string; value: number; min: number; max: number }
export interface FilterDef {
  id: string; title: string; catalog: string;   // catalogue "path/label"
  fields: FilterField[];
  run: (img: Img, v: Record<string, number>, ctx: { fg: [number, number, number]; bg: [number, number, number] }) => Img;
}
const f = (id: string, label: string, value: number, min: number, max: number): FilterField => ({ id, label, value, min, max });

export const FILTER_DEFS: FilterDef[] = [
  { id: 'box-blur', title: 'Box Blur', catalog: 'Filter/Blur/Box Blur…', fields: [f('r', 'Radius (px)', 6, 1, 60)], run: (i, v) => F.boxBlur(i, v.r) },
  { id: 'blur-more', title: 'Blur More', catalog: 'Filter/Blur/Blur More', fields: [], run: i => F.blurMore(i) },
  { id: 'motion-blur', title: 'Motion Blur', catalog: 'Filter/Blur/Motion Blur…', fields: [f('a', 'Angle (°)', 0, -90, 90), f('d', 'Distance (px)', 20, 2, 200)], run: (i, v) => F.motionBlur(i, v.a, v.d) },
  { id: 'radial-spin', title: 'Radial Blur (spin)', catalog: 'Filter/Blur/Radial Blur…', fields: [f('n', 'Amount', 20, 1, 100)], run: (i, v) => F.radialBlur(i, v.n, 'spin') },
  { id: 'radial-zoom', title: 'Radial Blur (zoom)', catalog: 'Filter/Blur/Radial Blur (zoom)', fields: [f('n', 'Amount', 20, 1, 100)], run: (i, v) => F.radialBlur(i, v.n, 'zoom') },
  { id: 'surface-blur', title: 'Surface Blur', catalog: 'Filter/Blur/Surface Blur…', fields: [f('r', 'Radius (px)', 5, 1, 20), f('t', 'Threshold', 20, 2, 100)], run: (i, v) => F.surfaceBlur(i, v.r, v.t) },
  { id: 'average', title: 'Average', catalog: 'Filter/Blur/Average', fields: [], run: i => F.averageColor(i) },
  { id: 'sharpen-more', title: 'Sharpen More', catalog: 'Filter/Sharpen/Sharpen More', fields: [], run: i => F.sharpenMore(i) },
  { id: 'unsharp', title: 'Unsharp Mask', catalog: 'Filter/Sharpen/Unsharp Mask…', fields: [f('a', 'Amount (%)', 100, 1, 500), f('r', 'Radius (px)', 2, 1, 40), f('t', 'Threshold', 0, 0, 255)], run: (i, v) => F.unsharp(i, v.a, v.r, v.t) },
  { id: 'despeckle', title: 'Despeckle', catalog: 'Filter/Noise/Despeckle', fields: [], run: i => F.despeckle(i) },
  { id: 'median', title: 'Median', catalog: 'Filter/Noise/Median…', fields: [f('r', 'Radius (px)', 2, 1, 10)], run: (i, v) => F.median(i, v.r) },
  { id: 'dust', title: 'Dust & Scratches', catalog: 'Filter/Noise/Dust & Scratches…', fields: [f('r', 'Radius (px)', 2, 1, 10), f('t', 'Threshold', 20, 0, 255)], run: (i, v) => F.dustScratches(i, v.r, v.t) },
  { id: 'crystallize', title: 'Crystallize', catalog: 'Filter/Pixelate/Crystallize…', fields: [f('s', 'Cell size (px)', 12, 3, 100)], run: (i, v) => F.crystallize(i, v.s) },
  { id: 'pointillize', title: 'Pointillize', catalog: 'Filter/Pixelate/Pointillize…', fields: [f('s', 'Cell size (px)', 12, 3, 100)], run: (i, v, c) => F.pointillize(i, v.s, c.bg) },
  { id: 'halftone', title: 'Color Halftone', catalog: 'Filter/Pixelate/Color Halftone…', fields: [f('r', 'Max radius (px)', 8, 4, 40)], run: (i, v) => F.colorHalftone(i, v.r) },
  { id: 'facet', title: 'Facet', catalog: 'Filter/Pixelate/Facet', fields: [], run: i => F.facet(i) },
  { id: 'oil', title: 'Oil Paint', catalog: 'Filter/Stylize/Oil Paint…', fields: [f('r', 'Brush size (px)', 3, 1, 10)], run: (i, v) => F.oilPaint(i, v.r) },
  { id: 'diffuse', title: 'Diffuse', catalog: 'Filter/Stylize/Diffuse…', fields: [f('s', 'Spread (px)', 4, 1, 30)], run: (i, v) => F.diffuse(i, v.s) },
  { id: 'wind', title: 'Wind', catalog: 'Filter/Stylize/Wind…', fields: [f('l', 'Length (px)', 20, 3, 100)], run: (i, v) => F.wind(i, v.l) },
  { id: 'pinch', title: 'Pinch', catalog: 'Filter/Distort/Pinch…', fields: [f('a', 'Amount (-100…100)', 50, -100, 100)], run: (i, v) => F.pinch(i, v.a) },
  { id: 'spherize', title: 'Spherize', catalog: 'Filter/Distort/Spherize…', fields: [f('a', 'Amount (-100…100)', 60, -100, 100)], run: (i, v) => F.spherize(i, v.a) },
  { id: 'wave', title: 'Wave', catalog: 'Filter/Distort/Wave…', fields: [f('a', 'Amplitude (px)', 8, 1, 60), f('w', 'Wavelength (px)', 60, 8, 400)], run: (i, v) => F.wave(i, v.a, v.w) },
  { id: 'zigzag', title: 'ZigZag', catalog: 'Filter/Distort/ZigZag…', fields: [f('a', 'Amount (°)', 40, -180, 180), f('r', 'Ridges', 5, 1, 20)], run: (i, v) => F.zigzag(i, v.a, v.r) },
  { id: 'shear', title: 'Shear', catalog: 'Filter/Distort/Shear…', fields: [f('a', 'Bend (px)', 40, -300, 300)], run: (i, v) => F.shear(i, v.a) },
  { id: 'polar', title: 'Polar Coordinates (rectangular to polar)', catalog: 'Filter/Distort/Polar Coordinates…', fields: [], run: i => F.polar(i, true) },
  { id: 'clouds', title: 'Clouds', catalog: 'Filter/Render/Clouds', fields: [f('seed', 'Seed', 1, 1, 9999)], run: (i, v, c) => F.clouds(i, c.fg, c.bg, v.seed) },
  { id: 'diff-clouds', title: 'Difference Clouds', catalog: 'Filter/Render/Difference Clouds', fields: [f('seed', 'Seed', 2, 1, 9999)], run: (i, v, c) => F.differenceClouds(i, c.fg, c.bg, v.seed) },
  { id: 'lens-flare', title: 'Lens Flare', catalog: 'Filter/Render/Lens Flare…', fields: [f('b', 'Brightness (%)', 100, 10, 300)], run: (i, v) => F.lensFlare(i, v.b) },
  { id: 'high-pass', title: 'High Pass', catalog: 'Filter/Other/High Pass…', fields: [f('r', 'Radius (px)', 4, 1, 60)], run: (i, v) => F.highPass(i, v.r) },
  { id: 'maximum', title: 'Maximum', catalog: 'Filter/Other/Maximum…', fields: [f('r', 'Radius (px)', 1, 1, 10)], run: (i, v) => F.maximum(i, v.r) },
  { id: 'minimum', title: 'Minimum', catalog: 'Filter/Other/Minimum…', fields: [f('r', 'Radius (px)', 1, 1, 10)], run: (i, v) => F.minimum(i, v.r) },
  { id: 'offset', title: 'Offset', catalog: 'Filter/Other/Offset…', fields: [f('x', 'Horizontal (px)', 50, -2000, 2000), f('y', 'Vertical (px)', 0, -2000, 2000)], run: (i, v) => F.offset(i, v.x, v.y) },
  { id: 'seamless', title: 'Make Seamless Tile', catalog: 'Filter/Other/Make Seamless Tile', fields: [], run: i => F.makeSeamless(i) },
  // ---- menu completion, phase 2 (filters3.ts). Blur Gallery filters use position/size sliders, not on-canvas pins.
  { id: 'shape-blur', title: 'Shape Blur', catalog: 'Filter/Blur/Shape Blur…', fields: [f('r', 'Radius (px)', 8, 1, 25), f('s', 'Shape (0 circle, 1 square, 2 diamond, 3 star, 4 triangle)', 0, 0, 4)], run: (i, v) => G.shapeBlur(i, v.r, v.s) },
  { id: 'lens-blur', title: 'Lens Blur', catalog: 'Filter/Blur/Lens Blur…', fields: [f('r', 'Radius (px)', 8, 1, 20), f('h', 'Highlight boost (%)', 50, 0, 100), f('t', 'Highlight threshold', 200, 0, 255)], run: (i, v) => G.lensBlur(i, v.r, v.h, v.t) },
  { id: 'smart-blur', title: 'Smart Blur', catalog: 'Filter/Blur/Smart Blur…', fields: [f('r', 'Radius (px)', 4, 1, 15), f('t', 'Threshold', 25, 2, 100), f('m', 'Mode (0 normal, 1 edge only)', 0, 0, 1)], run: (i, v) => G.smartBlur(i, v.r, v.t, v.m) },
  { id: 'field-blur', title: 'Field Blur', catalog: 'Filter/Blur Gallery/Field Blur…', fields: [f('x', 'Focus point X (%)', 50, 0, 100), f('y', 'Focus point Y (%)', 50, 0, 100), f('c', 'Blur at the point (px)', 0, 0, 40), f('e', 'Blur at the far edge (px)', 15, 0, 40)], run: (i, v) => G.fieldBlur(i, v.x, v.y, v.c, v.e) },
  { id: 'iris-blur', title: 'Iris Blur', catalog: 'Filter/Blur Gallery/Iris Blur…', fields: [f('x', 'Centre X (%)', 50, 0, 100), f('y', 'Centre Y (%)', 50, 0, 100), f('s', 'Sharp area size (% of short side)', 50, 5, 150), f('q', 'Roundness (%)', 100, 10, 100), f('a', 'Rotation (°)', 0, -180, 180), f('t', 'Transition (%)', 60, 1, 300), f('b', 'Blur (px)', 15, 0, 40)], run: (i, v) => G.irisBlur(i, v.x, v.y, v.s, v.q, v.a, v.t, v.b) },
  { id: 'tilt-shift', title: 'Tilt-Shift', catalog: 'Filter/Blur Gallery/Tilt-Shift…', fields: [f('p', 'Band position (% of height)', 50, 0, 100), f('a', 'Angle (°)', 0, -90, 90), f('w', 'Sharp band (% of height)', 25, 0, 100), f('t', 'Transition (% of height)', 25, 1, 100), f('b', 'Blur (px)', 15, 0, 40)], run: (i, v) => G.tiltShift(i, v.p, v.a, v.w, v.t, v.b) },
  { id: 'spin-blur', title: 'Spin Blur', catalog: 'Filter/Blur Gallery/Spin Blur…', fields: [f('x', 'Centre X (%)', 50, 0, 100), f('y', 'Centre Y (%)', 50, 0, 100), f('r', 'Sharp circle (% of short side)', 30, 0, 150), f('a', 'Spin angle (°)', 20, 1, 90)], run: (i, v) => G.spinBlur(i, v.x, v.y, v.r, v.a) },
  { id: 'path-blur', title: 'Path Blur (straight path)', catalog: 'Filter/Blur Gallery/Path Blur…', fields: [f('a', 'Path angle (°)', 0, -90, 90), f('d', 'Blur length (px)', 30, 2, 200), f('t', 'Taper (%)', 0, 0, 100)], run: (i, v) => G.pathBlur(i, v.a, v.d, v.t) },
  { id: 'sharpen-edges', title: 'Sharpen Edges', catalog: 'Filter/Sharpen/Sharpen Edges', fields: [], run: i => G.sharpenEdges(i, 1) },
  { id: 'smart-sharpen', title: 'Smart Sharpen', catalog: 'Filter/Sharpen/Smart Sharpen…', fields: [f('a', 'Amount (%)', 100, 1, 500), f('r', 'Radius (px)', 2, 1, 20), f('n', 'Reduce noise (%)', 10, 0, 100), f('s', 'Shadow fade (%)', 0, 0, 100), f('h', 'Highlight fade (%)', 0, 0, 100)], run: (i, v) => G.smartSharpen(i, v.a, v.r, v.n, v.s, v.h) },
  { id: 'fragment', title: 'Fragment', catalog: 'Filter/Pixelate/Fragment', fields: [], run: i => G.fragment(i, 4) },
  { id: 'mezzotint', title: 'Mezzotint', catalog: 'Filter/Pixelate/Mezzotint…', fields: [f('t', 'Type (0 fine, 1 medium, 2 coarse dots, 3 colour grain)', 0, 0, 3), f('seed', 'Seed', 11, 1, 9999)], run: (i, v) => G.mezzotint(i, v.t, v.seed) },
  { id: 'extrude', title: 'Extrude', catalog: 'Filter/Stylize/Extrude…', fields: [f('s', 'Size (px)', 20, 2, 100), f('d', 'Depth / shading (%)', 60, 0, 100), f('t', 'Type (0 blocks, 1 pyramids)', 0, 0, 1)], run: (i, v) => G.extrude(i, v.s, v.d, v.t) },
  { id: 'tiles', title: 'Tiles', catalog: 'Filter/Stylize/Tiles…', fields: [f('n', 'Tiles per side', 10, 2, 50), f('m', 'Max offset (% of a tile)', 10, 1, 99), f('f', 'Gaps (0 background, 1 foreground, 2 inverted, 3 original)', 0, 0, 3), f('seed', 'Seed', 4, 1, 9999)], run: (i, v, c) => G.tiles(i, v.n, v.m, v.f, c.fg, c.bg, v.seed) },
  { id: 'trace-contour', title: 'Trace Contour', catalog: 'Filter/Stylize/Trace Contour…', fields: [f('l', 'Level', 128, 0, 255), f('u', 'Edge (0 lower, 1 upper)', 0, 0, 1)], run: (i, v) => G.traceContour(i, v.l, v.u === 1) },
  { id: 'picture-frame', title: 'Picture Frame', catalog: 'Filter/Render/Picture Frame…', fields: [f('w', 'Thickness (px)', 24, 2, 200), f('s', 'Style (0 flat, 1 bevel, 2 double line, 3 inset)', 1, 0, 3)], run: (i, v, c) => G.pictureFrame(i, v.w, v.s, c.fg, c.bg) },
  { id: 'fibers', title: 'Fibers', catalog: 'Filter/Render/Fibers…', fields: [f('v', 'Variance', 16, 1, 64), f('s', 'Strength', 4, 1, 64), f('seed', 'Seed', 9, 1, 9999)], run: (i, v, c) => G.fibers(i, v.v, v.s, c.fg, c.bg, v.seed) },
  { id: 'lighting', title: 'Lighting Effects', catalog: 'Filter/Render/Lighting Effects…', fields: [f('t', 'Light (0 omni, 1 spot at the middle)', 0, 0, 1), f('x', 'Light X (%)', 30, -50, 150), f('y', 'Light Y (%)', 30, -50, 150), f('r', 'Reach (% of the diagonal)', 70, 5, 200), f('i', 'Intensity (%)', 120, 0, 300), f('a', 'Ambient (%)', 25, 0, 100), f('b', 'Surface relief (%)', 30, 0, 100)], run: (i, v) => G.lighting(i, v.t, v.x, v.y, v.r, v.i, v.a, v.b) },
  { id: 'tree', title: 'Tree', catalog: 'Filter/Render/Tree…', fields: [f('d', 'Branch levels', 6, 2, 9), f('s', 'Spread (°)', 28, 8, 60), f('w', 'Trunk width (px)', 10, 2, 60), f('seed', 'Seed', 5, 1, 9999)], run: (i, v, c) => G.tree(i, v.seed, v.d, v.s, v.w, c.fg, c.bg) },
  { id: 'custom', title: 'Custom', catalog: 'Filter/Other/Custom…', fields: [f('k0', '1,1', 0, -999, 999), f('k1', '1,2', 0, -999, 999), f('k2', '1,3', 0, -999, 999), f('k3', '1,4', 0, -999, 999), f('k4', '1,5', 0, -999, 999), f('k5', '2,1', 0, -999, 999), f('k6', '2,2', 0, -999, 999), f('k7', '2,3', 0, -999, 999), f('k8', '2,4', 0, -999, 999), f('k9', '2,5', 0, -999, 999), f('k10', '3,1', 0, -999, 999), f('k11', '3,2', 0, -999, 999), f('k12', '3,3', 1, -999, 999), f('k13', '3,4', 0, -999, 999), f('k14', '3,5', 0, -999, 999), f('k15', '4,1', 0, -999, 999), f('k16', '4,2', 0, -999, 999), f('k17', '4,3', 0, -999, 999), f('k18', '4,4', 0, -999, 999), f('k19', '4,5', 0, -999, 999), f('k20', '5,1', 0, -999, 999), f('k21', '5,2', 0, -999, 999), f('k22', '5,3', 0, -999, 999), f('k23', '5,4', 0, -999, 999), f('k24', '5,5', 0, -999, 999), f('sc', 'Scale', 1, 1, 9999), f('o', 'Offset', 0, -255, 255)], run: (i, v) => G.customKernel(i, Array.from({ length: 25 }, (_, k) => v['k' + k]), v.sc, v.o) },
  { id: 'hsb', title: 'HSB/HSL', catalog: 'Filter/Other/HSB/HSL', fields: [f('m', 'Mode (0 RGB to HSB, 1 RGB to HSL, 2 HSB to RGB, 3 HSL to RGB)', 0, 0, 3)], run: (i, v) => G.hsbHsl(i, v.m) },
  { id: 'lens-correction', title: 'Lens Correction', catalog: 'Filter/Lens Correction…', fields: [f('d', 'Distortion (− barrel, + pincushion)', 0, -100, 100), f('v', 'Vignette (+ lightens corners)', 0, -100, 100), f('r', 'Red fringe', 0, -50, 50), f('b', 'Blue fringe', 0, -50, 50), f('pv', 'Vertical perspective', 0, -100, 100), f('ph', 'Horizontal perspective', 0, -100, 100), f('a', 'Straighten (°)', 0, -15, 15), f('sc', 'Scale (%)', 100, 50, 150)], run: (i, v) => G.lensCorrection(i, { distortion: v.d, vignette: v.v, caRed: v.r, caBlue: v.b, vertical: v.pv, horizontal: v.ph, angle: v.a, scale: v.sc }) },
];
