import data from '../data/focus.json';
import type { Bi, Exam } from './exams.ts';
import { DATES_NOTE, MPPSC_DATES } from './mppsc.ts';

/**
 * Researched facts per exam for the exam pages: dates, paper pattern, how often
 * it is held. Built by pipeline/focus.py from output/exam-focus/<exam>/facts.json
 * (sources and confidence live there). An exam missing here shows its EXAM_INFO timing.
 */
export interface ExamDate {
  name: Bi;
  date: Bi;
  iso: string | null;
  stage: 'prelims' | 'mains' | 'exam' | 'notification' | 'application';
  status?: 'official' | 'tentative' | 'expected';
}
export interface PaperFacts {
  id: string;
  name: Bi;
  questions: number | null;
  marks: number | null;
  minutes: number | null;
  negative: Bi | null;
  qualifying: boolean;
}
export interface Focus {
  checked: string;
  dates: ExamDate[];
  datesNote: Bi;
  papers: PaperFacts[];
  mains: PaperFacts[];
  cycles: Bi | null;
  posts: { cycle: string; posts: number } | null;
}

const FOCUS = data as Partial<Record<Exam, Focus>>;

const NOT_ANNOUNCED: Bi = { en: 'Not announced yet', hi: 'अभी घोषित नहीं' };

export function focusOf(exam: Exam): Focus | null {
  const f = FOCUS[exam];
  // A date with no day yet reads "Not announced yet"; the research notes stay in facts.json.
  if (f) return { ...f, dates: f.dates.map((d) => (d.iso ? d : { ...d, date: NOT_ANNOUNCED })) };
  // Until facts.json exists for MPPSC, its dates come from lib/mppsc.ts.
  if (exam === 'mppsc') return { checked: '2026-12-01', dates: MPPSC_DATES, datesNote: DATES_NOTE, papers: [], mains: [], cycles: null, posts: null };
  return null;
}

/** Dates still ahead of `today` (ISO), falling back to the latest known ones. */
export function upcoming(exam: Exam, today = new Date().toISOString().slice(0, 10)): ExamDate[] {
  const ds = focusOf(exam)?.dates ?? [];
  const ahead = ds.filter((d) => !d.iso || d.iso >= today);
  return ahead.length ? ahead : ds.slice(-1);
}
