// People: context library. Grid of people + detail page (#/people/<id>).
import { html, render, on, pageHead, chips, empty, toast, modal, field, input, textarea, select, check, icon, lucide, fmtDate, today, iso, addDays, confirmBox, money, raw } from '../ui.js';
import { pickPhoto, filePhoto } from './d-img.js';
import { avatar, birthdayIn, birthdayLabel, turningAge, caughtLabel, daysSince, dueCatchUp, catchUpEvery, CIRCLES, circleLabel, splitTags, safe } from './a-lib.js';

const S = { circle: 'all', q: '' };
const SOURCE = { manual: ['pen-line', 'Manual'], thought: ['brain', 'Thought Dump'], journal: ['notebook-pen', 'Journal'] };
const first = (p) => p.name.split(' ')[0];
/** Open reminders across everyone that are overdue or due within a week, plus birthdays in the next 2 weeks. */
function comingUp(people) {
  const until = iso(addDays(new Date(), 7)); const out = [];
  for (const p of people) {
    for (const r of p.reminders || []) if (r.date && r.date <= until) out.push({ p, kind: 'rem', text: r.text, date: r.date });
    const n = birthdayIn(p.birthday);
    if (n != null && n <= 14) out.push({ p, kind: 'bday', text: n === 0 ? 'Birthday today' : `Birthday${turningAge(p.birthday) ? ` · turns ${turningAge(p.birthday)}` : ''}`, date: iso(addDays(new Date(), n)) });
  }
  return out.sort((a, b) => a.date.localeCompare(b.date));
}
const whenLabel = (d) => { const t = today(); if (d < t) return 'Overdue'; if (d === t) return 'Today'; if (d === iso(addDays(new Date(), 1))) return 'Tomorrow'; return fmtDate(d, { weekday: 'short', month: 'short', day: 'numeric' }); };

function editPerson(db, p, ctx) {
  const isNew = !p; p = p || { circle: 'friends' };
  let photo = p.avatar_url || null;
  const m = modal({
    title: isNew ? 'Add person' : `Edit ${p.name}`,
    body: html`
      <div class="a-photo-pick">
        <span data-av>${avatar({ name: p.name || '?', avatar_url: p.avatar_url }, 64)}</span>
        <div class="a-photo-acts">
          <div class="row wrap"><button type="button" class="btn btn-sm" data-act="photo-up">${lucide('image-up', 13)} Upload photo</button>
          ${'contacts' in navigator && 'ContactsManager' in window ? html`<button type="button" class="btn btn-sm" data-act="photo-contact">${lucide('contact', 13)} From contacts</button>` : ''}
          <button type="button" class="btn btn-sm btn-ghost" data-act="photo-rm" ${p.avatar_url ? '' : raw('hidden')}>Remove</button></div>
          <span class="tiny muted">Cropped to a circle. Apple Contacts photos can fill these in from Account.</span>
        </div>
      </div>
      ${field('Name', input('name', p.name || '', 'text', 'required'))}
      <div class="grid cols-2 a-modal-grid">
        ${field('Circle', select('circle', CIRCLES, p.circle))}
        ${field('Birthday', input('birthday', p.birthday || '', 'date'))}
      </div>
      ${field('How we met', input('how_met', p.how_met || ''))}
      ${field('Notes', textarea('notes', p.notes || '', 'rows="3"'))}
      ${field('Last caught up', input('last_caught_up', p.last_caught_up || '', 'date'))}`,
    onSubmit: async (f) => {
      if (!f.name) return false;
      const row = { name: f.name, circle: f.circle, birthday: f.birthday, how_met: f.how_met, notes: f.notes, last_caught_up: f.last_caught_up, avatar_url: photo || null };
      if (isNew) { const r = await db.insert('people', { ...row, gift_ideas: [], reminders: [] }); toast(`${f.name} added`); ctx.navigate(`people/${r.id}`); }
      else { await db.update('people', p.id, row); toast('Saved'); }
    },
    danger: isNew ? null : { label: 'Delete', onClick: async () => {
      if (!(await confirmBox(`Delete ${p.name} and their notes?`))) return false;
      for (const n of await db.list('person_notes', { where: { person_id: p.id } })) await db.remove('person_notes', n.id);
      await db.remove('people', p.id); toast('Deleted'); ctx.navigate('people');
    } },
  });
  const setPhoto = (url) => {
    photo = url;
    m.el.querySelector('[data-av]').innerHTML = String(avatar({ name: m.el.querySelector('[name=name]').value || p.name || '?', avatar_url: url }, 64));
    m.el.querySelector('[data-act="photo-rm"]').hidden = !url;
  };
  on(m.el, 'click', '[data-act="photo-up"]', async () => { try { const url = await pickPhoto('people', 400, { square: true }); if (url) setPhoto(url); } catch { toast('Couldn’t upload that photo'); } });
  on(m.el, 'click', '[data-act="photo-rm"]', () => setPhoto(null));
  on(m.el, 'click', '[data-act="photo-contact"]', async () => {
    try {
      const [c] = await navigator.contacts.select(['name', 'icon'], { multiple: false });
      if (!c) return;
      if (c.name?.[0] && !m.el.querySelector('[name=name]').value) m.el.querySelector('[name=name]').value = c.name[0];
      if (c.icon?.[0]) setPhoto(await filePhoto(new File([c.icon[0]], 'contact.jpg', { type: c.icon[0].type || 'image/jpeg' }), 'people', 400, { square: true }));
      else toast('That contact has no photo');
    } catch { toast('Couldn’t open your contacts'); }
  });
}

/* ---------- list ---------- */
async function listPage(el, ctx) {
  const { db } = ctx;
  const people = await db.list('people', { order: 'name' });
  const due = people.filter(dueCatchUp);
  const upcoming = comingUp(people);
  const soon = people.filter((p) => (birthdayIn(p.birthday) ?? 999) <= 31);
  const filtered = () => {
    const s = S.q.trim().toLowerCase();
    return people.filter((p) => (S.circle === 'all' || (S.circle === 'catchup' ? due.includes(p) : p.circle === S.circle))
      && (!s || [p.name, p.how_met, p.notes].some((v) => (v || '').toLowerCase().includes(s))));
  };
  const grid = (shown) => (shown.length ? html`<div class="a-people-grid">${shown.map((p) => {
      const bd = birthdayIn(p.birthday); const nRem = (p.reminders || []).length;
      return html`<a class="card a-person" href="#/people/${p.id}">
        <div class="row">${avatar(p, 48)}<div class="grow"><div class="a-person-name truncate">${p.name}</div><span class="tag">${circleLabel(p.circle)}</span></div></div>
        <div class="stack a-person-facts">
          ${p.birthday ? html`<span class="small a-fact ${bd <= 31 ? 'a-bday-soon' : 'ink2'}">${lucide(bd === 0 ? 'party-popper' : 'cake', 13)} ${birthdayLabel(p.birthday)}</span>` : ''}
          <span class="small a-fact ink2">${lucide('coffee', 13)} ${caughtLabel(p.last_caught_up)}</span>
          ${nRem ? html`<span class="small a-fact ink2">${lucide('bell', 13)} ${nRem} reminder${nRem === 1 ? '' : 's'}</span>` : ''}
        </div>
        ${dueCatchUp(p) ? html`<span class="a-nudge" title="You aim to catch up with ${circleLabel(p.circle).toLowerCase()} every ${catchUpEvery(p)} days">Time to catch up?</span>` : ''}
      </a>`;
    })}</div>` : html`<div class="card">${empty(people.length ? 'No one matches those filters.' : 'No people yet. Add someone you want to remember things about.')}</div>`);

  render(el, html`<div class="pg-people">
    ${pageHead('People', `${people.length} people · ${due.length} to catch up with · ${soon.length} birthday${soon.length === 1 ? '' : 's'} in the next month`,
      html`<button class="btn btn-primary" data-act="add">${icon.plus(14)} Add person</button>`)}
    <div class="spread a-toolbar">
      ${chips([['all', 'Everyone'], ...CIRCLES, ['catchup', `Catch up · ${due.length}`]], S.circle, 'circle')}
      <label class="a-search">${icon.search(14)}<input placeholder="Search people…" value="${S.q}" data-search autocomplete="off"></label>
    </div>
    ${upcoming.length ? html`<section class="card a-upcoming"><div class="card-head"><h3 class="card-title">Coming up</h3><span class="card-meta">Reminders and birthdays · next 2 weeks</span></div>
      <div class="a-up-list">${upcoming.slice(0, 6).map((u) => html`<a class="a-up-row" href="#/people/${u.p.id}">${avatar(u.p, 30)}
        <span class="grow a-up-text"><b class="small">${u.p.name}</b><span class="small ink2 a-up-sub">${lucide(u.kind === 'bday' ? 'cake' : 'bell', 12)}<span class="truncate">${u.text}</span></span></span>
        <span class="tag ${u.date < today() ? 'a-overdue' : u.kind === 'bday' ? 'a-up-bday' : ''}">${whenLabel(u.date)}</span></a>`)}</div></section>` : ''}
    <div data-grid>${grid(filtered())}</div>
  </div>`);

  const search = el.querySelector('[data-search]');
  let st;
  search.addEventListener('input', () => { clearTimeout(st); st = setTimeout(() => { S.q = search.value; el.querySelector('[data-grid]').innerHTML = String(grid(filtered())); }, 120); });
  const offs = [
    on(el, 'click', '[data-act="circle"]', (e, b) => { S.circle = b.dataset.value; ctx.refresh(); }),
    on(el, 'click', '[data-act="add"]', () => editPerson(db, null, ctx)),
  ];
  return () => { offs.forEach((f) => f()); clearTimeout(st); };
}

/* ---------- detail ---------- */
async function detailPage(el, ctx, id) {
  const { db } = ctx;
  const p = await db.get('people', id);
  if (!p) { render(el, html`${pageHead('Not found')}<div class="card">${empty('This person no longer exists.')}<a class="btn" href="#/people">Back to People</a></div>`); return; }
  const [notes, thoughts, wish] = await Promise.all([
    db.list('person_notes', { where: { person_id: id }, order: '-date' }),
    safe(db.list('thoughts', { filter: (t) => (t.person_ids || []).includes(id) && t.status !== 'dismissed', order: '-created_at' })),
    safe(db.list('wishlist_items', { where: { for_person_id: id } })),
  ]);
  const gifts = p.gift_ideas || []; const rem = (p.reminders || []).slice().sort((a, b) => (a.date || '').localeCompare(b.date || ''));
  const bd = birthdayIn(p.birthday); const age = p.birthday ? turningAge(p.birthday) : null;
  const n = daysSince(p.last_caught_up); const due = dueCatchUp(p);
  // thoughts already on the timeline (auto-notes) aren't listed twice
  const extra = thoughts.filter((t) => !notes.some((nt) => nt.source === 'thought' && nt.source_id === t.id));

  render(el, html`<div class="pg-people">
    <a class="a-back small" href="#/people">${icon.back(14)} People</a>
    <header class="card a-phead">
      <button type="button" class="a-av-btn" data-act="photo" aria-label="${p.avatar_url ? 'Change photo' : 'Add a photo'}" title="${p.avatar_url ? 'Change photo' : 'Add a photo'}">${avatar(p, 76)}<span class="a-av-cam">${lucide('camera', 13)}</span></button>
      <div class="grow">
        <h1 class="page-title">${p.name}</h1>
        <div class="row wrap mt-8"><span class="tag holo">${circleLabel(p.circle)}</span></div>
      </div>
      <div class="row wrap a-phead-actions">
        <button class="btn btn-primary" data-act="caught">${lucide('coffee', 14)} Caught up today</button>
        <button class="btn" data-act="edit">${icon.edit(14)} Edit</button>
      </div>
    </header>

    <div class="grid main-side mt-20">
      <div class="stack">
        ${p.notes ? html`<section class="card"><div class="card-head"><h3 class="card-title">About</h3></div><p class="ink2 a-pre">${p.notes}</p></section>` : ''}
        <section class="card">
          <div class="card-head"><h3 class="card-title">Notes timeline</h3><span class="card-meta">${notes.length} notes · auto from Thought Dump & Journal</span></div>
          <form class="a-noteform" data-noteform>
            <textarea class="textarea" name="text" rows="2" placeholder="What did you talk about? What should you remember?"></textarea>
            <div class="spread"><input class="input a-notedate" type="date" name="date" value="${today()}"><button class="btn btn-primary btn-sm">Add note</button></div>
          </form>
          ${notes.length ? html`<ol class="a-notes">${notes.map((nt) => { const [ic, l] = SOURCE[nt.source] || SOURCE.manual; return html`
            <li class="a-note">
              <span class="a-note-dot"></span>
              <div class="grow">
                <div class="row wrap"><b class="small">${fmtDate(nt.date, { month: 'short', day: 'numeric', year: 'numeric' })}</b><span class="a-src a-src-${nt.source || 'manual'}">${lucide(ic, 11)} ${l}</span>
                  <span class="grow"></span><button class="btn btn-ghost icon-btn a-note-del" data-act="del-note" data-id="${nt.id}" aria-label="Delete note">${icon.trash(13)}</button></div>
                <p class="ink2 a-pre">${nt.text}</p>
                ${nt.source === 'thought' ? html`<a class="tiny muted" href="#/thought-dump">Open in Thought Dump →</a>` : nt.source === 'journal' ? html`<a class="tiny muted" href="#/journal">Open journal →</a>` : ''}
              </div>
            </li>`; })}</ol>` : empty('No notes yet.')}
        </section>
        ${extra.length ? html`<section class="card"><div class="card-head"><h3 class="card-title">Mentioned in thoughts</h3><span class="card-meta">${extra.length}</span></div>
          ${extra.slice(0, 8).map((t) => html`<a class="list-row a-link-row" href="#/thought-dump"><span class="grow truncate">${t.title || t.text}</span><span class="tiny muted">${fmtDate((t.created_at || '').slice(0, 10))}</span></a>`)}</section>` : ''}
      </div>

      <aside class="stack">
        <section class="card">
          <div class="card-head"><h3 class="card-title">Details</h3></div>
          <div class="a-facts">
            <div><span class="caps">Birthday</span><span>${p.birthday ? html`${fmtDate(p.birthday, { month: 'long', day: 'numeric' })}${age ? html` · turns ${age}` : ''}<br><span class="small a-fact ${bd <= 31 ? 'a-bday-soon' : 'muted'}">${bd === 0 ? html`${lucide('party-popper', 13)} Today` : bd === 1 ? 'Tomorrow' : `in ${bd} days`}</span>` : html`<span class="muted">—</span>`}</span></div>
            <div><span class="caps">How we met</span><span>${p.how_met || html`<span class="muted">—</span>`}</span></div>
            <div><span class="caps">Last caught up</span><span>${p.last_caught_up ? fmtDate(p.last_caught_up, { month: 'short', day: 'numeric', year: 'numeric' }) : '—'}<br><span class="small ${due ? 'a-bday-soon' : 'muted'}">${caughtLabel(p.last_caught_up)}${due ? ' · time to reach out' : ''}</span></span></div>
            <div><span class="caps">Catch up every</span><span>${catchUpEvery(p)} days <span class="small muted">· ${circleLabel(p.circle) || 'Friends'} circle</span></span></div>
          </div>
        </section>
        <section class="card">
          <div class="card-head"><h3 class="card-title">Gift ideas</h3><span class="card-meta">${gifts.filter((g) => !g.done).length} open</span></div>
          ${gifts.length ? html`<div>${gifts.map((g, i) => html`<div class="list-row">${check(g.done, 'gift', i)}<span class="grow ${g.done ? 'a-strike' : ''}">${g.title}</span>${g.done ? '' : html`<button class="btn btn-ghost icon-btn" data-act="gift-wish" data-id="${i}" title="Add to Wishlist as a gift idea" aria-label="Add to Wishlist">${lucide('shopping-bag', 13)}</button>`}<button class="btn btn-ghost icon-btn" data-act="del-gift" data-id="${i}" aria-label="Remove">${icon.x(12)}</button></div>`)}</div>` : html`<p class="small muted">No ideas yet.</p>`}
          ${wish.length ? html`<div class="stack a-wish"><span class="caps">On your Wishlist</span>${wish.map((w) => html`<a class="row small" href="#/wishlist">${lucide('gift', 13)} <span class="grow truncate">${w.title}</span>${w.price ? html`<span class="muted">${money(w.price, 0)}</span>` : ''}</a>`)}</div>` : ''}
          <form class="a-inline" data-giftform><input class="input" name="title" placeholder="Add a gift idea…" autocomplete="off"><button class="btn btn-sm">${icon.plus(13)}</button></form>
        </section>
        <section class="card">
          <div class="card-head"><h3 class="card-title">Reminders</h3></div>
          ${rem.length ? html`<div>${rem.map((r) => html`<div class="list-row"><span class="grow">${r.text}</span>${r.date ? html`<span class="tag ${r.date < today() ? 'a-overdue' : ''}">${fmtDate(r.date)}</span>` : ''}<button class="btn btn-ghost icon-btn" data-act="del-rem" data-id="${(p.reminders || []).indexOf(r)}" aria-label="Remove">${icon.x(12)}</button></div>`)}</div>` : html`<p class="small muted">Nothing to remember yet.</p>`}
          <form class="a-inline a-remform" data-remform><input class="input" name="text" placeholder="Ask how the new job is going…" autocomplete="off"><input class="input" type="date" name="date"><button class="btn btn-sm">${icon.plus(13)}</button></form>
        </section>
      </aside>
    </div>
  </div>`);

  const offs = [
    on(el, 'click', '[data-act="caught"]', async () => {
      const prev = p.last_caught_up || null;
      await db.update('people', id, { last_caught_up: today() });
      const note = await db.insert('person_notes', { person_id: id, date: today(), text: 'Caught up', source: 'manual' });
      toast(`Caught up with ${first(p)}`, 5000, { label: 'Undo', onClick: async () => {
        await db.update('people', id, { last_caught_up: prev }); await db.remove('person_notes', note.id); ctx.refresh();
      } });
    }),
    on(el, 'click', '[data-act="gift-wish"]', async (e, b) => {
      const g = gifts[+b.dataset.id]; if (!g) return;
      const w = await db.insert('wishlist_items', { title: g.title, category: 'Gifts', status: 'gift', source: 'manual', for_person_id: id, priority: 2 });
      await db.update('people', id, { gift_ideas: gifts.filter((x, i) => i !== +b.dataset.id) });
      toast(`Added to Wishlist for ${first(p)}`, 5000, { label: 'Undo', onClick: async () => {
        await db.remove('wishlist_items', w.id); await db.update('people', id, { gift_ideas: gifts }); ctx.refresh();
      } });
    }),
    on(el, 'click', '[data-act="edit"]', () => editPerson(db, p, ctx)),
    on(el, 'click', '[data-act="photo"]', async () => {
      let url = null; try { url = await pickPhoto('people', 400, { square: true }); } catch { toast('Couldn’t upload that photo'); } if (!url) return;
      const before = p.avatar_url || null;
      await db.update('people', p.id, { avatar_url: url });
      toast('Photo updated', 5000, { label: 'Undo', onClick: () => db.update('people', p.id, { avatar_url: before }) });
    }),
    on(el, 'click', '[data-act="del-note"]', async (e, b) => { await db.remove('person_notes', b.dataset.id); toast('Note removed'); }),
    on(el, 'click', '[data-act="gift"]', async (e, b) => { const g = gifts.map((x, i) => (i === +b.dataset.id ? { ...x, done: !x.done } : x)); await db.update('people', id, { gift_ideas: g }); }),
    on(el, 'click', '[data-act="del-gift"]', async (e, b) => { await db.update('people', id, { gift_ideas: gifts.filter((x, i) => i !== +b.dataset.id) }); }),
    on(el, 'click', '[data-act="del-rem"]', async (e, b) => { await db.update('people', id, { reminders: (p.reminders || []).filter((x, i) => i !== +b.dataset.id) }); }),
    on(el, 'submit', '[data-noteform]', async (e, f) => { e.preventDefault(); const text = f.text.value.trim(); if (!text) return; await db.insert('person_notes', { person_id: id, date: f.date.value || today(), text, source: 'manual' }); toast('Note added'); }),
    on(el, 'submit', '[data-giftform]', async (e, f) => { e.preventDefault(); const t = f.title.value.trim(); if (!t) return; await db.update('people', id, { gift_ideas: [...gifts, { title: t, done: false }] }); }),
    on(el, 'submit', '[data-remform]', async (e, f) => { e.preventDefault(); const t = f.text.value.trim(); if (!t) return; await db.update('people', id, { reminders: [...(p.reminders || []), { text: t, date: f.date.value || null }] }); }),
  ];
  return () => offs.forEach((f) => f());
}

export default {
  title: 'People',
  async render(el, ctx) {
    return ctx.params[0] ? detailPage(el, ctx, ctx.params[0]) : listPage(el, ctx);
  },
};
