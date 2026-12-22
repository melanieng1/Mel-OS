// Mel OS · Learning (Library): courses, notes and saves she's learning from.
import { html, render, on, pageHead, modal, field, input, textarea, select, toast, empty, progress, ago, holoClass, lucide, filterSelect } from '../ui.js';
import { guessSource } from '../ai.js';
import { linkField, wireLinkImport, listOf, PLATFORM } from '../link-import.js';

const KINDS = [['course', 'Courses', 'course'], ['note', 'Notes', 'note'], ['save', 'Saves', 'save']];
const NOUN = { course: ['course', 'courses'], note: ['note', 'notes'], save: ['save', 'saves'] };
const S = { kind: 'course', tag: 'all', q: '' };

/** Lucide icon for an item, guessed from its tags and title; falls back to one per kind. */
const ICON_RULES = [
  [/japan|language|french|spanish|korean|mandarin|cantonese/, 'languages'],
  [/pottery|ceramic|glaze|clay|wheel/, 'amphora'],
  [/\bai\b|prompt/, 'sparkles'],
  [/code|supabase|dev|mel os|javascript|sql/, 'code'],
  [/figma|design|type|typograph|\bux\b|\bui\b/, 'pen-tool'],
  [/money|tax|tfsa|rrsp|fhsa|adulting|financ|invest/, 'piggy-bank'],
  [/book|reading|\bread\b/, 'book-open'],
  [/music|piano|guitar|sing/, 'music'],
  [/photo|camera|film/, 'camera'],
  [/cook|recipe|bake/, 'chef-hat'],
  [/research/, 'search'],
];
const KIND_ICON = { course: 'graduation-cap', note: 'sticky-note', save: 'bookmark' };
export const learnIcon = (it) => {
  const s = `${(it.tags || []).join(' ')} ${it.title || ''}`.toLowerCase();
  return (ICON_RULES.find(([re]) => re.test(s)) || [null, KIND_ICON[it.kind] || 'graduation-cap'])[1];
};

/** Where a save came from: Instagram, TikTok, YouTube or the site's host name. */
const srcOf = (url) => {
  const s = guessSource(url);
  if (s === 'instagram') return ['Instagram', 'camera'];
  if (s === 'tiktok') return ['TikTok', 'play'];
  if (/youtube\.com|youtu\.be/i.test(url || '')) return ['YouTube', 'play'];
  try { return [new URL(url).hostname.replace(/^www\./, ''), 'link']; } catch { return null; }
};

const undoToast = (msg, undo, ms = 5000) => toast(msg, ms, { label: 'Undo', onClick: undo });

function editItem(db, it = null, kind = 'note') {
  const v = { kind, status: 'active', ...(it || {}) };
  const m = modal({
    title: it ? 'Edit' : `Add ${({ course: 'a course', note: 'a note', save: 'a save' })[v.kind]}`, wide: v.kind === 'note',
    body: html`${field('Type', select('kind', [['course', 'Course'], ['note', 'Note'], ['save', 'Save']], v.kind))}
      ${linkField({ name: 'url', value: v.url, hint: 'Paste a YouTube, TikTok, Instagram, course or article link to fill in the title and notes.' })}
      ${field('Title', input('title', v.title, 'text', 'required'))}
      <div class="grid cols-3 l-course-only" style="gap:10px">${field('Lessons done', input('progress', v.progress, 'number', 'min="0"'))}${field('Total lessons', input('total', v.total, 'number', 'min="0"'))}${field('Status', select('status', [['active', 'Active'], ['paused', 'Paused'], ['done', 'Done']], v.status))}</div>
      <div class="l-course-only">${field('Next step', input('next_step', v.next_step))}</div>
      ${field(v.kind === 'note' ? 'Note' : 'Notes', textarea('body', v.body, `style="min-height:${v.kind === 'note' ? 200 : 70}px"`))}
      ${field('Tags (comma separated)', input('tags', (v.tags || []).join(', ')))}`,
    danger: it ? { label: 'Delete', onClick: async () => {
      const copy = { ...it };
      await db.remove('learning_items', it.id);
      undoToast(`Deleted “${it.title}”`, () => db.insert('learning_items', copy));
    } } : null,
    onSubmit: async (f) => {
      const row = { ...f, tags: f.tags ? f.tags.split(',').map((t) => t.trim().toLowerCase()).filter(Boolean) : [] };
      if (row.kind !== 'course') { delete row.progress; delete row.total; delete row.next_step; row.status = row.status || 'active'; }
      if (row.kind === 'course' && row.total && row.progress >= row.total) row.status = 'done';
      if (it) { await db.update('learning_items', it.id, row); return; }
      const rec = await db.insert('learning_items', row);
      if (row.kind !== S.kind) S.kind = row.kind;
      undoToast(`Added to ${NOUN[row.kind][1]}`, () => db.remove('learning_items', rec.id));
    },
  });
  // Lessons, status and next step only make sense for a course.
  const kindSel = m.el.querySelector('select[name="kind"]');
  const sync = () => m.el.querySelectorAll('.l-course-only').forEach((n) => { n.hidden = kindSel.value !== 'course'; });
  kindSel.addEventListener('change', sync); sync();
  const form = m.el.querySelector('form');
  wireLinkImport(m.el, db, (x) => {
    const got = [];
    const set = (name, val, label) => { const f = form[name]; if (val && f && !f.value.trim()) { f.value = val; got.push(label); } };
    set('title', x.title, 'the title');
    const by = x.author ? `By ${x.author}${x.platform && x.platform !== 'web' ? ` on ${PLATFORM[x.platform].label}` : x.site ? ` · ${x.site}` : ''}` : '';
    set('body', [by, x.description].filter(Boolean).join('\n\n').slice(0, 1200), 'notes');
    // A link on its own is a save unless she picked course.
    if (!it && kindSel.value === 'note') { kindSel.value = 'save'; sync(); }
    return listOf(got);
  });
}

const tagsRow = (it, fromTD) => html`<div class="row wrap l-tags">${fromTD.has(it.id) ? html`<span class="tag l-td">${lucide('brain', 11)} Thought Dump</span>` : ''}${(it.tags || []).map((t) => html`<span class="tag">${t}</span>`)}</div>`;

const courseCard = (c, fromTD) => {
  const pct = c.total ? Math.round(((c.progress || 0) / c.total) * 100) : 0;
  const state = c.status === 'done' ? 'Finished' : c.status === 'paused' ? 'Paused' : `${c.progress || 0} of ${c.total || '?'} lessons`;
  return html`<article class="card l-card ${c.status === 'done' ? 'l-done' : ''}" data-act="open" data-id="${c.id}" tabindex="0" role="button" aria-label="${c.title}">
    <div class="row"><span class="l-icon ${holoClass(c.title)}">${lucide(c.status === 'done' ? 'circle-check' : learnIcon(c), 17)}</span><div class="grow"><b class="l-title">${c.title}</b><span class="muted small" style="display:block">${state} · ${ago(c.updated_at)}</span></div><span class="num l-pct">${pct}%</span></div>
    ${progress(pct)}
    ${c.status !== 'done' ? html`<div class="spread l-next"><span class="small ink2 truncate"><span class="caps">Next</span> ${c.next_step || 'Add a next step'}</span><button class="btn btn-sm" data-act="step" data-id="${c.id}">${lucide('plus', 12)} 1 lesson</button></div>` : ''}
    ${tagsRow(c, fromTD)}
  </article>`;
};
const noteCard = (n, fromTD) => html`<article class="card l-card" data-act="open" data-id="${n.id}" tabindex="0" role="button" aria-label="${n.title}">
  <div class="row l-notehead"><span class="l-ic-sm">${lucide(learnIcon(n), 14)}</span><b class="l-title grow">${n.title}</b></div>
  <p class="ink2 small l-body">${n.body || ''}</p>
  <div class="spread">${tagsRow(n, fromTD)}<span class="tiny muted nowrap">${ago(n.updated_at)}</span></div>
</article>`;
const saveCard = (s, fromTD) => {
  const src = fromTD.has(s.id) && !s.url ? ['Thought Dump', 'brain'] : srcOf(s.url);
  return html`<article class="card l-card l-save" data-act="open" data-id="${s.id}" tabindex="0" role="button" aria-label="${s.title}">
    <div class="l-savethumb ${holoClass(s.title)}">${src ? html`<span class="l-src">${lucide(src[1], 11)} ${src[0]}</span>` : ''}<span class="l-thumbic">${lucide(learnIcon(s), 26, 1.6)}</span></div>
    <b class="l-title">${s.title}</b>
    ${s.body ? html`<p class="muted small l-savebody">${s.body}</p>` : ''}
    <div class="spread">${tagsRow(s, fromTD)}${s.url ? html`<a class="btn btn-sm" href="${s.url}" target="_blank" rel="noopener" data-act="link">Open ${lucide('external-link', 12)}</a>` : ''}</div>
  </article>`;
};
const CARD = { course: courseCard, note: noteCard, save: saveCard };

export default {
  title: 'Learning',
  async render(el, ctx) {
    const { db } = ctx;
    const [items, thoughts] = await Promise.all([db.list('learning_items', { order: '-updated_at' }), db.list('thoughts')]);
    // Items filed from Thought Dump keep a link back through the thought's routed_id.
    const fromTD = new Set(thoughts.filter((t) => t.routed_table === 'learning_items' && t.routed_id).map((t) => t.routed_id));
    const kindOf = (i) => i.kind || 'note';
    const ofKind = items.filter((i) => kindOf(i) === S.kind);
    const tags = [...new Set(ofKind.flatMap((i) => i.tags || []))].sort();
    if (S.tag !== 'all' && !tags.includes(S.tag)) S.tag = 'all';

    const matchQ = (i) => { const q = S.q.trim().toLowerCase(); return !q || [i.title, i.body, i.next_step, i.url, ...(i.tags || [])].join(' ').toLowerCase().includes(q); };
    const counts = () => Object.fromEntries(KINDS.map(([k]) => [k, items.filter((i) => kindOf(i) === k && matchQ(i)).length]));
    const segTpl = () => { const c = counts(); return html`${KINDS.map(([k, l]) => html`<button class="${S.kind === k ? 'active' : ''}" data-act="kind" data-value="${k}">${l} <span class="muted tiny">${c[k]}</span></button>`)}`; };
    const listTpl = () => {
      let list = ofKind.filter((i) => (S.tag === 'all' || (i.tags || []).includes(S.tag)) && matchQ(i));
      if (S.kind === 'course') list = list.sort((a, b) => (a.status === 'done') - (b.status === 'done'));
      if (!list.length) {
        if (!ofKind.length) return html`<div class="card l-empty" style="grid-column:1/-1">${empty(`No ${NOUN[S.kind][1]} yet. Add one, or capture it in Thought Dump.`)}</div>`;
        const c = counts(); const other = KINDS.filter(([k]) => k !== S.kind && c[k]);
        return html`<div class="card l-empty" style="grid-column:1/-1">${empty(`No ${NOUN[S.kind][1]} match.`)}${S.q && other.length ? html`<div class="row wrap l-elsewhere">${other.map(([k]) => html`<button class="chip" data-act="kind" data-value="${k}">${c[k]} ${NOUN[k][c[k] === 1 ? 0 : 1]} ${c[k] === 1 ? 'matches' : 'match'}</button>`)}</div>` : ''}</div>`;
      }
      return html`${list.map((i) => CARD[S.kind](i, fromTD))}`;
    };

    const active = items.filter((i) => i.kind === 'course' && i.status !== 'done');
    render(el, html`<div class="pg-learn">
      ${pageHead('Learning', `${active.length} courses in progress · ${items.filter((i) => i.kind === 'note').length} notes · ${items.filter((i) => i.kind === 'save').length} saves`, html`<button class="btn btn-primary" data-act="add">${lucide('plus', 14)} Add</button>`)}
      <div class="card l-bar">
        <div class="seg" data-seg>${segTpl()}</div>
        ${tags.length ? filterSelect('tag', 'Topic', tags, S.tag === 'all' ? '' : S.tag) : ''}
        <label class="l-search">${lucide('search', 14)}<input class="input" data-search placeholder="Search all of Learning" value="${S.q}"></label>
      </div>
      <div class="l-grid l-${S.kind}" data-list>${listTpl()}</div>
    </div>`);

    const offs = [];
    offs.push(on(el, 'click', '[data-act]', async (e, t) => {
      const a = t.dataset.act;
      if (a === 'kind') { S.kind = t.dataset.value; S.tag = 'all'; ctx.refresh(); }
      else if (a === 'add') editItem(db, null, S.kind);
      else if (a === 'link') e.stopPropagation();
      else if (a === 'step') {
        e.stopPropagation();
        const c = items.find((i) => i.id === t.dataset.id); if (!c) return;
        const before = { progress: c.progress || 0, status: c.status };
        const p = Math.min((c.progress || 0) + 1, c.total || Infinity);
        const done = !!(c.total && p >= c.total);
        await db.update('learning_items', c.id, { progress: p, status: done ? 'done' : c.status });
        undoToast(done ? `Course finished: ${c.title}` : `${p} of ${c.total || '?'} lessons done`, () => db.update('learning_items', c.id, before));
      } else if (a === 'open') { const it = items.find((i) => i.id === t.dataset.id); if (it && !e.target.closest('a,button')) editItem(db, it); }
    }));
    offs.push(on(el, 'change', '[data-filter="tag"]', (e, t) => { S.tag = t.value || 'all'; ctx.refresh(); }));
    offs.push(on(el, 'keydown', '.l-card', (e, t) => {
      if (e.key !== 'Enter' || e.target !== t) return;
      const it = items.find((i) => i.id === t.dataset.id); if (it) editItem(db, it);
    }));
    offs.push(on(el, 'input', '[data-search]', (e, t) => {
      S.q = t.value;
      render(el.querySelector('[data-list]'), listTpl());
      render(el.querySelector('[data-seg]'), segTpl());
    }));
    return () => offs.forEach((f) => f());
  },
};
