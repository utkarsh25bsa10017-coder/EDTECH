// API client. Base URL: window.PQ_API_BASE (the native shell may inject it) >
// localStorage "pq-api" > PUBLIC_API_BASE at build time > same origin.
// Auth: Bearer token from login (native app) plus the pr_session cookie the
// server sets for same-origin use.

declare global {
  interface Window {
    PQ_API_BASE?: string;
  }
}

const TOKEN = 'pq-token';
const USER = 'pq-user';
const PACKS = 'pq-packs';

export function apiBase(): string {
  let base = '';
  try {
    base = window.PQ_API_BASE || localStorage.getItem('pq-api') || '';
  } catch {
    base = window.PQ_API_BASE || '';
  }
  if (!base) base = import.meta.env.PUBLIC_API_BASE || '';
  return base.replace(/\/+$/, '');
}

export function getToken(): string | null {
  try {
    return localStorage.getItem(TOKEN);
  } catch {
    return null;
  }
}

export interface Session {
  token: string;
  role: 'admin' | 'student';
  name: string;
}

export function saveSession(s: Session) {
  try {
    localStorage.setItem(TOKEN, s.token);
    localStorage.setItem('pq-known', '1');
    localStorage.setItem(USER, JSON.stringify({ role: s.role, name: s.name }));
  } catch {
    /* private mode: the cookie still works on the same origin */
  }
}

/** Google sign-in sets only the cookie: keep the name and role for the header. */
export function rememberUser(m: { role: string; name: string }) {
  try {
    localStorage.setItem('pq-known', '1');
    localStorage.setItem(USER, JSON.stringify({ role: m.role, name: m.name }));
  } catch {
    /* ignore */
  }
}

export function clearSession() {
  try {
    localStorage.removeItem(TOKEN);
    localStorage.removeItem(USER);
    localStorage.removeItem(PACKS);
  } catch {
    /* ignore */
  }
}

export function cachedUser(): { role: string; name: string } | null {
  try {
    const raw = localStorage.getItem(USER);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

/** status 0 = network error / API unreachable. */
export async function api<T = unknown>(path: string, init: { method?: string; body?: unknown; timeout?: number } = {}): Promise<T> {
  const headers: Record<string, string> = { Accept: 'application/json' };
  const token = getToken();
  if (token) headers.Authorization = `Bearer ${token}`;
  if (init.body !== undefined) headers['Content-Type'] = 'application/json';
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), init.timeout ?? 20000);
  let res: Response;
  try {
    res = await fetch(apiBase() + path, {
      method: init.method ?? (init.body !== undefined ? 'POST' : 'GET'),
      headers,
      body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
      credentials: apiBase() ? 'include' : 'same-origin',
      signal: ctrl.signal,
    });
  } catch {
    throw new ApiError(0, 'network');
  } finally {
    clearTimeout(timer);
  }
  const text = await res.text();
  let data: unknown = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = null;
  }
  if (!res.ok) {
    const err = data && typeof data === 'object' ? (data as { error?: unknown }).error : undefined;
    const msg = (err !== undefined && err !== null ? String(err) : '') || res.statusText || 'error';
    throw new ApiError(res.status, msg);
  }
  if (data === null && text) throw new ApiError(res.status, 'bad json');
  return data as T;
}

export interface Me {
  role: 'admin' | 'student';
  name: string;
  /** Null until added: packs are linked to it, so buying asks for it. */
  phone: string | null;
  email?: string | null;
  /** Signed up with Google. */
  google?: boolean;
  /** Has a password (phone or email sign-in). */
  password?: boolean;
  /** Exams with at least one active pack. */
  passes: string[];
  packs?: { exam: string; tier: string }[];
  /** Monthly mandates that are running, or paid up to a later date. */
  subs?: { id: string; exam: string; tier: string; price: number; status: string; current_end: number | null }[];
}

/** Packs from the last sign-in check: only for what to show. The server decides what opens. */
export function cachedPacks(): { exam: string; tier: string }[] {
  try {
    const p = JSON.parse(localStorage.getItem(PACKS) || '[]');
    return Array.isArray(p) ? p : [];
  } catch {
    return [];
  }
}
export const ownsExam = (exam: string) => cachedPacks().some((p) => p.exam === exam);
/** False until a sign-in check has saved the packs on this device. */
export function packsKnown(): boolean {
  try {
    return localStorage.getItem(PACKS) !== null;
  } catch {
    return true;
  }
}

function rememberPacks(m: Me) {
  const packs = m.role === 'admin' ? [] : (m.packs ?? []);
  try {
    localStorage.setItem(PACKS, JSON.stringify(packs));
  } catch {
    /* private mode */
  }
  if (packs.length) document.documentElement.dataset.buyer = '1';
  else delete document.documentElement.dataset.buyer;
}

/** Where a student's material lives: the dashboard, on one exam and tab. */
export type DashTab = 'papers' | 'mocks' | 'mains' | 'practice' | 'plan' | 'progress';
export function dashHref(exam?: string, tab?: DashTab, more: Record<string, string> = {}): string {
  const q = new URLSearchParams({ ...(exam ? { exam } : {}), ...(tab ? { tab } : {}), ...more }).toString();
  return `${import.meta.env.BASE_URL.replace(/\/+$/, '')}/dashboard/${q ? `?${q}` : ''}`;
}

/** Packs that open everything for an exam. */
const FULL = ['crash', 'complete', 'tre-ctet', 'tre-stet', 'uptet-full'];

/* Same rules as server/src/checkout.rs, for labels only: the server enforces them. */
export function unlocks(m: Me | null, exam: string, kind: string): boolean {
  if (!m) return false;
  if (m.role === 'admin') return true;
  return (m.packs ?? []).some(
    (p) =>
      p.exam === exam &&
      (p.tier === 'prelims-mains' ||
        (p.tier === 'mains' ? kind === 'mains' : kind !== 'mains') &&
        (FULL.includes(p.tier) ||
        p.tier === 'mains' ||
        kind === 'pyq' ||
        (p.tier === 'pass' && kind !== 'probable') ||
        ((p.tier === 'fast2' || p.tier === 'uptet-mock') && (kind === 'mock' || kind === 'topic')) ||
        (p.tier === 'probable' && kind === 'probable'))),
  );
}

/** Already has this pack, or one that includes it, for every exam it covers. */
export function owns(m: Me, exams: string[], tier: string): boolean {
  return exams.every((e) => (m.packs ?? []).some((p) => p.exam === e && (p.tier === tier || p.tier === 'prelims-mains' || (FULL.includes(p.tier) && tier !== 'mains' && tier !== 'prelims-mains') || (p.tier === 'pass' && tier === 'fast2'))));
}

/** Cheapest pack that opens a paper of this kind. */
export const tierFor = (kind: string, exam = '') => (kind === 'mains' ? 'mains' : exam === 'mppsc' ? 'crash' : exam === 'uptet' ? (['mock', 'topic', 'pyq'].includes(kind) ? 'uptet-mock' : 'uptet-full') : kind === 'probable' ? 'probable' : kind === 'mock' ? 'fast2' : 'pass');

/** True if nobody has signed in on this device, so "Create account" should come first. */
export function needsRegister(): boolean {
  try {
    return !localStorage.getItem('pq-known');
  } catch {
    return false;
  }
}

/** The signed-in user; throws ApiError (401 = signed out, 0 = offline). */
export async function fetchMe(): Promise<Me> {
  try {
    const m = await api<Me>('/api/auth/me');
    rememberPacks(m);
    return m;
  } catch (e) {
    if (e instanceof ApiError && (e.status === 401 || e.status === 403)) clearSession();
    throw e;
  }
}

export async function me(): Promise<Me | null> {
  return fetchMe().catch(() => null);
}

/* ------------------------------------------------- attempts (offline queue) */

const QUEUE = 'pq-attempt-queue';

export interface Attempt {
  exam: string;
  paper: string;
  answers: (number | null)[];
  score: number;
  total: number;
  topics: Record<string, [number, number]>;
  /** Per-question result and time (qtimer.ts Detail). */
  detail?: unknown;
}

function readQueue(): Attempt[] {
  try {
    return JSON.parse(localStorage.getItem(QUEUE) || '[]');
  } catch {
    return [];
  }
}

function writeQueue(q: Attempt[]) {
  try {
    if (q.length) localStorage.setItem(QUEUE, JSON.stringify(q.slice(-20)));
    else localStorage.removeItem(QUEUE);
  } catch {
    /* ignore */
  }
}

/** Posts the attempt; if the API is unreachable it is queued and retried on the next page load. */
export async function postAttempt(a: Attempt) {
  try {
    await api('/api/attempts', { body: a });
  } catch (e) {
    if (e instanceof ApiError && e.status >= 400 && e.status < 500) return; // rejected: don't retry
    writeQueue([...readQueue(), a]);
  }
}

export async function flushAttempts() {
  const q = readQueue();
  if (!q.length) return;
  const left: Attempt[] = [];
  for (const a of q) {
    try {
      await api('/api/attempts', { body: a });
    } catch (e) {
      if (!(e instanceof ApiError && e.status >= 400 && e.status < 500)) left.push(a);
    }
  }
  writeQueue(left);
}
