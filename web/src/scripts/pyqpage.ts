// /<exam>/pyq/: previous-year papers. The list is public; PDFs and answers need a pack.
import { apiBase } from './api.ts';
import { config, entryOf, priceBi } from './config.ts';
import { openExternal } from './native.ts';
import { initPrefs } from './prefs.ts';
import { api, BASE, bi, errorPanel, esc, signInHref, tr, type Bi } from './study.ts';

interface Pyq {
  id: string;
  year: number;
  title: Bi;
  solved: boolean;
  final: boolean;
  key_pdf: boolean;
  embedded: boolean;
  source: string;
  /** Typed out as a paper of its own: opens in the test player instead of a PDF. */
  play?: string;
  answers?: { name: string; answers: Record<string, string> }[] | null;
}

/** Same origin: the session cookie opens the file. Native app: fetch it with the token. */
async function openPdf(exam: string, id: string, file: string) {
  const path = `/api/pyq/${exam}/${id}/${file}`;
  if (!apiBase()) return void window.open(path, '_blank', 'noopener');
  const l = await api<{ path: string }>(`${path}/link`);
  openExternal(apiBase() + l.path);
}

const table = (s: { name: string; answers: Record<string, string> }) =>
  `<h4>${esc(s.name)}</h4><ol class="ans-grid">${Object.entries(s.answers)
    .map(([q, a]) => `<li><span class="muted">${esc(q)}</span> <strong>${esc(a)}</strong></li>`)
    .join('')}</ol>`;

export async function initPyq(box = document.querySelector<HTMLElement>('[data-pyq]')) {
  if (!box) return;
  const exam = box.dataset.exam!;
  let data: { locked: boolean; papers: Pyq[] };
  try {
    data = await api(`/api/pyq/${exam}`);
  } catch (e) {
    box.innerHTML = errorPanel(e);
    return initPrefs(box);
  }
  const tier = entryOf(exam);
  const c = config().tiers[tier];
  const lock = data.locked
    ? `<div class="panel unlock-note"><div><p class="unlock-h">${bi(tr('Included in every pack for this exam.', 'इस परीक्षा के हर पैक में शामिल।'))}</p></div>
      <div class="row-actions"><a class="btn btn-primary" href="${BASE}/buy/?exam=${exam}&tier=${tier}&go=1">${bi(tr(`Buy now · ${priceBi(c).en}`, `अभी खरीदें · ${priceBi(c).hi}`))}</a><a class="btn btn-quiet" href="${BASE}/pricing/?exam=${exam}">${bi(tr('Compare packs', 'पैक की तुलना'))}</a><a class="btn btn-quiet" href="${esc(signInHref())}">${bi(tr('Sign in', 'साइन इन करें'))}</a></div></div>`
    : '';
  const item = (p: Pyq) => {
    const tag = p.solved
      ? `<span class="tag tag-ok">${bi(tr('Solved', 'हल सहित'))}</span>${p.final ? '' : `<span class="tag">${bi(tr('Provisional key', 'प्रावधिक कुंजी'))}</span>`}`
      : `<span class="tag">${bi(tr('Paper only, no official key yet', 'केवल प्रश्नपत्र, कुंजी अभी नहीं'))}</span>`;
    const actions = data.locked
      ? `<span class="tag tag-lock">${bi(tr('Locked', 'लॉक'))}</span>`
      : p.play
      ? [['test', tr('Timed test', 'समयबद्ध टेस्ट'), 'btn btn-primary'], ['practice', tr('Practise with answers', 'उत्तर सहित अभ्यास'), 'btn'], ['booklet', tr('Print', 'प्रिंट'), 'btn btn-quiet']].map(([m, t, c]) => `<a class="${c}" href="${BASE}/play/?exam=${exam}&paper=${encodeURIComponent(p.play!)}&mode=${m}">${bi(t as Bi)}</a>`).join('')
      : `<button class="btn btn-primary" type="button" data-pdf="paper.pdf" data-id="${esc(p.id)}">${bi(tr('Open paper', 'प्रश्नपत्र खोलें'))}</button>${
          p.key_pdf ? `<button class="btn" type="button" data-pdf="key.pdf" data-id="${esc(p.id)}">${bi(tr('Official key', 'आधिकारिक कुंजी'))}</button>` : ''
        }${p.solved && !p.key_pdf && !p.embedded ? `<button class="btn" type="button" data-ans="${esc(p.id)}" aria-expanded="false">${bi(tr('Official answers', 'आधिकारिक उत्तर'))}</button>` : ''}`;
    return `<li class="paper-item"><div class="paper-meta">${tag}<h3 class="h-sm">${bi(p.title)}</h3>${p.source ? `<p class="muted small">${esc(p.source)}</p>` : ''}</div><div class="row-actions">${actions}</div><div class="ans-box" data-box="${esc(p.id)}" hidden></div></li>`;
  };
  box.innerHTML = `${lock}<p class="form-err" role="alert" data-err hidden></p><ul class="paper-list">${data.papers.map(item).join('')}</ul>`;
  initPrefs(box);
  const err = box.querySelector<HTMLElement>('[data-err]')!;
  box.addEventListener('click', async (e) => {
    const t = (e.target as HTMLElement).closest<HTMLElement>('[data-pdf],[data-ans]');
    if (!t) return;
    err.hidden = true;
    try {
      if (t.dataset.pdf) return await openPdf(exam, t.dataset.id!, t.dataset.pdf);
      const b = box.querySelector<HTMLElement>(`[data-box="${t.dataset.ans}"]`)!;
      if (!b.innerHTML) {
        const p = await api<Pyq>(`/api/pyq/${exam}/${t.dataset.ans}`);
        b.innerHTML = (p.answers ?? []).map(table).join('');
      }
      b.hidden = !b.hidden;
      t.setAttribute('aria-expanded', String(!b.hidden));
    } catch {
      err.hidden = false;
      err.innerHTML = bi(tr('Could not open this paper. Please try again.', 'यह प्रश्नपत्र नहीं खुल सका। फिर कोशिश करें।'));
    }
  });
}
