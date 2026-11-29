// The timing half of /progress/: pace, fast/slow × right/wrong, time by topic,
// daily practice and a question-by-question view of any timed attempt.
import type { Detail } from './qtimer.ts';
import { secs } from './qtimer.ts';
import type { Question } from './paper.ts';
import { optionList } from './result.ts';
import { api, bi, dateBi, esc, examName, isTopicPaper, num, pct, tr, type Bi, type MyAttempt } from './study.ts';

export type Timed = MyAttempt & { detail: Detail };
type Row = Detail['q'][number];

export const timed = (list: MyAttempt[]): Timed[] => (list as Timed[]).filter((a) => a.detail && Array.isArray(a.detail.q) && a.detail.q.some((r) => r[2] >= 0));

/** Less than this on screen isn't an attempt at the question. */
const MIN = 500;
const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);
const rowsOf = (list: Timed[]): (Row & { a?: never })[] => list.flatMap((a) => a.detail.q.filter((r) => r[2] >= 0)) as Row[];

const NAME: Record<string, Bi> = { r: tr('Right', 'सही'), w: tr('Wrong', 'गलत'), s: tr('Skipped', 'छोड़ा') };
const ICON: Record<string, string> = { r: '✓', w: '✗', s: '–' };

export function totals(list: Timed[]) {
  const rows = rowsOf(list).filter((r) => r[2] >= MIN);
  return { seconds: list.reduce((s, a) => s + (a.detail.s || 0), 0), avg: mean(rows.map((r) => r[2])) };
}

/** One exam: pace against the exam's, and where the time goes. */
export function paceHtml(exam: string, list: Timed[], pace: number): string {
  const rows = rowsOf(list).filter((r) => r[2] >= MIN);
  if (!rows.length) return '';
  const groups = (['r', 'w', 's'] as const).map((v) => ({ v, ms: rows.filter((r) => r[1] === v).map((r) => r[2]) })).filter((g) => g.ms.length);
  const max = Math.max(pace * 1000, ...groups.map((g) => mean(g.ms)));
  const bars = groups
    .map((g) => {
      const m = mean(g.ms);
      return `<div class="pace-row"><span class="pace-n">${ICON[g.v]} ${bi(NAME[g.v])}</span><span class="pace-track"><i style="width:${(m / max) * 100}%"></i>${pace ? `<b class="pace-mark" style="left:${((pace * 1000) / max) * 100}%"></b>` : ''}</span><span class="pace-v">${secs(m)}</span></div>`;
    })
    .join('');
  let quad = '';
  if (pace) {
    const cnt = (v: string, slow: boolean) => rows.filter((r) => r[1] === v && r[2] > pace * 1000 === slow).length;
    const cell = (v: string, slow: boolean, t: Bi, d: Bi) => `<div class="quad"><span class="quad-n">${cnt(v, slow)}</span><strong>${bi(t)}</strong><span class="muted small">${bi(d)}</span></div>`;
    quad = `<div class="quads">${cell('r', false, tr('Fast and right', 'तेज़ और सही'), tr('Solid. Keep it warm.', 'मज़बूत। बनाए रखें।'))}${cell('r', true, tr('Slow and right', 'धीमा पर सही'), tr('You know it. Practise for speed.', 'आता है। गति का अभ्यास करें।'))}${cell('w', false, tr('Fast and wrong', 'तेज़ पर गलत'), tr('Rushing or guessing. Read again.', 'जल्दबाज़ी या अंदाज़ा। फिर पढ़ें।'))}${cell('w', true, tr('Slow and wrong', 'धीमा और गलत'), tr('Learn this topic again first.', 'पहले यह टॉपिक दोबारा पढ़ें।'))}</div>`;
  }
  return `<article class="panel"><h3 class="h-sm">${bi(examName(exam))}</h3>
    <p class="muted small">${bi(pace ? tr(`Average time per question. The line marks the exam's own pace, ${secs(pace, 's')} per question.`, `प्रति प्रश्न औसत समय। रेखा परीक्षा की गति दिखाती है: ${secs(pace, 's')} प्रति प्रश्न।`) : tr('Average time per question.', 'प्रति प्रश्न औसत समय।'))}</p>
    ${bars}${quad}</article>`;
}

export function topicTimeHtml(list: Timed[], topicBi: (exam: string, en: string) => Bi): string {
  const m = new Map<string, { exam: string; topic: string; ms: number[]; r: number; n: number }>();
  for (const a of list)
    for (const [, v, ms, k] of a.detail.q) {
      if (ms < MIN) continue;
      const key = `${a.exam}/${a.detail.k[k]}`;
      const x = m.get(key) ?? { exam: a.exam, topic: a.detail.k[k], ms: [], r: 0, n: 0 };
      x.ms.push(ms);
      x.n++;
      if (v === 'r') x.r++;
      m.set(key, x);
    }
  const rows = [...m.values()].filter((x) => x.n >= 2).sort((a, b) => mean(b.ms) - mean(a.ms)).slice(0, 25);
  if (!rows.length) return `<p class="muted">${bi(tr('Answer a few more questions to see this.', 'यह देखने के लिए कुछ और प्रश्न हल करें।'))}</p>`;
  return `<div class="table-wrap"><table class="data"><thead><tr><th>${bi(tr('Topic', 'टॉपिक'))}</th><th class="num">${bi(tr('Questions', 'प्रश्न'))}</th><th class="num">${bi(tr('Right', 'सही'))}</th><th class="num">${bi(tr('Avg time', 'औसत समय'))}</th></tr></thead><tbody>${rows
    .map((x) => `<tr><td>${bi(topicBi(x.exam, x.topic))}<span class="muted small att-exam">${bi(examName(x.exam))}</span></td><td class="num">${x.n}</td><td class="num">${pct(x.r, x.n)}%</td><td class="num">${secs(mean(x.ms))}</td></tr>`)
    .join('')}</tbody></table></div>`;
}

/** Minutes practised on each of the last 14 days. */
export function dailyHtml(list: Timed[]): string {
  const key = (d: Date) => `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
  const by = new Map<string, number>();
  for (const a of list) {
    const k = key(new Date(a.created_at * 1000));
    by.set(k, (by.get(k) ?? 0) + (a.detail.s || 0));
  }
  const days = Array.from({ length: 14 }, (_, i) => {
    const d = new Date();
    d.setDate(d.getDate() - 13 + i);
    return { d, s: by.get(key(d)) ?? 0 };
  });
  const max = Math.max(60, ...days.map((x) => x.s));
  return `<div class="cols" role="img" aria-label="Minutes practised on each of the last 14 days">${days
    .map((x, i) => {
      const t = `${x.d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}: ${x.s ? secs(x.s, 's') : '0'}`;
      return `<div class="col" data-tip="${esc(t)}" tabindex="0" aria-label="${esc(t)}"><i style="height:${(x.s / max) * 100}%"></i><span>${i % 3 === 1 ? x.d.getDate() : ''}</span></div>`;
    })
    .join('')}</div>`;
}

/** Text of the questions in an attempt, through the normal (gated) endpoints. */
async function questionsFor(a: Timed): Promise<Map<string, Question>> {
  const out = new Map<string, Question>();
  if (isTopicPaper(a.paper)) {
    for (const topic of a.detail.k) {
      for (let offset = 0; offset < 500; offset += 50) {
        const r = await api<{ items: Question[]; available: number }>(`/api/practice/${a.exam}/questions?${new URLSearchParams({ topic, limit: '50', offset: String(offset) })}`);
        r.items.forEach((q) => out.set(q.id, q));
        if (offset + 50 >= r.available) break;
      }
    }
  } else {
    const p = await api<{ sections: { questions: Question[] }[] }>(`/api/papers/${a.exam}/${a.paper}`);
    p.sections.forEach((s) => s.questions.forEach((q) => out.set(q.qid ?? q.id, q)));
  }
  return out;
}

export function wireQuestions(box: HTMLElement, list: Timed[], name: (a: MyAttempt) => Bi, topicBi: (exam: string, en: string) => Bi, paceOf: (exam: string) => number) {
  const root = box.querySelector<HTMLElement>('[data-qview]');
  if (!root) return;
  const pick = root.querySelector<HTMLSelectElement>('select')!;
  const body = root.querySelector<HTMLElement>('[data-qbody]')!;
  const cache = new Map<number, Promise<Map<string, Question>>>();
  let filter = 'all';

  function draw() {
    const a = list.find((x) => x.id === Number(pick.value)) ?? list[0];
    const pace = a.detail.t || paceOf(a.exam);
    const rows = a.detail.q.map((r, i) => ({ r, n: i + 1 }));
    const times = rows.map((x) => x.r[2]);
    // One very long pause shouldn't flatten every other bar.
    const sorted = [...times].sort((x, y) => x - y);
    const cap = Math.max(pace * 2000, sorted[Math.floor(sorted.length * 0.95)] || 0, 1000);
    const on = times.filter((t) => t > 0);
    const slow = pace ? on.filter((t) => t > pace * 1000).length : 0;
    const shown = rows.filter((x) => (filter === 'all' ? true : filter === 'slow' ? pace > 0 && x.r[2] > pace * 1000 : x.r[1] === filter));
    body.innerHTML = `
      <p class="muted small">${bi(tr(`Score ${num(a.score)}/${num(a.total)} · total ${secs(a.detail.s, 's')} · average ${secs(mean(on))}${pace ? ` · ${slow} slower than exam pace (${secs(pace, 's')})` : ''}`, `अंक ${num(a.score)}/${num(a.total)} · कुल ${secs(a.detail.s, 's')} · औसत ${secs(mean(on))}${pace ? ` · परीक्षा की गति (${secs(pace, 's')}) से धीमे: ${slow}` : ''}`))}</p>
      <p class="q-legend small">${(['r', 'w', 's'] as const).map((v) => `<span><i class="qv-${v}"></i>${ICON[v]} ${bi(NAME[v])}</span>`).join('')}${pace ? `<span><i class="q-pace-key"></i>${bi(tr('Exam pace', 'परीक्षा की गति'))}</span>` : ''}</p>
      <div class="q-chart-wrap"><div class="q-chart">${pace ? `<b class="q-pace" style="bottom:${Math.min(100, ((pace * 1000) / cap) * 100)}%"></b>` : ''}${rows
        .map((x) => `<button type="button" class="q-col" data-q="${x.n}" data-tip="${esc(`Q${x.n}: ${NAME[x.r[1]].en}, ${x.r[2] >= 0 ? secs(x.r[2]) : 'not timed'}`)}" aria-label="${esc(`Question ${x.n}, ${NAME[x.r[1]].en}, ${x.r[2] >= 0 ? secs(x.r[2]) : 'not timed'}`)}"><i class="qv-${x.r[1]}" style="height:${Math.max(2, Math.min(100, (Math.max(0, x.r[2]) / cap) * 100))}%"></i></button>`)
        .join('')}</div></div>
      <div class="seg" role="group" aria-label="Filter">${([['all', tr('All', 'सभी')], ['w', NAME.w], ['s', NAME.s], ['slow', tr('Slow', 'धीमे')], ['r', NAME.r]] as [string, Bi][]).map(([k, t]) => `<button type="button" class="seg-b" data-flt="${k}" aria-pressed="${filter === k}">${bi(t)}</button>`).join('')}</div>
      <div class="table-wrap q-table"><table class="data"><thead><tr><th>#</th><th>${bi(tr('Topic', 'टॉपिक'))}</th><th>${bi(tr('Result', 'परिणाम'))}</th><th class="num">${bi(tr('Time', 'समय'))}</th><th></th></tr></thead><tbody>${shown
        .map((x) => `<tr id="q-row-${x.n}"><td>${x.n}</td><td>${bi(topicBi(a.exam, a.detail.k[x.r[3]]))}</td><td class="nowrap">${ICON[x.r[1]]} ${bi(NAME[x.r[1]])}</td><td class="num nowrap">${x.r[2] >= 0 ? secs(x.r[2]) : '–'}</td><td><button type="button" class="btn btn-quiet" data-show="${x.n}" aria-expanded="false">${bi(tr('Question', 'प्रश्न'))}</button></td></tr>`)
        .join('')}</tbody></table></div>`;
  }

  async function reveal(n: number) {
    const a = list.find((x) => x.id === Number(pick.value)) ?? list[0];
    let row = body.querySelector<HTMLElement>(`#q-row-${n}`);
    if (!row) {
      filter = 'all';
      draw();
      row = body.querySelector<HTMLElement>(`#q-row-${n}`)!;
    }
    const btn = row.querySelector<HTMLElement>('[data-show]')!;
    const open = row.nextElementSibling as HTMLElement | null;
    if (open?.classList.contains('q-open')) {
      open.remove();
      btn.setAttribute('aria-expanded', 'false');
      return;
    }
    const tr_ = document.createElement('tr');
    tr_.className = 'q-open';
    tr_.innerHTML = `<td colspan="5"><p class="muted">…</p></td>`;
    row.after(tr_);
    btn.setAttribute('aria-expanded', 'true');
    row.scrollIntoView({ block: 'nearest' });
    try {
      if (!cache.has(a.id)) cache.set(a.id, questionsFor(a));
      const q = (await cache.get(a.id)!).get(a.detail.q[n - 1][0]);
      tr_.firstElementChild!.innerHTML = q
        ? `<div class="q-text">${bi(q.text, 'p')}</div>${optionList(q, null, true)}<div class="expl"><strong>${bi(tr('Explanation', 'व्याख्या'))}:</strong> ${bi(q.explanation)}</div>`
        : `<p class="muted">${bi(tr('This question has been updated or removed since.', 'यह प्रश्न बाद में बदला या हटाया गया है।'))}</p>`;
    } catch {
      cache.delete(a.id);
      tr_.firstElementChild!.innerHTML = `<p class="muted">${bi(tr('This question could not be loaded. It may need an active pack.', 'यह प्रश्न लोड नहीं हो सका। शायद सक्रिय पैक चाहिए।'))}</p>`;
    }
  }

  pick.innerHTML = list.slice(0, 60).map((a) => `<option value="${a.id}">${esc(dateBi(a.created_at).en)} · ${esc(examName(a.exam).en)} · ${esc(name(a).en)}</option>`).join('');
  pick.addEventListener('change', () => {
    filter = 'all';
    draw();
  });
  body.addEventListener('click', (e) => {
    const t = e.target as HTMLElement;
    const f = t.closest<HTMLElement>('[data-flt]');
    if (f) {
      filter = f.dataset.flt!;
      return draw();
    }
    const s = t.closest<HTMLElement>('[data-show],[data-q]');
    if (s) void reveal(Number(s.dataset.show ?? s.dataset.q));
  });
  draw();
}

/** One tooltip for every mark with data-tip (mouse and keyboard). */
export function wireTips(box: HTMLElement) {
  const tip = document.createElement('div');
  tip.className = 'viz-tip';
  tip.hidden = true;
  document.body.append(tip);
  const show = (e: Event) => {
    const t = (e.target as HTMLElement).closest?.<HTMLElement>('[data-tip]');
    if (!t) {
      tip.hidden = true;
      return;
    }
    tip.textContent = t.dataset.tip!;
    tip.hidden = false;
    const r = t.getBoundingClientRect();
    tip.style.left = `${Math.min(innerWidth - tip.offsetWidth - 8, Math.max(8, r.left + r.width / 2 - tip.offsetWidth / 2))}px`;
    tip.style.top = `${Math.max(8, r.top - tip.offsetHeight - 6)}px`;
  };
  box.addEventListener('pointerover', show);
  box.addEventListener('focusin', show);
  box.addEventListener('pointerleave', () => (tip.hidden = true));
  box.addEventListener('focusout', () => (tip.hidden = true));
  addEventListener('scroll', () => (tip.hidden = true), { passive: true });
}
