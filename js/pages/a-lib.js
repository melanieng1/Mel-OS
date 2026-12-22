// Shared helpers for builder A pages (Home, Thought Dump, To-Dos, People).
import { html, raw, lucide, iso, today, parseDate, daysBetween, fmtDate, holoClass } from '../ui.js';
import { THOUGHT_TYPES } from '../schema.js';

/* ---------- thought types ---------- */
export const TYPE_META = {
  todo: { label: 'To-do', icon: 'square-check', color: '#A8CBEE', hub: 'To-Dos' },
  project: { label: 'Project idea', icon: 'folder-kanban', color: '#F3D2AE', hub: 'Projects' },
  idea: { label: 'Project idea', icon: 'folder-kanban', color: '#F3D2AE', hub: 'Projects' },
  note: { label: 'Note', icon: 'sticky-note', color: '#C9C2F5', hub: 'Notes' },
  people: { label: 'People', icon: 'users', color: '#EFC0D2', hub: 'People' },
  learning: { label: 'Learning', icon: 'graduation-cap', color: '#B5DDCF', hub: 'Learning' },
  wishlist: { label: 'Wishlist', icon: 'gift', color: '#F5B8D6', hub: 'Wishlist' },
  travel: { label: 'Travel', icon: 'plane', color: '#8FE3F0', hub: 'Travel' },
  recipe: { label: 'Recipe', icon: 'chef-hat', color: '#F4E3A1', hub: 'Recipes' },
  workout: { label: 'Workout', icon: 'dumbbell', color: '#F6B9A0', hub: 'Workouts' },
};
export const typeMeta = (t) => TYPE_META[t] || TYPE_META.note;
/** Lucide icon for a thought type (same icon as its sidebar tab). */
export const typeIcon = (t, s = 16) => lucide(typeMeta(t).icon, s);
export const TYPES = THOUGHT_TYPES.map(([k]) => k);
export const ROUTABLE = ['todo', 'project', 'wishlist', 'travel', 'recipe', 'learning', 'workout'];
export const ROUTE_LABEL = { todos: 'To-Dos', projects: 'Projects', wishlist_items: 'Wishlist', places: 'Travel', recipes: 'Recipes', learning_items: 'Learning', saved_workouts: 'Workouts' };
export const typeChip = (t, extra = '') => {
  const m = typeMeta(t);
  return html`<span class="a-type ${extra}" style="--tc:${m.color}"><i></i>${m.label}</span>`;
};

/* ---------- to-do priority (the "AI priority" score) ---------- */
// Higher = more urgent. Combines due-date proximity, explicit priority (1 high..3 low) and age.
export function todoScore(t, now = new Date()) {
  let s = ({ 1: 30, 2: 18, 3: 8 })[t.priority || 2] ?? 18;
  if (t.due_date) {
    const d = daysBetween(now, parseDate(t.due_date));
    if (d < 0) s += 45 + Math.min(-d, 10) * 2;
    else if (d === 0) s += 40;
    else s += Math.max(0, 32 - d * 3);
  }
  if (t.created_at) s += Math.min(Math.max(0, (now - new Date(t.created_at)) / 864e5), 30) * 0.4;
  return Math.round(s);
}
export const byScore = (a, b) => todoScore(b) - todoScore(a);

/** Plain-language reason for a to-do's place in the AI order (shown on hover). */
export function whyRank(t, now = new Date()) {
  const bits = [];
  if (t.due_date) {
    const d = daysBetween(now, parseDate(t.due_date));
    bits.push(d < 0 ? `${-d}d overdue` : d === 0 ? 'due today' : d === 1 ? 'due tomorrow' : `due in ${d}d`);
  }
  bits.push(`${['', 'high', 'medium', 'low'][t.priority || 2]} priority`);
  if (t.created_at) { const w = Math.floor((now - new Date(t.created_at)) / 864e5); if (w >= 3) bits.push(`waiting ${w} days`); }
  return `Ranked by ${bits.join(' · ')}`;
}

/** Projects use a Lucide icon (`icon` field, set on the Projects page); folder by default. */
export const projectIcon = (p, s = 14) => lucide(p?.icon || 'folder-kanban', s);
export const PROJECT_ICONS = ['folder-kanban', 'lightbulb', 'brain', 'palette', 'pen-tool', 'code', 'laptop', 'camera',
  'book-open', 'graduation-cap', 'briefcase', 'rocket', 'plane', 'house', 'sprout', 'hammer',
  'amphora', 'coffee', 'music', 'heart', 'dumbbell', 'wallet', 'gift', 'sparkles'];
/** Goals: each area has a Lucide icon; a goal uses its own `icon`, else its area's. */
export const AREA_ICON = { career: 'briefcase', health: 'heart-pulse', money: 'wallet', growth: 'sprout', relationships: 'heart', projects: 'folder-kanban' };
export const goalIcon = (g, s = 14) => lucide(g?.icon || AREA_ICON[g?.area] || 'target', s);
export const GOAL_ICONS = ['target', 'briefcase', 'pen-tool', 'footprints', 'dumbbell', 'heart-pulse', 'moon', 'wallet',
  'piggy-bank', 'book-open', 'languages', 'graduation-cap', 'sprout', 'heart', 'users', 'utensils',
  'phone', 'house', 'plane', 'rocket', 'amphora', 'palette', 'sparkles', 'folder-kanban'];
/** Habits: a Lucide icon per habit (`habits.icon`); without one, guess from the name, else the flame. */
export const HABIT_ICONS = ['flame', 'bed', 'sunrise', 'sun', 'glass-water', 'dumbbell', 'footprints', 'bike',
  'person-standing', 'flower-2', 'book-open', 'notebook-pen', 'pen-tool', 'languages', 'music', 'brain',
  'phone-off', 'pill', 'salad', 'apple', 'leaf', 'heart', 'smile', 'piggy-bank'];
const HABIT_GUESS = [[/phone|screen/i, 'phone-off'], [/sleep|asleep|bed\b|night/i, 'bed'], [/water|drink|hydrat/i, 'glass-water'],
  [/workout|gym|exercise|lift/i, 'dumbbell'], [/run|walk|steps/i, 'footprints'], [/read|book/i, 'book-open'], [/journal|write/i, 'notebook-pen'],
  [/stretch|yoga/i, 'person-standing'], [/meditat|breath/i, 'flower-2'], [/vitamin|pill|meds/i, 'pill'],
  [/veg|salad|eat|meal/i, 'salad'], [/japanese|language|french|spanish/i, 'languages'], [/save|spend|budget/i, 'piggy-bank'], [/wake|up by|morning/i, 'sunrise']];
export const habitIconName = (h) => h?.icon || (HABIT_GUESS.find(([re]) => re.test(h?.name || '')) || [, 'flame'])[1];
export const habitIcon = (h, s = 12) => lucide(habitIconName(h), s);

/** Radio grid of Lucide icons (form field `name`). */
export const iconPicker = (name, value, list = PROJECT_ICONS) => html`<div class="a-iconpick" role="radiogroup">${list.map((n) => html`<label class="a-iconopt" title="${n.replace(/-/g, ' ')}"><input type="radio" name="${name}" value="${n}" ${n === (value || list[0]) ? raw('checked') : ''}><span>${lucide(n, 18)}</span></label>`)}</div>`;

export function dueInfo(due) {
  if (!due) return null;
  const d = daysBetween(new Date(), parseDate(due));
  if (d < 0) return { cls: 'over', label: d === -1 ? 'Yesterday' : `${-d}d overdue` };
  if (d === 0) return { cls: 'today', label: 'Today' };
  if (d === 1) return { cls: 'soon', label: 'Tomorrow' };
  if (d < 7) return { cls: 'soon', label: parseDate(due).toLocaleDateString('en-CA', { weekday: 'short' }) };
  return { cls: '', label: fmtDate(due) };
}
export const dueChip = (due) => { const i = dueInfo(due); return i ? html`<span class="a-due ${i.cls}">${i.label}</span>` : ''; };
export const prioDots = (p = 2) => html`<span class="a-prio p${p}" title="${['', 'High', 'Medium', 'Low'][p] || ''} priority"><i></i><i></i><i></i></span>`;

/* ---------- people ---------- */
export const initials = (name = '') => name.split(/\s+/).filter(Boolean).slice(0, 2).map((s) => s[0].toUpperCase()).join('');
/** Person avatar: their photo (uploaded or from Apple Contacts) when there is one, otherwise initials on a holo tile. */
export const avatar = (p, size = 40) => (p.avatar_url
  ? html`<span class="a-avatar a-avatar-photo" style="width:${size}px;height:${size}px;background-image:url('${p.avatar_url}')" role="img" aria-label="${p.name}"></span>`
  : html`<span class="a-avatar ${holoClass(p.name)}" style="width:${size}px;height:${size}px;font-size:${Math.round(size * 0.36)}px">${initials(p.name)}</span>`);
/** days until next birthday (0 = today), or null */
export function birthdayIn(bday) {
  if (!bday) return null;
  const b = parseDate(bday); const now = parseDate(today());
  let next = new Date(now.getFullYear(), b.getMonth(), b.getDate());
  if (next < now) next = new Date(now.getFullYear() + 1, b.getMonth(), b.getDate());
  return daysBetween(now, next);
}
export function turningAge(bday) {
  const b = parseDate(bday); if (!b || b.getFullYear() < 1900) return null;
  const n = birthdayIn(bday); const next = new Date(); next.setDate(next.getDate() + n);
  return next.getFullYear() - b.getFullYear();
}
export const birthdayLabel = (bday) => {
  const n = birthdayIn(bday);
  if (n == null) return '';
  if (n === 0) return 'Birthday today';
  if (n === 1) return 'Birthday tomorrow';
  if (n <= 60) return `Birthday in ${n} days`;
  return `Birthday ${fmtDate(bday)}`;
};
export const daysSince = (d) => (d ? daysBetween(parseDate(d), new Date()) : null);
export const caughtLabel = (d) => {
  const n = daysSince(d);
  if (n == null) return 'Not logged yet';
  if (n <= 0) return 'Caught up today';
  if (n === 1) return 'Caught up yesterday';
  if (n < 60) return `Caught up ${n} days ago`;
  return `Caught up ${Math.round(n / 30)} months ago`;
};
export const CIRCLES = [['close', 'Close'], ['family', 'Family'], ['friends', 'Friends'], ['work', 'Work']];
/** How often to catch up with someone, by circle (days). */
export const CATCH_UP = { close: 14, family: 21, friends: 30, work: 60 };
export const catchUpEvery = (p) => CATCH_UP[p?.circle] || 30;
/** Overdue to catch up: never logged, or longer ago than their circle's rhythm. */
export const dueCatchUp = (p) => (daysSince(p?.last_caught_up) ?? Infinity) > catchUpEvery(p);
export const circleLabel = (c) => (CIRCLES.find((x) => x[0] === c) || [, c || ''])[1];

/* ---------- misc ---------- */
export const splitTags = (s) => (s ? String(s).split(/[,\s]+/).map((x) => x.replace(/^#/, '').trim().toLowerCase()).filter(Boolean) : []);
export const dayKey = (ts) => iso(new Date(ts));
/** small deterministic hash → [0,1) */
export function hash01(str, salt = 0) {
  let h = 2166136261 ^ salt;
  for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
  h ^= h >>> 13; h = Math.imul(h, 0x5bd1e995); h ^= h >>> 15;
  return (h >>> 0) / 4294967296;
}
/** seeded PRNG */
export function rng(seed = 1) {
  let a = seed >>> 0;
  return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
export const safe = async (p, fallback = []) => { try { return (await p) ?? fallback; } catch (e) { console.warn(e); return fallback; } };
export { raw };
