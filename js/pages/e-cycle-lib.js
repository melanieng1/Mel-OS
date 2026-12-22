// Cycle maths shared by the Cycle page, the Home widget, Journal and Workouts.
// Everything is computed on the device from the owner's own logs. Nothing here is sent anywhere.
// Predictions are simple averages: general wellness only, not medical advice, not birth control.
import { iso, addDays, parseDate, daysBetween, today } from '../ui.js';

export const PHASES = {
  menstrual: { label: 'Period', long: 'Menstrual phase', color: '#E8A3BE', soft: '#F8DCE7', ink: '#B4567E' },
  follicular: { label: 'Follicular', long: 'Follicular phase', color: '#A8CBEE', soft: '#DDEAF8', ink: '#3F72A8' },
  ovulation: { label: 'Ovulation', long: 'Ovulation window', color: '#F0C48F', soft: '#FBEBD6', ink: '#A86A1F' },
  luteal: { label: 'Luteal', long: 'Luteal phase', color: '#B8B5EA', soft: '#E7E5F8', ink: '#5E58A8' },
};
export const PHASE_ORDER = ['menstrual', 'follicular', 'ovulation', 'luteal'];

export const FLOWS = [['spotting', 'Spotting'], ['light', 'Light'], ['medium', 'Medium'], ['heavy', 'Heavy']];
export const SYMPTOMS = [['cramps', 'Cramps'], ['headache', 'Headache'], ['bloating', 'Bloating'], ['tender', 'Tender breasts'], ['acne', 'Acne'],
  ['backache', 'Back pain'], ['fatigue', 'Fatigue'], ['cravings', 'Cravings'], ['moody', 'Mood swings'], ['insomnia', 'Trouble sleeping'], ['nausea', 'Nausea']];

/** General wellness tips per phase. Kept gentle and non-prescriptive on purpose. */
export const TIPS = {
  menstrual: { energy: 'Energy is often lower right now, and that’s normal.', move: 'Take it slow: gentle movement like walks, yoga or stretching.',
    eat: 'Warm meals, iron-rich foods (leafy greens, lentils) and plenty of water.', care: 'Heat pad, extra rest and an early night.' },
  follicular: { energy: 'Energy usually builds as the days go on.', move: 'A good time to try something new or build up strength and cardio.',
    eat: 'Fresh, light meals with protein and fibre.', care: 'Nice window for planning and starting things.' },
  ovulation: { energy: 'Often the peak of your energy and confidence.', move: 'Your hardest sessions fit here, if you feel like it.',
    eat: 'Fibre-rich food and lots of water.', care: 'Good timing for big conversations, presentations and plans with friends.' },
  luteal: { energy: 'Energy tends to wind down, especially near the end.', move: 'Moderate: pilates, steady cardio, lighter weights later on.',
    eat: 'Complex carbs and magnesium (nuts, seeds, dark chocolate). Less salt if you feel bloated.', care: 'Protect your sleep, keep evenings low-key, be kind to yourself.' },
};
/** What Workouts suggests for each phase. */
export const INTENSITY = {
  menstrual: { level: 'Gentle', note: 'Walks, yoga, mobility', bars: 1 },
  follicular: { level: 'Build up', note: 'Strength, cardio, try something new', bars: 3 },
  ovulation: { level: 'Go for it', note: 'Your hardest session, if you feel good', bars: 4 },
  luteal: { level: 'Moderate', note: 'Pilates, steady cardio, lighter later on', bars: 2 },
};
export const DISCLAIMER = 'General wellness tips, not medical advice. Predictions are estimates and can’t be used as birth control. Talk to a doctor about anything that worries you.';

const mean = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : null);

/**
 * stats(periods, prefs) → averages from the last 6 cycles.
 * periods: cycle_periods rows (any order). prefs: { cycle_length, period_length } fallbacks.
 */
export function stats(periods, prefs = {}) {
  const ps = periods.filter((p) => p.start_date).slice().sort((a, b) => a.start_date.localeCompare(b.start_date));
  const cycles = [];
  for (let i = 1; i < ps.length; i++) {
    const len = daysBetween(parseDate(ps[i - 1].start_date), parseDate(ps[i].start_date));
    if (len >= 15 && len <= 60) cycles.push({ start: ps[i - 1].start_date, len, period: ps[i - 1] });
  }
  const lens = cycles.slice(-6).map((c) => c.len);
  const plens = ps.filter((p) => p.end_date).slice(-6).map((p) => daysBetween(parseDate(p.start_date), parseDate(p.end_date)) + 1).filter((n) => n >= 1 && n <= 12);
  const cycleLen = Math.round(mean(lens) || prefs.cycle_length || 28);
  const periodLen = Math.round(mean(plens) || prefs.period_length || 5);
  const spread = lens.length >= 2 ? Math.max(...lens) - Math.min(...lens) : null;
  return { periods: ps, cycles, cycleLen, periodLen, spread, enough: lens.length >= 2 };
}

/** Day of ovulation within a cycle of length L (about 14 days before the next period). */
const ovDay = (L, P) => Math.max(P + 2, L - 14);

/** Phase on cycle day d (1-based) of a cycle of length L with a period of P days. */
export function phaseOf(d, L, P) {
  const ov = ovDay(L, P);
  if (d <= P) return 'menstrual';
  if (d < ov - 1) return 'follicular';
  if (d <= ov + 1) return 'ovulation';
  return 'luteal';
}

/** Cycle-day ranges for each phase of one cycle: [{phase, from, to}] */
export function phaseRanges(L, P) {
  const ov = ovDay(L, P);
  return [
    { phase: 'menstrual', from: 1, to: P },
    { phase: 'follicular', from: P + 1, to: ov - 2 },
    { phase: 'ovulation', from: ov - 1, to: ov + 1 },
    { phase: 'luteal', from: ov + 2, to: L },
  ].filter((r) => r.to >= r.from);
}

const periodLenOf = (p, S) => (p.end_date ? daysBetween(parseDate(p.start_date), parseDate(p.end_date)) + 1 : S.periodLen);

/**
 * where(date, S) → the cycle that contains `date`, or null before the first log.
 * { start, day, length, periodLen, phase, predicted (length is a guess), late }
 */
export function where(date, S) {
  const ps = S.periods;
  let i = -1;
  for (let k = 0; k < ps.length; k++) if (ps[k].start_date <= date) i = k;
  if (i < 0) return null;
  const p = ps[i]; const next = ps[i + 1];
  const day = daysBetween(parseDate(p.start_date), parseDate(date)) + 1;
  const length = next ? daysBetween(parseDate(p.start_date), parseDate(next.start_date)) : S.cycleLen;
  const P = Math.min(periodLenOf(p, S), length - 1);
  const ongoing = !next && !p.end_date && day <= 10;
  const late = !next && day > length ? day - length : 0;
  const phase = ongoing ? 'menstrual' : late ? 'luteal' : phaseOf(Math.min(day, length), length, P);
  return { period: p, start: p.start_date, day, length, periodLen: P, phase, predicted: !next, late, ongoing };
}

/**
 * patterns(S, rows) → what usually happens in each phase, from the last 6 completed cycles.
 * { n, phases: { phase: [{ key, label, count }] }, mood: { phase: 1–5 avg }, pre: { days, syms } | null }
 * pre = luteal symptoms that recur, and how many days before the period they usually start (median).
 */
export function patterns(S, rows) {
  const done = new Set(S.cycles.slice(-6).map((c) => c.start));
  const sym = {}; const moods = {}; const first = {};
  const label = Object.fromEntries(SYMPTOMS);
  const score = { awful: 1, meh: 2, okay: 3, good: 4, amazing: 5 };
  for (const r of rows) {
    const w = where(r.date, S);
    if (!w || !done.has(w.start)) continue;
    for (const k of r.symptoms || []) {
      ((sym[w.phase] = sym[w.phase] || {})[k] = sym[w.phase][k] || new Set()).add(w.start);
      if (w.phase === 'luteal') {
        const before = w.length - w.day + 1;
        if (before <= 7) first[w.start] = Math.max(first[w.start] || 0, before);
      }
    }
    if (score[r.mood]) (moods[w.phase] = moods[w.phase] || []).push(score[r.mood]);
  }
  const n = done.size;
  const min = Math.max(2, Math.ceil(n / 2)); // shows up in at least half the cycles
  const phases = Object.fromEntries(PHASE_ORDER.map((ph) => [ph, Object.entries(sym[ph] || {})
    .map(([key, set]) => ({ key, label: label[key] || key, count: set.size }))
    .filter((x) => x.count >= min).sort((a, b) => b.count - a.count).slice(0, 3)]));
  const mood = Object.fromEntries(Object.entries(moods).filter(([, a]) => a.length >= 2).map(([k, a]) => [k, mean(a)]));
  const firsts = Object.values(first).sort((a, b) => a - b);
  const pre = phases.luteal.length && firsts.length >= 2 ? { days: firsts[Math.floor((firsts.length - 1) / 2)], syms: phases.luteal } : null;
  return { n, phases, mood, pre };
}

/** Everything the Cycle page and widgets show for today. */
export function now(S, date = today()) {
  const w = where(date, S);
  if (!w) return null;
  const ov = ovDay(w.length, w.periodLen);
  const nextStart = iso(addDays(parseDate(w.start), w.length));
  const until = (cd) => cd - w.day; // days from today to cycle day cd
  return {
    ...w, ovulationDay: ov, nextStart,
    daysToPeriod: Math.max(0, daysBetween(parseDate(date), parseDate(nextStart))),
    daysToOvulation: until(ov - 1), daysToLuteal: until(ov + 2), ranges: phaseRanges(w.length, w.periodLen),
  };
}

/**
 * Calendar marks for a date range: { 'YYYY-MM-DD': { period: 'actual'|'predicted', fertile, ovulation } }
 * Past cycles use their real next start; the current one and the next 3 use the average.
 */
export function marks(S, from, to) {
  const out = {};
  const mark = (d, k, v = true) => { if (d >= from && d <= to) (out[d] = out[d] || {})[k] = v; };
  const ps = S.periods;
  const starts = ps.map((p) => ({ start: p.start_date, len: periodLenOf(p, S), actual: p }));
  if (ps.length) {
    let s = parseDate(ps[ps.length - 1].start_date);
    for (let k = 1; k <= 4; k++) { s = addDays(s, S.cycleLen); starts.push({ start: iso(s), len: S.periodLen, actual: null }); }
  }
  // if the last real period is late, don't predict one in the past
  const t = today();
  starts.forEach((c, i) => {
    const next = starts[i + 1];
    const L = next ? daysBetween(parseDate(c.start), parseDate(next.start)) : S.cycleLen;
    for (let d = 0; d < c.len; d++) {
      const day = iso(addDays(parseDate(c.start), d));
      if (c.actual) { if (c.actual.end_date || d < 10) mark(day, 'period', c.actual.end_date || day <= t ? 'actual' : 'predicted'); }
      else if (day > t) mark(day, 'period', 'predicted');
    }
    if (!next && c.actual === null) return;
    const ov = ovDay(L, c.len);
    for (let d = ov - 6; d <= ov; d++) mark(iso(addDays(parseDate(c.start), d)), 'fertile');
    mark(iso(addDays(parseDate(c.start), ov - 1)), 'ovulation');
  });
  return out;
}

/** The ongoing period (no end date, started within 10 days), if any. */
export function ongoing(S, date = today()) {
  const p = S.periods[S.periods.length - 1];
  if (!p || p.end_date) return null;
  const d = daysBetween(parseDate(p.start_date), parseDate(date));
  return d >= 0 && d < 10 ? p : null;
}

/** Small phase chip for Journal rows: html string, '' when there's no cycle data for that date. */
export function phaseChipHtml(date, S) {
  const w = S && where(date, S);
  if (!w) return '';
  const p = PHASES[w.phase];
  return `<span class="e-jchip" style="--pc:${p.soft};--pi:${p.ink}" title="Cycle day ${w.day}"><i></i>${p.label} · day ${w.day}</span>`;
}

/** Load cycle data + prefs once. Only call this where cycle data is actually shown. */
export async function loadCycle(db) {
  const [periods, prefs] = await Promise.all([db.list('cycle_periods').catch(() => []), db.setting('cycle_prefs', {}).catch(() => ({}))]);
  const P = { show_in_journal: true, show_in_workouts: true, ...(prefs || {}) };
  return { S: stats(periods, P), prefs: P };
}

/** Phase ring SVG. size px; ranges from now(); marker at `day`. */
export function ringSvg(c, size = 240, stroke = 22) {
  const r = (size - stroke) / 2 - 6; const C = 2 * Math.PI * r; const cx = size / 2;
  const L = c.length; const gap = L > 20 ? 1.2 : 0.6; // px gap between arcs
  // Arcs as <path>s (not dash tricks) so they render the same everywhere, including Figma imports.
  const pt = (deg) => { const a = (deg - 90) * Math.PI / 180; return [cx + r * Math.cos(a), cx + r * Math.sin(a)]; };
  const gapDeg = (gap / C) * 360;
  const arc = (from, to, color) => {
    const a0 = ((from - 1) / L) * 360; const a1 = (to / L) * 360 - gapDeg;
    if (a1 <= a0) return '';
    const [x0, y0] = pt(a0); const [x1, y1] = pt(a1);
    return `<path d="M${x0.toFixed(2)} ${y0.toFixed(2)} A${r} ${r} 0 ${a1 - a0 > 180 ? 1 : 0} 1 ${x1.toFixed(2)} ${y1.toFixed(2)}" fill="none" stroke="${color}" stroke-width="${stroke}"/>`;
  };
  const day = Math.min(c.day, L);
  const ang = ((day - 0.5) / L) * 2 * Math.PI - Math.PI / 2;
  const mx = cx + r * Math.cos(ang); const my = cx + r * Math.sin(ang);
  const ticks = size < 140 ? '' : Array.from({ length: L }, (_, i) => {
    const a = (i / L) * 2 * Math.PI - Math.PI / 2; const r1 = r - stroke / 2 - 4; const r2 = r1 - (i % 7 === 0 ? 5 : 2.5);
    return `<line x1="${cx + r1 * Math.cos(a)}" y1="${cx + r1 * Math.sin(a)}" x2="${cx + r2 * Math.cos(a)}" y2="${cx + r2 * Math.sin(a)}" stroke="rgba(28,28,34,.14)" stroke-width="1"/>`;
  }).join('');
  return `<svg class="e-ring-svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}" aria-hidden="true">
    <circle cx="${cx}" cy="${cx}" r="${r}" fill="none" stroke="rgba(28,28,34,.05)" stroke-width="${stroke}"/>
    ${c.ranges.map((x) => arc(x.from, x.to, PHASES[x.phase].color)).join('')}
    ${ticks}
    <circle cx="${mx}" cy="${my}" r="${stroke / 2 + 3}" fill="#fff" stroke="#1C1C22" stroke-width="2"/>
    <circle cx="${mx}" cy="${my}" r="${stroke / 2 - 4}" fill="${PHASES[c.phase].color}"/>
  </svg>`;
}
