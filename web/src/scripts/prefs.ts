// UI language + theme toggles. The inline bootstrap in Base.astro applies the
// stored choice before first paint; this wires up the buttons afterwards.
export type Ui = 'en' | 'hi';

const root = document.documentElement;

function save(key: string, value: string) {
  try {
    localStorage.setItem(key, value);
  } catch {
    /* storage unavailable (private mode): the choice lasts for this page only */
  }
}

export function currentUi(): Ui {
  return root.dataset.ui === 'hi' ? 'hi' : 'en';
}

/** Attributes can't hold two languages, so they are swapped from data-*-en / data-*-hi. */
function applyAttributes(ui: Ui) {
  for (const [attr, key] of [
    ['placeholder', 'ph'],
    ['aria-label', 'label'],
    ['title', 'tip'],
  ] as const) {
    for (const el of document.querySelectorAll<HTMLElement>(`[data-${key}-en]`)) {
      const value = el.getAttribute(`data-${key}-${ui}`) ?? el.getAttribute(`data-${key}-en`);
      if (value !== null) el.setAttribute(attr, value);
    }
  }
}

export function setUi(ui: Ui) {
  if (ui === 'hi') root.dataset.ui = 'hi';
  else delete root.dataset.ui;
  root.lang = ui === 'hi' ? 'hi' : 'en';
  applyAttributes(ui);
  document.dispatchEvent(new CustomEvent<Ui>('pq:ui', { detail: ui }));
}

function effectiveTheme(): 'light' | 'dark' {
  const set = root.dataset.theme;
  if (set === 'light' || set === 'dark') return set;
  return matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

declare global {
  interface Window {
    /** Android app only (app/android/MainActivity.kt): colours the strips behind the status and navigation bars. */
    PqShell?: { setBars(top: string, bottom: string, dark: boolean): void };
  }
}

function hex(css: string): string | null {
  const m = css.match(/rgba?\((\d+)[, ]+(\d+)[, ]+(\d+)(?:[,/ ]+([\d.]+))?/);
  if (!m || (m[4] !== undefined && Number(m[4]) < 0.99)) return null;
  return '#' + [m[1], m[2], m[3]].map((n) => Number(n).toString(16).padStart(2, '0')).join('');
}

/** First solid background colour at or above `el`. */
function solidAt(el: Element | null): string | null {
  for (let n = el; n; n = n.parentElement) {
    const c = hex(getComputedStyle(n).backgroundColor);
    if (c) return c;
  }
  return null;
}

/** The phone's status bar takes the colour of whatever is at the top of the screen, in either theme. */
export function syncBars() {
  const page = hex(getComputedStyle(root).getPropertyValue('--bg').trim()) ?? solidAt(document.body) ?? '#ffffff';
  const top = solidAt(document.elementFromPoint(innerWidth / 2, 1)) ?? page;
  const bottom = solidAt(document.elementFromPoint(innerWidth / 2, innerHeight - 2)) ?? page;
  for (const m of document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]')) m.content = top;
  try {
    window.PqShell?.setBars(top, bottom, effectiveTheme() === 'dark');
  } catch {
    /* older app build without the bridge */
  }
}

function markChoices() {
  let theme = 'system';
  try {
    theme = localStorage.getItem('pq-theme') || 'system';
  } catch {
    /* keep system */
  }
  for (const b of document.querySelectorAll<HTMLElement>('[data-set-theme]')) b.setAttribute('aria-pressed', String(b.dataset.setTheme === theme));
  for (const b of document.querySelectorAll<HTMLElement>('[data-set-ui]')) b.setAttribute('aria-pressed', String(b.dataset.setUi === currentUi()));
}

/** Wires toggles inside `scope` (default: the whole page). Safe to call again for new content. */
export function initPrefs(scope: ParentNode = document) {
  applyAttributes(currentUi());
  root.lang = currentUi() === 'hi' ? 'hi' : 'en';

  for (const btn of scope.querySelectorAll<HTMLButtonElement>('[data-lang-toggle]:not([data-wired])')) {
    btn.dataset.wired = '1';
    btn.setAttribute('aria-label', 'Switch language / भाषा बदलें');
    btn.addEventListener('click', () => {
      const next: Ui = currentUi() === 'hi' ? 'en' : 'hi';
      save('pq-ui', next);
      setUi(next);
    });
  }

  for (const btn of scope.querySelectorAll<HTMLButtonElement>('[data-theme-toggle]:not([data-wired])')) {
    btn.dataset.wired = '1';
    btn.addEventListener('click', () => {
      const next = effectiveTheme() === 'dark' ? 'light' : 'dark';
      root.dataset.theme = next;
      save('pq-theme', next);
      syncBars();
    });
  }

  // Settings page: pick a language or a theme by name.
  for (const btn of scope.querySelectorAll<HTMLButtonElement>('[data-set-ui]:not([data-wired])')) {
    btn.dataset.wired = '1';
    btn.addEventListener('click', () => {
      const next: Ui = btn.dataset.setUi === 'hi' ? 'hi' : 'en';
      save('pq-ui', next);
      setUi(next);
      markChoices();
    });
  }
  for (const btn of scope.querySelectorAll<HTMLButtonElement>('[data-set-theme]:not([data-wired])')) {
    btn.dataset.wired = '1';
    btn.addEventListener('click', () => {
      const next = btn.dataset.setTheme;
      if (next === 'light' || next === 'dark') {
        root.dataset.theme = next;
        save('pq-theme', next);
      } else {
        delete root.dataset.theme;
        try {
          localStorage.removeItem('pq-theme');
        } catch {
          /* nothing stored */
        }
      }
      markChoices();
      syncBars();
    });
  }
  markChoices();

  if (scope === document) {
    syncBars();
    // Again once the page-change animation is over: until then the top of the screen is a snapshot.
    setTimeout(syncBars, 500);
    matchMedia('(prefers-color-scheme: dark)').addEventListener('change', syncBars);
    document.addEventListener('pq:bars', syncBars);
  }
}
