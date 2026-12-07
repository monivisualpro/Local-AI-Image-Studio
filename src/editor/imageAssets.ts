/** Image Assets: layers whose names look like file names ("logo.png", "icon@2x.jpg", "hero.png, hero@2x.png") become files. */
export interface AssetSpec { file: string; ext: 'png' | 'jpg' | 'webp'; scale: number; layer: number }
const EXTS: Record<string, AssetSpec['ext']> = { png: 'png', jpg: 'jpg', jpeg: 'jpg', webp: 'webp' };
export const MIME: Record<AssetSpec['ext'], string> = { png: 'image/png', jpg: 'image/jpeg', webp: 'image/webp' };

/** One file name -> its format and scale, or null if it is not an asset name. "@2x" and "@1.5x" set the scale (0.1 to 8). */
export function parseAssetName(raw: string): { base: string; ext: AssetSpec['ext']; scale: number } | null {
  const m = /^(.+?)(?:@(\d+(?:\.\d+)?)x)?\.(png|jpe?g|webp)$/i.exec(raw.trim());
  if (!m) return null;
  const base = m[1].replace(/[\\/:*?"<>|\x00-\x1f]/g, '_').replace(/^\.+/, '').trim(), scale = m[2] ? Number(m[2]) : 1;
  if (!base || !(scale >= 0.1 && scale <= 8)) return null;
  return { base, ext: EXTS[m[3].toLowerCase()], scale };
}

/** Every asset the layer names ask for. Layers with no asset name are skipped; repeated file names get -2, -3. */
export function planAssets(layerNames: string[]): AssetSpec[] {
  const out: AssetSpec[] = [], used = new Set<string>();
  layerNames.forEach((nm, layer) => {
    for (const part of nm.split(',')) {
      const p = parseAssetName(part); if (!p) continue;
      const stem = p.scale === 1 ? p.base : `${p.base}@${p.scale}x`;
      let file = `${stem}.${p.ext}`, i = 2;
      while (used.has(file.toLowerCase())) file = `${stem}-${i++}.${p.ext}`;
      used.add(file.toLowerCase()); out.push({ file, ext: p.ext, scale: p.scale, layer });
    }
  });
  return out;
}
