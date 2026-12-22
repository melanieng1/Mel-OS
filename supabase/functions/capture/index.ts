// capture: "Send to Mel OS" iOS share-sheet Shortcut.
// POST { text?, url?, title? } with header x-melos-token = secret CAPTURE_TOKEN.
// No user JWT (the Shortcut can't sign in), so it writes for OWNER_USER_ID with the service role.
// Saving behaviour (same as the app, js/ai.js captureThought): when the classifier is sure
// (confidence ≥ AUTO_FILE) the save goes straight to its tab (Wishlist, Travel, Recipes, Workouts…);
// anything unsure stays in the Thought Dump inbox.
// → { ok: true, type, title, filed_to: 'Wishlist' | null }
import { errorJson, json, preflight, readBody } from '../_shared/cors.ts';
import { adminClient, checkToken, ownerId } from '../_shared/auth.ts';
import { AUTO_FILE, classify, type Classification } from '../_shared/classify.ts';
import { todayIn } from '../_shared/dates.ts';

const str = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : '');

const sourceOf = (url: string) => (/instagram\.com/i.test(url) ? 'instagram' : /tiktok\.com/i.test(url) ? 'tiktok' : 'manual');
const workoutSourceOf = (url: string) => (/youtube\.com|youtu\.be/i.test(url) ? 'youtube' : sourceOf(url));

/** Wishlist category from the capture's words (keep in step with wishCategory in js/ai.js). */
const WISH_CATS: [string, RegExp][] = [
  ['Skincare', /\b(spf|sunscreen|serum|moisturi[sz]er|cleanser|cleansing|toner|retinol|niacinamide|skincare|skin care|face mask|cerave|la roche|anua|cosrx|ordinary)\b/i],
  ['Beauty', /\b(lipstick|lip (tint|gloss|oil|liner)|blush|mascara|brow|eyeliner|foundation|concealer|bronzer|highlighter|perfume|fragrance|nail|makeup|make-up|sephora|rhode|glossier|airwrap|hair (tool|dryer|oil))\b/i],
  ['Tech', /\b(headphones?|airpods|earbuds|laptop|macbook|ipad|iphone|kindle|camera|lens|monitor|keyboard|speaker|charger|watch|switch|console|tech)\b/i],
  ['Home', /\b(lamp|candle|rug|mug|plates?|bowls?|vase|pillow|duvet|sheets|towels?|chair|sofa|couch|table|shelf|plant|pots?|pan|dutch oven|kettle|kitchen|decor|ikea)\b/i],
  ['Clothes', /\b(jacket|coat|puffer|hoodie|sweater|cardigan|dress|skirt|jeans|pants|trousers|shorts|tee|t-shirt|shirt|top|blouse|shoes?|sneakers?|boots?|bag|scarf|uniqlo|aritzia|zara|cos)\b/i],
  ['Gifts', /\b(gift|present|for (mom|dad|my (mom|dad|sister|brother|friend)))\b/i],
];
const wishCategory = (text: string) => WISH_CATS.find(([, re]) => re.test(text))?.[0] || 'Other';

/** The row a confident save becomes, per type (keep in step with routeThought in js/ai.js). */
function destination(c: Classification, text: string, url: string, thoughtId: string): [string, string, Record<string, unknown>] | null {
  const title = c.title || text.slice(0, 90);
  const from = url ? sourceOf(url) : 'thought_dump';
  switch (c.type) {
    case 'todo': return ['todos', 'To-Dos', { title, due_date: c.due_date, priority: 2, bucket: c.due_date ? 'now' : 'next', done: false, thought_id: thoughtId }];
    case 'project': return ['projects', 'Projects', { name: title, icon: 'lightbulb', status: 'idea', description: text, progress: 0, steps: [], last_touched_at: new Date().toISOString(), source: 'thought' }];
    case 'wishlist': return ['wishlist_items', 'Wishlist', { title, status: 'want', source: from, link: url || null, category: wishCategory(`${title} ${text}`), priority: 2 }];
    case 'travel': return ['places', 'Travel', { name: title, status: 'want', category: 'sightseeing', source: from, source_url: url || null, notes: text }];
    case 'recipe': return ['recipes', 'Recipes', { title, source: url ? sourceOf(url) : 'Thought Dump', source_url: url || null, tags: c.tags, ingredients: [], steps: [], tried: 0 }];
    case 'workout': return ['saved_workouts', 'Workouts', { title, url: url || null, source: url ? workoutSourceOf(url) : 'thought_dump', kind: 'other', focus: c.tags, favourite: false, notes: url ? null : text }];
    case 'learning': return ['learning_items', 'Learning', { kind: url ? 'save' : 'note', title, body: text, tags: c.tags, url: url || null, status: 'active' }];
    default: return null;
  }
}

Deno.serve(async (req) => {
  const pre = preflight(req);
  if (pre) return pre;
  if (req.method !== 'POST') return errorJson('Method not allowed', 405);
  if (!checkToken(req, 'CAPTURE_TOKEN')) return errorJson('Unauthorized', 401);
  const userId = ownerId();
  if (!userId) return errorJson('Server not configured: set the OWNER_USER_ID secret', 500);

  const body = await readBody(req);
  const title = str(body.title, 500);
  let text = str(body.text, 8000);
  let url = str(body.url, 2000);

  // The Shortcut often sends the same value as both url and text.
  if (!url) url = (text.match(/https?:\/\/\S+/) || [''])[0];
  if (url && !/^https?:\/\//i.test(url)) { text = [text, url].filter(Boolean).join(' '); url = ''; }
  if (text === url) text = '';
  const full = [title, text, url && !text.includes(url) ? url : ''].filter(Boolean).join(' ').trim();
  if (!full) return errorJson('Send text or a url', 400);

  const today = todayIn();
  // Classify on the words, not the URL (URLs confuse the keyword rules).
  const words = [title, text.replace(/https?:\/\/\S+/g, '')].filter(Boolean).join(' ').trim();
  const c = await classify(words || full, today);

  const db = adminClient();

  // Link mentioned people, same as the in-app capture does.
  // A person counts as mentioned if the classifier named them or their full / first name appears as a word.
  const escRe = (v: string) => v.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const named = (p: { name: string | null }) => {
    const name = (p.name || '').trim(); const first = name.split(/\s+/)[0] || '';
    return first.length >= 2 && new RegExp(`\\b(${escRe(name)}|${escRe(first)})\\b`).test(full);
  };
  const { data: people } = await db.from('people').select('id,name').eq('user_id', userId);
  const personIds: string[] = (people || [])
    .filter((p: { name: string | null }) => c.people.some((n) => (p.name || '').toLowerCase().startsWith(n.toLowerCase())) || named(p))
    .map((p: { id: string }) => p.id);

  const { data: thought, error } = await db.from('thoughts').insert({
    user_id: userId,
    text: full,
    type: c.type,
    title: c.title || full.slice(0, 90),
    tags: c.tags,
    due_date: c.due_date,
    status: 'inbox',
    confidence: c.confidence,
    linked_ids: [],
    source: 'share',
    source_url: url || null,
    person_ids: personIds,
  }).select('id').single();
  if (error) {
    console.error('capture insert', error.message);
    return errorJson('Could not save', 500);
  }

  if (personIds.length) {
    await db.from('person_notes').insert(personIds.map((pid) => ({
      user_id: userId, person_id: pid, date: today, text: full, source: 'thought', source_id: thought.id,
    })));
  }

  // File it straight away when sure; otherwise it stays in the inbox for review.
  let filedTo: string | null = null;
  if (c.confidence >= AUTO_FILE) {
    const dest = destination(c, full, url, thought.id);
    if (dest) {
      const [table, label, row] = dest;
      const { data: rec, error: e2 } = await db.from(table).insert({ user_id: userId, ...row }).select('id').single();
      if (e2) console.error('capture route', table, e2.message);
      else {
        await db.from('thoughts').update({ status: 'accepted', routed_table: table, routed_id: rec.id }).eq('id', thought.id).eq('user_id', userId);
        filedTo = label;
      }
    } else if (c.type === 'note' || (c.type === 'people' && personIds.length)) {
      await db.from('thoughts').update({ status: 'accepted' }).eq('id', thought.id).eq('user_id', userId);
      filedTo = c.type === 'note' ? 'Notes' : 'People notes';
    }
  }

  return json({ ok: true, type: c.type, title: c.title, engine: c.engine, filed_to: filedTo });
});
