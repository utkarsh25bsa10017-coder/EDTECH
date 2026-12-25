// Papers with "answer one of these parts" (UPTET: Language II, and Maths and Science or Social Studies).
// The real exam takes this choice before the test, so we ask first and open only the chosen parts:
// the student sees exactly the questions they will answer.
import { bi, esc, forget, load, save, tr, type Bi, type Choice, type PaperData } from './paper.ts';

const LAST = (exam: string) => `pq-pick:${exam}`;
const MINE = (p: PaperData) => `pq-pick:${p.exam}/${p.id}`;

export const canPick = (p: PaperData) => !!p.choices?.length && p.choices.every((c) => c.choose === 1 && !c.require_one_of?.length);

const cut = (n: Bi, part: 0 | 1): Bi => {
  const f = (s: string) => (s.includes(':') ? s.split(':') : [s, s]).map((x) => x.trim())[part];
  return { en: f(n.en), hi: f(n.hi) };
};

/** What the study plan already knows about this student (planpage.ts). */
function fromPlan(c: Choice, name: (id: string) => string): string | undefined {
  const t = load<{ paper?: string; lang?: string }>('pq-uptet-take');
  const want = ({ en: 'English', sa: 'Sanskrit', ur: 'Urdu' } as Record<string, string>)[t?.lang ?? ''];
  const stream = ({ '2m': 'Mathematics and Science', '2s': 'Social Studies' } as Record<string, string>)[t?.paper ?? ''];
  return c.sections.find((id) => name(id) === want || name(id) === stream);
}

/** Asks for one part per choice; resolves with the paper cut down to those parts. */
export function pickParts(root: HTMLElement, paper: PaperData): Promise<PaperData> {
  const before = load<string[]>(MINE(paper));
  const last = load<string[]>(LAST(paper.exam)) ?? [];
  const sec = (id: string) => paper.sections.find((s) => s.id === id)!;
  // Section letters differ between papers, so the last choice is remembered by name.
  const name = (id: string) => cut(sec(id).name, 1).en;
  const fields = paper.choices!
    .map((c, k) => {
      const on = c.sections.find((id) => before?.includes(id)) ?? c.sections.find((id) => last.includes(name(id))) ?? fromPlan(c, name) ?? c.sections[0];
      return `<fieldset class="pick-set"><legend>${bi(cut(sec(c.sections[0]).name, 0))}</legend>${c.sections
        .map((id) => `<label class="check"><input type="radio" name="part${k}" value="${esc(id)}" ${id === on ? 'checked' : ''} /> <span>${bi(cut(sec(id).name, 1))}</span></label>`)
        .join('')}</fieldset>`;
    })
    .join('');
  root.innerHTML = `<form class="container narrow page-pad" data-pick><div class="panel">
      <h1 class="h-md">${bi(paper.title)}</h1>
      <p>${bi(tr('Choose the parts you take, as in your exam form.', 'अपने आवेदन के अनुसार भाग चुनें।'))}</p>
      ${fields}
      <div class="row-actions"><button class="btn btn-primary" type="submit">${bi(tr('Continue', 'आगे बढ़ें'))}</button></div>
    </div></form>`;
  return new Promise((ok) => {
    root.querySelector<HTMLFormElement>('[data-pick]')!.addEventListener('submit', (e) => {
      e.preventDefault();
      const picked = [...root.querySelectorAll<HTMLInputElement>('input:checked')].map((i) => i.value);
      // A saved run belongs to the parts it was started with.
      if (before && before.join() !== picked.join()) for (const k of ['pq-run:test', 'pq-run:omr', 'pq-practice', 'pq-last']) forget(`${k}:${paper.exam}/${paper.id}`);
      save(MINE(paper), picked);
      save(LAST(paper.exam), [...picked.map(name), ...last.filter((x) => !paper.choices!.some((c) => c.sections.some((id) => name(id) === x)))]);
      const off = new Set(paper.choices!.flatMap((c) => c.sections).filter((id) => !picked.includes(id)));
      ok({ ...paper, choices: undefined, sections: paper.sections.filter((s) => !off.has(s.id)) });
    });
  });
}
