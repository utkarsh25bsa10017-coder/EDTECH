export const SITE_NAME = 'Prashnottar';
export const SITE_NAME_HI = 'प्रश्नोत्तर';
export const TAGLINE = {
  en: 'MPPSC Prelims and Mains practice',
  hi: 'एमपीपीएससी प्रारंभिक और मुख्य परीक्षा का अभ्यास',
};
export const DESCRIPTION =
  'MPPSC Prelims and Mains practice in Hindi and English: full tests, CSAT, topic practice and written papers with model answers. Independent; not connected to MPPSC or any government body.';

/** API origin. Empty = same origin (the Rust server serves this build). The native app sets a full URL. */
export const API_BASE: string = (import.meta.env.PUBLIC_API_BASE ?? '').replace(/\/+$/, '');
/** WhatsApp number in international format without +, e.g. 919876543210. Empty = link hidden. */
export const WHATSAPP_NUMBER: string = (import.meta.env.PUBLIC_WHATSAPP_NUMBER || '916393742470').replace(/\D/g, '');
export const META_PIXEL_ID: string = (import.meta.env.PUBLIC_META_PIXEL_ID ?? '').trim();

export function whatsappUrl(text?: string): string | undefined {
  if (!WHATSAPP_NUMBER) return undefined;
  return `https://wa.me/${WHATSAPP_NUMBER}${text ? `?text=${encodeURIComponent(text)}` : ''}`;
}
