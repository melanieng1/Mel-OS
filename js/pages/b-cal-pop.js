// Apple Calendar–style event / reminder popover, and a native-feeling context menu.
// The popover autosaves as you type (no Save button), like macOS Calendar.
import { html, raw, esc, iso, parseDate } from '../ui.js';
import { calColor, evStart, evEnd, localTs, hhmm } from './b-cal.js';

const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export const REPEATS = [['', 'None'], ['daily', 'Every Day'], ['weekly', 'Every Week'], ['monthly', 'Every Month'], ['yearly', 'Every Year']];
export const TRAVEL = [['', 'None'], ['5', '5 minutes'], ['15', '15 minutes'], ['30', '30 minutes'], ['60', '1 hour'], ['90', '1 hour 30 minutes'], ['120', '2 hours']];
export const ALERTS = [['', 'None'], ['0', 'At time of event'], ['5', '5 minutes before'], ['10', '10 minutes before'], ['15', '15 minutes before'], ['30', '30 minutes before'], ['60', '1 hour before'], ['120', '2 hours before'], ['1440', '1 day before'], ['2880', '2 days before']];
const PRIORITY = [['3', 'None'], ['2', 'Medium'], ['1', 'High']];
const LISTS = [['now', 'Now'], ['next', 'Next'], ['later', 'Later']];

/* ---------- Apple-style formatting ---------- */
const parts = (d) => { const h = d.getHours(); return { h: h % 12 || 12, m: d.getMinutes(), ap: h < 12 ? 'AM' : 'PM' }; };
/** "3PM", "3:30PM" */
export const tShort = (d) => { const p = parts(d); return `${p.h}${p.m ? ':' + String(p.m).padStart(2, '0') : ''}${p.ap}`; };
/** "3:00PM" */
export const tLong = (d) => { const p = parts(d); return `${p.h}:${String(p.m).padStart(2, '0')}${p.ap}`; };
/** Event block time: "3 – 4PM", "11AM – 12:30PM" */
export function blockRange(s, e) {
  const a = parts(s), b = parts(e);
  const hm = (p) => `${p.h}${p.m ? ':' + String(p.m).padStart(2, '0') : ''}`;
  return a.ap === b.ap ? `${hm(a)} – ${hm(b)}${b.ap}` : `${hm(a)}${a.ap} – ${hm(b)}${b.ap}`;
}
export const dLong = (d) => `${MON[d.getMonth()]} ${d.getDate()}, ${d.getFullYear()}`;
/** Popover summary line: "Dec 24, 2026  3:00PM – 4:00PM" */
export function whenLine(ev) {
  const s = evStart(ev), e = evEnd(ev);
  if (ev.all_day) {
    const last = parseDate(iso(e));
    return iso(s) === iso(last) ? `${dLong(s)}  ·  all-day` : `${dLong(s)} – ${dLong(last)}  ·  all-day`;
  }
  return iso(s) === iso(e) ? `${dLong(s)}  ${tLong(s)} – ${tLong(e)}` : `${dLong(s)} ${tLong(s)} – ${dLong(e)} ${tLong(e)}`;
}

/* ---------- context menu ---------- */
let menuEl = null;
export function closeMenu() { menuEl?.remove(); menuEl = null; }
/** items: [{label, act, check?, dot?, danger?, disabled?} | '-'] */
export function showMenu(x, y, items, onPick) {
  closeMenu();
  menuEl = document.createElement('div');
  menuEl.className = 'acal-menu';
  menuEl.innerHTML = items.map((it, i) => it === '-' ? '<hr>' : `<button type="button" data-i="${i}" ${it.disabled ? 'disabled' : ''} class="${it.danger ? 'danger' : ''}">
    <span class="ck">${it.check ? '✓' : ''}</span>${it.dot ? `<i style="background:${esc(it.dot)}"></i>` : ''}${esc(it.label)}</button>`).join('');
  document.body.appendChild(menuEl);
  const r = menuEl.getBoundingClientRect();
  menuEl.style.left = Math.min(x, innerWidth - r.width - 8) + 'px';
  menuEl.style.top = Math.min(y, innerHeight - r.height - 8) + 'px';
  menuEl.addEventListener('click', (e) => { const b = e.target.closest('button[data-i]'); if (!b) return; const it = items[+b.dataset.i]; closeMenu(); onPick(it); });
  setTimeout(() => document.addEventListener('pointerdown', function off(e) { if (menuEl && !menuEl.contains(e.target)) closeMenu(); document.removeEventListener('pointerdown', off); }), 0);
}

/* ---------- popover ---------- */
let pop = null;
export const popOpen = () => !!pop;
export function closePop() { if (!pop) return; const p = pop; pop = null; p.flush(); p.el.remove(); p.onClose?.(); }
export function repositionPop() { pop?.place(); }
export const popFor = () => pop && { kind: pop.kind, id: pop.rec.id };

const chevrons = raw('<svg width="9" height="13" viewBox="0 0 9 13" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M1.5 4.5 4.5 1.5l3 3M1.5 8.5l3 3 3-3"/></svg>');
const videoIc = raw('<svg width="16" height="12" viewBox="0 0 16 12" fill="currentColor"><rect x="0" y="1" width="11" height="10" rx="2.2"/><path d="M12 4.6 15.4 2.4c.3-.2.6 0 .6.3v6.6c0 .3-.3.5-.6.3L12 7.4z"/></svg>');

/**
 * openPop({ kind:'event'|'reminder', rec, isNew, cals, anchor: () => Element|null, save(kind, id, patch), switchKind(newKind) -> Promise<rec>, onClose })
 */
export function openPop(opts) {
  closePop(); closeMenu();
  const { cals } = opts;
  const el = document.createElement('div');
  el.className = 'acal-pop';
  el.setAttribute('role', 'dialog');
  let timer = null, pending = {};
  const state = { ...opts, el, kind: opts.kind, rec: { ...opts.rec }, showWhen: false, showMore: false };

  const readOnly = () => state.kind === 'event' && String(state.rec.caldav_uid || '').includes('#');
  const flush = () => {
    clearTimeout(timer);
    if (!Object.keys(pending).length) return;
    const p = pending; pending = {};
    Object.assign(state.rec, p);
    state.save(state.kind, state.rec.id, p);
  };
  const queue = (patch, now = false) => { Object.assign(pending, patch); clearTimeout(timer); if (now) flush(); else timer = setTimeout(flush, 350); };

  function eventBody() {
    const r = state.rec, cal = cals.find((c) => c.key === r.calendar) || cals[0];
    const dot = calColor(cal?.color).dot;
    const s = evStart(r), e = evEnd(r);
    const more = state.showMore || r.repeat || r.alert_minutes != null || r.travel_minutes;
    const extras = [r.repeat && REPEATS.find(([k]) => k === r.repeat)?.[1], r.travel_minutes && `${TRAVEL.find(([k]) => k === String(r.travel_minutes))?.[1] || r.travel_minutes + ' min'} travel`, r.alert_minutes != null && `Alert ${ALERTS.find(([k]) => k === String(r.alert_minutes))?.[1]?.toLowerCase() || ''}`].filter(Boolean);
    const endDay = r.all_day ? iso(parseDate(iso(e))) : iso(e);
    return html`
      <div class="grp">
        <div class="ln title-ln">
          <input class="ttl" name="title" value="${state.isNew && r.title === 'New Event' ? '' : r.title || ''}" placeholder="New Event" autocomplete="off" ${readOnly() ? 'disabled' : ''}>
          <button type="button" class="pick" data-pop="cal" title="Calendar"><i style="background:${dot}"></i>${chevrons}</button>
        </div>
        <hr>
        <div class="ln">
          <input name="location" value="${r.location || ''}" placeholder="Add Location or Video Call" autocomplete="off" ${readOnly() ? 'disabled' : ''}>
          <button type="button" class="pick" data-pop="video" title="Video call">${videoIc}${chevrons}</button>
        </div>
      </div>
      <div class="grp">
        ${state.showWhen ? html`
          <label class="row-f"><span>all-day:</span><input type="checkbox" name="all_day" ${r.all_day ? 'checked' : ''}></label>
          <label class="row-f"><span>starts:</span><input type="date" name="sd" value="${iso(s)}">${r.all_day ? '' : html`<input type="time" name="st" value="${hhmm(s)}" step="300">`}</label>
          <label class="row-f"><span>ends:</span><input type="date" name="ed" value="${endDay}">${r.all_day ? '' : html`<input type="time" name="et" value="${hhmm(e)}" step="300">`}</label>`
        : html`<button type="button" class="ln when" data-pop="when" ${readOnly() ? 'disabled' : ''}>${whenLine(r)}</button>`}
        ${more ? html`
          <label class="row-f"><span>repeat:</span><select name="repeat">${REPEATS.map(([k, l]) => html`<option value="${k}" ${String(r.repeat || '') === k ? 'selected' : ''}>${l}</option>`)}</select></label>
          <label class="row-f"><span>travel time:</span><select name="travel_minutes">${TRAVEL.map(([k, l]) => html`<option value="${k}" ${String(r.travel_minutes ?? '') === k ? 'selected' : ''}>${l}</option>`)}</select></label>
          <label class="row-f"><span>alert:</span><select name="alert_minutes">${ALERTS.map(([k, l]) => html`<option value="${k}" ${String(r.alert_minutes ?? '') === k ? 'selected' : ''}>${l}</option>`)}</select></label>`
        : html`<button type="button" class="ln sub" data-pop="more" ${readOnly() ? 'disabled' : ''}>${extras.length ? extras.join(' · ') : 'Add Alert, Repeat, or Travel Time'}</button>`}
      </div>
      <div class="grp"><input class="ln" name="invitees" value="${(r.invitees || []).join(', ')}" placeholder="Add Invitees" autocomplete="off" ${readOnly() ? 'disabled' : ''}></div>
      <div class="grp"><textarea class="ln" name="notes" rows="1" placeholder="Add Notes, URL, or Attachments" ${readOnly() ? 'disabled' : ''}>${r.notes || ''}</textarea>
        ${r.url ? html`<a class="url" href="${r.url}" target="_blank" rel="noopener noreferrer">${r.url}</a>` : ''}</div>
      ${readOnly() ? html`<p class="ro">Repeating event from Apple Calendar. Edit the series in Apple Calendar.</p>` : ''}
      ${r.todo_id ? html`<p class="ro">Time-blocked to-do</p>` : ''}`;
  }

  function reminderBody() {
    const r = state.rec;
    return html`
      <div class="grp">
        <div class="ln title-ln">
          <input class="ttl" name="title" value="${state.isNew && r.title === 'New Reminder' ? '' : r.title || ''}" placeholder="New Reminder" autocomplete="off">
          <button type="button" class="pick" data-pop="list" title="List"><i style="background:#F19A37"></i><span class="lst">${LISTS.find(([k]) => k === r.bucket)?.[1] || 'Next'}</span>${chevrons}</button>
        </div>
      </div>
      <div class="grp">
        <label class="row-f"><span>date:</span><input type="date" name="due_date" value="${r.due_date || ''}"></label>
        <label class="row-f"><span>priority:</span><select name="priority">${PRIORITY.map(([k, l]) => html`<option value="${k}" ${String(r.priority ?? 2) === k ? 'selected' : ''}>${l}</option>`)}</select></label>
      </div>
      <div class="grp"><textarea class="ln" name="notes" rows="1" placeholder="Add Notes">${r.notes || ''}</textarea></div>`;
  }

  function draw(focusTitle = false) {
    el.innerHTML = String(html`<div class="arrow"></div>
      <div class="sheet-bar"><span></span><button type="button" data-pop="done">Done</button></div>
      ${state.isNew ? html`<div class="kind"><button type="button" data-kind="event" class="${state.kind === 'event' ? 'on' : ''}">Event</button><button type="button" data-kind="reminder" class="${state.kind === 'reminder' ? 'on' : ''}">Reminder</button></div>` : ''}
      ${state.kind === 'event' ? eventBody() : reminderBody()}`);
    el.querySelectorAll('textarea').forEach(autoGrow);
    place();
    if (focusTitle) setTimeout(() => el.querySelector('.ttl')?.focus(), 20);
  }
  const autoGrow = (t) => { t.style.height = 'auto'; t.style.height = Math.min(160, t.scrollHeight) + 'px'; };

  function place() {
    if (innerWidth < 760) { el.classList.add('sheet'); el.style.left = el.style.top = ''; return; }
    el.classList.remove('sheet');
    const a = state.anchor?.();
    const pr = { width: el.offsetWidth, height: el.offsetHeight }; // offset* ignores the opening scale animation
    let x, y, side = 'right';
    if (a) {
      const r = a.getBoundingClientRect();
      x = r.right + 14;
      if (x + pr.width > innerWidth - 8) { x = r.left - pr.width - 14; side = 'left'; }
      if (x < 8) { x = Math.max(8, Math.min(innerWidth - pr.width - 8, r.left)); side = 'none'; }
      const cy = Math.max(r.top, Math.min(r.bottom, r.top + 24));
      y = Math.max(8, Math.min(innerHeight - pr.height - 8, cy - 40));
      el.style.setProperty('--ay', Math.max(18, Math.min(pr.height - 18, cy - y)) + 'px');
    } else { x = (innerWidth - pr.width) / 2; y = Math.max(8, (innerHeight - pr.height) / 3); side = 'none'; }
    el.dataset.side = side;
    el.style.left = x + 'px'; el.style.top = y + 'px';
  }

  /* ---------- field → patch ---------- */
  function patchFromField(t) {
    const r = state.rec, n = t.name, v = t.type === 'checkbox' ? t.checked : t.value;
    if (state.kind === 'reminder') {
      if (n === 'title') return { title: v.trim() || 'New Reminder' };
      if (n === 'due_date') return { due_date: v || null };
      if (n === 'priority') return { priority: Number(v) };
      if (n === 'notes') return { notes: v };
      return null;
    }
    if (n === 'title') return { title: v.trim() || 'New Event' };
    if (n === 'location') return { location: v };
    if (n === 'invitees') return { invitees: v.split(/[,;\s]+/).map((x) => x.trim()).filter(Boolean) };
    if (n === 'notes') return { notes: v, url: (v.match(/https?:\/\/\S+/) || [null])[0] };
    if (n === 'repeat') return { repeat: v || null };
    if (n === 'travel_minutes') return { travel_minutes: v ? Number(v) : null };
    if (n === 'alert_minutes') return { alert_minutes: v === '' ? null : Number(v) };
    if (['all_day', 'sd', 'st', 'ed', 'et'].includes(n)) {
      const f = (k) => el.querySelector(`[name="${k}"]`)?.value;
      const allDay = el.querySelector('[name="all_day"]').checked;
      const s0 = evStart(r), e0 = evEnd(r);
      const sd = f('sd') || iso(s0);
      let ed = f('ed') || sd; if (ed < sd) ed = sd;
      if (allDay) return { all_day: true, start: localTs(sd), end: localTs(ed) };
      const st = f('st') || (r.all_day ? '09:00' : hhmm(s0));
      let et = f('et') || (r.all_day ? '10:00' : hhmm(e0));
      let start = localTs(sd, st), end = localTs(ed, et);
      if (n === 'sd' || n === 'st') { // moving the start keeps the duration, like Apple
        const dur = r.all_day ? 3600e3 : Math.max(15 * 60e3, +e0 - +s0);
        end = new Date(+new Date(start) + dur).toISOString();
      } else if (new Date(end) <= new Date(start)) end = new Date(+new Date(start) + 3600e3).toISOString();
      return { all_day: false, start, end };
    }
    return null;
  }

  el.addEventListener('input', (e) => {
    if (e.target.tagName === 'TEXTAREA') autoGrow(e.target);
    if (['title', 'location', 'invitees', 'notes'].includes(e.target.name)) { const p = patchFromField(e.target); if (p) queue(p); }
  });
  el.addEventListener('change', (e) => {
    const p = patchFromField(e.target); if (!p) return;
    queue(p, true);
    if (['all_day', 'sd', 'st', 'ed', 'et', 'repeat', 'travel_minutes', 'alert_minutes'].includes(e.target.name)) draw();
  });
  el.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && e.target.tagName === 'INPUT' && e.target.type !== 'checkbox') { e.preventDefault(); flush(); closePop(); }
  });
  el.addEventListener('click', async (e) => {
    const k = e.target.closest('[data-kind]');
    if (k && k.dataset.kind !== state.kind) {
      flush();
      const title = el.querySelector('.ttl')?.value.trim();
      state.rec = await state.switchKind(k.dataset.kind, title);
      state.kind = k.dataset.kind; state.showWhen = false;
      draw(true); return;
    }
    const b = e.target.closest('[data-pop]'); if (!b) return;
    const a = b.dataset.pop;
    if (a === 'done') { flush(); closePop(); }
    else if (a === 'when') { state.showWhen = true; draw(); }
    else if (a === 'more') { state.showMore = true; draw(); }
    else if (a === 'cal') {
      const r = b.getBoundingClientRect();
      showMenu(r.left, r.bottom + 4, cals.map((c) => ({ label: c.name, key: c.key, dot: calColor(c.color).dot, check: c.key === state.rec.calendar })), (it) => { queue({ calendar: it.key }, true); draw(); });
    } else if (a === 'video') {
      const r = b.getBoundingClientRect();
      showMenu(r.left, r.bottom + 4, [{ label: 'FaceTime', v: 'FaceTime' }, { label: 'Zoom', v: 'Zoom' }, { label: 'Google Meet', v: 'Google Meet' }, '-', { label: 'None', v: '' }],
        (it) => { queue({ location: it.v }, true); draw(); });
    } else if (a === 'list') {
      const r = b.getBoundingClientRect();
      showMenu(r.left, r.bottom + 4, LISTS.map(([k, l]) => ({ label: l, k, check: state.rec.bucket === k })), (it) => { queue({ bucket: it.k }, true); draw(); });
    }
  });

  const outside = (e) => {
    if (!pop || el.contains(e.target) || e.target.closest('.acal-menu')) return;
    if (e.target.closest('[data-ev]') || e.target.closest('[data-rem]')) return; // the calendar handles these
    closePop();
  };
  document.body.appendChild(el);
  pop = { el, flush, place, get kind() { return state.kind; }, get rec() { return state.rec; }, onClose: () => { document.removeEventListener('pointerdown', outside, true); opts.onClose?.(); } };
  setTimeout(() => document.addEventListener('pointerdown', outside, true), 0);
  draw(opts.isNew);
  return pop;
}
