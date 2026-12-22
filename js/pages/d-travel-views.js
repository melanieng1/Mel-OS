// Mel OS · Travel views: place page, calendar tab, trips tab, trip page, want-to-go tab.
import { html, raw, render, on, card, empty, toast, fmtDate, parseDate, daysBetween, iso, MONTHS, today, money, holoClass, esc, modal, lucide } from '../ui.js';
import { catLabel, catIcon, fmtScore, rankFlow, copyText, SENTIMENTS, rescoreCategory } from './d-rank.js';
import { S, inCat, inFilters, photoCredit, avg, been, tabs, catChips, scoreCircle, crumbs, placeRow, placeThumb, sourceBadge, sourceLabel, placeModal, visitModal, tripModal, fmtTime12, shareToken, shareUrl } from './d-travel-common.js';
import { buildSharePayload, shareDoc, DEFAULT_SHARE } from './d-share-view.js';
import { pickPhoto, filePhoto } from './d-img.js';
import { photoFor, cityOf } from './d-photos.js';

/** A trip's cover: its own, else its first city's photo, else its best-scored place photo. */
export const tripCover = (t, D) => t.cover_url
  || (t.cities || []).map((c) => cityOf(c)?.src).find(Boolean)
  || D.places.filter((p) => p.trip_id === t.id && (p.photos || []).length).sort((a, b) => (b.score ?? 0) - (a.score ?? 0)).map((p) => p.photos[0])[0] || null;

const sentLabel = (s) => (SENTIMENTS.find((x) => x[0] === s) || [, ''])[1];
const ord = (n) => `#${n}`;
const undoToast = (msg, undo, ms = 5000) => toast(msg, ms, { label: 'Undo', onClick: undo });
const xBtn = (act, id, label) => html`<button class="btn btn-ghost icon-btn" data-act="${act}" data-id="${id}" aria-label="${label}">${lucide('x', 15)}</button>`;

/* ---------------- Place page ---------------- */
export async function viewPlace(el, ctx, D, id) {
  const p = D.byId[id];
  if (!p) { render(el, html`<div class="pg-travel">${crumbs([['Travel', '#/travel'], ['Not found']])}${card({ body: empty('This place was deleted.') })}</div>`); return null; }
  const db = ctx.db;
  const visits = D.visits.filter((v) => v.place_id === id).sort((a, b) => (b.date + (b.time || '')).localeCompare(a.date + (a.time || '')));
  const allBeen = D.places.filter((x) => been(x) && x.score != null).sort((a, b) => b.score - a.score);
  const catBeen = allBeen.filter((x) => x.category === p.category);
  const cityCat = catBeen.filter((x) => x.city && x.city === p.city);
  const rk = (arr) => arr.findIndex((x) => x.id === p.id) + 1;
  const trip = p.trip_id ? D.tripById[p.trip_id] : null;
  const photos = p.photos || [];
  const cityPh = !photos.length ? cityOf(p.city) : null;
  const cs = catLabel(p.category).toLowerCase();
  render(el, html`<div class="pg-travel">
    ${crumbs([['World', '#/travel'], ...(p.country ? [[p.country, `#/travel/country/${encodeURIComponent(p.country)}`]] : []), ...(p.city ? [[p.city, `#/travel/city/${encodeURIComponent(p.city)}`]] : []), [p.name]])}
    <header class="page-head">
      <div><h1 class="page-title">${p.name}</h1>
        <p class="page-sub d-cat">${catIcon(p.category, 14)} ${catLabel(p.category).replace(/s$/, '').replace(/ie$/, 'y')}${p.city ? ' · ' + p.city : ''}${p.region && p.region !== p.city ? ', ' + p.region : ''}${p.price_level ? ' · ' + p.price_level : ''}</p></div>
      <div class="row wrap">
        <button class="btn" data-act="edit">Edit</button>
        <button class="btn d-ibtn" data-act="visit">${lucide('plus', 14)} Visit</button>
        <button class="btn btn-ghost btn-danger" data-act="delete">Delete</button>
      </div>
    </header>
    <div class="grid main-side">
      <div class="stack" style="gap:20px">
        <section class="d-gallery" data-gallery>
          ${photos.length ? photos.slice(0, 5).map((u, i) => html`<div class="d-ph ${i === 0 ? 'big' : ''}" style="background-image:url('${esc(u)}')"><button class="d-ph-x" data-act="rm-photo" data-i="${i}" aria-label="Remove photo">${lucide('x', 13)}</button></div>`)
            : cityPh ? html`<div class="d-ph big" style="background-image:url('${esc(cityPh.src)}')"><span class="d-ph-note">${p.city}</span></div>`
            : html`<div class="d-ph big ${holoClass(p.name)}"></div>`}
          <button class="d-ph d-ph-add" data-act="add-photo" title="Upload a photo, or paste one anywhere on this page">${lucide('image-plus', 18)} Photo<span class="tiny muted">or paste</span></button>
        </section>
        ${photos[0] && p.photo_credit?.src === photos[0] ? photoCredit(p.photo_credit) : !photos.length && cityPh ? photoCredit(cityPh, `Photo of ${p.city}`) : ''}
        <section class="card d-how">
          ${been(p) ? html`
            <div class="d-how-top">
              ${scoreCircle(p.score, 72)}
              <div class="grow stack" style="gap:4px">
                <span class="caps">${sentLabel(p.sentiment) || 'Ranked'}</span>
                <span class="d-rankline"><b>${ord(rk(cityCat))}</b> of ${cityCat.length} ${cs} in ${p.city || '—'}</span>
                <span class="d-rankline"><b>${ord(rk(catBeen))}</b> of ${catBeen.length} ${cs} overall</span>
                <span class="d-rankline"><b>${ord(rk(allBeen))}</b> of ${allBeen.length} places you've ranked</span>
              </div>
              <button class="btn" data-act="rank">Re-rank</button>
            </div>
            <div class="divider"></div>
            <div class="spread wrap"><span class="ink2">Would you go back?</span>
              <div class="chips"><button class="chip ${p.would_go_back === true ? 'active' : ''}" data-act="goback" data-value="yes">Yes, again</button><button class="chip ${p.would_go_back === false ? 'active' : ''}" data-act="goback" data-value="no">Once was enough</button></div></div>`
          : html`<div class="d-how-top"><div class="grow"><h3 class="card-title">How was it?</h3><p class="muted mt-8">You haven't been yet. Mark it as been to place it in your rankings with a few quick comparisons.</p></div>
              <button class="btn btn-primary" data-act="rank">Mark as been</button></div>`}
        </section>
        <section class="card">
          <h3 class="card-title">Tips & tricks</h3>
          <textarea class="textarea" data-field="tips" placeholder="Order the khao soi, sit at the bar, go before 6…">${p.tips || ''}</textarea>
          <h3 class="card-title mt-8">Private notes <span class="tag">only you</span></h3>
          <textarea class="textarea" data-field="notes" placeholder="Anything you want to remember">${p.notes || ''}</textarea>
        </section>
      </div>
      <div class="stack" style="gap:20px">
        ${card({ title: 'Details', body: html`<dl class="d-dl">
          <dt>Category</dt><dd class="d-cat">${catIcon(p.category)} ${catLabel(p.category)}</dd>
          <dt>Price</dt><dd>${p.price_level || '—'}</dd>
          <dt>Who with</dt><dd>${p.with_whom || '—'}</dd>
          <dt>Trip</dt><dd>${trip ? html`<a href="#/travel/trip/${trip.id}">${trip.name}</a>` : '—'}</dd>
          <dt>Source</dt><dd>${sourceLabel(p.source)}${p.source_url ? html` · <a href="${p.source_url}" target="_blank" rel="noopener">link</a>` : ''}</dd>
          <dt>Tags</dt><dd>${(p.tags || []).length ? html`<span class="row wrap">${p.tags.map((t) => html`<span class="tag">${t}</span>`)}</span>` : '—'}</dd>
        </dl>` })}
        ${card({ title: 'Visit history', meta: `${visits.length} visit${visits.length === 1 ? '' : 's'}`, body: html`
          ${visits.length ? html`<div>${visits.map((v) => html`<div class="list-row"><span class="d-vdate"><b>${fmtDate(v.date, { month: 'short', day: 'numeric' })}</b><span class="tiny muted">${parseDate(v.date).getFullYear()}</span></span>
            <span class="grow small"><span class="ink2">${fmtTime12(v.time) || 'Any time'}</span>${v.trip_id && D.tripById[v.trip_id] ? html` · <a href="#/travel/trip/${v.trip_id}">${D.tripById[v.trip_id].name}</a>` : ''}${v.notes ? html`<span class="muted small" style="display:block">${v.notes}</span>` : ''}</span>
            ${xBtn('rm-visit', v.id, 'Remove visit')}</div>`)}</div>` : empty('No visits logged yet.')}
          <button class="btn btn-sm d-ibtn" data-act="visit">${lucide('plus', 12)} Add visit</button>` })}
      </div>
    </div>
  </div>`);

  const offs = [];
  // Paste an image (screenshot, copied photo) anywhere on the page to add it.
  const onPaste = async (e) => {
    const file = [...(e.clipboardData?.files || [])].find((f) => f.type.startsWith('image/'));
    if (!file || e.target.closest?.('input,textarea')) return;
    e.preventDefault();
    try {
      const url = await filePhoto(file, 'places', 900);
      await db.update('places', id, { photos: [...photos, url] }); ctx.refresh();
      undoToast('Photo added', async () => { await db.update('places', id, { photos }); ctx.refresh(); });
    } catch { toast('Could not read that image'); }
  };
  document.addEventListener('paste', onPaste);
  offs.push(() => document.removeEventListener('paste', onPaste));
  offs.push(on(el, 'change', '[data-field]', async (e, t) => { await db.update('places', id, { [t.dataset.field]: t.value.trim() || null }); toast('Saved'); }));
  offs.push(on(el, 'click', '[data-act]', async (e, t) => {
    const a = t.dataset.act;
    if (a === 'rank') { if (await rankFlow(db, p, { markBeen: !been(p) })) ctx.refresh(); }
    else if (a === 'edit') { const r = await placeModal(db, D, p); if (r) { if (r._rank) await rankFlow(db, r, { markBeen: true }); ctx.refresh(); } }
    else if (a === 'visit') { if (await visitModal(db, D, { place: p, onUndo: ctx.refresh })) ctx.refresh(); }
    else if (a === 'rm-visit') {
      const v = D.visits.find((x) => x.id === t.dataset.id); if (!v) return;
      await db.remove('visits', v.id); ctx.refresh();
      undoToast('Visit removed', async () => { await db.insert('visits', { ...v }); ctx.refresh(); });
    }
    else if (a === 'goback') { await db.update('places', id, { would_go_back: t.dataset.value === 'yes' ? (p.would_go_back === true ? null : true) : (p.would_go_back === false ? null : false) }); ctx.refresh(); }
    else if (a === 'add-photo') {
      let url = null; try { url = await pickPhoto('places', 900); } catch { toast('Couldn’t upload that photo'); }
      if (url) { await db.update('places', id, { photos: [...photos, url] }); ctx.refresh(); }
    } else if (a === 'rm-photo') {
      const i = Number(t.dataset.i); await db.update('places', id, { photos: photos.filter((_, j) => j !== i) }); ctx.refresh();
      undoToast('Photo removed', async () => { await db.update('places', id, { photos }); ctx.refresh(); });
    }
    else if (a === 'delete') {
      const rest = D.places.filter((x) => x.id !== id && been(x) && x.category === p.category);
      const before = rest.map((x) => ({ id: x.id, score: x.score, rank: x.rank, sentiment: x.sentiment }));
      const keep = { place: { ...p }, visits: visits.map((v) => ({ ...v })) };
      for (const v of visits) await db.remove('visits', v.id);
      await db.remove('places', id);
      if (been(p)) { // close the gap in this category's scores
        for (const r of rescoreCategory(rest)) { const o = D.byId[r.id]; if (o.score !== r.score || o.rank !== r.rank) await db.update('places', r.id, { score: r.score, rank: r.rank, sentiment: r.sentiment }); }
      }
      ctx.navigate(p.city ? `travel/city/${encodeURIComponent(p.city)}` : 'travel');
      undoToast(`Deleted ${p.name}${visits.length ? ` and ${visits.length} visit${visits.length === 1 ? '' : 's'}` : ''}`, async () => {
        await db.insert('places', keep.place);
        for (const v of keep.visits) await db.insert('visits', v);
        if (been(p)) for (const b of before) await db.update('places', b.id, { score: b.score, rank: b.rank, sentiment: b.sentiment });
        ctx.navigate(`travel/place/${id}`);
      }, 7000);
    }
  }));
  return () => offs.forEach((f) => f());
}

/* ---------------- Calendar tab ---------------- */
function daySheet(ctx, D, date, vs) {
  const ov = document.createElement('div');
  ov.className = 'overlay d-dayov';
  const tripIds = [...new Set(vs.map((v) => v.trip_id).filter(Boolean))];
  const stops = vs.map((v) => ({ v, p: D.byId[v.place_id] })).filter((x) => x.p).sort((a, b) => (a.v.time || '99').localeCompare(b.v.time || '99'));
  ov.innerHTML = String(html`<div class="modal d-day">
    <div class="d-grab"></div>
    <div class="spread"><div><h3>${fmtDate(date, { weekday: 'long', month: 'long', day: 'numeric' })}</h3><p class="muted small">${stops.length} spot${stops.length === 1 ? '' : 's'} · ${[...new Set(stops.map((s) => s.p.city).filter(Boolean))].join(', ')}</p></div><button class="btn btn-ghost icon-btn" data-x aria-label="Close">${lucide('x', 16)}</button></div>
    <ol class="share-stops">${stops.map(({ v, p }) => html`<li class="share-stop"><span class="share-time num">${fmtTime12(v.time)}</span><span class="share-dot"></span>
      <a class="grow d-daylink" href="#/travel/place/${p.id}"><div class="spread"><div><b>${p.name}</b><div class="muted small"><span class="d-cat">${catIcon(p.category)} ${catLabel(p.category)}</span>${p.city ? ' · ' + p.city : ''}</div></div>${been(p) ? scoreCircle(p.score, 30) : ''}</div></a></li>`)}</ol>
    <div class="actions">${tripIds.length ? html`<a class="btn" href="#/travel/trip/${tripIds[0]}" data-x>Open full trip</a>` : ''}<button class="btn btn-primary d-ibtn" data-share>${lucide('copy', 14)} Share day</button></div>
  </div>`);
  document.body.appendChild(ov);
  const close = () => { ov.remove(); document.removeEventListener('keydown', onKey); };
  const onKey = (e) => { if (e.key === 'Escape') close(); };
  document.addEventListener('keydown', onKey);
  ov.addEventListener('click', (e) => {
    if (e.target === ov || e.target.closest('[data-x]') || e.target.closest('.d-daylink')) close();
    if (e.target.closest('[data-share]')) {
      copyText(`${fmtDate(date, { weekday: 'long', month: 'long', day: 'numeric' })}\n${stops.map(({ v, p }) => `${v.time ? v.time + ' ' : ''}${p.name} (${catLabel(p.category)}${p.city ? ', ' + p.city : ''})${p.score != null ? ' · ' + fmtScore(p.score) : ''}`).join('\n')}`, 'Day copied');
    }
  });
}

export async function viewCalendar(el, ctx, D, header) {
  if (!S.calMonth) S.calMonth = today().slice(0, 7);
  const [y, m] = S.calMonth.split('-').map(Number);
  const first = new Date(y, m - 1, 1);
  const nDays = new Date(y, m, 0).getDate();
  const lead = (first.getDay() + 6) % 7;
  const vs = D.visits.filter((v) => v.date && v.date.startsWith(S.calMonth) && D.byId[v.place_id] && inFilters(D.byId[v.place_id]));
  const byDay = {};
  for (const v of vs) (byDay[v.date] ||= []).push(v);
  const monthPlaces = [...new Set(vs.map((v) => v.place_id))].map((pid) => D.byId[pid]);
  const cats = [...new Set(monthPlaces.map((p) => p.category))];
  const cities = [...new Set(monthPlaces.map((p) => p.city).filter(Boolean))];
  const cells = [];
  for (let i = 0; i < lead; i++) cells.push(html`<div class="d-cal-cell pad"></div>`);
  for (let d = 1; d <= nDays; d++) {
    const date = `${S.calMonth}-${String(d).padStart(2, '0')}`;
    const list = (byDay[date] || []).slice().sort((a, b) => (a.time || '99').localeCompare(b.time || '99'));
    const p0 = list.length ? D.byId[list[0].place_id] : null;
    const ph = p0 && photoFor(p0);
    cells.push(list.length
      ? html`<button class="d-cal-cell has ${date === today() ? 'today' : ''}" data-act="day" data-date="${date}"><span class="d-cal-img ${ph ? '' : holoClass(p0.name)}" style="${ph ? `background-image:url('${esc(ph)}')` : ''}"></span><span class="d-cal-n">${d}</span>${list.length > 1 ? html`<span class="d-cal-badge">${list.length}</span>` : ''}</button>`
      : html`<div class="d-cal-cell ${date === today() ? 'today' : ''}"><span class="d-cal-n">${d}</span></div>`);
  }
  const prev = iso(new Date(y, m - 2, 1)).slice(0, 7), next = iso(new Date(y, m, 1)).slice(0, 7);
  render(el, html`<div class="pg-travel">
    ${header('Every spot you ranked, day by day')}
    <div class="d-toolbar">${tabs('calendar')}${catChips(D.places)}</div>
    <div class="grid main-side">
      <section class="card">
        <div class="spread"><h3 class="card-title" style="font-size:20px">${MONTHS[m - 1]} ${y}</h3>
          <div class="row"><button class="btn btn-ghost icon-btn" data-act="month" data-value="${prev}" aria-label="Previous month">${lucide('chevron-left', 16)}</button><button class="btn btn-sm" data-act="month" data-value="${today().slice(0, 7)}">Today</button><button class="btn btn-ghost icon-btn" data-act="month" data-value="${next}" aria-label="Next month">${lucide('chevron-right', 16)}</button></div></div>
        <div class="d-cal">${['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((d) => html`<div class="d-cal-dow">${d}</div>`)}${cells}</div>
      </section>
      <div class="stack" style="gap:20px">
        <section class="card"><h3 class="card-title">${MONTHS[m - 1]} stats</h3>
          <div class="d-mstats">
            <div class="stat"><span class="value num">${monthPlaces.length}</span><span class="label">spots ranked</span></div>
            <div class="stat"><span class="value num">${cats.length}</span><span class="label">categories</span></div>
            <div class="stat"><span class="value num">${cities.length}</span><span class="label">cities</span></div>
          </div>
          ${cats.length ? html`<div class="row wrap">${cats.map((c) => html`<span class="tag d-cat">${catIcon(c, 12)} ${catLabel(c)} · ${monthPlaces.filter((p) => p.category === c).length}</span>`)}</div>` : ''}
        </section>
        ${card({ title: 'This month', body: monthPlaces.length ? html`<div>${monthPlaces.sort((a, b) => (b.score ?? 0) - (a.score ?? 0)).slice(0, 8).map((p) => placeRow(p))}</div>` : empty('No spots logged this month.') })}
      </div>
    </div>
  </div>`);
  return on(el, 'click', '[data-act]', (e, t) => {
    if (t.dataset.act === 'month') { S.calMonth = t.dataset.value; ctx.refresh(); }
    else if (t.dataset.act === 'day') daySheet(ctx, D, t.dataset.date, byDay[t.dataset.date] || []);
  });
}

/* ---------------- Trips ---------------- */
const tripVisits = (D, t) => D.visits.filter((v) => v.trip_id === t.id && D.byId[v.place_id]);
function tripStats(D, t) {
  const vs = tripVisits(D, t);
  const ps = [...new Set(vs.map((v) => v.place_id))].map((id) => D.byId[id]);
  const scored = ps.filter((p) => been(p) && p.score != null);
  return { vs, ps, avg: avg(scored.map((p) => p.score)), top: scored.sort((a, b) => b.score - a.score)[0] || null, days: t.start_date ? daysBetween(parseDate(t.start_date), parseDate(t.end_date || t.start_date)) + 1 : 0 };
}
/** Travel expenses that count for a trip: linked to it, or unlinked and dated inside it. */
const inTrip = (t, x) => x.trip_id === t.id || (!x.trip_id && t.start_date && x.date >= t.start_date && x.date <= (t.end_date || t.start_date));
const travelExpenses = (db) => db.list('expenses', { filter: (x) => x.category === 'Travel' });
const tripDates = (t) => `${fmtDate(t.start_date, { month: 'short', day: 'numeric' })}${t.end_date && t.end_date !== t.start_date ? ' – ' + fmtDate(t.end_date, { month: 'short', day: 'numeric' }) : ''}, ${parseDate(t.start_date)?.getFullYear() || ''}`;

export async function viewTrips(el, ctx, D, header) {
  const tex = await travelExpenses(ctx.db);
  render(el, html`<div class="pg-travel">
    ${header(`${D.trips.length} trips`, html`<button class="btn d-ibtn" data-act="new-trip">${lucide('plus', 14)} New trip</button>`)}
    <div class="d-toolbar">${tabs('trips')}</div>
    ${D.trips.length ? html`<div class="d-trips">${D.trips.map((t) => {
      const st = tripStats(D, t);
      const spent = tex.filter((x) => inTrip(t, x)).reduce((a, x) => a + Number(x.amount || 0), 0);
      return html`<a class="card d-tripcard" href="#/travel/trip/${t.id}">
        <div class="d-tripcover ${tripCover(t, D) ? 'has-img' : holoClass(t.name)}" style="${tripCover(t, D) ? `background-image:url('${esc(tripCover(t, D))}')` : ''}">
          ${t.share_enabled ? html`<span class="tag">Shared</span>` : ''}<h3>${t.name}</h3></div>
        <div class="spread"><span class="ink2">${tripDates(t)}</span>${scoreCircle(st.avg == null ? null : Math.round(st.avg * 10) / 10, 32)}</div>
        <div class="row wrap">${(t.cities || []).map((c) => html`<span class="tag">${c}</span>`)}</div>
        <span class="muted small">${st.days} days · ${st.ps.length} places${spent ? ` · ${money(spent, 0)}` : ''}${st.top ? ` · top: ${st.top.name}` : ''}</span>
      </a>`;
    })}</div>` : card({ body: empty('No trips yet. Create one to build a day-by-day itinerary.') })}
  </div>`);
  return on(el, 'click', '[data-act="new-trip"]', async () => { const t = await tripModal(ctx.db); if (t && t.id) ctx.navigate(`travel/trip/${t.id}`); });
}

export async function viewTrip(el, ctx, D, id) {
  const t = D.tripById[id];
  if (!t) { render(el, html`<div class="pg-travel">${crumbs([['Trips', '#/travel/trips'], ['Not found']])}${card({ body: empty('This trip was deleted.') })}</div>`); return null; }
  const db = ctx.db;
  const st = tripStats(D, t);
  const tex = await travelExpenses(db);
  const expenses = tex.filter((x) => inTrip(t, x)).sort((a, b) => a.date.localeCompare(b.date));
  const spend = expenses.reduce((a, x) => a + Number(x.amount || 0), 0);
  // Expenses outside the dates (a flight booked months ahead) can be linked by hand; closest dates first.
  const dist = (x) => Math.abs(daysBetween(parseDate(x.date), parseDate(t.start_date)));
  const linkable = tex.filter((x) => !x.trip_id && !D.trips.some((o) => inTrip(o, x))).sort((a, b) => dist(a) - dist(b)).slice(0, 15);
  const days = {};
  for (const v of st.vs) (days[v.date] ||= []).push(v);
  const dayKeys = Object.keys(days).sort();
  const so = { ...DEFAULT_SHARE, ...(t.share_options || {}) };
  const link = t.share_token ? shareUrl(t.share_token) : '';
  const toggle = (k, label, hint) => html`<label class="d-switch"><input type="checkbox" data-opt="${k}" ${so[k] ? raw('checked') : ''}><span class="d-sw"></span><span class="grow"><span>${label}</span><span class="muted tiny" style="display:block">${hint}</span></span></label>`;
  render(el, html`<div class="pg-travel">
    ${crumbs([['Trips', '#/travel/trips'], [t.name]])}
    <div class="d-triphero ${tripCover(t, D) ? 'has-img' : holoClass(t.name)}" style="${tripCover(t, D) ? `background-image:url('${esc(tripCover(t, D))}')` : ''}">
      <div><p class="caps">${tripDates(t)}${t.companions ? ' · with ' + t.companions : ''}</p><h1 class="page-title">${t.name}</h1>
        <div class="row wrap mt-8">${(t.cities || []).map((c) => html`<a class="tag" href="#/travel/city/${encodeURIComponent(c)}">${c}</a>`)}</div></div>
      <div class="row wrap"><button class="btn" data-act="edit-trip">Edit</button><button class="btn btn-primary d-ibtn" data-act="add-stop">${lucide('plus', 14)} Add stop</button></div>
    </div>
    <div class="grid cols-4 d-tripstats">
      <div class="tile stat"><span class="label">Days</span><span class="value num">${st.days}</span></div>
      <div class="tile stat"><span class="label">Places</span><span class="value num">${st.ps.length}</span></div>
      <div class="tile stat"><span class="label">Avg score</span><span class="value num">${st.avg == null ? '–' : st.avg.toFixed(1)}</span>${st.top ? html`<span class="small muted truncate">Top: <a href="#/travel/place/${st.top.id}">${st.top.name}</a> ${fmtScore(st.top.score)}</span>` : ''}</div>
      <a class="tile stat d-spendtile" href="#/travel/trip/${t.id}" data-act="to-spend"><span class="label">Spend (Travel)</span><span class="value num">${money(spend, 0)}</span><span class="small muted">${expenses.length} expense${expenses.length === 1 ? '' : 's'}</span></a>
    </div>
    <div class="grid main-side mt-20">
      <div class="stack" style="gap:20px">
        ${dayKeys.length ? dayKeys.map((d, i) => {
          const list = days[d].slice().sort((a, b) => (a.time || '99').localeCompare(b.time || '99'));
          return html`<section class="card"><div class="card-head"><h3 class="card-title">Day ${daysBetween(parseDate(t.start_date), parseDate(d)) + 1} · ${fmtDate(d, { weekday: 'long', month: 'short', day: 'numeric' })}</h3><span class="card-meta">${[...new Set(list.map((v) => D.byId[v.place_id].city).filter(Boolean))].join(', ')}</span></div>
            <ol class="share-stops">${list.map((v) => { const p = D.byId[v.place_id]; return html`<li class="share-stop"><span class="share-time num">${fmtTime12(v.time)}</span><span class="share-dot"></span>
              <div class="grow"><div class="spread"><a href="#/travel/place/${p.id}"><b>${p.name}</b> <span class="muted small"><span class="d-cat">${catIcon(p.category)} ${catLabel(p.category)}</span>${p.city ? ' · ' + p.city : ''}</span></a>
                <span class="row">${been(p) ? scoreCircle(p.score, 30) : ''}${xBtn('rm-stop', v.id, 'Remove stop')}</span></div>
                ${v.notes || p.tips ? html`<p class="small ink2 mt-8">${v.notes || ''}${v.notes && p.tips ? ' · ' : ''}${p.tips ? html`<span class="muted">Tip: ${p.tips}</span>` : ''}</p>` : ''}</div></li>`; })}</ol></section>`;
        }) : card({ body: empty('No stops yet. Add the places you went, day by day.') })}
        <section class="card" id="d-spend">
          <div class="card-head"><h3 class="card-title">Spend</h3><span class="card-meta">${money(spend, 0)}</span></div>
          ${expenses.length ? html`<div class="d-spendlist">${expenses.map((x) => html`<div class="list-row d-sprow">
            <span class="d-vdate"><b>${fmtDate(x.date, { month: 'short', day: 'numeric' })}</b><span class="tiny muted">${parseDate(x.date).getFullYear()}</span></span>
            <span class="grow small"><span>${x.name}</span>${x.trip_id === t.id ? html`<span class="tag d-linked">${lucide('link', 10)} linked</span>` : ''}${x.location || x.card ? html`<span class="muted tiny" style="display:block">${[x.location, x.card].filter(Boolean).join(' · ')}</span>` : ''}</span>
            <span class="num small">${money(x.amount)}</span>
            ${x.trip_id === t.id ? xBtn('unlink', x.id, 'Unlink expense') : html`<span class="d-xpad"></span>`}</div>`)}</div>` : empty('No Travel expenses in these dates yet.')}
          ${linkable.length ? html`<div class="d-linkexp"><select class="select" data-linkexp aria-label="Expense to link"><option value="">Link a Travel expense from outside these dates…</option>${linkable.map((x) => html`<option value="${x.id}">${fmtDate(x.date, { month: 'short', day: 'numeric', year: 'numeric' })} · ${x.name} · ${money(x.amount)}</option>`)}</select><button class="btn btn-sm" data-act="link-exp">Link</button></div>` : ''}
          <p class="tiny muted">Travel expenses dated during the trip count on their own. Link the ones booked earlier, like flights.</p>
        </section>
        <section class="card"><h3 class="card-title">Lessons learned</h3>
          <textarea class="textarea" data-field="lessons" placeholder="Book teamLab two weeks ahead. Get a Suica on day one…">${t.lessons || ''}</textarea></section>
      </div>
      <section class="card d-sharecard">
        <div class="card-head"><h3 class="card-title">Share itinerary</h3><span class="card-meta">${t.share_enabled ? 'Link on' : 'Off'}</span></div>
        <p class="muted small">A read-only page with just this trip. Pick what friends can see.</p>
        <label class="d-switch d-switch-main"><input type="checkbox" data-act="share-enable" ${t.share_enabled ? raw('checked') : ''}><span class="d-sw"></span><span class="grow"><b>Link sharing</b></span></label>
        <div class="stack" style="gap:8px">
          ${toggle('scores', 'Scores', 'Your 0–10 score per stop')}
          ${toggle('tips', 'Tips & tricks', 'What to order, when to go')}
          ${toggle('photos', 'Photos', 'Your photos of each place')}
          ${toggle('notes', 'Private notes', 'Visit notes and lessons learned')}
        </div>
        ${t.share_enabled && link ? html`<div class="d-linkbox"><input class="input" readonly value="${link}"><button class="btn btn-primary btn-sm" data-act="copy-link">Copy</button></div>
          ${db.mode === 'local' ? html`<p class="tiny muted">Demo mode: the link starts working once Mel OS is connected to Supabase.</p>` : ''}` : ''}
        <div class="row wrap"><button class="btn btn-sm" data-act="preview">Preview as a friend</button>${t.share_token ? html`<button class="btn btn-sm btn-ghost" data-act="regen">New link (revoke old)</button>` : ''}</div>
      </section>
    </div>
  </div>`);
  const offs = [];
  offs.push(on(el, 'change', '[data-field="lessons"]', async (e, x) => { await db.update('trips', id, { lessons: x.value.trim() || null }); toast('Saved'); }));
  offs.push(on(el, 'change', '[data-opt]', async (e, x) => { await db.update('trips', id, { share_options: { ...so, [x.dataset.opt]: x.checked } }); ctx.refresh(); }));
  offs.push(on(el, 'change', '[data-act="share-enable"]', async (e, x) => {
    await db.update('trips', id, { share_enabled: x.checked, share_token: t.share_token || shareToken(), share_options: so });
    toast(x.checked ? 'Link on' : 'Link off'); ctx.refresh();
  }));
  offs.push(on(el, 'click', '[data-act]', async (e, x) => {
    const a = x.dataset.act;
    if (a === 'edit-trip') { const r = await tripModal(db, t, { onRestore: () => ctx.navigate(`travel/trip/${id}`) }); if (r === 'deleted') ctx.navigate('travel/trips'); else if (r) ctx.refresh(); }
    else if (a === 'add-stop') { if (await visitModal(db, D, { trip: t, onUndo: ctx.refresh })) ctx.refresh(); }
    else if (a === 'rm-stop') {
      const v = D.visits.find((y) => y.id === x.dataset.id); if (!v) return;
      await db.remove('visits', v.id); ctx.refresh();
      undoToast(`Removed ${D.byId[v.place_id]?.name || 'stop'}`, async () => { await db.insert('visits', { ...v }); ctx.refresh(); });
    } else if (a === 'to-spend') { e.preventDefault(); el.querySelector('#d-spend')?.scrollIntoView({ behavior: 'smooth', block: 'start' }); }
    else if (a === 'link-exp' || a === 'unlink') {
      const xid = a === 'unlink' ? x.dataset.id : el.querySelector('[data-linkexp]')?.value; if (!xid) return;
      const ex = tex.find((y) => y.id === xid); if (!ex) return;
      await db.update('expenses', xid, { trip_id: a === 'unlink' ? null : id }); ctx.refresh();
      undoToast(a === 'unlink' ? `Unlinked ${ex.name}` : `Linked ${ex.name} · ${money(ex.amount)}`, async () => { await db.update('expenses', xid, { trip_id: ex.trip_id || null }); ctx.refresh(); });
    }
    else if (a === 'copy-link') copyText(link, 'Link copied');
    else if (a === 'regen') {
      const old = t.share_token;
      await db.update('trips', id, { share_token: shareToken() }); ctx.refresh();
      undoToast('New link made. The old one stopped working.', async () => { await db.update('trips', id, { share_token: old }); ctx.refresh(); }, 7000);
    }
    else if (a === 'preview') {
      const m = modal({ title: 'What friends will see', wide: true, body: html`<div class="share-preview">${shareDoc(buildSharePayload(t, D.places, D.visits))}</div>` });
      m.el.querySelector('.modal').classList.add('d-previewmodal');
    }
  }));
  return () => offs.forEach((f) => f());
}

/* ---------------- Want to go ---------------- */
export async function viewWant(el, ctx, D, header) {
  const want = D.places.filter((p) => !been(p)).filter(inFilters);
  const groups = {};
  for (const p of want) (groups[p.city ? `${p.city}${p.country ? ', ' + p.country : ''}` : 'Somewhere · add a city'] ||= []).push(p);
  const keys = Object.keys(groups).sort((a, b) => groups[b].length - groups[a].length || a.localeCompare(b));
  const srcCount = (s) => D.places.filter((p) => !been(p) && p.source === s).length;
  render(el, html`<div class="pg-travel">
    ${header(`${want.length} places saved · ${srcCount('instagram')} from Instagram · ${srcCount('tiktok')} from TikTok · ${srcCount('thought_dump')} from Thought Dump`)}
    <div class="d-toolbar">${tabs('want')}${catChips(D.places.filter((p) => !been(p)))}</div>
    ${keys.length ? html`<div class="d-wantgrid">${keys.map((k) => html`<section class="card">
      <div class="card-head"><h3 class="card-title">${k}</h3><span class="card-meta">${groups[k].length}</span></div>
      <div>${groups[k].map((p) => html`<div class="list-row d-wantrow">
        ${placeThumb(p, 'width:44px;flex:none')}
        <a class="grow" href="#/travel/place/${p.id}"><span class="d-pname truncate">${p.name}</span><span class="row wrap d-wantmeta"><span class="muted small d-cat">${catIcon(p.category)} ${catLabel(p.category)}${p.price_level ? ' · ' + p.price_level : ''}</span>${sourceBadge(p.source)}</span></a>
        ${p.source_url ? html`<a class="btn btn-ghost icon-btn" href="${p.source_url}" target="_blank" rel="noopener" aria-label="Open saved post">${lucide('external-link', 15)}</a>` : ''}
        <button class="btn btn-sm" data-act="been" data-id="${p.id}">Mark as been</button>
      </div>`)}</div></section>`)}</div>` : card({ body: empty('Nothing on the list. Saves from Instagram, TikTok and Thought Dump land here.') })}
  </div>`);
  return on(el, 'click', '[data-act="been"]', async (e, t) => { const p = D.byId[t.dataset.id]; if (p && (await rankFlow(ctx.db, p, { markBeen: true }))) ctx.refresh(); });
}
