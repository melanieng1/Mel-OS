// Mel OS · Travel photos from free sources: Wikipedia / Wikimedia Commons ($0, no key).
// Only a place's name and city (or a city and country) are sent to Wikipedia. Photos keep their
// Commons credit (photographer + licence), shown wherever the photo is.
// Small cafés and restaurants rarely have an article: a page only counts when its title matches the
// place's name (and sits near it when both have coordinates), so we'd rather show the city than a wrong spot.

const API = 'https://en.wikipedia.org/w/api.php';
const STOP = new Set(['the', 'a', 'an', 'of', 'and', 'at', 'in', 'on', 'de', 'du', 'la', 'le', 'les', 'el', 'bar', 'cafe', 'coffee', 'restaurant', 'kitchen', 'hotel', 'house', 'shop', 'store']);
export const norm = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[’'`]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
const words = (s) => norm(s).split(' ').filter((w) => w.length > 1 && !STOP.has(w));
const km = (a, b) => {
  const r = Math.PI / 180, dLat = (b.lat - a.lat) * r, dLng = (b.lng - a.lng) * r;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(dLng / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(h));
};
const q = async (params) => {
  const u = new URL(API);
  Object.entries({ format: 'json', formatversion: 2, origin: '*', ...params }).forEach(([k, v]) => u.searchParams.set(k, v));
  const r = await fetch(u, { headers: { 'Api-User-Agent': 'MelOS/1.0 (personal app)' } });
  if (!r.ok) throw new Error('wikipedia ' + r.status);
  return r.json();
};
const stripHtml = (s) => { const d = document.createElement('div'); d.innerHTML = String(s || ''); return (d.textContent || '').replace(/\s+/g, ' ').trim(); };

/** Does a Wikipedia page title name this place? */
export function titleMatches(title, name) {
  const t = words(String(title).replace(/\(.*?\)/g, ' ')), n = words(name);
  if (!t.length || !n.length) return norm(title) === norm(name);
  const inT = n.filter((w) => t.includes(w)).length, inN = t.filter((w) => n.includes(w)).length;
  if (inT === n.length && t.length === n.length) return true;                 // "Casa Loma", "Drake Hotel (Toronto)"
  if (n.length < 2) return false;                                              // one-word names must match exactly ("Lilia" ≠ "Lilia Skala")
  if (inN === t.length && t.length >= 2) return true;                          // "High Park" for "High Park cherry blossoms"
  return inT === n.length && t.length === n.length + 1 && !n.includes(t[0]);  // a district in front: "Shinjuku Golden Gai"
}

async function search(text, limit = 5) {
  const j = await q({ action: 'query', generator: 'search', gsrsearch: text, gsrlimit: limit, prop: 'pageimages|coordinates|pageprops', piprop: 'thumbnail|name', pithumbsize: 900, ppprop: 'disambiguation' });
  return (j.query?.pages || []).sort((a, b) => a.index - b.index);
}
async function credit(file) {
  try {
    const j = await q({ action: 'query', titles: `File:${file}`, prop: 'imageinfo', iiprop: 'extmetadata|url', iiextmetadatafilter: 'Artist|LicenseShortName' });
    const ii = j.query?.pages?.[0]?.imageinfo?.[0];
    const md = ii?.extmetadata || {};
    return { by: stripHtml(md.Artist?.value).slice(0, 80) || null, license: md.LicenseShortName?.value || null, link: ii?.descriptionurl || `https://commons.wikimedia.org/wiki/File:${encodeURIComponent(file)}` };
  } catch { return { by: null, license: null, link: `https://commons.wikimedia.org/wiki/File:${encodeURIComponent(file)}` }; }
}
const usable = (pg) => pg.thumbnail?.source && pg.pageimage && !/\.(svg|gif)$/i.test(pg.pageimage) && !pg.pageprops?.disambiguation;
const pack = async (pg) => ({ src: pg.thumbnail.source.split('?')[0], page: pg.title, source: 'wikipedia', ...(await credit(pg.pageimage)) });

/** A photo for one place, or null. */
export async function placePhoto(p) {
  if (!p?.name) return null;
  const pages = await search(`${p.name} ${p.city || ''}`.trim());
  const here = p.lat != null && p.lng != null ? { lat: Number(p.lat), lng: Number(p.lng) } : null;
  const hit = pages.find((pg) => usable(pg) && titleMatches(pg.title, p.name)
    && (!here || !pg.coordinates?.[0] || km(here, { lat: pg.coordinates[0].lat, lng: pg.coordinates[0].lon }) < 40));
  return hit ? pack(hit) : null;
}

/** A photo of a city, or null. */
export async function cityPhoto(city, country = '') {
  if (!city) return null;
  const pages = await search(`${city} ${country}`.trim(), 4);
  const c = norm(city);
  const hit = pages.find((pg) => usable(pg) && norm(pg.title.replace(/\(.*?\)/g, ' ')).startsWith(c) && words(pg.title).length <= words(city).length + 2);
  return hit ? pack(hit) : null;
}

/* ---------- city photo cache (settings key travel_city_photos) ---------- */
export const CITY = {}; // city name → photo | null (looked up, none found)
export const cityOf = (city) => (city && CITY[city]) || null;
export async function loadCityPhotos(db) { Object.assign(CITY, (await db.setting('travel_city_photos')) || {}); }

/** The photo to show for a place: its own first photo, else its city's. */
export const photoFor = (p) => (p?.photos || [])[0] || cityOf(p?.city)?.src || null;
/** Is this photo of the place from Wikipedia (not one she took)? */
export const isWikiPhoto = (p, src) => !!src && p?.photo_credit?.src === src;

let running = false;
/**
 * Look up missing photos in the background, 3 at a time, at most 30 places per visit.
 * Places that found nothing are remembered (settings key travel_photo_tried) so they aren't asked again
 * until their name or city changes. Calls onChange() once if anything new was found.
 */
export async function fillPhotos(db, D, onChange) {
  if (running || (await db.setting('travel_wiki_photos')) === false) return;
  running = true;
  try {
    const tried = (await db.setting('travel_photo_tried')) || {};
    const key = (p) => norm(`${p.name}|${p.city}`);
    const todo = D.places.filter((p) => !(p.photos || []).length && tried[p.id] !== key(p)).slice(0, 30);
    const cities = new Map();
    for (const p of D.places) if (p.city && !(p.city in CITY)) cities.set(p.city, p.country || '');
    for (const t of D.trips) for (const c of t.cities || []) if (!(c in CITY) && !cities.has(c)) cities.set(c, D.places.find((p) => p.city === c)?.country || '');
    let found = 0;
    const jobs = [
      ...todo.map((p) => async () => {
        const ph = await placePhoto(p).catch(() => undefined);
        if (ph === undefined) return; // network trouble: try again next time
        tried[p.id] = key(p);
        if (ph) { await db.update('places', p.id, { photos: [ph.src], photo_credit: ph }); found++; }
      }),
      ...[...cities].slice(0, 20).map(([c, country]) => async () => {
        const ph = await cityPhoto(c, country).catch(() => undefined);
        if (ph === undefined) return;
        CITY[c] = ph; if (ph) found++;
      }),
    ];
    let i = 0;
    await Promise.all([0, 1, 2].map(async () => { while (i < jobs.length) await jobs[i++](); }));
    await db.setSetting('travel_photo_tried', tried);
    await db.setSetting('travel_city_photos', CITY);
    if (found) onChange?.();
  } finally { running = false; }
}
