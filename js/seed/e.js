// Seed data for Cycle (demo mode only): ~7 fictional cycles so the ring, calendar and history have something to show.
// Today lands on cycle day 18 (luteal phase).
export default async function seed(db, h) {
  const LENS = [29, 27, 30, 28, 31, 29]; // oldest → newest completed cycles
  const PER = [5, 4, 6, 5, 5, 4, 5];
  const flowFor = (d, n) => (d === 0 ? 'medium' : d === 1 ? 'heavy' : d === 2 ? 'medium' : d === n - 1 ? 'spotting' : 'light');
  let start = h.addDays(h.today, -17); // current cycle start
  const starts = [start];
  for (let i = LENS.length - 1; i >= 0; i--) { start = h.addDays(start, -LENS[i]); starts.unshift(start); }
  const periods = []; const days = [];
  starts.forEach((s, i) => {
    const n = PER[i];
    periods.push({ start_date: h.iso(s), end_date: h.iso(h.addDays(s, n - 1)), notes: null });
    for (let d = 0; d < n; d++) {
      const sym = d === 0 ? ['cramps', 'fatigue'] : d === 1 ? ['cramps', i % 2 ? 'backache' : 'headache'] : d === 2 ? ['fatigue'] : [];
      days.push({ date: h.iso(h.addDays(s, d)), flow: flowFor(d, n), symptoms: sym, mood: d === 1 ? 'meh' : d === 0 ? 'okay' : null, notes: null });
    }
    // a couple of pre-period days with PMS-type symptoms
    if (i > 0) for (const back of [3, 1]) days.push({ date: h.iso(h.addDays(s, -back)), flow: null, symptoms: back === 3 ? ['bloating', 'cravings'] : ['tender', 'moody'], mood: back === 1 ? 'meh' : null, notes: null });
  });
  // ovulation-ish energy note in the current cycle
  days.push({ date: h.iso(h.addDays(h.today, -4)), flow: null, symptoms: [], mood: 'amazing', notes: 'Lots of energy today' });
  days.push({ date: h.iso(h.addDays(h.today, -1)), flow: null, symptoms: ['acne'], mood: 'good', notes: null });
  await db.insert('cycle_periods', periods);
  await db.insert('cycle_days', days);
}
