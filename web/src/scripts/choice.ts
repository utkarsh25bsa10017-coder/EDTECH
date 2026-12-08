// Optional blocks: "answer `choose` of these sections" (BPSC TRE Social Science prints History,
// Geography, Economics and Political Science; the candidate answers 2, at least one of History or Geography).
// A block counts as chosen once any option in it is marked ("not attempted" included). If more than
// `choose` blocks have a mark, the first `choose` in booklet order are scored. If fewer, the first
// unmarked blocks in booklet order fill the gap (a required block first), so a blank paper still
// answers for `choose` blocks. Blocks not chosen score nothing and carry no blank-row penalty.
import { NOT_ATTEMPTED, type Bi, type Choice, type Item, type PaperData, type Section } from './paper.ts';

export interface Picked {
  /** Ids of optional sections that are not scored. */
  off: Set<string>;
  /** Groups whose scored blocks miss every `require_one_of` block (the paper's rule is broken). */
  broken: Choice[];
}

const NONE: Picked = { off: new Set(), broken: [] };

/** The group's sections in booklet order. */
function blocks(paper: PaperData, g: Choice): Section[] {
  return paper.sections.filter((s) => g.sections.includes(s.id));
}

export function choiceOf(paper: PaperData, sectionId: string): Choice | undefined {
  return paper.choices?.find((g) => g.sections.includes(sectionId));
}

/** Which optional blocks are scored for these answers (indexed by Item.i). */
export function pickBlocks(paper: PaperData, list: Item[], answers: readonly (number | null | undefined)[]): Picked {
  if (!paper.choices?.length) return NONE;
  const off = new Set<string>();
  const broken: Choice[] = [];
  for (const g of paper.choices) {
    const all = blocks(paper, g).map((s) => s.id);
    const marked = new Set(list.filter((it) => all.includes(it.section.id) && answers[it.i] !== null && answers[it.i] !== undefined).map((it) => it.section.id));
    const on = all.filter((id) => marked.has(id)).slice(0, g.choose);
    const req = g.require_one_of ?? [];
    if (on.length < g.choose) {
      const rest = all.filter((id) => !on.includes(id));
      if (req.length && !on.some((id) => req.includes(id))) rest.sort((a, b) => Number(req.includes(b)) - Number(req.includes(a)));
      on.push(...rest.slice(0, g.choose - on.length));
    }
    for (const id of all) if (!on.includes(id)) off.add(id);
    if (req.length && !on.some((id) => req.includes(id))) broken.push(g);
  }
  return { off, broken };
}

/** Questions a candidate answers (printed questions minus the blocks left out). */
export function answerCount(paper: PaperData): number {
  let n = paper.sections.reduce((k, s) => k + s.questions.length, 0);
  for (const g of paper.choices ?? []) n -= blocks(paper, g).slice(g.choose).reduce((k, s) => k + s.questions.length, 0);
  return n;
}

/** Block names without the part prefix they share ("Part III: History" -> "History"), and that prefix. */
function names(secs: Section[]): { part: Bi | null; names: Bi[] } {
  const cut = (xs: string[]) => {
    let p = xs[0] ?? '';
    for (const x of xs) while (!x.startsWith(p)) p = p.slice(0, -1);
    const k = p.lastIndexOf(':');
    return k > 0 ? xs[0].slice(0, k + 1) : '';
  };
  const en = cut(secs.map((s) => s.name.en));
  const hi = cut(secs.map((s) => s.name.hi));
  return {
    part: en && hi ? { en: en.slice(0, -1).trim(), hi: hi.slice(0, -1).trim() } : null,
    names: secs.map((s) => ({ en: s.name.en.slice(en.length).trim(), hi: s.name.hi.slice(hi.length).trim() })),
  };
}

const list = (xs: string[], and: string) => (xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} ${and} ${xs[xs.length - 1]}`);

/** Short names of some optional sections ("History and Geography"; `or`: "History or Geography"). */
export function blockNames(paper: PaperData, ids: Iterable<string>, or = false): Bi {
  const want = new Set(ids);
  const out: Bi[] = [];
  for (const g of paper.choices ?? []) {
    const secs = blocks(paper, g);
    names(secs).names.forEach((n, k) => want.has(secs[k].id) && out.push(n));
  }
  return { en: list(out.map((n) => n.en), or ? 'or' : 'and'), hi: list(out.map((n) => n.hi), or ? 'या' : 'और') };
}

/** One line per group, e.g. "Part III: answer 2 of the 4 blocks". */
export function choiceShort(paper: PaperData, g: Choice): Bi {
  const { part } = names(blocks(paper, g));
  const n = blocks(paper, g).length;
  return {
    en: `${part ? `${part.en}: ` : ''}answer any ${g.choose} of these ${n} blocks`,
    hi: `${part ? `${part.hi}: ` : ''}इन ${n} खण्डों में से कोई ${g.choose} हल करें`,
  };
}

/** The full rule, one entry per group: shown in the test and practice instructions and on the booklet cover. */
export function choiceRules(paper: PaperData): Bi[] {
  return (paper.choices ?? []).map((g) => {
    const secs = blocks(paper, g);
    const { part, names: ns } = names(secs);
    const req = ns.filter((_, k) => (g.require_one_of ?? []).includes(secs[k].id));
    const hasSkip = secs.some((s) => s.questions.some((q) => q.options.length === 5 && NOT_ATTEMPTED.test(`${q.options[4].en} ${q.options[4].hi}`)));
    const pen = !!paper.unmarked_penalty;
    const en = [
      `${part ? `${part.en}: ` : ''}answer any ${g.choose} of the ${secs.length} blocks (${ns.map((n) => n.en).join(', ')})${req.length ? `; at least one must be ${list(req.map((n) => n.en), 'or')}` : ''}.`,
      `A block counts as chosen as soon as you mark any option in it${hasSkip ? ', "not attempted" (E) included, so leave the blocks you skip completely blank' : ''}.`,
      `If you mark answers in more than ${g.choose} blocks, only the first ${g.choose} in booklet order are scored.`,
      `The blocks you do not choose are not scored${pen ? ' and their blank rows cost nothing' : ''}; maximum marks count ${g.choose} blocks.`,
    ].join(' ');
    const hi = [
      `${part ? `${part.hi}: ` : ''}${secs.length} खण्डों (${ns.map((n) => n.hi).join(', ')}) में से कोई ${g.choose} खण्ड हल करें${req.length ? `; इनमें कम से कम एक ${list(req.map((n) => n.hi), 'या')} होना चाहिए` : ''}।`,
      `किसी खण्ड में कोई भी विकल्प भरते ही${hasSkip ? ', "अनुत्तरित" (E) भी,' : ''} वह खण्ड चुना हुआ माना जाएगा${hasSkip ? '; इसलिए जो खण्ड छोड़ें उन्हें पूरी तरह खाली छोड़ें' : ''}।`,
      `${g.choose} से अधिक खण्डों में उत्तर भरने पर पुस्तिका के क्रम में पहले ${g.choose} खण्ड ही जांचे जाएंगे।`,
      `न चुने गए खण्डों के अंक नहीं गिने जाएंगे${pen ? ' और उनकी खाली पंक्तियों पर कोई अंक नहीं कटेगा' : ''}; पूर्णांक में ${g.choose} खण्ड गिने जाते हैं।`,
    ].join(' ');
    return { en, hi };
  });
}
