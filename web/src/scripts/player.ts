// Entry point for every paper view. Free papers: static page with embedded
// JSON. Paid papers: /play/?exam=&paper=&mode= fetches from the API.
import { api, ApiError, dashHref, ownsExam } from './api.ts';
import { config } from './config.ts';
import { BASE, loadErrorHtml, loadPaper, PaperLoadError, tr, type PaperData } from './paper.ts';
import { initPrefs } from './prefs.ts';
import { canPick, pickParts } from './pickparts.ts';
import { needsChoice, showChoice } from './pretest.ts';

type Mode = 'practice' | 'test' | 'omr' | 'booklet' | 'sheet';
const MODES: Mode[] = ['practice', 'test', 'omr', 'booklet', 'sheet'];

/** Written papers have no options or answer key, so they have their own screen. */
async function startMains(root: HTMLElement, exam: string, id: string) {
  const home = ownsExam(exam) ? dashHref(exam, 'mains') : `${BASE}/${exam}/mains/`;
  try {
    if (!/^[a-z0-9-]+$/.test(exam) || !/^[a-z0-9-]+$/.test(id)) throw new PaperLoadError('notfound');
    const { isMains, mountMains } = await import('./mains.ts');
    const p = await api<unknown>(`/api/papers/${exam}/${id}`);
    if (!isMains(p)) throw new PaperLoadError('bad');
    document.title = `${p.title.en} | Prashnottar`;
    mountMains(root, p, { examHref: home });
  } catch (e) {
    const s = e instanceof ApiError ? e.status : -1;
    const kind = e instanceof PaperLoadError ? e.kind : s === 401 ? 'signin' : s === 402 || s === 403 ? 'nopass' : s === 404 ? 'notfound' : s === 0 ? 'offline' : 'bad';
    root.innerHTML = `<div class="container narrow page-pad">${loadErrorHtml(kind, exam, BASE)}</div>`;
  }
  initPrefs(root);
}

export async function startPlayer() {
  const root = document.getElementById('app');
  if (!root) return;
  const qs = new URLSearchParams(location.search);
  const embedded = !!document.getElementById('paper-data');
  const modeRaw = root.dataset.mode || qs.get('mode') || 'practice';
  const mode: Mode = (MODES as string[]).includes(modeRaw) ? (modeRaw as Mode) : 'practice';

  if (qs.get('mode') === 'mains') return startMains(root, qs.get('exam') ?? '', qs.get('paper') ?? '');

  let paper: PaperData;
  try {
    paper = await loadPaper();
  } catch (e) {
    const kind = e instanceof PaperLoadError ? e.kind : 'bad';
    root.innerHTML = `<div class="container narrow page-pad">${loadErrorHtml(kind, qs.get('exam') ?? '', BASE)}</div>`;
    initPrefs();
    return;
  }

  const link = (m: Mode) => (embedded ? `${BASE}/${paper.exam}/${paper.id}/${m}/` : `${BASE}/play/?exam=${paper.exam}&paper=${encodeURIComponent(paper.id)}&mode=${m}`);
  const examHref = !ownsExam(paper.exam)
    ? `${BASE}/${paper.exam}/`
    : paper.kind === 'mock'
      ? dashHref(paper.exam, 'mocks')
      : paper.free
        ? dashHref(paper.exam)
        : dashHref(paper.exam, 'papers', { sub: paper.kind });
  const examName = config().exams[paper.exam] ?? tr(paper.exam, paper.exam);
  document.title = `${paper.title.en} · ${examName.en} | Prashnottar`;
  if (embedded && (mode === 'practice' || mode === 'test' || mode === 'omr') && (await needsChoice(paper))) {
    const chosen = showChoice(root, paper, link, mode === 'omr' ? 'test' : mode);
    initPrefs(root);
    await chosen;
  }
  if (canPick(paper)) {
    const cut = pickParts(root, paper);
    initPrefs(root);
    paper = await cut;
  }
  root.innerHTML = '';

  if (mode === 'practice') {
    const { mountPractice } = await import('./practice.ts');
    mountPractice(root, paper, { examHref, testHref: link('test') });
  } else if (mode === 'test' || mode === 'omr') {
    const { mountCbt } = await import('./cbt.ts');
    mountCbt(root, paper, { omr: mode === 'omr', examHref, practiceHref: link('practice') });
  } else if (mode === 'booklet') {
    const { mountBooklet } = await import('./booklet.ts');
    mountBooklet(root, paper, { examHref, examName, sheetHref: link('sheet') });
  } else {
    const { mountSheet } = await import('./booklet.ts');
    mountSheet(root, paper, { examHref, examName, bookletHref: link('booklet') });
  }
  // Wire the language toggles the views just rendered.
  initPrefs(root);
}
