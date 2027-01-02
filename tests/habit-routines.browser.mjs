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
    goals: [{ id: 'goal', title: 'Example goal', year, linked_habit_ids: ['read', 'morning-existing'] }], health_daily: [], settings: {},
  };
  if (new URLSearchParams(location.search).has('packed')) {
    data.habits = [
      { id: 'large-routine', year, name: 'Morning routine', type: 'routine', sort: 0, archived: false, created_at: new Date().toISOString(),
        routine_steps: Array.from({length: 5}, (_, i) => ({ id: 'step-' + i, label: 'Step ' + (i + 1) })) },
      ...['Read', 'Stretch', 'Journal'].map((name, i) => ({ id: 'small-' + i, year, name, type: 'yesno', sort: i + 1, archived: false, created_at: new Date().toISOString() }))
    ];
    data.habit_logs = [];
    data.goals = [];
  }
  if (new URLSearchParams(location.search).has('days')) {
    const yesterday = iso(addDays(new Date(), -1));
    const base = { year, archived: false, created_at: new Date().toISOString() };
    data.habits = [
      { ...base, id: 'read', name: 'Read', type: 'yesno', sort: 0 },
      { ...base, id: 'routine', name: 'Morning routine', type: 'routine', sort: 1, routine_steps: [{id: 'new-step', label: 'Current step'}] },
      { ...base, id: 'count', name: 'Stretch', type: 'count', target: 3, unit: 'sets', sort: 2 },
      { ...base, id: 'water', name: 'Drink water', type: 'count', target: 8, unit: 'cups', sort: 3 },
      { ...base, id: 'wake', name: 'Wake up', type: 'time', time_target: '07:00', compare: 'before', auto_source: 'health_wake', sort: 4 },
      { ...base, id: 'prior-read', year: year - 1, name: 'Read last year', type: 'yesno', sort: 0, created_at: new Date(year - 1, 0, 1).toISOString() },
    ];
    data.habit_logs = [
      { id: 'read-today', habit_id: 'read', date: today(), done: true, value: 1 },
      { id: 'old-checklist', habit_id: 'routine', date: yesterday, done: false, value: 1,
        routine_snapshot: [{id: 'old-1', label: 'Old first step', done: true}, {id: 'old-2', label: 'Old second step', done: false}] },
      { id: 'water-today', habit_id: 'water', date: today(), done: false, value: 2 },
    ];
    data.health_daily = [{ id: 'health-yesterday', date: yesterday, wake_time: '06:45' }];
    data.goals = [];
  }
  location.hash = '#/habits';
  let cleanup, timer, query = new URLSearchParams();
  async function paint() {
    cleanup?.();
    cleanup = await habits.render(document.getElementById('page'), {
      db, query, navigate(route) { query = new URLSearchParams(route.split('?')[1]); queue(); }, refresh: queue
    });
    document.body.dataset.ready = 'yes';
  }
  function queue() { clearTimeout(timer); timer = setTimeout(paint, 30); }
  const db = {
    setting: async (key, fallback) => structuredClone(data.settings[key] ?? fallback),
    setSetting: async (key, value) => { data.settings[key] = structuredClone(value); queue(); },
    deleteHabit: async (id) => {
      data.habits = data.habits.filter((h) => h.id !== id);
      data.habit_logs = data.habit_logs.filter((l) => l.habit_id !== id);
      data.goals.forEach((g) => { g.linked_habit_ids = g.linked_habit_ids.filter((hid) => hid !== id); });
      queue();
    },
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
  test(`${name}: editable routine checklists and one aggregate habit`, { timeout: 75_000 }, async () => {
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

      // Today widget customization uses the existing Home controls and never deletes check-ins.
      const todayGrid = page.locator('[data-widget-grid="today"]');
      const readWidget = todayGrid.locator('.hw[data-id="read"]');
      await page.getByRole('button', { name: 'Customize Today widgets' }).click();
      await todayGrid.locator('.hw-body[inert]').first().waitFor();
      // Drag the last widget ahead of the first, like Home.
      const targetWidget = todayGrid.locator('.hw[data-id="morning-existing"]');
      await readWidget.locator('.hw-grip').dragTo(targetWidget, { targetPosition: { x: 12, y: 38 } });
      await page.waitForFunction(() => document.querySelector('[data-widget-grid="today"] > .hw')?.dataset.id === 'read');
      await page.waitForFunction(() => Object.values(window.testData.settings).some((s) => s.items[0]?.id === 'read'));
      await readWidget.getByRole('button', { name: 'Large', exact: true }).click();
      await todayGrid.locator('.hw[data-id="read"][data-size="L"]').waitFor();
      await todayGrid.locator('.hw[data-id="read"]').getByRole('button', { name: 'Hide Read' }).click();
      await readWidget.waitFor({ state: 'detached' });
      assert.equal(await page.evaluate(() => window.testData.habits.some((h) => h.id === 'read')), true);
      assert.match(await page.locator('.c-log-head').innerText(), /1 to go/);
      await page.locator('[data-act="w-gallery"][data-surface="today"]').first().click();
      await page.locator('.modal [data-act="g-add"][data-id="read"]').click();
      await readWidget.waitFor({ state: 'attached' });
      await page.locator('.modal .actions [data-x]').click();
      await page.locator('[data-act="w-done"][data-surface="today"]').click();
      await todayGrid.locator('.hw-body:not([inert])').first().waitFor();

      // Yearly has its own layout; deleting a habit asks for confirmation.
      await page.locator('[data-act="tab"][data-value="year"]').click();
      const yearlyGrid = page.locator('[data-widget-grid="yearly"]');
      await yearlyGrid.waitFor();
      await page.getByRole('button', { name: 'Customize Yearly widgets' }).click();
      await yearlyGrid.locator('.hw-body[inert]').first().waitFor();
      await yearlyGrid.locator('.hw[data-id="read"]').getByRole('button', { name: 'Hide Read' }).click();
      await yearlyGrid.locator('.hw[data-id="read"]').waitFor({ state: 'detached' });
      assert.equal(await readWidget.count(), 1, 'Yearly hide does not hide Today');
      await page.locator('[data-act="w-reset"][data-surface="yearly"]').click();
      await yearlyGrid.locator('.hw[data-id="read"]').waitFor();
      await page.locator('[data-act="w-done"][data-surface="yearly"]').click();
      await yearlyGrid.locator('.hw-body:not([inert])').first().waitFor();
      await todayGrid.locator('.c-tile[data-id="read"]').click();
      await todayGrid.locator('.c-tile[data-id="read"].done').waitFor();
      await readWidget.getByRole('button', { name: 'Delete Read' }).click();
      await page.getByRole('button', { name: 'Cancel', exact: true }).click();
      assert.equal(await readWidget.count(), 1);
      await readWidget.getByRole('button', { name: 'Delete Read' }).click();
      await page.getByRole('button', { name: 'Delete habit', exact: true }).click();
      await readWidget.waitFor({ state: 'detached' });
      assert.equal(await page.evaluate(() => window.testData.habit_logs.some((l) => l.habit_id === 'read')), false);
      assert.deepEqual(await page.evaluate(() => window.testData.goals[0].linked_habit_ids), ['morning-existing']);

      await page.setViewportSize({ width: 390, height: 844 });
      await todayGrid.locator('.hw[data-id="morning-existing"][data-size="M"]').waitFor();
      // Phone edits and desktop edits are saved separately.
      await page.getByRole('button', { name: 'Customize Today widgets' }).click();
      await todayGrid.locator('.hw-body[inert]').first().waitFor();
      await todayGrid.locator('.hw[data-id="morning-existing"]').getByRole('button', { name: 'Small', exact: true }).click();
      await todayGrid.locator('.hw[data-id="morning-existing"][data-size="S"]').waitFor();
      await page.locator('[data-act="w-reset"][data-surface="today"]').click();
      await todayGrid.locator('.hw[data-id="morning-existing"][data-size="M"]').waitFor();
      await page.locator('[data-act="w-done"][data-surface="today"]').click();
      await todayGrid.locator('.hw-body:not([inert])').first().waitFor();
      const positions = await page.locator('[data-widget-grid="today"] .c-routine').evaluateAll((cards) => cards.map((c) => ({ x: c.getBoundingClientRect().x, y: c.getBoundingClientRect().y })));
      assert.ok(Math.abs(positions[0].x - positions[1].x) < 2 && positions[1].y > positions[0].y, 'routine cards stack on mobile');
      const savedLayouts = await page.evaluate(() => window.testData.settings);
      assert.ok(Object.keys(savedLayouts).some((k) => k.endsWith('_phone_today')));
      assert.ok(Object.keys(savedLayouts).some((k) => k.endsWith('_desktop_today')));
      await page.setViewportSize({ width: 1440, height: 900 });
      await todayGrid.locator('.hw[data-id="morning-existing"][data-size="L"]').waitFor();
    } finally {
      await browser?.close();
      await site.close();
    }
  });
}

for (const [name, engine] of [['Chromium', chromium], ['WebKit', webkit]]) {
  test(`${name}: three small widgets stack beside one large widget, including in edit mode`, { timeout: 60_000 }, async () => {
    const site = await serve();
    let browser;
    try {
      browser = await engine.launch({ headless: true });
      const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
      await page.goto(site.url + '?packed=1');
      const grid = page.locator('[data-widget-grid="today"].is-packed');
      await grid.waitFor();
      const geometry = () => grid.locator(':scope > .hw').evaluateAll((cards) => cards.map((card) => {
        const r = card.querySelector('.hw-body').getBoundingClientRect();
        return { id: card.dataset.id, x: r.x, y: r.y, width: r.width, height: r.height, right: r.right, bottom: r.bottom };
      }));
      const verifyPacked = async (label) => {
        const [large, ...small] = await geometry();
        assert.equal(large.id, 'large-routine');
        assert.equal(small.length, 3);
        assert.ok(large.width > 1.8 * small[0].width, label + ': large spans two columns');
        for (const card of small) {
          assert.ok(card.x >= large.right + 5, label + ': small cards are beside the large card');
          assert.ok(Math.abs(card.x - small[0].x) < 4, label + ': same small-card column');
        }
        assert.ok(Math.abs(small[0].y - large.y) < 4, label + ': top aligned');
        assert.ok(small[1].y > small[0].bottom && small[2].y > small[1].bottom, label + ': no overlap');
        assert.ok(small[2].bottom <= large.bottom + 8, label + ': three small cards fit within the large card height');
      };
      await verifyPacked('normal view');
      await page.getByRole('button', { name: 'Customize Today widgets' }).click();
      await grid.locator('.hw-body[inert]').first().waitFor();
      await verifyPacked('edit view');
      await grid.locator('.hw[data-id="large-routine"]').getByRole('button', { name: 'Medium', exact: true }).click();
      await grid.locator('.hw[data-id="large-routine"][data-size="M"]').waitFor();
      const medium = (await geometry())[0];
      assert.ok(medium.height < 312, 'medium routine uses its natural content height');
      await grid.locator('.hw[data-id="large-routine"]').getByRole('button', { name: 'Large', exact: true }).click();
      await grid.locator('.hw[data-id="large-routine"][data-size="L"]').waitFor();
      await page.locator('[data-act="w-done"][data-surface="today"]').click();
      await grid.locator('.hw-body:not([inert])').first().waitFor();

      // Long checklists expand rather than clipping the extra steps.
      await grid.getByRole('button', { name: 'Edit Morning routine' }).click();
      await page.locator('.modal textarea[name="steps"]').fill(Array.from({length: 16}, (_, i) => 'Step ' + (i + 1)).join('\n'));
      await page.getByRole('button', { name: 'Save routine', exact: true }).click();
      await grid.getByRole('checkbox').last().waitFor();
      await page.waitForFunction(() => document.querySelectorAll('[data-widget-grid="today"] .c-routine-step').length === 16);
      assert.ok((await geometry())[0].height > 500, 'all routine steps have room');
      await verifyPacked('expanded routine');

      // A smaller screen keeps the desktop layout separate and prevents overlap.
      await page.setViewportSize({ width: 390, height: 844 });
      await grid.locator('.hw[data-id="large-routine"][data-size="M"]').waitFor();
      const phone = await geometry();
      for (let i = 1; i < phone.length; i++) {
        assert.ok(phone[i].y >= phone[i - 1].bottom + 5, 'full-width phone widgets stack without overlap');
        assert.ok(Math.abs(phone[i].x - phone[0].x) < 4, 'phone cards align');
      }
      await page.setViewportSize({ width: 1440, height: 900 });
      await grid.locator('.hw[data-id="large-routine"][data-size="L"]').waitFor();
      await verifyPacked('restored desktop layout');
    } finally {
      await browser?.close();
      await site.close();
    }
  });
}

for (const [name, engine] of [['Chromium', chromium], ['WebKit', webkit]]) {
  test(`${name}: previous and next day checklists keep all habit types and years separate`, { timeout: 75_000 }, async () => {
    const site = await serve();
    let browser;
    try {
      browser = await engine.launch({ headless: true });
      const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, timezoneId: 'America/Toronto' });
      // Fixed local date tests the January boundary on every CI run.
      await page.clock.install({ time: new Date('2027-01-02T17:00:00Z') });
      await page.goto(site.url + '?days=1');
      const at = (date) => page.locator(`[data-habit-day="${date}"]`);
      const grid = page.locator('[data-widget-grid="today"]');
      const widget = (id) => grid.locator(`.hw[data-id="${id}"]`);
      const prev = page.getByRole('button', { name: 'Previous day', exact: true });
      const next = page.getByRole('button', { name: 'Next day', exact: true });
      const jump = page.getByRole('button', { name: 'Go to today', exact: true });
      await at('2027-01-02').waitFor();
      assert.equal(await next.isDisabled(), true);
      assert.equal(await jump.isDisabled(), true);
      await widget('read').locator('.c-tile.done').waitFor();
      await widget('routine').getByRole('checkbox', { name: 'Current step' }).waitFor();
      await prev.click();
      await at('2027-01-01').waitFor();
      assert.match(await page.locator('.c-log-head').innerText(), /Yesterday/);
      assert.equal(await next.isEnabled(), true);
      assert.equal(await widget('read').locator('.c-tile.done').count(), 0);
      assert.equal(await widget('water').locator('.c-drop.on').count(), 0);
      assert.equal(await widget('wake').locator('.c-tile.done').count(), 1, 'Health auto-fill uses selected day');
      assert.equal(await widget('routine').getByRole('checkbox', { name: 'Old first step' }).getAttribute('aria-checked'), 'true');

      await widget('read').locator('.c-tile').click();
      await widget('read').locator('.c-tile.done').waitFor();
      await widget('routine').getByRole('checkbox', { name: 'Old second step' }).click();
      await widget('routine').locator('[data-routine-done="true"]').waitFor();
      await widget('count').getByRole('button', { name: 'More' }).click();
      await page.waitForFunction(() => document.querySelector('[data-widget-grid="today"] .hw[data-id="count"] .c-hrow .num')?.textContent === '1');
      await widget('water').locator('[data-value="3"]').click();
      await page.waitForFunction(() => document.querySelectorAll('[data-widget-grid="today"] .hw[data-id="water"] .c-drop.on').length === 3);
      assert.equal(await at('2027-01-01').count(), 1, 'writes keep the selected date');
      const backLogs = await page.evaluate(() => window.testData.habit_logs.filter((l) => l.date === '2027-01-01'));
      assert.equal(backLogs.find((l) => l.habit_id === 'read').done, true);
      assert.equal(backLogs.find((l) => l.habit_id === 'routine').done, true);
      assert.equal(backLogs.find((l) => l.habit_id === 'count').value, 1);
      assert.equal(backLogs.find((l) => l.habit_id === 'water').value, 3);
      assert.equal(await page.evaluate(() => window.testData.habit_logs.find((l) => l.id === 'water-today').value), 2);

      // Selecting a stats tab and changing the widget layout must keep the date.
      await page.locator('[data-act="tab"][data-value="year"]').click();
      await page.locator('[data-widget-grid="yearly"]').waitFor();
      assert.equal(await at('2027-01-01').count(), 1);
      await page.getByRole('button', { name: 'Customize Today widgets' }).click();
      await grid.locator('.hw-body[inert]').first().waitFor();
      await widget('read').getByRole('button', { name: 'Medium', exact: true }).click();
      await widget('read').locator('.hw-body[inert]').waitFor();
      await grid.locator('.hw[data-id="read"][data-size="M"]').waitFor();
      await page.locator('[data-act="w-done"][data-surface="today"]').click();
      await grid.locator('.hw-body:not([inert])').first().waitFor();

      // Forward shows today's own values and cannot go into the future.
      await next.click();
      await at('2027-01-02').waitFor();
      assert.equal(await next.isDisabled(), true);
      assert.equal(await widget('water').locator('.c-drop.on').count(), 2);
      assert.equal(await widget('count').locator('.c-hrow .num').textContent(), '0');
      await widget('routine').getByRole('checkbox', { name: 'Current step' }).waitFor();
      assert.equal(await widget('routine').getByRole('checkbox', { name: 'Current step' }).getAttribute('aria-checked'), 'false');
      assert.equal(await grid.locator('.hw[data-id="read"][data-size="M"]').count(), 1, 'same layout across dates');

      await prev.click();
      await at('2027-01-01').waitFor();
      await prev.click();
      await at('2026-12-31').waitFor();
      assert.equal(await widget('read').count(), 0, 'current year habits are not shown in prior year');
      await widget('prior-read').locator('.c-tile').click();
      await widget('prior-read').locator('.c-tile.done').waitFor();
      assert.equal(await page.evaluate(() => window.testData.habit_logs.some((l) => l.habit_id === 'prior-read' && l.date === '2026-12-31' && l.done)), true);
      await next.click();
      await at('2027-01-01').waitFor();
      await widget('routine').locator('[data-routine-done="true"]').waitFor();

      // Empty older years retain arrows and a quick return to today.
      await page.getByRole('button', { name: 'Previous year' }).click();
      await at('2026-12-31').waitFor();
      await page.getByRole('button', { name: 'Previous year' }).click();
      await at('2025-12-31').waitFor();
      assert.equal(await at('2025-12-31').getByText('No active habits for 2025.').count(), 1);
      await jump.click();
      await at('2027-01-02').waitFor();

      await page.setViewportSize({ width: 390, height: 844 });
      await grid.locator('.hw[data-id="read"][data-size="M"]').waitFor();
      await prev.click();
      await at('2027-01-01').waitFor();
      assert.equal(await next.isEnabled(), true);
      await jump.click();
      await at('2027-01-02').waitFor();
      assert.equal(await next.isDisabled(), true);
    } finally {
      await browser?.close();
      await site.close();
    }
  });
}
