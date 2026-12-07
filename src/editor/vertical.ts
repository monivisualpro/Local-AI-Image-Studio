/**
 * Vertical type: each character sits on its own line (upright), columns run right-to-left in the order of the text lines.
 * Pure helpers so the layout rule is unit-tested; doc.ts uses them to paint a vertical text layer.
 */
export interface VColumn { text: string; chars: number }

/** Splits the text into columns (one per line break); every character becomes its own line. Spaces become an empty line. */
export function verticalColumns(text: string): VColumn[] {
  return text.split('\n').map(col => {
    const chars = Array.from(col);
    return { text: chars.map(ch => (ch === ' ' ? ' ' : ch)).join('\n'), chars: chars.length };
  }).filter((c, i, a) => c.chars > 0 || a.length > 1);
}

/** Left edge (px) of column `i`: the first column starts at `x`, later columns go to the left, one column width apart. */
export const columnLeft = (x: number, i: number, colW: number): number => x - i * colW;
export const columnWidth = (fontPx: number): number => Math.max(4, fontPx * 1.25);
