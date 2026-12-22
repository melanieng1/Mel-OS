// Projects: board by status (active / idea / done) + detail page with steps that drive progress, linked to-dos and goal.
import { html, raw, render, on, pageHead, seg, progress, check, empty, modal, field, input, textarea, select, toast, icon, lucide, ago, fmtDate, today, holoClass } from '../ui.js';
import { projectIcon, iconPicker, goalIcon } from './a-lib.js';

const STATUSES = [['active', 'Active'], ['idea', 'Ideas'], ['done', 'Done']];
const nowTs = () => new Date().toISOString();
const QUIET_DAYS = 10; // an active project untouched this long gets a "quiet" tag
const daysSince = (ts) => (ts ? Math.floor((Date.now() - new Date(ts)) / 864e5) : 0);
let pendingFocus = null; // re-focus an inline input after the page re-renders

/** Progress + next step derived from the steps checklist. */
function fromSteps(steps) {
  if (!steps?.length) return {};
  const done = steps.filter((s) => s.done).length;
  return { progress: Math.round((done / steps.length) * 100), next_step: steps.find((s) => !s.done)?.title || '' };
}

function projectModal(db, goals, p, status, navigate) {
  modal({
    title: p ? 'Edit project' : 'New project',
    submitLabel: p ? 'Save' : 'Create project',
    body: html`
      ${field('Name', input('name', p?.name || '', 'text', 'required placeholder="Portfolio refresh"'))}
      ${field('Icon', iconPicker('icon', p?.icon || (status === 'idea' ? 'lightbulb' : 'folder-kanban')))}
      <div class="grid cols-2" style="gap:10px">
        ${field('Status', select('status', STATUSES.map(([k, l]) => [k, l.replace(/s$/, '')]), p?.status || status || 'active'))}
        ${field('Linked goal', select('goal_id', [['', '— none —'], ...goals.map((g) => [g.id, `${g.year} · ${g.title}`])], p?.goal_id || ''))}
      </div>
      ${field('Description', textarea('description', p?.description || '', 'style="min-height:70px"'))}
      ${!p ? field('First steps (one per line)', textarea('steps', '', 'style="min-height:70px" placeholder="Collect references&#10;Rough wireframes"')) : ''}`,
    danger: p ? { label: 'Delete project', onClick: async () => {
      const linked = await db.list('todos', { where: { project_id: p.id } });
      for (const t of linked) await db.update('todos', t.id, { project_id: null });
      await db.remove('projects', p.id);
      toast('Project deleted');
      navigate('projects');
    } } : null,
    onSubmit: async (d) => {
      if (!d.name) return false;
      const row = { name: d.name, icon: d.icon || 'folder-kanban', status: d.status, goal_id: d.goal_id || null, description: d.description, last_touched_at: nowTs() };
      if (p) { await db.update('projects', p.id, row); toast('Saved'); }
      else {
        const steps = String(d.steps || '').split('\n').map((s) => s.trim()).filter(Boolean).map((title) => ({ title, done: false }));
        const r = await db.insert('projects', { ...row, steps, progress: 0, next_step: steps[0]?.title || '', source: 'manual', ...fromSteps(steps) });
        navigate(`projects/${r.id}`);
      }
    },
  });
}

async function listView(el, ctx) {
  const { db, query, navigate } = ctx;
  const [projects, todos, goals] = await Promise.all([db.list('projects'), db.list('todos'), db.list('goals')]);
  const filter = query.get('status') || 'all';
  const goalById = Object.fromEntries(goals.map((g) => [g.id, g]));
  const openTodos = (id) => todos.filter((t) => t.project_id === id && !t.done).length;
  const touched = (p) => p.last_touched_at || p.updated_at || p.created_at;
  const sorted = [...projects].sort((a, b) => String(touched(b)).localeCompare(String(touched(a))));
  const cont = sorted.find((p) => p.status === 'active');
  const counts = Object.fromEntries(STATUSES.map(([k]) => [k, projects.filter((p) => p.status === k).length]));

  const quiet = (p) => p.status === 'active' && daysSince(touched(p)) >= QUIET_DAYS;
  const pcard = (p) => html`<a class="card prj-card" href="#/projects/${p.id}">
    <div class="row" style="gap:10px;align-items:flex-start">
      <span class="prj-emoji ${holoClass(p.name)}">${projectIcon(p, 17)}</span>
      <div class="grow"><h3 class="card-title">${p.name}</h3>
        ${p.goal_id && goalById[p.goal_id] ? html`<span class="tiny muted prj-goal">${lucide('target', 11)} ${goalById[p.goal_id].title}</span>` : ''}
        ${p.status === 'idea' && p.source === 'thought' ? html`<span class="tiny muted prj-goal">${lucide('brain', 11)} From Thought Dump</span>` : ''}</div>
      ${p.status !== 'idea' ? html`<span class="small num ink2">${p.progress || 0}%</span>` : ''}
    </div>
    ${p.status !== 'idea' ? progress(p.progress || 0) : ''}
    ${p.next_step && p.status !== 'done' ? html`<p class="small ink2 prj-next"><span class="muted">Next</span> ${p.next_step}</p>`
      : p.description ? html`<p class="small muted prj-desc">${p.description}</p>` : ''}
    <div class="spread tiny muted"><span class="row" style="gap:6px">${quiet(p) ? html`<span class="prj-quiet">${lucide('clock', 11)} Quiet ${daysSince(touched(p))} days</span>` : touched(p) ? `Touched ${ago(touched(p))}` : ''}</span>${openTodos(p.id) ? html`<span>${openTodos(p.id)} open to-do${openTodos(p.id) > 1 ? 's' : ''}</span>` : ''}</div>
    ${p.status === 'idea' ? html`<button class="btn btn-sm prj-start" data-act="start" data-id="${p.id}">${lucide('rocket', 13)} Start project</button>` : ''}
  </a>`;

  const cols = filter === 'all' ? STATUSES : STATUSES.filter(([k]) => k === filter);
  render(el, html`<div class="pg-projects">
    ${pageHead('Projects', `${counts.active} active · ${counts.idea} idea${counts.idea === 1 ? '' : 's'} · ${counts.done} done`, html`
      ${seg([['all', 'All'], ...STATUSES], filter, 'filter')}
      <button class="btn btn-primary" data-act="new">${icon.plus(16)} New project</button>`)}
    ${cont && filter !== 'done' && filter !== 'idea' ? html`<section class="card prj-continue">
      <div class="row" style="gap:14px">
        <span class="prj-emoji big ${holoClass(cont.name)}">${projectIcon(cont, 22)}</span>
        <div class="grow" style="min-width:0">
          <span class="caps">Continue where you left off</span>
          <h3 class="card-title" style="font-size:18px;margin-top:2px">${cont.name}</h3>
          <p class="small ink2 truncate">${cont.next_step ? html`Next · ${cont.next_step}` : cont.description || ''}</p>
        </div>
        <div class="prj-continue-prog"><span class="small num muted">${cont.progress || 0}%</span>${progress(cont.progress || 0)}</div>
        <a class="btn btn-primary" href="#/projects/${cont.id}">Open</a>
      </div>
    </section>` : ''}
    <div class="prj-board ${filter !== 'all' ? 'single' : ''}">
      ${cols.map(([k, label]) => {
        const list = sorted.filter((p) => p.status === k);
        return html`<section class="prj-col">
          <div class="spread prj-col-head"><h2>${label} <span class="muted num">${list.length}</span></h2>
            <button class="btn btn-ghost icon-btn" data-act="new" data-status="${k}" aria-label="Add">${icon.plus(15)}</button></div>
          <div class="stack">${list.length ? list.map(pcard) : empty(k === 'idea' ? 'Ideas from Thought Dump land here' : 'Nothing here yet')}</div>
        </section>`;
      })}
    </div>
  </div>`);

  return on(el, 'click', '[data-act]', async (e, t) => {
    if (t.dataset.act === 'start') {
      e.preventDefault(); e.stopPropagation();
      const prev = projects.find((x) => x.id === t.dataset.id)?.last_touched_at || null;
      await db.update('projects', t.dataset.id, { status: 'active', last_touched_at: nowTs() });
      toast('Moved to Active', 5000, { label: 'Undo', onClick: () => db.update('projects', t.dataset.id, { status: 'idea', last_touched_at: prev }) });
      return;
    }
    if (t.dataset.act === 'filter') navigate(t.dataset.value === 'all' ? 'projects' : `projects?status=${t.dataset.value}`);
    if (t.dataset.act === 'new') projectModal(db, goals, null, t.dataset.status, navigate);
  });
}

async function detailView(el, ctx, id) {
  const { db, navigate } = ctx;
  const [p, todosAll, goals] = await Promise.all([db.get('projects', id), db.list('todos', { order: 'created_at' }), db.list('goals', { order: '-year' })]);
  if (!p) {
    render(el, html`<div class="pg-projects">${pageHead('Project not found')}<a class="btn" href="#/projects">${icon.back()} All projects</a></div>`);
    return null;
  }
  const steps = Array.isArray(p.steps) ? p.steps : [];
  const todos = todosAll.filter((t) => t.project_id === id).sort((a, b) => (a.done ? 1 : 0) - (b.done ? 1 : 0));
  const goal = goals.find((g) => g.id === p.goal_id);
  const stepsDone = steps.filter((s) => s.done).length;
  const pr = p.progress || 0;
  const touch = (patch) => db.update('projects', id, { ...patch, last_touched_at: nowTs() });
  const saveSteps = (next) => touch({ steps: next, ...fromSteps(next), ...(next.length ? {} : { progress: p.progress }) });

  render(el, html`<div class="pg-projects">
    <a class="btn btn-ghost btn-sm prj-back" href="#/projects">${icon.back(14)} Projects</a>
    <header class="page-head prj-head">
      <div class="row" style="gap:14px;align-items:center;min-width:0">
        <span class="prj-emoji xl ${holoClass(p.name)}">${projectIcon(p, 28)}</span>
        <div style="min-width:0"><h1 class="page-title">${p.name}</h1>
          <p class="page-sub">${p.last_touched_at ? `Last touched ${ago(p.last_touched_at)}` : ''}${p.source && p.source !== 'manual' ? ` · from ${p.source.replace('_', ' ')}` : ''}</p></div>
      </div>
      <div class="row wrap">${seg(STATUSES.map(([k, l]) => [k, l.replace(/s$/, '')]), p.status, 'status')}
        <button class="btn" data-act="edit">${icon.edit(14)} Edit</button></div>
    </header>
    ${p.status === 'active' && steps.length && stepsDone === steps.length ? html`<section class="card prj-finish">
      <div class="row" style="gap:12px"><span class="prj-finish-ic">${lucide('circle-check', 18)}</span>
        <div class="grow"><h3 class="card-title">Every step is done</h3><p class="small muted">Mark the project done, or add the next step below.</p></div>
        <button class="btn btn-primary" data-act="status" data-value="done">Mark done</button></div>
    </section>` : ''}
    <div class="grid main-side">
      <div class="stack" style="gap:20px">
        <section class="card">
          <div class="card-head"><h3 class="card-title">About</h3><span class="card-meta">saves when you click away</span></div>
          <textarea class="textarea prj-desc-ta" data-field="description" placeholder="What is this and why does it matter?">${p.description || ''}</textarea>
        </section>
        <section class="card">
          <div class="card-head"><h3 class="card-title">Steps</h3><span class="card-meta num">${stepsDone} / ${steps.length} done</span></div>
          <div class="stack" style="gap:0">
            ${steps.map((s, i) => html`<div class="list-row prj-step ${s.done ? 'done' : ''}">
              ${check(s.done, 'step', i)}<span class="grow">${s.title}</span>
              ${!s.done && steps.findIndex((x) => !x.done) === i ? html`<span class="tag holo">next</span>` : ''}
              <button class="btn btn-ghost icon-btn prj-x" data-act="delstep" data-id="${i}" aria-label="Remove step">${icon.x(13)}</button>
            </div>`)}
            ${!steps.length ? html`<p class="small muted">Break it into small steps: progress fills in as you tick them off.</p>` : ''}
          </div>
          <form class="row prj-add" data-form="step"><input class="input" name="title" placeholder="Add a step…" autocomplete="off"><button class="btn btn-sm">Add</button></form>
        </section>
        <section class="card">
          <div class="card-head"><h3 class="card-title">To-dos</h3><a class="card-meta" href="#/todos">Open To-Dos</a></div>
          <div class="stack" style="gap:0">
            ${todos.map((t) => html`<div class="list-row prj-step ${t.done ? 'done' : ''}">
              ${check(t.done, 'todo', t.id)}<span class="grow">${t.title}</span>
              ${t.due_date ? html`<span class="tag">${fmtDate(t.due_date)}</span>` : ''}
              ${t.event_id ? html`<span class="tag prj-goal" title="Time-blocked">${lucide('clock', 11)} ${t.scheduled_start ? fmtDate(t.scheduled_start.slice(0, 10)) : ''}</span>` : ''}
            </div>`)}
            ${!todos.length ? html`<p class="small muted">No linked to-dos yet.</p>` : ''}
          </div>
          <form class="row prj-add" data-form="todo"><input class="input" name="title" placeholder="Add a to-do for this project…" autocomplete="off"><button class="btn btn-sm">Add</button></form>
        </section>
      </div>
      <aside class="stack" style="gap:20px">
        <section class="card">
          <div class="card-head"><h3 class="card-title">Progress</h3><span class="card-meta">${steps.length ? 'from steps' : 'manual'}</span></div>
          <div class="stat"><span class="value num">${pr}%</span></div>
          ${progress(pr)}
          ${!steps.length ? html`<input type="range" min="0" max="100" step="5" value="${pr}" class="goal-range" data-field="progress" style="--p:${pr}%" aria-label="Progress">` : ''}
        </section>
        <section class="card">
          <div class="card-head"><h3 class="card-title">Next step</h3></div>
          <input class="input" data-field="next_step" value="${p.next_step || ''}" placeholder="What's the very next action?">
          ${p.next_step ? html`<button class="btn btn-sm" data-act="nexttodo">${icon.plus(13)} Make it a to-do</button>` : ''}
        </section>
        <section class="card">
          <div class="card-head"><h3 class="card-title">Linked goal</h3>${goal ? html`<a class="card-meta" href="#/goals?year=${goal.year}">Open</a>` : ''}</div>
          ${goal ? html`<div class="row"><span class="prj-emoji ${holoClass(goal.title)}">${goalIcon(goal, 17)}</span><div class="grow"><b style="font-weight:500">${goal.title}</b><div class="tiny muted">${goal.year} · ${goal.progress || 0}%</div></div></div>${progress(goal.progress || 0)}` : ''}
          <select class="select" data-field="goal_id">${[['', '— none —'], ...goals.map((g) => [g.id, `${g.year} · ${g.title}`])].map(([v, l]) => html`<option value="${v}" ${v === (p.goal_id || '') ? raw('selected') : ''}>${l}</option>`)}</select>
        </section>
        <p class="tiny muted" style="padding:0 6px">Created ${fmtDate((p.created_at || today()).slice(0, 10), { month: 'short', day: 'numeric', year: 'numeric' })}</p>
      </aside>
    </div>
  </div>`);

  if (pendingFocus) { const f = el.querySelector(`[data-form="${pendingFocus}"] input`); f?.focus(); pendingFocus = null; }

  const offs = [];
  offs.push(on(el, 'click', '[data-act]', async (e, t) => {
    const { act } = t.dataset;
    if (act === 'status') { await touch({ status: t.dataset.value }); if (t.dataset.value === 'done') toast(`${p.name} is done`); }
    else if (act === 'edit') projectModal(db, goals, p, null, navigate);
    else if (act === 'step') { const next = steps.map((s, i) => (i === +t.dataset.id ? { ...s, done: !s.done } : s)); await saveSteps(next); }
    else if (act === 'delstep') await saveSteps(steps.filter((_, i) => i !== +t.dataset.id));
    else if (act === 'todo') {
      const td = todos.find((x) => x.id === t.dataset.id);
      await db.update('todos', td.id, { done: !td.done, done_at: td.done ? null : nowTs() });
      await touch({});
    } else if (act === 'nexttodo') {
      await db.insert('todos', { title: p.next_step, project_id: id, bucket: 'now', priority: 2, done: false });
      await touch({});
      toast('Added to To-Dos · Now');
    }
  }));
  offs.push(on(el, 'submit', '[data-form]', async (e, f) => {
    e.preventDefault();
    const title = f.title.value.trim();
    if (!title) return;
    pendingFocus = f.dataset.form;
    if (f.dataset.form === 'step') await saveSteps([...steps, { title, done: false }]);
    else { await db.insert('todos', { title, project_id: id, bucket: 'next', priority: 2, done: false }); await touch({}); }
  }));
  offs.push(on(el, 'change', '[data-field]', async (e, f) => {
    const k = f.dataset.field;
    const v = k === 'progress' ? Number(f.value) : (f.value.trim() || null);
    if ((p[k] ?? null) === v) return;
    await touch({ [k]: v });
  }));
  offs.push(on(el, 'input', '.goal-range', (e, r) => r.style.setProperty('--p', `${r.value}%`)));
  return () => offs.forEach((f) => f());
}

export default {
  title: 'Projects',
  async render(el, ctx) {
    return ctx.params[0] ? detailView(el, ctx, ctx.params[0]) : listView(el, ctx);
  },
};
