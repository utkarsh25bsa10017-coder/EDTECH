// /<exam>/plan/: day-by-day study plan from GET /api/plan/{exam}; ticks and the
// start date are saved to the account.
import { dashHref } from './api.ts';
import { config, leadOf, priceBi, type TierId } from './config.ts';
import { initPrefs } from './prefs.ts';
import { api, ApiError, BASE, bi, errorPanel, esc, sessionHref, signInHref, tr, type Bi } from './study.ts';

interface Task {
  kind: 'topic' | 'paper' | 'pyq' | 'revise' | 'review';
  key: string;
  subject?: Bi;
  topics?: Bi[];
  offset?: number;
  questions?: number;
  id?: string;
  title?: Bi;
  free?: boolean;
  minutes?: number;
  solved?: boolean;
}
interface Plan {
  exam: string;
  weeks: number;
  /** Set when the plan runs up to a fixed exam day (MPPSC, UPTET). */
  exam_day?: string | null;
  start: string | null;
  done: string[];
  plan: Task[][][];
}

const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const day = (start: string, n: number) => {
  const [y, m, d] = start.split('-').map(Number);
  return new Date(y, m - 1, d + n);
};

/** UPTET: what the student takes (server/src/plan.rs `Take`), remembered on this device. */
interface Take {
  paper: string;
  lang: string;
}
const TAKE = 'pq-uptet-take';
function savedTake(): Take {
  try {
    return { paper: '', lang: 'en', ...(JSON.parse(localStorage.getItem(TAKE) || '{}') as Partial<Take>) };
  } catch {
    return { paper: '', lang: 'en' };
  }
}
function saveTake(t: Take) {
  try {
    localStorage.setItem(TAKE, JSON.stringify(t));
  } catch {
    /* private mode: asked again next time */
  }
}
/** Options in one language: a select can't switch text with the page language. */
function pickers(t: Take): string {
  const pick = (k: keyof Take, name: Bi, opts: [string, string][]) =>
    `<label class="field"><span>${bi(name)}</span><select data-take="${k}">${opts.map(([v, l]) => `<option value="${v}" ${t[k] === v ? 'selected' : ''}>${l}</option>`).join('')}</select></label>`;
  return (
    pick('paper', tr('Your paper', 'आपका प्रश्नपत्र'), [
      ['', 'Paper I + II · प्रश्नपत्र I + II'],
      ['1', 'Paper I · प्रश्नपत्र I'],
      ['2m', 'Paper II: Maths and Science · गणित एवं विज्ञान'],
      ['2s', 'Paper II: Social Studies · सामाजिक अध्ययन'],
    ]) +
    pick('lang', tr('Language II', 'भाषा II'), [
      ['en', 'English · अंग्रेज़ी'],
      ['sa', 'Sanskrit · संस्कृत'],
      ['ur', 'Urdu · उर्दू'],
    ])
  );
}

export async function initPlan(box = document.querySelector<HTMLElement>('[data-plan]')) {
  if (!box) return;
  const exam = box.dataset.exam!;
  let take = savedTake();
  let p: Plan;
  try {
    p = await api<Plan>(`/api/plan/${exam}${exam === 'uptet' ? `?${new URLSearchParams({ ...take })}` : ''}`);
  } catch (e) {
    const s = e instanceof ApiError ? e.status : 0;
    const tiers = config().tiers;
    const mp = exam === 'mppsc';
    const up = exam === 'uptet';
    const buy = (t: TierId) => `<a class="btn ${t === leadOf(exam) ? 'btn-primary' : ''}" href="${BASE}/buy/?exam=${exam}&tier=${t}&go=1">${bi(tiers[t].name)} · ${bi(priceBi(tiers[t]))}</a>`;
    box.innerHTML =
      s === 401 || s === 402
        ? `<div class="panel"><p>${bi(mp ? tr('A day-by-day plan up to 7 February with a tick list: full tests, unit tests and topic practice. It comes with the Crash Pack.', '7 फ़रवरी तक रोज़ की योजना, टिक सूची के साथ: फ़ुल टेस्ट, इकाई टेस्ट और विषयवार अभ्यास। क्रैश पैक के साथ मिलती है।') : up ? tr('A day-by-day plan up to 26 February with a tick list, for the paper and language you take. It comes with both UPTET packs.', '26 फ़रवरी तक रोज़ की योजना, टिक सूची के साथ, आपके प्रश्नपत्र और भाषा के अनुसार। दोनों यूपीटीईटी पैक के साथ मिलती है।') : tr('A day-by-day plan with a tick list: topic practice, mocks and previous-year papers. It comes with the 2-month and 3-month fast-tracks and the bundles.', 'रोज़ की योजना, टिक सूची के साथ: विषयवार अभ्यास, मॉक और पिछले वर्षों के प्रश्नपत्र। 2 और 3 महीने के फ़ास्ट-ट्रैक और बंडलों के साथ मिलती है।'))}</p><div class="row-actions">${mp ? buy('crash') : up ? `${buy('uptet-full')}${buy('uptet-mock')}` : `${buy('complete')}${buy('pass')}${buy('fast2')}`}${s === 401 ? `<a class="btn btn-quiet" href="${esc(signInHref())}">${bi(tr('Sign in', 'साइन इन करें'))}</a>` : ''}</div></div>`
        : errorPanel(e);
    return initPrefs(box);
  }
  const done = new Set(p.done);
  let start = p.start ?? iso(new Date());
  const all = p.plan.flat(2);
  let failed = false;
  let timer = 0;
  const save = () => {
    clearTimeout(timer);
    timer = window.setTimeout(async () => {
      try {
        await api(`/api/plan/${exam}`, { body: { start, done: [...done] } });
        failed = false;
      } catch {
        failed = true;
      }
      box.querySelector<HTMLElement>('[data-save-err]')!.hidden = !failed;
    }, 500);
  };

  function label(t: Task): { text: Bi; href: string } {
    if (t.kind === 'topic')
      return {
        text: {
          en: `${t.subject!.en}: ${t.questions} ${t.questions === 1 ? 'question' : 'questions'} on ${t.topics!.map((x) => x.en).join(', ')}`,
          hi: `${t.subject!.hi}: ${t.questions} प्रश्न (${t.topics!.map((x) => x.hi).join(', ')})`,
        },
        href: sessionHref(exam, { subject: t.subject!.en, offset: t.offset, n: t.questions! > 10 ? t.questions : undefined }),
      };
    if (t.kind === 'paper')
      return {
        text: { en: `Timed paper: ${t.title!.en} (${t.minutes} min)`, hi: `समयबद्ध प्रश्नपत्र: ${t.title!.hi} (${t.minutes} मिनट)` },
        href: t.free ? `${BASE}/${exam}/${t.id}/test/` : `${BASE}/play/?exam=${exam}&paper=${encodeURIComponent(t.id!)}&mode=test`,
      };
    if (t.kind === 'pyq')
      return {
        text: { en: `${t.solved ? 'Solved past paper' : 'Past paper'}: ${t.title!.en}`, hi: `${t.solved ? 'हल पिछला प्रश्नपत्र' : 'पिछला प्रश्नपत्र'}: ${t.title!.hi}` },
        href: dashHref(exam, 'papers', { sub: 'pyq' }),
      };
    return t.kind === 'review'
      ? { text: tr('Review the week: redo every wrong answer', 'हफ़्ते की समीक्षा: हर गलत उत्तर दोबारा करें'), href: dashHref(exam, 'progress') }
      : { text: tr('Revise your weak topics', 'अपने कमज़ोर टॉपिक दोहराएं'), href: dashHref(exam, 'progress') };
  }

  const pctDone = () => Math.round((all.filter((t) => done.has(t.key)).length / (all.length || 1)) * 100);
  const today = Math.floor((Date.now() - day(start, 0).getTime()) / 86400000);
  const curWeek = Math.min(p.weeks - 1, Math.max(0, Math.floor(today / 7)));

  box.innerHTML = `<div class="panel plan-head">
      <p><strong>${bi(p.exam_day ? tr(`Plan up to the exam, ${day(p.exam_day, 0).toLocaleDateString('en-IN', { day: 'numeric', month: 'long' })}`, `परीक्षा (${day(p.exam_day, 0).toLocaleDateString('hi-IN', { day: 'numeric', month: 'long' })}) तक की योजना`) : exam === 'mppsc' || exam === 'uptet' ? tr(`${p.weeks}-week plan`, `${p.weeks} हफ़्ते की योजना`) : p.weeks === 8 ? tr('2-month plan', '2 महीने की योजना') : tr('3-month plan', '3 महीने की योजना'))}</strong> <span class="muted">${bi(tr(`${p.weeks} weeks, ${all.length} tasks`, `${p.weeks} हफ़्ते, ${all.length} काम`))}</span></p>
      <div class="plan-bar"><span class="meter" aria-hidden="true"><i data-meter></i></span><span data-pct></span></div>
      <label class="field"><span>${bi(tr('Start date', 'शुरू करने की तारीख'))}</span><input type="date" data-start value="${esc(start)}" /></label>
      ${exam === 'uptet' ? pickers(take) : ''}
      <p class="form-err" data-save-err role="alert" hidden>${bi(tr('Could not save. Check your connection; your ticks are kept on this page.', 'सहेजा नहीं जा सका। इंटरनेट जांचें; टिक इस पेज पर बने हैं।'))}</p>
    </div>
    ${p.plan
      .map(
        (w, i) => `<details class="panel plan-week" ${i === curWeek ? 'open' : ''}><summary><strong>${bi(tr(`Week ${i + 1}`, `हफ़्ता ${i + 1}`))}</strong> <span class="muted small" data-wk="${i}"></span></summary>
        ${w.map((d, j) => `<div class="plan-day"><p class="plan-date muted small" data-day="${i * 7 + j}"></p><ul>${d.map((t) => { const l = label(t); return `<li><label class="check"><input type="checkbox" data-key="${esc(t.key)}" ${done.has(t.key) ? 'checked' : ''} /> <span>${bi(l.text)}</span></label><a class="btn btn-quiet" href="${esc(l.href)}">${bi(tr('Open', 'खोलें'))}</a></li>`; }).join('')}</ul></div>`).join('')}</details>`,
      )
      .join('')}`;

  function refresh() {
    const n = pctDone();
    box!.querySelector<HTMLElement>('[data-meter]')!.style.width = `${n}%`;
    box!.querySelector('[data-pct]')!.innerHTML = bi(tr(`${n}% done`, `${n}% पूरा`));
    p.plan.forEach((w, i) => {
      const ts = w.flat();
      box!.querySelector(`[data-wk="${i}"]`)!.innerHTML = bi(tr(`${ts.filter((t) => done.has(t.key)).length} of ${ts.length} done`, `${ts.length} में से ${ts.filter((t) => done.has(t.key)).length} पूरे`));
    });
    for (const el of box!.querySelectorAll<HTMLElement>('[data-day]')) {
      const d = day(start, Number(el.dataset.day));
      const o: Intl.DateTimeFormatOptions = { weekday: 'short', day: 'numeric', month: 'short' };
      el.innerHTML = bi({ en: d.toLocaleDateString('en-IN', o), hi: d.toLocaleDateString('hi-IN', o) });
    }
  }
  box.addEventListener('change', (e) => {
    const t = e.target as HTMLInputElement;
    if (t.dataset.take) {
      // Another paper or language is another plan; the ticks stay with their tests.
      take = { ...take, [t.dataset.take]: t.value };
      saveTake(take);
      location.reload();
      return;
    }
    if (t.dataset.key) {
      if (t.checked) done.add(t.dataset.key);
      else done.delete(t.dataset.key);
    } else if (t.hasAttribute('data-start') && t.value) {
      start = t.value;
      // The number of days left changes the whole plan: save, then build it again.
      if (exam === 'mppsc' || exam === 'uptet') {
        clearTimeout(timer);
        void api(`/api/plan/${exam}`, { body: { start, done: [...done] } }).then(() => location.reload(), save);
        return;
      }
    }
    else return;
    refresh();
    save();
  });
  refresh();
  initPrefs(box);
}
