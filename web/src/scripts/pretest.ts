// Before a free paper: buy a pack, or take the free mock and test yourself.
// Shown once per exam per visit, never to someone who already owns a pack or
// has a saved run to return to.
import { cachedUser, getToken, me } from './api.ts';
import { config, payNote, priceBi } from './config.ts';
import { bi, esc, load, tr, type PaperData } from './paper.ts';
import { wireBuyButtons } from './track.ts';

const BASE = import.meta.env.BASE_URL.replace(/\/+$/, '');
const inr = (n: number) => `₹${n.toLocaleString('en-IN')}`;

export async function needsChoice(paper: PaperData): Promise<boolean> {
  if (!paper.free) return false;
  try {
    if (sessionStorage.getItem(`pq-chose:${paper.exam}`)) return false;
  } catch {
    return false; // can't remember the answer: don't ask on every page
  }
  const id = `${paper.exam}/${paper.id}`;
  if ([`pq-practice:${id}`, `pq-run:test:${id}`, `pq-run:omr:${id}`].some((k) => load(k))) return false;
  if (cachedUser() || getToken()) {
    const u = await me();
    if (u && (u.role === 'admin' || u.passes.includes(paper.exam))) return false;
  }
  return true;
}

/** Resolves when the student picks the free paper in the mode this page opens. */
export function showChoice(root: HTMLElement, paper: PaperData, link: (m: 'practice' | 'test') => string, mode: string): Promise<void> {
  const c = config();
  const n = paper.sections.reduce((s, x) => s + x.questions.length, 0);
  const buy = (t: 'crash' | 'pass' | 'complete', cls: string) => {
    const i = c.tiers[t];
    return `<a class="btn btn-block btn-lg ${cls}" href="${BASE}/buy/?exam=${esc(paper.exam)}&tier=${t}&go=1" data-buy="${t}" data-exam="${esc(paper.exam)}" data-price="${i.price}">${bi(tr(`Buy now · ${priceBi(i).en}`, `अभी खरीदें · ${priceBi(i).hi}`))}</a>`;
  };
  const go = (m: 'practice' | 'test', cls: string, en: string, hi: string) =>
    `<a class="btn btn-block ${cls}" href="${esc(link(m))}" data-free="${m}">${bi(tr(en, hi))}</a>`;
  const top = paper.exam === 'mppsc' ? ('crash' as const) : c.noProbable.includes(paper.exam) ? ('pass' as const) : ('complete' as const);
  const { mocks, samples } = c.countsFor[paper.exam] ?? c.counts;
  root.innerHTML = `<div class="container page-pad pretest">
    <p class="eyebrow">${bi(c.exams[paper.exam] ?? tr(paper.exam, paper.exam))}</p>
    <h1 class="h-md">${bi(tr('How do you want to start?', 'आप कैसे शुरू करना चाहेंगे?'))}</h1>
    <div class="pretest-grid">
      <section class="panel buy-hero">
        <h2>${bi(tr('Prepare with everything', 'पूरी तैयारी, एक जगह'))}</h2>
        <p>${bi(tr(`${mocks} full mocks, ${samples} revision papers, every practice question and a day-by-day plan. Know what to study each day, and see your score move.`, `${mocks} फ़ुल मॉक, ${samples} रिवीज़न पेपर, सभी अभ्यास प्रश्न और रोज़ की योजना। हर दिन क्या पढ़ना है पता हो, और स्कोर बढ़ता दिखे।`))}</p>
        <div class="stack">${buy(top, 'btn-primary buy-btn buy-cta')}<a class="btn btn-block" href="${BASE}/pricing/?exam=${esc(paper.exam)}">${bi(tr(`All packs, from ${inr(c.tiers[top === 'crash' ? 'crash' : 'fast2'].price)}`, `सभी पैक, ${inr(c.tiers[top === 'crash' ? 'crash' : 'fast2'].price)} से`))}</a></div>
        <p class="buy-assure small">${bi(payNote(c.tiers[top]))}</p>
      </section>
      <section class="panel try-tile">
        <h2 class="h-sm">${bi(tr('Not sure? Test yourself free', 'तय नहीं? पहले मुफ़्त में परखें'))}</h2>
        <p class="muted small">${bi(tr(`${n} questions, ${paper.duration_minutes} minutes. No sign-up.`, `${n} प्रश्न, ${paper.duration_minutes} मिनट। साइन-अप नहीं।`))}</p>
        <div class="stack">${go('test', '', 'Take the free mock', 'मुफ़्त मॉक दें')}${go('practice', 'btn-quiet', 'Practise with answers', 'उत्तरों के साथ अभ्यास')}</div>
      </section>
    </div>
  </div>`;
  wireBuyButtons(root);
  return new Promise((ok) => {
    for (const a of root.querySelectorAll<HTMLAnchorElement>('[data-free]')) {
      a.addEventListener('click', (e) => {
        try {
          sessionStorage.setItem(`pq-chose:${paper.exam}`, '1');
        } catch {
          /* ignore */
        }
        if (a.dataset.free !== mode) return; // the link opens the other mode
        e.preventDefault();
        ok();
      });
    }
  });
}
