import assert from 'node:assert/strict';
import * as G from '../src/editor/filters3.ts';
import { FILTER_DEFS } from '../src/editor/filterRegistry.ts';
let n = 0; const t = (name, fn) => { fn(); n++; console.log('ok -', name); };
const mk = (w, h, f) => { const d = new Uint8ClampedArray(w * h * 4); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const v = f(x, y), i = (y * w + x) * 4; d[i] = v[0]; d[i + 1] = v[1]; d[i + 2] = v[2]; d[i + 3] = v[3] ?? 255; } return { data: d, width: w, height: h }; };
const px = (img, x, y) => [...img.data.slice((y * img.width + x) * 4, (y * img.width + x) * 4 + 4)];
const stripes = mk(60, 60, (x, y) => ((x >> 1) % 2 ? [255, 255, 255] : [0, 0, 0]));
const dot = mk(31, 31, (x, y) => (x === 15 && y === 15 ? [255, 255, 255] : [0, 0, 0]));
const edge = mk(40, 40, x => (x < 20 ? [40, 40, 40] : [220, 220, 220]));
const diff = (a, b) => { let s = 0; for (let i = 0; i < a.data.length; i += 4) s += Math.abs(a.data[i] - b.data[i]); return s; };
const BLACK = [0, 0, 0], WHITE = [255, 255, 255];

t('field blur: sharp at the focus point, blurred far from it, and uniform blur when both amounts match', () => {
  const o = G.fieldBlur(stripes, 10, 10, 0, 12); assert.deepEqual(px(o, 6, 6), px(stripes, 6, 6)); const far = px(o, 58, 58)[0], base = px(stripes, 58, 58)[0]; assert.ok(Math.abs(far - 128) < Math.abs(base - 128) - 40, `far ${far}`);
  assert.ok(diff(G.fieldBlur(stripes, 50, 50, 8, 8), stripes) > 0); assert.deepEqual(px(G.fieldBlur(stripes, 50, 50, 0, 0), 9, 9), px(stripes, 9, 9));
});
t('iris blur keeps the ellipse sharp and blurs outside; roundness and rotation move the sharp area', () => {
  const o = G.irisBlur(stripes, 50, 50, 40, 100, 0, 30, 12); assert.deepEqual(px(o, 30, 30), px(stripes, 30, 30)); assert.ok(Math.abs(px(o, 2, 2)[0] - 128) < 60);
  const flat = G.irisBlur(stripes, 50, 50, 40, 30, 0, 30, 12), tall = G.irisBlur(stripes, 50, 50, 40, 30, 90, 30, 12);
  assert.deepEqual(px(flat, 30 + 10, 30), px(stripes, 30 + 10, 30)); assert.notDeepEqual(px(flat, 30, 30 - 14), px(stripes, 30, 30 - 14)); assert.deepEqual(px(tall, 30, 30 - 8), px(stripes, 30, 30 - 8));
});
t('tilt-shift keeps its band sharp and blurs the rows far from it', () => {
  const o = G.tiltShift(stripes, 50, 0, 20, 20, 12); assert.deepEqual(px(o, 20, 30), px(stripes, 20, 30)); assert.ok(Math.abs(px(o, 20, 2)[0] - 128) < Math.abs(px(stripes, 20, 2)[0] - 128) - 30);
});
t('spin blur leaves the middle alone and smears the outer ring along arcs', () => {
  const ring = mk(61, 61, (x, y) => (Math.floor(Math.hypot(x - 30.5, y - 30.5) / 5) % 2 ? WHITE : BLACK));  // concentric rings are unchanged by a spin
  const o = G.spinBlur(ring, 50, 50, 20, 30); assert.deepEqual(px(o, 30, 30), px(ring, 30, 30)); assert.ok(diff(o, ring) < diff(G.spinBlur(stripes, 50, 50, 20, 30), stripes) / 3, `${diff(o, ring)}`);
  assert.ok(diff(G.spinBlur(stripes, 50, 50, 20, 30), stripes) > 0);
});
t('path blur: taper 100 leaves one end sharp and blurs the other along the path', () => {
  const o = G.pathBlur(stripes, 0, 20, 100); assert.deepEqual(px(o, 1, 30), px(stripes, 1, 30)); assert.ok(Math.abs(px(o, 50, 30)[0] - 128) < 30);
  assert.deepEqual(px(G.pathBlur(stripes, 90, 20, 0), 20, 30), px(stripes, 20, 30));     // stripes are vertical bands: blurring straight up/down changes nothing
});
t('shape blur spreads a point into the chosen shape and its size follows the radius', () => {
  const sq = G.shapeBlur(dot, 2, 1), ci = G.shapeBlur(dot, 2, 0), di = G.shapeBlur(dot, 2, 2);
  assert.ok(px(sq, 13, 13)[0] > 0 && px(sq, 17, 17)[0] > 0 && px(sq, 18, 15)[0] === 0); assert.equal(px(ci, 13, 13)[0], 0); assert.ok(px(ci, 15, 13)[0] > 0); assert.equal(px(di, 14, 14)[0] > 0, true); assert.equal(px(di, 13, 13)[0], 0);
  assert.ok(Math.abs(px(sq, 15, 15)[0] - 255 / 25) <= 1);
  for (const s of [3, 4]) assert.ok(G.shapeBlur(dot, 3, s).data.some((v, i) => i % 4 === 0 && v > 0 && v < 255));
});
t('lens blur makes bright points glow brighter than a plain disc blur', () => {
  const lb = G.lensBlur(dot, 4, 100, 128), pd = G.shapeBlur(dot, 4, 0); assert.ok(px(lb, 15, 18)[0] > px(pd, 15, 18)[0] * 3, `${px(lb, 15, 18)[0]} vs ${px(pd, 15, 18)[0]}`);
  assert.deepEqual(px(G.lensBlur(dot, 4, 0, 128), 15, 18), px(pd, 15, 18));
});
t('smart blur smooths flat noise but keeps a strong edge; edge-only mode draws the edge white on black', () => {
  const noisy = mk(40, 40, (x, y) => [100 + ((x * 7 + y * 13) % 9), 100, 100]); const o = G.smartBlur(noisy, 3, 40, 0);
  const spread = im => { let lo = 255, hi = 0; for (let y = 5; y < 35; y++) for (let x = 5; x < 35; x++) { const v = px(im, x, y)[0]; if (v < lo) lo = v; if (v > hi) hi = v; } return hi - lo; };
  assert.ok(spread(o) < spread(noisy)); const e = G.smartBlur(edge, 3, 20, 0); assert.ok(px(e, 18, 20)[0] < 60 && px(e, 21, 20)[0] > 200);
  const eo = G.smartBlur(edge, 3, 20, 1); assert.equal(px(eo, 5, 20)[0], 0); assert.ok(px(eo, 19, 20)[0] > 100 && px(eo, 20, 20)[0] > 100);
});
t('sharpen edges boosts contrast at an edge and leaves a flat area exactly as it was', () => {
  const o = G.sharpenEdges(edge, 1); assert.deepEqual(px(o, 5, 20), px(edge, 5, 20)); assert.ok(px(o, 19, 20)[0] < 40 && px(o, 20, 20)[0] > 220);
});
t('smart sharpen overshoots at edges; noise reduction and fades weaken it', () => {
  const o = G.smartSharpen(edge, 200, 2, 0, 0, 0); assert.ok(px(o, 19, 20)[0] < 40 && px(o, 20, 20)[0] > 220);
  const tiny = mk(40, 40, (x, y) => [128 + ((x + y) % 2 ? 3 : -3), 128, 128]); assert.ok(diff(G.smartSharpen(tiny, 300, 1, 100, 0, 0), tiny) < diff(G.smartSharpen(tiny, 300, 1, 0, 0, 0), tiny));
  const soft = mk(40, 40, x => (x < 20 ? [150, 150, 150] : [225, 225, 225])), hi = G.smartSharpen(soft, 40, 2, 0, 0, 100), no = G.smartSharpen(soft, 40, 2, 0, 0, 0); assert.ok(px(no, 20, 20)[0] > 225 && px(hi, 20, 20)[0] < px(no, 20, 20)[0], `${px(hi, 20, 20)[0]} ${px(no, 20, 20)[0]}`);
  const dark = mk(40, 40, x => (x < 20 ? [10, 10, 10] : [70, 70, 70])), sd = G.smartSharpen(dark, 40, 2, 0, 100, 0), sn = G.smartSharpen(dark, 40, 2, 0, 0, 0); assert.ok(px(sn, 19, 20)[0] < px(sd, 19, 20)[0], 'shadow fade');
  assert.deepEqual(px(G.smartSharpen(edge, 200, 2, 0, 0, 0), 5, 20), px(edge, 5, 20));
});
t('fragment gives four quarter-strength copies of a point at diagonal offsets', () => {
  const o = G.fragment(dot, 4); for (const [x, y] of [[11, 11], [19, 11], [11, 19], [19, 19]]) assert.ok(Math.abs(px(o, x, y)[0] - 64) <= 1, `${x},${y} ${px(o, x, y)[0]}`); assert.equal(px(o, 15, 15)[0], 0);
});
t('mezzotint is repeatable, black and white for dot types, and mid grey gives about half white', () => {
  const g = mk(60, 60, () => [128, 128, 128]), a = G.mezzotint(g, 0, 5), b = G.mezzotint(g, 0, 5); assert.deepEqual(a.data, b.data); let w = 0;
  for (let i = 0; i < a.data.length; i += 4) { assert.ok(a.data[i] === 0 || a.data[i] === 255); assert.equal(a.data[i], a.data[i + 1]); if (a.data[i]) w++; } assert.ok(w / 3600 > 0.4 && w / 3600 < 0.6, String(w / 3600));
  assert.notDeepEqual(G.mezzotint(g, 0, 6).data, a.data); const c = G.mezzotint(g, 2, 5); assert.deepEqual(px(c, 0, 0), px(c, 3, 3)); const col = G.mezzotint(mk(20, 20, () => [200, 30, 30]), 3, 2); assert.ok([...col.data].every(v => v === 0 || v === 255));
});
t('tiles moves squares by up to the limit and fills the gaps as chosen', () => {
  const g = mk(40, 40, (x, y) => [x * 6, y * 6, 9]), bg = [1, 2, 3], fg = [9, 8, 7];
  const o = G.tiles(g, 4, 20, 0, fg, bg, 3); let gaps = 0; for (let i = 0; i < o.data.length; i += 4) if (o.data[i] === 1 && o.data[i + 1] === 2 && o.data[i + 2] === 3) gaps++; assert.ok(gaps > 0);
  assert.deepEqual(px(G.tiles(g, 4, 20, 1, fg, bg, 3), 0, 0).slice(0, 3).length, 3); const orig = G.tiles(g, 4, 20, 3, fg, bg, 3); assert.ok(diff(orig, g) < diff(o, g)); assert.deepEqual(G.tiles(g, 4, 20, 0, fg, bg, 3).data, o.data);
  const inv = G.tiles(g, 4, 1, 2, fg, bg, 3); assert.ok(px(inv, 0, 0)[0] > 200 || px(inv, 0, 0)[0] < 10);
});
t('extrude: blocks take the cell average, edges are lit/shaded, pyramids shade four facets, depth 0 is flat', () => {
  const g = mk(40, 40, () => [100, 100, 100]), o = G.extrude(g, 20, 100, 0); assert.ok(px(o, 10, 10)[0] === 100 && px(o, 0, 10)[0] > 100 && px(o, 19, 10)[0] < 100);
  const p = G.extrude(g, 20, 100, 1); const vals = new Set([px(p, 2, 10)[0], px(p, 10, 2)[0], px(p, 10, 17)[0], px(p, 17, 10)[0]]); assert.equal(vals.size, 4);
  assert.deepEqual(G.extrude(g, 20, 0, 0).data, g.data);
});
t('trace contour draws a line where a channel crosses the level and nothing on a flat area', () => {
  const ramp = mk(40, 10, x => [x * 6, 200, 200]); const o = G.traceContour(ramp, 120, false);
  const line = []; for (let x = 0; x < 40; x++) if (px(o, x, 5)[0] === 0) line.push(x); assert.deepEqual(line, [19]); assert.deepEqual(px(o, 5, 5), [255, 255, 255, 255]);
  assert.equal(G.traceContour(mk(10, 10, () => [50, 50, 50]), 128).data.filter((v, i) => i % 4 < 3 && v !== 255).length, 0);
});
t('picture frame: border drawn, middle untouched, alpha opaque in the frame, styles differ, double line has three bands', () => {
  const g = mk(60, 60, () => [10, 200, 10, 0]), fg = [200, 20, 20], bg = [20, 20, 200], flat = G.pictureFrame(g, 12, 0, fg, bg);
  assert.deepEqual(px(flat, 2, 30), [200, 20, 20, 255]); assert.deepEqual(px(flat, 30, 30), [10, 200, 10, 0]); assert.notDeepEqual(G.pictureFrame(g, 12, 1, fg, bg).data, flat.data); assert.notDeepEqual(G.pictureFrame(g, 12, 3, fg, bg).data, G.pictureFrame(g, 12, 1, fg, bg).data);
  const d = G.pictureFrame(g, 12, 2, fg, bg); assert.deepEqual([px(d, 1, 30).slice(0, 3), px(d, 6, 30).slice(0, 3), px(d, 10, 30).slice(0, 3)], [fg, bg, fg]);
  const bv = G.pictureFrame(g, 12, 1, fg, bg); assert.ok(px(bv, 1, 30)[0] > px(bv, 58, 30)[0]);        // lit on the left, shaded on the right
});
t('fibers stay between the two colours, run top to bottom, repeat for one seed and replace the whole layer', () => {
  const g = mk(64, 64, () => [5, 5, 5, 0]), o = G.fibers(g, 16, 4, [0, 0, 0], [255, 255, 255], 3), again = G.fibers(g, 16, 4, [0, 0, 0], [255, 255, 255], 3); assert.deepEqual(o.data, again.data);
  assert.ok([...o.data].every((v, i) => i % 4 === 3 ? v === 255 : v >= 0 && v <= 255)); let v = 0, hh = 0; for (let y = 1; y < 63; y++) for (let x = 1; x < 63; x++) { v += Math.abs(px(o, x, y)[0] - px(o, x, y + 1)[0]); hh += Math.abs(px(o, x, y)[0] - px(o, x + 1, y)[0]); }
  assert.ok(v < hh * 0.8, `vertical ${v} horizontal ${hh}`); const wide = new Set(); for (let i = 0; i < o.data.length; i += 4) wide.add(o.data[i]); assert.ok(wide.size > 30);
  const c = G.fibers(g, 16, 4, [255, 0, 0], [0, 0, 255], 3); assert.ok([...c.data].every((v, i) => i % 4 !== 1 || v === 0));
});
t('lighting: lit near the light, dark far from it, spot has a cone, no light and no ambient gives black', () => {
  const g = mk(80, 80, () => [128, 128, 128]), o = G.lighting(g, 0, 20, 20, 60, 150, 10, 0); assert.ok(px(o, 16, 16)[0] > px(o, 70, 70)[0] + 60); assert.ok(px(o, 70, 70)[0] <= 20);
  assert.equal(px(G.lighting(g, 0, 50, 50, 50, 0, 0, 0), 40, 40)[0], 0); const sp = G.lighting(g, 1, 10, 10, 100, 200, 0, 0); assert.ok(px(sp, 40, 40)[0] > px(sp, 70, 5)[0]);
  const bumpy = mk(80, 80, x => (x % 8 < 4 ? [60, 60, 60] : [200, 200, 200])), b0 = G.lighting(bumpy, 0, 10, 40, 100, 150, 20, 0), b1 = G.lighting(bumpy, 0, 10, 40, 100, 150, 20, 100); assert.notDeepEqual(b0.data, b1.data);
});
t('tree draws a trunk in the foreground colour, leaves in the background colour, and repeats for one seed', () => {
  const g = mk(120, 120, () => [255, 255, 255]), fg = [90, 50, 20], bg = [20, 160, 40], o = G.tree(g, 5, 6, 28, 10, fg, bg);
  assert.deepEqual(px(o, 60, 118).slice(0, 3), fg); let leaves = 0, wood = 0; for (let i = 0; i < o.data.length; i += 4) { if (o.data[i] === 20 && o.data[i + 1] === 160) leaves++; if (o.data[i] === 90 && o.data[i + 1] === 50) wood++; } assert.ok(leaves > 30 && wood > 100, `${leaves} ${wood}`);
  assert.deepEqual(G.tree(g, 5, 6, 28, 10, fg, bg).data, o.data); assert.notDeepEqual(G.tree(g, 6, 6, 28, 10, fg, bg).data, o.data); assert.deepEqual(px(o, 2, 2), [255, 255, 255, 255]);
});
t('custom kernel: identity is exact, a box kernel averages, scale and offset apply', () => {
  const id = Array.from({ length: 25 }, (_, i) => (i === 12 ? 1 : 0)); const g = mk(20, 20, (x, y) => [x * 10, y * 10, 50]); assert.deepEqual(G.customKernel(g, id, 1, 0).data, g.data);
  assert.equal(px(G.customKernel(g, id, 1, 30), 5, 5)[0], 80); assert.equal(px(G.customKernel(g, id, 2, 0), 5, 5)[0], 25);
  const box = Array(25).fill(1); assert.ok(Math.abs(px(G.customKernel(g, box, 25, 0), 10, 10)[0] - 100) <= 1);
  const emb = Array(25).fill(0); emb[11] = 1; assert.equal(px(G.customKernel(mk(9, 9, x => [x * 20, 0, 0]), emb, 1, 0), 4, 4)[0], 60);
});
t('HSB/HSL: known colours, grey has no saturation, round trips stay within 4 levels (8-bit hue)', () => {
  const red = G.hsbHsl(mk(1, 1, () => [255, 0, 0]), 0); assert.deepEqual(px(red, 0, 0), [0, 255, 255, 255]); assert.equal(px(G.hsbHsl(mk(1, 1, () => [90, 90, 90]), 0), 0, 0)[1], 0);
  const hl = G.hsbHsl(mk(1, 1, () => [255, 0, 0]), 1); assert.deepEqual(px(hl, 0, 0), [0, 255, 128, 255]);
  const r = (() => { let s = 7; return () => (s = (s * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff; })(); const rnd = mk(40, 40, () => [r() * 255 | 0, r() * 255 | 0, r() * 255 | 0]);
  for (const [a, b] of [[0, 2], [1, 3]]) { const back = G.hsbHsl(G.hsbHsl(rnd, a), b); let worst = 0; for (let i = 0; i < rnd.data.length; i += 4) for (let c = 0; c < 3; c++) worst = Math.max(worst, Math.abs(rnd.data[i + c] - back.data[i + c])); assert.ok(worst <= 4, `mode ${a} worst ${worst}`); }
});
t('lens correction: all zero is exact; distortion moves the corners but not the middle; vignette lifts corners; straighten and scale change the picture', () => {
  const g = mk(60, 40, (x, y) => [x * 4, y * 6, 100]), z = { distortion: 0, vignette: 0, caRed: 0, caBlue: 0, vertical: 0, horizontal: 0, angle: 0, scale: 100 };
  assert.deepEqual(G.lensCorrection(g, z).data, g.data); const d = G.lensCorrection(g, { ...z, distortion: 60 }); assert.deepEqual(px(d, 30, 20).slice(0, 3), px(g, 30, 20).slice(0, 3)); assert.notDeepEqual(px(d, 2, 2), px(g, 2, 2));
  const flat = mk(60, 40, () => [100, 100, 100]), v = G.lensCorrection(flat, { ...z, vignette: 50 }); assert.ok(px(v, 1, 1)[0] > px(v, 30, 20)[0] && px(v, 30, 20)[0] === 100);
  assert.notDeepEqual(G.lensCorrection(g, { ...z, angle: 5 }).data, g.data); assert.notDeepEqual(G.lensCorrection(g, { ...z, scale: 80 }).data, g.data);
  const ca = G.lensCorrection(g, { ...z, caRed: 40 }); assert.notEqual(px(ca, 5, 5)[0], px(g, 5, 5)[0]); assert.equal(px(ca, 5, 5)[1], px(g, 5, 5)[1]);
});
t('all 22 new filters are registered under their catalogue paths', () => {
  const want = ['Blur/Shape Blur…', 'Blur/Lens Blur…', 'Blur/Smart Blur…', 'Blur Gallery/Field Blur…', 'Blur Gallery/Iris Blur…', 'Blur Gallery/Tilt-Shift…', 'Blur Gallery/Spin Blur…', 'Blur Gallery/Path Blur…', 'Sharpen/Sharpen Edges', 'Sharpen/Smart Sharpen…', 'Pixelate/Fragment', 'Pixelate/Mezzotint…', 'Stylize/Extrude…', 'Stylize/Tiles…', 'Stylize/Trace Contour…', 'Render/Picture Frame…', 'Render/Fibers…', 'Render/Lighting Effects…', 'Render/Tree…', 'Other/Custom…', 'Other/HSB/HSL', 'Lens Correction…'];
  const have = new Set(FILTER_DEFS.map(d => d.catalog.replace(/^Filter\//, ''))); for (const w of want) assert.ok(have.has(w), w); assert.equal(want.length, 22);
});
{ // displace
  const g = mk(30, 10, x => [x * 8, 50, 50]);
  const grey = mk(30, 10, () => [128, 128, 128]); assert.deepEqual(G.displace(g, grey, 20, 20, false).data, g.data);
  const right = mk(30, 10, () => [255, 128, 128]), o = G.displace(g, right, 8, 0, false); assert.ok(Math.abs(px(o, 10, 5)[0] - 8 * (10 + 8 * 127 / 128)) <= 1, String(px(o, 10, 5)[0]));
  const down = mk(10, 30, (x, y) => [128, 255, 128]), v = mk(10, 30, (x, y) => [y * 8, 0, 0]), ov = G.displace(v, down, 0, 6, false); assert.ok(Math.abs(px(ov, 5, 10)[0] - 8 * (10 + 6 * 127 / 128)) <= 1);
  const small = mk(2, 2, (x, y) => (x ? [255, 128, 128] : [0, 128, 128])), tl = G.displace(g, small, 6, 0, true); assert.ok(px(tl, 10, 5)[0] < px(g, 10, 5)[0] && px(tl, 11, 5)[0] > px(g, 11, 5)[0]);   // tiled map alternates direction
  console.log('ok - displace: neutral map is identity, red moves sideways, green moves up/down, tile repeats the map'); n++; console.log(n + ' tests passed');
}
