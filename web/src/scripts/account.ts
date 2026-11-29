// Login / register (phone + password) and the account page with passes.
import { api, ApiError, clearSession, dashHref, me, rememberUser, saveSession, type Session } from './api.ts';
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
    if (e.status === 401 || e.status === 403) return bi('Wrong phone number or password.', 'फ़ोन नंबर या पासवर्ड गलत है।');
    if (e.status === 409) return bi('An account with this phone number already exists. Please sign in.', 'इस फ़ोन नंबर से खाता पहले से है। कृपया साइन इन करें।');
    if (e.status === 429) return bi('Too many tries. Wait a minute and try again.', 'बहुत अधिक प्रयास। एक मिनट रुककर फिर कोशिश करें।');
  }
  return bi('Something went wrong. Please try again.', 'कुछ गड़बड़ हुई। कृपया फिर कोशिश करें।');
}

export async function initAccount() {
  const root = document.querySelector<HTMLElement>('[data-account]');
  if (!root) return;
  const authEl = root.querySelector<HTMLElement>('[data-auth]')!;
  const meEl = root.querySelector<HTMLElement>('[data-me]')!;
  const loading = root.querySelector<HTMLElement>('[data-loading]')!;

  const needPhone = root.querySelector<HTMLElement>('[data-need-phone]')!;
  const google = new URLSearchParams(location.search).get('google');
  if (google) {
    const el = root.querySelector<HTMLElement>('[data-google-msg]')!;
    el.hidden = false;
    el.innerHTML = google === 'unavailable' ? bi('Google sign-in is not available yet. Please use your mobile number.', 'Google साइन-इन अभी उपलब्ध नहीं है। कृपया मोबाइल नंबर से साइन इन करें।') : bi('Google sign-in did not finish. Please try again.', 'Google साइन-इन पूरा नहीं हुआ। फिर कोशिश करें।');
  }
  root.querySelectorAll<HTMLAnchorElement>('[data-google]').forEach((a) => {
    // The apps run in a webview, where Google doesn't allow sign-in.
    if (isApp()) {
      a.nextElementSibling?.remove();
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
  const phoneForm = root.querySelector<HTMLFormElement>('[data-phone-form]')!;
  phoneForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const err = phoneForm.querySelector<HTMLElement>('.form-err')!;
    const phone = normalisePhone(String(new FormData(phoneForm).get('phone') ?? ''));
    const show = (t: string) => {
      err.innerHTML = t;
      err.hidden = false;
    };
    if (!phone) return show(bi('Enter a valid 10-digit mobile number.', 'सही 10 अंकों का मोबाइल नंबर लिखें।'));
    try {
      await api('/api/auth/phone', { body: { phone } });
      await showMe(true);
    } catch (x) {
      show(x instanceof ApiError && x.status === 409 ? bi('This number already has an account. Sign out and sign in with that number and its password.', 'इस नंबर से खाता पहले से है। साइन आउट करके उसी नंबर और पासवर्ड से साइन इन करें।') : errText(x));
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
    if (!m.phone) {
      authEl.hidden = true;
      needPhone.hidden = false;
      return;
    }
    needPhone.hidden = true;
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
    authEl.hidden = true;
    meEl.hidden = false;
    const exams = config().exams;
    const passes = m.packs ?? [];
    const tiers = config().tiers;
    meEl.querySelector('[data-me-name]')!.textContent = m.name || '';
    meEl.querySelector('[data-me-phone]')!.textContent = m.phone || '';
    meEl.querySelector('[data-me-passes]')!.innerHTML = passes.length
      ? passes
          .map((p) => {
            const n = exams[p.exam] ?? { en: p.exam, hi: p.exam };
            const t = tiers[p.tier as TierId]?.name ?? { en: p.tier, hi: p.tier };
            return `<li><a class="pass-item" href="${esc(dashHref(p.exam))}"><span>${bi(`${esc(n.en)} · ${esc(t.en)}`, `${esc(n.hi)} · ${esc(t.hi)}`)}</span><span class="tag tag-ok">${bi('Active', 'सक्रिय')}</span></a></li>`;
          })
          .join('')
      : `<li class="muted">${bi('No packs yet. Your purchases appear here once the payment is confirmed.', 'अभी कोई पैक नहीं। भुगतान की पुष्टि होते ही आपकी खरीद यहां दिखेगी।')}</li>`;
    const admin = meEl.querySelector<HTMLElement>('[data-me-admin]');
    // Removed, not just hidden: students never get an admin link in the page.
    if (m.role !== 'admin') admin?.remove();
    else if (admin) admin.hidden = false;
    const dash = meEl.querySelector<HTMLElement>('[data-me-dash]');
    if (dash) dash.hidden = !(passes.length || m.role === 'admin');
  }

  // Sign in <-> create account
  const views = root.querySelectorAll<HTMLElement>('[data-view]');
  const forms = root.querySelectorAll<HTMLFormElement>('[data-auth-form]');
  const pick = (name: string) => {
    views.forEach((v) => (v.hidden = v.dataset.view !== name));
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
      const phoneEl = form.querySelector<HTMLInputElement>('input[name=phone]')!;
      const pwEl = form.querySelector<HTMLInputElement>('input[name=password]')!;
      const password = String(fd.get('password') ?? '');
      if (kind === 'register') {
        const phone = normalisePhone(String(fd.get('phone') ?? ''));
        const name = String(fd.get('name') ?? '').trim();
        if (!name) return fail(bi('Please enter your name.', 'कृपया अपना नाम लिखें।'), form.querySelector('input[name=name]'));
        if (!phone) return fail(bi('Enter a valid 10-digit mobile number (starts with 6, 7, 8 or 9).', 'सही 10 अंकों का मोबाइल नंबर लिखें (6, 7, 8 या 9 से शुरू)।'), phoneEl);
        if (password.length < 8) return fail(bi('Use at least 8 characters for the password.', 'पासवर्ड में कम से कम 8 अक्षर रखें।'), pwEl);
        body = { name, phone, password };
      } else {
        const phone = loginPhone(String(fd.get('phone') ?? ''));
        if (!phone) return fail(bi('Enter your 10-digit mobile number.', 'अपना 10 अंकों का मोबाइल नंबर लिखें।'), phoneEl);
        if (!password) return fail(bi('Enter your password.', 'पासवर्ड लिखें।'), pwEl);
        body = { phone, password };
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

  await showMe();
}
