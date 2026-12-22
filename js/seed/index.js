// Demo data for local mode. Each area owns one seed file.
import a from './a.js';
import b from './b.js';
import c from './c.js';
import d from './d.js';
import e from './e.js';
import f from './f.js';
import { iso, addDays } from '../ui.js';
import { habitIconName } from '../pages/a-lib.js';

export async function seedAll(db) {
  const h = { iso, addDays, today: new Date(), d: (n) => iso(addDays(new Date(), n)) };
  const ids = {}; // shared ids between areas, e.g. ids.people.Jenny
  for (const fn of [a, b, c, d, e, f]) { try { await fn(db, h, ids); } catch (err) { console.error('seed failed', err); } }
  try { await goalLinks(db); } catch (err) { console.error('seed failed', err); }
  try { await learningLinks(db); } catch (err) { console.error('seed failed', err); }
  try { await travelLinks(db); } catch (err) { console.error('seed failed', err); }
}

/** Demo goals: Lucide icons (for goals seeded with emoji) + linked demo projects and habits. */
const GOAL_ICON = { 'Land a senior product designer role': 'briefcase', 'Publish 3 case studies': 'pen-tool', 'Run a half marathon': 'footprints',
  'Asleep before midnight most nights': 'moon', 'Max out my TFSA': 'wallet', 'Six-month emergency fund': 'piggy-bank', 'Read 24 books': 'book-open',
  'Japanese conversation basics': 'languages', 'Monthly dinner with close friends': 'utensils', 'Call Mom & Dad every Sunday': 'phone',
  'Launch Mel OS': 'rocket', 'Move into my own apartment': 'house', 'Learn pottery basics': 'amphora', 'Save CA$10k': 'piggy-bank' };
const GOAL_PROJECTS = { 'Mel OS': 'Launch Mel OS', 'Portfolio refresh': 'Publish 3 case studies', 'Japan trip planning': 'Japanese conversation basics' };
const GOAL_HABITS = { 'Run a half marathon': ['Workout'], 'Asleep before midnight most nights': ['Asleep before 12', 'No phone in bed'], 'Read 24 books': ['Read 20 min'] };
async function goalLinks(db) {
  const year = new Date().getFullYear();
  const goals = await db.list('goals'), projects = await db.list('projects'), habits = await db.list('habits');
  for (const g of goals) {
    const patch = {};
    if (!g.icon && GOAL_ICON[g.title]) patch.icon = GOAL_ICON[g.title];
    if (g.year === year && !(g.linked_habit_ids || []).length && GOAL_HABITS[g.title]) {
      patch.linked_habit_ids = habits.filter((h) => GOAL_HABITS[g.title].includes(h.name) && (!h.year || h.year === year)).map((h) => h.id);
    }
    if (Object.keys(patch).length) await db.update('goals', g.id, patch);
  }
  for (const p of projects) {
    const g = goals.find((x) => x.year === year && x.title === GOAL_PROJECTS[p.name]);
    if (g && !p.goal_id) await db.update('projects', p.id, { goal_id: g.id });
  }
}

/** Seeds added after launch, keyed so browsers that were seeded earlier still get them once. */
/** Demo projects seeded before projects had Lucide icons: give them one. */
async function projectIcons(db) {
  const MAP = { 'Mel OS': 'brain', 'Portfolio refresh': 'palette', 'Pottery side hustle': 'amphora', 'Japan trip planning': 'plane', 'Ceramics course': 'coffee', 'Plant shelf build': 'sprout' };
  for (const p of await db.list('projects')) if (!p.icon) await db.update('projects', p.id, { icon: MAP[p.name] || (p.status === 'idea' ? 'lightbulb' : 'folder-kanban') });
}
/** Demo habits seeded with emoji: give each its Lucide icon (guessed from the name). */
async function habitIcons(db) {
  for (const x of await db.list('habits')) if (!x.icon) await db.update('habits', x.id, { icon: habitIconName(x) });
}

export const LATER_SEEDS = { 'melos:seeded:cycle': e, 'melos:seeded:workouts': f, 'melos:seeded:project-icons': projectIcons, 'melos:seeded:goal-icons': goalLinks, 'melos:seeded:habit-icons': habitIcons, 'melos:seeded:learning-links': learningLinks, 'melos:seeded:travel-links': travelLinks, 'melos:seeded:routines': routines, 'melos:seeded:journal-stickers': journalStickers };
/** Demo Learning: link the accepted learning thoughts to Learning items, as filing them would have. */
const LEARN_LINKS = { 'Supabase RLS deep dive': 'Supabase row level security explained', 'Refactoring UI: layered shadows': 'Notes from “Refactoring UI”' };
const LEARN_NEW = {
  'The Creative Act (Rick Rubin)': { kind: 'note', title: 'The Creative Act (Rick Rubin)', body: 'Reading list. Look for the chapter on finishing work.', tags: ['reading', 'books'] },
  'Kyoto etiquette notes': { kind: 'note', title: 'Kyoto etiquette notes', body: 'No photos in Gion private streets.\nCash for small shops and temples.', tags: ['japan', 'travel'] },
};
async function learningLinks(db) {
  const [thoughts, items] = await Promise.all([db.list('thoughts'), db.list('learning_items')]);
  for (const t of thoughts) {
    if (t.type !== 'learning' || t.status !== 'accepted' || t.routed_id) continue;
    let rec = LEARN_LINKS[t.title] && items.find((i) => i.title === LEARN_LINKS[t.title]);
    if (!rec && LEARN_NEW[t.title]) rec = await db.insert('learning_items', { ...LEARN_NEW[t.title], status: 'active' });
    if (rec) await db.update('thoughts', t.id, { routed_table: 'learning_items', routed_id: rec.id });
  }
}
/** Demo Workouts: the three machine routines from the Dec 2026 brief, and activities on past machine workouts. */
async function routines(db) {
  const iv = (m, l, note) => ({ minutes: m, level: l, note: note || null });
  const ell = [14, 16, 18, 20, 22, 20, 18, 16, 14].map((l) => iv(2, l, '1 min arms · 1 min no arms'));
  const list = [
    { title: 'Stairmaster A', activity: 'stairmaster', intervals: [iv(2, 5), iv(2, 7), iv(1, 9)], repeat: 4, notes: '20 minutes.', favourite: true, sort: 0 },
    { title: 'Stairmaster B', activity: 'stairmaster', intervals: [iv(3, 5), iv(3, 7), iv(3, 9), iv(1, 11)], repeat: 2, notes: '20 minutes, 2 rounds in total.', favourite: true, sort: 1 },
    { title: 'Elliptical ladder', activity: 'elliptical', intervals: ell, repeat: 1, notes: 'Up 14 → 22, then back down. Each 2-minute block: 1 min with arms, 1 min without.', favourite: false, sort: 2 },
  ];
  const have = await db.list('routines').catch(() => []);
  const made = [];
  for (const r of list) if (!have.some((x) => x.title === r.title)) made.push(await db.insert('routines', r));
  // A few recent gym visits logged from those routines.
  const day = (n) => { const d = new Date(); d.setDate(d.getDate() - n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
  const [a, b, c] = made;
  for (const [r, n, t] of [[a, 1, '07:10'], [c, 3, '18:20'], [b, 5, '07:05'], [a, 8, '07:15'], [c, 10, '18:40'], [a, 12, '07:00']]) {
    if (!r) continue;
    const mins = r.intervals.reduce((x, i) => x + i.minutes, 0) * r.repeat;
    await db.insert('workouts', { date: day(n), start_time: t, kind: 'gym', title: r.title, minutes: mins, effort: 3, activity: r.activity, routine_id: r.id, source: 'manual' });
  }
  // Give logged gym cardio an activity so history shows machine icons.
  const ws = await db.list('workouts');
  const pick = ['stairmaster', 'stairmaster', 'elliptical', 'treadmill', 'stairmaster', 'walk'];
  let i = 0;
  for (const w of ws.sort((a, b) => a.date.localeCompare(b.date))) {
    if (w.activity) continue;
    const t = (w.title || '').toLowerCase();
    const a = /walk/.test(t) ? 'walk' : /run|5k|10k|interval/.test(t) && w.kind === 'run' ? 'run' : /yoga/.test(t) ? 'yoga' : /pilates|reformer/.test(t) ? 'pilates'
      : /stair/.test(t) ? 'stairmaster' : /cardio|incline|treadmill/.test(t) ? 'treadmill' : /ellip/.test(t) ? 'elliptical'
      : w.kind === 'gym' ? (/upper|lower|leg|glute|push|pull|full body|strength/.test(t) ? 'weights' : pick[i++ % pick.length]) : null;
    if (a) await db.update('workouts', w.id, { activity: a });
  }
}
/** Demo Journal: give each entry a sticker from its mood's pages and a plausible Toronto weather. */
async function journalStickers(db) {
  const { STICKERS } = await import('../pages/b-mood.js');
  const entries = await db.list('journal_entries');
  const hash = (str) => [...str].reduce((h, ch) => (h * 31 + ch.charCodeAt(0)) >>> 0, 7);
  const WX = { winter: ['cloud', 'cloud-snow', 'snowflake', 'sun', 'cloudy', 'wind', 'cloud-sun'], spring: ['cloud-sun', 'cloud-rain', 'sun', 'cloud-drizzle', 'cloud', 'rainbow'],
    summer: ['sun', 'sun', 'cloud-sun', 'cloud-lightning', 'haze', 'sun'], fall: ['cloud', 'cloud-rain', 'wind', 'cloud-sun', 'cloud-fog', 'sun'] };
  for (const e of entries) {
    if (!e.mood || e.sticker) continue;
    const opts = STICKERS.filter((x) => x.mood === e.mood);
    const m = Number(e.date.slice(5, 7)); const season = m <= 2 || m === 12 ? 'winter' : m <= 5 ? 'spring' : m <= 8 ? 'summer' : 'fall';
    const h = hash(e.date);
    await db.update('journal_entries', e.id, { sticker: opts.length ? opts[h % opts.length].id : null, weather: h % 9 ? WX[season][h % WX[season].length] : null });
  }
}
/** Demo Travel: link flights booked before a trip to that trip, as she would by hand. */
async function travelLinks(db) {
  const [trips, ex] = await Promise.all([db.list('trips'), db.list('expenses')]);
  for (const x of ex) {
    if (x.category !== 'Travel' || x.trip_id || !/^Flight/i.test(x.name || '')) continue;
    const t = trips.filter((tr) => tr.start_date && tr.start_date > x.date && (new Date(tr.start_date) - new Date(x.date)) / 864e5 <= 240)
      .sort((a, b) => a.start_date.localeCompare(b.start_date))[0];
    if (t) await db.update('expenses', x.id, { trip_id: t.id });
  }
}
export async function seedLater(db, LS) {
  const h = { iso, addDays, today: new Date(), d: (n) => iso(addDays(new Date(), n)) };
  for (const [flag, fn] of Object.entries(LATER_SEEDS)) {
    if (LS.getItem(flag)) continue;
    try { await fn(db, h, {}); } catch (err) { console.error('seed failed', err); }
    LS.setItem(flag, '1');
  }
}
