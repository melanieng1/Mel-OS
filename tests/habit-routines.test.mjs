import { test } from 'node:test';
import assert from 'node:assert/strict';
import { editRoutineSteps, routineStatus, routineLogPatch, toggleRoutineStep, reconcileRoutineToday, presetMatch, ROUTINE_PRESETS } from '../js/pages/c-routine.js';
import { indexLogs, habitStatus } from '../js/pages/c-util.js';
import { today, iso, addDays } from '../js/ui.js';

const steps = [{ id: 'a', label: 'First task' }, { id: 'b', label: 'Second task' }, { id: 'c', label: 'Third task' }];
const now = '2027-01-01';
const habit = { id: 'routine', type: 'routine', year: 2027, name: 'Example routine', routine_steps: steps };
const mockDb = (h = habit, logs = []) => {
  let current = structuredClone(h);
  const entries = structuredClone(logs);
  return {
    entries,
    setHabit: (row) => { current = structuredClone(row); },
    get: async (table, id) => table === 'habits' && current.id === id ? structuredClone(current) : null,
    find: async (table, where) => entries.find((l) => Object.entries(where).every(([k, v]) => l[k] === v)) || null,
    insert: async (table, row) => { const log = { ...structuredClone(row), id: 'log-' + entries.length }; entries.push(log); return log; },
    update: async (table, id, patch) => { const log = entries.find((l) => l.id === id); Object.assign(log, structuredClone(patch)); return log; },
  };
};

test('a routine is one habit, only complete when every current step is checked', async () => {
  const db = mockDb();
  assert.equal(routineStatus(habit, now, null, now).done, false);
  assert.equal(routineStatus({ ...habit, routine_steps: [] }, now, null, now).done, false);
  for (const [n, id] of ['a', 'b', 'c'].entries()) {
    assert.equal(await toggleRoutineStep(db, habit, now, id, now), true);
    assert.equal(db.entries.length, 1, 'one daily habit log, not one log per step');
    assert.equal(db.entries[0].value, n + 1);
    assert.equal(db.entries[0].done, n === 2);
    assert.equal(routineStatus(habit, now, db.entries[0], now).complete, n + 1);
  }
  assert.equal(await toggleRoutineStep(db, habit, now, 'b', now), true);
  assert.equal(db.entries[0].done, false);
  assert.equal(db.entries[0].value, 2);
  assert.equal(await toggleRoutineStep(db, habit, now, 'not-a-real-step', now), false);
  assert.equal(await toggleRoutineStep(db, habit, '2027-01-02', 'a', now), false, 'future dates are not logged');
  assert.equal(routineStatus(habit, '2027-01-02', null, '2027-01-02').complete, 0, 'a new day starts unchecked');
});

test('reordering keeps checked steps, adding new steps requires a new check, removing steps re-evaluates completion', async () => {
  const logged = { id: 'today-log', habit_id: habit.id, date: now, ...routineLogPatch(steps.map((s) => ({ ...s, done: true }))) };
  const past = { id: 'past-log', habit_id: habit.id, date: '2026-12-31', ...routineLogPatch(steps.map((s) => ({ ...s, done: true }))) };
  const db = mockDb(habit, [logged, past]);
  const edited = editRoutineSteps(steps, 'Third task\nfirst task\nNew task', () => 'd');
  assert.deepEqual(edited.map((s) => s.id), ['c', 'a', 'd']);
  assert.equal(edited[1].label, 'first task');
  const changed = { ...habit, routine_steps: edited };
  db.setHabit(changed);
  await reconcileRoutineToday(db, changed, now);
  assert.equal(db.entries[0].value, 2);
  assert.equal(db.entries[0].done, false);
  assert.deepEqual(db.entries[0].routine_snapshot.map((s) => s.done), [true, true, false]);
  assert.deepEqual(db.entries[1], past, 'past snapshots are untouched');

  assert.equal(await toggleRoutineStep(db, changed, now, 'd', now), true);
  assert.equal(db.entries[0].done, true);
  assert.equal(routineStatus(changed, '2026-12-31', db.entries[1], now).total, 3);
  assert.equal(routineStatus(changed, '2026-12-31', db.entries[1], now).done, true);

  // Removing the only incomplete step completes the current list immediately.
  assert.equal(await toggleRoutineStep(db, changed, now, 'd', now), true);
  const reduced = { ...changed, routine_steps: edited.slice(0, 2) };
  db.setHabit(reduced);
  await reconcileRoutineToday(db, reduced, now);
  assert.equal(db.entries[0].done, true);
  assert.equal(db.entries[0].value, 2);
});

test('historical snapshots remain editable on their own date and legacy habit check-ins are preserved', async () => {
  const prev = { id: 'logged', habit_id: habit.id, date: '2026-12-31', ...routineLogPatch(steps.map((s) => ({ ...s, done: true }))) };
  const legacy = { id: 'legacy', habit_id: habit.id, date: '2026-12-30', done: true, value: 1 };
  const db = mockDb({ ...habit, routine_steps: [{ id: 'new', label: 'New task' }] }, [prev, legacy]);
  assert.equal(await toggleRoutineStep(db, habit, prev.date, 'a', now), true);
  assert.equal(db.entries[0].routine_snapshot.length, 3, 'editing history uses the old checklist');
  assert.equal(db.entries[0].done, false);
  assert.equal(routineStatus(habit, legacy.date, legacy, now).legacy, true);
  assert.equal(routineStatus(habit, legacy.date, legacy, now).done, true);
  assert.equal(await toggleRoutineStep(db, habit, legacy.date, 'a', now), false);
  assert.deepEqual(db.entries[1], legacy);
});

test('habit statistics use the routine aggregate and presets match existing habits without duplicating them', () => {
  const yesterday = iso(addDays(new Date(), -1));
  const oldLog = { habit_id: habit.id, date: yesterday, ...routineLogPatch(steps.map((s) => ({ ...s, done: true }))) };
  const currentLog = { habit_id: habit.id, date: today(), ...routineLogPatch(steps.map((s, i) => ({ ...s, done: i !== 2 }))) };
  const state = habitStatus(habit, today(), indexLogs([oldLog, currentLog]), new Map());
  assert.equal(state.done, false);
  assert.equal(state.complete, 2);
  assert.equal(habitStatus({ ...habit, routine_steps: steps.slice(0, 2) }, today(), indexLogs([currentLog]), new Map()).done, true);
  assert.equal(habitStatus({ ...habit, routine_steps: [] }, yesterday, indexLogs([oldLog]), new Map()).done, true);
  assert.equal(presetMatch([{ id: 'existing', name: 'Morning Routine' }], ROUTINE_PRESETS[0]).id, 'existing');
  assert.equal(presetMatch([{ id: 'renamed', name: 'My checklist', routine_key: 'night' }], ROUTINE_PRESETS[1]).id, 'renamed');
});
