// Workouts: shared helpers for the Workouts page, the Home widget and the seed.
import { html, lucide, today, iso, addDays, parseDate, startOfWeek } from '../ui.js';

/** Kinds of workout (the spec: gym, home, run, class; plus "other" for walks, swims, anything else). */
export const KINDS = {
  gym: { label: 'Gym', icon: 'dumbbell', color: '#8E9BDB', soft: '#E4E7F7' },
  home: { label: 'Home', icon: 'house', color: '#E7B98C', soft: '#FBEEDF' },
  run: { label: 'Run', icon: 'footprints', color: '#7FB2E5', soft: '#E1EDF9' },
  class: { label: 'Class', icon: 'users', color: '#E29BB8', soft: '#F9E5ED' },
  other: { label: 'Other', icon: 'activity', color: '#86C2AE', soft: '#E2F2EC' },
};
export const KIND_ORDER = ['gym', 'home', 'run', 'class', 'other'];
export const kindOf = (k) => KINDS[k] || KINDS.other;

/** Title ideas per kind, shown as placeholders. */
export const TITLE_HINT = { gym: 'Upper body, leg day…', home: 'Pilates, yoga, HIIT…', run: 'Easy 5k, intervals…', class: 'Reformer, spin, barre…', other: 'Walk, swim, climbing…' };

export const FOCUS = ['Full body', 'Upper body', 'Lower body', 'Glutes', 'Core', 'Arms', 'Cardio', 'Mobility', 'Pilates', 'Yoga', 'Stretch'];

export const SOURCES = {
  instagram: 'Instagram', tiktok: 'TikTok', youtube: 'YouTube', thought_dump: 'Thought Dump', manual: 'Added by me',
};
export const sourceFromUrl = (url = '') => (/instagram\.com/i.test(url) ? 'instagram' : /tiktok\.com/i.test(url) ? 'tiktok'
  : /youtube\.com|youtu\.be/i.test(url) ? 'youtube' : 'manual');

export const EFFORT = [[1, 'Easy'], [2, 'Light'], [3, 'Moderate'], [4, 'Hard'], [5, 'All out']];

/** "45 min", "1 h", "1 h 10". */
export const fmtMin = (m) => {
  m = Math.round(Number(m) || 0);
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60), r = m % 60;
  return r ? `${h} h ${r}` : `${h} h`;
};
export const fmtKm = (k) => (k == null || k === '' ? '' : `${Number(k).toFixed(Number(k) < 10 ? 2 : 1)} km`);

/** Heatmap level 0–5 from total minutes on a day (darker = longer). */
export const level = (mins) => (!mins ? 0 : mins < 20 ? 1 : mins < 35 ? 2 : mins < 50 ? 3 : mins < 70 ? 4 : 5);

/** A round tile with the kind's icon. */
export const kindBadge = (k, s = 34) => {
  const m = kindOf(k);
  return html`<span class="f-kind" style="--kc:${m.color};--ks:${m.soft};width:${s}px;height:${s}px" title="${m.label}">${lucide(m.icon, Math.round(s * 0.5))}</span>`;
};

/** What you did that day: picked with one tap when logging, shown as the icon in history. */
export const ACTIVITIES = {
  walk: { label: 'Walk', icon: 'footprints', kind: 'other' },
  stairmaster: { label: 'Stairmaster', icon: 'chart-no-axes-column-increasing', kind: 'gym' },
  treadmill: { label: 'Treadmill', icon: 'gauge', kind: 'gym' },
  elliptical: { label: 'Elliptical', icon: 'infinity', kind: 'gym' },
  bike: { label: 'Bike', icon: 'bike', kind: 'gym' },
  rower: { label: 'Rower', icon: 'waves', kind: 'gym' },
  weights: { label: 'Weights', icon: 'dumbbell', kind: 'gym' },
  run: { label: 'Run', icon: 'zap', kind: 'run' },
  yoga: { label: 'Yoga', icon: 'flower-2', kind: 'home' },
  pilates: { label: 'Pilates', icon: 'person-standing', kind: 'class' },
  hike: { label: 'Hike', icon: 'mountain', kind: 'other' },
};
export const ACTIVITY_ORDER = Object.keys(ACTIVITIES);
/** Guess an activity from a title ("Stairmaster A", "Evening walk"). */
export const guessActivity = (t = '') => ACTIVITY_ORDER.find((k) => new RegExp(`\\b${k === 'weights' ? '(weights|lift|upper|lower|leg day|glute)' : k === 'stairmaster' ? '(stair ?master|stairs|step ?mill)' : k}`, 'i').test(t)) || null;

/** The badge for a logged workout: its activity icon when it has one, in its kind's colours. */
export const workoutBadge = (w, s = 34) => {
  const a = ACTIVITIES[w.activity]; if (!a) return kindBadge(w.kind, s);
  const m = kindOf(w.kind || a.kind);
  return html`<span class="f-kind" style="--kc:${m.color};--ks:${m.soft};width:${s}px;height:${s}px" title="${a.label}">${lucide(a.icon, Math.round(s * 0.5))}</span>`;
};
export const activityIcon = (w) => (ACTIVITIES[w.activity] || kindOf(w.kind)).icon;

/** Routines: total minutes and a one-line description ("2 min L5 → 2 min L7 → 1 min L9 · ×4"). */
export const routineMinutes = (r) => (r.intervals || []).reduce((a, i) => a + (Number(i.minutes) || 0), 0) * Math.max(1, r.repeat || 1);

/** Group workouts by date. */
export const byDate = (rows) => {
  const m = new Map();
  for (const w of rows) { if (!m.has(w.date)) m.set(w.date, []); m.get(w.date).push(w); }
  return m;
};

/** Summary numbers for the page and the Home widget. */
export function summary(rows, T = today()) {
  const days = byDate(rows);
  const wk0 = startOfWeek(parseDate(T));
  // Rolling last 7 days (today last), like the Habits week circles.
  const week = [];
  for (let i = 6; i >= 0; i--) { const dt = addDays(parseDate(T), -i); const d = iso(dt); week.push({ date: d, letter: 'SMTWTFS'[dt.getDay()], items: days.get(d) || [] }); }
  const weekRows = week.flatMap((d) => d.items);
  const month = rows.filter((w) => w.date.slice(0, 7) === T.slice(0, 7));
  const year = rows.filter((w) => w.date.slice(0, 4) === T.slice(0, 4));

  // Week streak: calendar weeks (Mon–Sun) in a row with at least one workout. This week counts once it
  // has one; an empty current week doesn't break the streak yet.
  const hasIn = (s) => { for (let i = 0; i < 7; i++) if (days.has(iso(addDays(s, i)))) return true; return false; };
  let streak = 0;
  for (let k = hasIn(wk0) ? 0 : 1; k < 520; k++) {
    const s = addDays(wk0, -7 * k); let hit = false;
    for (let i = 0; i < 7 && !hit; i++) hit = days.has(iso(addDays(s, i)));
    if (!hit) break; streak++;
  }
  // Average per week over the year so far.
  const yStart = parseDate(`${T.slice(0, 4)}-01-01`);
  const weeksSoFar = Math.max(1, (parseDate(T) - yStart) / (7 * 864e5));
  return {
    week, weekCount: weekRows.length, weekMin: weekRows.reduce((a, w) => a + (w.minutes || 0), 0),
    monthCount: month.length, yearCount: year.length, yearMin: year.reduce((a, w) => a + (w.minutes || 0), 0),
    perWeek: year.length / weeksSoFar, streak, todays: days.get(T) || [],
  };
}

/** Matches the habit that a workout checks off ("Workout", "Exercise", "Gym", "Move 30 min"…). */
export const WORKOUT_HABIT = /\b(work ?out|exercise|gym|training|move)\b/i;

/**
 * Check off this year's workout habit for a date. Yes/no habits only.
 * Returns { name, undo() } when it ticked something, else null. undo() puts the habit log back as it was.
 * Used when a workout is logged by hand; the Health shortcut does the same server-side for Watch workouts.
 */
export async function checkHabit(db, date) {
  const habits = await db.list('habits', { where: { year: Number(date.slice(0, 4)) } });
  const h = habits.find((x) => !x.archived && x.type === 'yesno' && WORKOUT_HABIT.test(x.name || ''));
  if (!h) return null;
  const ex = await db.find('habit_logs', { habit_id: h.id, date });
  if (ex?.done) return null;
  if (ex) {
    const was = { done: ex.done, value: ex.value };
    await db.update('habit_logs', ex.id, { done: true, value: 1 });
    return { name: h.name, undo: () => db.update('habit_logs', ex.id, was) };
  }
  const row = await db.insert('habit_logs', { habit_id: h.id, date, done: true, value: 1 });
  return { name: h.name, undo: () => db.remove('habit_logs', row.id) };
}

/** Pace for a run: "5:42 /km", or '' without distance. */
export const pace = (w) => {
  const km = Number(w.distance_km); const m = Number(w.minutes);
  if (!km || !m) return '';
  const s = Math.round((m * 60) / km);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')} /km`;
};

/** Run totals for a list of workouts: { n, km, longest, best } (best = fastest pace on a run of 3 km+). */
export function runStats(rows) {
  const runs = rows.filter((w) => w.kind === 'run' && Number(w.distance_km) > 0);
  if (!runs.length) return null;
  const km = runs.reduce((a, w) => a + Number(w.distance_km), 0);
  const longest = runs.reduce((a, w) => (Number(w.distance_km) > Number(a.distance_km) ? w : a));
  const timed = runs.filter((w) => Number(w.distance_km) >= 3 && Number(w.minutes) > 0);
  const best = timed.length ? timed.reduce((a, w) => (w.minutes / w.distance_km < a.minutes / a.distance_km ? w : a)) : null;
  return { n: runs.length, km, longest, best };
}
