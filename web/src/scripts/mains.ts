// Mains: written papers. One question at a time, written on paper by the student;
// then the model answer and a checklist to mark it themselves. Nothing is graded
// by us, and notes and marks stay on this device.
import { bi, esc, fmtTime, load, save, tr, type Bi } from './paper.ts';

export interface MainsQuestion {
  id: string;
  type: 'very-short' | 'short' | 'long' | 'case' | 'essay' | 'writing' | 'grammar';
  marks: number;
  words?: number;
  topic?: Bi;
  text: Bi;
  answer: Bi;
  /** What an examiner would look for. */
  points: Bi[];
}
export interface MainsPaper {
  id: string;
  exam: string;
  title: Bi;
  kind: 'mains';
  duration_minutes: number;
  marks: number;
  note?: Bi;
  sections: { id: string; name: Bi; questions: MainsQuestion[] }[];
}
interface Run {
  pos: number;
  endsAt: number | null;
  seen: Record<string, boolean>;
  got: Record<string, number>;
  ticks: Record<string, number[]>;
}

const TYPE: Record<MainsQuestion['type'], Bi> = {
  'very-short': tr('Very short answer', 'अति लघु उत्तर'),
  short: tr('Short answer', 'लघु उत्तर'),
  long: tr('Long answer', 'दीर्घ उत्तर'),
  case: tr('Case study', 'केस स्टडी'),
  essay: tr('Essay', 'निबंध'),
  writing: tr('Writing task', 'लेखन'),
  grammar: tr('Language', 'भाषा'),
};
const para = (s: string) =>
  esc(s)
    .split(/\n{2,}/)
    .map((p) => `<p>${p.replace(/\n/g, '<br>')}</p>`)
    .join('');
const two = (t: Bi) => (t.en === t.hi ? `<div lang="hi">${para(t.hi)}</div>` : `<div class="l-en" lang="en">${para(t.en)}</div><div class="l-hi" lang="hi">${para(t.hi)}</div>`);
const n = (x: number) => String(Math.round(x * 100) / 100);

export function isMains(p: unknown): p is MainsPaper {
  const m = p as MainsPaper | null;
  return !!m && m.kind === 'mains' && Array.isArray(m.sections) && m.sections.every((s) => Array.isArray(s.questions) && s.questions.every((q) => q.text && q.answer && Array.isArray(q.points)));
}

export function mountMains(root: HTMLElement, paper: MainsPaper, o: { examHref: string }) {
  const list = paper.sections.flatMap((s) => s.questions.map((q) => ({ q, s })));
  const KEY = `pq-mains:${paper.exam}/${paper.id}`;
  const run: Run = { pos: 0, endsAt: null, seen: {}, got: {}, ticks: {}, ...(load<Partial<Run>>(KEY) ?? {}) };
  if (!list[run.pos]) run.pos = 0;
  const keep = () => save(KEY, run);
  let view: 'list' | 'q' = 'list';
  let tick = 0;

  root.className = 'mains-app';
  root.innerHTML = `<header class="cbt-bar glass-bar">
      <a class="cbt-exit" href="${esc(o.examHref)}" aria-label="Exit" data-label-en="Exit" data-label-hi="बाहर निकलें"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M19 12H5M11 6l-6 6 6 6"/></svg></a>
      <span class="cbt-title">${bi(paper.title)}</span>
      <span class="cbt-timer" data-timer hidden></span>
      <button class="chip" type="button" data-lang-toggle><span class="l-en" lang="hi">हिन्दी</span><span class="l-hi" lang="en">English</span></button>
    </header>
    <div class="container narrow page-pad" data-body></div>`;
  const body = root.querySelector<HTMLElement>('[data-body]')!;
  const timer = root.querySelector<HTMLElement>('[data-timer]')!;

  function clock() {
    clearInterval(tick);
    const step = () => {
      const left = run.endsAt ? Math.max(0, Math.round((run.endsAt - Date.now()) / 1000)) : 0;
      timer.hidden = !run.endsAt;
      timer.textContent = run.endsAt ? fmtTime(left) : '';
      if (run.endsAt && !left) clearInterval(tick);
    };
    step();
    if (run.endsAt) tick = window.setInterval(step, 1000);
  }

  function total() {
    const marked = list.filter(({ q }) => q.id in run.got);
    return { got: marked.reduce((s, { q }) => s + run.got[q.id], 0), of: marked.reduce((s, { q }) => s + q.marks, 0), k: marked.length };
  }

  function drawList() {
    view = 'list';
    const t = total();
    body.innerHTML = `<h1 class="h-md">${bi(paper.title)}</h1>
      <p class="muted">${bi(tr(`${list.length} questions · ${n(paper.marks)} marks · ${paper.duration_minutes} minutes`, `${list.length} प्रश्न · ${n(paper.marks)} अंक · ${paper.duration_minutes} मिनट`))}</p>
      <ol class="m-how">
        <li>${bi(tr('Write each answer on paper, within the word limit.', 'हर उत्तर शब्द सीमा में काग़ज़ पर लिखें।'))}</li>
        <li>${bi(tr('Open the model answer and compare.', 'आदर्श उत्तर खोलकर मिलाएं।'))}</li>
        <li>${bi(tr('Tick the points you covered and give yourself marks.', 'जो बिंदु लिखे हैं उन पर निशान लगाएं और खुद को अंक दें।'))}</li>
      </ol>
      ${paper.note ? `<p class="note">${bi(paper.note)}</p>` : ''}
      ${t.k ? `<p class="m-total"><strong>${n(t.got)} / ${n(t.of)}</strong> ${bi(tr(`your own marks for ${t.k} of ${list.length} questions`, `${list.length} में से ${t.k} प्रश्नों पर आपके अपने अंक`))}</p>` : ''}
      <div class="row-actions">
        <button class="btn btn-primary btn-lg" type="button" data-go="${run.pos}">${bi(Object.keys(run.seen).length ? tr('Continue', 'जारी रखें') : tr('Start writing', 'लिखना शुरू करें'))}</button>
        <button class="btn btn-lg" type="button" data-clock>${bi(run.endsAt ? tr('Stop timer', 'टाइमर बंद करें') : tr(`Start ${paper.duration_minutes}-minute timer`, `${paper.duration_minutes} मिनट का टाइमर`))}</button>
      </div>
      ${paper.sections
        .map(
          (s) => `<h2 class="h-sm m-sec">${bi(s.name)}</h2><ol class="m-list">${s.questions
            .map((q) => {
              const i = list.findIndex((x) => x.q === q);
              return `<li><button type="button" data-go="${i}"><span class="m-n">${i + 1}</span><span class="m-t">${bi({ en: esc(q.text.en), hi: esc(q.text.hi) })}</span><span class="m-k">${q.id in run.got ? `${n(run.got[q.id])}/` : ''}${n(q.marks)}</span></button></li>`;
            })
            .join('')}</ol>`,
        )
        .join('')}`;
  }

  function drawQ() {
    view = 'q';
    const { q, s } = list[run.pos];
    const open = !!run.seen[q.id];
    const ticks = run.ticks[q.id] ?? [];
    body.innerHTML = `<p class="eyebrow">${bi(s.name)}</p>
      <div class="m-meta"><span class="tag">${bi(TYPE[q.type] ?? TYPE.short)}</span><span class="tag">${bi(tr(`${n(q.marks)} marks`, `${n(q.marks)} अंक`))}</span>${q.words ? `<span class="tag">${bi(tr(`${q.words} words`, `${q.words} शब्द`))}</span>` : ''}</div>
      <h1 class="m-q" tabindex="-1"><span class="m-n">${run.pos + 1}.</span> ${two(q.text)}</h1>
      ${
        open
          ? `<section class="panel m-ans"><h2 class="h-sm">${bi(tr('Model answer', 'आदर्श उत्तर'))}</h2>${two(q.answer)}</section>
             <section class="panel m-self"><h2 class="h-sm">${bi(tr('Check your answer', 'अपना उत्तर जांचें'))}</h2>
               ${q.points.map((p, i) => `<label class="check"><input type="checkbox" data-tick="${i}" ${ticks.includes(i) ? 'checked' : ''} /><span>${bi({ en: esc(p.en), hi: esc(p.hi) })}</span></label>`).join('')}
               <label class="m-give"><span>${bi(tr(`Your marks out of ${n(q.marks)}`, `${n(q.marks)} में से आपके अंक`))}</span><input type="number" inputmode="decimal" min="0" max="${q.marks}" step="0.5" value="${q.id in run.got ? n(run.got[q.id]) : ''}" data-got /></label>
               <p class="muted small">${bi(tr('You mark this yourself. It is practice, not an official score.', 'यह अंक आप खुद देते हैं। यह अभ्यास है, आधिकारिक अंक नहीं।'))}</p>
             </section>`
          : `<button class="btn btn-primary btn-lg btn-block" type="button" data-show>${bi(tr('I have written it: show model answer', 'मैंने लिख लिया: आदर्श उत्तर दिखाएं'))}</button>`
      }
      <nav class="m-nav"><button class="btn" type="button" data-go="${run.pos - 1}" ${run.pos ? '' : 'disabled'}>${bi(tr('Previous', 'पिछला'))}</button><button class="btn btn-quiet" type="button" data-all>${bi(tr('All questions', 'सभी प्रश्न'))}</button><button class="btn" type="button" data-go="${run.pos + 1}" ${run.pos < list.length - 1 ? '' : 'disabled'}>${bi(tr('Next', 'अगला'))}</button></nav>`;
  }

  body.addEventListener('click', (e) => {
    const el = (e.target as HTMLElement).closest<HTMLElement>('button');
    if (!el) return;
    if (el.dataset.go !== undefined) {
      run.pos = Math.min(Math.max(Number(el.dataset.go) || 0, 0), list.length - 1);
      drawQ();
      window.scrollTo(0, 0);
      body.querySelector<HTMLElement>('.m-q')?.focus({ preventScroll: true });
    } else if ('show' in el.dataset) {
      run.seen[list[run.pos].q.id] = true;
      drawQ();
      body.querySelector('.m-ans')?.scrollIntoView({ block: 'start' });
    } else if ('all' in el.dataset) {
      drawList();
      window.scrollTo(0, 0);
    } else if ('clock' in el.dataset) {
      run.endsAt = run.endsAt ? null : Date.now() + paper.duration_minutes * 60000;
      clock();
      drawList();
    }
    keep();
  });
  body.addEventListener('change', (e) => {
    const el = e.target as HTMLInputElement;
    const { q } = list[run.pos];
    if (view !== 'q') return;
    if (el.dataset.tick !== undefined) {
      const set = new Set(run.ticks[q.id] ?? []);
      if (el.checked) set.add(Number(el.dataset.tick));
      else set.delete(Number(el.dataset.tick));
      run.ticks[q.id] = [...set];
    } else if ('got' in el.dataset) {
      const v = Number(el.value);
      if (el.value === '' || !Number.isFinite(v)) delete run.got[q.id];
      else run.got[q.id] = Math.min(Math.max(v, 0), q.marks);
      if (q.id in run.got) el.value = n(run.got[q.id]);
    }
    keep();
  });
  clock();
  drawList();
}
