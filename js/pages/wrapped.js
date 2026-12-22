// Yearly Wrapped: a "Play your Wrapped" video (c-wrap-player.js) plus a light stack of story cards for the year.
import { html, render, on, pageHead, money, lucide } from '../ui.js';
import { yearSwitch, fmtInt } from './c-util.js';
import { moodSticker } from './b-mood.js';
import { fmtKm } from './f-workout-lib.js';
import { wrapData } from './c-wrap-data.js';
import { openWrapped } from './c-wrap-player.js';

export default {
  title: 'Yearly Wrapped',
  async render(el, ctx) {
    const { db } = ctx;
    const cy = new Date().getFullYear();
    const year = Number(ctx.query.get('year')) || cy;
    const D = await wrapData(db, year);
    const { habits: h, journal: j, money: m, travel: tr, steps: st, workouts: w, thoughts: th, todos: td, people: pp } = D;

    const wLine = !w.count ? 'Log a workout to see it here'
      : [`${fmtInt(w.hours)} hours moving`, w.runKm ? `${fmtKm(w.runKm)} run` : '', w.longestKm ? `longest run ${fmtKm(w.longestKm)}` : ''].filter(Boolean).join(' · ');
    const stories = [
      { ic: lucide('flame', 18), big: fmtInt(h.done), label: 'habit check-ins', line: h.best ? `Best streak: ${h.best.n} days of ${h.best.name}` : 'Add habits to start your streaks', holo: 'holo' },
      { ic: lucide('trophy', 18), big: h.top ? `${Math.round(h.top.rate * 100)}%` : '–', label: h.top ? `${h.top.name}, your most consistent habit` : 'most consistent habit', line: h.top ? `Done ${Math.round(h.top.rate * 7 * 10) / 10} days a week on average` : '', holo: 'holo-3' },
      { ic: j.topMood ? moodSticker(j.topMood, 26, j.topSticker) : lucide('notebook-pen', 18), big: fmtInt(j.count), label: 'journal entries', line: j.topMood ? `Most often you felt ${j.topMoodName} (${j.topMoodDays} days)` : 'Your moods will show up here', holo: 'holo-2' },
      { ic: lucide('wallet', 18), big: money(m.spent, 0), label: 'spent this year', line: m.byCat[0] ? `Top category: ${m.byCat[0].c} (${money(m.byCat[0].v, 0)})${m.fun ? ` · most fun went to ${m.fun.c}` : ''}` : 'No expenses yet', holo: 'holo-4' },
      { ic: lucide('users', 18), big: fmtInt(pp.count), label: 'people in your year', line: pp.top[0] ? `Most: ${pp.top.slice(0, 3).map((p) => `${p.name.split(' ')[0]} (${p.n})`).join(', ')}` : 'Mention people in Thought Dump or Journal', holo: 'holo-2', people: pp.top.slice(0, 3) },
      { ic: lucide('map-pin', 18), big: fmtInt(tr.places), label: 'places visited', line: tr.places ? `${tr.cities} ${tr.cities === 1 ? 'city' : 'cities'} · ${tr.countries} ${tr.countries === 1 ? 'country' : 'countries'}${tr.top[0] ? ` · top spot ${tr.top[0].name} (${tr.top[0].score.toFixed(1)})` : ''}` : 'Rank places in Travel to fill this in', holo: 'holo-3' },
      { ic: lucide('footprints', 18), big: fmtInt(st.total), label: 'steps walked', line: st.bestDay ? `≈ ${fmtInt(st.km)} km · biggest day ${fmtInt(st.bestDay.steps)} steps` : 'Connect Apple Health to count your steps', holo: 'holo' },
      { ic: lucide('dumbbell', 18), big: fmtInt(w.count), label: 'workouts logged', line: wLine, holo: 'holo-3' },
      { ic: lucide('brain', 18), big: fmtInt(th.count), label: 'thoughts captured', line: th.topType ? `Mostly ${th.topType} (${th.topTypeCount})` : 'Dump a thought to start', holo: 'holo-2' },
      { ic: lucide('square-check', 18), big: fmtInt(td.done), label: 'to-dos completed', line: td.done ? 'Small wins add up.' : 'Finish a to-do to see it here', holo: 'holo-4' },
    ];

    render(el, html`<div class="pg-wrapped">
      ${pageHead('Yearly Wrapped', year === cy ? `Your ${year} so far` : `Your ${year} in review`, yearSwitch(year))}
      <section class="c-wr-hero holo">
        <div class="c-wr-hero-l">
          <span class="caps">Mel OS · Wrapped</span>
          <div class="row c-wr-yr"><h2 class="c-story-year">${year}</h2>${D.hasData ? html`<span class="tag c-wr-era">${lucide('sparkles', 12)} ${D.era.title}</span>` : ''}</div>
          <p class="c-story-line">${D.hasData ? `A year of ${fmtInt(h.done)} check-ins, ${fmtInt(j.count)} journal entries and ${fmtInt(tr.places)} places.` : 'Nothing here yet. Come back once the year has some memories.'}</p>
        </div>
        ${D.hasData ? html`<div class="c-wr-hero-r">
          <button class="c-wr-playbtn" data-act="play" aria-label="Play your Wrapped">${lucide('play', 30)}</button>
          <div class="stack" style="gap:8px"><button class="btn btn-primary" data-act="play">${lucide('play', 15)} Play your Wrapped</button>
            <button class="btn" data-act="save">${lucide('download', 15)} Save as video</button>
            <span class="tiny muted">About ${Math.round(estLength(D) / 5) * 5} seconds, with music</span></div>
        </div>` : ''}
      </section>
      <div class="c-wr-grid">
        ${stories.map((s, i) => html`<section class="c-wr-stat ${s.holo}" style="--i:${i}">
          <div class="spread"><span class="c-wr-ic">${s.ic}</span><span class="caps">${String(i + 1).padStart(2, '0')}</span></div>
          <div class="c-wr-big">${s.big}</div>
          <div class="c-wr-label">${s.label}</div>
          ${s.people?.length ? html`<div class="c-wr-people">${s.people.map((p) => html`<a class="c-wr-person" href="#/people/${p.id}" title="${p.name}: ${p.n} mentions"><span>${p.name.split(/\s+/).map((x) => x[0]).join('').slice(0, 2)}</span>${p.name.split(' ')[0]} <b class="num">${p.n}</b></a>`)}</div>`
            : s.line ? html`<p class="c-wr-line">${s.line}</p>` : ''}
        </section>`)}
      </div>
    </div>`);
    const offs = [
      on(el, 'click', '[data-act="year"]', (e, b) => ctx.navigate(`wrapped?year=${b.dataset.value}`)),
      on(el, 'click', '[data-act="play"]', () => openWrapped(D)),
      on(el, 'click', '[data-act="save"]', () => openWrapped(D, { record: true })),
    ];
    return () => offs.forEach((f) => f());
  },
};

/** Rough video length, for the hint under the buttons (the player decides the real scenes). */
function estLength(D) {
  return 6.5 + 7 + 10 + (D.moments.length ? 8 : 0) + (D.habits.count ? 7 : 0) + (D.habits.top ? 6.5 : 0) + (D.journal.count ? 7 : 0)
    + (D.travel.places ? 8 : 0) + (D.travel.top.length ? 7.5 : 0) + (D.money.spent ? 7 : 0) + (D.steps.total ? 6.5 : 0)
    + (D.workouts.count ? 7 : 0) + (D.thoughts.count ? 6.5 : 0) + (D.people?.top.length ? 7 : 0);
}
