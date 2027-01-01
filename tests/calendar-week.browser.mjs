// Browser regression test: uses the real calendar, styles and DOM, with fake data.
// Run: npm install --no-save --no-package-lock playwright
//      npx playwright install chromium webkit
//      node --test tests/calendar-week.browser.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { resolve, extname, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium, webkit } from 'playwright';

const root = fileURLToPath(new URL('../', import.meta.url));
const fixture = `<!doctype html>
<html><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<link rel="stylesheet" href="/css/tokens.css">
<link rel="stylesheet" href="/css/app.css">
<link rel="stylesheet" href="/css/calendar.css">
<div class="shell"><aside class="sidebar"></aside><main class="main" id="page"></main></div>
<script type="module">
  import calendar from '/js/pages/calendar.js';
  import { localTs } from '/js/pages/b-cal.js';
  const db = {
    list: async (table) => table === 'calendars'
      ? [{ key: 'personal', name: 'Personal', color: '#AF52DE' }]
      : table === 'events'
        ? [
          { id: 'trip', title: 'Trip', all_day: true, calendar: 'personal', start: localTs('2026-12-29'), end: localTs('2027-01-02') },
          { id: 'meeting', title: 'Meeting', calendar: 'personal', start: localTs('2026-12-29', '10:00'), end: localTs('2026-12-29', '11:00') }
        ] : [],
    setting: async (_key, fallback) => fallback,
    setSetting: async () => {}
  };
  await calendar.render(document.getElementById('page'), {
    db, query: new URLSearchParams('view=week&date=2026-12-29'),
    navigate() {}
  });
  document.body.dataset.ready = 'yes';
</script></html>`;

async function serve() {
  const server = createServer(async (req, res) => {
    const path = new URL(req.url, 'http://localhost').pathname;
    if (path === '/__calendar_test.html') {
      res.writeHead(200, { 'Content-Type': 'text/html' }); res.end(fixture); return;
    }
    const file = resolve(root, '.' + path);
    if (!file.startsWith(root.endsWith(sep) ? root : root + sep)) {
      res.writeHead(404); res.end(); return;
    }
    try {
      const bytes = await readFile(file);
      const mime = { '.js': 'text/javascript', '.css': 'text/css' }[extname(file)] || 'application/octet-stream';
      res.writeHead(200, { 'Content-Type': mime }); res.end(bytes);
    } catch { res.writeHead(404); res.end(); }
  });
  await new Promise((done) => server.listen(0, '127.0.0.1', done));
  return { url: `http://127.0.0.1:${server.address().port}/__calendar_test.html`, close: () => new Promise((done) => server.close(done)) };
}

const near = (actual, expected, label) => assert.ok(Math.abs(actual - expected) <= 2, `${label}: expected ${expected}, got ${actual}`);

for (const [name, engine] of [['Chromium', chromium], ['WebKit', webkit]]) {
  test(`${name}: weekly calendar handles horizontal wheel gestures in the real DOM`, { timeout: 40_000 }, async () => {
    const site = await serve();
    let browser;
    try {
      browser = await engine.launch({ headless: true });
      const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
      await page.goto(site.url);
      await page.waitForSelector('body[data-ready="yes"]');
      const read = () => page.evaluate(() => {
        const sc = document.querySelector('.acal-week-scroll');
        const rect = (sel) => document.querySelector(sel).getBoundingClientRect();
        const r = sc.getBoundingClientRect();
        return {
          x: sc.scrollLeft, y: sc.scrollTop, max: sc.scrollWidth - sc.clientWidth,
          day: rect('.acal-col').width, gutter: rect('.times').width,
          scLeft: r.left, scTop: r.top, scWidth: sc.clientWidth, scHeight: sc.clientHeight,
          timeLeft: rect('.times').left, headerTop: rect('.acal-week-pin').top,
          headingLeft: rect('.dh[data-d="2026-12-29"]').left,
          allDayLeft: rect('.adc[data-date="2026-12-29"]').left,
          timedLeft: rect('.acal-col[data-date="2026-12-29"]').left,
          eventLeft: rect('.acal-ev[data-ev="meeting"]').left
        };
      });
      const gesture = (dx, dy = 0, extra = {}) => page.evaluate(({ dx, dy, extra }) => {
        const cell = document.querySelector('.acal-col[data-date="2026-12-29"]');
        const event = new WheelEvent('wheel', { deltaX: dx, deltaY: dy, bubbles: true, cancelable: true, ...extra });
        cell.dispatchEvent(event);
        return event.defaultPrevented;
      }, { dx, dy, extra });
      const initial = await read();
      assert.ok(initial.max > initial.day * 20, 'The date track has room to scroll in both directions');
      near(initial.x, 14 * initial.day, 'Starts on the current week');
      near(initial.timeLeft, initial.scLeft, 'Initial fixed time gutter');
      near(initial.headingLeft, initial.timedLeft, 'Date header and timed column line up');
      near(initial.allDayLeft, initial.timedLeft, 'All-day and timed columns line up');

      // Trackpad-style movement through a full week, in small pixel increments.
      for (let i = 0; i < 7; i++) assert.equal(await gesture(initial.day, 4), true);
      const next = await read();
      near(next.x - initial.x, 7 * initial.day, 'Swipe to the next week');
      near(next.y, initial.y, 'Horizontal gesture preserves the vertical scroll');
      near(next.headingLeft - initial.headingLeft, -7 * initial.day, 'Headers move with the swipe');
      near(next.allDayLeft - initial.allDayLeft, -7 * initial.day, 'All-day cells move with the swipe');
      near(next.eventLeft - initial.eventLeft, -7 * initial.day, 'Timed events move with the swipe');
      near(next.timeLeft, initial.timeLeft, 'Time gutter stays fixed');
      for (let i = 0; i < 7; i++) assert.equal(await gesture(-initial.day, 4), true);
      near((await read()).x, initial.x, 'Swipe back to the previous week');

      assert.equal(await gesture(0, 120), false, 'Do not intercept vertical scrolling');
      assert.equal(await gesture(120, 0, { ctrlKey: true }), false, 'Do not intercept pinch zoom');
      await page.evaluate(() => document.querySelector('.acal-week-scroll').scrollTop = 250);
      const vertical = await read();
      near(vertical.headerTop, initial.headerTop, 'Date header remains pinned while scrolling vertically');
      near(vertical.x, initial.x, 'Vertical scrolling leaves the week unchanged');

      // A normal browser-generated wheel event must go through the same handler.
      await page.mouse.move(initial.scLeft + initial.scWidth / 2, initial.scTop + Math.min(initial.scHeight / 2, 300));
      await page.mouse.wheel(200, 0);
      await page.waitForFunction((x) => Math.abs(document.querySelector('.acal-week-scroll').scrollLeft - x) < 3, vertical.x + 200);
      near((await read()).y, vertical.y, 'Browser-generated horizontal wheel preserves the hour');
    } finally {
      await browser?.close();
      await site.close();
    }
  });
}
