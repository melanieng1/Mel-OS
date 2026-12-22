// Date/time helpers. Edge Functions run in UTC, so "today" and wall-clock times are computed
// in the owner's timezone: secret MELOS_TIMEZONE (IANA name), default America/Toronto.

export const DEFAULT_TZ = 'America/Toronto';

export function homeTz(): string {
  const tz = (Deno.env.get('MELOS_TIMEZONE') || DEFAULT_TZ).trim();
  return validTz(tz) ? tz : 'UTC';
}

export function validTz(tz: string | undefined | null): boolean {
  if (!tz) return false;
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

const pad = (n: number, w = 2) => String(n).padStart(w, '0');

export const isYmd = (s: unknown): s is string => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s);

/** Wall-clock parts of an instant in a timezone. */
export function partsIn(date: Date, tz: string) {
  const f = new Intl.DateTimeFormat('en-US', {
    timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit', weekday: 'short',
  });
  const p: Record<string, string> = {};
  for (const x of f.formatToParts(date)) p[x.type] = x.value;
  return {
    y: Number(p.year), m: Number(p.month), d: Number(p.day),
    h: Number(p.hour) % 24, mi: Number(p.minute), s: Number(p.second), weekday: p.weekday,
  };
}

/** YYYY-MM-DD of an instant in a timezone. */
export function ymdIn(date: Date, tz: string): string {
  const p = partsIn(date, tz);
  return `${p.y}-${pad(p.m)}-${pad(p.d)}`;
}

/** HH:MM of an instant in a timezone. */
export function hmIn(date: Date, tz: string): string {
  const p = partsIn(date, tz);
  return `${pad(p.h)}:${pad(p.mi)}`;
}

export function todayIn(tz: string = homeTz()): string {
  return ymdIn(new Date(), tz);
}

/** Add days to a YYYY-MM-DD string (calendar arithmetic, no timezone involved). */
export function addDaysYmd(ymd: string, n: number): string {
  const [y, m, d] = ymd.split('-').map(Number);
  const t = new Date(Date.UTC(y, m - 1, d + n));
  return `${t.getUTCFullYear()}-${pad(t.getUTCMonth() + 1)}-${pad(t.getUTCDate())}`;
}

/** 0 = Sunday … 6 = Saturday for a YYYY-MM-DD string. */
export function dowYmd(ymd: string): number {
  const [y, m, d] = ymd.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

/** Minutes the timezone is ahead of UTC at an instant (e.g. -300 for Toronto in winter). */
export function tzOffsetMinutes(ts: number, tz: string): number {
  const p = partsIn(new Date(ts), tz);
  const asUtc = Date.UTC(p.y, p.m - 1, p.d, p.h, p.mi, p.s);
  return Math.round((asUtc - Math.floor(ts / 1000) * 1000) / 60000);
}

/** Convert a wall-clock time in a timezone to a UTC Date (handles DST). */
export function zonedToUtc(y: number, m: number, d: number, h: number, mi: number, s: number, tz: string): Date {
  const guess = Date.UTC(y, m - 1, d, h, mi, s);
  const off1 = tzOffsetMinutes(guess, tz);
  let ts = guess - off1 * 60000;
  const off2 = tzOffsetMinutes(ts, tz);
  if (off2 !== off1) ts = guess - off2 * 60000;
  return new Date(ts);
}

/** Parse "23:41", "11:41 pm", "7.30", or an ISO timestamp into "HH:MM" (in tz for ISO with offset). */
export function toHm(v: unknown, tz: string = homeTz()): string | null {
  if (v == null || v === '') return null;
  const s = String(v).trim();
  // ISO timestamp or "2026-12-18 23:41:00 -0500"
  if (/^\d{4}-\d{2}-\d{2}[T ]\d{1,2}:\d{2}/.test(s)) {
    const hasZone = /(Z|[+-]\d{2}:?\d{2})$/i.test(s);
    if (hasZone) {
      const d = new Date(s.replace(' ', 'T').replace(/ ([+-]\d{2}):?(\d{2})$/, '$1:$2'));
      if (!isNaN(d.getTime())) return hmIn(d, tz);
    }
    const m = s.match(/[T ](\d{1,2}):(\d{2})/);
    if (m) return `${pad(Number(m[1]) % 24)}:${m[2]}`;
  }
  const m = s.match(/^(\d{1,2})(?:[:.h](\d{2}))?\s*(am|pm|a\.m\.|p\.m\.)?$/i);
  if (m) {
    let h = Number(m[1]);
    const mi = Number(m[2] || 0);
    const ap = (m[3] || '').toLowerCase().replace(/\./g, '');
    if (ap === 'pm' && h < 12) h += 12;
    if (ap === 'am' && h === 12) h = 0;
    if (h > 23 || mi > 59) return null;
    return `${pad(h)}:${pad(mi)}`;
  }
  // "Dec 18, 2026 at 11:41 PM" (Shortcuts' default date format)
  const m2 = s.match(/(\d{1,2}):(\d{2})(?::\d{2})?\s*(am|pm)?/i);
  if (m2) return toHm(`${m2[1]}:${m2[2]}${m2[3] ? ' ' + m2[3] : ''}`, tz);
  return null;
}

/** "HH:MM" → minutes since midnight. */
export function hmToMinutes(hm: string): number {
  const [h, m] = hm.split(':').map(Number);
  return h * 60 + m;
}

/** Format a Date as an iCalendar UTC stamp: 20261219T140000Z. */
export function icsUtc(d: Date): string {
  return `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}T${pad(d.getUTCHours())}${pad(d.getUTCMinutes())}${pad(d.getUTCSeconds())}Z`;
}
