import type { StudioApi } from '../types/studio';

/** The desktop bridge. Undefined when the page is opened in a normal browser. */
export const studio: StudioApi | undefined = typeof window !== 'undefined' ? window.studio : undefined;
export const isDesktop = Boolean(studio);

export const imageUrl = (id: string, kind: 'image' | 'thumb' = 'image') => `${(typeof window !== 'undefined' && (window as unknown as { __studioBase?: string }).__studioBase) || 'studio://'}${kind}/${encodeURIComponent(id)}`;

export function requireStudio(): StudioApi {
  if (!studio) throw new Error('This feature needs the desktop app. Start it with "npm run electron:dev".');
  return studio;
}
