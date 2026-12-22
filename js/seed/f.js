// Seed data for Workouts (demo mode only). Fictional.
// Every day the demo "Workout" habit is checked off gets a matching workout, so Habits and Workouts agree.
// About half of the runs, gym and class sessions look like they came from an Apple Watch.
const SAVED = [
  { title: '20-min mat pilates for core', url: 'https://www.youtube.com/watch?v=demo-mat-pilates', source: 'youtube', kind: 'home', focus: ['Pilates', 'Core'], minutes: 20, favourite: true, notes: 'Do the slow version of the hundred. Burns in the best way.' },
  { title: 'Glute bridge burner', url: 'https://www.instagram.com/reel/demo-glute-burner/', source: 'instagram', kind: 'home', focus: ['Glutes', 'Lower body'], minutes: 15, favourite: true, notes: 'Add the band on round 2.' },
  { title: 'Upper body dumbbell circuit', url: 'https://www.tiktok.com/@demo/video/upper-body', source: 'tiktok', kind: 'gym', focus: ['Upper body', 'Arms'], minutes: 35, favourite: false, notes: '3 rounds, 10 reps each. 8 kg for rows.' },
  { title: 'Morning mobility flow', url: 'https://www.youtube.com/watch?v=demo-mobility', source: 'youtube', kind: 'home', focus: ['Mobility', 'Stretch'], minutes: 12, favourite: true, notes: 'Good on period days.' },
  { title: 'Treadmill intervals 30/30', url: 'https://www.tiktok.com/@demo/video/intervals', source: 'tiktok', kind: 'gym', focus: ['Cardio'], minutes: 25, favourite: false, notes: null },
  { title: 'Leg day: squats + RDLs', url: 'https://www.instagram.com/reel/demo-leg-day/', source: 'instagram', kind: 'gym', focus: ['Lower body', 'Glutes'], minutes: 45, favourite: false, notes: 'Warm up hips first.' },
  { title: 'Yin yoga before bed', url: 'https://www.youtube.com/watch?v=demo-yin-yoga', source: 'youtube', kind: 'home', focus: ['Yoga', 'Stretch'], minutes: 30, favourite: false, notes: null },
  { title: 'Standing abs, no mat', url: 'https://www.instagram.com/reel/demo-standing-abs/', source: 'instagram', kind: 'home', focus: ['Core'], minutes: 10, favourite: false, notes: 'Travel friendly.' },
];

// Weekly rhythm: Mon gym, Tue class, Wed run, Thu gym, Fri home, Sat run, Sun home.
const PLAN = ['home', 'gym', 'class', 'run', 'gym', 'home', 'run'];
const TITLES = {
  gym: [['Upper body', 50], ['Leg day', 55], ['Full body strength', 45], ['Treadmill intervals', 30]],
  home: [['Mat pilates', 25], ['Glute bridge burner', 20], ['Mobility flow', 15], ['Yin yoga', 30]],
  run: [['Easy run', 32], ['Long run', 58], ['Tempo run', 28], ['Park loop', 25]],
  class: [['Reformer pilates', 50], ['Spin class', 45], ['Barre', 55], ['Hot yoga', 60]],
};

export default async function seed(db, h) {
  const saved = await db.insert('saved_workouts', SAVED);
  const byTitle = Object.fromEntries(saved.map((s) => [s.title, s.id]));
  const LINK = { 'Mat pilates': '20-min mat pilates for core', 'Glute bridge burner': 'Glute bridge burner', 'Mobility flow': 'Morning mobility flow',
    'Yin yoga': 'Yin yoga before bed', 'Upper body': 'Upper body dumbbell circuit', 'Leg day': 'Leg day: squats + RDLs', 'Treadmill intervals': 'Treadmill intervals 30/30' };

  const habits = (await db.list('habits')).filter((x) => /^workout$/i.test(x.name || ''));
  const ids = new Set(habits.map((x) => x.id));
  const days = [...new Set((await db.list('habit_logs')).filter((l) => ids.has(l.habit_id) && l.done).map((l) => l.date))].sort();

  let seed = 7;
  const r = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
  const pick = (xs) => xs[Math.floor(r() * xs.length)];
  const rows = [];
  for (const date of days) {
    const dow = new Date(date + 'T12:00').getDay();
    const kind = r() < 0.82 ? PLAN[dow] : pick(['gym', 'home', 'run', 'class']);
    const [title, base] = pick(TITLES[kind]);
    const minutes = Math.max(10, Math.round(base + (r() - 0.5) * 14));
    const watch = kind !== 'home' && r() < 0.55;
    const hour = kind === 'class' ? pick([7, 12, 18]) : kind === 'run' ? pick([7, 8, 17]) : pick([7, 18, 19]);
    const row = {
      date, start_time: `${String(hour).padStart(2, '0')}:${pick(['00', '15', '30', '45'])}`, kind, title, minutes,
      effort: kind === 'home' && /mobility|yin/i.test(title) ? 1 : 2 + Math.floor(r() * 3),
      notes: r() < 0.12 ? pick(['Felt strong today', 'Low energy, kept it light', 'New PB!', 'Legs still sore from Monday', 'Lovely sunny run']) : null,
      source: watch ? 'apple_watch' : 'manual', saved_id: LINK[title] ? byTitle[LINK[title]] : null,
    };
    if (watch) {
      row.external_id = `watch-${date}-${row.start_time}`;
      row.calories = Math.round(minutes * (kind === 'run' ? 10.5 : kind === 'class' ? 7.5 : 6.5) * (0.9 + r() * 0.2));
      row.avg_hr = Math.round((kind === 'run' ? 152 : kind === 'class' ? 138 : 126) + (r() - 0.5) * 16);
      if (kind === 'run') row.distance_km = Math.round(minutes / (5.6 + r() * 0.8) * 100) / 100;
    }
    rows.push(row);
  }
  if (rows.length) await db.insert('workouts', rows);
}
