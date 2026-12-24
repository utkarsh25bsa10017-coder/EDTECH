import counts from '../data/pyq-counts.json';
import type { Bi, Exam } from './exams.ts';
import { MPPSC } from './mppsc.ts';
import { href } from './url.ts';

/**
 * The four packs for one exam (not MPPSC, which has its own below), highest price first
 * (owner's call 7 Dec 2026), plus two two-exam
 * bundles. Prices and what each pack opens are enforced by
 * server/src/checkout.rs (PACKS, unlocks, plan_weeks): change both together.
 */
export const TIERS = ['complete', 'pass', 'probable', 'fast2'] as const;
export type Tier = (typeof TIERS)[number];
export const BUNDLES = ['tre-ctet', 'tre-stet'] as const;
export type Bundle = (typeof BUNDLES)[number];
export type Pack = Tier | Bundle | MppscPack;
/** The packs sold for MPPSC, and only for MPPSC (server/src/checkout.rs). The four packs above are for the other exams. */
export const MPPSC_PACKS = ['crash', 'mains', 'prelims-mains'] as const;
export type MppscPack = (typeof MPPSC_PACKS)[number];

/** Full mocks and sample papers in every exam (pipeline/assemble.py). */
export const MOCKS = 8;
export const SAMPLES = 10;
/** MPPSC has more papers than the other exams. */
export const mocksFor = (exam: Exam) => (exam === 'mppsc' ? MPPSC.gsMocks : MOCKS);
export const samplesFor = (exam: Exam) => (exam === 'mppsc' ? MPPSC.revision : SAMPLES);
/** No most-probable set is sold for these (server/src/checkout.rs refuses it too). */
export const NO_PROBABLE: readonly Exam[] = ['ctet', 'bihar-stet'];
export const tiersFor = (exam: Exam): Tier[] => (exam === 'mppsc' ? [] : TIERS).filter((t) => t !== 'probable' || !NO_PROBABLE.includes(exam));
/** What to lead with on an exam's buy buttons. */
export const leadTier = (exam: Exam): Pack => (exam === 'mppsc' ? 'crash' : NO_PROBABLE.includes(exam) ? 'pass' : 'complete');

export interface PackInfo {
  id: Pack;
  price: number;
  name: Bi;
  summary: Bi;
  includes: Bi[];
  /** Charged every month through a mandate (server/src/checkout.rs `monthly`). */
  monthly?: boolean;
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

export const MPPSC_INFO: Record<MppscPack, PackInfo> = {
  crash: {
    id: 'crash',
    price: 499,
    monthly: true,
    name: b('7 February Crash Pack', '7 फ़रवरी क्रैश पैक'),
    summary: b('Everything for MPPSC Prelims, with a daily plan up to the exam.', 'एमपीपीएससी प्रारंभिक की हर चीज़, परीक्षा तक की रोज़ की योजना के साथ।'),
    includes: [
      b(`${MPPSC.gsMocks} GS full tests in the current exam pattern`, `मौजूदा परीक्षा पैटर्न पर ${MPPSC.gsMocks} सामान्य अध्ययन फ़ुल टेस्ट`),
      b(`${MPPSC.csatMocks} CSAT full tests, with Hindi grammar`, `${MPPSC.csatMocks} सीसैट फ़ुल टेस्ट, हिन्दी व्याकरण सहित`),
      b(`${MPPSC.unitTests} unit tests of 25 questions, 30 minutes each`, `${MPPSC.unitTests} इकाई टेस्ट: 25 प्रश्न, 30 मिनट`),
      b(`${MPPSC.special} MP Special sets: history, geography and tribes of MP`, `${MPPSC.special} म.प्र. विशेष सेट: म.प्र. का इतिहास, भूगोल और जनजातियां`),
      b(`Current affairs update, October to December 2026: ${MPPSC.caUpdate} questions`, `समसामयिकी अपडेट, अक्टूबर से दिसंबर 2026: ${MPPSC.caUpdate} प्रश्न`),
      b('Day-by-day plan that ends the day before the exam', 'परीक्षा से एक दिन पहले तक की रोज़ की योजना'),
      b('All topic-wise practice questions', 'सभी विषयवार अभ्यास प्रश्न'),
      b('Most-probable set with solutions', 'संभावित प्रश्न सेट, हल के साथ'),
      b(`${MPPSC.extra} harder practice tests and ${MPPSC.revision} revision papers`, `${MPPSC.extra} कठिन अभ्यास टेस्ट और ${MPPSC.revision} रिवीज़न पेपर`),
      PYQ,
      TREND,
    ],
  },
  mains: {
    id: 'mains',
    price: 999,
    monthly: true,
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
    price: 1299,
    monthly: true,
    name: b('Prelims + Mains', 'प्रारंभिक + मुख्य परीक्षा'),
    summary: b('The Crash Pack and the Mains pack together.', 'क्रैश पैक और मुख्य परीक्षा पैक, एक साथ।'),
    includes: [b('Everything in the 7 February Crash Pack', '7 फ़रवरी क्रैश पैक की हर चीज़'), b('Everything in the Mains pack', 'मुख्य परीक्षा पैक की हर चीज़')],
  },
};

export const BUNDLE_INFO: Record<Bundle, BundleInfo> = {
  'tre-ctet': {
    id: 'tre-ctet',
    price: 799,
    exams: ['bpsc-tre', 'ctet'],
    name: b('TRE + CTET bundle', 'टीआरई + सीटीईटी बंडल'),
    summary: b('Full Pass for BPSC TRE 4.0 and CTET. The class 6–8 subjects are in both.', 'बीपीएससी टीआरई 4.0 और सीटीईटी का पूरा पास। कक्षा 6–8 के विषय दोनों में।'),
    includes: BOTH,
  },
  'tre-stet': {
    id: 'tre-stet',
    price: 799,
    exams: ['bpsc-tre', 'bihar-stet'],
    name: b('TRE + STET bundle', 'टीआरई + एसटीईटी बंडल'),
    summary: b('Full Pass for BPSC TRE 4.0 and Bihar STET. The class 9–12 subject papers are in both.', 'बीपीएससी टीआरई 4.0 और बिहार एसटीईटी का पूरा पास। कक्षा 9–12 के विषय पत्र दोनों में।'),
    includes: BOTH,
  },
};

/** Pack contents as sold for one exam. */
export const includesFor = (exam: Exam, t: Tier): Bi[] => TIER_INFO[t].includes.filter((i) => !(t === 'complete' && NO_PROBABLE.includes(exam) && i.en.startsWith('Most-probable')));

export const packInfo = (p: Pack): PackInfo => (p in TIER_INFO ? TIER_INFO[p as Tier] : p in MPPSC_INFO ? MPPSC_INFO[p as MppscPack] : BUNDLE_INFO[p as Bundle]);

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
 * Every pack sold for an exam, highest price first (owner, 8 Dec 2026).
 * MPPSC `stage`: 'prelims' or 'mains' leaves out the other stage's single pack.
 */
export function packsFor(exam: Exam, stage?: 'prelims' | 'mains'): Pack[] {
  const list: Pack[] = exam === 'mppsc' ? MPPSC_PACKS.filter((p) => (stage === 'prelims' ? p !== 'mains' : stage === 'mains' ? p !== 'crash' : true)) : [...tiersFor(exam), ...bundlesFor(exam)];
  return list.map((p, i) => ({ p, i })).sort((a, b) => packInfo(b.p).price - packInfo(a.p).price || a.i - b.i).map((x) => x.p);
}

/** go=1 opens the payment window straight away (after sign-in, if needed): scripts/checkout.ts. */
export const buyUrl = (exam: Exam, tier: Pack) => href(`/buy/?exam=${exam}&tier=${tier}&go=1`);

export const rupees = (n: number) => `₹${n.toLocaleString('en-IN')}`;

/** "₹499/month" for a monthly pack, "₹999" for the rest. */
export const priceLabel = (p: PackInfo): Bi => (p.monthly ? b(`${rupees(p.price)}/month`, `${rupees(p.price)}/माह`) : b(rupees(p.price), rupees(p.price)));
/** Shown next to every buy button. Autopay must never be a surprise. */
export const PAY_NOTE = {
  once: b('One payment, no subscription. 7-day refund policy.', 'एक बार भुगतान, कोई सब्सक्रिप्शन नहीं। 7 दिन की रिफ़ंड नीति।'),
  monthly: b('Charged every month by UPI Autopay until you stop it. Stop any time in your account. 7-day refund policy.', 'जब तक आप बंद न करें, हर महीने यूपीआई ऑटोपे से भुगतान। खाते से कभी भी बंद करें। 7 दिन की रिफ़ंड नीति।'),
};
