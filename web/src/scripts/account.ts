// Login / register (phone or email, and a password) and the account page: profile and packs.
import { api, ApiError, clearSession, dashHref, me, rememberUser, saveSession, type Me, type Session } from './api.ts';
import { config, type TierId } from './config.ts';
import { normalisePhone } from './lead.ts';
import { pendingPurchase } from './checkout.ts';
import { isApp } from './native.ts';
import { bindPhoneInput, loginPhone } from './phone.ts';

const BASE = import.meta.env.BASE_URL.replace(/\/+$/, '');
const bi = (en: string, hi: string) => `<span class="l-en" lang="en">${en}</span><span class="l-hi" lang="hi">${hi}</span>`;
const esc = (s: string) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

function safeNext(): string | null {
  const n = new URLSearchParams(location.search).get('next');
  // A path on this site only: no host, scheme or backslash tricks.
  return n && /^\/(?![/\\])[\x21-\x5b\x5d-\x7e]*$/.test(n) ? n : null;
}

function errText(e: unknown): string {
  if (e instanceof ApiError) {
    if (e.status === 0) return bi('Could not reach the server. Check your connection.', 'सर्वर से संपर्क नहीं हो सका। इंटरनेट जांचें।');
    if (e.status === 401 || e.status === 403) return bi('Wrong mobile number, email or password.', 'मोबाइल नंबर, ईमेल या पासवर्ड गलत है।');
    if (e.status === 409) return bi('An account with this mobile number or email already exists. Please sign in.', 'इस मोबाइल नंबर या ईमेल से खाता पहले से है। कृपया साइन इन करें।');
    if (e.status === 429) return bi('Too many tries. Wait a minute and try again.', 'बहुत अधिक प्रयास। एक मिनट रुककर फिर कोशिश करें।');
  }
  return bi('Something went wrong. Please try again.', 'कुछ गड़बड़ हुई। कृपया फिर कोशिश करें।');
}

/** Lower-cased email if it looks like one (the server checks again). */
function cleanEmail(raw: string): string | null {
  const e = raw.trim().toLowerCase();
  return /^[^\s@]+@[^\s@.]+(\.[^\s@.]+)+$/.test(e) && e.length <= 200 ? e : null;
}

/** Shakes the boxes that were wrong, with a short buzz on phones that have one. */
function shake(els: HTMLElement[]) {
  for (const el of els) {
    el.classList.remove('shake');
    void el.offsetWidth;
    el.classList.add('shake');
    el.addEventListener('animationend', () => el.classList.remove('shake'), { once: true });
  }
  try {
    navigator.vibrate?.(60);
  } catch {
    /* no vibration on this device */
  }
}

/** Changes the card's contents; where the browser can, the card grows or shrinks into its new shape. */
function morph(change: () => void) {
  const d = document as Document & { startViewTransition?: (cb: () => void) => unknown };
  if (d.startViewTransition && !document.documentElement.dataset.lite && !matchMedia('(prefers-reduced-motion: reduce)').matches) d.startViewTransition(change);
  else change();
}

export async function initAccount() {
  const root = document.querySelector<HTMLElement>('[data-account]');
  if (!root) return;
  const authEl = root.querySelector<HTMLElement>('[data-auth]')!;
  const meEl = root.querySelector<HTMLElement>('[data-me]')!;
  const loading = root.querySelector<HTMLElement>('[data-loading]')!;

  const google = new URLSearchParams(location.search).get('google');
  if (google) {
    const el = root.querySelector<HTMLElement>('[data-google-msg]')!;
    el.hidden = false;
    el.innerHTML = google === 'unavailable' ? bi('Google sign-in is not available yet. Please use your mobile number or email.', 'Google साइन-इन अभी उपलब्ध नहीं है। कृपया मोबाइल नंबर या ईमेल से साइन इन करें।') : bi('Google sign-in did not finish. Please try again.', 'Google साइन-इन पूरा नहीं हुआ। फिर कोशिश करें।');
  }
  root.querySelectorAll<HTMLAnchorElement>('[data-google]').forEach((a) => {
    // The apps run in a webview, where Google doesn't allow sign-in.
    if (isApp()) {
      a.remove();
    } else {
      a.href = `/api/auth/google/start?next=${encodeURIComponent(safeNext() ?? '/account/')}`;
      a.addEventListener('click', () => {
        try {
          sessionStorage.setItem('pq-signing-in', '1');
        } catch {
          /* ignore */
        }
      });
    }
  });
  const order = pendingPurchase(safeNext());
  if (order) root.querySelectorAll<HTMLElement>('[data-order]').forEach((el) => (el.innerHTML = order));

  async function showMe(fresh = false) {
    const m = await me();
    loading.hidden = true;
    if (!m) {
      authEl.hidden = false;
      meEl.hidden = true;
      return;
    }
    rememberUser(m);
    const next = safeNext();
    if (next) {
      location.href = next;
      return;
    }
    let arrived = fresh;
    try {
      arrived ||= sessionStorage.getItem('pq-signing-in') === '1';
      sessionStorage.removeItem('pq-signing-in');
    } catch {
      /* ignore */
    }
    // Just signed in: buyers go straight to their material.
    if (arrived && m.role !== 'admin' && m.packs?.length) {
      location.replace(dashHref());
      return;
    }
    morph(() => {
      authEl.hidden = true;
      meEl.hidden = false;
    });
    const exams = config().exams;
    const passes = m.packs ?? [];
    const tiers = config().tiers;
    meEl.querySelector('[data-me-name]')!.textContent = m.name || '';
    drawProfile(m);
    meEl.querySelector('[data-me-passes]')!.innerHTML = passes.length
      ? passes
          .map((p) => {
            const n = exams[p.exam] ?? { en: p.exam, hi: p.exam };
            const t = tiers[p.tier as TierId]?.name ?? { en: p.tier, hi: p.tier };
            return `<li><a class="pass-item" href="${esc(dashHref(p.exam))}"><span>${bi(`${esc(n.en)} · ${esc(t.en)}`, `${esc(n.hi)} · ${esc(t.hi)}`)}</span><span class="tag tag-ok">${bi('Active', 'सक्रिय')}</span></a></li>`;
          })
          .join('')
      : `<li class="muted">${bi('No packs yet. Your purchases appear here once the payment is confirmed.', 'अभी कोई पैक नहीं। भुगतान की पुष्टि होते ही आपकी खरीद यहां दिखेगी।')}</li>`;
    drawSubs(m);
    const admin = meEl.querySelector<HTMLElement>('[data-me-admin]');
    // Removed, not just hidden: students never get an admin link in the page.
    if (m.role !== 'admin') admin?.remove();
    else if (admin) admin.hidden = false;
    const dash = meEl.querySelector<HTMLElement>('[data-me-dash]');
    if (dash) dash.hidden = !(passes.length || m.role === 'admin');
  }

  // Monthly packs: what is charged next, and one button to stop it.
  function drawSubs(m: Me) {
    const subs = m.subs ?? [];
    meEl.querySelector<HTMLElement>('[data-me-subs]')!.hidden = !subs.length;
    const day = (t: number | null, hi: boolean) => (t ? new Date(t * 1000).toLocaleDateString(hi ? 'hi-IN' : 'en-IN', { day: 'numeric', month: 'long', year: 'numeric' }) : '');
    meEl.querySelector('[data-sub-list]')!.innerHTML = subs
      .map((s) => {
        const n = config().tiers[s.tier as TierId]?.name ?? { en: s.tier, hi: s.tier };
        const over = s.status === 'cancelled' || s.status === 'completed';
        const late = s.status === 'pending' || s.status === 'halted';
        const [en, hi] = [day(s.current_end, false), day(s.current_end, true)];
        const line = over
          ? bi(`Autopay is off. Open until ${en}.`, `ऑटोपे बंद है। ${hi} तक खुला है।`)
          : late
            ? bi(`The bank refused the last payment of ₹${s.price}. Check your UPI app or balance.`, `₹${s.price} का पिछला भुगतान बैंक ने रोक दिया। अपना यूपीआई ऐप या बैलेंस देखें।`)
            : bi(`₹${s.price} every month. Next payment on ${en}.`, `हर महीने ₹${s.price}। अगला भुगतान ${hi} को।`);
        return `<li class="sub-item"><span><strong>${bi(esc(n.en), esc(n.hi))}</strong><span class="muted small">${line}</span></span>${over ? '' : `<button class="btn" type="button" data-stop="${esc(s.id)}">${bi('Stop autopay', 'ऑटोपे बंद करें')}</button>`}</li>`;
      })
      .join('');
  }
  meEl.querySelector('[data-sub-list]')!.addEventListener('click', async (e) => {
    const b = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-stop]');
    if (!b) return;
    // A second tap confirms, so a slip doesn't end the pack.
    if (!b.dataset.sure) {
      b.dataset.sure = '1';
      b.innerHTML = bi('Tap again to stop', 'बंद करने के लिए फिर दबाएं');
      return;
    }
    const err = meEl.querySelector<HTMLElement>('[data-sub-err]')!;
    err.hidden = true;
    b.disabled = true;
    try {
      await api('/api/checkout/cancel', { body: { subscription_id: b.dataset.stop } });
      const m = await me();
      if (m) drawSubs(m);
    } catch {
      b.disabled = false;
      err.hidden = false;
      err.innerHTML = bi('Could not stop autopay. Please try again, or stop it in your UPI app.', 'ऑटोपे बंद नहीं हो सका। फिर कोशिश करें, या अपने यूपीआई ऐप से बंद करें।');
    }
  });

  // Sign in <-> create account
  const views = root.querySelectorAll<HTMLElement>('[data-view]');
  const forms = root.querySelectorAll<HTMLFormElement>('[data-auth-form]');
  const pick = (name: string) => {
    morph(() => views.forEach((v) => (v.hidden = v.dataset.view !== name)));
    forms.forEach((f) => f.querySelector<HTMLElement>('.form-err')!.hidden = true);
    root.querySelector<HTMLInputElement>(`[data-view="${name}"] input`)?.focus();
    history.replaceState(null, '', location.pathname + location.search + (name === 'register' ? '#register' : ''));
  };
  root.querySelectorAll<HTMLButtonElement>('[data-go]').forEach((b) => b.addEventListener('click', () => pick(b.dataset.go!)));
  if (location.hash === '#register') views.forEach((v) => (v.hidden = v.dataset.view !== 'register'));

  root.querySelectorAll<HTMLInputElement>('input[name=phone]').forEach(bindPhoneInput);
  root.querySelectorAll<HTMLButtonElement>('[data-pw-toggle]').forEach((b) => {
    b.addEventListener('click', () => {
      const input = b.parentElement!.querySelector('input')!;
      const show = input.type === 'password';
      input.type = show ? 'text' : 'password';
      b.textContent = show ? 'Hide' : 'Show';
      b.setAttribute('aria-label', show ? 'Hide password' : 'Show password');
    });
  });

  for (const form of forms) {
    const err = form.querySelector<HTMLElement>('.form-err')!;
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const fd = new FormData(form);
      const kind = form.dataset.authForm;
      err.hidden = true;
      let body: Record<string, string>;
      const pwEl = form.querySelector<HTMLInputElement>('input[name=password]')!;
      const password = String(fd.get('password') ?? '');
      if (kind === 'register') {
        const phoneEl = form.querySelector<HTMLInputElement>('input[name=phone]')!;
        const emailEl = form.querySelector<HTMLInputElement>('input[name=email]')!;
        const rawPhone = String(fd.get('phone') ?? '').trim();
        const rawEmail = String(fd.get('email') ?? '').trim();
        const phone = normalisePhone(rawPhone);
        const email = cleanEmail(rawEmail);
        const name = String(fd.get('name') ?? '').trim();
        if (!name) return fail(bi('Please enter your name.', 'कृपया अपना नाम लिखें।'), form.querySelector('input[name=name]'));
        if (!rawPhone && !rawEmail) return fail(bi('Enter your mobile number or your email.', 'अपना मोबाइल नंबर या ईमेल लिखें।'), phoneEl);
        if (rawPhone && !phone) return fail(bi('Enter a valid 10-digit mobile number (starts with 6, 7, 8 or 9).', 'सही 10 अंकों का मोबाइल नंबर लिखें (6, 7, 8 या 9 से शुरू)।'), phoneEl);
        if (rawEmail && !email) return fail(bi('Enter a valid email address.', 'सही ईमेल पता लिखें।'), emailEl);
        if (password.length < 8) return fail(bi('Use at least 8 characters for the password.', 'पासवर्ड में कम से कम 8 अक्षर रखें।'), pwEl);
        body = { name, password };
        if (phone) body.phone = phone;
        if (email) body.email = email;
      } else {
        const idEl = form.querySelector<HTMLInputElement>('input[name=login]')!;
        const raw = String(fd.get('login') ?? '').trim();
        const login = raw.includes('@') ? cleanEmail(raw) : loginPhone(raw);
        if (!login) return fail(raw.includes('@') ? bi('Enter a valid email address.', 'सही ईमेल पता लिखें।') : bi('Enter your 10-digit mobile number or your email.', 'अपना 10 अंकों का मोबाइल नंबर या ईमेल लिखें।'), idEl);
        if (!password) return fail(bi('Enter your password.', 'पासवर्ड लिखें।'), pwEl);
        body = { login, password };
      }
      const btn = form.querySelector<HTMLButtonElement>('button[type=submit]')!;
      btn.disabled = true;
      try {
        const s = await api<Session>(kind === 'register' ? '/api/auth/register' : '/api/auth/login', { body });
        if (s?.token) saveSession(s);
        loading.hidden = false;
        authEl.hidden = true;
        await showMe(true);
      } catch (e2) {
        fail(errText(e2));
      } finally {
        btn.disabled = false;
      }
      function fail(html: string, el?: HTMLInputElement | null) {
        err.innerHTML = html;
        err.hidden = false;
        if (el) {
          el.setAttribute('aria-invalid', 'true');
          el.focus();
        }
        // A wrong ID or password shakes both boxes; a single bad box shakes alone.
        const boxes = el ? [el] : kind === 'login' ? [...form.querySelectorAll<HTMLInputElement>('input[name=login], input[name=password]')] : [];
        shake(boxes.length ? boxes.map((b) => b.closest<HTMLElement>('.field') ?? b) : [err]);
      }
    });
  }

  root.querySelector('[data-logout]')?.addEventListener('click', async () => {
    try {
      await api('/api/auth/logout', { method: 'POST', body: {} });
    } catch {
      /* sign out locally anyway */
    }
    clearSession();
    delete document.documentElement.dataset.buyer;
    location.href = `${BASE}/account/`;
  });

  // Profile: add a mobile number (once), add or change the email.
  const phoneForm = meEl.querySelector<HTMLFormElement>('[data-phone-form]')!;
  const emailForm = meEl.querySelector<HTMLFormElement>('[data-email-form]')!;
  const emailEdit = meEl.querySelector<HTMLButtonElement>('[data-email-edit]')!;
  function drawProfile(m: Me) {
    const none = bi('Not added', 'नहीं जोड़ा');
    const phoneEl = meEl.querySelector<HTMLElement>('[data-me-phone]')!;
    if (m.phone) phoneEl.textContent = `+91 ${m.phone}`;
    else phoneEl.innerHTML = none;
    phoneForm.hidden = !!m.phone;
    const emailEl = meEl.querySelector<HTMLElement>('[data-me-email]')!;
    if (m.email) emailEl.textContent = m.email;
    else emailEl.innerHTML = none;
    // A Google account's email comes from Google; password accounts can set their own.
    const viaGoogle = !!m.google && !m.password;
    meEl.querySelector<HTMLElement>('[data-email-google]')!.hidden = !(viaGoogle && m.email);
    emailEdit.hidden = viaGoogle || !m.email;
    emailEdit.innerHTML = bi('Change', 'बदलें');
    emailForm.hidden = viaGoogle || !!m.email;
    emailForm.querySelector<HTMLInputElement>('input')!.value = '';
  }
  emailEdit.addEventListener('click', () => {
    emailForm.hidden = false;
    emailEdit.hidden = true;
    emailForm.querySelector<HTMLInputElement>('input')!.focus();
  });
  function profileForm(form: HTMLFormElement, send: (value: string) => Promise<string | undefined>) {
    const err = form.querySelector<HTMLElement>('.form-err')!;
    const input = form.querySelector<HTMLInputElement>('input')!;
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      err.hidden = true;
      input.removeAttribute('aria-invalid');
      const btn = form.querySelector<HTMLButtonElement>('button[type=submit]')!;
      btn.disabled = true;
      try {
        const problem = await send(input.value);
        if (typeof problem === 'string') {
          err.innerHTML = problem;
          err.hidden = false;
          input.setAttribute('aria-invalid', 'true');
          input.focus();
          return;
        }
        const m = await me();
        if (m) drawProfile(m);
      } catch (x) {
        err.innerHTML = x instanceof ApiError && x.status === 409 ? (form === phoneForm ? bi('This number already has an account. Sign out and sign in with that number.', 'इस नंबर से खाता पहले से है। साइन आउट करके उसी नंबर से साइन इन करें।') : bi('This email already has an account.', 'इस ईमेल से खाता पहले से है।')) : errText(x);
        err.hidden = false;
      } finally {
        btn.disabled = false;
      }
    });
  }
  profileForm(phoneForm, async (v) => {
    const phone = normalisePhone(v);
    if (!phone) return bi('Enter a valid 10-digit mobile number (starts with 6, 7, 8 or 9).', 'सही 10 अंकों का मोबाइल नंबर लिखें (6, 7, 8 या 9 से शुरू)।');
    await api('/api/auth/phone', { body: { phone } });
  });
  profileForm(emailForm, async (v) => {
    const email = cleanEmail(v);
    if (!email) return bi('Enter a valid email address.', 'सही ईमेल पता लिखें।');
    await api('/api/auth/email', { body: { email } });
  });

  await showMe();
}
