// Seed data for Habits, Health, Expenses (builder C). Deterministic pseudo-random so the demo looks the same each reset.
// Sets ids.habits = { name: id } (current year).

function rng(seed) { // mulberry32
  let a = seed >>> 0;
  return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const pad = (n) => String(n).padStart(2, '0');
const hm = (mins) => { const m = ((Math.round(mins) % 1440) + 1440) % 1440; return `${pad(Math.floor(m / 60))}:${pad(m % 60)}`; };

export default async function seed(db, h, ids) {
  const r = rng(20261219);
  const between = (a, b) => a + r() * (b - a);
  const int = (a, b) => Math.round(between(a, b));
  const pick = (arr) => arr[Math.floor(r() * arr.length)];
  const money = (a, b) => Math.round(between(a, b) * 100) / 100;
  const now = h.today; const Y = now.getFullYear();
  const isoOf = h.iso; const day = (y, m, d) => new Date(y, m, d);

  /* ---------------- Health (last 120 days) ---------------- */
  const HEALTH_DAYS = 120;
  const health = [];
  const raw = []; // [row, bed (min after 22:00), wake (min after 00:00), awake]
  for (let i = HEALTH_DAYS - 1; i >= 0; i--) {
    const dt = h.addDays(now, -i); const date = isoOf(dt);
    const weekendNight = dt.getDay() === 6 || dt.getDay() === 0; // woke Sat/Sun → Fri/Sat night
    const bed = 95 + (r() + r() + r() - 1.5) * 60 + (weekendNight ? 30 : 0);
    let wake = 438 + (r() - 0.4) * 70 + (weekendNight ? 40 : 0);
    if (r() < 0.1) wake -= 50; // early alarm
    const row = { date, bedtime: null, wake_time: null, sleep_minutes: 0, sleep_deep: 0, sleep_rem: 0, sleep_core: 0, steps: 0, resting_hr: 0, hr_samples: null };
    raw.push([row, bed, wake, int(8, 28)]);
    health.push(row);
  }
  const finishHealth = (adjust) => {
    for (const [row, bed0, wake0, awake] of raw) {
      const bed = Math.max(45, Math.min(210, bed0 + adjust(row.date)));
      const wake = Math.max(405, Math.min(540, wake0));
      const sleep = Math.max(330, Math.min(510, wake + 1440 - (1320 + bed) - awake));
      const deep = Math.round(sleep * between(0.13, 0.2)); const rem = Math.round(sleep * between(0.18, 0.25));
      Object.assign(row, { bedtime: hm(1320 + bed), wake_time: hm(wake), sleep_minutes: Math.round(sleep), sleep_deep: deep, sleep_rem: rem,
        sleep_core: Math.round(sleep) - deep - rem, resting_hr: Math.round(Math.max(56, Math.min(66, 60.5 - (sleep - 450) / 25 + (bed > 150 ? 1.5 : 0) + between(-1.8, 1.8)))) });
    }
  };

  /* ---------------- Habits ---------------- */
  const H = [
    { name: 'Asleep before 12', icon: 'bed', type: 'time', time_target: '00:00', compare: 'before', auto_source: 'health_bedtime', p: 0.6 },
    { name: 'Up by 8', icon: 'sunrise', type: 'time', time_target: '08:00', compare: 'before', auto_source: 'health_wake', p: 0.7 },
    { name: 'Water', icon: 'glass-water', type: 'count', target: 8, unit: 'cups', p: 0.66 },
    { name: 'Workout', icon: 'dumbbell', type: 'yesno', p: 0.62 },
    { name: 'Read 20 min', icon: 'book-open', type: 'yesno', p: 0.62 },
    { name: 'Journal', icon: 'notebook-pen', type: 'yesno', p: 0.64 },
    { name: 'Stretch', icon: 'person-standing', type: 'yesno', p: 0.6 },
    { name: 'No phone in bed', icon: 'phone-off', type: 'yesno', p: 0.6 },
  ];
  const cur = await db.insert('habits', H.map(({ p, ...x }, i) => ({ ...x, year: Y, sort: i, archived: false, cadence: 'daily' })));
  ids.habits = Object.fromEntries(cur.map((x) => [x.name, x.id]));
  const PREV = [
    { name: 'Water', icon: 'glass-water', type: 'count', target: 8, unit: 'cups', p: 0.58 },
    { name: 'Workout', icon: 'dumbbell', type: 'yesno', p: 0.55 },
    { name: 'Read 20 min', icon: 'book-open', type: 'yesno', p: 0.64 },
    { name: 'Meditate', icon: 'flower-2', type: 'yesno', p: 0.5 },
  ];
  const prev = await db.insert('habits', PREV.map(({ p, ...x }, i) => ({ ...x, year: Y - 1, sort: i, archived: false, cadence: 'daily' })));

  const logs = [];
  const firstHealth = health[0].date;
  const simulate = (habit, p, from, to, opts = {}) => {
    let prevDone = r() < p;
    for (let dt = new Date(from); isoOf(dt) <= isoOf(to); dt = h.addDays(dt, 1)) {
      const date = isoOf(dt); const dow = dt.getDay();
      const improve = (dt - from) / (365 * 86400000) * 0.08; // gently better through the year
      let q = p + improve + (prevDone ? 0.12 : -0.12);
      if (habit.name === 'Workout' && (dow === 0 || dow === 6)) q -= 0.12;
      if (habit.name === 'Read 20 min' && dow === 0) q += 0.1;
      if (date === isoOf(now)) q -= 0.25; // today is still in progress
      if (habit.type === 'time') {
        if (date >= firstHealth) continue; // recent days are auto-filled from Health
        prevDone = r() < q; if (prevDone) logs.push({ habit_id: habit.id, date, done: true });
        continue;
      }
      if (habit.type === 'count') {
        const full = r() < q; prevDone = full;
        const v = full ? habit.target : int(date === isoOf(now) ? 2 : 3, habit.target - 1);
        logs.push({ habit_id: habit.id, date, value: v, done: v >= habit.target });
        continue;
      }
      prevDone = r() < q;
      if (prevDone) logs.push({ habit_id: habit.id, date, done: true, value: 1 });
      if (opts.onDone && prevDone) opts.onDone(date);
    }
  };
  const workoutDays = new Set(); const phoneDays = new Set();
  cur.forEach((x, i) => simulate(x, H[i].p, day(Y, 0, 1), now, x.name === 'Workout' ? { onDone: (d) => workoutDays.add(d) } : x.name === 'No phone in bed' ? { onDone: (d) => phoneDays.add(d) } : {}));
  const prevIso = (d) => isoOf(h.addDays(new Date(d + 'T12:00'), -1));
  finishHealth((d) => (phoneDays.has(prevIso(d)) ? -int(10, 30) : 8) + (workoutDays.has(prevIso(d)) ? -int(5, 20) : 0));
  const prevStart = new Date(Math.min(+h.addDays(now, -365), +day(Y - 1, 8, 1)));
  prev.forEach((x, i) => simulate(x, PREV[i].p, prevStart, day(Y - 1, 11, 31)));

  // steps correlate with workouts + weekends
  for (const row of health) {
    const dow = new Date(row.date + 'T12:00').getDay();
    let s = between(4200, 9800) + (workoutDays.has(row.date) ? between(2500, 5500) : 0) + (dow === 0 || dow === 6 ? between(500, 3000) : 0);
    if (r() < 0.06) s = between(3000, 4200);
    row.steps = Math.round(Math.max(3000, Math.min(16000, s)));
  }
  await db.insert('health_daily', health);
  await db.insert('habit_logs', logs);

  /* ---------------- Expenses (~14 months) ---------------- */
  const ex = [];
  const add = (date, name, location, category, amount, card, extra = {}) => { if (date <= isoOf(now)) ex.push({ date, name, location, category, amount, card, notes: null, tax_deductible: false, receipt_url: null, trip_id: null, ...extra }); };
  const startMonth = new Date(now.getFullYear(), now.getMonth() - 13, 1);
  const VAR = {
    Food: [['Coffee', 'Pilot Coffee', 4.5, 7.5, 'Amex Cobalt'], ['Matcha latte', 'Cha Cha Matcha', 7, 9.5, 'Amex Cobalt'], ['Groceries', 'Loblaws', 55, 140, 'Amex Cobalt'],
      ['Groceries', 'T&T Supermarket', 35, 95, 'Amex Cobalt'], ['Dinner with friends', 'Pai Northern Thai', 45, 85, 'Amex Cobalt'], ['Date night', 'Bar Raval', 70, 140, 'Amex Cobalt'], ['Sushi dinner', 'Sushi Masaki Saito', 60, 110, 'Amex Cobalt'], ['Brunch', 'Lady Marmalade', 28, 46, 'Amex Cobalt'],
      ['Uber Eats', 'Uber Eats', 22, 48, 'Amex Cobalt'], ['Ramen', 'Kinton Ramen', 18, 27, 'Scotia'], ['Bubble tea', 'The Alley', 6, 8.5, 'TD Debit'], ['Bakery run', 'Forno Cultura', 9, 19, 'Amex Cobalt']],
    Entertainment: [['Paint night', 'Evana Cafe', 28, 45, 'Amex Cobalt'], ['Movie', 'TIFF Lightbox', 16, 24, 'Scotia'], ['Concert tickets', 'History Toronto', 65, 140, 'RBC Visa'],
      ['Pottery class', 'Clay With Me', 55, 75, 'RBC Visa'], ['Gallery entry', 'AGO', 25, 30, 'Scotia'], ['Karaoke night', 'Echo Karaoke', 22, 35, 'Amex Cobalt']],
    Shopping: [['Skincare restock', 'Sephora', 35, 110, 'RBC Visa'], ['Basics', 'Uniqlo', 30, 90, 'RBC Visa'], ['Amazon order', 'Amazon', 15, 80, 'RBC Visa'],
      ['Candles + storage', 'Muji', 12, 30, 'RBC Visa'], ['Books', 'Indigo', 20, 45, 'Scotia'], ['Sneakers', 'Simons', 120, 180, 'RBC Visa']],
    Miscellaneous: [['Haircut', 'Salon Bonjour', 65, 95, 'Scotia'], ['Pharmacy', 'Shoppers Drug Mart', 12, 40, 'Scotia'], ['Dry cleaning', 'Parkdale Cleaners', 18, 30, 'TD Debit'],
      ['Flowers', 'Flowers on Ossington', 25, 45, 'Scotia'], ['Birthday gift', 'Indigo', 30, 60, 'RBC Visa']],
    'Bills & Logistics': [['TTC top-up', 'Presto', 40, 70, 'TD Debit'], ['Uber', 'Uber', 12, 28, 'RBC Visa'], ['Laundry', 'Queen St Laundromat', 8, 14, 'TD Debit']],
  };
  const W = [['Food', 0.5], ['Shopping', 0.15], ['Entertainment', 0.12], ['Miscellaneous', 0.11], ['Bills & Logistics', 0.12]];
  const pickCat = () => { let x = r(); for (const [c, w] of W) { if ((x -= w) < 0) return c; } return 'Food'; };
  for (let m = 0; m < 14; m++) {
    const ms = new Date(startMonth.getFullYear(), startMonth.getMonth() + m, 1);
    const y = ms.getFullYear(), mo = ms.getMonth(); const dim = new Date(y, mo + 1, 0).getDate();
    const d = (n) => isoOf(day(y, mo, Math.min(n, dim)));
    add(d(1), 'Rent', 'Liberty Village apartment', 'Bills & Logistics', 2150, 'TD Debit', { notes: 'e-Transfer to landlord' });
    add(d(4), 'Phone bill', 'Fido', 'Bills & Logistics', 55, 'RBC Visa');
    add(d(12), 'Hydro', 'Toronto Hydro', 'Bills & Logistics', money(42, 78), 'TD Debit');
    add(d(8), 'Spotify', 'Spotify', 'Entertainment', 11.99, 'RBC Visa');
    add(d(15), 'Netflix', 'Netflix', 'Entertainment', 18.99, 'Amex Cobalt');
    add(d(21), 'ClassPass', 'ClassPass', 'Miscellaneous', 49, 'RBC Visa');
    add(d(18), 'Figma Professional', 'Figma', 'Bills & Logistics', 20, 'RBC Visa', { tax_deductible: true, notes: 'Freelance tools', receipt_url: m % 3 === 0 ? `https://example.com/receipts/figma-${y}-${pad(mo + 1)}.pdf` : null });
    add(d(int(2, 7)), 'Groceries', 'Loblaws', 'Food', money(70, 150), 'Amex Cobalt');
    add(d(int(9, 15)), 'Groceries', 'T&T Supermarket', 'Food', money(50, 120), 'Amex Cobalt');
    add(d(int(17, 23)), 'Groceries', 'Farm Boy', 'Food', money(60, 130), 'Amex Cobalt');
    add(d(int(24, 30)), 'Groceries', 'Loblaws', 'Food', money(60, 140), 'Amex Cobalt');
    const n = int(8, 12);
    for (let k = 0; k < n; k++) {
      const c = pickCat(); const [name, loc, a, b, card] = pick(VAR[c]);
      if ((name === 'Sneakers' || name === 'Concert tickets') && r() < 0.6) continue;
      add(d(int(1, dim)), name, loc, c, money(a, b), r() < 0.12 ? pick(['RBC Visa', 'Amex Cobalt', 'Scotia']) : card);
    }
  }
  // Trips
  const ymd = (y, m, dd) => isoOf(day(y, m, dd));
  const J = [ // Japan, April of this year
    [ymd(Y, 0, 14), 'Flight YYZ → HND', 'Air Canada', 1486.4, 'RBC Visa', 'Booked with Aeroplan points top-up'],
    [ymd(Y, 3, 4), 'Hotel · 4 nights', 'Hotel Gracery Shinjuku', 812.0, 'RBC Visa'],
    [ymd(Y, 3, 4), 'Suica top-up', 'Haneda Airport', 42.3, 'RBC Visa'],
    [ymd(Y, 3, 5), 'teamLab Planets', 'Toyosu', 41.5, 'RBC Visa'],
    [ymd(Y, 3, 5), 'Ramen', 'Ichiran Shibuya', 17.8, 'RBC Visa'],
    [ymd(Y, 3, 6), 'Omakase dinner', 'Sushi Dai', 96.0, 'Amex Cobalt'],
    [ymd(Y, 3, 7), 'Stationery haul', 'Itoya Ginza', 64.2, 'RBC Visa'],
    [ymd(Y, 3, 8), 'Shinkansen to Kyoto', 'JR Central', 141.0, 'RBC Visa'],
    [ymd(Y, 3, 8), 'Ryokan · 2 nights', 'Kyoto ryokan', 548.0, 'RBC Visa'],
    [ymd(Y, 3, 9), 'Matcha tasting', 'Ippodo Tea', 28.4, 'RBC Visa'],
    [ymd(Y, 3, 10), 'Airbnb · 3 nights', 'Airbnb Osaka', 392.5, 'RBC Visa'],
    [ymd(Y, 3, 11), 'Okonomiyaki', 'Mizuno Dotonbori', 24.6, 'Amex Cobalt'],
    [ymd(Y, 3, 12), 'Skincare haul', 'Don Quijote', 118.9, 'RBC Visa'],
    [ymd(Y, 3, 13), 'Airport limousine bus', 'Kansai Airport', 22.0, 'RBC Visa'],
  ];
  J.forEach(([date, name, loc, amt, card, notes]) => add(date, name, loc, 'Travel', amt, card, { notes: notes || 'Japan trip' }));
  const NYC = [[ymd(Y, 8, 2), 'Flight YTZ → EWR', 'Porter Airlines', 384.2, 'RBC Visa'], [ymd(Y, 8, 18), 'Hotel · 3 nights', 'The Hoxton Williamsburg', 742.6, 'RBC Visa'],
    [ymd(Y, 8, 19), 'MoMA', 'MoMA', 36.0, 'RBC Visa'], [ymd(Y, 8, 20), 'Bagels + coffee', 'Russ & Daughters', 31.4, 'Amex Cobalt']];
  NYC.forEach(([date, name, loc, amt, card]) => add(date, name, loc, 'Travel', amt, card, { notes: 'NYC long weekend' }));
  const mtl = new Date(startMonth.getFullYear(), startMonth.getMonth() + 1, 14);
  add(isoOf(mtl), 'VIA Rail to Montréal', 'VIA Rail', 128.0, 'RBC Visa', { notes: 'Montréal weekend' });
  add(isoOf(h.addDays(mtl, 1)), 'Hotel · 2 nights', 'Hotel William Gray', 356.0, 'RBC Visa', { notes: 'Montréal weekend' });
  add(isoOf(h.addDays(mtl, 2)), 'Bagels', 'St-Viateur Bagel', 14.5, 'Amex Cobalt', { notes: 'Montréal weekend' });
  // Tax-deductible one-offs
  add(ymd(Y, 1, 9), 'External monitor', 'Best Buy', 'Shopping', 489.99, 'RBC Visa', { tax_deductible: true, receipt_url: 'https://example.com/receipts/monitor.pdf', notes: 'Home office' });
  add(ymd(Y, 5, 3), 'Config conference ticket', 'Figma', 'Miscellaneous', 449.0, 'RBC Visa', { tax_deductible: true, receipt_url: 'https://example.com/receipts/config-ticket.pdf', notes: 'Professional development' });
  add(ymd(Y, 9, 22), 'Font license', 'Klim Type Foundry', 'Miscellaneous', 182.0, 'RBC Visa', { tax_deductible: true, notes: 'Client project' });
  add(ymd(Y, 7, 28), 'Tuition · UX Research certificate', 'OCAD U Continuing Studies', 'Miscellaneous', 1840.0, 'TD Debit', { tax_deductible: true, receipt_url: 'https://example.com/receipts/ocad-tuition.pdf', notes: 'T2202 issued' });
  ex.sort((a, b) => (a.date < b.date ? -1 : 1));
  await db.insert('expenses', ex);

  /* ---------------- Subscriptions + tax ---------------- */
  const next = (dom) => { let d = day(now.getFullYear(), now.getMonth(), dom); if (isoOf(d) < isoOf(now)) d = day(now.getFullYear(), now.getMonth() + 1, dom); return isoOf(d); };
  await db.insert('subscriptions', [
    { name: 'Rent', amount: 2150, cadence: 'monthly', next_date: next(1), card: 'TD Debit', category: 'Bills & Logistics' },
    { name: 'Fido phone', amount: 55, cadence: 'monthly', next_date: next(4), card: 'RBC Visa', category: 'Bills & Logistics' },
    { name: 'Spotify', amount: 11.99, cadence: 'monthly', next_date: next(8), card: 'RBC Visa', category: 'Entertainment' },
    { name: 'Netflix', amount: 18.99, cadence: 'monthly', next_date: next(15), card: 'Amex Cobalt', category: 'Entertainment' },
    { name: 'iCloud+ 200 GB', amount: 3.99, cadence: 'monthly', next_date: next(11), card: 'Amex Cobalt', category: 'Bills & Logistics' },
    { name: 'ClassPass', amount: 49, cadence: 'monthly', next_date: next(21), card: 'RBC Visa', category: 'Miscellaneous' },
    { name: 'Figma Professional', amount: 20, cadence: 'monthly', next_date: next(18), card: 'RBC Visa', category: 'Bills & Logistics' },
    { name: 'Amazon Prime', amount: 99, cadence: 'yearly', next_date: ymd(Y + 1, 2, 3), card: 'RBC Visa', category: 'Shopping' },
    { name: 'Portfolio domain', amount: 24, cadence: 'yearly', next_date: ymd(Y + 1, 0, 27), card: 'RBC Visa', category: 'Bills & Logistics' },
  ]);
  await db.insert('tax_items', [
    { year: Y, kind: 'T2202', label: 'OCAD U · UX Research certificate', amount: 1840, room: null, notes: 'T2202 available on the student portal in February' },
    { year: Y, kind: 'TFSA', label: 'TFSA', amount: 4500, room: 7000, notes: 'Wealthsimple' },
    { year: Y, kind: 'RRSP', label: 'RRSP', amount: 6000, room: 16840, notes: 'Room from last NOA' },
    { year: Y, kind: 'FHSA', label: 'FHSA', amount: 5000, room: 8000, notes: 'Saving for a condo' },
  ]);
}
