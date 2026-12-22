// link-preview: details for a pasted link (Recipes, Travel, Wishlist, Learning, Workouts).
// POST { url } with the signed-in user's JWT →
//   { title, image, price, currency, site, url, description, author,
//     recipe: { ingredients[], steps[], minutes, image } | null, place: { name, city, country, address, lat, lng, category } | null }
// YouTube: the full video description (where recipes list ingredients). TikTok: the caption via oEmbed.
// Recipes and places come from the page's schema.org JSON-LD when it has some.
// SSRF protection: http/https only, default ports only, no localhost / private / link-local
// addresses (checked for the hostname and every DNS answer, and again on every redirect),
// 6 s timeout, 1.5 MB read cap.
import { errorJson, json, preflight } from '../_shared/cors.ts';
import { getUser } from '../_shared/auth.ts';

const MAX_BYTES = 1_500_000;
const MAX_REDIRECTS = 4;
const TIMEOUT_MS = 6000;

/* ---------------- address checks ---------------- */

function ipv4Private(ip: string): boolean {
  const p = ip.split('.').map(Number);
  if (p.length !== 4 || p.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) return true; // malformed → block
  const [a, b] = p;
  return a === 0 || a === 10 || a === 127 || a >= 224 ||
    (a === 100 && b >= 64 && b <= 127) || // carrier-grade NAT
    (a === 169 && b === 254) || // link-local / cloud metadata
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) ||
    (a === 192 && b === 0) ||
    (a === 198 && (b === 18 || b === 19));
}

function ipv6Private(ip: string): boolean {
  const s = ip.toLowerCase().replace(/^\[|\]$/g, '');
  if (s === '::' || s === '::1') return true;
  const mapped = s.match(/::ffff:(\d+\.\d+\.\d+\.\d+)$/);
  if (mapped) return ipv4Private(mapped[1]);
  if (/^::ffff:/.test(s)) return true;
  return /^(fc|fd|fe8|fe9|fea|feb|ff)/.test(s) || s.startsWith('64:ff9b') || s.startsWith('2001:db8');
}

const isIpv4 = (h: string) => /^\d+\.\d+\.\d+\.\d+$/.test(h);
const isIpv6 = (h: string) => h.includes(':');

async function hostAllowed(hostname: string): Promise<boolean> {
  const h = hostname.toLowerCase().replace(/\.$/, '');
  if (!h || h === 'localhost' || h.endsWith('.localhost') || h.endsWith('.local') || h.endsWith('.internal') ||
    h.endsWith('.lan') || h.endsWith('.home') || h.endsWith('.arpa') || !h.includes('.') && !isIpv6(h)) return false;
  if (isIpv4(h)) return !ipv4Private(h);
  if (isIpv6(h)) return !ipv6Private(h);
  if (/^\d+$/.test(h) || /^0x/i.test(h)) return false; // decimal / hex IP tricks
  // Check what the name resolves to (blocks public names pointing at private IPs).
  const resolve = (Deno as unknown as { resolveDns?: (q: string, t: string) => Promise<string[]> }).resolveDns;
  if (typeof resolve !== 'function') return true;
  let answers: string[] = [];
  let lookupFailed = false;
  for (const type of ['A', 'AAAA']) {
    try { answers = answers.concat(await resolve(h, type)); } catch (e) {
      // NotFound = no records of this type. Anything else = DNS lookups unavailable in this runtime.
      if ((e as Error).name !== 'NotFound') lookupFailed = true;
    }
  }
  if (!answers.length) return lookupFailed; // can't verify → rely on the hostname checks above
  return answers.every((ip) => (isIpv4(ip) ? !ipv4Private(ip) : !ipv6Private(ip)));
}

async function urlAllowed(u: URL): Promise<boolean> {
  if (u.protocol !== 'http:' && u.protocol !== 'https:') return false;
  if (u.username || u.password) return false;
  if (u.port && !((u.protocol === 'http:' && u.port === '80') || (u.protocol === 'https:' && u.port === '443'))) return false;
  return hostAllowed(u.hostname);
}

/* ---------------- fetching ---------------- */

async function fetchHtml(start: URL): Promise<{ html: string; finalUrl: URL } | { error: string; status: number }> {
  const signal = AbortSignal.timeout(TIMEOUT_MS);
  let url = start;
  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    if (!(await urlAllowed(url))) return { error: 'That address is not allowed', status: 400 };
    const res = await fetch(url, {
      redirect: 'manual',
      signal,
      headers: {
        'User-Agent': 'Mozilla/5.0 (compatible; MelOS-LinkPreview/1.0)',
        Accept: 'text/html,application/xhtml+xml;q=0.9,*/*;q=0.5',
        'Accept-Language': 'en-CA,en;q=0.9',
      },
    });
    if (res.status >= 300 && res.status < 400) {
      const loc = res.headers.get('location');
      await res.body?.cancel();
      if (!loc) return { error: 'Redirect without location', status: 502 };
      url = new URL(loc, url);
      continue;
    }
    if (!res.ok) { await res.body?.cancel(); return { error: `The site answered ${res.status}`, status: 502 }; }
    const ct = res.headers.get('content-type') || '';
    if (ct && !/html|xml/i.test(ct)) {
      await res.body?.cancel();
      // A direct image link is its own preview.
      return ct.startsWith('image/') ? { html: `<meta property="og:image" content="${url.href}">`, finalUrl: url } : { error: 'Not a web page', status: 415 };
    }
    // Read at most MAX_BYTES; stop early once </head> has arrived.
    const reader = res.body?.getReader();
    if (!reader) return { html: '', finalUrl: url };
    const chunks: Uint8Array[] = [];
    let size = 0;
    const dec = new TextDecoder();
    let tail = '';
    while (size < MAX_BYTES) {
      const { value, done } = await reader.read();
      if (done || !value) break;
      chunks.push(value);
      size += value.length;
      tail = (tail + dec.decode(value, { stream: true })).slice(-4000);
      // JSON-LD prices often sit in <body>, so keep reading a bit past </head>.
      if (/<\/head>/i.test(tail) && size > 300_000) break;
    }
    await reader.cancel().catch(() => {});
    const all = new Uint8Array(size);
    let off = 0;
    for (const c of chunks) { all.set(c.subarray(0, Math.min(c.length, size - off)), off); off += c.length; if (off >= size) break; }
    return { html: new TextDecoder().decode(all), finalUrl: url };
  }
  return { error: 'Too many redirects', status: 502 };
}

/* ---------------- parsing ---------------- */

function decodeEntities(s: string): string {
  return s
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d)))
    .replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&');
}

function metaTags(html: string): Map<string, string> {
  const out = new Map<string, string>();
  for (const tag of html.match(/<meta\b[^>]*>/gi) || []) {
    const attrs: Record<string, string> = {};
    for (const m of tag.matchAll(/([a-zA-Z:-]+)\s*=\s*("([^"]*)"|'([^']*)'|([^\s>]+))/g)) {
      attrs[m[1].toLowerCase()] = m[3] ?? m[4] ?? m[5] ?? '';
    }
    const key = (attrs.property || attrs.name || attrs.itemprop || '').toLowerCase();
    const val = attrs.content;
    if (key && val != null && !out.has(key)) out.set(key, decodeEntities(val).trim());
  }
  return out;
}

function priceFromJsonLd(html: string): { price: number; currency: string | null } | null {
  for (const m of html.matchAll(/<script[^>]+application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi)) {
    let data: unknown;
    try { data = JSON.parse(m[1].trim()); } catch { continue; }
    const stack: unknown[] = [data];
    let guard = 0;
    while (stack.length && guard++ < 2000) {
      const node = stack.pop();
      if (Array.isArray(node)) { stack.push(...node); continue; }
      if (!node || typeof node !== 'object') continue;
      const o = node as Record<string, unknown>;
      const raw = o.price ?? o.lowPrice;
      if (raw != null && (typeof raw === 'number' || typeof raw === 'string')) {
        const n = parsePrice(String(raw));
        if (n != null) return { price: n, currency: typeof o.priceCurrency === 'string' ? o.priceCurrency : null };
      }
      for (const v of Object.values(o)) if (v && typeof v === 'object') stack.push(v);
    }
  }
  return null;
}

function parsePrice(s: string): number | null {
  const t = s.replace(/[^\d.,]/g, '');
  if (!t) return null;
  // "1.299,00" (EU) vs "1,299.00" (US)
  const norm = /,\d{2}$/.test(t) && !/\.\d{2}$/.test(t) ? t.replace(/\./g, '').replace(',', '.') : t.replace(/,/g, '');
  const n = Number(norm);
  return isFinite(n) && n > 0 ? n : null;
}

function absolute(src: string | undefined, base: URL): string | null {
  if (!src) return null;
  try {
    const u = new URL(src, base);
    return u.protocol === 'https:' || u.protocol === 'http:' ? u.href : null;
  } catch { return null; }
}

/* ---------------- structured data: recipes and places ---------------- */

function jsonLdNodes(html: string): Record<string, unknown>[] {
  const out: Record<string, unknown>[] = [];
  for (const m of html.matchAll(/<script[^>]+application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi)) {
    let data: unknown;
    try { data = JSON.parse(m[1].trim()); } catch { continue; }
    const stack: unknown[] = [data];
    let guard = 0;
    while (stack.length && guard++ < 3000) {
      const node = stack.pop();
      if (Array.isArray(node)) { stack.push(...node); continue; }
      if (!node || typeof node !== 'object') continue;
      out.push(node as Record<string, unknown>);
      for (const v of Object.values(node as Record<string, unknown>)) if (v && typeof v === 'object') stack.push(v);
    }
  }
  return out;
}
const types = (n: Record<string, unknown>) => ([] as unknown[]).concat(n['@type'] ?? []).map(String);
const str = (v: unknown) => (typeof v === 'string' ? decodeEntities(v).replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim() : '');

/** ISO 8601 duration "PT1H15M" → 75 */
function isoMinutes(v: unknown): number | null {
  const m = typeof v === 'string' ? v.match(/P(?:(\d+)D)?T?(?:(\d+)H)?(?:(\d+)M)?/i) : null;
  if (!m) return null;
  const n = (Number(m[1] || 0) * 1440) + (Number(m[2] || 0) * 60) + Number(m[3] || 0);
  return n > 0 ? n : null;
}

function recipeFrom(nodes: Record<string, unknown>[]) {
  const r = nodes.find((n) => types(n).includes('Recipe'));
  if (!r) return null;
  const ingredients = ([] as unknown[]).concat(r.recipeIngredient ?? r.ingredients ?? []).map(str).filter(Boolean).slice(0, 60);
  const steps: string[] = [];
  const walk = (v: unknown) => {
    if (typeof v === 'string') { v.split(/\n+/).map(str).filter(Boolean).forEach((s) => steps.push(s)); return; }
    if (Array.isArray(v)) { v.forEach(walk); return; }
    if (v && typeof v === 'object') {
      const o = v as Record<string, unknown>;
      if (o.itemListElement) walk(o.itemListElement);
      else if (o.text) walk(o.text);
      else if (o.name) walk(o.name);
    }
  };
  walk(r.recipeInstructions);
  const img = ([] as unknown[]).concat(r.image ?? [])[0];
  const image = typeof img === 'string' ? img : (img && typeof img === 'object' ? String((img as Record<string, unknown>).url || '') : '') || null;
  return { ingredients, steps: steps.slice(0, 40), minutes: isoMinutes(r.totalTime) ?? isoMinutes(r.cookTime), image };
}

const PLACE_TYPES: [RegExp, string][] = [
  [/^(Restaurant|FastFoodRestaurant|FoodEstablishment|Bakery|IceCreamShop)$/, 'restaurant'],
  [/^CafeOrCoffeeShop$/, 'cafe'], [/^(BarOrPub|Winery|Brewery|NightClub)$/, 'bar'],
  [/^(LodgingBusiness|Hotel|Hostel|Motel|Resort|BedAndBreakfast|VacationRental)$/, 'stay'],
  [/^(TouristAttraction|Museum|LandmarksOrHistoricalBuildings|Park|PlaceOfWorship|Church|Zoo|Aquarium)$/, 'sightseeing'],
  [/^(Store|ShoppingCenter|ClothingStore|BookStore|DepartmentStore)$/, 'shopping'],
  [/^(EntertainmentBusiness|SportsActivityLocation|AmusementPark|MovieTheater|SpaOrBeauty|HealthAndBeautyBusiness)$/, 'activity'],
];
function placeFrom(nodes: Record<string, unknown>[]) {
  for (const n of nodes) {
    const t = types(n);
    const hit = PLACE_TYPES.find(([re]) => t.some((x) => re.test(x)));
    if (!hit && !t.includes('LocalBusiness') && !t.includes('Place')) continue;
    const a = (n.address && typeof n.address === 'object' ? n.address : {}) as Record<string, unknown>;
    const g = (n.geo && typeof n.geo === 'object' ? n.geo : {}) as Record<string, unknown>;
    const country = typeof a.addressCountry === 'object' && a.addressCountry ? str((a.addressCountry as Record<string, unknown>).name) : str(a.addressCountry);
    const lat = Number(g.latitude); const lng = Number(g.longitude);
    return {
      name: str(n.name) || null, city: str(a.addressLocality) || null, country: country || null,
      address: [str(a.streetAddress), str(a.addressLocality), str(a.addressRegion)].filter(Boolean).join(', ') || (typeof n.address === 'string' ? str(n.address) : null),
      lat: isFinite(lat) && lat !== 0 ? lat : null, lng: isFinite(lng) && lng !== 0 ? lng : null, category: hit ? hit[1] : null,
    };
  }
  return null;
}

/** YouTube keeps the full description in the page's player JSON. */
function youtubeDescription(html: string): string | null {
  const m = html.match(/"shortDescription":"((?:[^"\\]|\\.)*)"/);
  if (!m) return null;
  try { return JSON.parse(`"${m[1]}"`); } catch { return null; }
}

async function tiktokOembed(url: string) {
  try {
    const r = await fetch(`https://www.tiktok.com/oembed?url=${encodeURIComponent(url)}`, { signal: AbortSignal.timeout(TIMEOUT_MS) });
    if (!r.ok) return null;
    const j = await r.json();
    return { title: j.title as string | null, author: j.author_name as string | null, image: j.thumbnail_url as string | null };
  } catch { return null; }
}

Deno.serve(async (req) => {
  const pre = preflight(req);
  if (pre) return pre;
  if (req.method !== 'POST') return errorJson('Method not allowed', 405);
  const user = await getUser(req);
  if (!user) return errorJson('Unauthorized', 401);

  let input = '';
  try { input = String((await req.json())?.url || '').trim(); } catch { /* handled below */ }
  let start: URL;
  try { start = new URL(/^https?:\/\//i.test(input) ? input : `https://${input}`); } catch { return errorJson('Send {"url": "https://..."}', 400); }
  if (input.length > 2000) return errorJson('URL too long', 400);

  let got: Awaited<ReturnType<typeof fetchHtml>>;
  try { got = await fetchHtml(start); } catch (e) {
    const timeout = (e as Error).name === 'TimeoutError' || (e as Error).name === 'AbortError';
    return errorJson(timeout ? 'The site took too long to answer' : 'Could not load that page', 502);
  }
  if ('error' in got) return errorJson(got.error, got.status);

  const { html, finalUrl } = got;
  const meta = metaTags(html);
  const titleTag = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1];
  const title = meta.get('og:title') || meta.get('twitter:title') || (titleTag ? decodeEntities(titleTag).replace(/\s+/g, ' ').trim() : null) || null;
  const image = absolute(meta.get('og:image:secure_url') || meta.get('og:image') || meta.get('og:image:url') || meta.get('twitter:image') || meta.get('twitter:image:src') || meta.get('image'), finalUrl);
  let price: number | null = null;
  let currency: string | null = null;
  const metaPrice = meta.get('product:price:amount') || meta.get('og:price:amount') || meta.get('price');
  if (metaPrice) {
    price = parsePrice(metaPrice);
    currency = meta.get('product:price:currency') || meta.get('og:price:currency') || meta.get('pricecurrency') || null;
  }
  if (price == null) {
    const ld = priceFromJsonLd(html);
    if (ld) { price = ld.price; currency = ld.currency; }
  }
  const site = meta.get('og:site_name') || finalUrl.hostname.replace(/^www\./, '');

  const host = finalUrl.hostname.replace(/^www\.|^m\./, '');
  const nodes = jsonLdNodes(html);
  let description = meta.get('og:description') || meta.get('description') || meta.get('twitter:description') || null;
  let author = meta.get('author') || null;
  let finalTitle = title; let finalImage = image;
  if (/(^|\.)youtube\.com$|^youtu\.be$/.test(host)) description = youtubeDescription(html) || description;
  if (/(^|\.)tiktok\.com$/.test(host)) {
    const t = await tiktokOembed(finalUrl.href);
    if (t) { description = t.title || description; author = t.author || author; finalTitle = t.title || finalTitle; finalImage = t.image || finalImage; }
  }
  const recipe = recipeFrom(nodes);
  const place = placeFrom(nodes);
  return json({
    title: finalTitle ? finalTitle.slice(0, 300) : null, image: finalImage, price, currency, site, url: finalUrl.href,
    description: description ? description.slice(0, 5000) : null, author, recipe, place,
  });
});
