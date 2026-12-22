// Seed data for builder B: calendars, events, year visions, goals, journal entries (+ journal person notes).
// h.d(n) = ISO date n days from today. Shares ids.calendars = {key: id}, ids.goals = {slug: id}.
export default async function seed(db, h, ids) {
  const base = new Date(h.today); base.setHours(0, 0, 0, 0);
  const dateOf = (n) => { const x = new Date(base); x.setDate(x.getDate() + n); return x; };
  const ts = (n, hm) => { const [hh, mm] = hm.split(':').map(Number); const x = dateOf(n); x.setHours(hh, mm, 0, 0); return x.toISOString(); };
  const dow = (n) => dateOf(n).getDay();
  const weekday = (n) => { let k = n; while ([0, 6].includes(dow(k))) k++; return k; };
  const weekend = (n) => { let k = n; while (![0, 6].includes(dow(k))) k++; return k; };

  /* ---------- calendars ---------- */
  const calRows = await db.insert('calendars', [
    { key: 'personal', name: 'Personal', color: 'violet' },
    { key: 'work', name: 'Work', color: 'blue' },
    { key: 'social', name: 'Social', color: 'pink' },
    { key: 'health', name: 'Health', color: 'mint' },
    { key: 'travel', name: 'Travel', color: 'peach' },
    { key: 'family', name: 'Family', color: 'gold' },
  ]);
  ids.calendars = Object.fromEntries(calRows.map((c) => [c.key, c.id]));

  /* ---------- events ---------- */
  const ev = [];
  const add = (n, s, e, title, calendar, extra = {}) => ev.push({ title, calendar, start: ts(n, s), end: ts(n, e), all_day: false, ...extra });
  const allDay = (n, n2, title, calendar, extra = {}) => ev.push({ title, calendar, start: ts(n, '00:00'), end: ts(n2, '00:00'), all_day: true, ...extra });

  for (let n = -14; n <= 14; n++) {
    const d = dow(n);
    if (n >= -7 && n <= 7 && d >= 1 && d <= 5) add(n, '09:30', '09:45', 'Design standup', 'work', { location: 'Zoom' });
    if (d === 2 || d === 4) add(n, '07:15', '08:15', 'Gym · strength', 'health', { location: 'GoodLife Fitness, Queen St' });
  }
  // today + this week
  add(0, '10:30', '12:30', 'Pottery class', 'personal', { location: 'Clay Studio, Queen St W', notes: 'Bring apron. Trimming the bowls from last week.' });
  add(0, '19:00', '21:00', 'Dinner with Jenny', 'social', { location: 'Pai Northern Thai Kitchen' });
  add(0, '15:00', '15:30', 'Call with Dad', 'family');
  add(weekday(-1), '14:00', '15:00', 'Client presentation · brand refresh', 'work', { location: 'Studio boardroom' });
  add(weekday(-2), '11:00', '11:30', '1:1 with Sam', 'work');
  add(weekday(-2), '13:00', '14:30', 'Design review · onboarding flow', 'work');
  add(-3, '19:00', '21:00', 'Book club', 'social', { location: 'Priya’s place' });
  add(weekend(-7), '11:00', '12:30', 'Brunch with Priya', 'social', { location: 'Lady Marmalade' });
  add(weekday(-10), '08:30', '09:30', 'Dentist', 'personal', { location: 'Spadina Dental' });
  add(-12, '17:30', '18:30', 'Haircut', 'personal');
  allDay(-4, -4, 'Rent due', 'personal');
  // ahead
  add(1, '10:00', '11:00', 'Yoga flow', 'health', { location: 'Octopus Garden' });
  add(1, '18:00', '18:30', 'Call Mom & Dad', 'family');
  add(weekday(2), '13:00', '14:00', 'Portfolio review with mentor', 'work', { location: 'Google Meet' });
  add(3, '18:30', '22:00', 'Studio holiday party', 'social', { location: 'The Drake' });
  add(4, '19:00', '21:00', 'Glaze night', 'personal', { location: 'Clay Studio, Queen St W' });
  add(5, '17:30', '21:30', 'Family dinner at Mom’s', 'family', { location: 'Markham' });
  allDay(6, 7, 'Holidays · studio closed', 'personal');
  add(8, '19:30', '22:00', 'Raptors game', 'social', { location: 'Scotiabank Arena' });
  add(10, '19:00', '20:00', 'Pack for Tokyo', 'travel');
  add(11, '13:15', '23:30', 'Flight AC1 · YYZ → HND', 'travel', { location: 'Pearson Terminal 1', notes: 'Seat 34A. Check-in opens 24h before.' });
  allDay(12, 18, 'Tokyo trip', 'travel');
  add(14, '10:00', '13:00', 'TeamLab Planets', 'travel', { location: 'Toyosu, Tokyo' });
  add(19, '16:00', '18:30', 'Flight AC2 · HND → YYZ', 'travel');
  add(weekday(22), '10:00', '11:00', 'Q1 planning', 'work');
  add(25, '20:00', '23:00', 'Sophie’s birthday drinks', 'social', { location: 'Bar Raval' });
  add(27, '17:00', '18:00', 'Therapy', 'health');
  await db.insert('events', ev);

  /* ---------- year visions ---------- */
  const cy = base.getFullYear();
  await db.insert('year_visions', [
    { year: cy, sentence: 'Calm, curious and brave: do work I’m proud of, move my body, and keep my people close.' },
    { year: cy - 1, sentence: 'The year I build foundations: my own place, steady savings, and one new hobby.' },
  ]);

  /* ---------- goals ---------- */
  const ms = (...xs) => xs.map(([quarter, title, done]) => ({ quarter, title, done: !!done }));
  const goalRows = [
    ['career', 'briefcase', 'Land a senior product designer role', 'Offer signed by Q4', 80, ms(['Q1', 'Refresh portfolio site', 1], ['Q2', '10 coffee chats with design leads', 1], ['Q3', 'Apply to 15 roles', 1], ['Q4', 'Accept an offer', 0])],
    ['career', 'pen-tool', 'Publish 3 case studies', '3 live on the portfolio', 67, ms(['Q1', 'Onboarding redesign write-up', 1], ['Q3', 'Brand refresh case study', 1], ['Q4', 'Mel OS case study', 0])],
    ['health', 'footprints', 'Run a half marathon', '21.1 km under 2:15', 100, ms(['Q1', 'Run 5K without stopping', 1], ['Q2', 'Sign up for the Waterfront Half', 1], ['Q3', 'Long run of 18K', 1], ['Q4', 'Race day', 1])],
    ['health', 'moon', 'Asleep before midnight most nights', '80% of nights', 70, ms(['Q1', 'No phone in bed', 1], ['Q2', 'Wind-down routine at 11', 1], ['Q4', 'Hit 80% for a full month', 0])],
    ['money', 'wallet', 'Max out my TFSA', 'CA$7,000 contributed', 85, ms(['Q1', 'Set up auto-transfer', 1], ['Q2', 'CA$3,500 in', 1], ['Q4', 'Top up the rest', 0])],
    ['money', 'piggy-bank', 'Six-month emergency fund', 'CA$18,000 saved', 60, ms(['Q1', 'Open HISA', 1], ['Q2', 'CA$6k', 1], ['Q3', 'CA$10k', 1], ['Q4', 'CA$14k', 0])],
    ['growth', 'book-open', 'Read 24 books', '24 books', 75, ms(['Q1', '6 books', 1], ['Q2', '12 books', 1], ['Q3', '18 books', 1], ['Q4', '24 books', 0])],
    ['growth', 'languages', 'Japanese conversation basics', 'Order food + small talk in Tokyo', 45, ms(['Q2', 'Finish hiragana + katakana', 1], ['Q3', 'Weekly iTalki lesson', 0], ['Q4', 'Use it in Tokyo', 0])],
    ['relationships', 'utensils', 'Monthly dinner with close friends', '12 dinners', 92, ms(['Q1', '3 dinners', 1], ['Q2', '3 dinners', 1], ['Q3', '3 dinners', 1], ['Q4', '3 dinners', 0])],
    ['relationships', 'phone', 'Call Mom & Dad every Sunday', '52 calls', 85, ms(['Q2', 'Set a recurring reminder', 1], ['Q4', 'Plan a trip with them', 0])],
    ['projects', 'rocket', 'Launch Mel OS', 'Using it daily on my phone', 55, ms(['Q3', 'Wireframes + hi-fi in Figma', 1], ['Q4', 'Ship the PWA', 0], ['Q4', 'Import Notion expenses', 0])],
  ].map(([area, icon, title, target, progress, milestones]) => ({ year: cy, area, icon, title, target, progress, milestones, linked_habit_ids: [] }));
  const lastYear = [
    ['relationships', 'house', 'Move into my own apartment', 'Lease signed', 100, ms(['Q1', 'Budget + neighbourhoods', 1], ['Q2', 'Viewings', 1], ['Q3', 'Move in', 1])],
    ['growth', 'amphora', 'Learn pottery basics', 'Throw a bowl on the wheel', 100, ms(['Q1', 'Beginner wheel course', 1], ['Q3', 'First set of bowls', 1])],
    ['money', 'piggy-bank', 'Save CA$10k', 'CA$10,000', 70, ms(['Q1', 'Budget in Notion', 1], ['Q2', 'CA$4k', 1], ['Q4', 'CA$10k', 0])],
  ].map(([area, icon, title, target, progress, milestones]) => ({ year: cy - 1, area, icon, title, target, progress, milestones, linked_habit_ids: [] }));
  const goals = await db.insert('goals', [...goalRows, ...lastYear]);
  const slug = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  ids.goals = Object.fromEntries(goals.map((g) => [slug(g.title), g.id]));

  /* ---------- journal ---------- */
  let seedN = 7;
  const rnd = () => { seedN = (seedN * 16807) % 2147483647; return (seedN - 1) / 2147483646; };
  const pick = (a) => a[Math.floor(rnd() * a.length)];
  const peopleNames = Object.keys(ids.people || {});
  const firstOf = (full) => full.split(' ')[0];
  const friend = () => {
    const pool = peopleNames.filter((n) => !/mom|dad/i.test(n));
    return pool.length ? pick(pool) : pick(['Jenny', 'Priya', 'Sophie']);
  };
  // [moods weights source, tags, text with optional {p}]
  const T = [
    [['good', 'amazing'], ['pottery', 'creative'], 'Pottery class tonight. My first bowl that didn’t collapse on the wheel!'],
    [['good', 'okay'], ['work'], 'Long day of client revisions but the deck finally clicked. Matcha on the walk home.'],
    [['amazing', 'good'], ['friends'], 'Dinner with {p} at a tiny Thai spot on Ossington. Talked for three hours straight.'],
    [['good', 'amazing'], ['run', 'health'], 'Ran 12K along the waterfront. Legs are dead but my head is so clear.'],
    [['okay', 'good'], ['rest', 'cooking'], 'Rainy day. Stayed in, made congee, read half a book.'],
    [['meh', 'okay'], ['tired'], 'Felt off all day. Too much screen time, not enough water.'],
    [['good'], ['career'], 'Coffee chat with a design lead. Feeling hopeful about the job search.'],
    [['good', 'okay'], ['family'], 'Called Mom: she’s already planning the holiday menu. Dad wants to learn to use his new phone.'],
    [['meh', 'awful'], ['sleep'], 'Couldn’t sleep, doomscrolled until 2am. Need to protect my bedtime.'],
    [['good', 'amazing'], ['project', 'creative'], 'Sketched three ideas for Mel OS on the streetcar. The brain map idea is fun.'],
    [['amazing'], ['friends', 'outdoors'], 'Picnic at Trinity Bellwoods with {p}. Perfect weather, too many snacks.'],
    [['awful', 'meh'], ['sick'], 'Headache and a cold coming on. Soup and an early night.'],
    [['amazing', 'good'], ['work', 'win'], 'Got really kind feedback on the onboarding case study.'],
    [['good', 'okay'], ['home'], 'Farmers market haul and peonies for the apartment.'],
    [['amazing'], ['travel'], 'Booked flights to Tokyo!! Already making a list of cafés.'],
    [['okay'], ['rest'], 'Quiet day. More journaling than doing, and that’s okay.'],
    [['meh'], ['work', 'stress'], 'Deadline crunch. Skipped the gym, ate at my desk. Not my best.'],
    [['good'], ['friends'], 'Book club at {p}’s place. Nobody finished the book and it was still great.'],
    [['okay', 'good'], ['learning'], 'Did my Japanese flashcards on the subway. Katakana is finally sticking.'],
  ];
  const MOODS_ALL = ['awful', 'meh', 'okay', 'good', 'amazing'];
  const entries = [];
  const mentions = [];
  for (let n = -272; n <= -1; n++) {
    const wkend = [0, 6].includes(dow(n));
    if (rnd() > (n > -30 ? 0.92 : 0.72)) continue;
    const date = h.d(n);
    const sickWeek = n >= -118 && n <= -112;
    const withText = rnd() < 0.55;
    const t = pick(T);
    let mood;
    if (sickWeek) mood = pick(['awful', 'meh', 'meh']);
    else if (withText) mood = pick(t[0]);
    else {
      const r = rnd() + (wkend ? 0.12 : 0);
      mood = r < 0.05 ? 'awful' : r < 0.2 ? 'meh' : r < 0.52 ? 'okay' : r < 0.88 ? 'good' : 'amazing';
    }
    const ms_ = MOODS_ALL.indexOf(mood);
    const energy = Math.max(1, Math.min(5, ms_ + (rnd() < 0.5 ? 0 : rnd() < 0.5 ? 1 : -1) + (sickWeek ? -1 : 0)));
    const p = friend();
    const text = withText ? (sickWeek ? 'Still sick. Tea, blankets, and too much Netflix.' : t[2].replace('{p}', firstOf(p))) : null;
    const tags = withText ? (sickWeek ? ['sick', 'rest'] : t[1]) : (wkend ? [pick(['rest', 'friends', 'outdoors', 'cooking'])] : rnd() < 0.5 ? ['work'] : []);
    entries.push({ date, mood, energy, tags, text, photos: [] });
    if (text && t[2].includes('{p}') && ids.people?.[p]) mentions.push([entries.length - 1, ids.people[p], date, text]);
  }
  const saved = await db.insert('journal_entries', entries);
  if (mentions.length) {
    await db.insert('person_notes', mentions.map(([i, person_id, date, text]) => ({ person_id, date, text, source: 'journal', source_id: saved[i].id })));
  }
}
