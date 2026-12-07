/** Image helpers: files <-> data URLs, and fitting an input image to the requested output size. */

export type FitMode = 'cover' | 'contain' | 'stretch';

export function fileToDataUrl(file: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result));
    r.onerror = () => reject(new Error('Could not read the image file.'));
    r.readAsDataURL(file);
  });
}

export function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('That file is not a readable image.'));
    img.src = src;
  });
}

export async function imageSize(src: string): Promise<{ width: number; height: number }> {
  const img = await loadImage(src);
  return { width: img.naturalWidth, height: img.naturalHeight };
}

/**
 * Draws `src` onto a width x height canvas the way the user sees it in the preview:
 * cover = fill and crop, contain = fit with padding, stretch = distort. Returns a PNG data URL.
 */
export async function fitToSize(src: string, width: number, height: number, mode: FitMode): Promise<string> {
  const img = await loadImage(src);
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas is not available.');
  ctx.imageSmoothingQuality = 'high';
  if (mode === 'stretch') {
    ctx.drawImage(img, 0, 0, width, height);
  } else {
    const scale = mode === 'cover' ? Math.max(width / img.naturalWidth, height / img.naturalHeight) : Math.min(width / img.naturalWidth, height / img.naturalHeight);
    const w = img.naturalWidth * scale;
    const h = img.naturalHeight * scale;
    if (mode === 'contain') { ctx.fillStyle = '#000'; ctx.fillRect(0, 0, width, height); }
    ctx.drawImage(img, (width - w) / 2, (height - h) / 2, w, h);
  }
  return canvas.toDataURL('image/png');
}

/** Limits the longest side (reference images do not need to be huge; saves memory and time). */
export async function limitSize(src: string, maxSide: number): Promise<string> {
  const img = await loadImage(src);
  const longest = Math.max(img.naturalWidth, img.naturalHeight);
  if (longest <= maxSide) return src;
  const k = maxSide / longest;
  return fitToSize(src, Math.round(img.naturalWidth * k), Math.round(img.naturalHeight * k), 'stretch');
}

export async function urlToDataUrl(url: string): Promise<string> {
  const res = await fetch(url);
  return fileToDataUrl(await res.blob());
}

/** Largest width/height (multiples of `step`) with the same shape as the source that fits `maxSide`. */
export function matchAspect(srcW: number, srcH: number, maxSide: number, step = 64): { width: number; height: number } {
  const k = maxSide / Math.max(srcW, srcH);
  const snap = (v: number) => Math.max(256, Math.round((v * k) / step) * step);
  return { width: snap(srcW), height: snap(srcH) };
}

export const ASPECTS: { id: string; label: string; w: number; h: number }[] = [
  { id: '1:1', label: 'Square', w: 1, h: 1 },
  { id: '4:3', label: 'Photo', w: 4, h: 3 },
  { id: '3:2', label: 'Classic', w: 3, h: 2 },
  { id: '16:9', label: 'Wide', w: 16, h: 9 },
  { id: '3:4', label: 'Portrait', w: 3, h: 4 },
  { id: '2:3', label: 'Tall', w: 2, h: 3 },
  { id: '9:16', label: 'Phone', w: 9, h: 16 },
];

export function sizeFor(aspect: { w: number; h: number }, base: number, step = 64): { width: number; height: number } {
  const k = base / Math.sqrt(aspect.w * aspect.h);
  const snap = (v: number) => Math.max(256, Math.min(2048, Math.round((v * k) / step) * step));
  return { width: snap(aspect.w), height: snap(aspect.h) };
}
