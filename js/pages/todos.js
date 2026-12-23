// To-Dos: Now / Next / Later with AI priority, drag to set your own order, time-blocking onto the Calendar.
import { html, render, on, pageHead, empty, toast, modal, field, input, textarea, select, check, progress, icon, lucide, fmtDate, fmtTime, today, iso, ago, addDays, confirmBox, holoClass } from '../ui.js';
import { todoScore, byScore, dueChip, prioDots, safe, whyRank, projectIcon } from './a-lib.js';
import { dragSort } from '../drag-sort.js';

const BUCKETS = [['now', 'Now', 'Doing today / this week'], ['next', 'Next', 'Coming up'], ['later', 'Later', 'Someday soon']];
const S = { showDone: false, col: 'now' }; // col = the column shown on phones

/* Column order: once she drags in a column, its cards keep her order (todos.sort_order).
   Cards without a place yet (new, or moved in from another column some other way) sit on top, most urgent first. */
const colSort = (items) => [
  ...items.filter((t) => t.sort_order == null).sort(byScore),
  ...items.filter((t) => t.sort_order != null).sort((a, b) => a.sort_order - b.sort_order),
];

async function editTodo(db, t, projects, bucket = 'next') {
  const isNew = !t;
  t = t || { title: '', priority: 2, bucket };
  modal({
    title: isNew ? 'New to-do' : 'Edit to-do',
    body: html`
      ${field('Title', input('title', t.title, 'text', 'required'))}
      ${field('Notes', textarea('notes', t.notes || '', 'rows="2"'))}
      <div class="grid cols-3 a-modal-grid">
        ${field('Due', input('due_date', t.due_date || '', 'date'))}
        ${field('Priority', select('priority', [['1', 'High'], ['2', 'Medium'], ['3', 'Low']], String(t.priority || 2)))}
        ${field('Column', select('bucket', BUCKETS.map(([k, l]) => [k, l]), t.bucket || bucket))}
      </div>
      ${field('Project', select('project_id', [['', '— none —'], ...projects.map((p) => [p.id, p.name])], t.project_id || ''))}`,
    onSubmit: async (f) => {
      if (!f.title) return false;
      const patch = { title: f.title, notes: f.notes, due_date: f.due_date, priority: Number(f.priority) || 2, bucket: f.bucket, project_id: f.project_id };
      if (!isNew && f.bucket !== (t.bucket || 'next')) patch.sort_order = null; // lands on top of its new column
      if (isNew) await db.insert('todos', { ...patch, done: false });
      else await db.update('todos', t.id, patch);
      if (f.project_id) await db.update('projects', f.project_id, { last_touched_at: new Date().toISOString() });
      toast(isNew ? 'To-do added' : 'Saved');
    },
    danger: isNew ? null : { label: 'Delete', onClick: async () => { await db.remove('todos', t.id); toast('Deleted'); } },
  });
}

/** Time-block a to-do: creates/updates an events row and links it back. */
export async function scheduleTodo(db, t) {
  const cals = await safe(db.list('calendars'));
  const def = cals.find((c) => c.key === 'personal') || cals[0];
  const start = t.scheduled_start ? new Date(t.scheduled_start) : null;
  const end = t.scheduled_end ? new Date(t.scheduled_end) : null;
  const hhmm = (d) => `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  const ev = t.event_id ? await safe(db.get('events', t.event_id), null) : null;
  modal({
    title: 'Time-block on Calendar',
    body: html`<p class="small muted">“${t.title}” will appear as a block on your Calendar. You can also drag unscheduled to-dos onto the Calendar page.</p>
      ${field('Day', input('date', start ? iso(start) : t.due_date && t.due_date > today() ? t.due_date : today(), 'date', 'required'))}
      <div class="grid cols-2 a-modal-grid">
        ${field('Start', input('start', start ? hhmm(start) : '10:00', 'time', 'required'))}
        ${field('End', input('end', end ? hhmm(end) : '11:00', 'time', 'required'))}
      </div>
      ${cals.length ? field('Calendar', select('calendar', cals.map((c) => [c.key, c.name]), ev?.calendar || def?.key)) : ''}`,
    submitLabel: t.event_id ? 'Update block' : 'Add to Calendar',
    onSubmit: async (f) => {
      const s = new Date(`${f.date}T${f.start}`); let e = new Date(`${f.date}T${f.end}`);
      if (isNaN(s)) return false;
      if (!(e > s)) e = new Date(s.getTime() + 60 * 60000);
      const row = { title: t.title, start: s.toISOString(), end: e.toISOString(), all_day: false, calendar: f.calendar || def?.key || 'personal', todo_id: t.id };
      let id = t.event_id;
      if (ev) await db.update('events', ev.id, row); else id = (await db.insert('events', row)).id;
      await db.update('todos', t.id, { scheduled_start: row.start, scheduled_end: row.end, event_id: id, due_date: t.due_date || f.date });
      toast(`Blocked ${fmtDate(f.date)} · ${fmtTime(row.start)}`);
    },
    danger: t.event_id ? { label: 'Remove block', onClick: async () => {
      if (ev) await db.remove('events', ev.id);
      await db.update('todos', t.id, { scheduled_start: null, scheduled_end: null, event_id: null });
      toast('Removed from Calendar');
    } } : null,
  });
}

function todoCard(t, projMap) {
  const p = projMap.get(t.project_id);
  return html`<article class="a-todo" data-todo="${t.id}" title="${t.sort_order != null ? 'You placed this here. Drag to move it.' : whyRank(t)}">
    ${check(t.done, 'done', t.id)}
    <div class="grow">
      <button class="a-todo-title" data-act="edit" data-id="${t.id}">${t.title}</button>
      <div class="row wrap a-todo-meta">
        ${dueChip(t.due_date)}
        ${prioDots(t.priority)}
        ${t.thought_id ? html`<span class="a-from" title="Captured in Thought Dump">${lucide('brain', 12)}</span>` : ''}
        ${p ? html`<span class="tag a-ptag">${projectIcon(p, 11)} ${p.name}</span>` : ''}
        ${t.scheduled_start ? html`<span class="tag holo" title="Time-blocked">${icon.cal(11)} ${fmtDate(iso(new Date(t.scheduled_start)))} ${fmtTime(t.scheduled_start)}</span>` : ''}
      </div>
    </div>
    <button class="btn btn-ghost icon-btn a-more" data-act="todo-menu" data-id="${t.id}" aria-label="More">${lucide('ellipsis', 16)}</button>
  </article>`;
}

function menu(anchor, t) {
  document.querySelectorAll('.a-pop').forEach((x) => x.remove());
  const pop = document.createElement('div');
  pop.className = 'a-pop';
  pop.innerHTML = String(html`
    ${BUCKETS.filter(([k]) => k !== t.bucket).map(([k, l]) => html`<button data-move="${k}">Move to ${l}</button>`)}
    <button data-pact="schedule">${icon.cal(14)} ${t.event_id ? 'Edit time block' : 'Schedule (time-block)'}</button>
    <button data-pact="edit">${icon.edit(14)} Edit</button>
    <button data-pact="delete" class="danger">${icon.trash(14)} Delete</button>`);
  document.body.appendChild(pop);
  const r = anchor.getBoundingClientRect();
  pop.style.top = Math.min(window.innerHeight - pop.offsetHeight - 10, r.bottom + 6) + window.scrollY + 'px';
  pop.style.left = Math.max(10, r.right - pop.offsetWidth) + 'px';
  const close = (e) => { if (!e || !pop.contains(e.target)) { pop.remove(); document.removeEventListener('pointerdown', close, true); } };
  setTimeout(() => document.addEventListener('pointerdown', close, true), 0);
  return { pop, close };
}

export default {
  title: 'To-Dos',
  async render(el, ctx) {
    const { db } = ctx;
    const [todos, projects] = await Promise.all([db.list('todos'), safe(db.list('projects'))]);
    const projMap = new Map(projects.map((p) => [p.id, p]));
    const open = todos.filter((t) => !t.done);
    const done = todos.filter((t) => t.done).sort((a, b) => (b.done_at || '').localeCompare(a.done_at || ''));
    const overdue = open.filter((t) => t.due_date && t.due_date < today()).length;
    const active = projects.filter((p) => p.status === 'active').sort((a, b) => (b.last_touched_at || '').localeCompare(a.last_touched_at || ''));
    const weekAgo = iso(addDays(new Date(), -7));
    const doneWeek = done.filter((t) => (t.done_at || '').slice(0, 10) >= weekAgo).length;
    const soon = iso(addDays(new Date(), 1));
    const nudge = open.filter((t) => (t.bucket || 'next') !== 'now' && t.due_date && t.due_date <= soon).sort(byScore);
    const counts = Object.fromEntries(BUCKETS.map(([k]) => [k, open.filter((t) => (t.bucket || 'next') === k).length]));

    render(el, html`<div class="pg-todos">
      ${pageHead('To-Dos', `${open.length} open${overdue ? ` · ${overdue} overdue` : ''} · ${doneWeek} done this week`,
        html`<button class="btn btn-primary" data-act="new">${icon.plus(14)} New to-do</button>`)}

      ${active.length ? html`<section class="a-continue">
        <div class="spread"><h3 class="card-title">Continue where you left off</h3><a class="small muted" href="#/projects">All projects →</a></div>
        <div class="a-continue-strip">${active.map((p) => html`<a class="card a-proj" href="#/projects">
          <div class="row"><span class="a-proj-ic ${holoClass(p.name)}">${projectIcon(p, 16)}</span><div class="grow"><div class="truncate a-proj-name">${p.name}</div><div class="tiny muted">touched ${ago(p.last_touched_at)}</div></div><span class="small num">${p.progress || 0}%</span></div>
          ${progress(p.progress)}
          ${p.next_step ? html`<p class="small ink2 a-next"><span class="muted">Next:</span> ${p.next_step}</p>` : ''}
        </a>`)}</div>
      </section>` : ''}

      ${nudge.length ? html`<section class="card a-due-nudge">
        <div class="row a-due-nudge-head"><span class="a-due-nudge-ic">${lucide('alarm-clock', 16)}</span>
          <div class="grow"><h3 class="card-title">${nudge.length === 1 ? '1 to-do is' : `${nudge.length} to-dos are`} due soon but not in Now</h3>
          <p class="small muted">Tap one to move it up, or move them all.</p></div>
          <button class="btn btn-sm" data-act="nudge-all">${lucide('arrow-up-to-line', 13)} Move all to Now</button></div>
        <div class="row wrap a-due-nudge-list">${nudge.map((t) => html`<button class="a-due-nudge-item" data-act="to-now" data-id="${t.id}" title="Move to Now">${t.title} ${dueChip(t.due_date)}</button>`)}</div>
      </section>` : ''}

      <div class="seg a-coltabs" role="tablist">${BUCKETS.map(([k, label]) => html`<button class="${S.col === k ? 'active' : ''}" data-act="col" data-value="${k}" role="tab">${label} <span class="a-count">${counts[k]}</span></button>`)}</div>

      <div class="a-board">${BUCKETS.map(([k, label, hint]) => {
        const items = colSort(open.filter((t) => (t.bucket || 'next') === k));
        const mine = items.some((t) => t.sort_order != null);
        return html`<section class="card a-col ${S.col === k ? 'on' : ''}" data-col="${k}">
          <div class="card-head"><h3 class="card-title">${label} <span class="a-count">${items.length}</span></h3>${mine
            ? html`<button class="btn btn-ghost btn-sm a-aiorder" data-act="ai-order" data-col="${k}" title="Put this column back in AI priority order">${lucide('sparkles', 12)} Sort by AI</button>`
            : html`<span class="card-meta">${hint}</span>`}</div>
          <div class="a-col-list" data-drop="${k}">${items.length ? items.map((t) => todoCard(t, projMap)) : html`<div class="a-col-empty">Drop to-dos here</div>`}</div>
          <form class="a-add" data-add="${k}"><span class="a-add-plus">${icon.plus(14)}</span><input name="title" placeholder="Add to ${label}…" autocomplete="off"></form>
        </section>`;
      })}</div>
      <p class="tiny muted a-hint">Sorted by AI priority (due date + priority + how long it's been waiting) until you drag. Drag a card up or down to set your own order, or into another column; on a phone, hold it first. New to-dos land at the top. “Sort by AI” puts a column back in AI order. Use the ••• menu to time-block one on your Calendar.</p>

      <section class="card a-done">
        <button class="spread a-done-head" data-act="toggle-done"><h3 class="card-title">Done <span class="a-count">${done.length}</span></h3><span class="small muted">${S.showDone ? 'Hide' : 'Show recent'} ${icon.chevron(14)}</span></button>
        ${S.showDone ? (done.length ? html`<div>${done.slice(0, 25).map((t) => html`<div class="list-row a-done-row">${check(true, 'done', t.id)}<span class="grow a-strike">${t.title}</span>${t.project_id && projMap.get(t.project_id) ? html`<span class="tag">${projMap.get(t.project_id).name}</span>` : ''}<span class="tiny muted">${t.done_at ? ago(t.done_at) : ''}</span></div>`)}</div>` : empty('Nothing completed yet.')) : ''}
      </section>
    </div>`);

    const get = (id) => todos.find((t) => t.id === id);
    const toggleDone = async (id) => {
      const t = get(id); if (!t) return;
      await db.update('todos', id, { done: !t.done, done_at: t.done ? null : new Date().toISOString() });
      if (!t.done && t.project_id && projMap.has(t.project_id)) await db.update('projects', t.project_id, { last_touched_at: new Date().toISOString() });
      if (!t.done) toast(`Done: ${t.title}`, 5000, { label: 'Undo', onClick: () => db.update('todos', id, { done: false, done_at: null }) });
    };

    // drag to reorder or move between columns (pointer-based, works on phones too)
    const stopDrag = dragSort(el, {
      item: '.a-todo', zone: '.a-col-list', zoneBox: (z) => z.closest('.a-col') || z,
      onDrop: async (card, list) => {
        const t = get(card.dataset.todo); if (!t) return;
        const col = list.dataset.drop;
        const ids = [...list.querySelectorAll('.a-todo')].map((c) => c.dataset.todo);
        const prev = []; const jobs = [];
        ids.forEach((id, i) => {
          const x = get(id); if (!x) return;
          const patch = {};
          if (x.sort_order !== i + 1) patch.sort_order = i + 1;
          if (id === t.id && (t.bucket || 'next') !== col) patch.bucket = col;
          if (!Object.keys(patch).length) return;
          prev.push([id, { sort_order: x.sort_order ?? null, bucket: x.bucket || 'next' }]);
          jobs.push(db.update('todos', id, patch));
        });
        await Promise.all(jobs);
        const where = (t.bucket || 'next') !== col ? `Moved to ${BUCKETS.find((b) => b[0] === col)[1]}` : 'Order saved';
        toast(where, 5000, { label: 'Undo', onClick: () => Promise.all(prev.map(([id, p]) => db.update('todos', id, p))) });
      },
    });
    const offs = [
      on(el, 'click', '[data-act="done"]', (e, b) => toggleDone(b.dataset.id)),
      on(el, 'click', '[data-act="edit"]', (e, b) => editTodo(db, get(b.dataset.id), projects)),
      on(el, 'click', '[data-act="new"]', () => editTodo(db, null, projects, 'now')),
      on(el, 'click', '[data-act="col"]', (e, b) => { S.col = b.dataset.value; ctx.refresh(); }),
      on(el, 'click', '[data-act="to-now"]', async (e, b) => { await db.update('todos', b.dataset.id, { bucket: 'now', sort_order: null }); toast('Moved to Now'); }),
      on(el, 'click', '[data-act="nudge-all"]', async () => {
        const moved = nudge.map((t) => [t.id, t.bucket || 'next', t.sort_order ?? null]);
        for (const [id] of moved) await db.update('todos', id, { bucket: 'now', sort_order: null });
        toast(`Moved ${moved.length} to Now`, 5000, { label: 'Undo', onClick: async () => { for (const [id, b, o] of moved) await db.update('todos', id, { bucket: b, sort_order: o }); } });
      }),
      on(el, 'click', '[data-act="ai-order"]', async (e, b) => {
        const col = b.dataset.col;
        const mine = open.filter((t) => (t.bucket || 'next') === col && t.sort_order != null).map((t) => [t.id, t.sort_order]);
        await Promise.all(mine.map(([id]) => db.update('todos', id, { sort_order: null })));
        toast(`${BUCKETS.find((x) => x[0] === col)[1]} is back in AI order`, 5000, { label: 'Undo', onClick: () => Promise.all(mine.map(([id, o]) => db.update('todos', id, { sort_order: o }))) });
      }),
      on(el, 'click', '[data-act="toggle-done"]', () => { S.showDone = !S.showDone; ctx.refresh(); }),
      on(el, 'click', '[data-act="todo-menu"]', (e, b) => {
        const t = get(b.dataset.id); if (!t) return;
        const { pop, close } = menu(b, t);
        pop.addEventListener('click', async (ev) => {
          const m = ev.target.closest('[data-move]'); const a = ev.target.closest('[data-pact]');
          if (!m && !a) return;
          close();
          if (m) { await db.update('todos', t.id, { bucket: m.dataset.move, sort_order: null }); toast(`Moved to ${BUCKETS.find((x) => x[0] === m.dataset.move)[1]}`); }
          else if (a.dataset.pact === 'schedule') scheduleTodo(db, t);
          else if (a.dataset.pact === 'edit') editTodo(db, t, projects);
          else if (a.dataset.pact === 'delete' && (await confirmBox(`Delete “${t.title}”?`))) { if (t.event_id) await safe(db.remove('events', t.event_id), null); await db.remove('todos', t.id); toast('Deleted'); }
        });
      }),
      on(el, 'submit', '[data-add]', async (e, f) => {
        e.preventDefault();
        const title = f.title.value.trim(); if (!title) return;
        const { extractDue } = await import('../ai.js');
        await db.insert('todos', { title, bucket: f.dataset.add, priority: 2, done: false, due_date: extractDue(title) });
        S.focusAdd = f.dataset.add;
      }),
    ];
    if (S.focusAdd) { el.querySelector(`[data-add="${S.focusAdd}"] input`)?.focus(); S.focusAdd = null; }
    return () => { stopDrag(); offs.forEach((f) => f()); document.querySelectorAll('.a-pop').forEach((x) => x.remove()); };
  },
};
export { todoScore };
