// Expense helpers: quick-add parser, category guesser, Notion CSV parser.
import { iso, addDays, MONTHS, pad } from '../ui.js';
import { EXPENSE_CATEGORIES } from '../schema.js';

const RX = (words) => new RegExp(`(^|[^a-z])(${words})([^a-z]|$)`, 'i');
const CAT_RULES = [
  ['Food', RX('uber ?eats|doordash|skip the dishes')],
  ['Travel', RX('flights?|hotels?|airbnb|airlines?|air canada|porter|westjet|via rail|train|trip|luggage|expedia|booking\\.com|ryokan|hostel|shinkansen|jr pass')],
  ['Entertainment', RX('movies?|cinema|concerts?|paint night|tickets?|show|theatre|theater|museum|gallery|karaoke|game|netflix|spotify|pottery|bowling|class|festival|ago|tiff')],
  ['Shopping', RX('sephora|uniqlo|amazon|zara|aritzia|h&m|muji|indigo|simons|clothes|shoes|sneakers|skincare|makeup|ikea|best buy|apple store|winners|lululemon|shopping|haul')],
  ['Bills & Logistics', RX('phone|rent|hydro|insurance|internet|bills?|ttc|presto|uber|lyft|parking|gas|laundry|fido|rogers|bell|telus|icloud|bank fee|utilities|figma')],
  ['Food', RX('caf[eé]|coffee|restaurant|lunch|dinner|brunch|breakfast|groceries|grocery|ramen|sushi|pizza|bakery|matcha|latte|tea|boba|bubble tea|loblaws|t&t|metro|starbucks|tim hortons|food|snacks?|drinks|bar|pub|izakaya|pho|thai|burger|tacos?')],
];
export function guessCategory(...texts) {
  for (const t of texts) {
    if (!t) continue;
    const hit = CAT_RULES.find(([, re]) => re.test(t));
    if (hit) return hit[0];
  }
  return 'Miscellaneous';
}
export function normCategory(c, ...fallbackTexts) {
  const s = String(c || '').trim().toLowerCase();
  if (s) {
    const exact = EXPENSE_CATEGORIES.find((x) => x.toLowerCase() === s);
    if (exact) return exact;
    if (/bill|logist|util/.test(s)) return 'Bills & Logistics';
    if (/misc/.test(s)) return 'Miscellaneous';
    const part = EXPENSE_CATEGORIES.find((x) => s.includes(x.toLowerCase()) || x.toLowerCase().includes(s));
    if (part) return part;
  }
  return guessCategory(...fallbackTexts);
}

const LOC_WORDS = /^(caf[eé]|coffee|bar|restaurant|kitchen|bakery|market|store|shop|mall|centre|center|gallery|studio|hotel|pub|bistro|diner|izakaya|house|club|arena|theatre|theater|cinema|station|airport|salon|spa|lounge|eatery|tea|roasters)$/i;
const BRANDS = ['uber eats', 'sephora', 'uniqlo', 'amazon', 'ikea', 'loblaws', 'costco', 'starbucks', 'indigo', 'muji', 'zara', 'aritzia', 'shoppers', 'best buy', 'winners', 'lululemon', 'uber', 'lyft', 'netflix', 'spotify', 'presto', 'fido', 'rogers'];
const BANK_WORDS = { rbc: 'RBC', td: 'TD', amex: 'Amex', scotia: 'Scotia', cibc: 'CIBC', bmo: 'BMO', visa: 'Visa', mastercard: 'Mastercard', mc: 'Mastercard', debit: 'Debit', cash: 'Cash', tangerine: 'Tangerine', wealthsimple: 'Wealthsimple' };
const DOWS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
const titleWords = (s) => s.split(' ').map((w) => (w.length <= 2 && /^(of|on|at|in|the|de|la)$/i.test(w) ? w.toLowerCase() : w.charAt(0).toUpperCase() + w.slice(1))).join(' ');
const sentence = (s) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : s);

/**
 * parseQuick("28 paint night evana cafe rbc", { cards, locations })
 * → { amount, name, location, category, card, date }
 */
export function parseQuick(text, { cards = [], locations = [] } = {}) {
  let toks = String(text || '').trim().split(/\s+/).filter(Boolean);
  const out = { amount: null, name: '', location: '', category: '', card: '', date: iso(new Date()) };
  // amount
  const ai = toks.findIndex((t) => /^(ca)?\$?\d+(?:[.,]\d{1,2})?\$?$/i.test(t));
  if (ai >= 0) { out.amount = Number(toks[ai].replace(/[^\d.,]/g, '').replace(',', '.')); toks.splice(ai, 1); }
  // date words
  toks = toks.filter((t) => {
    const l = t.toLowerCase();
    if (l === 'today') return false;
    if (l === 'yesterday') { out.date = iso(addDays(new Date(), -1)); return false; }
    if (/^\d{4}-\d{2}-\d{2}$/.test(l)) { out.date = l; return false; }
    const di = DOWS.findIndex((d) => l === d || l === d + 's');
    if (di >= 0) { const now = new Date(); let back = (now.getDay() - di + 7) % 7; if (back === 0) back = 7; out.date = iso(addDays(now, -back)); return false; }
    return true;
  });
  // card: check from the end, 2-word then 1-word
  const aliases = [];
  for (const c of cards) {
    const lc = c.toLowerCase(); aliases.push([lc, c]);
    const first = lc.split(/\s+/)[0]; if (first.length >= 2) aliases.push([first, c]);
  }
  const findCard = () => {
    for (let i = toks.length - 1; i >= 0; i--) {
      for (const n of [2, 1]) {
        if (i - n + 1 < 0) continue;
        const phrase = toks.slice(i - n + 1, i + 1).join(' ').toLowerCase();
        const hit = aliases.find(([a]) => a === phrase);
        if (hit) { toks.splice(i - n + 1, n); return hit[1]; }
        if (n === 1 && BANK_WORDS[phrase] && i === toks.length - 1) { toks.splice(i, 1); return BANK_WORDS[phrase]; }
      }
    }
    return '';
  };
  out.card = findCard();
  // name / location
  let nameT = toks, locT = [];
  const atI = toks.findIndex((t, i) => i > 0 && (t.toLowerCase() === 'at' || t === '@'));
  const rest = toks.join(' ').toLowerCase();
  const known = locations.filter(Boolean).map((l) => [l.toLowerCase(), l]).filter(([l]) => RX(l.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).test(rest)).sort((a, b) => b[0].length - a[0].length)[0];
  if (atI > 0) { nameT = toks.slice(0, atI); locT = toks.slice(atI + 1); }
  else if (known) {
    const words = known[0].split(/\s+/).length;
    for (let i = 0; i + words <= toks.length; i++) {
      if (toks.slice(i, i + words).join(' ').toLowerCase() === known[0]) { nameT = [...toks.slice(0, i), ...toks.slice(i + words)]; locT = []; out.location = known[1]; break; }
    }
  } else {
    const bi = BRANDS.map((b) => [b, rest.indexOf(b)]).find(([b, i]) => i >= 0 && RX(b).test(rest));
    const k = toks.map((t) => LOC_WORDS.test(t)).lastIndexOf(true);
    if (bi) {
      const words = bi[0].split(' ').length;
      const i = toks.findIndex((t, j) => toks.slice(j, j + words).join(' ').toLowerCase() === bi[0]);
      if (i >= 0) { locT = toks.slice(i, i + words); nameT = [...toks.slice(0, i), ...toks.slice(i + words)]; }
    } else if (k >= 1) {
      const start = k - 1 >= 1 ? k - 1 : k;
      locT = toks.slice(start, k + 1); nameT = [...toks.slice(0, start), ...toks.slice(k + 1)];
    }
  }
  if (!out.location) out.location = titleWords(locT.join(' '));
  out.name = sentence(nameT.join(' ')) || out.location;
  out.category = guessCategory(out.name, out.location);
  return out;
}

/* ---------- CSV ---------- */
export function parseCSV(text) {
  text = String(text || '').replace(/^﻿/, '');
  const rows = []; let row = [], f = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"') { if (text[i + 1] === '"') { f += '"'; i++; } else q = false; } else f += c;
    } else if (c === '"') q = true;
    else if (c === ',') { row.push(f); f = ''; }
    else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; row.push(f); rows.push(row); row = []; f = ''; }
    else f += c;
  }
  if (f !== '' || row.length) { row.push(f); rows.push(row); }
  return rows.filter((r) => r.some((x) => x.trim() !== ''));
}
export function parseAmount(s) {
  if (s == null) return null;
  const neg = /^\s*\(.*\)\s*$/.test(s) || /^\s*-/.test(s);
  const n = Number(String(s).replace(/[^\d.]/g, ''));
  return Number.isFinite(n) && String(s).match(/\d/) ? (neg ? -n : n) : null;
}
export function parseAnyDate(s) {
  s = String(s || '').trim(); if (!s) return null;
  let m = s.match(/(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (m) return `${m[1]}-${pad(+m[2])}-${pad(+m[3])}`;
  m = s.match(/(\d{1,2})\/(\d{1,2})\/(\d{2,4})/);
  if (m) {
    let [a, b, y] = [+m[1], +m[2], +m[3]]; if (y < 100) y += 2000;
    const [mo, d] = a > 12 ? [b, a] : [a, b]; // MM/DD/YYYY (Notion), fall back to DD/MM when first > 12
    return `${y}-${pad(mo)}-${pad(d)}`;
  }
  m = s.match(/([A-Za-z]{3,})\.?\s+(\d{1,2})(?:st|nd|rd|th)?,?\s+(\d{4})/);
  if (m) { const mi = MONTHS.findIndex((x) => x.toLowerCase().startsWith(m[1].slice(0, 3).toLowerCase())); if (mi >= 0) return `${m[3]}-${pad(mi + 1)}-${pad(+m[2])}`; }
  m = s.match(/(\d{1,2})\s+([A-Za-z]{3,})\.?,?\s+(\d{4})/);
  if (m) { const mi = MONTHS.findIndex((x) => x.toLowerCase().startsWith(m[2].slice(0, 3).toLowerCase())); if (mi >= 0) return `${m[3]}-${pad(mi + 1)}-${pad(+m[1])}`; }
  const d = new Date(s); return Number.isNaN(+d) ? null : iso(d);
}
const COLS = [
  ['date', /date|when|day/i], ['name', /^(name|title|expense|item|description|what)$/i], ['location', /location|place|store|merchant|where|vendor/i],
  ['category', /categor|type|tag/i], ['amount', /amount|price|cost|total|cad|\$|spent/i], ['card', /card|payment|method|account|paid/i], ['notes', /note|comment|memo|detail/i],
];
/** Map a Notion CSV export to expense rows. Returns { headers, map: {field: colIndex}, rows: [{...expense, _dup, _bad}] } */
export function mapNotionCSV(text, existing = []) {
  const grid = parseCSV(text);
  if (!grid.length) return { headers: [], map: {}, rows: [] };
  const headers = grid[0].map((h) => h.trim());
  const map = {};
  for (const [f, re] of COLS) { const i = headers.findIndex((h, j) => re.test(h) && !Object.values(map).includes(j)); if (i >= 0) map[f] = i; }
  if (map.name == null) { const i = headers.findIndex((_, j) => !Object.values(map).includes(j)); if (i >= 0) map.name = i; }
  const key = (r) => `${r.date}|${String(r.name || '').trim().toLowerCase()}|${Number(r.amount || 0).toFixed(2)}`;
  const seen = new Set(existing.map(key));
  const rows = grid.slice(1).map((cells) => {
    const g = (f) => (map[f] != null ? (cells[map[f]] || '').trim() : '');
    const r = {
      date: parseAnyDate(g('date')), name: g('name'), location: g('location') || null, amount: parseAmount(g('amount')),
      card: g('card') || null, notes: g('notes') || null,
    };
    r.category = normCategory(g('category'), r.name, r.location);
    r._bad = !r.date || r.amount == null || !r.name;
    r._dup = !r._bad && seen.has(key(r));
    if (!r._bad && !r._dup) seen.add(key(r));
    return r;
  });
  return { headers, map, rows };
}
