// Goals: yearly vision, goals by area with progress, quarterly milestones and linked habits. Past years are kept.
import { html, raw, render, on, pageHead, seg, progress, check, empty, modal, field, input, textarea, select, toast, icon, lucide, today, parseDate, daysBetween } from '../ui.js';
import { projectIcon, goalIcon, habitIcon, iconPicker, AREA_ICON, GOAL_ICONS } from './a-lib.js';

export const AREAS = [['career', 'Career'], ['health', 'Health'], ['money', 'Money'], ['growth', 'Growth'], ['relationships', 'Relationships'], ['projects', 'Projects']];
const QS = ['Q1', 'Q2', 'Q3', 'Q4'];

/** Habit success rate for a year: done days / days tracked (from first log or Jan 1, to today or Dec 31). */
function successRate(habit, logs, year) {
  const mine = logs.filter((l) => l.habit_id === habit.id && l.date?.startsWith(String(year)));
  if (!mine.length) return null;
  const t = today();
  const first = mine.reduce((m, l) => (l.date < m ? l.date : m), `${year}-12-31`);
  const last = String(year) === t.slice(0, 4) ? t : `${year}-12-31`;
  const span = Math.max(1, daysBetween(parseDate(first), parseDate(last)) + 1);
  const done = mine.filter((l) => l.done).length;
  return Math.min(100, Math.round((done / span) * 100));
}

/** Pace for this year's goals: progress vs. how much of the year has gone. */
function pace(g, year) {
  const p = g.progress || 0;
  if (p >= 100) return { cls: 'done', label: 'Done' };
  const now = new Date();
  if (year !== now.getFullYear()) return null;
  const start = new Date(year, 0, 1), end = new Date(year + 1, 0, 1);
  const expected = Math.round(((now - start) / (end - start)) * 100);
  if (p >= expected - 5) return { cls: 'ok', label: 'On track', expected };
  if (p >= expected - 20) return { cls: 'near', label: 'A bit behind', expected };
  return { cls: 'behind', label: 'Behind', expected };
}

function parseMilestones(text) {
  return String(text || '').split('\n').map((l) => l.trim()).filter(Boolean).map((l) => {
    const m = l.match(/^(q[1-4])\s*[:·\-–]?\s*(.*)$/i);
    return m ? { quarter: m[1].toUpperCase(), title: m[2] || l, done: false } : { quarter: 'Q' + (Math.floor(new Date().getMonth() / 3) + 1), title: l, done: false };
  });
}

export default {
  title: 'Goals',
  async render(el, ctx) {
    const { db, query, navigate } = ctx;
    const curYear = new Date().getFullYear();
    const year = Number(query.get('year')) || curYear;

    const [goalsAll, visions, habits, logs, projects] = await Promise.all([
      db.list('goals', { order: 'created_at' }), db.list('year_visions'), db.list('habits'), db.list('habit_logs'), db.list('projects'),
    ]);
    const goals = goalsAll.filter((g) => g.year === year);
    const vision = visions.find((v) => v.year === year);
    const years = [...new Set([curYear, year, ...goalsAll.map((g) => g.year), ...visions.map((v) => v.year)].filter(Boolean))].sort();
    const habitById = Object.fromEntries(habits.map((h) => [h.id, h]));

    // summary
    const avg = goals.length ? Math.round(goals.reduce((s, g) => s + (g.progress || 0), 0) / goals.length) : 0;
    const ms = goals.flatMap((g) => g.milestones || []);
    const msDone = ms.filter((m) => m.done).length;
    const doneGoals = goals.filter((g) => (g.progress || 0) >= 100).length;
    const linked = goals.flatMap((g) => (g.linked_habit_ids || []).map((id) => habitById[id]).filter(Boolean));
    const rates = linked.map((h) => successRate(h, logs, year)).filter((r) => r != null);
    const habitAvg = rates.length ? Math.round(rates.reduce((a, b) => a + b, 0) / rates.length) : null;
    const onTrack = year === curYear ? goals.filter((g) => pace(g, year)?.cls === 'ok').length : null;
    const curQ = year === curYear ? `Q${Math.floor(new Date().getMonth() / 3) + 1}` : null;

    const goalCard = (g) => {
      const mss = (g.milestones || []).map((m, i) => ({ ...m, i })).sort((a, b) => a.quarter.localeCompare(b.quarter));
      const hs = (g.linked_habit_ids || []).map((id) => habitById[id]).filter(Boolean);
      const projs = projects.filter((p) => p.goal_id === g.id);
      const p = Math.max(0, Math.min(100, g.progress || 0));
      const pc = pace(g, year);
      return html`<section class="card goal-card">
        <div class="spread" style="align-items:flex-start">
          <div class="row" style="align-items:flex-start;gap:12px;min-width:0">
            <span class="goal-emoji ${raw(['holo', 'holo-2', 'holo-3', 'holo-4'][g.title.length % 4])}">${goalIcon(g, 19)}</span>
            <div style="min-width:0"><h3 class="card-title">${g.title}</h3>
              ${g.target ? html`<p class="small muted">Target · ${g.target}</p>` : ''}
              ${pc ? html`<span class="goal-pace ${pc.cls}" title="${pc.expected != null ? `${pc.expected}% of the year has gone` : ''}">${pc.label}</span>` : ''}</div>
          </div>
          <button class="btn btn-ghost icon-btn" data-act="edit" data-id="${g.id}" aria-label="Edit goal">${icon.edit()}</button>
        </div>
        <div class="row goal-prog">
          <input type="range" min="0" max="100" step="5" value="${p}" class="goal-range" data-goal="${g.id}" style="--p:${p}%" aria-label="Progress">
          <b class="num goal-pct">${p}%</b>
        </div>
        <div class="goal-qs">${QS.map((q) => {
          const inQ = mss.filter((m) => m.quarter === q);
          const st = !inQ.length ? 'none' : inQ.every((m) => m.done) ? 'done' : inQ.some((m) => m.done) ? 'part' : 'todo';
          return html`<span class="goal-q ${st} ${q === curQ ? 'cur' : ''}">${q}</span>`;
        })}</div>
        <div class="stack" style="gap:0">
          ${mss.map((m) => html`<div class="list-row goal-ms ${m.done ? 'done' : ''}">
            ${check(m.done, 'ms', `${g.id}|${m.i}`)}
            <span class="tag">${m.quarter}</span><span class="grow">${m.title}</span>
            <button class="btn btn-ghost icon-btn goal-x" data-act="delms" data-id="${g.id}|${m.i}" aria-label="Remove milestone">${icon.x(13)}</button>
          </div>`)}
          <button class="btn btn-ghost btn-sm goal-add" data-act="addms" data-id="${g.id}">${icon.plus(13)} Milestone</button>
        </div>
        ${hs.length || projs.length ? html`<div class="row wrap" style="gap:6px">
          ${hs.map((h) => { const r = successRate(h, logs, year); return html`<a class="tag goal-habit" href="#/habits">${habitIcon(h, 11)} ${h.name}${r != null ? html` · <b>${r}%</b>` : ''}</a>`; })}
          ${projs.map((pj) => html`<a class="tag holo goal-proj" href="#/projects/${pj.id}">${projectIcon(pj, 11)} ${pj.name}</a>`)}
        </div>` : ''}
      </section>`;
    };

    render(el, html`<div class="pg-goals">
      ${pageHead('Goals', `${year}${year === curYear ? ' · this year' : year < curYear ? ' · looking back' : ' · planning ahead'}`, html`
        <div class="row" style="gap:4px">
          <button class="btn btn-ghost icon-btn" data-act="year" data-value="${year - 1}" aria-label="Previous year">${icon.back()}</button>
          ${seg(years.map((y) => [y, String(y)]), year, 'year')}
          <button class="btn btn-ghost icon-btn" data-act="year" data-value="${year + 1}" aria-label="Next year">${icon.chevron()}</button>
        </div>
        <button class="btn btn-primary" data-act="new">${icon.plus(16)} New goal</button>`)}

      <section class="card goal-vision-card">
        <span class="caps">${year} vision</span>
        <textarea class="goal-vision" rows="2" data-vision placeholder="One sentence for the year: who do you want to be by December?">${vision?.sentence || ''}</textarea>
      </section>

      <div class="grid cols-4 goal-summary">
        <div class="card stat"><span class="label">Overall progress</span><span class="value num">${avg}%</span>${progress(avg)}</div>
        <div class="card stat"><span class="label">Goals</span><span class="value num">${goals.length}</span><span class="small muted">${doneGoals} completed${onTrack != null ? ` · ${onTrack} on track` : ''}</span></div>
        <div class="card stat"><span class="label">Milestones done</span><span class="value num">${msDone}<span class="muted" style="font-size:16px"> / ${ms.length}</span></span>${progress(ms.length ? (msDone / ms.length) * 100 : 0)}</div>
        <div class="card stat"><span class="label">Linked habits</span><span class="value num">${habitAvg != null ? `${habitAvg}%` : '—'}</span><span class="small muted">${habitAvg != null ? 'avg success rate' : 'link habits to goals'}</span></div>
      </div>

      ${AREAS.map(([k, label]) => {
        const gs = goals.filter((g) => g.area === k);
        const ap = gs.length ? Math.round(gs.reduce((s, g) => s + (g.progress || 0), 0) / gs.length) : 0;
        return html`<section class="goal-area">
          <div class="spread goal-area-head">
            <h2 class="row"><span class="goal-area-ic">${lucide(AREA_ICON[k], 15)}</span>${label}${gs.length ? html`<span class="small muted" style="font-weight:400">· ${gs.length} goal${gs.length > 1 ? 's' : ''} · ${ap}%</span>` : ''}</h2>
            <button class="btn btn-ghost btn-sm" data-act="new" data-area="${k}">${icon.plus(13)} Add</button>
          </div>
          ${gs.length ? html`<div class="grid cols-2">${gs.map(goalCard)}</div>`
            : html`<button class="goal-emptyarea" data-act="new" data-area="${k}">No ${label.toLowerCase()} goal for ${year} yet · add one</button>`}
        </section>`;
      })}
    </div>`);

    /* ---------- modals ---------- */
    const goalModal = (g, area) => {
      const yearHabits = habits.filter((h) => !h.archived && (!h.year || h.year === (g?.year || year)));
      const sel = new Set(g?.linked_habit_ids || []);
      modal({
        title: g ? 'Edit goal' : `New goal · ${year}`,
        submitLabel: g ? 'Save' : 'Add goal',
        body: html`
          ${field('Goal', input('title', g?.title || '', 'text', 'required placeholder="Run a half marathon"'))}
          ${field('Icon', iconPicker('icon', g?.icon || AREA_ICON[area || g?.area] || 'target', GOAL_ICONS))}
          <div class="grid cols-2" style="gap:10px">
            ${field('Area', select('area', AREAS.map(([k, l]) => [k, l]), g?.area || area || 'growth'))}
            ${field('Progress %', input('progress', g?.progress ?? 0, 'number', 'min="0" max="100"'))}
          </div>
          ${field('Target', input('target', g?.target || '', 'text', 'placeholder="e.g. 21.1 km under 2:10"'))}
          ${!g ? field('Milestones (optional · one per line, start with Q1–Q4)', textarea('milestones', '', 'placeholder="Q1 Sign up for a 10K&#10;Q2 Run the 10K"')) : ''}
          <div class="field"><span>Linked habits</span>
            ${yearHabits.length ? html`<div class="goal-habitpick">${yearHabits.map((h) => html`<label class="chip ${sel.has(h.id) ? 'active' : ''}"><input type="checkbox" data-habit="${h.id}" ${sel.has(h.id) ? raw('checked') : ''}>${habitIcon(h, 12)} ${h.name}</label>`)}</div>`
              : html`<span class="small muted">No habits yet: create them in <a href="#/habits">Habits</a>.</span>`}
          </div>`,
        danger: g ? { label: 'Delete goal', onClick: async () => { await db.remove('goals', g.id); toast('Goal deleted'); } } : null,
        onSubmit: async (d, form) => {
          if (!d.title) return false;
          const linked_habit_ids = [...form.querySelectorAll('[data-habit]')].filter((c) => c.checked).map((c) => c.dataset.habit);
          const row = { title: d.title, icon: d.icon, area: d.area, target: d.target, progress: Math.max(0, Math.min(100, d.progress || 0)), linked_habit_ids };
          if (g) await db.update('goals', g.id, row);
          else await db.insert('goals', { ...row, year, milestones: parseMilestones(d.milestones) });
          toast(g ? 'Goal saved' : 'Goal added');
        },
      });
      // chip visual state for habit checkboxes
      document.querySelectorAll('.goal-habitpick input').forEach((c) => c.addEventListener('change', () => c.closest('.chip').classList.toggle('active', c.checked)));
    };

    const msModal = (g) => modal({
      title: 'Add milestone',
      body: html`<div class="grid" style="grid-template-columns:110px 1fr;gap:10px">
        ${field('Quarter', select('quarter', QS, curQ || 'Q1'))}
        ${field('Milestone', input('title', '', 'text', 'required placeholder="What will be true by then?"'))}</div>`,
      submitLabel: 'Add',
      onSubmit: async (d) => {
        if (!d.title) return false;
        await db.update('goals', g.id, { milestones: [...(g.milestones || []), { quarter: d.quarter, title: d.title, done: false }] });
      },
    });

    /* ---------- events ---------- */
    const offs = [];
    const goalOf = (id) => goals.find((g) => g.id === id);
    offs.push(on(el, 'click', '[data-act]', async (e, t) => {
      const { act } = t.dataset;
      if (act === 'year') navigate(`goals?year=${t.dataset.value}`);
      else if (act === 'new') goalModal(null, t.dataset.area);
      else if (act === 'edit') goalModal(goalOf(t.dataset.id));
      else if (act === 'addms') msModal(goalOf(t.dataset.id));
      else if (act === 'ms' || act === 'delms') {
        const [gid, i] = t.dataset.id.split('|');
        const g = goalOf(gid);
        if (!g) return;
        const list = [...(g.milestones || [])];
        if (act === 'ms') list[+i] = { ...list[+i], done: !list[+i].done };
        else list.splice(+i, 1);
        await db.update('goals', g.id, { milestones: list });
      }
    }));
    offs.push(on(el, 'input', '.goal-range', (e, r) => {
      r.style.setProperty('--p', `${r.value}%`);
      const lbl = r.parentElement.querySelector('.goal-pct');
      if (lbl) lbl.textContent = `${r.value}%`;
    }));
    offs.push(on(el, 'change', '.goal-range', async (e, r) => {
      await db.update('goals', r.dataset.goal, { progress: Number(r.value) });
      if (Number(r.value) >= 100) toast('Goal complete');
    }));
    const saveVision = async (ta) => {
      const sentence = ta.value.trim();
      if ((vision?.sentence || '') === sentence) return;
      await db.upsertBy('year_visions', ['year'], { year, sentence });
      toast('Vision saved');
    };
    offs.push(on(el, 'change', '[data-vision]', (e, ta) => saveVision(ta)));
    offs.push(on(el, 'keydown', '[data-vision]', (e, ta) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); ta.blur(); } }));
    return () => offs.forEach((f) => f());
  },
};
