// Shared client helpers for practice, mock test, OMR and booklet views.
// Free papers are embedded as <script type="application/json" id="paper-data">;
// paid papers are fetched from GET /api/papers/{exam}/{id}.
import { api, ApiError, dashHref, ownsExam } from './api.ts';

export interface Bi {
  en: string;
  hi: string;
}

export interface Question {
  id: string;
  qid?: string;
  topic: Bi;
  difficulty?: 'easy' | 'medium' | 'hard';
  text: Bi;
  options: Bi[];
  answer: number;
  explanation: Bi;
}

export interface Section {
  id: string;
  name: Bi;
  questions: Question[];
}

export interface PaperData {
  id: string;
  exam: string;
  title: Bi;
  kind: 'free' | 'mock' | 'sample' | 'probable' | 'pyq' | 'mains';
  free: boolean;
  status?: 'draft' | 'reviewed';
  duration_minutes: number;
  marks_per_question: number;
  negative_marking: number;
  /** RPSC: a question with no bubble at all costs this much (choosing "not attempted" is free). Timed tests only. */
  unmarked_penalty?: number;
  /** RPSC: more unmarked questions than this disqualifies the candidate. */
  unmarked_limit?: number;
  /** Optional blocks: "answer `choose` of these sections" (BPSC TRE Social Science Part III). See choice.ts. */
  choices?: Choice[];
  sections: Section[];
}

/** A group of optional sections: the candidate answers `choose` of them; the others are not scored. */
export interface Choice {
  /** Section ids, in booklet order. */
  sections: string[];
  choose: number;
  /** At least one scored block must be one of these (TRE: History or Geography). */
  require_one_of?: string[];
}

export interface Item {
  q: Question;
  section: Section;
  /** 0-based index across the whole paper. */
  i: number;
  /** 1-based number across the whole paper. */
  n: number;
}

export const LETTERS = ['A', 'B', 'C', 'D', 'E'];

/** Text of a fifth option that means "not attempted" (RPSC, BPSC TRE 4.0). */
export const NOT_ATTEMPTED = /not attempted|unattempted|अनुत्तरित|प्रयास नहीं/i;

export type LoadError = 'signin' | 'nopass' | 'notfound' | 'offline' | 'bad';

export class PaperLoadError extends Error {
  constructor(public kind: LoadError) {
    super(kind);
  }
}

function valid(p: unknown): p is PaperData {
  const x = p as PaperData;
  return !!x && typeof x.id === 'string' && Array.isArray(x.sections) && x.sections.every((s) => Array.isArray(s.questions));
}

/** Embedded paper if present, else the one named in ?exam=&paper= from the API. */
export async function loadPaper(): Promise<PaperData> {
  const el = document.getElementById('paper-data');
  if (el?.textContent) return JSON.parse(el.textContent) as PaperData;
  const qs = new URLSearchParams(location.search);
  const exam = qs.get('exam') ?? '';
  const id = qs.get('paper') ?? '';
  if (!/^[a-z0-9-]+$/.test(exam) || !/^[a-z0-9-]+$/.test(id)) throw new PaperLoadError('notfound');
  try {
    const p = await api<unknown>(`/api/papers/${exam}/${id}`);
    if (!valid(p)) throw new PaperLoadError('bad');
    return p;
  } catch (e) {
    if (e instanceof PaperLoadError) throw e;
    if (e instanceof ApiError) {
      if (e.status === 0) throw new PaperLoadError('offline');
      if (e.status === 401) throw new PaperLoadError('signin');
      if (e.status === 402 || e.status === 403) throw new PaperLoadError('nopass');
      if (e.status === 404) throw new PaperLoadError('notfound');
    }
    throw new PaperLoadError('bad');
  }
}

export function items(paper: PaperData): Item[] {
  let i = 0;
  return paper.sections.flatMap((section) => section.questions.map((q) => ({ q, section, i: i, n: ++i })));
}

const ESC: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export const esc = (s: string) => String(s).replace(/[&<>"']/g, (c) => ESC[c]);

/** Arabic-script letters (Urdu items: BPSC TRE Urdu papers store the Urdu text in both en and hi). */
const ARABIC = /[\u0600-\u06FF\u0750-\u077F\uFB50-\uFDFF\uFE70-\uFEFF]/;

/** lang (and dir) attributes for a piece of question text: Urdu is right-to-left, anything else keeps `fallback`. */
export function langAttr(s: string, fallback: 'en' | 'hi'): string {
  return ARABIC.test(s) ? 'lang="ur" dir="rtl"' : `lang="${fallback}"`;
}

/** Both languages as sibling elements; the UI language toggle shows one. */
export function bi(t: Bi, tag = 'span', cls = ''): string {
  const c = cls ? ` ${cls}` : '';
  if (t.en.trim() === t.hi.trim()) return `<${tag} class="${c.trim()}" ${langAttr(t.hi, 'hi')}>${esc(t.hi)}</${tag}>`;
  return `<${tag} class="l-en${c}" ${langAttr(t.en, 'en')}>${esc(t.en)}</${tag}><${tag} class="l-hi${c}" ${langAttr(t.hi, 'hi')}>${esc(t.hi)}</${tag}>`;
}

/** Both languages stacked (booklet and printed papers show Hindi and English together). */
export function both(t: Bi, cls = ''): string {
  if (t.en.trim() === t.hi.trim()) return `<span class="${cls}" ${langAttr(t.hi, 'hi')}>${esc(t.hi)}</span>`;
  return `<span class="${cls} b-hi" ${langAttr(t.hi, 'hi')}>${esc(t.hi)}</span><span class="${cls} b-en" ${langAttr(t.en, 'en')}>${esc(t.en)}</span>`;
}

export const tr = (en: string, hi: string): Bi => ({ en, hi });

export function load<T>(key: string): T | null {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

export function save(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* storage full or blocked: progress lasts for this page only */
  }
}

export function forget(key: string) {
  try {
    localStorage.removeItem(key);
  } catch {
    /* ignore */
  }
}

export function fmtTime(sec: number): string {
  sec = Math.max(0, Math.floor(sec));
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  const mm = String(m).padStart(2, '0');
  const ss = String(s).padStart(2, '0');
  return h ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
}

export const round2 = (n: number) => Math.round(n * 100) / 100;

/** Friendly message for a failed paper load. */
export function loadErrorHtml(kind: LoadError, exam: string, base: string): string {
  const msg: Record<LoadError, Bi> = {
    signin: tr('Sign in to open this paper. It is part of a paid pack.', 'यह प्रश्नपत्र खोलने के लिए साइन इन करें। यह पेड पैक का हिस्सा है।'),
    nopass: tr('This paper is part of a paid pack you have not unlocked yet.', 'यह प्रश्नपत्र उस पेड पैक का हिस्सा है जो अभी आपके खाते में नहीं है।'),
    notfound: tr('We could not find this paper.', 'यह प्रश्नपत्र नहीं मिला।'),
    offline: tr('Could not reach the server. Check your connection and try again.', 'सर्वर से संपर्क नहीं हो सका। इंटरनेट जांचकर फिर कोशिश करें।'),
    bad: tr('Something went wrong loading this paper. Please try again.', 'प्रश्नपत्र लोड करने में समस्या हुई। कृपया फिर कोशिश करें।'),
  };
  const owner = ownsExam(exam);
  const examLink = owner ? dashHref(exam) : /^[a-z0-9-]+$/.test(exam) ? `${base}/${exam}/` : `${base}/`;
  const actions: string[] = [];
  if (kind === 'signin') actions.push(`<a class="btn btn-primary" href="${base}/account/?next=${encodeURIComponent(location.pathname + location.search)}">${bi(tr('Sign in', 'साइन इन करें'))}</a>`);
  if (!owner && (kind === 'nopass' || kind === 'signin')) actions.push(`<a class="btn" href="${examLink}#pricing">${bi(tr('See packs', 'पैक देखें'))}</a>`);
  if (kind === 'offline' || kind === 'bad') actions.push(`<button class="btn btn-primary" type="button" onclick="location.reload()">${bi(tr('Try again', 'फिर कोशिश करें'))}</button>`);
  actions.push(`<a class="btn btn-quiet" href="${examLink}">${bi(owner ? tr('Back to my dashboard', 'मेरे डैशबोर्ड पर लौटें') : tr('Back to the exam page', 'परीक्षा पेज पर लौटें'))}</a>`);
  return `<div class="panel load-error" role="alert"><p>${bi(msg[kind])}</p><div class="row-actions">${actions.join('')}</div></div>`;
}

export const BASE = import.meta.env.BASE_URL.replace(/\/+$/, '');
