// health-ingest: daily Apple Health numbers from the iOS Shortcut "Health → Mel OS".
// POST with header x-melos-token = secret HEALTH_TOKEN. Body is one day or { days: [...] }:
//   { date?, sleep_minutes?, sleep_hours?, bedtime?, wake_time?, sleep_deep?, sleep_core?, sleep_rem?,
//     steps?, resting_hr?, hr_samples? }
// Lenient: numbers may be strings ("10,234"), lists (summed / averaged), durations in hours, minutes,
// seconds or "7 hr 30 min"; times as "23:41", "11:41 PM" or ISO. Missing date = today (MELOS_TIMEZONE).
// Sleep belongs to the date you woke up (the row for Dec 19 holds the night of Dec 18 → 19).
// Upserts health_daily by (user_id, date), then auto-fills habit_logs for habits whose
// auto_source is health_bedtime / health_wake.
// Apple Watch workouts: add `workouts: [{ type, start, end?, minutes?, calories?, distance_km?, avg_hr? }]` to a day.
// Each one is saved once to `workouts` (re-sending a day never duplicates or overwrites your edits) and
// checks off this year's "Workout"-style yes/no habit for that date.
import { errorJson, json, preflight, readBody } from '../_shared/cors.ts';
import { adminClient, checkToken, ownerId } from '../_shared/auth.ts';
import { homeTz, hmToMinutes, isYmd, todayIn, toHm, ymdIn } from '../_shared/dates.ts';

type Dict = Record<string, unknown>;

/** Parse one number from a string like "10,234", "7,5", "62 bpm". */
function parseNumber(v: unknown): number | null {
  if (typeof v === 'number') return isFinite(v) ? v : null;
  if (typeof v !== 'string') return null;
  let s = v.trim();
  if (/^-?\d{1,3}(,\d{3})+(\.\d+)?/.test(s)) s = s.replace(/,/g, '');
  else s = s.replace(',', '.');
  const m = s.match(/-?\d+(\.\d+)?/);
  return m ? Number(m[0]) : null;
}

/** All numbers from a value that may be a number, a string list (one per line) or an array. */
function numList(v: unknown): number[] {
  if (v == null || v === '') return [];
  if (Array.isArray(v)) return v.flatMap(numList);
  if (typeof v === 'object') {
    const o = v as Dict;
    return numList(o.value ?? o.quantity ?? o.bpm ?? null);
  }
  if (typeof v === 'string' && /[\n;]/.test(v)) return v.split(/[\n;]+/).flatMap(numList);
  const n = parseNumber(v);
  return n == null ? [] : [n];
}

/**
 * Duration → minutes. Strings with units are exact ("7 hr 30 min", "1h 12m", "7:30", "450 min").
 * Bare numbers: > 1440 → seconds; <= hoursIfBelow → hours; otherwise minutes. Lists are summed.
 */
function durationMinutes(v: unknown, hoursIfBelow: number): number | null {
  if (v == null || v === '') return null;
  if (Array.isArray(v)) {
    const parts = v.map((x) => durationMinutes(x, hoursIfBelow)).filter((x): x is number => x != null);
    return parts.length ? Math.round(parts.reduce((a, b) => a + b, 0)) : null;
  }
  if (typeof v === 'string') {
    const s = v.trim().toLowerCase();
    if (/[\n;]/.test(s)) return durationMinutes(s.split(/[\n;]+/), hoursIfBelow);
    const hms = s.match(/^(\d{1,2}):(\d{2})(?::(\d{2}))?$/);
    if (hms) return Number(hms[1]) * 60 + Number(hms[2]) + Math.round(Number(hms[3] || 0) / 60);
    const h = s.match(/(\d+(?:[.,]\d+)?)\s*(h|hr|hrs|hour|hours)\b/);
    const m = s.match(/(\d+(?:[.,]\d+)?)\s*(m|min|mins|minute|minutes)\b/);
    const sec = s.match(/(\d+(?:[.,]\d+)?)\s*(s|sec|secs|second|seconds)\b/);
    if (h || m || sec) {
      const n = (x: RegExpMatchArray | null) => (x ? Number(x[1].replace(',', '.')) : 0);
      return Math.round(n(h) * 60 + n(m) + n(sec) / 60);
    }
  }
  const n = parseNumber(v);
  if (n == null || n < 0) return null;
  if (n > 1440) return Math.round(n / 60);
  if (n <= hoursIfBelow) return Math.round(n * 60);
  return Math.round(n);
}

function dateOf(v: unknown, tz: string): string | null {
  if (v == null || v === '') return null;
  const s = String(v).trim();
  if (isYmd(s)) return s;
  if (/^\d{4}-\d{2}-\d{2}[T ]\d{1,2}:\d{2}/.test(s)) {
    if (/(Z|[+-]\d{2}:?\d{2})$/i.test(s)) {
      const d = new Date(s.replace(' ', 'T').replace(/ ([+-]\d{2}):?(\d{2})$/, '$1:$2'));
      if (!isNaN(d.getTime())) return ymdIn(d, tz);
    }
    return s.slice(0, 10);
  }
  // "Dec 18, 2026" / "18 Dec 2026" / "Dec 18, 2026 at 9:00 AM"
  const d = new Date(s.replace(/\s+at\s+/i, ' '));
  if (!isNaN(d.getTime())) return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(d.getUTCDate()).padStart(2, '0')}`;
  return null;
}

/** Build the health_daily patch for one day. Only fields that were sent are included. */
function parseDay(raw: Dict, tz: string): { date: string; row: Dict } | { error: string } {
  const row: Dict = {};
  const sleep = raw.sleep_minutes != null ? durationMinutes(raw.sleep_minutes, 24)
    : raw.sleep_hours != null ? durationMinutes(typeof raw.sleep_hours === 'number' ? raw.sleep_hours * 60 : raw.sleep_hours, 24)
    : raw.sleep != null ? durationMinutes(raw.sleep, 24) : null;
  if (sleep != null && sleep <= 1440) row.sleep_minutes = sleep;
  for (const k of ['sleep_deep', 'sleep_core', 'sleep_rem'] as const) {
    const v = durationMinutes(raw[k], 12);
    if (v != null && v <= 1440) row[k] = v;
  }
  const bed = toHm(raw.bedtime, tz);
  if (bed) row.bedtime = bed;
  const wake = toHm(raw.wake_time ?? raw.wake, tz);
  if (wake) row.wake_time = wake;
  const steps = numList(raw.steps);
  if (steps.length) row.steps = Math.round(steps.reduce((a, b) => a + b, 0));
  const hr = numList(raw.resting_hr).filter((x) => x > 20 && x < 250);
  if (hr.length) row.resting_hr = Math.round(hr.reduce((a, b) => a + b, 0) / hr.length);
  if (raw.hr_samples != null && raw.hr_samples !== '') {
    row.hr_samples = Array.isArray(raw.hr_samples) ? raw.hr_samples.slice(0, 3000) : numList(raw.hr_samples).slice(0, 3000);
  }

  const date = dateOf(raw.date, tz) || dateOf(raw.wake_time ?? raw.wake, tz) || todayIn(tz);
  if (!isYmd(date) || isNaN(Date.parse(date))) return { error: `bad date: ${String(raw.date)}` };
  return { date, row };
}

/** Bedtimes live on a "night" axis: 23:50 → 1430, 00:30 → 1470 (after midnight is later, not earlier). */
const nightMinutes = (hm: string) => {
  const m = hmToMinutes(hm);
  return m < 12 * 60 ? m + 1440 : m;
};

/* ---------------- Apple Watch workouts ---------------- */

// Apple's activity names → Mel OS kinds. Anything else is "other"; you can change the kind in the app.
const WORKOUT_KIND: [RegExp, string][] = [
  [/run|jog/i, 'run'],
  [/strength|weight|lift|cross ?training/i, 'gym'],
  [/pilates|barre|yoga|dance|spin|cycling|boxing|martial|class/i, 'class'],
  [/hiit|high intensity|core|flexibility|cool ?down|mixed cardio|jump ?rope|stair/i, 'home'],
];
const workoutKind = (t: string) => (WORKOUT_KIND.find(([re]) => re.test(t)) || [null, 'other'])[1];
const workoutTitle = (t: string) => {
  const s = t.replace(/^HKWorkoutActivityType/i, '').replace(/([a-z])([A-Z])/g, '$1 $2').trim();
  return s ? s.charAt(0).toUpperCase() + s.slice(1) : 'Workout';
};
const WORKOUT_HABIT = /\b(work ?out|exercise|gym|training|move)\b/i; // keep in step with js/pages/f-workout-lib.js

function toTime(v: unknown): number | null {
  if (v == null || v === '') return null;
  const s = String(v).trim().replace(/\s+at\s+/i, ' ').replace(/ ([+-]\d{2}):?(\d{2})$/, '$1:$2');
  const t = Date.parse(/^\d{4}-\d{2}-\d{2} \d/.test(s) ? s.replace(' ', 'T') : s);
  return isNaN(t) ? null : t;
}

function parseWorkout(raw: Dict, tz: string, fallbackDate: string): Dict | null {
  const type = String(raw.type ?? raw.name ?? raw.activity ?? raw.workout_type ?? '').trim();
  const start = raw.start ?? raw.start_date ?? raw.startDate;
  const end = raw.end ?? raw.end_date ?? raw.endDate;
  const date = dateOf(start, tz) || dateOf(raw.date, tz) || fallbackDate;
  if (!isYmd(date)) return null;
  const start_time = toHm(start, tz);
  const a = toTime(start), b = toTime(end);
  let minutes = a != null && b != null && b > a ? Math.round((b - a) / 60000) : null;
  if (minutes == null) minutes = raw.minutes != null ? (parseNumber(raw.minutes) ?? null) : durationMinutes(raw.duration, 4);
  if (minutes == null || minutes <= 0 || minutes > 1440) return null;
  const cal = numList(raw.calories ?? raw.active_energy ?? raw.energy);
  const dist = parseNumber(raw.distance_km ?? raw.distance);
  const hr = parseNumber(raw.avg_hr ?? raw.heart_rate);
  const kind = workoutKind(type);
  return {
    date, start_time, kind, title: workoutTitle(type), minutes: Math.round(minutes),
    calories: cal.length ? Math.round(cal.reduce((x, y) => x + y, 0)) : null,
    distance_km: dist != null && dist > 0 && dist < 500 ? Math.round(dist * 100) / 100 : null,
    avg_hr: hr != null && hr > 30 && hr < 250 ? Math.round(hr) : null,
    source: 'apple_watch', external_id: `watch-${date}-${start_time || '00:00'}-${kind}`,
  };
}

async function saveWorkouts(userId: string, list: unknown[], fallbackDate: string, tz: string): Promise<number> {
  const rows = list.filter((w) => w && typeof w === 'object').slice(0, 20)
    .map((w) => parseWorkout(w as Dict, tz, fallbackDate)).filter((w): w is Dict => !!w)
    .map((w) => ({ user_id: userId, ...w }));
  if (!rows.length) return 0;
  const db = adminClient();
  // ignoreDuplicates: a workout already saved keeps whatever you changed in the app.
  const { error } = await db.from('workouts').upsert(rows, { onConflict: 'user_id,external_id', ignoreDuplicates: true });
  if (error) { console.error('workouts upsert', error.message); return 0; }
  // Check off the workout habit for each date.
  for (const date of [...new Set(rows.map((r) => r.date as string))]) {
    const { data: habits } = await db.from('habits').select('id,name,type,archived')
      .eq('user_id', userId).eq('year', Number(date.slice(0, 4))).eq('type', 'yesno');
    const h = (habits || []).find((x: { name: string | null; archived: boolean | null }) => !x.archived && WORKOUT_HABIT.test(x.name || ''));
    if (!h) continue;
    const { error: e2 } = await db.from('habit_logs').upsert({ user_id: userId, habit_id: h.id, date, value: 1, done: true }, { onConflict: 'user_id,habit_id,date' });
    if (e2) console.error('workout habit upsert', e2.message);
  }
  return rows.length;
}

interface Habit { id: string; time_target: string | null; compare: string | null; auto_source: string }

async function autofillHabits(userId: string, date: string, row: Dict): Promise<number> {
  const db = adminClient();
  const year = Number(date.slice(0, 4));
  const { data: habits, error } = await db.from('habits')
    .select('id,time_target,compare,auto_source,archived,year')
    .eq('user_id', userId)
    .in('auto_source', ['health_bedtime', 'health_wake'])
    .or(`year.eq.${year},year.is.null`);
  if (error || !habits) return 0;

  const logs: Dict[] = [];
  for (const h of habits as (Habit & { archived: boolean | null })[]) {
    if (h.archived) continue;
    const target = toHm(h.time_target);
    if (!target) continue;
    const isBed = h.auto_source === 'health_bedtime';
    const actual = (isBed ? row.bedtime : row.wake_time) as string | undefined;
    if (!actual) continue;
    const v = isBed ? nightMinutes(actual) : hmToMinutes(actual);
    const t = isBed ? nightMinutes(target) : hmToMinutes(target);
    const done = (h.compare || 'before') === 'after' ? v >= t : v <= t;
    // value = the actual clock time in minutes after midnight (e.g. 23:41 → 1421, 00:30 → 30).
    logs.push({ user_id: userId, habit_id: h.id, date, value: hmToMinutes(actual), done });
  }
  if (!logs.length) return 0;
  const { error: e2 } = await db.from('habit_logs').upsert(logs, { onConflict: 'user_id,habit_id,date' });
  if (e2) console.error('habit_logs upsert', e2.message);
  return e2 ? 0 : logs.length;
}

Deno.serve(async (req) => {
  const pre = preflight(req);
  if (pre) return pre;
  if (req.method !== 'POST') return errorJson('Method not allowed', 405);
  if (!checkToken(req, 'HEALTH_TOKEN')) return errorJson('Unauthorized', 401);
  const userId = ownerId();
  if (!userId) return errorJson('Server not configured: set the OWNER_USER_ID secret', 500);

  const tz = homeTz();
  const body = await readBody(req);
  const rawDays = (Array.isArray(body.days) ? body.days : [body]).filter((d) => d && typeof d === 'object').slice(0, 60) as Dict[];
  if (!rawDays.length) return errorJson('Send one day of health data or { days: [...] }', 400);

  const db = adminClient();
  const results: Dict[] = [];
  for (const raw of rawDays) {
    const parsed = parseDay(raw, tz);
    if ('error' in parsed) { results.push({ ok: false, error: parsed.error }); continue; }
    const { date, row } = parsed;
    const workouts = Array.isArray(raw.workouts) ? raw.workouts : [];
    if (!Object.keys(row).length && !workouts.length) { results.push({ date, ok: false, error: 'no recognised fields' }); continue; }
    if (!Object.keys(row).length) {
      const n = await saveWorkouts(userId, workouts, date, tz);
      results.push({ date, ok: n > 0, workouts: n, ...(n ? {} : { error: 'no valid workouts' }) });
      continue;
    }
    // One row per call so only the fields sent are overwritten.
    const { error } = await db.from('health_daily').upsert({ user_id: userId, date, ...row }, { onConflict: 'user_id,date' });
    if (error) { console.error('health_daily upsert', error.message); results.push({ date, ok: false, error: 'save failed' }); continue; }
    const habits = await autofillHabits(userId, date, row);
    const nw = workouts.length ? await saveWorkouts(userId, workouts, date, tz) : 0;
    results.push({ date, ok: true, fields: Object.keys(row), habits_logged: habits, ...(workouts.length ? { workouts: nw } : {}) });
  }
  const ok = results.some((r) => r.ok);
  return json({ ok, days: results }, ok ? 200 : 400);
});
