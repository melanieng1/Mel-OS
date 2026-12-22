// Import from a link: paste a YouTube / TikTok / Instagram / Pinterest / Google Maps / web link and get details to
// pre-fill a form (Recipes, Travel, Wishlist, Learning, Workouts). Everything stays editable by hand.
//
// How it reads a link:
//   1. The URL itself: platform, YouTube id + thumbnail, Google Maps place name + coordinates, a title from the slug.
//   2. Connected to Supabase: the link-preview Edge Function reads the page (title, image, caption/description,
//      recipe and place details from the page's structured data, YouTube descriptions, prices).
//   3. Demo mode (or if the function fails): YouTube and TikTok's public oEmbed (title, creator, thumbnail, TikTok caption).
//   4. Ingredients and steps are pulled out of any caption or description with parseRecipeText().
import { html, raw, lucide, toast } from './ui.js';

export const PLATFORM = {
  youtube: { label: 'YouTube', icon: 'play' },
  tiktok: { label: 'TikTok', icon: 'play' },
  instagram: { label: 'Instagram', icon: 'camera' },
  pinterest: { label: 'Pinterest', icon: 'pin' },
  maps: { label: 'Google Maps', icon: 'map-pin' },
  web: { label: 'Web', icon: 'link' },
};

const host = (url) => { try { return new URL(url).hostname.replace(/^www\.|^m\./, ''); } catch { return ''; } };
export function platformOf(url) {
  const h = host(url);
  if (/(^|\.)youtube\.com$|^youtu\.be$/.test(h)) return 'youtube';
  if (/(^|\.)tiktok\.com$/.test(h)) return 'tiktok';
  if (/(^|\.)instagram\.com$/.test(h)) return 'instagram';
  if (/(^|\.)pinterest\.[a-z.]+$|^pin\.it$/.test(h)) return 'pinterest';
  if (/^(maps\.)?google\.[a-z.]+$/.test(h) && /\/maps/.test(url) || /^maps\.app\.goo\.gl$|^goo\.gl$/.test(h)) return 'maps';
  return h ? 'web' : '';
}
export const siteName = (url) => { const p = platformOf(url); return p && p !== 'web' ? PLATFORM[p].label : host(url); };

export function youtubeId(url) {
  try {
    const u = new URL(url);
    if (u.hostname === 'youtu.be') return u.pathname.slice(1, 12) || null;
    if (u.searchParams.get('v')) return u.searchParams.get('v');
    const m = u.pathname.match(/\/(shorts|embed|live)\/([\w-]{6,})/);
    return m ? m[2] : null;
  } catch { return null; }
}

/** Google Maps links: /maps/place/Name+Here/@35.66,139.70,17z or ?q=lat,lng */
export function mapsInfo(url) {
  try {
    const u = new URL(url);
    const name = decodeURIComponent((u.pathname.match(/\/place\/([^/]+)/) || [])[1] || '').replace(/\+/g, ' ').trim() || null;
    const at = u.pathname.match(/@(-?\d+\.\d+),(-?\d+\.\d+)/) || (u.searchParams.get('q') || '').match(/^(-?\d+\.\d+),\s*(-?\d+\.\d+)$/)
      || url.match(/!3d(-?\d+\.\d+)!4d(-?\d+\.\d+)/);
    return { name, lat: at ? Number(at[1]) : null, lng: at ? Number(at[2]) : null };
  } catch { return { name: null, lat: null, lng: null }; }
}

/** "https://site.com/recipes/garlic-butter-salmon-123" → "Garlic butter salmon" */
export function titleFromUrl(url) {
  try {
    const parts = new URL(url).pathname.split('/').filter((p) => p && !/^\d+$/.test(p) && !/^(p|reel|reels|video|watch|shorts|recipe|recipes|products?|item|dp)$/i.test(p));
    const slug = decodeURIComponent(parts.pop() || '').replace(/\.(html?|php)$/, '').replace(/[-_]+/g, ' ').replace(/\b\d{4,}\b/g, '').trim();
    return slug && /[a-z]{3}/i.test(slug) && slug.length < 90 ? slug[0].toUpperCase() + slug.slice(1) : '';
  } catch { return ''; }
}

/* ---------------- recipe text → ingredients + steps ---------------- */
const QTY = /^(\d+([./]\d+)?|[½¼¾⅓⅔⅛]|a |an |one |two |three |half |pinch |handful |few |some )/i;
const UNIT = /\b(cups?|c\.|tbsps?|tablespoons?|tsps?|teaspoons?|g|grams?|kg|ml|l|oz|lbs?|pounds?|cloves?|cans?|pinch|handful|slices?|sticks?|bunch|pieces?|eggs?|stalks?)\b/i;
const HEAD = (line) => {
  const s = line.toLowerCase().replace(/[^a-z ]/g, ' ').trim();
  if (/^(ingredients?|you ll need|what you need|shopping list)\b/.test(s)) return 'ing';
  if (/^(instructions?|method|steps?|directions?|how to make( it)?|preparation|recipe)\b/.test(s) && s.length < 30) return 'step';
  return null;
};
const clean = (s) => s.replace(/^\s*([-–•*▪◦●·✔️✅➡️→]|\d{1,2}[.)]|step \d+[:.)]?)\s*/i, '').replace(/#[\w]+/g, '').replace(/\s+/g, ' ').trim();

export function parseRecipeText(text = '') {
  const lines = String(text).replace(/\r/g, '').split(/\n|(?<=\.)\s+(?=\d{1,2}[.)]\s)/).map((l) => l.trim()).filter(Boolean);
  let mode = null; const ingredients = []; const steps = [];
  for (const line of lines) {
    const h = HEAD(line);
    if (h) { mode = h; const rest = clean(line.replace(/^[^:]*:/, '')); if (line.includes(':') && rest && h === 'ing') rest.split(/,\s*/).forEach((x) => x && ingredients.push(x)); continue; }
    const c = clean(line);
    if (!c || c.length < 2 || /^(follow|subscribe|link in bio|music|song|full recipe|save this|comment|like)\b/i.test(c) || /^https?:/.test(c)) continue;
    if (mode === 'ing') { if (c.length <= 90) ingredients.push(c); else mode = null; continue; }
    if (mode === 'step') { steps.push(c); continue; }
    // No headings: a short line that starts with a quantity or a unit is an ingredient; a numbered line is a step.
    if (c.length <= 70 && (QTY.test(c) || UNIT.test(c.split(' ').slice(0, 3).join(' '))) && !/[.!?]$/.test(c)) ingredients.push(c);
    else if (/^\s*(\d{1,2}[.)]|step \d+)/i.test(line)) steps.push(c);
  }
  const t = String(text).match(/(\d+)\s*(?:-|to)?\s*(?:\d+\s*)?(min|mins|minutes)\b/i);
  const hrs = String(text).match(/(\d+(?:\.\d+)?)\s*(h|hr|hrs|hours?)\b/i);
  const minutes = t ? Number(t[1]) + (hrs ? Math.round(Number(hrs[1]) * 60) : 0) : hrs ? Math.round(Number(hrs[1]) * 60) : null;
  return { ingredients: ingredients.slice(0, 40), steps: steps.slice(0, 30), minutes };
}

/* ---------------- public oEmbed (works from the browser, no key) ---------------- */
async function oembed(url, platform) {
  const ep = platform === 'youtube' ? `https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(url)}`
    : platform === 'tiktok' ? `https://www.tiktok.com/oembed?url=${encodeURIComponent(url)}` : null;
  if (!ep) return null;
  try {
    const r = await fetch(ep, { signal: AbortSignal.timeout(6000) });
    if (!r.ok) return null;
    const j = await r.json();
    return { title: j.title || null, author: j.author_name || null, image: j.thumbnail_url || null,
      description: platform === 'tiktok' ? j.title || null : null };
  } catch { return null; }
}

/**
 * importLink(db, url) → { url, platform, site, title, author, image, description, price, currency,
 *   ingredients, steps, minutes, place: { name, lat, lng, city, country, address, category } | null, found: [...] }
 */
export async function importLink(db, rawUrl) {
  const url = /^https?:\/\//i.test(rawUrl) ? rawUrl.trim() : `https://${rawUrl.trim()}`;
  let platform = platformOf(url);
  const out = { url, platform, site: siteName(url), title: null, author: null, image: null, description: null, price: null, currency: null,
    ingredients: [], steps: [], minutes: null, place: null };
  const yt = platform === 'youtube' ? youtubeId(url) : null;
  if (yt) out.image = `https://i.ytimg.com/vi/${yt}/hqdefault.jpg`;
  let srv = null;
  if (db?.mode === 'supabase') { try { srv = await db.fn('link-preview', { url }); } catch { srv = null; } }
  if (srv) {
    if (srv.url && srv.url !== url) { out.url = srv.url; const p2 = platformOf(srv.url); if (p2 && p2 !== 'web') { platform = out.platform = p2; out.site = PLATFORM[p2].label; } }
    for (const k of ['title', 'author', 'image', 'description', 'price', 'currency']) if (srv[k] != null && srv[k] !== '') out[k] = srv[k];
    if (srv.site && platform === 'web') out.site = srv.site;
    if (srv.recipe) { out.ingredients = srv.recipe.ingredients || []; out.steps = srv.recipe.steps || []; out.minutes = srv.recipe.minutes || null; if (srv.recipe.image && !out.image) out.image = srv.recipe.image; }
    if (srv.place) out.place = { ...srv.place };
  }
  if (!srv || (!out.title && (platform === 'youtube' || platform === 'tiktok'))) {
    const o = await oembed(url, platform);
    if (o) for (const k of ['title', 'author', 'image', 'description']) if (o[k] && !out[k]) out[k] = o[k];
  }
  if (platform === 'maps') {
    const m = mapsInfo(out.url);
    out.place = { ...(out.place || {}), name: out.place?.name || m.name, lat: out.place?.lat ?? m.lat, lng: out.place?.lng ?? m.lng };
    if (!out.title) out.title = m.name;
  }
  if (!out.title) out.title = titleFromUrl(out.url) || null;
  if (out.title) out.title = out.title.replace(/\s*[|·–-]\s*(YouTube|TikTok|Instagram|Pinterest)$/i, '').replace(/#[\w]+/g, '').replace(/\s+/g, ' ').trim().slice(0, 140) || null;
  if (!out.ingredients.length && !out.steps.length && out.description) {
    const r = parseRecipeText(out.description); out.ingredients = r.ingredients; out.steps = r.steps; out.minutes = out.minutes || r.minutes;
  }
  return out;
}

/* ---------------- shared field ---------------- */
/** The "Paste a link" row used in add/edit sheets. */
export const linkField = ({ name = 'url', value = '', label = 'Link', hint = 'Paste a YouTube, TikTok, Instagram or web link to fill in the details.' } = {}) => html`
  <div class="field link-import"><span>${label}</span>
    <div class="link-import-row"><span class="link-import-ic">${lucide('link', 15)}</span>
      <input class="input" name="${name}" value="${value || ''}" placeholder="https://…" inputmode="url" autocomplete="off" data-link-input>
      <button type="button" class="btn btn-sm" data-link-go>${lucide('sparkles', 13)} Auto-fill</button></div>
    <span class="tiny muted" data-link-status>${hint}</span></div>`;

/**
 * wireLinkImport(root, db, onResult(r, status)) — runs on "Auto-fill" and when a link is pasted.
 * onResult fills the form; return a short summary like "title, photo and 8 ingredients" for the status line.
 */
export function wireLinkImport(root, db, onResult) {
  const inp = root.querySelector('[data-link-input]'); const btn = root.querySelector('[data-link-go]'); const st = root.querySelector('[data-link-status]');
  if (!inp || !btn) return;
  let busy = false;
  const go = async () => {
    const url = inp.value.trim();
    if (!/^(https?:\/\/)?[\w-]+(\.[\w-]+)+/i.test(url)) { toast('Paste a full link first'); inp.focus(); return; }
    if (busy) return; busy = true;
    btn.disabled = true; btn.innerHTML = String(html`${lucide('loader-circle', 13)} Reading…`); st.textContent = 'Reading the link…';
    try {
      const r = await importLink(db, url);
      if (r.url !== inp.value.trim()) inp.value = r.url;
      const got = onResult(r) || '';
      st.textContent = got ? `Filled in ${got} from ${r.site}. Edit anything below.` : `Couldn’t read much from ${r.site || 'that link'}. Fill in the rest by hand.`;
      if (db?.mode !== 'supabase' && !got) st.textContent += ' (Full link reading turns on once Supabase is connected.)';
    } catch { st.textContent = 'Couldn’t read that link. Fill in the details by hand.'; }
    btn.disabled = false; btn.innerHTML = String(html`${lucide('sparkles', 13)} Auto-fill`); busy = false;
  };
  btn.addEventListener('click', go);
  inp.addEventListener('paste', () => setTimeout(go, 30));
  inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); go(); } });
}

/** Summarise what was filled: list(['title', 'photo', '8 ingredients']) → "title, photo and 8 ingredients" */
export const listOf = (a) => { a = a.filter(Boolean); return a.length < 2 ? a.join('') : `${a.slice(0, -1).join(', ')} and ${a[a.length - 1]}`; };
