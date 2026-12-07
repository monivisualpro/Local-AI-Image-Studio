/** Data model for the Poster / Thumbnail designer. Everything here is plain JSON so it can be saved inside the PNG and re-opened. */

export type Align = 'left' | 'center' | 'right' | 'justify';
export type DirSetting = 'auto' | 'ltr' | 'rtl';
export type LayerRole = 'title' | 'subtitle' | 'badge' | 'footer' | 'custom';

export interface TextEffects {
  fill: 'solid' | 'gradient';
  color: string;
  color2: string;          // second gradient colour
  angle: number;           // gradient angle in degrees (90 = top -> bottom)
  accent: string;          // colour of *highlighted* words
  stroke: number;          // outline width, % of font size (0 = off)
  strokeColor: string;
  shadow: number;          // drop-shadow opacity 0..1 (0 = off)
  shadowColor: string;
  shadowBlur: number;      // % of font size
  shadowX: number;         // % of font size
  shadowY: number;
  glow: number;            // glow radius, % of font size (0 = off)
  glowColor: string;
  plate: number;           // background plate opacity 0..1 (0 = off)
  plateColor: string;
  platePad: number;        // % of font size
  plateRadius: number;     // % of font size
}

export interface TextLayer {
  id: string;
  role: LayerRole;
  text: string;            // *word* marks a highlighted (accent) word
  visible: boolean;
  fontId: string;          // 'auto' | catalog id | 'user:<family>' | 'custom'
  customFont: string;      // used when fontId === 'custom' (any font installed on this PC)
  bold: boolean;           // only affects fonts that have a bold face (system / user fonts)
  italic: boolean;
  size: number;            // font size, % of the design height
  x: number;               // box left, 0..1 of the design width
  y: number;               // box top, 0..1 of the design height
  w: number;               // box width, 0..1 of the design width
  align: Align;
  dir: DirSetting;
  lineHeight: number | null; // em; null = the font's own default
  letterSpacing: number;   // % of font size (ignored for Arabic-script text, which must stay joined)
  uppercase: boolean;
  rotation: number;        // degrees (ignored for vertical text)
  underline?: boolean;
  areaPts?: number[];      // area type: closed shape the text wraps inside, flat x,y pairs as fractions of the document width / height
  pathPts?: number[];      // text on a path: flat x,y pairs as fractions of the document width / height
  pathKind?: 'arc' | 'circle' | 'wave' | 'pen';
  pathBend?: number;       // arc bend / wave height, -100..100
  pathOffset?: number;     // start offset along the path, % of its length
  pathFlip?: boolean;      // run along the path in the opposite direction
  strike?: boolean;
  smallCaps?: boolean;
  firstIndent?: number;    // em, first line of each paragraph
  leftIndent?: number;     // em
  rightIndent?: number;    // em
  spaceBefore?: number;    // em, before each paragraph
  spaceAfter?: number;     // em, after each paragraph
  ot?: string[];             // Image Editor only: OpenType feature tags that are switched on (Type > OpenType), see otFeatures.ts
  aa?: 'none' | 'sharp' | 'crisp' | 'strong' | 'smooth';   // Image Editor only: Type > Anti-Alias edge style
  warp?: { style: string; bend: number; h: number; v: number };   // Image Editor only: Type > Warp Text (envelope distortion applied after drawing)
  vertical?: boolean;      // Image Editor only: characters stacked top to bottom, columns right to left
  opacity: number;         // 0..1
  fx: TextEffects;
}

export interface Scrim {
  side: 'none' | 'left' | 'right' | 'top' | 'bottom' | 'all';
  strength: number;        // 0..1
  color: string;
}

export type LogoCorner = 'tl' | 'tr' | 'bl' | 'br' | 'center';
/** A logo picture placed on the finished design (drawn above the text). `src` is a data URL, kept small (max 512 px). */
export interface LogoSpec { src: string; corner: LogoCorner; sizePct: number; marginPct: number; opacity: number }
export interface DesignDoc {
  version: 1;
  formatId: string;
  width: number;           // final export size in pixels
  height: number;
  layers: TextLayer[];
  scrim: Scrim;
  logo?: LogoSpec;
}

/** Saved inside the composite's gallery entry (and PNG) so the design can be re-opened and edited. */
export interface DesignMeta {
  version: 1;
  backgroundId: string | null;
  textMode: 'overlay' | 'ai';
  doc: DesignDoc;
}

export type Script = 'latin' | 'arabic' | 'devanagari' | 'cjk' | 'hangul' | 'thai' | 'cyrillic' | 'greek' | 'hebrew' | 'other';

export interface FormatPreset {
  id: string;
  group: 'YouTube' | 'Poster' | 'Social' | 'Banner' | 'Print';
  label: string;
  ratio: [number, number];       // shape used for generation
  final: [number, number];       // default export size in pixels
  note: string;
  dpi?: number; trimMm?: [number, number];   // print formats: resolution and the paper size in mm
}
