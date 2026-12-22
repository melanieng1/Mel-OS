// Expenses — mirrors the Notion expense tracker: month table with SUM, categories, monthly board, by card,
// Tax & adulting, AI quick-add and Notion CSV import.
import { html, render, on, pageHead, card, modal, field, input, select, textarea, toast, today, iso, fmtDate, money, seg, chips, parseDate, raw, lucide } from '../ui.js';
import { EXPENSE_CATEGORIES } from '../schema.js';
import { CAT_HUE, catIcon, catTag, monthKey, monthLabel, shiftMonth, sum, fmtD } from './c-util.js';
import { parseQuick, mapNotionCSV } from './c-expense-lib.js';
import { fileToDataUrl } from './d-img.js';
import { upload } from '../store.js';

const VIEWS = [['month', 'This month'], ['categories', 'Categories'], ['months', 'By month'], ['cards', 'By card'], ['tax', 'Tax & adulting']];
const ACCOUNTS = [['TFSA', 'Tax-Free Savings Account'], ['RRSP', 'Registered Retirement Savings Plan'], ['FHSA', 'First Home Savings Account']];
const m0 = (n) => money(n, 0);
const S = { q: '' }; // ledger search, kept while you move around the app
const undoToast = (msg, undo, ms = 6000) => toast(msg, ms, { label: 'Undo', onClick: async () => { await undo(); toast('Undone'); } });
// Receipts: a link (Drive, iCloud…) or a file kept in Storage (a data URL in demo mode).
const isFile = (u) => /^(data:|receipts\/)/.test(u || '');
const receiptField = (u) => (isFile(u)
  ? html`<label class="field">Receipt<input type="hidden" name="receipt_url" value="${u}"><span class="row small ink2" data-rcpt-file>${lucide('receipt', 14)} File attached
      <a class="btn btn-sm btn-ghost" href="${u}" target="_blank" rel="noopener noreferrer" data-open-receipt>Open</a><button type="button" class="btn btn-sm btn-ghost" data-act="rcpt-clear">Remove</button></span></label>`
  : field('Receipt link', input('receipt_url', u, 'url', 'placeholder="https://…"')));
/** Keep a picked receipt: photos are shrunk to 1600px, PDFs kept as they are. */
async function keepReceipt(file) {
  if (!file) return null;
  if (file.type === 'application/pdf') { if (file.size > 10e6) throw new Error('PDFs up to 10 MB'); return upload(file, 'receipts'); }
  return upload(await fileToDataUrl(file, 1600, 0.85), 'receipts');
}
/** Demo receipts are data URLs, which browsers won't open in a new tab: open them as a blob instead. */
export async function openReceipt(ev) {
  const a = ev.target.closest('a[href^="data:"]'); if (!a) return;
  ev.preventDefault(); ev.stopPropagation();
  const url = URL.createObjectURL(await (await fetch(a.href)).blob());
  window.open(url, '_blank', 'noopener'); setTimeout(() => URL.revokeObjectURL(url), 60e3);
}
const addCadence = (d, cad) => { const dt = parseDate(d); return iso(cad === 'yearly' ? new Date(dt.getFullYear() + 1, dt.getMonth(), dt.getDate()) : new Date(dt.getFullYear(), dt.getMonth() + 1, dt.getDate())); };

/* ---------- modals ---------- */
function expenseModal(db, e, ctxData) {
  const isNew = !e?.id;
  e = e || { date: today(), category: 'Food' };
  const body = html`
    <div class="c-form2">${field('Date', input('date', e.date, 'date', 'required'))}${field('Amount (CA$)', input('amount', e.amount, 'number', 'step="0.01" required'))}</div>
    ${field('Name', input('name', e.name, 'text', 'required placeholder="e.g. Paint night"'))}
    <div class="c-form2">${field('Location', input('location', e.location, 'text', 'list="c-locs"'))}${field('Category', select('category', EXPENSE_CATEGORIES, e.category))}</div>
    ${field('Card used', input('card', e.card, 'text', 'list="c-cards"'))}
    ${field('Notes', textarea('notes', e.notes, 'style="min-height:60px"'))}
    <label class="row small ink2"><input type="checkbox" name="tax_deductible" ${e.tax_deductible ? raw('checked') : ''}> Tax-deductible</label>
    ${receiptField(e.receipt_url)}
    <datalist id="c-cards">${ctxData.cards.map((c) => html`<option value="${c}">`)}</datalist>
    <datalist id="c-locs">${ctxData.locations.slice(0, 200).map((c) => html`<option value="${c}">`)}</datalist>`;
  const m = modal({
    title: isNew ? 'New expense' : 'Edit expense', body, submitLabel: isNew ? 'Add expense' : 'Save',
    onSubmit: async (f) => {
      const row = { ...f, amount: Number(f.amount) };
      if (isNew) { const added = await db.insert('expenses', row); undoToast(`Added ${row.name} · ${money(row.amount)}`, () => db.remove('expenses', added.id)); }
      else { await db.update('expenses', e.id, row); toast('Expense saved'); }
    },
    danger: isNew ? null : { label: 'Delete', onClick: async () => { const gone = { ...e }; await db.remove('expenses', e.id); undoToast(`Deleted ${e.name}`, () => db.insert('expenses', gone)); } },
  });
  m.el.addEventListener('click', (ev) => {
    if (ev.target.closest('[data-act="rcpt-clear"]')) { ev.target.closest('.field').outerHTML = String(receiptField('')); return; }
    openReceipt(ev);
  });
}

function subModal(db, s) {
  const isNew = !s?.id; s = s || { cadence: 'monthly', next_date: today(), category: 'Bills & Logistics' };
  modal({
    title: isNew ? 'New subscription or bill' : 'Edit subscription', submitLabel: 'Save',
    body: html`${field('Name', input('name', s.name, 'text', 'required'))}
      <div class="c-form2">${field('Amount (CA$)', input('amount', s.amount, 'number', 'step="0.01" required'))}${field('Billed', select('cadence', [['monthly', 'Monthly'], ['yearly', 'Yearly']], s.cadence))}</div>
      <div class="c-form2">${field('Next charge', input('next_date', s.next_date, 'date'))}${field('Card', input('card', s.card))}</div>
      ${field('Category', select('category', EXPENSE_CATEGORIES, s.category))}`,
    onSubmit: async (f) => { if (isNew) await db.insert('subscriptions', f); else await db.update('subscriptions', s.id, f); toast('Saved'); },
    danger: isNew ? null : { label: 'Delete', onClick: async () => { const gone = { ...s }; await db.remove('subscriptions', s.id); undoToast(`Removed ${s.name}`, () => db.insert('subscriptions', gone)); } },
  });
}

function taxModal(db, t, year, kind) {
  const isNew = !t?.id; t = t || { year, kind, label: kind === 'T2202' ? '' : kind };
  const isRoom = ['TFSA', 'RRSP', 'FHSA'].includes(t.kind);
  modal({
    title: isNew ? `Add ${t.kind}` : `Edit ${t.label || t.kind}`, submitLabel: 'Save',
    body: html`${field(isRoom ? 'Account' : 'Institution / program', input('label', t.label, 'text', 'required'))}
      <div class="c-form2">${field(isRoom ? 'Contributed this year (CA$)' : 'Eligible tuition (CA$)', input('amount', t.amount, 'number', 'step="0.01" min="0"'))}
      ${isRoom ? field('Contribution room (CA$)', input('room', t.room, 'number', 'step="0.01" min="0"')) : ''}</div>
      ${field('Notes', textarea('notes', t.notes, 'style="min-height:60px"'))}`,
    onSubmit: async (f) => { const row = { ...f, year: t.year, kind: t.kind }; if (isNew) await db.insert('tax_items', row); else await db.update('tax_items', t.id, row); toast('Saved'); },
    danger: isNew ? null : { label: 'Delete', onClick: async () => { const gone = { ...t }; await db.remove('tax_items', t.id); undoToast(`Removed ${t.label || t.kind}`, () => db.insert('tax_items', gone)); } },
  });
}

function receiptModal(db, e) {
  const m = modal({
    title: 'Add receipt', submitLabel: 'Save receipt',
    body: html`<p class="small ink2">${e.name} · ${money(e.amount)} · ${fmtDate(e.date, { month: 'short', day: 'numeric', year: 'numeric' })}</p>
      <label class="field">Photo or PDF<input class="input" name="receipt_file" type="file" accept="image/*,application/pdf"></label>
      <div class="tiny muted c-or">or</div>
      ${field('Receipt link (Drive, iCloud, Dropbox…)', input('receipt_url', isFile(e.receipt_url) ? '' : e.receipt_url, 'url', 'placeholder="https://…"'))}
      <div class="tiny" data-rcpt-err style="color:var(--danger)"></div>`,
    onSubmit: async (f, form) => {
      const file = form.querySelector('[name=receipt_file]').files[0];
      const err = (msg) => { form.querySelector('[data-rcpt-err]').textContent = msg; return false; };
      if (!file && !f.receipt_url) return err('Choose a file or paste a link.');
      const btn = form.querySelector('.btn-primary'); btn.disabled = true; btn.textContent = 'Saving…';
      try {
        const url = file ? await keepReceipt(file) : f.receipt_url;
        const before = e.receipt_url || null;
        await db.update('expenses', e.id, { receipt_url: url });
        toast('Receipt saved', 6000, { label: 'Undo', onClick: async () => { await db.update('expenses', e.id, { receipt_url: before }); toast('Undone'); } });
      } catch (x) { console.error(x); btn.disabled = false; btn.textContent = 'Save receipt'; return err(x.message || 'Couldn’t save that receipt.'); }
    },
  });
}

function importModal(db, existing) {
  let parsed = null;
  const m = modal({
    title: 'Import from Notion', wide: true, submitLabel: 'Import',
    body: html`<p class="small ink2">In Notion: ••• → Export → Markdown &amp; CSV. Pick the CSV here. Columns are matched automatically (Date, Name, Location, Category, Amount, Card Used, Notes); duplicates (same date, name and amount) are skipped.</p>
      <label class="c-file"><input type="file" accept=".csv,text/csv" data-file><span>${lucide('upload', 14)} Choose CSV file</span></label>
      <div data-prev></div>`,
    onSubmit: async () => {
      if (!parsed) { toast('Choose a CSV file first'); return false; }
      const rows = parsed.rows.filter((r) => !r._bad && !r._dup).map(({ _bad, _dup, ...r }) => ({ ...r, tax_deductible: false }));
      if (!rows.length) { toast('Nothing new to import'); return false; }
      const added = await db.insert('expenses', rows);
      undoToast(`Imported ${rows.length} expenses`, async () => { for (const r of added) await db.remove('expenses', r.id); }, 10000);
    },
  });
  const prev = m.el.querySelector('[data-prev]');
  m.el.querySelector('[data-file]').addEventListener('change', async (ev) => {
    const f = ev.target.files[0]; if (!f) return;
    parsed = mapNotionCSV(await f.text(), existing);
    const ok = parsed.rows.filter((r) => !r._bad && !r._dup), dup = parsed.rows.filter((r) => r._dup), bad = parsed.rows.filter((r) => r._bad);
    const fields = ['date', 'name', 'location', 'category', 'amount', 'card', 'notes'];
    prev.innerHTML = String(html`<div class="row wrap mt-8"><span class="tag holo">${ok.length} to import</span><span class="tag">${dup.length} duplicates skipped</span>${bad.length ? html`<span class="tag" style="color:var(--danger)">${bad.length} unreadable</span>` : ''}
        <span class="tiny muted">${f.name}</span></div>
      <div class="row wrap small muted mt-8">${fields.map((k) => html`<span class="c-map">${k} ← <b>${parsed.map[k] != null ? parsed.headers[parsed.map[k]] : '—'}</b></span>`)}</div>
      <div class="c-scroll mt-8" style="max-height:44vh"><table class="c-table"><thead><tr><th></th><th>Date</th><th>Name</th><th>Location</th><th>Category</th><th class="r">Amount</th><th>Card Used</th><th>Notes</th></tr></thead>
        <tbody>${parsed.rows.slice(0, 200).map((r) => html`<tr class="${r._dup || r._bad ? 'c-dim' : ''}"><td>${r._bad ? html`<span class="c-neg">${lucide('x', 13)}</span>` : r._dup ? 'dup' : lucide('check', 13)}</td><td>${r.date || '?'}</td><td>${r.name}</td><td>${r.location || ''}</td>
          <td>${catTag(r.category)}</td><td class="r num">${r.amount != null ? money(r.amount) : '?'}</td><td>${r.card || ''}</td><td class="truncate" style="max-width:160px">${r.notes || ''}</td></tr>`)}</tbody></table></div>
      ${parsed.rows.length > 200 ? html`<p class="tiny muted">Showing first 200 of ${parsed.rows.length} rows.</p>` : ''}`);
  });
}

/* ---------- views ---------- */
function monthView(ex, mk, cat, data) {
  const inMonth = ex.filter((e) => monthKey(e.date) === mk);
  const rows = (cat ? inMonth.filter((e) => e.category === cat) : inMonth).sort((a, b) => (a.date === b.date ? (a.created_at < b.created_at ? -1 : 1) : a.date < b.date ? -1 : 1));
  const total = sum(inMonth.map((e) => e.amount));
  const prevTotal = sum(ex.filter((e) => monthKey(e.date) === shiftMonth(mk, -1)).map((e) => e.amount));
  const byCat = EXPENSE_CATEGORIES.map((c) => [c, sum(inMonth.filter((e) => e.category === c).map((e) => e.amount))]).filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]);
  const diff = prevTotal ? (total - prevTotal) / prevTotal : null;
  const isCur = mk === monthKey(today());
  const defDate = isCur ? today() : `${mk}-01`;
  return html`
    <div class="spread wrap c-monthbar">
      <div class="seg c-yr"><button data-act="month" data-value="${shiftMonth(mk, -1)}" aria-label="Previous month">${lucide('chevron-left', 14)}</button><button class="active" disabled>${monthLabel(mk)}</button><button data-act="month" data-value="${shiftMonth(mk, 1)}" aria-label="Next month">${lucide('chevron-right', 14)}</button></div>
      ${chips([['', 'All'], ...EXPENSE_CATEGORIES.map((c) => [c, c])], cat || '', 'cat')}
    </div>
    <div class="grid cols-4 c-two mt-12">
      <div class="tile stat"><span class="label">Spent in ${monthLabel(mk, false)}</span><span class="value">${money(total)}</span></div>
      <div class="tile stat"><span class="label">vs ${monthLabel(shiftMonth(mk, -1), false)}</span><span class="value ${diff > 0 ? 'c-neg' : 'c-pos'}">${diff == null ? '–' : `${diff > 0 ? '+' : '−'}${Math.abs(Math.round(diff * 100))}%`}</span></div>
      <div class="tile stat"><span class="label">Transactions</span><span class="value">${inMonth.length}</span></div>
      <div class="tile stat"><span class="label">Top category</span><span class="value c-sm">${byCat[0] ? html`<span class="c-topcat">${catIcon(byCat[0][0], 18)} ${byCat[0][0]}</span>` : '–'}</span></div>
    </div>
    ${total ? html`<div class="c-share mt-12">${byCat.map(([c, v]) => html`<span class="c-${CAT_HUE[c]}" style="flex:${v}" title="${c} · ${money(v)}"></span>`)}</div>
      <div class="c-legend mt-8">${byCat.map(([c, v]) => html`<span><i class="c-${CAT_HUE[c]}"></i>${c} ${m0(v)}</span>`)}</div>` : ''}
    <div class="c-searchrow mt-20">${lucide('search', 14)}<input class="input" data-q placeholder="Search all expenses: name, place, card, notes" value="${S.q}" autocomplete="off" aria-label="Search all expenses"></div>
    <div data-results></div>
    <section class="card mt-12 c-tablecard" data-ledger>
      <div class="c-scroll"><table class="c-table c-ledger">
        <thead><tr><th>Date</th><th>Name</th><th>Location</th><th>Category</th><th class="r">Amount</th><th>Card Used</th><th>Notes</th></tr></thead>
        <tbody>${rows.map((e) => html`<tr data-act="edit" data-id="${e.id}"><td class="muted">${fmtD(e.date)}</td><td class="c-strong">${e.name}${e.tax_deductible ? html` <span class="c-flag" title="Tax-deductible">TAX</span>` : ''}${e.receipt_url ? html` <span class="c-rcpt" title="Receipt attached">${lucide('receipt', 12)}</span>` : ''}</td>
            <td>${e.location || ''}</td><td>${catTag(e.category)}</td><td class="r num">${money(e.amount)}</td><td>${e.card || ''}</td><td class="muted truncate c-notes">${e.notes || ''}</td></tr>`)}
          ${rows.length ? '' : html`<tr><td colspan="7" class="muted" style="text-align:center;padding:22px">No expenses ${cat ? `in ${cat} ` : ''}this month yet.</td></tr>`}
          <tr class="c-addrow">
            <td><input class="input" data-add="date" type="date" value="${defDate}"></td>
            <td><input class="input" data-add="name" placeholder="+ New expense"></td>
            <td><input class="input" data-add="location" placeholder="Location" list="c-locs-inline"></td>
            <td><select class="select" data-add="category">${EXPENSE_CATEGORIES.map((c) => html`<option ${c === (cat || 'Food') ? raw('selected') : ''}>${c}</option>`)}</select></td>
            <td><input class="input r" data-add="amount" type="number" step="0.01" placeholder="0.00"></td>
            <td><input class="input" data-add="card" placeholder="Card" list="c-cards-inline"></td>
            <td><div class="row"><input class="input" data-add="notes" placeholder="Notes"><button class="btn btn-sm btn-primary" data-act="addrow">Add</button></div></td>
          </tr>
        </tbody>
        <tfoot><tr><td colspan="4"><span class="caps">Sum</span> ${cat ? html`<span class="tiny muted">· ${cat}</span>` : ''}</td><td class="r num">${money(sum(rows.map((e) => e.amount)))}</td><td colspan="2" class="muted small">${rows.length} rows</td></tr></tfoot>
      </table></div>
      <datalist id="c-cards-inline">${data.cards.map((c) => html`<option value="${c}">`)}</datalist>
      <datalist id="c-locs-inline">${data.locations.slice(0, 200).map((c) => html`<option value="${c}">`)}</datalist>
    </section>`;
}

function categoriesView(ex) {
  const Y = String(new Date().getFullYear());
  const allT = sum(ex.map((e) => e.amount)); const yT = sum(ex.filter((e) => e.date.startsWith(Y)).map((e) => e.amount));
  const cur = monthKey(today()); const months = Array.from({ length: 12 }, (_, i) => shiftMonth(cur, i - 11));
  const cats = EXPENSE_CATEGORIES.map((c) => {
    const rows = ex.filter((e) => e.category === c);
    const per = months.map((mk) => sum(rows.filter((e) => monthKey(e.date) === mk).map((e) => e.amount)));
    const firstM = rows.length ? monthKey(rows.reduce((a, e) => (e.date < a ? e.date : a), rows[0].date)) : cur;
    let nM = 1; for (let k = firstM; k < cur; k = shiftMonth(k, 1)) nM++;
    return { c, total: sum(rows.map((e) => e.amount)), year: sum(rows.filter((e) => e.date.startsWith(Y)).map((e) => e.amount)), n: rows.length, per, avg: sum(rows.map((e) => e.amount)) / nM };
  }).sort((a, b) => b.total - a.total);
  return html`
    <div class="grid cols-2 mt-20">
      <section class="card c-bigcard holo"><span class="caps">All-time spending</span><span class="c-huge">${money(allT)}</span><span class="small ink2">${ex.length} expenses since ${ex.length ? fmtDate(ex.reduce((a, e) => (e.date < a ? e.date : a), ex[0].date), { month: 'long', year: 'numeric' }) : '–'}</span></section>
      <section class="card c-bigcard holo-3"><span class="caps">This year · ${Y}</span><span class="c-huge">${money(yT)}</span><span class="small ink2">≈ ${m0(yT / (new Date().getMonth() + 1))} a month</span></section>
    </div>
    <div class="grid cols-3 mt-20">${cats.map((x) => {
      const mx = Math.max(...x.per, 1);
      return html`<section class="card c-catcard">
        <div class="spread"><div class="row"><span class="c-emoji c-${CAT_HUE[x.c]}">${catIcon(x.c, 16)}</span><span class="card-title">${x.c}</span></div><span class="small muted">${allT ? Math.round((x.total / allT) * 100) : 0}%</span></div>
        <div class="c-hval">${money(x.total)}</div>
        <div class="c-mini">${x.per.map((v, i) => html`<span class="c-${CAT_HUE[x.c]}" style="height:${Math.max(4, (v / mx) * 100)}%" title="${monthLabel(months[i], false)} · ${money(v)}"></span>`)}</div>
        <div class="spread small"><span class="muted">This year</span><span class="num">${money(x.year)}</span></div>
        <div class="spread small"><span class="muted">Avg / month</span><span class="num">${money(x.avg)}</span></div>
        <div class="spread small"><span class="muted">Transactions</span><span class="num">${x.n}</span></div>
      </section>`;
    })}</div>`;
}

function monthsBoard(ex, year) {
  const ys = String(year);
  const keys = [...new Set(ex.filter((e) => e.date.startsWith(ys)).map((e) => monthKey(e.date)))].sort().reverse();
  if (!keys.length) return html`<div class="card mt-20"><div class="empty">No expenses in ${year}.</div></div>`;
  return html`<div class="c-board mt-20">${keys.map((k) => {
    const rows = ex.filter((e) => monthKey(e.date) === k).sort((a, b) => (a.date < b.date ? 1 : -1));
    return html`<section class="c-col">
      <header class="c-colhead"><div class="spread"><span class="card-title">${monthLabel(k, false)}</span><span class="small muted">${rows.length}</span></div>
        <div class="c-coltotal">${money(sum(rows.map((e) => e.amount)))}</div></header>
      <div class="c-colbody">${rows.map((e) => html`<button class="c-excard" data-act="edit" data-id="${e.id}">
        <div class="spread"><span class="c-strong truncate">${e.name}</span><span class="num">${money(e.amount)}</span></div>
        <div class="row wrap">${catTag(e.category)}<span class="tiny muted">${fmtD(e.date)}${e.card ? ` · ${e.card}` : ''}</span></div></button>`)}</div>
    </section>`;
  })}</div>`;
}

function cardsView(ex) {
  const mk = monthKey(today()); const Y = String(new Date().getFullYear());
  const groups = {};
  for (const e of ex) (groups[e.card || 'No card'] ||= []).push(e);
  const list = Object.entries(groups).map(([name, rows]) => ({ name, rows, total: sum(rows.map((e) => e.amount)) })).sort((a, b) => b.total - a.total);
  const allT = sum(list.map((x) => x.total));
  const skins = ['holo', 'holo-2', 'holo-3', 'holo-4'];
  return html`<div class="grid cols-2 mt-20">${list.map((x, i) => {
    const byCat = EXPENSE_CATEGORIES.map((c) => [c, sum(x.rows.filter((e) => e.category === c).map((e) => e.amount))]).filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]);
    const recent = [...x.rows].sort((a, b) => (a.date < b.date ? 1 : -1)).slice(0, 4);
    return html`<section class="card c-cardcard">
      <div class="c-ccard ${skins[i % 4]}"><span class="c-chip"></span><span class="c-ccname">${x.name}</span><span class="tiny ink2">${x.rows.length} transactions · ${allT ? Math.round((x.total / allT) * 100) : 0}% of spending</span></div>
      <div class="c-stats3">
        <div><span class="tiny muted">All time</span><span class="c-big">${m0(x.total)}</span></div>
        <div><span class="tiny muted">${Y}</span><span class="c-big">${m0(sum(x.rows.filter((e) => e.date.startsWith(Y)).map((e) => e.amount)))}</span></div>
        <div><span class="tiny muted">This month</span><span class="c-big">${m0(sum(x.rows.filter((e) => monthKey(e.date) === mk).map((e) => e.amount)))}</span></div>
      </div>
      <div class="c-share">${byCat.map(([c, v]) => html`<span class="c-${CAT_HUE[c]}" style="flex:${v}" title="${c} · ${money(v)}"></span>`)}</div>
      <div class="c-legend">${byCat.slice(0, 3).map(([c, v]) => html`<span><i class="c-${CAT_HUE[c]}"></i>${c} ${m0(v)}</span>`)}</div>
      <div>${recent.map((e) => html`<div class="list-row c-click" data-act="edit" data-id="${e.id}"><span class="tiny muted c-dcol">${fmtD(e.date)}</span><span class="grow truncate">${e.name}</span><span class="num">${money(e.amount)}</span></div>`)}</div>
    </section>`;
  })}</div>`;
}

const rollNext = (s) => {
  if (!s.next_date) return null;
  let dt = parseDate(s.next_date); const t = today();
  for (let i = 0; i < 400 && iso(dt) < t; i++) dt = s.cadence === 'yearly' ? new Date(dt.getFullYear() + 1, dt.getMonth(), dt.getDate()) : new Date(dt.getFullYear(), dt.getMonth() + 1, dt.getDate());
  return iso(dt);
};

function taxView(ex, subs, tax, year) {
  const ys = String(year);
  const items = tax.filter((t) => t.year === year);
  const t2202 = items.filter((t) => t.kind === 'T2202');
  const ded = ex.filter((e) => e.tax_deductible && e.date.startsWith(ys)).sort((a, b) => (a.date < b.date ? 1 : -1));
  const receipts = ex.filter((e) => e.receipt_url && e.date.startsWith(ys)).sort((a, b) => (a.date < b.date ? 1 : -1));
  const missing = ded.filter((e) => !e.receipt_url);
  const subsS = subs.map((s) => ({ ...s, next: rollNext(s) })).sort((a, b) => ((a.next || '9') < (b.next || '9') ? -1 : 1));
  const monthly = sum(subs.map((s) => (s.cadence === 'yearly' ? s.amount / 12 : s.amount)));
  const tuition = sum(t2202.map((t) => t.amount));
  return html`
    <div class="grid c-tax-top mt-20">
      ${card({
        title: 'Tuition · T2202', meta: `${year} tax year`, cls: 'c-t2202',
        body: html`${t2202.length ? t2202.map((t) => html`<div class="c-click" data-act="tax" data-id="${t.id}">
            <div class="c-hval">${money(t.amount)}</div><div class="small ink2">${t.label}</div>${t.notes ? html`<div class="tiny muted">${t.notes}</div>` : ''}</div>`)
          : html`<p class="small muted">No tuition slips for ${year}.</p>`}
          ${tuition ? html`<div class="tile"><div class="spread small"><span class="ink2">Federal tuition credit (15%)</span><b class="num">≈ ${money(tuition * 0.15)}</b></div>
            <div class="spread small mt-8"><span class="ink2">Ontario credit</span><span class="muted">eliminated in 2017</span></div></div>` : ''}
          <button class="btn btn-sm" data-act="newtax" data-kind="T2202">${lucide('plus', 12)} Add T2202</button>`,
      })}
      <div class="grid cols-3 c-rooms">${ACCOUNTS.map(([k, long]) => {
        const it = items.find((t) => t.kind === k);
        if (!it) return html`<section class="card c-room"><span class="caps">${k}</span><p class="small muted">${long}</p><button class="btn btn-sm" data-act="newtax" data-kind="${k}">Set ${year} room</button></section>`;
        const left = (it.room || 0) - (it.amount || 0); const p = it.room ? Math.min(100, ((it.amount || 0) / it.room) * 100) : 0;
        return html`<section class="card c-room c-click" data-act="tax" data-id="${it.id}">
          <div class="spread"><span class="caps">${k}</span><span class="tiny muted">${it.notes || ''}</span></div>
          <div><div class="c-hval">${m0(left)}</div><div class="small muted">room left of ${m0(it.room)}</div></div>
          <div class="progress"><span style="width:${p}%"></span></div>
          <div class="tiny ink2">${m0(it.amount)} contributed in ${year}</div></section>`;
      })}</div>
    </div>
    <div class="grid cols-2 mt-20">
      ${card({
        title: 'Tax-deductible expenses', meta: `${ded.length} · ${money(sum(ded.map((e) => e.amount)))}`,
        body: ded.length ? html`<div class="c-dedlist">${ded.map((e) => html`<div class="list-row c-click" data-act="edit" data-id="${e.id}"><span class="tiny muted c-dcol">${fmtD(e.date)}</span>
            <div class="grow"><div class="truncate">${e.name}</div><div class="tiny muted">${e.notes || e.category}</div></div>
            ${e.receipt_url ? html`<span class="tag">${lucide('receipt', 11)} receipt</span>` : html`<button class="btn btn-sm btn-ghost" data-act="receipt" data-id="${e.id}">${lucide('plus', 12)} receipt</button>`}
            <span class="num">${money(e.amount)}</span></div>`)}
            <div class="spread c-sumline"><span class="caps">Total</span><b class="num">${money(sum(ded.map((e) => e.amount)))}</b></div></div>`
          : html`<div class="empty">Flag an expense as tax-deductible from its edit sheet.</div>`,
      })}
      ${card({
        title: 'Receipts vault', meta: `${receipts.length} saved${missing.length ? ` · ${missing.length} missing` : ''}`,
        body: html`${receipts.length ? html`<div class="c-receipts">${receipts.map((e) => html`<a class="c-receipt" href="${e.receipt_url}" target="_blank" rel="noopener noreferrer">
            <span class="c-paper holo-2">${lucide('receipt', 22, 1.6)}</span><span class="small truncate c-strong">${e.name}</span><span class="tiny muted">${fmtD(e.date)} · ${money(e.amount)}</span></a>`)}</div>`
          : html`<div class="empty">No receipts saved for ${year}.</div>`}
          ${missing.length ? html`<div class="tile"><div class="small ink2">Missing receipts for deductible expenses</div>${missing.slice(0, 5).map((e) => html`<div class="spread small mt-8"><span class="truncate">${e.name} · ${fmtD(e.date)}</span><button class="btn btn-sm" data-act="receipt" data-id="${e.id}">Add link</button></div>`)}</div>` : ''}`,
      })}
    </div>
    ${card({
      title: 'Subscriptions & recurring bills', cls: 'mt-20',
      meta: `${money(monthly)} / month · ${money(monthly * 12)} / year`,
      body: html`<div class="c-scroll"><table class="c-table">
          <thead><tr><th>Name</th><th class="r">Amount</th><th>Billed</th><th>Next charge</th><th>Card</th><th>Category</th><th class="r">Per year</th><th></th></tr></thead>
          <tbody>${subsS.map((s) => html`<tr data-act="sub" data-id="${s.id}"><td class="c-strong">${s.name}</td><td class="r num">${money(s.amount)}</td><td class="muted">${s.cadence === 'yearly' ? 'Yearly' : 'Monthly'}</td>
            <td>${s.next ? fmtDate(s.next, { weekday: 'short', month: 'short', day: 'numeric' }) : '–'}${s.next && s.next <= iso(new Date(Date.now() + 7 * 864e5)) ? html` <span class="tag holo">soon</span>` : ''}</td>
            <td>${s.card || ''}</td><td>${catTag(s.category)}</td><td class="r num">${money(s.cadence === 'yearly' ? s.amount : s.amount * 12)}</td>
            <td class="r">${s.next && s.next <= iso(new Date(Date.now() + 7 * 864e5)) ? html`<button class="btn btn-sm ${s.next <= today() ? '' : 'btn-ghost'}" data-act="logsub" data-id="${s.id}" title="Add this charge to Expenses and move the next date on">${lucide('calendar-check', 13)} Log charge</button>` : ''}</td></tr>`)}</tbody>
          <tfoot><tr><td><span class="caps">Total</span></td><td class="r num">${money(monthly)}<span class="tiny muted"> /mo</span></td><td colspan="4"></td><td class="r num">${money(monthly * 12)}</td><td></td></tr></tfoot>
        </table></div>
        <div><button class="btn btn-sm" data-act="newsub">${lucide('plus', 12)} Add subscription or bill</button></div>`,
    })}`;
}

/* ---------- page ---------- */
export default {
  title: 'Expenses',
  async render(el, ctx) {
    const { db } = ctx;
    const q = ctx.query;
    const view = VIEWS.some(([v]) => v === q.get('view')) ? q.get('view') : 'month';
    const mk = /^\d{4}-\d{2}$/.test(q.get('m') || '') ? q.get('m') : monthKey(today());
    const cy = new Date().getFullYear();
    const year = Number(q.get('year')) || cy;
    const cat = q.get('cat') || '';
    const [ex, subs, tax] = await Promise.all([db.list('expenses', { order: 'date' }), db.list('subscriptions'), db.list('tax_items')]);
    const freq = (f) => { const c = {}; for (const e of ex) if (e[f]) c[e[f]] = (c[e[f]] || 0) + 1; return Object.keys(c).sort((a, b) => c[b] - c[a]); };
    const data = { cards: freq('card'), locations: freq('location') };
    const go = (patch) => {
      const p = new URLSearchParams({ view, m: mk, ...(view === 'month' && cat ? { cat } : {}), ...(year !== cy ? { year } : {}) });
      for (const [k, v] of Object.entries(patch)) { if (v === '' || v == null) p.delete(k); else p.set(k, v); }
      ctx.navigate(`expenses?${p}`);
    };
    const thisMonth = sum(ex.filter((e) => monthKey(e.date) === monthKey(today())).map((e) => e.amount));

    const body = view === 'month' ? monthView(ex, mk, cat, data)
      : view === 'categories' ? categoriesView(ex)
      : view === 'months' ? html`<div class="row mt-20">${yearPick(year)}<span class="small muted">Total ${money(sum(ex.filter((e) => e.date.startsWith(String(year))).map((e) => e.amount)))}</span></div>${monthsBoard(ex, year)}`
      : view === 'cards' ? cardsView(ex)
      : html`<div class="row mt-20">${yearPick(year)}</div>${taxView(ex, subs, tax, year)}`;

    render(el, html`<div class="pg-expenses">
      ${pageHead('Expenses', `${money(thisMonth)} spent in ${monthLabel(monthKey(today()), false)} · ${ex.length} expenses tracked`,
        html`<button class="btn" data-act="import">${lucide('upload', 14)} Import CSV</button><button class="btn btn-primary" data-act="new">${lucide('plus', 15)} Add expense</button>`)}
      <div class="c-quick">
        <span class="c-spark">${lucide('sparkles', 14)}</span>
        <input data-quick placeholder="Quick add: “28 paint night evana cafe rbc”" autocomplete="off" aria-label="Quick add expense">
        <button type="button" class="cap-send" data-act="quicksave" aria-label="Add expense">${lucide('arrow-up', 18)}</button>
      </div>
      <div class="c-preview" data-preview></div>
      <div class="c-views">${seg(VIEWS, view, 'view')}</div>
      ${body}
    </div>`);

    const qi = el.querySelector('[data-quick]'); const pv = el.querySelector('[data-preview]');
    const qsend = el.querySelector('[data-act="quicksave"]');
    let parsed = null;
    const paint = () => {
      const v = qi.value.trim(); parsed = v ? parseQuick(v, data) : null;
      qsend.classList.toggle('ready', !!(parsed && parsed.amount != null && parsed.name)); // black once it can be saved
      if (!parsed) { pv.innerHTML = ''; return; }
      const p = parsed;
      pv.innerHTML = String(html`<div class="row wrap">
        <span class="chip active num">${p.amount != null ? money(p.amount) : 'amount?'}</span>
        <span class="chip">${p.name || 'name?'}</span>
        ${p.location ? html`<span class="chip">${lucide('map-pin', 12)} ${p.location}</span>` : ''}
        ${catTag(p.category)}
        ${p.card ? html`<span class="chip">${lucide('credit-card', 12)} ${p.card}</span>` : ''}
        <span class="chip">${lucide('calendar', 12)} ${p.date === today() ? 'Today' : fmtDate(p.date, { weekday: 'short', month: 'short', day: 'numeric' })}</span>
        <span class="tiny muted">${p.amount != null && p.name ? 'Enter to save' : 'Add an amount, e.g. 28'}</span>
        <button class="btn btn-sm btn-ghost" data-act="quickedit">Edit details</button></div>`);
    };
    qi.addEventListener('input', paint);
    async function quickSave() {
      if (!parsed || parsed.amount == null || !parsed.name) { toast('Add an amount and a name, e.g. “28 paint night”'); qi.focus(); return; }
      const row = { date: parsed.date, name: parsed.name, location: parsed.location || null, category: parsed.category, amount: parsed.amount, card: parsed.card || null, notes: null, tax_deductible: false };
      qi.value = ''; paint();
      const added = await db.insert('expenses', row);
      undoToast(`Added ${row.name} · ${money(row.amount)}`, () => db.remove('expenses', added.id));
    }
    qi.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); quickSave(); } });

    // Search all expenses (any month): shows matches above this month's table.
    const results = el.querySelector('[data-results]');
    const paintSearch = () => {
      if (!results) return;
      const q = S.q.trim().toLowerCase();
      el.querySelector('[data-ledger]')?.classList.toggle('hidden', !!q);
      if (!q) { results.innerHTML = ''; return; }
      const hits = ex.filter((e) => [e.name, e.location, e.card, e.notes, e.category, String(e.amount)].join(' ').toLowerCase().includes(q)).sort((a, b) => (a.date < b.date ? 1 : -1));
      render(results, html`<section class="card mt-12 c-tablecard"><div class="c-scroll"><table class="c-table c-ledger">
        <thead><tr><th>Date</th><th>Name</th><th>Location</th><th>Category</th><th class="r">Amount</th><th>Card Used</th><th>Notes</th></tr></thead>
        <tbody>${hits.slice(0, 200).map((e) => html`<tr data-act="edit" data-id="${e.id}"><td class="muted">${fmtD(e.date)}${e.date.slice(0, 4) !== today().slice(0, 4) ? `, ${e.date.slice(0, 4)}` : ''}</td><td class="c-strong">${e.name}</td>
          <td>${e.location || ''}</td><td>${catTag(e.category)}</td><td class="r num">${money(e.amount)}</td><td>${e.card || ''}</td><td class="muted truncate c-notes">${e.notes || ''}</td></tr>`)}
          ${hits.length ? '' : html`<tr><td colspan="7" class="muted" style="text-align:center;padding:22px">No expenses match “${S.q.trim()}”.</td></tr>`}</tbody>
        <tfoot><tr><td colspan="4"><span class="caps">Sum</span> <span class="tiny muted">· ${hits.length} match${hits.length === 1 ? '' : 'es'}${hits.length > 200 ? ', first 200 shown' : ''}</span></td><td class="r num">${money(sum(hits.map((e) => e.amount)))}</td><td colspan="2"></td></tr></tfoot>
      </table></div></section>`);
    };
    paintSearch();
    const offSearch = on(el, 'input', '[data-q]', (e, t) => { S.q = t.value; paintSearch(); });

    // Log a subscription charge as an expense and move its next date on, with Undo.
    const logSub = async (s) => {
      if (!s) return;
      const due = rollNext(s) || today();
      const date = due <= today() ? due : today();
      const added = await db.insert('expenses', { date, name: s.name, location: null, category: s.category || 'Bills & Logistics', amount: Number(s.amount), card: s.card || null, notes: s.cadence === 'yearly' ? 'Yearly subscription' : 'Subscription', tax_deductible: false });
      const was = s.next_date;
      await db.update('subscriptions', s.id, { next_date: addCadence(due, s.cadence) });
      undoToast(`Logged ${s.name} · ${money(s.amount)}`, async () => { await db.remove('expenses', added.id); await db.update('subscriptions', s.id, { next_date: was }); });
    };

    const addRow = async () => {
      const g = (k) => el.querySelector(`[data-add="${k}"]`)?.value.trim() || null;
      const amount = Number(g('amount'));
      if (!g('name') || !g('amount') || Number.isNaN(amount)) { toast('Add at least a name and an amount'); return; }
      const added = await db.insert('expenses', { date: g('date') || today(), name: g('name'), location: g('location'), category: g('category') || 'Miscellaneous', amount, card: g('card'), notes: g('notes'), tax_deductible: false });
      undoToast(`Added ${added.name} · ${money(amount)}`, () => db.remove('expenses', added.id));
    };
    const offKey = on(el, 'keydown', '[data-add]', (e) => { if (e.key === 'Enter') { e.preventDefault(); addRow(); } });
    const offRcpt = on(el, 'click', '.c-receipt', (e) => openReceipt(e));
    const offClick = on(el, 'click', '[data-act]', (e, b) => {
      const a = b.dataset.act; const id = b.dataset.id;
      if (a === 'view') return go({ view: b.dataset.value, cat: '' });
      if (a === 'month') return go({ m: b.dataset.value });
      if (a === 'cat') return go({ cat: b.dataset.value });
      if (a === 'year') return go({ year: b.dataset.value });
      if (a === 'new') return expenseModal(db, null, data);
      if (a === 'import') return importModal(db, ex);
      if (a === 'addrow') return addRow();
      if (a === 'quicksave') return quickSave();
      if (a === 'quickedit' && parsed) return expenseModal(db, { ...parsed, id: null }, data);
      if (a === 'edit') { e.stopPropagation(); const x = ex.find((r) => r.id === id); if (x) expenseModal(db, x, data); return; }
      if (a === 'receipt') { e.stopPropagation(); const x = ex.find((r) => r.id === id); if (x) receiptModal(db, x); return; }
      if (a === 'sub') return subModal(db, subs.find((s) => s.id === id));
      if (a === 'newsub') return subModal(db, null);
      if (a === 'logsub') return logSub(subs.find((s) => s.id === id));
      if (a === 'tax') return taxModal(db, tax.find((t) => t.id === id), year);
      if (a === 'newtax') return taxModal(db, null, year, b.dataset.kind);
    });
    return () => { offKey(); offRcpt(); offClick(); offSearch(); };
  },
};

const yearPick = (y) => html`<div class="seg c-yr"><button data-act="year" data-value="${y - 1}" aria-label="Previous year">‹</button><button class="active" disabled>${y}</button><button data-act="year" data-value="${y + 1}" aria-label="Next year">›</button></div>`;
