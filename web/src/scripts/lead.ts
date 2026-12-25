// Shown after a free set: one large Buy tile built from the student's own result,
// and a one-line WhatsApp link that opens a form (POST /api/leads with source "landing").
import { api, ApiError, ownsExam } from './api.ts';
import { config, leadOf, payNote, priceBi, type TierId } from './config.ts';
import { bi, esc, tr, type Bi } from './paper.ts';
import { track, wireBuyButtons } from './track.ts';

/** Indian mobile: 10 digits starting 6–9, optional +91 / 0 prefix. Returns the 10 digits or null. */
export function normalisePhone(raw: string): string | null {
  let d = raw.replace(/\D/g, '');
  if (d.length === 12 && d.startsWith('91')) d = d.slice(2);
  else if (d.length === 11 && d.startsWith('0')) d = d.slice(1);
  return /^[6-9]\d{9}$/.test(d) ? d : null;
}

export interface Result {
  right: number;
  wrong: number;
  skipped: number;
  /** Weakest first. */
  topics: { topic: Bi; right: number; total: number }[];
}

export function leadHtml(exam: string, idSuffix = 'r', r?: Result): string {
  if (ownsExam(exam)) return ''; // already a buyer
  const c = config();
  const examName = c.exams[exam] ?? { en: exam, hi: exam };
  const id = (s: string) => `lead-${s}-${idSuffix}`;
  const own = c.own[exam];
  const t: TierId = leadOf(exam);
  const i = c.tiers[t];
  if (!i) return '';
  const inr = (n: number) => `₹${n.toLocaleString('en-IN')}`;
  const url = (x: string) => `${esc(c.base)}/buy/?exam=${esc(exam)}&tier=${x}&go=1`;
  // Everything said here comes from the test just taken or from what the pack holds.
  const total = r ? r.right + r.wrong + r.skipped : 0;
  const lost = r ? r.wrong + r.skipped : 0;
  const weak = r ? r.topics.filter((x) => x.right < x.total).slice(0, 3) : [];
  const { mocks, samples } = c.countsFor[exam] ?? c.counts;
  const head = !r || !total
    ? tr('Ready for the full exam?', 'पूरी परीक्षा के लिए तैयार हैं?')
    : lost === 0
      ? tr(`${total} out of ${total}. Now try it at full length.`, `${total} में से ${total}। अब पूरी लंबाई का पेपर दें।`)
      : tr(`You lost ${lost} of ${total}. You can fix that before the exam.`, `${total} में से ${lost} छूटे। परीक्षा से पहले इन्हें सुधार सकते हैं।`);
  const why = weak.length
    ? tr(`Work on ${weak.map((w) => w.topic.en).join(', ')} first. The pack has every practice question on these topics, plus ${mocks} full mocks to check you have improved.`, `पहले ${weak.map((w) => w.topic.hi).join(', ')} पर काम करें। पैक में इन टॉपिक के सभी अभ्यास प्रश्न हैं, और सुधार जांचने के लिए ${mocks} फ़ुल मॉक।`)
    : tr(`${mocks} full mocks and ${samples} revision papers show whether you can hold this score for the whole paper.`, `${mocks} फ़ुल मॉक और ${samples} रिवीज़न पेपर बताएंगे कि यह स्कोर पूरे पेपर में टिकता है या नहीं।`);
  return `<section class="next-step" aria-labelledby="${id('h')}">
    <div class="panel buy-hero">
      <p class="eyebrow">${bi(examName)} · ${bi(i.name)}</p>
      <h2 id="${id('h')}">${bi(head)}</h2>
      <p class="buy-why">${bi(why)}</p>
      <a class="btn btn-block btn-primary buy-btn buy-cta" href="${url(t)}" data-buy="${t}" data-exam="${esc(exam)}" data-price="${i.price}">${bi(tr(`Buy now · ${priceBi(i).en}`, `अभी खरीदें · ${priceBi(i).hi}`))}</a>
      <p class="buy-assure small">${bi(payNote(i))}</p>
      <ul class="list-check">${i.includes.filter((x) => !(c.noProbable.includes(exam) && x.en.startsWith('Most-probable'))).map((x) => `<li>${bi(x)}</li>`).join('')}</ul>
      ${own ? `<p class="muted small">${bi(c.basis)}</p>${own[0] === own[1] ? '' : `<p class="buy-other small">${bi(tr('Smaller pack:', 'छोटा पैक:'))} <a href="${url(own[1])}" data-buy="${own[1]}" data-exam="${esc(exam)}" data-price="${c.tiers[own[1]].price}">${bi(c.tiers[own[1]].name)} ${inr(c.tiers[own[1]].price)}</a></p>`}` : `<p class="buy-other small">${bi(tr('Smaller packs:', 'छोटे पैक:'))} ${c.noProbable.includes(exam) ? '' : `<a href="${url('probable')}" data-buy="probable" data-exam="${esc(exam)}" data-price="${c.tiers.probable.price}">${bi(c.tiers.probable.name)} ${inr(c.tiers.probable.price)}</a> <span class="muted">(${bi(c.basis)})</span> · `}<a href="${url('fast2')}" data-buy="fast2" data-exam="${esc(exam)}" data-price="${c.tiers.fast2.price}">${bi(c.tiers.fast2.name)} ${inr(c.tiers.fast2.price)}</a></p>`}
    </div>
    <details class="lead-card">
      <summary>${bi(tr('Ask on WhatsApp', 'व्हाट्सऐप पर पूछें'))}</summary>
      <form class="form" data-lead novalidate>
        <label class="field"><span>${bi(tr('WhatsApp number', 'व्हाट्सऐप नंबर'))}</span>
          <span class="phone-in"><span class="cc" aria-hidden="true">+91</span><input name="phone" id="${id('p')}" type="tel" inputmode="numeric" autocomplete="tel-national" maxlength="14" required placeholder="98765 43210" aria-describedby="${id('e')}" /></span>
        </label>
        <label class="check"><input type="checkbox" name="consent" required /> <span class="small">${bi(tr('Prashnottar may message me on WhatsApp about my exam. I can opt out any time.', 'प्रश्नोत्तर मेरी परीक्षा के बारे में व्हाट्सऐप पर संदेश भेज सकता है। मैं कभी भी बंद कर सकता/सकती हूं।'))}</span></label>
        <p class="form-err" id="${id('e')}" role="alert" hidden></p>
        <button class="btn" type="submit">${bi(tr('Send', 'भेजें'))}</button>
      </form>
      <div class="lead-done" data-lead-done hidden role="status"><p><strong>${bi(tr('Done. We will message you shortly.', 'हो गया। हम जल्द ही संदेश भेजेंगे।'))}</strong></p></div>
    </details>
  </section>`;
}

export function wireLead(root: HTMLElement, ctx: { exam: string; score?: number; total?: number }) {
  wireBuyButtons(root);
  const form = root.querySelector<HTMLFormElement>('[data-lead]');
  if (!form) return;
  const err = form.querySelector<HTMLElement>('.form-err')!;
  const show = (m: { en: string; hi: string } | null) => {
    err.hidden = !m;
    err.innerHTML = m ? bi(m) : '';
  };
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const fd = new FormData(form);
    const phone = normalisePhone(String(fd.get('phone') ?? ''));
    const phoneEl = form.querySelector<HTMLInputElement>('[name=phone]')!;
    phoneEl.setAttribute('aria-invalid', String(!phone));
    if (!phone) return show(tr('Enter a valid 10-digit Indian mobile number.', 'सही 10 अंकों का भारतीय मोबाइल नंबर लिखें।'));
    if (!fd.get('consent')) return show(tr('Please tick the consent box so we can message you.', 'संदेश भेजने के लिए कृपया सहमति वाले बॉक्स पर टिक करें।'));
    show(null);
    const btn = form.querySelector<HTMLButtonElement>('button[type=submit]')!;
    btn.disabled = true;
    const name = String(fd.get('name') ?? '').trim();
    try {
      await api('/api/leads', {
        body: { phone, ...(name ? { name } : {}), exam: ctx.exam, score: ctx.score, total: ctx.total, source: 'landing', consent: true },
      });
      track('Lead', { content_category: ctx.exam });
      form.hidden = true;
      root.querySelector<HTMLElement>('[data-lead-done]')!.hidden = false;
    } catch (e) {
      btn.disabled = false;
      show(
        e instanceof ApiError && e.status === 0
          ? tr('Could not reach the server. Check your connection and try again.', 'सर्वर से संपर्क नहीं हो सका। इंटरनेट जांचकर फिर कोशिश करें।')
          : tr('Something went wrong. Please try again.', 'कुछ गड़बड़ हुई। कृपया फिर कोशिश करें।'),
      );
    }
  });
}
