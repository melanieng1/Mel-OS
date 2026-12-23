// App shell: auth gate, sidebar, mobile tab bar, hash router, global search, seeding.
import { db, auth, MODE, LS } from './store.js';
import { html, render, on, orb, icon, lucide, esc, toast, modal, raw } from './ui.js';
import { openCapture } from './capture.js';
import { watchMedia } from './media.js';
import { dragSort } from './drag-sort.js';

// Sidebar: [section label or '' for none, [[slug, label, lucide icon]]]. The last group is pinned to the bottom.
export const NAV = [
  ['', [['home', 'Home', 'house']]],
  ['Productivity', [['thought-dump', 'Thought Dump', 'brain'], ['todos', 'To-Dos', 'square-check'], ['projects', 'Projects', 'folder-kanban'],
    ['calendar', 'Calendar', 'calendar'], ['goals', 'Goals', 'target'], ['people', 'People', 'users']]],
  ['Self-care', [['habits', 'Habits', 'flame'], ['journal', 'Journal', 'notebook-pen'], ['health', 'Health', 'heart-pulse'],
    ['cycle', 'Cycle', 'moon'], ['workouts', 'Workouts', 'dumbbell'], ['recipes', 'Recipes', 'chef-hat']]],
  ['Lifestyle', [['expenses', 'Expenses', 'wallet'], ['learning', 'Learning', 'graduation-cap'], ['travel', 'Travel', 'plane'], ['wishlist', 'Wishlist', 'gift']]],
  ['', [['wrapped', 'Yearly Wrapped', 'sparkles'], ['account', 'Account', 'user']]],
];
const SLUGS = NAV.flatMap(([, items]) => items.map(([s]) => s));

/* Her own sidebar order: drag tabs within or between sections. Saved to the account as settings key `nav_order`
   (one list of slugs per NAV group), cached on the device so the sidebar paints in her order straight away. */
const NAV_KEY = 'melos:nav_order';
let navOrder = null;
try { navOrder = JSON.parse(LS.getItem(NAV_KEY) || 'null'); } catch {}
function navGroups() {
  if (!Array.isArray(navOrder)) return NAV;
  const byslug = Object.fromEntries(NAV.flatMap(([, items]) => items.map((it) => [it[0], it])));
  const seen = new Set();
  const groups = NAV.map(([label], gi) => [label, (navOrder[gi] || []).filter((s) => byslug[s] && !seen.has(s) && seen.add(s)).map((s) => byslug[s])]);
  NAV.forEach(([, items], gi) => items.forEach((it) => { if (!seen.has(it[0])) groups[gi][1].push(it); })); // new tabs keep their default section
  return groups;
}
async function loadNavOrder() {
  const saved = await db.setting('nav_order', null).catch(() => undefined);
  if (saved === undefined) return; // offline: keep the cached order
  navOrder = Array.isArray(saved) ? saved : null;
  if (navOrder) LS.setItem(NAV_KEY, JSON.stringify(navOrder)); else LS.removeItem(NAV_KEY);
}
let stopNavDrag = null;
function wireNavDrag() {
  stopNavDrag?.();
  const side = document.getElementById('sidebar');
  if (!side) return;
  stopNavDrag = dragSort(side, {
    item: '.nav a', zone: '.nav-group', scroller: side,
    onDrop: () => {
      const before = navOrder;
      navOrder = [...side.querySelectorAll('.nav-group')].map((g) => [...g.querySelectorAll('a[data-slug]')].map((a) => a.dataset.slug));
      LS.setItem(NAV_KEY, JSON.stringify(navOrder));
      db.setSetting('nav_order', navOrder).catch(() => toast('Couldn’t save the sidebar order'));
      toast('Sidebar updated', 5000, { label: 'Undo', onClick: () => {
        navOrder = before;
        if (before) LS.setItem(NAV_KEY, JSON.stringify(before)); else LS.removeItem(NAV_KEY);
        db.setSetting('nav_order', before).catch(() => {});
        redrawSidebar();
      } });
    },
  });
}
function redrawSidebar() {
  const side = document.getElementById('sidebar'); if (!side) return;
  const open = side.classList.contains('open'); const top = side.scrollTop;
  const tmp = document.createElement('div'); tmp.innerHTML = String(shell(routeSlug));
  side.replaceWith(tmp.querySelector('#sidebar'));
  const fresh = document.getElementById('sidebar'); fresh.classList.toggle('open', open); fresh.scrollTop = top;
  wireNavDrag();
}
const app = document.getElementById('app');

function parseRoute() {
  const [path, qs] = (location.hash.replace(/^#\/?/, '') || 'home').split('?');
  const [slug, ...params] = path.split('/').map(decodeURIComponent);
  return { slug: SLUGS.includes(slug) ? slug : 'home', params, query: new URLSearchParams(qs || '') };
}
export const navigate = (path) => { location.hash = '#/' + path.replace(/^#?\/?/, ''); };

function shell(active) {
  return html`
  <div class="shell">
    <aside class="sidebar" id="sidebar">
      <a class="logo" href="#/home">${orb('pearl', 22)}Mel OS</a>
      <button class="search" data-act="search">${icon.search()} Search everything <kbd>⌘K</kbd></button>
      ${navGroups().map(([group, items], gi) => html`<nav class="nav nav-group ${gi === NAV.length - 1 ? 'nav-bottom' : ''} ${group ? '' : 'nav-solo'}">${group ? html`<div class="nav-label">${group}</div>` : ''}
        ${items.map(([s, l, ic]) => html`<a href="#/${s}" data-slug="${s}" draggable="false" class="${s === active ? 'active' : ''}" ${s === active ? raw('aria-current="page"') : ''}>${lucide(ic, 16)}${l}</a>`)}</nav>`)}
      ${MODE === 'local' ? html`<p class="tiny muted" style="padding:18px 8px 0">Demo mode · data stays in this browser. Connect Supabase in <a href="#/account">Account</a>.</p>` : ''}
    </aside>
    <main class="main" id="page"></main>
    <nav class="tabbar">
      <a href="#/home" class="${active === 'home' ? 'active' : ''}" aria-label="Home">${icon.home(22)}</a>
      <a href="#/todos" class="${active === 'todos' ? 'active' : ''}" aria-label="To-Dos">${icon.check(22)}</a>
      <button class="plus" data-act="capture" aria-label="Capture">${orb('pearl', 56)}<span style="position:absolute;color:#fff">${icon.plus(22)}</span></button>
      <a href="#/calendar" class="${active === 'calendar' ? 'active' : ''}" aria-label="Calendar">${icon.cal(22)}</a>
      <button data-act="menu" aria-label="Menu">${icon.menu(22)}</button>
    </nav>
  </div>`;
}

let current = { slug: null, cleanup: null, mod: null };
const cache = {};
async function loadPage(slug) {
  if (!cache[slug]) cache[slug] = import(`./pages/${slug}.js`).then((m) => m.default);
  return cache[slug];
}

async function renderPage() {
  const route = parseRoute();
  const el = document.getElementById('page');
  if (!el) return;
  try {
    const mod = await loadPage(route.slug);
    if (current.cleanup) { try { current.cleanup(); } catch {} }
    document.title = `${mod.title || 'Mel OS'} · Mel OS`;
    const ctx = { db, params: route.params, query: route.query, navigate, refresh: renderPage, openCapture };
    current = { slug: route.slug, mod, cleanup: (await mod.render(el, ctx)) || null };
  } catch (e) {
    console.error(e);
    render(el, html`<div class="card"><h3 class="card-title">Something went wrong</h3><p class="muted">${String(e.message || e)}</p></div>`);
  }
}

let routeSlug = null;
async function onRoute() {
  document.querySelectorAll('.overlay').forEach((o) => o.remove()); // dialogs don't survive navigation
  const { slug } = parseRoute();
  if (slug !== routeSlug || !document.getElementById('page')) {
    routeSlug = slug;
    render(app, shell(slug));
    wireNavDrag();
    window.scrollTo(0, 0);
  }
  document.getElementById('sidebar')?.classList.remove('open');
  await renderPage();
}

// Re-render the visible page after data changes (debounced) unless the page opts out.
let t;
db.on('*', () => { clearTimeout(t); t = setTimeout(() => { if (!current.mod?.manualRefresh) renderPage(); }, 40); });

/* ---------- global actions ---------- */
on(document, 'click', '[data-act="capture"]', () => openCapture());
on(document, 'click', '[data-act="menu"]', () => document.getElementById('sidebar')?.classList.toggle('open'));
on(document, 'click', '[data-act="search"]', () => openSearch());
document.addEventListener('keydown', (e) => { if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); openSearch(); } });

async function openSearch() {
  const sources = [
    ['thoughts', 'text', 'thought-dump'], ['todos', 'title', 'todos'], ['projects', 'name', 'projects'], ['people', 'name', 'people'],
    ['places', 'name', 'travel/place'], ['wishlist_items', 'title', 'wishlist'], ['recipes', 'title', 'recipes'], ['learning_items', 'title', 'learning'],
    ['journal_entries', 'text', 'journal'], ['expenses', 'name', 'expenses'], ['goals', 'title', 'goals'],
  ];
  const all = (await Promise.all(sources.map(async ([t, f, path]) => (await db.list(t)).map((r) => ({ t, label: r[f] || '', path: path === 'travel/place' ? `travel/place/${r.id}` : path === 'people' ? `people/${r.id}` : path }))))).flat();
  const m = modal({ title: 'Search everything', body: html`<input class="input" name="q" placeholder="Type to search…" autocomplete="off"><div data-res class="stack" style="max-height:50vh;overflow:auto"></div>` });
  const res = m.el.querySelector('[data-res]');
  m.el.querySelector('input').addEventListener('input', (e) => {
    const q = e.target.value.toLowerCase().trim();
    const hits = q ? all.filter((x) => x.label.toLowerCase().includes(q)).slice(0, 30) : [];
    res.innerHTML = hits.map((h) => `<a class="list-row" style="text-decoration:none" href="#/${esc(h.path)}"><span class="tag">${esc(h.t.replace('_items', '').replace('_', ' '))}</span><span class="truncate">${esc(h.label)}</span></a>`).join('') || (q ? '<div class="empty">No matches</div>' : '');
  });
  on(res, 'click', 'a', () => m.close());
}

/* ---------- auth gate (Supabase mode) ---------- */
function loginScreen(msg = '') {
  render(app, html`<div style="min-height:100vh;display:grid;place-items:center;padding:20px">
    <form class="card" id="login" style="width:min(380px,100%);gap:14px;padding:28px">
      <div class="row">${orb('pearl', 28)}<h1 class="page-title" style="font-size:26px">Mel OS</h1></div>
      <p class="muted">Private. Sign in to continue.</p>
      <input class="input" name="email" type="email" placeholder="Email" required autocomplete="username">
      <input class="input" name="password" type="password" placeholder="Password" autocomplete="current-password">
      <button class="btn btn-primary">Sign in</button>
      <button type="button" class="btn" data-magic>Email me a sign-in link</button>
      ${msg ? html`<p class="small" style="color:var(--danger)">${msg}</p>` : ''}
    </form></div>`);
  const f = document.getElementById('login');
  f.addEventListener('submit', async (e) => { e.preventDefault(); try { await auth.signIn(f.email.value, f.password.value); boot(); } catch (err) { loginScreen(err.message); } });
  f.querySelector('[data-magic]').onclick = async () => { try { await auth.magicLink(f.email.value); toast('Check your email for the link'); } catch (err) { loginScreen(err.message); } };
}

async function seedIfNeeded() {
  if (MODE !== 'local') return;
  const { seedAll, seedLater, LATER_SEEDS } = await import('./seed/index.js');
  if (!LS.getItem('melos:seeded')) {
    await seedAll(db);
    LS.setItem('melos:seeded', '1');
    Object.keys(LATER_SEEDS).forEach((k) => LS.setItem(k, '1'));
  } else await seedLater(db, LS);
}

async function boot() {
  if (MODE === 'supabase') {
    const u = await auth.user().catch(() => null);
    if (!u) return loginScreen();
    auth.onChange((user) => { if (!user) loginScreen(); });
    watchMedia(document.body); // stored photos → signed links
    setTimeout(() => db.sweepFiles(), 20e3); setInterval(() => db.sweepFiles(), 10 * 60e3); // delete files nothing uses any more
  }
  await seedIfNeeded();
  // Android/desktop PWA share target: ?title=&text=&url= → filed to its tab, or the Thought Dump inbox if unsure
  const sp = new URLSearchParams(location.search);
  if (sp.get('text') || sp.get('url')) {
    const { captureThought, announceCapture } = await import('./ai.js');
    const text = [sp.get('title'), sp.get('text'), sp.get('url')].filter(Boolean).join(' ');
    const res = await captureThought(text, 'share', { source_url: sp.get('url') || (text.match(/https?:\/\/\S+/) || [null])[0] });
    history.replaceState(null, '', location.pathname + '#/thought-dump');
    announceCapture(res);
  }
  await loadNavOrder();
  routeSlug = null;
  if (!window.__melosRouted) { window.addEventListener('hashchange', onRoute); window.__melosRouted = true; }
  onRoute();
}
boot();

if ('serviceWorker' in navigator && location.protocol !== 'file:') navigator.serviceWorker.register('sw.js').catch(() => {});
