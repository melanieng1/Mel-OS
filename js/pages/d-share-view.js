// Mel OS · Shared trip itinerary (read-only). Used by the public share.html page and the in-app "Preview" button.
// Must NOT import store.js (the public page has no login).
//
// Payload contract (also returned by the `trip-share` Edge Function):
// { trip: { name, start_date, end_date, cities: [], lessons? },
//   days: [ { date, stops: [ { name, category, city, time, score?, tips?, notes?, photos? } ] } ] }
// Optional fields are only present when that share toggle is on.
import { html, raw, fmtDate, parseDate, daysBetween, holoClass, lucide } from '../ui.js';
import { PLACE_CATEGORIES } from '../schema.js';

export const DEFAULT_SHARE = { scores: true, tips: true, photos: true, notes: false };
const catLabel = (c) => (PLACE_CATEGORIES.find((x) => x[0] === c) || [c, c || 'Place'])[1];
const PLACE_ICON = { restaurant: 'utensils', cafe: 'coffee', bar: 'wine', sightseeing: 'landmark', stay: 'bed', activity: 'ticket', shopping: 'shopping-bag' };
const catIcon = (c) => lucide(PLACE_ICON[c] || 'map-pin', 12);

/** Build the public payload for a trip from local rows (mirrors what the Edge Function returns). */
export function buildSharePayload(trip, places, visits) {
  const o = { ...DEFAULT_SHARE, ...(trip.share_options || {}) };
  const byId = Object.fromEntries(places.map((p) => [p.id, p]));
  const vs = visits.filter((v) => byId[v.place_id] && v.trip_id === trip.id); // stops = visits linked to this trip
  const days = {};
  for (const v of vs) {
    const p = byId[v.place_id];
    const stop = { name: p.name, category: p.category, city: p.city || '', time: v.time || '' };
    if (o.scores && p.score != null) stop.score = p.score;
    if (o.tips && p.tips) stop.tips = p.tips;
    if (o.notes && (v.notes || p.notes)) stop.notes = v.notes || p.notes;
    // Only her own photos are shared: Wikipedia photos stay in the app, where their credit shows.
    const own = (p.photos || []).filter((u) => u !== p.photo_credit?.src);
    if (o.photos && own.length) stop.photos = own;
    (days[v.date] ||= []).push(stop);
  }
  const t = { name: trip.name, start_date: trip.start_date, end_date: trip.end_date, cities: trip.cities || [] };
  if (o.notes && trip.lessons) t.lessons = trip.lessons;
  return {
    trip: t,
    days: Object.keys(days).sort().map((date) => ({ date, stops: days[date].sort((a, b) => (a.time || '99').localeCompare(b.time || '99')) })),
  };
}

const scoreBg = (s) => (s >= 8.5 ? '#5F6DC2' : s >= 6.7 ? '#8E9BDB' : s >= 5 ? '#A8B4E6' : s >= 3.4 ? '#C6B9E8' : '#EBA9C2');

/** Render the read-only itinerary document. */
export function shareDoc(data) {
  const { trip, days = [] } = data || {};
  const nDays = trip.start_date && trip.end_date ? daysBetween(parseDate(trip.start_date), parseDate(trip.end_date)) + 1 : days.length;
  const stops = days.reduce((a, d) => a + d.stops.length, 0);
  const scored = days.flatMap((d) => d.stops).filter((s) => s.score != null);
  const avg = scored.length ? scored.reduce((a, s) => a + Number(s.score), 0) / scored.length : null;
  return html`<article class="share-doc">
    <header class="share-hero ${holoClass(trip.name)}">
      <p class="caps">Shared itinerary</p>
      <h1>${trip.name}</h1>
      <p class="ink2">${fmtDate(trip.start_date, { month: 'long', day: 'numeric' })}${trip.end_date && trip.end_date !== trip.start_date ? ' – ' + fmtDate(trip.end_date, { month: 'long', day: 'numeric', year: 'numeric' }) : ''}</p>
      <div class="row wrap">${(trip.cities || []).map((c) => html`<span class="tag">${c}</span>`)}</div>
    </header>
    <div class="share-stats">
      <div class="tile stat"><span class="label">Days</span><span class="value num">${nDays}</span></div>
      <div class="tile stat"><span class="label">Stops</span><span class="value num">${stops}</span></div>
      ${avg != null ? html`<div class="tile stat"><span class="label">Avg score</span><span class="value num">${avg.toFixed(1)}</span></div>` : ''}
    </div>
    ${days.length ? '' : html`<div class="card"><p class="muted">No stops on this trip yet.</p></div>`}
    ${days.map((d, i) => html`<section class="card share-day">
      <div class="card-head"><h3 class="card-title">Day ${i + 1} · ${fmtDate(d.date, { weekday: 'long', month: 'short', day: 'numeric' })}</h3><span class="card-meta">${[...new Set(d.stops.map((s) => s.city).filter(Boolean))].join(', ')}</span></div>
      <ol class="share-stops">${d.stops.map((s) => html`<li class="share-stop">
        <span class="share-time num">${s.time || ''}</span>
        <span class="share-dot"></span>
        <div class="grow">
          <div class="spread"><div><b>${s.name}</b> <span class="muted small"><span class="d-cat">${catIcon(s.category)} ${catLabel(s.category)}</span>${s.city ? ' · ' + s.city : ''}</span></div>
          ${s.score != null ? html`<span class="score" style="background:${scoreBg(s.score)};color:#fff">${Number(s.score).toFixed(1)}</span>` : ''}</div>
          ${s.photos?.length ? html`<div class="share-photos">${s.photos.slice(0, 4).map((u) => raw(`<img src="${String(u).replace(/"/g, '&quot;')}" alt="" loading="lazy">`))}</div>` : ''}
          ${s.tips ? html`<p class="small ink2 mt-8"><span class="caps">Tip</span> ${s.tips}</p>` : ''}
          ${s.notes ? html`<p class="small muted mt-8">${s.notes}</p>` : ''}
        </div></li>`)}</ol>
    </section>`)}
    ${trip.lessons ? html`<section class="card"><h3 class="card-title">Lessons learned</h3><p class="ink2" style="white-space:pre-wrap">${trip.lessons}</p></section>` : ''}
    <p class="tiny muted share-foot">Made with Mel OS · read-only link</p>
  </article>`;
}
