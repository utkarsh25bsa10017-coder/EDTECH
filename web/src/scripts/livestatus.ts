// Exam page: the date line from the API (the same one the chatbot uses, edited in
// /admin/ → Exam info). The text in the page stays if the API can't be reached.
import { api } from './api.ts';
import { bi, esc, tr } from './paper.ts';

interface Status {
  exam: string;
  en: string;
  hi: string;
  status: 'official' | 'tentative' | 'unconfirmed';
  source: string;
  as_of: string;
}
const LABEL = { official: tr('Official', 'आधिकारिक'), tentative: tr('Tentative', 'संभावित'), unconfirmed: tr('Not confirmed', 'पुष्ट नहीं') };

export async function initLiveStatus() {
  const el = document.querySelector<HTMLElement>('[data-live-status]');
  if (!el) return;
  try {
    const x = (await api<{ exams: Status[] }>('/api/exams/status')).exams.find((s) => s.exam === el.dataset.liveStatus);
    if (!x || !LABEL[x.status]) return;
    el.innerHTML = `${bi({ en: x.en, hi: x.hi })} <span class="tag ${x.status === 'official' ? 'tag-ok' : ''}">${bi(LABEL[x.status])}</span> <span class="muted small">${bi(tr(`Checked ${x.as_of}.`, `जांच: ${x.as_of}।`))} ${/^https:/.test(x.source) ? `<a href="${esc(x.source)}" target="_blank" rel="noopener">${bi(tr('Confirm here', 'यहां पुष्टि करें'))}</a>` : ''}</span>`;
  } catch {
    /* keep the built-in text */
  }
}
