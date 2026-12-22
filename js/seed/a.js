// Seed data for builder A: people, person_notes, projects, todos, thoughts.
// h.d(n) = ISO date n days from today. Shares ids.people = {Name: id}, ids.projects = {Name: id}.
const uid = () => (crypto.randomUUID ? crypto.randomUUID() : 'id-' + Math.random().toString(36).slice(2) + Date.now().toString(36));
const pad = (n) => String(n).padStart(2, '0');

export default async function seed(db, h, ids) {
  const now = new Date();
  /** timestamp n days ago at hh:mm local */
  const ts = (daysAgo, hh = 10, mm = 0) => { let d = h.addDays(now, -daysAgo); d.setHours(hh, mm, 0, 0); if (d > now) d = new Date(now - (hh * 7 + mm + 20) * 60000); return d.toISOString(); };
  /** a birthday that falls `inDays` from today, born in `year` */
  const bday = (inDays, year) => { const d = h.addDays(now, inDays); return `${year}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };

  /* ---------------- people ---------------- */
  const P = [
    { name: 'Jenny Liu', circle: 'close', birthday: bday(9, 1996), how_met: 'OCAD first-year studio, 2014. Sat next to each other in colour theory.', tags: ['design', 'toronto', 'pottery'], last: 4,
      notes: 'Best friend. Senior product designer at Shopify. Loves natural wine and anything ceramic. Allergic to cats.', gifts: [['Handmade mug from the pottery studio', false], ['Cuyana tote', false], ['Le Labo Santal candle', true]],
      rem: [['Ask how the Shopify promo convo went', 3]] },
    { name: 'Derek Chan', circle: 'work', birthday: bday(150, 1990), how_met: 'Design lead on the Wealthsimple rebrand contract.', tags: ['work', 'design', 'mentor'], last: 12,
      notes: 'Former manager turned mentor. Great at portfolio feedback. Has two kids (Mila and Theo).', gifts: [], rem: [['Send him the portfolio draft for feedback', 5]] },
    { name: 'Mom', circle: 'family', birthday: bday(26, 1966), how_met: 'Family', tags: ['family', 'markham'], last: 6,
      notes: 'Sunday calls. Learning to garden. Wants to visit Japan together.', gifts: [['Gardening gloves + kneeler', false], ['Spa day at Body Blitz', false]], rem: [['Book dim sum for her birthday', 20]] },
    { name: 'Dad', circle: 'family', birthday: bday(210, 1963), how_met: 'Family', tags: ['family', 'markham', 'golf'], last: 20,
      notes: 'Retired engineer. Into golf and woodworking. Could help with the plant shelf build.', gifts: [['Rangefinder for golf', false]], rem: [] },
    { name: 'Priya Shah', circle: 'friends', birthday: bday(95, 1995), how_met: 'Climbing at Basecamp, 2022.', tags: ['climbing', 'toronto', 'tech'], last: 45,
      notes: 'PM at Ada. Interviewing at Google. Training for a half marathon in spring.', gifts: [], rem: [['Ask how the Google interviews went', -2]] },
    { name: 'Kenji Watanabe', circle: 'friends', birthday: bday(24, 1993), how_met: 'Met in Tokyo at a design meetup in Shibuya, 2023.', tags: ['japan', 'design', 'travel'], last: 74,
      notes: 'Lives in Tokyo, works at a branding studio. Offered to show me around Kyoto. Into film photography.', gifts: [['Kodak Portra 400 film', false]], rem: [['Message about Japan trip dates', 10]] },
    { name: 'Sofia Rossi', circle: 'friends', birthday: bday(180, 1997), how_met: 'Wheel-throwing course at Gardiner Museum.', tags: ['pottery', 'toronto'], last: 18,
      notes: 'Ceramicist, sells at the Leslieville market. Could co-run a pottery pop-up.', gifts: [], rem: [] },
    { name: 'Marcus Green', circle: 'work', birthday: bday(260, 1988), how_met: 'Client at Northwind Studio.', tags: ['work', 'freelance'], last: 33,
      notes: 'Runs a small agency. Possible freelance retainer for Q1.', gifts: [], rem: [['Follow up on Q1 retainer', 14]] },
    { name: 'Aisha Khan', circle: 'close', birthday: bday(320, 1996), how_met: 'Roommate in second year at OCAD.', tags: ['design', 'vancouver'], last: 52,
      notes: 'Moved to Vancouver for a job at Lululemon. Planning a visit in spring.', gifts: [['Matcha set', false]], rem: [] },
    { name: 'Leo Martin', circle: 'friends', birthday: bday(60, 1994), how_met: "Jenny's partner.", tags: ['toronto', 'food'], last: 9,
      notes: 'Chef at Bar Isabel. Gives the best restaurant recs.', gifts: [], rem: [] },
  ];
  const people = await db.insert('people', P.map((p) => ({
    name: p.name, circle: p.circle, birthday: p.birthday, how_met: p.how_met, tags: p.tags, notes: p.notes, last_caught_up: h.d(-p.last),
    gift_ideas: p.gifts.map(([title, done]) => ({ title, done })), reminders: p.rem.map(([text, n]) => ({ text, date: h.d(n) })), avatar_url: null,
  })));
  ids.people = Object.fromEntries(people.map((p) => [p.name.split(' ')[0], p.id]));
  const pid = ids.people;

  /* ---------------- projects ---------------- */
  const PR = [
    { name: 'Mel OS', icon: 'brain', status: 'active', progress: 45, touched: 0.1, next: 'Wire the Thought Dump to the ai-sort Edge Function',
      description: 'My second brain: one place for thoughts, to-dos, habits, money, travel and people.',
      steps: [['Supabase project + auth', true], ['PWA shell on GitHub Pages', true], ['Thought Dump capture', true], ['ai-sort Edge Function', false], ['Apple Health Shortcut', false], ['CalDAV sync', false]] },
    { name: 'Portfolio refresh', icon: 'palette', status: 'active', progress: 60, touched: 1, next: 'Write the Wealthsimple case study intro',
      description: 'New site with 3 deep case studies.', steps: [['Pick 3 case studies', true], ['Moodboard + type', true], ['Wealthsimple case study', false], ['Build in Framer', false]] },
    { name: 'Pottery side hustle', icon: 'amphora', status: 'active', progress: 25, touched: 4, next: 'Price the first batch of mugs',
      description: 'Small batches of mugs and planters, sold at Leslieville market with Sofia.', steps: [['Make 12 test mugs', true], ['Photograph pieces', false], ['Price list', false], ['Market table application', false]] },
    { name: 'Japan trip planning', icon: 'plane', status: 'active', progress: 35, touched: 2, next: 'Book Kyoto ryokan for 2 nights',
      description: 'Two weeks in April: Tokyo, Kyoto, Naoshima. Maybe with Mom for part of it.', steps: [['Pick dates', true], ['Flights', true], ['Kyoto ryokan', false], ['JR pass decision', false], ['Naoshima ferry', false]] },
    { name: 'Ceramics course', icon: 'coffee', status: 'active', progress: 70, touched: 9, next: 'Glaze the bowls from week 6',
      description: 'Wheel-throwing intermediate, Tuesdays at Gardiner.', steps: [['Weeks 1–6', true], ['Glaze test tiles', true], ['Week 7–8', false]] },
    { name: 'Plant shelf build', icon: 'sprout', status: 'idea', progress: 10, touched: 21, next: 'Measure the living-room window wall',
      description: 'Walnut shelf with grow lights. Ask Dad for help.', steps: [['Sketch', true], ['Measure wall', false], ['Buy walnut', false]] },
  ];
  const projects = await db.insert('projects', PR.map((p) => ({
    name: p.name, icon: p.icon, status: p.status, description: p.description, next_step: p.next, progress: p.progress,
    steps: p.steps.map(([title, done]) => ({ title, done })), last_touched_at: ts(p.touched, 15), goal_id: null, source: 'manual',
  })));
  ids.projects = Object.fromEntries(projects.map((p) => [p.name, p.id]));
  const pj = ids.projects;

  /* ---------------- thoughts (pre-assign ids for links) ---------------- */
  // [daysAgo, type, text, title, tags, status, confidence, people, extra]
  const TH = [
    [0, 'todo', 'remind me to email Derek the portfolio draft by Friday', 'Email Derek the portfolio draft', ['work', 'portfolio'], 'inbox', 0.58, ['Derek']],
    [0, 'travel', 'I want to go to London in spring, see the Tate Modern and Dishoom #travel', 'I want to go to London in spring', ['travel', 'london'], 'inbox', 0.74, []],
    [1, 'wishlist', 'want the Aesop Resurrection hand balm #skincare', 'Aesop Resurrection hand balm', ['skincare'], 'inbox', 0.68, []],
    [1, 'learning', 'how to do variable fonts in Figma — watch the Config talk #design', 'Variable fonts in Figma (Config talk)', ['design', 'figma'], 'inbox', 0.62, []],
    [2, 'people', 'Priya said she got to the final round at Google!', 'Priya got to the final round at Google', ['career'], 'inbox', 0.55, ['Priya']],
    [2, 'recipe', 'miso butter salmon recipe from that reel #dinner', 'Miso butter salmon', ['dinner', 'japanese'], 'inbox', 0.71, []],
    [3, 'project', 'app idea: a tiny tool that turns Figma frames into a moodboard PDF #design', 'Figma frames → moodboard PDF tool', ['design', 'sideproject'], 'inbox', 0.6, []],
    [3, 'note', 'the light in the studio at 4pm is perfect for product photos', 'Studio light at 4pm is perfect for product photos', ['pottery', 'photo'], 'inbox', 0.3, []],
    [5, 'todo', 'book the Kyoto ryokan before the April prices go up #japan', 'Book the Kyoto ryokan', ['japan', 'travel'], 'accepted', 0.8, []],
    [6, 'travel', 'Naoshima art island — Chichu museum needs timed tickets #japan', 'Naoshima: Chichu Art Museum (timed tickets)', ['japan', 'travel', 'art'], 'accepted', 0.77, []],
    [7, 'people', 'Kenji offered to show me around Kyoto, he knows a great kissaten', 'Kenji can show me around Kyoto', ['japan'], 'accepted', 0.58, ['Kenji']],
    [8, 'wishlist', 'Arc\'teryx Atom hoody in black for the Japan trip', "Arc'teryx Atom hoody (black)", ['clothes', 'japan'], 'accepted', 0.7, []],
    [9, 'note', 'Feeling way calmer on days I stretch in the morning #health', 'Calmer on days I stretch in the morning', ['health', 'habits'], 'accepted', 0.42, []],
    [10, 'learning', 'Refactoring UI chapter on shadows — layer two shadows #design', 'Refactoring UI: layered shadows', ['design', 'reading'], 'accepted', 0.66, []],
    [11, 'todo', 'renew passport before Japan!! #japan', 'Renew passport', ['japan', 'adulting'], 'accepted', 0.85, []],
    [12, 'project', 'pottery pop-up with Sofia at the Leslieville market #pottery', 'Pottery pop-up with Sofia', ['pottery', 'sideproject'], 'accepted', 0.64, ['Sofia']],
    [13, 'recipe', 'Leo\'s brown butter gnocchi — ask him for the sage trick', "Leo's brown butter gnocchi", ['dinner', 'italian'], 'accepted', 0.69, ['Leo']],
    [14, 'people', 'Mom wants to come to Japan for the Kyoto part #japan', 'Mom wants to join for Kyoto', ['family', 'japan'], 'accepted', 0.57, ['Mom']],
    [15, 'wishlist', 'Hario V60 drip kettle for the apartment #home', 'Hario V60 drip kettle', ['home', 'coffee'], 'accepted', 0.72, []],
    [17, 'todo', 'file the T2202 tuition slip for the ceramics course', 'File T2202 tuition slip', ['adulting', 'tax'], 'accepted', 0.78, []],
    [18, 'note', 'Design principle: calm > clever. Use for portfolio intro #design #portfolio', 'Calm > clever (portfolio intro)', ['design', 'portfolio'], 'accepted', 0.35, []],
    [19, 'learning', 'Supabase row level security deep dive #melos', 'Supabase RLS deep dive', ['melos', 'tech'], 'accepted', 0.63, []],
    [21, 'travel', 'Fuglen Tokyo for coffee, Tomigaya #japan #coffee', 'Fuglen Tokyo (coffee)', ['japan', 'coffee'], 'accepted', 0.76, []],
    [23, 'project', 'Mel OS: brain map view where thoughts are sparks #melos', 'Mel OS brain map view', ['melos', 'design'], 'accepted', 0.61, []],
    [25, 'people', 'Aisha moving back to Toronto next summer maybe?', 'Aisha might move back next summer', ['vancouver'], 'accepted', 0.52, ['Aisha']],
    [27, 'wishlist', 'Glossier Cloud Paint in Haze', 'Glossier Cloud Paint (Haze)', ['beauty'], 'accepted', 0.73, []],
    [29, 'recipe', 'matcha basque cheesecake #baking', 'Matcha basque cheesecake', ['baking', 'japanese'], 'accepted', 0.7, []],
    [31, 'todo', 'call Marcus about the Q1 retainer', 'Call Marcus about the Q1 retainer', ['work', 'freelance'], 'accepted', 0.81, ['Marcus']],
    [33, 'note', 'Running list: things that made me happy this month — pottery, Jenny dinners, snow walks', 'Things that made me happy this month', ['journal'], 'accepted', 0.3, ['Jenny']],
    [35, 'learning', 'Book: The Creative Act by Rick Rubin #reading', 'The Creative Act (Rick Rubin)', ['reading'], 'accepted', 0.67, []],
    [37, 'travel', 'Montreal weekend — Olive et Gourmando, Mile End bagels #food', 'Montreal weekend', ['travel', 'food'], 'accepted', 0.72, []],
    [39, 'people', 'Jenny got promoted to senior! celebrate', 'Jenny got promoted to senior', ['career'], 'accepted', 0.56, ['Jenny']],
    [41, 'project', 'Plant shelf with grow lights — ask Dad #home', 'Plant shelf with grow lights', ['home', 'diy'], 'accepted', 0.62, ['Dad']],
    [43, 'wishlist', 'Ceramic glaze set (Amaco Potter\'s Choice) #pottery', "Amaco Potter's Choice glaze set", ['pottery'], 'accepted', 0.69, []],
    [45, 'note', 'Idea for a mug glaze: ivory with a holographic lustre rim', 'Ivory glaze with holographic lustre rim', ['pottery', 'design'], 'accepted', 0.33, []],
    [47, 'todo', 'book physio for the shoulder #health', 'Book physio for my shoulder', ['health'], 'accepted', 0.79, []],
    [50, 'learning', 'Kyoto etiquette: no photos in Gion private streets #japan', 'Kyoto etiquette notes', ['japan', 'travel'], 'accepted', 0.6, []],
    [53, 'people', 'Derek has two kids now — Mila and Theo', 'Derek: kids Mila and Theo', ['work'], 'accepted', 0.55, ['Derek']],
    [56, 'recipe', 'weeknight dal from the NYT #dinner', 'Weeknight dal', ['dinner'], 'dismissed', 0.66, []],
    [58, 'travel', 'Seoul — Onion Anguk cafe and the Leeum museum #korea', 'Seoul: Onion Anguk + Leeum', ['korea', 'coffee', 'art'], 'accepted', 0.74, []],
    [60, 'note', 'Reminder to self: rest is productive', 'Rest is productive', ['health'], 'accepted', 0.3, []],
  ];
  const tIds = TH.map(() => uid());
  const sources = ['text', 'voice', 'text', 'share', 'text'];
  const thoughts = TH.map(([ago, type, text, title, tags, status, conf, ppl], i) => ({
    id: tIds[i], text, type, title, tags, status, confidence: conf, linked_ids: [],
    due_date: type === 'todo' && status === 'inbox' ? h.d(2) : null,
    source: sources[i % sources.length], source_url: sources[i % sources.length] === 'share' ? (type === 'recipe' || type === 'wishlist' ? 'https://www.instagram.com/reel/demo' : 'https://www.tiktok.com/@demo/video/1') : null,
    person_ids: ppl.map((n) => pid[n]).filter(Boolean), routed_table: null, routed_id: null,
    created_at: ts(ago, 8 + ((i * 5) % 13), (i * 17) % 60), updated_at: ts(ago, 21),
  }));
  // explicit AI-found links
  const link = (a, b) => { thoughts[a].linked_ids.push(tIds[b]); };
  link(8, 17); link(10, 17); link(9, 22); link(1, 30); link(11, 36); link(15, 34); link(23, 6); link(28, 31);

  /* ---------------- todos ---------------- */
  // [title, bucket, dueIn|null, priority, project|null, done(daysAgo)|null, ageDays, thoughtIdx]
  const TD = [
    ['Email Derek the portfolio draft', 'now', 1, 1, 'Portfolio refresh', null, 3],
    ['Book the Kyoto ryokan', 'now', -1, 1, 'Japan trip planning', null, 5, 8],
    ['Renew passport', 'now', -3, 1, null, null, 11, 14],
    ['Write Wealthsimple case study intro', 'now', 0, 2, 'Portfolio refresh', null, 6],
    ['Price the first batch of mugs', 'now', 3, 2, 'Pottery side hustle', null, 4],
    ['Pay Hydro bill', 'now', 2, 2, null, null, 2],
    ['Set up ai-sort Edge Function', 'next', 6, 2, 'Mel OS', null, 7],
    ['Call Marcus about the Q1 retainer', 'next', 8, 2, null, null, 31, 27],
    ['File T2202 tuition slip', 'next', 40, 2, 'Ceramics course', null, 17, 19],
    ['Glaze the bowls from week 6', 'next', 4, 3, 'Ceramics course', null, 9],
    ['Photograph pottery pieces at 4pm light', 'next', null, 3, 'Pottery side hustle', null, 3],
    ['Buy Jenny a birthday gift', 'next', 6, 1, null, null, 2],
    ['Book physio for my shoulder', 'next', null, 2, null, null, 47, 35],
    ['Decide on JR pass vs. individual tickets', 'later', null, 3, 'Japan trip planning', null, 10],
    ['Measure the living-room window wall', 'later', null, 3, 'Plant shelf build', null, 21],
    ['Research Leslieville market table fees', 'later', null, 3, 'Pottery side hustle', null, 12],
    ['Clean up Figma file library', 'later', null, 3, 'Portfolio refresh', null, 25],
    ['Plan a Vancouver visit to see Aisha', 'later', null, 3, null, null, 20],
    ['Apple Health Shortcut for Mel OS', 'later', null, 2, 'Mel OS', null, 14],
    // done
    ['Pick 3 portfolio case studies', 'now', null, 1, 'Portfolio refresh', 2, 14],
    ['Book flights to Tokyo', 'now', null, 1, 'Japan trip planning', 4, 20],
    ['Make 12 test mugs', 'next', null, 2, 'Pottery side hustle', 6, 30],
    ['Set up Supabase project + auth', 'now', null, 1, 'Mel OS', 1, 9],
    ['Send Mom the Japan itinerary draft', 'next', null, 2, 'Japan trip planning', 0, 3],
    ['Return Uniqlo jacket', 'now', null, 3, null, 9, 15],
  ];
  const todos = await db.insert('todos', TD.map(([title, bucket, due, priority, proj, doneAgo, age, ti]) => ({
    title, bucket, due_date: due == null ? null : h.d(due), priority, project_id: proj ? pj[proj] : null,
    done: doneAgo != null, done_at: doneAgo != null ? ts(doneAgo, 17, 30) : null, notes: null,
    thought_id: ti != null ? tIds[ti] : null, scheduled_start: null, scheduled_end: null, event_id: null, created_at: ts(age, 9),
  })));
  TD.forEach((row, i) => { const ti = row[7]; if (ti != null) { thoughts[ti].routed_table = 'todos'; thoughts[ti].routed_id = todos[i].id; } });
  thoughts[15].routed_table = 'projects'; thoughts[15].routed_id = pj['Pottery side hustle'];
  thoughts[32].routed_table = 'projects'; thoughts[32].routed_id = pj['Plant shelf build'];
  await db.insert('thoughts', thoughts);

  /* ---------------- person notes ---------------- */
  const PN = [
    ['Jenny', 4, 'Dinner at Pai. She is up for promo review next month, nervous about the presentation. Wants to do a pottery class together.', 'manual'],
    ['Jenny', 39, 'Jenny got promoted to senior! celebrate', 'thought', 31],
    ['Jenny', 33, 'Snow walk + hot chocolate. Talked about her trip to Lisbon.', 'journal'],
    ['Derek', 12, 'Coffee chat. He said lead with outcomes in case studies, not process.', 'manual'],
    ['Derek', 53, 'Derek has two kids now — Mila and Theo', 'thought', 37],
    ['Mom', 6, 'Sunday call. Her tomatoes finally ripened. She booked time off in April for Japan.', 'manual'],
    ['Mom', 14, 'Mom wants to come to Japan for the Kyoto part', 'thought', 17],
    ['Dad', 20, 'He offered to help with the plant shelf — has a router and clamps.', 'journal'],
    ['Priya', 2, 'Priya said she got to the final round at Google!', 'thought', 4],
    ['Priya', 45, 'Climbing at Basecamp. She is training for the Around the Bay race.', 'manual'],
    ['Kenji', 7, 'Kenji offered to show me around Kyoto, he knows a great kissaten', 'thought', 10],
    ['Kenji', 74, 'Video call: his studio just rebranded a sake brewery. Sent me film photos from Kamakura.', 'manual'],
    ['Sofia', 12, 'Pottery pop-up with Sofia at the Leslieville market', 'thought', 15],
    ['Marcus', 33, 'Lunch at Northwind. Possible 3-month retainer starting February.', 'manual'],
    ['Aisha', 52, 'FaceTime. Loving Vancouver but misses Toronto food. Maybe moving back.', 'journal'],
    ['Leo', 9, 'He recommended Bar Raval and Enoteca Sociale for Jenny\'s birthday dinner.', 'manual'],
  ];
  await db.insert('person_notes', PN.map(([n, ago, text, source, ti]) => ({ person_id: pid[n], date: h.d(-ago), text, source, source_id: ti != null ? tIds[ti] : null })));
}
