// Home widgets: one entry per widget the Home page can show. Each widget renders from the shared data
// object `D` that home.js loads, at a size of 'S' | 'M' | 'L' (S = 1 column, M = 2, L = full width).
import { html, raw, card, check, progress, empty, orb, icon, lucide, heatmap, fmtDate, iso, addDays, money, ago, DOW, holoClass, parseDate, captureBox } from '../ui.js';
import { typeMeta, typeIcon, typeChip, dueChip, prioDots, avatar, projectIcon, goalIcon, habitIcon } from './a-lib.js';
import { calColor, fmtHM as clock } from './b-cal.js';
import { moodSticker, MOOD_LABEL } from './b-mood.js';
import { fmtHM, fmtClock, CAT_HUE, catIcon } from './c-util.js';
import { PHASES, INTENSITY, ringSvg } from './e-cycle-lib.js';
import { kindOf, kindBadge, fmtMin } from './f-workout-lib.js';

const link = (href, label = 'Open') => html`<a class="a-cardlink" href="#/${href}">${label} ${icon.chevron(12)}</a>`;

/** Gallery sections follow the sidebar. */
export const SECTIONS = ['Productivity', 'Self-care', 'Lifestyle'];

/**
 * id → { name, icon (Lucide), section, page, desc, private?, render(D, size) }
 * Order here is the order in the "+ Add widget" gallery.
 */
export const WIDGETS = {
  capture: {
    name: 'Quick capture', icon: 'brain', section: 'Productivity', page: 'thought-dump',
    desc: 'Type or speak a thought. AI sorts it into the right tab.',
    render: (D) => html`<div class="a-capture-w">
      ${captureBox({ cls: 'a-capture' })}
      ${D.inbox ? html`<a class="a-inboxnote small" href="#/thought-dump?view=inbox">${D.inbox} thought${D.inbox > 1 ? 's' : ''} waiting in your Inbox →</a>` : ''}
    </div>`,
  },
  focus: {
    name: "Today's focus", icon: 'square-check', section: 'Productivity', page: 'todos',
    desc: 'Your top to-dos, ranked by due date, priority and age, plus the project to pick back up.',
    render: (D, size) => {
      const n = size === 'L' ? 5 : 3;
      const focus = D.focus.slice(0, n); const proj = size !== 'S' ? D.proj : null;
      return card({ cls: 'a-focus', title: "Today's focus", meta: link('todos', 'All to-dos'), body: html`
        ${focus.length ? html`<div class="a-focus-list">${focus.map((t, i) => html`<div class="a-focus-row">
          <span class="a-rank">${i + 1}</span>${check(false, 'todo-done', t.id)}
          <div class="grow"><div class="truncate">${t.title}</div><div class="row wrap a-todo-meta">${dueChip(t.due_date)}${prioDots(t.priority)}${D.projName(t.project_id) ? html`<span class="tiny muted">${D.projName(t.project_id)}</span>` : ''}</div></div>
        </div>`)}</div>` : empty('Nothing urgent. A good day to make progress on a project.')}
        ${proj ? html`<a class="a-continue-card" href="#/projects">
          <span class="a-proj-ic ${holoClass(proj.name)}">${projectIcon(proj, 16)}</span>
          <div class="grow"><div class="caps">Continue where you left off</div><div class="a-proj-name truncate">${proj.name}</div><p class="small ink2 truncate">Next: ${proj.next_step}</p></div>
          <div class="a-proj-pct"><span class="num">${proj.progress || 0}%</span>${progress(proj.progress)}<span class="tiny muted">${ago(proj.last_touched_at)}</span></div>
        </a>` : ''}` });
    },
  },
  schedule: {
    name: 'Schedule', icon: 'calendar', section: 'Productivity', page: 'calendar',
    desc: "Today's events and reminders from your calendars.",
    render: (D) => card({ cls: 'a-sched', title: "Today's schedule", meta: link('calendar', 'Calendar'), body: D.todays.length ? html`<div class="a-sched-list">${D.todays.map((e) => {
      const c = calColor(D.calMap.get(e.calendar)?.color); const past = !e.all_day && new Date(e.end || e.start).getTime() < D.now;
      const nowOn = !e.all_day && new Date(e.start).getTime() <= D.now && new Date(e.end || e.start).getTime() > D.now;
      return html`<div class="a-ev ${past ? 'past' : ''} ${nowOn ? 'now' : ''}" style="--ev-bg:${c.bg};--ev-ink:${c.ink};--ev-dot:${c.dot}">
        <span class="a-ev-time num">${e.all_day ? 'All day' : clock(new Date(e.start))}</span>
        <div class="grow"><div class="truncate a-ev-title">${e.title}</div>${e.location ? html`<div class="tiny truncate a-ev-loc">${e.location}</div>` : ''}</div>
        ${nowOn ? html`<span class="a-now">now</span>` : ''}
      </div>`;
    })}</div>` : empty('Nothing scheduled. Enjoy the space.') }),
  },
  goals: {
    name: 'Goals', icon: 'target', section: 'Productivity', page: 'goals',
    desc: "Progress on this year's goals.",
    render: (D, size) => {
      const gs = D.goals.slice(0, size === 'S' ? 4 : 6);
      return card({ cls: 'a-goals', title: `${D.Y} goals`, meta: link('goals', 'Goals'), body: gs.length ? html`<div class="a-goal-list">${gs.map((g) => html`<div class="a-goal">
        <div class="spread"><span class="truncate a-goalrow">${goalIcon(g, 13)} ${g.title}</span><span class="small num muted">${g.progress || 0}%</span></div>${progress(g.progress)}</div>`)}</div>` : empty('Set a few goals for the year.') });
    },
  },
  birthdays: {
    name: 'Birthdays', icon: 'users', section: 'Productivity', page: 'people',
    desc: 'Upcoming birthdays and people you haven’t caught up with in a while.',
    render: (D, size) => { const k = size === 'S' ? 2 : 3; return card({ cls: 'a-people', title: 'People', meta: link('people', 'People'), body: html`
      ${D.bdays.length ? html`<div class="caps">Upcoming birthdays</div><div class="a-plist">${D.bdays.slice(0, k).map(({ p, n }) => html`<a class="a-prow" href="#/people/${p.id}">${avatar(p, 30)}<span class="grow truncate">${p.name}</span><span class="small ${n <= 7 ? 'a-bday-soon' : 'muted'}">${n === 0 ? html`${lucide('party-popper', 12)} Today` : n === 1 ? 'Tomorrow' : `${fmtDate(iso(addDays(new Date(), n)))} · ${n}d`}</span></a>`)}</div>` : ''}
      ${D.catchUp.length ? html`<div class="caps">Catch up with</div><div class="a-plist">${D.catchUp.slice(0, k).map(({ p, n }) => html`<a class="a-prow" href="#/people/${p.id}">${avatar(p, 30)}<span class="grow truncate">${p.name}</span><span class="small muted">${n == null ? 'never logged' : n > 60 ? `${Math.round(n / 30)} months` : `${n} days`}</span></a>`)}</div>` : ''}
      ${!D.bdays.length && !D.catchUp.length ? empty("You're all caught up.") : ''}` }); },
  },
  resurfaced: {
    name: 'Resurfaced', icon: 'sparkle', section: 'Productivity', page: 'thought-dump',
    desc: 'An old thought or save brought back once a day.',
    render: (D) => {
      const rs = D.rs;
      return card({ cls: 'a-resurf', title: 'Resurfaced', meta: html`<span class="tiny muted">changes daily</span>`, body: rs ? html`<a class="a-resurf-body" href="#/${rs.href}">
        <div class="a-resurf-img ${rs.img ? '' : holoClass(rs.title)}" style="${rs.img ? `background-image:url('${rs.img}')` : ''}">${rs.img ? '' : html`<span>${typeIcon(rs.type, 22)}</span>`}</div>
        <div class="grow"><div class="row wrap">${typeChip(rs.type)}<span class="tiny muted">${rs.when ? `from ${ago(rs.when)}` : ''}</span></div>
          <p class="a-resurf-title">${rs.title}</p>${(rs.tags || []).length ? html`<span class="tiny muted">${rs.tags.map((t) => '#' + t).join(' ')}</span>` : ''}</div>
      </a>` : empty('Old thoughts and saves will resurface here.') });
    },
  },
  habits: {
    name: 'Habits today', icon: 'flame', section: 'Self-care', page: 'habits',
    desc: "Today's checklist. Tap to check off, +1 for counts like water.",
    render: (D, size) => card({ cls: `a-habits ${size === 'S' ? '' : 'a-habits-wide'}`, title: 'Habits today', meta: link('habits', `${D.doneToday}/${D.hs.length}`), body: D.hs.length ? html`
      <div class="a-habit-list">${D.status.map(({ h, s }) => html`<div class="a-habit ${s.done ? 'on' : ''}">
        <span class="a-habit-emoji">${habitIcon(h, 14)}</span><span class="grow truncate">${h.name}</span>
        ${h.type === 'routine' ? html`<a class="small num" href="#/habits" aria-label="Open ${h.name} checklist">${s.complete}/${s.total} ${s.done ? html`${lucide('check', 12)}` : 'steps'}</a>`
          : h.type === 'count' ? html`<span class="small num muted">${s.value || 0}/${h.target}${h.unit ? ` ${h.unit}` : ''}</span><button class="a-plus" data-act="habit-plus" data-id="${h.id}" aria-label="Add one">+1</button>`
          : h.type === 'time' ? html`<span class="tiny muted">${s.auto ? fmtClock(s.value) : h.time_target ? `${h.compare === 'after' ? 'after' : 'by'} ${fmtClock(h.time_target)}` : ''}</span>${check(s.done, 'habit-toggle', h.id)}`
          : check(s.done, 'habit-toggle', h.id)}
      </div>`)}</div>` : empty('No habits for this year yet.') }),
  },
  heatmap: {
    name: 'Habit heatmap', icon: 'flame', section: 'Self-care', page: 'habits',
    desc: 'Darker days = more habits done. 12 weeks small, 6 months medium, a year large.',
    render: (D, size) => {
      const weeks = size === 'L' ? 52 : size === 'M' ? 26 : 12;
      const { levels, start, days } = D.heat(weeks);
      return card({ cls: 'a-heatw', title: 'Habit heatmap', meta: link('habits', size === 'L' ? 'Past year' : size === 'M' ? '6 months' : '12 weeks'), body: D.hs.length
        ? html`<div class="a-miniheat">${heatmap(levels, start, days)}</div><div class="row tiny muted a-heat-legend">Less <i class="l0"></i><i class="l2"></i><i class="l4"></i><i class="l5"></i> More</div>`
        : empty('No habits for this year yet.') });
    },
  },
  mood: {
    name: 'Mood', icon: 'notebook-pen', section: 'Self-care', page: 'journal',
    desc: 'Your mood stickers for the last 7 days from Journal.',
    render: (D) => card({ cls: 'a-mood', title: 'Mood this week', meta: link('journal', 'Journal'), body: html`<div class="a-moodrow">${D.days7.map((d) => {
        const j = D.moodBy.get(d); const dt = new Date(d + 'T12:00');
        return html`<div class="a-moodday ${d === D.T ? 'today' : ''}" title="${j ? MOOD_LABEL[j.mood] || j.mood : 'No entry'}">
          ${j && j.mood ? moodSticker(j.mood, 30, j.sticker) : html`<span class="a-moodempty"></span>`}
          <span class="tiny muted">${DOW[dt.getDay()].slice(0, 1)}</span></div>`;
      })}</div>
      <p class="small muted">${D.journal.length ? `${D.journal.length} of 7 days journaled` : 'No journal entries this week yet.'}</p>` }),
  },
  health: {
    name: 'Health snapshot', icon: 'heart-pulse', section: 'Self-care', page: 'health',
    desc: 'Last night’s sleep, steps, resting heart rate and bedtime from Apple Health.',
    render: (D, size) => {
      const hd = D.hd;
      const tiles = hd ? [
        html`<div class="tile stat"><span class="label">Sleep</span><span class="value num">${fmtHM(hd.sleep_minutes)}</span><span class="tiny muted">${D.avgSleep ? `7-day avg ${fmtHM(D.avgSleep)}` : ''}</span></div>`,
        html`<div class="tile stat"><span class="label">Steps</span><span class="value num">${(hd.steps || 0).toLocaleString('en-CA')}</span><span class="tiny muted">${hd.steps >= 8000 ? 'Nice and active' : 'Short walk?'}</span></div>`,
        html`<div class="tile stat"><span class="label">Resting HR</span><span class="value num">${hd.resting_hr || '–'}<small class="muted"> bpm</small></span></div>`,
        html`<div class="tile stat"><span class="label">Bedtime</span><span class="value num">${fmtClock(hd.bedtime)}</span><span class="tiny muted">${hd.wake_time ? `up ${fmtClock(hd.wake_time)}` : ''}</span></div>`,
      ] : [];
      return card({ cls: 'a-health', title: 'Health', meta: link('health', hd ? fmtDate(hd.date) : 'Health'), body: hd
        ? html`<div class="a-hstats ${size === 'S' ? '' : 'a-hstats-wide'}">${tiles}</div>`
        : empty('Connect the Apple Health Shortcut to see sleep, steps and heart rate.') });
    },
  },
  cycle: {
    name: 'Cycle phase', icon: 'moon', section: 'Self-care', page: 'cycle', private: true,
    desc: 'Current phase and days until your next period. Private: never on Home unless you add it.',
    render: (D, size) => {
      const c = D.cycle;
      if (!c) return card({ cls: 'a-cyclew', title: 'Cycle', meta: link('cycle', 'Cycle'), body: html`<div class="a-soon">
        <span class="a-soon-ic holo-2">${lucide('moon', 18)}</span>
        <div><div class="small">Log a period to see your phase here.</div><div class="tiny muted">Only you can see this.</div></div></div>` });
      const ph = PHASES[c.phase];
      return card({ cls: 'a-cyclew', title: 'Cycle', meta: link('cycle', 'Cycle'), body: html`<a class="e-mini" href="#/cycle" style="text-decoration:none">
        <span class="e-mini-ring">${raw(ringSvg(c, size === 'S' ? 76 : 92, size === 'S' ? 9 : 11))}<b>${c.day}</b></span>
        <span class="e-mini-txt"><span class="ph" style="color:${ph.ink}">${c.late ? `Period ${c.late}d late` : ph.long}</span>
          <span class="small ink2">${c.ongoing ? `Day ${c.day} of your period` : c.late ? `Expected ${fmtDate(c.nextStart)}` : `Next period ${c.daysToPeriod === 0 ? 'today' : c.daysToPeriod === 1 ? 'tomorrow' : `in ${c.daysToPeriod} days`}`}</span>
          ${size !== 'S' ? html`<span class="tiny muted">Workout: ${INTENSITY[c.phase].level.toLowerCase()} · ${INTENSITY[c.phase].note.toLowerCase()}</span>` : ''}</span>
      </a>` });
    },
  },
  workout: {
    name: "Today's workout", icon: 'dumbbell', section: 'Self-care', page: 'workouts',
    desc: 'What you planned or logged today, including Apple Watch workouts.',
    render: (D, size) => {
      const W = D.workouts || { todays: [], week: [], weekCount: 0, weekMin: 0, streak: 0 };
      const t = W.todays;
      const top = t.length ? html`<div class="f-wtoday">${t.slice(0, 2).map((w) => html`<a class="f-wrow" href="#/workouts">${kindBadge(w.kind, 32)}
          <span><span class="small" style="font-weight:500">${w.title || kindOf(w.kind).label}</span><span class="tiny muted">${fmtMin(w.minutes)}${w.source === 'apple_watch' ? ' · Apple Watch' : ''}</span></span></a>`)}</div>`
        : html`<div class="a-soon"><span class="a-soon-ic holo-3">${lucide('dumbbell', 18)}</span>
          <div><div class="small">Nothing logged yet today.</div><div class="tiny muted">${W.weekCount ? `${W.weekCount} in the last 7 days · ${fmtMin(W.weekMin)}` : 'Workouts from your Watch appear here.'}</div></div></div>`;
      const strip = size !== 'S' && W.week.length ? html`<div class="f-wstrip">${W.week.map((d) => {
        const k = d.items[0] && kindOf(d.items[0].kind);
        return html`<span class="${d.date === D.T ? 'today' : ''}"><i class="${k ? 'on' : ''}" style="${k ? `--kc:${k.color};--ks:${k.soft}` : ''}">${k ? lucide(k.icon, 12) : ''}</i><b>${d.letter}</b></span>`;
      })}</div><div class="tiny muted">${W.weekCount} in the last 7 days${W.streak > 1 ? ` · ${W.streak}-week streak` : ''}</div>` : '';
      return card({ cls: 'a-workoutw', title: "Today's workout", meta: link('workouts', 'Workouts'), body: html`${top}${strip}` });
    },
  },
  money: {
    name: 'Month spending', icon: 'wallet', section: 'Lifestyle', page: 'expenses',
    desc: 'What you’ve spent this month and the top categories.',
    render: (D, size) => {
      const cats = D.byCat.slice(0, size === 'S' ? 4 : 6);
      return card({ cls: 'a-money', title: 'This month', meta: link('expenses', 'Expenses'), body: html`
        <div class="stat"><span class="value num">${money(D.spent, 0)}</span><span class="label">${D.expenses.length} expenses in ${new Date().toLocaleDateString('en-CA', { month: 'long' })}</span></div>
        ${cats.length ? html`<div class="a-cats ${size === 'S' ? '' : 'a-cats-wide'}">${cats.map(([c, v]) => html`<div class="a-cat">
          <span class="small truncate a-catname">${catIcon(c, 13)} ${c}</span>
          <div class="a-bar"><span style="width:${Math.round((v / D.maxCat) * 100)}%;background:var(--c-${CAT_HUE[c] || 'violet'}-ink)"></span></div>
          <span class="small num ink2">${money(v, 0)}</span></div>`)}</div>` : empty('No spending logged this month.')}` });
    },
  },
};

/** Default layouts. Phone is narrower (2 columns), so it gets its own. Cycle is never on by default. */
export const DEFAULT_LAYOUT = {
  desktop: [['capture', 'L'], ['focus', 'M'], ['schedule', 'S'], ['habits', 'S'], ['heatmap', 'S'], ['money', 'S'], ['health', 'S'], ['goals', 'S'], ['mood', 'S'], ['resurfaced', 'S'], ['birthdays', 'S']],
  phone: [['capture', 'M'], ['focus', 'M'], ['schedule', 'M'], ['habits', 'M'], ['money', 'S'], ['heatmap', 'S'], ['mood', 'M'], ['health', 'M'], ['goals', 'M'], ['birthdays', 'M'], ['resurfaced', 'M']],
};
export const SIZES = ['S', 'M', 'L'];

/** Clean a stored layout: known widgets only, no duplicates, valid sizes. */
export function cleanLayout(items, fallback) {
  if (!Array.isArray(items)) return fallback.map(([id, size]) => ({ id, size }));
  const seen = new Set();
  return items.filter((x) => x && WIDGETS[x.id] && !seen.has(x.id) && seen.add(x.id))
    .map((x) => ({ id: x.id, size: SIZES.includes(x.size) ? x.size : 'S' }));
}
