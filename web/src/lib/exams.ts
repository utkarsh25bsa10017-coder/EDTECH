import { z } from 'zod';

export interface Bi {
  en: string;
  hi: string;
}

/** Slugs from docs/ARCHITECTURE.md. Order = order on the site. */
export const EXAMS = ['bpsc-tre', 'bpsc-cce', 'mppsc', 'uptet', 'ras', 'bihar-stet', 'ctet', 'cg-tet'] as const;
export type Exam = (typeof EXAMS)[number];

export function isExam(s: string | null | undefined): s is Exam {
  return !!s && (EXAMS as readonly string[]).includes(s);
}

export interface ExamInfo {
  slug: Exam;
  short: Bi;
  name: Bi;
  /** Conducting body, shown under the name. */
  body: Bi;
  /** Official website; only listed where we are sure of the address. */
  website?: string;
  state: Bi;
  blurb: Bi;
  /** Subject areas the exam tests, in the order the paper usually runs. */
  subjects: Bi[];
  /** Expected exam window. Always tentative: confirm with the official notice. */
  timing: Bi;
  track: 'core' | 'filler';
}

const b = (en: string, hi: string): Bi => ({ en, hi });

export const TENTATIVE = b('Tentative: confirm with the official notice.', 'संभावित: आधिकारिक सूचना से पुष्टि करें।');

export const EXAM_INFO: Record<Exam, ExamInfo> = {
  'bpsc-tre': {
    slug: 'bpsc-tre',
    short: b('BPSC TRE 4.0', 'बीपीएससी टीआरई 4.0'),
    name: b('BPSC Teacher Recruitment Exam (TRE 4.0)', 'बीपीएससी शिक्षक भर्ती परीक्षा (टीआरई 4.0)'),
    body: b('Bihar Public Service Commission (BPSC)', 'बिहार लोक सेवा आयोग (बीपीएससी)'),
    website: 'https://bpsc.bihar.gov.in',
    state: b('Bihar', 'बिहार'),
    blurb: b(
      'Government school teacher recruitment in Bihar, classes 1–12: a qualifying language part, general studies and, for classes 6–12, a subject paper. Announced as two phases, PT and Mains.',
      'बिहार के सरकारी विद्यालयों में कक्षा 1–12 के शिक्षकों की भर्ती: क्वालिफ़ाइंग भाषा भाग, सामान्य अध्ययन और कक्षा 6–12 के लिए विषय पत्र। दो चरणों (पीटी और मुख्य) में घोषित।',
    ),
    subjects: [
      b('Language: English + Hindi, Urdu or Bangla', 'भाषा: अंग्रेज़ी + हिन्दी, उर्दू या बांग्ला'),
      b('General Studies', 'सामान्य अध्ययन'),
      b('Bihar & Current Affairs', 'बिहार एवं समसामयिकी'),
      b('Elementary Maths', 'प्रारंभिक गणित'),
      b('Subject paper (classes 6–12)', 'विषय पत्र (कक्षा 6–12)'),
    ],
    timing: b('Date not announced yet', 'तारीख़ अभी घोषित नहीं'),
    track: 'core',
  },
  'bpsc-cce': {
    slug: 'bpsc-cce',
    short: b('BPSC CCE', 'बीपीएससी सीसीई'),
    name: b('BPSC 72nd Combined Competitive Exam (Prelims)', 'बीपीएससी 72वीं संयुक्त प्रतियोगी परीक्षा (प्रारंभिक)'),
    body: b('Bihar Public Service Commission (BPSC)', 'बिहार लोक सेवा आयोग (बीपीएससी)'),
    website: 'https://bpsc.bihar.gov.in',
    state: b('Bihar', 'बिहार'),
    blurb: b(
      'Bihar’s civil services exam. The prelims paper covers history, geography, polity, economy, science, current events, Bihar and mental ability.',
      'बिहार की सिविल सेवा परीक्षा। प्रारंभिक पत्र में इतिहास, भूगोल, राजव्यवस्था, अर्थव्यवस्था, विज्ञान, समसामयिकी, बिहार और मानसिक योग्यता।',
    ),
    subjects: [
      b('History & National Movement, incl. Bihar', 'इतिहास एवं राष्ट्रीय आंदोलन, बिहार सहित'),
      b('General & Bihar Geography', 'सामान्य एवं बिहार का भूगोल'),
      b('Polity & Economy, incl. Bihar', 'राजव्यवस्था एवं अर्थव्यवस्था, बिहार सहित'),
      b('General Science', 'सामान्य विज्ञान'),
      b('Current Events', 'समसामयिक घटनाएं'),
      b('Mental Ability', 'मानसिक योग्यता'),
    ],
    timing: b('72nd CCE prelims: 17 January 2027', '72वीं सीसीई प्रारंभिक: 17 जनवरी 2027'),
    track: 'core',
  },
  mppsc: {
    slug: 'mppsc',
    short: b('MPPSC', 'एमपीपीएससी'),
    name: b('MPPSC State Service Exam', 'एमपीपीएससी राज्य सेवा परीक्षा'),
    body: b('Madhya Pradesh Public Service Commission (MPPSC)', 'मध्यप्रदेश लोक सेवा आयोग (एमपीपीएससी)'),
    website: 'https://mppsc.mp.gov.in',
    state: b('Madhya Pradesh', 'मध्यप्रदेश'),
    blurb: b(
      'Madhya Pradesh’s state services exam. Prelims: a general studies paper and a qualifying aptitude paper, with a strong MP focus.',
      'मध्यप्रदेश की राज्य सेवा परीक्षा। प्रारंभिक: सामान्य अध्ययन का पत्र और क्वालिफ़ाइंग अभिरुचि पत्र, मध्यप्रदेश पर विशेष ज़ोर।',
    ),
    subjects: [
      b('History & Culture of India and MP', 'भारत एवं मध्यप्रदेश का इतिहास एवं संस्कृति'),
      b('Geography of India and MP', 'भारत एवं मध्यप्रदेश का भूगोल'),
      b('Constitution & Economy', 'संविधान एवं अर्थव्यवस्था'),
      b('Science, Environment & Health', 'विज्ञान, पर्यावरण एवं स्वास्थ्य'),
      b('ICT', 'सूचना एवं संचार प्रौद्योगिकी'),
      b('Tribes of MP', 'मध्यप्रदेश की जनजातियां'),
      b('Current Affairs', 'समसामयिकी'),
      b('General Aptitude (CSAT)', 'सामान्य अभिरुचि (सीसैट)'),
    ],
    timing: b('Prelims 7 February 2027', 'प्रारंभिक 7 फ़रवरी 2027'),
    track: 'core',
  },
  ras: {
    slug: 'ras',
    short: b('RAS', 'आरएएस'),
    name: b('RPSC RAS/RTS Combined Competitive Exam (Prelims)', 'आरपीएससी आरएएस/आरटीएस संयुक्त प्रतियोगी परीक्षा (प्रारंभिक)'),
    body: b('Rajasthan Public Service Commission (RPSC)', 'राजस्थान लोक सेवा आयोग (आरपीएससी)'),
    website: 'https://rpsc.rajasthan.gov.in',
    state: b('Rajasthan', 'राजस्थान'),
    blurb: b(
      'Rajasthan’s administrative services exam. One prelims paper on general knowledge and general science, heavy on Rajasthan.',
      'राजस्थान की प्रशासनिक सेवा परीक्षा। प्रारंभिक में सामान्य ज्ञान एवं सामान्य विज्ञान का एक पत्र, राजस्थान पर विशेष ज़ोर।',
    ),
    subjects: [
      b('Rajasthan: history, art & culture', 'राजस्थान: इतिहास, कला एवं संस्कृति'),
      b('Indian History', 'भारत का इतिहास'),
      b('Geography', 'भूगोल'),
      b('Polity & Administration', 'राजव्यवस्था एवं प्रशासन'),
      b('Economy', 'अर्थव्यवस्था'),
      b('Science & Technology', 'विज्ञान एवं प्रौद्योगिकी'),
      b('Reasoning & Basic Numeracy', 'तर्कशक्ति एवं आधारभूत संख्यात्मकता'),
      b('Current Affairs, with Rajasthan', 'समसामयिकी, राजस्थान सहित'),
    ],
    timing: b('Prelims: 6 December 2026', 'प्रारंभिक: 6 दिसंबर 2026'),
    track: 'core',
  },
  'bihar-stet': {
    slug: 'bihar-stet',
    short: b('Bihar STET', 'बिहार एसटीईटी'),
    name: b('Bihar Secondary Teacher Eligibility Test (STET)', 'बिहार माध्यमिक शिक्षक पात्रता परीक्षा (एसटीईटी)'),
    body: b('Bihar School Examination Board (BSEB)', 'बिहार विद्यालय परीक्षा समिति (बीएसईबी)'),
    state: b('Bihar', 'बिहार'),
    blurb: b(
      'Eligibility test for secondary and senior secondary teachers in Bihar: 100 questions on your subject and 50 on the art of teaching and other skills. Posts are then filled through BPSC TRE.',
      'बिहार में माध्यमिक और उच्च माध्यमिक शिक्षकों की पात्रता परीक्षा: आपके विषय के 100 प्रश्न और शिक्षण कला एवं अन्य दक्षता के 50 प्रश्न। पद बाद में बीपीएससी टीआरई से भरे जाते हैं।',
    ),
    subjects: [
      b('Chosen subject', 'चुना गया विषय'),
      b('Art of Teaching', 'शिक्षण कला'),
      b('Other Skills: reasoning, numeracy, GK', 'अन्य दक्षता: तर्कशक्ति, संख्यात्मक योग्यता, सामान्य ज्ञान'),
    ],
    timing: b('Next date not announced', 'अगली तारीख़ घोषित नहीं'),
    track: 'filler',
  },
  uptet: {
    slug: 'uptet',
    short: b('UPTET', 'यूपीटीईटी'),
    name: b('Uttar Pradesh Teacher Eligibility Test (UPTET)', 'उत्तर प्रदेश शिक्षक पात्रता परीक्षा (यूपीटीईटी)'),
    body: b('UP Education Service Selection Commission (UPESSC)', 'उत्तर प्रदेश शिक्षा सेवा चयन आयोग (यूपीईएसएससी)'),
    website: 'https://www.upessc.up.gov.in',
    state: b('Uttar Pradesh', 'उत्तर प्रदेश'),
    blurb: b(
      'Paper I for classes 1–5, Paper II for classes 6–8. 150 questions, 150 marks, 2 hours 30 minutes, no negative marking.',
      'कक्षा 1–5 के लिए प्रश्नपत्र I, कक्षा 6–8 के लिए प्रश्नपत्र II। 150 प्रश्न, 150 अंक, 2 घंटे 30 मिनट, ऋणात्मक अंकन नहीं।',
    ),
    subjects: [
      b('Child Development & Teaching Methods', 'बाल विकास एवं शिक्षण विधि'),
      b('Hindi', 'हिन्दी'),
      b('English, Sanskrit or Urdu', 'अंग्रेज़ी, संस्कृत या उर्दू'),
      b('Maths', 'गणित'),
      b('EVS / Science / Social Studies', 'पर्यावरण / विज्ञान / सामाजिक अध्ययन'),
    ],
    timing: b('26 and 27 February 2027', '26 और 27 फ़रवरी 2027'),
    track: 'core',
  },
  ctet: {
    slug: 'ctet',
    short: b('CTET', 'सीटीईटी'),
    name: b('Central Teacher Eligibility Test (CTET)', 'केंद्रीय शिक्षक पात्रता परीक्षा (सीटीईटी)'),
    body: b('Central Board of Secondary Education (CBSE)', 'केंद्रीय माध्यमिक शिक्षा बोर्ड (सीबीएसई)'),
    website: 'https://ctet.nic.in',
    state: b('All India', 'अखिल भारतीय'),
    blurb: b(
      'National teacher eligibility test. Paper 1 for classes 1–5, Paper 2 for classes 6–8. Child development and pedagogy is part of both papers.',
      'राष्ट्रीय शिक्षक पात्रता परीक्षा। कक्षा 1–5 के लिए प्रश्नपत्र 1, कक्षा 6–8 के लिए प्रश्नपत्र 2। बाल विकास एवं शिक्षाशास्त्र दोनों प्रश्नपत्रों में।',
    ),
    subjects: [
      b('Child Development & Pedagogy', 'बाल विकास एवं शिक्षाशास्त्र'),
      b('Mathematics', 'गणित'),
      b('Environmental Studies', 'पर्यावरण अध्ययन'),
      b('Science / Social Studies', 'विज्ञान / सामाजिक अध्ययन'),
      b('Language I & II', 'भाषा I एवं II'),
    ],
    timing: b('12 and 13 December 2026', '12 और 13 दिसंबर 2026'),
    track: 'filler',
  },
  'cg-tet': {
    slug: 'cg-tet',
    short: b('CG TET', 'सीजी टीईटी'),
    name: b('Chhattisgarh Teacher Eligibility Test (CG TET)', 'छत्तीसगढ़ शिक्षक पात्रता परीक्षा (सीजी टीईटी)'),
    body: b('CG Vyapam / Chhattisgarh Staff Selection Board', 'छत्तीसगढ़ व्यापम / छत्तीसगढ़ कर्मचारी चयन मंडल'),
    state: b('Chhattisgarh', 'छत्तीसगढ़'),
    blurb: b(
      'Chhattisgarh’s teacher eligibility test, on the CTET model: Paper 1 for classes 1–5, Paper 2 for classes 6–8. Chhattisgarh questions come in the Paper 2 social studies part.',
      'छत्तीसगढ़ की शिक्षक पात्रता परीक्षा, सीटीईटी की तरह: कक्षा 1–5 के लिए प्रश्नपत्र 1, कक्षा 6–8 के लिए प्रश्नपत्र 2। छत्तीसगढ़ के प्रश्न प्रश्नपत्र 2 के सामाजिक अध्ययन में आते हैं।',
    ),
    subjects: [
      b('Child Development & Pedagogy', 'बाल विकास एवं शिक्षाशास्त्र'),
      b('Hindi', 'हिन्दी'),
      b('English', 'अंग्रेज़ी'),
      b('Mathematics', 'गणित'),
      b('EVS / Science / Social Studies', 'पर्यावरण / विज्ञान / सामाजिक अध्ययन'),
    ],
    timing: b('About 26 September 2027', 'लगभग 26 सितंबर 2027'),
    track: 'filler',
  },
};

/* ------------------------------------------------------------------ papers */

export const PAPER_KINDS = ['free', 'mock', 'sample', 'probable', 'pyq', 'mains'] as const;
export type PaperKind = (typeof PAPER_KINDS)[number];

export const KIND_LABEL: Record<PaperKind, Bi> = {
  free: b('Free set', 'मुफ़्त सेट'),
  mock: b('Full mock', 'फ़ुल मॉक'),
  sample: b('Revision paper', 'रिवीज़न पेपर'),
  probable: b('Most-probable set', 'संभावित प्रश्न सेट'),
  pyq: b('Past paper', 'पिछला प्रश्नपत्र'),
  mains: b('Mains paper', 'मुख्य परीक्षा प्रश्नपत्र'),
};

const bi = z.object({ en: z.string().min(1), hi: z.string().min(1) });

const questionSchema = z
  .object({
    id: z.string().min(1),
    qid: z.string().optional(),
    topic: bi,
    difficulty: z.enum(['easy', 'medium', 'hard']).optional(),
    type: z.string().optional(),
    text: bi,
    options: z.array(bi).min(4).max(5),
    answer: z.number().int().min(0),
    explanation: bi,
  })
  .refine((q) => q.answer < q.options.length, { message: 'answer must index an option' });

/**
 * Optional blocks: the candidate answers `choose` of these sections (BPSC TRE Social Science: 2 of History,
 * Geography, Economics, Political Science, at least one of History or Geography). Scoring: web/src/scripts/choice.ts.
 */
const choiceSchema = z.object({
  sections: z.array(z.string().min(1)).min(2),
  choose: z.number().int().min(1),
  require_one_of: z.array(z.string().min(1)).min(1).optional(),
});

const paperSchema = z.object({
  id: z.string().regex(/^[a-z0-9-]+$/),
  exam: z.enum(EXAMS),
  title: bi,
  kind: z.enum(PAPER_KINDS),
  free: z.boolean(),
  status: z.enum(['draft', 'reviewed']).default('draft'),
  duration_minutes: z.number().positive(),
  marks_per_question: z.number().positive(),
  negative_marking: z.number().min(0),
  /** RPSC: a question with no bubble costs this much in a timed test; over the limit disqualifies. */
  unmarked_penalty: z.number().min(0).optional(),
  unmarked_limit: z.number().int().min(0).optional(),
  choices: z.array(choiceSchema).min(1).optional(),
  sections: z
    .array(
      z.object({
        id: z.string().min(1),
        name: bi,
        questions: z.array(questionSchema).min(1),
      }),
    )
    .min(1),
});

/** Problems with a paper's `choices` (empty = fine). Also checked by pipeline/validate.py. */
export function choiceProblems(p: Pick<Paper, 'sections' | 'choices'>): string[] {
  const out: string[] = [];
  const order = p.sections.map((s) => s.id);
  const seen = new Set<string>();
  for (const [k, g] of (p.choices ?? []).entries()) {
    const at = `choices[${k}]`;
    if (g.sections.some((id) => !order.includes(id))) out.push(`${at}: unknown section id`);
    const idx = g.sections.map((id) => order.indexOf(id));
    if (idx.some((v, i) => i > 0 && v <= idx[i - 1])) out.push(`${at}: sections must be listed once each, in booklet order`);
    if (g.sections.some((id) => seen.has(id))) out.push(`${at}: a section is in two groups`);
    g.sections.forEach((id) => seen.add(id));
    if (g.choose >= g.sections.length) out.push(`${at}: choose must be less than the number of sections`);
    if (g.require_one_of?.some((id) => !g.sections.includes(id))) out.push(`${at}: require_one_of must name sections of the group`);
    const sizes = new Set(p.sections.filter((s) => g.sections.includes(s.id)).map((s) => s.questions.length));
    if (sizes.size > 1) out.push(`${at}: the optional sections must hold the same number of questions`);
  }
  return out;
}

export type Question = z.infer<typeof questionSchema>;
export type Paper = z.infer<typeof paperSchema>;

const files = import.meta.glob<{ default: unknown }>('../data/papers/*/*.json', { eager: true });

function loadPapers(): Paper[] {
  const out: Paper[] = [];
  for (const [path, mod] of Object.entries(files)) {
    const parsed = paperSchema.safeParse(mod.default);
    if (!parsed.success) {
      throw new Error(`Invalid paper ${path}:\n${z.prettifyError(parsed.error)}`);
    }
    const p = parsed.data;
    const [, folder, file] = /papers\/([^/]+)\/([^/]+)\.json$/.exec(path) ?? [];
    if (folder !== p.exam || file !== p.id) {
      throw new Error(`Paper ${path} must live at papers/${p.exam}/${p.id}.json`);
    }
    // The static build is public. A paid paper here would leak the paid asset.
    if (!p.free) {
      throw new Error(`Paper ${path} has free: false. Paid papers belong in content/papers/ and are served by the API only.`);
    }
    const cp = choiceProblems(p);
    if (cp.length) throw new Error(`Invalid paper ${path}: ${cp.join('; ')}`);
    const ids = new Set<string>();
    for (const q of p.sections.flatMap((s) => s.questions)) {
      if (ids.has(q.id)) throw new Error(`Duplicate question id ${q.id} in ${path}`);
      ids.add(q.id);
    }
    out.push(p);
  }
  return out.sort((a, b) => a.exam.localeCompare(b.exam) || a.id.localeCompare(b.id));
}

const ALL = loadPapers();

export function papersFor(exam: Exam): Paper[] {
  return ALL.filter((p) => p.exam === exam);
}

export function allPapers(): Paper[] {
  return ALL;
}

export function questionCount(p: Paper): number {
  return p.sections.reduce((n, s) => n + s.questions.length, 0);
}

/** Questions a candidate answers: all of them, less the optional blocks left out (`choices`). */
export function answeredCount(p: Paper): number {
  let n = questionCount(p);
  for (const g of p.choices ?? []) n -= p.sections.filter((s) => g.sections.includes(s.id)).slice(g.choose).reduce((k, s) => k + s.questions.length, 0);
  return n;
}

export function maxMarks(p: Paper): number {
  return Math.round(answeredCount(p) * p.marks_per_question * 100) / 100;
}

export function topicsOf(p: Paper): Bi[] {
  const seen = new Map<string, Bi>();
  for (const q of p.sections.flatMap((s) => s.questions)) seen.set(q.topic.en, q.topic);
  return [...seen.values()];
}

export function durationLabel(minutes: number): Bi {
  const h = Math.floor(minutes / 60);
  const m = Math.round(minutes % 60);
  const en = [h ? `${h} hour${h === 1 ? '' : 's'}` : '', m ? `${m} minutes` : ''].filter(Boolean).join(' ');
  const hi = [h ? `${h} घंटे` : '', m ? `${m} मिनट` : ''].filter(Boolean).join(' ');
  return { en, hi };
}

/** What the practice, test and booklet pages embed for their client scripts. */
export function paperJson(p: Paper): string {
  return JSON.stringify(p).replace(/</g, '\\u003c');
}
