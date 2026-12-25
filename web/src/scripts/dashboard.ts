// /dashboard/?exam=&tab=&sub= : everything the signed-in student has bought.
// Sections follow the packs (api.ts unlocks, enforced by the server): a section
// the student hasn't paid for isn't there at all, and nothing here sells.
import { api, ApiError, dashHref, fetchMe, unlocks, type DashTab, type Me } from './api.ts';
import { config, type TierId } from './config.ts';
import { initPrefs } from './prefs.ts';
import { BASE, bi, durationBi, errorPanel, esc, examName, groupNote, GROUPS, groupName, groupOf, myAttempts, paperTitle, pricingHref, scoreLine, signInHref, tr, type Bi, type ListedPaper, type MyAttempt } from './study.ts';

const PLAN_TIERS = ['crash', 'fast2', 'pass', 'complete', 'tre-ctet', 'tre-stet', 'prelims-mains', 'uptet-mock', 'uptet-full'];
const TAB: Record<DashTab, Bi> = {
  papers: tr('Papers', 'प्रश्नपत्र'),
  mocks: tr('Mock tests', 'मॉक टेस्ट'),
  mains: tr('Mains', 'मुख्य परीक्षा'),
  practice: tr('Topic practice', 'विषयवार अभ्यास'),
  plan: tr('Study plan', 'अध्ययन योजना'),
  progress: tr('Progress', 'प्रगति'),
};
type Sub = 'pyq' | 'sample' | 'probable' | 'trend';
const SUB: Record<Sub, Bi> = {
  pyq: tr('PYQ', 'पीवाईक्यू'),
  sample: tr('Revision papers', 'रिवीज़न पेपर'),
  probable: tr('Most-probable', 'संभावित'),
  trend: tr('Chapter trends', 'अध्यायवार ट्रेंड'),
};

export async function initDashboard() {
  const root = document.querySelector<HTMLElement>('[data-dash]');
  if (!root) return;
  const $ = <T extends HTMLElement = HTMLElement>(s: string) => root.querySelector<T>(s)!;
  const state = $('[data-dash-state]');
  const pane = $('[data-dash-pane]');
  const tabsEl = $('[data-dash-tabs]');
  const pick = $<HTMLSelectElement>('[data-dash-exam]');
  const say = (html: string) => {
    state.innerHTML = html;
    initPrefs(state);
  };

  // fetchMe throws, so a network failure doesn't look like being signed out.
  let user: Me;
  try {
    user = await fetchMe();
  } catch (e) {
    if (e instanceof ApiError && (e.status === 401 || e.status === 403)) return location.replace(signInHref());
    return say(errorPanel(e));
  }

  const admin = user.role === 'admin';
  const all = Object.keys(config().exams);
  const exams = all.filter((e) => admin || (user.packs ?? []).some((p) => p.exam === e));
  if (!exams.length) {
    return say(
      `<div class="panel"><h1 class="h-md">${bi(tr('No packs yet', 'अभी कोई पैक नहीं'))}</h1><p class="muted">${bi(tr('Your exam opens here as soon as the payment is confirmed.', 'भुगतान की पुष्टि होते ही आपकी परीक्षा यहां खुलेगी।'))}</p><div class="row-actions"><a class="btn btn-primary" href="${pricingHref()}">${bi(tr('See packs', 'पैक देखें'))}</a></div></div>`,
    );
  }

  const qs = new URLSearchParams(location.search);
  let last = '';
  try {
    last = localStorage.getItem('pq-dash-exam') ?? '';
  } catch {
    /* ignore */
  }
  const asked = qs.get('exam') ?? '';
  let exam = exams.includes(asked) ? asked : exams.includes(last) ? last : exams[0];
  let tab = (qs.get('tab') ?? '') as DashTab;
  let sub = (qs.get('sub') ?? '') as Sub;
  /** Guards against a slow pane filling in after the student has moved on. */
  let turn = 0;
  const papers = new Map<string, Promise<ListedPaper[]>>();
  const getPapers = (e: string) => {
    if (!papers.has(e)) {
      const p = api<ListedPaper[]>(`/api/papers/${e}`);
      p.catch(() => papers.delete(e));
      papers.set(e, p);
    }
    return papers.get(e)!;
  };

  const tiersOf = (e: string) => (user.packs ?? []).filter((p) => p.exam === e).map((p) => p.tier);
  const subsOf = (e: string) => (Object.keys(SUB) as Sub[]).filter((k) => unlocks(user, e, k) && !(k === 'probable' && config().noProbable.includes(e)));
  const tabsOf = (e: string) =>
    (Object.keys(TAB) as DashTab[]).filter((t) =>
      t === 'papers'
        ? subsOf(e).length
        : t === 'mocks'
          ? unlocks(user, e, 'mock')
          : t === 'mains'
            ? e === 'mppsc' && unlocks(user, e, 'mains')
          : t === 'practice'
            ? unlocks(user, e, 'practice')
            : t === 'plan'
              ? admin || tiersOf(e).some((x) => PLAN_TIERS.includes(x))
              : true,
    );

  function card(p: ListedPaper, attempts: MyAttempt[]): string {
    const play = (m: string) => `${BASE}/play/?exam=${exam}&paper=${encodeURIComponent(p.id)}&mode=${m}`;
    const d = durationBi(Number(p.duration_minutes) || 0);
    const n = Number(p.questions) || 0;
    if (p.kind === 'mains') return `<li class="panel"><h2>${bi(paperTitle(p))}</h2><p class="muted small">${bi(tr(`${n} questions · ${d.en}`, `${n} प्रश्न · ${d.hi}`))}</p><div class="row-actions"><a class="btn btn-primary" href="${play('mains')}">${bi(tr('Open paper', 'प्रश्नपत्र खोलें'))}</a></div></li>`;
    return `<li class="panel"><h2>${bi(paperTitle(p))}</h2><p class="muted small">${bi(tr(`${n} questions · ${d.en}`, `${n} प्रश्न · ${d.hi}`))}</p>${scoreLine(attempts, p.id)}
      <div class="row-actions"><a class="btn btn-primary" href="${play('test')}">${bi(tr('Start', 'शुरू करें'))}</a><a class="btn" href="${play('practice')}">${bi(tr('Practise', 'अभ्यास'))}</a><a class="btn btn-quiet" href="${play('booklet')}">${bi(tr('Print', 'प्रिंट'))}</a></div></li>`;
  }

  async function list(box: HTMLElement, ...kinds: string[]) {
    const [ps, at] = await Promise.all([getPapers(exam), myAttempts(exam).catch(() => null)]);
    const mine = ps.filter((p) => kinds.includes(p.kind) && !p.free && /^[a-z0-9-]+$/.test(p.id));
    box.innerHTML = mine.length
      ? Object.keys(GROUPS)
          .map((g) => [g, mine.filter((p) => groupOf(p) === g)] as const)
          .filter(([, ps]) => ps.length)
          .map(([g, ps], _, all) => `${all.length > 1 ? `<h2 class="h-sm dash-group">${bi(groupName(exam, g))}</h2>${groupNote(exam, g) ? `<p class="muted small">${bi(groupNote(exam, g)!)}</p>` : ''}` : ''}<ul class="dash-list">${ps.map((p) => card(p, at ?? [])).join('')}</ul>`)
          .join('')
      : `<p class="muted">${bi(tr('Nothing here yet.', 'अभी यहां कुछ नहीं है।'))}</p>`;
  }

  async function show(focus = false) {
    const my = ++turn;
    const tabs = tabsOf(exam);
    // Links from a plan without full topic practice come back to the plan.
    if (tab === 'practice' && !tabs.includes(tab)) tab = 'plan';
    if (!tabs.includes(tab)) tab = tabs[0];
    const subs = subsOf(exam);
    if (!subs.includes(sub)) sub = subs[0];
    const subject = tab === 'practice' ? new URLSearchParams(location.search).get('subject') : null;
    history.replaceState(null, '', dashHref(exam, tab, { ...(tab === 'papers' ? { sub } : {}), ...(subject ? { subject } : {}) }));
    try {
      localStorage.setItem('pq-dash-exam', exam);
    } catch {
      /* ignore */
    }

    const names = config().tiers;
    $('[data-dash-packs]').innerHTML = tiersOf(exam)
      .map((t) => `<span class="tag tag-ok">${bi(names[t as TierId]?.name ?? { en: esc(t), hi: esc(t) })}</span>`)
      .join('');
    tabsEl.innerHTML = tabs
      .map((t) => `<button class="dash-tab" type="button" role="tab" id="dash-tab-${t}" aria-controls="dash-pane" aria-selected="${t === tab}" tabindex="${t === tab ? 0 : -1}" data-tab="${t}">${bi(TAB[t])}</button>`)
      .join('');
    const on = tabsEl.querySelector<HTMLElement>('[aria-selected="true"]');
    if (on) {
      if (focus) on.focus({ preventScroll: true });
    }
    pane.setAttribute('aria-labelledby', `dash-tab-${tab}`);
    pane.innerHTML = `<h1>${bi(TAB[tab])}</h1>${
      tab === 'papers' && subs.length > 1
        ? `<div class="seg" role="group">${subs.map((k) => `<button type="button" class="seg-b" aria-pressed="${k === sub}" data-sub="${k}">${bi(SUB[k])}</button>`).join('')}</div>`
        : ''
    }${tab === 'papers' && sub === 'probable' ? `<p class="muted small">${bi(config().basis)}</p>` : ''}`;
    // A fresh element per view: an old view's listeners and late results die with it.
    const box = document.createElement('div');
    box.dataset.exam = exam;
    box.innerHTML = `<p class="muted">${bi(tr('Loading…', 'लोड हो रहा है…'))}</p>`;
    pane.append(box);
    try {
      if (tab === 'mocks') await list(box, 'mock', 'topic');
      else if (tab === 'mains') await list(box, 'mains');
      else if (tab === 'papers') {
        if (sub === 'pyq') await (await import('./pyqpage.ts')).initPyq(box);
        else if (sub === 'trend') await (await import('./trendpage.ts')).initTrend(box);
        else await list(box, sub);
      } else if (tab === 'practice') await (await import('./topics.ts')).initTopics(box);
      else if (tab === 'plan') await (await import('./planpage.ts')).initPlan(box);
      else await (await import('./progress.ts')).initProgress(box, exam);
    } catch (e) {
      if (my === turn) box.innerHTML = errorPanel(e);
    }
    if (my === turn) initPrefs(pane);
  }

  $('[data-dash-name]').textContent = user.name;
  pick.innerHTML = exams.map((e) => `<option value="${esc(e)}">${esc(document.documentElement.dataset.ui === 'hi' ? examName(e).hi : examName(e).en)}</option>`).join('');
  pick.value = exam;
  document.addEventListener('pq:ui', () => {
    for (const o of pick.options) o.textContent = document.documentElement.dataset.ui === 'hi' ? examName(o.value).hi : examName(o.value).en;
  });
  pick.addEventListener('change', () => {
    exam = pick.value;
    void show();
  });
  tabsEl.addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest<HTMLElement>('[data-tab]');
    if (!b) return;
    tab = b.dataset.tab as DashTab;
    void show(true);
  });
  tabsEl.addEventListener('keydown', (e) => {
    const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
    if (!step) return;
    e.preventDefault();
    const tabs = tabsOf(exam);
    tab = tabs[(tabs.indexOf(tab) + step + tabs.length) % tabs.length];
    void show(true);
  });
  pane.addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest<HTMLElement>('[data-sub]');
    if (!b) return;
    sub = b.dataset.sub as Sub;
    void show().then(() => pane.querySelector<HTMLElement>(`[data-sub="${sub}"]`)?.focus());
  });

  state.hidden = true;
  $('[data-dash-head]').hidden = false;
  $('[data-dash-body]').hidden = false;
  await show();
}
