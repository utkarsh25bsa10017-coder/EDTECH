// Dashboard > Papers > Chapter trends: the exam's chapter-wise PYQ trend PDF
// (3-month and Complete packs; server/src/trend.rs checks the pack).
import { apiBase } from './api.ts';
import { openExternal } from './native.ts';
import { api, bi, errorPanel, tr } from './study.ts';

/** Same origin: the session cookie opens the file. Native app: a signed five-minute link. */
async function openTrend(exam: string) {
  const path = `/api/trend/${exam}/file`;
  if (!apiBase()) return void window.open(path, '_blank', 'noopener');
  const l = await api<{ path: string }>(`/api/trend/${exam}/link`);
  openExternal(apiBase() + l.path);
}

export async function initTrend(box: HTMLElement) {
  const exam = box.dataset.exam!;
  let s: { available: boolean; locked: boolean };
  try {
    s = await api(`/api/trend/${exam}`);
  } catch (e) {
    box.innerHTML = errorPanel(e);
    return;
  }
  if (!s.available) {
    box.innerHTML = `<p class="muted">${bi(tr('The report for this exam is being updated. Check back soon.', 'इस परीक्षा की रिपोर्ट अपडेट हो रही है। जल्द देखें।'))}</p>`;
    return;
  }
  box.innerHTML = `<div class="panel">
    <h2>${bi(tr('Chapter-wise PYQ trend report', 'पिछले वर्षों के प्रश्नों का अध्यायवार ट्रेंड'))}</h2>
    <p class="muted">${bi(tr('How many questions each chapter got in every past paper we counted, which chapters are rising or falling, and where to focus first.', 'हर पिछले प्रश्नपत्र में किस अध्याय से कितने प्रश्न आए, कौन से अध्याय बढ़ रहे या घट रहे हैं, और पहले किस पर ध्यान दें।'))}</p>
    <div class="row-actions"><button class="btn btn-primary" type="button" data-trend-open>${bi(tr('Open PDF', 'पीडीएफ खोलें'))}</button></div>
  </div>`;
  box.querySelector('[data-trend-open]')!.addEventListener('click', () => {
    openTrend(exam).catch((e) => box.insertAdjacentHTML('beforeend', errorPanel(e)));
  });
}
