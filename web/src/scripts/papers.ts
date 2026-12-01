// Exam page, "See every paper": one line per paper from GET /api/papers/{exam}.
import { api, ApiError, me, unlocks } from './api.ts';

interface Listed {
  id: string;
  kind: string;
  title: { en: string; hi: string } | string;
  free: boolean;
  questions: number;
  duration_minutes: number;
}

const BASE = import.meta.env.BASE_URL.replace(/\/+$/, '');
const esc = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
const bi = (en: string, hi: string) => `<span class="l-en" lang="en">${en}</span><span class="l-hi" lang="hi">${hi}</span>`;
const KIND: Record<string, [string, string]> = {
  free: ['Free set', 'मुफ़्त सेट'],
  mock: ['Full mock', 'फ़ुल मॉक'],
  sample: ['Revision paper', 'रिवीज़न पेपर'],
  probable: ['Most-probable set', 'संभावित प्रश्न सेट'],
  pyq: ['Past paper', 'पिछला प्रश्नपत्र'],
};

export async function initPaidPapers() {
  const box = document.querySelector<HTMLElement>('[data-paid-papers]');
  if (!box) return;
  const exam = box.dataset.exam!;
  const staticIds = new Set((box.dataset.static ?? '').split(',').filter(Boolean));
  let list: Listed[];
  try {
    const data = await api<Listed[] | { papers: Listed[] }>(`/api/papers/${exam}`);
    list = Array.isArray(data) ? data : Array.isArray(data?.papers) ? data.papers : [];
  } catch (e) {
    box.innerHTML = `<p class="muted small">${
      e instanceof ApiError && e.status === 0
        ? bi('Paid mocks and sets load here when you are online.', 'ऑनलाइन होने पर पेड मॉक और सेट यहां दिखेंगे।')
        : bi('Paid mocks and sets will appear here soon.', 'पेड मॉक और सेट जल्द ही यहां दिखेंगे।')
    }</p>`;
    return;
  }
  const paid = list.filter((p) => !p.free && !staticIds.has(p.id) && /^[a-z0-9-]+$/.test(p.id));
  if (!paid.length) {
    box.innerHTML = `<p class="muted small">${bi('Paid mocks and most-probable sets are being prepared and will appear here.', 'पेड मॉक और संभावित प्रश्न सेट तैयार हो रहे हैं और यहां दिखेंगे।')}</p>`;
    return;
  }
  const user = await me();
  const rows = list
    .filter((p) => /^[a-z0-9-]+$/.test(p.id))
    .map((p) => {
      const t = typeof p.title === 'string' ? { en: p.title, hi: p.title } : p.title;
      const isStatic = p.free && staticIds.has(p.id);
      const open = p.free || unlocks(user, exam, p.kind);
      const k = KIND[p.kind] ?? [p.kind, p.kind];
      const action = open
        ? `<a href="${isStatic ? `${BASE}/${exam}/${p.id}/` : `${BASE}/play/?exam=${exam}&paper=${encodeURIComponent(p.id)}&mode=test`}">${bi('Open', 'खोलें')}</a>`
        : `<span class="tag tag-lock">${bi('Locked', 'लॉक')}</span>`;
      return `<li><span class="pl-t">${bi(esc(t.en), esc(t.hi))}</span><span class="muted small">${bi(`${esc(p.questions)} Q · ${esc(p.duration_minutes)} min`, `${esc(p.questions)} प्रश्न · ${esc(p.duration_minutes)} मिनट`)}</span><span class="tag">${bi(esc(k[0]), esc(k[1]))}</span>${action}</li>`;
    });
  box.innerHTML = `<ul class="plines">${rows.join('')}</ul>${
    !user ? `<p class="muted small">${bi(`Already bought? <a href="${BASE}/account/?next=${encodeURIComponent(location.pathname)}">Sign in</a> to open your papers.`, `पहले से खरीदा है? पेपर खोलने के लिए <a href="${BASE}/account/?next=${encodeURIComponent(location.pathname)}">साइन इन करें</a>।`)}</p>` : ''
  }`;
}
