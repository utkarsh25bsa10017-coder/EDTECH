import counts from '../data/pyq-counts.json';
import type { Bi, Exam } from './exams.ts';
import { MPPSC } from './mppsc.ts';
import { href } from './url.ts';

/**
 * The four packs for one exam, in the order they are shown (highest price first,
 * owner's call 7 Dec 2026), plus two two-exam
 * bundles. Prices and what each pack opens are enforced by
 * server/src/checkout.rs (PACKS, unlocks, plan_weeks): change both together.
 */
export const TIERS = ['complete', 'pass', 'probable', 'fast2'] as const;
export type Tier = (typeof TIERS)[number];
export const BUNDLES = ['tre-ctet', 'tre-stet'] as const;
export type Bundle = (typeof BUNDLES)[number];
export type Pack = Tier | Bundle | MainsPack;
/** Written-paper packs, sold for MPPSC only (server/src/checkout.rs). */
export const MAINS_PACKS = ['mains', 'prelims-mains'] as const;
export type MainsPack = (typeof MAINS_PACKS)[number];

/** Full mocks and sample papers in every exam (pipeline/assemble.py). */
export const MOCKS = 8;
export const SAMPLES = 10;
/** MPPSC has more papers than the other exams. */
export const mocksFor = (exam: Exam) => (exam === 'mppsc' ? MPPSC.gsMocks : MOCKS);
export const samplesFor = (exam: Exam) => (exam === 'mppsc' ? MPPSC.revision : SAMPLES);
/** No most-probable set is sold for these (server/src/checkout.rs refuses it too). */
export const NO_PROBABLE: readonly Exam[] = ['ctet', 'bihar-stet'];
export const tiersFor = (exam: Exam): Tier[] => TIERS.filter((t) => t !== 'probable' || !NO_PROBABLE.includes(exam));
/** What to lead with on an exam's buy buttons. */
export const leadTier = (exam: Exam): Tier => (NO_PROBABLE.includes(exam) ? 'pass' : 'complete');

export interface PackInfo {
  id: Pack;
  price: number;
  name: Bi;
  summary: Bi;
  includes: Bi[];
}
export interface BundleInfo extends PackInfo {
  exams: Exam[];
}

const b = (en: string, hi: string): Bi => ({ en, hi });

/** Must be shown wherever the most-probable set is sold (adscript.md rule 5). */
export const PROBABLE_BASIS = b(
  'Based on analysis of past papers. Actual exam questions may differ.',
  'पिछले वर्षों के प्रश्नपत्रों के विश्लेषण पर आधारित। असली पेपर के सवाल अलग हो सकते हैं।',
);

/** Solved = original paper with the commission's own answer key. */
export const PYQ_COUNTS = counts as Record<Exam, { solved: number; unsolved: number }>;

export const pyqLabel = (exam: Exam): Bi =>
  PYQ_COUNTS[exam].solved ? b('Previous-year solved papers', 'पिछले वर्षों के हल प्रश्नपत्र') : b('Previous-year papers', 'पिछले वर्षों के प्रश्नपत्र');

const PYQ = b('Previous-year papers', 'पिछले वर्षों के प्रश्नपत्र');
const REPORT = b('Section and topic-wise score report', 'खण्ड और विषयवार स्कोर रिपोर्ट');
const PRINT = b('Printable paper and OMR sheet', 'प्रिंट करने योग्य प्रश्नपत्र और ओएमआर शीट');
const PLAN2 = b('2-month study plan', '2 महीने की अध्ययन योजना');
const PLAN3 = b('3-month study plan', '3 महीने की अध्ययन योजना');
/** In the ₹999 and ₹1,499 packs (server/src/checkout.rs unlocks "trend"). */
export const TREND = b('Chapter-wise PYQ trend report (PDF)', 'पिछले वर्षों के प्रश्नों की अध्यायवार ट्रेंड रिपोर्ट (पीडीएफ)');

export const TIER_INFO: Record<Tier, PackInfo> = {
  fast2: {
    id: 'fast2',
    price: 499,
    name: b('2-month fast-track', '2 महीने का फ़ास्ट-ट्रैक'),
    summary: b('A focused plan for the last two months.', 'अंतिम दो महीनों के लिए केंद्रित योजना।'),
    includes: [b(`${MOCKS} full timed mocks in the exam pattern`, `परीक्षा पैटर्न में ${MOCKS} समयबद्ध फ़ुल मॉक`), PYQ, PLAN2, REPORT, PRINT],
  },
  pass: {
    id: 'pass',
    price: 999,
    name: b('3-month fast-track', '3 महीने का फ़ास्ट-ट्रैक'),
    summary: b('Mocks plus topic-by-topic practice.', 'मॉक के साथ विषयवार अभ्यास।'),
    includes: [
      b('Everything in the 2-month fast-track', '2 महीने के फ़ास्ट-ट्रैक की हर चीज़'),
      b(`${SAMPLES} revision papers`, `${SAMPLES} रिवीज़न पेपर`),
      b('All topic-wise practice questions', 'सभी विषयवार अभ्यास प्रश्न'),
      TREND,
      PLAN3,
    ],
  },
  probable: {
    id: 'probable',
    price: 699,
    name: b('Most-probable set', 'संभावित प्रश्न सेट'),
    summary: PROBABLE_BASIS,
    includes: [b('Full-length most-probable paper with solutions', 'पूरा संभावित प्रश्नपत्र, हल के साथ'), PYQ, REPORT, PRINT],
  },
  complete: {
    id: 'complete',
    price: 1499,
    name: b('Complete bundle', 'कम्प्लीट बंडल'),
    summary: b('Everything for this exam, in one payment.', 'इस परीक्षा की हर चीज़, एक ही भुगतान में।'),
    includes: [
      b('Most-probable set with solutions', 'संभावित प्रश्न सेट, हल के साथ'),
      b(`${MOCKS} full mocks and ${SAMPLES} revision papers`, `${MOCKS} फ़ुल मॉक और ${SAMPLES} रिवीज़न पेपर`),
      b('All topic-wise practice questions', 'सभी विषयवार अभ्यास प्रश्न'),
      TREND,
      PYQ,
      PLAN3,
    ],
  },
};

const BOTH = [
  b('Full Pass for both exams', 'दोनों परीक्षाओं का पूरा पास'),
  b(`${MOCKS} mocks and ${SAMPLES} revision papers per exam, all topic practice`, `हर परीक्षा के ${MOCKS} मॉक और ${SAMPLES} रिवीज़न पेपर, सारा विषयवार अभ्यास`),
  b('Most-probable set for BPSC TRE', 'बीपीएससी टीआरई का संभावित प्रश्न सेट'),
  TREND,
  PYQ,
  PLAN3,
];

export const MAINS_INFO: Record<MainsPack, PackInfo> = {
  mains: {
    id: 'mains',
    price: 999,
    name: b('Mains', 'मुख्य परीक्षा'),
    summary: b('Written practice for all six Mains papers.', 'मुख्य परीक्षा के सभी छह प्रश्नपत्रों का लिखित अभ्यास।'),
    includes: [
      b(`${MPPSC.mainsPapers} full papers: GS I–IV, Hindi, essay`, `${MPPSC.mainsPapers} पूरे प्रश्नपत्र: सामान्य अध्ययन I–IV, हिन्दी, निबंध`),
      b('Model answer for every question', 'हर प्रश्न का आदर्श उत्तर'),
      b('Marks and word limit on each question', 'हर प्रश्न पर अंक और शब्द सीमा'),
      b('Checklist to mark your own answers', 'अपने उत्तर खुद जांचने की सूची'),
    ],
  },
  'prelims-mains': {
    id: 'prelims-mains',
    price: 1999,
    name: b('Prelims + Mains', 'प्रारंभिक + मुख्य परीक्षा'),
    summary: b('The Complete bundle and the Mains pack together.', 'कम्प्लीट बंडल और मुख्य परीक्षा पैक, एक साथ।'),
    includes: [b('Everything in the Complete bundle', 'कम्प्लीट बंडल की हर चीज़'), b('Everything in the Mains pack', 'मुख्य परीक्षा पैक की हर चीज़')],
  },
};

export const BUNDLE_INFO: Record<Bundle, BundleInfo> = {
  'tre-ctet': {
    id: 'tre-ctet',
    price: 799,
    exams: ['bpsc-tre', 'ctet'],
    name: b('TRE + CTET bundle', 'टीआरई + सीटीईटी बंडल'),
    summary: b('Full Pass for BPSC TRE 4.0 and CTET. Child development and pedagogy overlap.', 'बीपीएससी टीआरई 4.0 और सीटीईटी का पूरा पास। बाल विकास एवं शिक्षाशास्त्र दोनों में।'),
    includes: BOTH,
  },
  'tre-stet': {
    id: 'tre-stet',
    price: 799,
    exams: ['bpsc-tre', 'bihar-stet'],
    name: b('TRE + STET bundle', 'टीआरई + एसटीईटी बंडल'),
    summary: b('Full Pass for BPSC TRE 4.0 and Bihar STET. Subject paper and pedagogy overlap.', 'बीपीएससी टीआरई 4.0 और बिहार एसटीईटी का पूरा पास। विषय पत्र एवं शिक्षाशास्त्र दोनों में।'),
    includes: BOTH,
  },
};

/** Pack contents as sold for one exam. */
export const includesFor = (exam: Exam, t: Tier): Bi[] => (exam === 'mppsc' ? MPPSC_INCLUDES[t] : TIER_INFO[t].includes).filter((i) => !(t === 'complete' && NO_PROBABLE.includes(exam) && i.en.startsWith('Most-probable')));

const GS = b(`${MPPSC.gsMocks} GS mocks (Paper I), no repeated questions`, `${MPPSC.gsMocks} सामान्य अध्ययन मॉक (प्रश्नपत्र I), कोई प्रश्न दोहराया नहीं`);
const CSAT = b(`${MPPSC.csatMocks} CSAT mocks (Paper II)`, `${MPPSC.csatMocks} सीसैट मॉक (प्रश्नपत्र II)`);
const REV = b(`${MPPSC.revision} revision papers, made from the mock questions`, `${MPPSC.revision} रिवीज़न पेपर, मॉक के प्रश्नों से बने`);
/** MPPSC has its own counts, and a CSAT paper the other exams don't have. */
const MPPSC_INCLUDES: Record<Tier, Bi[]> = {
  fast2: [GS, CSAT, PYQ, PLAN2, REPORT, PRINT],
  pass: [b('Everything in the 2-month fast-track', '2 महीने के फ़ास्ट-ट्रैक की हर चीज़'), b('All topic-wise practice questions', 'सभी विषयवार अभ्यास प्रश्न'), REV, TREND, PLAN3],
  probable: TIER_INFO.probable.includes,
  complete: [GS, CSAT, b('All topic-wise practice questions', 'सभी विषयवार अभ्यास प्रश्न'), b('Most-probable set with solutions', 'संभावित प्रश्न सेट, हल के साथ'), REV, TREND, PYQ, PLAN3],
};

export const packInfo = (p: Pack): PackInfo => (p in TIER_INFO ? TIER_INFO[p as Tier] : p in MAINS_INFO ? MAINS_INFO[p as MainsPack] : BUNDLE_INFO[p as Bundle]);

/** Checklist under the packs: true = included, false = not, text = included with a limit. */
export interface Feature {
  name: Bi;
  has: Record<Tier | 'bundle', boolean | Bi>;
}
const all = { fast2: true, pass: true, probable: true, complete: true, bundle: true } as const;
const M2 = b('2 months', '2 महीने');
const M3 = b('3 months', '3 महीने');
export const features = (exam: Exam): Feature[] => [
  { name: pyqLabel(exam), has: all },
  { name: b(`${mocksFor(exam)} full timed mock tests`, `${mocksFor(exam)} समयबद्ध फ़ुल मॉक टेस्ट`), has: { ...all, probable: false } },
  ...(exam === 'mppsc' ? [{ name: CSAT, has: { ...all, probable: false } as const }] : []),
  { name: b('Study plan', 'अध्ययन योजना'), has: { fast2: M2, pass: M3, probable: false, complete: M3, bundle: M3 } },
  { name: b(`${SAMPLES} revision papers`, `${SAMPLES} रिवीज़न पेपर`), has: { ...all, fast2: false, probable: false } },
  { name: b('All topic-wise practice questions', 'सभी विषयवार अभ्यास प्रश्न'), has: { ...all, fast2: false, probable: false } },
  { name: TREND, has: { ...all, fast2: false, probable: false } },
  ...(NO_PROBABLE.includes(exam) ? [] : [{ name: b('Most-probable set with solutions', 'संभावित प्रश्न सेट, हल के साथ'), has: { fast2: false, pass: false, probable: true, complete: true, bundle: true } as const }]),
  { name: b('Score report and time per question', 'स्कोर रिपोर्ट और प्रति प्रश्न समय'), has: all },
  { name: b('Printable papers and OMR sheet', 'प्रिंट योग्य प्रश्नपत्र और ओएमआर शीट'), has: all },
  { name: b('Second exam included', 'दूसरी परीक्षा भी शामिल'), has: { fast2: false, pass: false, probable: false, complete: false, bundle: true } },
];

/** Real saving against buying the two packs inside the bundle separately. */
export const BUNDLE_SAVING = TIER_INFO.pass.price + TIER_INFO.probable.price - TIER_INFO.complete.price;

/** Bundles shown with an exam's packs. Owner, 29 Nov 2026: none under BPSC TRE; they stay on the CTET and STET sides. */
export const bundlesFor = (exam: Exam): Bundle[] => (exam === 'bpsc-tre' ? [] : BUNDLES.filter((x) => BUNDLE_INFO[x].exams.includes(exam)));

/**
 * Every pack sold for an exam, highest price first (owner, 8 Dec 2026: ₹1,999, then ₹1,499, then the rest).
 * MPPSC `stage`: 'prelims' = Prelims packs + Prelims + Mains; 'mains' = Mains packs; none = all of them.
 * At equal prices a Prelims pack comes before a Mains pack and a bundle.
 */
export function packsFor(exam: Exam, stage?: 'prelims' | 'mains'): Pack[] {
  const mains: Pack[] = exam !== 'mppsc' ? [] : stage === 'prelims' ? ['prelims-mains'] : [...MAINS_PACKS];
  const list: Pack[] = stage === 'mains' ? mains : [...tiersFor(exam), ...mains, ...bundlesFor(exam)];
  return list.map((p, i) => ({ p, i })).sort((a, b) => packInfo(b.p).price - packInfo(a.p).price || a.i - b.i).map((x) => x.p);
}

export const buyUrl = (exam: Exam, tier: Pack) => href(`/buy/?exam=${exam}&tier=${tier}`);

export const rupees = (n: number) => `₹${n.toLocaleString('en-IN')}`;
