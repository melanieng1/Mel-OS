// Small iCalendar (RFC 5545) parser / serializer for caldav-sync.
// Handles: line folding, escaping, DTSTART/DTEND with TZID / UTC / floating / all-day, DURATION,
// RECURRENCE-ID overrides, EXDATE, and simple RRULEs (DAILY / WEEKLY+BYDAY / MONTHLY+BYMONTHDAY /
// YEARLY with INTERVAL, COUNT, UNTIL). Anything more exotic keeps only the first occurrence.
import { addDaysYmd, icsUtc, partsIn, validTz, ymdIn, zonedToUtc } from './dates.ts';

export interface Prop { name: string; params: Record<string, string>; value: string }
type Comp = Prop[];

export interface Instance {
  key: string; // UID, or UID#<recurrence id> for one occurrence of a repeating event
  uid: string;
  title: string;
  location: string | null;
  notes: string | null;
  start: Date;
  end: Date;
  allDay: boolean;
  readOnly: boolean; // repeating events are edited in Apple Calendar, not pushed from Mel OS
}

/* ---------------- lines ---------------- */

export function unfold(text: string): string[] {
  return text.replace(/\r\n|\r/g, '\n').replace(/\n[ \t]/g, '').split('\n').filter((l) => l.length);
}

/** Fold to 75 octets per line (RFC 5545 §3.1). */
export function fold(line: string): string {
  const enc = new TextEncoder();
  if (enc.encode(line).length <= 75) return line;
  const out: string[] = [];
  let cur = '';
  let bytes = 0;
  for (const ch of line) {
    const b = enc.encode(ch).length;
    const limit = out.length ? 74 : 75; // continuation lines start with a space
    if (bytes + b > limit) { out.push(cur); cur = ''; bytes = 0; }
    cur += ch;
    bytes += b;
  }
  out.push(cur);
  return out.join('\r\n ');
}

export function parseProp(line: string): Prop | null {
  // NAME;P1=a;P2="b:c":value — split at the first ':' outside quotes.
  let inQ = false;
  let i = 0;
  for (; i < line.length; i++) {
    const c = line[i];
    if (c === '"') inQ = !inQ;
    else if (c === ':' && !inQ) break;
  }
  if (i >= line.length) return null;
  const head = line.slice(0, i);
  const value = line.slice(i + 1);
  const parts = head.match(/(?:[^;"]|"[^"]*")+/g) || [];
  const name = (parts.shift() || '').toUpperCase();
  const params: Record<string, string> = {};
  for (const p of parts) {
    const eq = p.indexOf('=');
    if (eq > 0) params[p.slice(0, eq).toUpperCase()] = p.slice(eq + 1).replace(/^"|"$/g, '');
  }
  return { name, params, value };
}

export const unescapeText = (s: string) => s.replace(/\\([\\;,nN])/g, (_, c) => (c === 'n' || c === 'N' ? '\n' : c));
export const escapeText = (s: string) => s.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');

/** Top-level VEVENTs of a VCALENDAR (nested VALARMs are skipped). */
function vevents(ics: string): Comp[] {
  const out: Comp[] = [];
  const stack: string[] = [];
  let cur: Comp | null = null;
  for (const line of unfold(ics)) {
    const p = parseProp(line);
    if (!p) continue;
    if (p.name === 'BEGIN') {
      stack.push(p.value.toUpperCase());
      if (p.value.toUpperCase() === 'VEVENT' && stack.length === 2) cur = [];
      continue;
    }
    if (p.name === 'END') {
      const v = stack.pop();
      if (v === 'VEVENT' && stack.length === 1 && cur) { out.push(cur); cur = null; }
      continue;
    }
    if (cur && stack.length === 2) cur.push(p);
  }
  return out;
}

const get = (c: Comp, name: string) => c.find((p) => p.name === name);

/* ---------------- dates ---------------- */

interface When { date: Date; allDay: boolean; ymd: string; tz: string; h: number; mi: number; s: number }

function cleanTz(tzid: string | undefined, fallback: string): string {
  if (!tzid) return fallback;
  if (validTz(tzid)) return tzid;
  const m = tzid.match(/[A-Za-z]+\/[A-Za-z_+-]+(?:\/[A-Za-z_+-]+)?$/); // "/mozilla.org/.../America/Toronto"
  return m && validTz(m[0]) ? m[0] : fallback;
}

/** Parse one DATE or DATE-TIME value. */
export function parseWhen(value: string, params: Record<string, string>, homeTz: string): When | null {
  const v = value.trim();
  const d = v.match(/^(\d{4})(\d{2})(\d{2})$/);
  if (d || params.VALUE === 'DATE') {
    const m = d || v.match(/^(\d{4})(\d{2})(\d{2})/);
    if (!m) return null;
    const [y, mo, da] = [Number(m[1]), Number(m[2]), Number(m[3])];
    return { date: zonedToUtc(y, mo, da, 0, 0, 0, homeTz), allDay: true, ymd: `${m[1]}-${m[2]}-${m[3]}`, tz: homeTz, h: 0, mi: 0, s: 0 };
  }
  const t = v.match(/^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})(Z?)$/i);
  if (!t) return null;
  const n = t.slice(1, 7).map(Number);
  if (t[7]) {
    const date = new Date(Date.UTC(n[0], n[1] - 1, n[2], n[3], n[4], n[5]));
    const p = partsIn(date, homeTz);
    return { date, allDay: false, ymd: ymdIn(date, homeTz), tz: homeTz, h: p.h, mi: p.mi, s: p.s };
  }
  const tz = cleanTz(params.TZID, homeTz);
  const date = zonedToUtc(n[0], n[1], n[2], n[3], n[4], n[5], tz);
  return { date, allDay: false, ymd: `${t[1]}-${t[2]}-${t[3]}`, tz, h: n[3], mi: n[4], s: n[5] };
}

/** ISO 8601 duration (P1DT2H30M, PT45M, P1W) → milliseconds. */
export function parseDuration(s: string): number {
  const m = s.match(/^([+-])?P(?:(\d+)W)?(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/i);
  if (!m) return 0;
  const ms = ((Number(m[2] || 0) * 7 + Number(m[3] || 0)) * 86400 + Number(m[4] || 0) * 3600 + Number(m[5] || 0) * 60 + Number(m[6] || 0)) * 1000;
  return m[1] === '-' ? -ms : ms;
}

/** Stable id for one occurrence: YYYYMMDD for all-day, UTC stamp otherwise. */
const recKey = (w: { date: Date; allDay: boolean; ymd: string }) => (w.allDay ? w.ymd.replace(/-/g, '') : icsUtc(w.date));

/* ---------------- events ---------------- */

interface Parsed {
  uid: string; title: string; location: string | null; notes: string | null;
  start: When; end: Date; rrule: string | null; recurrence: When | null; exdates: Set<string>;
}

function parseEvent(c: Comp, homeTz: string): Parsed | null {
  const uid = get(c, 'UID')?.value;
  const ds = get(c, 'DTSTART');
  if (!uid || !ds) return null;
  const start = parseWhen(ds.value, ds.params, homeTz);
  if (!start) return null;
  let end: Date | null = null;
  const de = get(c, 'DTEND');
  if (de) end = parseWhen(de.value, de.params, homeTz)?.date || null;
  if (!end) {
    const du = get(c, 'DURATION');
    if (du) end = new Date(start.date.getTime() + parseDuration(du.value));
  }
  if (!end || end <= start.date) {
    const [ny, nm, nd] = addDaysYmd(start.ymd, 1).split('-').map(Number);
    end = start.allDay
      ? zonedToUtc(ny, nm, nd, 0, 0, 0, homeTz)
      : new Date(start.date.getTime() + (de || get(c, 'DURATION') ? 0 : 60 * 60 * 1000));
  }
  const rid = get(c, 'RECURRENCE-ID');
  const exdates = new Set<string>();
  for (const p of c.filter((x) => x.name === 'EXDATE')) {
    for (const v of p.value.split(',')) {
      const w = parseWhen(v, p.params, homeTz);
      if (w) exdates.add(recKey({ ...w, allDay: start.allDay }));
    }
  }
  const text = (n: string) => { const p = get(c, n); return p ? unescapeText(p.value).trim() || null : null; };
  return {
    uid, title: text('SUMMARY') || '(No title)', location: text('LOCATION'), notes: text('DESCRIPTION'),
    start, end, rrule: get(c, 'RRULE')?.value || null,
    recurrence: rid ? parseWhen(rid.value, rid.params, homeTz) : null, exdates,
  };
}

const WEEKDAYS = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'];

/** Occurrence starts (as When) of a simple RRULE within [from, to]. Returns null if unsupported. */
function expandRule(ev: Parsed, from: Date, to: Date, homeTz: string): When[] | null {
  const rule: Record<string, string> = {};
  for (const part of (ev.rrule || '').split(';')) { const [k, v] = part.split('='); if (k && v) rule[k.toUpperCase()] = v.toUpperCase(); }
  const freq = rule.FREQ;
  const supported = new Set(['FREQ', 'INTERVAL', 'COUNT', 'UNTIL', 'BYDAY', 'BYMONTHDAY', 'WKST', 'BYMONTH']);
  if (!['DAILY', 'WEEKLY', 'MONTHLY', 'YEARLY'].includes(freq) || Object.keys(rule).some((k) => !supported.has(k))) return null;
  if (rule.BYDAY && (freq !== 'WEEKLY' || /\d/.test(rule.BYDAY))) return null;
  if (rule.BYMONTHDAY && (freq !== 'MONTHLY' || !/^\d+$/.test(rule.BYMONTHDAY))) return null;
  if (rule.BYMONTH && (freq !== 'YEARLY' || Number(rule.BYMONTH) !== Number(ev.start.ymd.slice(5, 7)))) return null;

  const interval = Math.max(1, Number(rule.INTERVAL || 1));
  const count = rule.COUNT ? Number(rule.COUNT) : Infinity;
  const until = rule.UNTIL ? parseWhen(rule.UNTIL, rule.UNTIL.length === 8 ? { VALUE: 'DATE' } : {}, homeTz) : null;
  const untilMs = until ? (until.allDay ? until.date.getTime() + 86399999 : until.date.getTime()) : Infinity;
  const tz = ev.start.tz;
  const [y0, m0, d0] = ev.start.ymd.split('-').map(Number);
  const make = (ymd: string): When => {
    const [y, m, d] = ymd.split('-').map(Number);
    const date = zonedToUtc(y, m, d, ev.start.h, ev.start.mi, ev.start.s, ev.start.allDay ? homeTz : tz);
    return { ...ev.start, date, ymd };
  };
  const pad = (n: number) => String(n).padStart(2, '0');
  const daysIn = (y: number, m: number) => new Date(Date.UTC(y, m, 0)).getUTCDate();

  // Candidate dates in order, period by period.
  const periodDates = (k: number): string[] => {
    if (freq === 'DAILY') return [addDaysYmd(ev.start.ymd, k * interval)];
    if (freq === 'WEEKLY') {
      const weekStart = addDaysYmd(ev.start.ymd, -((new Date(Date.UTC(y0, m0 - 1, d0)).getUTCDay() + 6) % 7) + k * 7 * interval); // Monday
      const days = rule.BYDAY ? rule.BYDAY.split(',').map((d) => WEEKDAYS.indexOf(d)).filter((i) => i >= 0)
        : [new Date(Date.UTC(y0, m0 - 1, d0)).getUTCDay()];
      return days.map((dw) => addDaysYmd(weekStart, (dw + 6) % 7)).sort();
    }
    if (freq === 'MONTHLY') {
      const total = (m0 - 1) + k * interval;
      const y = y0 + Math.floor(total / 12);
      const m = (total % 12) + 1;
      const d = rule.BYMONTHDAY ? Number(rule.BYMONTHDAY) : d0;
      return d <= daysIn(y, m) ? [`${y}-${pad(m)}-${pad(d)}`] : [];
    }
    const y = y0 + k * interval; // YEARLY
    return d0 <= daysIn(y, m0) ? [`${y}-${pad(m0)}-${pad(d0)}`] : [];
  };

  // Without COUNT, skip straight to the periods near the window (old daily events stay cheap).
  let kStart = 0;
  if (count === Infinity) {
    const fromYmd = ymdIn(from, homeTz);
    const [fy, fm] = fromYmd.split('-').map(Number);
    const days = Math.floor((Date.parse(fromYmd) - Date.parse(ev.start.ymd)) / 86400000);
    const periods = freq === 'DAILY' ? days / interval : freq === 'WEEKLY' ? days / (7 * interval)
      : freq === 'MONTHLY' ? ((fy - y0) * 12 + (fm - m0)) / interval : (fy - y0) / interval;
    kStart = Math.max(0, Math.floor(periods) - 1);
  }

  const out: When[] = [];
  let n = 0;
  for (let k = kStart; k < kStart + 5000; k++) {
    let stop = false;
    for (const ymd of periodDates(k)) {
      if (ymd < ev.start.ymd) continue;
      const w = make(ymd);
      if (w.date.getTime() > untilMs || w.date > to) { stop = true; break; }
      n++;
      if (n > count) { stop = true; break; }
      if (!ev.exdates.has(recKey(w)) && w.date.getTime() + (ev.end.getTime() - ev.start.date.getTime()) > from.getTime()) out.push(w);
    }
    if (stop || out.length > 1000) break;
  }
  return out;
}

/**
 * All occurrences in one calendar resource (.ics) that overlap [from, to].
 * Works whether or not the server already expanded recurrences.
 */
export function eventsFromIcs(ics: string, from: Date, to: Date, homeTz: string): Instance[] {
  const parsed = vevents(ics).map((c) => parseEvent(c, homeTz)).filter((x): x is Parsed => !!x);
  const overrides = new Map<string, Parsed>();
  for (const p of parsed) if (p.recurrence) overrides.set(`${p.uid}#${recKey(p.recurrence)}`, p);
  const out: Instance[] = [];
  const used = new Set<string>();
  const inst = (p: Parsed, key: string, start: Date, end: Date, readOnly: boolean): Instance => ({
    key, uid: p.uid, title: p.title, location: p.location, notes: p.notes, start, end, allDay: p.start.allDay, readOnly,
  });

  for (const p of parsed.filter((x) => !x.recurrence)) {
    if (!p.rrule) { out.push(inst(p, p.uid, p.start.date, p.end, false)); continue; }
    const dur = p.end.getTime() - p.start.date.getTime();
    const starts = expandRule(p, from, to, homeTz);
    if (!starts) { out.push(inst(p, `${p.uid}#rrule`, p.start.date, p.end, true)); continue; }
    for (const w of starts) {
      const key = `${p.uid}#${recKey(w)}`;
      const ov = overrides.get(key);
      if (ov) { used.add(key); out.push(inst(ov, key, ov.start.date, ov.end, true)); }
      else out.push(inst(p, key, w.date, new Date(w.date.getTime() + dur), true));
    }
  }
  // Overrides with no master here (server-expanded results, or moved occurrences).
  for (const [key, ov] of overrides) {
    if (!used.has(key)) out.push(inst(ov, key, ov.start.date, ov.end, true));
  }
  return out.filter((e) => e.end > from && e.start < to);
}

/* ---------------- writing ---------------- */

export interface OutEvent { uid: string; title: string; start: Date; end: Date | null; allDay: boolean; location?: string | null; notes?: string | null; url?: string | null; repeat?: string | null; alertMinutes?: number | null }

function eventLines(ev: OutEvent, homeTz: string): string[] {
  const lines: string[] = [];
  if (ev.allDay) {
    const s = ymdIn(ev.start, homeTz);
    let e = ev.end ? ymdIn(ev.end, homeTz) : addDaysYmd(s, 1);
    if (e <= s) e = addDaysYmd(s, 1);
    lines.push(`DTSTART;VALUE=DATE:${s.replace(/-/g, '')}`, `DTEND;VALUE=DATE:${e.replace(/-/g, '')}`);
  } else {
    const end = ev.end && ev.end > ev.start ? ev.end : new Date(ev.start.getTime() + 3600000);
    lines.push(`DTSTART:${icsUtc(ev.start)}`, `DTEND:${icsUtc(end)}`);
  }
  lines.push(`SUMMARY:${escapeText(ev.title || '(No title)')}`);
  if (ev.location) lines.push(`LOCATION:${escapeText(ev.location)}`);
  if (ev.notes) lines.push(`DESCRIPTION:${escapeText(ev.notes)}`);
  if (ev.url) lines.push(`URL:${ev.url}`);
  const freq: Record<string, string> = { daily: 'DAILY', weekly: 'WEEKLY', monthly: 'MONTHLY', yearly: 'YEARLY' };
  if (ev.repeat && freq[ev.repeat]) lines.push(`RRULE:FREQ=${freq[ev.repeat]}`);
  const now = icsUtc(new Date());
  lines.push(`DTSTAMP:${now}`, `LAST-MODIFIED:${now}`);
  return lines;
}

/** A brand-new single-event calendar object. */
export function buildIcs(ev: OutEvent, homeTz: string): string {
  return [
    'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Mel OS//Mel OS//EN', 'CALSCALE:GREGORIAN',
    'BEGIN:VEVENT', `UID:${ev.uid}`, ...eventLines(ev, homeTz), 'SEQUENCE:0',
    ...(ev.alertMinutes != null ? ['BEGIN:VALARM', 'ACTION:DISPLAY', 'DESCRIPTION:Reminder', `TRIGGER:-PT${Math.max(0, ev.alertMinutes)}M`, 'END:VALARM'] : []),
    'END:VEVENT',
    'END:VCALENDAR',
  ].map(fold).join('\r\n') + '\r\n';
}

/**
 * Update the main VEVENT of an existing object in place (keeps alarms, attendees, etc.).
 * Returns null for repeating events (those are not edited from Mel OS).
 */
export function patchIcs(ics: string, ev: OutEvent, homeTz: string): string | null {
  const lines = unfold(ics);
  const replaced = new Set(['DTSTART', 'DTEND', 'DURATION', 'SUMMARY', 'LOCATION', 'DESCRIPTION', 'URL', 'DTSTAMP', 'LAST-MODIFIED', 'SEQUENCE']);
  const out: string[] = [];
  const stack: string[] = [];
  let inMain = false;
  let done = false;
  let seq = 0;
  let mainHasRecurrence = false;
  for (const line of lines) {
    const p = parseProp(line);
    if (p?.name === 'BEGIN') {
      stack.push(p.value.toUpperCase());
      if (!done && p.value.toUpperCase() === 'VEVENT' && stack.length === 2) inMain = true;
      out.push(line);
      continue;
    }
    if (p?.name === 'END') {
      const v = stack.pop();
      if (inMain && v === 'VEVENT' && stack.length === 1) {
        out.push(...eventLines(ev, homeTz), `SEQUENCE:${seq + 1}`);
        inMain = false;
        done = true;
      }
      out.push(line);
      continue;
    }
    if (inMain && stack.length === 2 && p) {
      if (p.name === 'RRULE' || p.name === 'RECURRENCE-ID') mainHasRecurrence = true;
      if (p.name === 'SEQUENCE') seq = Number(p.value) || 0;
      if (replaced.has(p.name)) continue;
    }
    out.push(line);
  }
  if (!done || mainHasRecurrence) return null;
  return out.map(fold).join('\r\n') + '\r\n';
}
