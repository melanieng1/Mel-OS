// Mel OS · Travel ranking (Beli-style): sentiment band + pairwise "which did you prefer?" binary insertion → 0–10 score.
import { html, esc, thumb, toast, today, lucide } from '../ui.js';
import { PLACE_CATEGORIES } from '../schema.js';

export const BANDS = { loved: [6.7, 10], fine: [3.4, 6.6], not: [0, 3.3] };
export const SENTIMENTS = [['loved', 'I loved it', '#7482CC'], ['fine', 'It was fine', '#C3CCEE'], ['not', 'Not for me', '#EFC0D2']];
export const catLabel = (c) => (PLACE_CATEGORIES.find((x) => x[0] === c) || [c, c || 'Place'])[1];
export const PLACE_ICON = { restaurant: 'utensils', cafe: 'coffee', bar: 'wine', sightseeing: 'landmark', stay: 'bed', activity: 'ticket', shopping: 'shopping-bag' };
/** Lucide icon for a place category (map-pin when unknown). */
export const catIcon = (c, s = 13) => lucide(PLACE_ICON[c] || 'map-pin', s);
export const catSingular = (c) => ({ restaurant: 'restaurant', cafe: 'café', bar: 'bar', sightseeing: 'sight', stay: 'stay', activity: 'activity', shopping: 'shop' }[c] || 'place');
export const fmtScore = (s) => (s == null ? '–' : Number(s).toFixed(1));
export function scoreColor(s) {
  if (s == null) return '#C3CCEE';
  if (s >= 8.5) return '#5F6DC2'; if (s >= 6.7) return '#8E9BDB'; if (s >= 5) return '#A8B4E6'; if (s >= 3.4) return '#C6B9E8'; return '#EBA9C2';
}
export const sentimentOf = (score) => (score == null ? null : score >= 6.7 ? 'loved' : score >= 3.4 ? 'fine' : 'not');

/** Score for position i (0 = best) of n items in a band. */
export function bandScore(sentiment, i, n) {
  const [lo, hi] = BANDS[sentiment] || BANDS.fine;
  return Math.round((lo + ((hi - lo) * (n - i)) / (n + 1)) * 10) / 10;
}

/**
 * Given every been place of one category (each with sentiment + score), and an optional placement
 * { id, sentiment, index } for one place, return [{id, score, rank, sentiment}] for the whole category.
 */
export function rescoreCategory(places, placement = null) {
  const bands = { loved: [], fine: [], not: [] };
  for (const p of places) {
    if (placement && p.id === placement.id) continue;
    const s = BANDS[p.sentiment] ? p.sentiment : sentimentOf(p.score) || 'fine';
    bands[s].push(p);
  }
  for (const k of Object.keys(bands)) bands[k].sort((a, b) => (b.score ?? 0) - (a.score ?? 0));
  if (placement) {
    const arr = bands[placement.sentiment];
    arr.splice(Math.max(0, Math.min(arr.length, placement.index)), 0, { id: placement.id });
  }
  const out = [];
  for (const k of ['loved', 'fine', 'not']) bands[k].forEach((p, i, arr) => out.push({ id: p.id, sentiment: k, score: bandScore(k, i, arr.length) }));
  out.sort((a, b) => b.score - a.score);
  out.forEach((o, i) => { o.rank = i + 1; });
  return out;
}

/* ---------- interactive flow ---------- */
function sheet() {
  const ov = document.createElement('div');
  ov.className = 'overlay d-sheet-ov';
  ov.innerHTML = '<div class="modal d-rankflow"></div>';
  document.body.appendChild(ov);
  const box = ov.querySelector('.d-rankflow');
  return { ov, box, close: () => ov.remove() };
}
const placeCard = (p, act) => html`<button type="button" class="d-cmp" data-pick="${act}">
  ${thumb((p.photos || [])[0], p.name, 'width:100%;aspect-ratio:4/3')}
  <span class="d-cmp-name">${p.name}</span>
  <span class="muted small">${[p.city, catLabel(p.category)].filter(Boolean).join(' · ')}</span>
  ${act === 'old' && p.score != null ? html`<span class="score">${fmtScore(p.score)}</span>` : ''}
</button>`;

/**
 * Run "How was it?" → comparisons → save. Resolves true when saved.
 * opts: { markBeen: add a visit today if the place has none }
 */
export function rankFlow(db, place, { markBeen = false } = {}) {
  return new Promise((resolve) => {
    const { ov, box, close } = sheet();
    let done = false;
    const finish = (v) => { close(); if (!done) { done = true; resolve(v); } };
    ov.addEventListener('click', (e) => { if (e.target === ov || e.target.closest('[data-x]')) finish(false); });
    const onKey = (e) => { if (e.key === 'Escape') { document.removeEventListener('keydown', onKey); finish(false); } };
    document.addEventListener('keydown', onKey);
    const head = (title, sub = '') => html`<div class="spread"><div><h3>${title}</h3>${sub ? html`<p class="muted small mt-8">${sub}</p>` : ''}</div><button type="button" class="btn btn-ghost icon-btn" data-x aria-label="Close">✕</button></div>`;

    // Step 1: sentiment
    box.innerHTML = String(html`${head('How was it?', `${place.name}${place.city ? ' · ' + place.city : ''}`)}
      <div class="d-sent">${SENTIMENTS.map(([k, l, c]) => html`<button type="button" class="d-sent-btn" data-sent="${k}"><span class="d-sent-dot" style="background:${c}"></span>${l}</button>`)}</div>`);
    box.addEventListener('click', async function step1(e) {
      const b = e.target.closest('[data-sent]'); if (!b) return;
      box.removeEventListener('click', step1);
      const sentiment = b.dataset.sent;
      const all = (await db.list('places', { where: { category: place.category, status: 'been' } })).filter((p) => p.id !== place.id);
      const band = all.filter((p) => (BANDS[p.sentiment] ? p.sentiment : sentimentOf(p.score)) === sentiment).sort((a, b2) => (b2.score ?? 0) - (a.score ?? 0));
      let lo = 0, hi = band.length, asked = 0;
      const total = Math.ceil(Math.log2(band.length + 1));
      const ask = () => {
        if (lo >= hi) return save(lo);
        const mid = Math.floor((lo + hi) / 2);
        asked++;
        box.innerHTML = String(html`${head('Which did you prefer?', `Comparing ${catLabel(place.category).toLowerCase()} · ${asked} of ~${Math.max(total, asked)}`)}
          <div class="d-cmp-row">${placeCard(place, 'new')}<span class="d-or">or</span>${placeCard(band[mid], 'old')}</div>
          <div class="row" style="justify-content:center"><button type="button" class="btn btn-ghost btn-sm" data-pick="tie">Too tough to call</button><button type="button" class="btn btn-ghost btn-sm" data-pick="skip">Skip the rest</button></div>`);
        box.onclick = (ev) => {
          const pk = ev.target.closest('[data-pick]'); if (!pk) return;
          box.onclick = null;
          const v = pk.dataset.pick;
          if (v === 'new') hi = mid; else if (v === 'old') lo = mid + 1; else { lo = hi = v === 'tie' ? mid + 1 : Math.floor((lo + hi) / 2); }
          ask();
        };
      };
      const save = async (index) => {
        box.innerHTML = String(html`${head('Saving…')}`);
        const res = rescoreCategory(all, { id: place.id, sentiment, index });
        const byId = Object.fromEntries(all.map((p) => [p.id, p]));
        for (const r of res) {
          if (r.id === place.id) continue;
          const o = byId[r.id];
          if (o.score !== r.score || o.rank !== r.rank || o.sentiment !== r.sentiment) await db.update('places', r.id, { score: r.score, rank: r.rank, sentiment: r.sentiment });
        }
        const me = res.find((r) => r.id === place.id);
        await db.update('places', place.id, { status: 'been', sentiment, score: me.score, rank: me.rank });
        if (markBeen) {
          const v = await db.find('visits', { place_id: place.id });
          if (!v) await db.insert('visits', { place_id: place.id, date: today(), time: null, notes: null, trip_id: place.trip_id || null });
        }
        box.innerHTML = String(html`${head('Ranked')}
          <div class="d-result"><span class="d-bigscore" style="--sc:${scoreColor(me.score)}">${fmtScore(me.score)}</span>
          <p class="ink2">#${me.rank} of ${res.length} ${catLabel(place.category).toLowerCase()} you've been to</p></div>
          <div class="actions"><button type="button" class="btn btn-primary" data-x>Done</button></div>`);
        done = true; resolve(true);
      };
      ask();
    });
  });
}

/** Text/clipboard helper shared by travel views. */
export async function copyText(text, msg = 'Copied') {
  try { await navigator.clipboard.writeText(text); toast(msg); }
  catch {
    const ta = document.createElement('textarea'); ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0';
    document.body.appendChild(ta); ta.select();
    try { document.execCommand('copy'); toast(msg); } catch { toast('Could not copy'); }
    ta.remove();
  }
}
export { esc };
