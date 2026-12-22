// Seed data for Library: travel (trips, places, visits), wishlist, recipes, learning.
// Shares ids.trips = {Name: id}, ids.places = {Name: id}.
// Trip dates line up with the Travel expenses seeded by c.js (Japan in April, NYC in September, Montréal last December).
import { rescoreCategory } from '../pages/d-rank.js';

const GEO = {
  Toronto: ['Canada', 'Ontario'], 'Montréal': ['Canada', 'Québec'], 'New York': ['USA', 'New York'], Tokyo: ['Japan', 'Tokyo'],
  Kyoto: ['Japan', 'Kyoto'], Osaka: ['Japan', 'Osaka'], Naoshima: ['Japan', 'Kagawa'], 'Hong Kong': ['Hong Kong', 'Hong Kong Island'],
  Shanghai: ['China', 'Shanghai'], Seoul: ['Korea', 'Seoul'], London: ['UK', 'England'],
};

export default async function seed(db, h, ids) {
  const now = h.today; const Y = now.getFullYear();
  const D = (y, m, d) => h.iso(new Date(y, m, d));
  const japan = [D(Y, 3, 4), D(Y, 3, 13)];
  const nyc = [D(Y, 8, 18), D(Y, 8, 21)];
  const mtlStart = new Date(Y, now.getMonth() - 12, 14);
  const mtl = [h.iso(mtlStart), h.iso(h.addDays(mtlStart, 2))];
  const plus = (iso0, n) => h.iso(h.addDays(new Date(iso0 + 'T12:00'), n));

  /* ---------------- trips ---------------- */
  const tripRows = await db.insert('trips', [
    { name: 'Japan · Tokyo, Kyoto, Osaka', start_date: japan[0], end_date: japan[1], cities: ['Tokyo', 'Kyoto', 'Osaka'], companions: 'Jenny',
      lessons: 'Book teamLab and the Ghibli Museum two weeks ahead.\nGet a Suica on day one and load it on your phone.\nKyoto temples before 8am or after 4pm, otherwise it is shoulder to shoulder.\nOne carry-on only: shinkansen luggage rules are real.',
      share_token: 'jp7Qm2xKcV9rT4wLz8bNfA1s', share_enabled: true, share_options: { scores: true, tips: true, photos: true, notes: false } },
    { name: 'Montréal weekend', start_date: mtl[0], end_date: mtl[1], cities: ['Montréal'], companions: 'Jenny & Leo',
      lessons: 'VIA Rail business class is worth it for the free food.\nBagels: St-Viateur over Fairmount (sorry Leo).',
      share_enabled: false, share_options: { scores: true, tips: true, photos: true, notes: false } },
    { name: 'NYC long weekend', start_date: nyc[0], end_date: nyc[1], cities: ['New York'], companions: 'Priya',
      lessons: 'Williamsburg is a great base: one stop to the city.\nWalk the High Line north to south, end at the Whitney.',
      share_token: 'ny4Hd8sPq2LmW7cXv3RtGk9e', share_enabled: false, share_options: { scores: true, tips: false, photos: true, notes: false } },
  ]);
  ids.trips = { Japan: tripRows[0].id, 'Montréal': tripRows[1].id, NYC: tripRows[2].id };
  const T = ids.trips;

  /* ---------------- places ----------------
     [name, category, city, lat, lng, quality (null = want), extra]
     extra: v = visits [[dateISO, 'HH:MM'], ...], trip, price, tips, notes, tags, source, with, back */
  const J = (n, t) => [plus(japan[0], n), t];
  const N = (n, t) => [plus(nyc[0], n), t];
  const M = (n, t) => [plus(mtl[0], n), t];
  const P = [
    // Toronto (home)
    ['Pai Northern Thai Kitchen', 'restaurant', 'Toronto', 43.6479, -79.3887, 9.2, { price: '$$', tips: 'Khao soi + the Pai-tini. Go before 6 or put your name down and walk around.', tags: ['thai', 'date night'], with: 'Jenny' }],
    ['Alo', 'restaurant', 'Toronto', 43.6486, -79.3962, 9.6, { price: '$$$$', tips: 'Bar room is walk-in and cheaper than the tasting menu.', tags: ['tasting menu', 'birthday'], notes: 'Birthday dinner. The duck. Worth every cent once a year.' }],
    ['Bar Isabel', 'restaurant', 'Toronto', 43.6623, -79.4186, 8.8, { price: '$$$', tips: 'Octopus, and the basque cake for dessert.', with: 'Leo & Jenny' }],
    ['Pizzeria Libretto', 'restaurant', 'Toronto', 43.6492, -79.4209, 7.6, { price: '$$', tips: 'Lunch prix fixe is the deal.' }],
    ['Seven Lives Tacos', 'restaurant', 'Toronto', 43.6545, -79.4006, 7.9, { price: '$', tips: 'Baja fish. Eat standing on Augusta.' }],
    ['Banh Mi Boys', 'restaurant', 'Toronto', 43.6476, -79.3956, 6.0, { price: '$' }],
    ['Gusto 101', 'restaurant', 'Toronto', 43.6449, -79.4007, 5.4, { price: '$$', notes: 'Loud. Fine for groups.' }],
    ['Kinka Izakaya', 'restaurant', 'Toronto', 43.6602, -79.379, 2.8, { price: '$$', notes: 'Too loud, food was cold.' , back: false }],
    ['Pilot Coffee Roasters', 'cafe', 'Toronto', 43.6564, -79.3405, 8.6, { price: '$', tips: 'Get beans for home here, best selection.' }],
    ['Dineen Coffee', 'cafe', 'Toronto', 43.6505, -79.3786, 8.1, { price: '$', tips: 'Prettiest room downtown. Laptop-friendly before 11.', tags: ['work spot'] }],
    ['Sam James Coffee Bar', 'cafe', 'Toronto', 43.6624, -79.413, 6.2, { price: '$' }],
    ['Café Pamenar', 'cafe', 'Toronto', 43.655, -79.401, 3.1, { price: '$', notes: 'Cute but no seats.' }],
    ['Civil Liberties', 'bar', 'Toronto', 43.6597, -79.4288, 9.0, { price: '$$', tips: 'No menu. Tell them what you like and trust them.', with: 'Priya' }],
    ['Bar Raval', 'bar', 'Toronto', 43.6556, -79.4096, 8.7, { price: '$$', tips: 'Pintxos at the standing bar around 5.' }],
    ['BarChef', 'bar', 'Toronto', 43.6466, -79.4004, 5.8, { price: '$$$' }],
    ['Art Gallery of Ontario', 'sightseeing', 'Toronto', 43.6536, -79.3925, 8.9, { tips: 'Free Wednesday evenings 6–9. Infinity Mirrors needs a timed ticket.', tags: ['art'] }],
    ['High Park cherry blossoms', 'sightseeing', 'Toronto', 43.6465, -79.4637, 8.3, { tips: 'Go on a weekday at 7am in peak week. Grenadier Pond side.' }],
    ['Royal Ontario Museum', 'sightseeing', 'Toronto', 43.6677, -79.3948, 6.4, {}],
    ['Distillery District', 'sightseeing', 'Toronto', 43.6503, -79.3596, 5.2, { tips: 'Only worth it for the Christmas market, and go on a weeknight.' }],
    ['Massey Hall', 'activity', 'Toronto', 43.654, -79.379, 9.1, { tags: ['concerts'], with: 'Jenny' }],
    ['Hot Docs Ted Rogers Cinema', 'activity', 'Toronto', 43.6652, -79.4106, 8.0, { tips: 'Members get free daytime screenings.' }],
    ['Paint night at Evana Café', 'activity', 'Toronto', 43.6587, -79.4335, 6.5, { with: 'Sofia' }],
    ['St. Lawrence Market', 'shopping', 'Toronto', 43.6487, -79.3716, 8.4, { tips: 'Saturday 8am for the farmers market on the north side.' }],
    ['Type Books', 'shopping', 'Toronto', 43.6467, -79.4113, 8.0, {}],
    ['Kensington Market', 'shopping', 'Toronto', 43.6547, -79.4005, 6.1, {}],
    ['The Drake Hotel', 'stay', 'Toronto', 43.6432, -79.4246, 7.4, { tips: 'Staycation: ask for a room facing away from Queen.', price: '$$$' }],
    ['Edulis', 'restaurant', 'Toronto', 43.6436, -79.4063, null, { source: 'instagram', url: 'https://www.instagram.com/p/edulis-mushrooms', price: '$$$$' }],
    ['Sunny’s Chinese', 'restaurant', 'Toronto', 43.6551, -79.4003, null, { source: 'tiktok', url: 'https://www.tiktok.com/@torontofood/video/sunnys', price: '$$' }],
    ['Casa Loma', 'sightseeing', 'Toronto', 43.678, -79.4094, null, { source: 'thought_dump', notes: 'Finally do the castle. Maybe the Christmas lights night.' }],
    // Montréal weekend
    ['Olive et Gourmando', 'cafe', 'Montréal', 45.503, -73.5555, 9.0, { trip: 'Montréal', v: [M(0, '10:30')], price: '$$', tips: 'Get the Cubain. Line moves fast.' }],
    ['Joe Beef', 'restaurant', 'Montréal', 45.4812, -73.5764, 9.3, { trip: 'Montréal', v: [M(0, '19:30')], price: '$$$$', tips: 'Book exactly 30 days ahead at noon.' }],
    ['Notre-Dame Basilica', 'sightseeing', 'Montréal', 45.5045, -73.5561, 8.4, { trip: 'Montréal', v: [M(0, '14:00')] }],
    ['Hotel William Gray', 'stay', 'Montréal', 45.5076, -73.5526, 8.2, { trip: 'Montréal', v: [M(0, '16:00')], price: '$$$', tips: 'Rooftop terrace even in winter.' }],
    ['Bar Le Mal Nécessaire', 'bar', 'Montréal', 45.5076, -73.56, 7.0, { trip: 'Montréal', v: [M(0, '22:30')] }],
    ['Mount Royal lookout', 'sightseeing', 'Montréal', 45.504, -73.5875, 6.9, { trip: 'Montréal', v: [M(1, '11:00')], tips: 'Take the stairs from Peel, not the long path.' }],
    ['Schwartz’s Deli', 'restaurant', 'Montréal', 45.5164, -73.5776, 6.3, { trip: 'Montréal', v: [M(1, '13:30')], price: '$', notes: 'Medium-fat. Overrated, but you have to once.' }],
    ['Atwater Market', 'shopping', 'Montréal', 45.4795, -73.577, 6.0, { trip: 'Montréal', v: [M(1, '16:00')] }],
    ['St-Viateur Bagel', 'cafe', 'Montréal', 45.5226, -73.6029, 8.8, { trip: 'Montréal', v: [M(2, '09:30')], price: '$', tips: 'Sesame, warm, straight from the oven. Cash is fastest.' }],
    ['Mon Lapin', 'bar', 'Montréal', 45.5341, -73.6153, null, { source: 'instagram', url: 'https://www.instagram.com/p/monlapin-wine' }],
    // NYC long weekend
    ['The Hoxton Williamsburg', 'stay', 'New York', 40.7213, -73.9576, 7.8, { trip: 'NYC', v: [N(0, '15:00')], price: '$$$' }],
    ['Lilia', 'restaurant', 'New York', 40.7177, -73.9525, 9.4, { trip: 'NYC', v: [N(0, '20:00')], price: '$$$', tips: 'Mafaldini with pink peppercorn. Book at 10am 28 days out.' }],
    ['La Cabra', 'cafe', 'New York', 40.7268, -73.9893, 8.9, { trip: 'NYC', v: [N(1, '09:00')], tips: 'Cardamom bun sells out by 11.' }],
    ['MoMA', 'sightseeing', 'New York', 40.7614, -73.9776, 9.0, { trip: 'NYC', v: [N(1, '11:00')], tips: 'Start on 5 and work down.' }],
    ['Joe’s Pizza', 'restaurant', 'New York', 40.7306, -74.0021, 6.8, { trip: 'NYC', v: [N(1, '14:30')], price: '$' }],
    ['Please Don’t Tell', 'bar', 'New York', 40.7271, -73.9837, 8.5, { trip: 'NYC', v: [N(1, '22:00')], tips: 'Through the phone booth in Crif Dogs. Call at 3pm for same day.' }],
    ['Russ & Daughters', 'restaurant', 'New York', 40.7224, -73.9884, 8.0, { trip: 'NYC', v: [N(2, '10:00')], price: '$$' }],
    ['The High Line', 'sightseeing', 'New York', 40.748, -74.0048, 7.1, { trip: 'NYC', v: [N(2, '13:00')] }],
    ['Comedy Cellar', 'activity', 'New York', 40.7303, -74.0006, 7.7, { trip: 'NYC', v: [N(2, '21:00')] }],
    ['Dover Street Market', 'shopping', 'New York', 40.7444, -73.9814, 4.9, { trip: 'NYC', v: [N(3, '11:30')], notes: 'Beautiful, couldn’t afford a sock.' }],
    ['Devoción', 'cafe', 'New York', 40.7163, -73.9643, 7.2, { trip: 'NYC', v: [N(3, '09:00')] }],
    ['Via Carota', 'restaurant', 'New York', 40.7333, -74.0036, null, { source: 'instagram', url: 'https://www.instagram.com/p/viacarota-cacio' }],
    ['Sleep No More', 'activity', 'New York', 40.7489, -74.0063, null, { source: 'tiktok', url: 'https://www.tiktok.com/@nyc/video/sleepnomore' }],
    // Japan
    ['Hotel Gracery Shinjuku', 'stay', 'Tokyo', 35.6951, 139.7021, 7.3, { trip: 'Japan', v: [J(0, '16:00')], price: '$$', tips: 'Ask for a Godzilla-side room, it is silly and great.' }],
    ['Golden Gai', 'bar', 'Tokyo', 35.694, 139.7046, 7.6, { trip: 'Japan', v: [J(0, '22:00')], tips: 'Look for bars with English signs and no cover.' }],
    ['teamLab Planets', 'activity', 'Tokyo', 35.6491, 139.7896, 9.5, { trip: 'Japan', v: [J(1, '10:00')], tips: 'Wear shorts, you wade through water. Book 2 weeks ahead.' }],
    ['Ichiran Shibuya', 'restaurant', 'Tokyo', 35.661, 139.7019, 6.6, { trip: 'Japan', v: [J(1, '13:30')], price: '$' }],
    ['Onibus Coffee Nakameguro', 'cafe', 'Tokyo', 35.6418, 139.699, 8.7, { trip: 'Japan', v: [J(1, '16:30')], tips: 'Upstairs seats look over the train line.' }],
    ['Sushi Dai', 'restaurant', 'Tokyo', 35.6455, 139.7853, 9.7, { trip: 'Japan', v: [J(2, '06:30')], price: '$$$', tips: 'Line from 5am at Toyosu. Absolutely worth it.' }],
    ['Senso-ji', 'sightseeing', 'Tokyo', 35.7148, 139.7967, 7.0, { trip: 'Japan', v: [J(2, '11:00')], tips: 'Go at dusk when the tour groups leave.' }],
    ['Glitch Coffee', 'cafe', 'Tokyo', 35.6936, 139.7622, 9.1, { trip: 'Japan', v: [J(2, '15:00')] }],
    ['Bar Benfiddich', 'bar', 'Tokyo', 35.6905, 139.697, 9.3, { trip: 'Japan', v: [J(2, '21:00')], tips: 'Tiny. Arrive at opening. Let him pick.' }],
    ['Meiji Jingu', 'sightseeing', 'Tokyo', 35.6764, 139.6993, 7.4, { trip: 'Japan', v: [J(3, '09:00')] }],
    ['Itoya Ginza', 'shopping', 'Tokyo', 35.6719, 139.7673, 8.6, { trip: 'Japan', v: [J(3, '14:00')], tips: 'Floor 7 for paper. Café on 12.' }],
    ['Ryokan Yachiyo', 'stay', 'Kyoto', 35.0114, 135.7866, 9.0, { trip: 'Japan', v: [J(4, '15:00')], price: '$$$', tips: 'Kaiseki dinner in the room. Garden view rooms only.' }],
    ['Fushimi Inari Taisha', 'sightseeing', 'Kyoto', 34.9671, 135.7727, 9.2, { trip: 'Japan', v: [J(5, '07:00')], tips: 'Start at 7am and keep climbing past the first viewpoint.' }],
    ['Ippodo Tea', 'cafe', 'Kyoto', 35.0129, 135.7671, 8.5, { trip: 'Japan', v: [J(5, '11:30')], tips: 'Do the matcha tasting at the counter.' }],
    ['Honke Owariya', 'restaurant', 'Kyoto', 35.0112, 135.759, 8.2, { trip: 'Japan', v: [J(5, '13:00')], price: '$$' }],
    ['Arashiyama Bamboo Grove', 'sightseeing', 'Kyoto', 35.017, 135.6713, 3.0, { trip: 'Japan', v: [J(4, '17:00')], notes: 'Wall-to-wall people. Skip unless sunrise.', back: false }],
    ['Nishiki Market', 'shopping', 'Kyoto', 35.005, 135.7649, 6.7, { trip: 'Japan', v: [J(5, '17:30')] }],
    ['Airbnb in Namba', 'stay', 'Osaka', 34.6655, 135.5005, 6.2, { trip: 'Japan', v: [J(6, '15:00')], price: '$$' }],
    ['Mizuno', 'restaurant', 'Osaka', 34.6686, 135.5016, 8.6, { trip: 'Japan', v: [J(7, '12:30')], price: '$', tips: 'Yamaimo-yaki. Queue is ~40 min, worth it.' }],
    ['Dotonbori', 'sightseeing', 'Osaka', 34.6687, 135.5013, 6.8, { trip: 'Japan', v: [J(7, '20:00')] }],
    ['Mel Coffee Roasters', 'cafe', 'Osaka', 34.677, 135.495, 8.0, { trip: 'Japan', v: [J(8, '10:00')], tips: 'A coffee shop with my name on it. Obviously.' }],
    ['Don Quijote Dotonbori', 'shopping', 'Osaka', 34.6689, 135.5029, 5.6, { trip: 'Japan', v: [J(8, '18:00')], tips: 'Skincare floor. Bring your passport for tax-free.' }],
    ['Universal Studios Japan', 'activity', 'Osaka', 34.6654, 135.4323, 7.9, { trip: 'Japan', v: [J(7, '09:00')], tips: 'Express pass for Nintendo World or you will queue all day.' }],
    ['Chichu Art Museum', 'sightseeing', 'Naoshima', 34.4589, 133.9958, null, { source: 'tiktok', url: 'https://www.tiktok.com/@art/video/chichu' }],
    // Hong Kong + Shanghai (last winter, visiting family)
    ['Tim Ho Wan Sham Shui Po', 'restaurant', 'Hong Kong', 22.3307, 114.1622, 8.3, { v: [[h.d(-336), '11:00']], price: '$', with: 'Mom', tips: 'Baked BBQ pork buns. Order two.' }],
    ['Kam’s Roast Goose', 'restaurant', 'Hong Kong', 22.2771, 114.1755, 8.9, { v: [[h.d(-335), '12:30']], price: '$$' }],
    ['Victoria Peak', 'sightseeing', 'Hong Kong', 22.2759, 114.1455, 8.1, { v: [[h.d(-335), '17:30']], tips: 'Skip the tram line, take bus 15.' }],
    ['Mido Café', 'cafe', 'Hong Kong', 22.3093, 114.1708, 6.4, { v: [[h.d(-334), '15:00']] }],
    ['The Bund', 'sightseeing', 'Shanghai', 31.24, 121.49, 8.0, { v: [[h.d(-331), '19:00']] }],
    ['Jia Jia Tang Bao', 'restaurant', 'Shanghai', 31.2355, 121.472, 8.7, { v: [[h.d(-331), '12:00']], price: '$', tips: 'Crab roe xiaolongbao.' }],
    ['Seesaw Coffee', 'cafe', 'Shanghai', 31.22, 121.45, 6.6, { v: [[h.d(-330), '10:00']] }],
    // Seoul + London (want to go)
    ['Onion Anguk', 'cafe', 'Seoul', 37.5784, 126.9861, null, { source: 'instagram', url: 'https://www.instagram.com/p/onion-anguk' }],
    ['Gwangjang Market', 'restaurant', 'Seoul', 37.57, 126.9996, null, { source: 'tiktok', url: 'https://www.tiktok.com/@seoulfood/video/gwangjang' }],
    ['Gyeongbokgung Palace', 'sightseeing', 'Seoul', 37.5796, 126.977, null, { source: 'thought_dump', notes: 'Rent a hanbok, free entry.' }],
    ['Haus Nowhere Seoul', 'shopping', 'Seoul', 37.5245, 127.0373, null, { source: 'instagram', url: 'https://www.instagram.com/p/haus-nowhere' }],
    ['Dishoom Shoreditch', 'restaurant', 'London', 51.5245, -0.0768, null, { source: 'tiktok', url: 'https://www.tiktok.com/@london/video/dishoom' }],
    ['Tate Modern', 'sightseeing', 'London', 51.5076, -0.0994, null, { source: 'thought_dump' }],
    ['Prufrock Coffee', 'cafe', 'London', 51.5196, -0.1096, null, { source: 'instagram', url: 'https://www.instagram.com/p/prufrock' }],
    ['Borough Market', 'shopping', 'London', 51.5055, -0.091, null, { source: 'thought_dump', notes: 'I want to go to London — Borough Market first thing.' }],
  ];

  // Toronto visits spread across the past year (+ a few this month so the calendar looks alive)
  const TIME = { restaurant: '19:00', cafe: '10:15', bar: '21:30', sightseeing: '14:00', activity: '19:30', shopping: '13:00', stay: '16:00' };
  const recent = { 1: -2, 9: -5, 15: -6, 13: -9, 2: -13, 19: -13, 22: -16, 4: -20 }; // index among Toronto been places → days ago
  let ti = 0;
  for (const row of P) {
    const [, cat, city, , , q, x] = row;
    if (city !== 'Toronto' || q == null) continue;
    const offs = [recent[ti] ?? -((ti * 37 + 11) % 340) - 24];
    if (ti % 3 === 0) offs.push(-((ti * 53 + 70) % 330) - 25);
    if (ti % 5 === 1) offs.push(-((ti * 29 + 150) % 300) - 30);
    x.v = offs.map((o) => [h.d(o), ti === 19 && o === -13 ? '21:00' : TIME[cat]]);
    ti++;
  }

  // scores: sentiment band from quality, then Beli-style spread inside each category
  const rows = P.map(([name, category, city, lat, lng, q, x], i) => {
    const [country, region] = GEO[city] || ['', ''];
    const beenP = q != null;
    return {
      _i: i, name, category, city, country, region, lat, lng, status: beenP ? 'been' : 'want',
      sentiment: beenP ? (q >= 6.7 ? 'loved' : q >= 3.4 ? 'fine' : 'not') : null, score: beenP ? q : null, rank: null,
      would_go_back: beenP ? (x.back ?? (q >= 7 ? true : null)) : null, notes: x.notes || null, tips: x.tips || null, price_level: x.price || null,
      tags: x.tags || [], source: x.source || 'manual', source_url: x.url || null, photos: [], trip_id: x.trip ? T[x.trip] : null, with_whom: x.with || (x.trip ? tripRows.find((t) => t.id === T[x.trip]).companions : null),
    };
  });
  const cats = [...new Set(rows.map((r) => r.category))];
  for (const c of cats) {
    const inCat = rows.filter((r) => r.category === c && r.status === 'been').map((r) => ({ id: String(r._i), sentiment: r.sentiment, score: r.score }));
    for (const r of rescoreCategory(inCat)) Object.assign(rows[Number(r.id)], { score: r.score, rank: r.rank, sentiment: r.sentiment });
  }
  const saved = await db.insert('places', rows.map(({ _i, ...r }) => r));
  ids.places = Object.fromEntries(saved.map((p) => [p.name, p.id]));

  const visits = [];
  P.forEach(([, , , , , , x], i) => (x.v || []).forEach(([date, time]) => visits.push({ place_id: saved[i].id, date, time, notes: null, trip_id: saved[i].trip_id })));
  visits[visits.findIndex((v) => v.place_id === ids.places['Sushi Dai'])].notes = 'Best meal of the trip. 11 pieces, all perfect.';
  visits[visits.findIndex((v) => v.place_id === ids.places['teamLab Planets'])].notes = 'The floating flower room!!';
  await db.insert('visits', visits);

  /* ---------------- wishlist ---------------- */
  const pp = ids.people || {};
  await db.insert('wishlist_items', [
    { title: 'Arc’teryx Atom Hoody', category: 'Clothes', subcategory: 'Jackets', brand: 'Arc’teryx', status: 'want', source: 'thought_dump', price: 340, priority: 1, where_to_buy: 'arcteryx.com', link: 'https://arcteryx.com/ca/en/shop/womens/atom-hoody', notes: 'Black, size S. For Japan round two.' },
    { title: 'Aritzia Super Puff Shorty', category: 'Clothes', subcategory: 'Jackets', brand: 'Aritzia', status: 'bought', source: 'instagram', price: 250, priority: 2, where_to_buy: 'Aritzia Yorkdale' },
    { title: 'COS wool wide-leg trousers', category: 'Clothes', subcategory: 'Pants', brand: 'COS', status: 'want', source: 'tiktok', price: 175, priority: 2, where_to_buy: 'cos.com', link: 'https://www.cos.com/en_cad/women/trousers' },
    { title: 'Uniqlo U crew neck tee (3 pack)', category: 'Clothes', subcategory: 'Tops', brand: 'Uniqlo', status: 'bought', source: 'manual', price: 60, priority: 3, where_to_buy: 'Uniqlo Eaton Centre' },
    { title: 'Salomon XT-6', category: 'Clothes', subcategory: 'Shoes', brand: 'Salomon', status: 'want', source: 'instagram', price: 260, priority: 2, where_to_buy: 'Livestock', link: 'https://www.salomon.com/en-ca/shop/xt-6' },
    { title: 'Dyson Airwrap', category: 'Beauty', subcategory: 'Hair tools', brand: 'Dyson', status: 'want', source: 'tiktok', price: 799, priority: 3, where_to_buy: 'Sephora', notes: 'Wait for Boxing Day.' },
    { title: 'Rhode peptide lip tint (Toast)', category: 'Beauty', subcategory: 'Lips', brand: 'Rhode', status: 'want', source: 'tiktok', price: 26, priority: 1, where_to_buy: 'rhodeskin.com' },
    { title: 'Glossier Boy Brow (Brown)', category: 'Beauty', subcategory: 'Brows', brand: 'Glossier', status: 'bought', source: 'manual', price: 24, priority: 2, where_to_buy: 'Sephora' },
    { title: 'Laneige Lip Sleeping Mask', category: 'Skincare', subcategory: 'Lips', brand: 'Laneige', status: 'gift', source: 'instagram', price: 32, priority: 2, where_to_buy: 'Sephora', for_person_id: pp.Aisha || null },
    { title: 'Beauty of Joseon sunscreen', category: 'Skincare', subcategory: 'SPF', brand: 'Beauty of Joseon', status: 'want', source: 'tiktok', price: 24, priority: 1, where_to_buy: 'Shoppers Drug Mart' },
    { title: 'La Roche-Posay Cicaplast Baume', category: 'Skincare', subcategory: 'Moisturizer', brand: 'La Roche-Posay', status: 'bought', source: 'manual', price: 22, priority: 2, where_to_buy: 'Shoppers Drug Mart' },
    { title: 'Anua heartleaf cleansing oil', category: 'Skincare', subcategory: 'Cleanser', brand: 'Anua', status: 'want', source: 'instagram', price: 30, priority: 2, where_to_buy: 'Olive Young Global' },
    { title: 'Muuto Ambit pendant lamp', category: 'Home', subcategory: 'Lighting', brand: 'Muuto', status: 'want', source: 'instagram', price: 520, priority: 2, where_to_buy: 'Quasi Modo', notes: 'Over the dining table. Sand colour.' },
    { title: 'Hay Arcs trivet', category: 'Home', subcategory: 'Kitchen', brand: 'Hay', status: 'want', source: 'manual', price: 45, priority: 3, where_to_buy: 'Likely General' },
    { title: 'Le Creuset Dutch oven 4.2L', category: 'Home', subcategory: 'Kitchen', brand: 'Le Creuset', status: 'want', source: 'thought_dump', price: 485, priority: 1, where_to_buy: 'Hudson’s Bay', notes: 'In Sage. For the braise recipes.' },
    { title: 'Ceramic plant pots (set of 3)', category: 'Home', subcategory: 'Plants', brand: 'Hay', status: 'bought', source: 'manual', price: 68, priority: 3, where_to_buy: 'Likely General' },
    { title: 'Fujifilm X100VI', category: 'Tech', subcategory: 'Cameras', brand: 'Fujifilm', status: 'want', source: 'tiktok', price: 2099, priority: 2, where_to_buy: 'Henry’s', notes: 'Waitlist everywhere. Check Henry’s Queen St.' },
    { title: 'AirPods Pro 2', category: 'Tech', subcategory: 'Audio', brand: 'Apple', status: 'bought', source: 'manual', price: 329, priority: 1, where_to_buy: 'Apple Eaton Centre' },
    { title: 'Kindle Paperwhite Signature', category: 'Tech', subcategory: 'Reading', brand: 'Amazon', status: 'want', source: 'thought_dump', price: 249, priority: 3, where_to_buy: 'amazon.ca' },
    { title: 'Spa day at Body Blitz', category: 'Gifts', subcategory: 'Experiences', brand: 'Body Blitz', status: 'gift', source: 'manual', price: 98, priority: 1, where_to_buy: 'bodyblitzspa.com', for_person_id: pp.Mom || null, notes: 'For Mom’s birthday.' },
    { title: 'Kodak Portra 400 (5 rolls)', category: 'Gifts', subcategory: 'Photography', brand: 'Kodak', status: 'gift', source: 'manual', price: 95, priority: 2, where_to_buy: 'Downtown Camera', for_person_id: pp.Kenji || null },
    { title: 'Hand-thrown mug from Gardiner shop', category: 'Gifts', subcategory: 'Home', brand: 'Gardiner Museum', status: 'gift', source: 'manual', price: 48, priority: 2, where_to_buy: 'Gardiner Museum shop', for_person_id: pp.Jenny || null },
    { title: 'Tamagotchi Uni', category: 'Other', subcategory: 'Toys', brand: 'Bandai', status: 'want', source: 'tiktok', price: 75, priority: 3, where_to_buy: 'Toys R Us' },
  ]);

  /* ---------------- recipes ---------------- */
  await db.insert('recipes', [
    { title: 'Marry me chicken', source: 'TikTok', source_url: 'https://www.tiktok.com/@cook/video/marry-me', minutes: 35, tags: ['dinner', 'chicken', 'weeknight'], tried: 4,
      ingredients: ['2 chicken breasts', '1/2 cup sun-dried tomatoes', '1 cup heavy cream', '1/2 cup parmesan', '3 cloves garlic', '1 tsp chili flakes', 'Fresh basil'],
      steps: ['Season and sear the chicken 5 min per side, set aside.', 'Soften garlic and sun-dried tomatoes in the pan.', 'Add cream, parmesan and chili flakes; simmer 3 min.', 'Return chicken, simmer 8 min, finish with basil.'], notes: 'Serve with orzo. Leo asks for this.' },
    { title: 'Miso butter salmon', source: 'Instagram', minutes: 20, tags: ['dinner', 'fish', 'weeknight', 'japanese'], tried: 6,
      ingredients: ['2 salmon fillets', '1 tbsp white miso', '1 tbsp butter', '1 tsp honey', '1 tbsp soy sauce', 'Green onion', 'Rice'],
      steps: ['Mix miso, soft butter, honey and soy.', 'Spread on salmon, bake 12 min at 400°F.', 'Broil 2 min until caramelised. Green onion on top.'], planned_for: h.d(2) },
    { title: 'Kimchi fried rice', source: 'Maangchi', source_url: 'https://www.maangchi.com/recipe/kimchi-bokkeumbap', minutes: 15, tags: ['lunch', 'korean', 'rice', 'quick'], tried: 9,
      ingredients: ['2 cups day-old rice', '1 cup kimchi', '1 tbsp gochujang', '2 eggs', 'Sesame oil', 'Green onion', 'Seaweed'],
      steps: ['Fry chopped kimchi in sesame oil 3 min.', 'Add rice and gochujang, fry until crispy.', 'Top with a fried egg, seaweed and green onion.'] },
    { title: 'Khao soi (Pai copycat)', source: 'Thought Dump', minutes: 60, tags: ['dinner', 'thai', 'soup', 'weekend'], tried: 1,
      ingredients: ['Khao soi curry paste', '1 can coconut milk', '4 chicken thighs', 'Egg noodles', 'Pickled mustard greens', 'Shallots', 'Lime', 'Chili oil'],
      steps: ['Fry paste in coconut cream until fragrant.', 'Add chicken, coconut milk and stock; simmer 30 min.', 'Boil noodles, fry a handful until crispy.', 'Serve with shallots, pickles, lime and chili oil.'], notes: 'Close to Pai! Needs more paste next time.' },
    { title: 'Tomato egg stir-fry', source: 'Mom', minutes: 15, tags: ['dinner', 'chinese', 'quick', 'vegetarian'], tried: 12,
      ingredients: ['4 eggs', '3 tomatoes', '1 tsp sugar', 'Salt', 'Green onion', 'Rice'],
      steps: ['Scramble eggs softly, set aside.', 'Cook tomatoes with sugar and salt until jammy.', 'Fold eggs back in, green onion on top.'], notes: 'Mom’s version: a splash of ketchup.' },
    { title: 'Overnight oats', source: 'Instagram', minutes: 5, tags: ['breakfast', 'meal prep', 'vegetarian', 'quick'], tried: 20,
      ingredients: ['1/2 cup oats', '1/2 cup oat milk', '1/4 cup Greek yogurt', '1 tbsp chia seeds', 'Maple syrup', 'Berries'],
      steps: ['Mix everything except berries in a jar.', 'Fridge overnight.', 'Top with berries in the morning.'] },
    { title: 'Crispy rice salad', source: 'NYT Cooking', source_url: 'https://cooking.nytimes.com/recipes/crispy-rice-salad', minutes: 40, tags: ['lunch', 'salad', 'rice'], tried: 2,
      ingredients: ['2 cups cooked rice', 'Red curry paste', 'Cucumber', 'Herbs (mint, cilantro)', 'Peanuts', 'Lime', 'Fish sauce', 'Shallots'],
      steps: ['Mix rice with curry paste, press into a sheet pan and roast until crispy.', 'Break up and toss with cucumber, herbs, peanuts.', 'Dress with lime, fish sauce and a little sugar.'] },
    { title: 'Brown butter chocolate chip cookies', source: 'TikTok', minutes: 45, tags: ['dessert', 'baking', 'weekend'], tried: 3,
      ingredients: ['1 cup butter', '1 cup brown sugar', '1/2 cup sugar', '2 eggs', '2 1/4 cups flour', '1 tsp baking soda', 'Dark chocolate', 'Flaky salt'],
      steps: ['Brown the butter, cool 10 min.', 'Whisk with sugars and eggs.', 'Fold in flour, soda and chopped chocolate. Rest 30 min.', 'Bake 11 min at 350°F, flaky salt on top.'] },
    { title: 'Okonomiyaki', source: 'Just One Cookbook', source_url: 'https://www.justonecookbook.com/okonomiyaki/', minutes: 30, tags: ['dinner', 'japanese', 'weekend'], tried: 0,
      ingredients: ['1 cup flour', '2 eggs', '1/2 cabbage', 'Pork belly slices', 'Okonomi sauce', 'Kewpie mayo', 'Bonito flakes', 'Green onion'],
      steps: ['Mix flour, dashi and eggs; fold in shredded cabbage.', 'Pour into a hot pan, lay pork belly on top.', 'Cook 5 min per side, flip carefully.', 'Sauce, mayo, bonito, green onion.'], notes: 'To recreate Mizuno in Osaka.' },
    { title: 'Lemon ricotta pasta', source: 'Instagram', minutes: 20, tags: ['dinner', 'pasta', 'vegetarian', 'quick'], tried: 5,
      ingredients: ['250 g pasta', '1 cup ricotta', '1 lemon', 'Parmesan', 'Black pepper', 'Spinach'],
      steps: ['Cook pasta; save a cup of water.', 'Mix ricotta, lemon zest and juice, parmesan.', 'Toss with pasta, spinach and pasta water. Lots of pepper.'] },
  ]);

  /* ---------------- learning ---------------- */
  await db.insert('learning_items', [
    { kind: 'course', title: 'UX Research certificate · OCAD U', body: 'Continuing studies, 6 modules.', url: 'https://www.ocadu.ca/continuing-studies', tags: ['ux', 'research'], progress: 4, total: 6, next_step: 'Module 5: synthesis workshop recording', status: 'active' },
    { kind: 'course', title: 'Japanese from Zero · Book 2', tags: ['japanese', 'language'], progress: 9, total: 15, next_step: 'Lesson 10: te-form', status: 'active', url: 'https://www.fromzero.com' },
    { kind: 'course', title: 'Wheel throwing level 2 · Gardiner', tags: ['pottery'], progress: 6, total: 8, next_step: 'Glaze the bowls from week 6', status: 'active' },
    { kind: 'course', title: 'Figma Config 2026 talks', tags: ['design', 'figma'], progress: 7, total: 7, next_step: null, status: 'done' },
    { kind: 'note', title: 'Prompting patterns that work for design critique', body: 'Give the model the brief, the audience and the constraint first.\nAsk for 3 options with trade-offs, not one answer.\nPaste the screenshot description, then ask “what would a senior designer push back on?”', tags: ['ai', 'design'], status: 'active' },
    { kind: 'note', title: 'Notes from “Refactoring UI”', body: 'Start with too much white space, then remove.\nUse fewer font sizes than you think.\nGrey text on coloured backgrounds: use a tint of the bg instead.\nShadows: two layers, one tight, one soft.', tags: ['design', 'books'], status: 'active' },
    { kind: 'note', title: 'TFSA vs RRSP vs FHSA cheatsheet', body: 'FHSA first (deduction + tax-free out for first home).\nRRSP when income is higher than expected retirement income.\nTFSA for everything flexible.', tags: ['money', 'adulting'], status: 'active' },
    { kind: 'note', title: 'Glaze combos I like', body: 'Shino over tenmoku on the rim = amber halo.\nCeladon thin on white clay, thick pools look like glass.', tags: ['pottery'], status: 'active' },
    { kind: 'save', title: 'Auto layout 5.0 deep dive', url: 'https://www.instagram.com/p/figma-auto-layout', tags: ['figma', 'design'], status: 'active', body: 'Saved from @figma' },
    { kind: 'save', title: 'How to centre trim a pot (60s)', url: 'https://www.tiktok.com/@potter/video/trimming', tags: ['pottery'], status: 'active' },
    { kind: 'save', title: 'Typography scale generator', url: 'https://typescale.com', tags: ['design', 'type'], status: 'active' },
    { kind: 'save', title: 'Japanese phrases for restaurants', url: 'https://www.tiktok.com/@nihongo/video/restaurant', tags: ['japanese', 'language'], status: 'active', body: 'Okaikei onegaishimasu = the bill please' },
    { kind: 'save', title: 'Supabase row level security explained', url: 'https://supabase.com/docs/guides/auth/row-level-security', tags: ['code', 'mel os'], status: 'active' },
  ]);
}
