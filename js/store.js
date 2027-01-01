// Data layer. Two adapters with one API:
//   - local: browser localStorage (demo mode, works offline, no account)
//   - supabase: Postgres + Auth + Edge Functions (when config.js has a URL + anon key)
//
// API (all async):
//   db.list(table, { where: {field: value}, filter: fn, order: 'field' | '-field', limit })
//   db.get(table, id)
//   db.find(table, where)            -> first match or null
//   db.insert(table, obj | obj[])    -> inserted row(s)
//   db.update(table, id, patch)      -> updated row
//   db.upsertBy(table, keyFields, obj) -> insert or update the row matching keyFields
//   db.remove(table, id)
//   db.deleteHabit(id)              -> remove habit, logs and goal links together
//   db.on(table | '*', cb)           -> unsubscribe fn; cb(table) after any change
//   db.setting(key, fallback) / db.setSetting(key, value)
//   db.fn(name, body)                -> call a Supabase Edge Function (throws in local mode)
//   db.upload(file | blob | dataUrl, folder) -> where the file is kept: 'receipts/<user>/<folder>/<year>/<id>.jpg'
//                                       in Supabase Storage, or the data URL itself in demo mode
//   fileUrl(ref)                     -> a link that shows the file (a 1-hour signed URL for Storage files)
//   db.sweepFiles()                  -> delete Storage files no record uses any more (runs by itself; see below)
//   auth.user(), auth.signIn(email, password), auth.signUp(email, password), auth.magicLink(email), auth.signOut()

import { TABLES, SCHEMA } from './schema.js';

const cfg = window.MELOS_CONFIG || {};
export const MODE = cfg.supabaseUrl && cfg.supabaseAnonKey ? 'supabase' : 'local';

const listeners = new Map();
function emit(table) {
  for (const key of [table, '*']) (listeners.get(key) || []).forEach((cb) => { try { cb(table); } catch (e) { console.error(e); } });
}
const now = () => new Date().toISOString();
const uid = () => (crypto.randomUUID ? crypto.randomUUID() : 'id-' + Math.random().toString(36).slice(2) + Date.now().toString(36));

function applyQuery(rows, { where, filter, order, limit } = {}) {
  let out = rows;
  if (where) out = out.filter((r) => Object.entries(where).every(([k, v]) => (Array.isArray(v) ? v.includes(r[k]) : r[k] === v)));
  if (filter) out = out.filter(filter);
  if (order) {
    const desc = order.startsWith('-');
    const f = desc ? order.slice(1) : order;
    out = [...out].sort((a, b) => {
      const x = a[f] ?? '', y = b[f] ?? '';
      return (x > y ? 1 : x < y ? -1 : 0) * (desc ? -1 : 1);
    });
  }
  if (limit) out = out.slice(0, limit);
  return out;
}

/* ---------------- Local adapter ---------------- */
// Browser storage, with an in-memory fallback when storage is blocked (private modes, sandboxed previews).
export const LS = (() => {
  try { localStorage.setItem('melos:probe', '1'); localStorage.removeItem('melos:probe'); return localStorage; }
  catch { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) }; }
})();
const KEY = (t) => `melos:${t}`;
const local = {
  read(t) { try { return JSON.parse(LS.getItem(KEY(t)) || '[]'); } catch { return []; } },
  write(t, rows) { LS.setItem(KEY(t), JSON.stringify(rows)); },
  async list(t, q) { return applyQuery(local.read(t), q); },
  async get(t, id) { return local.read(t).find((r) => r.id === id) || null; },
  async insert(t, obj) {
    const rows = local.read(t);
    const many = Array.isArray(obj);
    const added = (many ? obj : [obj]).map((o) => ({ id: uid(), created_at: now(), updated_at: now(), ...o }));
    local.write(t, [...rows, ...added]);
    return many ? added : added[0];
  },
  async update(t, id, patch) {
    const rows = local.read(t);
    const i = rows.findIndex((r) => r.id === id);
    if (i < 0) return null;
    rows[i] = { ...rows[i], ...patch, updated_at: now() };
    local.write(t, rows);
    return rows[i];
  },
  async remove(t, id) { local.write(t, local.read(t).filter((r) => r.id !== id)); },
};

/* ---------------- Supabase adapter ---------------- */
let sb = null;
async function client() {
  if (sb) return sb;
  const { createClient } = await import('https://esm.sh/@supabase/supabase-js@2');
  sb = createClient(cfg.supabaseUrl, cfg.supabaseAnonKey, { auth: { persistSession: true, autoRefreshToken: true } });
  return sb;
}
const remote = {
  async list(t, q = {}) {
    const c = await client();
    let req = c.from(t).select('*');
    if (q.where) for (const [k, v] of Object.entries(q.where)) req = Array.isArray(v) ? req.in(k, v) : v === null ? req.is(k, null) : req.eq(k, v);
    if (q.order) { const desc = q.order.startsWith('-'); req = req.order(desc ? q.order.slice(1) : q.order, { ascending: !desc }); }
    if (q.limit && !q.filter) { const { data, error } = await req.limit(q.limit); if (error) throw error; return data; }
    // PostgREST caps responses (1000 rows by default): page through everything.
    if (!q.order) req = req.order('id'); // stable order so pages don't overlap
    const PAGE = 1000; let data = [];
    for (let from = 0; ; from += PAGE) {
      const { data: page, error } = await req.range(from, from + PAGE - 1);
      if (error) throw error;
      data = data.concat(page);
      if (page.length < PAGE) break;
    }
    return applyQuery(data, { filter: q.filter, limit: q.filter ? q.limit : undefined });
  },
  async get(t, id) { const c = await client(); const { data, error } = await c.from(t).select('*').eq('id', id).maybeSingle(); if (error) throw error; return data; },
  async insert(t, obj) {
    const c = await client();
    const rows = Array.isArray(obj) ? obj : [obj];
    let out = [];
    for (let i = 0; i < rows.length; i += 500) { // chunk big imports
      const { data, error } = await c.from(t).insert(rows.slice(i, i + 500)).select();
      if (error) throw error;
      out = out.concat(data);
    }
    return Array.isArray(obj) ? out : out[0];
  },
  async update(t, id, patch) { const c = await client(); const { data, error } = await c.from(t).update({ ...patch, updated_at: now() }).eq('id', id).select(); if (error) throw error; return data[0]; },
  async remove(t, id) { const c = await client(); const { error } = await c.from(t).delete().eq('id', id); if (error) throw error; },
};

const A = MODE === 'supabase' ? remote : local;

/* ---------------- Files: photos and receipts ---------------- */
// Supabase: the private 'receipts' bucket (migration 0001), one folder per user, so only the owner can read them.
// Records keep the path ('receipts/<user id>/journal/2026/<id>.jpg'); fileUrl() turns it into a signed link
// when it's shown (js/media.js does that for every <img>, link and background on the page).
// Demo mode: the data URL is stored as before.
const BUCKET = 'receipts';
const EXT = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/gif': 'gif', 'image/heic': 'heic', 'application/pdf': 'pdf' };
export const isStored = (ref) => typeof ref === 'string' && ref.startsWith(`${BUCKET}/`);
const blobToDataUrl = (b) => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = () => rej(r.error); r.readAsDataURL(b); });
export async function upload(file, folder = 'misc') {
  if (!file) return null;
  if (typeof file === 'string' && !file.startsWith('data:')) return file; // already a link
  if (MODE === 'local') return typeof file === 'string' ? file : blobToDataUrl(file);
  const blob = typeof file === 'string' ? await (await fetch(file)).blob() : file;
  const c = await client();
  const { data: { user } } = await c.auth.getUser();
  if (!user) throw new Error('Sign in to upload files');
  const path = `${user.id}/${folder.replace(/[^a-z0-9-]/gi, '')}/${new Date().getFullYear()}/${uid()}.${EXT[blob.type] || 'bin'}`;
  const { error } = await c.storage.from(BUCKET).upload(path, blob, { contentType: blob.type || 'application/octet-stream', cacheControl: '31536000', upsert: false });
  if (error) throw error;
  const ref = `${BUCKET}/${path}`;
  queueTrash([ref], GRACE.upload); // kept only if a record ends up using it (not when a form is cancelled)
  return ref;
}
// Signed links last an hour; they're cached for 50 minutes and asked for in batches.
const signed = new Map(); let pending = null;
export function fileUrl(ref) {
  if (MODE !== 'supabase' || !isStored(ref)) return Promise.resolve(ref);
  const hit = signed.get(ref);
  if (hit && hit.exp > Date.now()) return hit.p;
  if (!pending) { pending = new Map(); setTimeout(flushSigned, 0); }
  let res; const p = new Promise((r) => { res = r; });
  pending.set(ref, res); signed.set(ref, { p, exp: Date.now() + 50 * 60e3 });
  return p;
}
async function flushSigned() {
  const batch = pending; pending = null;
  const refs = [...batch.keys()];
  try {
    const c = await client();
    for (let i = 0; i < refs.length; i += 100) {
      const part = refs.slice(i, i + 100);
      const { data, error } = await c.storage.from(BUCKET).createSignedUrls(part.map((r) => r.slice(BUCKET.length + 1)), 3600);
      if (error) throw error;
      part.forEach((r, k) => { const u = data?.[k]?.signedUrl || null; if (!u) signed.delete(r); batch.get(r)(u); });
    }
  } catch (err) {
    console.error('signed links', err);
    for (const [r, res] of batch) { signed.delete(r); res(null); }
  }
}

/* ---------------- Cleaning up files ---------------- */
// When a record drops a file (photo replaced or removed, receipt changed, record deleted), the file goes on a
// to-delete list on this device. A sweep deletes it once it's due, and only if no record points at it any more,
// so Undo (which puts the old value back) keeps the file. Fresh uploads go on the list too, with a longer wait,
// so photos picked in a form that was then cancelled don't stay behind.
export const FILE_COLS = { people: ['avatar_url'], journal_entries: ['photos'], expenses: ['receipt_url'], wishlist_items: ['image_url'],
  places: ['photos'], trips: ['cover_url'], recipes: ['image_url'], saved_workouts: ['image_url'] };
const GRACE = { dropped: 15 * 60e3, upload: 12 * 3600e3 }; // Undo toasts last seconds; forms rarely stay open for hours
const TRASH = 'melos:file-trash';
/** Storage paths a row points at. */
export function fileRefs(t, row) {
  const out = [];
  for (const c of FILE_COLS[t] || []) for (const v of [].concat(row?.[c] ?? [])) if (isStored(v)) out.push(v);
  return out;
}
const readTrash = () => { try { return JSON.parse(LS.getItem(TRASH) || '[]'); } catch { return []; } };
function queueTrash(refs, wait) {
  if (MODE !== 'supabase' || !refs.length) return;
  const q = readTrash(); const due = Date.now() + wait;
  for (const ref of refs) { const hit = q.find((x) => x.ref === ref); if (hit) hit.due = due; else q.push({ ref, due }); } // the latest change sets the wait
  LS.setItem(TRASH, JSON.stringify(q));
}
/** Is any record still pointing at this file? null when a lookup failed: then it's neither deleted nor dropped. */
async function inUse(c, ref) {
  for (const [t, cols] of Object.entries(FILE_COLS)) for (const col of cols) {
    let req = c.from(t).select('id', { count: 'exact', head: true });
    req = SCHEMA[t]?.[col] === 'text[]' ? req.contains(col, [ref]) : req.eq(col, ref);
    const { count, error } = await req;
    if (error) return null;
    if (count > 0) return true;
  }
  return false;
}
let sweeping = false;
/** Delete the due files nothing uses. { all: true } also takes ones not due yet. → number deleted */
export async function sweepFiles({ all = false } = {}) {
  if (MODE !== 'supabase' || sweeping) return 0;
  sweeping = true;
  const started = Date.now();
  try {
    const due = readTrash().filter((x) => all || x.due <= started);
    if (!due.length) return 0;
    const c = await client();
    const gone = []; const retry = new Set();
    for (const { ref } of due) { const used = await inUse(c, ref); if (used === null) retry.add(ref); else if (!used) gone.push(ref); }
    for (let i = 0; i < gone.length; i += 100) {
      const { error } = await c.storage.from(BUCKET).remove(gone.slice(i, i + 100).map((r) => r.slice(BUCKET.length + 1)));
      if (error) throw error;
    }
    // Take what was handled off the list; anything queued again during the sweep has a later date and stays.
    const handled = new Map(due.filter((x) => !retry.has(x.ref)).map((x) => [x.ref, x.due]));
    LS.setItem(TRASH, JSON.stringify(readTrash().filter((x) => !handled.has(x.ref) || x.due > handled.get(x.ref))));
    gone.forEach((r) => signed.delete(r));
    return gone.length;
  } catch (err) { console.error('file sweep', err); return 0; }
  finally { sweeping = false; }
}
/** For tests: use a stand-in Supabase client. */
export const useClient = (c) => { sb = c; };

export const db = {
  mode: MODE,
  list: (t, q) => A.list(t, q),
  get: (t, id) => A.get(t, id),
  async find(t, where) { return (await A.list(t, { where, limit: 1 }))[0] || null; },
  async insert(t, obj) { const r = await A.insert(t, obj); emit(t); return r; },
  async update(t, id, patch) {
    const watch = MODE === 'supabase' && (FILE_COLS[t] || []).some((c) => c in patch);
    const before = watch ? await A.get(t, id).catch(() => null) : null;
    const r = await A.update(t, id, patch); emit(t);
    if (before) { const keep = new Set(fileRefs(t, r)); queueTrash(fileRefs(t, before).filter((x) => !keep.has(x)), GRACE.dropped); }
    return r;
  },
  async remove(t, id) {
    const before = MODE === 'supabase' && FILE_COLS[t] ? await A.get(t, id).catch(() => null) : null;
    await A.remove(t, id); emit(t);
    if (before) queueTrash(fileRefs(t, before), GRACE.dropped);
  },
  async deleteHabit(id) {
    if (MODE === 'supabase') {
      const c = await client();
      const { error } = await c.rpc('delete_habit', { p_habit_id: id });
      if (error) throw error;
    } else {
      const habits = local.read('habits');
      if (!habits.some((h) => h.id === id)) throw new Error('Habit not found');
      local.write('habit_logs', local.read('habit_logs').filter((l) => l.habit_id !== id));
      local.write('goals', local.read('goals').map((g) => (g.linked_habit_ids || []).includes(id)
        ? { ...g, linked_habit_ids: g.linked_habit_ids.filter((hid) => hid !== id), updated_at: now() } : g));
      local.write('habits', habits.filter((h) => h.id !== id));
    }
    for (const table of ['habit_logs', 'goals', 'habits']) emit(table);
  },
  async upsertBy(t, keys, obj) {
    const where = Object.fromEntries(keys.map((k) => [k, obj[k]]));
    const hit = await this.find(t, where);
    return hit ? this.update(t, hit.id, obj) : this.insert(t, obj);
  },
  on(table, cb) {
    if (!listeners.has(table)) listeners.set(table, new Set());
    listeners.get(table).add(cb);
    return () => listeners.get(table).delete(cb);
  },
  async setting(key, fallback = null) { const r = await this.find('settings', { key }); return r ? r.value : fallback; },
  async setSetting(key, value) { return this.upsertBy('settings', ['key'], { key, value }); },
  upload,
  fileUrl,
  sweepFiles,
  async fn(name, body) {
    if (MODE !== 'supabase') throw new Error('Edge Functions need Supabase (local demo mode).');
    const c = await client();
    const { data, error } = await c.functions.invoke(name, { body });
    if (error) throw error;
    return data;
  },
  async exportAll() {
    const out = {};
    for (const t of TABLES) out[t] = await A.list(t, {});
    return out;
  },
  async importAll(dump) {
    // Local exports carry user_id 'local' or none; let Postgres fill in the signed-in user.
    for (const t of TABLES) if (Array.isArray(dump[t]) && dump[t].length) {
      const rows = dump[t].map(({ user_id, ...r }) => r);
      if (MODE === 'local') { const have = new Set(local.read(t).map((r) => r.id)); await A.insert(t, rows.filter((r) => !have.has(r.id))); }
      else {
        // Keep only known columns; skip rows whose id already exists.
        const keep = new Set([...Object.keys(SCHEMA[t]), 'id', 'created_at', 'updated_at']);
        const clean = rows.map((r) => Object.fromEntries(Object.entries(r).filter(([k]) => keep.has(k))));
        const c = await client();
        for (let i = 0; i < clean.length; i += 500) {
          const { error } = await c.from(t).upsert(clean.slice(i, i + 500), { onConflict: 'id', ignoreDuplicates: true });
          if (error) throw error;
        }
      }
      emit(t);
    }
  },
  async resetLocal() { if (MODE !== 'local') return; for (const t of TABLES) LS.removeItem(KEY(t)); LS.removeItem('melos:seeded'); },
};

export const auth = {
  async user() {
    if (MODE === 'local') return { id: 'local', email: 'demo (this browser only)' };
    const c = await client();
    const { data } = await c.auth.getUser();
    return data.user;
  },
  async signIn(email, password) { const c = await client(); const { error } = await c.auth.signInWithPassword({ email, password }); if (error) throw error; },
  async signUp(email, password) { const c = await client(); const { error } = await c.auth.signUp({ email, password }); if (error) throw error; },
  async magicLink(email) { const c = await client(); const { error } = await c.auth.signInWithOtp({ email, options: { emailRedirectTo: location.origin + location.pathname } }); if (error) throw error; },
  async updatePassword(password) { const c = await client(); const { error } = await c.auth.updateUser({ password }); if (error) throw error; },
  async signOut() { if (MODE === 'local') return; const c = await client(); await c.auth.signOut(); },
  async onChange(cb) { if (MODE === 'local') return; const c = await client(); c.auth.onAuthStateChange((_e, s) => cb(s?.user || null)); },
};
