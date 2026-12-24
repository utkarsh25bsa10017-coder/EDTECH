import type { Bi } from './exams.ts';

const b = (en: string, hi: string): Bi => ({ en, hi });

/**
 * What the MPPSC packs really hold. Must match content/papers/mppsc when this
 * goes live: `python3 pipeline/mppsc_crash.py --check` compares these numbers with the papers.
 */
export const MPPSC = {
  gsMocks: 10,
  csatMocks: 10,
  unitTests: 10,
  special: 2,
  /** Questions in the October to December 2026 current affairs update. */
  caUpdate: 37,
  extra: 13,
  revision: 10,
  mainsPapers: 6,
} as const;

/** Prelims: advertisement 15/2026 of 24 December 2026. The rest: proposed programme 2027, which the commission calls tentative. */
export const MPPSC_DATES: { name: Bi; date: Bi; iso: string; stage: 'prelims' | 'mains' }[] = [
  { name: b('State Service Prelims', 'राज्य सेवा प्रारंभिक परीक्षा'), date: b('7 February 2027', '7 फ़रवरी 2027'), iso: '2027-02-07', stage: 'prelims' },
  { name: b('Special Prelims', 'विशेष प्रारंभिक परीक्षा'), date: b('2 May 2027', '2 मई 2027'), iso: '2027-05-02', stage: 'prelims' },
  { name: b('State Service Mains', 'राज्य सेवा मुख्य परीक्षा'), date: b('10–15 May 2027', '10–15 मई 2027'), iso: '2027-05-10', stage: 'mains' },
  { name: b('Special Mains', 'विशेष मुख्य परीक्षा'), date: b('9–14 August 2027', '9–14 अगस्त 2027'), iso: '2027-08-09', stage: 'mains' },
];
export const DATES_NOTE = b(
  'Prelims date from MPPSC advertisement 15/2026. Later dates are tentative. Confirm on mppsc.mp.gov.in.',
  'प्रारंभिक परीक्षा की तिथि एमपीपीएससी विज्ञापन 15/2026 से। आगे की तिथियां संभावित। mppsc.mp.gov.in पर पुष्टि करें।',
);
