// Public, read-only trip itinerary page (share.html#<token>). No login, no store.js.
// Fetches the trip through the `trip-share` Edge Function, which only returns the fields the owner toggled on.
import { html, render, orb } from './ui.js';
import { shareDoc } from './pages/d-share-view.js';

const el = document.getElementById('share');
const cfg = window.MELOS_CONFIG || {};
const msg = (title, body) => render(el, html`<div class="card share-msg">
  <div class="row">${orb('pearl', 22)}<b>Mel OS</b></div>
  <h1 class="page-title">${title}</h1><p class="muted">${body}</p></div>`);

async function load() {
  const token = decodeURIComponent(location.hash.replace(/^#\/?/, '')).trim();
  if (!cfg.supabaseUrl || !cfg.supabaseAnonKey) return msg('Sharing is not set up yet', 'Shared itineraries need the Mel OS Supabase backend. This copy of the app is running in local demo mode.');
  if (!/^[A-Za-z0-9_-]{16,}$/.test(token)) return msg('This link is no longer active', 'The link looks incomplete. Ask for a fresh one.');
  try {
    const res = await fetch(`${cfg.supabaseUrl.replace(/\/$/, '')}/functions/v1/trip-share?token=${encodeURIComponent(token)}`, {
      headers: { apikey: cfg.supabaseAnonKey, Authorization: `Bearer ${cfg.supabaseAnonKey}` },
    });
    if (!res.ok) return msg('This link is no longer active', 'The owner may have turned sharing off or made a new link.');
    const data = await res.json();
    if (!data || !data.trip) return msg('This link is no longer active', 'The owner may have turned sharing off or made a new link.');
    document.title = `${data.trip.name} · Shared trip`;
    render(el, shareDoc(data));
  } catch (e) {
    msg('Could not load this trip', 'Check your connection and try again.');
  }
}
window.addEventListener('hashchange', load);
load();
