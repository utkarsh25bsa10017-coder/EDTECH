// Exam info: the date line per exam (chatbot, WhatsApp bot and exam pages use it),
// notes for the chatbot, and the notices the feed job found.
import { api } from '../api.ts';
import type { Mount } from './ctx.ts';
import { badge, errMsg, esc, examName, timeCell, toast } from './util.ts';

interface Fact { exam: string; en: string; hi: string; status: string; source: string; as_of: string }
interface Update { id: number; exam: string; kind: string; title: string; url: string; seen: number; hidden: boolean }
interface Data { facts: Fact[]; updates: Update[]; used_today: number; daily_limit: number }

const KIND: Record<string, ['ok' | 'info' | 'neutral', string]> = { official: ['ok', 'Official'], admin: ['info', 'Your note'], news: ['neutral', 'News'] };
const safeUrl = (u: string) => (/^https?:\/\//i.test(u) ? u : '#');

export const mountExamInfo: Mount = (el, ctx) => {
  const field = (label: string, name: string, value: string) => `<label class="field"><span>${label}</span><input name="${name}" value="${esc(value)}" required maxlength="400" /></label>`;
  async function load() {
    let d: Data;
    try {
      d = await api<Data>('/api/admin/exam-info');
    } catch (e) {
      el.innerHTML = `<h1>Exam info</h1><p class="form-err">${esc(errMsg(e))}</p>`;
      return;
    }
    el.innerHTML = `<div class="a-page-h"><h1>Exam info</h1></div>
      <p class="a-dim">AI requests today: ${d.used_today} of ${d.daily_limit}</p>
      <section class="a-card a-ei"><h2>Dates students see</h2>
        <p class="a-dim">Used by the chatbot and the exam pages. Change it when a commission announces something.</p>
        ${d.facts
          .map(
            (f) => `<details><summary><strong>${esc(examName(f.exam))}</strong> ${badge(f.status, f.status === 'official' ? 'ok' : f.status === 'tentative' ? 'info' : 'neutral')} <span class="a-dim">checked ${esc(f.as_of)}</span><br>${esc(f.en)}</summary>
          <form class="form" data-fact="${esc(f.exam)}">${field('English', 'en', f.en)}${field('Hindi', 'hi', f.hi)}${field('Source link', 'source', f.source)}
          <label class="field"><span>Status</span><select name="status">${['official', 'tentative', 'unconfirmed'].map((s) => `<option ${s === f.status ? 'selected' : ''}>${s}</option>`).join('')}</select></label>
          <button class="btn btn-primary" type="submit">Save</button></form></details>`,
          )
          .join('')}</section>
      <section class="a-card a-ei"><h2>Add a note for the chatbot</h2>
        <form class="form" data-note><label class="field"><span>Exam</span><select name="exam">${ctx.exams.map((e) => `<option value="${esc(e)}">${esc(examName(e))}</option>`).join('')}</select></label>
        ${field('Note', 'title', '')}${field('Source link', 'url', '')}<button class="btn btn-primary" type="submit">Add note</button></form></section>
      <section class="a-card a-ei"><h2>Notices and headlines found</h2>
        <p class="a-dim">The chatbot uses the last 30 days. Hide anything wrong.</p>
        ${d.updates.length ? `<ul class="a-ei-list">${d.updates.map((u) => `<li class="${u.hidden ? 'a-dim' : ''}"><span>${badge(KIND[u.kind]?.[1] ?? u.kind, KIND[u.kind]?.[0] ?? 'neutral')} <strong>${esc(examName(u.exam))}</strong> ${timeCell(u.seen)}<br><a href="${esc(safeUrl(u.url))}" target="_blank" rel="noopener noreferrer">${esc(u.title)}</a></span><button class="btn" type="button" data-hide="${u.id}" data-to="${u.hidden ? 0 : 1}">${u.hidden ? 'Show' : 'Hide'}</button></li>`).join('')}</ul>` : '<p>Nothing yet. The feed runs every 3 hours.</p>'}</section>`;
  }
  const onSubmit = async (e: Event) => {
    e.preventDefault();
    const f = e.target as HTMLFormElement;
    const body = Object.fromEntries(new FormData(f));
    try {
      await api(f.dataset.fact ? `/api/admin/exam-info/facts/${f.dataset.fact}` : '/api/admin/exam-info', { body });
      toast('Saved');
      await load();
    } catch (x) {
      toast(errMsg(x));
    }
  };
  const onClick = async (e: Event) => {
    const b = (e.target as HTMLElement).closest<HTMLElement>('[data-hide]');
    if (!b) return;
    try {
      await api(`/api/admin/exam-info/updates/${b.dataset.hide}`, { body: { hidden: b.dataset.to === '1' } });
      await load();
    } catch (x) {
      toast(errMsg(x));
    }
  };
  el.addEventListener('submit', onSubmit);
  el.addEventListener('click', onClick);
  void load();
  return {
    destroy() {
      el.removeEventListener('submit', onSubmit);
      el.removeEventListener('click', onClick);
    },
  };
};
