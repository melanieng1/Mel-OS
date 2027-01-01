import { test } from 'node:test';
import assert from 'node:assert/strict';

globalThis.window = { MELOS_CONFIG: {} };
globalThis.innerWidth = 1440;
globalThis.location = { hash: '#/calendar?view=week&date=2026-12-29' };
globalThis.history = { state: null, replaceState(_state, _title, url) { location.hash = url; } };
globalThis.document = { addEventListener() {}, removeEventListener() {} };
let observer;
globalThis.ResizeObserver = class {
  constructor(callback) { this.callback = callback; }
  observe() { observer = this; }
  disconnect() { if (observer === this) observer = null; }
};

const { default: calendar } = await import('../js/pages/calendar.js');
const { iso, today, startOfWeek } = await import('../js/ui.js');
const { localTs } = await import('../js/pages/b-cal.js');

const wait = () => new Promise((resolve) => setTimeout(resolve, 250));

class ScrollSurface {
  constructor() {
    this.scrollLeft = 0; this.scrollTop = 0;
    this.clientWidth = 758; this.isConnected = true;
    this.listeners = new Map();
    this.listenerOptions = new Map();
    this.style = { setProperty: (key, value) => {
      if (key === '--week-day') this.dayWidth = parseFloat(value);
      if (key === '--week-track-width') this.scrollWidth = parseFloat(value);
    } };
    this.classes = new Set();
    this.classList = { toggle: (name, on) => { if (on) this.classes.add(name); else this.classes.delete(name); } };
  }
  querySelector() { return { offsetWidth: 58 }; }
  addEventListener(type, fn, options) { this.listeners.set(type, fn); this.listenerOptions.set(type, options); }
  removeEventListener(type) { this.listeners.delete(type); this.listenerOptions.delete(type); }
  wheel(deltaX, deltaY = 0, extra = {}) {
    const event = {
      deltaX, deltaY, deltaMode: 0, cancelable: true, defaultPrevented: false,
      preventDefault() { this.defaultPrevented = true; }, ...extra
    };
    this.listeners.get('wheel')?.(event);
    return event.defaultPrevented;
  }
  scrollToDay(offset) { this.scrollLeft = offset * this.dayWidth; this.listeners.get('scroll')?.(); }
}

class CalendarRoot {
  listeners = new Map();
  isConnected = true;
  mini = { innerHTML: '' };
  set innerHTML(markup) {
    this.markup = markup;
    if (this.scroll) this.scroll.isConnected = false;
    this.scroll = markup.includes('class="acal-scroll') ? new ScrollSurface() : null;
    this.heading = { innerHTML: markup.match(/<h1>(.*?)<\/h1>/s)?.[1] };
  }
  querySelector(sel) {
    if (sel === '.acal-scroll') return this.scroll;
    if (sel === '.acal-head h1') return this.heading;
    if (sel === '.acal-side .mini-wrap') return this.mini;
    return null;
  }
  addEventListener(type, fn) { this.listeners.set(type, fn); }
  removeEventListener(type) { this.listeners.delete(type); }
  contains() { return true; }
  dates() { return [...this.markup.matchAll(/class="acal-col[^"]*" data-date="([^"]+)"/g)].map((m) => m[1]); }
  firstDate() { return this.dates()[Math.round(this.scroll.scrollLeft / this.scroll.dayWidth)]; }
  click(act, extra = {}) {
    const button = { dataset: { act, ...extra } };
    return this.listeners.get('click')({ target: { closest: (sel) => sel === '[data-act]' ? button : null } });
  }
}

test('week buffer, native scroll state, rebase, resizing and navigation', async () => {
  const root = new CalendarRoot(), navigations = [];
  const cals = [{ key: 'personal', color: '#AF52DE', name: 'Personal' }];
  const events = [
    { id: 'trip', title: 'Trip', calendar: 'personal', all_day: true, start: localTs('2026-12-24'), end: localTs('2026-12-30') },
    { id: 'earlier', title: 'Earlier event', calendar: 'personal', start: localTs('2026-12-23', '10:00'), end: localTs('2026-12-23', '11:00') }
  ];
  const db = {
    list: async (table) => table === 'calendars' ? cals : table === 'events' ? events : [],
    setting: async (_key, fallback) => fallback,
    setSetting: async () => {}
  };
  const cleanup = await calendar.render(root, {
    db, query: new URLSearchParams('view=week&date=2026-12-29'), navigate: (url) => navigations.push(url)
  });
  try {
    assert.equal(root.dates().length, 35);
    assert.equal(root.firstDate(), '2026-12-28');
    assert.equal(root.scroll.dayWidth, 100);
    assert.equal(root.scroll.scrollLeft, 1400);
    assert.equal(root.scroll.scrollWidth, 3558);
    assert.equal(root.scroll.listenerOptions.get('wheel').passive, false);
    assert.match(root.markup, /acal-week-pin/);
    assert.match(root.markup, /Earlier event/);
    assert.match(root.markup, /grid-column:12\/19;grid-row:1;--ev:#AF52DE/);
    const original = root.scroll;
    original.scrollTop = 360;
    original.listeners.get('scroll')();
    assert.equal(root.firstDate(), '2026-12-28');

    // Real wheel input, not a manually changed scroll position, moves the
    // calendar by each gesture delta without changing the scroll surface.
    assert.equal(original.wheel(0, 80), false);
    assert.equal(original.wheel(100, 0, { ctrlKey: true }), false);
    assert.equal(original.wheel(100, 0, { cancelable: false }), false);
    assert.equal(original.scrollLeft, 1400);
    for (const dx of [100, 200, 250, 150]) assert.equal(original.wheel(dx, 4), true);
    assert.equal(original.scrollLeft, 2100);
    assert.equal(root.firstDate(), '2027-01-04');
    for (const dx of [-100, -200, -250, -150]) assert.equal(original.wheel(dx, 4), true);
    assert.equal(original.scrollLeft, 1400);
    assert.equal(root.firstDate(), '2026-12-28');
    assert.equal(original.wheel(1, 100), false);
    assert.equal(original.wheel(0, 1, { shiftKey: true, deltaMode: 1 }), true);
    assert.equal(original.scrollLeft, 1416);
    assert.equal(original.wheel(-1, 0, { deltaMode: 1 }), true);
    assert.equal(original.scrollLeft, 1400);

    // A swipe can move a fraction of a day with no redraw or route change.
    for (const dx of [-40, -80, -90, -40]) assert.equal(original.wheel(dx, 2), true);
    assert.equal(original.scrollLeft, 1150);
    assert.equal(root.scroll, original);
    assert.equal(root.scroll.scrollTop, 360);
    assert.match(root.heading.innerHTML, /Dec 2026.*Jan 2027/);
    assert.equal(navigations.length, 0);
    await wait();
    assert.match(location.hash, /start=2026-12-26/);

    // Arrows use the current scroll position, not the original week.
    await root.click('next');
    assert.equal(navigations.pop(), 'calendar?view=week&date=2027-01-02&start=2027-01-02');

    // A long swipe rebases the date window without losing the current date/time.
    original.scrollToDay(2.25);
    const before = root.firstDate();
    await wait();
    assert.notEqual(root.scroll, original);
    assert.equal(root.firstDate(), before);
    assert.equal(root.scroll.scrollLeft, 1425);
    assert.equal(root.scroll.scrollTop, 360);
    assert.equal(original.listeners.has('scroll'), false);
    assert.equal(original.listeners.has('wheel'), false);

    // Resizing preserves the fractional day position.
    root.scroll.clientWidth = 898;
    observer.callback();
    assert.equal(root.scroll.dayWidth, 120);
    assert.equal(root.scroll.scrollLeft, 1710);

    // Today resets the horizontal date range and restores the current-time indicator.
    await root.click('today');
    assert.equal(root.firstDate(), iso(startOfWeek(new Date())));
    assert.equal(root.scroll.classes.has('show-now'), true);
    assert.match(location.hash, new RegExp('date=' + today()));
    await root.click('prev');
    assert.match(navigations.pop(), /view=week&date=\d{4}-\d{2}-\d{2}&start=/);
  } finally {
    cleanup();
  }
  assert.equal(observer, null);
  assert.equal(root.scroll.listeners.has('scroll'), false);
  assert.equal(root.scroll.listeners.has('wheel'), false);

  // The other calendar views don't use the wide week scroll surface.
  const day = new CalendarRoot();
  const stopDay = await calendar.render(day, {
    db, query: new URLSearchParams('view=day&date=2026-12-29'), navigate() {}
  });
  try {
    assert.equal(day.dates().length, 1);
    assert.doesNotMatch(day.markup, /acal-week-pin/);
    assert.equal(day.scroll.listeners.has('scroll'), false);
    assert.equal(day.scroll.listeners.has('wheel'), false);
  } finally {
    stopDay();
  }
});
