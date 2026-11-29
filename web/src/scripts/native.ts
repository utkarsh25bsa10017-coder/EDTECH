// Inside the Android, Windows and Mac apps the page runs in a webview that can't
// open new tabs, take payments or print. Those go to the system browser.
declare global {
  interface Window {
    __TAURI_INTERNALS__?: { invoke(cmd: string, args: Record<string, unknown>): Promise<unknown> };
  }
}

export const SITE = 'https://edtech-ashy-three.vercel.app';
export const isApp = (): boolean => typeof window !== 'undefined' && !!window.__TAURI_INTERNALS__;

export function openExternal(url: string) {
  const abs = new URL(url, SITE).href;
  if (!isApp()) return void window.open(abs, '_blank', 'noopener');
  window.__TAURI_INTERNALS__!.invoke('plugin:opener|open_url', { url: abs }).catch(() => undefined);
}

export function initNative() {
  if (!isApp()) return;
  document.documentElement.dataset.app = '1';
  document.addEventListener(
    'click',
    (e) => {
      const a = (e.target as HTMLElement).closest?.<HTMLAnchorElement>('a[href]');
      if (!a) return;
      const raw = a.getAttribute('href') ?? '';
      const u = new URL(a.href, location.href);
      const outside = /^https?:$/.test(u.protocol) && u.origin !== location.origin;
      // Checkout, printing and Google sign-in need a real browser.
      const web = u.origin === location.origin && (/\/buy\/$/.test(u.pathname) || /\/(booklet|sheet)\/$/.test(u.pathname) || /mode=(booklet|sheet)/.test(u.search) || u.pathname.startsWith('/api/'));
      if (!outside && !web && !/^(mailto|tel):/.test(raw)) return;
      e.preventDefault();
      e.stopPropagation();
      openExternal(web ? u.pathname + u.search : a.href);
    },
    true,
  );
}
