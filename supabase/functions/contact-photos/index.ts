// contact-photos: use the photos from Apple Contacts (iCloud CardDAV) as People avatars.
// POST with the signed-in owner's JWT. Optional body: { overwrite: true } also replaces photos you uploaded.
// Secrets (shared with caldav-sync): ICLOUD_USERNAME, ICLOUD_APP_PASSWORD (app-specific password), optional CARDDAV_URL.
//
// Each run: find the address books → read every contact's name and photo → match People by full name
// (or by a first name only one contact has) → save the photo in Storage (receipts/<user>/people/…) and
// set people.avatar_url to that path. The app turns the path into a signed link to show it.
// Only names and photos are read; nothing is written back to iCloud.
// → { matched: n, updated: n, skipped_large: n, contacts: n }
import { errorJson, json, preflight, readBody } from '../_shared/cors.ts';
import { adminClient, getUser } from '../_shared/auth.ts';

const MAX_PHOTO_BYTES = 2_000_000; // iCloud photos are usually 20–150 KB; the bucket takes up to 10 MB

/** data:image/…;base64 → a file in the private bucket. Returns its 'receipts/…' path. */
async function storePhoto(db: ReturnType<typeof adminClient>, userId: string, dataUrl: string): Promise<string> {
  const m = dataUrl.match(/^data:(image\/[a-z0-9.+-]+);base64,(.*)$/is);
  if (!m) throw new Error('Unreadable photo');
  const type = m[1].toLowerCase();
  const bytes = Uint8Array.from(atob(m[2].replace(/\s+/g, '')), (ch) => ch.charCodeAt(0));
  const ext = ({ 'image/jpeg': 'jpg', 'image/jpg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/gif': 'gif', 'image/heic': 'heic' } as Record<string, string>)[type] || 'jpg';
  const path = `${userId}/people/${new Date().getFullYear()}/${crypto.randomUUID()}.${ext}`;
  const { error } = await db.storage.from('receipts').upload(path, bytes, { contentType: type === 'image/jpg' ? 'image/jpeg' : type, cacheControl: '31536000', upsert: false });
  if (error) throw error;
  return `receipts/${path}`;
}

function basicAuth(): string {
  const raw = `${Deno.env.get('ICLOUD_USERNAME')}:${Deno.env.get('ICLOUD_APP_PASSWORD')}`;
  let bin = '';
  for (const b of new TextEncoder().encode(raw)) bin += String.fromCharCode(b);
  return 'Basic ' + btoa(bin);
}
const site = (h: string) => h.split('.').slice(-2).join('.');

/** WebDAV request; redirects only within the same site over https (credentials never leave iCloud). */
async function dav(method: string, url: string, body: string, depth: string): Promise<{ status: number; text: string; url: string }> {
  let target = new URL(url);
  const origin = target.hostname;
  for (let hop = 0; hop < 4; hop++) {
    const res = await fetch(target, {
      method, redirect: 'manual', signal: AbortSignal.timeout(30000), body,
      headers: { Authorization: basicAuth(), 'Content-Type': 'application/xml; charset=utf-8', Depth: depth },
    });
    if (res.status >= 300 && res.status < 400 && res.headers.get('location')) {
      await res.body?.cancel();
      const next = new URL(res.headers.get('location') as string, target);
      if (next.protocol !== 'https:' || site(next.hostname) !== site(origin)) throw new Error(`Refusing redirect to ${next.hostname}`);
      target = next;
      continue;
    }
    if (res.status === 401) throw new Error('iCloud rejected the login: check ICLOUD_USERNAME and the app-specific password');
    return { status: res.status, text: await res.text(), url: target.href };
  }
  throw new Error('Too many redirects');
}

const tag = (name: string, flags = 'i') =>
  new RegExp(`<(?:[\\w-]+:)?${name}(?=[\\s/>])[^>]*?(?:/>|>([\\s\\S]*?)</(?:[\\w-]+:)?${name}\\s*>)`, flags);
const first = (xml: string, name: string) => xml.match(tag(name))?.[1] ?? null;
const all = (xml: string, name: string) => [...xml.matchAll(tag(name, 'gi'))].map((m) => m[1] ?? '');
const xmlText = (s: string | null) => (s ?? '').replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
  .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d))).replace(/&lt;/g, '<').replace(/&gt;/g, '>')
  .replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&').trim();

const NS = 'xmlns:d="DAV:" xmlns:card="urn:ietf:params:xml:ns:carddav"';
async function propfind(url: string, depth: string, props: string) {
  const r = await dav('PROPFIND', url, `<?xml version="1.0" encoding="utf-8"?><d:propfind ${NS}><d:prop>${props}</d:prop></d:propfind>`, depth);
  if (r.status !== 207) throw new Error(`PROPFIND ${new URL(url).pathname} → ${r.status}`);
  return all(r.text, 'response').map((b) => ({ href: xmlText(first(b, 'href')), props: first(b, 'prop') || '' }));
}

async function addressBooks(): Promise<string[]> {
  const base = Deno.env.get('CARDDAV_URL') || 'https://contacts.icloud.com/';
  const p1 = await propfind(base, '0', '<d:current-user-principal/>');
  const principal = new URL(xmlText(first(first(p1[0]?.props || '', 'current-user-principal') || '', 'href')), base).href;
  const p2 = await propfind(principal, '0', '<card:addressbook-home-set/>');
  const home = new URL(xmlText(first(first(p2[0]?.props || '', 'addressbook-home-set') || '', 'href')), principal).href;
  const p3 = await propfind(home, '1', '<d:resourcetype/>');
  return p3.filter((r) => tag('addressbook').test(first(r.props, 'resourcetype') || '')).map((r) => new URL(r.href, home).href);
}

interface Contact { name: string; first: string; photo: string | null; big: boolean }

/** Unfold vCard lines and read FN / N / PHOTO (inline base64 or a data: URI). */
function parseVcard(v: string): Contact | null {
  const lines = v.replace(/\r?\n[ \t]/g, '').split(/\r?\n/);
  let fn = ''; let given = ''; let photo: string | null = null; let big = false;
  for (const l of lines) {
    const i = l.indexOf(':'); if (i < 0) continue;
    const key = l.slice(0, i).toUpperCase(); const val = l.slice(i + 1);
    if (key === 'FN' || key.startsWith('FN;')) fn = val.replace(/\\,/g, ',').trim();
    else if (key === 'N' || key.startsWith('N;')) { const parts = val.split(';'); given = (parts[1] || '').trim(); if (!fn) fn = `${parts[1] || ''} ${parts[0] || ''}`.trim(); }
    else if (key.startsWith('PHOTO')) {
      if (/^data:image\//i.test(val)) photo = val;
      else if (/ENCODING=B|ENCODING=BASE64/i.test(key)) {
        const type = (key.match(/TYPE=([A-Z]+)/i)?.[1] || 'JPEG').toLowerCase().replace('jpg', 'jpeg');
        photo = `data:image/${type};base64,${val.trim()}`;
      }
      if (photo && photo.length > MAX_PHOTO_BYTES * 1.37) { big = true; photo = null; }
    }
  }
  return fn ? { name: fn, first: given || fn.split(' ')[0], photo, big } : null;
}

const norm = (s: string) => s.toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/[^a-z ]/g, '').replace(/\s+/g, ' ').trim();

Deno.serve(async (req) => {
  const pre = preflight(req);
  if (pre) return pre;
  if (req.method !== 'POST') return errorJson('Method not allowed', 405);
  const user = await getUser(req);
  if (!user) return errorJson('Unauthorized', 401);
  if (!Deno.env.get('ICLOUD_USERNAME') || !Deno.env.get('ICLOUD_APP_PASSWORD')) return errorJson('Set ICLOUD_USERNAME and ICLOUD_APP_PASSWORD first (same as Apple Calendar)', 400);
  const body = await readBody(req).catch(() => ({})) as { overwrite?: boolean };

  try {
    const contacts: Contact[] = [];
    for (const book of await addressBooks()) {
      const r = await dav('REPORT', book, `<?xml version="1.0" encoding="utf-8"?><card:addressbook-query ${NS}><d:prop><card:address-data/></d:prop></card:addressbook-query>`, '1');
      if (r.status !== 207) continue;
      for (const v of all(r.text, 'address-data')) { const c = parseVcard(xmlText(v)); if (c) contacts.push(c); }
    }
    const db = adminClient();
    const { data: people, error } = await db.from('people').select('id,name,avatar_url').eq('user_id', user.id);
    if (error) throw error;
    const byFull = new Map(contacts.map((c) => [norm(c.name), c]));
    const firstCount = new Map<string, number>();
    for (const c of contacts) firstCount.set(norm(c.first), (firstCount.get(norm(c.first)) || 0) + 1);
    let matched = 0; let updated = 0; let skippedLarge = 0;
    for (const p of people || []) {
      const n = norm(p.name || '');
      const c = byFull.get(n) || (firstCount.get(n) === 1 ? contacts.find((x) => norm(x.first) === n) : undefined);
      if (!c) continue;
      matched++;
      if (c.big) { skippedLarge++; continue; }
      if (!c.photo || (p.avatar_url && !body.overwrite)) continue;
      try {
        const ref = await storePhoto(db, user.id, c.photo);
        const { error: e2 } = await db.from('people').update({ avatar_url: ref }).eq('id', p.id).eq('user_id', user.id);
        if (e2) await db.storage.from('receipts').remove([ref.slice('receipts/'.length)]);
        else {
          updated++;
          // With overwrite, the photo it replaced is deleted too (only the owner's own files).
          const old = p.avatar_url as string | null;
          if (old && old.startsWith(`receipts/${user.id}/`)) await db.storage.from('receipts').remove([old.slice('receipts/'.length)]);
        }
      } catch (e) { console.error('contact photo', p.id, (e as Error).message); }
    }
    return json({ matched, updated, skipped_large: skippedLarge, contacts: contacts.length });
  } catch (e) {
    return errorJson((e as Error).message || 'Contacts sync failed', 502);
  }
});
