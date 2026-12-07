import { AppWindow, BarChart3, Blend, Brush, Compass, Droplet, FileText, GalleryHorizontal, Grid3x3, Info, Layers, Palette, PenTool, Shapes, SlidersHorizontal, Sparkles, StickyNote, Type, Waypoints, type LucideIcon } from 'lucide-react';
/** One small icon per panel for the icon-only dock. Unknown panels get a neutral window icon. */
const ICONS: Record<string, LucideIcon> = {
  layers: Layers, channels: Blend, paths: PenTool, info: Info, navigator: Compass, histogram: BarChart3, tools: Sparkles, properties: SlidersHorizontal, adjustments: SlidersHorizontal,
  color: Palette, swatches: Grid3x3, brushes: Brush, brushsettings: Brush, depth: Waypoints, character: Type, paragraph: Type, charstyles: Type, parastyles: Type, glyphs: Type,
  patterns: Grid3x3, shapes: Shapes, gradients: Droplet, notes: StickyNote, layerstyles: Sparkles, export: FileText, masks: Blend, toolpresets: GalleryHorizontal,
};
export const panelIcon = (id: string): LucideIcon => ICONS[id] ?? AppWindow;
