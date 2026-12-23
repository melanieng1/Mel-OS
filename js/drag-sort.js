// Drag to reorder, shared by the sidebar and To-Dos.
// Computer: press and drag (starts after a few pixels). Phone/tablet: hold ~0.35 s, then drag.
// A blue line shows where the item will land (above or below its neighbour); no grip icons.
//
// dragSort(root, {
//   item: '.a-todo',              items you can drag (inside root)
//   zone: '.a-col-list',          lists you can drop into (inside root); an item belongs to its closest zone
//   zoneBox: (z) => z,            element whose box counts as "over this list" (e.g. the whole column card)
//   scroller: window,             what to auto-scroll near the edges (window or an element)
//   onDrop: (el, zone, index, from) => {}   runs after the item was moved in the page; index counts items only
// }) → stop()
export function dragSort(root, { item, zone, zoneBox = (z) => z, scroller = window, onDrop, holdMs = 350 } = {}) {
  let pend = null; // { el, x, y, timer, touch }
  let drag = null; // { el, from, ghost, line, dx, dy, target: { zone, before }, x, y, raf }

  const zones = () => [...root.querySelectorAll(zone)].filter((z) => { const r = zoneBox(z).getBoundingClientRect(); return r.width && r.height; });
  const itemsOf = (z) => [...z.querySelectorAll(item)].filter((x) => x.closest(zone) === z && x !== drag?.el);

  function down(e) {
    if (e.button !== 0 || drag || pend) return;
    const el = e.target.closest(item);
    if (!el || !root.contains(el) || e.target.closest('input, textarea, select, [contenteditable]')) return;
    const touch = e.pointerType !== 'mouse';
    pend = { el, x: e.clientX, y: e.clientY, touch, lx: e.clientX, ly: e.clientY, timer: touch ? setTimeout(() => start(pend.lx, pend.ly), holdMs) : null };
    window.addEventListener('pointermove', move, true);
    window.addEventListener('pointerup', up, true);
    window.addEventListener('pointercancel', cancel, true);
    window.addEventListener('touchmove', blockScroll, { passive: false, capture: true });
  }

  function start(x, y) {
    if (!pend) return;
    const { el } = pend; clearTimeout(pend.timer); pend = null;
    const r = el.getBoundingClientRect();
    const from = el.closest(zone);
    const ghost = document.createElement('div');
    ghost.className = `drag-ghost ${from?.className || ''}`;
    const copy = el.cloneNode(true); copy.removeAttribute('id'); copy.style.width = r.width + 'px';
    ghost.appendChild(copy);
    const line = document.createElement('div'); line.className = 'drop-line';
    document.body.append(ghost, line);
    el.classList.add('drag-src');
    document.documentElement.classList.add('is-sorting');
    root.classList.add('sorting');
    drag = { el, from, ghost, line, dx: x - r.left, dy: y - r.top, target: null, x, y, raf: 0 };
    navigator.vibrate?.(8);
    place(x, y);
    drag.raf = requestAnimationFrame(autoScroll);
  }

  function move(e) {
    if (pend) {
      const far = Math.hypot(e.clientX - pend.x, e.clientY - pend.y);
      pend.lx = e.clientX; pend.ly = e.clientY;
      if (pend.touch) { if (far > 8) end(); return; } // moved before the hold finished: it's a scroll
      if (far > 4) start(e.clientX, e.clientY); else return;
    }
    if (!drag) return;
    e.preventDefault();
    place(e.clientX, e.clientY);
  }

  function blockScroll(e) { if (drag) e.preventDefault(); }

  // Work out the list and neighbour under the pointer, then draw the blue line there.
  function place(x, y) {
    drag.x = x; drag.y = y;
    drag.ghost.style.transform = `translate(${x - drag.dx}px, ${y - drag.dy}px)`;
    const zs = zones();
    let z = zs.find((c) => { const r = zoneBox(c).getBoundingClientRect(); return x >= r.left && x <= r.right && y >= r.top && y <= r.bottom; });
    if (!z) { // between lists (e.g. in the sidebar's gaps): use the nearest one by height
      let best = Infinity;
      for (const c of zs) { const r = zoneBox(c).getBoundingClientRect(); const d = y < r.top ? r.top - y : y > r.bottom ? y - r.bottom : 0; if (d < best && x >= r.left - 40 && x <= r.right + 40) { best = d; z = c; } }
    }
    if (!z) { drag.target = null; drag.line.style.display = 'none'; return; }
    const its = itemsOf(z);
    const before = its.find((it) => { const r = it.getBoundingClientRect(); return y < r.top + r.height / 2; }) || null;
    drag.target = { zone: z, before };
    const zr = z.getBoundingClientRect();
    let top;
    if (before) { const r = before.getBoundingClientRect(); const prev = its[its.indexOf(before) - 1]; top = prev ? (prev.getBoundingClientRect().bottom + r.top) / 2 : r.top - 3; }
    else if (its.length) top = its[its.length - 1].getBoundingClientRect().bottom + 3;
    else { const label = z.querySelector(':scope > .nav-label'); top = label ? label.getBoundingClientRect().bottom + 2 : zr.top + 4; }
    const ref = (before || its[0] || z).getBoundingClientRect();
    Object.assign(drag.line.style, { display: 'block', top: `${top - 1}px`, left: `${ref.left + 2}px`, width: `${Math.max(40, ref.width - 4)}px` });
  }

  function autoScroll() {
    if (!drag) return;
    const win = scroller === window;
    const r = win ? { top: 0, bottom: window.innerHeight } : scroller.getBoundingClientRect();
    const edge = 56; let dy = 0;
    if (drag.y < r.top + edge) dy = -Math.ceil((r.top + edge - drag.y) / 5);
    else if (drag.y > r.bottom - edge) dy = Math.ceil((drag.y - (r.bottom - edge)) / 5);
    if (dy) { if (win) window.scrollBy(0, dy); else scroller.scrollTop += dy; place(drag.x, drag.y); }
    drag.raf = requestAnimationFrame(autoScroll);
  }

  function up() {
    if (!drag) return end();
    const { el, from, target } = drag;
    end(true);
    if (!target) return;
    const { zone: z, before } = target;
    const oldNext = el.nextElementSibling; const oldParent = el.parentNode;
    if (before) z.insertBefore(el, before);
    else { const its = [...z.querySelectorAll(item)].filter((x) => x.closest(zone) === z && x !== el); const last = its[its.length - 1]; if (last) last.after(el); else z.appendChild(el); }
    if (el.parentNode === oldParent && el.nextElementSibling === oldNext) return; // dropped where it was
    const index = [...z.querySelectorAll(item)].filter((x) => x.closest(zone) === z).indexOf(el);
    onDrop?.(el, z, index, from);
  }

  function cancel() { end(); }

  function end(dropped = false) {
    if (pend) { clearTimeout(pend.timer); pend = null; }
    window.removeEventListener('pointermove', move, true);
    window.removeEventListener('pointerup', up, true);
    window.removeEventListener('pointercancel', cancel, true);
    window.removeEventListener('touchmove', blockScroll, { capture: true });
    if (!drag) return;
    cancelAnimationFrame(drag.raf);
    drag.ghost.remove(); drag.line.remove();
    drag.el.classList.remove('drag-src');
    document.documentElement.classList.remove('is-sorting');
    root.classList.remove('sorting');
    if (dropped) { // the click that ends a drag must not open the link or tick the box
      const eat = (ev) => { ev.preventDefault(); ev.stopPropagation(); };
      window.addEventListener('click', eat, { capture: true, once: true });
      setTimeout(() => window.removeEventListener('click', eat, { capture: true }), 50);
    }
    drag = null;
  }

  const key = (e) => { if (e.key === 'Escape' && drag) { drag.target = null; end(); } };
  const noNative = (e) => { if (e.target.closest?.(item)) e.preventDefault(); }; // no browser link/image dragging
  const noMenu = (e) => { if (pend?.touch || drag) e.preventDefault(); }; // long-press menu on phones
  root.addEventListener('pointerdown', down);
  root.addEventListener('dragstart', noNative);
  root.addEventListener('contextmenu', noMenu);
  document.addEventListener('keydown', key);
  return () => {
    end();
    root.removeEventListener('pointerdown', down);
    root.removeEventListener('dragstart', noNative);
    root.removeEventListener('contextmenu', noMenu);
    document.removeEventListener('keydown', key);
  };
}
