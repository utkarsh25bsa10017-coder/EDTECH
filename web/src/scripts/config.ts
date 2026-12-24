// Build-time settings handed to client scripts by Base.astro (#pq-config).
interface Bi {
  en: string;
  hi: string;
}
export type TierId = 'fast2' | 'pass' | 'probable' | 'complete' | 'tre-ctet' | 'tre-stet' | 'crash' | 'mains' | 'prelims-mains';

export interface ClientConfig {
  base: string;
  whatsapp: string;
  tiers: Record<TierId, { price: number; name: Bi; includes: Bi[]; exams?: string[]; monthly?: boolean }>;
  /** Basis line shown wherever the most-probable set is sold. */
  basis: Bi;
  payNote: { once: Bi; monthly: Bi };
  noProbable: string[];
  counts: { mocks: number; samples: number };
  countsFor: Record<string, { mocks: number; samples: number }>;
  exams: Record<string, { en: string; hi: string }>;
}

let cached: ClientConfig | null = null;

export function config(): ClientConfig {
  if (cached) return cached;
  try {
    cached = JSON.parse(document.getElementById('pq-config')?.textContent || '') as ClientConfig;
  } catch {
    cached = { base: '', whatsapp: '', tiers: {} as ClientConfig['tiers'], basis: { en: '', hi: '' }, payNote: { once: { en: '', hi: '' }, monthly: { en: '', hi: '' } }, noProbable: [], counts: { mocks: 0, samples: 0 }, countsFor: {}, exams: {} };
  }
  return cached;
}

/** "₹499/month" or "₹999", as the pack is charged. */
export function priceBi(t: { price: number; monthly?: boolean }): Bi {
  const n = `₹${t.price.toLocaleString('en-IN')}`;
  return t.monthly ? { en: `${n}/month`, hi: `${n}/माह` } : { en: n, hi: n };
}
export const payNote = (t: { monthly?: boolean }): Bi => (t.monthly ? config().payNote.monthly : config().payNote.once);

export function whatsappLink(text?: string): string | null {
  const n = config().whatsapp;
  return n ? `https://wa.me/${n}${text ? `?text=${encodeURIComponent(text)}` : ''}` : null;
}
