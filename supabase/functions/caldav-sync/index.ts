// caldav-sync: two-way sync between Mel OS and Apple Calendar (iCloud CalDAV).
// Call it either:
//   - from the app (Account → Sync now): POST with the signed-in owner's JWT, or
//   - on a schedule (GitHub Actions caldav.yml): POST with header x-melos-token = secret SYNC_TOKEN.
// Optional body: { delete_hrefs: ["https://...ics"] } removes events deleted in Mel OS from iCloud.
// Secrets: ICLOUD_USERNAME (Apple ID email), ICLOUD_APP_PASSWORD (app-specific password from
// appleid.apple.com, never the real password), OWNER_USER_ID, optional CALDAV_URL, MELOS_TIMEZONE.
//
// Each run: 1) discover calendars → upsert `calendars` (key = slug of the name, Apple colour)
//           2) push: new Mel OS events (no caldav_uid) in a synced calendar → PUT new .ics;
//              events edited since the last sync → GET, patch, PUT with If-Match etag
//           3) pull: events from 30 days ago to 180 days ahead → insert/update by caldav_uid,
//              delete local copies of events removed in Apple Calendar
// Repeating events come in as one row per occurrence (caldav_uid "UID#occurrence") and are
// read-only here: edit those in Apple Calendar.
import { errorJson, json, preflight, readBody } from '../_shared/cors.ts';
import { adminClient, checkToken, getUser, ownerId } from '../_shared/auth.ts';
import { homeTz, icsUtc } from '../_shared/dates.ts';
import { buildIcs, eventsFromIcs, type Instance, patchIcs } from '../_shared/ical.ts';

const PAST_DAYS = 30;
const FUTURE_DAYS = 180;

/* ---------------- HTTP / WebDAV ---------------- */

function basicAuth(): string {
  const raw = `${Deno.env.get('ICLOUD_USERNAME')}:${Deno.env.get('ICLOUD_APP_PASSWORD')}`;
  const bytes = new TextEncoder().encode(raw);
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return 'Basic ' + btoa(bin);
}

const site = (h: string) => h.split('.').slice(-2).join('.');

interface DavRes { status: number; text: string; etag: string | null; url: string }

/** WebDAV request. Follows redirects by hand so credentials only go to the same site over https. */
async function dav(method: string, url: string, body?: string, headers: Record<string, string> = {}): Promise<DavRes> {
  let target = new URL(url);
  const origin = target.hostname;
  for (let hop = 0; hop < 4; hop++) {
    const res = await fetch(target, {
      method,
      redirect: 'manual',
      signal: AbortSignal.timeout(25000),
      headers: {
        Authorization: basicAuth(),
        ...(body && !headers['Content-Type'] ? { 'Content-Type': 'application/xml; charset=utf-8' } : {}),
        ...headers,
      },
      body,
    });
    if (res.status >= 300 && res.status < 400 && res.headers.get('location')) {
      await res.body?.cancel();
      const next = new URL(res.headers.get('location') as string, target);
      if (next.protocol !== 'https:' || site(next.hostname) !== site(origin)) throw new Error(`Refusing redirect to ${next.hostname}`);
      target = next;
      continue;
    }
    return { status: res.status, text: await res.text(), etag: res.headers.get('etag'), url: target.href };
  }
  throw new Error('Too many redirects');
}

/* ---------------- tiny XML helpers (namespace-prefix agnostic) ---------------- */

const tag = (name: string, flags = 'i') =>
  new RegExp(`<(?:[\\w-]+:)?${name}(?=[\\s/>])[^>]*?(?:/>|>([\\s\\S]*?)</(?:[\\w-]+:)?${name}\\s*>)`, flags);
const first = (xml: string, name: string): string | null => { const m = xml.match(tag(name)); return m ? m[1] ?? '' : null; };
const all = (xml: string, name: string): string[] => [...xml.matchAll(tag(name, 'gi'))].map((m) => m[1] ?? '');
const xmlText = (s: string | null) => (s ?? '')
  .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
  .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
  .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d)))
  .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&')
  .trim();

/** Multistatus → [{ href, props }] using only propstats with a 2xx status. */
function responses(xml: string): { href: string; props: string }[] {
  return all(xml, 'response').map((block) => {
    const href = xmlText(first(block.replace(tag('propstat', 'gi'), ''), 'href'));
    const props = all(block, 'propstat').filter((ps) => /\s2\d\d\s/.test(xmlText(first(ps, 'status')) + ' ')).map((ps) => first(ps, 'prop') || '').join('');
    return { href, props };
  });
}

const NS = 'xmlns:d="DAV:" xmlns:c="urn:ietf:params:xml:ns:caldav" xmlns:a="http://apple.com/ns/ical/"';

async function propfind(url: string, depth: '0' | '1', props: string): Promise<{ href: string; props: string }[]> {
  const r = await dav('PROPFIND', url, `<?xml version="1.0" encoding="utf-8"?><d:propfind ${NS}><d:prop>${props}</d:prop></d:propfind>`, { Depth: depth });
  if (r.status === 401) throw new Error('iCloud rejected the login: check ICLOUD_USERNAME and the app-specific password');
  if (r.status !== 207) throw new Error(`PROPFIND ${new URL(url).pathname} → ${r.status}`);
  return responses(r.text);
}

interface RemoteCal { url: string; name: string; color: string | null }

async function discover(): Promise<RemoteCal[]> {
  const base = Deno.env.get('CALDAV_URL') || 'https://caldav.icloud.com/';
  const p1 = await propfind(base, '0', '<d:current-user-principal/>');
  const principalHref = xmlText(first(first(p1[0]?.props || '', 'current-user-principal') || '', 'href'));
  if (!principalHref) throw new Error('Could not find the CalDAV principal');
  const principal = new URL(principalHref, base).href;

  const p2 = await propfind(principal, '0', '<c:calendar-home-set/>');
  const homeHref = xmlText(first(first(p2[0]?.props || '', 'calendar-home-set') || '', 'href'));
  if (!homeHref) throw new Error('Could not find the calendar home');
  const home = new URL(homeHref, principal).href;

  const p3 = await propfind(home, '1', '<d:displayname/><d:resourcetype/><a:calendar-color/><c:supported-calendar-component-set/>');
  const cals: RemoteCal[] = [];
  for (const r of p3) {
    const rt = first(r.props, 'resourcetype') || '';
    if (!tag('calendar').test(rt)) continue; // not a calendar collection
    const comps = first(r.props, 'supported-calendar-component-set');
    if (comps !== null && comps !== '' && !/VEVENT/i.test(comps)) continue; // e.g. Reminders lists
    const color = xmlText(first(r.props, 'calendar-color')).match(/^#[0-9a-f]{6}/i)?.[0]?.toUpperCase() || null;
    const name = xmlText(first(r.props, 'displayname')) || 'Calendar';
    cals.push({ url: new URL(r.href, home).href, name, color });
  }
  return cals;
}

const slug = (s: string) => s.toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '')
  .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'calendar';

/* ---------------- main ---------------- */

interface EventRow {
  id: string; title: string | null; start: string | null; end: string | null; all_day: boolean | null;
  calendar: string | null; location: string | null; notes: string | null; url: string | null; repeat: string | null; alert_minutes: number | null;
  caldav_uid: string | null; caldav_href: string | null; etag: string | null; updated_at: string;
}

Deno.serve(async (req) => {
  const pre = preflight(req);
  if (pre) return pre;
  if (req.method !== 'POST') return errorJson('Method not allowed', 405);

  // Auth: scheduled token OR the signed-in owner.
  let userId = ownerId();
  if (req.headers.get('x-melos-token')) {
    if (!checkToken(req, 'SYNC_TOKEN')) return errorJson('Unauthorized', 401);
  } else {
    const user = await getUser(req);
    if (!user) return errorJson('Unauthorized', 401);
    if (userId && user.id !== userId) return errorJson('Forbidden', 403);
    userId = user.id;
  }
  if (!userId) return errorJson('Server not configured: set the OWNER_USER_ID secret', 500);
  if (!Deno.env.get('ICLOUD_USERNAME') || !Deno.env.get('ICLOUD_APP_PASSWORD')) {
    return errorJson('Apple Calendar is not connected: set ICLOUD_USERNAME and ICLOUD_APP_PASSWORD secrets', 400);
  }

  const body = await readBody(req);
  const tz = homeTz();
  const db = adminClient();
  const errors: string[] = [];
  const now = new Date();
  const from = new Date(now.getTime() - PAST_DAYS * 86400000);
  const to = new Date(now.getTime() + FUTURE_DAYS * 86400000);
  let pushed = 0, inserted = 0, updated = 0, deleted = 0;

  try {
    /* 1. calendars */
    const remote = await discover();
    const { data: calRows } = await db.from('calendars').select('id,key,name,color,caldav_url').eq('user_id', userId);
    const existingCals = (calRows || []) as { id: string; key: string | null; caldav_url: string | null }[];
    const calByUrl = new Map<string, string>(); // caldav_url → key
    for (const rc of remote) {
      let row = existingCals.find((c) => c.caldav_url === rc.url);
      if (!row) row = existingCals.find((c) => !c.caldav_url && c.key === slug(rc.name)); // adopt a same-named local calendar
      let key = row?.key || slug(rc.name);
      if (!row) {
        let k = key, i = 2;
        while ([...calByUrl.values()].includes(k) || existingCals.some((c) => c.key === k)) k = `${key}-${i++}`;
        key = k;
        const { error } = await db.from('calendars').insert({ user_id: userId, key, name: rc.name, color: rc.color, caldav_url: rc.url });
        if (error) errors.push(`calendar ${rc.name}: ${error.message}`);
      } else {
        await db.from('calendars').update({ name: rc.name, color: rc.color, caldav_url: rc.url }).eq('id', row.id).eq('user_id', userId);
        row.caldav_url = rc.url; // so a second calendar with the same name can't adopt this row too
      }
      calByUrl.set(rc.url, key);
    }
    const urlByKey = new Map([...calByUrl.entries()].map(([u, k]) => [k, u]));

    /* settings: last successful sync */
    const { data: lastRow } = await db.from('settings').select('value').eq('user_id', userId).eq('key', 'caldav.last_sync').maybeSingle();
    const lastSync = typeof lastRow?.value === 'string' ? new Date(lastRow.value) : null;

    /* optional: deletions made in Mel OS */
    const hrefs = Array.isArray(body.delete_hrefs) ? (body.delete_hrefs as unknown[]).filter((h): h is string => typeof h === 'string').slice(0, 100) : [];
    for (const href of hrefs) {
      if (!/\.ics$/i.test(href) || ![...calByUrl.keys()].some((u) => href.startsWith(u))) { errors.push('skipped a delete outside your calendars'); continue; }
      const r = await dav('DELETE', href);
      if (r.status < 300 || r.status === 404) deleted++;
      else errors.push(`delete → ${r.status}`);
    }

    /* 2. push */
    const { data: evData, error: evErr } = await db.from('events')
      .select('id,title,start,end,all_day,calendar,location,notes,url,repeat,alert_minutes,caldav_uid,caldav_href,etag,updated_at')
      .eq('user_id', userId);
    if (evErr) throw new Error(evErr.message);
    const events = (evData || []) as EventRow[];
    const pushedIds = new Set<string>();

    for (const e of events) {
      if (!e.start || !e.calendar || !urlByKey.has(e.calendar)) continue;
      const start = new Date(e.start);
      const out = { title: e.title || '', start, end: e.end ? new Date(e.end) : null, allDay: !!e.all_day, location: e.location, notes: e.notes, url: e.url, repeat: e.repeat, alertMinutes: e.alert_minutes };
      try {
        if (!e.caldav_uid) {
          if (start < from || start > to) continue;
          const uid = `${crypto.randomUUID()}@melos`;
          const href = new URL(`${encodeURIComponent(uid)}.ics`, urlByKey.get(e.calendar)).href;
          const r = await dav('PUT', href, buildIcs({ uid, ...out }, tz), { 'Content-Type': 'text/calendar; charset=utf-8', 'If-None-Match': '*' });
          if (r.status >= 300) { errors.push(`create "${e.title}" → ${r.status}`); continue; }
          await db.from('events').update({ caldav_uid: uid, caldav_href: href, etag: r.etag }).eq('id', e.id).eq('user_id', userId);
          e.caldav_uid = uid; e.caldav_href = href; e.etag = r.etag;
          pushedIds.add(e.id); pushed++;
        } else if (lastSync && e.caldav_href && !e.caldav_uid.includes('#') && new Date(e.updated_at) > lastSync) {
          const cur = await dav('GET', e.caldav_href);
          if (cur.status === 404) continue; // deleted in Apple Calendar; the pull removes it
          if (cur.status >= 300) { errors.push(`read "${e.title}" → ${cur.status}`); continue; }
          if (e.etag && cur.etag && cur.etag !== e.etag) continue; // changed on both sides: Apple wins (pulled below)
          const patched = patchIcs(cur.text, { uid: e.caldav_uid, ...out }, tz);
          if (!patched) continue;
          const r = await dav('PUT', e.caldav_href, patched, { 'Content-Type': 'text/calendar; charset=utf-8', ...(cur.etag ? { 'If-Match': cur.etag } : {}) });
          if (r.status === 412) continue; // changed meanwhile; pull wins
          if (r.status >= 300) { errors.push(`update "${e.title}" → ${r.status}`); continue; }
          await db.from('events').update({ etag: r.etag }).eq('id', e.id).eq('user_id', userId);
          e.etag = r.etag;
          pushedIds.add(e.id); pushed++;
        }
      } catch (err) {
        errors.push(`push "${e.title}": ${(err as Error).message}`);
      }
    }

    /* 3. pull */
    const byUid = new Map<string, EventRow>();
    for (const e of events) if (e.caldav_uid) byUid.set(e.caldav_uid, e);
    const seen = new Set<string>();
    const pulledKeys = new Set<string>();
    const inserts: Record<string, unknown>[] = [];
    const query = `<?xml version="1.0" encoding="utf-8"?><c:calendar-query ${NS}><d:prop><d:getetag/><c:calendar-data/></d:prop>` +
      `<c:filter><c:comp-filter name="VCALENDAR"><c:comp-filter name="VEVENT"><c:time-range start="${icsUtc(from)}" end="${icsUtc(to)}"/>` +
      `</c:comp-filter></c:comp-filter></c:filter></c:calendar-query>`;

    for (const [calUrl, key] of calByUrl) {
      let r: DavRes;
      try { r = await dav('REPORT', calUrl, query, { Depth: '1' }); } catch (err) { errors.push(`pull ${key}: ${(err as Error).message}`); continue; }
      if (r.status !== 207) { errors.push(`pull ${key} → ${r.status}`); continue; }
      pulledKeys.add(key);
      for (const res of responses(r.text)) {
        const ics = xmlText(first(res.props, 'calendar-data'));
        if (!ics.includes('BEGIN:VCALENDAR')) continue;
        const href = new URL(res.href, calUrl).href;
        const etag = xmlText(first(res.props, 'getetag')) || null;
        let instances: Instance[] = [];
        try { instances = eventsFromIcs(ics, from, to, tz); } catch (err) { errors.push(`parse ${href.split('/').pop()}: ${(err as Error).message}`); continue; }
        for (const inst of instances) {
          seen.add(inst.key);
          const row = {
            title: inst.title, start: inst.start.toISOString(), end: inst.end.toISOString(), all_day: inst.allDay,
            calendar: key, location: inst.location, notes: inst.notes, caldav_uid: inst.key, caldav_href: href, etag,
          };
          const ex = byUid.get(inst.key);
          if (!ex) { inserts.push({ user_id: userId, ...row }); byUid.set(inst.key, { id: '', updated_at: '', ...row }); continue; }
          if (!ex.id) continue; // duplicate within this run
          if (ex.etag === etag && ex.caldav_href === href && ex.calendar === key) continue; // unchanged
          const { error } = await db.from('events').update(row).eq('id', ex.id).eq('user_id', userId);
          if (error) errors.push(`update ${inst.title}: ${error.message}`); else updated++;
        }
      }
    }
    for (let i = 0; i < inserts.length; i += 500) {
      const chunk = inserts.slice(i, i + 500);
      const { error } = await db.from('events').insert(chunk);
      if (error) errors.push(`insert: ${error.message}`); else inserted += chunk.length;
    }

    // Removed in Apple Calendar → remove here (only for calendars that pulled cleanly, inside the window).
    const gone = events.filter((e) => e.id && e.caldav_uid && e.calendar && pulledKeys.has(e.calendar) && !seen.has(e.caldav_uid) &&
      !pushedIds.has(e.id) && e.start && new Date(e.start) >= from && new Date(e.start) <= to).map((e) => e.id);
    for (let i = 0; i < gone.length; i += 200) {
      const { error } = await db.from('events').delete().eq('user_id', userId).in('id', gone.slice(i, i + 200));
      if (error) errors.push(`delete: ${error.message}`); else deleted += Math.min(200, gone.length - i);
    }

    await db.from('settings').upsert({ user_id: userId, key: 'caldav.last_sync', value: new Date().toISOString() }, { onConflict: 'user_id,key' });

    return json({ ok: true, calendars: remote.length, pulled: inserted + updated, inserted, updated, pushed, deleted, errors });
  } catch (err) {
    console.error('caldav-sync', (err as Error).message);
    return json({ ok: false, error: (err as Error).message, pushed, pulled: inserted + updated, deleted, errors }, 502);
  }
});
