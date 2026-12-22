// Health — Apple Health snapshot: sleep, steps, resting HR, sleep stages, AI-style insights, manual edits.
import { html, render, on, pageHead, card, modal, field, input, toast, today, addDays, iso, fmtDate, raw, esc, lucide, icon, chips } from '../ui.js';
import { fmtHM, avg, nightMin, minToTime, fmtClock, fmtInt, pct, toMin } from './c-util.js';

const STAGES = [['sleep_deep', 'Deep', '#7482CC'], ['sleep_core', 'Core', '#A8B4E6'], ['sleep_rem', 'REM', '#EFC0D2']];

/* ---------- charts (SVG, scale with width) ---------- */
function sleepChart(rows) {
  const W = 560, H = 210, pl = 30, pb = 28, pt = 10;
  const max = Math.max(540, ...rows.map((r) => r.sleep_minutes || 0)); const maxH = Math.ceil(max / 120) * 120;
  const y = (m) => pt + (H - pt - pb) * (1 - m / maxH);
  const bw = (W - pl) / Math.max(rows.length, 1);
  let g = '';
  for (let hh = 0; hh <= maxH / 60; hh += 2) g += `<line x1="${pl}" x2="${W}" y1="${y(hh * 60)}" y2="${y(hh * 60)}" class="grid"/><text x="${pl - 6}" y="${y(hh * 60) + 3}" text-anchor="end">${hh}h</text>`;
  rows.forEach((r, i) => {
    const x = pl + i * bw + bw * 0.18, w = bw * 0.64;
    let acc = 0;
    const segs = STAGES.map(([k, , c]) => {
      const v = r[k] || 0; if (!v) return '';
      const y1 = y(acc + v), y0 = y(acc); acc += v;
      return `<rect x="${x}" y="${y1}" width="${w}" height="${Math.max(0, y0 - y1 - 1)}" rx="3" fill="${c}"/>`;
    }).join('');
    const rest = (r.sleep_minutes || 0) - acc;
    const restSeg = rest > 0 ? `<rect x="${x}" y="${y(acc + rest)}" width="${w}" height="${y(acc) - y(acc + rest) - 1}" rx="3" fill="#DDE1F2"/>` : '';
    const dt = new Date(r.date + 'T12:00');
    g += `<g class="bar" data-act="edit" data-date="${r.date}"><title>${esc(fmtDate(r.date))} · ${fmtHM(r.sleep_minutes)}</title><rect x="${pl + i * bw}" y="${pt}" width="${bw}" height="${H - pt - pb}" fill="transparent"/>${segs}${restSeg}
      <text x="${x + w / 2}" y="${H - 14}" text-anchor="middle">${'SMTWTFS'[dt.getDay()]}</text><text x="${x + w / 2}" y="${H - 3}" text-anchor="middle" class="faint">${dt.getDate()}</text></g>`;
  });
  g += `<line x1="${pl}" x2="${W}" y1="${y(420)}" y2="${y(420)}" class="goal"/><text x="${W - 2}" y="${y(420) - 4}" text-anchor="end" class="goal-t">7h target</text>`;
  return raw(`<svg viewBox="0 0 ${W} ${H}" class="c-chart" role="img" aria-label="Sleep stages, last ${rows.length} nights">${g}</svg>`);
}

/** Every how many days to label the x axis: about 5 labels whatever the range. */
const tick = (n) => (n <= 8 ? 1 : n <= 31 ? 7 : 21);

function stepsChart(rows) {
  const W = 440, H = 190, pl = 30, pb = 20, pt = 10, goal = 10000;
  const max = Math.max(12000, ...rows.map((r) => r.steps || 0)); const maxS = Math.ceil(max / 4000) * 4000;
  const y = (v) => pt + (H - pt - pb) * (1 - v / maxS);
  const bw = (W - pl) / Math.max(rows.length, 1);
  let g = '';
  for (let v = 0; v <= maxS; v += 4000) g += `<line x1="${pl}" x2="${W}" y1="${y(v)}" y2="${y(v)}" class="grid"/><text x="${pl - 6}" y="${y(v) + 3}" text-anchor="end">${v / 1000}k</text>`;
  rows.forEach((r, i) => {
    const x = pl + i * bw + bw * 0.16, w = bw * 0.68, v = r.steps || 0;
    g += `<g class="bar" data-act="edit" data-date="${r.date}"><title>${esc(fmtDate(r.date))} · ${fmtInt(v)} steps</title><rect x="${pl + i * bw}" y="${pt}" width="${bw}" height="${H - pt - pb}" fill="transparent"/>
      <rect x="${x}" y="${y(v)}" width="${w}" height="${Math.max(0, y(0) - y(v))}" rx="3" fill="${v >= goal ? '#8E9BDB' : '#C3CCEE'}"/></g>`;
    if (i % tick(rows.length) === 0) g += `<text x="${x + w / 2}" y="${H - 5}" text-anchor="middle">${esc(fmtDate(r.date))}</text>`;
  });
  g += `<line x1="${pl}" x2="${W}" y1="${y(goal)}" y2="${y(goal)}" class="goal"/><text x="${W - 2}" y="${y(goal) - 4}" text-anchor="end" class="goal-t">10k goal</text>`;
  return raw(`<svg viewBox="0 0 ${W} ${H}" class="c-chart" role="img" aria-label="Steps, last ${rows.length} days">${g}</svg>`);
}

function hrChart(rows) {
  const pts = rows.filter((r) => r.resting_hr);
  if (pts.length < 2) return html`<div class="empty">Not enough heart-rate data yet</div>`;
  const W = 440, H = 190, pl = 26, pb = 20, pt = 14;
  const vals = pts.map((r) => r.resting_hr); const lo = Math.min(...vals) - 2, hi = Math.max(...vals) + 2;
  const x = (i) => pl + 6 + (i * (W - pl - 12)) / (pts.length - 1);
  const y = (v) => pt + (H - pt - pb) * (1 - (v - lo) / (hi - lo));
  let g = '<defs><linearGradient id="c-hr-fill" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="#8E9BDB" stop-opacity=".28"/><stop offset="1" stop-color="#8E9BDB" stop-opacity="0"/></linearGradient></defs>';
  const step = Math.max(2, Math.round((hi - lo) / 3));
  for (let v = Math.ceil(lo); v <= hi; v += step) g += `<line x1="${pl}" x2="${W}" y1="${y(v)}" y2="${y(v)}" class="grid"/><text x="${pl - 6}" y="${y(v) + 3}" text-anchor="end">${v}</text>`;
  const line = pts.map((r, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(r.resting_hr).toFixed(1)}`).join('');
  g += `<path d="${line}L${x(pts.length - 1)},${H - pb}L${x(0)},${H - pb}Z" fill="url(#c-hr-fill)"/>`;
  g += `<path d="${line}" fill="none" stroke="#8E9BDB" stroke-width="2.2" stroke-linejoin="round" stroke-linecap="round"/>`;
  const iMin = vals.indexOf(Math.min(...vals)), iLast = pts.length - 1;
  pts.forEach((r, i) => { g += `<circle cx="${x(i)}" cy="${y(r.resting_hr)}" r="${i === iLast || i === iMin ? 4 : 9}" class="${i === iLast || i === iMin ? 'dot' : 'hit'}" data-act="edit" data-date="${r.date}"><title>${esc(fmtDate(r.date))} · ${r.resting_hr} bpm</title></circle>`; });
  g += `<text x="${x(iMin)}" y="${y(vals[iMin]) + 16}" text-anchor="middle" class="ink">low ${vals[iMin]}</text>`;
  pts.forEach((r, i) => { if (i % tick(pts.length) === 0) g += `<text x="${x(i)}" y="${H - 5}" text-anchor="middle">${esc(fmtDate(r.date))}</text>`; });
  return raw(`<svg viewBox="0 0 ${W} ${H}" class="c-chart" role="img" aria-label="Resting heart rate">${g}</svg>`);
}

/* ---------- insights: simple correlations across Health, Journal, Habits ---------- */
function insights(health, journal, habits, logs) {
  const out = [];
  const J = new Map(journal.map((j) => [j.date, j]));
  const good = (m) => m === 'good' || m === 'amazing';
  const H = new Map(health.map((h) => [h.date, h]));
  const prevDay = (d) => iso(addDays(new Date(d + 'T12:00'), -1));

  // 1. sleep vs mood
  const mp = health.filter((h) => h.sleep_minutes && J.get(h.date)?.mood);
  const long = mp.filter((h) => h.sleep_minutes >= 420), short = mp.filter((h) => h.sleep_minutes < 420);
  if (long.length >= 5 && short.length >= 5) {
    const a = long.filter((h) => good(J.get(h.date).mood)).length / long.length;
    const b = short.filter((h) => good(J.get(h.date).mood)).length / short.length;
    out.push(['bed', a >= b
      ? `On nights you slept 7h+, your mood was “good” or better <b>${pct(a)}</b> of the time, compared with ${pct(b)} after shorter nights.`
      : `Surprisingly, short nights haven’t dented your mood: “good” or better <b>${pct(b)}</b> of the time after under 7h, vs ${pct(a)} after 7h+.`]);
  }
  // 2. steps vs journal energy
  const ep = health.filter((h) => h.steps && J.get(h.date)?.energy);
  const hi = ep.filter((h) => J.get(h.date).energy >= 4), lo = ep.filter((h) => J.get(h.date).energy < 4);
  if (hi.length >= 5 && lo.length >= 5) {
    const d = avg(hi.map((h) => h.steps)) / avg(lo.map((h) => h.steps)) - 1;
    out.push(['zap', d >= 0 ? `Steps are <b>${Math.round(d * 100)}% higher</b> on days you journaled energy 4 or 5.`
      : `High-energy days (4–5 in your journal) aren’t your walking days: <b>${Math.abs(Math.round(d * 100))}% fewer</b> steps. Maybe that energy goes into focused work.`]);
  }
  // 3. habits ↔ health
  const byName = (re) => habits.find((x) => re.test(x.name));
  const done = new Set(logs.filter((l) => l.done || (l.value && l.value > 0 && l.done !== false)).map((l) => l.habit_id + '|' + l.date));
  const workout = byName(/workout|gym|run|exercise/i);
  if (workout) {
    const w = health.filter((h) => done.has(workout.id + '|' + h.date)), rest = health.filter((h) => !done.has(workout.id + '|' + h.date));
    if (w.length >= 5 && rest.length >= 5) {
      const d = avg(w.map((h) => h.steps)) / avg(rest.map((h) => h.steps)) - 1;
      out.push(['dumbbell', `On ${workout.name.toLowerCase()} days you walk <b>${Math.round(d * 100)}% more</b> (${fmtInt(avg(w.map((h) => h.steps)))} vs ${fmtInt(avg(rest.map((h) => h.steps)))} steps).`]);
      const ns = health.filter((h) => done.has(workout.id + '|' + prevDay(h.date))), nr = health.filter((h) => !done.has(workout.id + '|' + prevDay(h.date)));
      const diff = avg(ns.map((h) => h.sleep_minutes)) - avg(nr.map((h) => h.sleep_minutes));
      if (ns.length >= 5 && Math.abs(diff) >= 5) out.push(['moon', `After a workout you sleep <b>${Math.round(Math.abs(diff))} min ${diff > 0 ? 'longer' : 'less'}</b> on average.`]);
    }
  }
  const phone = byName(/phone/i);
  if (phone) {
    const a = health.filter((h) => done.has(phone.id + '|' + prevDay(h.date))), b = health.filter((h) => !done.has(phone.id + '|' + prevDay(h.date)));
    if (a.length >= 5 && b.length >= 5) {
      const diff = avg(b.map((h) => nightMin(h.bedtime))) - avg(a.map((h) => nightMin(h.bedtime)));
      if (Math.abs(diff) >= 3) out.push(['phone-off', `Nights with “${phone.name}” you fall asleep <b>${Math.round(Math.abs(diff))} min ${diff > 0 ? 'earlier' : 'later'}</b>.`]);
    }
  }
  // 4. late nights → resting HR
  const late = health.filter((h) => nightMin(h.bedtime) > 1470 && h.resting_hr), early = health.filter((h) => nightMin(h.bedtime) <= 1440 && h.resting_hr);
  if (late.length >= 4 && early.length >= 4) {
    const diff = avg(late.map((h) => h.resting_hr)) - avg(early.map((h) => h.resting_hr));
    out.push(['heart-pulse', `After bedtimes past 12:30 am your resting heart rate runs <b>${Math.abs(diff).toFixed(1)} bpm ${diff >= 0 ? 'higher' : 'lower'}</b> than after nights asleep by midnight.`]);
  }
  // 5. weekday vs weekend steps
  const dow = (d) => new Date(d + 'T12:00').getDay();
  const we = health.filter((h) => [0, 6].includes(dow(h.date))), wd = health.filter((h) => ![0, 6].includes(dow(h.date)));
  if (we.length >= 4 && wd.length >= 4) {
    const d = avg(we.map((h) => h.steps)) / avg(wd.map((h) => h.steps)) - 1;
    out.push(['calendar', `Weekends are your ${d >= 0 ? 'more' : 'less'} active days: <b>${Math.abs(Math.round(d * 100))}% ${d >= 0 ? 'more' : 'fewer'}</b> steps than weekdays.`]);
  }
  // 6. consistent sleep streak
  let streak = 0;
  for (let d = today(); H.get(d) && H.get(d).sleep_minutes >= 420; d = prevDay(d)) streak++;
  if (streak >= 2) out.push(['sparkles', `You’re on a <b>${streak}-night streak</b> of 7h+ sleep. Keep it going tonight.`]);
  return out;
}

function trend(diff, { unit = '', goodUp = true, fmt = (v) => v, words, span = 30 } = {}) {
  if (diff == null || Number.isNaN(diff) || Math.abs(diff) < 0.5) return html`<span class="c-trend">Same as previous ${span} days</span>`;
  const up = diff > 0; const good = up === goodUp;
  const label = words ? (up ? words[0] : words[1]) : up ? '▲' : '▼';
  return html`<span class="c-trend ${good ? 'up' : 'down'}">${words ? '' : label + ' '}${fmt(Math.abs(diff))}${unit}${words ? ' ' + label : ''} vs prev ${span} days</span>`;
}

function dayModal(db, date, existing) {
  const r = existing || { date: date || today() };
  const body = html`
    ${field('Date', input('date', r.date, 'date', 'required'))}
    <div class="c-form2">${field('Bedtime', input('bedtime', r.bedtime, 'time'))}${field('Wake time', input('wake_time', r.wake_time, 'time'))}</div>
    <div class="c-form2">${field('Total sleep (hours)', input('sleep_hours', r.sleep_minutes ? (r.sleep_minutes / 60).toFixed(2) : '', 'number', 'step="0.05" min="0" max="16" placeholder="auto from times"'))}
      ${field('Resting HR (bpm)', input('resting_hr', r.resting_hr, 'number', 'min="30" max="120"'))}</div>
    <div class="c-form3">${field('Deep (min)', input('sleep_deep', r.sleep_deep, 'number', 'min="0"'))}${field('Core (min)', input('sleep_core', r.sleep_core, 'number', 'min="0"'))}${field('REM (min)', input('sleep_rem', r.sleep_rem, 'number', 'min="0"'))}</div>
    ${field('Steps', input('steps', r.steps, 'number', 'min="0" step="1"'))}`;
  modal({
    title: existing ? `Edit ${fmtDate(r.date, { weekday: 'short', month: 'short', day: 'numeric' })}` : 'Log a day', body, submitLabel: 'Save',
    onSubmit: async (f) => {
      let mins = f.sleep_hours != null ? Math.round(f.sleep_hours * 60) : null;
      if (mins == null && f.bedtime && f.wake_time) mins = (toMin(f.wake_time) + 1440 - toMin(f.bedtime)) % 1440;
      const row = { date: f.date, bedtime: f.bedtime, wake_time: f.wake_time, sleep_minutes: mins, sleep_deep: f.sleep_deep, sleep_core: f.sleep_core, sleep_rem: f.sleep_rem, steps: f.steps, resting_hr: f.resting_hr };
      if (existing && existing.date !== f.date) await db.remove('health_daily', existing.id);
      await db.upsertBy('health_daily', ['date'], row);
      toast('Health day saved');
    },
    danger: existing ? { label: 'Delete day', onClick: async () => { await db.remove('health_daily', existing.id); toast('Day deleted'); } } : null,
  });
}

export default {
  title: 'Health',
  async render(el, ctx) {
    const { db } = ctx;
    const [health, journal, habits, logs] = await Promise.all([
      db.list('health_daily', { order: 'date' }), db.list('journal_entries'), db.list('habits'), db.list('habit_logs'),
    ]);
    const t = today();
    const RANGES = [7, 30, 90]; const span = RANGES.includes(Number(ctx.query.get('range'))) ? Number(ctx.query.get('range')) : 30;
    const from30 = iso(addDays(new Date(), -(span - 1))), from60 = iso(addDays(new Date(), -(span * 2 - 1)));
    const last30 = health.filter((r) => r.date >= from30 && r.date <= t);
    const prev30 = health.filter((r) => r.date >= from60 && r.date < from30);
    const rangeChips = chips(RANGES.map((n) => [String(n), `${n} days`]), String(span), 'range');
    const A = (rows, f) => avg(rows.map(f));
    const sl = A(last30, (r) => r.sleep_minutes), slP = A(prev30, (r) => r.sleep_minutes);
    const st = A(last30, (r) => r.steps), stP = A(prev30, (r) => r.steps);
    const hr = A(last30, (r) => r.resting_hr), hrP = A(prev30, (r) => r.resting_hr);
    const bt = A(last30, (r) => nightMin(r.bedtime)), btP = A(prev30, (r) => nightMin(r.bedtime));
    const latest = health[health.length - 1];
    const recentIds = new Set(habits.filter((x) => x.year >= new Date().getFullYear() - 1).map((x) => x.id));
    const ins = insights(health.filter((r) => r.date >= iso(addDays(new Date(), -119))), journal, habits.filter((x) => recentIds.has(x.id)), logs.filter((l) => recentIds.has(l.habit_id)));

    const stat = (label, value, tr, ic) => html`<section class="card c-hstat"><div class="row"><span class="c-emoji holo">${lucide(ic, 16)}</span><span class="small muted">${label}</span></div>
      <div class="c-hval">${value}</div>${tr}</section>`;

    const syncCard = card({
      title: 'Apple Health sync', meta: latest ? `Last day: ${fmtDate(latest.date, { month: 'short', day: 'numeric' })}` : 'Not connected',
      cls: 'c-sync',
      body: html`<p class="small ink2">Apple Health has no web API, so a free iOS Shortcut sends your data to Mel OS once a day.</p>
        <ol class="c-steps">
          <li><b>Shortcuts → Automation → Time of Day</b> (e.g. 9:00 am, daily, run immediately).</li>
          <li><b>Find Health Samples</b> for Sleep Analysis, Steps and Resting Heart Rate from yesterday.</li>
          <li><b>Get Contents of URL</b> → POST the values as JSON to the <code>health-ingest</code> Edge Function with your Mel OS token.</li>
        </ol>
        <p class="tiny muted">Sleep also auto-fills habits like “Asleep before 12” and “Up by 8”, and Apple Watch workouts sent the same way land in <a href="#/workouts">Workouts</a>.</p>
        <div class="row wrap"><a class="btn btn-sm" href="#/account">Set up in Account</a><button class="btn btn-sm btn-ghost" data-act="add">Log a day by hand</button></div>`,
    });

    if (!health.length) {
      render(el, html`<div class="pg-health">${pageHead('Health', 'Sleep, steps and heart rate from Apple Health', html`<button class="btn btn-primary" data-act="add">${icon.plus(14)} Log a day</button>`)}
        <div class="grid cols-2">${card({ body: html`<div class="empty">No health data yet. Connect the Apple Health Shortcut or log a day by hand.</div>` })}${syncCard}</div></div>`);
    } else {
      const nights = health.filter((r) => r.date <= t).slice(span === 7 ? -7 : -14);
      const days30 = health.filter((r) => r.date >= from30 && r.date <= t);
      const recent = [...health].filter((r) => r.date <= t).slice(-10).reverse();
      const stageAvg = STAGES.map(([k, l, c]) => [l, c, A(nights, (r) => r[k])]);
      render(el, html`<div class="pg-health">
        ${pageHead('Health', `Last ${span} days · ${health.length} days synced from Apple Health`, html`${rangeChips}<button class="btn btn-primary" data-act="add">${icon.plus(14)} Log a day</button>`)}
        <div class="grid cols-4 c-two">
          ${stat('Avg sleep', fmtHM(sl), trend(sl - slP, { span, fmt: (v) => `${Math.round(v)}m` }), 'bed')}
          ${stat('Avg steps', fmtInt(st), trend(stP ? ((st - stP) / stP) * 100 : null, { span, fmt: (v) => `${Math.round(v)}%` }), 'footprints')}
          ${stat('Resting HR', html`${hr ? hr.toFixed(0) : '–'}<small> bpm</small>`, trend(hr - hrP, { span, goodUp: false, fmt: (v) => v.toFixed(1), unit: ' bpm' }), 'heart-pulse')}
          ${stat('Avg bedtime', bt ? fmtClock(minToTime(bt)) : '–', trend(bt - btP, { span, goodUp: false, fmt: (v) => `${Math.round(v)}m`, words: ['later', 'earlier'] }), 'moon')}
        </div>
        <div class="grid c-health-main mt-20">
          ${card({
            title: 'Sleep stages', meta: `Last ${nights.length} nights`,
            body: html`<div class="c-legend">${stageAvg.map(([l, c, v]) => html`<span><i style="background:${c}"></i>${l} · avg ${fmtHM(v)}</span>`)}</div>${sleepChart(nights)}`,
          })}
          ${card({
            title: 'Insights', meta: 'From Health, Journal + Habits', cls: 'c-insights',
            body: ins.length ? html`<div class="stack">${ins.map(([ic, txt]) => html`<div class="c-ins"><span class="c-emoji holo">${lucide(ic, 14)}</span><p class="small ink2">${raw(txt)}</p></div>`)}</div>`
              : html`<div class="empty">Keep logging sleep, journal and habits. Insights appear after a couple of weeks.</div>`,
          })}
        </div>
        <div class="grid cols-2 mt-20">
          ${card({ title: 'Steps', meta: `Last ${span} days · avg ${fmtInt(st)}`, body: stepsChart(days30) })}
          ${card({ title: 'Resting heart rate', meta: `Last ${span} days · avg ${hr ? hr.toFixed(0) : '–'} bpm`, body: hrChart(days30) })}
        </div>
        <div class="grid c-health-main mt-20">
          ${card({
            title: 'Recent days', meta: 'Tap a row to edit',
            body: html`<div class="c-scroll"><table class="c-table">
              <thead><tr><th>Date</th><th>Sleep</th><th>Bedtime</th><th>Wake</th><th class="r">Steps</th><th class="r">RHR</th></tr></thead>
              <tbody>${recent.map((r) => html`<tr data-act="edit" data-date="${r.date}"><td>${fmtDate(r.date, { weekday: 'short', month: 'short', day: 'numeric' })}</td>
                <td>${fmtHM(r.sleep_minutes)}</td><td>${fmtClock(r.bedtime)}</td><td>${fmtClock(r.wake_time)}</td><td class="r num">${fmtInt(r.steps)}</td><td class="r num">${r.resting_hr ?? '–'}</td></tr>`)}</tbody></table></div>`,
          })}
          ${syncCard}
        </div>
      </div>`);
    }

    return on(el, 'click', '[data-act]', (e, b) => {
      const a = b.dataset.act;
      if (a === 'range') return ctx.navigate(b.dataset.value === '30' ? 'health' : `health?range=${b.dataset.value}`);
      if (a === 'add') return dayModal(db, t, health.find((r) => r.date === t) || null);
      if (a === 'edit') { const r = health.find((x) => x.date === b.dataset.date); return dayModal(db, b.dataset.date, r || null); }
    });
  },
};
