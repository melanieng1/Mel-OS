// Mel OS · Yearly Wrapped data: everything the story cards and the Wrapped video show for one year.
// Worked out on the device. Cycle data is never read here.
import { iso, addDays, today } from '../ui.js';
import { EXPENSE_CATEGORIES, MOODS } from '../schema.js';
import { indexLogs, healthIndex, habitYear, habitStatus, sum } from './c-util.js';
import { cityCenter } from './d-world.js';
import { runStats, KINDS } from './f-workout-lib.js';

const inYear = (s, y) => String(s || '').startsWith(String(y));
const MOOD_NAME = Object.fromEntries(MOODS);
const TYPE_NAME = { todo: 'to-dos', project: 'project ideas', note: 'notes', people: 'people notes', learning: 'learning', wishlist: 'wishlist finds', travel: 'travel dreams', recipe: 'recipes', workout: 'workouts', idea: 'ideas' };
const KM_PER_STEP = 0.00072;
const MARATHON_KM = 42.195;

export async function wrapData(db, year) {
  const cy = new Date().getFullYear();
  const list = (t) => db.list(t).catch(() => []);
  const [habits, logs, health, journal, ex, places, visits, thoughts, todos, workouts, trips, people, pnotes, name] = await Promise.all([
    ...['habits', 'habit_logs', 'health_daily', 'journal_entries', 'expenses', 'places', 'visits', 'thoughts', 'todos', 'workouts', 'trips', 'people', 'person_notes'].map(list),
    db.setting('profile.name', 'Melanie').catch(() => 'Melanie'),
  ]);

  /* ---- habits ---- */
  const yh = habits.filter((h) => h.year === year);
  const idx = indexLogs(logs); const hidx = healthIndex(health);
  let habitsDone = 0; let best = { n: 0, h: null }; let topRate = { r: -1, h: null };
  for (const h of yh) {
    const s = habitYear(h, year, idx, hidx); habitsDone += s.total;
    if (s.best > best.n) best = { n: s.best, h };
    if (s.elapsed > 14 && s.rate > topRate.r) topRate = { r: s.rate, h };
  }
  // habits done per day of the year, for the heatmap
  const end = year === cy ? today() : `${year}-12-31`;
  const days = [];
  for (let d = new Date(year, 0, 1); iso(d) <= `${year}-12-31`; d = addDays(d, 1)) {
    const k = iso(d);
    days.push(k > end ? -1 : yh.reduce((a, h) => a + (habitStatus(h, k, idx, hidx).done ? 1 : 0), 0));
  }
  const dayMax = Math.max(1, ...days);

  /* ---- journal ---- */
  const je = journal.filter((j) => inYear(j.date, year));
  const moodCount = {}; for (const j of je) if (j.mood) moodCount[j.mood] = (moodCount[j.mood] || 0) + 1;
  const topMood = Object.keys(moodCount).sort((a, b) => moodCount[b] - moodCount[a])[0] || null;
  const stCount = {}; for (const j of je) if (j.mood === topMood && j.sticker) stCount[j.sticker] = (stCount[j.sticker] || 0) + 1;
  const topSticker = Object.keys(stCount).sort((a, b) => stCount[b] - stCount[a])[0] || null;
  const moodByDay = new Map(je.filter((j) => j.mood).map((j) => [j.date, j.mood]));

  /* ---- money ---- */
  const ye = ex.filter((e) => inYear(e.date, year));
  const spent = sum(ye.map((e) => e.amount));
  const byCat = EXPENSE_CATEGORIES.map((c) => ({ c, v: sum(ye.filter((e) => e.category === c).map((e) => e.amount)) })).filter((x) => x.v > 0).sort((a, b) => b.v - a.v);
  const fun = byCat.find((x) => x.c !== 'Bills & Logistics' && x.c !== 'Miscellaneous') || null;

  /* ---- places ---- */
  const been = new Map(places.filter((p) => p.status === 'been').map((p) => [p.id, p]));
  const yv = visits.filter((v) => inYear(v.date, year) && been.has(v.place_id)).sort((a, b) => (a.date + (a.time || '')).localeCompare(b.date + (b.time || '')));
  const visitedIds = [...new Set(yv.map((v) => v.place_id))];
  const visited = visitedIds.map((id) => been.get(id));
  const where = (p) => {
    if (p.lat != null && p.lng != null) return [Number(p.lat), Number(p.lng)];
    const c = cityCenter(p.city); return c ? [c[0], c[1]] : null;
  };
  const pins = visited.map((p) => { const ll = where(p); return ll ? { name: p.name, city: p.city, lat: ll[0], lng: ll[1] } : null; }).filter(Boolean);
  const route = []; // cities in the order first visited, for the flight lines
  for (const v of yv) { const p = been.get(v.place_id); const ll = where(p); if (ll && p.city && !route.find((r) => r.city === p.city)) route.push({ city: p.city, lat: ll[0], lng: ll[1] }); }
  const cities = new Set(visited.map((p) => p.city).filter(Boolean));
  const countries = new Set(visited.map((p) => p.country).filter(Boolean));
  const topPlaces = visited.filter((p) => p.score != null).sort((a, b) => b.score - a.score).slice(0, 5)
    .map((p) => ({ name: p.name, city: p.city, category: p.category, score: Number(p.score) }));
  const yTrips = trips.filter((t) => inYear(t.start_date, year) || inYear(t.end_date, year));

  /* ---- health ---- */
  const yhth = health.filter((r) => inYear(r.date, year));
  const steps = sum(yhth.map((r) => r.steps));
  const bestDay = yhth.reduce((a, r) => ((r.steps || 0) > (a?.steps || 0) ? r : a), null);
  const km = steps * KM_PER_STEP;

  /* ---- workouts ---- */
  const yw = workouts.filter((w) => inYear(w.date, year));
  const wByMonth = Array.from({ length: 12 }, (_, m) => yw.filter((w) => +w.date.slice(5, 7) === m + 1).length);
  const kindCount = {}; for (const w of yw) kindCount[w.kind || 'other'] = (kindCount[w.kind || 'other'] || 0) + 1;
  const topKind = Object.keys(kindCount).sort((a, b) => kindCount[b] - kindCount[a])[0] || null;
  const runs = runStats(yw);

  /* ---- capture ---- */
  const th = thoughts.filter((t) => inYear(t.created_at, year));
  const typeCount = {}; for (const t of th) if (t.type) typeCount[t.type] = (typeCount[t.type] || 0) + 1;
  const topType = Object.keys(typeCount).sort((a, b) => typeCount[b] - typeCount[a])[0] || null;
  const td = todos.filter((t) => t.done && inYear(t.done_at || t.updated_at, year));

  /* ---- people: who came up most (notes, Thought Dump and Journal mentions, catch-ups) ---- */
  const pById = new Map(people.map((p) => [p.id, p]));
  const pCount = {};
  for (const n of pnotes) if (inYear(n.date || n.created_at, year) && pById.has(n.person_id)) pCount[n.person_id] = (pCount[n.person_id] || 0) + 1;
  for (const p of people) if (inYear(p.last_caught_up, year)) pCount[p.id] = (pCount[p.id] || 0) + 1;
  const pTop = Object.keys(pCount).sort((a, b) => pCount[b] - pCount[a] || pById.get(a).name.localeCompare(pById.get(b).name)).slice(0, 5)
    .map((id) => ({ id, name: pById.get(id).name, n: pCount[id], circle: pById.get(id).circle || null }));
  const sources = { journal: 0, thought: 0, manual: 0 };
  for (const n of pnotes) if (inYear(n.date || n.created_at, year) && pById.has(n.person_id)) sources[n.source || 'manual'] = (sources[n.source || 'manual'] || 0) + 1;

  /* ---- photos: Journal, places visited this year, trip covers ---- */
  const photos = [];
  for (const j of je) for (const src of j.photos || []) photos.push({ src, caption: fmtDay(j.date), date: j.date });
  for (const p of visited) for (const src of (p.photos || []).filter((u) => u !== p.photo_credit?.src)) photos.push({ src, caption: p.name, date: yv.find((v) => v.place_id === p.id)?.date }); // her photos, not Wikipedia's
  for (const t of yTrips) if (t.cover_url) photos.push({ src: t.cover_url, caption: t.name, date: t.start_date });
  photos.sort((a, b) => String(a.date).localeCompare(String(b.date)));
  // "moments" for the video: real photos first, then the year's best places and happiest days as cards
  const moments = photos.slice(0, 6).map((p) => ({ ...p, kind: 'photo' }));
  for (const p of topPlaces) { if (moments.length >= 6) break; moments.push({ kind: 'place', caption: p.name, sub: p.city, category: p.category }); }
  for (const j of je.filter((x) => x.mood === 'amazing').slice(0, 6)) { if (moments.length >= 6) break; moments.push({ kind: 'day', caption: fmtDay(j.date), sub: firstLine(j.text), mood: j.mood }); }

  const W = {
    year, isCurrent: year === cy, name: String(name || 'Melanie').split(' ')[0],
    habits: { count: yh.length, done: habitsDone, best: best.h ? { n: best.n, name: best.h.name } : null, top: topRate.h ? { rate: topRate.r, name: topRate.h.name } : null, days, dayMax },
    journal: { count: je.length, topMood, topMoodName: topMood ? (MOOD_NAME[topMood] || topMood).toLowerCase() : null, topMoodDays: topMood ? moodCount[topMood] : 0, topSticker, moodByDay },
    money: { spent, byCat, fun },
    travel: { places: visited.length, cities: cities.size, countries: countries.size, pins, route, top: topPlaces, trips: yTrips.map((t) => t.name) },
    steps: { total: steps, km, marathons: km / MARATHON_KM, bestDay: bestDay ? { steps: bestDay.steps, date: bestDay.date } : null },
    workouts: { count: yw.length, hours: sum(yw.map((w) => w.minutes)) / 60, byMonth: wByMonth, topKind: topKind ? (KINDS[topKind]?.label || topKind) : null, runKm: runs?.km || 0, longestKm: runs?.longest ? Number(runs.longest.distance_km) : 0 },
    thoughts: { count: th.length, topType: topType ? TYPE_NAME[topType] || topType : null, topTypeCount: topType ? typeCount[topType] : 0 },
    todos: { done: td.length },
    people: { count: Object.keys(pCount).length, mentions: Object.values(pCount).reduce((a, b) => a + b, 0), top: pTop, sources },
    photos, moments,
  };
  W.era = eraOf(W);
  W.hasData = !!(habitsDone || spent || je.length || visited.length || yw.length);
  return W;
}

function fmtDay(d) {
  if (!d) return '';
  const M = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  return `${M[+d.slice(5, 7) - 1]} ${+d.slice(8, 10)}`;
}
function firstLine(t) { const s = String(t || '').split(/(?<=[.!?])\s|\n/)[0] || ''; return s.length > 60 ? s.slice(0, 57).trimEnd() + '…' : s; }

/** The year's "era": whichever part of life stood out most, scored against a busy-but-ordinary year. */
export function eraOf(W) {
  const c = [
    { k: 'explorer', title: 'The Explorer', score: W.travel.places / 40 + W.travel.countries / 4, why: `${W.travel.places} places in ${W.travel.countries} ${W.travel.countries === 1 ? 'country' : 'countries'}` },
    { k: 'mover', title: 'The Mover', score: W.workouts.count / 150 + W.steps.km / 1200, why: `${W.workouts.count} workouts and ${Math.round(W.steps.km).toLocaleString('en-CA')} km on foot` },
    { k: 'steady', title: 'The Steady One', score: (W.habits.top?.rate || 0) * 1.6 + W.habits.done / 3000, why: W.habits.top ? `${W.habits.top.name}, ${Math.round(W.habits.top.rate * 100)}% of days` : `${W.habits.done} habit check-ins` },
    { k: 'reflector', title: 'The Reflector', score: W.journal.count / 150, why: `${W.journal.count} journal entries` },
    { k: 'dreamer', title: 'The Dreamer', score: W.thoughts.count / 60, why: `${W.thoughts.count} thoughts captured` },
  ].sort((a, b) => b.score - a.score);
  return c[0].score > 0 ? c[0] : { k: 'fresh', title: 'The Fresh Start', why: 'Everything is still ahead' };
}
