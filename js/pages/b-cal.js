// Calendar helpers shared by Calendar (and usable by Home): colours + event date maths.
import { iso, parseDate, addDays } from '../ui.js';

/** calendars.color holds a token name (violet|blue|pink|peach|mint|gold) or a hex colour (Apple Calendar sync). */
export const CAL_TOKENS = [['violet', 'Lavender'], ['blue', 'Sky'], ['pink', 'Rose'], ['peach', 'Apricot'], ['mint', 'Sage'], ['gold', 'Butter']];
const TOKENS = CAL_TOKENS.map(([k]) => k);

export function calColor(color) {
  const c = String(color || '').trim();
  if (TOKENS.includes(c)) return { bg: `var(--c-${c})`, ink: `var(--c-${c}-ink)`, dot: `var(--c-${c}-ink)` };
  if (/^#[0-9a-f]{3,8}$/i.test(c)) return { bg: `color-mix(in srgb, ${c} 22%, white)`, ink: `color-mix(in srgb, ${c} 75%, #1C1C22)`, dot: c };
  return { bg: 'var(--c-violet)', ink: 'var(--c-violet-ink)', dot: 'var(--c-violet-ink)' };
}

export const evStart = (e) => new Date(e.start);
export const evEnd = (e) => {
  if (e.end) return new Date(e.end);
  return new Date(+new Date(e.start) + (e.all_day ? 0 : 3600e3));
};

/** ISO dates an event covers. All-day: start..end inclusive. Timed: an end exactly at midnight does not count that day. */
export function evDays(e) {
  const s = parseDate(iso(evStart(e)));
  let end = evEnd(e);
  if (!e.all_day && +end > +evStart(e) && end.getHours() === 0 && end.getMinutes() === 0) end = new Date(+end - 1);
  const last = iso(end);
  const out = [];
  for (let d = s; iso(d) <= last && out.length < 62; d = addDays(d, 1)) out.push(iso(d));
  return out.length ? out : [iso(s)];
}

/** Local "YYYY-MM-DD" + "HH:MM" → ISO timestamp */
export const localTs = (date, time = '00:00') => new Date(`${date}T${time || '00:00'}`).toISOString();
export const hhmm = (d) => `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
export const fmtHM = (d) => d.toLocaleTimeString('en-CA', { hour: 'numeric', minute: d.getMinutes() ? '2-digit' : undefined }).replace(/\s?([ap])\.?m\.?/i, (_, p) => p.toLowerCase() + 'm');
