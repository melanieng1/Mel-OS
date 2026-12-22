// Thought Dump: zero-effort capture (text + voice) → AI sorts → Brain map / Inbox / List / Timeline.
// Saving behaviour: when the AI is sure, a capture is filed straight to its tab; anything unsure waits in the
// Inbox. The Inbox also lists what was filed recently, so a wrong guess can be sent back with one tap.
import { html, render, on, pageHead, seg, chips, empty, toast, modal, field, input, textarea, select, orb, icon, lucide, fmtDate, fmtTime, today, iso, addDays, ago, confirmBox, captureBox, wireCapture } from '../ui.js';
import { captureThought, routeThought, announceCapture, unfile, destForTable, DEST } from '../ai.js';
import { THOUGHT_TYPES } from '../schema.js';
import { typeMeta, typeIcon, typeChip, ROUTABLE, ROUTE_LABEL, dueChip, splitTags, dayKey } from './a-lib.js';
import { brainMap, wireBrain, HUBS } from './a-brain.js';

// UI state survives auto re-render
const S = { view: 'brain', q: '', type: 'all', draft: '' };

const matcher = (q) => {
  const s = q.trim().toLowerCase();
  if (!s) return () => true;
  return (t) => [t.title, t.text, ...(t.tags || []).map((x) => '#' + x), typeMeta(t.type).label].some((v) => (v || '').toLowerCase().includes(s));
};

export function openThought(db, t, people = []) {
  const typeOpts = THOUGHT_TYPES.map(([k, l]) => [k, l]);
  modal({
    title: 'Edit thought',
    body: html`
      ${field('Title', input('title', t.title || ''))}
      ${field('What you said', textarea('text', t.text || '', 'rows="3"'))}
      <div class="grid cols-2" style="gap:12px">
        ${field('Type', select('type', typeOpts, t.type))}
        ${field('Due date', input('due_date', t.due_date || '', 'date'))}
      </div>
      ${field('Tags (comma separated)', input('tags', (t.tags || []).join(', ')))}
      <div class="grid cols-2" style="gap:12px">
        ${field('Status', select('status', [['inbox', 'Inbox'], ['accepted', 'Accepted'], ['dismissed', 'Dismissed']], t.status))}
        ${field('Captured', html`<div class="input muted" style="background:transparent">${fmtDate((t.created_at || '').slice(0, 10), { month: 'short', day: 'numeric', year: 'numeric' })} · ${t.source || 'text'}</div>`)}
      </div>
      ${t.routed_table ? html`<p class="small muted">Filed in <a href="#/${routePath(t.routed_table)}">${ROUTE_LABEL[t.routed_table] || t.routed_table}</a>.</p>` : ''}
      ${(t.person_ids || []).length ? html`<p class="small muted">Mentions ${people.filter((p) => t.person_ids.includes(p.id)).map((p, i) => html`${i ? ', ' : ''}<a href="#/people/${p.id}">${p.name}</a>`)}</p>` : ''}`,
    onSubmit: async (f) => {
      await db.update('thoughts', t.id, { title: f.title || t.text, text: f.text || t.text, type: f.type, due_date: f.due_date, tags: splitTags(f.tags), status: f.status, confidence: f.type !== t.type ? 1 : t.confidence });
      toast('Thought updated');
    },
    danger: { label: 'Delete', onClick: async () => {
      // the auto-notes it added to People go with it
      for (const n of await db.list('person_notes', { where: { source: 'thought', source_id: t.id } })) await db.remove('person_notes', n.id);
      await db.remove('thoughts', t.id); toast('Deleted');
    } },
  });
}
const routePath = (table) => destForTable(table)?.path || 'thought-dump';

async function accept(db, t) {
  if (ROUTABLE.includes(t.type)) {
    const rec = await routeThought(t);
    toast(rec ? `Added to ${typeMeta(t.type).hub}` : 'Accepted');
  } else {
    await db.update('thoughts', t.id, { status: 'accepted' });
    toast(t.type === 'people' ? 'Saved to People notes' : 'Saved as a note');
  }
}

/* ---------- views ---------- */
const SRC = { voice: ['mic', 'voice'], share: ['share', 'shared'], text: ['pencil', 'typed'] };

/** Things filed in the last 2 weeks, newest first: where each went, with Open and "Not right? Back to Inbox". */
function filedList(filed) {
  if (!filed.length) return '';
  return html`<section class="card a-filed">
    <div class="card-head"><h3 class="card-title">Recently filed</h3><span class="card-meta tiny muted">Last 2 weeks · ${filed.length}</span></div>
    <p class="tiny muted a-filed-sub">The AI was sure about these, so they went straight to their tab. Not right? Send it back to the Inbox.</p>
    <div class="a-filed-list">${filed.slice(0, 8).map((t) => {
      const d = destForTable(t.routed_table) || DEST[t.type];
      const where = d ? d.label : t.type === 'people' ? 'People notes' : 'Notes';
      const href = d ? d.path : t.type === 'people' && (t.person_ids || [])[0] ? `people/${t.person_ids[0]}` : null;
      return html`<div class="a-filed-row">
        <span class="a-emoji" style="--tc:${typeMeta(t.type).color}">${typeIcon(t.type, 15)}</span>
        <button class="a-filed-main" data-act="edit" data-id="${t.id}"><span class="truncate a-filed-t">${t.title || t.text}</span>
          <span class="tiny muted">${ago(t.created_at)} · ${lucide(SRC[t.source]?.[0] || 'pencil', 11)} ${SRC[t.source]?.[1] || 'typed'}</span></button>
        ${href ? html`<a class="tag a-filed-to" href="#/${href}">${lucide('arrow-right', 11)} ${where}</a>` : html`<span class="tag a-filed-to">${lucide('arrow-right', 11)} ${where}</span>`}
        <button class="btn btn-ghost btn-sm a-filed-back" data-act="unfile" data-id="${t.id}" title="Not right? Send it back to the Inbox">${lucide('inbox', 13)}<span>Back to Inbox</span></button>
      </div>`;
    })}</div>
  </section>`;
}

function inboxView(items, people, filed = []) {
  if (!items.length) return html`<div class="a-inboxgrid"><div class="card a-zero">${orb('pearl', 40)}<h3 class="card-title">Inbox zero</h3><p class="muted">Nothing to check. Sure things were filed straight to their tab.</p></div>${filedList(filed)}</div>`;
  const pname = (ids) => people.filter((p) => (ids || []).includes(p.id)).map((p) => p.name);
  return html`<div class="a-inboxgrid"><div>
    <div class="spread a-inbox-head"><p class="muted small">${items.length} to check. The AI wasn't sure about these, so they wait here. Accept its guess, or pick the right type first.</p>
      <button class="btn btn-sm" data-act="accept-all">${lucide('check', 13)} Accept all</button></div>
    <div class="stack">${items.map((t) => html`
      <article class="card a-inbox-item">
        <div class="spread wrap-sm">
          <div class="row wrap">${typeChip(t.type)}
            <span class="a-conf" title="AI confidence"><span style="width:${Math.round((t.confidence || 0) * 100)}%"></span></span><span class="tiny muted">${Math.round((t.confidence || 0) * 100)}% sure</span>
          </div>
          <span class="tiny muted a-src">${ago(t.created_at)} · ${lucide(SRC[t.source]?.[0] || 'pencil', 11)} ${SRC[t.source]?.[1] || 'typed'}</span>
        </div>
        <div>
          <h4 class="a-inbox-title">${t.title || t.text}</h4>
          ${t.title && t.text && t.title.replace(/…$/, '') !== t.text ? html`<p class="small muted mt-8">“${t.text}”</p>` : ''}
        </div>
        <div class="row wrap">
          ${(t.tags || []).map((x) => html`<span class="tag">#${x}</span>`)}
          ${dueChip(t.due_date)}
          ${pname(t.person_ids).map((n) => html`<span class="tag">${lucide('user', 11)} ${n}</span>`)}
          ${t.source_url ? html`<a class="tag" href="${t.source_url}" target="_blank" rel="noopener">${icon.link(12)} link</a>` : ''}
        </div>
        <div class="a-retype">
          <span class="tiny muted">Not right? It's a</span>
          ${THOUGHT_TYPES.filter(([k]) => k !== t.type).map(([k, l]) => html`<button class="chip a-mini" data-act="retype" data-id="${t.id}" data-value="${k}">${typeIcon(k, 12)} ${l}</button>`)}
        </div>
        <div class="row a-inbox-actions">
          <button class="btn btn-primary btn-sm" data-act="accept" data-id="${t.id}">${lucide('check', 13)} Accept${ROUTABLE.includes(t.type) ? html` · file to ${typeMeta(t.type).hub}` : ''}</button>
          <button class="btn btn-sm" data-act="edit" data-id="${t.id}">${icon.edit(13)} Edit</button>
          <span class="grow"></span>
          <button class="btn btn-ghost btn-sm" data-act="dismiss" data-id="${t.id}">Dismiss</button>
        </div>
      </article>`)}
    </div></div>${filedList(filed)}</div>`;
}

function rowItem(t) {
  const m = typeMeta(t.type);
  return html`<button class="a-row" data-act="edit" data-id="${t.id}">
    <span class="a-emoji" style="--tc:${m.color}">${typeIcon(t.type, 15)}</span>
    <span class="grow"><span class="a-row-title truncate">${t.title || t.text}</span>
      <span class="row wrap a-row-meta">${(t.tags || []).slice(0, 4).map((x) => html`<span class="tiny muted">#${x}</span>`)}${dueChip(t.due_date)}</span></span>
    ${t.status === 'inbox' ? html`<span class="tag holo">Inbox</span>` : t.status === 'dismissed' ? html`<span class="tag">Dismissed</span>` : t.routed_table ? html`<span class="tag">→ ${ROUTE_LABEL[t.routed_table] || ''}</span>` : ''}
    <span class="tiny muted a-row-date">${fmtDate((t.created_at || '').slice(0, 10))}</span>
  </button>`;
}

function listView(items, all) {
  const counts = Object.fromEntries(THOUGHT_TYPES.map(([k]) => [k, all.filter((t) => t.type === k).length]));
  const typeItems = [['all', `All ${all.length}`], ...THOUGHT_TYPES.map(([k, l]) => [k, html`${typeIcon(k, 13)} ${l} <span class="muted">${counts[k]}</span>`])];
  const shown = S.type === 'all' ? items : items.filter((t) => t.type === S.type || (S.type === 'project' && t.type === 'idea'));
  return html`${chips(typeItems, S.type, 'type')}
    <section class="card a-list mt-12">${shown.length ? shown.map(rowItem) : empty('Nothing here yet.')}</section>`;
}

function timelineView(items) {
  if (!items.length) return empty('Nothing captured yet.');
  const groups = new Map();
  items.forEach((t) => { const k = dayKey(t.created_at); if (!groups.has(k)) groups.set(k, []); groups.get(k).push(t); });
  const label = (k) => (k === today() ? 'Today' : k === iso(addDays(new Date(), -1)) ? 'Yesterday' : fmtDate(k, { weekday: 'long', month: 'long', day: 'numeric' }));
  return html`<div class="a-timeline">${[...groups].map(([k, ts]) => html`
    <section class="a-day">
      <div class="a-day-label"><span class="a-day-dot"></span><b>${label(k)}</b><span class="tiny muted">${ts.length} thought${ts.length > 1 ? 's' : ''}</span></div>
      <div class="card a-day-card">${ts.map((t) => html`
        <button class="a-tl-item" data-act="edit" data-id="${t.id}">
          <span class="tiny muted a-tl-time">${fmtTime(t.created_at)}</span>
          ${typeChip(t.type)}
          <span class="grow truncate">${t.title || t.text}</span>
          ${(t.tags || []).slice(0, 2).map((x) => html`<span class="tiny muted">#${x}</span>`)}
        </button>`)}</div>
    </section>`)}</div>`;
}

export default {
  title: 'Thought Dump',
  async render(el, ctx) {
    const { db } = ctx;
    if (ctx.query.get('view')) { S.view = ctx.query.get('view'); history.replaceState(null, '', '#/thought-dump'); }
    const [all, people] = await Promise.all([db.list('thoughts', { order: '-created_at' }), db.list('people')]);
    const inbox = all.filter((t) => t.status === 'inbox');
    const live = all.filter((t) => t.status !== 'dismissed');
    const since = addDays(new Date(), -14).toISOString();
    const filed = all.filter((t) => t.status === 'accepted' && (t.created_at || '') >= since);
    const m = matcher(S.q);

    const body = () => {
      if (S.view === 'inbox') return inboxView(inbox.filter(m), people, filed.filter(m));
      if (S.view === 'list') return listView(all.filter(m), all);
      if (S.view === 'timeline') return timelineView(all.filter((t) => t.status !== 'dismissed').filter(m));
      return brainMap(live, { match: m, inbox: inbox.length });
    };

    render(el, html`<div class="pg-thoughts">
      ${pageHead('Thought Dump', 'Dump anything. Sure things go straight to their tab; anything unsure waits in your Inbox.', html`<button class="tag holo a-inboxtag" data-act="view" data-value="inbox">${lucide('inbox', 12)} ${inbox.length} to check</button>`)}
      ${captureBox({ cls: 'a-dump', value: S.draft, placeholder: 'What’s on your mind? e.g. “I want to go to London in spring #travel”' })}
      <p class="tiny muted a-dump-hint">Enter to save, Shift + Enter for a new line · #tags, dates and names are picked up automatically</p>
      <div class="spread a-toolbar">
        ${seg([['brain', 'Brain map'], ['inbox', `Inbox${inbox.length ? ` · ${inbox.length}` : ''}`], ['list', 'List'], ['timeline', 'Timeline']], S.view, 'view')}
        <label class="a-search">${icon.search(14)}<input name="q" placeholder="Search thoughts, #tags…" value="${S.q}" autocomplete="off" data-search></label>
      </div>
      <div data-body>${body()}</div>
    </div>`);

    let cleanBrain = S.view === 'brain' ? wireBrain(el, live, { onOpen: (id) => { const t = all.find((x) => x.id === id); if (t) openThought(db, t, people); } }) : null;
    const rerenderBody = () => {
      const bodyEl = el.querySelector('[data-body]');
      cleanBrain?.();
      const mm = matcher(S.q);
      bodyEl.innerHTML = String(S.view === 'inbox' ? inboxView(inbox.filter(mm), people, filed.filter(mm)) : S.view === 'list' ? listView(all.filter(mm), all) : S.view === 'timeline' ? timelineView(live.filter(mm)) : brainMap(live, { match: mm, inbox: inbox.length }));
      cleanBrain = S.view === 'brain' ? wireBrain(el, live, { onOpen: (id) => { const t = all.find((x) => x.id === id); if (t) openThought(db, t, people); } }) : null;
    };

    wireCapture(el.querySelector('[data-capture]'), async (text, source) => { S.draft = ''; announceCapture(await captureThought(text, source)); }, { onInput: (v) => { S.draft = v; } });

    const search = el.querySelector('[data-search]');
    let st;
    search.addEventListener('input', () => { clearTimeout(st); st = setTimeout(() => { S.q = search.value; rerenderBody(); }, 120); });

    const get = (id) => all.find((t) => t.id === id);
    const offs = [
      on(el, 'click', '[data-act="view"]', (e, b) => { S.view = b.dataset.value; ctx.refresh(); }),
      on(el, 'click', '[data-act="type"]', (e, b) => { S.type = b.dataset.value; rerenderBody(); }),
      on(el, 'click', '[data-act="hub"]', (e, b) => { const h = HUBS.find((x) => x.key === b.dataset.value); S.type = h ? h.types[0] : 'all'; S.view = 'list'; ctx.refresh(); }),
      on(el, 'click', '[data-act="edit"]', (e, b) => { const t = get(b.dataset.id); if (t) openThought(db, t, people); }),
      on(el, 'click', '[data-act="accept"]', async (e, b) => { b.disabled = true; const t = get(b.dataset.id); if (t) await accept(db, t); }),
      on(el, 'click', '[data-act="unfile"]', async (e, b) => { b.disabled = true; await unfile(b.dataset.id); toast('Back in your Inbox to check'); }),
      on(el, 'click', '[data-act="dismiss"]', async (e, b) => { await db.update('thoughts', b.dataset.id, { status: 'dismissed' }); toast('Dismissed'); }),
      on(el, 'click', '[data-act="retype"]', async (e, b) => { await db.update('thoughts', b.dataset.id, { type: b.dataset.value, confidence: 1 }); toast(`Changed to ${typeMeta(b.dataset.value).label}`); }),
      on(el, 'click', '[data-act="accept-all"]', async () => {
        const list = inbox;
        if (!list.length) return;
        if (!(await confirmBox(`File all ${list.length} as the AI guessed?`))) return;
        for (const t of list) await accept(db, t);
        toast(`Accepted ${list.length}`);
      }),
    ];
    return () => { offs.forEach((f) => f()); cleanBrain?.(); clearTimeout(st); };
  },
};
