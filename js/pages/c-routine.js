// Checklist habits. Definitions are editable; each logged date keeps its own
// snapshot so changing a routine today never rewrites an earlier day's steps.
import { today } from '../ui.js';

export const ROUTINE_PRESETS = [
  { key: 'morning', name: 'Morning routine', icon: 'sunrise' },
  { key: 'night', name: 'Night routine', icon: 'moon' },
];

const normalize = (label) => String(label ?? '').trim();
const idFor = () => globalThis.crypto?.randomUUID?.() || 'step-' + Date.now() + '-' + Math.random().toString(36).slice(2);

/** Read a definition or snapshot defensively; never check an empty list. */
export function routineSteps(rows) {
  const seen = new Set();
  return (Array.isArray(rows) ? rows : []).flatMap((step) => {
    const id = normalize(step?.id), label = normalize(step?.label);
    if (!id || !label || seen.has(id)) return [];
    seen.add(id);
    return [{ id, label }];
  });
}

/** Reorder and edit one-step-per-line text without discarding unchanged checks.
 * A newly named step is a new requirement; changing case alone is not.
 */
export function editRoutineSteps(previous, text, makeId = idFor) {
  const old = routineSteps(previous);
  const byLabel = new Map();
  for (const row of old) {
    const key = row.label.toLowerCase();
    if (!byLabel.has(key)) byLabel.set(key, []);
    byLabel.get(key).push(row.id);
  }
  return String(text ?? '').split(/\r?\n/).map(normalize).filter(Boolean).map((label) => ({
    id: byLabel.get(label.toLowerCase())?.shift() || makeId(), label,
  }));
}

export function summarizeRoutine(steps) {
  const complete = steps.filter((s) => s.done).length;
  return { steps, complete, total: steps.length, done: steps.length > 0 && complete === steps.length, value: complete };
}

/** Today's requirements always follow the current definition; checked steps
 * with unchanged IDs survive edits. A past logged date uses its saved snapshot.
 */
export function routineStatus(habit, date, log, now = today()) {
  const hasSnapshot = Array.isArray(log?.routine_snapshot);
  const checked = new Set((hasSnapshot ? log.routine_snapshot : []).filter((s) => s?.done === true).map((s) => s.id));
  if (date < now && log && !hasSnapshot) {
    // Preserve pre-checklist yes/no history when an existing habit is converted.
    return { steps: [], complete: 0, total: 0, value: log.done ? 1 : 0, done: !!log.done, legacy: true, log };
  }
  const rows = date < now && hasSnapshot ? routineSteps(log.routine_snapshot) : routineSteps(habit.routine_steps);
  return { ...summarizeRoutine(rows.map((s) => ({ ...s, done: checked.has(s.id) }))), log };
}

export function routineLogPatch(steps) {
  const state = summarizeRoutine(steps);
  return { routine_snapshot: steps, value: state.complete, done: state.done };
}

/** Persist the entire snapshot and aggregate together in a single log write. */
export async function toggleRoutineStep(db, habit, date, stepId, now = today()) {
  if (date > now) return false;
  // Read the latest definition and log to avoid writing an old list after an edit.
  const current = await db.get('habits', habit.id);
  if (!current || current.type !== 'routine' || current.archived) return false;
  const log = await db.find('habit_logs', { habit_id: habit.id, date });
  const s = routineStatus(current, date, log, now);
  if (s.legacy || !s.steps.some((step) => step.id === stepId)) return false;
  const patch = routineLogPatch(s.steps.map((step) => step.id === stepId ? { ...step, done: !step.done } : step));
  if (log) await db.update('habit_logs', log.id, patch);
  else await db.insert('habit_logs', { habit_id: habit.id, date, ...patch });
  return true;
}

/** Changing the list also reconciles today's existing log (including clearing
 * completion when a step is added). Previous dates are never touched.
 */
export async function reconcileRoutineToday(db, habit, now = today()) {
  if (Number(habit.year) !== Number(now.slice(0, 4))) return;
  const log = await db.find('habit_logs', { habit_id: habit.id, date: now });
  if (!log) return;
  const s = routineStatus(habit, now, log, now);
  await db.update('habit_logs', log.id, routineLogPatch(s.steps));
}

export function presetMatch(habits, preset) {
  return habits.find((h) => h.routine_key === preset.key)
    || habits.find((h) => normalize(h.name).toLowerCase() === preset.name.toLowerCase());
}
