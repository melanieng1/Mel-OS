// The visible widget layout is separate from habit definitions and check-ins.
export const HABIT_SIZES = ['S', 'M', 'L'];
export const habitLayoutKey = (year, device, surface) => 'habits_layout_' + year + '_' + device + '_' + surface;

export function defaultHabitSize(h, device, surface, waterId) {
  if (device === 'phone') return 'M';
  if (surface === 'yearly') return 'S';
  if (h.type === 'routine') return 'L';
  return h.id === waterId ? 'M' : 'S';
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

/** Round the content height and its trailing gutter up to a whole grid track. */
export function habitRowSpan(height, track, gap) {
  return Math.max(1, Math.ceil((height + gap) / track));
}

/**
 * Compact, two-dimensional packing. CSS controls column widths and native
 * dense placement; each card spans enough tiny rows for its natural height.
 * Never size the body to its grid area, which would create a measurement loop.
 */
export function packHabitGrid(grid) {
  if (!grid || !grid.querySelector(':scope > .hw[data-id]')) return () => {};
  const fit = () => {
    if (!grid.isConnected || !grid.clientWidth) return;
    const style = getComputedStyle(grid);
    const track = parseFloat(style.getPropertyValue('--habit-track')) || 4;
    const gap = parseFloat(style.getPropertyValue('--habit-gap-y')) || 0;
    const sizes = [...grid.querySelectorAll(':scope > .hw[data-id]')].map((item) => [
      item, habitRowSpan(item.querySelector('.hw-body').offsetHeight, track, gap),
    ]);
    for (const [item, span] of sizes) {
      const value = String(span);
      if (item.style.getPropertyValue('--habit-rows') !== value) item.style.setProperty('--habit-rows', value);
    }
    grid.classList.add('is-packed');
  };
  fit();
  const observer = typeof ResizeObserver === 'function' ? new ResizeObserver(fit) : null;
  grid.querySelectorAll(':scope > .hw > .hw-body').forEach((body) => observer?.observe(body));
  window.addEventListener('resize', fit);
  return () => {
    observer?.disconnect();
    window.removeEventListener('resize', fit);
  };
}
