// Mel OS · Travel (Library). Beli-style ranking for any place.
// Routes: #/travel (map) · /calendar · /trips · /want · /country/<name> · /city/<name> · /place/<id> · /trip/<id>
import { html, raw, render, on, pageHead, seg, card, empty, lucide } from '../ui.js';
import { PLACE_CATEGORIES } from '../schema.js';
import { catLabel, catIcon, rankFlow, copyText, fmtScore } from './d-rank.js';
import { mapSvg, attachMap, pinBox } from './d-world.js';
import { S, loadData, inCat, inFilters, locLabel, hasGeo, avg, been, tabs, catChips, scoreCircle, crumbs, placeRow, pinsFor, pinPopup, placeModal } from './d-travel-common.js';
import { fillPhotos } from './d-photos.js';
import { viewPlace, viewCalendar, viewTrips, viewTrip, viewWant } from './d-travel-views.js';


function header(sub, right = '', title = 'Travel') {
  return pageHead(title, sub, html`${right}<button class="btn btn-primary d-ibtn" data-act="add-place">${lucide('plus', 14)} Add place</button>`);
}

/* ---------- grouped list (countries / cities / categories) ---------- */
function groupRows(places, mode) {
  const key = mode === 'countries' ? (p) => p.country : mode === 'cities' ? (p) => p.city : (p) => p.category;
  const g = {};
  for (const p of places) { const k = key(p); if (!k) continue; (g[k] ||= []).push(p); }
  const rows = Object.entries(g).map(([k, ps]) => {
    const b = ps.filter(been);
    return { key: k, n: ps.length, nBeen: b.length, score: avg(b.map((p) => p.score).filter((s) => s != null)), sub: mode === 'cities' ? ps[0].country : mode === 'countries' ? `${new Set(ps.map((p) => p.city).filter(Boolean)).size} cities` : '' };
  });
  rows.sort((a, b) => (S.sort === 'score' ? (b.score ?? -1) - (a.score ?? -1) : b.n - a.n) || a.key.localeCompare(b.key));
  return rows;
}
const groupHref = (mode, k) => (mode === 'countries' ? `#/travel/country/${encodeURIComponent(k)}` : mode === 'cities' ? `#/travel/city/${encodeURIComponent(k)}` : null);
function groupList(places, mode, actPrefix = '') {
  const rows = groupRows(places, mode);
  if (!rows.length) return empty('Nothing here yet.');
  return html`<div class="d-glist">${rows.map((r) => {
    const label = mode === 'categories' ? html`<span class="d-cat">${catIcon(r.key, 14)} ${catLabel(r.key)}</span>` : r.key;
    const inner = html`<span class="grow"><span class="d-pname">${label}</span><span class="muted small">${r.n} place${r.n === 1 ? '' : 's'}${r.nBeen !== r.n ? ` · ${r.nBeen} been` : ''}${r.sub ? ' · ' + r.sub : ''}</span></span>${scoreCircle(r.score == null ? null : Math.round(r.score * 10) / 10)}<span class="muted">${lucide('chevron-right', 16, 1.7)}</span>`;
    const href = groupHref(mode, r.key);
    return href ? html`<a class="list-row d-prow" href="${href}">${inner}</a>` : html`<button class="list-row d-prow d-btnrow" data-act="cat" data-value="${r.key}">${inner}</button>`;
  })}</div>`;
}

/* ---------- Map tab ---------- */
async function viewMap(el, ctx, D) {
  const vis = D.places.filter(inFilters).filter((p) => S.mapFilter === 'all' || p.status === S.mapFilter);
  const pins = pinsFor(vis);
  const nBeen = D.places.filter(been).length;
  const countries = new Set(D.places.filter(been).map((p) => p.country).filter(Boolean)).size;
  const cities = new Set(D.places.filter(been).map((p) => p.city).filter(Boolean)).size;
  render(el, html`<div class="pg-travel">
    ${header(`${nBeen} places ranked · ${cities} cities · ${countries} countries`, html`<button class="btn d-ibtn" data-act="share-map">${lucide('share-2', 14)} Share map</button>`)}
    <div class="d-toolbar">${tabs('')}${catChips(D.places)}${seg([['all', 'All'], ['been', 'Been'], ['want', 'Want to go']], S.mapFilter, 'mapf')}</div>
    <section class="card d-mapcard">
      ${mapSvg({ pins })}
      <div class="d-legend"><span><i class="d-lg-dot" style="background:#5F6DC2"></i>8.5+</span><span><i class="d-lg-dot" style="background:#8E9BDB"></i>6.7+</span><span><i class="d-lg-dot" style="background:#C6B9E8"></i>3.4+</span><span><i class="d-lg-dot" style="background:#EBA9C2"></i>below</span><span><i class="d-lg-dot hollow"></i>Want to go</span><span class="muted">${vis.filter(hasGeo).length} on the map · scroll or pinch to zoom</span></div>
    </section>
    ${S.loc.startsWith('city:') ? html`<section class="card mt-20">
      <div class="card-head"><h3 class="card-title">Places in ${locLabel(S.loc)}</h3><a class="btn btn-sm" href="#/travel/city/${encodeURIComponent(locLabel(S.loc))}">Open city ${lucide('chevron-right', 13)}</a></div>
      ${vis.length ? html`<div class="d-cols">${vis.slice().sort((x, y) => (been(y) - been(x)) || ((y.score ?? 0) - (x.score ?? 0))).map((p) => placeRow(p))}</div>` : empty('Nothing here with these filters.')}
    </section>` : html`<section class="card mt-20">
      <div class="spread wrap">${seg([['countries', 'Countries'], ['cities', 'Cities'], ['categories', 'Categories']], S.listMode, 'listmode')}
        <div class="row"><span class="muted small">Sort</span>${seg([['count', 'Count'], ['score', 'Score']], S.sort, 'sort')}</div></div>
      ${groupList(vis, S.listMode)}
    </section>`}
  </div>`);
  const wrap = el.querySelector('.d-map');
  // A location filter zooms the map to that place.
  const locPins = S.loc ? pinsFor(D.places.filter(inFilters)) : null;
  const off = attachMap(wrap, { box: pinBox(locPins?.length ? locPins : pinsFor(D.places)), minSpan: S.loc ? (S.loc.startsWith('city:') ? 3 : 14) : 140, state: (S.maps['world' + S.loc] ||= {}), onPin: (id) => pinPopup(D.byId[id]) });
  const offClick = on(el, 'click', '[data-act]', async (e, t) => {
    const a = t.dataset.act, v = t.dataset.value;
    if (a === 'mapf') { S.mapFilter = v; ctx.refresh(); }
    else if (a === 'listmode') { S.listMode = v; ctx.refresh(); }
    else if (a === 'sort') { S.sort = v; ctx.refresh(); }
    else if (a === 'share-map') {
      const b = D.places.filter(been);
      const byCountry = groupRows(b, 'countries').map((r) => `${r.key}: ${r.n} places${r.score ? ` (avg ${r.score.toFixed(1)})` : ''}`);
      const top = b.slice().sort((x, y) => (y.score ?? 0) - (x.score ?? 0)).slice(0, 5).map((p, i) => `${i + 1}. ${p.name}, ${p.city} · ${fmtScore(p.score)}`);
      copyText(`Mel's travel map\n${b.length} places ranked in ${cities} cities across ${countries} countries\n\n${byCountry.join('\n')}\n\nTop spots:\n${top.join('\n')}`, 'Map summary copied');
    }
  });
  return () => { off(); offClick(); };
}

/* ---------- Country ---------- */
async function viewCountry(el, ctx, D, country) {
  const all = D.places.filter((p) => p.country === country);
  const vis = all.filter(inCat);
  const pins = pinsFor(vis);
  const b = vis.filter(been);
  render(el, html`<div class="pg-travel">
    ${crumbs([['World', '#/travel'], [country]])}
    ${header(`${all.length} places · ${new Set(all.map((p) => p.city).filter(Boolean)).size} cities${b.length ? ` · avg ${avg(b.map((p) => p.score)).toFixed(1)}` : ''}`, '', country)}
    ${catChips()}
    <div class="grid d-split">
      <section class="card d-mapcard">${mapSvg({ pins })}</section>
      <section class="card">
        <div class="spread"><h3 class="card-title">Cities</h3>${seg([['count', 'Count'], ['score', 'Score']], S.sort, 'sort')}</div>
        ${groupList(vis, 'cities')}
      </section>
    </div>
    <section class="card mt-20"><div class="card-head"><h3 class="card-title">Top ranked in ${country}</h3><span class="card-meta">${b.length} been</span></div>
      ${b.length ? html`<div class="d-cols">${b.slice().sort((x, y) => y.score - x.score).slice(0, 10).map((p, i) => placeRow(p, { rankNo: i + 1 }))}</div>` : empty('Nothing ranked here yet.')}
    </section>
  </div>`);
  const off = attachMap(el.querySelector('.d-map'), { box: pinBox(pins), minSpan: 24, state: (S.maps['c:' + country] ||= {}), onPin: (id) => pinPopup(D.byId[id]) });
  const offClick = on(el, 'click', '[data-act="sort"]', (e, t) => { S.sort = t.dataset.value; ctx.refresh(); });
  return () => { off(); offClick(); };
}

/* ---------- City ---------- */
async function viewCity(el, ctx, D, city) {
  const all = D.places.filter((p) => p.city === city);
  const country = all[0]?.country || '';
  const vis = all.filter(inCat);
  const ranked = vis.filter(been).sort((a, b) => (b.score ?? 0) - (a.score ?? 0));
  const want = vis.filter((p) => !been(p));
  const geo = [...ranked, ...want].filter(hasGeo);
  const lat0 = avg(geo.map((p) => p.lat)) ?? 0;
  const kx = Math.cos((lat0 * Math.PI) / 180);
  const pins = pinsFor([...ranked, ...want], { numbered: true });
  const box = pinBox(pins, kx);
  const grid = box ? [box[0] - 1, box[1] - 1, box[2] + 1, box[3] + 1, 0.02] : null;
  const topPerCat = PLACE_CATEGORIES.map(([k]) => all.filter((p) => been(p) && p.category === k).sort((a, b) => b.score - a.score)[0]).filter(Boolean);
  const tips = all.filter((p) => p.tips);
  render(el, html`<div class="pg-travel">
    ${crumbs([['World', '#/travel'], ...(country ? [[country, `#/travel/country/${encodeURIComponent(country)}`]] : []), [city]])}
    ${header(`${[all[0]?.region, country].filter(Boolean).join(', ')} · ${all.filter(been).length} ranked · ${all.filter((p) => !been(p)).length} want to go`, '', city)}
    ${catChips()}
    <div class="grid d-split">
      <section class="card d-mapcard d-citymap">${mapSvg({ pins, kx, grid })}</section>
      <section class="card">
        <div class="card-head"><h3 class="card-title">Ranked${S.cat !== 'all' ? ' · ' + catLabel(S.cat) : ''}</h3><span class="card-meta">${ranked.length}</span></div>
        ${ranked.length ? html`<div class="d-scroll">${ranked.map((p, i) => placeRow(p, { rankNo: i + 1 }))}</div>` : empty('Nothing ranked in this category yet.')}
      </section>
    </div>
    <div class="grid cols-3 mt-20 d-city-bottom">
      ${card({ title: 'Top in each category', body: topPerCat.length ? html`<div>${topPerCat.map((p) => placeRow(p, { sub: html`<span class="d-cat">${catIcon(p.category)} Best ${catLabel(p.category).toLowerCase().replace(/s$/, '')}</span>` }))}</div>` : empty('Rank a few places first.') })}
      ${card({ title: 'Want to go', meta: String(want.length), body: want.length ? html`<div>${want.map((p) => placeRow(p))}</div>` : empty('Nothing saved for this city.') })}
      ${card({ title: `Tips for ${city}`, body: tips.length ? html`<ul class="d-tips">${tips.map((p) => html`<li><a href="#/travel/place/${p.id}"><b>${p.name}</b></a> <span class="ink2">${p.tips}</span></li>`)}</ul>` : empty('Tips you add on a place show up here.') })}
    </div>
  </div>`);
  const off = attachMap(el.querySelector('.d-map'), { kx, box, minSpan: 0.03, state: (S.maps['city:' + city + S.cat] ||= {}), onPin: (id) => pinPopup(D.byId[id]) });
  return off;
}

export default {
  title: 'Travel',
  manualRefresh: true,
  async render(el, ctx) {
    const D = await loadData(ctx.db);
    const [view, arg] = ctx.params;
    let cleanup;
    if (view === 'place') cleanup = await viewPlace(el, ctx, D, arg);
    else if (view === 'trip') cleanup = await viewTrip(el, ctx, D, arg);
    else if (view === 'calendar') cleanup = await viewCalendar(el, ctx, D, header);
    else if (view === 'trips') cleanup = await viewTrips(el, ctx, D, header);
    else if (view === 'want') cleanup = await viewWant(el, ctx, D, header);
    else if (view === 'country') cleanup = await viewCountry(el, ctx, D, arg);
    else if (view === 'city') cleanup = await viewCity(el, ctx, D, arg);
    else cleanup = await viewMap(el, ctx, D);
    // shared actions
    const offFilter = on(el, 'change', '[data-filter]', (e, t) => {
      if (t.dataset.filter === 'cat') S.cat = t.value || 'all';
      if (t.dataset.filter === 'loc') S.loc = t.value;
      ctx.refresh();
    });
    // Look up free photos (Wikipedia) for places and cities that have none; repaint once if any were found.
    fillPhotos(ctx.db, D, () => { if (location.hash.startsWith('#/travel')) ctx.refresh(); });
    const offShared = on(el, 'click', '[data-act="cat"],[data-act="add-place"],[data-act="clear-filters"]', async (e, t) => {
      if (t.dataset.act === 'clear-filters') { S.cat = 'all'; S.loc = ''; ctx.refresh(); return; }
      if (t.dataset.act === 'cat') { S.cat = S.cat === t.dataset.value && t.dataset.value !== 'all' ? 'all' : t.dataset.value; ctx.refresh(); return; }
      const locCity = S.loc.startsWith('city:') ? locLabel(S.loc) : null;
      const defaults = view === 'city' ? { city: arg, country: D.places.find((p) => p.city === arg)?.country } : view === 'country' ? { country: arg }
        : locCity ? { city: locCity, country: D.places.find((p) => p.city === locCity)?.country } : S.loc ? { country: locLabel(S.loc) } : {};
      if (view === 'want') defaults.status = 'want';
      if (S.cat !== 'all') defaults.category = S.cat;
      const p = await placeModal(ctx.db, D, null, defaults);
      if (!p) return;
      if (p._rank) await rankFlow(ctx.db, p, { markBeen: true });
      ctx.refresh();
    });
    return () => { cleanup?.(); offShared(); offFilter(); };
  },
};
