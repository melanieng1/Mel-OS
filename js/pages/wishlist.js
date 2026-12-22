// Mel OS · Wishlist (Library): everything she wants to buy, very visual.
import { html, render, on, pageHead, modal, field, input, textarea, select, toast, money, empty, holoClass, esc, lucide, filterSelect } from '../ui.js';
import { filePhoto } from './d-img.js';
import { linkField, wireLinkImport, listOf, PLATFORM } from '../link-import.js';

const CATS = ['Beauty', 'Skincare', 'Clothes', 'Home', 'Tech', 'Gifts', 'Other'];
const STATUS = [['all', 'All'], ['want', 'Want'], ['bought', 'Bought'], ['gift', 'Gift ideas']];
const SOURCES = [['manual', 'Added by me'], ['instagram', 'Instagram'], ['tiktok', 'TikTok'], ['thought_dump', 'Thought Dump']];
const PRI = [[1, 'High'], [2, 'Medium'], [3, 'Low']];
const srcLabel = (s) => (SOURCES.find((x) => x[0] === s) || [, 'Added by me'])[1];
export const WISH_ICON = { Beauty: 'sparkles', Skincare: 'droplet', Clothes: 'shirt', Home: 'house', Tech: 'laptop', Gifts: 'gift', Other: 'package' };
export const wishIcon = (cat, size = 14) => lucide(WISH_ICON[cat] || 'package', size);
const SRC_ICON = { instagram: 'camera', tiktok: 'play', thought_dump: 'brain' };
const undoToast = (msg, undo) => toast(msg, 6000, { label: 'Undo', onClick: undo });
const S = { status: 'all', cat: 'all', sub: 'all', brand: 'all', sort: 'priority', q: '' };

/** Photo framing inside the fixed-size card: image_pos = { x, y } in % (what stays centred) and zoom 1–3. */
const POS0 = { x: 50, y: 50, zoom: 1 };
const posOf = (it) => ({ ...POS0, ...(it?.image_pos || {}) });
export const imgStyle = (pos) => { const p = { ...POS0, ...(pos || {}) }; return `object-position:${p.x}% ${p.y}%;transform:scale(${p.zoom});transform-origin:${p.x}% ${p.y}%`; };

function itemCard(it, people) {
  const person = it.for_person_id && people[it.for_person_id];
  return html`<article class="w-card ${it.status === 'bought' ? 'is-bought' : ''}" data-act="open" data-id="${it.id}" tabindex="0">
    <div class="w-img ${it.image_url ? '' : holoClass(it.title)}">
      ${it.image_url ? html`<img src="${it.image_url}" alt="" loading="lazy" style="${imgStyle(it.image_pos)}">` : html`<span class="w-ph">${wishIcon(it.category || 'Other', 30)}</span>`}
      <div class="w-badges">${it.source && it.source !== 'manual' ? html`<span class="w-src">${lucide(SRC_ICON[it.source] || 'link', 11)}${srcLabel(it.source)}</span>` : ''}${it.status === 'bought' ? html`<span class="w-src">${lucide('circle-check', 11)}Bought</span>` : it.status === 'gift' ? html`<span class="w-src">${lucide('gift', 11)}Gift idea</span>` : ''}</div>
      <div class="w-quick">
        ${it.link ? html`<a class="btn btn-sm w-ibtn" href="${it.link}" target="_blank" rel="noopener" title="Open product page" aria-label="Open product page">${lucide('external-link', 13)}</a>` : ''}
        ${it.status !== 'bought' ? html`<button class="btn btn-sm w-ibtn" data-act="bought" data-id="${it.id}">${lucide('check', 13)}Bought</button>` : html`<button class="btn btn-sm w-ibtn" data-act="unbuy" data-id="${it.id}">${lucide('rotate-ccw', 13)}Move back</button>`}
      </div>
    </div>
    <div class="w-body">
      <span class="w-title">${it.title}</span>
      <div class="spread w-sub2"><span class="muted small truncate">${[it.brand, it.subcategory].filter(Boolean).join(' · ') || it.category || ''}</span>${it.price != null ? html`<span class="w-price num">${money(it.price, it.price % 1 ? 2 : 0)}</span>` : ''}</div>
      <div class="row wrap w-meta">
        ${it.priority ? html`<span class="w-pri p${it.priority}" title="Priority">${['', 'High', 'Medium', 'Low'][it.priority]}</span>` : ''}
        ${person ? html`<a class="tag w-for" href="#/people/${person.id}" title="Open ${person.name}">${lucide('gift', 11)}For ${person.name.split(' ')[0]}</a>` : ''}
        ${it.where_to_buy ? html`<span class="muted tiny truncate">@ ${it.where_to_buy}</span>` : ''}
      </div>
    </div>
  </article>`;
}

function editItem(db, it, people) {
  const isNew = !it?.id;
  const v = { status: 'want', source: 'manual', priority: 2, category: 'Other', ...(it || {}) };
  const m = modal({
    title: isNew ? 'Add to wishlist' : 'Edit item', wide: true, submitLabel: isNew ? 'Add' : 'Save',
    body: html`<div class="w-form">
      <div class="w-form-img">
        <div class="w-preview ${v.image_url ? '' : holoClass(v.title || 'new')}" data-preview title="Drag to move the photo">
          <img data-previmg alt="" ${v.image_url ? '' : 'hidden'} src="${v.image_url || ''}" style="${imgStyle(v.image_pos)}" draggable="false">
          <span class="w-prev-hint" ${v.image_url ? '' : 'hidden'}>${lucide('move', 12)} Drag to move</span></div>
        <input type="hidden" name="image_url" value="${v.image_url || ''}">
        <input type="hidden" name="image_pos" value="${esc(JSON.stringify(posOf(v)))}">
        <div class="w-zoom" data-zoomrow ${v.image_url ? '' : 'hidden'}>${lucide('zoom-in', 14)}<input type="range" min="1" max="3" step="0.05" value="${posOf(v).zoom}" data-zoom aria-label="Zoom photo"><button type="button" class="btn btn-ghost btn-sm" data-resetpos title="Reset framing">${lucide('rotate-ccw', 13)}</button></div>
        <div class="row wrap"><label class="btn btn-sm">Upload photo<input type="file" accept="image/*" data-file hidden></label><button type="button" class="btn btn-sm btn-ghost" data-clear-img>Remove</button></div>
        ${field('…or image URL', html`<input class="input" data-imgurl placeholder="https://…jpg" value="${v.image_url && !v.image_url.startsWith('data:') ? v.image_url : ''}">`)}
      </div>
      <div class="stack">
        ${linkField({ name: 'link', value: v.link, label: 'Product link', hint: 'Paste a shop, Instagram or TikTok link to fill in the name, photo and price.' })}
        ${field('Name', input('title', v.title, 'text', 'required'))}
        <div class="grid cols-2" style="gap:10px">
          ${field('Category', select('category', CATS, v.category || 'Other'))}
          ${field('Sub-category', input('subcategory', v.subcategory, 'text', 'placeholder="e.g. Jackets"'))}
          ${field('Brand', input('brand', v.brand))}
          ${field('Price (CA$)', input('price', v.price, 'number', 'step="0.01" min="0"'))}
          ${field('Status', select('status', [['want', 'Want'], ['bought', 'Bought'], ['gift', 'Gift idea']], v.status))}
          ${field('Priority', select('priority', PRI, v.priority))}
          ${field('Source', select('source', SOURCES, v.source))}
          ${field('For', select('for_person_id', [['', 'Me'], ...Object.values(people).sort((a, b) => a.name.localeCompare(b.name)).map((p) => [p.id, p.name])], v.for_person_id || ''))}
        </div>
        ${field('Where to buy', input('where_to_buy', v.where_to_buy))}
        ${field('Notes', textarea('notes', v.notes, 'style="min-height:56px"'))}
      </div></div>`,
    danger: isNew ? null : { label: 'Delete', onClick: async () => {
      const copy = { ...it };
      await db.remove('wishlist_items', v.id);
      undoToast(`Deleted “${v.title}”`, () => db.insert('wishlist_items', copy));
    } },
    onSubmit: async (f) => {
      let pos = null; try { pos = JSON.parse(f.image_pos); } catch { /* keep default */ }
      const row = { ...f, image_pos: pos && (pos.x !== 50 || pos.y !== 50 || pos.zoom !== 1) ? pos : null, priority: Number(f.priority) || 2, for_person_id: f.for_person_id || null };
      if (row.for_person_id && row.status === 'want') row.status = 'gift';
      if (isNew) {
        const saved = await db.insert('wishlist_items', row);
        undoToast('Added to wishlist', () => db.remove('wishlist_items', saved.id));
      } else await db.update('wishlist_items', v.id, row);
    },
  });
  const el = m.el;
  const form = el.querySelector('form');
  const F = (n) => form.elements.namedItem(n);
  const pv = el.querySelector('[data-preview]'), img = el.querySelector('[data-previmg]'), zoom = el.querySelector('[data-zoom]');
  let pos = posOf(v);
  const paint = () => { img.style.cssText = imgStyle(pos); F('image_pos').value = JSON.stringify(pos); zoom.value = pos.zoom; };
  const setImg = (url) => {
    F('image_url').value = url || '';
    pv.className = `w-preview ${url ? '' : holoClass(F('title').value || 'new')}`;
    img.hidden = !url; if (url) img.src = url; else img.removeAttribute('src');
    el.querySelector('.w-prev-hint').hidden = !url; el.querySelector('[data-zoomrow]').hidden = !url;
    pos = { ...POS0 }; paint();
  };
  // Drag the photo to choose what shows in the square card; the slider zooms in.
  pv.addEventListener('pointerdown', (e) => {
    if (img.hidden) return;
    e.preventDefault(); pv.setPointerCapture(e.pointerId);
    const r = pv.getBoundingClientRect(), x0 = e.clientX, y0 = e.clientY, p0 = { ...pos };
    const move = (ev) => {
      const k = 100 / pos.zoom;
      pos.x = Math.round(Math.max(0, Math.min(100, p0.x - ((ev.clientX - x0) / r.width) * k)) * 10) / 10;
      pos.y = Math.round(Math.max(0, Math.min(100, p0.y - ((ev.clientY - y0) / r.height) * k)) * 10) / 10;
      paint();
    };
    const up = () => { pv.removeEventListener('pointermove', move); pv.removeEventListener('pointerup', up); pv.removeEventListener('pointercancel', up); };
    pv.addEventListener('pointermove', move); pv.addEventListener('pointerup', up); pv.addEventListener('pointercancel', up);
  });
  pv.addEventListener('wheel', (e) => { if (img.hidden) return; e.preventDefault(); pos.zoom = Math.max(1, Math.min(3, +(pos.zoom - e.deltaY * 0.002).toFixed(2))); paint(); }, { passive: false });
  zoom.addEventListener('input', () => { pos.zoom = Number(zoom.value); paint(); });
  el.querySelector('[data-resetpos]').addEventListener('click', () => { pos = { ...POS0 }; paint(); });
  el.querySelector('[data-file]').addEventListener('change', async (e) => {
    try { setImg(await filePhoto(e.target.files[0], 'wishlist', 1000)); } catch { toast('Couldn’t add that photo'); }
  });
  el.querySelector('[data-imgurl]').addEventListener('change', (e) => setImg(e.target.value.trim()));
  el.querySelector('[data-clear-img]').addEventListener('click', () => { setImg(''); el.querySelector('[data-imgurl]').value = ''; });
  wireLinkImport(el, db, (x) => {
    const got = [];
    const set = (name, val, label) => { const f = F(name); if (val != null && val !== '' && f && !String(f.value).trim()) { f.value = val; if (label) got.push(label); } };
    set('title', x.title, 'the name');
    if (x.platform === 'instagram' || x.platform === 'tiktok') F('source').value = x.platform;
    else set('where_to_buy', x.site, 'the shop');
    if (x.price != null && (!x.currency || x.currency === 'CAD')) set('price', x.price, 'the price');
    else if (x.price != null) set('notes', `Listed at ${x.price} ${x.currency}`, 'the price');
    if (x.image && !F('image_url').value) { setImg(x.image); el.querySelector('[data-imgurl]').value = x.image; got.push('a photo'); }
    if (!x.image && db.mode !== 'supabase') setTimeout(() => { const st = el.querySelector('[data-link-status]'); if (st) st.textContent += ' Product photos and prices come through once Supabase is connected; upload a photo for now.'; }, 0);
    return listOf(got);
  });
}

export default {
  title: 'Wishlist',
  async render(el, ctx) {
    const { db } = ctx;
    const [items, peopleRows] = await Promise.all([db.list('wishlist_items', { order: '-created_at' }), db.list('people')]);
    const people = Object.fromEntries(peopleRows.map((p) => [p.id, p]));
    const want = items.filter((i) => i.status === 'want');
    const wantTotal = want.reduce((a, i) => a + Number(i.price || 0), 0);
    const yr = String(new Date().getFullYear());
    const boughtYr = items.filter((i) => i.status === 'bought' && (i.updated_at || '').startsWith(yr));

    const byStatus = items.filter((i) => S.status === 'all' || i.status === S.status);
    const byCat = byStatus.filter((i) => S.cat === 'all' || (i.category || 'Other') === S.cat);
    const subs = [...new Set(byCat.map((i) => i.subcategory).filter(Boolean))].sort();
    if (S.sub !== 'all' && !subs.includes(S.sub)) S.sub = 'all';
    const bySub = byCat.filter((i) => S.sub === 'all' || i.subcategory === S.sub);
    const brands = [...new Set(bySub.map((i) => i.brand).filter(Boolean))].sort();
    if (S.brand !== 'all' && !brands.includes(S.brand)) S.brand = 'all';
    const q = S.q.toLowerCase();
    let shown = bySub.filter((i) => (S.brand === 'all' || i.brand === S.brand) && (!q || [i.title, i.brand, i.notes, i.where_to_buy, i.category, i.subcategory, people[i.for_person_id]?.name].join(' ').toLowerCase().includes(q)));
    const sorters = {
      priority: (a, b) => (a.priority || 9) - (b.priority || 9) || (b.created_at || '').localeCompare(a.created_at || ''),
      price_asc: (a, b) => (a.price ?? 1e9) - (b.price ?? 1e9), price_desc: (a, b) => (b.price ?? -1) - (a.price ?? -1),
      newest: (a, b) => (b.created_at || '').localeCompare(a.created_at || ''),
    };
    shown = shown.sort(sorters[S.sort] || sorters.priority);
    const catCount = (c) => byStatus.filter((i) => (i.category || 'Other') === c).length;

    render(el, html`<div class="pg-wish">
      ${pageHead('Wishlist', `${items.length} things · ${money(wantTotal, 0)} on the want list`, html`<button class="btn btn-primary w-ibtn" data-act="add">${lucide('plus', 15)}Add item</button>`)}
      <div class="grid cols-4 w-stats">
        <div class="tile stat"><span class="label">Want total</span><span class="value num">${money(wantTotal, 0)}</span><span class="small muted">${want.length} items</span></div>
        <div class="tile stat"><span class="label">High priority</span><span class="value num">${money(want.filter((i) => i.priority === 1).reduce((a, i) => a + Number(i.price || 0), 0), 0)}</span><span class="small muted">${want.filter((i) => i.priority === 1).length} items</span></div>
        <div class="tile stat"><span class="label">Gift ideas</span><span class="value num">${items.filter((i) => i.status === 'gift').length}</span><span class="small muted">for ${new Set(items.filter((i) => i.for_person_id).map((i) => i.for_person_id)).size} people</span></div>
        <div class="tile stat"><span class="label">Bought in ${yr}</span><span class="value num">${money(boughtYr.reduce((a, i) => a + Number(i.price || 0), 0), 0)}</span><span class="small muted">${boughtYr.length} items</span></div>
      </div>
      <section class="card w-filters">
        <div class="seg">${STATUS.map(([k, l]) => html`<button class="${S.status === k ? 'active' : ''}" data-act="status" data-value="${k}">${l}</button>`)}</div>
        ${filterSelect('cat', 'Category', CATS.filter((c) => catCount(c)).map((c) => [c, `${c} · ${catCount(c)}`]), S.cat === 'all' ? '' : S.cat)}
        ${subs.length ? filterSelect('sub', 'Type', subs, S.sub === 'all' ? '' : S.sub) : ''}
        ${brands.length > 1 ? filterSelect('brand', 'Brand', brands, S.brand === 'all' ? '' : S.brand) : ''}
        ${filterSelect('sort', 'Sort', [['priority', 'Priority'], ['price_asc', 'Price: low to high'], ['price_desc', 'Price: high to low'], ['newest', 'Newest']], S.sort, { all: false })}
        <label class="w-search">${lucide('search', 14)}<input class="input" data-search placeholder="Search wishlist" value="${S.q}"></label>
      </section>
      ${shown.length ? html`<div class="w-grid">${shown.map((it) => itemCard(it, people))}</div>` : html`<div class="card">${empty(items.length ? 'Nothing matches these filters.' : 'Your wishlist is empty. Paste a link to add the first thing.')}${items.length ? html`<div class="row" style="justify-content:center;margin-top:8px"><button class="btn btn-sm" data-act="clear">Clear filters</button></div>` : ''}</div>`}
    </div>`);

    const offs = [];
    offs.push(on(el, 'click', '[data-act]', async (e, t) => {
      const a = t.dataset.act, v = t.dataset.value;
      if (a === 'status') { e.stopPropagation(); S.status = v; S.sub = 'all'; S.brand = 'all'; return ctx.refresh(); }
      if (a === 'add') return editItem(db, null, people);
      if (a === 'clear') { Object.assign(S, { status: 'all', cat: 'all', sub: 'all', brand: 'all', q: '' }); return ctx.refresh(); }
      if (a === 'bought' || a === 'unbuy') {
        e.stopPropagation();
        const it = items.find((i) => i.id === t.dataset.id);
        if (!it) return;
        const prev = it.status;
        await db.update('wishlist_items', it.id, { status: a === 'bought' ? 'bought' : it.for_person_id ? 'gift' : 'want' });
        undoToast(a === 'bought' ? `Marked “${it.title}” bought` : 'Moved back to the list', () => db.update('wishlist_items', it.id, { status: prev }));
        return;
      }
      if (a === 'open') { const it = items.find((i) => i.id === t.dataset.id); if (it && !e.target.closest('button, a')) editItem(db, it, people); }
    }));
    offs.push(on(el, 'keydown', '.w-card', (e, t) => {
      if (e.key !== 'Enter' || e.target !== t) return;
      const it = items.find((i) => i.id === t.dataset.id); if (it) editItem(db, it, people);
    }));
    offs.push(on(el, 'change', '[data-filter]', (e, t) => {
      const k = t.dataset.filter;
      if (k === 'sort') S.sort = t.value;
      else { S[k] = t.value || 'all'; if (k === 'cat') { S.sub = 'all'; S.brand = 'all'; } if (k === 'sub') S.brand = 'all'; }
      ctx.refresh();
    }));
    let tm;
    offs.push(on(el, 'input', '[data-search]', (e, t) => {
      S.q = t.value; clearTimeout(tm);
      tm = setTimeout(async () => { await ctx.refresh(); const s = el.querySelector('[data-search]'); if (s) { s.focus(); s.setSelectionRange(s.value.length, s.value.length); } }, 250);
    }));
    return () => { clearTimeout(tm); offs.forEach((f) => f()); };
  },
};
