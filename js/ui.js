// Shared UI helpers. Pages build HTML strings with `html` (auto-escaped) and wire events with `on`.
import { LUCIDE } from './icons.js';

/* ---------- escaping + templating ---------- */
export const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
class Raw { constructor(s) { this.s = s; } toString() { return this.s; } }
export const raw = (s) => new Raw(String(s ?? ''));
const val = (v) => (v instanceof Raw ? v.s : Array.isArray(v) ? v.map(val).join('') : v === false || v == null ? '' : esc(v));
/** Tagged template: interpolations are escaped unless wrapped in raw() or produced by html``. Arrays are joined. */
export function html(strings, ...vals) {
  let out = '';
  strings.forEach((s, i) => { out += s + (i < vals.length ? val(vals[i]) : ''); });
  return new Raw(out);
}
export const render = (el, tpl) => { el.innerHTML = String(tpl); };

/** Event delegation: on(root, 'click', '[data-act="save"]', (e, target) => ...) */
export function on(root, type, selector, fn) {
  const h = (e) => { const t = e.target.closest(selector); if (t && root.contains(t)) fn(e, t); };
  root.addEventListener(type, h);
  return () => root.removeEventListener(type, h);
}
export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
export function formData(form) {
  const o = {};
  for (const el of form.elements) {
    if (!el.name) continue;
    if (el.type === 'radio') { if (el.checked) o[el.name] = el.value; else if (!(el.name in o)) o[el.name] = null; }
    else if (el.type === 'checkbox') o[el.name] = el.checked;
    else if (el.type === 'number') o[el.name] = el.value === '' ? null : Number(el.value);
    else o[el.name] = el.value.trim() === '' ? null : el.value.trim();
  }
  return o;
}

/* ---------- dates & formatting ---------- */
export const pad = (n) => String(n).padStart(2, '0');
export const iso = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const today = () => iso(new Date());
export const parseDate = (s) => { if (!s) return null; const [y, m, d] = s.slice(0, 10).split('-').map(Number); return new Date(y, m - 1, d); };
export const addDays = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
export const daysBetween = (a, b) => Math.round((parseDate(iso(b)) - parseDate(iso(a))) / 86400000);
export const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
export const DOW = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
export const fmtDate = (s, opts = { month: 'short', day: 'numeric' }) => (s ? parseDate(s).toLocaleDateString('en-CA', opts) : '');
export const fmtLong = (d = new Date()) => d.toLocaleDateString('en-CA', { weekday: 'long', month: 'long', day: 'numeric' });
export const fmtTime = (ts) => (ts ? new Date(ts).toLocaleTimeString('en-CA', { hour: 'numeric', minute: '2-digit' }) : '');
export const money = (n, dp = 2) => 'CA$' + Number(n || 0).toLocaleString('en-CA', { minimumFractionDigits: dp, maximumFractionDigits: dp });
export const ago = (ts) => {
  if (!ts) return '';
  const s = (Date.now() - new Date(ts).getTime()) / 1000;
  if (s < 60) return 'just now'; if (s < 3600) return `${Math.floor(s / 60)}m ago`; if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  const d = Math.floor(s / 86400); if (d === 1) return 'yesterday'; if (d < 30) return `${d} days ago`; if (d < 365) return `${Math.floor(d / 30)} mo ago`;
  return `${Math.floor(d / 365)}y ago`;
};
export const startOfWeek = (d = new Date()) => { const x = new Date(d); const k = (x.getDay() + 6) % 7; x.setDate(x.getDate() - k); x.setHours(0, 0, 0, 0); return x; }; // Monday

/* ---------- components (return html) ---------- */
export const card = ({ title = '', meta = '', body = '', cls = '', attrs = '' } = {}) => html`
  <section class="card ${cls}" ${raw(attrs)}>
    ${title || meta ? html`<div class="card-head"><h3 class="card-title">${title}</h3><span class="card-meta">${meta}</span></div>` : ''}
    ${body}
  </section>`;
export const pageHead = (title, sub = '', right = '') => html`
  <header class="page-head"><div><h1 class="page-title">${title}</h1>${sub ? html`<p class="page-sub">${sub}</p>` : ''}</div><div class="row wrap">${right}</div></header>`;
/** chips(items, active, act) — items: [[value,label]] or [value]; renders buttons with data-act and data-value */
export const chips = (items, active, act = 'chip') => html`<div class="chips">${items.map((it) => {
  const [v, l] = Array.isArray(it) ? it : [it, it];
  return html`<button class="chip ${String(v) === String(active) ? 'active' : ''}" data-act="${act}" data-value="${v}">${l}</button>`;
})}</div>`;
export const seg = (items, active, act = 'seg') => html`<div class="seg">${items.map((it) => {
  const [v, l] = Array.isArray(it) ? it : [it, it];
  return html`<button class="${String(v) === String(active) ? 'active' : ''}" data-act="${act}" data-value="${v}">${l}</button>`;
})}</div>`;
export const orb = (kind = 'pearl', size = 24, extra = '') => html`<span class="orb orb-pearl ${kind === 'rose' ? 'orb-rose' : kind === 'sky' ? 'orb-sky' : ''} ${extra}" style="width:${size}px;height:${size}px;--s:${size}px"></span>`;
export const progress = (pct) => html`<div class="progress"><span style="width:${Math.max(0, Math.min(100, pct || 0))}%"></span></div>`;
export const check = (on, act = 'toggle', id = '') => html`<button class="check ${on ? 'on' : ''}" data-act="${act}" data-id="${id}" aria-label="toggle"></button>`;
export const empty = (msg) => html`<div class="empty">${msg}</div>`;
const HOLOS = ['holo', 'holo-2', 'holo-3', 'holo-4'];
export const holoClass = (seed = '') => HOLOS[[...String(seed)].reduce((a, c) => a + c.charCodeAt(0), 0) % HOLOS.length];
/** Image thumb that falls back to a holographic gradient */
export const thumb = (url, seed = '', style = '') => html`<div class="thumb ${url ? '' : holoClass(seed)}" style="${url ? `background-image:url('${esc(url)}');` : ''}${style}"></div>`;
/** heatmap(levelsByDate: {date: 0..5}, start: Date, days) */
export function heatmap(levels, start, days) {
  const cells = [];
  const s = new Date(start); const lead = (s.getDay() + 6) % 7; // Monday-first rows
  for (let i = 0; i < lead; i++) cells.push('<i style="visibility:hidden"></i>');
  for (let i = 0; i < days; i++) { const d = iso(addDays(s, i)); const l = levels[d] || 0; cells.push(`<i class="l${l}" title="${d}"></i>`); }
  return raw(`<div class="heat">${cells.join('')}</div>`);
}

/* ---------- toast / modal / confirm ---------- */
let toastWrap;
/** toast(msg, ms, action?) — action = { label, onClick } adds a button (e.g. Undo). */
export function toast(msg, ms = 2600, action = null) {
  if (!toastWrap) { toastWrap = document.createElement('div'); toastWrap.className = 'toast-wrap'; toastWrap.setAttribute('role', 'status'); document.body.appendChild(toastWrap); }
  const t = document.createElement('div'); t.className = 'toast'; t.textContent = msg;
  if (action) {
    const b = document.createElement('button'); b.type = 'button'; b.className = 'toast-act'; b.textContent = action.label;
    b.onclick = () => { t.remove(); action.onClick(); };
    t.appendChild(b);
  }
  toastWrap.appendChild(t);
  setTimeout(() => t.remove(), ms);
}
/**
 * modal({ title, body: html, submitLabel, onSubmit(formDataObj, form) -> false to keep open, danger: {label, onClick}, onClose })
 * body should contain form fields with name="" attributes.
 */
export function modal({ title, body, submitLabel = 'Save', onSubmit, danger, wide = false, onClose }) {
  const ov = document.createElement('div'); ov.className = 'overlay';
  ov.innerHTML = String(html`<form class="modal" style="${wide ? 'width:min(760px,100%)' : ''}">
    <div class="spread"><h3>${title}</h3><button type="button" class="btn btn-ghost icon-btn" data-x aria-label="Close">✕</button></div>
    ${body}
    <div class="actions">${danger ? html`<button type="button" class="btn btn-ghost btn-danger" data-danger style="margin-right:auto">${danger.label}</button>` : ''}
      <button type="button" class="btn btn-ghost" data-x>${onSubmit ? 'Cancel' : 'Close'}</button>${onSubmit ? html`<button class="btn btn-primary">${submitLabel}</button>` : ''}</div>
  </form>`);
  let closed = false;
  const onKey = (e) => { if (e.key === 'Escape') close(); };
  const close = () => { if (closed) return; closed = true; document.removeEventListener('keydown', onKey); ov.remove(); onClose?.(); };
  document.addEventListener('keydown', onKey);
  ov.addEventListener('click', (e) => { if (e.target === ov || e.target.closest('[data-x]')) close(); });
  const form = ov.querySelector('form');
  form.addEventListener('submit', async (e) => { e.preventDefault(); const r = await onSubmit?.(formData(form), form); if (r !== false) close(); });
  if (danger) ov.querySelector('[data-danger]').onclick = async () => { const r = await danger.onClick(); if (r !== false) close(); };
  document.body.appendChild(ov);
  setTimeout(() => form.querySelector('input,textarea,select')?.focus(), 30);
  return { close, el: ov };
}
export const confirmBox = (msg) => new Promise((res) => {
  modal({ title: 'Are you sure?', body: html`<p class="ink2">${msg}</p>`, submitLabel: 'Yes', onSubmit: () => res(true), onClose: () => res(false) });
});
/** field helpers for modal bodies */
export const field = (label, input) => html`<label class="field">${label}${input}</label>`;
export const input = (name, value = '', type = 'text', attrs = '') => html`<input class="input" name="${name}" type="${type}" value="${value ?? ''}" ${raw(attrs)}>`;
export const textarea = (name, value = '', attrs = '') => html`<textarea class="textarea" name="${name}" ${raw(attrs)}>${value ?? ''}</textarea>`;
export const select = (name, options, value = '') => html`<select class="select" name="${name}">${options.map((o) => {
  const [v, l] = Array.isArray(o) ? o : [o, o];
  return html`<option value="${v}" ${String(v) === String(value ?? '') ? raw('selected') : ''}>${l}</option>`;
})}</select>`;

/* ---------- icons: Lucide only (see icons.js) ---------- */
/** lucide('house', 18) → inline SVG using currentColor */
export const lucide = (name, s = 18, sw = 2) => raw(`<svg class="lc lc-${name}" width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${LUCIDE[name] || ''}</svg>`);
const L = (name, d) => (s) => lucide(name, s || d);
export const icon = {
  home: L('house', 20), check: L('square-check', 20), cal: L('calendar', 20), menu: L('menu', 20), plus: L('plus', 20), x: L('x', 20),
  send: L('send', 18), search: L('search', 14), mic: L('mic', 20), share: L('share', 20), trash: L('trash-2', 16), edit: L('pencil', 16),
  chevron: L('chevron-right', 16), back: L('chevron-left', 16), link: L('link', 16), upload: L('upload', 16),
};

/* ---------- shared capture box (Home widget + Thought Dump + the phone's + sheet) ---------- */
/** One design everywhere: auto-growing text box, a Dictate (mic) button and an icon-only send. Wire it with wireCapture(). */
export const captureBox = ({ placeholder = 'Capture a thought, to-do, place, anything…', value = '', cls = '' } = {}) => html`
  <form class="capture-bar cap-box ${cls}" data-capture>
    <textarea name="text" rows="1" placeholder="${placeholder}" autocomplete="off" aria-label="Capture a thought">${value}</textarea>
    ${dictateBtn()}
    <button class="cap-send" aria-label="Send">${lucide('arrow-up', 18)}</button>
  </form>`;
/** Plain mic button: tap to dictate into a text box, tap again to stop. Wire it with wireDictate(). */
export const dictateBtn = () => html`<button type="button" class="dict-btn" data-dictate aria-label="Dictate" aria-pressed="false" title="Dictate">${lucide('mic', 18)}</button>`;
/**
 * Enter sends, Shift+Enter adds a line; the box grows with the text. The mic dictates into the box and never sends:
 * onSubmit(text, source) runs after the box is cleared, with source 'voice' if any of it was dictated, else 'text'.
 * Returns { stop } to end dictation (e.g. when a sheet closes).
 */
export function wireCapture(form, onSubmit, { onInput } = {}) {
  if (!form) return { stop() {} };
  const ta = form.querySelector('textarea');
  const send = form.querySelector('.cap-send');
  const grow = () => { ta.style.height = 'auto'; ta.style.height = Math.min(ta.scrollHeight, 180) + 'px'; send?.classList.toggle('ready', !!ta.value.trim()); };
  const mic = wireDictate(form.querySelector('[data-dictate]'), ta, { onChange: (v) => { grow(); onInput?.(v); } });
  const submit = () => {
    const text = ta.value.trim(); if (!text) { ta.focus(); return; }
    const source = mic.used ? 'voice' : 'text';
    mic.cancel(); ta.value = ''; grow(); onInput?.(''); onSubmit(text, source);
  };
  ta.addEventListener('input', () => { grow(); onInput?.(ta.value); });
  ta.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); submit(); } });
  form.addEventListener('submit', (e) => { e.preventDefault(); submit(); });
  requestAnimationFrame(grow);
  return { stop: () => mic.cancel() };
}
/**
 * wireDictate(button, textarea, { onChange }) — speech goes into the box after what's already there.
 * Tap to start, tap to stop; typing also stops it. Nothing speaks back and nothing is sent.
 * Returns { used, cancel() }: used = something was dictated since the last cancel; cancel() stops and drops late results.
 */
export function wireDictate(btn, ta, { onChange } = {}) {
  if (!btn || !ta) return { used: false, cancel() {} };
  let listening = false; let active = false;
  const ctl = { used: false, cancel() { active = false; ctl.used = false; d.stop(); } };
  const set = (on) => {
    listening = on;
    btn.classList.toggle('on', on); btn.setAttribute('aria-pressed', String(on));
    btn.setAttribute('aria-label', on ? 'Stop dictating' : 'Dictate'); btn.title = on ? 'Stop dictating' : 'Dictate';
    btn.innerHTML = String(lucide(on ? 'square' : 'mic', on ? 14 : 18));
  };
  const d = dictate({
    onText: (full, interim) => {
      if (!active) return;
      if (!ta.isConnected) { ctl.cancel(); return; } // the page re-rendered under us
      ta.value = full + (interim ? (full && !/\s$/.test(full) ? ' ' : '') + interim : '');
      ta.scrollTop = ta.scrollHeight; ctl.used = true; onChange?.(ta.value);
    },
    onState: (on) => { if (btn.isConnected) set(on); },
    onError: (err) => {
      set(false);
      toast(err === 'unsupported' ? 'Dictation isn’t supported in this browser. Try Safari or Chrome, or your keyboard’s mic.'
        : err === 'not-allowed' ? 'Microphone is blocked. Allow it in your browser settings.' : 'Dictation stopped. Tap the mic to carry on.');
    },
  });
  btn.addEventListener('click', () => {
    if (listening) { d.stop(); return; }
    const cur = ta.value.replace(/\s+$/, '');
    active = true; d.start(cur ? cur + ' ' : '');
  });
  ta.addEventListener('input', () => { if (listening) d.stop(); }); // typing takes over
  return ctl;
}

/* ---------- dropdown filters (replace rows of chips) ---------- */
/**
 * filterSelect(key, label, options, value, { all }) — a pill dropdown. options: [[value,label]] or [value].
 * The first option is "All" unless all === false. Listen with: on(el, 'change', '[data-filter]', (e, s) => s.dataset.filter / s.value)
 */
export const filterSelect = (key, label, options, value = '', { all = 'All' } = {}) => {
  const opts = (all === false ? [] : [['', all]]).concat(options.map((o) => (Array.isArray(o) ? o : [o, o])));
  const cur = opts.find(([v]) => String(v) === String(value ?? '')) || opts[0];
  return html`<label class="dd ${cur && cur[0] !== '' ? 'on' : ''}"><span class="dd-l">${label}</span><span class="dd-v">${cur ? cur[1] : ''}</span>${lucide('chevron-down', 14)}
    <select data-filter="${key}" aria-label="${label}">${opts.map(([v, l]) => html`<option value="${v}" ${String(v) === String(value ?? '') ? raw('selected') : ''}>${l}</option>`)}</select></label>`;
};

/* ---------- voice dictation (Web Speech API) ---------- */
/**
 * dictate({ onText(full, interim), onState(listening), lang }) → { start, stop, supported }.
 * Keeps listening across pauses until stop() so a whole journal entry can be spoken.
 */
export function dictate({ onText, onState, onError, lang = 'en-CA' } = {}) {
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SR) return { supported: false, start() { onError?.('unsupported'); }, stop() {} };
  let rec = null; let finalText = ''; let want = false;
  const make = () => {
    rec = new SR(); rec.lang = lang; rec.interimResults = true; rec.continuous = true;
    rec.onresult = (e) => {
      let interim = '';
      for (let i = e.resultIndex; i < e.results.length; i++) { const r = e.results[i]; if (r.isFinal) finalText += (finalText && !/\s$/.test(finalText) ? ' ' : '') + r[0].transcript.trim(); else interim += r[0].transcript; }
      onText?.(finalText, interim);
    };
    rec.onerror = (e) => { if (e.error === 'no-speech') return; want = false; onError?.(e.error); };
    rec.onend = () => { if (want) { try { rec.start(); return; } catch {} } onState?.(false); };
  };
  return {
    supported: true,
    start(prefix = '') { finalText = prefix; want = true; make(); try { rec.start(); onState?.(true); } catch { onState?.(false); } },
    stop() { want = false; try { rec?.stop(); } catch {} },
  };
}
