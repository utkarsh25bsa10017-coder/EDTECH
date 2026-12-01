// Meta Pixel events. The pixel only loads when PUBLIC_META_PIXEL_ID is set
// (see components/Pixel.astro); otherwise these calls do nothing.
declare global {
  interface Window {
    fbq?: (...args: unknown[]) => void;
  }
}

/** False once the visitor turns ad measurement off (privacy page) or sends Global Privacy Control. */
export function adsOk(): boolean {
  try {
    return localStorage.getItem('pq-ads') !== 'off' && !(navigator as { globalPrivacyControl?: boolean }).globalPrivacyControl;
  } catch {
    return false;
  }
}

/** Keeps the campaign tags of the latest ad click for this visit; they go on the order. */
export function saveUtm() {
  try {
    if (/[?&]utm_/.test(location.search)) sessionStorage.setItem('pq-utm', location.search.slice(1, 500));
  } catch {
    /* ignore */
  }
}
export function savedUtm(): string {
  try {
    return sessionStorage.getItem('pq-utm') ?? '';
  } catch {
    return '';
  }
}

export function track(event: 'ViewContent' | 'Lead' | 'AddToCart' | 'InitiateCheckout' | 'Purchase', params: Record<string, unknown> = {}, eventID?: string) {
  if (!adsOk()) return;
  try {
    // The server sends the same purchase with the same id, so Meta counts it once.
    window.fbq?.('track', event, params, eventID ? { eventID } : undefined);
  } catch {
    /* blocked by an extension: ignore */
  }
}

/** Every element with data-buy fires AddToCart when clicked; the checkout page fires InitiateCheckout on Pay. */
export function wireBuyButtons(root: ParentNode = document) {
  for (const el of root.querySelectorAll<HTMLElement>('[data-buy]:not([data-buy-wired])')) {
    el.dataset.buyWired = '1';
    el.addEventListener('click', () => {
      track('AddToCart', {
        content_name: el.dataset.buy,
        content_category: el.dataset.exam,
        value: Number(el.dataset.price) || undefined,
        currency: 'INR',
      });
    });
  }
}
