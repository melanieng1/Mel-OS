// Workouts: log gym / home / run / class sessions (Apple Watch ones arrive through the Health shortcut),
// this week at a glance, a year heatmap like Habits, and a library of workouts saved from Instagram, TikTok
// and YouTube with favourites and notes. Logging a workout checks off the "Workout" habit for that day.
// The cycle-based intensity suggestion shows when the owner leaves it on (Cycle › Privacy & settings).
import { html, render, on, raw, pageHead, card, modal, toast, field, input, textarea, select, lucide, chips,
  today, fmtDate, holoClass } from '../ui.js';
import { yearHeat, heatLegend, yearSwitch } from './c-util.js';
import { loadCycle, now as cycleNow, PHASES, INTENSITY, TIPS, DISCLAIMER } from './e-cycle-lib.js';
import { KINDS, KIND_ORDER, kindOf, TITLE_HINT, FOCUS, SOURCES, sourceFromUrl, EFFORT, fmtMin, fmtKm, level, kindBadge,
  byDate, summary, checkHabit, pace, runStats, ACTIVITIES, ACTIVITY_ORDER, guessActivity, workoutBadge, activityIcon, routineMinutes } from './f-workout-lib.js';
import { routinesCard, routineModal } from './f-routines.js';
import { linkField, wireLinkImport, listOf } from '../link-import.js';
import { filePhoto } from './d-img.js';

const S = { filter: 'all', kind: 'all', n: 8 }; // library filter + Recent filter, kept while you move around the app
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const shortD = (d) => `${MON[+d.slice(5, 7) - 1]} ${+d.slice(8, 10)}`; // fast (thousands of heatmap cells)
const effortLabel = (n) => (EFFORT.find(([v]) => v === Number(n)) || [])[1];
const dayLabel = (d, T) => (d === T ? 'Today' : shortD(d));
const sortRows = (a, b) => b.date.localeCompare(a.date) || (b.start_time || '').localeCompare(a.start_time || '');

/* ---------- modals ---------- */

function logModal(db, w, saved, lastActivity = null) {
  const isNew = !w?.id;
  w = { date: today(), kind: 'gym', minutes: 45, effort: 3, ...(isNew && !w?.activity && lastActivity ? { activity: lastActivity, kind: ACTIVITIES[lastActivity]?.kind || 'gym' } : {}), ...(w || {}) };
  if (!isNew && !w.activity) w.activity = guessActivity(w.title) || null;
  const body = html`
    <div class="field"><span class="tiny muted">What did you do? <span class="f-act-hint">One tap · shows in your history</span></span>
      <div class="f-actpick" role="radiogroup" aria-label="Activity">${ACTIVITY_ORDER.map((k) => html`<label class="f-actopt" title="${ACTIVITIES[k].label}">
      <input type="radio" name="activity" value="${k}" ${w.activity === k ? raw('checked') : ''}><span>${lucide(ACTIVITIES[k].icon, 16)}<em>${ACTIVITIES[k].label}</em></span></label>`)}</div></div>
    <div class="f-kindpick" role="radiogroup" aria-label="Kind">${KIND_ORDER.map((k) => html`<label class="f-kindopt">
      <input type="radio" name="kind" value="${k}" ${w.kind === k ? raw('checked') : ''}><span>${kindBadge(k, 30)}${KINDS[k].label}</span></label>`)}</div>
    ${field('Title', input('title', w.title, 'text', `placeholder="${TITLE_HINT[w.kind] || ''}"`))}
    <div class="f-form3">${field('Date', input('date', w.date, 'date', `max="${today()}" required`))}
      ${field('Start', input('start_time', w.start_time, 'time'))}
      ${field('Minutes', input('minutes', w.minutes, 'number', 'min="1" max="600" step="1" required'))}</div>
    <div class="f-form2">${field('Effort', select('effort', EFFORT.map(([v, l]) => [v, `${v} · ${l}`]), w.effort || 3))}
      <div data-run>${field('Distance (km)', input('distance_km', w.distance_km ?? '', 'number', 'min="0" step="0.01"'))}</div></div>
    ${saved.length ? field('From your library', select('saved_id', [['', 'None'], ...saved.map((s) => [s.id, s.title])], w.saved_id || '')) : ''}
    ${field('Notes', textarea('notes', w.notes, 'rows="2" placeholder="How did it feel?"'))}
    ${w.source === 'apple_watch' ? html`<p class="tiny muted f-watchnote">${lucide('watch', 12)} From Apple Watch${w.calories ? ` · ${w.calories} kcal` : ''}${w.avg_hr ? ` · avg ${w.avg_hr} bpm` : ''}</p>` : ''}`;
  const m = modal({
    title: isNew ? 'Log workout' : 'Edit workout', body, submitLabel: isNew ? 'Log it' : 'Save',
    onSubmit: async (f) => {
      if (!f.date || f.date > today()) { toast('Pick a date up to today'); return false; }
      const row = { date: f.date, start_time: f.start_time, kind: f.kind || 'other', title: f.title || KINDS[f.kind || 'other'].label,
        minutes: f.minutes, effort: f.effort ? Number(f.effort) : null, distance_km: f.kind === 'run' ? f.distance_km : null,
        saved_id: f.saved_id || null, notes: f.notes, activity: f.activity || null, routine_id: w.routine_id || null };
      if (isNew) {
        const added = await db.insert('workouts', { ...row, source: 'manual' });
        const habit = await checkHabit(db, row.date);
        toast(habit ? `Logged · “${habit.name}” checked off` : 'Workout logged', 6000, { label: 'Undo', onClick: async () => {
          await db.remove('workouts', added.id); if (habit) await habit.undo(); toast('Undone');
        } });
      } else { await db.update('workouts', w.id, row); toast('Workout saved'); }
    },
    danger: isNew ? null : { label: 'Delete', onClick: async () => {
      const gone = { ...w };
      await db.remove('workouts', w.id);
      toast('Workout deleted. Your habit for that day stays.', 6000, { label: 'Undo', onClick: async () => { await db.insert('workouts', gone); toast('Workout restored'); } });
    } },
  });
  const form = m.el.querySelector('form');
  const sync = () => {
    const k = form.querySelector('[name=kind]:checked')?.value || 'other';
    form.title.placeholder = TITLE_HINT[k] || '';
    m.el.querySelector('[data-run]').classList.toggle('hidden', k !== 'run');
  };
  form.addEventListener('change', (e) => {
    if (e.target.name === 'activity') { // picking a machine sets the kind too (Stairmaster → Gym, Walk → Other…)
      const k = ACTIVITIES[e.target.value]?.kind; const r = k && form.querySelector(`[name=kind][value="${k}"]`); if (r) r.checked = true;
      if (!form.title.value || Object.values(ACTIVITIES).some((a) => a.label === form.title.value)) form.title.value = ACTIVITIES[e.target.value].label;
    }
    if (e.target.name === 'kind' || e.target.name === 'activity') sync();
  });
  sync();
}

function savedModal(db, s) {
  const isNew = !s?.id;
  s = { source: 'manual', kind: 'home', focus: [], favourite: false, ...(s || {}) };
  let img = s.image_url || '';
  const body = html`
    ${linkField({ value: s.url, label: 'Link (Instagram, TikTok, YouTube…)', hint: 'Paste a link to fill in the name, photo and length.' })}
    ${field('Name', input('title', s.title, 'text', 'required placeholder="e.g. 20-min mat pilates"'))}
    <div class="f-form3">${field('From', select('source', Object.entries(SOURCES), s.source))}
      ${field('Kind', select('kind', KIND_ORDER.map((k) => [k, KINDS[k].label]), s.kind || 'home'))}
      ${field('Minutes', input('minutes', s.minutes, 'number', 'min="1" max="300"'))}</div>
    <div class="field">Focus<div class="chips f-focus">${FOCUS.map((x) => html`<label class="chip f-fchip"><input type="checkbox" data-focus value="${x}" ${(s.focus || []).includes(x) ? raw('checked') : ''}>${x}</label>`)}</div></div>
    <div class="field">Image<div class="f-imgrow"><div class="f-imgprev ${img ? '' : holoClass(s.title || 'x')}" data-prev style="${img ? `background-image:url('${img}')` : ''}"></div>
      <div class="stack" style="gap:6px;flex:1">${input('image_url', img.startsWith('data:') ? '' : img, 'url', 'placeholder="Paste an image URL" data-imgurl')}
      <div class="row"><label class="btn btn-sm">${lucide('upload', 13)} Upload<input type="file" accept="image/*" data-file hidden></label>
      <button type="button" class="btn btn-sm btn-ghost" data-clear>Remove</button></div></div></div></div>
    ${field('Your notes', textarea('notes', s.notes, 'rows="2" placeholder="Weights, swaps, what to remember"'))}
    <label class="e-toggle"><input type="checkbox" name="favourite" ${s.favourite ? raw('checked') : ''}><span><b>Favourite</b></span></label>`;
  const m = modal({
    title: isNew ? 'Save a workout' : 'Edit saved workout', body, submitLabel: isNew ? 'Save' : 'Save changes',
    onSubmit: async (f, form) => {
      const focus = [...form.querySelectorAll('[data-focus]:checked')].map((x) => x.value);
      const row = { title: f.title, url: f.url, source: f.source || sourceFromUrl(f.url || ''), kind: f.kind, minutes: f.minutes,
        focus, notes: f.notes, favourite: !!f.favourite, image_url: img || null };
      if (isNew) { await db.insert('saved_workouts', row); toast('Saved to your library'); }
      else { await db.update('saved_workouts', s.id, row); toast('Saved'); }
    },
    danger: isNew ? null : { label: 'Delete', onClick: async () => {
      const gone = { ...s };
      await db.remove('saved_workouts', s.id);
      toast(`Deleted “${s.title}”. Logged workouts stay.`, 6000, { label: 'Undo', onClick: async () => { await db.insert('saved_workouts', gone); toast('Restored'); } });
    } },
  });
  const el = m.el; const form = el.querySelector('form');
  const setImg = (v) => {
    img = v || ''; const p = el.querySelector('[data-prev]');
    p.style.backgroundImage = img ? `url("${img.replace(/"/g, '%22')}")` : '';
    p.classList.toggle(holoClass(form.title.value || 'x'), !img);
  };
  form.url.addEventListener('change', () => { const src = sourceFromUrl(form.url.value); if (src !== 'manual') form.source.value = src; });
  el.querySelector('[data-file]').addEventListener('change', async (e) => {
    try { setImg(await filePhoto(e.target.files[0], 'workouts', 800)); } catch { toast('Couldn’t add that photo'); }
  });
  el.querySelector('[data-imgurl]').addEventListener('change', (e) => setImg(/^https?:\/\//i.test(e.target.value.trim()) ? e.target.value.trim() : ''));
  el.querySelector('[data-clear]').addEventListener('click', () => { setImg(''); el.querySelector('[data-imgurl]').value = ''; });
  wireLinkImport(el, db, (r) => {
    const got = [];
    const src = sourceFromUrl(r.url); if (src !== 'manual') form.source.value = src;
    if (r.title && !form.title.value) { form.title.value = r.title.slice(0, 120); got.push('the name'); }
    if (r.image) { setImg(r.image); el.querySelector('[data-imgurl]').value = r.image; got.push('a photo'); }
    const mins = (r.description || r.title || '').match(/(\d{1,3})\s*(?:-|\s)?(?:min|mins|minute)/i);
    if (mins && !form.minutes.value) { form.minutes.value = mins[1]; got.push('the length'); }
    return listOf(got);
  });
}

function dayModal(db, date, rows, saved) {
  const items = rows.filter((w) => w.date === date).sort(sortRows);
  const m = modal({ title: fmtDate(date, { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' }), body: html`
    ${items.length ? html`<div class="f-list">${items.map((w) => rowHtml(w, today(), false))}</div>` : html`<p class="small muted">Rest day. Nothing logged.</p>`}
    <button type="button" class="btn btn-sm" data-act="log-day">${lucide('plus', 13)} Log a workout on this day</button>` });
  on(m.el, 'click', '[data-act]', (e, b) => {
    if (b.dataset.act === 'edit') { m.close(); logModal(db, rows.find((x) => x.id === b.dataset.id), saved); }
    if (b.dataset.act === 'log-day') { m.close(); logModal(db, { date }, saved); }
  });
}

/* ---------- pieces ---------- */

function rowHtml(w, T, showDate = true) {
  const act = ACTIVITIES[w.activity]?.label;
  const bits = [showDate ? dayLabel(w.date, T) : w.start_time ? w.start_time : null, act && act !== w.title ? act : null, fmtMin(w.minutes), w.distance_km ? fmtKm(w.distance_km) : null,
    w.kind === 'run' ? pace(w) : null, effortLabel(w.effort)].filter(Boolean);
  return html`<button type="button" class="f-row" data-act="edit" data-id="${w.id}">${workoutBadge(w)}
    <span class="f-row-txt"><span class="f-row-t">${w.title || kindOf(w.kind).label}</span><span class="tiny muted">${bits.join(' · ')}</span>
    ${w.notes ? html`<span class="tiny ink2 f-row-n">${w.notes}</span>` : ''}</span>
    ${w.source === 'apple_watch' ? html`<span class="f-watch" title="From Apple Watch">${lucide('watch', 13)}</span>` : ''}</button>`;
}

function tile(s, stats) {
  const st = stats.get(s.id);
  return html`<article class="f-tile">
    <button type="button" class="f-thumb ${s.image_url ? '' : holoClass(s.id)}" data-act="saved" data-id="${s.id}" style="${s.image_url ? `background-image:url('${s.image_url}')` : ''}" aria-label="Edit ${s.title}">
      <span class="f-src">${SOURCES[s.source] || 'Saved'}</span>
      ${s.image_url ? '' : html`<span class="f-thumb-ic">${lucide(kindOf(s.kind).icon, 26, 1.6)}</span>`}
      ${s.minutes ? html`<span class="f-dur">${lucide('clock', 11)} ${s.minutes} min</span>` : ''}
    </button>
    <button type="button" class="f-fav ${s.favourite ? 'on' : ''}" data-act="fav" data-id="${s.id}" aria-label="${s.favourite ? 'Remove from favourites' : 'Add to favourites'}" aria-pressed="${s.favourite ? 'true' : 'false'}">${lucide('heart', 15)}</button>
    <div class="f-tile-b">
      <div class="f-tile-t">${s.title}</div>
      ${(s.focus || []).length ? html`<div class="tiny muted">${s.focus.join(' · ')}</div>` : ''}
      ${s.notes ? html`<p class="f-note">${s.notes}</p>` : ''}
      <div class="f-tile-f"><span class="tiny muted">${st ? `Done ${st.n}× · last on ${shortD(st.last)}` : 'Not tried yet'}</span>
        <span class="row" style="gap:4px">${s.url ? html`<a class="btn btn-ghost icon-btn btn-sm" href="${s.url}" target="_blank" rel="noopener noreferrer" aria-label="Open link">${lucide('external-link', 14)}</a>` : ''}
        <button type="button" class="btn btn-sm" data-act="log-saved" data-id="${s.id}">${lucide('plus', 12)} Log it</button></span></div>
    </div></article>`;
}

/* ---------- page ---------- */

export default {
  title: 'Workouts',
  async render(el, ctx) {
    const { db, navigate } = ctx;
    const T = today(); const cy = +T.slice(0, 4);
    const year = Number(ctx.query.get('year')) || cy;
    const [rowsRaw, saved, cyc, routines] = await Promise.all([
      db.list('workouts'), db.list('saved_workouts', { order: '-created_at' }), loadCycle(db).catch(() => null), db.list('routines').catch(() => []),
    ]);
    const rows = rowsRaw.slice().sort(sortRows);
    const sm = summary(rows, T);
    const days = byDate(rows);
    const mins = new Map([...days].map(([d, xs]) => [d, xs.reduce((a, w) => a + (w.minutes || 0), 0)]));
    const yearRows = rows.filter((w) => w.date.slice(0, 4) === String(year));
    const yearMins = yearRows.reduce((a, w) => a + (w.minutes || 0), 0);
    const watchN = yearRows.filter((w) => w.source === 'apple_watch').length;
    const rs = runStats(yearRows);
    const kindN = Object.fromEntries(KIND_ORDER.map((k) => [k, yearRows.filter((w) => (w.kind || 'other') === k).length]));
    const used = new Map();
    for (const w of rows) for (const key of [w.saved_id, w.routine_id]) if (key) { const u = used.get(key) || { n: 0, last: w.date }; u.n++; if (w.date > u.last) u.last = w.date; used.set(key, u); }
    const lastActivity = rows.find((w) => w.activity && w.source !== 'apple_watch')?.activity || null;
    const usedLabel = new Map([...used].map(([k, u]) => [k, { n: u.n, last: dayLabel(u.last, T) }]));

    // Cycle suggestion (owner can switch it off on the Cycle page).
    const c = cyc && cyc.prefs.show_in_workouts ? cycleNow(cyc.S, T) : null;
    const it = c && INTENSITY[c.phase]; const ph = c && PHASES[c.phase];

    const weekCard = card({ cls: 'f-weekcard', title: 'Last 7 days', meta: html`<span class="tiny muted">${sm.weekCount ? `${sm.weekCount} workout${sm.weekCount === 1 ? '' : 's'} · ${fmtMin(sm.weekMin)}` : 'Nothing in the last 7 days'}</span>`, body: html`
      <div class="f-week">${sm.week.map((d) => {
        const k = d.items[0] && kindOf(d.items[0].kind); const tot = d.items.reduce((a, w) => a + (w.minutes || 0), 0);
        return html`<button type="button" class="f-wd ${d.date === T ? 'today' : ''}" data-act="day" data-date="${d.date}" aria-label="${shortD(d.date)}">
          <span class="f-wd-c ${k ? 'on' : ''}" style="${k ? `--kc:${k.color};--ks:${k.soft}` : ''}">${k ? lucide(activityIcon(d.items[0]), 18) : ''}${d.items.length > 1 ? html`<i>${d.items.length}</i>` : ''}</span>
          <span class="tiny ${d.date === T ? '' : 'muted'}">${d.letter}</span><span class="f-wd-m">${tot ? fmtMin(tot) : ''}</span></button>`;
      })}</div>
      <div class="f-stats">
        <div class="tile stat"><span class="label">Week streak</span><span class="value">${sm.streak}<small> wk</small></span></div>
        <div class="tile stat"><span class="label">This month</span><span class="value">${sm.monthCount}</span></div>
        <div class="tile stat"><span class="label">This year</span><span class="value">${sm.yearCount}</span></div>
        <div class="tile stat"><span class="label">Avg a week</span><span class="value">${sm.perWeek.toFixed(1)}</span></div>
      </div>` });

    const todayCard = card({ cls: 'f-todaycard', title: 'Today', meta: html`<span class="tiny muted">${fmtDate(T, { weekday: 'short', month: 'short', day: 'numeric' })}</span>`, body: html`
      ${sm.todays.length ? html`<div class="f-list">${sm.todays.map((w) => rowHtml(w, T, false))}</div>`
        : html`<div class="f-none">${kindBadge('other', 38)}<div><div class="small">Nothing logged yet today.</div><div class="tiny muted">Apple Watch workouts arrive with the Health shortcut.</div></div></div>`}
      ${c ? html`<a class="f-suggest" href="#/cycle" style="--pi:${ph.ink}">
        <div class="e-bars" aria-hidden="true">${[1, 2, 3, 4].map((n) => html`<i class="${n <= it.bars ? 'on' : ''}" style="height:${7 * n}px"></i>`)}</div>
        <div class="grow"><div class="tiny muted">Suggested today · ${ph.label} day ${c.day}</div><div class="f-suggest-l">${it.level}</div><div class="tiny ink2">${TIPS[c.phase].move}</div></div>
        ${lucide('chevron-right', 14)}</a>
        <p class="tiny muted">${DISCLAIMER} Always go by how you feel.</p>` : ''}` });

    const heatCard = card({ cls: 'f-heatcard', title: `${year} workouts`, meta: yearSwitch(year), body: html`
      <div class="c-scroll">${yearHeat(year, (d) => level(mins.get(d)), { label: (d) => `${shortD(d)} · ${mins.get(d) ? fmtMin(mins.get(d)) : 'rest day'}` })}</div>
      <div class="spread wrap">${heatLegend()}<span class="tiny muted">Darker = longer. Tap a day to see or edit it</span></div>
      <div class="f-kinds">${KIND_ORDER.map((k) => html`<span class="f-kchip">${kindBadge(k, 24)}${KINDS[k].label}<b>${kindN[k]}</b></span>`)}
        <span class="f-kchip f-ktot">${lucide('clock', 14)} ${fmtMin(yearMins)} total</span>
        <span class="f-kchip f-ktot">${lucide('watch', 14)} ${watchN} from Watch</span></div>
      ${rs ? html`<div class="f-runs"><span class="f-runs-sum">${kindBadge('run', 28)}<span class="small"><b>${Math.round(rs.km)} km</b> run in ${year}</span></span>
        <button type="button" class="f-pb" data-act="edit" data-id="${rs.longest.id}"><span class="tiny muted">Longest</span><b>${fmtKm(rs.longest.distance_km)}</b><span class="tiny muted">${shortD(rs.longest.date)}</span></button>
        ${rs.best ? html`<button type="button" class="f-pb" data-act="edit" data-id="${rs.best.id}"><span class="tiny muted">Best pace (3 km+)</span><b>${pace(rs.best)}</b><span class="tiny muted">${fmtKm(rs.best.distance_km)} · ${shortD(rs.best.date)}</span></button>` : ''}
      </div>` : ''}` });

    const allN = Object.fromEntries(KIND_ORDER.map((k) => [k, rows.filter((w) => (w.kind || 'other') === k).length]));
    if (S.kind !== 'all' && !allN[S.kind]) S.kind = 'all';
    const recentRows = S.kind === 'all' ? rows : rows.filter((w) => (w.kind || 'other') === S.kind);
    const kindChips = [['all', 'All'], ...KIND_ORDER.filter((k) => allN[k]).map((k) => [k, html`${lucide(KINDS[k].icon, 12)} ${KINDS[k].label}`])];
    const recentCard = card({ cls: 'f-recent', title: 'Recent', meta: html`<span class="tiny muted">${recentRows.length} logged</span>`, body: rows.length
      ? html`<div class="f-recent-f">${chips(kindChips, S.kind, 'kind')}</div>
        <div class="f-list">${recentRows.slice(0, S.n).map((w) => rowHtml(w, T))}</div>
        ${recentRows.length > S.n ? html`<button type="button" class="btn btn-ghost btn-sm f-more" data-act="more">Show more (${recentRows.length - S.n} older)</button>` : ''}`
      : html`<div class="empty">No workouts yet.<br><button class="btn btn-primary mt-12" data-act="log">Log your first workout</button></div>` });

    const counts = { all: saved.length, fav: saved.filter((s) => s.favourite).length };
    for (const k of ['instagram', 'tiktok', 'youtube']) counts[k] = saved.filter((s) => s.source === k).length;
    const filters = [['all', `All ${counts.all}`], ['fav', html`${lucide('heart', 12)} Favourites ${counts.fav}`],
      ...['instagram', 'tiktok', 'youtube'].filter((k) => counts[k]).map((k) => [k, `${SOURCES[k]} ${counts[k]}`])];
    if (!filters.some(([k]) => k === S.filter)) S.filter = 'all';
    const shown = saved.filter((s) => S.filter === 'all' || (S.filter === 'fav' ? s.favourite : s.source === S.filter))
      .sort((a, b) => (b.favourite ? 1 : 0) - (a.favourite ? 1 : 0));
    const libCard = card({ cls: 'f-lib', title: 'Saved workouts', meta: html`<button class="btn btn-sm" data-act="save-new">${lucide('plus', 13)} Save workout</button>`, body: html`
      ${saved.length ? chips(filters, S.filter, 'filter') : ''}
      ${shown.length ? html`<div class="f-libgrid">${shown.map((s) => tile(s, used))}</div>`
        : html`<div class="empty">${saved.length ? 'Nothing here yet.' : html`Workouts you save from Instagram, TikTok and YouTube land here.<br>
          <button class="btn btn-primary mt-12" data-act="save-new">Save your first workout</button>`}</div>`}
      <p class="tiny muted f-libnote">Share a reel or video to Mel OS from your phone and it lands here. Follow-along mode comes later.</p>` });

    const sub = rows.length ? `${sm.yearCount} workouts in ${cy} · ${sm.weekCount} in the last 7 days` : 'Gym, home, runs and classes';
    render(el, html`<div class="pg-workouts">
      ${pageHead('Workouts', sub, html`<button class="btn btn-primary" data-act="log">${lucide('plus', 15)} Log workout</button>`)}
      <div class="f-top">${weekCard}${todayCard}</div>
      ${heatCard}
      <div class="f-bot">${recentCard}<div class="f-botside">${routinesCard(routines, usedLabel)}${libCard}</div></div>
    </div>`);
    const sc = el.querySelector('.c-scroll'); if (sc && year === cy) sc.scrollLeft = sc.scrollWidth;

    return on(el, 'click', '[data-act]', async (e, b) => {
      const a = b.dataset.act; const id = b.dataset.id;
      if (a === 'log') return logModal(db, null, saved, lastActivity);
      if (a === 'edit') return logModal(db, rows.find((w) => w.id === id), saved);
      if (a === 'routine-new') return routineModal(db, null, routines.length);
      if (a === 'routine') return routineModal(db, routines.find((r) => r.id === id));
      if (a === 'routine-log') {
        const r = routines.find((x) => x.id === id); const act = ACTIVITIES[r.activity];
        return logModal(db, { kind: act?.kind || 'gym', activity: r.activity, title: r.title, minutes: routineMinutes(r) || 20, routine_id: r.id, effort: 3 }, saved);
      }
      if (a === 'day') return dayModal(db, b.dataset.date, rows, saved);
      if (a === 'year') return navigate(`workouts?year=${b.dataset.value}`);
      if (a === 'filter') { S.filter = b.dataset.value; return ctx.refresh(); }
      if (a === 'kind') { S.kind = b.dataset.value; S.n = 8; return ctx.refresh(); }
      if (a === 'more') { S.n += 12; return ctx.refresh(); }
      if (a === 'save-new') return savedModal(db, null);
      if (a === 'saved') return savedModal(db, saved.find((s) => s.id === id));
      if (a === 'fav') { const s = saved.find((x) => x.id === id); await db.update('saved_workouts', id, { favourite: !s.favourite }); return; }
      if (a === 'log-saved') {
        const s = saved.find((x) => x.id === id);
        return logModal(db, { kind: s.kind || 'home', title: s.title, minutes: s.minutes || 30, saved_id: s.id, activity: guessActivity(s.title) }, saved);
      }
    });
  },
};
