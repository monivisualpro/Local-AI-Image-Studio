/** Notice data for algorithms adapted from an open-source project (MIT OR Apache-2.0). The attribution itself lives in NOTICES.md and licenses/ (a licence requirement); the app shows only a generic notice. tests/algo-credits.test.mjs keeps the file list and NOTICES.md in sync. */
export const ADAPTED = {
  name: 'upstream open-source project',
  url: 'https://github.com/storytold/photocraft',
  copyright: 'Copyright (c) 2026 ArtCraft Team and the upstream project (see NOTICES.md) contributors',
  license: 'MIT OR Apache-2.0',
  /** Each entry: what was ported, and the TypeScript files that contain it. */
  ported: [
    { what: 'Poisson seamless-clone solver with multigrid membrane (Healing brush, Patch, Clone heal)', files: ['src/editor/algo/poisson.ts', 'src/editor/algo/retouchOps.ts'] },
    { what: 'PatchMatch / expectation-maximisation content-aware fill, proximity match and texture synthesis (Spot healing, Remove, Content-aware move)', files: ['src/editor/algo/inpaint.ts', 'src/editor/algo/retouchOps.ts'] },
    { what: 'Clone Source model: five source slots with scale, rotation, flips and offset, aligned pairing, bilinear premultiplied resampling and the overlay blend modes (Clone Stamp, Healing brush)', files: ['src/editor/algo/cloneSource.ts'] },
    { what: 'Select and Mask edge refinement: guided filter with smart radius, smooth, feather, contrast, shift edge and colour decontamination', files: ['src/editor/algo/matting.ts'] },
    { what: 'Magnetic lasso: live-wire edge tracing with sub-pixel edge snapping (Mortensen & Barrett)', files: ['src/editor/algo/magnetic.ts'] },
    { what: 'Brush engine: tip profile, shape/scatter/transfer/colour dynamics, pen-response curves, smoothing, procedural tips and textures', files: ['src/editor/algo/brushEngine.ts', 'src/editor/algo/brushExtras.ts'] },
    { what: 'Quick Selection: graph-cut object selection from a brush stroke (Boykov–Jolly, Boykov–Kolmogorov max-flow, banded multilevel cuts)', files: ['src/editor/algo/segment.ts', 'src/editor/algo/maxflow.ts'] },
    { what: 'Refine Edge Brush (signed capsule coverage, colour-projection estimate) in Select and Mask', files: ['src/editor/algo/matting.ts'] },
    { what: 'Clone Stamp wrap (periodic source sampling)', files: ['src/editor/algo/cloneSource.ts'] },
    { what: 'Channel Mixer, Selective Color, Hue/Saturation colour ranges, Black & White weights', files: ['src/editor/algo/adjustOps.ts'] },
  ] as { what: string; files: string[] }[],
  notBundled: 'No third-party names, logos or brand assets are used in this application.',
};
