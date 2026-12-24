// Scoring and the result screen shared by the mock test, OMR mode and practice.
import { blockNames, pickBlocks } from './choice.ts';
import { BASE, bi, esc, LETTERS, NOT_ATTEMPTED, round2, fmtTime, tr, type Bi, type Item, type PaperData, type Question } from './paper.ts';

export type Answers = (number | null)[];

/** RPSC-style papers add a fifth option meaning "not attempted"; picking it is a skip, not a wrong answer. */
export function isSkipOption(q: Question, idx: number): boolean {
  const o = q.options[idx];
  return !!o && idx === 4 && idx !== q.answer && NOT_ATTEMPTED.test(`${o.en} ${o.hi}`);
}

export interface Outcome {
  score: number;
  max: number;
  right: number;
  wrong: number;
  skipped: number;
  /** Questions with no answer at all, when the paper charges for them (RPSC); a subset of skipped. */
  unmarked: number;
  /** More unmarked questions than the paper allows (RPSC: over 10%). */
  disqualified: boolean;
  accuracy: number;
  /** Optional blocks left out (paper.choices): their ids, and a line naming them. Not scored, not in max. */
  off: Set<string>;
  offNames: Bi | null;
  /** The scored optional blocks break the paper's "at least one of" rule. */
  broken: Bi | null;
  sections: { id: string; name: Bi; right: number; wrong: number; skipped: number; total: number; score: number; notChosen?: boolean }[];
  topics: { topic: Bi; right: number; total: number; attempted: number }[];
}

export function verdict(q: Question, a: number | null): 'right' | 'wrong' | 'skip' {
  if (a === null || a === undefined || isSkipOption(q, a)) return 'skip';
  return a === q.answer ? 'right' : 'wrong';
}

/** `timed`: the full-paper rules (mock test, OMR); practice never charges for unanswered questions. */
export function score(paper: PaperData, list: Item[], answers: Answers, timed = false): Outcome {
  const mpq = paper.marks_per_question;
  const neg = paper.negative_marking;
  const pen = timed ? (paper.unmarked_penalty ?? 0) : 0;
  let unmarked = 0;
  const { off, broken } = pickBlocks(paper, list, answers);
  const sec = new Map<string, Outcome['sections'][number]>();
  let counted = 0;
  const top = new Map<string, Outcome['topics'][number]>();
  let right = 0;
  let wrong = 0;
  let skipped = 0;
  for (const it of list) {
    if (off.has(it.section.id)) {
      if (!sec.has(it.section.id)) sec.set(it.section.id, { id: it.section.id, name: it.section.name, right: 0, wrong: 0, skipped: 0, total: 0, score: 0, notChosen: true });
      continue;
    }
    counted++;
    const v = verdict(it.q, answers[it.i]);
    const s = sec.get(it.section.id) ?? { id: it.section.id, name: it.section.name, right: 0, wrong: 0, skipped: 0, total: 0, score: 0 };
    const t = top.get(it.q.topic.en) ?? { topic: it.q.topic, right: 0, total: 0, attempted: 0 };
    s.total++;
    t.total++;
    if (v === 'right') {
      right++;
      s.right++;
      s.score += mpq;
      t.right++;
      t.attempted++;
    } else if (v === 'wrong') {
      wrong++;
      s.wrong++;
      s.score -= neg;
      t.attempted++;
    } else {
      skipped++;
      s.skipped++;
      const a = answers[it.i];
      if (pen && (a === null || a === undefined)) {
        unmarked++;
        s.score -= pen;
      }
    }
    sec.set(it.section.id, s);
    top.set(it.q.topic.en, t);
  }
  for (const s of sec.values()) s.score = round2(s.score);
  return {
    score: round2(right * mpq - wrong * neg - unmarked * pen),
    max: round2(counted * mpq),
    right,
    wrong,
    skipped,
    unmarked,
    disqualified: pen > 0 && paper.unmarked_limit !== undefined && unmarked > paper.unmarked_limit,
    accuracy: right + wrong ? Math.round((right / (right + wrong)) * 100) : 0,
    off,
    offNames: off.size ? blockNames(paper, off) : null,
    broken: broken.length ? blockNames(paper, broken.flatMap((g) => g.require_one_of ?? []), true) : null,
    sections: [...sec.values()],
    topics: [...top.values()].sort((a, b) => a.right / a.total - b.right / b.total),
  };
}

const DIFF: Record<string, [Bi, string]> = {
  easy: [tr('Easy', 'आसान'), 'tag-ok'],
  medium: [tr('Medium', 'मध्यम'), 'tag-accent'],
  hard: [tr('Hard', 'कठिन'), 'tag-bad'],
};

/** Easy / Medium / Hard label; shown with practice questions and solutions, never during a timed test. */
export function diffTag(q: Question): string {
  const d = DIFF[q.difficulty ?? ''];
  return d ? `<span class="tag ${d[1]}">${bi(d[0])}</span>` : '';
}

/** Right / total by difficulty, for papers that carry the labels. */
export function difficultyTable(list: Item[], answers: Answers, off?: ReadonlySet<string>): string {
  const rows = Object.entries(DIFF)
    .map(([k, [name]]) => {
      const qs = list.filter((it) => it.q.difficulty === k && !off?.has(it.section.id));
      const right = qs.filter((it) => verdict(it.q, answers[it.i] ?? null) === 'right').length;
      return qs.length ? `<tr><td>${bi(name)}</td><td>${right}/${qs.length}</td><td>${pct(right, qs.length)}%</td></tr>` : '';
    })
    .join('');
  return rows
    ? `<h3>${bi(tr('By difficulty', 'कठिनाई के अनुसार'))}</h3><div class="table-wrap"><table class="data"><thead><tr><th>${bi(tr('Level', 'स्तर'))}</th><th>${bi(tr('Right', 'सही'))}</th><th>${bi(tr('Score', 'प्रतिशत'))}</th></tr></thead><tbody>${rows}</tbody></table></div>`
    : '';
}

/** Body for POST /api/attempts. */
export function attemptBody(paper: PaperData, list: Item[], answers: Answers, o: Outcome, detail?: unknown) {
  const topics: Record<string, [number, number]> = {};
  for (const t of o.topics) topics[t.topic.en] = [t.right, t.total];
  return { exam: paper.exam, paper: paper.id, answers: list.map((it) => answers[it.i] ?? null), score: o.score, total: o.max, topics, detail };
}

function pct(n: number, d: number) {
  return d ? Math.round((n / d) * 100) : 0;
}

export function summaryHtml(paper: PaperData, o: Outcome, seconds: number | null): string {
  const neg = paper.negative_marking > 0;
  const stat = (label: Bi, value: string, cls = '') => `<div class="stat ${cls}"><span class="stat-v">${value}</span><span class="stat-l">${bi(label)}</span></div>`;
  return `<div class="score-head">
    <p class="eyebrow">${bi(tr('Your score', 'आपका स्कोर'))}</p>
    <p class="score-big"><strong>${o.score}</strong><span>/ ${o.max}</span></p>
    ${neg ? `<p class="muted small">${bi(tr(`Includes −${round2(paper.negative_marking)} for each wrong answer.`, `हर गलत उत्तर पर −${round2(paper.negative_marking)} शामिल।`))}</p>` : ''}
    ${o.unmarked ? `<p class="muted small">${bi(tr(`Includes −${round2(paper.unmarked_penalty ?? 0)} for each of ${o.unmarked} questions left with no bubble. Choose "Question not attempted" to skip without losing marks.`, `बिना किसी गोले के छोड़े गए ${o.unmarked} प्रश्नों में से हर एक पर −${round2(paper.unmarked_penalty ?? 0)} शामिल। बिना अंक कटे छोड़ने के लिए "अनुत्तरित प्रश्न" चुनें।`))}</p>` : ''}
    ${o.offNames ? `<p class="muted small">${bi(tr(`Not chosen, so not scored and not in the maximum: ${o.offNames.en}.`, `न चुने गए खण्ड (न जांचे गए, पूर्णांक में नहीं): ${o.offNames.hi}।`))}</p>` : ''}
    ${o.broken ? `<p class="note" role="alert">${bi(tr(`Rule not met: at least one scored block must be ${o.broken.en}. The real exam may not accept this choice.`, `नियम पूरा नहीं हुआ: जांचे गए खण्डों में कम से कम एक ${o.broken.hi} होना चाहिए। असली परीक्षा में यह चयन मान्य न हो सकता है।`))}</p>` : ''}
    ${o.disqualified ? `<p class="note" role="alert">${bi(tr(`In the real exam this attempt would be disqualified: more than ${paper.unmarked_limit} questions have no bubble filled.`, `असली परीक्षा में यह प्रयास अयोग्य माना जाता: ${paper.unmarked_limit} से अधिक प्रश्नों में कोई गोला नहीं भरा गया।`))}</p>` : ''}
  </div>
  <div class="stats">
    ${stat(tr('Accuracy', 'सटीकता'), `${o.accuracy}%`)}
    ${stat(tr('Right', 'सही'), String(o.right), 'ok')}
    ${stat(tr('Wrong', 'गलत'), String(o.wrong), 'bad')}
    ${stat(tr('Skipped', 'छोड़े'), String(o.skipped))}
    ${seconds !== null ? stat(tr('Time taken', 'लिया गया समय'), fmtTime(seconds)) : ''}
  </div>`;
}

/** The three topics that cost the most marks, what wrong answers took away, and where to practise. */
export function fixNext(paper: PaperData, o: Outcome): string {
  const mpq = paper.marks_per_question;
  const neg = paper.negative_marking;
  if (o.right + o.wrong === 0 || o.right === o.right + o.wrong + o.skipped) return '';
  const cost = round2(o.wrong * neg);
  const worst = o.topics
    .map((t) => ({ ...t, lost: round2((t.total - t.right) * mpq + (t.attempted - t.right) * neg) }))
    .filter((t) => t.lost > 0)
    .sort((a, b) => b.lost - a.lost || a.right / a.total - b.right / b.total)
    .slice(0, 3);
  const base = `${BASE}/${encodeURIComponent(paper.exam)}/practice/topic/?topic=`;
  // With one of four options ruled out, a guess is right one time in three.
  const guess = o.skipped > 0 && neg > 0 && mpq / 3 > (neg * 2) / 3 && paper.sections[0]?.questions[0]?.options.length === 4;
  return `<div class="panel fix-next"><h2 class="h-sm">${bi(tr('What to fix next', 'अब क्या सुधारें'))}</h2>
    ${cost ? `<p>${bi(tr(`Wrong answers took away ${cost} marks. Without that you would be at ${round2(o.score + cost)}.`, `गलत उत्तरों से ${cost} अंक कटे। ये न कटते तो स्कोर ${round2(o.score + cost)} होता।`))}</p>` : ''}
    <ol class="fix-list">${worst.map((t) => `<li><span><strong>${bi(t.topic)}</strong> <span class="muted small">${bi(tr(`${t.right} of ${t.total} right, ${t.lost} marks missed`, `${t.total} में से ${t.right} सही, ${t.lost} अंक छूटे`))}</span></span><a class="btn" href="${esc(base + encodeURIComponent(t.topic.en))}">${bi(tr('Practise', 'अभ्यास करें'))}</a></li>`).join('')}</ol>
    ${guess ? `<p class="muted small">${bi(tr(`You left ${o.skipped} blank. If you can rule out even one option, answering gains marks on average.`, `आपने ${o.skipped} प्रश्न छोड़े। एक भी विकल्प हटा सकें, तो उत्तर देने से औसतन अंक बढ़ते हैं।`))}</p>` : ''}
  </div>`;
}

export function sectionTable(o: Outcome): string {
  if (o.sections.length < 2) return '';
  const rows = o.sections
    .map((s) =>
      s.notChosen
        ? `<tr class="not-chosen"><td>${bi(s.name)}</td><td colspan="4" class="muted">${bi(tr('Not chosen (not scored)', 'नहीं चुना (जांचा नहीं गया)'))}</td></tr>`
        : `<tr><td>${bi(s.name)}</td><td>${s.right}</td><td>${s.wrong}</td><td>${s.skipped}</td><td><strong>${s.score}</strong></td></tr>`,
    )
    .join('');
  return `<h3>${bi(tr('Section-wise', 'खण्डवार'))}</h3><div class="table-wrap"><table class="data"><thead><tr><th>${bi(tr('Section', 'खण्ड'))}</th><th>${bi(tr('Right', 'सही'))}</th><th>${bi(tr('Wrong', 'गलत'))}</th><th>${bi(tr('Skipped', 'छोड़े'))}</th><th>${bi(tr('Score', 'अंक'))}</th></tr></thead><tbody>${rows}</tbody></table></div>`;
}

export function topicTable(o: Outcome): string {
  if (!o.topics.length) return '';
  const rows = o.topics
    .map((t) => {
      const p = pct(t.right, t.total);
      const weak = t.attempted > 0 && p < 60;
      const tag = weak ? `<span class="tag tag-weak">${bi(tr('Revise', 'दोहराएं'))}</span>` : t.attempted === 0 ? `<span class="tag">${bi(tr('Not tried', 'छोड़ा'))}</span>` : '';
      return `<tr class="${weak ? 'weak' : ''}"><td>${bi(t.topic)}</td><td>${t.right}/${t.total}</td><td><span class="meter" aria-hidden="true"><i style="width:${p}%"></i></span> ${p}%</td><td>${tag}</td></tr>`;
    })
    .join('');
  return `<h3>${bi(tr('Topic-wise', 'विषयवार'))}</h3><div class="table-wrap"><table class="data"><thead><tr><th>${bi(tr('Topic', 'विषय'))}</th><th>${bi(tr('Right', 'सही'))}</th><th>${bi(tr('Score', 'प्रतिशत'))}</th><th></th></tr></thead><tbody>${rows}</tbody></table></div>`;
}

export function optionList(q: Question, chosen: number | null, reveal: boolean): string {
  return `<ol class="opts static">${q.options
    .map((o, k) => {
      const cls = reveal ? (k === q.answer ? 'is-right' : k === chosen ? (isSkipOption(q, k) ? 'is-chosen' : 'is-wrong') : '') : k === chosen ? 'is-chosen' : '';
      const note = reveal && k === q.answer ? `<span class="sr-only">${bi(tr('(correct answer)', '(सही उत्तर)'))}</span>` : reveal && k === chosen ? `<span class="sr-only">${bi(tr('(your answer)', '(आपका उत्तर)'))}</span>` : '';
      return `<li class="opt ${cls}"><span class="opt-l">${LETTERS[k]}</span><span class="opt-t">${bi(o)}${note}</span></li>`;
    })
    .join('')}</ol>`;
}

/** ms = time per question, if it was measured. */
/** off: optional blocks the candidate did not choose (Outcome.off); their questions are shown as "not chosen". */
export function solutionsHtml(list: Item[], answers: Answers, marked?: boolean[], ms?: number[], off?: ReadonlySet<string>): string {
  const filters = `<div class="seg" role="group" aria-label="Filter" data-sol-filter>
    <button type="button" class="seg-b" aria-pressed="true" data-f="all">${bi(tr('All', 'सभी'))}</button>
    <button type="button" class="seg-b" aria-pressed="false" data-f="wrong">${bi(tr('Wrong', 'गलत'))}</button>
    <button type="button" class="seg-b" aria-pressed="false" data-f="skip">${bi(tr('Skipped', 'छोड़े'))}</button>
    ${marked ? `<button type="button" class="seg-b" aria-pressed="false" data-f="marked">${bi(tr('Marked', 'चिह्नित'))}</button>` : ''}
  </div>`;
  const body = list
    .map((it) => {
      const a = answers[it.i] ?? null;
      const nc = !!off?.has(it.section.id);
      const v = nc ? 'nc' : verdict(it.q, a);
      const badge = nc
        ? `<span class="tag">${bi(tr('Not chosen', 'नहीं चुना'))}</span>`
        : v === 'right' ? `<span class="tag tag-ok">${bi(tr('Right', 'सही'))}</span>` : v === 'wrong' ? `<span class="tag tag-bad">${bi(tr('Wrong', 'गलत'))}</span>` : `<span class="tag">${bi(tr('Skipped', 'छोड़ा'))}</span>`;
      return `<article class="sol" data-v="${v}" data-m="${marked?.[it.i] ? 1 : 0}">
        <header class="sol-h"><span class="qno">Q${it.n}</span>${badge}${ms && ms[it.i] > 0 ? `<span class="tag">${fmtTime(ms[it.i] / 1000)}</span>` : ''}${diffTag(it.q)}<span class="muted small">${bi(it.q.topic)}</span></header>
        <div class="q-text">${bi(it.q.text, 'p')}</div>
        ${optionList(it.q, a, true)}
        <div class="expl"><strong>${bi(tr('Explanation', 'व्याख्या'))}:</strong> ${bi(it.q.explanation)}</div>
      </article>`;
    })
    .join('');
  return `<h3>${bi(tr('Solutions', 'हल'))}</h3>${filters}<div class="sols" data-sols>${body}</div>`;
}

export function wireSolutionFilter(root: HTMLElement) {
  const group = root.querySelector<HTMLElement>('[data-sol-filter]');
  if (!group) return;
  group.addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-f]');
    if (!b) return;
    for (const x of group.querySelectorAll('[data-f]')) x.setAttribute('aria-pressed', String(x === b));
    const f = b.dataset.f;
    for (const s of root.querySelectorAll<HTMLElement>('.sol')) {
      s.hidden = f === 'all' ? false : f === 'marked' ? s.dataset.m !== '1' : s.dataset.v !== f;
    }
  });
}

export { esc };
