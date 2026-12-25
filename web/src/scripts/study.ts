// Shared bits for topic practice, the mock hub and the progress page.
import { api, ApiError, dashHref, ownsExam } from './api.ts';
import { BASE, bi, esc, tr, type Bi } from './paper.ts';

export { BASE, bi, esc, tr, api, ApiError };
export type { Bi };

/* ------------------------------------------------------------------ API shapes */

export interface TopicRow {
  topic: Bi;
  count: number;
  free: number;
}
export interface SubjectRow {
  subject: Bi;
  count: number;
  topics: TopicRow[];
}
export interface TopicsResponse {
  exam: string;
  locked: boolean;
  free_per_topic: number;
  total: number;
  subjects: SubjectRow[];
}

export interface MyAttempt {
  id: number;
  exam: string;
  paper: string;
  score: number;
  total: number;
  topics: Record<string, [number, number]> | null;
  created_at: number;
  /** Newest 60 attempts only, when asked for. */
  detail?: unknown;
}

export interface ListedPaper {
  id: string;
  kind: string;
  title: Bi | string;
  free: boolean;
  status?: string;
  questions: number;
  duration_minutes: number;
  /** Added 2 Dec 2026; an older API doesn't send them. */
  marks?: number;
  negative_marking?: number;
  /** Heading to list it under, when its kind is not enough (MPPSC, pipeline/mppsc_crash.py). */
  group?: string | null;
}

/** Headings for a list of papers, in the order they are shown. */
export const GROUPS: Record<string, Bi> = {
  mock: tr('Full mocks', 'फ़ुल मॉक'),
  p1: tr('Paper I mocks', 'प्रश्नपत्र I मॉक'),
  p2: tr('Paper II mocks', 'प्रश्नपत्र II मॉक'),
  csat: tr('CSAT', 'सीसैट'),
  topic: tr('Unit tests', 'इकाई टेस्ट'),
  special: tr('MP Special and current affairs', 'म.प्र. विशेष और समसामयिकी'),
  probable: tr('Most-probable sets', 'संभावित प्रश्न सेट'),
  extra: tr('Extra practice', 'अतिरिक्त अभ्यास'),
  sample: tr('Revision papers', 'रिवीज़न पेपर'),
  pyq: tr('Past papers', 'पिछले प्रश्नपत्र'),
  free: tr('Free sets', 'मुफ़्त सेट'),
  mains: tr('Mains', 'मुख्य परीक्षा'),
};
export const groupOf = (p: ListedPaper): string => (p.free ? 'free' : p.group && p.group in GROUPS ? p.group : p.kind in GROUPS ? p.kind : 'mock');
/** MPPSC Prelims has two papers, so its full mocks are named after Paper I. */
export const groupName = (exam: string, g: string): Bi => (exam === 'mppsc' && g === 'mock' ? tr('GS tests', 'सामान्य अध्ययन') : exam === 'uptet' && g === 'topic' ? tr('Subject tests', 'विषय टेस्ट') : GROUPS[g]);
/** The notes under a heading are about MPPSC's papers, except the one on revision papers. */
export const groupNote = (exam: string, g: string): Bi | undefined => (exam === 'uptet' ? UPTET_NOTE[g] : GROUP_NOTE[g]);
const PICK = tr('You choose English, Sanskrit or Urdu as Language II when you open a paper.', 'प्रश्नपत्र खोलते समय भाषा II चुनें: अंग्रेज़ी, संस्कृत या उर्दू।');
const UPTET_NOTE: Record<string, Bi> = {
  p1: PICK,
  p2: tr('You choose Language II, and Maths and Science or Social Studies, when you open a paper. The Language II part of each mock is the same as in the Paper I mock with that number.', 'प्रश्नपत्र खोलते समय भाषा II और गणित एवं विज्ञान या सामाजिक अध्ययन चुनें। हर मॉक का भाषा II भाग उसी नंबर के प्रश्नपत्र I मॉक जैसा है।'),
  probable: tr('Based on analysis of past papers. Actual exam questions may differ.', 'पिछले वर्षों के प्रश्नपत्रों के विश्लेषण पर आधारित। असली पेपर के सवाल अलग हो सकते हैं।'),
  sample: tr('For revision: these repeat questions from the mocks, mostly the harder ones.', 'रिवीज़न के लिए: इनमें मॉक के ही प्रश्न दोहराए गए हैं, ज़्यादातर कठिन वाले।'),
};
export const GROUP_NOTE: Record<string, Bi> = {
  topic: tr('One test per syllabus unit. Many questions also appear in the extra practice tests.', 'पाठ्यक्रम की हर इकाई का एक टेस्ट। कई प्रश्न अतिरिक्त अभ्यास टेस्ट में भी हैं।'),
  special: tr('Many MP Special questions also appear in the extra practice tests.', 'म.प्र. विशेष के कई प्रश्न अतिरिक्त अभ्यास टेस्ट में भी हैं।'),
  extra: tr('Older and harder than the real paper. Take these after the main tests.', 'पुराने और असली पेपर से कठिन। मुख्य टेस्ट के बाद दें।'),
  sample: tr('Made from the mock questions, mixed again for revision.', 'मॉक के प्रश्नों से बने, रिवीज़न के लिए दोबारा मिलाए हुए।'),
};

/** Older paper files still call the revision papers "Sample Paper". */
export const paperTitle = (p: { id: string; title: Bi | string }): Bi => {
  const t = asBi(p.title, p.id);
  return { en: t.en.replace(/^Sample Paper/i, 'Revision Paper'), hi: t.hi.replace(/^सैंपल पेपर/, 'रिवीज़न पेपर') };
};

/* ------------------------------------------------------------------ urls */

export function slug(s: string): string {
  return s
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

/** Attempt id for a topic-practice session: topic:<subject-slug>[:<topic-slug>], at most 64 chars. */
export function topicPaperId(subject: string | null, topic: string | null): string {
  const parts = [subject ? slug(subject) : '', topic ? slug(topic) : ''].filter(Boolean);
  return `topic:${parts.join(':') || 'mixed'}`.slice(0, 64);
}

export const isTopicPaper = (paper: string) => paper.startsWith('topic:');

export function pickerHref(exam: string, subject?: string | null): string {
  if (ownsExam(exam)) return dashHref(exam, 'practice', subject ? { subject } : {});
  return `${BASE}/${exam}/practice/${subject ? `?subject=${encodeURIComponent(subject)}` : ''}`;
}

export function sessionHref(exam: string, o: { subject?: string | null; topic?: string | null; offset?: number; n?: number }): string {
  const q = new URLSearchParams();
  if (o.subject) q.set('subject', o.subject);
  if (o.topic) q.set('topic', o.topic);
  if (o.offset) q.set('offset', String(o.offset));
  if (o.n) q.set('n', String(o.n));
  return `${BASE}/${exam}/practice/topic/?${q}`;
}

export const pricingHref = () => `${BASE}/pricing/`;
export const signInHref = (next = location.pathname + location.search) => `${BASE}/account/?next=${encodeURIComponent(next)}`;

/* ------------------------------------------------------------------ labels */

export const KIND: Record<string, Bi> = {
  free: tr('Free set', 'मुफ़्त सेट'),
  mock: tr('Full mock', 'फ़ुल मॉक'),
  topic: tr('Short test', 'छोटा टेस्ट'),
  sample: tr('Revision paper', 'रिवीज़न पेपर'),
  probable: tr('Most-probable set', 'संभावित प्रश्न सेट'),
  pyq: tr('Past paper', 'पिछला प्रश्नपत्र'),
  mains: tr('Mains paper', 'मुख्य परीक्षा प्रश्नपत्र'),
};

export const asBi = (t: Bi | string | undefined | null, fallback = ''): Bi =>
  !t ? { en: fallback, hi: fallback } : typeof t === 'string' ? { en: t, hi: t } : t;

export function durationBi(minutes: number): Bi {
  const h = Math.floor(minutes / 60);
  const m = Math.round(minutes % 60);
  const en = [h ? `${h} hr` : '', m ? `${m} min` : ''].filter(Boolean).join(' ') || '–';
  const hi = [h ? `${h} घंटे` : '', m ? `${m} मिनट` : ''].filter(Boolean).join(' ') || '–';
  return { en, hi };
}

export const pct = (n: number, d: number) => (d > 0 ? Math.round((n / d) * 100) : 0);

/** Score as text: whole numbers stay whole, others get up to 2 decimals. */
export const num = (n: number) => String(Math.round(n * 100) / 100);

export function dateBi(unix: number): Bi {
  const d = new Date(unix * 1000);
  const opts: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'short' };
  if (d.getFullYear() !== new Date().getFullYear()) opts.year = 'numeric';
  return { en: d.toLocaleDateString('en-IN', opts), hi: d.toLocaleDateString('hi-IN', opts) };
}

/** Exam short names from the build-time config. */
export function examName(exam: string): Bi {
  try {
    const c = JSON.parse(document.getElementById('pq-config')?.textContent || '{}') as { exams?: Record<string, Bi> };
    return c.exams?.[exam] ?? { en: exam, hi: exam };
  } catch {
    return { en: exam, hi: exam };
  }
}

/** Signed-in user's attempts (newest first), or null when signed out. */
export async function myAttempts(exam?: string, limit = 500, detail = false): Promise<MyAttempt[] | null> {
  try {
    const q = new URLSearchParams({ limit: String(limit) });
    if (exam) q.set('exam', exam);
    if (detail) q.set('detail', '1');
    return await api<MyAttempt[]>(`/api/me/attempts?${q}`);
  } catch (e) {
    if (e instanceof ApiError && e.status === 401) return null;
    throw e;
  }
}

/** Best and last score on one paper (attempts newest first). */
export function scoreLine(attempts: MyAttempt[], id: string): string {
  const mine = attempts.filter((a) => a.paper === id);
  if (!mine.length) return `<p class="muted small score-line">${bi(tr('Not attempted yet', 'अभी तक नहीं दिया'))}</p>`;
  const last = mine[0];
  const best = mine.reduce((b, a) => (a.score / (a.total || 1) > b.score / (b.total || 1) ? a : b), mine[0]);
  return `<p class="small score-line">${bi(
    tr(
      `Best ${num(best.score)}/${num(best.total)} · Last ${num(last.score)}/${num(last.total)} · ${mine.length} ${mine.length === 1 ? 'attempt' : 'attempts'}`,
      `सर्वश्रेष्ठ ${num(best.score)}/${num(best.total)} · पिछला ${num(last.score)}/${num(last.total)} · ${mine.length} प्रयास`,
    ),
  )}</p>`;
}

/** Per-topic [right, total] summed over attempts. */
export function topicTotals(list: MyAttempt[]): Map<string, [number, number]> {
  const out = new Map<string, [number, number]>();
  for (const a of list) {
    for (const [t, v] of Object.entries(a.topics ?? {})) {
      if (!Array.isArray(v) || v.length < 2) continue;
      const cur = out.get(t) ?? [0, 0];
      cur[0] += Number(v[0]) || 0;
      cur[1] += Number(v[1]) || 0;
      out.set(t, cur);
    }
  }
  return out;
}

export function errorPanel(e: unknown): string {
  const offline = e instanceof ApiError && e.status === 0;
  const msg = offline
    ? tr('Could not reach the server. Check your connection and try again.', 'सर्वर से संपर्क नहीं हो सका। इंटरनेट जांचकर फिर कोशिश करें।')
    : tr('Something went wrong. Please try again.', 'कुछ गड़बड़ हुई। कृपया फिर कोशिश करें।');
  return `<div class="panel load-error" role="alert"><p>${bi(msg)}</p><div class="row-actions"><button class="btn btn-primary" type="button" data-reload>${bi(tr('Try again', 'फिर कोशिश करें'))}</button></div></div>`;
}
