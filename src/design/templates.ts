/** Starter layouts for the Thumbnail / Poster page: a format, ready-placed text layers and a background idea.
 *  The sample wording is placeholder text meant to be replaced; Arabic and Urdu samples are written right to left. */
import { applyTextStyle, makeLayer, newDoc, TEXT_STYLES } from './styles.ts';
import { getFormat } from './formats.ts';
import type { DesignDoc, LayerRole, TextLayer } from './types.ts';

export type TemplateLang = 'en' | 'ur' | 'ar' | 'hi';
interface Spec { role: LayerRole; text: string; x: number; y: number; w: number; size: number; align?: 'left' | 'center' | 'right'; style?: string; accent?: string; uppercase?: boolean }
export interface Template { id: string; name: string; group: 'YouTube' | 'Poster' | 'Print' | 'Social'; lang: TemplateLang; formatId: string; brief: string; scrim?: 'bottom' | 'left' | 'right' | 'top'; layers: Spec[] }

export const TEMPLATES: Template[] = [
  { id: 'yt-challenge', name: 'Challenge title', group: 'YouTube', lang: 'en', formatId: 'yt-thumb', scrim: 'left', brief: 'A person on the right looking surprised at the camera, bright colourful background with depth, empty space on the left for text.',
    layers: [{ role: 'badge', text: 'DAY 30', x: 0.04, y: 0.05, w: 0.22, size: 6, align: 'left' }, { role: 'title', text: 'I TRIED *IT* FOR 30 DAYS', x: 0.04, y: 0.2, w: 0.55, size: 15, align: 'left' }, { role: 'footer', text: 'WATCH TO THE END', x: 0.04, y: 0.86, w: 0.5, size: 5, align: 'left' }] },
  { id: 'yt-versus', name: 'Versus', group: 'YouTube', lang: 'en', formatId: 'yt-thumb', brief: 'Two products facing each other left and right with a dramatic lightning split in the middle, dark background.',
    layers: [{ role: 'title', text: '*A* VS *B*', x: 0.05, y: 0.35, w: 0.9, size: 22, align: 'center' }, { role: 'subtitle', text: 'WHICH IS BETTER?', x: 0.05, y: 0.8, w: 0.9, size: 7, align: 'center', style: 'plate' }] },
  { id: 'yt-tutorial', name: 'Tutorial', group: 'YouTube', lang: 'en', formatId: 'yt-thumb', scrim: 'bottom', brief: 'A laptop with glowing code on screen on a dark desk, blue and cyan lighting, copy space at the top.',
    layers: [{ role: 'badge', text: 'FREE COURSE', x: 0.04, y: 0.06, w: 0.34, size: 5.5, align: 'left' }, { role: 'title', text: 'LEARN *PYTHON* FAST', x: 0.04, y: 0.58, w: 0.92, size: 14, align: 'left', style: 'neon' }] },
  { id: 'yt-urdu', name: 'اردو تھمب نیل', group: 'YouTube', lang: 'ur', formatId: 'yt-thumb', scrim: 'right', brief: 'Beautiful mountain valley in northern Pakistan at golden hour, a traveller on the left, empty sky on the right for text.',
    layers: [{ role: 'title', text: 'پاکستان کے *۵* بہترین مقامات', x: 0.5, y: 0.1, w: 0.46, size: 11, align: 'center' }, { role: 'subtitle', text: 'ضرور دیکھیں', x: 0.5, y: 0.7, w: 0.46, size: 8, align: 'center', style: 'plate' }] },
  { id: 'yt-arabic', name: 'تصميم يوتيوب', group: 'YouTube', lang: 'ar', formatId: 'yt-thumb', scrim: 'right', brief: 'A confident person on the left in front of a modern city skyline at dusk, warm light, empty space on the right.',
    layers: [{ role: 'title', text: 'أسرار *النجاح* في ٣٠ يومًا', x: 0.5, y: 0.1, w: 0.46, size: 11, align: 'center' }, { role: 'subtitle', text: 'شاهد الفيديو كاملاً', x: 0.5, y: 0.72, w: 0.46, size: 7.5, align: 'center', style: 'plate' }] },
  { id: 'poster-event', name: 'Event poster', group: 'Poster', lang: 'en', formatId: 'poster-2x3', scrim: 'bottom', brief: 'Abstract geometric background in deep blue and cyan with soft light beams, large calm area in the lower half for text.',
    layers: [{ role: 'badge', text: 'LIVE', x: 0.06, y: 0.05, w: 0.22, size: 3, align: 'left' }, { role: 'title', text: '*DESIGN* WORKSHOP', x: 0.06, y: 0.55, w: 0.88, size: 9, align: 'left' }, { role: 'subtitle', text: 'Saturday 20 December · 6 PM', x: 0.06, y: 0.77, w: 0.88, size: 3.6, align: 'left' }, { role: 'footer', text: 'Venue name · Register at yoursite.com', x: 0.06, y: 0.91, w: 0.88, size: 2.6, align: 'left' }] },
  { id: 'poster-sale', name: 'Sale poster', group: 'Print', lang: 'en', formatId: 'print-a4', scrim: 'top', brief: 'Bright summer product flat-lay on a warm coral background with sunlight shadows, space at the top for a headline.',
    layers: [{ role: 'title', text: '*SUMMER* SALE', x: 0.06, y: 0.06, w: 0.88, size: 11, align: 'center', style: 'retro' }, { role: 'subtitle', text: 'UP TO 50% OFF', x: 0.06, y: 0.26, w: 0.88, size: 6, align: 'center', style: 'plate' }, { role: 'footer', text: 'This weekend only · yourshop.com', x: 0.06, y: 0.93, w: 0.88, size: 2.4, align: 'center' }] },
  { id: 'poster-arabic', name: 'ملصق عربي', group: 'Print', lang: 'ar', formatId: 'print-a4', scrim: 'bottom', brief: 'Elegant dark teal background with subtle Islamic geometric pattern and a soft golden glow, calm space for text.',
    layers: [{ role: 'title', text: 'ورشة *التصميم* الإبداعي', x: 0.08, y: 0.3, w: 0.84, size: 8.5, align: 'center', style: 'gold' }, { role: 'subtitle', text: 'السبت ٢٠ ديسمبر · الساعة ٦ مساءً', x: 0.08, y: 0.55, w: 0.84, size: 3.6, align: 'center' }, { role: 'footer', text: 'التسجيل عبر الموقع', x: 0.08, y: 0.92, w: 0.84, size: 2.6, align: 'center' }] },
  { id: 'poster-urdu', name: 'اردو پوسٹر', group: 'Poster', lang: 'ur', formatId: 'poster-2x3', scrim: 'bottom', brief: 'Warm illustrated classroom with books and soft morning light, large calm area at the bottom for text.',
    layers: [{ role: 'title', text: '*تعلیم* سب کے لیے', x: 0.08, y: 0.58, w: 0.84, size: 8, align: 'center' }, { role: 'subtitle', text: 'مفت داخلے جاری ہیں', x: 0.08, y: 0.76, w: 0.84, size: 4, align: 'center', style: 'plate' }, { role: 'footer', text: 'رابطہ: ۰۳۰۰ ۱۲۳۴۵۶۷', x: 0.08, y: 0.91, w: 0.84, size: 2.8, align: 'center' }] },
  { id: 'yt-hindi', name: 'हिंदी थंबनेल', group: 'YouTube', lang: 'hi', formatId: 'yt-thumb', scrim: 'right', brief: 'Golden sunrise over the Himalayan mountains, a traveller on the left, empty sky on the right for text.',
    layers: [{ role: 'title', text: 'भारत के *५* सबसे सुंदर स्थान', x: 0.5, y: 0.1, w: 0.46, size: 10, align: 'center' }, { role: 'subtitle', text: 'ज़रूर देखें', x: 0.5, y: 0.7, w: 0.46, size: 8, align: 'center', style: 'plate' }] },
  { id: 'poster-hindi', name: 'हिंदी पोस्टर', group: 'Poster', lang: 'hi', formatId: 'poster-2x3', scrim: 'bottom', brief: 'Warm illustrated classroom with books and soft morning light, large calm area at the bottom for text.',
    layers: [{ role: 'title', text: '*शिक्षा* सबके लिए', x: 0.08, y: 0.58, w: 0.84, size: 8, align: 'center' }, { role: 'subtitle', text: 'निःशुल्क प्रवेश जारी है', x: 0.08, y: 0.76, w: 0.84, size: 4, align: 'center', style: 'plate' }, { role: 'footer', text: 'संपर्क: ९८७६५ ४३२१०', x: 0.08, y: 0.91, w: 0.84, size: 2.8, align: 'center' }] },
  { id: 'ig-quote', name: 'Quote post', group: 'Social', lang: 'en', formatId: 'ig-square', scrim: 'bottom', brief: 'Soft gradient background in deep blue to violet with subtle grain, plenty of empty space.',
    layers: [{ role: 'custom', text: 'Make something *people* want.', x: 0.1, y: 0.3, w: 0.8, size: 9, align: 'center', style: 'clean' }, { role: 'footer', text: '@yourname', x: 0.1, y: 0.88, w: 0.8, size: 3.6, align: 'center' }] },
  { id: 'story-announce', name: 'Story announcement', group: 'Social', lang: 'en', formatId: 'story', scrim: 'bottom', brief: 'Vertical abstract gradient with floating soft shapes, text-safe area in the middle.',
    layers: [{ role: 'badge', text: 'NEW', x: 0.08, y: 0.16, w: 0.3, size: 3.2, align: 'left' }, { role: 'title', text: 'BIG *NEWS* TODAY', x: 0.08, y: 0.38, w: 0.84, size: 8, align: 'left' }, { role: 'subtitle', text: 'Swipe up to see more', x: 0.08, y: 0.6, w: 0.84, size: 3.4, align: 'left' }] },
];

export const getTemplate = (id: string) => TEMPLATES.find(t => t.id === id);
export function buildTemplate(id: string): { doc: DesignDoc; brief: string; formatId: string } {
  const t = getTemplate(id); if (!t) throw new Error(`Unknown template "${id}"`);
  getFormat(t.formatId);
  const base = newDoc(t.formatId);
  const layers: TextLayer[] = t.layers.map(s => {
    let l = makeLayer(s.role, { text: s.text, x: s.x, y: s.y, w: s.w, size: s.size, align: s.align ?? 'center', ...(s.uppercase ? { uppercase: true } : {}) });
    const st = s.style ? TEXT_STYLES.find(x => x.id === s.style) : undefined; if (st) l = applyTextStyle(l, st);
    return l;
  });
  return { doc: { ...base, layers, scrim: { side: t.scrim ?? 'none', strength: 0.55, color: '#000000' } }, brief: t.brief, formatId: t.formatId };
}
