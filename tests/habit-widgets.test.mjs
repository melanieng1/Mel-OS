import { test } from 'node:test';
import assert from 'node:assert/strict';
import { habitDay, shiftHabitDay } from '../js/pages/c-util.js';
import { cleanHabitLayout, habitLayoutKey, habitRowSpan } from '../js/pages/c-habit-layout.js';

const habits = [{ id: 'read', type: 'yesno' }, { id: 'morning', type: 'routine' }, { id: 'water', type: 'count' }];
const clean = (saved, hs = habits, dev = 'desktop', surface = 'today') => cleanHabitLayout(saved, hs, dev, surface, 'water');

test('defaults place routines before quick habits and water last; phone defaults fit full width', () => {
  assert.deepEqual(clean(null), { v: 1, items: [{ id: 'morning', size: 'L' }, { id: 'read', size: 'S' }, { id: 'water', size: 'M' }], hidden: [] });
  assert.ok(clean(null, habits, 'phone').items.every((x) => x.size === 'M'));
  assert.notEqual(habitLayoutKey(2027, 'phone', 'today'), habitLayoutKey(2027, 'desktop', 'today'));
  assert.notEqual(habitLayoutKey(2027, 'phone', 'today'), habitLayoutKey(2027, 'phone', 'yearly'));
});

test('saved sizes and order survive; hidden widgets stay hidden and new habits appear', () => {
  const saved = { items: [{ id: 'water', size: 'M' }, { id: 'morning', size: 'L' }, { id: 'read', size: 'S' }], hidden: ['read'] };
  const result = clean(saved, [...habits, { id: 'night', type: 'routine' }]);
  assert.deepEqual(result, { v: 1, items: [{ id: 'water', size: 'M' }, { id: 'morning', size: 'L' }, { id: 'night', size: 'L' }], hidden: ['read'] });
  assert.deepEqual(clean(result, [habits[1]]), { v: 1, items: [{ id: 'morning', size: 'L' }], hidden: [] });
});

test('malformed settings are ignored, including deleted IDs and duplicate widgets', () => {
  assert.deepEqual(clean({ items: [null, { id: 'gone', size: 'S' }, { id: 'read', size: 'Z' }, { id: 'morning', size: 'M' }, { id: 'morning', size: 'L' }], hidden: ['gone', 'water', 'water'] }), {
    v: 1, items: [{ id: 'morning', size: 'M' }, { id: 'read', size: 'S' }], hidden: ['water'],
  });
});

test('three small widgets fit alongside one large widget with gutters', () => {
  const track = 4, gap = 12, small = 96, large = 3 * small + 2 * gap;
  assert.equal(habitRowSpan(large, track, gap), 3 * habitRowSpan(small, track, gap));
  assert.equal(habitRowSpan(499, track, gap), 128, 'long routines get more rows');
});

test('local deletion removes only the specified habit, logs and goal links', async () => {
  globalThis.window = { MELOS_CONFIG: {} };
  const { db } = await import('../js/store.js');
  await db.resetLocal();
  await db.insert('habits', [{ id: 'remove' }, { id: 'keep' }]);
  await db.insert('habit_logs', [{ id: '1', habit_id: 'remove' }, { id: '2', habit_id: 'remove' }, { id: '3', habit_id: 'keep' }]);
  await db.insert('goals', [{ id: 'both', linked_habit_ids: ['remove', 'keep'] }, { id: 'only', linked_habit_ids: ['remove'] }]);
  const changes = [];
  const off = db.on('*', (table) => changes.push(table));
  await db.deleteHabit('remove');
  off();
  assert.deepEqual((await db.list('habits')).map((h) => h.id), ['keep']);
  assert.deepEqual((await db.list('habit_logs')).map((l) => l.id), ['3']);
  assert.deepEqual((await db.get('goals', 'both')).linked_habit_ids, ['keep']);
  assert.deepEqual((await db.get('goals', 'only')).linked_habit_ids, []);
  assert.deepEqual(changes, ['habit_logs', 'goals', 'habits']);
  await assert.rejects(db.deleteHabit('missing'), /Habit not found/);
  await db.resetLocal();
});

test('daily checklist date defaults, date validation and future limits', () => {
  const now = '2027-01-02';
  assert.equal(habitDay(2027, null, now), now);
  assert.equal(habitDay(2027, '2027-01-01', now), '2027-01-01');
  assert.equal(habitDay(2027, '2027-01-03', now), now);
  assert.equal(habitDay(2026, '2027-01-01', now), '2026-12-31');
  assert.equal(habitDay(2026, '2026-02-30', now), '2026-12-31');
  assert.equal(habitDay(2026, '2026-02-28', now), '2026-02-28');
  assert.equal(habitDay(2028, null, now), null);
});

test('daily arrows cross years, month boundaries and leap days without going past today', () => {
  assert.equal(shiftHabitDay('2027-01-01', -1, '2027-01-02'), '2026-12-31');
  assert.equal(shiftHabitDay('2026-12-31', 1, '2027-01-02'), '2027-01-01');
  assert.equal(shiftHabitDay('2027-01-02', 1, '2027-01-02'), '2027-01-02');
  assert.equal(shiftHabitDay('2024-03-01', -1, '2027-01-02'), '2024-02-29');
});
