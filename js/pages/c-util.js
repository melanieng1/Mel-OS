// Shared helpers for builder C pages (Habits, Health, Expenses, Wrapped).
import { html, raw, iso, addDays, today, parseDate, pad, MONTHS, lucide } from '../ui.js';
import { routineStatus } from './c-routine.js';

/* ---------- time + number formatting ---------- */
export const fmtHM = (mins) => {
  if (mins == null || Number.isNaN(mins)) return '–';
  const m = Math.round(mins);
  return `${Math.floor(m / 60)}h ${pad(m % 60)}m`;
};
export const toMin = (t) => {
  if (!t) return null;
  const [h, m] = String(t).split(':').map(Number);
  return Number.isNaN(h) ? null : h * 60 + (m || 0);
};
/** Night clock: times before noon count as "after midnight" so 00:30 > 23:30. */
export const nightMin = (t) => { const m = toMin(t); return m == null ? null : m < 720 ? m + 1440 : m; };
export const minToTime = (m) => { const x = ((Math.round(m) % 1440) + 1440) % 1440; return `${pad(Math.floor(x / 60))}:${pad(x % 60)}`; };
export const fmtClock = (t) => {
  const m = toMin(t); if (m == null) return '–';
  const h = Math.floor(m / 60) % 24, mm = m % 60;
  return `${((h + 11) % 12) + 1}:${pad(mm)} ${h < 12 ? 'am' : 'pm'}`;
};
export const avg = (xs) => { const v = xs.filter((x) => x != null && !Number.isNaN(x)); return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null; };
export const sum = (xs) => xs.reduce((a, b) => a + (Number(b) || 0), 0);
export const fmtInt = (n) => Math.round(n || 0).toLocaleString('en-CA');
export const pct = (n) => `${Math.round((n || 0) * 100)}%`;

/** Year switcher: ‹ 2026 › (buttons with data-act="year" data-value) */
export const yearSwitch = (y, act = 'year') => html`<div class="seg c-yr">
  <button data-act="${act}" data-value="${y - 1}" aria-label="Previous year">‹</button>
  <button class="active" disabled>${y}</button>
  <button data-act="${act}" data-value="${y + 1}" aria-label="Next year">›</button></div>`;

/* ---------- habits ---------- */
/** Keep the daily checklist inside the selected year and never select the future. */
export function habitDay(year, requested, now = today()) {
  const currentYear = Number(now.slice(0, 4));
  if (year > currentYear) return null;
  const fallback = year === currentYear ? now : `${year}-12-31`;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(requested || '') || Number(requested.slice(0, 4)) !== year ||
      iso(parseDate(requested)) !== requested) return fallback;
  return requested > now ? now : requested;
}

/** Calendar-day arithmetic uses local dates, so DST and year boundaries work. */
export function shiftHabitDay(date, amount, now = today()) {
  const next = iso(addDays(parseDate(date), amount));
  return next > now ? now : next;
}

/** Index logs by habit+date (fast lookups for thousands of rows) and remember first log date per habit. */
export function indexLogs(logs) {
  const map = new Map(); const first = new Map();
  for (const l of logs) {
    map.set(l.habit_id + '|' + l.date, l);
    const f = first.get(l.habit_id); if (!f || l.date < f) first.set(l.habit_id, l.date);
  }
  return { get: (hid, d) => map.get(hid + '|' + d), first: (hid) => first.get(hid) };
}
export const healthIndex = (rows) => new Map(rows.map((r) => [r.date, r]));

export function autoValue(h, hd) {
  if (!hd) return null;
  if (h.auto_source === 'health_bedtime') return hd.bedtime || null;
  if (h.auto_source === 'health_wake') return hd.wake_time || null;
  return null;
}
export function timeMet(h, t) {
  if (!t || !h.time_target) return false;
  const tgt0 = toMin(h.time_target);
  const night = h.auto_source === 'health_bedtime' || (h.auto_source !== 'health_wake' && (tgt0 >= 1200 || tgt0 <= 180));
  const v = night ? nightMin(t) : toMin(t);
  const tgt = night ? nightMin(h.time_target) : tgt0;
  return h.compare === 'after' ? v >= tgt : v <= tgt;
}
/** Status of habit h on date d → { done, value, auto (derived from Health), log } */
export function habitStatus(h, d, idx, hidx) {
  const log = idx.get(h.id, d);
  if (h.type === 'routine') return routineStatus(h, d, log);
  if (log) {
    if (h.type === 'count') { const v = Number(log.value) || 0; return { done: v >= (h.target || 1), value: v, log }; }
    return { done: !!log.done, value: log.value, log };
  }
  if (h.type === 'time' && h.auto_source) {
    const t = autoValue(h, hidx.get(d));
    if (t) return { done: timeMet(h, t), value: t, auto: true };
  }
  return { done: false, value: h.type === 'count' ? 0 : null };
}
/** Year stats for one habit: done-day map, totals, streaks, success rate. */
export function habitYear(h, year, idx, hidx) {
  const t = today();
  const yStart = `${year}-01-01`, yEnd = `${year}-12-31`;
  const created = h.created_at ? iso(new Date(h.created_at)) : yStart;
  const firstLog = idx.first(h.id);
  let start = [created, firstLog].filter(Boolean).sort()[0] || yStart;
  if (h.auto_source) { // auto habits are "active" from the first Health day too
    for (const d of hidx.keys()) if (d < start && d >= yStart) start = d;
  }
  if (start < yStart) start = yStart;
  const end = t < yEnd ? t : yEnd;
  const days = new Map(); // date -> level 0..5
  let total = 0, best = 0, run = 0, elapsed = 0;
  if (start <= end) {
    for (let dt = new Date(+start.slice(0, 4), +start.slice(5, 7) - 1, +start.slice(8, 10)); ; dt = addDays(dt, 1)) {
      const d = iso(dt); if (d > end) break;
      elapsed++;
      const s = habitStatus(h, d, idx, hidx);
      if (s.done) { total++; run++; best = Math.max(best, run); days.set(d, 4); } else {
        run = 0;
        if (h.type === 'count' && s.value > 0) days.set(d, Math.max(1, Math.min(3, Math.ceil((s.value / (h.target || 1)) * 3))));
        if (h.type === 'routine' && s.total > 0 && s.complete > 0) days.set(d, Math.max(1, Math.min(3, Math.ceil(s.complete / s.total * 3))));
      }
    }
  }
  // current streak: ending today, or yesterday if today isn't done yet
  let current = 0;
  if (end === t) {
    let dt = new Date(); if (!(days.get(t) === 4)) dt = addDays(dt, -1);
    while (iso(dt) >= start && days.get(iso(dt)) === 4) { current++; dt = addDays(dt, -1); }
  } else { current = run; }
  return { start, end, days, total, best, current, elapsed, rate: elapsed ? total / elapsed : 0 };
}

/**
 * GitHub-style year heatmap. levelOf(date) → 0..5 (or -1 to hide). Cells carry data-act/data-date for clicks.
 * size: 'lg' (labels) | 'sm' (compact).
 */
export function yearHeat(year, levelOf, { size = 'lg', act = 'day', label = (d) => d } = {}) {
  const start = new Date(year, 0, 1);
  const lead = (start.getDay() + 6) % 7;
  const n = Math.round((new Date(year + 1, 0, 1) - start) / 86400000);
  const weeks = Math.ceil((lead + n) / 7);
  const t = today();
  const cells = [];
  for (let i = 0; i < lead; i++) cells.push('<i class="pad"></i>');
  for (let i = 0; i < n; i++) {
    const d = iso(addDays(start, i));
    if (d > t) { cells.push(`<i class="fut" title="${d}"></i>`); continue; }
    const l = levelOf(d);
    cells.push(`<i class="l${l < 0 ? 0 : l}" data-act="${act}" data-date="${d}" title="${label(d)}"></i>`);
  }
  let months = '';
  if (size === 'lg') {
    months = '<div class="yh-months">' + MONTHS.map((m, i) => {
      const off = Math.round((new Date(year, i, 1) - start) / 86400000);
      return `<span style="grid-column:${Math.floor((lead + off) / 7) + 1}">${m.slice(0, 3)}</span>`;
    }).join('') + '</div>';
  }
  const daysCol = size === 'lg' ? '<div class="yh-dow"><span>Mon</span><span></span><span>Wed</span><span></span><span>Fri</span><span></span><span></span></div>' : '';
  return raw(`<div class="yh yh-${size}" style="--weeks:${weeks}">${months}<div class="yh-body">${daysCol}<div class="yh-grid">${cells.join('')}</div></div></div>`);
}
export const heatLegend = () => raw(`<div class="yh-legend"><span>Less</span>${[0, 1, 2, 3, 4, 5].map((l) => `<i class="l${l}"></i>`).join('')}<span>More</span></div>`);

/* ---------- expenses ---------- */
export const CAT_HUE = {
  Travel: 'blue', Food: 'peach', Entertainment: 'pink', Shopping: 'violet', Miscellaneous: 'gold', 'Bills & Logistics': 'mint',
};
/** Legacy: Wrapped still uses these until its revisit. */
/** Lucide icon per expense category. */
export const CAT_ICON = { Travel: 'plane', Food: 'utensils', Entertainment: 'ticket', Shopping: 'shopping-bag', Miscellaneous: 'package', 'Bills & Logistics': 'receipt' };
export const catIcon = (c, s = 14) => lucide(CAT_ICON[c] || 'package', s);
export const catTag = (c) => html`<span class="c-cat c-${CAT_HUE[c] || 'gold'}">${c || 'Uncategorized'}</span>`;
export const monthKey = (d) => String(d || '').slice(0, 7);
export const monthLabel = (k, long = true) => { const [y, m] = k.split('-').map(Number); return `${long ? MONTHS[m - 1] : MONTHS[m - 1].slice(0, 3)} ${y}`; };
export const shiftMonth = (k, n) => { const [y, m] = k.split('-').map(Number); const d = new Date(y, m - 1 + n, 1); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`; };
export const fmtD = (d) => (d ? `${MONTHS[+d.slice(5, 7) - 1].slice(0, 3)} ${+d.slice(8, 10)}` : ''); // fast short date
