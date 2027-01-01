// Calendar, modelled on Apple Calendar (macOS): Day / Week / Month / Year, calendar list sidebar with mini month,
// double-click or drag to create, drag to move, drag the bottom edge to resize, click to select, double-click for the
// info popover (autosaves), right-click menu, Delete key + ⌘Z, reminders (to-dos) in the all-day row.
import { html, raw, render, iso, today, parseDate, addDays, startOfWeek, MONTHS, toast, modal, field, input, select, confirmBox, lucide } from '../ui.js';
import { byScore } from './a-lib.js';
import { calColor, evStart, evEnd, evDays, localTs, CAL_TOKENS } from './b-cal.js';
import { openPop, closePop, repositionPop, popFor, showMenu, closeMenu, blockRange, tShort, dLong } from './b-cal-pop.js';

const PX = 44; // px per hour
const SNAP = 15; // minutes
const WEEK_BUFFER = 14; // two weeks of dates on each side of the visible week
const WEEK_DAYS = 7;
const WEEK_TOTAL = WEEK_BUFFER * 2 + WEEK_DAYS;
const DOW3 = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const APPLE_COLORS = [['#FF3B30', 'Red'], ['#FF9500', 'Orange'], ['#FFCC00', 'Yellow'], ['#34C759', 'Green'], ['#007AFF', 'Blue'], ['#AF52DE', 'Purple'], ['#A2845E', 'Brown']];
const S = { sel: null, scroll: null, side: null, mini: null, undo: null, slot: null };

const minsOf = (d) => d.getHours() * 60 + d.getMinutes();
const snap = (m) => Math.round(m / SNAP) * SNAP;
const hourLabel = (h) => (h === 0 ? '12 AM' : h === 12 ? 'Noon' : h < 12 ? `${h} AM` : `${h - 12} PM`);
const isWeekend = (d) => { const k = parseDate(d).getDay(); return k === 0 || k === 6; };
const atMin = (date, m) => { const d = parseDate(date); d.setMinutes(m); return d; };
const clock = raw('<svg class="clk" width="10" height="10" viewBox="0 0 10 10" fill="none" stroke="currentColor" stroke-width="1.1"><circle cx="5" cy="5" r="4.2"/><path d="M5 2.6V5l1.6 1" stroke-linecap="round"/></svg>');
const sideIc = lucide('panel-left', 17, 1.6);

/** Side-by-side columns for overlapping timed events of one day. */
function layoutDay(events, day) {
  const items = events.map((e) => {
    const s = evStart(e), en = evEnd(e);
    const a = iso(s) === day ? minsOf(s) : 0;
    let b = iso(en) === day ? minsOf(en) : 24 * 60;
    if (b - a < 15) b = Math.min(24 * 60, a + 15);
    return { e, a, b };
  }).sort((x, y) => x.a - y.a || y.b - x.b);
  let cluster = [], end = -1;
  const flush = () => {
    const cols = [];
    for (const it of cluster) { let c = cols.findIndex((last) => last <= it.a); if (c < 0) { c = cols.length; cols.push(0); } cols[c] = it.b; it.col = c; }
    cluster.forEach((it) => { it.ncol = cols.length; });
  };
  for (const it of items) { if (cluster.length && it.a >= end) { flush(); cluster = []; end = -1; } cluster.push(it); end = Math.max(end, it.b); }
  if (cluster.length) flush();
  return items;
}

/** Lay out all-day events once across their visible dates, and give overlapping items separate rows. */
export function layoutAllDay(days, byDay, remByDay) {
  const spans = new Map();
  days.forEach((d, i) => {
    for (const e of (byDay[d] || []).filter((e) => e.all_day)) {
      const key = `${e.id}:${e._occ || ''}`;
      if (!spans.has(key)) spans.set(key, { e, first: i, last: i });
      else spans.get(key).last = i;
    }
  });
  const lanes = [];
  function reserve(first, last) {
    let row = lanes.findIndex((used) => used.every((x) => x.last < first || x.first > last));
    if (row === -1) { row = lanes.length; lanes.push([]); }
    lanes[row].push({ first, last });
    return row;
  }
  const bars = [...spans.values()].sort((a, b) => a.first - b.first || b.last - a.last)
    .map((span) => ({ ...span, row: reserve(span.first, span.last) }));
  const reminders = days.flatMap((d, i) => (remByDay[d] || []).map((t) => ({ t, day: i, row: reserve(i, i) })));
  return { bars, reminders, rows: Math.max(1, lanes.length) };
}

/** Expand Mel OS repeating events (daily/weekly/monthly/yearly) into occurrences inside [from, to] (ISO dates). */
function expand(events, from, to) {
  const out = [];
  for (const e of events) {
    if (!e.start) continue;
    if (!e.repeat) { out.push(e); continue; }
    const s = evStart(e), dur = +evEnd(e) - +s;
    const stepDays = e.repeat === 'daily' ? 1 : e.repeat === 'weekly' ? 7 : 0;
    let k = 0;
    if (stepDays) k = Math.max(0, Math.floor((+parseDate(from) - +s) / (stepDays * 864e5)) - 1);
    for (let guard = 0; guard < 500; guard++, k++) {
      const c = new Date(s);
      if (stepDays) c.setDate(c.getDate() + k * stepDays);
      else if (e.repeat === 'monthly') c.setMonth(c.getMonth() + k);
      else if (e.repeat === 'yearly') c.setFullYear(c.getFullYear() + k);
      else break;
      if (iso(c) > to) break;
      const ce = new Date(+c + dur);
      if (iso(ce) >= from) out.push({ ...e, start: c.toISOString(), end: ce.toISOString(), _occ: iso(c) });
    }
  }
  return out;
}

export default {
  title: 'Calendar',
  manualRefresh: true,
  async render(el, ctx) {
    const { db, query, navigate } = ctx;
    const narrow = () => innerWidth < 760;
    const view = ['day', 'week', 'month', 'year'].includes(query.get('view')) ? query.get('view') : (narrow() ? 'day' : 'week');
    let anchor = /^\d{4}-\d{2}-\d{2}$/.test(query.get('date') || '') ? query.get('date') : today();
    const go = (v = view, d = anchor) => navigate(`calendar?view=${v}&date=${d}`);
    if (S.side === null) S.side = !narrow() && (await db.setting('calendar.sidebar', true)) !== false;
    if (!S.mini || query.get('date')) S.mini = anchor.slice(0, 7);

    let cals = [], events = [], todos = [], hidden = new Set();
    async function load() {
      const [c, e, t, h] = await Promise.all([db.list('calendars', { order: 'created_at' }), db.list('events', { order: 'start' }), db.list('todos'), db.setting('calendar.hidden', [])]);
      cals = c; events = e; todos = t; hidden = new Set(h || []);
    }
    await load();
    const calByKey = () => Object.fromEntries(cals.map((c) => [c.key, c]));
    const dotOf = (e) => calColor(calByKey()[e.calendar]?.color).dot;
    const defaultCal = () => cals.find((c) => c.key === 'personal' && !hidden.has(c.key))?.key || cals.find((c) => !hidden.has(c.key))?.key || cals[0]?.key || 'personal';
    const roEv = (e) => String(e.caldav_uid || '').includes('#');

    /* ---------- range ---------- */
    const A = parseDate(anchor), t0 = today();
    let days = [], from, to, prev, next, title;
    let weekOffset = WEEK_BUFFER, weekShown = WEEK_DAYS, weekWidth = 0;
    let weekScroll = null, weekObserver = null, weekTimer = null;
    let lastHorizontalWheel = -Infinity, wheelRemainder = 0;
    let weekFocus = anchor, htmlDragging = false;

    function setWeekRange(first) {
      const base = addDays(parseDate(first), -WEEK_BUFFER);
      days = Array.from({ length: WEEK_TOTAL }, (_, i) => iso(addDays(base, i)));
      from = days[0]; to = days[days.length - 1];
      weekOffset = WEEK_BUFFER;
      updateWeekRange();
    }
    function visibleWeekDays() {
      // Account for partially visible days without treating the buffer as visible.
      return days.slice(Math.floor(weekOffset + .001), Math.ceil(weekOffset + weekShown - .001));
    }
    function updateWeekRange() {
      const shown = visibleWeekDays();
      const s = parseDate(shown[0]), e = parseDate(shown[shown.length - 1]);
      weekFocus = days[Math.min(days.length - 1, Math.round(weekOffset))];
      prev = iso(addDays(parseDate(weekFocus), -WEEK_DAYS));
      next = iso(addDays(parseDate(weekFocus), WEEK_DAYS));
      title = s.getFullYear() !== e.getFullYear()
        ? html`<b>${MONTHS[s.getMonth()].slice(0, 3)} ${s.getFullYear()} – ${MONTHS[e.getMonth()].slice(0, 3)} ${e.getFullYear()}</b>`
        : s.getMonth() === e.getMonth() ? html`<b>${MONTHS[s.getMonth()]}</b> ${s.getFullYear()}`
        : html`<b>${MONTHS[s.getMonth()].slice(0, 3)} – ${MONTHS[e.getMonth()].slice(0, 3)}</b> ${e.getFullYear()}`;
    }
    const focusDate = () => view === 'week' ? (visibleWeekDays().includes(anchor) ? anchor : weekFocus) : anchor;
    const goRange = (d) => view === 'week' ? navigate(`calendar?view=week&date=${d}&start=${d}`) : go(view, d);
    function rememberWeek() {
      // Replace the URL without navigating or refetching data during a gesture.
      if (location.hash.startsWith('#/calendar')) history.replaceState(history.state, '', `#/calendar?view=week&date=${anchor}&start=${weekFocus}`);
    }
    if (view === 'day') {
      days = [anchor]; from = to = anchor; prev = iso(addDays(A, -1)); next = iso(addDays(A, 1));
      title = narrow() ? html`<b>${MONTHS[A.getMonth()]}</b> ${A.getFullYear()}`
        : html`<b>${MONTHS[A.getMonth()]} ${A.getDate()},</b> ${A.getFullYear()}<small>${A.toLocaleDateString('en-CA', { weekday: 'long' })}</small>`;
    } else if (view === 'week') {
      const start = query.get('start');
      setWeekRange(/^\d{4}-\d{2}-\d{2}$/.test(start || '') ? start : iso(startOfWeek(A)));
    } else if (view === 'month') {
      const first = new Date(A.getFullYear(), A.getMonth(), 1), last = new Date(A.getFullYear(), A.getMonth() + 1, 0);
      const s = startOfWeek(first); const n = Math.ceil((((first.getDay() + 6) % 7) + last.getDate()) / 7) * 7;
      days = [...Array(n)].map((_, i) => iso(addDays(s, i))); from = days[0]; to = days[n - 1];
      prev = iso(new Date(A.getFullYear(), A.getMonth() - 1, 1)); next = iso(new Date(A.getFullYear(), A.getMonth() + 1, 1));
      title = html`<b>${MONTHS[A.getMonth()]}</b> ${A.getFullYear()}`;
    } else {
      from = `${A.getFullYear()}-01-01`; to = `${A.getFullYear()}-12-31`;
      prev = `${A.getFullYear() - 1}-${anchor.slice(5)}`; next = `${A.getFullYear() + 1}-${anchor.slice(5)}`;
      title = html`<b>${A.getFullYear()}</b>`;
    }

    let byDay = {}, remByDay = {};
    function index() {
      const mf = S.mini + '-01', mt = iso(new Date(+S.mini.slice(0, 4), +S.mini.slice(5, 7), 0));
      const lo = from < mf ? from : mf, hi = to > mt ? to : mt;
      byDay = {}; remByDay = {};
      for (const e of expand(events.filter((e) => !hidden.has(e.calendar)), lo, hi)) for (const d of evDays(e)) (byDay[d] ||= []).push(e);
      for (const t of todos) if (t.due_date && (!t.done || (t.done_at && iso(new Date(t.done_at)) === t.due_date))) (remByDay[t.due_date] ||= []).push(t);
    }

    /* ---------- pieces ---------- */
    const selCls = (e) => (S.sel === e.id ? 'sel' : '');
    const remItem = (t, cls = 'acal-rem') => html`<div class="${cls} ${t.done ? 'done' : ''}" data-rem="${t.id}"><button class="rc" data-act="remdone" data-id="${t.id}" aria-label="Complete"></button><span class="truncate">${t.title}</span></div>`;

    function mini(ym, { big = false, nav = false, heat = false } = {}) {
      const y = +ym.slice(0, 4), m = +ym.slice(5, 7) - 1;
      const first = new Date(y, m, 1), s = startOfWeek(first);
      const cells = [...Array(42)].map((_, i) => iso(addDays(s, i)));
      const isCur = y === new Date().getFullYear() && m === new Date().getMonth();
      return html`<div class="mini ${big ? 'big' : ''}">
        <div class="mh">${big ? html`<button class="mt ${isCur ? 'cur' : ''}" data-act="gomonth" data-d="${iso(first)}">${MONTHS[m]}</button>` : html`<b>${MONTHS[m]} ${y}</b>`}
          ${nav ? html`<span><button data-act="mini" data-n="-1" aria-label="Previous month">${lucide('chevron-left', 13)}</button><button data-act="mini" data-n="1" aria-label="Next month">${lucide('chevron-right', 13)}</button></span>` : ''}</div>
        <div class="mg">${['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((d) => html`<span class="wd">${d}</span>`)}
          ${cells.map((d) => {
            const out = +d.slice(5, 7) - 1 !== m;
            const n = heat && !out ? (byDay[d] || []).length : 0; // only shade the month's own days
            return html`<button class="md ${out ? 'out' : ''} ${d === t0 ? 'today' : ''} ${!big && d === focusDate() ? 'cur' : ''} ${n ? 'h' + Math.min(4, n) : ''}" data-act="goday" data-d="${d}" ${out && big ? raw('tabindex="-1"') : ''}>${out && big ? '' : +d.slice(8)}</button>`;
          })}</div></div>`;
    }

    function sidebar() {
      const unscheduled = todos.filter((t) => !t.done && !t.event_id).sort(byScore); // most urgent first
      return html`<aside class="acal-side">
        <div class="sec"><div class="sh"><span>Calendars</span><button data-act="newcal" title="New calendar" aria-label="New calendar">${lucide('plus', 13)}</button></div>
          ${cals.map((c) => html`<div class="calrow ${hidden.has(c.key) ? 'off' : ''}" data-cal="${c.key}"><button class="cb" data-act="togglecal" data-key="${c.key}" style="--ev:${calColor(c.color).dot}" aria-label="Show ${c.name}"></button><span class="truncate">${c.name}</span></div>`)}
        </div>
        <div class="sec"><div class="sh"><span>Unscheduled to-dos</span><span class="ct">${unscheduled.length || ''}</span></div>
          ${unscheduled.slice(0, 14).map((t) => html`<div class="utodo" draggable="true" data-todo="${t.id}" title="Drag onto the calendar to time-block"><i></i><span class="truncate">${t.title}</span></div>`)}
          ${unscheduled.length ? html`<p class="hint">Drag onto the calendar to time-block</p>` : html`<p class="hint">Nothing waiting</p>`}
        </div>
        <div class="sec mini-wrap">${mini(S.mini, { nav: true })}</div>
      </aside>`;
    }

    function timedEvent({ e, a, b, col, ncol }) {
      const top = (a / 60) * PX, h = Math.max(14, ((b - a) / 60) * PX - 2);
      const short = b - a <= 30, s = evStart(e), en = evEnd(e);
      const pos = `left:calc(${(100 / ncol) * col}% + 1px);width:calc(${100 / ncol}% - 3px);--ev:${dotOf(e)}`;
      const travel = e.travel_minutes ? html`<div class="acal-travel" style="top:${top - (e.travel_minutes / 60) * PX}px;height:${(e.travel_minutes / 60) * PX}px;${pos}"><span>travel time</span></div>` : '';
      return html`${travel}<div class="acal-ev ${selCls(e)} ${short ? 'short' : ''} ${roEv(e) ? 'ro' : ''}" data-ev="${e.id}" data-occ="${e._occ || ''}"
        style="top:${top}px;height:${h}px;${pos}">
        ${short ? html`<div class="one"><span class="tt">${e.title}</span><span class="tm">${tShort(s)}</span></div>`
          : html`<div class="tt">${e.title}</div><div class="tm">${clock}<span>${blockRange(s, en)}</span></div>${e.location && h > 58 ? html`<div class="tm loc">${e.location}</div>` : ''}`}
        ${roEv(e) ? '' : html`<i class="grip"></i>`}</div>`;
    }

    function weekStrip() {
      const s = startOfWeek(A);
      return html`<div class="acal-strip">${[...Array(7)].map((_, i) => { const d = iso(addDays(s, i)); const x = parseDate(d);
        return html`<button class="${d === anchor ? 'cur' : ''} ${d === t0 ? 'today' : ''}" data-act="goday" data-d="${d}"><span>${'MTWTFSS'[i]}</span><b>${x.getDate()}</b>${(byDay[d] || []).length ? html`<i></i>` : ''}</button>`; })}</div>`;
    }

    function allDayBand() {
      const { bars, reminders, rows } = layoutAllDay(days, byDay, remByDay);
      return html`<div class="acal-ad" style="--ad-rows:${rows}">
        <div class="g">all-day</div>
        ${days.map((d, i) => html`<div class="adc ${isWeekend(d) ? 'we' : ''}" data-date="${d}" style="grid-column:${i + 2}"></div>`)}
        ${bars.map(({ e, first, last, row }) => html`<div class="acal-adev ${selCls(e)}" draggable="${!roEv(e)}" data-ev="${e.id}" data-occ="${e._occ || ''}" data-date="${days[first]}"
          style="grid-column:${first + 2}/${last + 3};grid-row:${row + 1};--ev:${dotOf(e)}"><span class="adlabel"><span class="truncate">${e.title}</span></span></div>`)}
        ${reminders.map(({ t, day, row }) => html`<div class="acal-ad-rem" style="grid-column:${day + 2};grid-row:${row + 1}">${remItem(t)}</div>`)}
      </div>`;
    }

    function timeGrid() {
      const now = new Date(), nowM = minsOf(now);
      const nowDate = iso(now), showNow = days.includes(nowDate);
      const header = html`<div class="acal-dh"><div class="g"></div>${days.map((d) => { const x = parseDate(d); return html`<div class="dh ${d === t0 ? 'today' : ''} ${isWeekend(d) ? 'we' : ''}" data-act="goday" data-d="${d}">
          ${view === 'day' ? html`<span class="dw">${x.toLocaleDateString('en-CA', { weekday: 'long' })}</span>` : html`<span class="dw">${DOW3[x.getDay()]}</span><span class="dn">${x.getDate()}</span>`}</div>`; })}</div>
        ${allDayBand()}`;
      const body = html`<div class="acal-body" style="height:${24 * PX}px">
          <div class="g times">${[...Array(24)].map((_, h) => html`<span class="${showNow && Math.abs(nowM - h * 60) < 12 ? 'hide' : ''}" style="top:${h * PX}px">${h ? hourLabel(h) : ''}</span>`)}
            ${showNow ? html`<span class="nowlbl" title="Current time: ${tShort(now)}" style="top:${(nowM / 60) * PX}px">${now.getHours() % 12 || 12}:${String(now.getMinutes()).padStart(2, '0')}</span>` : ''}</div>
          ${days.map((d) => html`<div class="acal-col ${isWeekend(d) ? 'we' : ''} ${d === t0 ? 'today' : ''}" data-date="${d}">
            ${layoutDay((byDay[d] || []).filter((e) => !e.all_day), d).map(timedEvent)}
            ${showNow ? html`<div class="nowline ${d === nowDate ? 'active' : ''}" style="top:${(nowM / 60) * PX}px" aria-hidden="true"></div>` : ''}</div>`)}
        </div>`;
      return html`<div class="acal-grid ${view}" style="--n:${days.length}">
        ${view === 'week'
          ? html`<div class="acal-scroll acal-week-scroll"><div class="acal-week-pin">${header}</div>${body}</div>`
          : html`${narrow() ? weekStrip() : ''}${header}<div class="acal-scroll">${body}</div>`}
      </div>`;
    }

    function dayList(d) {
      const list = (byDay[d] || []).slice().sort((p, q) => (q.all_day ? 1 : 0) - (p.all_day ? 1 : 0) || +evStart(p) - +evStart(q));
      return html`<div class="acal-list"><div class="lh">${dLong(parseDate(d))}</div>
        ${list.length || (remByDay[d] || []).length ? '' : html`<p class="hint">No events</p>`}
        ${list.map((e) => html`<div class="li" data-ev="${e.id}" data-occ="${e._occ || ''}" style="--ev:${dotOf(e)}"><i></i><span class="truncate">${e.title}</span><span class="h">${e.all_day ? 'all-day' : blockRange(evStart(e), evEnd(e))}</span></div>`)}
        ${(remByDay[d] || []).map((t) => remItem(t, 'li rem'))}</div>`;
    }

    function monthGrid() {
      const weeks = days.length / 7, max = weeks > 5 ? 3 : 4;
      const m = A.getMonth();
      return html`<div class="acal-month ${narrow() ? 'compact' : ''}" style="--weeks:${weeks}">
        <div class="mdow">${['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((d) => html`<span>${d}</span>`)}</div>
        <div class="mbody">${days.map((d) => {
          const x = parseDate(d), list = (byDay[d] || []).slice().sort((p, q) => (q.all_day ? 1 : 0) - (p.all_day ? 1 : 0) || +evStart(p) - +evStart(q));
          const items = [...list.map((e) => ['e', e]), ...(remByDay[d] || []).map((t) => ['r', t])];
          const shown = items.length > max + 1 ? items.slice(0, max) : items;
          return html`<div class="mc ${x.getMonth() !== m ? 'out' : ''} ${d === t0 ? 'today' : ''} ${isWeekend(d) ? 'we' : ''} ${narrow() && d === anchor ? 'cur' : ''}" data-date="${d}">
            <div class="mn"><span data-act="goday" data-d="${d}">${x.getDate() === 1 ? `${MONTHS[x.getMonth()].slice(0, 3)} 1` : x.getDate()}</span></div>
            ${narrow() ? html`<div class="dots">${items.slice(0, 4).map(([k, v]) => html`<i style="background:${k === 'e' ? dotOf(v) : '#F19A37'}"></i>`)}</div>`
              : html`${shown.map(([k, v]) => k === 'r' ? remItem(v, 'mev rem')
                : v.all_day ? html`<div class="mev ad ${selCls(v)}" draggable="true" data-ev="${v.id}" data-occ="${v._occ || ''}" style="--ev:${dotOf(v)}"><span class="truncate">${v.title}</span></div>`
                : html`<div class="mev ${selCls(v)}" draggable="true" data-ev="${v.id}" data-occ="${v._occ || ''}" style="--ev:${dotOf(v)}"><i></i><span class="truncate">${v.title}</span><span class="h">${tShort(evStart(v))}</span></div>`)}
              ${items.length > shown.length ? html`<button class="more" data-act="goday" data-d="${d}">${items.length - shown.length} more</button>` : ''}`}
          </div>`;
        })}</div>
        ${narrow() ? dayList(anchor) : ''}
      </div>`;
    }

    function yearGrid() {
      const y = A.getFullYear();
      return html`<div class="acal-year">${[...Array(12)].map((_, m) => mini(`${y}-${String(m + 1).padStart(2, '0')}`, { big: true, heat: true }))}</div>`;
    }

    function dayInfo() {
      const e = S.sel && events.find((x) => x.id === S.sel);
      return html`<aside class="acal-dayinfo">${mini(S.mini, { nav: true })}
        ${e ? html`<div class="info"><div class="it" style="--ev:${dotOf(e)}"><i></i><span>${e.title}</span></div>
          <p>${e.all_day ? 'all-day' : blockRange(evStart(e), evEnd(e))}${e.location ? html`<br>${e.location}` : ''}</p>
          ${e.notes ? html`<p class="nt">${e.notes}</p>` : ''}<button class="btn btn-sm" data-act="info">Edit</button></div>`
          : html`<p class="hint">Select an event to see its details</p>`}</aside>`;
    }

    function page() {
      index();
      const body = view === 'month' ? monthGrid() : view === 'year' ? yearGrid() : timeGrid();
      const info = view === 'day' && !narrow();
      return html`<div class="pg-calendar acal ${S.side ? 'side-on' : ''}">
        <div class="acal-tb">
          <div class="l"><button class="tb-ic" data-act="side" title="Calendars" aria-label="Show calendar list">${sideIc}</button>
            <button class="tb-ic plus" data-act="new" title="New event" aria-label="New event">${lucide('plus', 17)}</button></div>
          <div class="acal-seg">${[['day', 'Day'], ['week', 'Week'], ['month', 'Month'], ['year', 'Year']].map(([v, l]) => html`<button class="${v === view ? 'on' : ''}" data-act="view" data-v="${v}">${l}</button>`)}</div>
          <div class="r"></div>
        </div>
        <div class="acal-win">
          ${S.side ? sidebar() : ''}
          <section class="acal-main">
            <header class="acal-head"><h1>${title}</h1>
              <div class="acal-nav"><button data-act="prev" aria-label="Previous">${lucide('chevron-left', 14)}</button><button data-act="today">Today</button><button data-act="next" aria-label="Next">${lucide('chevron-right', 14)}</button></div></header>
            <div class="acal-content ${info ? 'with-info' : ''}">${body}${info ? dayInfo() : ''}</div>
          </section>
        </div>
      </div>`;
    }

    /* ---------- draw ---------- */
    function refreshWeekDisplay() {
      updateWeekRange();
      const h = el.querySelector('.acal-head h1');
      if (h && h.innerHTML !== String(title)) h.innerHTML = String(title);
      weekScroll?.classList.toggle('show-now', visibleWeekDays().includes(today()));
    }
    function resizeWeek() {
      if (!weekScroll?.isConnected) return;
      const gutter = weekScroll.querySelector('.times').offsetWidth;
      const available = weekScroll.clientWidth - gutter;
      if (available <= 0) return;
      const width = Math.max(narrow() ? 84 : 1, available / WEEK_DAYS);
      const shown = available / width;
      if (Math.abs(width - weekWidth) < .01) {
        if (Math.abs(shown - weekShown) >= .001) { weekShown = shown; refreshWeekDisplay(); }
        return;
      }
      weekWidth = width;
      weekShown = shown;
      weekScroll.style.setProperty('--week-day', `${width}px`);
      // Give WebKit and Chromium a real pixel-sized scroll track, even when
      // the calendar is inside nested flex layouts.
      weekScroll.style.setProperty('--week-track-width', `${gutter + WEEK_TOTAL * width}px`);
      weekScroll.scrollLeft = weekOffset * width;
      refreshWeekDisplay();
    }
    function settleWeek() {
      weekTimer = null;
      if (!weekScroll?.isConnected) return;
      if (drag || htmlDragging || popFor()) { weekTimer = setTimeout(settleWeek, 180); return; }
      anchor = weekFocus;
      rememberWeek();
      // Keep plenty of room for the next swipe. Rebase only after scrolling ends,
      // retaining the fractional day position and the vertical time position.
      if (weekOffset < 7 || weekOffset > WEEK_TOTAL - weekShown - 7) {
        const i = Math.round(weekOffset), fraction = weekOffset - i;
        setWeekRange(days[i]);
        weekOffset += fraction;
        updateWeekRange();
        draw();
      }
      // The mini month follows the visible dates after a horizontal swipe.
      const ym = weekFocus.slice(0, 7);
      if (S.mini !== ym) { S.mini = ym; index(); }
      const miniWrap = el.querySelector('.acal-side .mini-wrap');
      if (miniWrap) miniWrap.innerHTML = String(mini(S.mini, { nav: true }));
    }
    function onWeekScroll() {
      if (!weekWidth || !weekScroll?.isConnected) return;
      const offset = Math.max(0, weekScroll.scrollLeft / weekWidth);
      if (Math.abs(offset - weekOffset) < .01) return; // vertical scroll only
      weekOffset = offset;
      refreshWeekDisplay();
      closeMenu();
      if (popFor()) closePop();
      clearTimeout(weekTimer);
      weekTimer = setTimeout(settleWeek, 180);
    }
    function onWeekWheel(e) {
      if (!weekScroll?.isConnected || !weekWidth || e.defaultPrevented || e.ctrlKey || e.metaKey || drag || htmlDragging) return;
      // Mac trackpads emit wheel events (including momentum), not touch events.
      // Handle the horizontal component ourselves, before the browser can
      // interpret the gesture as back/forward navigation. Leave vertical
      // scrolling and pinch-to-zoom to the browser.
      const mode = e.deltaMode;
      const unit = mode === 1 ? 16 : mode === 2 ? weekWidth * WEEK_DAYS : 1;
      let dx = e.deltaX * unit, dy = e.deltaY * unit;
      if (e.shiftKey && !dx) { dx = dy; dy = 0; }
      const now = performance.now(), continuing = now - lastHorizontalWheel < 160;
      if (!dx || Math.abs(dx) <= Math.abs(dy) * (continuing ? .25 : 1)) return;
      if (!e.cancelable) return; // avoid double movement if native scrolling already took over
      const max = Math.max(0, weekScroll.scrollWidth - weekScroll.clientWidth);
      if (!max) return;
      e.preventDefault();
      if (!continuing) wheelRemainder = 0;
      lastHorizontalWheel = now;
      // Preserve sub-pixel deltas on browsers that round scrollLeft. The OS
      // already supplies inertia, so apply each delta directly rather than
      // animating a new week jump on every event.
      const target = Math.max(0, Math.min(max, weekScroll.scrollLeft + dx + wheelRemainder));
      weekScroll.scrollLeft = target;
      wheelRemainder = Math.max(-1, Math.min(1, target - weekScroll.scrollLeft));
      onWeekScroll();
      // A momentum event at the edge may not change scrollLeft; still postpone
      // rebasing until the gesture has actually ended.
      if (weekTimer) { clearTimeout(weekTimer); weekTimer = setTimeout(settleWeek, 180); }
    }
    function detachWeek() {
      clearTimeout(weekTimer); weekTimer = null;
      weekObserver?.disconnect(); weekObserver = null;
      weekScroll?.removeEventListener('scroll', onWeekScroll);
      weekScroll?.removeEventListener('wheel', onWeekWheel);
      weekScroll = null; weekWidth = 0;
      lastHorizontalWheel = -Infinity; wheelRemainder = 0;
    }
    function draw() {
      const sc = el.querySelector('.acal-scroll'); if (sc && S.scroll != null) S.scroll = sc.scrollTop;
      detachWeek();
      render(el, page());
      const s2 = el.querySelector('.acal-scroll');
      if (s2) {
        if (view === 'week') {
          weekScroll = s2;
          resizeWeek();
          weekScroll.addEventListener('scroll', onWeekScroll, { passive: true });
          weekScroll.addEventListener('wheel', onWeekWheel, { passive: false });
          weekObserver = new ResizeObserver(resizeWeek);
          weekObserver.observe(weekScroll);
        }
        if (S.scroll == null) { const now = new Date(); S.scroll = (view === 'week' ? visibleWeekDays() : days).includes(t0) ? Math.max(0, (now.getHours() - 2) * PX) : 7.5 * PX; }
        s2.scrollTop = S.scroll;
      }
      repositionPop();
    }
    function goToday() {
      S.scroll = null;
      if (view !== 'week') return anchor === today() ? draw() : go(view, today());
      closePop(); closeMenu();
      anchor = today();
      S.mini = anchor.slice(0, 7);
      setWeekRange(iso(startOfWeek(parseDate(anchor))));
      rememberWeek(); draw();
    }
    async function reload() { await load(); draw(); }

    /* ---------- selection & popovers ---------- */
    function select(id) {
      S.sel = id;
      el.querySelectorAll('.sel').forEach((x) => x.classList.remove('sel'));
      if (id) el.querySelectorAll(`[data-ev="${id}"]`).forEach((x) => x.classList.add('sel'));
      const info = el.querySelector('.acal-dayinfo');
      if (info) { const tmp = document.createElement('div'); tmp.innerHTML = String(dayInfo()); info.replaceWith(tmp.firstElementChild); }
    }
    function findEl(id, occ) {
      const all = [...el.querySelectorAll(`[data-ev="${id}"]`)];
      const exact = all.filter((x) => x.dataset.occ === (occ || ''));
      const candidates = exact.length ? exact : all;
      if (weekScroll) {
        const r = weekScroll.getBoundingClientRect(), left = r.left + weekScroll.querySelector('.times').offsetWidth;
        const visible = candidates.find((x) => {
          const b = x.getBoundingClientRect();
          return b.right > left && b.left < r.left + weekScroll.clientWidth;
        });
        if (visible) return visible;
      }
      return candidates[0];
    }

    function openEvent(id, occ = '', isNew = false) {
      const master = events.find((x) => x.id === id); if (!master) return;
      let occRec = occ ? expand([master], occ, occ).find((x) => x._occ === occ) : null;
      select(id);
      openPop({
        kind: 'event', rec: occRec || master, isNew, cals,
        anchor: () => findEl(id, occRec?._occ),
        save: async (kind, rid, patch) => {
          if (kind === 'reminder') { await db.update('todos', rid, patch); return reload(); }
          const m = events.find((x) => x.id === rid); if (!m) return;
          if (occRec && (patch.start || patch.end)) { // editing one occurrence's time shifts the whole series
            const ds = +new Date(patch.start || occRec.start) - +new Date(occRec.start), de = +new Date(patch.end || occRec.end) - +new Date(occRec.end);
            occRec = { ...occRec, start: patch.start || occRec.start, end: patch.end || occRec.end, _occ: iso(new Date(patch.start || occRec.start)) };
            patch = { ...patch, start: new Date(+evStart(m) + ds).toISOString(), end: new Date(+evEnd(m) + de).toISOString() };
          }
          await db.update('events', rid, patch);
          if (m.todo_id && (patch.start || patch.end)) await db.update('todos', m.todo_id, { scheduled_start: patch.start || m.start, scheduled_end: patch.end || m.end }).catch(() => {});
          await reload();
        },
        switchKind,
      });
    }

    function openReminder(id, isNew = false) {
      const t = todos.find((x) => x.id === id); if (!t) return;
      openPop({
        kind: 'reminder', rec: t, isNew, cals,
        anchor: () => el.querySelector(`[data-rem="${id}"]`),
        save: async (kind, rid, patch) => { await db.update(kind === 'reminder' ? 'todos' : 'events', rid, patch); await reload(); },
        switchKind,
      });
    }

    /** New items only: flip between an event and a reminder (to-do), like Apple's Event | Reminder toggle. */
    async function switchKind(kind, ttl) {
      const cur = popFor();
      if (kind === 'reminder') {
        const ev = events.find((x) => x.id === cur.id);
        await db.remove('events', cur.id);
        const t = await db.insert('todos', { title: ttl || 'New Reminder', due_date: ev ? iso(evStart(ev)) : anchor, priority: 2, bucket: 'next', done: false });
        S.sel = null; await reload(); return t;
      }
      const t = todos.find((x) => x.id === cur.id);
      await db.remove('todos', cur.id);
      const slot = S.slot || { date: t?.due_date || anchor, a: 9 * 60, b: 10 * 60, allDay: false };
      const ev = await db.insert('events', newEventObj(slot, ttl));
      S.sel = ev.id; await reload(); return ev;
    }

    function newEventObj({ date, a, b, allDay, endDate }, ttl) {
      return allDay
        ? { title: ttl || 'New Event', start: localTs(date), end: localTs(endDate || date), all_day: true, calendar: defaultCal(), invitees: [] }
        : { title: ttl || 'New Event', start: atMin(date, a).toISOString(), end: atMin(date, b).toISOString(), all_day: false, calendar: defaultCal(), invitees: [] };
    }

    async function createEvent(slot) {
      closePop();
      S.slot = slot;
      const ev = await db.insert('events', newEventObj(slot));
      S.sel = ev.id;
      await reload();
      openEvent(ev.id, '', true);
    }

    async function deleteEvent(id) {
      const ev = events.find((x) => x.id === id); if (!ev || roEv(ev)) return;
      if (ev.repeat && !(await confirmBox(`“${ev.title}” repeats. Delete all of its events?`))) return;
      if (ev.caldav_href && db.mode === 'supabase') {
        try { await db.fn('caldav-sync', { delete_hrefs: [ev.caldav_href] }); } catch (e) { toast('Could not delete in Apple Calendar: ' + e.message); return; }
      }
      closePop();
      await db.remove('events', id);
      if (ev.todo_id) await db.update('todos', ev.todo_id, { event_id: null, scheduled_start: null, scheduled_end: null }).catch(() => {});
      S.undo = ev; S.sel = null;
      toast(`Deleted “${ev.title}” · ⌘Z to undo`);
      await reload();
    }
    async function undo() {
      const ev = S.undo; if (!ev) return; S.undo = null;
      const { caldav_uid, caldav_href, etag, ...copy } = ev; // a restored Apple event is re-created in iCloud
      await db.insert('events', ev.caldav_href ? copy : ev);
      if (ev.todo_id) await db.update('todos', ev.todo_id, { event_id: ev.id, scheduled_start: ev.start, scheduled_end: ev.end }).catch(() => {});
      toast('Restored'); await reload();
    }
    async function duplicate(id) {
      const ev = events.find((x) => x.id === id); if (!ev) return;
      const { id: _i, created_at, updated_at, user_id, caldav_uid, caldav_href, etag, todo_id, ...copy } = ev;
      const n = await db.insert('events', copy); S.sel = n.id; await reload();
    }
    async function moveBy(id, dMin, dEnd = dMin) {
      const m = events.find((x) => x.id === id); if (!m || roEv(m)) return;
      const patch = { start: new Date(+evStart(m) + dMin * 60e3).toISOString(), end: new Date(+evEnd(m) + dEnd * 60e3).toISOString() };
      await db.update('events', id, patch);
      if (m.todo_id) await db.update('todos', m.todo_id, { scheduled_start: patch.start, scheduled_end: patch.end }).catch(() => {});
      await reload();
    }
    async function timeBlock(todoId, date, a, b, allDay = false) {
      const t = todos.find((x) => x.id === todoId); if (!t) return;
      if (t.event_id && events.some((e) => e.id === t.event_id)) { toast('Already on the calendar'); return; }
      const ev = await db.insert('events', { ...newEventObj({ date, a, b, allDay }, t.title), todo_id: t.id });
      await db.update('todos', t.id, { event_id: ev.id, scheduled_start: ev.start, scheduled_end: ev.end });
      S.sel = ev.id; toast(`Time-blocked “${t.title}”`); await reload();
    }

    function calendarModal(c) {
      const colors = [...APPLE_COLORS, ...CAL_TOKENS];
      modal({
        title: c ? 'Calendar info' : 'New calendar', submitLabel: c ? 'Save' : 'Add',
        body: html`${field('Name', input('name', c?.name || '', 'text', 'required placeholder="Work"'))}${field('Colour', select('color', colors, c?.color || '#007AFF'))}
          ${c?.caldav_url ? html`<p class="tiny muted">Synced from Apple Calendar</p>` : ''}`,
        danger: c ? { label: 'Delete calendar', onClick: async () => {
          const mine = events.filter((e) => e.calendar === c.key);
          if (!(await confirmBox(`Delete “${c.name}” and its ${mine.length} events?`))) return false;
          for (const e of mine) await db.remove('events', e.id);
          await db.remove('calendars', c.id); await reload();
        } } : null,
        onSubmit: async ({ name, color }) => {
          if (!name) return false;
          if (c) await db.update('calendars', c.id, { name, color });
          else {
            let key = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'cal';
            while (cals.some((x) => x.key === key)) key += '-2';
            await db.insert('calendars', { key, name, color });
          }
          await reload();
        },
      });
    }

    /* ---------- clicks ---------- */
    let suppressClick = false;
    async function onClick(e) {
      if (suppressClick) { suppressClick = false; return; }
      // phones: the calendar list is an overlay, so a tap outside it closes it (and does nothing else)
      if (narrow() && S.side && !e.target.closest('.acal-side, [data-act="side"]')) { S.side = false; return draw(); }
      const b = e.target.closest('[data-act]');
      if (b && el.contains(b)) {
        const a = b.dataset.act;
        if (a === 'view') return b.dataset.v === view ? undefined : go(b.dataset.v, focusDate());
        if (a === 'prev') return goRange(prev);
        if (a === 'next') return goRange(next);
        if (a === 'today') return goToday();
        if (a === 'goday') return go(narrow() && view === 'month' && b.closest('.mc') ? 'month' : 'day', b.dataset.d);
        if (a === 'gomonth') return go('month', b.dataset.d);
        if (a === 'mini') { const [y, m] = S.mini.split('-').map(Number); S.mini = iso(new Date(y, m - 1 + Number(b.dataset.n), 1)).slice(0, 7); return draw(); }
        if (a === 'side') { S.side = !S.side; if (!narrow()) db.setSetting('calendar.sidebar', S.side); return draw(); }
        if (a === 'new') {
          const now = new Date(); const date = view === 'month' || view === 'year' ? anchor : ((view === 'week' ? visibleWeekDays() : days).includes(t0) ? t0 : focusDate());
          const start = date === t0 ? Math.min(22 * 60, (now.getHours() + 1) * 60) : 9 * 60;
          return createEvent({ date, a: start, b: start + 60, allDay: false });
        }
        if (a === 'togglecal') {
          const k = b.dataset.key; hidden.has(k) ? hidden.delete(k) : hidden.add(k);
          await db.setSetting('calendar.hidden', [...hidden]); return draw();
        }
        if (a === 'newcal') return calendarModal(null);
        if (a === 'remdone') {
          const t = todos.find((x) => x.id === b.dataset.id);
          if (t) { await db.update('todos', t.id, { done: !t.done, done_at: t.done ? null : new Date().toISOString() }); await reload(); }
          return;
        }
        if (a === 'info' && S.sel) return openEvent(S.sel);
      }
      const ev = e.target.closest('[data-ev]');
      if (ev) { if (narrow() || ev.classList.contains('li')) openEvent(ev.dataset.ev, ev.dataset.occ); else select(ev.dataset.ev); return; }
      const rem = e.target.closest('[data-rem]');
      if (rem) { if (narrow()) openReminder(rem.dataset.rem); return; }
      if (narrow()) { const mc = e.target.closest('.mc'); if (mc) return go('month', mc.dataset.date); }
      if (e.target.closest('.acal-main') && !e.target.closest('.acal-dayinfo')) select(null);
    }

    function onDbl(e) {
      const ev = e.target.closest('[data-ev]'); if (ev) return openEvent(ev.dataset.ev, ev.dataset.occ);
      const rem = e.target.closest('[data-rem]'); if (rem) return openReminder(rem.dataset.rem);
      if (e.target.closest('button')) return;
      const col = e.target.closest('.acal-col');
      if (col) { const m = Math.max(0, Math.min(23 * 60, Math.floor(((e.clientY - col.getBoundingClientRect().top) / PX) * 2) * 30)); return createEvent({ date: col.dataset.date, a: m, b: m + 60 }); }
      const ad = e.target.closest('.adc') || e.target.closest('.mc');
      if (ad && !narrow()) return createEvent({ date: ad.dataset.date, allDay: true });
    }

    function onContext(e) {
      const ev = e.target.closest('[data-ev]'), col = e.target.closest('.acal-col'), calrow = e.target.closest('.calrow'), cell = e.target.closest('.adc,.mc');
      if (!ev && !col && !calrow && !cell) return;
      e.preventDefault(); closePop();
      if (ev) {
        const m = events.find((x) => x.id === ev.dataset.ev); if (!m) return;
        select(m.id);
        const ro = roEv(m);
        showMenu(e.clientX, e.clientY, [
          { label: 'Get Info', act: 'info' }, { label: 'Duplicate', act: 'dup', disabled: ro }, { label: 'Delete', act: 'del', danger: true, disabled: ro }, '-',
          ...cals.map((c) => ({ label: c.name, act: 'cal', key: c.key, dot: calColor(c.color).dot, check: c.key === m.calendar, disabled: ro })),
        ], async (it) => {
          if (it.act === 'info') openEvent(m.id, ev.dataset.occ);
          else if (it.act === 'dup') duplicate(m.id);
          else if (it.act === 'del') deleteEvent(m.id);
          else if (it.act === 'cal') { await db.update('events', m.id, { calendar: it.key }); reload(); }
        });
      } else if (calrow) {
        const c = cals.find((x) => x.key === calrow.dataset.cal); if (!c) return;
        showMenu(e.clientX, e.clientY, [{ label: 'Get Info', act: 'info' }, { label: hidden.has(c.key) ? 'Show' : 'Hide', act: 'tog' }], async (it) => {
          if (it.act === 'info') calendarModal(c);
          else { hidden.has(c.key) ? hidden.delete(c.key) : hidden.add(c.key); await db.setSetting('calendar.hidden', [...hidden]); draw(); }
        });
      } else if (col) {
        const m = Math.min(23 * 60, snap(((e.clientY - col.getBoundingClientRect().top) / PX) * 60));
        showMenu(e.clientX, e.clientY, [{ label: 'New Event', act: 'new' }, { label: 'New All-Day Event', act: 'allday' }, '-', { label: 'Go to Today', act: 'today' }], (it) => {
          if (it.act === 'new') createEvent({ date: col.dataset.date, a: m, b: m + 60 });
          else if (it.act === 'allday') createEvent({ date: col.dataset.date, allDay: true });
          else goToday();
        });
      } else {
        showMenu(e.clientX, e.clientY, [{ label: 'New All-Day Event', act: 'allday' }, { label: 'Go to Today', act: 'today' }], (it) => {
          if (it.act === 'allday') createEvent({ date: cell.dataset.date, allDay: true }); else goToday();
        });
      }
    }

    /* ---------- pointer: drag to create / move / resize on the time grid ---------- */
    let drag = null;
    function inWeekDates(x) {
      if (!weekScroll) return true;
      const r = weekScroll.getBoundingClientRect(), gutter = weekScroll.querySelector('.times').offsetWidth;
      return x >= r.left + gutter && x < r.left + weekScroll.clientWidth;
    }
    const colAt = (x) => inWeekDates(x) && [...el.querySelectorAll('.acal-col')].find((c) => { const r = c.getBoundingClientRect(); return x >= r.left && x < r.right; });
    function onDown(e) {
      if (e.button !== 0) return;
      const col = e.target.closest('.acal-col'); if (!col) return;
      const evEl = e.target.closest('.acal-ev');
      const top = col.getBoundingClientRect().top;
      const minAt = (y) => Math.max(0, Math.min(24 * 60, ((y - top) / PX) * 60));
      if (e.pointerType === 'touch') { drag = { touch: true, x: e.clientX, y: e.clientY, evEl, col, m: minAt(e.clientY) }; return; }
      if (evEl) {
        if (evEl.classList.contains('ro')) { select(evEl.dataset.ev); return; }
        const occ = evEl.dataset.occ, m = events.find((x) => x.id === evEl.dataset.ev); if (!m) return;
        const r = occ ? expand([m], occ, occ).find((x) => x._occ === occ) || m : m;
        drag = { mode: e.target.closest('.grip') ? 'resize' : 'move', id: m.id, evEl, col, x: e.clientX, y: e.clientY, s0: evStart(r), e0: evEnd(r), top0: parseFloat(evEl.style.top), h0: parseFloat(evEl.style.height) };
        select(m.id);
      } else {
        drag = { mode: 'create', col, x: e.clientX, y: e.clientY, m0: Math.floor(minAt(e.clientY) / SNAP) * SNAP, minAt };
      }
      drag.pid = e.pointerId;
    }
    function onMove(e) {
      if (!drag || drag.touch) return;
      const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
      if (!drag.moved && Math.abs(dx) < 4 && Math.abs(dy) < 4) return;
      if (!drag.moved) { drag.moved = true; closePop(); el.classList.add('dragging'); try { drag.col.closest('.acal-body').setPointerCapture(drag.pid); } catch {} }
      const dm = snap((dy / PX) * 60);
      if (drag.mode === 'create') {
        if (!drag.ghost) { drag.ghost = document.createElement('div'); drag.ghost.className = 'acal-ev ghost sel'; drag.ghost.style.cssText = `left:1px;width:calc(100% - 3px);--ev:${calColor(calByKey()[defaultCal()]?.color).dot}`; drag.col.appendChild(drag.ghost); }
        let a = drag.m0, b = snap(drag.minAt(e.clientY));
        if (b < a) [a, b] = [b, a + SNAP];
        if (b - a < SNAP) b = a + SNAP;
        drag.a = a; drag.b = b;
        drag.ghost.style.top = (a / 60) * PX + 'px'; drag.ghost.style.height = ((b - a) / 60) * PX - 2 + 'px';
        drag.ghost.innerHTML = `<div class="tt">New Event</div><div class="tm">${blockRange(atMin(drag.col.dataset.date, a), atMin(drag.col.dataset.date, b))}</div>`;
      } else if (drag.mode === 'move') {
        const target = colAt(e.clientX) || drag.col;
        if (target !== drag.evEl.parentElement) { target.appendChild(drag.evEl); drag.evEl.style.left = '1px'; drag.evEl.style.width = 'calc(100% - 3px)'; }
        const dayDelta = Math.round((+parseDate(target.dataset.date) - +parseDate(drag.col.dataset.date)) / 864e5);
        drag.dMin = dm + dayDelta * 1440;
        drag.evEl.style.top = drag.top0 + (dm / 60) * PX + 'px';
        const tm = drag.evEl.querySelector('.tm span, .one .tm'); if (tm) tm.textContent = blockRange(new Date(+drag.s0 + drag.dMin * 60e3), new Date(+drag.e0 + drag.dMin * 60e3));
      } else {
        const minDur = SNAP - (+drag.e0 - +drag.s0) / 60e3;
        drag.dEnd = Math.max(minDur, dm);
        drag.evEl.style.height = Math.max(12, drag.h0 + (drag.dEnd / 60) * PX) + 'px';
        const tm = drag.evEl.querySelector('.tm span, .one .tm'); if (tm) tm.textContent = blockRange(drag.s0, new Date(+drag.e0 + drag.dEnd * 60e3));
      }
    }
    async function onUp(e) {
      const d = drag; drag = null; el.classList.remove('dragging');
      if (!d) return;
      if (d.touch) {
        if (Math.abs(e.clientX - d.x) > 8 || Math.abs(e.clientY - d.y) > 8) return;
        suppressClick = true;
        if (d.evEl) openEvent(d.evEl.dataset.ev, d.evEl.dataset.occ);
        else { const a = Math.max(0, Math.min(23 * 60, Math.floor(d.m / 30) * 30)); createEvent({ date: d.col.dataset.date, a, b: a + 60 }); }
        return;
      }
      if (!d.moved) return;
      suppressClick = true;
      if (d.mode === 'create') { d.ghost?.remove(); return createEvent({ date: d.col.dataset.date, a: d.a, b: d.b }); }
      if (d.mode === 'move' && d.dMin) return moveBy(d.id, d.dMin);
      if (d.mode === 'resize' && d.dEnd) return moveBy(d.id, 0, d.dEnd);
      draw();
    }
    function onCancel() { drag?.ghost?.remove(); drag = null; el.classList.remove('dragging'); }

    /* ---------- HTML5 drag & drop: to-dos from the sidebar, all-day / month events between days ---------- */
    const allDayCellAt = (x) => inWeekDates(x) && [...el.querySelectorAll('.acal-ad .adc')].find((cell) => {
      const r = cell.getBoundingClientRect(); return x >= r.left && x < r.right;
    });
    function onDragStart(e) {
      const t = e.target.closest?.('[data-todo]'), ev = e.target.closest?.('.acal-adev,.mev[data-ev]');
      if (t) e.dataTransfer.setData('text/plain', JSON.stringify({ k: 'todo', id: t.dataset.todo }));
      else if (ev) {
        const from = ev.classList.contains('acal-adev') ? allDayCellAt(e.clientX)?.dataset.date || ev.dataset.date : ev.closest('[data-date]')?.dataset.date;
        e.dataTransfer.setData('text/plain', JSON.stringify({ k: 'ev', id: ev.dataset.ev, from })); select(ev.dataset.ev);
      }
      else return;
      htmlDragging = true;
      e.dataTransfer.effectAllowed = 'move'; closePop();
    }
    const dropTarget = (e) => e.target.closest?.('.acal-ad') ? allDayCellAt(e.clientX) : e.target.closest?.('.acal-col,.mc');
    function onDragOver(e) { const t = dropTarget(e); if (!t) return; e.preventDefault(); el.querySelectorAll('.drop').forEach((x) => x !== t && x.classList.remove('drop')); t.classList.add('drop'); }
    function onDragLeave(e) { if (!el.contains(e.relatedTarget)) el.querySelectorAll('.drop').forEach((x) => x.classList.remove('drop')); }
    async function onDrop(e) {
      htmlDragging = false;
      const t = dropTarget(e); el.querySelectorAll('.drop').forEach((x) => x.classList.remove('drop')); if (!t) return;
      e.preventDefault();
      let p; try { p = JSON.parse(e.dataTransfer.getData('text/plain')); } catch { return; }
      const date = t.dataset.date;
      if (p.k === 'todo') {
        if (t.classList.contains('acal-col')) { const m = Math.max(0, Math.min(23 * 60, Math.floor(((e.clientY - t.getBoundingClientRect().top) / PX) * 4) * 15)); return timeBlock(p.id, date, m, m + 60); }
        return timeBlock(p.id, date, 0, 0, true);
      }
      if (p.k === 'ev' && p.from && date !== p.from) return moveBy(p.id, Math.round((+parseDate(date) - +parseDate(p.from)) / 864e5) * 1440);
    }

    /* ---------- keyboard ---------- */
    function onKey(e) {
      if (!el.isConnected || !el.querySelector('.acal')) return;
      const typing = /INPUT|TEXTAREA|SELECT/.test(e.target.tagName);
      if (e.key === 'Escape') { if (document.querySelector('.acal-menu')) closeMenu(); else if (popFor()) closePop(); else select(null); return; }
      if (typing || document.querySelector('.overlay')) return;
      if ((e.key === 'Backspace' || e.key === 'Delete') && S.sel && !popFor()) { e.preventDefault(); deleteEvent(S.sel); }
      else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z' && S.undo) { e.preventDefault(); undo(); }
      else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'i' && S.sel) { e.preventDefault(); openEvent(S.sel); }
      else if (e.key === 'Enter' && S.sel && !popFor()) { e.preventDefault(); openEvent(S.sel); }
      else if (e.key === 'ArrowLeft' && !e.metaKey && !popFor()) goRange(prev);
      else if (e.key === 'ArrowRight' && !e.metaKey && !popFor()) goRange(next);
    }

    draw();
    const L = [['click', onClick], ['dblclick', onDbl], ['contextmenu', onContext], ['pointerdown', onDown], ['pointermove', onMove], ['pointerup', onUp],
      ['pointercancel', onCancel], ['dragstart', onDragStart], ['dragend', () => { htmlDragging = false; }], ['dragover', onDragOver], ['dragleave', onDragLeave], ['drop', onDrop]];
    L.forEach(([t, f]) => el.addEventListener(t, f));
    document.addEventListener('keydown', onKey);
    const tick = setInterval(() => { if (days.includes(today()) && !drag && !htmlDragging && !weekTimer && !popFor()) draw(); }, 60e3);
    return () => {
      detachWeek(); closePop(); closeMenu(); clearInterval(tick);
      L.forEach(([t, f]) => el.removeEventListener(t, f));
      document.removeEventListener('keydown', onKey);
    };
  },
};
