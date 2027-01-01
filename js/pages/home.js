// Home: greeting + a customizable grid of widgets pulled from every other tab.
// "Customize" turns on edit mode: drag to reorder (SortableJS), S / M / L to resize, ✕ to remove, "+ Add widget" for the gallery.
// The layout is saved to the account (settings table), with a separate layout for phones.
import Sortable from '../../vendor/sortable.esm.js';
import { html, render, on, raw, modal, toast, lucide, fmtLong, today, iso, addDays, startOfWeek, parseDate, wireCapture } from '../ui.js';
import { captureThought, announceCapture } from '../ai.js';
import { typeMeta, byScore, birthdayIn, daysSince, dueCatchUp, safe, hash01 } from './a-lib.js';
import { indexLogs, healthIndex, habitStatus } from './c-util.js';
import { WIDGETS, SECTIONS, SIZES, DEFAULT_LAYOUT, cleanLayout } from './a-widgets.js';
import { loadCycle, now as cycleNow } from './e-cycle-lib.js';
import { summary as workoutSummary } from './f-workout-lib.js';

const greeting = (h = new Date().getHours()) => (h < 5 ? 'Good night' : h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening');
const PHONE = window.matchMedia('(max-width: 760px)');
const device = () => (PHONE.matches ? 'phone' : 'desktop');
const KEY = (dev) => `home_layout_${dev}`;
const SIZE_LABEL = { S: 'Small', M: 'Medium', L: 'Large' };

// Survives re-renders (the app re-renders Home after every data change).
const S = { editing: false, layout: {} };

async function loadLayout(db, dev) {
  if (!S.layout[dev]) {
    const saved = await db.setting(KEY(dev)).catch(() => null);
    S.layout[dev] = cleanLayout(saved?.items, DEFAULT_LAYOUT[dev]);
  }
  return S.layout[dev];
}
async function saveLayout(db, dev, items) {
  S.layout[dev] = items;
  await db.setSetting(KEY(dev), { v: 1, items });
}

async function loadData(db, layout) {
  const T = today(); const Y = new Date().getFullYear(); const month = T.slice(0, 7);
  const since = iso(addDays(startOfWeek(), -7 * 51)); // enough for the 1-year heatmap
  const [todos, projects, events, calendars, habits, logs, expenses, health, goals, journal, thoughts, people, wish, places] = await Promise.all([
    safe(db.list('todos', { filter: (t) => !t.done })), safe(db.list('projects')), safe(db.list('events')), safe(db.list('calendars')),
    safe(db.list('habits', { where: { year: Y } })), safe(db.list('habit_logs', { filter: (l) => l.date >= since })),
    safe(db.list('expenses', { filter: (x) => (x.date || '').startsWith(month) })), safe(db.list('health_daily', { order: '-date', limit: 40 })),
    safe(db.list('goals', { where: { year: Y } })), safe(db.list('journal_entries', { filter: (j) => j.date >= iso(addDays(new Date(), -6)) })),
    safe(db.list('thoughts')), safe(db.list('people')), safe(db.list('wishlist_items')), safe(db.list('places', { where: { status: 'want' } })),
  ]);
  const D = { T, Y, now: Date.now(), todos, logs, expenses, journal };
  // Cycle data is only read when its widget is on Home (it's off by default).
  if (layout.some((x) => x.id === 'cycle')) { const { S } = await loadCycle(db); D.cycle = cycleNow(S, T); }
  if (layout.some((x) => x.id === 'workout')) D.workouts = workoutSummary(await safe(db.list('workouts')), T);

  D.focus = todos.slice().sort(byScore);
  D.proj = projects.filter((p) => p.status === 'active' && p.next_step).sort((a, b) => (b.last_touched_at || '').localeCompare(a.last_touched_at || ''))[0];
  const projById = new Map(projects.map((p) => [p.id, p.name]));
  D.projName = (id) => (id ? projById.get(id) : null);

  D.calMap = new Map(calendars.map((c) => [c.key, c]));
  D.todays = events.filter((e) => e.start && iso(new Date(e.start)) <= T && iso(new Date(e.end || e.start)) >= T)
    .sort((a, b) => (b.all_day ? 1 : 0) - (a.all_day ? 1 : 0) || a.start.localeCompare(b.start));

  D.hs = habits.filter((h) => !h.archived).sort((a, b) => (a.sort ?? 0) - (b.sort ?? 0));
  const idx = indexLogs(logs); const hidx = healthIndex(health);
  D.status = D.hs.map((h) => ({ h, s: habitStatus(h, T, idx, hidx) }));
  D.doneToday = D.status.filter((x) => x.s.done).length;
  const levelCache = {};
  D.heat = (weeks) => {
    const start = addDays(startOfWeek(), -7 * (weeks - 1));
    const levels = {};
    for (let d = new Date(start); iso(d) <= T; d = addDays(d, 1)) {
      const k = iso(d);
      if (!(k in levelCache)) { const n = D.hs.filter((h) => habitStatus(h, k, idx, hidx).done).length; levelCache[k] = n ? Math.max(1, Math.round((n / D.hs.length) * 5)) : 0; }
      levels[k] = levelCache[k];
    }
    return { levels, start, days: Math.round((parseDate(T) - start) / 864e5) + 1 };
  };

  D.spent = expenses.reduce((a, x) => a + (Number(x.amount) || 0), 0);
  D.byCat = Object.entries(expenses.reduce((a, x) => { a[x.category] = (a[x.category] || 0) + (Number(x.amount) || 0); return a; }, {})).sort((a, b) => b[1] - a[1]);
  D.maxCat = D.byCat[0]?.[1] || 1;

  D.hd = health[0];
  const week = health.slice(0, 7);
  D.avgSleep = week.length ? week.reduce((a, r) => a + (r.sleep_minutes || 0), 0) / week.length : null;

  D.moodBy = new Map(journal.map((j) => [j.date, j]));
  D.days7 = Array.from({ length: 7 }, (_, i) => iso(addDays(new Date(), i - 6)));

  const old = Date.now() - 14 * 864e5;
  const pool = [
    ...thoughts.filter((t) => t.status !== 'dismissed' && new Date(t.created_at).getTime() < old).map((t) => ({ kind: typeMeta(t.type).label, type: t.type, title: t.title || t.text, when: t.created_at, href: 'thought-dump', tags: t.tags })),
    ...wish.filter((w) => w.status === 'want').map((w) => ({ kind: 'Wishlist', type: 'wishlist', title: w.title, when: w.created_at, href: 'wishlist', img: w.image_url })),
    ...places.map((p) => ({ kind: 'Want to go', type: 'travel', title: `${p.name}${p.city ? ` · ${p.city}` : ''}`, when: p.created_at, href: `travel/place/${p.id}`, img: (p.photos || [])[0] })),
  ];
  const dayN = Math.floor(new Date(T).getTime() / 864e5);
  D.rs = pool.length ? pool.slice().sort((a, b) => hash01(a.title) - hash01(b.title))[dayN % pool.length] : null;

  D.bdays = people.map((p) => ({ p, n: birthdayIn(p.birthday) })).filter((x) => x.n != null && x.n <= 45).sort((a, b) => a.n - b.n).slice(0, 4);
  D.catchUp = people.map((p) => ({ p, n: daysSince(p.last_caught_up) })).filter((x) => dueCatchUp(x.p)).sort((a, b) => (b.n ?? 999) - (a.n ?? 999)).slice(0, 4);
  D.goals = goals.slice().sort((a, b) => (b.progress || 0) - (a.progress || 0));
  D.inbox = thoughts.filter((t) => t.status === 'inbox').length;
  return D;
}

/** One widget in the grid. In edit mode it gets ✕, the S/M/L control and a drag handle; its content stops reacting to taps. */
function widget(item, D, editing) {
  const w = WIDGETS[item.id];
  let body;
  try { body = w.render(D, item.size); } catch (e) { console.error(e); body = html`<section class="card"><p class="muted small">${w.name} couldn’t load.</p></section>`; }
  return html`<div class="hw hw-${item.size}" data-id="${item.id}" data-size="${item.size}">
    ${editing ? html`<div class="hw-edit">
      <button class="hw-x" data-act="w-remove" aria-label="Remove ${w.name}">${lucide('x', 13, 2.4)}</button>
      <span class="hw-grip" aria-hidden="true">${lucide('grip-vertical', 14)}</span>
      <div class="hw-sizes" role="group" aria-label="${w.name} size">${SIZES.map((s) => html`<button class="${s === item.size ? 'on' : ''}" data-act="w-size" data-size="${s}" aria-label="${SIZE_LABEL[s]}" aria-pressed="${s === item.size}">${s}</button>`)}</div>
    </div>` : ''}
    <div class="hw-body" ${editing ? raw('inert') : ''}>${body}</div>
  </div>`;
}

function openGallery(layout, onAdd) {
  const on_ = new Set(layout.map((x) => x.id));
  const item = (id, w) => html`<div class="hg-item ${on_.has(id) ? 'added' : ''}" data-id="${id}">
    <span class="hg-ic holo">${lucide(w.icon, 18)}</span>
    <div class="grow"><div class="hg-name">${w.name}${w.private ? html` <span class="hg-private">${lucide('lock', 11)} Private · off by default</span>` : ''}</div><div class="small muted">${w.desc}</div></div>
    <button type="button" class="btn hg-add" data-act="g-add" data-id="${id}" ${on_.has(id) ? raw('disabled') : ''}>${on_.has(id) ? html`${lucide('check', 14)} On Home` : html`${lucide('plus', 14)} Add`}</button>
  </div>`;
  const m = modal({
    title: 'Add a widget', wide: true,
    body: html`<p class="small muted" style="margin-top:-6px">Every tab can put a widget on Home. Pick a size after adding it.</p>
      ${SECTIONS.map((sec) => html`<div class="hg-sec"><div class="caps">${sec}</div>
        ${Object.entries(WIDGETS).filter(([, w]) => w.section === sec).map(([id, w]) => item(id, w))}</div>`)}`,
  });
  m.el.querySelector('.modal').classList.add('hg-modal');
  on(m.el, 'click', '[data-act="g-add"]', async (e, b) => {
    b.disabled = true; b.innerHTML = String(html`${lucide('check', 14)} On Home`); b.closest('.hg-item').classList.add('added');
    await onAdd(b.dataset.id);
  });
}

export default {
  title: 'Home',
  async render(el, ctx) {
    const { db } = ctx;
    const dev = device();
    const layout = await loadLayout(db, dev);
    const D = await loadData(db, layout);
    const editing = S.editing;
    const dueN = D.todos.filter((t) => t.due_date && t.due_date <= D.T).length;

    render(el, html`<div class="pg-home ${editing ? 'is-editing' : ''}">
      <header class="a-hello">
        <div>
          <p class="caps">${fmtLong()}</p>
          <h1 class="page-title">${greeting()}, Melanie</h1>
          <p class="page-sub">${dueN ? `${dueN} due today or overdue · ` : ''}${D.todays.length} on your calendar · ${D.hs.length ? `${D.doneToday}/${D.hs.length} habits` : 'no habits yet'}</p>
        </div>
        <div class="row a-home-actions">${editing ? html`
          <button class="btn" data-act="w-gallery">${lucide('plus', 15)} Add widget</button>
          <button class="btn btn-primary" data-act="w-done">Done</button>` : html`
          <button class="btn btn-ghost a-customize" data-act="w-edit" aria-label="Customize Home">${lucide('layout-grid', 15)}<span>Customize</span></button>`}</div>
      </header>
      ${editing ? html`<div class="a-edit-bar small">
        <span>${lucide('grip-vertical', 14)} Drag to rearrange · <b>S M L</b> to resize · ${lucide('x', 12)} to remove</span>
        <span class="muted">Editing your ${dev === 'phone' ? 'phone' : 'computer'} layout. ${dev === 'phone' ? 'Your computer' : 'Your phone'} has its own.</span>
        <button class="a-reset" data-act="w-reset">${lucide('rotate-ccw', 12)} Reset to default</button>
      </div>` : ''}
      <div class="a-home-grid" data-grid>
        ${layout.map((it) => widget(it, D, editing))}
        ${editing ? '' : !layout.length ? html`<div class="hw hw-L"><div class="empty">Your Home is empty. <button class="btn" data-act="w-edit">Customize</button></div></div>` : ''}
      </div>
      ${editing ? html`<button class="a-addtile" data-act="w-gallery">${lucide('plus', 18)}<span>Add widget</span></button>` : ''}
    </div>`);

    const save = async (items) => { await saveLayout(db, dev, items); ctx.refresh(); };
    const current = () => [...el.querySelectorAll('[data-grid] > .hw[data-id]')].map((n) => ({ id: n.dataset.id, size: n.dataset.size }));

    let sortable = null;
    if (editing) {
      sortable = Sortable.create(el.querySelector('[data-grid]'), {
        animation: 180, draggable: '.hw', filter: '.hw-x, .hw-sizes', preventOnFilter: false,
        delay: 120, delayOnTouchOnly: true, ghostClass: 'hw-ghost', chosenClass: 'hw-chosen', dragClass: 'hw-drag',
        onEnd: (e) => { if (e.oldIndex !== e.newIndex) saveLayout(db, dev, current()); },
      });
    }

    // Even rows: when a row has empty columns left, the last widget in it widens to fill them (display only;
    // the saved S / M / L size doesn't change). While customizing, widgets show their real size.
    const fillRows = () => {
      const grid = el.querySelector('[data-grid]'); if (!grid) return;
      const items = [...grid.querySelectorAll(':scope > .hw[data-id]')];
      items.forEach((n) => { n.style.gridColumn = ''; });
      if (S.editing) return;
      const cols = getComputedStyle(grid).gridTemplateColumns.split(' ').filter(Boolean).length || 1;
      let used = 0; let last = null;
      const span = (n) => Math.min(cols, n.dataset.size === 'L' ? cols : n.dataset.size === 'M' ? 2 : 1);
      const close = () => { if (last && used < cols) last.style.gridColumn = `span ${span(last) + cols - used}`; used = 0; };
      for (const n of items) { const w = span(n); if (used + w > cols) close(); used += w; last = n; if (used === cols) { used = 0; last = null; } }
      close();
    };
    fillRows();
    const onResize = () => fillRows();
    window.addEventListener('resize', onResize);
    wireCapture(el.querySelector('[data-capture]'), async (text, source) => announceCapture(await captureThought(text, source)));
    const logFor = (hid) => D.logs.find((l) => l.habit_id === hid && l.date === D.T);
    const onMQ = () => ctx.refresh();
    PHONE.addEventListener('change', onMQ);
    const offs = [
      on(el, 'click', '[data-act="w-edit"]', () => { S.editing = true; ctx.refresh(); }),
      on(el, 'click', '[data-act="w-done"]', () => { S.editing = false; ctx.refresh(); }),
      on(el, 'click', '[data-act="w-remove"]', (e, b) => {
        const id = b.closest('.hw').dataset.id;
        save(current().filter((x) => x.id !== id));
        toast(`Removed ${WIDGETS[id].name}. Add it back from “Add widget”.`);
      }),
      on(el, 'click', '[data-act="w-size"]', (e, b) => {
        const id = b.closest('.hw').dataset.id;
        save(current().map((x) => (x.id === id ? { ...x, size: b.dataset.size } : x)));
      }),
      on(el, 'click', '[data-act="w-reset"]', () => save(cleanLayout(null, DEFAULT_LAYOUT[dev]))),
      on(el, 'click', '[data-act="w-gallery"]', () => openGallery(current(), async (id) => {
        const items = S.layout[dev].filter((x) => x.id !== id);
        await saveLayout(db, dev, [...items, { id, size: dev === 'phone' ? 'M' : id === 'capture' ? 'L' : 'S' }]);
        ctx.refresh();
      })),
      on(el, 'click', '[data-act="todo-done"]', async (e, b) => {
        b.classList.add('on');
        await db.update('todos', b.dataset.id, { done: true, done_at: new Date().toISOString() });
        toast('Done ✓');
      }),
      on(el, 'click', '[data-act="habit-toggle"]', async (e, b) => {
        const x = D.status.find((s) => s.h.id === b.dataset.id); if (!x || x.h.type === 'routine') return;
        await db.upsertBy('habit_logs', ['habit_id', 'date'], { habit_id: x.h.id, date: D.T, done: !x.s.done, value: !x.s.done ? 1 : 0 });
      }),
      on(el, 'click', '[data-act="habit-plus"]', async (e, b) => {
        const h = D.hs.find((x) => x.id === b.dataset.id); if (!h) return;
        const v = (Number(logFor(h.id)?.value) || 0) + 1;
        await db.upsertBy('habit_logs', ['habit_id', 'date'], { habit_id: h.id, date: D.T, value: v, done: v >= (h.target || 1) });
        if (v === h.target) toast(`${h.name}: target hit`);
      }),
    ];
    return () => {
      offs.forEach((f) => f()); sortable?.destroy(); PHONE.removeEventListener('change', onMQ); window.removeEventListener('resize', onResize);
      if (!/^#?\/?(home)?(\?|$)/.test(location.hash)) S.editing = false; // leaving Home ends edit mode
    };
  },
};
