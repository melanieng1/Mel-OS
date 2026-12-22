// Journal: daily entry composer (ring of mood stickers, energy, weather, diary typed or spoken + clean-up, photos,
// auto "today" chips), a small year-in-pixels widget, and past entries as a month calendar of stickers: tap a day
// to see its entry card. Mentions of people create person_notes (source 'journal').
import { html, raw, esc, render, on, pageHead, thumb, empty, toast, icon, lucide, iso, today, parseDate, addDays, fmtDate, fmtLong, money, MONTHS, dictate } from '../ui.js';
import { cleanUp } from '../clean-text.js';
import { pickPhoto } from './d-img.js';
import { fmtClock } from './c-util.js';
import { MOODS } from '../schema.js';
import { moodSticker, entrySticker, stickerInfo, STICKER_PAGES, STICKERS, WEATHER, WEATHER_LABEL, MOOD_COLORS, MOOD_LABEL } from './b-mood.js';
import { loadCycle, phaseChipHtml } from './e-cycle-lib.js';
import { evDays } from './b-cal.js';

let draft = null; // { date, mood, sticker, weather, energy, tags, text, photos } — survives re-renders until saved
let book = null; // past-entries calendar: { month: 'YYYY-MM', day, view: 'cal' | 'list' } — kept while you move around the page

const escRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/** People mentioned in text: full name or first name, as a whole word. Returns [{person, sentence}] */
export function findMentions(text, people) {
  const out = [];
  if (!text) return out;
  const sentences = text.split(/(?<=[.!?\n])\s+/);
  for (const p of people) {
    if (!p.name) continue;
    const first = p.name.trim().split(/\s+/)[0];
    const re = new RegExp(`\\b(${escRe(p.name.trim())}|${escRe(first)})\\b`);
    if (first.length < 2 || !re.test(text)) continue;
    out.push({ person: p, sentence: (sentences.find((s) => re.test(s)) || text).trim().slice(0, 280) });
  }
  return out;
}

export default {
  title: 'Journal',
  manualRefresh: true,
  async render(el, ctx) {
    const { db, query, navigate } = ctx;
    const t0 = today();
    const date = /^\d{4}-\d{2}-\d{2}$/.test(query.get('date') || '') ? query.get('date') : t0;
    const year = Number(query.get('year')) || Number(date.slice(0, 4));
    const qs = (patch) => {
      const p = { date: date === t0 ? null : date, year: year === Number(date.slice(0, 4)) ? null : year, ...patch };
      const s = Object.entries(p).filter(([, v]) => v != null && v !== '').map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join('&');
      return `journal${s ? `?${s}` : ''}`;
    };

    const [cyc, entries, todos, logs, habits, expenses, events, health, people, workouts, thoughts, aiClean] = await Promise.all([
      loadCycle(db).catch(() => null),
      db.list('journal_entries', { order: '-date' }), db.list('todos'), db.list('habit_logs', { where: { date } }), db.list('habits'),
      db.list('expenses', { where: { date } }), db.list('events'), db.list('health_daily', { where: { date } }), db.list('people'),
      db.list('workouts', { where: { date } }).catch(() => []),
      db.list('thoughts', { filter: (t) => t.created_at && iso(new Date(t.created_at)) === date }).catch(() => []),
      db.setting('journal_ai_clean', false).catch(() => false),
    ]);
    let entry = entries.find((e) => e.date === date) || null;
    // Cycle phase next to mood (owner can turn this off on the Cycle page).
    const cycS = cyc && cyc.prefs.show_in_journal ? cyc.S : null;
    const phase = (d) => raw(phaseChipHtml(d, cycS));
    if (!draft || draft.date !== date) {
      draft = { date, mood: entry?.mood || null, sticker: entry?.sticker || null, weather: entry?.weather || null, energy: entry?.energy || null, tags: [...(entry?.tags || [])], text: entry?.text || '', photos: [...(entry?.photos || [])] };
    }
    if (!book) book = { month: date.slice(0, 7), day: date, view: 'cal' };

    /* ---------- auto "today" chips ---------- */
    const doneTodos = todos.filter((t) => t.done && t.done_at && iso(new Date(t.done_at)) === date);
    const habitsDone = logs.filter((l) => l.done).length;
    const habitsTotal = habits.filter((h) => !h.archived && (!h.year || h.year === Number(date.slice(0, 4)))).length;
    const spend = expenses.reduce((s, x) => s + (Number(x.amount) || 0), 0);
    const dayEvents = events.filter((e) => evDays(e).includes(date));
    const hd = health[0];
    const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
    const autoChips = [
      doneTodos.length ? ['todos', 'square-check', `${plural(doneTodos.length, 'to-do')} done`] : null,
      habitsTotal || habitsDone ? ['habits', 'flame', `${habitsDone}${habitsTotal ? `/${habitsTotal}` : ''} habits`] : null,
      workouts.length ? ['workouts', 'dumbbell', `${plural(workouts.length, 'workout')} · ${workouts[0].title || workouts[0].kind}`] : null,
      dayEvents.length ? ['calendar?view=day&date=' + date, 'calendar', `${plural(dayEvents.length, 'event')}${dayEvents[0] ? ` · ${dayEvents[0].title}` : ''}`] : null,
      thoughts.length ? ['thought-dump?view=list', 'brain', `${plural(thoughts.length, 'thought')} captured`] : null,
      spend ? ['expenses', 'wallet', `${money(spend)} spent`] : null,
      hd?.steps ? ['health', 'footprints', `${Number(hd.steps).toLocaleString('en-CA')} steps`] : null,
      hd?.sleep_minutes ? ['health', 'moon', `${Math.floor(hd.sleep_minutes / 60)}h ${hd.sleep_minutes % 60}m sleep`] : null,
    ].filter(Boolean);

    /* ---------- stats ---------- */
    const byDate = Object.fromEntries(entries.map((e) => [e.date, e]));
    let streak = 0;
    for (let d = byDate[t0] ? parseDate(t0) : addDays(parseDate(t0), -1); byDate[iso(d)]; d = addDays(d, -1)) streak++;
    const last30 = entries.filter((e) => e.date > iso(addDays(new Date(), -30)) && e.date <= t0);
    const avgEnergy = last30.filter((e) => e.energy).length ? (last30.reduce((s, e) => s + (e.energy || 0), 0) / last30.filter((e) => e.energy).length).toFixed(1) : '—';
    const moodCounts = MOODS.map(([k]) => [k, last30.filter((e) => e.mood === k).length]);
    const topMood = [...moodCounts].sort((a, b) => b[1] - a[1])[0];

    /* ---------- composer parts ---------- */
    const photosHtml = () => html`${draft.photos.map((u, i) => html`<div class="jr-photo">${thumb(u, u)}<button data-act="rmphoto" data-value="${i}" aria-label="Remove photo">×</button></div>`)}`;
    const isToday = date === t0;
    const mentions = findMentions(draft.text, people);

    const pixels = () => {
      const rows = MONTHS.map((m, mi) => {
        const dim = new Date(year, mi + 1, 0).getDate();
        return html`<span class="jr-mlabel">${m.slice(0, 1)}<span class="jr-mfull">${m.slice(1, 3)}</span></span>${[...Array(31)].map((_, di) => {
          if (di >= dim) return raw('<i class="x"></i>');
          const d = `${year}-${String(mi + 1).padStart(2, '0')}-${String(di + 1).padStart(2, '0')}`;
          const e = byDate[d];
          const fut = d > t0;
          return html`<i class="${fut ? 'fut' : ''} ${d === date ? 'sel' : ''}" data-day="${d}" title="${fmtDate(d, { weekday: 'short', month: 'short', day: 'numeric' })}${e?.mood ? ` · ${MOOD_LABEL[e.mood]}` : ''}" style="${e?.mood ? `background:${MOOD_COLORS[e.mood]}` : ''}"></i>`;
        })}`;
      });
      return html`<div class="jr-pixels">${rows}</div>`;
    };
    const yearEntries = entries.filter((e) => e.date.startsWith(String(year)));
    const yearYears = [...new Set([Number(t0.slice(0, 4)), ...entries.map((e) => Number(e.date.slice(0, 4)))])].sort();

    /* ---------- mood ring: 6 pages of 10 stickers around "Hi, how are you today?" ---------- */
    const pageOf = (id) => Math.max(0, STICKER_PAGES.findIndex((p) => p.key === stickerInfo(id)?.page));
    let ringPage = draft.sticker ? pageOf(draft.sticker) : draft.mood ? Math.max(0, STICKER_PAGES.findIndex((p) => p.mood === draft.mood)) : 0;
    let ringOpen = !draft.mood;
    const question = isToday ? 'Hi, how are you today?' : `How were you on ${fmtDate(date, { month: 'short', day: 'numeric' })}?`;
    const moodHtml = () => {
      if (!ringOpen && draft.mood) {
        const st = stickerInfo(draft.sticker);
        return html`<div class="jr-chosen">
          <button type="button" class="jr-chosen-st" data-act="ring" aria-label="Change mood sticker">${entrySticker(draft, 84)}</button>
          <div class="stack grow" style="gap:2px"><b class="jr-chosen-name">${st ? st.name : MOOD_LABEL[draft.mood]}</b><span class="small muted">Feeling ${(MOOD_LABEL[draft.mood] || '').toLowerCase()}</span></div>
          <button type="button" class="btn btn-sm" data-act="ring">${lucide('pencil', 13)} Change</button></div>`;
      }
      const pg = STICKER_PAGES[ringPage];
      return html`<div class="jr-ringwrap"><div class="jr-ring" role="radiogroup" aria-label="Mood sticker: ${pg.label}">
          <div class="jr-ring-q"><span class="jr-tape">${question}</span><span class="tiny muted">${pg.label} · ${ringPage + 1} of ${STICKER_PAGES.length}</span></div>
          ${STICKERS.filter((x) => x.page === pg.key).map((x, i) => html`<button type="button" class="jr-st ${draft.sticker === x.id ? 'on' : ''}" style="--a:${-18 + 36 * i}deg" data-act="sticker" data-value="${x.id}" role="radio" aria-checked="${draft.sticker === x.id}" aria-label="${x.name}">${moodSticker(x.mood, 64, x.id)}</button>`)}
        </div>
        <div class="jr-ring-nav">
          <button type="button" class="jr-arrow" data-act="page" data-value="-1" aria-label="Previous stickers" ${ringPage === 0 ? raw('disabled') : ''}>${lucide('arrow-left', 22, 2.4)}</button>
          <span class="jr-ring-dots">${STICKER_PAGES.map((p, i) => html`<button type="button" class="${i === ringPage ? 'on' : ''}" data-act="pageto" data-value="${i}" aria-label="${p.label} stickers" title="${p.label}"></button>`)}</span>
          <button type="button" class="jr-arrow" data-act="page" data-value="1" aria-label="More stickers" ${ringPage === STICKER_PAGES.length - 1 ? raw('disabled') : ''}>${lucide('arrow-right', 22, 2.4)}</button>
        </div>
        ${draft.mood ? html`<button type="button" class="btn btn-ghost btn-sm jr-ring-keep" data-act="ringdone">Keep ${stickerInfo(draft.sticker)?.name || MOOD_LABEL[draft.mood]}</button>` : ''}</div>`;
    };
    const weatherHtml = () => html`<button type="button" class="btn btn-sm jr-wbtn ${draft.weather ? 'set' : ''}" data-act="weather" aria-expanded="false">${lucide(draft.weather || 'cloud-sun', 15)}<span>${draft.weather ? WEATHER_LABEL[draft.weather] : 'Add weather'}</span></button>
      <div class="jr-wpop" data-wpop hidden><div class="spread"><b class="small">Weather</b>${draft.weather ? html`<button type="button" class="btn btn-ghost btn-sm" data-act="setweather" data-value="">Clear</button>` : ''}</div>
        <div class="jr-wgrid">${WEATHER.map(([k, l]) => html`<button type="button" class="${draft.weather === k ? 'on' : ''}" data-act="setweather" data-value="${k}" aria-label="${l}" title="${l}">${lucide(k, 24, 1.7)}</button>`)}</div></div>`;

    /* ---------- past entries: a month of stickers; tap a day for its card ---------- */
    const monthLen = (m) => new Date(Number(m.slice(0, 4)), Number(m.slice(5, 7)), 0).getDate();
    const bookTitle = () => html`<span class="jr-book-year">${book.month.slice(0, 4)}</span><span class="jr-tape jr-tape-lg">${MONTHS[Number(book.month.slice(5, 7)) - 1]}</span>`;
    const dayCard = (d, e) => {
      const dt = parseDate(d);
      const dow = `${fmtDate(d, { weekday: 'short' }).replace(/\.$/, '')}.`;
      const md = `${String(dt.getMonth() + 1).padStart(2, '0')}.${String(dt.getDate()).padStart(2, '0')}`;
      const head = html`<div class="jr-dc-date"><span>${dow}</span><b>${md}</b>${d.slice(0, 4) !== book.month.slice(0, 4) ? html`<span class="tiny muted">${d.slice(0, 4)}</span>` : ''}</div>`;
      if (!e) return html`<article class="jr-dc empty">${head}
          <div class="jr-dc-st"><span class="jr-wob"></span></div>
          <p class="small muted">${d > t0 ? 'This day hasn’t happened yet.' : 'No entry for this day.'}</p>
          ${d <= t0 ? html`<button type="button" class="btn btn-sm" data-act="goto" data-value="${d}">${lucide('pen-line', 13)} Write for ${d === t0 ? 'today' : fmtDate(d, { month: 'short', day: 'numeric' })}</button>` : ''}
        </article>`;
      const st = stickerInfo(e.sticker);
      return html`<article class="jr-dc">${head}
          ${e.weather ? html`<span class="jr-dc-weather" title="${WEATHER_LABEL[e.weather] || ''}">${lucide(e.weather, 28, 1.6)}</span>` : ''}
          <div class="jr-dc-st">${e.mood ? entrySticker(e, 104) : html`<span class="jr-wob"></span>`}</div>
          <span class="jr-tape jr-dc-tape" style="--tape:${MOOD_COLORS[e.mood] || '#A9D8B0'}" title="${e.energy ? `Energy ${e.energy}/5` : 'Energy not logged'}">${e.energy ? html`${lucide('zap', 13)}${e.energy}` : lucide('heart', 14)}</span>
          <p class="jr-dc-text ${e.text ? '' : 'muted'}">${e.text || 'No words, just a mood.'}</p>
          ${(e.photos || []).length ? html`<div class="jr-dc-photos">${e.photos.slice(0, 4).map((u) => thumb(u, u))}</div>` : ''}
          <div class="jr-dc-foot"><span class="tiny muted">${st ? `${st.name} · ` : ''}${MOOD_LABEL[e.mood] || ''}</span>
            ${e.date === date ? html`<span class="tiny muted">Open above</span>` : html`<button type="button" class="btn btn-sm" data-act="goto" data-value="${e.date}">${lucide('pencil', 13)} Edit</button>`}</div>
        </article>`;
    };
    const bookHtml = (q = '') => {
      if (q) {
        const list = entries.filter((x) => (x.text || '').toLowerCase().includes(q) || (stickerInfo(x.sticker)?.name || '').toLowerCase().includes(q));
        return html`<p class="small muted jr-book-found">${list.length} ${list.length === 1 ? 'entry' : 'entries'} match “${q}”</p>
          ${list.length ? html`<div class="jr-cards">${list.slice(0, 40).map((x) => dayCard(x.date, x))}</div>` : empty('No entries match that search.')}`;
      }
      const m = book.month;
      const inMonth = entries.filter((x) => x.date.startsWith(m)).sort((a, b) => a.date.localeCompare(b.date));
      if (book.view === 'list') return inMonth.length ? html`<div class="jr-cards">${[...inMonth].reverse().map((x) => dayCard(x.date, x))}</div>` : empty(`No entries in ${MONTHS[Number(m.slice(5, 7)) - 1]} yet`);
      const sel = book.day && book.day.startsWith(m) ? book.day : (byDate[date] && date.startsWith(m) ? date : inMonth.at(-1)?.date || (t0.startsWith(m) ? t0 : `${m}-01`));
      return html`<div class="jr-book-cal">
        <div class="jr-cal">${[...Array(monthLen(m))].map((_, i) => {
          const d = `${m}-${String(i + 1).padStart(2, '0')}`; const e = byDate[d]; const fut = d > t0;
          return html`<button type="button" class="jr-day ${e?.mood ? 'has' : e ? 'words' : ''} ${fut ? 'fut' : ''} ${d === sel ? 'sel' : ''} ${d === t0 ? 'today' : ''}" data-day="${d}" aria-pressed="${d === sel}" aria-label="${fmtDate(d, { weekday: 'long', month: 'long', day: 'numeric' })}${e ? ` · ${stickerInfo(e.sticker)?.name || MOOD_LABEL[e.mood] || 'entry'}` : ''}">
            ${e?.mood ? entrySticker(e, 72) : html`<span>${d === t0 ? 'Today' : i + 1}</span>`}</button>`;
        })}</div>
        <div class="jr-book-day" data-bookday>${dayCard(sel, byDate[sel])}</div>
      </div>`;
    };

    render(el, html`<div class="pg-journal">
      ${pageHead('Journal', isToday ? fmtLong(new Date()) : fmtLong(parseDate(date)), html`
        <div class="row" style="gap:4px">
          <button class="btn btn-ghost icon-btn" data-act="goto" data-value="${iso(addDays(parseDate(date), -1))}" aria-label="Previous day">${icon.back()}</button>
          <input type="date" class="input jr-datepick" value="${date}" max="${t0}" data-datepick>
          <button class="btn btn-ghost icon-btn" data-act="goto" data-value="${iso(addDays(parseDate(date), 1))}" aria-label="Next day" ${date >= t0 ? raw('disabled') : ''}>${icon.chevron()}</button>
        </div>
        ${!isToday ? html`<button class="btn btn-sm" data-act="goto" data-value="${t0}">Today</button>` : ''}`)}

      <div class="grid main-side">
        <section class="card jr-composer">
          <div class="card-head"><h3 class="card-title">${isToday ? 'Today’s entry' : fmtDate(date, { weekday: 'long', month: 'short', day: 'numeric' })}</h3>
            <span class="card-meta row" style="gap:8px">${phase(date)}<span data-status>${entry ? 'Saved · edit anytime' : 'New entry · saves as you go'}</span></span></div>
          <div class="jr-moodpick" data-moodpick>${moodHtml()}</div>
          <div class="row wrap jr-energy-row"><span class="caps">Energy</span>
            <div class="jr-energy">${[1, 2, 3, 4, 5].map((n) => html`<button class="${draft.energy && n <= draft.energy ? 'on' : ''}" data-act="energy" data-value="${n}" aria-label="Energy ${n}">${n}</button>`)}</div>
            <span class="small muted" data-energylabel>${['', 'drained', 'low', 'steady', 'good', 'buzzing'][draft.energy || 0]}</span>
            <span class="jr-weather" data-weather>${weatherHtml()}</span>
          </div>
          <div class="jr-voice">
            <button type="button" class="btn btn-sm jr-talk" data-act="talk" aria-pressed="false">${lucide('mic', 14)}<span>Dictate</span></button>
            <button type="button" class="btn btn-sm" data-act="clean">${lucide('wand-sparkles', 14)}<span>Clean up</span></button>
            <span class="tiny muted" data-voicestatus>Dictate instead of typing. Clean up removes “um”, “like” and repeats.</span>
          </div>
          <textarea class="textarea jr-text" data-text placeholder="What happened, what you felt, what you want to remember… or tap Dictate">${draft.text}</textarea>
          <div class="jr-clean" data-clean hidden></div>
          <div class="jr-mentions small muted" data-mentions>${mentions.length ? html`Will add a note to ${mentions.map((m, i) => html`${i ? ', ' : ''}<a href="#/people/${m.person.id}">${m.person.name}</a>`)}` : ''}</div>
          <div class="stack" style="gap:8px">
            <span class="caps">Photos</span>
            <div class="jr-photos" data-photos>${photosHtml()}</div>
            <form class="row jr-photoform" data-photoform><button type="button" class="btn btn-sm" data-act="upload">${lucide('upload', 13)} Upload</button><input class="input" name="url" type="url" placeholder="or paste an image link"><button class="btn btn-sm">${icon.plus(13)} Add</button></form>
          </div>
          <div class="spread jr-actions">
            ${entry ? html`<button class="btn btn-ghost btn-danger btn-sm" data-act="delete">${icon.trash(14)} Delete</button>` : html`<span></span>`}
            <button class="btn btn-primary" data-act="save">${entry ? 'Save changes' : 'Save entry'}</button>
          </div>
        </section>

        <aside class="stack" style="gap:20px">
          <section class="card">
            <div class="card-head"><h3 class="card-title">${isToday ? 'Today' : fmtDate(date)} across Mel OS</h3></div>
            <div class="chips">${autoChips.length ? autoChips.map(([href, ic, label]) => html`<a class="chip jr-auto" href="#/${href}">${lucide(ic, 13)}${label}</a>`) : html`<span class="small muted">Nothing logged in other tabs yet.</span>`}</div>
          </section>
          <section class="card">
            <div class="card-head"><h3 class="card-title">Last 30 days</h3></div>
            <div class="grid cols-2" style="gap:12px">
              <div class="stat"><span class="label">Streak</span><span class="value num">${streak}<span class="small muted"> day${streak === 1 ? '' : 's'}</span></span></div>
              <div class="stat"><span class="label">Avg energy</span><span class="value num">${avgEnergy}</span></div>
            </div>
            <div class="jr-moodbars">${moodCounts.map(([k, n]) => html`<div class="jr-moodbar" title="${MOOD_LABEL[k]}: ${n}">
              <span class="bar"><span style="height:${last30.length ? Math.max(4, (n / last30.length) * 100) : 4}%;background:${MOOD_COLORS[k]}"></span></span>${moodSticker(k, 22)}<span class="tiny muted num">${n}</span></div>`)}</div>
            ${topMood && topMood[1] ? html`<p class="small muted">Mostly <b class="ink2" style="font-weight:500">${MOOD_LABEL[topMood[0]].toLowerCase()}</b> lately · ${last30.length} entries</p>` : ''}
          </section>
          <section class="card jr-pixcard">
            <div class="card-head"><h3 class="card-title">Year in pixels</h3>
              <div class="row jr-pixyears">${yearYears.length > 1 ? yearYears.map((y) => html`<button class="chip a-mini ${y === year ? 'active' : ''}" data-act="year" data-value="${y}">${y}</button>`) : html`<span class="card-meta">${year}</span>`}</div></div>
            ${pixels()}
            <div class="row wrap jr-legend">${MOODS.map(([k, l]) => html`<span class="row" title="${l}"><i style="background:${MOOD_COLORS[k]}"></i>${l}</span>`)}</div>
            <p class="tiny muted">${yearEntries.length} entries in ${year} · tap a day to open it</p>
          </section>
        </aside>
      </div>


      <section class="card mt-20 jr-book">
        <div class="jr-book-head">
          <div class="jr-book-l"><h3 class="card-title">Past entries</h3><span class="tiny muted">${entries.length} in all · tap a day</span></div>
          <div class="jr-book-nav">
            <button type="button" class="jr-arrow" data-act="month" data-value="-1" aria-label="Previous month">${lucide('arrow-left', 18, 2.4)}</button>
            <div class="jr-book-title" data-booktitle>${bookTitle()}</div>
            <button type="button" class="jr-arrow" data-act="month" data-value="1" aria-label="Next month" data-next ${book.month >= t0.slice(0, 7) ? raw('disabled') : ''}>${lucide('arrow-right', 18, 2.4)}</button>
          </div>
          <div class="jr-book-tools">
            <div class="seg" data-bookview>${[['cal', 'Calendar'], ['list', 'List']].map(([k, l]) => html`<button type="button" class="${book.view === k ? 'active' : ''}" data-act="bookview" data-value="${k}">${l}</button>`)}</div>
            <label class="a-search jr-search">${icon.search(14)}<input placeholder="Search entries…" data-search autocomplete="off"></label>
          </div>
        </div>
        <div data-book>${bookHtml()}</div>
      </section>
    </div>`);

    /* ---------- interactions ---------- */
    const $ = (s) => el.querySelector(s);
    const status = (t) => { const s_ = $('[data-status]'); if (s_) s_.textContent = t; };
    const paintPhotos = () => { $('[data-photos]').innerHTML = String(photosHtml()); };
    const paintMood = () => { $('[data-moodpick]').innerHTML = String(moodHtml()); };
    const paintWeather = () => { $('[data-weather]').innerHTML = String(weatherHtml()); };
    let bookQ = '';
    const paintBook = () => {
      $('[data-book]').innerHTML = String(bookHtml(bookQ));
      $('[data-booktitle]').innerHTML = String(bookTitle());
      $('[data-next]').disabled = book.month >= t0.slice(0, 7);
      el.querySelectorAll('[data-bookview] button').forEach((b) => b.classList.toggle('active', b.dataset.value === book.view));
    };

    /* Saving: every change autosaves after a short pause; "Save entry" saves now and refreshes the page.
       Saves run one after another so two quick saves can't both create the day's entry. */
    let chain = Promise.resolve(), timer = null;
    const d0 = draft; // the draft this page is editing (a later page render may replace the module's draft)
    const hasContent = () => !!(d0.mood || (d0.text || '').trim());
    const persist = () => (chain = chain.then(async () => {
      const text = (d0.text || '').trim();
      const saved = await db.upsertBy('journal_entries', ['date'], {
        date, mood: d0.mood, sticker: d0.sticker || null, weather: d0.weather || null, energy: d0.energy, tags: d0.tags, text: text || null, photos: d0.photos,
      });
      entry = saved;
      // keep the past-entries calendar in step (this page doesn't re-render on save)
      const at = entries.findIndex((x) => x.date === date); if (at >= 0) entries[at] = saved; else entries.unshift(saved);
      byDate[date] = saved; if (el.querySelector('[data-book]')) paintBook();
      // people mentions → person_notes (source 'journal'); drop notes for people no longer mentioned
      const found = findMentions(text, people);
      const existing = (await db.list('person_notes', { where: { source: 'journal', source_id: saved.id } }));
      for (const n of existing) if (!found.some((f) => f.person.id === n.person_id)) await db.remove('person_notes', n.id);
      for (const f of found) await db.upsertBy('person_notes', ['person_id', 'source_id'], { person_id: f.person.id, source_id: saved.id, source: 'journal', date, text: f.sentence });
      return found;
    }));
    function schedule() {
      clearTimeout(timer); timer = null;
      if (!hasContent()) { status(entry ? 'Saved · edit anytime' : 'New entry · saves as you go'); return; }
      status('Editing…');
      timer = setTimeout(async () => {
        timer = null; status('Saving…');
        try { await persist(); const n_ = new Date(); status(`Saved ${fmtClock(`${String(n_.getHours()).padStart(2, '0')}:${String(n_.getMinutes()).padStart(2, '0')}`)}`); } catch (err) { console.error(err); status('Could not save · try Save entry'); }
      }, 1200);
    }

    async function save() {
      clearTimeout(timer); timer = null;
      const txt = el.querySelector('[data-text]')?.value ?? d0.text;
      d0.text = txt;
      voice.stop();
      if (!hasContent()) { toast('Pick a mood or write a few words first'); return; }
      const found = await persist();
      draft = null;
      toast(found.length ? `Saved · noted ${found.map((f) => f.person.name.split(' ')[0]).join(', ')}` : 'Entry saved');
      ctx.refresh();
    }

    /* ---------- voice journaling: talk → transcript in the entry → optional clean-up ---------- */
    const ta = $('[data-text]');
    const vstat = (t) => { const v = $('[data-voicestatus]'); if (v) v.textContent = t; };
    let spoken = null; // { start, end }: the part of the text dictated in this visit (what Clean up works on)
    let aiOn = !!aiClean && db.mode === 'supabase';
    let talking = false; let prefix = '';
    const setTalk = (on_) => {
      talking = on_;
      const b = $('[data-act="talk"]'); if (!b) return;
      b.classList.toggle('on', on_); b.setAttribute('aria-pressed', on_);
      b.innerHTML = String(html`${lucide(on_ ? 'square' : 'mic', 14)}<span>${on_ ? 'Stop' : 'Dictate'}</span>`);
    };
    const voice = dictate({
      onText: (full, interim) => {
        const said = full.slice(prefix.length).trim();
        const value = (prefix + (prefix && said && !/\s$/.test(prefix) ? ' ' : '') + said).trimStart();
        spoken = { start: value.length - said.length, end: value.length };
        ta.value = value + (interim ? `${said ? ' ' : prefix && !/\s$/.test(prefix) ? ' ' : ''}${interim}` : '');
        d0.text = value; ta.scrollTop = ta.scrollHeight;
        schedule();
      },
      onState: (on_) => {
        setTalk(on_);
        if (on_) vstat('Listening… tap Stop when you’re done.');
        else if (spoken && spoken.end > spoken.start) { ta.value = d0.text; vstat('Transcribed and saved. Tap Clean up to tidy it, or keep it as is.'); }
        else vstat('Didn’t catch anything. Tap Dictate to try again.');
      },
      onError: (err) => { setTalk(false); vstat(err === 'unsupported' ? 'Dictation isn’t supported in this browser. Try Safari or Chrome, or your keyboard’s mic.' : err === 'not-allowed' ? 'Microphone blocked. Allow it in your browser settings.' : 'Dictation stopped. Tap Dictate to carry on.'); },
    });
    function toggleTalk() {
      if (talking) { voice.stop(); return; }
      closeClean();
      prefix = ta.value.replace(/\s+$/, '');
      if (prefix) prefix += prefix.endsWith('\n') ? '' : '\n\n';
      voice.start(prefix);
    }
    let cleanState = null; // { start, end, raw, clean, engine }
    async function openClean() {
      if (talking) voice.stop();
      const text = ta.value;
      const range = spoken && spoken.end <= text.length && spoken.end > spoken.start ? spoken : { start: 0, end: text.length };
      const raw_ = text.slice(range.start, range.end).trim();
      if (!raw_) { toast('Write or say something first'); return; }
      const box = $('[data-clean]'); box.hidden = false;
      box.innerHTML = String(html`<p class="small muted">${lucide('loader-circle', 13)} Cleaning up…</p>`);
      const r = await cleanUp(db, raw_, { ai: aiOn });
      cleanState = { ...range, raw: raw_, clean: r.text, engine: r.engine };
      box.innerHTML = String(html`<div class="spread wrap jr-clean-head"><b class="small">${spoken ? 'Your transcript' : 'Your entry'}, cleaned up</b>
          ${db.mode === 'supabase' ? html`<label class="tiny muted jr-ai"><input type="checkbox" data-ai ${aiOn ? raw('checked') : ''}> Use AI (sends this text to Google Gemini)</label>` : html`<span class="tiny muted">Cleaned on this device</span>`}</div>
        <div class="jr-clean-cols">
          <div class="jr-cv"><span class="caps">Raw transcript</span><p>${raw_}</p><button type="button" class="btn btn-sm" data-act="keep-raw">Keep raw</button></div>
          <div class="jr-cv jr-cv-clean"><span class="caps">Cleaned up${r.engine === 'ai' ? ' · AI' : ''}</span><p>${r.text}</p><button type="button" class="btn btn-sm btn-primary" data-act="use-clean">Use cleaned up</button></div>
        </div>`);
    }
    function closeClean(msg) { const box = $('[data-clean]'); if (box) { box.hidden = true; box.innerHTML = ''; } cleanState = null; if (msg) vstat(msg); }
    function useClean() {
      if (!cleanState) return;
      const before = ta.value; const { start, end, clean } = cleanState;
      const lead = before.slice(0, start); const tail = before.slice(end);
      ta.value = lead + clean + tail; d0.text = ta.value;
      spoken = spoken ? { start: lead.length, end: lead.length + clean.length } : null;
      closeClean('Using the cleaned-up version.'); schedule();
      toast('Using the cleaned-up version', 6000, { label: 'Undo', onClick: () => { ta.value = before; d0.text = before; spoken = null; schedule(); vstat('Back to the raw transcript.'); } });
    }

    const offs = [];
    offs.push(on(el, 'click', '[data-act]', async (e, t) => {
      const { act, value } = t.dataset;
      if (act === 'sticker') {
        const st = stickerInfo(value); if (!st) return;
        draft.sticker = st.id; draft.mood = st.mood; ringOpen = false; paintMood(); schedule();
        $('.jr-chosen-st')?.focus();
      } else if (act === 'ring') { ringOpen = true; paintMood(); $('.jr-st.on, .jr-st')?.focus(); }
      else if (act === 'ringdone') { ringOpen = false; paintMood(); }
      else if (act === 'page' || act === 'pageto') {
        ringPage = Math.min(STICKER_PAGES.length - 1, Math.max(0, act === 'page' ? ringPage + Number(value) : Number(value)));
        paintMood(); $(`.jr-ring-nav [data-act="${act}"][data-value="${value}"]`)?.focus();
      } else if (act === 'weather') {
        const pop = $('[data-wpop]'); pop.hidden = !pop.hidden; t.setAttribute('aria-expanded', !pop.hidden);
      } else if (act === 'setweather') { draft.weather = value || null; paintWeather(); schedule(); }
      else if (act === 'month') {
        const [y, m] = book.month.split('-').map(Number); const nd = new Date(y, m - 1 + Number(value), 1);
        const nm = `${nd.getFullYear()}-${String(nd.getMonth() + 1).padStart(2, '0')}`;
        if (nm > t0.slice(0, 7)) return;
        book.month = nm; book.day = null; paintBook();
      } else if (act === 'bookview') { book.view = value; paintBook(); }
      else if (act === 'energy') {
        draft.energy = draft.energy === Number(value) ? null : Number(value);
        el.querySelectorAll('.jr-energy button').forEach((b) => b.classList.toggle('on', !!draft.energy && Number(b.dataset.value) <= draft.energy));
        $('[data-energylabel]').textContent = ['', 'drained', 'low', 'steady', 'good', 'buzzing'][draft.energy || 0];
        schedule();
      } else if (act === 'talk') toggleTalk();
      else if (act === 'clean') openClean();
      else if (act === 'use-clean') useClean();
      else if (act === 'keep-raw') closeClean('Kept the raw transcript.');
      else if (act === 'rmphoto') { draft.photos.splice(Number(value), 1); paintPhotos(); schedule(); }
      else if (act === 'upload') {
        let u = null;
        try { u = await pickPhoto('journal', 1200); } catch (err) { console.error(err); toast('Couldn’t upload that photo'); }
        if (u) { draft.photos.push(u); paintPhotos(); schedule(); }
      }
      else if (act === 'save') save();
      else if (act === 'delete') {
        clearTimeout(timer); timer = null; await chain;
        if (!entry) return;
        const gone = entry;
        const notes = await db.list('person_notes', { where: { source: 'journal', source_id: gone.id } });
        for (const n of notes) await db.remove('person_notes', n.id);
        await db.remove('journal_entries', gone.id);
        draft = null; ctx.refresh();
        toast('Entry deleted', 6000, { label: 'Undo', onClick: async () => {
          const { id, created_at, updated_at, user_id, ...row } = gone;
          const back = await db.insert('journal_entries', row);
          for (const { id: _i, created_at: _c, updated_at: _u, user_id: _w, ...n } of notes) await db.insert('person_notes', { ...n, source_id: back.id });
          draft = null; toast('Entry restored'); ctx.refresh();
        } });
      } else if (act === 'goto') { if (value > t0) return; book.day = value; book.month = value.slice(0, 7); navigate(qs({ date: value === t0 ? null : value, year: null })); window.scrollTo({ top: 0, behavior: 'smooth' }); }
      else if (act === 'year') navigate(qs({ year: Number(value) === Number(date.slice(0, 4)) ? null : value }));
    }));
    offs.push(on(el, 'click', '.jr-day[data-day]', (e, c) => {
      book.day = c.dataset.day;
      el.querySelectorAll('.jr-day').forEach((b) => { const on_ = b === c; b.classList.toggle('sel', on_); b.setAttribute('aria-pressed', on_); });
      const box = $('[data-bookday]'); box.innerHTML = String(dayCard(book.day, byDate[book.day]));
      if (matchMedia('(max-width: 1100px)').matches) box.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); // card sits under the calendar here
    }));
    const offPop = (e) => { const pop = el.querySelector('[data-wpop]'); if (pop && !pop.hidden && !e.target.closest('[data-weather]')) { pop.hidden = true; el.querySelector('.jr-wbtn')?.setAttribute('aria-expanded', 'false'); } };
    document.addEventListener('click', offPop); offs.push(() => document.removeEventListener('click', offPop));
    offs.push(on(el, 'click', '.jr-pixels i[data-day]', (e, c) => {
      const d = c.dataset.day;
      if (d > t0) return;
      book.month = d.slice(0, 7); book.day = d;
      navigate(qs({ date: d === t0 ? null : d, year: null }));
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }));
    offs.push(on(el, 'input', '[data-text]', (e, ta) => {
      draft.text = ta.value; schedule();
      const m = findMentions(ta.value, people);
      $('[data-mentions]').innerHTML = m.length ? `Will add a note to ${m.map((x) => `<a href="#/people/${x.person.id}">${esc(x.person.name)}</a>`).join(', ')}` : '';
    }));
    offs.push(on(el, 'change', '[data-ai]', async (e, cb) => { await db.setSetting('journal_ai_clean', cb.checked).catch(() => {}); aiOn = cb.checked; openClean(); }));
    offs.push(on(el, 'keydown', '[data-text]', (e) => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); save(); } }));
    offs.push(on(el, 'change', '[data-datepick]', (e, inp) => { if (inp.value && inp.value <= t0) navigate(qs({ date: inp.value === t0 ? null : inp.value, year: null })); }));
    offs.push(on(el, 'submit', '[data-photoform]', (e, f) => {
      e.preventDefault();
      const u = f.url.value.trim();
      if (!/^https?:\/\/\S+$/i.test(u)) { toast('Paste an https:// image link'); return; }
      draft.photos.push(u); f.url.value = '';
      paintPhotos(); schedule();
    }));
    let sq;
    offs.push(on(el, 'input', '[data-search]', (e, inp) => {
      clearTimeout(sq);
      sq = setTimeout(() => {
        bookQ = inp.value.trim().toLowerCase(); paintBook();
      }, 120);
    }));
    return () => {
      voice.stop();
      offs.forEach((f) => f()); clearTimeout(sq);
      if (!location.hash.startsWith('#/journal')) book = null;
      if (timer) { clearTimeout(timer); timer = null; if (hasContent()) persist().catch(console.error); } // leaving mid-edit: save now
    };
  },
};
