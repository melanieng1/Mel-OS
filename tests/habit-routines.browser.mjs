// Render the actual Habits page in browser engines using an isolated mock DB.
// No Supabase account, credentials, or personal habit data.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { resolve, extname, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium, webkit } from 'playwright';

const root = fileURLToPath(new URL('../', import.meta.url));
const fixture = `<!doctype html><html>
<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<link rel="stylesheet" href="/css/tokens.css">
<link rel="stylesheet" href="/css/app.css">
<link rel="stylesheet" href="/css/a.css">
<link rel="stylesheet" href="/css/c.css">
<div class="shell"><aside class="sidebar"></aside><main class="main" id="page"></main></div>
<script type="module">
  import habits from '/js/pages/habits.js';
  import { today, iso, addDays } from '/js/ui.js';
  const year = new Date().getFullYear();
  const data = {
    habits: [
      { id: 'morning-existing', year, name: 'Morning routine', type: 'yesno', sort: 0, icon: 'sunrise', archived: false, created_at: addDays(new Date(), -2).toISOString() },
      { id: 'read', year, name: 'Read', type: 'yesno', sort: 1, archived: false, created_at: new Date().toISOString() }
    ],
    habit_logs: [{ id: 'old', habit_id: 'morning-existing', date: iso(addDays(new Date(), -1)), done: true, value: 1 }],
    goals: [], health_daily: [],
  };
  let cleanup, timer;
  async function paint() {
    cleanup?.();
    cleanup = await habits.render(document.getElementById('page'), {
      db, query: new URLSearchParams(), navigate() {}, refresh: queue
    });
    document.body.dataset.ready = 'yes';
  }
  function queue() { clearTimeout(timer); timer = setTimeout(paint, 30); }
  const db = {
    list: async (table, query = {}) => structuredClone((data[table] || []).filter((x) => Object.entries(query.where || {}).every(([k, v]) => x[k] === v))),
    find: async (table, where) => structuredClone((data[table] || []).find((x) => Object.entries(where).every(([k, v]) => x[k] === v)) || null),
    get: async (table, id) => structuredClone((data[table] || []).find((x) => x.id === id) || null),
    update: async (table, id, patch) => {
      const row = data[table].find((x) => x.id === id); Object.assign(row, structuredClone(patch)); queue(); return structuredClone(row);
    },
    insert: async (table, values) => {
      const added = (Array.isArray(values) ? values : [values]).map((v) => ({ id: crypto.randomUUID(), created_at: new Date().toISOString(), ...structuredClone(v) }));
      data[table].push(...added); queue(); return structuredClone(Array.isArray(values) ? added : added[0]);
    },
  };
  window.testData = data;
  window.testDate = today();
  await paint();
</script></html>`;

async function serve() {
  const server = createServer(async (req, res) => {
    const path = new URL(req.url, 'http://localhost').pathname;
    if (path === '/__habit_test.html') {
      res.writeHead(200, { 'Content-Type': 'text/html' }); res.end(fixture); return;
    }
    const file = resolve(root, '.' + path);
    if (!file.startsWith(root.endsWith(sep) ? root : root + sep)) { res.writeHead(404); res.end(); return; }
    try {
      const bytes = await readFile(file);
      const mime = { '.js': 'text/javascript', '.css': 'text/css' }[extname(file)] || 'application/octet-stream';
      res.writeHead(200, { 'Content-Type': mime }); res.end(bytes);
    } catch { res.writeHead(404); res.end(); }
  });
  await new Promise((done) => server.listen(0, '127.0.0.1', done));
  return { url: `http://127.0.0.1:${server.address().port}/__habit_test.html`, close: () => new Promise((done) => server.close(done)) };
}

for (const [name, engine] of [['Chromium', chromium], ['WebKit', webkit]]) {
  test(`${name}: editable routine checklists and one aggregate habit`, { timeout: 45_000 }, async () => {
    const site = await serve();
    let browser;
    try {
      browser = await engine.launch({ headless: true });
      const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
      await page.goto(site.url);
      await page.waitForSelector('body[data-ready="yes"]');

      // Convert the existing morning habit rather than creating a duplicate.
      await page.locator('[data-preset="morning"]').click();
      await page.locator('.modal textarea[name="steps"]').fill('First step\nSecond step\nThird step');
      await page.getByRole('button', { name: 'Save routine', exact: true }).click();
      const morning = page.locator('.c-routine[data-routine-id="morning-existing"]');
      await morning.waitFor();
      assert.equal(await morning.getByRole('checkbox').count(), 3);
      assert.equal(await morning.getAttribute('data-routine-done'), 'false');
      assert.equal(await page.evaluate(() => window.testData.habits.filter((h) => h.name === 'Morning routine').length), 1);

      // Create a separate night routine.
      await page.locator('[data-preset="night"]').click();
      await page.locator('.modal textarea[name="steps"]').fill('Evening step\nFinal step');
      await page.getByRole('button', { name: 'Create routine', exact: true }).click();
      const night = page.locator('.c-routine').filter({ hasText: 'Night routine' });
      await night.waitFor();
      const check = async (card, label, state) => {
        const step = card.getByRole('checkbox', { name: label, exact: true });
        await step.click();
        await card.locator(`[role="checkbox"][aria-checked="${state}"]`).filter({ hasText: label }).waitFor();
      };
      for (const label of ['First step', 'Second step']) {
        await check(morning, label, 'true');
        assert.equal(await morning.getAttribute('data-routine-done'), 'false');
      }
      await check(morning, 'Third step', 'true');
      await page.locator('.c-routine[data-routine-id="morning-existing"][data-routine-done="true"]').waitFor();
      assert.equal(await night.getAttribute('data-routine-done'), 'false');
      await check(night, 'Evening step', 'true');
      await check(night, 'Final step', 'true');
      await night.locator('.c-routine-done').waitFor();
      assert.match(await page.locator('.c-log-head').innerText(), /1 to go/);

      // Unchecking a step clears the aggregate immediately; rechecking restores it.
      await check(morning, 'First step', 'false');
      assert.equal(await morning.getAttribute('data-routine-done'), 'false');
      await check(morning, 'First step', 'true');
      assert.equal(await morning.getAttribute('data-routine-done'), 'true');

      // Editing today's definition preserves unchanged checks, not the aggregate.
      await morning.getByRole('button', { name: 'Edit Morning routine' }).click();
      await page.locator('.modal textarea[name="steps"]').fill('Third step\nFirst step\nSecond step\nAdded step');
      await page.getByRole('button', { name: 'Save routine', exact: true }).click();
      await morning.getByRole('checkbox', { name: 'Added step', exact: true }).waitFor();
      assert.equal(await morning.getAttribute('data-routine-done'), 'false');
      assert.equal(await morning.locator('[role="checkbox"][aria-checked="true"]').count(), 3);
      assert.equal(await morning.getByRole('checkbox', { name: 'Added step' }).getAttribute('aria-checked'), 'false');

      // Removing that unfinished step automatically completes the current list.
      await morning.getByRole('button', { name: 'Edit Morning routine' }).click();
      await page.locator('.modal textarea[name="steps"]').fill('Third step\nFirst step\nSecond step');
      await page.getByRole('button', { name: 'Save routine', exact: true }).click();
      await page.locator('.c-routine[data-routine-id="morning-existing"][data-routine-done="true"]').waitFor();
      const stored = await page.evaluate(() => ({
        recent: window.testData.habit_logs.filter((l) => l.date === window.testDate),
        past: window.testData.habit_logs.find((l) => l.id === 'old')
      }));
      assert.equal(stored.recent.length, 2, 'one daily log per routine');
      assert.equal(stored.recent.every((l) => l.done && l.routine_snapshot.every((s) => s.done)), true);
      assert.equal(stored.past.done, true);
      assert.equal(stored.past.routine_snapshot, undefined, 'conversion does not rewrite history');
      assert.equal(await page.locator('.c-log .c-tile[data-id="read"]').count(), 1, 'other habits stay separately checkable');

      await page.setViewportSize({ width: 390, height: 844 });
      const positions = await page.locator('.c-routine-grid .c-routine').evaluateAll((cards) => cards.map((c) => ({ x: c.getBoundingClientRect().x, y: c.getBoundingClientRect().y })));
      assert.ok(Math.abs(positions[0].x - positions[1].x) < 2 && positions[1].y > positions[0].y, 'routine cards stack on mobile');
    } finally {
      await browser?.close();
      await site.close();
    }
  });
}
