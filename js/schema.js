// Single source of truth for Mel OS data shapes.
// Every table also has: id (uuid text), user_id (uuid, = auth.uid()), created_at, updated_at.
// The Supabase migration in supabase/migrations mirrors this file exactly.
// Types: text, int, num, bool, date (YYYY-MM-DD), ts (ISO timestamp), text[], json

export const SCHEMA = {
  thoughts: { text: 'text', type: 'text', /* todo|project|note|people|learning|wishlist|travel|recipe|idea */
    title: 'text', tags: 'text[]', due_date: 'date', status: 'text' /* inbox|accepted|dismissed */,
    confidence: 'num', linked_ids: 'text[]', source: 'text' /* text|voice|share|manual */,
    source_url: 'text', person_ids: 'text[]', routed_table: 'text', routed_id: 'text' },

  todos: { title: 'text', notes: 'text', due_date: 'date', priority: 'int' /* 1 high..3 low */,
    bucket: 'text' /* now|next|later */, done: 'bool', done_at: 'ts', project_id: 'text', thought_id: 'text',
    scheduled_start: 'ts', scheduled_end: 'ts', event_id: 'text', sort_order: 'num' /* her drag order within a column; null = AI order */ },

  projects: { name: 'text', icon: 'text' /* Lucide name */, emoji: 'text' /* legacy, unused */, status: 'text' /* active|idea|done */, description: 'text',
    next_step: 'text', progress: 'int', steps: 'json' /* [{title, done}] */, last_touched_at: 'ts', goal_id: 'text', source: 'text' },

  people: { name: 'text', birthday: 'date', how_met: 'text', tags: 'text[]', notes: 'text', last_caught_up: 'date',
    gift_ideas: 'json' /* [{title, done}] */, reminders: 'json' /* [{text, date}] */, avatar_url: 'text', circle: 'text' /* close|family|work|friends */ },

  person_notes: { person_id: 'text', date: 'date', text: 'text', source: 'text' /* manual|thought|journal */, source_id: 'text' },

  calendars: { key: 'text', name: 'text', color: 'text', caldav_url: 'text' },

  events: { title: 'text', start: 'ts', end: 'ts', all_day: 'bool', calendar: 'text' /* calendars.key */,
    location: 'text', notes: 'text', url: 'text', invitees: 'text[]', alert_minutes: 'int' /* null = none, 0 = at time */,
    repeat: 'text' /* null|daily|weekly|monthly|yearly */, travel_minutes: 'int', todo_id: 'text', caldav_uid: 'text', caldav_href: 'text', etag: 'text' },

  year_visions: { year: 'int', sentence: 'text' },

  goals: { year: 'int', area: 'text' /* career|health|money|growth|relationships|projects */, title: 'text', progress: 'int',
    target: 'text', milestones: 'json' /* [{quarter:'Q1', title, done}] */, linked_habit_ids: 'text[]', icon: 'text' /* Lucide name */, emoji: 'text' /* legacy, unused */ },

  habits: { year: 'int', name: 'text', icon: 'text' /* Lucide name */, emoji: 'text' /* legacy, unused */, type: 'text' /* yesno|count|time|routine */, target: 'num', unit: 'text',
    time_target: 'text' /* "00:00" */, compare: 'text' /* before|after */, auto_source: 'text' /* health_bedtime|health_wake|null */,
    sort: 'int', archived: 'bool', cadence: 'text', routine_steps: 'json' /* [{id,label}] */, routine_key: 'text' },

  habit_logs: { habit_id: 'text', date: 'date', value: 'num', done: 'bool', routine_snapshot: 'json' /* [{id,label,done}] */ },

  journal_entries: { date: 'date', mood: 'text' /* awful|meh|okay|good|amazing */, sticker: 'text' /* assets/moods id, e.g. happy-03 */, weather: 'text' /* lucide icon, e.g. cloud-sun */, energy: 'int', tags: 'text[]', text: 'text', photos: 'text[]' },

  health_daily: { date: 'date', sleep_minutes: 'int', bedtime: 'text', wake_time: 'text', sleep_deep: 'int', sleep_core: 'int',
    sleep_rem: 'int', steps: 'int', resting_hr: 'int', hr_samples: 'json' },

  expenses: { date: 'date', name: 'text', location: 'text', category: 'text' /* Travel|Food|Entertainment|Shopping|Miscellaneous|Bills & Logistics */,
    amount: 'num', card: 'text', notes: 'text', tax_deductible: 'bool', receipt_url: 'text', trip_id: 'text' },

  subscriptions: { name: 'text', amount: 'num', cadence: 'text' /* monthly|yearly */, next_date: 'date', card: 'text', category: 'text' },

  tax_items: { year: 'int', kind: 'text' /* T2202|TFSA|RRSP|FHSA|other */, label: 'text', amount: 'num', room: 'num', notes: 'text' },

  wishlist_items: { title: 'text', image_url: 'text', link: 'text', category: 'text' /* Beauty|Skincare|Clothes|Home|Tech|Gifts|Other */,
    subcategory: 'text', brand: 'text', status: 'text' /* want|bought|gift */, source: 'text' /* instagram|tiktok|thought_dump|manual */,
    price: 'num', priority: 'int', where_to_buy: 'text', for_person_id: 'text', notes: 'text', image_pos: 'json' /* {x, y, zoom} */ },

  places: { name: 'text', category: 'text' /* restaurant|cafe|bar|sightseeing|stay|activity|shopping */, country: 'text', region: 'text',
    city: 'text', lat: 'num', lng: 'num', status: 'text' /* been|want */, score: 'num', sentiment: 'text' /* loved|fine|not */,
    rank: 'int', would_go_back: 'bool', notes: 'text', tips: 'text', price_level: 'text', tags: 'text[]', source: 'text',
    source_url: 'text', photos: 'text[]', trip_id: 'text', with_whom: 'text', photo_credit: 'json' /* {src, page, source, by, license, link} */ },

  visits: { place_id: 'text', date: 'date', time: 'text', notes: 'text', trip_id: 'text' },

  trips: { name: 'text', start_date: 'date', end_date: 'date', cities: 'text[]', companions: 'text', lessons: 'text', cover_url: 'text',
    share_token: 'text', share_enabled: 'bool', share_options: 'json' /* {scores, tips, photos, notes} */ },

  recipes: { title: 'text', source: 'text', source_url: 'text', image_url: 'text', minutes: 'int', tags: 'text[]',
    ingredients: 'text[]', steps: 'text[]', tried: 'int', notes: 'text', planned_for: 'date' },

  learning_items: { kind: 'text' /* course|note|save */, title: 'text', body: 'text', url: 'text', tags: 'text[]',
    progress: 'int', total: 'int', next_step: 'text', status: 'text' },

  // Cycle: the most sensitive data in the app. Owner-only like everything else; never sent to the AI; off Home by default.
  cycle_periods: { start_date: 'date', end_date: 'date' /* null while the period is ongoing */, notes: 'text' },
  cycle_days: { date: 'date', flow: 'text' /* spotting|light|medium|heavy */, symptoms: 'text[]', mood: 'text' /* MOODS key */, notes: 'text' },

  // Workouts: logged sessions (manual or Apple Watch via the Health shortcut) and a library of saved workouts.
  workouts: { date: 'date', start_time: 'text' /* "07:30" */, kind: 'text' /* gym|home|run|class|other */, title: 'text',
    minutes: 'int', distance_km: 'num', calories: 'int', avg_hr: 'int', effort: 'int' /* 1 easy..5 max */, notes: 'text',
    source: 'text' /* manual|apple_watch */, external_id: 'text' /* Watch dedupe key */, saved_id: 'text' /* saved_workouts.id */,
    activity: 'text' /* ACTIVITIES key: walk|stairmaster|treadmill|elliptical… */, routine_id: 'text' /* routines.id */ },
  saved_workouts: { title: 'text', url: 'text', source: 'text' /* instagram|tiktok|youtube|thought_dump|manual */, image_url: 'text',
    kind: 'text', focus: 'text[]', minutes: 'int', favourite: 'bool', notes: 'text' },
  // Saved machine routines: intervals [{minutes, level, note}] done `repeat` times.
  routines: { title: 'text', activity: 'text', intervals: 'json', repeat: 'int', notes: 'text', favourite: 'bool', sort: 'int' },

  settings: { key: 'text', value: 'json' },
};

export const TABLES = Object.keys(SCHEMA);

export const EXPENSE_CATEGORIES = ['Travel', 'Food', 'Entertainment', 'Shopping', 'Miscellaneous', 'Bills & Logistics'];
export const PLACE_CATEGORIES = [
  ['restaurant', 'Restaurants', '🍜'], ['cafe', 'Cafés', '☕'], ['bar', 'Bars', '🍸'], ['sightseeing', 'Sightseeing', '⛩'],
  ['stay', 'Stays', '🛏'], ['activity', 'Activities', '🎟'], ['shopping', 'Shopping', '🛍'],
];
export const THOUGHT_TYPES = [
  ['todo', 'To-do', '✅'], ['project', 'Project idea', '💡'], ['note', 'Note', '📝'], ['people', 'People', '👤'],
  ['learning', 'Learning', '📚'], ['wishlist', 'Wishlist', '🛍'], ['travel', 'Travel', '✈️'], ['recipe', 'Recipe', '🍳'],
  ['workout', 'Workout', '🏋️'],
];
export const MOODS = [['awful', 'Awful'], ['meh', 'Meh'], ['okay', 'Okay'], ['good', 'Good'], ['amazing', 'Amazing']];
