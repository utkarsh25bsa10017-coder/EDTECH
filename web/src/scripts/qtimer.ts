// Time spent on each question. Counts only while the question is on screen and
// the tab is visible. Milliseconds per question, in paper order.
import { pickBlocks } from './choice.ts';
import type { Item, PaperData } from './paper.ts';
import { verdict, type Answers } from './result.ts';

export class QTimer {
  private cur = -1;
  private since = 0;
  constructor(public ms: number[]) {
    document.addEventListener('visibilitychange', this.onVis);
  }
  private onVis = () => {
    if (document.hidden) this.flush(true);
    else if (this.cur >= 0) this.since = Date.now();
  };
  /** Adds the time so far to the current question. */
  flush(pause = false) {
    if (this.cur >= 0 && this.since) this.ms[this.cur] += Date.now() - this.since;
    this.since = pause || document.hidden || this.cur < 0 ? 0 : Date.now();
    return this.ms;
  }
  start(i: number) {
    this.flush();
    this.cur = i;
    this.since = document.hidden ? 0 : Date.now();
  }
  /** Stops counting until the next start(). */
  pause() {
    this.flush(true);
    this.cur = -1;
  }
  end(): number[] {
    this.pause();
    document.removeEventListener('visibilitychange', this.onVis);
    return this.ms;
  }
}

/** Saved with the attempt: q = [question id, r|w|s, ms (-1 = not timed), topic index into k]. */
export interface Detail {
  m: 'practice' | 'test' | 'omr';
  /** Total seconds. */
  s: number;
  /** Exam pace: seconds per question, 0 if the paper has no time limit. */
  t: number;
  k: string[];
  q: [string, 'r' | 'w' | 's', number, number][];
}

export function detailOf(paper: PaperData, list: Item[], answers: Answers, mode: Detail['m'], ms: number[] | null, seconds: number): Detail {
  const k: string[] = [];
  // Optional blocks the candidate did not choose are not part of the attempt.
  const { off } = pickBlocks(paper, list, answers);
  const scored = off.size ? list.filter((it) => !off.has(it.section.id)) : list;
  const q = scored.map((it): Detail['q'][number] => {
    const topic = it.q.topic.en;
    if (!k.includes(topic)) k.push(topic);
    const v = verdict(it.q, answers[it.i] ?? null);
    return [it.q.qid ?? it.q.id, v === 'right' ? 'r' : v === 'wrong' ? 'w' : 's', ms ? Math.round(ms[it.i] ?? 0) : -1, k.indexOf(topic)];
  });
  return { m: mode, s: Math.round(seconds), t: paper.duration_minutes ? Math.round((paper.duration_minutes * 60) / scored.length) : 0, k, q };
}

/** 8s, 1m 05s */
export function secs(msOrS: number, unit: 'ms' | 's' = 'ms'): string {
  const s = Math.round(unit === 'ms' ? msOrS / 1000 : msOrS);
  return s < 60 ? `${s}s` : `${Math.floor(s / 60)}m ${String(s % 60).padStart(2, '0')}s`;
}
