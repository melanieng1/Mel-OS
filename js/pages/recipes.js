// Mel OS · Recipes (Library): saved recipes + "What can I make?" pantry match.
import { html, render, on, pageHead, modal, field, input, textarea, toast, empty, holoClass, fmtDate, today, esc, lucide, iso, addDays, parseDate, filterSelect } from '../ui.js';
import { linkField, wireLinkImport, listOf, platformOf, youtubeId, siteName, PLATFORM } from '../link-import.js';
import { filePhoto } from './d-img.js';

const S = { tag: 'all', q: '', pantry: null, sort: 'az' }; // pantry is loaded from the account once
const SORTS = [['az', 'A–Z'], ['made', 'Most made'], ['quick', 'Quickest'], ['new', 'Newest']];
const SORT_FN = {
  az: (a, b) => (a.title || '').localeCompare(b.title || ''),
  made: (a, b) => (b.tried || 0) - (a.tried || 0) || SORT_FN.az(a, b),
  quick: (a, b) => (a.minutes || 999) - (b.minutes || 999) || SORT_FN.az(a, b),
  new: (a, b) => (b.created_at || '').localeCompare(a.created_at || ''),
};
const SOCIAL = /tiktok|instagram|youtube|thought dump/i;
/** The source link as a pill: "▶ YouTube", "TikTok", "nytimes.com". */
const linkLabel = (r) => { const p = platformOf(r.source_url || ''); return p && p !== 'web' ? PLATFORM[p].label : r.source || siteName(r.source_url); };
const linkIcon = (r) => { const p = platformOf(r.source_url || ''); return p === 'youtube' || p === 'tiktok' ? 'play' : p === 'instagram' ? 'camera' : 'external-link'; };

/** A Lucide food icon for recipes without a photo, from tags and title. */
const ICON_RULES = [[/dessert|baking|cookie|cake|brownie/, 'cookie'], [/soup|ramen|pho|khao soi|stew/, 'soup'], [/salad/, 'salad'],
  [/fish|salmon|tuna|seafood|shrimp/, 'fish'], [/breakfast|egg|oats|pancake/, 'egg-fried'], [/pastry|croissant|bread/, 'croissant'],
  [/chicken|wings/, 'drumstick'], [/sandwich|toast|wrap/, 'sandwich'], [/coffee|drink|smoothie|latte/, 'coffee']];
export const recipeIcon = (r) => {
  const t = `${(r.tags || []).join(' ')} ${r.title || ''}`.toLowerCase();
  return (ICON_RULES.find(([re]) => re.test(t)) || [, 'utensils'])[1];
};

/** Turn ingredients into one shopping to-do, with Undo. */
async function toShopping(db, r, items, refresh) {
  if (!items.length) return toast('Nothing to buy');
  const todo = await db.insert('todos', { title: `Buy for ${r.title}: ${items.map((i) => i.replace(/^[\d\s/½¼¾.]+(cups?|tbsp|tsp|cloves?|cans?|g|kg|ml)?\s+/i, '')).join(', ')}`,
    notes: items.join('\n'), bucket: 'next', priority: 2, done: false });
  toast(`Added to To-Dos · ${items.length} item${items.length === 1 ? '' : 's'}`, 6000, { label: 'Undo', onClick: async () => { await db.remove('todos', todo.id); toast('Removed'); refresh?.(); } });
}
const norm = (s) => String(s || '').toLowerCase().replace(/[^a-zÀ-ɏ ]+/g, ' ');
const STOP = new Set(['cup', 'cups', 'tbsp', 'tsp', 'and', 'the', 'fresh', 'day', 'old', 'for', 'with', 'large', 'small', 'slices', 'can', 'some']);
const words = (s) => norm(s).split(/\s+/).filter((w) => w.length > 2 && !STOP.has(w)).map((w) => w.replace(/(es|s)$/, ''));

/** Rank recipes by how many of their ingredients you already have. */
export function pantryMatch(recipes, pantryText) {
  const have = new Set(pantryText.split(/[,\n]/).flatMap(words));
  if (!have.size) return [];
  return recipes.map((r) => {
    const ing = r.ingredients || [];
    const hit = ing.filter((i) => words(i).some((w) => have.has(w)));
    return { r, hit, miss: ing.filter((i) => !hit.includes(i)), pct: ing.length ? hit.length / ing.length : 0 };
  }).filter((x) => x.hit.length).sort((a, b) => b.pct - a.pct || a.miss.length - b.miss.length).slice(0, 6);
}

const cover = (r, style = '', badge = true) => html`<div class="r-img ${r.image_url ? '' : holoClass(r.title)}" style="${r.image_url ? `background-image:url('${esc(r.image_url)}');` : ''}${style}">
  ${r.image_url ? '' : html`<span class="r-img-ic">${lucide(recipeIcon(r), 30, 1.6)}</span>`}
  ${badge && SOCIAL.test(r.source || '') ? html`<span class="r-src">${/thought dump/i.test(r.source) ? lucide('brain', 11) : ''}${r.source}</span>` : ''}
  ${badge && r.minutes ? html`<span class="r-dur">${lucide('clock', 11)} ${r.minutes} min</span>` : ''}</div>`;
const planLabel = (d) => { const T = today(); return d === T ? 'Today' : d === iso(addDays(parseDate(T), 1)) ? 'Tomorrow' : fmtDate(d, { weekday: 'short', month: 'short', day: 'numeric' }); };

function recipeCard(r) {
  return html`<article class="r-card" data-act="open" data-id="${r.id}" tabindex="0" role="button" aria-label="${r.title}">
    ${cover(r)}
    <div class="r-body">
      <span class="r-title">${r.title}</span>
      ${r.source && !SOCIAL.test(r.source) ? html`<span class="muted small">${r.source}</span>` : ''}
      <div class="row wrap">${(r.tags || []).slice(0, 3).map((t) => html`<span class="tag">${t}</span>`)}</div>
      <div class="spread small r-foot"><span class="ink2">${r.planned_for && r.planned_for >= today() ? html`<span class="tag holo">${planLabel(r.planned_for)}</span>` : r.tried ? `Made ${r.tried}×` : 'Not tried yet'}</span>
        ${r.source_url ? html`<a class="r-link" href="${r.source_url}" target="_blank" rel="noopener noreferrer" title="Open ${linkLabel(r)}">${lucide(linkIcon(r), 12)}<span class="truncate">${linkLabel(r)}</span></a>` : ''}</div>
    </div></article>`;
}

function editRecipe(db, r = null) {
  const v = r || {};
  const m = modal({
    title: r ? 'Edit recipe' : 'Add recipe', wide: true, submitLabel: r ? 'Save' : 'Add',
    body: html`${linkField({ name: 'source_url', value: v.source_url, label: 'Recipe link', hint: 'Paste a YouTube, TikTok, Instagram or recipe-site link to pull in the ingredients and steps.' })}
      ${field('Title', input('title', v.title, 'text', 'required'))}
      <div class="grid cols-3" style="gap:10px">${field('Minutes', input('minutes', v.minutes, 'number', 'min="0"'))}${field('Source', input('source', v.source, 'text', 'placeholder="TikTok, Mom, NYT…"'))}${field('Plan for', input('planned_for', v.planned_for, 'date'))}</div>
      ${field('Tags (comma separated)', input('tags', (v.tags || []).join(', ')))}
      <div class="grid cols-2" style="gap:10px">${field('Ingredients (one per line)', textarea('ingredients', (v.ingredients || []).join('\n'), 'style="min-height:140px"'))}${field('Steps (one per line)', textarea('steps', (v.steps || []).join('\n'), 'style="min-height:140px"'))}</div>
      ${field('Notes', textarea('notes', v.notes, 'style="min-height:56px"'))}
      <input type="hidden" name="image_url" value="${v.image_url || ''}">
      <div class="row wrap"><label class="btn btn-sm">${lucide('upload', 13)} Upload photo<input type="file" accept="image/*" data-file hidden></label><span class="muted small" data-imgstate>${v.image_url ? 'Photo added' : 'No photo (a gradient is used)'}</span></div>`,
    danger: r ? { label: 'Delete', onClick: async () => {
      const gone = { ...r };
      await db.remove('recipes', r.id);
      toast(`Deleted “${r.title}”`, 6000, { label: 'Undo', onClick: async () => { await db.insert('recipes', gone); toast('Recipe restored'); } });
    } } : null,
    onSubmit: async (f) => {
      const lines = (s) => (s || '').split('\n').map((x) => x.trim()).filter(Boolean);
      const row = { ...f, tags: f.tags ? f.tags.split(',').map((t) => t.trim().toLowerCase()).filter(Boolean) : [], ingredients: lines(f.ingredients), steps: lines(f.steps) };
      if (r) await db.update('recipes', r.id, row); else { await db.insert('recipes', { tried: 0, ...row }); toast('Recipe saved'); }
    },
  });
  const form = m.el.querySelector('form');
  wireLinkImport(m.el, db, (x) => {
    const got = [];
    const set = (name, val, label) => { const f = form[name]; if (val && f && !f.value.trim()) { f.value = val; if (label) got.push(label); } };
    set('title', x.title, 'the title');
    set('source', x.platform && x.platform !== 'web' ? PLATFORM[x.platform].label : x.site, null);
    set('minutes', x.minutes, 'the time');
    set('ingredients', (x.ingredients || []).join('\n'), x.ingredients?.length ? `${x.ingredients.length} ingredients` : null);
    set('steps', (x.steps || []).join('\n'), x.steps?.length ? `${x.steps.length} steps` : null);
    if (x.image && !form.image_url.value) { form.image_url.value = x.image; m.el.querySelector('[data-imgstate]').textContent = 'Photo from the link'; got.push('a photo'); }
    if (!x.ingredients?.length && !x.steps?.length && (x.platform === 'youtube' || x.platform === 'tiktok' || x.platform === 'instagram')) {
      setTimeout(() => { const st = m.el.querySelector('[data-link-status]'); if (st) st.textContent += db.mode === 'supabase' ? ' No ingredient list in the caption: type them in below.' : ' Ingredients from video captions come through once Supabase is connected.'; }, 0);
    }
    return listOf(got);
  });
  m.el.querySelector('[data-file]').addEventListener('change', async (e) => {
    try { m.el.querySelector('[name=image_url]').value = await filePhoto(e.target.files[0], 'recipes', 800); m.el.querySelector('[data-imgstate]').textContent = 'Photo added'; }
    catch { toast('Could not read that image'); }
  });
}

function openRecipe(db, r, have = new Set(), refresh) {
  const ing = r.ingredients || [];
  const got = (i) => words(i).some((w) => have.has(w));
  const missing = ing.filter((i) => !got(i));
  const m = modal({
    title: r.title, wide: true,
    body: html`<div class="r-detail">
      ${youtubeId(r.source_url || '') ? html`<div class="r-video"><iframe src="https://www.youtube-nocookie.com/embed/${youtubeId(r.source_url)}?rel=0" title="${r.title} on YouTube" allow="encrypted-media; picture-in-picture; fullscreen" allowfullscreen loading="lazy" referrerpolicy="strict-origin-when-cross-origin"></iframe></div>` : cover(r, 'aspect-ratio:16/7;border-radius:16px', false)}
      <div class="row wrap">${r.source_url ? html`<a class="btn btn-sm btn-primary r-open" href="${r.source_url}" target="_blank" rel="noopener noreferrer">${lucide(linkIcon(r), 13)} ${youtubeId(r.source_url) ? 'Watch on YouTube' : `Open on ${linkLabel(r)}`}</a>` : r.source ? html`<span class="tag">${r.source}</span>` : ''}${r.minutes ? html`<span class="tag">${lucide('clock', 12)} ${r.minutes} min</span>` : ''}${(r.tags || []).map((t) => html`<span class="tag">${t}</span>`)}</div>
      <div class="grid cols-2 r-cols">
        <section><div class="spread"><h4 class="caps">Ingredients</h4>${have.size && ing.length ? html`<span class="tiny muted">You have ${ing.length - missing.length} of ${ing.length}</span>` : ''}</div>
          <div class="stack" style="gap:6px;margin-top:8px">${ing.map((i) => html`<label class="r-ing ${have.size && got(i) ? 'have' : ''}"><input type="checkbox"><span>${i}</span>${have.size && got(i) ? html`<span class="r-have">${lucide('check', 11)} have</span>` : ''}</label>`)}</div>
          ${ing.length ? html`<button type="button" class="btn btn-sm mt-12" data-shop>${lucide('list-plus', 13)} ${have.size && missing.length < ing.length ? `Add ${missing.length} missing to To-Dos` : 'Add to To-Dos as a shopping list'}</button>` : html`<p class="muted small">None listed.</p>`}</section>
        <section><h4 class="caps">Steps</h4><ol class="r-steps">${(r.steps || []).map((x) => html`<li>${x}</li>`)}</ol>${(r.steps || []).length ? '' : html`<p class="muted small">None listed.</p>`}</section>
      </div>
      ${r.notes ? html`<div class="tile"><span class="caps">Notes</span><p class="ink2 mt-8">${r.notes}</p></div>` : ''}
      <div class="r-actions">
        <button type="button" class="btn btn-primary" data-made>${lucide('chef-hat', 15)} Made it · ${r.tried || 0}×</button>
        <label class="row small muted">Plan for <input class="input" type="date" data-plan value="${r.planned_for || ''}" style="width:auto"></label>
        <button type="button" class="btn btn-ghost" data-edit style="margin-left:auto">${lucide('pencil', 14)} Edit</button>
      </div></div>`,
  });
  const madeBtn = m.el.querySelector('[data-made]');
  const setMade = () => render(madeBtn, html`${lucide('chef-hat', 15)} Made it · ${r.tried || 0}×`);
  madeBtn.addEventListener('click', async () => {
    r.tried = (r.tried || 0) + 1; await db.update('recipes', r.id, { tried: r.tried }); setMade();
    toast(`Made ${r.title} · ${r.tried}×`, 5000, { label: 'Undo', onClick: async () => { r.tried = Math.max(0, r.tried - 1); await db.update('recipes', r.id, { tried: r.tried }); if (madeBtn.isConnected) setMade(); } });
  });
  m.el.querySelector('[data-shop]')?.addEventListener('click', () => toShopping(db, r, have.size && missing.length < ing.length ? missing : ing, refresh));
  m.el.querySelector('[data-plan]').addEventListener('change', async (e) => { await db.update('recipes', r.id, { planned_for: e.target.value || null }); toast(e.target.value ? `Planned for ${planLabel(e.target.value)}` : 'Plan cleared'); });
  m.el.querySelector('[data-edit]').addEventListener('click', () => { m.close(); editRecipe(db, r); });
}

export default {
  title: 'Recipes',
  async render(el, ctx) {
    const { db } = ctx;
    const [recipes, savedPantry] = await Promise.all([db.list('recipes'), S.pantry == null ? db.setting('recipe_pantry', '').catch(() => '') : null]);
    if (S.pantry == null) S.pantry = savedPantry || '';
    const haveSet = () => new Set(S.pantry.split(/[,\n]/).flatMap(words));
    const tags = Object.entries(recipes.flatMap((r) => r.tags || []).reduce((a, t) => ((a[t] = (a[t] || 0) + 1), a), {})).sort((a, b) => b[1] - a[1]).map(([t]) => t);
    const planned = recipes.filter((r) => r.planned_for && r.planned_for >= today()).sort((a, b) => a.planned_for.localeCompare(b.planned_for));
    const filtered = () => {
      const q = S.q.toLowerCase();
      return recipes.filter((r) => (S.tag === 'all' || (r.tags || []).includes(S.tag)) && (!q || [r.title, r.source, r.notes, ...(r.tags || []), ...(r.ingredients || [])].join(' ').toLowerCase().includes(q)))
        .sort(SORT_FN[S.sort] || SORT_FN.az);
    };
    const gridTpl = () => { const list = filtered(); return list.length ? html`${list.map(recipeCard)}` : html`<div class="card" style="grid-column:1/-1">${empty('No recipes match.')}</div>`; };
    const pantryTpl = () => {
      const res = pantryMatch(recipes, S.pantry);
      if (!S.pantry.trim()) return html`<p class="muted small">Type what's in your fridge and pantry, separated by commas. It's remembered for next time.</p>`;
      if (!res.length) return html`<p class="muted small">No matches yet. Try adding staples like eggs, rice or garlic.</p>`;
      return html`<div class="stack" style="gap:2px">${res.map((x) => html`<div class="r-matchrow">
        <button type="button" class="list-row r-match" data-act="open" data-id="${x.r.id}">
          <span class="r-pct num" style="--p:${Math.round(x.pct * 100)}">${Math.round(x.pct * 100)}%</span>
          <span class="grow"><span class="r-title">${x.r.title}</span><span class="muted tiny truncate" style="display:block">${x.miss.length ? 'Missing: ' + x.miss.slice(0, 4).join(', ') + (x.miss.length > 4 ? '…' : '') : 'You have everything!'}</span></span></button>
        ${x.miss.length ? html`<button type="button" class="btn btn-ghost icon-btn r-shop" data-act="shop" data-id="${x.r.id}" aria-label="Add what's missing for ${x.r.title} to To-Dos" title="Add what's missing to To-Dos">${lucide('list-plus', 15)}</button>` : ''}
      </div>`)}</div>`;
    };
    // Saving the pantry re-draws the page; keep the cursor where it was.
    const fa = document.activeElement;
    const keep = fa && el.contains(fa) && fa.matches('[data-pantry], [data-search]')
      ? { sel: fa.matches('[data-pantry]') ? '[data-pantry]' : '[data-search]', a: fa.selectionStart, b: fa.selectionEnd } : null;
    render(el, html`<div class="pg-recipes">
      ${pageHead('Recipes', `${recipes.length} saved · ${recipes.filter((r) => r.tried).length} tried`, html`<input class="input r-search" data-search placeholder="Search recipes or ingredients" value="${S.q}"><button class="btn btn-primary" data-act="add">${lucide('plus', 15)} Add recipe</button>`)}
      <div class="grid main-side">
        <div class="stack" style="gap:16px">
          <div class="filters r-toolbar" data-filters>${filterSelect('tag', 'Type', tags, S.tag === 'all' ? '' : S.tag)}${filterSelect('sort', 'Sort', SORTS, S.sort, { all: false })}
            <span class="tiny muted r-count" data-count>${filtered().length} recipe${filtered().length === 1 ? '' : 's'}</span></div>
          <div class="r-grid" data-grid>${gridTpl()}</div>
        </div>
        <div class="stack" style="gap:20px">
          <section class="card r-pantry"><div class="card-head"><h3 class="card-title">What can I make?</h3><span class="card-meta">${lucide('chef-hat', 15)}</span></div>
            <textarea class="textarea" data-pantry placeholder="eggs, rice, kimchi, green onion" style="min-height:64px">${S.pantry}</textarea>
            <div data-pantry-res>${pantryTpl()}</div></section>
          <section class="card"><div class="card-head"><h3 class="card-title">Planned</h3><span class="card-meta">${planned.length}</span></div>
            ${planned.length ? html`<div>${planned.map((r) => html`<button type="button" class="list-row r-match" data-act="open" data-id="${r.id}"><span class="tag ${r.planned_for === today() ? 'holo' : ''}">${planLabel(r.planned_for)}</span><span class="grow truncate">${r.title}</span>${lucide('chevron-right', 14)}</button>`)}</div>` : empty('Plan a recipe for a date from its page.')}</section>
        </div>
      </div>
    </div>`);
    if (keep) { const f = el.querySelector(keep.sel); f?.focus(); f?.setSelectionRange(keep.a, keep.b); }
    const open = (id) => { const r = recipes.find((x) => x.id === id); if (r) openRecipe(db, r, haveSet(), ctx.refresh); };
    const offs = []; let pt;
    offs.push(on(el, 'click', '[data-act]', (e, t) => {
      if (e.target.closest('a[href]')) return; // the source link opens itself
      const a = t.dataset.act;
      if (a === 'add') editRecipe(db);
      else if (a === 'open') open(t.dataset.id);
      else if (a === 'shop') { const x = pantryMatch(recipes, S.pantry).find((m) => m.r.id === t.dataset.id); if (x) toShopping(db, x.r, x.miss); }
    }));
    offs.push(on(el, 'keydown', '.r-card', (e, t) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(t.dataset.id); } }));
    const paintGrid = () => {
      render(el.querySelector('[data-grid]'), gridTpl());
      render(el.querySelector('[data-filters]'), html`${filterSelect('tag', 'Type', tags, S.tag === 'all' ? '' : S.tag)}${filterSelect('sort', 'Sort', SORTS, S.sort, { all: false })}<span class="tiny muted r-count" data-count>${filtered().length} recipe${filtered().length === 1 ? '' : 's'}</span>`);
    };
    offs.push(on(el, 'change', '[data-filter]', (e, t) => { if (t.dataset.filter === 'sort') S.sort = t.value; else S.tag = t.value || 'all'; paintGrid(); }));
    offs.push(on(el, 'input', '[data-search]', (e, t) => { S.q = t.value; render(el.querySelector('[data-grid]'), gridTpl()); el.querySelector('[data-count]').textContent = `${filtered().length} recipe${filtered().length === 1 ? '' : 's'}`; }));
    offs.push(on(el, 'input', '[data-pantry]', (e, t) => {
      S.pantry = t.value; render(el.querySelector('[data-pantry-res]'), pantryTpl());
      clearTimeout(pt); pt = setTimeout(() => db.setSetting('recipe_pantry', S.pantry).catch(() => {}), 600);
    }));
    return () => { if (pt) { clearTimeout(pt); db.setSetting('recipe_pantry', S.pantry).catch(() => {}); } offs.forEach((f) => f()); };
  },
};
