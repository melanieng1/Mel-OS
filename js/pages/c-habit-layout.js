// The visible widget layout is separate from habit definitions and check-ins.
export const HABIT_SIZES = ['S', 'M', 'L'];
export const habitLayoutKey = (year, device, surface) => 'habits_layout_' + year + '_' + device + '_' + surface;

export function defaultHabitSize(h, device, surface, waterId) {
  if (device === 'phone') return 'M';
  if (surface === 'yearly') return 'S';
  return h.id === waterId ? 'L' : 'S';
}

export function cleanHabitLayout(saved, habits, device, surface, waterId) {
  const ids = new Set(habits.map((h) => h.id));
  const hidden = [...new Set(Array.isArray(saved?.hidden) ? saved.hidden.filter((id) => ids.has(id)) : [])];
  const seen = new Set(hidden);
  const items = [];
  for (const item of Array.isArray(saved?.items) ? saved.items : []) {
    if (!item || !ids.has(item.id) || seen.has(item.id) || !HABIT_SIZES.includes(item.size)) continue;
    seen.add(item.id);
    items.push({ id: item.id, size: item.size });
  }
  // Newly created or restored habits are visible by default. A hidden habit
  // remains hidden until explicitly added back or the layout is reset.
  const defaults = surface === 'today' ? [
    ...habits.filter((h) => h.type === 'routine'),
    ...habits.filter((h) => h.type !== 'routine' && h.id !== waterId),
    ...habits.filter((h) => h.id === waterId),
  ] : habits;
  for (const h of defaults) {
    if (seen.has(h.id)) continue;
    seen.add(h.id);
    items.push({ id: h.id, size: defaultHabitSize(h, device, surface, waterId) });
  }
  return { v: 1, items, hidden };
}
