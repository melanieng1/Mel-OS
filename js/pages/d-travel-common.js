// Mel OS · Travel shared bits: state, data loading, small components, add/edit modals.
import { html, raw, thumb, modal, field, input, textarea, select, toast, today, holoClass, esc, lucide, filterSelect } from '../ui.js';
import { linkField, wireLinkImport, listOf } from '../link-import.js';
import { photoFor, loadCityPhotos, isWikiPhoto } from './d-photos.js';
import { PLACE_CATEGORIES } from '../schema.js';
import { catLabel, catIcon, fmtScore, scoreColor } from './d-rank.js';
import { cityCenter, nearestCity } from './d-world.js';

/** Module-level UI state so re-renders keep filters / map view. */
export const S = { cat: 'all', loc: '', mapFilter: 'all', listMode: 'countries', sort: 'count', calMonth: null, maps: {}, wantSort: 'city' };

export async function loadData(db) {
  const [places, visits, trips] = await Promise.all([db.list('places'), db.list('visits'), db.list('trips', { order: '-start_date' }), loadCityPhotos(db)]);
  const byId = Object.fromEntries(places.map((p) => [p.id, p]));
  return { places, visits, trips, byId, tripById: Object.fromEntries(trips.map((t) => [t.id, t])) };
}
export const inCat = (p) => S.cat === 'all' || p.category === S.cat;
/** Location filter: '' (anywhere), 'country:Japan' or 'city:London'. */
export const inLoc = (p) => { if (!S.loc) return true; const [k, v] = [S.loc.slice(0, S.loc.indexOf(':')), S.loc.slice(S.loc.indexOf(':') + 1)]; return k === 'city' ? p.city === v : p.country === v; };
export const inFilters = (p) => inCat(p) && inLoc(p);
export const locLabel = (loc) => (loc ? loc.slice(loc.indexOf(':') + 1) : '');
export const hasGeo = (p) => p.lat != null && p.lng != null && !Number.isNaN(Number(p.lat)) && !Number.isNaN(Number(p.lng));
export const avg = (arr) => (arr.length ? arr.reduce((a, b) => a + Number(b), 0) / arr.length : null);
export const been = (p) => p.status === 'been';
export const SOURCES = [['manual', 'Added by me'], ['instagram', 'Instagram'], ['tiktok', 'TikTok'], ['thought_dump', 'Thought Dump']];
export const sourceLabel = (s) => (SOURCES.find((x) => x[0] === s) || [, s ? String(s) : 'Added by me'])[1];
const SOURCE_ICON = { instagram: 'camera', tiktok: 'play', thought_dump: 'brain' };
export const sourceBadge = (s) => (s && s !== 'manual' ? html`<span class="tag d-src d-src-${s}">${SOURCE_ICON[s] ? lucide(SOURCE_ICON[s], 11) : ''}${sourceLabel(s)}</span>` : '');

/* ---------- components ---------- */
export const tabs = (active) => html`<nav class="seg d-tabs">${[['', 'Map'], ['calendar', 'Calendar'], ['trips', 'Trips'], ['want', 'Want to go']].map(([k, l]) => html`<a href="#/travel${k ? '/' + k : ''}" class="${active === k ? 'active' : ''}">${l}</a>`)}</nav>`;
/** Location choices: each country (most places first), then its cities as "London, UK". */
function locOptions(places) {
  const by = {};
  for (const p of places) if (p.country) { const c = (by[p.country] ||= { n: 0, cities: {} }); c.n++; if (p.city) c.cities[p.city] = (c.cities[p.city] || 0) + 1; }
  return Object.entries(by).sort((a, b) => b[1].n - a[1].n || a[0].localeCompare(b[0])).flatMap(([country, c]) => [
    [`country:${country}`, `${country} · all`],
    ...Object.entries(c.cities).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([city]) => [`city:${city}`, `${city}, ${country}`]),
  ]);
}
/** Dropdown filters: category, plus location where the view isn't already one place. */
export const catChips = (places = null) => {
  if (places && S.loc && !locOptions(places).some(([v]) => v === S.loc)) S.loc = '';
  return html`<div class="filters d-filters">
  ${filterSelect('cat', 'Category', PLACE_CATEGORIES, S.cat === 'all' ? '' : S.cat)}
  ${places ? filterSelect('loc', 'Location', locOptions(places), S.loc, { all: 'Anywhere' }) : ''}
  ${S.cat !== 'all' || (places && S.loc) ? html`<button class="btn btn-ghost btn-sm" data-act="clear-filters">Clear</button>` : ''}</div>`;
};
/** Photo credit for a Wikipedia / Commons photo (licence asks for it). */
export const photoCredit = (c, prefix = 'Photo') => (c && c.source === 'wikipedia' ? html`<a class="d-credit" href="${c.link}" target="_blank" rel="noopener">${prefix}${c.by ? ': ' + c.by : ''}${c.license ? ' · ' + c.license : ''} · Wikimedia Commons</a>` : '');
export const scoreCircle = (s, size = 34) => (s == null
  ? html`<span class="d-sc d-sc-empty" style="--d:${size}px">–</span>`
  : html`<span class="d-sc" style="--d:${size}px;--sc:${scoreColor(s)}">${fmtScore(s)}</span>`);
export const crumbs = (items) => html`<nav class="d-crumbs">${items.map(([l, h], i) => html`${i ? html`<span class="muted d-crumb-sep">${lucide('chevron-right', 13)}</span>` : ''}${h ? html`<a href="${h}">${l}</a>` : html`<span>${l}</span>`}`)}</nav>`;
export const placeThumb = (p, style = '') => thumb(photoFor(p), p.name, style);
export function placeRow(p, { rankNo = null, sub = null, right = null } = {}) {
  return html`<a class="list-row d-prow" href="#/travel/place/${p.id}">
    ${rankNo != null ? html`<span class="d-rankno num">${rankNo}</span>` : ''}
    ${placeThumb(p, 'width:40px;flex:none')}
    <span class="grow"><span class="d-pname truncate">${p.name}</span>
      <span class="muted small truncate">${sub ?? html`<span class="d-cat">${catIcon(p.category)} ${catLabel(p.category)}</span>${p.city ? ' · ' + p.city : ''}`}</span></span>
    ${right ?? (been(p) ? scoreCircle(p.score) : sourceBadge(p.source) || html`<span class="tag">Want</span>`)}
    <span class="muted">${lucide('chevron-right', 16, 1.7)}</span>
  </a>`;
}
export const pinsFor = (places, { numbered = false } = {}) => {
  let n = 0;
  return places.filter(hasGeo).map((p) => ({ id: p.id, lng: Number(p.lng), lat: Number(p.lat), kind: been(p) ? 'been' : 'want', color: scoreColor(p.score), label: numbered ? (been(p) ? String(++n) : '') : null }));
};
export const pinPopup = (p) => p && html`<a class="d-pop" href="#/travel/place/${p.id}">
  <span class="grow"><b class="truncate">${p.name}</b><span class="muted small"><span class="d-cat">${catIcon(p.category)} ${catLabel(p.category)}</span>${p.city ? ' · ' + p.city : ''}</span></span>
  ${been(p) ? scoreCircle(p.score, 30) : html`<span class="tag">Want</span>`}</a>`;
export const holoBanner = (seed, cls = '') => html`<div class="d-banner ${holoClass(seed)} ${cls}"></div>`;
export const fmtTime12 = (t) => {
  if (!t) return '';
  const [h, m] = t.split(':').map(Number); if (Number.isNaN(h)) return t;
  return `${((h + 11) % 12) + 1}:${String(m || 0).padStart(2, '0')} ${h < 12 ? 'am' : 'pm'}`;
};
export function shareToken() {
  const b = new Uint8Array(18); crypto.getRandomValues(b);
  return btoa(String.fromCharCode(...b)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
export const shareUrl = (token) => `${location.origin}${location.pathname.replace(/[^/]*$/, '')}share.html#${token}`;

/* ---------- modals ---------- */
const uniq = (a) => [...new Set(a.filter(Boolean))].sort();
const list = (id, items) => raw(`<datalist id="${id}">${items.map((v) => `<option value="${esc(v)}">`).join('')}</datalist>`);

/** Add / edit a place. Resolves to the saved row (or null). opts.after = 'rank' to run ranking for new been places (caller handles). */
export function placeModal(db, D, place = null, defaults = {}) {
  const p = { status: 'want', category: 'restaurant', source: 'manual', ...defaults, ...(place || {}) };
  return new Promise((resolve) => {
    let saved = null;
    const m = modal({
      title: place ? 'Edit place' : 'Add a place', wide: true, submitLabel: place ? 'Save' : 'Add place',
      body: html`${list('d-cities', uniq(D.places.map((x) => x.city)))}${list('d-countries', uniq(D.places.map((x) => x.country)))}${list('d-regions', uniq(D.places.map((x) => x.region)))}
        ${place ? '' : linkField({ name: 'source_url', value: p.source_url, label: 'Add from a link', hint: 'Paste an Instagram, TikTok, Google Maps or website link to fill in the place.' })}
        <input type="hidden" name="photo_url" value="">
        <div class="d-linkphoto" data-linkphoto hidden></div>
        ${field('Name', input('name', p.name, 'text', 'required placeholder="e.g. Pai Northern Thai"'))}
        <div class="grid cols-2">
          ${field('Category', select('category', PLACE_CATEGORIES.map(([k, l]) => [k, l]), p.category))}
          ${place ? field('Status', select('status', [['want', 'Want to go'], ['been', 'Been']], p.status)) : field('Status', select('status', [['want', 'Want to go'], ['been', 'Been · rank it now']], p.status))}
          ${field('City', input('city', p.city, 'text', 'list="d-cities" placeholder="Toronto"'))}
          ${field('Country', input('country', p.country, 'text', 'list="d-countries" placeholder="Canada"'))}
          ${field('State / province', input('region', p.region, 'text', 'list="d-regions"'))}
          ${field('Price', select('price_level', [['', '—'], '$', '$$', '$$$', '$$$$'], p.price_level || ''))}
          ${field('Latitude', input('lat', p.lat, 'number', 'step="any" placeholder="auto from city"'))}
          ${field('Longitude', input('lng', p.lng, 'number', 'step="any" placeholder="auto from city"'))}
          ${field('Source', select('source', SOURCES, p.source || 'manual'))}
          ${field('Trip', select('trip_id', [['', 'No trip'], ...D.trips.map((t) => [t.id, t.name])], p.trip_id || ''))}
          ${field('Who with', input('with_whom', p.with_whom))}
          ${field('Tags (comma separated)', input('tags', (p.tags || []).join(', ')))}
        </div>
        ${place ? field('Link', input('source_url', p.source_url, 'url', 'placeholder="https://…"')) : ''}
        ${field('Tips & tricks', textarea('tips', p.tips, 'style="min-height:60px"'))}
        ${field('Private notes', textarea('notes', p.notes, 'style="min-height:60px"'))}`,
      onSubmit: async (f) => {
        const { photo_url: linkPhoto, ...rest } = f;
        const row = { ...rest, tags: f.tags ? f.tags.split(',').map((s) => s.trim()).filter(Boolean) : [], trip_id: f.trip_id || null, price_level: f.price_level || null };
        if (row.lat == null || row.lng == null) {
          const same = D.places.filter((x) => x.id !== p.id && x.city && row.city && x.city.toLowerCase() === row.city.toLowerCase() && hasGeo(x));
          const c = cityCenter(row.city);
          const j = () => (Math.random() - 0.5) * 0.02;
          if (same.length) { row.lat = avg(same.map((x) => x.lat)) + j(); row.lng = avg(same.map((x) => x.lng)) + j(); }
          else if (c) { row.lat = c[0] + j(); row.lng = c[1] + j(); }
          if (!row.country && (same[0]?.country || c?.[2])) row.country = same[0]?.country || c[2];
          if (!row.region && (same[0]?.region || c?.[3])) row.region = same[0]?.region || c[3] || null;
        }
        const wantsRank = row.status === 'been' && (!place || place.status !== 'been');
        if (wantsRank) row.status = 'want'; // becomes 'been' once the ranking flow finishes
        if (place && row.status === 'want' && place.status === 'been') Object.assign(row, { score: null, rank: null, sentiment: null });
        saved = place ? await db.update('places', place.id, row) : await db.insert('places', { photos: linkPhoto ? [linkPhoto] : [], ...row });
        if (saved) saved._rank = wantsRank;
        resolve(saved);
      },
    });
    m.el.addEventListener('click', (e) => { if (e.target === m.el || e.target.closest('[data-x]')) setTimeout(() => { if (!saved) resolve(null); }, 0); });
    if (!place) wireLinkImport(m.el, db, (x) => fillFromLink(m.el.querySelector('form'), m.el, x, D));
  });
}

const CAT_WORDS = [[/restaurant|food|eat|dinner|lunch|ramen|sushi|pizza|taco|brunch/i, 'restaurant'], [/caf[eé]|coffee|bakery|matcha/i, 'cafe'], [/\bbar\b|cocktail|wine|pub|izakaya/i, 'bar'], [/hotel|hostel|airbnb|ryokan|stay|resort/i, 'stay'], [/museum|gallery|garden|temple|shrine|park|view|lookout|castle|tower|church|basilica|bridge|palace/i, 'sightseeing'], [/market|shop|store|boutique|mall/i, 'shopping'], [/class|tour|hike|concert|show|spa|onsen/i, 'activity']];
/** Fill the place form from a read link. Only empty fields change; she can edit everything after. */
function fillFromLink(form, root, x, D) {
  const got = [];
  const pl = x.place || {};
  const F = (n) => form.elements.namedItem(n);
  const set = (name, val, label) => { const f = F(name); if (val != null && val !== '' && f && !String(f.value).trim()) { f.value = val; if (label) got.push(label); } };
  const social = x.platform === 'instagram' || x.platform === 'tiktok' || x.platform === 'youtube';
  set('name', pl.name || (social ? null : x.title), 'the name');
  const cat = pl.category || (CAT_WORDS.find(([re]) => re.test(`${pl.name || ''} ${x.title || ''} ${x.description || ''}`)) || [])[1];
  if (cat && F('category')) { F('category').value = cat; got.push('category'); }
  const near = !pl.city ? nearestCity(pl.lat, pl.lng, D.places) : null; // a Maps pin in London fills "London, UK"
  set('city', pl.city || near?.city, 'city'); set('country', pl.country || near?.country); set('region', pl.region || near?.region);
  set('lat', pl.lat, pl.lat != null ? 'map pin' : null); set('lng', pl.lng);
  if (x.platform === 'instagram' || x.platform === 'tiktok') F('source').value = x.platform;
  if (x.description && social) set('notes', `From the post${x.author ? ' by ' + x.author : ''}: ${x.description.slice(0, 400)}`, 'notes');
  if (x.image) {
    F('photo_url').value = x.image; got.push('a photo');
    const box = root.querySelector('[data-linkphoto]');
    box.hidden = false; box.innerHTML = `<span style="background-image:url('${esc(x.image)}')"></span><span class="small muted">Photo from the link</span>`;
  }
  if (social && !pl.name) setTimeout(() => { const st = root.querySelector('[data-link-status]'); if (st) st.textContent += ' Add the place name below.'; F('name').focus(); }, 0);
  return listOf(got);
}
export { isWikiPhoto };

/** Add a visit to a place (or pick the place). */
export function visitModal(db, D, { place = null, trip = null, date = null, onUndo = null } = {}) {
  return new Promise((resolve) => {
    const opts = D.places.slice().sort((a, b) => a.name.localeCompare(b.name)).map((p) => [p.id, `${p.name}${p.city ? ' · ' + p.city : ''}`]);
    modal({
      title: place ? `Add a visit · ${place.name}` : 'Add a stop',
      body: html`${place ? '' : field('Place', select('place_id', opts, ''))}
        <div class="grid cols-2">${field('Date', input('date', date || (trip ? trip.start_date : today()), 'date', 'required'))}${field('Time', input('time', '', 'time'))}</div>
        ${field('Trip', select('trip_id', [['', 'No trip'], ...D.trips.map((t) => [t.id, t.name])], trip?.id || place?.trip_id || ''))}
        ${field('Notes', textarea('notes', '', 'style="min-height:60px"'))}`,
      submitLabel: 'Add',
      onSubmit: async (f) => {
        const pid = place?.id || f.place_id;
        if (!pid) return false;
        const v = await db.insert('visits', { place_id: pid, date: f.date, time: f.time, notes: f.notes, trip_id: f.trip_id || null });
        toast(trip ? 'Stop added' : 'Visit added', 5000, { label: 'Undo', onClick: async () => { await db.remove('visits', v.id); onUndo?.(); } });
        resolve(v);
      },
    });
  });
}

export function tripModal(db, trip = null, { onRestore = null } = {}) {
  return new Promise((resolve) => {
    modal({
      title: trip ? 'Edit trip' : 'New trip',
      body: html`${field('Name', input('name', trip?.name, 'text', 'required placeholder="Lisbon long weekend"'))}
        <div class="grid cols-2">${field('Start', input('start_date', trip?.start_date || today(), 'date', 'required'))}${field('End', input('end_date', trip?.end_date || today(), 'date'))}</div>
        ${field('Cities (comma separated)', input('cities', (trip?.cities || []).join(', ')))}
        ${field('Who with', input('companions', trip?.companions))}`,
      danger: trip ? { label: 'Delete trip', onClick: async () => {
        const copy = { ...trip };
        await db.remove('trips', trip.id); resolve('deleted');
        toast(`Deleted ${trip.name}`, 7000, { label: 'Undo', onClick: async () => { await db.insert('trips', copy); onRestore?.(); } });
      } } : null,
      onSubmit: async (f) => {
        const row = { ...f, cities: f.cities ? f.cities.split(',').map((s) => s.trim()).filter(Boolean) : [], end_date: f.end_date || f.start_date };
        const r = trip ? await db.update('trips', trip.id, row) : await db.insert('trips', { share_enabled: false, share_options: { scores: true, tips: true, photos: true, notes: false }, ...row });
        resolve(r);
      },
    });
  });
}
