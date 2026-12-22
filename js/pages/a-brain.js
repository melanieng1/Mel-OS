// Thought Dump "brain map": a brain drawn from glowing nerve strands on a dark navy panel.
// Section hubs sit in brain regions; each thought is a spark wired to its hub; dashed white
// curves are AI-found links (shared tags / people / linked_ids).
import { html, raw, esc, fmtDate } from '../ui.js';
import { typeMeta, hash01, rng } from './a-lib.js';

const W = 1000, H = 600;
const VB = '80 18 820 580';

// Cerebrum outline (side view, frontal lobe on the left), clockwise from the frontal underside.
const OUTLINE = [
  [190, 345], [140, 300], [118, 240], [135, 178], [180, 125], [245, 85], [325, 58], [415, 44], [505, 42], [595, 52],
  [680, 78], [755, 118], [815, 170], [852, 230], [862, 290], [845, 340], [805, 372], [745, 388], [680, 392], [620, 410],
  [555, 432], [480, 445], [405, 440], [340, 420], [300, 392], [265, 368], [225, 360],
];
const CB = { cx: 768, cy: 440, rx: 104, ry: 56, rot: -8 }; // cerebellum ellipse
const CENTER = [492, 245];

export const HUBS = [
  { key: 'project', label: 'Projects', x: 240, y: 212, types: ['project', 'idea'] },
  { key: 'todo', label: 'To-Dos', x: 440, y: 112, types: ['todo'] },
  { key: 'note', label: 'Notes', x: 615, y: 160, types: ['note'] },
  { key: 'learning', label: 'Learning', x: 752, y: 222, types: ['learning'] },
  { key: 'wishlist', label: 'Wishlist', x: 800, y: 310, types: ['wishlist'] },
  { key: 'people', label: 'People', x: 420, y: 372, types: ['people'] },
  { key: 'recipe', label: 'Recipes', x: 578, y: 385, types: ['recipe'] },
  { key: 'travel', label: 'Travel', x: 768, y: 448, types: ['travel'] },
  { key: 'workout', label: 'Workouts', x: 300, y: 318, types: ['workout'] },
];
export const hubFor = (type) => HUBS.find((h) => h.types.includes(type)) || HUBS[2];

/* ---------- geometry ---------- */
const f1 = (n) => Math.round(n * 10) / 10;
function inPoly(x, y, poly = OUTLINE) {
  let ins = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i], [xj, yj] = poly[j];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) ins = !ins;
  }
  return ins;
}
function inCB(x, y, pad = 0) {
  const a = (-CB.rot * Math.PI) / 180, dx = x - CB.cx, dy = y - CB.cy;
  const u = dx * Math.cos(a) - dy * Math.sin(a), v = dx * Math.sin(a) + dy * Math.cos(a);
  return (u * u) / ((CB.rx - pad) ** 2) + (v * v) / ((CB.ry - pad) ** 2) <= 1;
}
// shrink polygon toward centre for "safely inside" checks
const INNER = OUTLINE.map(([x, y]) => [CENTER[0] + (x - CENTER[0]) * 0.9, CENTER[1] + (y - CENTER[1]) * 0.9]);
const insideBrain = (x, y) => inPoly(x, y, INNER) && !inCB(x, y, -6);

/** Catmull-Rom → cubic Bézier path through points */
function spline(pts, closed = false, t = 0.5) {
  if (pts.length < 2) return '';
  const P = closed ? [pts[pts.length - 1], ...pts, pts[0], pts[1]] : [pts[0], ...pts, pts[pts.length - 1]];
  let d = `M${f1(P[1][0])},${f1(P[1][1])}`;
  for (let i = 1; i < P.length - 2; i++) {
    const [p0, p1, p2, p3] = [P[i - 1], P[i], P[i + 1], P[i + 2]];
    const c1 = [p1[0] + ((p2[0] - p0[0]) / 6) * t * 2, p1[1] + ((p2[1] - p0[1]) / 6) * t * 2];
    const c2 = [p2[0] - ((p3[0] - p1[0]) / 6) * t * 2, p2[1] - ((p3[1] - p1[1]) / 6) * t * 2];
    d += ` C${f1(c1[0])},${f1(c1[1])} ${f1(c2[0])},${f1(c2[1])} ${f1(p2[0])},${f1(p2[1])}`;
  }
  return closed ? d + 'Z' : d;
}
const curve = (a, b, bend) => {
  const mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2, dx = b[0] - a[0], dy = b[1] - a[1];
  return `M${f1(a[0])},${f1(a[1])} Q${f1(mx - dy * bend)},${f1(my + dx * bend)} ${f1(b[0])},${f1(b[1])}`;
};

/* ---------- static brain (computed once) ---------- */
const STRAND_COLORS = ['#8E9BDB', '#7FD6F5', '#B9A8F5', '#A8CBEE', '#9FB4FF'];
let STATIC = null;
function buildStatic() {
  const R = rng(20271);
  const pick = (arr) => arr[Math.floor(R() * arr.length)];
  const strands = [];
  const push = (d, w, o, c = pick(STRAND_COLORS), cls = '') => strands.push(`<path d="${d}" stroke="${c}" stroke-width="${w}" stroke-opacity="${o}"${cls ? ` class="${cls}"` : ''}/>`);

  // A) folded gyri: concentric wobbly rings, broken into arcs, with fold displacement
  for (let k = 0; k < 11; k++) {
    const f = 0.985 - k * 0.082;
    if (f < 0.12) break;
    const ring = [];
    OUTLINE.forEach(([x, y], i) => {
      const n = OUTLINE[(i + 1) % OUTLINE.length];
      const p = [CENTER[0] + (x - CENTER[0]) * f + (R() - 0.5) * 10, CENTER[1] + (y - CENTER[1]) * f + (R() - 0.5) * 10];
      ring.push(p);
      // fold midpoint pushed in/out
      const mx = CENTER[0] + ((x + n[0]) / 2 - CENTER[0]) * f, my = CENTER[1] + ((y + n[1]) / 2 - CENTER[1]) * f;
      const nx = mx - CENTER[0], ny = my - CENTER[1], len = Math.hypot(nx, ny) || 1;
      const amp = (i % 2 ? 1 : -1) * (6 + R() * 12) * f;
      ring.push([mx + (nx / len) * amp, my + (ny / len) * amp]);
    });
    // break into arcs
    let i = Math.floor(R() * ring.length);
    let left = ring.length;
    while (left > 4) {
      const len = Math.min(left, 5 + Math.floor(R() * 12));
      const seg = [];
      for (let j = 0; j < len; j++) seg.push(ring[(i + j) % ring.length]);
      if (R() > 0.12) push(spline(seg), f1(0.6 + R() * 0.9), f1(0.16 + R() * 0.32));
      i += len + (R() > 0.6 ? 1 : 0); left -= len;
    }
  }

  // B) network fibres between interior nodes
  const nodes = [];
  let guard = 0;
  while (nodes.length < 125 && guard++ < 5000) {
    const x = 120 + R() * 750, y = 40 + R() * 410;
    if (inPoly(x, y, INNER) && !nodes.some((n) => Math.hypot(n[0] - x, n[1] - y) < 26)) nodes.push([x, y]);
  }
  const edges = new Set();
  nodes.forEach((a, ai) => {
    nodes.map((b, bi) => [bi, Math.hypot(a[0] - b[0], a[1] - b[1])]).filter(([bi, d]) => bi !== ai && d < 95)
      .sort((x, y) => x[1] - y[1]).slice(0, 3).forEach(([bi]) => edges.add(ai < bi ? `${ai}-${bi}` : `${bi}-${ai}`));
  });
  const signals = [];
  [...edges].forEach((e, ei) => {
    const [a, b] = e.split('-').map((n) => nodes[+n]);
    const d = curve(a, b, (R() - 0.5) * 0.5);
    push(d, f1(0.5 + R() * 0.7), f1(0.14 + R() * 0.26));
    if (ei % 11 === 0) signals.push(`<path d="${d}" class="a-signal" style="animation-delay:-${f1(R() * 6)}s"/>`);
  });
  const dots = nodes.map(([x, y]) => `<circle cx="${f1(x)}" cy="${f1(y)}" r="${f1(0.8 + R() * 1.5)}" fill="${pick(['#CFE0FF', '#A9E8FA', '#D9CCFF'])}" fill-opacity="${f1(0.35 + R() * 0.5)}"/>`);

  // C) major fissures (central + lateral), brighter
  push(spline([[520, 46], [512, 100], [492, 150], [498, 200], [472, 255], [462, 300]]), 1.6, 0.5, '#B9C6FF');
  push(spline([[262, 362], [330, 352], [410, 320], [500, 300], [580, 268], [650, 250]]), 1.6, 0.5, '#9FE2F7');
  push(spline([[740, 132], [700, 190], [712, 250], [690, 300]]), 1.1, 0.38, '#C9B8FF');

  // D) cerebellum folia (stacked arcs clipped to the ellipse)
  const cb = [];
  for (let k = 0; k < 13; k++) {
    const yy = -CB.ry + 8 + k * ((CB.ry * 2 - 16) / 12);
    const half = CB.rx * Math.sqrt(Math.max(0, 1 - (yy * yy) / (CB.ry * CB.ry))) * 0.94;
    if (half < 12) continue;
    const pts = [];
    for (let s = 0; s <= 8; s++) { const u = -half + (2 * half * s) / 8; pts.push([u, yy + Math.sin(s * 1.3 + k) * 2.5 + (u * u) / (half * 9)]); }
    cb.push(`<path d="${spline(pts)}" stroke="${pick(STRAND_COLORS)}" stroke-width="${f1(0.7 + R() * 0.6)}" stroke-opacity="${f1(0.25 + R() * 0.3)}"/>`);
  }
  // E) brain stem fibres
  const stem = [];
  for (let k = 0; k < 7; k++) {
    const t = k / 6;
    const x0 = 620 + t * 58, x1 = 612 + t * 58, x2 = 630 + t * 52;
    stem.push(`<path d="${spline([[x0, 404 + Math.abs(t - 0.5) * 18], [x1 + (R() - 0.5) * 6, 470], [x1 + 2, 530], [x2, 590]])}" stroke="${pick(STRAND_COLORS)}" stroke-width="${f1(0.7 + R() * 0.7)}" stroke-opacity="${f1(0.22 + R() * 0.28)}"/>`);
  }

  const outline = spline(OUTLINE, true);
  STATIC = `
    <path d="${outline}" fill="url(#a-brainfill)" stroke="none"/>
    <ellipse cx="${CB.cx}" cy="${CB.cy}" rx="${CB.rx}" ry="${CB.ry}" transform="rotate(${CB.rot} ${CB.cx} ${CB.cy})" fill="url(#a-brainfill)"/>
    <g fill="none" stroke-linecap="round" filter="url(#a-glow)">
      <path d="${outline}" stroke="#AFC0FF" stroke-width="1.8" stroke-opacity=".55"/>
      <ellipse cx="${CB.cx}" cy="${CB.cy}" rx="${CB.rx}" ry="${CB.ry}" transform="rotate(${CB.rot} ${CB.cx} ${CB.cy})" stroke="#AFC0FF" stroke-width="1.4" stroke-opacity=".45"/>
      ${strands.join('')}
      <g transform="translate(${CB.cx} ${CB.cy}) rotate(${CB.rot})">${cb.join('')}</g>
      ${stem.join('')}
    </g>
    <g class="a-signals" fill="none">${signals.join('')}</g>
    <g filter="url(#a-glow)">${dots.join('')}</g>`;
  return STATIC;
}

/* ---------- dynamic layer ---------- */
function placeSparks(thoughts) {
  const placed = [];
  const pos = new Map();
  for (const t of thoughts) {
    const hub = hubFor(t.type);
    const travel = hub.key === 'travel';
    let best = null;
    for (let tries = 0; tries < 24; tries++) {
      const ang = hash01(t.id, tries * 3 + 1) * Math.PI * 2;
      const r = (travel ? 22 : 30) + hash01(t.id, tries * 3 + 2) * (travel ? 52 : 62) * (1 - tries / 40);
      const x = hub.x + Math.cos(ang) * r * (travel ? 1.25 : 1), y = hub.y + Math.sin(ang) * r * (travel ? 0.6 : 0.85);
      const ok = travel ? inCB(x, y, 10) : insideBrain(x, y);
      if (!ok) continue;
      const crowd = placed.some(([px, py]) => Math.hypot(px - x, py - y) < 11);
      const nearHub = HUBS.some((h) => Math.hypot(h.x - x, h.y - y) < 20);
      best = [x, y];
      if (!crowd && !nearHub) break;
    }
    if (!best) best = [hub.x + 18, hub.y + 10];
    placed.push(best);
    pos.set(t.id, best);
  }
  return pos;
}

function findLinks(thoughts) {
  const out = []; const seen = new Set(); const per = new Map();
  const add = (a, b, why) => {
    const k = a.id < b.id ? a.id + b.id : b.id + a.id;
    if (seen.has(k) || a.id === b.id) return;
    if ((per.get(a.id) || 0) >= 2 || (per.get(b.id) || 0) >= 2) return;
    seen.add(k); per.set(a.id, (per.get(a.id) || 0) + 1); per.set(b.id, (per.get(b.id) || 0) + 1);
    out.push([a, b, why]);
  };
  const byId = new Map(thoughts.map((t) => [t.id, t]));
  thoughts.forEach((t) => (t.linked_ids || []).forEach((id) => byId.has(id) && add(t, byId.get(id), 'linked')));
  for (let i = 0; i < thoughts.length; i++) {
    for (let j = i + 1; j < thoughts.length; j++) {
      const a = thoughts[i], b = thoughts[j];
      const people = (a.person_ids || []).some((p) => (b.person_ids || []).includes(p));
      const tag = (a.tags || []).find((x) => (b.tags || []).includes(x));
      if (people) add(a, b, 'same person');
      else if (tag && hubFor(a.type) !== hubFor(b.type)) add(a, b, '#' + tag);
    }
  }
  return out.slice(0, 26);
}

/**
 * Render the brain map. thoughts = non-dismissed thoughts. match(t) → bool for search highlighting.
 */
export function brainMap(thoughts, { match = () => true, inbox = 0 } = {}) {
  const stat = STATIC || buildStatic();
  const pos = placeSparks(thoughts);
  const links = findLinks(thoughts);
  const counts = Object.fromEntries(HUBS.map((h) => [h.key, thoughts.filter((t) => hubFor(t.type) === h).length]));

  const grads = HUBS.map((h) => {
    const c = typeMeta(h.types[0]).color;
    return `<radialGradient id="a-hg-${h.key}"><stop offset="0" stop-color="#fff" stop-opacity="1"/><stop offset=".22" stop-color="${c}" stop-opacity=".95"/><stop offset=".55" stop-color="${c}" stop-opacity=".28"/><stop offset="1" stop-color="${c}" stop-opacity="0"/></radialGradient>`;
  }).join('');

  const nerves = thoughts.map((t) => {
    const h = hubFor(t.type); const p = pos.get(t.id); const c = typeMeta(t.type).color;
    return `<path d="${curve(p, [h.x, h.y], (hash01(t.id, 9) - 0.5) * 0.7)}" stroke="${c}" stroke-opacity="${match(t) ? 0.55 : 0.12}" stroke-width="1"/>`;
  }).join('');
  const linkPaths = links.map(([a, b, why]) => {
    const pa = pos.get(a.id), pb = pos.get(b.id);
    const dim = !(match(a) && match(b));
    return `<path d="${curve(pa, pb, 0.22 * (hash01(a.id + b.id) > 0.5 ? 1 : -1))}" class="a-link${dim ? ' dim' : ''}"><title>${esc(why)}</title></path>`;
  }).join('');
  const sparks = thoughts.map((t, i) => {
    const [x, y] = pos.get(t.id); const c = typeMeta(t.type).color; const m = match(t);
    return `<g class="a-spark${m ? '' : ' dim'}${t.status === 'inbox' ? ' new' : ''}" data-spark="${esc(t.id)}" transform="translate(${f1(x)} ${f1(y)})">
      <circle r="11" fill="transparent"/>
      <circle class="halo" r="7" fill="${c}" fill-opacity=".28" style="animation-delay:-${f1(hash01(t.id, 4) * 3.2)}s"/>
      <circle class="core" r="${t.status === 'inbox' ? 3.6 : 3}" fill="#fff" stroke="${c}" stroke-width="1.6"/>
    </g>`;
  }).join('');
  const hubs = HUBS.map((h) => {
    const n = counts[h.key]; const R = 15 + Math.min(n, 12) * 1.3;
    return `<g class="a-hub" data-hub="${h.key}" transform="translate(${h.x} ${h.y})">
      <circle r="${f1(R * 2.1)}" fill="url(#a-hg-${h.key})" opacity=".55" class="hub-halo"/>
      <circle r="${f1(R * 0.62)}" fill="url(#a-hg-${h.key})"/>
      <circle r="4.2" fill="#fff" filter="url(#a-glow-strong)"/>
      <text y="${f1(R * 0.62 + 16)}" text-anchor="middle" class="hub-label">${esc(h.label.toUpperCase())}<tspan class="hub-count" dx="5">${n}</tspan></text>
    </g>`;
  }).join('');

  const svg = `<svg class="a-brain-svg" viewBox="${VB}" preserveAspectRatio="xMidYMid meet" role="img" aria-label="Brain map of thoughts">
    <defs>
      <filter id="a-glow" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="2.2" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter>
      <filter id="a-glow-strong" x="-200%" y="-200%" width="500%" height="500%"><feGaussianBlur stdDeviation="4" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter>
      <radialGradient id="a-brainfill" cx=".45" cy=".45" r=".6"><stop offset="0" stop-color="#7D8EE8" stop-opacity=".16"/><stop offset=".7" stop-color="#5A6BD0" stop-opacity=".07"/><stop offset="1" stop-color="#5A6BD0" stop-opacity="0"/></radialGradient>
      ${grads}
    </defs>
    ${stat}
    <g fill="none" stroke-linecap="round" filter="url(#a-glow)">${nerves}</g>
    <g fill="none">${linkPaths}</g>
    ${hubs}
    <g filter="url(#a-glow)">${sparks}</g>
  </svg>`;

  return html`<div class="a-brain" data-brain>
    <div class="a-brain-top">
      <span><b>${thoughts.length}</b> thoughts · <b>${links.length}</b> AI-found links</span>
      ${inbox ? html`<button class="a-brain-pill" data-act="view" data-value="inbox">${inbox} in Inbox →</button>` : ''}
    </div>
    <div class="a-brain-scroll">${raw(svg)}</div>
    <div class="a-tip" data-tip hidden></div>
  </div>
  <div class="a-legend">
    <span class="lg"><i class="lg-hub"></i>Section hub</span>
    <span class="lg"><i class="lg-spark"></i>Thought</span>
    <span class="lg"><i class="lg-nerve"></i>Nerve</span>
    <span class="lg"><i class="lg-link"></i>AI-found link</span>
    <span class="grow"></span>
    ${HUBS.map((h) => html`<button class="chip a-hubchip" data-act="hub" data-value="${h.key}"><span class="dot" style="background:${typeMeta(h.types[0]).color}"></span>${h.label} <span class="muted">${counts[h.key]}</span></button>`)}
  </div>`;
}

/** Wire hover/tap tooltip. onOpen(id) when "Open" is clicked. Returns cleanup. */
export function wireBrain(root, thoughts, { onOpen }) {
  const wrap = root.querySelector('[data-brain]');
  if (!wrap) return () => {};
  const tip = wrap.querySelector('[data-tip]');
  const svg = wrap.querySelector('svg');
  const scroller = wrap.querySelector('.a-brain-scroll');
  const byId = new Map(thoughts.map((t) => [t.id, t]));
  let hideT = null; let pinned = false;

  // centre the scroll on narrow screens
  requestAnimationFrame(() => { if (scroller.scrollWidth > scroller.clientWidth) scroller.scrollLeft = (scroller.scrollWidth - scroller.clientWidth) / 2; });

  const show = (g) => {
    clearTimeout(hideT);
    const t = byId.get(g.dataset.spark); if (!t) return;
    const m = typeMeta(t.type);
    tip.innerHTML = String(html`
      <div class="row"><span class="a-tipdot" style="background:${m.color}"></span><span class="tiny">${m.label}${t.status === 'inbox' ? ' · Inbox' : ''}</span><span class="grow"></span><span class="tiny op">${fmtDate((t.created_at || '').slice(0, 10), { month: 'short', day: 'numeric', year: 'numeric' })}</span></div>
      <div class="a-tiptitle">${t.title || t.text}</div>
      ${(t.tags || []).length ? html`<div class="row wrap">${t.tags.map((x) => html`<span class="a-tiptag">#${x}</span>`)}</div>` : ''}
      <button class="a-tipopen" data-open="${t.id}">Open</button>`);
    tip.hidden = false;
    const r = g.getBoundingClientRect(), wr = wrap.getBoundingClientRect();
    const cx = r.left + r.width / 2 - wr.left, cy = r.top + r.height / 2 - wr.top;
    const tw = tip.offsetWidth, th = tip.offsetHeight;
    let left = Math.min(Math.max(8, cx - tw / 2), wr.width - tw - 8);
    let top = cy - th - 16; if (top < 8) top = cy + 16;
    tip.style.left = left + 'px'; tip.style.top = top + 'px';
    svg.querySelectorAll('.a-spark.on').forEach((x) => x.classList.remove('on'));
    g.classList.add('on');
  };
  const hide = () => { if (pinned) return; hideT = setTimeout(() => { tip.hidden = true; svg.querySelectorAll('.a-spark.on').forEach((x) => x.classList.remove('on')); }, 220); };

  const over = (e) => { const g = e.target.closest('[data-spark]'); if (g && e.pointerType !== 'touch') { pinned = false; show(g); } };
  const out = (e) => { const g = e.target.closest('[data-spark]'); if (g && !g.contains(e.relatedTarget)) hide(); };
  const click = (e) => {
    const g = e.target.closest('[data-spark]');
    if (g) { pinned = true; show(g); return; }
    const o = e.target.closest('[data-open]');
    if (o) { onOpen?.(o.dataset.open); return; }
    if (!e.target.closest('[data-tip]')) { pinned = false; tip.hidden = true; svg.querySelectorAll('.a-spark.on').forEach((x) => x.classList.remove('on')); }
  };
  const tipIn = () => clearTimeout(hideT);
  wrap.addEventListener('pointerover', over);
  wrap.addEventListener('pointerout', out);
  wrap.addEventListener('click', click);
  tip.addEventListener('pointerenter', tipIn);
  tip.addEventListener('pointerleave', hide);
  return () => { clearTimeout(hideT); };
}
