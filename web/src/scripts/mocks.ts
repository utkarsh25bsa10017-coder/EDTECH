// /<exam>/mocks/: every paper from GET /api/papers/{exam}, locked or not
// (passes from /api/auth/me; admins see everything), with the student's best
// and last score from GET /api/me/attempts.
import { me, tierFor, unlocks } from './api.ts';
import { config } from './config.ts';
import { initPrefs } from './prefs.ts';
import {
  api,
  ApiError,
  paperTitle,
  BASE,
  bi,
  durationBi,
  esc,
  myAttempts,
  pricingHref,
  scoreLine,
  signInHref,
  tr,
  type Bi,
  type ListedPaper,
  type MyAttempt,
} from './study.ts';

const ORDER = ['mock', 'csat', 'probable', 'sample', 'pyq', 'free', 'mains'];
const HEAD: Record<string, [string, string]> = {
  mock: ['Full mocks', 'फ़ुल मॉक'],
  probable: ['Most-probable sets', 'संभावित प्रश्न सेट'],
  csat: ['CSAT', 'सीसैट'],
  sample: ['Revision papers', 'रिवीज़न पेपर'],
  mains: ['Mains', 'मुख्य परीक्षा'],
  pyq: ['Past papers', 'पिछले प्रश्नपत्र'],
  free: ['Free sets', 'मुफ़्त सेट'],
};

/** CSAT mocks are ordinary mocks with their own heading. */
const groupOf = (p: ListedPaper) => (p.free ? 'free' : p.kind === 'mock' && p.id.startsWith('csat-') ? 'csat' : ORDER.includes(p.kind) ? p.kind : 'mock');
const NOTE: Record<string, [string, string]> = {
  sample: ['Made from the mock questions, mixed again for revision.', 'मॉक के प्रश्नों से बने, रिवीज़न के लिए दोबारा मिलाए हुए।'],
};

/** MPPSC Prelims has two papers, so its full mocks are named after Paper I. */
const headOf = (exam: string, kind: string): [string, string] => (exam === 'mppsc' && kind === 'mock' ? ['GS tests', 'सामान्य अध्ययन'] : HEAD[kind]);

const price = (kind: string) => `₹${(config().tiers[tierFor(kind)]?.price ?? 0).toLocaleString('en-IN')}`;

export async function initMocks() {
  const box = document.querySelector<HTMLElement>('[data-mocks]');
  if (!box) return;
  const exam = box.dataset.exam!;
  const staticIds = new Set((box.dataset.static ?? '').split(',').filter(Boolean));

  let list: ListedPaper[];
  try {
    const data = await api<ListedPaper[]>(`/api/papers/${exam}`);
    list = (Array.isArray(data) ? data : []).filter((p) => /^[a-z0-9-]+$/.test(p.id));
  } catch (e) {
    // Keep the static free list; say why the paid ones are missing.
    const note = box.querySelector('p.muted');
    if (note)
      note.innerHTML =
        e instanceof ApiError && e.status === 0
          ? bi(tr('Paid mocks load here when you are online.', 'ऑनलाइन होने पर पेड मॉक यहां दिखेंगे।'))
          : bi(tr('Paid mocks could not be loaded. Please try again later.', 'पेड मॉक लोड नहीं हो सके। बाद में फिर कोशिश करें।'));
    return;
  }

  const user = await me();
  const all = !!user && user.role === 'admin';
  let attempts: MyAttempt[] = [];
  if (user) {
    try {
      attempts = (await myAttempts(exam)) ?? [];
    } catch {
      /* scores are a bonus */
    }
  }

  const play = (id: string, m: string) => `${BASE}/play/?exam=${exam}&paper=${encodeURIComponent(id)}&mode=${m}`;
  const url = (p: ListedPaper, m: 'test' | 'practice') => (p.free && staticIds.has(p.id) ? `${BASE}/${exam}/${p.id}/${m}/` : play(p.id, m));

  const scores = (id: string) => (user ? scoreLine(attempts, id) : '');

  const facts = (p: ListedPaper, d: Bi): Bi => {
    const q = Number(p.questions) || 0;
    const m = Math.round(Number(p.marks) || 0);
    const neg = Math.round((Number(p.negative_marking) || 0) * 100) / 100;
    return tr(
      [`${q} questions`, m ? `${m} marks` : '', d.en, neg ? `−${neg} per wrong` : ''].filter(Boolean).join(' · '),
      [`${q} प्रश्न`, m ? `${m} अंक` : '', d.hi, neg ? `गलत पर −${neg}` : ''].filter(Boolean).join(' · '),
    );
  };

  function item(p: ListedPaper): string {
    const open = p.free || unlocks(user, exam, p.kind);
    const t = paperTitle(p);
    const tags = [
      p.free ? `<span class="tag tag-ok">${bi(tr('Free', 'मुफ़्त'))}</span>` : '',
      open ? '' : `<span class="tag tag-lock">${bi(tr('Locked', 'लॉक'))}</span>`,
      all && p.status === 'draft' ? `<span class="tag">${bi(tr('Draft', 'ड्राफ़्ट'))}</span>` : '',
    ].join('');
    const d = durationBi(Number(p.duration_minutes) || 0);
    const actions = open
      ? p.kind === 'mains'
        ? `<a class="btn btn-primary" href="${play(p.id, 'mains')}">${bi(tr('Open paper', 'प्रश्नपत्र खोलें'))}</a>`
        : `<a class="btn btn-primary" href="${url(p, 'test')}">${bi(tr('Start test', 'टेस्ट शुरू करें'))}</a><a class="btn btn-quiet" href="${url(p, 'practice')}">${bi(tr('Practice', 'अभ्यास'))}</a>`
      : `<a class="btn" href="${BASE}/buy/?exam=${exam}&tier=${tierFor(p.kind)}">${bi(tr(`Unlock for ${price(p.kind)}`, `${price(p.kind)} में अनलॉक करें`))}</a>`;
    return `<li class="paper-item ${open ? '' : 'locked'}">
      <div class="paper-meta">${tags}
        <h3 class="h-sm">${bi(t)}</h3>
        <p class="muted small">${bi(facts(p, d))}</p>
        ${scores(p.id)}
      </div>
      <div class="row-actions">${actions}</div>
    </li>`;
  }

  const groups = ORDER.map((kind) => [kind, list.filter((p) => groupOf(p) === kind)] as const).filter(
    ([, ps]) => ps.length,
  );
  const lockedAny = list.some((p) => !p.free && !unlocks(user, exam, p.kind));
  const note = lockedAny
    ? `<div class="panel unlock-note">
        <div><p class="unlock-h">${bi(tr('These tests open with a pack.', 'ये टेस्ट पैक से खुलते हैं।'))}</p>
        ${user ? '' : `<p class="muted small">${bi(tr('Already bought? Sign in.', 'पहले से खरीदा है? साइन इन करें।'))}</p>`}</div>
        <div class="row-actions"><a class="btn btn-primary" href="${pricingHref()}">${bi(tr('See packs', 'पैक देखें'))}</a>${user ? '' : `<a class="btn btn-quiet" href="${signInHref()}">${bi(tr('Sign in', 'साइन इन करें'))}</a>`}</div>
      </div>`
    : !user
      ? `<p class="muted small">${bi(tr('Sign in to keep track of your scores.', 'अपने स्कोर का हिसाब रखने के लिए साइन इन करें।'))} <a href="${esc(signInHref())}">${bi(tr('Sign in', 'साइन इन करें'))}</a></p>`
      : '';

  box.innerHTML = list.length
    ? `<div class="mtabs" role="tablist">${groups.map(([kind, ps], i) => `<button type="button" role="tab" class="mtab" id="mtab-${kind}" aria-controls="mt-${kind}" aria-selected="${i === 0}">${bi(tr(...headOf(exam, kind)))} <span class="mtab-n">${ps.length}</span></button>`).join('')}</div>${note}${groups
        .map(([kind, ps], i) => `<section role="tabpanel" id="mt-${kind}" aria-labelledby="mtab-${kind}" ${i ? 'hidden' : ''}>${NOTE[kind] ? `<p class="muted">${bi(tr(NOTE[kind][0], NOTE[kind][1]))}</p>` : ''}<ul class="paper-list">${ps.map(item).join('')}</ul></section>`)
        .join('')}`
    : `<div class="panel"><p>${bi(tr('Mock tests for this exam are being prepared.', 'इस परीक्षा के मॉक टेस्ट तैयार हो रहे हैं।'))}</p></div>`;
  initPrefs(box);
  const tabs = [...box.querySelectorAll<HTMLElement>('.mtab')];
  const pick = (t: HTMLElement) => {
    for (const x of tabs) {
      x.setAttribute('aria-selected', String(x === t));
      x.tabIndex = x === t ? 0 : -1;
      document.getElementById(x.getAttribute('aria-controls')!)!.hidden = x !== t;
    }
  };
  tabs.forEach((t, i) => {
    t.addEventListener('click', () => pick(t));
    t.addEventListener('keydown', (e) => {
      const d = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
      if (!d) return;
      const next = tabs[(i + d + tabs.length) % tabs.length];
      pick(next);
      next.focus();
    });
  });
  const want = tabs.find((t) => t.id === `mtab-${new URLSearchParams(location.search).get('show') ?? ''}`) ?? tabs[0];
  if (want) pick(want);
}
