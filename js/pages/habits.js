// Habits — per-year habits, today checklist, water drops, GitHub-style heatmaps, streak stats.
import Sortable from '../../vendor/sortable.esm.js';
import { HABIT_SIZES, habitLayoutKey, defaultHabitSize, cleanHabitLayout, packHabitGrid } from './c-habit-layout.js';
import { html, render, on, pageHead, card, seg, modal, field, input, textarea, select, toast, today, addDays, iso, fmtDate, raw, lucide, icon } from '../ui.js';
import { habitIcon, habitIconName, HABIT_ICONS, iconPicker, goalIcon } from './a-lib.js';
import { indexLogs, healthIndex, habitStatus, habitYear, habitDay, shiftHabitDay, yearHeat, heatLegend, yearSwitch, fmtClock, pct } from './c-util.js';
import { ROUTINE_PRESETS, routineSteps, editRoutineSteps, toggleRoutineStep, reconcileRoutineToday, presetMatch } from './c-routine.js';

const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const shortD = (d) => `${MON[+d.slice(5, 7) - 1]} ${+d.slice(8, 10)}`; // fast (toLocaleDateString is slow × 3000 cells)
const TYPES = [['yesno', 'Yes / no'], ['count', 'Count + target'], ['time', 'Time target']];
const AUTO = [['', 'Manual only'], ['health_bedtime', 'Apple Health · bedtime'], ['health_wake', 'Apple Health · wake time']];
const DROP = 'M12 2.5c-.3 0-.5.1-.7.4C9.6 5.3 5 11 5 14.6 5 18.7 8.1 21.5 12 21.5s7-2.8 7-6.9C19 11 14.4 5.3 12.7 2.9c-.2-.3-.4-.4-.7-.4z';

const describe = (h) => h.type === 'routine' ? `${routineSteps(h.routine_steps).length} steps · daily checklist`
  : h.type === 'count' ? `${h.target || 1} ${h.unit || ''} a day`
  : h.type === 'time' ? `${h.compare === 'after' ? 'After' : 'Before'} ${fmtClock(h.time_target)}${h.auto_source ? ' · auto from Health' : ''}`
  : 'Daily · yes / no';

const PHONE = window.matchMedia('(max-width: 760px)');
const SIZE_LABEL = { S: 'Small', M: 'Medium', L: 'Large' };
let editingSurface = null;
const savingLayouts = new Set();

const habitActions = (h, edit = true) => html`<div class="c-habit-actions">
  ${edit ? html`<button type="button" class="btn btn-ghost icon-btn" data-act="edit" data-id="${h.id}" aria-label="Edit ${h.name}" title="Edit habit">${icon.edit(14)}</button>` : ''}
  <button type="button" class="btn btn-ghost icon-btn" data-act="delete" data-id="${h.id}" aria-label="Delete ${h.name}" title="Delete habit">${icon.trash(14)}</button>
</div>`;

function deleteHabitModal(db, h) {
  let busy = false;
  const m = modal({
    title: 'Delete habit?',
    body: html`<p class="ink2">Permanently delete <b>${h.name}</b>, including all its check-ins and any routine history? It will also be removed from linked goals. This cannot be undone.</p>
      <p class="small muted">To keep your history, cancel and archive the habit instead.</p>`,
    submitLabel: 'Delete habit',
    onSubmit: async (_, form) => {
      if (busy) return false;
      busy = true;
      const submit = form.querySelector('.btn-primary');
      submit.disabled = true;
      try {
        await db.deleteHabit(h.id);
        toast('Habit deleted');
        return true;
      } catch (err) {
        const msg = err.message || String(err);
        toast(/PGRST202|delete_habit/i.test(err.code + ' ' + msg) ? 'Run Supabase migration 0008_habit_delete.sql first.' : 'Could not delete habit: ' + msg);
        return false;
      } finally { busy = false; submit.disabled = false; }
    },
  });
  m.el.querySelector('.modal').classList.add('c-delete-confirm');
}

function manageHabits(db, habits, year) {
  const m = modal({ title: 'Manage habits', body: html`<div class="stack">
    ${habits.length ? habits.map((h) => html`<div class="c-manage-row" data-manage-id="${h.id}">
      <span class="c-emoji">${habitIcon(h, 16)}</span><div class="grow"><b>${h.name}</b><div class="small muted">${h.archived ? 'Archived' : describe(h)}</div></div>
      ${habitActions(h)}</div>`) : html`<p class="muted">No habits in ${year}.</p>`}
    </div>` });
  on(m.el, 'click', '[data-act]', (e, b) => {
    const h = habits.find((x) => x.id === b.dataset.id);
    if (!h) return;
    // Close the list before opening another modal so Escape only closes one.
    m.close();
    if (b.dataset.act === 'delete') deleteHabitModal(db, h);
    if (b.dataset.act === 'edit') h.type === 'routine' ? routineModal(db, h, year) : habitModal(db, h, year);
  });
}

function widgetControls(surface, editing) {
  return html`<div class="c-widget-actions">${editing ? html`
    <button class="btn" data-act="w-gallery" data-surface="${surface}">${lucide('plus', 15)} Add widget</button>
    <button class="btn btn-primary" data-act="w-done" data-surface="${surface}">Done</button>` : html`
    <button class="btn btn-ghost" data-act="w-edit" data-surface="${surface}" aria-label="Customize ${surface === 'today' ? 'Today' : 'Yearly'} widgets">${lucide('layout-grid', 15)} Customize</button>`}</div>`;
}

function widgetGrid(surface, layout, habits, editing, dev, body) {
  const byId = new Map(habits.map((h) => [h.id, h]));
  return html`<div class="c-widget-section" data-widget-section="${surface}">
    ${editing ? html`<div class="a-edit-bar small">
      <span>${lucide('grip-vertical', 14)} Drag to rearrange · <b>S M L</b> to resize · ${lucide('x', 12)} to hide</span>
      <span class="muted">Editing your ${dev === 'phone' ? 'phone' : 'computer'} layout. Widgets fill open spaces automatically.</span>
      <button class="a-reset" data-act="w-reset" data-surface="${surface}">${lucide('rotate-ccw', 12)} Reset to default</button></div>` : ''}
    <div class="c-widget-grid ${surface === 'today' ? 'c-log' : 'c-hab-grid'} ${editing ? 'is-editing' : ''}" data-widget-grid="${surface}">
      ${layout.items.map((item) => {
        const h = byId.get(item.id);
        if (!h) return '';
        return html`<div class="hw hw-${item.size}" data-id="${h.id}" data-size="${item.size}">
          ${editing ? html`<div class="hw-edit">
            <button class="hw-x" data-act="w-hide" aria-label="Hide ${h.name}" title="Hide widget, keep habit">${lucide('x', 13, 2.4)}</button>
            <span class="hw-grip" aria-hidden="true">${lucide('grip-vertical', 14)}</span>
            <div class="hw-sizes" role="group" aria-label="${h.name} size">${HABIT_SIZES.map((size) => html`<button class="${size === item.size ? 'on' : ''}" data-act="w-size" data-size="${size}" aria-label="${SIZE_LABEL[size]}" aria-pressed="${String(size === item.size)}">${size}</button>`)}</div>
          </div>` : ''}
          <div class="hw-body" ${editing ? raw('inert') : ''}>${body(h)}</div>
        </div>`;
      })}
      ${!layout.items.length && !editing ? html`<div class="empty c-widget-empty">No visible widgets. <button class="btn" data-act="w-edit" data-surface="${surface}">Customize</button></div>` : ''}
    </div>
    ${editing ? html`<button class="a-addtile" data-act="w-gallery" data-surface="${surface}">${lucide('plus', 18)} Add widget</button>` : ''}
  </div>`;
}

function widgetGallery(habits, layout, onAdd) {
  const visible = new Set(layout.items.map((x) => x.id));
  const m = modal({ title: 'Add a widget', wide: true, body: html`
    <p class="small muted">Hidden widgets keep all check-ins. Add them back whenever you want.</p>
    ${habits.map((h) => html`<div class="hg-item ${visible.has(h.id) ? 'added' : ''}">
      <span class="hg-ic holo">${habitIcon(h, 18)}</span>
      <div class="grow"><div class="hg-name">${h.name}</div><div class="small muted">${describe(h)}</div></div>
      <button type="button" class="btn hg-add" data-act="g-add" data-id="${h.id}" ${visible.has(h.id) ? raw('disabled') : ''}>${visible.has(h.id) ? html`${lucide('check', 14)} Added` : html`${lucide('plus', 14)} Add`}</button></div>`)}
    ` });
  m.el.querySelector('.modal').classList.add('hg-modal');
  let busy = false;
  on(m.el, 'click', '[data-act="g-add"]', async (e, b) => {
    if (busy) return;
    busy = true;
    const buttons = [...m.el.querySelectorAll('[data-act="g-add"]:not(:disabled)')];
    buttons.forEach((btn) => btn.disabled = true);
    try {
      if (await onAdd(b.dataset.id)) {
        visible.add(b.dataset.id);
        b.innerHTML = String(html`${lucide('check', 14)} Added`);
        b.closest('.hg-item').classList.add('added');
      }
    } finally {
      busy = false;
      buttons.forEach((btn) => btn.disabled = visible.has(btn.dataset.id));
    }
  });
}

async function setLog(db, h, date, patch) {
  if (date > today() || Number(date.slice(0, 4)) !== Number(h.year)) return false;
  const ex = await db.find('habit_logs', { habit_id: h.id, date });
  return ex ? db.update('habit_logs', ex.id, patch) : db.insert('habit_logs', { habit_id: h.id, date, ...patch });
}
const toggle = (db, h, date, cur) => setLog(db, h, date, { done: !cur, value: cur ? 0 : 1 });
const setCount = (db, h, date, v) => { v = Math.max(0, Math.min(99, v)); return setLog(db, h, date, { value: v, done: v >= (h.target || 1) }); };

const chk = (onn, id, date) => html`<button type="button" class="check ${onn ? 'on' : ''}" data-act="toggle" data-id="${id}" data-date="${date}" aria-label="Toggle"></button>`;

/** Routine is a single habit with its own checkable steps, never a manual
 * checkbox for the aggregate habit. */
function routineCard(h, s, date, editable = false) {
  return html`<section class="c-routine ${s.done ? 'complete' : ''}" data-routine-id="${h.id}" data-routine-done="${String(s.done)}">
    <div class="c-routine-head">
      <span class="c-emoji holo">${habitIcon(h, 18)}</span>
      <div class="grow"><div class="c-hname">${h.name}</div>
        <span class="small muted">${s.legacy ? (s.done ? 'Completed before checklist tracking' : 'Not completed before checklist tracking') : `${s.complete} of ${s.total} steps`}</span></div>
      ${editable ? habitActions(h) : ''}
    </div>
    ${s.legacy ? '' : html`<div class="c-routine-progress" aria-hidden="true"><span style="width:${s.total ? s.complete / s.total * 100 : 0}%"></span></div>
      <div class="c-routine-list">${s.steps.map((step) => html`<button type="button" role="checkbox" aria-checked="${String(step.done)}"
        class="c-routine-step ${step.done ? 'on' : ''}" data-act="routine-step" data-id="${h.id}" data-date="${date}" data-step="${step.id}" ${date > today() ? raw('disabled') : ''}>
        <span class="check ${step.done ? 'on' : ''}" aria-hidden="true"></span><span>${step.label}</span></button>`)}</div>
      ${!s.total ? html`<p class="small muted">Add steps to start this routine.</p>` : ''}`}
    ${s.done ? html`<span class="c-routine-done">${lucide('check', 14)} Routine complete</span>` : ''}
  </section>`;
}

const pendingRoutineWrites = new Set();
async function checkRoutineStep(db, h, date, button) {
  if (date > today() || Number(date.slice(0, 4)) !== Number(h.year)) return false;
  const key = h.id + '|' + date;
  if (pendingRoutineWrites.has(key)) return false;
  pendingRoutineWrites.add(key);
  const cardEl = button.closest('.c-routine');
  const controls = [...(cardEl?.querySelectorAll('[data-act="routine-step"]') || [])];
  controls.forEach((b) => { b.disabled = true; });
  try {
    return await toggleRoutineStep(db, h, date, button.dataset.step);
  } catch (err) {
    toast('Could not save routine step: ' + (err.message || String(err)));
    return false;
  } finally {
    pendingRoutineWrites.delete(key);
    controls.forEach((b) => { if (b.isConnected) b.disabled = false; });
  }
}

function routineSetup(allForYear) {
  const options = ROUTINE_PRESETS.map((p) => ({ p, h: presetMatch(allForYear, p) }))
    .filter(({ h }) => !h || (h.type !== 'routine' && !h.archived));
  if (!options.length) return '';
  return html`<div class="c-routine-setup">
    ${options.map(({ p, h }) => html`<button type="button" class="c-routine-preset" data-act="routine-preset" data-preset="${p.key}">
      <span class="c-emoji holo">${lucide(p.icon, 17)}</span><span class="grow"><b>${p.name}</b><small>${h ? 'Turn existing habit into a checklist' : 'Set up your checklist'}</small></span>${icon.plus(16)}</button>`)}
  </div>`;
}

/** One habit row with the right control for its type (used by Today + day modal). */
function habitRow(h, s, date, streak, tile = false) {
  if (h.type === 'routine') return routineCard(h, s, date, tile);
  let ctrl, sub;
  if (h.type === 'count') {
    sub = html`<span class="num">${s.value || 0}</span> / ${h.target || 1} ${h.unit || ''}`;
    ctrl = html`<div class="c-stepper"><button type="button" class="btn btn-sm icon-btn" data-act="dec" data-id="${h.id}" data-date="${date}" aria-label="Less">−</button>
      <button type="button" class="btn btn-sm icon-btn" data-act="inc" data-id="${h.id}" data-date="${date}" aria-label="More">+</button></div>`;
  } else if (h.type === 'time') {
    const label = h.auto_source === 'health_wake' ? 'Up at' : h.auto_source === 'health_bedtime' ? 'Asleep at' : 'Logged';
    sub = s.auto ? html`${label} ${fmtClock(s.value)} <span class="tag c-auto">from Health</span>`
      : s.log ? html`${s.done ? 'Marked done' : 'Marked missed'}` : html`Target ${h.compare === 'after' ? 'after' : 'before'} ${fmtClock(h.time_target)}`;
    ctrl = chk(s.done, h.id, date);
  } else {
    const fire = (t) => html`<span class="c-streak">${lucide('flame', 12)} ${t}</span>`;
    sub = date !== today() ? html`${s.done ? 'Done' : 'Not done'}` : s.done ? (streak ? fire(`${streak} day streak`) : html`Done today`) : (streak ? fire(`${streak} day streak · not yet today`) : html`Not yet today`);
    ctrl = chk(s.done, h.id, date);
  }
  const tap = tile && h.type !== 'count';
  return html`<div class="c-hrow ${s.done ? 'done' : ''} ${tile ? 'c-tile' : ''}" ${tap ? html`data-act="toggle" data-id="${h.id}" data-date="${date}" role="button" tabindex="0" aria-pressed="${!!s.done}" aria-label="${h.name}"` : ''}>
    <span class="c-emoji ${s.done ? 'holo' : ''}">${habitIcon(h, 16)}</span>
    <div class="grow"><div class="c-hname">${h.name}</div><div class="small muted">${sub}</div></div>${ctrl}</div>`;
}

function waterTracker(h, s, date) {
  const n = Math.max(1, Math.min(12, h.target || 8)); const v = s.value || 0;
  return html`<div class="c-water">
    <div class="spread"><span class="caps c-water-name">${habitIcon(h, 13)} ${h.name}</span>${habitActions(h)}</div><span class="small muted num">${v} / ${n} ${h.unit || 'cups'}</span>
    <div class="c-drops">${Array.from({ length: n }, (_, i) => html`<button class="c-drop ${i < v ? 'on' : ''}" data-act="drop" data-id="${h.id}" data-date="${date}" data-value="${i + 1}" aria-label="${i + 1} ${h.unit || 'cups'}">
      <svg viewBox="0 0 24 24"><path d="${DROP}"/></svg></button>`)}</div></div>`;
}

const weekCircles = (st) => {
  const out = [];
  for (let i = 6; i >= 0; i--) {
    const dt = addDays(new Date(), -i); const d = iso(dt);
    const l = st.days.get(d) || 0;
    out.push(html`<div class="c-wk"><span class="c-wc ${l === 4 ? 'on' : l > 0 ? 'part' : ''} ${i === 0 ? 'today' : ''}" data-act="day" data-date="${d}" title="${d}"></span><span class="tiny muted">${'SMTWTFS'[dt.getDay()]}</span></div>`);
  }
  return html`<div class="c-week">${out}</div>`;
};

function habitModal(db, h, year) {
  const isNew = !h?.id;
  h = h || { type: 'yesno', year, icon: 'flame', target: 8, unit: 'cups', time_target: '23:00', compare: 'before' };
  const body = html`
    ${field('Name', input('name', h.name, 'text', 'required placeholder="e.g. Read 20 min"'))}
    ${field('Icon', iconPicker('icon', habitIconName(h), HABIT_ICONS))}
    ${field('Type', select('type', TYPES, h.type))}
    <div class="c-form2" data-type="count">${field('Daily target', input('target', h.target ?? 8, 'number', 'min="1" step="1"'))}${field('Unit', input('unit', h.unit ?? 'cups'))}</div>
    <div class="stack" data-type="time">
      <div class="c-form2">${field('Time target', input('time_target', h.time_target || '23:00', 'time'))}${field('Done when', select('compare', [['before', 'Before the target'], ['after', 'After the target']], h.compare || 'before'))}</div>
      ${field('Auto-fill from', select('auto_source', AUTO, h.auto_source || ''))}
      <p class="tiny muted">Auto habits are checked off from your Apple Health sleep data. You can still override any day by hand.</p>
    </div>
    ${field('Year', input('year', h.year ?? year, 'number', 'min="2000" max="2100"'))}`;
  const m = modal({
    title: isNew ? 'New habit' : 'Edit habit', body, submitLabel: isNew ? 'Add habit' : 'Save',
    onSubmit: async (f) => {
      const row = { name: f.name, icon: f.icon || 'flame', type: f.type, year: f.year || year,
        target: f.type === 'count' ? f.target || 1 : null, unit: f.type === 'count' ? f.unit : null,
        time_target: f.type === 'time' ? f.time_target : null, compare: f.type === 'time' ? f.compare : null,
        auto_source: f.type === 'time' ? f.auto_source : null };
      if (isNew) { const all = await db.list('habits', { where: { year: row.year } }); await db.insert('habits', { ...row, sort: all.length, archived: false, cadence: 'daily' }); toast(`Added “${row.name}”`); }
      else { await db.update('habits', h.id, row); toast('Habit saved'); }
    },
    danger: isNew ? null : { label: h.archived ? 'Unarchive' : 'Archive', onClick: async () => { await db.update('habits', h.id, { archived: !h.archived }); toast(h.archived ? 'Habit restored' : 'Habit archived'); } },
  });
  const sel = m.el.querySelector('[name=type]');
  const sync = () => m.el.querySelectorAll('[data-type]').forEach((d) => d.classList.toggle('hidden', d.dataset.type !== sel.value));
  sel.addEventListener('change', sync); sync();
  if (isNew) { // the icon follows the name until you pick one yourself
    let picked = false;
    m.el.querySelectorAll('[name=icon]').forEach((r) => r.addEventListener('change', () => { picked = true; }));
    m.el.querySelector('[name=name]').addEventListener('input', (e) => {
      if (picked) return;
      const r = m.el.querySelector(`[name=icon][value="${habitIconName({ name: e.target.value })}"]`); if (r) r.checked = true;
    });
  }
}

function routineModal(db, h, year, preset = null) {
  const existing = !!h?.id, converting = existing && h.type !== 'routine';
  const steps = routineSteps(h?.routine_steps);
  const routineIcons = [...new Set(['sunrise', 'moon', 'sun', ...HABIT_ICONS])];
  const initialIcon = h?.icon || preset?.icon || (existing ? habitIconName(h) : 'sun');
  let saving = false;
  return modal({
    title: converting ? 'Set up routine checklist' : existing ? 'Edit routine' : 'New routine',
    body: html`
      ${field('Name', input('name', h?.name || preset?.name, 'text', 'required maxlength="100" placeholder="e.g. Morning routine"'))}
      ${field('Icon', iconPicker('icon', initialIcon, routineIcons))}
      ${field('Checklist steps', textarea('steps', steps.map((s) => s.label).join('\n'), 'required rows="9" placeholder="One step per line"'))}
      <p class="tiny muted">Use one step per line. Add, remove or reorder lines whenever your routine changes. All current steps must be checked to complete the habit. Earlier logged days keep their own checklist.</p>
      ${converting ? html`<p class="tiny muted">This turns your existing habit into a checklist and keeps its past check-ins. Today will use the new steps.</p>` : ''}
    `,
    submitLabel: existing ? 'Save routine' : 'Create routine',
    onSubmit: async (f, form) => {
      if (saving) return false;
      const rows = editRoutineSteps(steps, f.steps);
      if (!f.name || !rows.length) { toast('Enter a name and at least one step.'); return false; }
      if (rows.length > 50 || rows.some((s) => s.label.length > 240)) { toast('Use up to 50 steps, each under 240 characters.'); return false; }
      saving = true;
      const submit = form.querySelector('button[type="submit"], .actions button.btn-primary');
      if (submit) submit.disabled = true;
      const row = { name: f.name, year: existing ? h.year : year, icon: f.icon || initialIcon, type: 'routine',
        target: null, unit: null, time_target: null, compare: null, auto_source: null,
        routine_steps: rows, routine_key: h?.routine_key || preset?.key || null };
      try {
        if (existing) {
          const saved = await db.update('habits', h.id, row);
          await reconcileRoutineToday(db, saved || { ...h, ...row });
        } else {
          const all = await db.list('habits', { where: { year } });
          await db.insert('habits', { ...row, sort: all.length, archived: false, cadence: 'daily' });
        }
        toast(existing ? 'Routine saved' : 'Routine created');
        return true;
      } catch (err) {
        const msg = err.message || String(err);
        toast(/routine_steps|routine_snapshot|routine_key/.test(msg) ? 'Run Supabase migration 0007_habit_routines.sql first.' : 'Could not save routine: ' + msg);
        return false;
      } finally {
        saving = false;
        if (submit) submit.disabled = false;
      }
    },
    danger: existing ? { label: h.archived ? 'Unarchive' : 'Archive', onClick: async () => {
      await db.update('habits', h.id, { archived: !h.archived });
      toast(h.archived ? 'Routine restored' : 'Routine archived');
    } } : null,
  });
}

/** Modal with every habit's status on one date; editable. */
async function dayModal(db, date, habits) {
  const m = modal({ title: fmtDate(date, { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' }), body: html`<div class="stack" data-daybody></div>` });
  const box = m.el.querySelector('[data-daybody]');
  const closeBtn = m.el.querySelector('.actions [data-x]'); if (closeBtn) closeBtn.textContent = 'Close';
  const paint = async () => {
    const [logs, hd] = await Promise.all([db.list('habit_logs', { where: { date } }), db.find('health_daily', { date })]);
    const idx = indexLogs(logs); const hidx = new Map(hd ? [[date, hd]] : []);
    const st = habits.map((h) => [h, habitStatus(h, date, idx, hidx)]);
    const n = st.filter(([, s]) => s.done).length;
    box.innerHTML = String(html`<div class="spread"><span class="small muted">${n} of ${habits.length} habits done</span>
      ${hd ? html`<span class="tag c-sleeptag" title="Sleep from Apple Health">${lucide('bed', 12)} ${fmtClock(hd.bedtime)} → ${fmtClock(hd.wake_time)}</span>` : ''}</div>
      <div class="c-today">${st.map(([h, s]) => habitRow(h, s, date))}</div>`);
  };
  on(box, 'click', '[data-act]', async (e, b) => {
    const h = habits.find((x) => x.id === b.dataset.id); if (!h) return;
    if (h.type === 'routine') {
      if (b.dataset.act === 'routine-step') { await checkRoutineStep(db, h, date, b); await paint(); }
      return;
    }
    const s = habitStatus(h, date, indexLogs(await db.list('habit_logs', { where: { date, habit_id: h.id } })), new Map());
    if (b.dataset.act === 'toggle') {
      let cur = s.done;
      if (!s.log && h.type === 'time') { const hd = await db.find('health_daily', { date }); cur = habitStatus(h, date, indexLogs([]), new Map(hd ? [[date, hd]] : [])).done; }
      await toggle(db, h, date, cur);
    }
    if (b.dataset.act === 'inc') await setCount(db, h, date, (s.value || 0) + 1);
    if (b.dataset.act === 'dec') await setCount(db, h, date, (s.value || 0) - 1);
    paint();
  });
  paint();
}

export default {
  title: 'Habits',
  async render(el, ctx) {
    const { db } = ctx;
    const cy = new Date().getFullYear();
    const year = Number(ctx.query.get('year')) || cy;
    const [allHabits, logs, health, goals] = await Promise.all([db.list('habits', { order: 'sort' }), db.list('habit_logs'), db.list('health_daily'), db.list('goals')]);
    const goalsFor = (h) => goals.filter((g) => (g.linked_habit_ids || []).includes(h.id));
    const habits = allHabits.filter((h) => h.year === year && !h.archived);
    const archived = allHabits.filter((h) => h.year === year && h.archived);
    const idx = indexLogs(logs); const hidx = healthIndex(health);
    const stats = new Map(habits.map((h) => [h.id, habitYear(h, year, idx, hidx)]));
    const t = today(); const isCur = year === cy;
    const date = habitDay(year, ctx.query.get('date'), t);

    // overall level per day = share of active habits done
    const overall = (d) => {
      let act = 0, done = 0;
      for (const h of habits) { const s = stats.get(h.id); if (d < s.start) continue; act++; if (s.days.get(d) === 4) done++; }
      return act ? (done ? Math.max(1, Math.round((done / act) * 5)) : 0) : 0;
    };
    let perfect = 0, tracked = 0, shareSum = 0, checkins = 0;
    for (const h of habits) checkins += stats.get(h.id).total;
    const ys = new Date(year, 0, 1);
    for (let dt = ys; iso(dt) <= t && dt.getFullYear() === year; dt = addDays(dt, 1)) {
      const d = iso(dt); let act = 0, done = 0;
      for (const h of habits) { const s = stats.get(h.id); if (d < s.start) continue; act++; if (s.days.get(d) === 4) done++; }
      if (!act) continue; tracked++; shareSum += done / act; if (done === act) perfect++;
    }

    const prevHabits = allHabits.filter((h) => h.year === year - 1 && !h.archived);
    const dayStatus = date ? habits.map((h) => [h, habitStatus(h, date, idx, hidx)]) : [];
    const water = habits.find((h) => h.type === 'count' && /water/i.test(h.name)) || habits.find((h) => h.type === 'count' && /cup|glass/i.test(h.unit || ''));
    const doneDay = dayStatus.filter(([, s]) => s.done).length;

    const allForYear = allHabits.filter((h) => h.year === year);
    const dev = PHONE.matches ? 'phone' : 'desktop';
    const surfaces = ['today', 'yearly'];
    const keys = Object.fromEntries(surfaces.map((surface) => [surface, habitLayoutKey(year, dev, surface)]));
    const layouts = Object.fromEntries(await Promise.all(surfaces.map(async (surface) => [
      surface, cleanHabitLayout(await db.setting(keys[surface], null).catch(() => null), habits, dev, surface, water?.id),
    ])));
    const statusById = new Map(dayStatus.map(([h, s]) => [h.id, s]));
    const dailyBody = (h) => {
      const s = statusById.get(h.id);
      if (h.type === 'routine') return routineCard(h, s, date, true);
      if (h === water) return waterTracker(h, s, date);
      return html`<div class="c-quick-widget">${habitActions(h)}${habitRow(h, s, date, stats.get(h.id).current, true)}</div>`;
    };
    const setup = date === t ? routineSetup(allForYear) : '';
    const right = html`${yearSwitch(year)}<button class="btn btn-ghost" data-act="manage">${lucide('list', 14)} Manage habits</button><button class="btn" data-act="new-routine">${icon.plus(14)} New routine</button><button class="btn btn-primary" data-act="new">${icon.plus(14)} New habit</button>`;
    const sub = habits.length ? `${habits.length} habits in ${year}${date === t ? ` · ${doneDay} of ${habits.length} done today` : ''}` : `No habits in ${year} yet`;
    // The day navigator stays available when a year has no habits, including a
    // New Year boundary. Daily and yearly widget layouts keep their existing keys.
    const dayTitle = date === t ? 'Today' : date === shiftHabitDay(t, -1, t) ? 'Yesterday' : 'Daily checklist';
    if ((!date && editingSurface === 'today') || !habits.length || (editingSurface === 'yearly' && ctx.query.get('tab') !== 'year')) editingSurface = null;
    const logCard = date ? html`<section class="card c-logcard" data-habit-day="${date}">
      <div class="c-log-head c-widget-header">
        <div class="c-ring" style="--p:${habits.length ? doneDay / habits.length : 0}" aria-label="${doneDay} of ${habits.length} habits done"><span>${doneDay}<small>/${habits.length}</small></span></div>
        <div class="grow" aria-live="polite"><h3 class="card-title">${dayTitle}</h3><div class="small ink2">${fmtDate(date, { weekday: 'long', month: 'long', day: 'numeric', ...(isCur ? {} : { year: 'numeric' }) })}${habits.length ? ` · ${doneDay === habits.length ? 'every habit done. Lovely.' : `${habits.length - doneDay} to go`}` : ''}</div></div>
        <div class="c-day-nav seg" role="group" aria-label="Checklist date">
          <button type="button" data-act="habit-prev-day" aria-label="Previous day" title="Previous day">${icon.back(16)}</button>
          <button type="button" data-act="habit-today" aria-label="Go to today" ${date === t ? raw('disabled') : ''}>Today</button>
          <button type="button" data-act="habit-next-day" aria-label="Next day" title="Next day" ${date === t ? raw('disabled') : ''}>${icon.chevron(16)}</button>
        </div>
        ${habits.length ? widgetControls('today', editingSurface === 'today') : ''}
      </div>
      ${habits.length ? widgetGrid('today', layouts.today, habits, editingSurface === 'today', dev, dailyBody) : html`<div class="empty">No active habits for ${year}.</div>`}
      ${setup}
    </section>` : '';

    if (!habits.length) {
      editingSurface = null;
      render(el, html`<div class="pg-habits">${pageHead('Habits', sub, right)}
        ${logCard}
        ${card({ body: html`<div class="empty">Habits live per year so each year starts fresh.<br>
          ${prevHabits.length ? html`<button class="btn btn-primary mt-12" data-act="copy">Copy ${prevHabits.length} habits from ${year - 1}</button>` : html`<button class="btn btn-primary mt-12" data-act="new">Add your first habit</button>`}</div>` })}
        ${archived.length ? archivedCard(archived) : ''}</div>`);
    } else {
      const tab = ['week', 'month', 'year'].includes(ctx.query.get('tab')) && (isCur || ctx.query.get('tab') !== 'week') ? ctx.query.get('tab') : isCur ? 'week' : 'month';
      if (editingSurface === 'yearly' && tab !== 'year') editingSurface = null;
      const mSel = Math.max(0, Math.min(11, ctx.query.has('m') ? Number(ctx.query.get('m')) : isCur ? new Date().getMonth() : 11));
      const overview = card({
        title: `${year} overview`, meta: 'Darker = more habits done that day',
        body: html`<div class="c-scroll">${yearHeat(year, overall, { label: (d) => `${shortD(d)} · tap for details` })}</div>
          <div class="spread wrap">${heatLegend()}<span class="tiny muted">Tap any day to see or edit it</span></div>
          <div class="c-stats4">
            <div class="tile stat"><span class="label">Avg completion</span><span class="value">${pct(tracked ? shareSum / tracked : 0)}</span></div>
            <div class="tile stat"><span class="label">Perfect days</span><span class="value">${perfect}</span></div>
            <div class="tile stat"><span class="label">Check-ins</span><span class="value">${checkins.toLocaleString('en-CA')}</span></div>
            <div class="tile stat"><span class="label">Days tracked</span><span class="value">${tracked}</span></div>
          </div>`,
      });
      const tabs = [...(isCur ? [['week', 'This week']] : []), ['month', 'Monthly'], ['year', 'Yearly']];
      const body = tab === 'week' ? html`${weekGrid(habits, stats)}`
        : tab === 'month' ? monthView(habits, stats, year, mSel, t)
        : html`${overview}
          <div class="spread c-sec c-widget-header"><div class="grow"><h2 class="c-h2">Your habits</h2><span class="small muted">Streaks count back from today</span></div>${widgetControls('yearly', editingSurface === 'yearly')}</div>
          ${widgetGrid('yearly', layouts.yearly, habits, editingSurface === 'yearly', dev, (h) => habitCard(h, stats.get(h.id), year, goalsFor(h)))}`;

      render(el, html`<div class="pg-habits">
        ${pageHead('Habits', sub, right)}
        ${logCard}
        <div class="c-tabs">${seg(tabs, tab, 'tab')}</div>
        <div class="c-tabbody">${body}</div>
        ${archived.length ? archivedCard(archived) : ''}
      </div>`);
    }

    const sc = el.querySelector('.c-tabbody > .card .c-scroll'); if (sc && year === cy) sc.scrollLeft = sc.scrollWidth; // show recent weeks first on narrow screens
    const gridFor = (surface) => el.querySelector(`[data-widget-grid="${surface}"]`);
    const currentItems = (surface) => [...(gridFor(surface)?.querySelectorAll(':scope > .hw[data-id]') || [])].map((n) => ({ id: n.dataset.id, size: n.dataset.size }));
    const saveLayout = async (surface, next) => {
      const key = keys[surface];
      if (savingLayouts.has(key)) return false;
      savingLayouts.add(key);
      try {
        await db.setSetting(key, next);
        layouts[surface] = next;
        return true;
      } catch (err) {
        toast('Could not save widget layout: ' + (err.message || String(err)));
        ctx.refresh();
        return false;
      } finally { savingLayouts.delete(key); }
    };
    const activeEdit = editingSurface;
    const editingGrid = gridFor(activeEdit);
    const sortable = editingGrid ? Sortable.create(editingGrid, {
      animation: 180, draggable: '.hw', filter: '.hw-x, .hw-sizes', preventOnFilter: false,
      delay: 120, delayOnTouchOnly: true, ghostClass: 'hw-ghost', chosenClass: 'hw-chosen', dragClass: 'hw-drag',
      direction: (e, target, dragged) => {
        if (!target || !dragged) return 'horizontal';
        const a = target.getBoundingClientRect(), b = dragged.getBoundingClientRect();
        const overlap = Math.min(a.right, b.right) - Math.max(a.left, b.left);
        return overlap > Math.min(a.width, b.width) / 2 ? 'vertical' : 'horizontal';
      },
      onEnd: (e) => {
        if (e.oldIndex !== e.newIndex) saveLayout(activeEdit, { ...layouts[activeEdit], items: currentItems(activeEdit) });
      },
    }) : null;
    // Pack short cards into the space alongside taller cards, even in edit mode.
    const stopPacking = surfaces.map((surface) => packHabitGrid(gridFor(surface)));
    const onDevice = () => { editingSurface = null; ctx.refresh(); };
    PHONE.addEventListener('change', onDevice);
    const off = on(el, 'click', '[data-act]', async (e, b) => {
      const a = b.dataset.act; const h = allHabits.find((x) => x.id === b.dataset.id);
      if (a === 'manage') return manageHabits(db, allForYear, year);
      if (a === 'delete' && h) return deleteHabitModal(db, h);
      if (a.startsWith('w-')) {
        const surface = b.dataset.surface || b.closest('[data-widget-grid]')?.dataset.widgetGrid;
        if (!surfaces.includes(surface) || savingLayouts.has(keys[surface])) return;
        const layout = layouts[surface];
        const id = b.closest('.hw')?.dataset.id;
        if (a === 'w-edit') { editingSurface = surface; return ctx.refresh(); }
        if (a === 'w-done') { editingSurface = null; return ctx.refresh(); }
        if (a === 'w-size') return saveLayout(surface, { ...layout, items: layout.items.map((x) => x.id === id ? { ...x, size: b.dataset.size } : x) });
        if (a === 'w-hide') {
          if (await saveLayout(surface, { ...layout, items: layout.items.filter((x) => x.id !== id), hidden: [...new Set([...layout.hidden, id])] })) toast('Widget hidden. Add it back any time.');
          return;
        }
        if (a === 'w-reset') return saveLayout(surface, cleanHabitLayout(null, habits, dev, surface, water?.id));
        if (a === 'w-gallery') return widgetGallery(habits, layout, (id) => {
          const h = habits.find((x) => x.id === id);
          if (!h) return false;
          const latest = layouts[surface];
          return saveLayout(surface, { ...latest, items: [...latest.items.filter((x) => x.id !== id), { id, size: defaultHabitSize(h, dev, surface, water?.id) }], hidden: latest.hidden.filter((x) => x !== id) });
        });
        return;
      }
      if (a === 'habit-prev-day' || a === 'habit-next-day' || a === 'habit-today') {
        if (!date || b.disabled) return;
        const now = today();
        const next = a === 'habit-today' ? now : shiftHabitDay(date, a === 'habit-prev-day' ? -1 : 1, now);
        if (next === date) return;
        const q = new URLSearchParams(ctx.query);
        if (next === now) { q.delete('date'); q.delete('year'); }
        else { q.set('date', next); q.set('year', next.slice(0, 4)); }
        if (Number(next.slice(0, 4)) !== year) {
          q.delete('m');
          editingSurface = null;
        }
        // Prevent double navigation while the new view is loading.
        b.closest('.c-day-nav').querySelectorAll('button').forEach((btn) => { btn.disabled = true; });
        return ctx.navigate(`habits${q.size ? '?' + q.toString() : ''}`);
      }
      if (a === 'year' || a === 'tab') editingSurface = null;
      if (a === 'year') return ctx.navigate(`habits?year=${b.dataset.value}${ctx.query.get('tab') ? `&tab=${ctx.query.get('tab')}` : ''}`);
      if (a === 'tab') return ctx.navigate(`habits?year=${year}&tab=${b.dataset.value}${date && date !== t ? '&date=' + date : ''}`);
      if (a === 'month') return ctx.navigate(`habits?year=${year}&tab=month&m=${b.dataset.value}${date && date !== t ? '&date=' + date : ''}`);
      if (a === 'new') return habitModal(db, null, year);
      if (a === 'new-routine') return routineModal(db, null, year);
      if (a === 'routine-preset') {
        const preset = ROUTINE_PRESETS.find((p) => p.key === b.dataset.preset);
        if (!preset) return;
        const existing = presetMatch(allForYear, preset);
        return routineModal(db, existing, year, preset);
      }
      if (a === 'edit' && h) return h.type === 'routine' ? routineModal(db, h, year) : habitModal(db, h, year);
      if (a === 'restore' && h) { await db.update('habits', h.id, { archived: false }); return toast('Habit restored'); }
      if (a === 'day') {
        const day = b.dataset.date;
        if (!day || day > today()) return;
        return dayModal(db, day, allHabits.filter((h) => h.year === Number(day.slice(0, 4)) && !h.archived));
      }
      if (a === 'copy') {
        await db.insert('habits', prevHabits.map(({ id, created_at, updated_at, user_id, ...r }) => ({ ...r, year })));
        return toast(`Copied ${prevHabits.length} habits into ${year}`);
      }
      if (!h) return;
      const logDate = b.dataset.date;
      if (!logDate || logDate > today() || Number(logDate.slice(0, 4)) !== Number(h.year)) return;
      if (h.type === 'routine') {
        if (a === 'routine-step') await checkRoutineStep(db, h, logDate, b);
        return;
      }
      const s = habitStatus(h, logDate, idx, hidx);
      if (a === 'toggle') await toggle(db, h, logDate, s.done);
      if (a === 'inc') await setCount(db, h, logDate, (s.value || 0) + 1);
      if (a === 'dec') await setCount(db, h, logDate, (s.value || 0) - 1);
      if (a === 'drop') { const v = Number(b.dataset.value); await setCount(db, h, logDate, s.value === v ? v - 1 : v); }
    });
    const offKey = on(el, 'keydown', '.c-tile[data-act]', (e, b) => { if (e.target === b && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); b.click(); } });
    // A page left open overnight should show the new day's checklist, not
    // continue logging yesterday when the user returns to it.
    const refreshDay = () => { if (today() !== t) ctx.refresh?.(); };
    const dayTick = setInterval(refreshDay, 30_000);
    window.addEventListener('focus', refreshDay);
    return () => {
      off(); offKey(); sortable?.destroy(); clearInterval(dayTick);
      window.removeEventListener('focus', refreshDay); stopPacking.forEach((stop) => stop()); PHONE.removeEventListener('change', onDevice);
      if (!/^#?\/?habits(\?|$)/.test(location.hash)) editingSurface = null;
    };
  },
};

const MONTH_LONG = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
/** Share of eligible days in month m (0-11) where the habit's goal was hit; null before it started or in the future. */
function monthRate(st, year, m, t) {
  const n = new Date(year, m + 1, 0).getDate(); let elig = 0, done = 0;
  for (let d = 1; d <= n; d++) {
    const ds = `${year}-${String(m + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    if (ds > t || ds < st.start) continue;
    elig++; if (st.days.get(ds) === 4) done++;
  }
  return elig ? { rate: done / elig, done, elig } : null;
}
// Data ramp #EEEDF0 → #7482CC (style guide)
const rampBg = (r) => { const k = Math.max(0, Math.min(1, r)); const c = [[238, 116], [237, 130], [240, 204]].map(([a, b]) => Math.round(a + (b - a) * k)); return `rgb(${c.join(',')})`; };

/** Monthly view: habits × 12 months (how often each goal was hit), then the chosen month day by day. */
function monthView(habits, stats, year, mSel, t) {
  const cy = new Date().getFullYear();
  const lastM = year === cy ? new Date().getMonth() : 11;
  const cols = Array.from({ length: 12 }, (_, m) => m);
  const table = html`<div class="c-mtable" style="--cols:12">
    <div class="c-mt-row c-mt-head"><span></span>${cols.map((m) => html`<button type="button" class="c-mt-mh ${m === mSel ? 'on' : ''}" data-act="month" data-value="${m}" ${m > lastM ? raw('disabled') : ''}>${MON[m]}</button>`)}</div>
    ${habits.map((h) => { const st = stats.get(h.id); return html`<div class="c-mt-row">
      <span class="c-wg-name">${habitIcon(h, 13)}<span class="truncate">${h.name}</span></span>
      ${cols.map((m) => { const r = monthRate(st, year, m, t);
        return r ? html`<button type="button" class="c-mt-cell ${m === mSel ? 'on' : ''} ${r.rate >= 0.7 ? 'dark' : ''}" style="background:${rampBg(r.rate)}" data-act="month" data-value="${m}" title="${h.name} · ${MONTH_LONG[m]}: ${r.done} of ${r.elig} days">${Math.round(r.rate * 100)}</button>`
          : html`<span class="c-mt-cell none"></span>`; })}</div>`; })}
  </div>`;
  const n = new Date(year, mSel + 1, 0).getDate();
  const lead = (new Date(year, mSel, 1).getDay() + 6) % 7;
  const detail = habits.map((h) => {
    const st = stats.get(h.id); const r = monthRate(st, year, mSel, t);
    const dots = Array.from({ length: n }, (_, i) => {
      const ds = `${year}-${String(mSel + 1).padStart(2, '0')}-${String(i + 1).padStart(2, '0')}`;
      const l = ds > t || ds < st.start ? -1 : st.days.get(ds) || 0;
      return html`<span class="c-wc ${l === 4 ? 'on' : l > 0 ? 'part' : ''} ${l < 0 ? 'off' : ''} ${ds === t ? 'today' : ''}" data-act="day" data-date="${ds}" title="${shortD(ds)}"></span>`;
    });
    return html`<div class="c-md-row"><div class="c-md-name"><span class="c-emoji holo">${habitIcon(h, 14)}</span><div class="grow"><div class="c-hname truncate">${h.name}</div>
      <div class="small muted">${r ? `${r.done} of ${r.elig} days · ${Math.round(r.rate * 100)}%` : 'Not tracked this month'}</div></div></div>
      <div class="c-md-dots" style="--lead:${lead}">${dots}</div></div>`;
  });
  return html`${card({ title: `${year} by month`, meta: '% of days each goal was hit · tap a month', cls: 'c-monthcard', body: html`<div class="c-scroll">${table}</div>` })}
    ${card({ title: `${MONTH_LONG[mSel]} ${year}`, meta: 'Tap a day to see or edit it', cls: 'c-monthdetail mt-20', body: html`<div class="c-md">${detail}</div>` })}`;
}

/** Last 7 days × every habit; tap a day to see or edit it. */
function weekGrid(habits, stats) {
  const days = Array.from({ length: 7 }, (_, i) => addDays(new Date(), i - 6));
  let done = 0;
  const rows = habits.map((h) => { const st = stats.get(h.id); return html`<div class="c-wg-row">
    <span class="c-wg-name">${habitIcon(h, 13)}<span class="truncate">${h.name}</span></span>
    ${days.map((dt) => { const d = iso(dt); const l = d < st.start ? -1 : st.days.get(d) || 0; if (l === 4) done++;
      return html`<span class="c-wg-cell"><span class="c-wc ${l === 4 ? 'on' : l > 0 ? 'part' : ''} ${l < 0 ? 'off' : ''}" data-act="day" data-date="${d}" title="${shortD(d)} · ${h.name}: ${l === 4 ? 'done' : l > 0 ? 'partly' : 'not done'}"></span></span>`; })}</div>`; });
  return card({
    title: 'This week', meta: `${done} of ${habits.length * 7} check-ins`, cls: 'c-weekgrid',
    body: html`<div class="c-wg"><div class="c-wg-row c-wg-head"><span></span>${days.map((dt, i) => html`<span class="c-wg-cell tiny ${i === 6 ? 'ink' : 'muted'}">${'SMTWTFS'[dt.getDay()]}<b>${dt.getDate()}</b></span>`)}</div>${rows}</div>`,
  });
}

function habitCard(h, st, year, goals = []) {
  return html`<section class="card c-habit">
    <div class="spread"><div class="row"><span class="c-emoji holo">${habitIcon(h, 17)}</span>
      <div><div class="card-title">${h.name}</div><div class="small muted">${describe(h)}</div></div></div>
      ${habitActions(h)}</div>
    <div class="c-scroll">${yearHeat(year, (d) => st.days.get(d) || 0, { size: 'sm', label: (d) => `${shortD(d)} · ${st.days.get(d) === 4 ? 'done' : 'not done'}` })}</div>
    ${weekCircles(st)}
    <div class="c-hstats">
      <div><span class="c-big">${st.current}</span><span class="tiny muted">Current streak</span></div>
      <div><span class="c-big">${pct(st.rate)}</span><span class="tiny muted">Success rate</span></div>
      <div><span class="c-big">${st.best}</span><span class="tiny muted">Best streak</span></div>
      <div><span class="c-big">${st.total}</span><span class="tiny muted">Total done</span></div>
    </div>
    ${goals.length ? html`<div class="c-hgoals"><span class="tiny muted">Supports</span>${goals.map((g) => html`<a class="tag c-hgoal" href="#/goals?year=${g.year}">${goalIcon(g, 11)} ${g.title}</a>`)}</div>` : ''}
    </section>`;
}
const archivedCard = (list) => card({
  title: 'Archived', meta: `${list.length}`, cls: 'mt-20',
  body: html`${list.map((h) => html`<div class="list-row"><span class="c-emoji">${habitIcon(h, 15)}</span><span class="grow">${h.name}</span>
    <button class="btn btn-sm" data-act="restore" data-id="${h.id}">Restore</button>${habitActions(h, false)}</div>`)}`,
});
