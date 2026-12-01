import type { Bi } from './exams.ts';

const b = (en: string, hi: string): Bi => ({ en, hi });

/**
 * What the MPPSC packs really hold. Must match content/papers/mppsc when this
 * goes live: output/mppsc-focus/verify.py compares these numbers with the papers.
 */
export const MPPSC = {
  gsMocks: 10,
  gsQuestions: 1000,
  csatMocks: 3,
  csatQuestions: 300,
  revision: 10,
  mainsPapers: 6,
} as const;

/** MPPSC proposed exam programme 2027, notice of 20 November 2026. The commission calls it tentative. */
export const MPPSC_DATES: { name: Bi; date: Bi; iso: string; stage: 'prelims' | 'mains' }[] = [
  { name: b('State Service Prelims', 'राज्य सेवा प्रारंभिक परीक्षा'), date: b('24 January 2027', '24 जनवरी 2027'), iso: '2027-01-24', stage: 'prelims' },
  { name: b('Special Prelims', 'विशेष प्रारंभिक परीक्षा'), date: b('2 May 2027', '2 मई 2027'), iso: '2027-05-02', stage: 'prelims' },
  { name: b('State Service Mains', 'राज्य सेवा मुख्य परीक्षा'), date: b('10–15 May 2027', '10–15 मई 2027'), iso: '2027-05-10', stage: 'mains' },
  { name: b('Special Mains', 'विशेष मुख्य परीक्षा'), date: b('9–14 August 2027', '9–14 अगस्त 2027'), iso: '2027-08-09', stage: 'mains' },
];
export const DATES_NOTE = b(
  'Tentative dates from MPPSC’s proposed 2027 programme. Confirm on mppsc.mp.gov.in.',
  'एमपीपीएससी के प्रस्तावित कार्यक्रम 2027 की संभावित तिथियां। mppsc.mp.gov.in पर पुष्टि करें।',
);
