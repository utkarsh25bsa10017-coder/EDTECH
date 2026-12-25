// /buy/?exam=&tier=: sign in first (account page, then back here), one Pay
// button, Razorpay Checkout. The server sets the amount and grants the pack.
import { api, ApiError, dashHref, me, needsRegister, owns, type Me } from './api.ts';
import { config, leadOf, priceBi, type TierId } from './config.ts';
import { bi, tr, type Bi } from './paper.ts';
import { adsOk, savedUtm, track } from './track.ts';
import { normalisePhone } from './lead.ts';
import { bindPhoneInput } from './phone.ts';

const BASE = import.meta.env.BASE_URL.replace(/\/+$/, '');
const SDK = 'https://checkout.razorpay.com/v1/checkout.js';

interface Order {
  /** One of the two: a single payment, or a monthly mandate. */
  order_id?: string;
  subscription_id?: string;
  key: string;
  amount: number;
  currency: string;
  name: string;
  phone: string;
}
interface RzpSuccess {
  razorpay_payment_id: string;
  razorpay_signature: string;
}
declare global {
  interface Window {
    Razorpay?: new (o: Record<string, unknown>) => { open(): void; on(e: string, cb: () => void): void };
  }
}

let sdk: Promise<void> | null = null;
function loadSdk(): Promise<void> {
  if (window.Razorpay) return Promise.resolve();
  sdk ??= new Promise<void>((ok, fail) => {
    const s = document.createElement('script');
    s.src = SDK;
    s.onload = () => ok();
    s.onerror = () => {
      sdk = null;
      s.remove();
      fail(new ApiError(0, 'sdk'));
    };
    document.head.append(s);
  });
  return sdk;
}

const inr = (n: number) => `₹${n.toLocaleString('en-IN')}`;

export async function initCheckout() {
  const root = document.querySelector<HTMLElement>('[data-checkout]');
  if (!root) return;
  const $ = <T extends HTMLElement = HTMLElement>(s: string) => root.querySelector<T>(s)!;
  const c = config();
  const qs = new URLSearchParams(location.search);
  const ids = Object.keys(c.tiers) as TierId[];
  let exam = qs.get('exam') ?? '';
  let tier = (qs.get('tier') ?? '') as TierId;
  if (!c.exams[exam] || !ids.includes(tier)) return location.replace(`${BASE}/pricing/`);
  if (tier === 'probable' && c.noProbable.includes(exam)) return location.replace(`${BASE}/pricing/?exam=${exam}`);
  // MPPSC has its own packs: old links and the exam picker lead to the Prelims one.
  const go = qs.get('go') === '1'; // from a Buy now button: open the payment window at once
  const swap = () => !!c.own[exam] && !c.tiers[tier].exams?.includes(exam);
  if (swap()) return location.replace(`${BASE}/buy/?exam=${exam}&tier=${leadOf(exam)}${go ? '&go=1' : ''}`);
  // Someone with a full Prelims pack only needs the Mains pack.
  const bundle = c.tiers[tier].exams;
  if (bundle && !bundle.includes(exam)) exam = bundle[0];

  const here = () => `${BASE}/buy/?exam=${exam}&tier=${tier}`;
  const toLogin = () => location.replace(`${BASE}/account/?next=${encodeURIComponent(here() + (go ? '&go=1' : ''))}${needsRegister() ? '#register' : ''}`);

  let user: Me | null;
  try {
    user = await api<Me>('/api/auth/me');
  } catch (e) {
    if (e instanceof ApiError && (e.status === 401 || e.status === 403)) return toLogin();
    $('[data-loading]').hidden = true;
    $('[data-offline]').hidden = false;
    return;
  }

  const err = $('[data-err]');
  const payBtn = $<HTMLButtonElement>('[data-pay]');
  const picker = $<HTMLSelectElement>('[data-exam-pick]');
  const upsell = $<HTMLInputElement>('[data-upsell]');
  const baseTier: TierId = tier === 'complete' ? 'complete' : tier;
  let busy = false;

  const say = (m: Bi | null) => {
    err.hidden = !m;
    err.innerHTML = m ? bi(m) : '';
  };

  function draw() {
    const t = c.tiers[tier];
    $('[data-name]').innerHTML = bi(t.name);
    $('[data-price]').innerHTML = bi(priceBi(t));
    root!.querySelectorAll<HTMLElement>('[data-monthly]').forEach((el) => (el.hidden = !t.monthly));
    root!.querySelectorAll<HTMLElement>('[data-once]').forEach((el) => (el.hidden = !!t.monthly));
    $('[data-mandate]').innerHTML = t.monthly ? bi(tr(`${inr(t.price)} today, then ${inr(t.price)} every month by autopay, until you stop it (at most 12 months).`, `आज ${inr(t.price)}, फिर हर महीने ${inr(t.price)} ऑटोपे से, जब तक आप बंद न करें (ज़्यादा से ज़्यादा 12 महीने)।`)) : '';
    $('[data-total]').textContent = inr(t.price);
    $('[data-includes]').innerHTML = t.includes.filter((i) => bundle || !(c.noProbable.includes(exam) && i.en.startsWith('Most-probable'))).map((i) => `<li>${bi(i)}</li>`).join('');
    const basis = tier === 'crash' || tier === 'uptet-full' || tier === 'prelims-mains' || tier === 'probable' || (tier === 'complete' && !c.noProbable.includes(exam)) || tier.startsWith('tre-');
    $('[data-basis]').hidden = !basis;
    $('[data-upsell-box]').hidden = baseTier === 'complete' || !!bundle || c.noProbable.includes(exam);
    $('[data-exam-field]').hidden = !!bundle;
    const diff = c.tiers.complete.price - c.tiers[baseTier].price;
    $('[data-upsell-diff]').innerHTML = bi(tr(`+${inr(diff)}`, `+${inr(diff)}`));
    // A monthly Crash Pack is replaced by Prelims + Mains (the server ends the old mandate), so only a
    // one-time Prelims pack leads to Mains alone.
    const hasPrelims = tier === 'prelims-mains' && owns(user!, ['mppsc'], 'crash') && !owns(user!, ['mppsc'], 'mains') && !user!.subs?.some((x) => x.tier === 'crash');
    if (hasPrelims) return location.replace(`${BASE}/buy/?exam=mppsc&tier=mains${go ? '&go=1' : ''}`);
    // No number yet (Google or email sign-up): asked here, since packs follow it.
    $('[data-phone-field]').hidden = !!user!.phone;
    $('[data-phone-line]').hidden = !user!.phone;
    $('[data-phone]').textContent = user!.phone ? `+91 ${user!.phone}` : '';
    const have = owns(user!, bundle ?? [exam], tier);
    $('[data-owned]').hidden = !have;
    payBtn.disabled = have || busy;
    payBtn.innerHTML = busy ? bi(tr('Opening payment…', 'भुगतान खुल रहा है…')) : bi(t.monthly ? tr(`Pay ${inr(t.price)} and start autopay`, `${inr(t.price)} दें और ऑटोपे शुरू करें`) : tr(`Pay ${inr(t.price)}`, `${inr(t.price)} का भुगतान करें`));
    history.replaceState(null, '', here());
  }

  picker.value = exam;
  picker.addEventListener('change', () => {
    exam = picker.value;
    if (swap()) return location.assign(`${BASE}/buy/?exam=${exam}&tier=${leadOf(exam)}`);
    if (c.noProbable.includes(exam)) {
      upsell.checked = false;
      tier = baseTier;
      if (tier === 'probable') return location.replace(`${BASE}/pricing/?exam=${exam}`);
    }
    say(null);
    draw();
  });
  upsell.addEventListener('change', () => {
    tier = upsell.checked ? 'complete' : baseTier;
    say(null);
    draw();
  });

  function done(paid: boolean) {
    const p = $(paid ? '[data-success]' : '[data-pending]');
    const go = p.querySelector<HTMLAnchorElement>('[data-go]');
    if (go) go.href = dashHref(exam);
    $('[data-form]').hidden = true;
    p.hidden = false;
    p.querySelector<HTMLElement>('h1')?.focus();
    window.scrollTo(0, 0);
  }

  async function confirm(order: Order, r: RzpSuccess) {
    const total = c.tiers[tier].price;
    for (let i = 0; i < 5; i++) {
      try {
        const v = await api<{ paid: boolean }>('/api/checkout/verify', {
          body: { ...(order.subscription_id ? { subscription_id: order.subscription_id } : { order_id: order.order_id }), payment_id: r.razorpay_payment_id, signature: r.razorpay_signature },
        });
        if (v.paid) {
          track('Purchase', { content_name: tier, content_category: exam, value: total, currency: 'INR' }, order.subscription_id ?? order.order_id);
          return done(true);
        }
      } catch {
        /* the webhook can still confirm it: keep trying, then show "pending" */
      }
      await new Promise((ok) => setTimeout(ok, 2000));
    }
    done(false);
  }

  payBtn.addEventListener('click', async () => {
    if (busy) return;
    busy = true;
    say(null);
    draw();
    const stop = (m: Bi | null) => {
      busy = false;
      draw();
      say(m);
    };
    if (!user!.phone) {
      const input = $<HTMLInputElement>('[data-phone-input]');
      const phone = normalisePhone(input.value);
      if (!phone) {
        input.setAttribute('aria-invalid', 'true');
        input.focus();
        return stop(tr('Enter a valid 10-digit mobile number (starts with 6, 7, 8 or 9).', 'सही 10 अंकों का मोबाइल नंबर लिखें (6, 7, 8 या 9 से शुरू)।'));
      }
      try {
        await api('/api/auth/phone', { body: { phone } });
        user = (await me()) ?? user;
      } catch (e) {
        const s = e instanceof ApiError ? e.status : -1;
        if (s === 401) return toLogin();
        if (s === 409) return stop(tr('This number already has an account. Sign out and sign in with that number to buy.', 'इस नंबर से खाता पहले से है। खरीदने के लिए साइन आउट करके उसी नंबर से साइन इन करें।'));
        if (s === 429) return stop(tr('Too many tries. Please wait a few minutes.', 'बहुत अधिक प्रयास। कृपया कुछ मिनट रुकें।'));
        return stop(tr('Could not save your number. Check your connection and try again.', 'नंबर सहेजा नहीं जा सका। इंटरनेट जांचकर फिर कोशिश करें।'));
      }
      if (!user!.phone) return stop(tr('Could not save your number. Please try again.', 'नंबर सहेजा नहीं जा सका। कृपया फिर कोशिश करें।'));
      draw();
    }
    const t = c.tiers[tier];
    track('InitiateCheckout', { content_name: tier, content_category: exam, value: t.price, currency: 'INR' });
    let order: Order;
    try {
      [order] = await Promise.all([api<Order>('/api/checkout/order', { body: { exam, tier, price: t.price, utm: savedUtm(), ads_ok: adsOk() }, timeout: 30000 }), loadSdk()]);
    } catch (e) {
      const s = e instanceof ApiError ? e.status : -1;
      if (s === 401) return toLogin();
      if (s === 409) {
        user = (await me()) ?? user;
        return stop(tr('You already have this pack.', 'यह पैक आपके पास पहले से है।'));
      }
      if (s === 412) return location.reload();
      if (s === 503) return stop(tr('Payments are not available right now. Nothing has been charged. Please try again later.', 'भुगतान अभी उपलब्ध नहीं है। कोई राशि नहीं कटी है। कृपया बाद में फिर कोशिश करें।'));
      if (s === 429) return stop(tr('Too many tries. Please wait a few minutes.', 'बहुत अधिक प्रयास। कृपया कुछ मिनट रुकें।'));
      return stop(tr('Could not open the payment page. Nothing has been charged. Check your connection and try again.', 'भुगतान पेज नहीं खुल सका। कोई राशि नहीं कटी है। इंटरनेट जांचकर फिर कोशिश करें।'));
    }
    const rzp = new window.Razorpay!({
      key: order.key,
      ...(order.subscription_id ? { subscription_id: order.subscription_id } : { order_id: order.order_id, amount: order.amount, currency: order.currency }),
      name: 'Prashnottar',
      description: `${t.name.en} · ${c.exams[exam].en}`,
      prefill: { name: order.name, contact: `+91${order.phone}`, ...(user!.email ? { email: user!.email } : {}) },
      theme: { color: '#1d5bb8' },
      handler: (r: RzpSuccess) => {
        payBtn.innerHTML = bi(tr('Confirming payment…', 'भुगतान की पुष्टि हो रही है…'));
        void confirm(order, r);
      },
      modal: {
        ondismiss: () => stop(tr('Payment was not completed. You can try again whenever you are ready.', 'भुगतान पूरा नहीं हुआ। जब चाहें फिर कोशिश करें।')),
      },
    });
    rzp.open();
  });

  bindPhoneInput($<HTMLInputElement>('[data-phone-input]'));
  $('[data-loading]').hidden = true;
  $('[data-form]').hidden = false;
  draw();
  if (go && !payBtn.disabled) {
    // Google and email accounts have no number yet: ask for it, then one tap on Pay.
    if (user.phone) payBtn.click();
    else $<HTMLInputElement>('[data-phone-input]').focus();
  }
  void loadSdk().catch(() => {}); // warm it up so Pay opens fast
}

/** Account page: what the buyer is about to pay for, when they came from Buy now. */
export function pendingPurchase(next: string | null): string {
  if (!next || !next.startsWith(`${BASE}/buy/`)) return '';
  const q = new URLSearchParams(next.split('?')[1] ?? '');
  const c = config();
  const t = c.tiers[(q.get('tier') ?? '') as TierId];
  const ex = c.exams[q.get('exam') ?? ''];
  if (!t || !ex) return '';
  return `<p class="order-line"><span><strong>${bi(t.name)}</strong> <span class="muted">${t.exams ? '' : bi(ex)}</span></span><strong class="price">${bi(priceBi(t))}</strong></p>`;
}
