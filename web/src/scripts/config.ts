// Build-time settings handed to client scripts by Base.astro (#pq-config).
interface Bi {
  en: string;
  hi: string;
}
export type TierId = 'fast2' | 'pass' | 'probable' | 'complete' | 'tre-ctet' | 'tre-stet' | 'mains' | 'prelims-mains';

export interface ClientConfig {
  base: string;
  whatsapp: string;
  tiers: Record<TierId, { price: number; name: Bi; includes: Bi[]; exams?: string[] }>;
  /** Basis line shown wherever the most-probable set is sold. */
  basis: Bi;
  noProbable: string[];
  counts: { mocks: number; samples: number };
  /** Pack contents where an exam has its own. */
  includes: Record<string, Record<string, Bi[]>>;
  countsFor: Record<string, { mocks: number; samples: number }>;
  exams: Record<string, { en: string; hi: string }>;
}

let cached: ClientConfig | null = null;

export function config(): ClientConfig {
  if (cached) return cached;
  try {
    cached = JSON.parse(document.getElementById('pq-config')?.textContent || '') as ClientConfig;
  } catch {
    cached = { base: '', whatsapp: '', tiers: {} as ClientConfig['tiers'], basis: { en: '', hi: '' }, noProbable: [], counts: { mocks: 0, samples: 0 }, countsFor: {}, includes: {}, exams: {} };
  }
  return cached;
}

export function whatsappLink(text?: string): string | null {
  const n = config().whatsapp;
  return n ? `https://wa.me/${n}${text ? `?text=${encodeURIComponent(text)}` : ''}` : null;
}
