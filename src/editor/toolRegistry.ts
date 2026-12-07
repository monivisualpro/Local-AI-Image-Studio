/**
 * Single source of truth for every tool: group, name, shortcut, tooltip, availability. Pure data + small helpers,
 * so the toolbar, the shortcut system, the Tool Reference and the tests all read the same table.
 *
 * `status`: 'implemented' = real behaviour, 'partial' = works with a stated limit, 'unavailable' = not built (shown disabled with the reason).
 * Shortcuts follow the common convention where the tool exists. Differences are listed in docs/FEATURE_STATUS.md.
 */
import type { ToolId } from './types.ts';

export type ToolStatus = 'implemented' | 'partial' | 'unavailable';
export type GroupId =
  | 'move' | 'select' | 'lasso' | 'smart' | 'crop' | 'sample' | 'heal' | 'paint' | 'stamp' | 'history' | 'erase' | 'fill' | 'tone'
  | 'pen' | 'pathsel' | 'type' | 'shape' | 'ai' | 'nav';

export interface ToolDef {
  /** Tool id the controller understands. Unavailable tools use an `x-` id and can never be selected. */
  id: ToolId | string;
  group: GroupId;
  name: string;
  /** Plain letter (single-key shortcut). Cycling inside the group is Shift+letter. */
  key: string;
  tip: string;
  status: ToolStatus;
  /** Why it is partial/unavailable. */
  note?: string;
  /** Tool that works through the generic Shape tool: selecting it picks the Shape tool with this shape preset. */
  shapeKind?: string;
}

export const GROUP_LABEL: Record<GroupId, string> = {
  move: 'Move', select: 'Marquee', lasso: 'Lasso', smart: 'Object selection', crop: 'Crop', sample: 'Sampling', heal: 'Retouching', paint: 'Painting',
  stamp: 'Clone', history: 'History', erase: 'Erasing', fill: 'Gradient & fill', tone: 'Tone & smudge', pen: 'Pen', pathsel: 'Path selection', type: 'Type', shape: 'Shapes', ai: 'AI brushes', nav: 'Navigation',
};
/** Toolbar order. */
export const GROUP_ORDER: GroupId[] = ['move', 'select', 'lasso', 'smart', 'crop', 'sample', 'heal', 'paint', 'stamp', 'history', 'erase', 'fill', 'tone', 'pen', 'pathsel', 'type', 'shape', 'ai', 'nav'];

const U = 'unavailable' as const, P = 'partial' as const, OK = 'implemented' as const;

export const TOOL_DEFS: ToolDef[] = [
  // Navigation / move
  { id: 'move', group: 'move', name: 'Move / Transform', key: 'V', status: OK, tip: 'Drag a layer. Drag handles to resize, the round handle to rotate. Shift keeps proportions or snaps rotation, Alt scales from the centre.' },
  { id: 'hand', group: 'nav', name: 'Hand (pan)', key: 'H', status: OK, tip: 'Drag to pan. Hold Space or use the middle mouse button with any tool.' },
  { id: 'rotate', group: 'nav', name: 'Rotate view', key: 'R', status: OK, tip: 'Drag to turn the canvas view (the picture is not changed). Double-click to reset. Painting and rulers use the turned view; rulers and grid hide while turned.' },
  { id: 'zoom', group: 'nav', name: 'Zoom', key: 'Z', status: OK, tip: 'Click to zoom in, Alt-click to zoom out, drag a box to zoom to it. Double-click = 100%.' },
  // Selection
  { id: 'marquee', group: 'select', name: 'Rectangular marquee', key: 'M', status: OK, tip: 'Drag to select. Shift adds, Alt subtracts, Shift+Alt intersects.' },
  { id: 'ellipse', group: 'select', name: 'Elliptical marquee', key: 'M', status: OK, tip: 'Drag to select an oval. Shift adds, Alt subtracts.' },
  { id: 'row', group: 'select', name: 'Single row marquee', key: 'M', status: OK, tip: 'Click to select the one-pixel row under the pointer.' },
  { id: 'col', group: 'select', name: 'Single column marquee', key: 'M', status: OK, tip: 'Click to select the one-pixel column under the pointer.' },
  { id: 'lasso', group: 'lasso', name: 'Lasso', key: 'L', status: OK, tip: 'Draw around an area freehand.' },
  { id: 'polygon', group: 'lasso', name: 'Polygonal lasso', key: 'L', status: OK, tip: 'Click to add vertices. Double-click or Enter to close. Escape cancels.' },
  { id: 'magnetic', group: 'lasso', name: 'Magnetic lasso', key: 'L', status: P, tip: 'Click to start, move along an edge: the line snaps to the strongest nearby edge. Click to fix a point, double-click or Enter to close.', note: 'Snaps to the strongest edge in a small window around the pointer; it does not auto-place anchor points.' },
  { id: 'quick', group: 'smart', name: 'Object selection (AI)', key: 'W', status: OK, tip: 'Click an object, or drag a box around it. Click more to add parts; Alt-click to exclude.' },
  { id: 'selbrush', group: 'smart', name: 'Quick selection brush', key: 'W', status: OK, tip: 'Paint over an object and the selection grows to its edges (graph cut). Alt subtracts. Brush size sets how much it grabs.' },
  { id: 'wand', group: 'smart', name: 'Magic wand', key: 'W', status: OK, tip: 'Click a colour to select similar pixels.' },
  { id: 'colorRange', group: 'smart', name: 'Colour range…', key: '', status: OK, tip: 'Select ▸ Colour Range: select by sampled colours.' },
  // Crop
  { id: 'crop', group: 'crop', name: 'Crop', key: 'C', status: OK, tip: 'Drag the area to keep, then press Enter (or Apply crop).' },
  { id: 'straighten', group: 'crop', name: 'Straighten', key: 'C', status: OK, tip: 'Drag a line along something that should be level or upright. The picture is rotated to match.' },
  { id: 'frame', group: 'crop', name: 'Frame', key: 'C', status: OK, tip: 'Drag to make a placeholder frame (Alt = ellipse). Click inside a frame to choose a picture: it is scaled to fill the frame and clipped to its shape.' },
  { id: 'slice', group: 'crop', name: 'Slice', key: 'C', status: OK, tip: 'Drag to mark a rectangle to export as its own PNG. File ▸ Export Slices… saves all slices in one ZIP.' },
  { id: 'sliceselect', group: 'crop', name: 'Slice select', key: 'C', status: OK, tip: 'Click a slice to select it, drag to move it, Delete removes it, double-click renames it.' },
  { id: 'pcrop', group: 'crop', name: 'Perspective crop', key: 'C', status: OK, tip: 'Click the four corners of a slanted page or sign, drag to adjust, then press Enter. The area is straightened into a rectangle.' },
  // Sampling
  { id: 'eyedropper', group: 'sample', name: 'Eyedropper', key: 'I', status: OK, tip: 'Click to take a colour. Alt sets the background colour.' },
  { id: 'sampler', group: 'sample', name: 'Color sampler', key: 'I', status: OK, tip: 'Click to place up to 4 sample points; their colours stay listed in the Info panel.' },
  { id: 'ruler', group: 'sample', name: 'Ruler', key: 'I', status: OK, tip: 'Drag to measure distance and angle (shown in the Info panel and options bar).' },
  { id: 'note', group: 'sample', name: 'Note', key: 'I', status: OK, tip: 'Click to drop a note pin. Edit the text in the Info panel. Notes are saved in the project file.' },
  { id: 'count', group: 'sample', name: 'Count', key: 'I', status: OK, tip: 'Click to place numbered marks; the total is shown in the Info panel.' },
  // Retouching
  { id: 'spot', group: 'heal', name: 'Spot healing brush', key: 'J', status: P, tip: 'Paint over a blemish; the area is filled from the pixels around it.', note: 'Classic edge-inward fill, not AI. Best for dust and small marks. For objects use the AI brush.' },
  { id: 'heal', group: 'heal', name: 'Healing brush', key: 'J', status: OK, tip: 'Alt-click a clean area, then paint: texture is copied and the colour is matched to the area you paint over.' },
  { id: 'patch', group: 'heal', name: 'Patch', key: 'J', status: OK, tip: 'Draw round a flaw, then drag the selection onto a clean area. Texture is copied and colour-matched.' },
  { id: 'camove', group: 'heal', name: 'Content-aware move', key: 'J', status: OK, tip: 'Make a selection, then drag it. The area left behind is refilled from its surroundings (classic fill, not AI). Hold Alt when you release to copy instead of move.', note: 'The refill is a classic neighbourhood fill: it works best on plain backgrounds. Use the AI Brush for complex scenes.' },
  { id: 'redeye', group: 'heal', name: 'Red eye', key: 'J', status: OK, tip: 'Click on a red pupil (size = brush size).' },
  // Painting
  { id: 'brush', group: 'paint', name: 'Brush', key: 'B', status: OK, tip: 'Paint on the active layer with the foreground colour.' },
  { id: 'pencil', group: 'paint', name: 'Pencil', key: 'B', status: OK, tip: 'Hard-edged, aliased lines.' },
  { id: 'colorreplace', group: 'paint', name: 'Color replacement', key: 'B', status: OK, tip: 'Paints the foreground colour over colours close to the one under the first click, keeping the lightness.' },
  { id: 'mixer', group: 'paint', name: 'Mixer brush', key: 'B', status: OK, tip: 'Wet paint: the foreground colour blends into the picture and the brush picks up what it touches. Strength = wetness, Flow = how much it picks up.' },
  { id: 'dodge', group: 'tone', name: 'Dodge', key: 'O', status: OK, tip: 'Paint to lighten. Range = shadows, midtones or highlights; Exposure = strength.' },
  { id: 'burn', group: 'tone', name: 'Burn', key: 'O', status: OK, tip: 'Paint to darken. Range = shadows, midtones or highlights; Exposure = strength.' },
  { id: 'sponge', group: 'tone', name: 'Sponge', key: 'O', status: OK, tip: 'Paint to saturate or desaturate.' },
  { id: 'blur', group: 'tone', name: 'Blur', key: 'O', status: OK, tip: 'Paint to soften detail under the brush. Strength sets how much.' },
  { id: 'sharpen', group: 'tone', name: 'Sharpen', key: 'O', status: OK, tip: 'Paint to bring out edge detail under the brush. Strength sets how much.' },
  { id: 'smudge', group: 'tone', name: 'Smudge', key: 'O', status: OK, tip: 'Drag to smear pixels in the direction of the stroke.' },
  { id: 'stamp', group: 'stamp', name: 'Clone stamp', key: 'S', status: OK, tip: 'Alt-click to pick the source, then paint to copy it elsewhere.' },
  { id: 'patternstamp', group: 'stamp', name: 'Pattern stamp', key: 'S', status: OK, tip: 'Paint with a built-in pattern, or Edit ▸ Define pattern from selection.' },
  { id: 'histbrush', group: 'history', name: 'History brush', key: 'Y', status: OK, tip: 'Paints back the picture from an earlier state. Pick the state in the options bar (default: the state when you pressed the mouse; "Opened" = first state).' },
  { id: 'arthistory', group: 'history', name: 'Art history brush', key: 'Y', status: OK, tip: 'Repaints the picture from a history state as soft impressionist daubs. Choose the source state in the options bar.' },
  // Erasing
  { id: 'eraser', group: 'erase', name: 'Eraser', key: 'E', status: OK, tip: 'Erase pixels of the active layer.' },
  { id: 'bgeraser', group: 'erase', name: 'Background eraser', key: 'E', status: OK, tip: 'Erases pixels close to the colour under the first click (tolerance in the options bar). Other colours stay.' },
  { id: 'magiceraser', group: 'erase', name: 'Magic eraser', key: 'E', status: OK, tip: 'Click to erase a whole similar-colour area (tolerance, contiguous).' },
  // Fill
  { id: 'gradient', group: 'fill', name: 'Gradient', key: 'G', status: OK, tip: 'Drag to draw a gradient on the active layer.' },
  { id: 'bucket', group: 'fill', name: 'Paint bucket', key: 'G', status: OK, tip: 'Click to fill a similar-colour area.' },
  // Pen / path
  { id: 'pen', group: 'pen', name: 'Pen', key: 'P', status: OK, tip: 'Click = corner point, click-drag = smooth curve. Click the first point to close; Enter finishes. Shift = 45°, Ctrl = Direct Selection. Ctrl+Enter makes a selection.' },
  { id: 'penfree', group: 'pen', name: 'Freeform pen', key: 'P', status: OK, tip: 'Drag to draw freehand; the stroke becomes a smooth editable path. Finish near the start to close it.' },
  { id: 'pencurve', group: 'pen', name: 'Curvature pen', key: 'P', status: OK, tip: 'Click to place points and the curve flows through them. Alt-click a point to switch it between smooth and corner. Click the first point to close.' },
  { id: 'penadd', group: 'pen', name: 'Add anchor point', key: 'P', status: OK, tip: 'Click on the path to add a point.' },
  { id: 'pendel', group: 'pen', name: 'Delete anchor point', key: 'P', status: OK, tip: 'Click a point to remove it.' },
  { id: 'penconv', group: 'pen', name: 'Convert point', key: 'P', status: OK, tip: 'Click a point to switch between corner and smooth. Drag from a point to pull out handles.' },
  { id: 'pathsel', group: 'pathsel', name: 'Path selection', key: 'A', status: OK, tip: 'Click a path to select it, drag to move it, Alt-drag to copy it.' },
  { id: 'direct', group: 'pathsel', name: 'Direct selection', key: 'A', status: OK, tip: 'Select and drag points, handles and segments. Shift adds, drag a box to select several.' },
  // Type / shape
  { id: 'text', group: 'type', name: 'Horizontal type', key: 'T', status: OK, tip: 'Click to add text (any language). Click existing text to edit it. Text stays editable.' },
  { id: 'vtext', group: 'type', name: 'Vertical type', key: 'T', status: OK, tip: 'Click and type: characters stack top to bottom, new lines start a new column to the left.' },
  { id: 'vtypemask', group: 'type', name: 'Vertical type mask', key: 'T', status: OK, tip: 'Click, type the words, and the stacked letter shapes become a selection.' },
  { id: 'typemask', group: 'type', name: 'Type mask', key: 'T', status: OK, tip: 'Click, type the words, and the letter shapes become a selection.' },
  { id: 'rectangle', group: 'shape', name: 'Rectangle', key: 'U', status: OK, shapeKind: 'rect', tip: 'Drag to draw a rectangle (choose Rounded in the options bar for rounded corners).' },
  { id: 'ellipseshape', group: 'shape', name: 'Ellipse', key: 'U', status: OK, shapeKind: 'ellipse', tip: 'Drag to draw an ellipse. Shift keeps it a circle.' },
  { id: 'triangle', group: 'shape', name: 'Triangle', key: 'U', status: OK, shapeKind: 'triangle', tip: 'Drag to draw a triangle.' },
  { id: 'polyshape', group: 'shape', name: 'Polygon', key: 'U', status: OK, shapeKind: 'polygon', tip: 'Drag to draw a polygon. Set the number of sides in the options bar.' },
  { id: 'lineshape', group: 'shape', name: 'Line', key: 'U', status: OK, shapeKind: 'line', tip: 'Drag to draw a straight line. Set the weight with Stroke.' },
  { id: 'customshape', group: 'shape', name: 'Custom shape', key: 'U', status: OK, shapeKind: 'star', tip: 'Drag to draw a star, heart or arrow (choose in the options bar).' },
  // AI
  { id: 'maskbrush', group: 'ai', name: 'Mask brush', key: 'K', status: OK, tip: "Paint the active layer's mask: hides where you paint, Alt reveals." },
  { id: 'inpaint', group: 'ai', name: 'AI brush (remove / edit)', key: 'K', status: OK, tip: 'Paint over something, then Generate or Remove in the floating bar.' },
  // Distortion tools: only listed so nobody searches for them in vain
  { id: 'liquify', group: 'tone', name: 'Liquify (warp)', key: 'O', status: OK, tip: 'Drag to push pixels. Choose Push, Bloat, Pucker or Twirl in the options bar.' },
];

export const toolById = (id: string) => TOOL_DEFS.find(t => t.id === id);
export const isAvailable = (t: ToolDef) => t.status !== 'unavailable';

/** Tools shown in the toolbar for a group (real tools only). */
export const groupTools = (g: GroupId): ToolDef[] => TOOL_DEFS.filter(t => t.group === g && isAvailable(t) && !String(t.id).startsWith('x-') && t.id !== 'colorRange');

/** The tool a letter should activate: the remembered tool of the group, or the first one. Shift+letter cycles to the next tool in the group. */
export function toolForKey(letter: string, shift: boolean, current: string, lastInGroup: Partial<Record<GroupId, string>> = {}): string | null {
  const L = letter.toUpperCase();
  const groups = GROUP_ORDER.filter(g => groupTools(g).some(t => t.key === L));
  if (!groups.length) return null;
  const cur = toolById(current);
  // when several groups share a letter (not the case for the default table) prefer the current one, then the first
  const g = (cur && groups.includes(cur.group) ? cur.group : groups[0]);
  const list = groupTools(g).filter(t => t.key === L);
  if (shift) {
    const i = list.findIndex(t => t.id === current);
    return String(list[(i + 1) % list.length].id);
  }
  const remembered = lastInGroup[g], pick = list.find(t => t.id === remembered) ?? list[0];
  return String(pick.id);
}

/** Letters used by more than one group (conflict detection; the default table must return an empty list). */
export function shortcutConflicts(defs: ToolDef[] = TOOL_DEFS): { key: string; groups: GroupId[] }[] {
  const by = new Map<string, Set<GroupId>>();
  for (const t of defs) if (t.key && t.status !== 'unavailable') { if (!by.has(t.key)) by.set(t.key, new Set()); by.get(t.key)!.add(t.group); }
  return [...by].filter(([, s]) => s.size > 1).map(([key, s]) => ({ key, groups: [...s] }));
}

/** Searchable tool finder: matches name, group, key and tooltip. */
export function findTools(query: string): ToolDef[] {
  const q = query.trim().toLowerCase(); if (!q) return TOOL_DEFS;
  return TOOL_DEFS.filter(t => `${t.name} ${GROUP_LABEL[t.group]} ${t.key} ${t.tip} ${t.status}`.toLowerCase().includes(q));
}

/** Shortcut label for the current platform: Ctrl becomes ⌘ and Alt becomes ⌥ on macOS. */
export function platformKey(chord: string, mac: boolean): string {
  if (!mac) return chord;
  return chord.replace(/Ctrl\+/g, '⌘').replace(/Alt\+/g, '⌥').replace(/Shift\+/g, '⇧').replace(/Backspace/g, '⌫');
}
