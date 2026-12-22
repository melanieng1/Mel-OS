// trip-share: PUBLIC read-only itinerary for one shared trip.
// GET ?token=<trips.share_token>. No login. Works only while trips.share_enabled = true,
// so turning sharing off (or changing the token) revokes the link immediately.
// Returns exactly:
//   { trip: { name, start_date, end_date, cities, lessons? },
//     days: [ { date, stops: [ { name, category, city, time, score?, tips?, notes?, photos? } ] } ] }
// score / tips / photos / notes (+ trip lessons) are included only when share_options has that toggle
// set to true. Never returns ids, user_id or anything from other tables.
import { errorJson, json, preflight } from '../_shared/cors.ts';
import { adminClient } from '../_shared/auth.ts';

interface Place {
  id: string; name: string | null; category: string | null; city: string | null; score: number | null;
  tips: string | null; notes: string | null; photos: string[] | null;
}
interface Visit { place_id: string | null; date: string | null; time: string | null; notes: string | null }

const notFound = () => errorJson('This itinerary is not shared (the link may have been turned off).', 404);

/** Photos stored in the private 'receipts' bucket get a short-lived signed URL; http(s) URLs pass through. */
async function photoUrls(paths: string[] | null, userId: string): Promise<string[]> {
  const out: string[] = [];
  for (const p of (paths || []).slice(0, 12)) {
    if (typeof p !== 'string' || !p) continue;
    if (/^https:\/\//i.test(p)) { out.push(p); continue; }
    const path = p.replace(/^receipts\//, '');
    if (!path.startsWith(`${userId}/`)) continue; // only the trip owner's own files
    const { data } = await adminClient().storage.from('receipts').createSignedUrl(path, 60 * 60 * 24);
    if (data?.signedUrl) out.push(data.signedUrl);
  }
  return out;
}

Deno.serve(async (req) => {
  const pre = preflight(req);
  if (pre) return pre;
  if (req.method !== 'GET') return errorJson('Method not allowed', 405);

  const token = new URL(req.url).searchParams.get('token') || '';
  if (!/^[A-Za-z0-9_-]{16,128}$/.test(token)) return notFound();

  const db = adminClient();
  const { data: trip, error } = await db.from('trips')
    .select('id,user_id,name,start_date,end_date,cities,lessons,share_options')
    .eq('share_token', token)
    .eq('share_enabled', true)
    .maybeSingle();
  if (error) { console.error('trip-share', error.message); return errorJson('Something went wrong', 500); }
  if (!trip) return notFound();

  const opts = (trip.share_options && typeof trip.share_options === 'object' ? trip.share_options : {}) as Record<string, unknown>;
  const show = { scores: opts.scores === true, tips: opts.tips === true, photos: opts.photos === true, notes: opts.notes === true };

  const { data: visits } = await db.from('visits')
    .select('place_id,date,time,notes')
    .eq('user_id', trip.user_id)
    .eq('trip_id', trip.id);
  const placeIds = [...new Set(((visits || []) as Visit[]).map((v) => v.place_id).filter((x): x is string => !!x))];
  const places = new Map<string, Place>();
  if (placeIds.length) {
    const { data } = await db.from('places')
      .select('id,name,category,city,score,tips,notes,photos')
      .eq('user_id', trip.user_id)
      .in('id', placeIds);
    for (const p of (data || []) as Place[]) places.set(p.id, p);
  }

  // Group by date (undated stops last), each day in time order.
  const byDate = new Map<string, Record<string, unknown>[]>();
  const sorted = ((visits || []) as Visit[])
    .filter((v) => v.place_id && places.has(v.place_id))
    .sort((a, b) => (a.date || '9999').localeCompare(b.date || '9999') || (a.time || '99:99').localeCompare(b.time || '99:99'));
  for (const v of sorted) {
    const p = places.get(v.place_id as string) as Place;
    const stop: Record<string, unknown> = { name: p.name, category: p.category, city: p.city, time: v.time || null };
    if (show.scores && p.score != null) stop.score = p.score;
    if (show.tips && p.tips) stop.tips = p.tips;
    if (show.notes) { const n = [v.notes, p.notes].filter(Boolean).join('\n\n'); if (n) stop.notes = n; }
    if (show.photos) { const ph = await photoUrls(p.photos, trip.user_id); if (ph.length) stop.photos = ph; }
    const key = v.date || '';
    if (!byDate.has(key)) byDate.set(key, []);
    byDate.get(key)!.push(stop);
  }

  const outTrip: Record<string, unknown> = {
    name: trip.name, start_date: trip.start_date, end_date: trip.end_date, cities: trip.cities || [],
  };
  if (show.notes && trip.lessons) outTrip.lessons = trip.lessons;

  return json(
    { trip: outTrip, days: [...byDate.entries()].map(([date, stops]) => ({ date: date || null, stops })) },
    200,
    { 'X-Robots-Tag': 'noindex' }, // no-store (from json()) so revoking takes effect at once
  );
});
