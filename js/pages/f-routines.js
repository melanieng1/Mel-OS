// Workouts · Saved routines: favourite machine routines (Stairmaster, elliptical…) as intervals × repeat.
// A quick widget above the saved social-media workouts: see the plan at a glance, log it in one tap.
import { html, raw, lucide, modal, field, input, textarea, toast, on } from '../ui.js';
import { ACTIVITIES, ACTIVITY_ORDER, routineMinutes, fmtMin, kindOf } from './f-workout-lib.js';

const actOf = (r) => ACTIVITIES[r.activity] || { label: 'Workout', icon: 'activity', kind: 'gym' };

/** The plan as a strip of bars: width = minutes, height = level. One round, with "×4" beside it. */
export function routineStrip(r) {
  const iv = (r.intervals || []).filter((i) => Number(i.minutes) > 0);
  if (!iv.length) return html`<div class="f-rstrip empty-strip"><span class="tiny muted">No intervals yet</span></div>`;
  const lv = iv.map((i) => Number(i.level) || 0); const hi = Math.max(...lv, 1); const lo = Math.min(...lv);
  const k = kindOf(actOf(r).kind);
  return html`<div class="f-rstrip" style="--kc:${k.color};--ks:${k.soft}">${iv.map((i) => {
    const h = hi === lo ? 70 : 34 + ((Number(i.level) || 0) - lo) / (hi - lo) * 66;
    return html`<span class="f-rbar" style="flex:${Number(i.minutes)};--h:${h.toFixed(0)}%" title="${i.minutes} min${i.level ? ` · level ${i.level}` : ''}${i.note ? ` · ${i.note}` : ''}"><i></i><b>${i.level ? `L${i.level}` : ''}</b></span>`;
  })}</div>`;
}

/** "2 min L5 → 2 min L7 → 1 min L9" */
export const routineSteps = (r) => (r.intervals || []).filter((i) => Number(i.minutes) > 0)
  .map((i) => `${i.minutes} min${i.level ? ` L${i.level}` : ''}`).join(' → ');

export function routinesCard(routines, used) {
  const list = routines.slice().sort((a, b) => (b.favourite ? 1 : 0) - (a.favourite ? 1 : 0) || (a.sort || 0) - (b.sort || 0));
  return html`<section class="card f-routines">
    <div class="card-head"><h3 class="card-title">Saved routines</h3><button class="btn btn-sm" data-act="routine-new">${lucide('plus', 13)} New routine</button></div>
    ${list.length ? html`<div class="f-rgrid">${list.map((r) => {
      const a = actOf(r); const k = kindOf(a.kind); const u = used.get(r.id);
      return html`<article class="f-routine">
        <div class="f-r-top">
          <span class="f-kind" style="--kc:${k.color};--ks:${k.soft};width:34px;height:34px">${lucide(a.icon, 17)}</span>
          <button type="button" class="f-r-name" data-act="routine" data-id="${r.id}"><span class="f-r-t">${r.title}</span>
            <span class="tiny muted">${fmtMin(routineMinutes(r))} · ${a.label}${(r.repeat || 1) > 1 ? ` · repeat ${r.repeat}×` : ''}</span></button>
          <button type="button" class="btn btn-sm btn-primary f-r-log" data-act="routine-log" data-id="${r.id}" aria-label="Log ${r.title}">${lucide('plus', 12)} Log</button>
        </div>
        <div class="f-r-plan">${routineStrip(r)}${(r.repeat || 1) > 1 ? html`<span class="f-r-x">×${r.repeat}</span>` : ''}</div>
        <div class="tiny ink2 f-r-steps">${routineSteps(r)}</div>
        ${r.notes ? html`<div class="tiny muted f-r-note">${lucide('info', 11)} ${r.notes}</div>` : ''}
        <div class="tiny muted f-r-used">${u ? `Done ${u.n}× · last ${u.last}` : 'Not logged yet'}</div>
      </article>`;
    })}</div>` : html`<div class="empty">Save the machine routines you follow at the gym: intervals, levels and repeats.<br>
      <button class="btn btn-primary mt-12" data-act="routine-new">Add a routine</button></div>`}
  </section>`;
}

/** Edit / add a routine: title, machine, intervals (minutes · level · note), repeat count, notes. */
export function routineModal(db, r, count = 0) {
  const isNew = !r?.id;
  r = { activity: 'stairmaster', repeat: 1, intervals: [{ minutes: 2, level: 5, note: '' }], ...(r || {}) };
  let rows = (r.intervals || []).map((i) => ({ ...i }));
  const rowHtml = (i, n) => html`<div class="f-iv" data-i="${n}">
    <span class="f-iv-n tiny muted">${n + 1}</span>
    <label class="f-iv-f"><span class="tiny muted">Min</span><input class="input" type="number" min="0.5" max="120" step="0.5" data-k="minutes" value="${i.minutes ?? ''}"></label>
    <label class="f-iv-f"><span class="tiny muted">Level</span><input class="input" type="number" min="0" max="40" step="1" data-k="level" value="${i.level ?? ''}"></label>
    <label class="f-iv-f grow"><span class="tiny muted">Note</span><input class="input" data-k="note" value="${i.note || ''}" placeholder="optional, e.g. arms"></label>
    <button type="button" class="btn btn-ghost icon-btn" data-act="iv-rm" data-i="${n}" aria-label="Remove interval">${lucide('x', 13)}</button></div>`;
  const body = html`
    ${field('Name', input('title', r.title || '', 'text', 'required placeholder="e.g. Stairmaster A"'))}
    <div class="field"><span class="tiny muted">Machine</span><div class="f-actpick" role="radiogroup" aria-label="Machine">${ACTIVITY_ORDER.map((k) => html`<label class="f-actopt" title="${ACTIVITIES[k].label}">
      <input type="radio" name="activity" value="${k}" ${r.activity === k ? raw('checked') : ''}><span>${lucide(ACTIVITIES[k].icon, 16)}<em>${ACTIVITIES[k].label}</em></span></label>`)}</div></div>
    <div class="field"><span class="tiny muted">Intervals (one round)</span><div class="f-ivs" data-ivs>${rows.map(rowHtml)}</div>
      <button type="button" class="btn btn-sm f-iv-add" data-act="iv-add">${lucide('plus', 12)} Add interval</button></div>
    <div class="f-form2">${field('Repeat (rounds)', input('repeat', r.repeat || 1, 'number', 'min="1" max="50" step="1"'))}
      <div class="field"><span class="tiny muted">Total</span><div class="f-iv-total" data-total></div></div></div>
    <div data-preview></div>
    ${field('Notes', textarea('notes', r.notes || '', 'rows="2" placeholder="e.g. each 2-minute block: 1 min with arms, 1 min without"'))}`;
  const read = (form) => [...form.querySelectorAll('.f-iv')].map((d) => ({
    minutes: Number(d.querySelector('[data-k=minutes]').value) || 0, level: d.querySelector('[data-k=level]').value === '' ? null : Number(d.querySelector('[data-k=level]').value),
    note: d.querySelector('[data-k=note]').value.trim() || null })).filter((i) => i.minutes > 0);
  const m = modal({
    title: isNew ? 'New routine' : 'Edit routine', body, wide: true, submitLabel: isNew ? 'Save routine' : 'Save',
    onSubmit: async (f, form) => {
      const intervals = read(form);
      if (!f.title || !intervals.length) { toast('Add a name and at least one interval'); return false; }
      const row = { title: f.title, activity: f.activity || null, intervals, repeat: Math.max(1, Math.min(50, Number(f.repeat) || 1)), notes: f.notes };
      if (isNew) { const added = await db.insert('routines', { ...row, favourite: false, sort: count }); toast('Routine saved', 6000, { label: 'Undo', onClick: () => db.remove('routines', added.id) }); }
      else { await db.update('routines', r.id, row); toast('Routine saved'); }
    },
    danger: isNew ? null : { label: 'Delete', onClick: async () => {
      const gone = { ...r }; await db.remove('routines', r.id);
      toast('Routine deleted', 6000, { label: 'Undo', onClick: async () => { await db.insert('routines', gone); toast('Routine restored'); } });
    } },
  });
  const form = m.el.querySelector('form');
  const paint = () => {
    const iv = read(form); const rep = Math.max(1, Number(form.repeat.value) || 1);
    const one = iv.reduce((a, i) => a + i.minutes, 0);
    m.el.querySelector('[data-total]').textContent = one ? `${fmtMin(one * rep)}${rep > 1 ? ` (${fmtMin(one)} × ${rep})` : ''}` : '—';
    m.el.querySelector('[data-preview]').innerHTML = String(html`<div class="f-r-plan">${routineStrip({ intervals: iv, activity: form.querySelector('[name=activity]:checked')?.value })}${rep > 1 ? html`<span class="f-r-x">×${rep}</span>` : ''}</div>`);
  };
  const redraw = () => { m.el.querySelector('[data-ivs]').innerHTML = String(html`${rows.map(rowHtml)}`); paint(); };
  on(m.el, 'click', '[data-act="iv-add"]', () => {
    rows = read(form).map((i) => ({ ...i })); const last = rows[rows.length - 1];
    rows.push({ minutes: last?.minutes || 2, level: last?.level != null ? last.level + 2 : 5, note: '' }); redraw();
    m.el.querySelector('.f-iv:last-child [data-k=minutes]')?.focus();
  });
  on(m.el, 'click', '[data-act="iv-rm"]', (e, b) => { const all = [...form.querySelectorAll('.f-iv')]; rows = read(form); const i = all.findIndex((d) => d.dataset.i === b.dataset.i); if (i >= 0) { all[i].remove(); rows = read(form); } redraw(); });
  form.addEventListener('input', paint);
  form.addEventListener('change', paint);
  paint();
}
