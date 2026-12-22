// AI sorting for Thought Dump / quick capture.
// In Supabase mode it calls the `ai-sort` Edge Function (LLM key stays server-side).
// If that fails, or in local demo mode, it falls back to the rule-based classifier below.

import { db, MODE } from './store.js';
import { iso, addDays, toast } from './ui.js';
import { THOUGHT_TYPES } from './schema.js';

const RULES = [
  ['travel', /\b(go to|visit|trip|travel|flight|hotel|airbnb|itinerary|vacation|holiday|london|paris|tokyo|seoul|japan|korea|nyc|new york|cafe in|restaurant in)\b/i],
  ['wishlist', /\b(buy|want (a|an|the|some)?|wishlist|need (a|an|new)|order|cart|\$\d+|sephora|amazon|uniqlo)\b/i],
  ['recipe', /\b(recipe|cook|bake|meal prep|ingredients|dinner idea)\b/i],
  ['workout', /\b(workout|work out|gym|pilates|yoga|hiit|leg day|glutes?|abs|ab workout|core workout|reformer|squats?|deadlifts?|treadmill|5k|10k|marathon|stretching routine|mobility routine)\b/i],
  ['learning', /\b(learn|course|tip|tutorial|read(ing)?|book|study|how to|lesson|prompting)\b/i],
  ['project', /\b(app idea|idea:|project|build|side project|startup|launch|redesign)\b/i],
  ['todo', /\b(remind me|todo|to-do|to do|email|call|book|submit|pay|renew|schedule|reply|finish|send|pick up|return|by (mon|tue|wed|thu|fri|sat|sun)|tomorrow|today)\b/i],
  ['people', /\b(met|catch up|birthday|she|he|they) (is|said|told|mentioned|interviewing|likes|loves)?/i],
];

const DOW = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
export function extractDue(text) {
  const t = text.toLowerCase();
  const base = new Date();
  if (/\btoday\b|\btonight\b/.test(t)) return iso(base);
  if (/\btomorrow\b/.test(t)) return iso(addDays(base, 1));
  if (/\bnext week\b/.test(t)) return iso(addDays(base, 7));
  for (let i = 0; i < 7; i++) {
    const re = new RegExp(`\\b(${DOW[i]}|${DOW[i].slice(0, 3)})\\b`);
    if (re.test(t)) { let diff = (i - base.getDay() + 7) % 7; if (diff === 0) diff = 7; return iso(addDays(base, diff)); }
  }
  const m = t.match(/\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.? (\d{1,2})\b/);
  if (m) {
    const mi = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'].indexOf(m[1]);
    let d = new Date(base.getFullYear(), mi, Number(m[2])); if (d < base) d = new Date(base.getFullYear() + 1, mi, Number(m[2]));
    return iso(d);
  }
  return null;
}

/** Hashtags that name a type outright ("#travel", "#todo"). */
const TYPE_TAGS = {
  todo: ['todo', 'task'], project: ['project', 'idea'], note: ['note'], people: ['people', 'person'], learning: ['learning', 'learn', 'read'],
  wishlist: ['wishlist', 'wish', 'buy'], travel: ['travel', 'trip'], recipe: ['recipe', 'food'], workout: ['workout', 'fitness', 'gym'],
};

/**
 * Keyword fallback. Confidence says how sure it is, which decides auto-filing (see AUTO_FILE):
 * a type #tag → 0.95; one type matched → 0.8; several matched but one clearly ahead → 0.75;
 * a tie → 0.5 (unsure → Inbox); nothing matched → note at 0.3 (Inbox).
 */
export function ruleClassify(text) {
  const tags = [...new Set((text.match(/#[\w-]+/g) || []).map((s) => s.slice(1).toLowerCase()))];
  const tagged = Object.keys(TYPE_TAGS).find((k) => tags.some((t) => TYPE_TAGS[k].includes(t)));
  const scores = RULES.map(([k, re]) => [k, (text.match(new RegExp(re.source, 'gi')) || []).length]).filter(([, n]) => n)
    .sort((a, b) => b[1] - a[1]); // stable: ties keep RULES order
  const lead = scores.length ? scores[0][1] - (scores[1]?.[1] || 0) : 0;
  const type = tagged || (scores.length ? scores[0][0] : 'note');
  const confidence = tagged ? 0.95 : !scores.length ? 0.3 : scores.length === 1 ? 0.8 : lead > 0 ? 0.75 : 0.5;
  const hit = !!(tagged || scores.length);
  const names = [...new Set((text.match(/\b(?:with|w\/|to|met|call|email|text) ([A-Z][a-z]+)/g) || []).map((s) => s.split(' ').pop()))];
  let title = text.replace(/#[\w-]+/g, '').replace(/^(remind me to|idea:|app idea:|todo:)\s*/i, '').trim();
  title = title.charAt(0).toUpperCase() + title.slice(1);
  if (title.length > 90) title = title.slice(0, 87) + '…';
  return { type, title, tags, due_date: extractDue(text), people: names, confidence: hit ? confidence : 0.3, engine: 'rules' };
}

export async function classify(text) {
  if (MODE === 'supabase') {
    try { const r = await db.fn('ai-sort', { text, today: iso(new Date()) }); if (r && r.type) return { ...ruleClassify(text), ...r, engine: r.engine || 'ai' }; }
    catch (e) { console.warn('ai-sort failed, using rules', e); }
  }
  return ruleClassify(text);
}

/** Where each type is filed. */
export const DEST = {
  todo: { table: 'todos', label: 'To-Dos', path: 'todos' },
  project: { table: 'projects', label: 'Projects', path: 'projects' },
  wishlist: { table: 'wishlist_items', label: 'Wishlist', path: 'wishlist' },
  travel: { table: 'places', label: 'Travel · Want to go', path: 'travel' },
  recipe: { table: 'recipes', label: 'Recipes', path: 'recipes' },
  workout: { table: 'saved_workouts', label: 'Workouts', path: 'workouts' },
  learning: { table: 'learning_items', label: 'Learning', path: 'learning' },
};
export const destForTable = (table) => Object.values(DEST).find((d) => d.table === table) || null;

/** At or above this confidence a capture is filed straight to its tab; below it waits in the Inbox. */
export const AUTO_FILE = 0.75;

/** Create the record a thought belongs to (to-do, wishlist item, place…) and link it back. */
export async function routeThought(thought) {
  const t = thought;
  const map = {
    todo: ['todos', { title: t.title || t.text, due_date: t.due_date, priority: 2, bucket: t.due_date ? 'now' : 'next', done: false, thought_id: t.id }],
    project: ['projects', { name: t.title || t.text, icon: 'lightbulb', status: 'idea', description: t.text, progress: 0, steps: [], last_touched_at: new Date().toISOString(), source: 'thought' }],
    wishlist: ['wishlist_items', { title: t.title || t.text, status: 'want', source: t.source === 'share' ? guessSource(t.source_url) : 'thought_dump', link: t.source_url, category: wishCategory(`${t.title || ''} ${t.text || ''}`), priority: 2 }],
    travel: ['places', { name: t.title || t.text, status: 'want', category: 'sightseeing', source: t.source === 'share' ? guessSource(t.source_url) : 'thought_dump', source_url: t.source_url, notes: t.text }],
    recipe: ['recipes', { title: t.title || t.text, source: t.source === 'share' ? guessSource(t.source_url) : 'Thought Dump', source_url: t.source_url, tags: t.tags || [], ingredients: [], steps: [], tried: 0 }],
    workout: ['saved_workouts', { title: t.title || t.text, url: t.source_url, source: t.source === 'share' ? workoutSource(t.source_url) : 'thought_dump', kind: 'other', focus: t.tags || [], favourite: false, notes: t.source_url ? null : t.text }],
    learning: ['learning_items', { kind: t.source_url ? 'save' : 'note', title: t.title || t.text, body: t.text, tags: t.tags || [], url: t.source_url, status: 'active' }],
  };
  const m = map[t.type];
  if (!m) return null;
  const rec = await db.insert(m[0], m[1]);
  await db.update('thoughts', t.id, { routed_table: m[0], routed_id: rec.id, status: 'accepted' });
  return rec;
}

/** Where a saved workout came from (YouTube is common for workouts, not for the other Library sections). */
export const workoutSource = (url = '') => (/youtube\.com|youtu\.be/i.test(url || '') ? 'youtube' : guessSource(url));

/** Wishlist category from the words of a capture (keep in step with wishCategory in supabase/functions/capture). */
const WISH_CATS = [
  ['Skincare', /\b(spf|sunscreen|serum|moisturi[sz]er|cleanser|cleansing|toner|retinol|niacinamide|skincare|skin care|face mask|cerave|la roche|anua|cosrx|ordinary)\b/i],
  ['Beauty', /\b(lipstick|lip (tint|gloss|oil|liner)|blush|mascara|brow|eyeliner|foundation|concealer|bronzer|highlighter|perfume|fragrance|nail|makeup|make-up|sephora|rhode|glossier|airwrap|hair (tool|dryer|oil))\b/i],
  ['Tech', /\b(headphones?|airpods|earbuds|laptop|macbook|ipad|iphone|kindle|camera|lens|monitor|keyboard|speaker|charger|watch|switch|console|tech)\b/i],
  ['Home', /\b(lamp|candle|rug|mug|plates?|bowls?|vase|pillow|duvet|sheets|towels?|chair|sofa|couch|table|shelf|plant|pots?|pan|dutch oven|kettle|kitchen|decor|ikea)\b/i],
  ['Clothes', /\b(jacket|coat|puffer|hoodie|sweater|cardigan|dress|skirt|jeans|pants|trousers|shorts|tee|t-shirt|shirt|top|blouse|shoes?|sneakers?|boots?|bag|scarf|uniqlo|aritzia|zara|cos)\b/i],
  ['Gifts', /\b(gift|present|for (mom|dad|my (mom|dad|sister|brother|friend)))\b/i],
];
export function wishCategory(text = '') {
  const hit = WISH_CATS.find(([, re]) => re.test(text || ''));
  return hit ? hit[0] : 'Other';
}

export function guessSource(url = '') {
  if (/instagram\.com/i.test(url || '')) return 'instagram';
  if (/tiktok\.com/i.test(url || '')) return 'tiktok';
  return 'manual';
}

/**
 * Capture a thought end-to-end: classify, save it, then file it.
 * Sure (confidence ≥ AUTO_FILE): goes straight to its tab (to-do, wishlist item, place…), or is kept as a filed
 * note / person note. Unsure: waits in the Thought Dump Inbox.
 * → { thought, classification, filed: { label, path } | null }
 */
/** A known person is named in the text: their full or first name as a capitalised word (same rule as Journal). */
const escRe = (v) => v.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
export function mentions(text, p) {
  const name = (p?.name || '').trim(); const first = name.split(/\s+/)[0] || '';
  if (first.length < 2) return false;
  return new RegExp(`\\b(${escRe(name)}|${escRe(first)})\\b`).test(text || '');
}

export async function captureThought(text, source = 'text', extra = {}) {
  const c = await classify(text);
  const people = await db.list('people');
  const person_ids = people.filter((p) => (c.people || []).some((n) => p.name.toLowerCase().startsWith(n.toLowerCase())) || mentions(text, p)).map((p) => p.id);
  const th = await db.insert('thoughts', { text, type: c.type, title: c.title, tags: c.tags, due_date: c.due_date, status: 'inbox', confidence: c.confidence, linked_ids: [], source, person_ids, ...extra });
  for (const pid of person_ids) await db.insert('person_notes', { person_id: pid, date: iso(new Date()), text, source: 'thought', source_id: th.id });
  let filed = null;
  if ((c.confidence || 0) >= AUTO_FILE) {
    if (DEST[c.type]) { if (await routeThought(th)) filed = { label: DEST[c.type].label, path: DEST[c.type].path }; }
    else if (c.type === 'note') { await db.update('thoughts', th.id, { status: 'accepted' }); filed = { label: 'Notes', path: 'thought-dump?view=list' }; }
    else if (c.type === 'people' && person_ids.length) { await db.update('thoughts', th.id, { status: 'accepted' }); filed = { label: 'People notes', path: `people/${person_ids[0]}` }; }
  }
  return { thought: th, classification: c, filed };
}

/** Take a filed thought back to the Inbox: removes the record it created (to-do, place…) if it's still there. */
export async function unfile(thoughtId) {
  const t = await db.get('thoughts', thoughtId);
  if (!t) return;
  if (t.routed_table && t.routed_id) { try { await db.remove(t.routed_table, t.routed_id); } catch (e) { console.warn('unfile', e); } }
  await db.update('thoughts', t.id, { status: 'inbox', routed_table: null, routed_id: null });
}

const typeLabel = (k) => (THOUGHT_TYPES.find((t) => t[0] === k) || [, 'Note'])[1];
const aOrAn = (w) => (/^[aeiou]/i.test(w) ? 'an' : 'a');

/** The toast after a capture: where it went, with Undo; or that it's waiting in the Inbox. */
export function announceCapture({ thought, classification, filed }) {
  if (filed) {
    toast(`Filed to ${filed.label}`, 6000, { label: 'Undo', onClick: async () => { await unfile(thought.id); toast('Moved to your Inbox to check'); } });
  } else {
    const l = typeLabel(classification.type).toLowerCase();
    toast(`Not sure where this goes, so it's in your Inbox · maybe ${aOrAn(l)} ${l}`, 4200);
  }
}
