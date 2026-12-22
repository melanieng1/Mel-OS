// Account: who's signed in, connection mode, integrations setup, data export/import, install guide.
import { html, render, on, pageHead, card, toast, modal, field, input, confirmBox, lucide } from '../ui.js';
import { MODE, auth } from '../store.js';
import { TABLES } from '../schema.js';
import { shareUrl } from './d-travel-common.js';
import { DEFAULT_SHARE } from './d-share-view.js';

const cfg = window.MELOS_CONFIG || {};
const fnUrl = (name) => (cfg.supabaseUrl ? `${cfg.supabaseUrl.replace(/\/$/, '')}/functions/v1/${name}` : `https://<your-project>.supabase.co/functions/v1/${name}`);

const codeBox = (text) => html`<div class="code-box"><code>${text}</code><button type="button" class="btn btn-sm btn-ghost" data-act="copy" data-text="${text}" aria-label="Copy">${lucide('copy', 13)}</button></div>`;

const SHARE_FIELDS = [['scores', 'scores'], ['tips', 'tips'], ['photos', 'photos'], ['notes', 'private notes']];
function shareFields(t) {
  const o = { ...DEFAULT_SHARE, ...(t.share_options || {}) };
  const on = SHARE_FIELDS.filter(([k]) => o[k]).map(([, l]) => l);
  return on.length ? `Shows stops + ${on.join(', ')}` : 'Shows stops only';
}

function sizeOf(dump) {
  const bytes = new Blob([JSON.stringify(dump)]).size;
  return bytes > 1e6 ? (bytes / 1e6).toFixed(1) + ' MB' : Math.max(1, Math.round(bytes / 1e3)) + ' KB';
}

export default {
  title: 'Account',
  manualRefresh: true,
  async render(el, ctx) {
    const { db } = ctx;
    const user = await auth.user().catch(() => null);
    const name = await db.setting('profile.name', 'Melanie');
    const dump = await db.exportAll();
    const counts = TABLES.filter((t) => t !== 'settings').map((t) => [t, (dump[t] || []).length]).filter(([, n]) => n);
    const total = counts.reduce((a, [, n]) => a + n, 0);
    const local = MODE === 'local';
    const shared = (dump.trips || []).filter((t) => t.share_enabled && t.share_token).sort((a, b) => String(b.start_date).localeCompare(String(a.start_date)));

    render(el, html`<div class="pg-account">
      ${pageHead('Account', local ? 'Demo mode: your data lives only in this browser' : 'Signed in · synced everywhere')}

      <div class="grid cols-2">
        ${card({
          title: 'You',
          meta: local ? html`<span class="tag">Demo</span>` : html`<span class="tag holo">Private</span>`,
          body: html`<form class="stack" data-form="profile">
            ${field('Name used in greetings', input('name', name))}
            <div class="list-row"><span class="muted">Signed in as</span><span style="margin-left:auto">${user?.email || '—'}</span></div>
            <div class="row wrap">
              <button class="btn btn-sm">Save name</button>
              ${local ? '' : html`<button type="button" class="btn btn-sm" data-act="password">Change password</button>
              <button type="button" class="btn btn-sm btn-ghost" data-act="signout">Sign out</button>`}
            </div></form>`,
        })}

        ${card({
          title: 'Where your data lives',
          meta: local ? 'This browser' : 'Supabase',
          body: local
            ? html`<p class="ink2">You're in <b>demo mode</b>: everything is stored in this browser only, so it won't show up on your phone or survive clearing site data.</p>
              <p class="ink2">To sign in from iPhone, iPad and laptop with one private account, connect the free Supabase backend:</p>
              <ol class="steps">
                <li>Create a free Supabase project and run the SQL files in <code>supabase/migrations</code> in order (0001 to 0004).</li>
                <li>Paste the project URL and <b>anon</b> key into <code>config.js</code> (never the service-role key).</li>
                <li>Deploy to GitHub Pages and sign in. README.md has every step.</li>
                <li>Export your demo data below first if you want to keep it, then import it after signing in.</li>
              </ol>`
            : html`<p class="ink2">Your data is stored in your private Supabase database. Row Level Security means only your account can read or write it.</p>
              <div class="list-row"><span class="muted">Project</span><span class="truncate" style="margin-left:auto">${cfg.supabaseUrl}</span></div>`,
        })}
      </div>

      <h2 class="section-title">Integrations</h2>
      <div class="grid cols-2">
        ${card({
          title: 'Send to Mel OS (share sheet)', meta: 'iOS Shortcut',
          body: html`<p class="ink2">Share any Instagram or TikTok post, link or text to Mel OS. When the AI is sure, it goes straight to Wishlist, Travel, Recipes, Learning or Workouts, and the notification says where. Anything it's unsure about waits in the Thought Dump inbox.</p>
            <ol class="steps"><li>Shortcuts → new shortcut → <i>Show in Share Sheet</i> (URLs, Text).</li>
            <li><i>Get Contents of URL</i>: POST JSON with <code>url</code> and <code>text</code> both set to Shortcut Input, to:</li></ol>
            ${codeBox(fnUrl('capture'))}
            <p class="small muted">Add header <code>x-melos-token</code> with your CAPTURE_TOKEN (set it as a Supabase secret; never paste it in the app).</p>`,
        })}
        ${card({
          title: 'Apple Health', meta: 'Daily automation',
          body: html`<p class="ink2">Sleep, steps and resting heart rate flow into Health every morning, and sleep auto-checks habits like "asleep before 12" and "up by 8". Apple Watch workouts sent the same way land in Workouts and tick your Workout habit.</p>
            <ol class="steps"><li>Shortcuts → Automation → Time of Day (9:00) → Run Immediately.</li>
            <li><i>Find Health Samples</i> for Sleep, Steps and Resting Heart Rate (last day).</li>
            <li><i>Get Contents of URL</i>: POST JSON to:</li></ol>
            ${codeBox(fnUrl('health-ingest'))}
            <p class="small muted">Header <code>x-melos-token</code> = your HEALTH_TOKEN secret. README has the exact field list. Cycle data is never part of this sync.</p>`,
        })}
        ${card({
          title: 'Apple Calendar + Contacts', meta: 'iCloud · CalDAV + CardDAV',
          body: html`<p class="ink2">Events sync both ways every 30 minutes, keeping each Apple calendar's colour. The same login fills People photos from your Apple Contacts.</p>
            <ol class="steps"><li>Create an app-specific password at appleid.apple.com.</li>
            <li>Store it as the Supabase secret <code>ICLOUD_APP_PASSWORD</code> (with <code>ICLOUD_USERNAME</code>). It never touches the app.</li>
            <li>Deploy <code>caldav-sync</code> and <code>contact-photos</code>; the GitHub Action runs the calendar sync on a schedule.</li></ol>
            <p class="small muted">Contact photos match People by full name (or a first name only one contact has). Photos you uploaded yourself are kept. Only names and photos are read.</p>
            ${local ? html`<p class="small muted">Demo mode: upload photos on each person instead.</p>` : html`<div class="row wrap"><button class="btn btn-sm" data-act="sync">Sync calendar now</button><button class="btn btn-sm" data-act="contact-photos">${lucide('contact', 13)} Use contact photos</button></div>`}`,
        })}
        ${card({
          title: 'AI sorting', meta: local ? 'Rules (demo)' : 'Gemini free tier + rules fallback',
          body: html`<p class="ink2">Thought Dump uses an LLM through the <code>ai-sort</code> Edge Function, with the key kept server-side. If the free quota runs out, a keyword classifier takes over automatically.</p>
            <p class="small muted">${local ? 'Demo mode uses the keyword classifier only.' : 'Set GEMINI_API_KEY as a Supabase secret.'}</p>`,
        })}
      </div>

      <h2 class="section-title">Your data</h2>
      <div class="grid cols-2">
        ${card({
          title: 'Export & import', meta: `${total.toLocaleString()} records · ${sizeOf(dump)}`,
          body: html`<p class="ink2">Download everything as one JSON file, a full backup you can re-import any time, including into a new account.</p>
            <div class="row wrap">
              <button class="btn btn-primary btn-sm" data-act="export">Export JSON</button>
              <label class="btn btn-sm">Import JSON<input type="file" accept="application/json,.json" data-act="import" hidden></label>
              ${local ? html`<button class="btn btn-sm btn-ghost btn-danger" data-act="reset">Reset demo data</button>` : ''}
            </div>
            <div class="count-grid">${counts.map(([t, n]) => html`<div class="tile"><div class="small muted">${t.replace(/_/g, ' ')}</div><b>${n.toLocaleString()}</b></div>`)}</div>`,
        })}
        <div class="acc-col">
        ${card({
          title: 'Shared links', meta: shared.length ? `${shared.length} on` : 'Nothing shared',
          body: html`<p class="ink2">Trip itineraries are the only thing anyone can see without signing in. Each link shows only the fields you chose for it.</p>
            ${shared.length ? html`<div class="acc-shares">${shared.map((t) => html`<div class="list-row acc-share">
              <span class="acc-share-ic">${lucide('plane', 14)}</span>
              <span class="grow"><a href="#/travel/trip/${t.id}">${t.name}</a><span class="muted small acc-share-opts">${shareFields(t)}</span></span>
              <button type="button" class="btn btn-sm btn-ghost" data-act="copy" data-text="${shareUrl(t.share_token)}" aria-label="Copy link">${lucide('copy', 13)}</button>
              <button type="button" class="btn btn-sm" data-act="unshare" data-id="${t.id}">Turn off</button>
            </div>`)}</div>` : html`<div class="list-row muted small">${lucide('shield-check', 14)} No trip is shared right now.</div>`}`,
        })}
        ${card({
          title: 'Install the app', meta: 'PWA',
          body: html`<div class="stack">
            <div><b>iPhone / iPad</b><p class="ink2">Open Mel OS in Safari → Share → <i>Add to Home Screen</i>. It opens full-screen like a native app.</p></div>
            <div><b>Mac</b><p class="ink2">Safari → File → <i>Add to Dock</i>, or the install icon in Chrome's address bar.</p></div>
            <div><b>Privacy</b><p class="ink2">Login is required everywhere. The only public pages are trip itineraries you choose to share (listed in Shared links), and you can turn them off any time. Cycle data never leaves your account: it isn't sent to the AI, isn't in search and is hidden from Home unless you add it.</p></div>
          </div>`,
        })}
        </div>
      </div>
    </div>`);

    const off = [
      on(el, 'submit', '[data-form="profile"]', async (e, f) => { e.preventDefault(); await db.setSetting('profile.name', f.name.value.trim() || 'Melanie'); toast('Saved'); }),
      on(el, 'click', '[data-act="copy"]', async (e, b) => { try { await navigator.clipboard.writeText(b.dataset.text); toast('Copied'); } catch { toast('Copy failed: select and copy manually'); } }),
      on(el, 'click', '[data-act="signout"]', async () => { await auth.signOut(); location.reload(); }),
      on(el, 'click', '[data-act="password"]', () => modal({
        title: 'Change password', submitLabel: 'Update',
        body: html`${field('New password (12+ characters)', input('pw', '', 'password', 'minlength="12" required autocomplete="new-password"'))}`,
        onSubmit: async ({ pw }) => { try { await auth.updatePassword(pw); toast('Password updated'); } catch (err) { toast(err.message); return false; } },
      })),
      on(el, 'click', '[data-act="contact-photos"]', async () => { toast('Reading Apple Contacts…'); try { const r = await db.fn('contact-photos', {}); toast(`${r?.updated ?? 0} photo${r?.updated === 1 ? '' : 's'} added · ${r?.matched ?? 0} people matched`); } catch (err) { toast('Contacts failed: ' + err.message); } }),
      on(el, 'click', '[data-act="sync"]', async () => { toast('Syncing Apple Calendar…'); try { const r = await db.fn('caldav-sync', {}); toast(`Synced · ${r?.pulled ?? 0} in, ${r?.pushed ?? 0} out`); } catch (err) { toast('Sync failed: ' + err.message); } }),
      on(el, 'click', '[data-act="export"]', async () => {
        const data = await db.exportAll();
        const blob = new Blob([JSON.stringify({ app: 'Mel OS', version: 1, exported_at: new Date().toISOString(), data }, null, 1)], { type: 'application/json' });
        const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `melos-backup-${new Date().toISOString().slice(0, 10)}.json`; a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 2000);
      }),
      on(el, 'change', '[data-act="import"]', async (e, inp) => {
        const file = inp.files?.[0]; if (!file) return;
        try {
          const parsed = JSON.parse(await file.text());
          const data = parsed.data || parsed;
          const added = [];
          for (const t of TABLES) {
            if (!Array.isArray(data[t]) || !data[t].length) continue;
            const have = new Set((await db.list(t)).map((r) => r.id));
            for (const r of data[t]) if (r.id && !have.has(r.id)) added.push([t, r.id]);
          }
          if (!added.length) { toast('Nothing new in that file: every record is already here'); inp.value = ''; return; }
          toast('Importing…'); await db.importAll(data); await ctx.refresh();
          toast(`Imported ${added.length.toLocaleString()} records`, 8000, { label: 'Undo', onClick: async () => {
            for (const [t, id] of added) await db.remove(t, id).catch(() => {});
            toast('Import undone'); ctx.refresh();
          } });
        } catch (err) { toast('Import failed: ' + err.message); }
        inp.value = '';
      }),
      on(el, 'click', '[data-act="unshare"]', async (e, b) => {
        const t = shared.find((x) => x.id === b.dataset.id); if (!t) return;
        await db.update('trips', t.id, { share_enabled: false }); await ctx.refresh();
        toast(`“${t.name}” is private again. Its link no longer works.`, 7000, { label: 'Undo', onClick: async () => { await db.update('trips', t.id, { share_enabled: true }); ctx.refresh(); } });
      }),
      on(el, 'click', '[data-act="reset"]', async () => {
        if (!(await confirmBox('Erase all demo data in this browser and reload fresh sample data? This cannot be undone.'))) return;
        await db.resetLocal(); location.reload();
      }),
    ];
    return () => off.forEach((f) => f && f());
  },
};
