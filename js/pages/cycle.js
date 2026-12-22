// Cycle (Flo-style): log period start/end plus optional flow, symptoms and mood per day; phase ring with predictions;
// month calendar; general-wellness phase tips; cycle history.
// Privacy: the most sensitive data in the app. Behind login like everything else, never sent to the AI,
// not in global search, and off Home unless the owner adds the widget.
import { html, render, on, raw, pageHead, card, modal, toast, field, input, lucide, chips, empty,
  today, iso, addDays, parseDate, fmtDate, daysBetween, MONTHS, startOfWeek } from '../ui.js';
import { MOODS } from '../schema.js';
import { moodSticker } from './b-mood.js';
import { PHASES, PHASE_ORDER, FLOWS, SYMPTOMS, TIPS, INTENSITY, DISCLAIMER, loadCycle, now, where, marks, ongoing, ringSvg, patterns } from './e-cycle-lib.js';

const ISO = /^\d{4}-\d{2}-\d{2}$/;
const fmt = (d, o = { month: 'short', day: 'numeric' }) => fmtDate(d, o);
const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
const inDays = (n) => (n === 0 ? 'today' : n === 1 ? 'tomorrow' : n < 0 ? `${plural(-n, 'day')} ago` : `in ${plural(n, 'day')}`);

export default {
  title: 'Cycle',
  manualRefresh: true,
  async render(el, ctx) {
    const { db, query, navigate } = ctx;
    const T = today();
    const sel = ISO.test(query.get('date') || '') && query.get('date') <= T ? query.get('date') : T;
    const month = /^\d{4}-\d{2}$/.test(query.get('month') || '') ? query.get('month') : sel.slice(0, 7);
    const qs = (patch) => {
      const p = { date: sel === T ? null : sel, month: month === sel.slice(0, 7) ? null : month, ...patch };
      const s = Object.entries(p).filter(([, v]) => v != null).map(([k, v]) => `${k}=${v}`).join('&');
      return `cycle${s ? `?${s}` : ''}`;
    };

    const [{ S, prefs }, dayRows, homeLayouts, jEntry] = await Promise.all([
      loadCycle(db), db.list('cycle_days').catch(() => []),
      Promise.all([db.setting('home_layout_desktop'), db.setting('home_layout_phone')]).catch(() => []),
      db.find('journal_entries', { date: sel }).catch(() => null),
    ]);
    const byDate = new Map(dayRows.map((r) => [r.date, r]));
    const log = byDate.get(sel) || { date: sel, flow: null, symptoms: [], mood: null, notes: '' };
    const c = now(S, T);
    const open = ongoing(S, T);
    const selWhere = where(sel, S);
    const onHome = (homeLayouts || []).some((l) => (l?.items || []).some((x) => x.id === 'cycle'));

    /* ---------- ring ---------- */
    const ringCard = () => {
      if (!c) return card({ cls: 'e-ringcard', body: html`<div class="e-first">
        <div class="e-ring-empty">${lucide('moon', 30, 1.6)}</div>
        <h3 class="card-title">Log your last period to start</h3>
        <p class="small muted">Your phase ring and predictions appear after one period. They get more accurate after two or three.</p>
        <button class="btn btn-primary" data-act="log-period">${lucide('plus', 15)} Log period</button></div>` });
      const ph = PHASES[c.phase];
      const centre = c.ongoing ? html`<span class="e-ring-day">Day ${c.day}</span><span class="e-ring-phase" style="color:${ph.ink}">Period</span><span class="small muted">Tap “Period ended” when it stops</span>`
        : c.late ? html`<span class="e-ring-day">Day ${c.day}</span><span class="e-ring-phase" style="color:${PHASES.menstrual.ink}">Period ${plural(c.late, 'day')} late</span><span class="small muted">Expected ${fmt(c.nextStart)}</span>`
        : html`<span class="e-ring-day">Day ${c.day}</span><span class="e-ring-phase" style="color:${ph.ink}">${ph.long}</span><span class="small muted">Period ${inDays(c.daysToPeriod)}</span>`;
      const next = [
        ['ovulation', c.daysToOvulation, 'Ovulation window'],
        ['luteal', c.daysToLuteal, 'Luteal phase'],
        ['menstrual', c.daysToPeriod, 'Next period'],
      ];
      return card({ cls: 'e-ringcard', title: 'Your cycle', meta: html`<span class="tiny muted">${S.enough ? `avg ${S.cycleLen}-day cycle` : 'estimate · log 2+ cycles'}</span>`, body: html`
        <div class="e-ring">${raw(ringSvg(c, 248, 22))}<div class="e-ring-centre">${centre}</div></div>
        <div class="e-legend">${PHASE_ORDER.map((k) => html`<span class="${k === c.phase ? 'on' : ''}"><i style="background:${PHASES[k].color}"></i>${PHASES[k].label}</span>`)}</div>
        <div class="e-until">${next.map(([k, n, label]) => html`<div class="e-until-tile ${n <= 0 && k !== 'menstrual' ? 'past' : ''}">
          <i style="background:${PHASES[k].color}"></i><span class="tiny muted">${label}</span>
          <b class="num">${k === 'menstrual' ? fmt(c.nextStart) : n <= 0 ? (k === c.phase ? 'Now' : 'Done') : fmt(iso(addDays(parseDate(T), n)))}</b>
          <span class="tiny muted">${k === 'menstrual' ? inDays(c.daysToPeriod) : n <= 0 ? 'this cycle' : inDays(n)}</span></div>`)}</div>` });
    };

    /* ---------- day log ---------- */
    const logCard = () => {
      const isT = sel === T;
      const inPeriod = selWhere && selWhere.day <= selWhere.periodLen && (selWhere.period.end_date ? sel <= selWhere.period.end_date : true);
      const suggestStart = log.flow && log.flow !== 'spotting' && !inPeriod;
      return card({ cls: 'e-log', title: isT ? 'Today' : fmt(sel, { weekday: 'long', month: 'short', day: 'numeric' }),
        meta: html`<span class="row" style="gap:2px">
          <button class="btn btn-ghost icon-btn" data-nav="${iso(addDays(parseDate(sel), -1))}" aria-label="Previous day">${lucide('chevron-left', 16)}</button>
          ${isT ? '' : html`<button class="btn btn-ghost btn-sm" data-nav="${T}">Today</button>`}
          <button class="btn btn-ghost icon-btn" data-nav="${iso(addDays(parseDate(sel), 1))}" aria-label="Next day" ${isT ? raw('disabled') : ''}>${lucide('chevron-right', 16)}</button></span>`,
        body: html`
          ${selWhere ? html`<div class="e-daychip" style="--pc:${PHASES[selWhere.phase].soft};--pi:${PHASES[selWhere.phase].ink}">Cycle day ${selWhere.day} · ${PHASES[selWhere.phase].label}</div>` : ''}
          <div class="e-field"><span class="caps">Flow</span>
            <div class="chips">${FLOWS.map(([k, l]) => html`<button class="chip e-flow ${log.flow === k ? 'active' : ''}" data-act="flow" data-value="${k}" aria-pressed="${log.flow === k}">${raw(dropIcon(k))}${l}</button>`)}</div>
            ${suggestStart ? html`<button class="e-suggest small" data-act="start-here">${lucide('plus', 13)} Start a period on ${fmt(sel)}?</button>` : ''}
          </div>
          <div class="e-field"><span class="caps">Symptoms</span>
            <div class="chips">${SYMPTOMS.map(([k, l]) => html`<button class="chip ${(log.symptoms || []).includes(k) ? 'active' : ''}" data-act="symptom" data-value="${k}" aria-pressed="${(log.symptoms || []).includes(k)}">${l}</button>`)}</div></div>
          <div class="e-field"><span class="caps">Mood</span>
            <div class="e-moods">${MOODS.map(([k, l]) => html`<button class="e-mood ${log.mood === k ? 'active' : ''}" data-act="mood" data-value="${k}" aria-label="${l}" aria-pressed="${log.mood === k}">${moodSticker(k, 34)}<span class="tiny">${l}</span></button>`)}</div></div>
          <textarea class="textarea e-notes" data-notes placeholder="Notes (only you can see these)">${log.notes || ''}</textarea>
          <p class="tiny muted e-saved" data-saved>${byDate.has(sel) ? 'Saved' : 'Everything is optional. It saves as you tap.'}</p>
          <a class="e-jlink" href="#/journal${isT ? '' : `?date=${sel}`}">${lucide('notebook-pen', 14)}
            ${jEntry ? html`<span>Journal${jEntry.mood ? html` · ${moodSticker(jEntry.mood, 18, jEntry.sticker)} ${(MOODS.find(([k]) => k === jEntry.mood) || [, ''])[1]}` : ''}</span><span class="tiny muted e-jlink-txt">${(jEntry.text || '').slice(0, 80)}</span>`
              : html`<span>Write in Journal for ${isT ? 'today' : fmt(sel)}</span>`}
            ${lucide('chevron-right', 13)}</a>` });
    };

    /* ---------- calendar ---------- */
    const calCard = () => {
      const [y, m] = month.split('-').map(Number);
      const first = new Date(y, m - 1, 1); const gridStart = startOfWeek(first);
      const last = new Date(y, m, 0);
      const weeks = Math.ceil((daysBetween(gridStart, last) + 1) / 7);
      const from = iso(gridStart); const to = iso(addDays(gridStart, weeks * 7 - 1));
      const mk = marks(S, from, to);
      const prev = iso(new Date(y, m - 2, 1)).slice(0, 7); const nxt = iso(new Date(y, m, 1)).slice(0, 7);
      const cells = Array.from({ length: weeks * 7 }, (_, i) => {
        const d = iso(addDays(gridStart, i)); const k = mk[d] || {}; const lg = byDate.get(d);
        const cls = [d.slice(0, 7) !== month ? 'out' : '', k.period === 'actual' ? 'per' : k.period === 'predicted' ? 'pred' : '', k.fertile && !k.period ? 'fert' : '',
          k.ovulation ? 'ov' : '', d === T ? 'today' : '', d === sel ? 'sel' : '', d > T ? 'future' : ''].filter(Boolean).join(' ');
        return html`<button class="e-day ${cls}" data-day="${d}" ${d > T ? raw('tabindex="-1"') : ''} aria-label="${fmt(d, { weekday: 'long', month: 'long', day: 'numeric' })}${k.period === 'actual' ? ', period' : k.period === 'predicted' ? ', predicted period' : ''}${k.ovulation ? ', likely ovulation' : k.fertile ? ', fertile window' : ''}">
          <span>${parseDate(d).getDate()}</span>${lg && ((lg.symptoms || []).length || lg.mood || lg.notes) ? html`<i class="e-dot"></i>` : ''}</button>`;
      });
      return card({ cls: 'e-cal', title: `${MONTHS[m - 1]} ${y}`, meta: html`<span class="row" style="gap:2px">
          <button class="btn btn-ghost icon-btn" data-month="${prev}" aria-label="Previous month">${lucide('chevron-left', 16)}</button>
          <button class="btn btn-ghost icon-btn" data-month="${nxt}" aria-label="Next month">${lucide('chevron-right', 16)}</button></span>`,
        body: html`<div class="e-cal-grid">${['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((d) => html`<span class="e-dow">${d}</span>`)}${cells}</div>
          <div class="e-cal-legend tiny muted"><span><i class="per"></i>Period</span><span><i class="pred"></i>Predicted</span><span><i class="fert"></i>Fertile window</span><span><i class="ov"></i>Ovulation</span><span><i class="dot"></i>Logged</span></div>` });
    };

    /* ---------- tips ---------- */
    const tipsCard = () => {
      const ph = c ? c.phase : null;
      if (!ph) return card({ cls: 'e-tips', title: 'Phase tips', body: empty('Tips for each phase appear once you log a period.') });
      const t = TIPS[ph]; const it = INTENSITY[ph];
      return card({ cls: 'e-tips', title: `${PHASES[ph].label} tips`, meta: html`<span class="e-phasepill" style="--pc:${PHASES[ph].soft};--pi:${PHASES[ph].ink}">${PHASES[ph].long}</span>`, body: html`
        <div class="e-tiplist">
          ${[['zap', 'Energy', t.energy], ['dumbbell', 'Movement', t.move], ['apple', 'Food', t.eat], ['heart', 'Self-care', t.care]].map(([ic, l, txt]) => html`<div class="e-tip">
            <span class="e-tip-ic" style="background:${PHASES[ph].soft};color:${PHASES[ph].ink}">${lucide(ic, 15)}</span><div><div class="small" style="font-weight:500">${l}</div><div class="small ink2">${txt}</div></div></div>`)}
        </div>
        ${prefs.show_in_workouts ? html`<a class="e-workout-link" href="#/workouts">${lucide('dumbbell', 14)} Workouts suggests <b>${it.level.toLowerCase()}</b> today · ${it.note} ${lucide('chevron-right', 13)}</a>` : ''}
        <p class="tiny muted">${DISCLAIMER}</p>` });
    };

    /* ---------- history ---------- */
    const histCard = () => {
      const rows = S.periods.slice().reverse().slice(0, 8);
      if (!rows.length) return card({ cls: 'e-hist', title: 'History', body: empty('Your cycles will show here.') });
      const maxL = Math.max(35, ...S.cycles.map((x) => x.len), c ? c.day : 0);
      return card({ cls: 'e-hist', title: 'History', meta: html`<button class="btn btn-ghost btn-sm" data-act="log-period">${lucide('plus', 14)} Add past period</button>`, body: html`
        <div class="e-stats">
          <div class="tile stat"><span class="label">Avg cycle</span><span class="value num">${S.cycleLen}<small class="muted"> days</small></span></div>
          <div class="tile stat"><span class="label">Avg period</span><span class="value num">${S.periodLen}<small class="muted"> days</small></span></div>
          <div class="tile stat"><span class="label">Variation</span><span class="value num">${S.spread == null ? '–' : `±${Math.ceil(S.spread / 2)}`}<small class="muted"> ${S.spread == null ? '' : 'days'}</small></span><span class="tiny muted">${S.spread == null ? 'needs 2 cycles' : S.spread <= 7 ? 'Regular' : 'Varies a bit'}</span></div>
        </div>
        <div class="e-hist-list">${rows.map((p, i) => {
          const nextP = S.periods[S.periods.length - i]; // the period after p (or undefined for the newest)
          const isCur = i === 0;
          const len = isCur ? null : daysBetween(parseDate(p.start_date), parseDate(nextP.start_date));
          const pl = p.end_date ? daysBetween(parseDate(p.start_date), parseDate(p.end_date)) + 1 : null;
          const shown = isCur ? (c ? c.day : 1) : len;
          return html`<button class="e-hrow" data-edit="${p.id}">
            <span class="e-hdate"><b>${fmt(p.start_date)}</b><span class="tiny muted">${isCur ? 'Current cycle' : `${len} days`}</span></span>
            <span class="e-hbar" style="--w:${(shown / maxL) * 100}%"><span class="e-hbar-per" style="width:${((pl || S.periodLen) / shown) * 100}%"></span>${isCur ? html`<span class="e-hbar-now"></span>` : ''}</span>
            <span class="tiny muted e-hper">${pl ? `${pl}-day period` : 'ongoing'}</span>
          </button>`;
        })}</div>` });
    };

    /* ---------- patterns ---------- */
    const patCard = () => {
      const P = patterns(S, dayRows);
      const any = PHASE_ORDER.some((k) => P.phases[k].length || P.mood[k]);
      const meta = html`<span class="tiny muted">${P.n ? `last ${plural(P.n, 'cycle')}` : ''}</span>`;
      if (P.n < 2 || !any) return card({ cls: 'e-pat', title: 'Patterns', meta, body: empty('Log symptoms or mood for 2 cycles and the ones that keep coming back show here.') });
      const words = (a) => a.map((x) => x.label.toLowerCase()).join(a.length > 2 ? ', ' : ' and ').replace(/, ([^,]*)$/, ' and $1');
      const heads = P.pre && c && !c.ongoing ? (() => {
        const from = iso(addDays(parseDate(c.nextStart), -P.pre.days));
        const syms = words(P.pre.syms.slice(0, 2));
        return html`<div class="e-heads">${lucide('bell', 14)}<span class="small"><b>${syms[0].toUpperCase() + syms.slice(1)}</b> usually start about ${plural(P.pre.days, 'day')} before your period.
          ${from > T ? html`With the next one due ${fmt(c.nextStart)}, expect them from around <b>${fmt(from)}</b>.` : html`Your period is due ${inDays(c.daysToPeriod)}.`}</span></div>`;
      })() : '';
      const moodName = (v) => MOODS[Math.min(4, Math.max(0, Math.round(v) - 1))];
      return card({ cls: 'e-pat', title: 'Patterns', meta, body: html`
        ${heads}
        <div class="e-pat-list">${PHASE_ORDER.map((k) => {
          const list = P.phases[k]; const m = P.mood[k];
          return html`<div class="e-pat-row">
            <span class="e-phasepill" style="--pc:${PHASES[k].soft};--pi:${PHASES[k].ink}">${PHASES[k].label}</span>
            <span class="e-pat-syms">${list.length ? list.map((x) => html`<span class="e-pat-sym">${x.label}<span class="tiny muted">${x.count}/${P.n}</span></span>`) : html`<span class="tiny muted">Nothing that repeats</span>`}</span>
            ${m ? html`<span class="e-pat-mood" title="Usual mood: ${moodName(m)[1]}">${moodSticker(moodName(m)[0], 22)}</span>` : html`<span class="e-pat-mood"></span>`}
          </div>`;
        })}</div>
        <p class="tiny muted">Symptoms that came back in at least half of your recent cycles, and your usual mood in each phase. Worked out on this device only.</p>` });
    };

    /* ---------- settings + privacy ---------- */
    const prefsCard = () => card({ cls: 'e-prefs', title: 'Privacy & settings', body: html`
      <div class="e-private">${lucide('lock', 15)}<span class="small">Only you can see this page. Cycle data is never sent to AI, isn’t in search, and stays off Home unless you add it.</span></div>
      <label class="e-toggle"><input type="checkbox" data-pref="show_in_journal" ${prefs.show_in_journal ? raw('checked') : ''}><span><b>Show phase in Journal</b><span class="tiny muted">A small phase chip next to your mood</span></span></label>
      <label class="e-toggle"><input type="checkbox" data-pref="show_in_workouts" ${prefs.show_in_workouts ? raw('checked') : ''}><span><b>Suggest workout intensity</b><span class="tiny muted">In Workouts, based on your phase</span></span></label>
      <div class="e-toggle e-homepref"><span class="e-home-ic">${lucide('house', 15)}</span><span><b>Home widget: ${onHome ? 'on' : 'off'}</b><span class="tiny muted">${onHome ? 'Remove it any time from Home › Customize' : 'Add “Cycle phase” from Home › Customize › Add widget'}</span></span></div>
      ${!S.enough ? html`<label class="field small">Typical cycle length (used until you’ve logged 2 cycles)
        <input class="input" type="number" min="18" max="45" data-pref-num="cycle_length" value="${prefs.cycle_length || 28}"></label>` : ''}` });

    render(el, html`<div class="pg-cycle">
      ${pageHead('Cycle', html`${lucide('lock', 12)} Private to you`, open
        ? html`<button class="btn btn-primary" data-act="end-period">Period ended</button>`
        : html`<button class="btn btn-primary" data-act="log-period">${lucide('droplet', 15)} Log period</button>`)}
      <div class="e-top">${ringCard()}${logCard()}</div>
      <div class="e-mid">${calCard()}${tipsCard()}</div>
      <div class="e-bot">${histCard()}<div class="stack">${patCard()}${prefsCard()}</div></div>
    </div>`);

    /* ---------- actions ---------- */
    const refresh = () => ctx.refresh();
    const saveLog = async (patch, rerender = true) => {
      const row = { ...log, ...patch, date: sel };
      delete row.id; delete row.user_id; delete row.created_at; delete row.updated_at;
      await db.upsertBy('cycle_days', ['date'], row);
      Object.assign(log, patch);
      if (rerender) refresh(); else { const s = el.querySelector('[data-saved]'); if (s) s.textContent = 'Saved'; }
    };
    const periodModal = (p = null, start = sel) => {
      const isEdit = !!p;
      modal({
        title: isEdit ? 'Edit period' : 'Log a period',
        body: html`<div class="grid cols-2">${field('Started', input('start_date', p?.start_date || start, 'date', `max="${T}" required`))}
          ${field('Ended (leave empty if ongoing)', input('end_date', p?.end_date || '', 'date', `max="${T}"`))}</div>
          <p class="tiny muted">${DISCLAIMER}</p>`,
        submitLabel: 'Save',
        danger: isEdit ? { label: 'Delete', onClick: async () => {
          await db.remove('cycle_periods', p.id); refresh();
          toast(`Period of ${fmt(p.start_date)} deleted. Day logs stay.`, 6000, { label: 'Undo', onClick: async () => {
            await db.insert('cycle_periods', { start_date: p.start_date, end_date: p.end_date || null, notes: p.notes || null }); toast('Period restored'); refresh();
          } });
        } } : null,
        onSubmit: async (v) => {
          if (!v.start_date) return false;
          if (v.end_date && v.end_date < v.start_date) { toast('The end date is before the start'); return false; }
          const clash = S.periods.find((x) => x.id !== p?.id && Math.abs(daysBetween(parseDate(x.start_date), parseDate(v.start_date))) < 12);
          if (clash) { toast(`That’s within 12 days of the period on ${fmt(clash.start_date)}. Edit that one instead.`); return false; }
          const end = v.end_date || null;
          if (isEdit) {
            const was = { start_date: p.start_date, end_date: p.end_date || null };
            await db.update('cycle_periods', p.id, { start_date: v.start_date, end_date: end });
            undoToast('Period updated', () => db.update('cycle_periods', p.id, was));
          } else {
            const row = await db.insert('cycle_periods', { start_date: v.start_date, end_date: end });
            undoToast(`Period logged from ${fmt(v.start_date)}`, () => db.remove('cycle_periods', row.id));
          }
          refresh();
        },
      });
    };

    const undoToast = (msg, undo) => toast(msg, 6000, { label: 'Undo', onClick: async () => { await undo(); toast('Undone'); refresh(); } });

    const notes = el.querySelector('[data-notes]'); let nt;
    notes?.addEventListener('input', () => { clearTimeout(nt); nt = setTimeout(() => saveLog({ notes: notes.value.trim() || null }, false), 500); });
    const offs = [
      on(el, 'click', '[data-nav]', (e, b) => navigate(qs({ date: b.dataset.nav === T ? null : b.dataset.nav, month: null }))),
      on(el, 'click', '[data-month]', (e, b) => navigate(qs({ month: b.dataset.month }))),
      on(el, 'click', '.e-day[data-day]', (e, b) => { if (b.dataset.day <= T) navigate(qs({ date: b.dataset.day === T ? null : b.dataset.day, month: null })); }),
      on(el, 'click', '[data-act="flow"]', (e, b) => saveLog({ flow: log.flow === b.dataset.value ? null : b.dataset.value })),
      on(el, 'click', '[data-act="symptom"]', (e, b) => {
        const s = new Set(log.symptoms || []); s.has(b.dataset.value) ? s.delete(b.dataset.value) : s.add(b.dataset.value);
        saveLog({ symptoms: [...s] });
      }),
      on(el, 'click', '[data-act="mood"]', (e, b) => saveLog({ mood: log.mood === b.dataset.value ? null : b.dataset.value })),
      on(el, 'click', '[data-act="log-period"]', () => periodModal(null, sel)),
      on(el, 'click', '[data-act="start-here"]', async () => {
        const clash = S.periods.find((x) => Math.abs(daysBetween(parseDate(x.start_date), parseDate(sel))) < 12);
        if (clash) return periodModal(clash);
        const row = await db.insert('cycle_periods', { start_date: sel, end_date: null });
        undoToast(`Period started ${fmt(sel)}`, () => db.remove('cycle_periods', row.id)); refresh();
      }),
      on(el, 'click', '[data-act="end-period"]', () => modal({
        title: 'Period ended', body: html`${field('Last day', input('end_date', T, 'date', `min="${open.start_date}" max="${T}" required`))}`, submitLabel: 'Save',
        onSubmit: async (v) => {
          const end = v.end_date || T;
          await db.update('cycle_periods', open.id, { end_date: end });
          undoToast(`Period ended ${fmt(end)}`, () => db.update('cycle_periods', open.id, { end_date: null })); refresh();
        },
      })),
      on(el, 'click', '[data-edit]', (e, b) => periodModal(S.periods.find((p) => p.id === b.dataset.edit))),
      on(el, 'change', '[data-pref]', async (e, b) => { await db.setSetting('cycle_prefs', { ...prefs, [b.dataset.pref]: b.checked }); refresh(); }),
      on(el, 'change', '[data-pref-num]', async (e, b) => {
        const n = Math.max(18, Math.min(45, Number(b.value) || 28));
        await db.setSetting('cycle_prefs', { ...prefs, [b.dataset.prefNum]: n }); refresh();
      }),
    ];
    return () => { clearTimeout(nt); offs.forEach((f) => f()); };
  },
};

/** Droplet icon filled by flow amount (Lucide droplet outline + fill level). */
function dropIcon(flow) {
  const lvl = { spotting: 0.18, light: 0.4, medium: 0.65, heavy: 1 }[flow] || 0;
  const id = `dclip-${flow}`;
  return `<svg width="14" height="14" viewBox="0 0 24 24" aria-hidden="true"><defs><clipPath id="${id}"><rect x="0" y="${24 - 22 * lvl}" width="24" height="24"/></clipPath></defs>
    <path d="M12 22a7 7 0 0 0 7-7c0-2-1-3.9-3-5.5s-3.5-4-4-6.5c-.5 2.5-2 4.9-4 6.5C6 11.1 5 13 5 15a7 7 0 0 0 7 7z" fill="#E8A3BE" clip-path="url(#${id})"/>
    <path d="M12 22a7 7 0 0 0 7-7c0-2-1-3.9-3-5.5s-3.5-4-4-6.5c-.5 2.5-2 4.9-4 6.5C6 11.1 5 13 5 15a7 7 0 0 0 7 7z" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
}
