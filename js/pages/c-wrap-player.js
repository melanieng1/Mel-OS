// Mel OS · Wrapped video player.
// A full-screen 9:16 story drawn on a <canvas> (1080×1920), with animated scenes, a soundtrack made in the browser
// (Web Audio, no audio files) and "Save video", which records the canvas and the music with MediaRecorder.
// Everything runs on the device. Cycle data is never part of it (see c-wrap-data.js).
import { lucide, toast } from '../ui.js';
import { fileUrl } from '../store.js';
import { MOOD_COLORS, DEFAULT_STICKER, stickerUrl } from './b-mood.js';
import { landPath, proj } from './d-world.js';
import { PLACE_ICON } from './d-rank.js';
import { CAT_ICON } from './c-util.js';

const W = 1080, H = 1920;
const FONT = 'Inter, "InterVariable", -apple-system, system-ui, sans-serif';
const INK = '#1C1C22', INK2 = '#4A4A52';
const RAMP = ['#E6E4EC', '#C9CFEE', '#A8B4E6', '#8E9BDB', '#7482CC', '#5A66B8'];
const HOLO = ['#C9BFF5', '#A8CBEE', '#F7C9A8', '#F4E6B8'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const CAT_LABEL = { restaurant: 'Restaurant', cafe: 'Café', bar: 'Bar', sightseeing: 'Sightseeing', stay: 'Stay', activity: 'Activity', shopping: 'Shopping' };

const PAL = {
  navy: { bg: ['#121530', '#262B5E'], blobs: ['#4F5BC4', '#9B7ACB', '#2F6FB5'], ink: '#FFFFFF', sub: 'rgba(255,255,255,.74)', dark: true },
  ivory: { bg: ['#F8F5EF', '#EEE7DC'], blobs: ['#D8E2F3', '#FCE1C4', '#E2DEF6'], ink: INK, sub: INK2 },
  apricot: { bg: ['#FCE7D0', '#F6CBB2'], blobs: ['#F2AE84', '#F8DCA6', '#EDA6C0'], ink: INK, sub: INK2 },
  sage: { bg: ['#E3F4ED', '#BCE2D2'], blobs: ['#86CDB3', '#D2E9A6', '#A8CBEE'], ink: INK, sub: INK2 },
  lilac: { bg: ['#ECE7FB', '#CFC7F3'], blobs: ['#B3A8EE', '#F3C3DA', '#A8CBEE'], ink: INK, sub: INK2 },
  rose: { bg: ['#FCE6EE', '#F1C0D3'], blobs: ['#EC9DBC', '#F8D0A8', '#C6B4F1'], ink: INK, sub: INK2 },
  sky: { bg: ['#E4EFFB', '#B9D4F2'], blobs: ['#88B5EA', '#B8AEEE', '#B5DDCF'], ink: INK, sub: INK2 },
  sun: { bg: ['#FEF2DA', '#F8DAB4'], blobs: ['#F5C27E', '#F9E3A8', '#F2B3A0'], ink: INK, sub: INK2 },
  peri: { bg: ['#E1E5F8', '#B4BDEC'], blobs: ['#8E9BDB', '#C3B5F5', '#9FD0E8'], ink: INK, sub: INK2 },
  holo: { bg: ['#E8E1FB', '#FBE2D0'], blobs: ['#C3B5F5', '#A8CBEE', '#F7C9A8', '#F4EDCB'], ink: INK, sub: INK2 },
};

/* ---------------- maths & drawing helpers ---------------- */
const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));
const prog = (t, a, b) => clamp((t - a) / (b - a));
const eOut = (p) => 1 - Math.pow(1 - p, 3);
const eInOut = (p) => (p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2);
const eBack = (p) => { const c1 = 1.70158, c3 = c1 + 1; return 1 + c3 * Math.pow(p - 1, 3) + c1 * Math.pow(p - 1, 2); };
const lerp = (a, b, p) => a + (b - a) * p;
const rnd = (seed) => { let s = seed >>> 0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); };
const fmt = (n) => Math.round(n || 0).toLocaleString('en-CA');
const money = (n) => `CA$${fmt(n)}`;
const short = (n) => (n >= 1e6 ? `${(n / 1e6).toFixed(1)}M` : n >= 1e4 ? `${Math.round(n / 1e3)}K` : fmt(n));

function setFont(g, size, w = 500) { g.font = `${w} ${size}px ${FONT}`; }
function txt(g, s, x, y, o = {}) {
  if (s == null || s === '') return;
  g.save();
  g.globalAlpha *= o.a ?? 1;
  setFont(g, o.size || 48, o.w || 500);
  g.fillStyle = o.color || INK; g.textAlign = o.align || 'center'; g.textBaseline = o.base || 'alphabetic';
  if ('letterSpacing' in g) g.letterSpacing = `${o.ls ?? (o.size >= 90 ? -o.size * 0.04 : o.size >= 50 ? -o.size * 0.02 : 0)}px`;
  if (o.glow) { g.shadowColor = o.glow; g.shadowBlur = o.glowBlur || 40; }
  g.fillText(s, x, y);
  g.restore();
}
function wrap(g, s, maxW, size, w) {
  setFont(g, size, w);
  const words = String(s).split(/\s+/); const lines = []; let cur = '';
  for (const wd of words) { const n = cur ? `${cur} ${wd}` : wd; if (g.measureText(n).width > maxW && cur) { lines.push(cur); cur = wd; } else cur = n; }
  if (cur) lines.push(cur);
  return lines;
}
/** Words rise into place one after another. */
function rise(g, s, x, y, t, t0, o = {}) {
  const size = o.size || 64, w = o.w || 600, lh = o.lh || size * 1.15;
  const lines = wrap(g, s, o.maxW || 900, size, w);
  let k = 0;
  lines.forEach((line, li) => {
    setFont(g, size, w);
    if ('letterSpacing' in g) g.letterSpacing = `${size >= 50 ? -size * 0.02 : 0}px`;
    const words = line.split(' ');
    const widths = words.map((wd) => g.measureText(wd).width); const space = g.measureText(' ').width;
    const total = widths.reduce((a, b) => a + b, 0) + space * (words.length - 1);
    let cx = (o.align === 'left' ? x : x - total / 2);
    words.forEach((wd, i) => {
      const p = eOut(prog(t, t0 + k * 0.07, t0 + k * 0.07 + 0.55)); k++;
      txt(g, wd, cx, y + li * lh + (1 - p) * 46, { ...o, size, w, align: 'left', a: (o.a ?? 1) * p });
      cx += widths[i] + space;
    });
  });
  return lines.length * lh;
}
/** One line that fits maxW, with an ellipsis if it doesn't. */
function fit(g, s, maxW, size, w) {
  setFont(g, size, w); if ('letterSpacing' in g) g.letterSpacing = '0px';
  s = String(s || ''); if (g.measureText(s).width <= maxW) return s;
  while (s.length > 1 && g.measureText(s + '…').width > maxW) s = s.slice(0, -1);
  return s.trimEnd() + '…';
}
function rr(g, x, y, w, h, r) { g.beginPath(); if (g.roundRect) g.roundRect(x, y, w, h, r); else { g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); } }
function holoFill(g, x, y, w, h, shift = 0) {
  const gr = g.createLinearGradient(x + Math.sin(shift) * 80, y, x + w, y + h);
  HOLO.forEach((c, i) => gr.addColorStop(i / (HOLO.length - 1), c));
  return gr;
}
function pill(g, s, x, y, o = {}) {
  const size = o.size || 40; setFont(g, size, o.w || 500);
  if ('letterSpacing' in g) g.letterSpacing = '0px';
  const iw = o.icon ? size * 1.1 + 14 : 0;
  const w = g.measureText(s).width + 64 + iw, h = size * 2;
  if (o.left) x += w / 2;
  g.save(); g.globalAlpha *= o.a ?? 1;
  g.shadowColor = 'rgba(122,110,92,.18)'; g.shadowBlur = 30; g.shadowOffsetY = 10;
  rr(g, x - w / 2, y - h / 2, w, h, h / 2); g.fillStyle = o.bg || 'rgba(255,255,255,.88)'; g.fill();
  g.restore();
  g.save(); g.globalAlpha *= o.a ?? 1;
  if (o.icon) g.drawImage(o.icon, x - w / 2 + 32, y - size * 0.55, size * 1.1, size * 1.1);
  g.restore();
  txt(g, s, x - w / 2 + 32 + iw, y + size * 0.36, { size, w: o.w || 500, align: 'left', color: o.color || INK, a: o.a ?? 1, ls: 0 });
}
function cover(g, img, x, y, w, h, zoom = 1) {
  const s = Math.max(w / img.width, h / img.height) * zoom;
  const iw = img.width * s, ih = img.height * s;
  g.drawImage(img, x + (w - iw) / 2, y + (h - ih) / 2, iw, ih);
}

/* ---------------- assets ---------------- */
function svgImage(svg) {
  return new Promise((resolve) => {
    const img = new Image();
    const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
    img.onload = () => { URL.revokeObjectURL(url); resolve(img); };
    img.onerror = () => { URL.revokeObjectURL(url); resolve(null); };
    img.src = url;
  });
}
const asSvg = (s, color) => String(s).replace('<svg ', `<svg xmlns="http://www.w3.org/2000/svg" style="color:${color}" `).replace(/currentColor/g, color);
async function loadPhoto(ref) {
  const src = await fileUrl(ref); // Storage photos → signed link
  if (!src) return null;
  return new Promise((resolve) => {
    const img = new Image();
    if (!/^data:|^blob:/.test(src)) img.crossOrigin = 'anonymous'; // photos that can't be shared with the canvas are skipped, so "Save video" always works
    img.onload = () => resolve(img); img.onerror = () => resolve(null);
    setTimeout(() => resolve(null), 6000);
    img.src = src;
  });
}
async function loadAssets(D) {
  const A = { icon: {}, sticker: {}, photo: [] };
  const want = [
    ['flame', INK], ['footprints', INK2], ['footprints', 'rgba(28,28,34,.5)'], ['dumbbell', INK], ['brain', INK], ['map-pin', INK], ['wallet', INK],
    ['notebook-pen', INK], ['square-check', INK], ['sparkles', INK], ['trophy', INK], ['plane', INK], ['camera', INK2],
    ...Object.values(PLACE_ICON).map((n) => [n, INK2]), ...Object.values(CAT_ICON).map((n) => [n, INK2]), ['map-pin', INK2], ['package', INK2],
  ];
  await Promise.all(want.map(async ([n, c]) => { A.icon[`${n}|${c}`] = await svgImage(asSvg(lucide(n, 96, 1.8), c)); }));
  // Mood stickers are image files; the year's top mood uses the sticker picked most often for it.
  await Promise.all(Object.keys(MOOD_COLORS).map(async (m) => { A.sticker[m] = await loadPhoto(stickerUrl(m === D.journal.topMood && D.journal.topSticker ? D.journal.topSticker : DEFAULT_STICKER[m])); }));
  A.photo = await Promise.all(D.moments.map((m) => (m.kind === 'photo' ? loadPhoto(m.src) : null)));
  A.land = new Path2D(landPath());
  const n = document.createElement('canvas'); n.width = n.height = 220;
  const ng = n.getContext('2d'); const id = ng.createImageData(220, 220);
  for (let i = 0; i < id.data.length; i += 4) { const v = 110 + Math.random() * 120; id.data[i] = id.data[i + 1] = id.data[i + 2] = v; id.data[i + 3] = 255; }
  ng.putImageData(id, 0, 0); A.grain = n;
  return A;
}
const ic = (A, n, c = INK) => A.icon[`${n}|${c}`] || A.icon[`${n}|${INK2}`] || null;

/* ---------------- background ---------------- */
function drawBg(g, pal, T, a = 1) {
  g.save(); g.globalAlpha = a;
  const lg = g.createLinearGradient(0, 0, W * 0.3, H); lg.addColorStop(0, pal.bg[0]); lg.addColorStop(1, pal.bg[1]);
  g.fillStyle = lg; g.fillRect(0, 0, W, H);
  pal.blobs.forEach((c, i) => {
    const x = W * (0.5 + 0.42 * Math.sin(T * 0.23 + i * 2.1)), y = H * (0.5 + 0.4 * Math.cos(T * 0.17 + i * 1.7));
    const r = 760 + 120 * Math.sin(T * 0.3 + i);
    const rg = g.createRadialGradient(x, y, 0, x, y, r); rg.addColorStop(0, c + 'D0'); rg.addColorStop(1, c + '00');
    g.fillStyle = rg; g.fillRect(0, 0, W, H);
  });
  g.restore();
}
function drawGrain(g, A, dark) {
  g.save(); g.globalAlpha = dark ? 0.07 : 0.09; g.globalCompositeOperation = 'overlay';
  g.fillStyle = g.createPattern(A.grain, 'repeat'); g.fillRect(0, 0, W, H); g.restore();
}

/* ---------------- scenes ---------------- */
function scenes(D) {
  const S = [];
  const year = String(D.year);

  // 1 · Intro
  S.push({ pal: 'navy', dur: 6.5, draw(g, t, c) {
    const r = rnd(7);
    for (let i = 0; i < 22; i++) { // drifting pearls
      const x = r() * W, sp = 30 + r() * 50, rad = 6 + r() * 22, y = H + 100 - ((c.T * sp + r() * H) % (H + 200));
      const pg = g.createRadialGradient(x - rad * 0.3, y - rad * 0.3, 0, x, y, rad);
      pg.addColorStop(0, 'rgba(255,255,255,.95)'); pg.addColorStop(0.6, 'rgba(201,191,245,.55)'); pg.addColorStop(1, 'rgba(168,203,238,0)');
      g.fillStyle = pg; g.beginPath(); g.arc(x, y, rad, 0, Math.PI * 2); g.fill();
    }
    txt(g, 'MEL OS · WRAPPED', W / 2, 640, { size: 34, w: 600, ls: 8, color: 'rgba(255,255,255,.75)', a: eOut(prog(t, 0.2, 1)) });
    setFont(g, 330, 600); if ('letterSpacing' in g) g.letterSpacing = '-14px';
    const widths = [...year].map((ch) => g.measureText(ch).width); const tot = widths.reduce((a, b) => a + b, 0) - 14 * 3;
    let x = W / 2 - tot / 2;
    [...year].forEach((ch, i) => {
      const p = prog(t, 0.6 + i * 0.18, 1.5 + i * 0.18);
      const y = 1010 - (1 - eBack(p)) * 260;
      g.save(); g.globalAlpha = clamp(p * 2);
      g.shadowColor = 'rgba(160,170,255,.55)'; g.shadowBlur = 60;
      setFont(g, 330, 600); g.textAlign = 'left'; g.fillStyle = holoFill(g, x, 700, widths[i], 330, c.T + i);
      g.fillText(ch, x, y); g.restore();
      x += widths[i] - 14;
    });
    rise(g, `Hi ${D.name}.`, W / 2, 1200, t, 2.4, { size: 68, w: 600, color: '#fff' });
    rise(g, D.isCurrent ? 'Here’s your year so far.' : 'Here’s your year, start to finish.', W / 2, 1290, t, 2.9, { size: 52, w: 500, color: 'rgba(255,255,255,.78)' });
  } });

  // 2 · Moments
  if (D.moments.length) S.push({ pal: 'ivory', dur: 8, draw(g, t, c) {
    rise(g, 'Your year in moments', W / 2, 300, t, 0.2, { size: 76 });
    const spots = [[310, 660, -7], [770, 630, 6], [300, 1070, 5], [780, 1050, -6], [330, 1480, -4], [770, 1470, 7]];
    D.moments.slice(0, 6).forEach((m, i) => {
      const p = prog(t, 0.6 + i * 0.5, 1.5 + i * 0.5); if (!p) return;
      const [cx, cy, rot] = spots[i]; const e = eBack(p);
      const x = lerp(i % 2 ? W + 300 : -300, cx, e), y = lerp(cy + 500, cy, eOut(p));
      g.save(); g.translate(x, y); g.rotate(((rot + (1 - e) * (i % 2 ? 30 : -30)) * Math.PI) / 180);
      const cw = 350, ch = 420, ph = 300;
      g.shadowColor = 'rgba(122,110,92,.28)'; g.shadowBlur = 50; g.shadowOffsetY = 18;
      rr(g, -cw / 2, -ch / 2, cw, ch, 18); g.fillStyle = '#fff'; g.fill(); g.shadowColor = 'transparent';
      g.save(); rr(g, -cw / 2 + 22, -ch / 2 + 22, cw - 44, ph, 10); g.clip();
      const img = c.A.photo[i];
      if (img) cover(g, img, -cw / 2 + 22, -ch / 2 + 22, cw - 44, ph, 1 + 0.08 * prog(t, 0.6 + i * 0.5, 8));
      else {
        g.fillStyle = holoFill(g, -cw / 2, -ch / 2, cw, ph, i); g.fillRect(-cw / 2, -ch / 2, cw, ph + 40);
        const im = m.kind === 'day' ? c.A.sticker[m.mood] : ic(c.A, PLACE_ICON[m.category] || 'map-pin', INK2);
        if (im) { const s = m.kind === 'day' ? 150 : 110; g.drawImage(im, -s / 2, -ch / 2 + 22 + ph / 2 - s / 2, s, s); }
      }
      g.restore();
      const cap = fit(g, m.caption, cw - 50, 32, 600);
      txt(g, cap, 0, ch / 2 - 56, { size: 32, w: 600, ls: 0 });
      if (m.sub) txt(g, fit(g, m.sub, cw - 50, 24, 400), 0, ch / 2 - 22, { size: 24, w: 400, color: INK2, ls: 0 });
      g.restore();
    });
    const bits = [D.journal.count && `${fmt(D.journal.count)} days written`, D.travel.places && `${D.travel.places} places`, D.travel.trips.length && `${D.travel.trips.length} ${D.travel.trips.length === 1 ? 'trip' : 'trips'}`].filter(Boolean).join(' · ');
    if (!D.photos.length) txt(g, 'Add photos in Journal or Travel and they’ll star here', W / 2, 1878, { size: 26, color: INK2, a: eOut(prog(t, 5, 6)) * 0.8, ls: 0 });
    pill(g, bits, W / 2, 1790, { size: 34, a: eOut(prog(t, 4.2, 5)) });
  } });

  // 3 · Habits heatmap
  if (D.habits.count) S.push({ pal: 'apricot', dur: 7, draw(g, t, c) {
    rise(g, 'You kept showing up', W / 2, 330, t, 0.2, { size: 76 });
    const jan1 = new Date(D.year, 0, 1).getDay(); const cell = 15, gap = 4, step = cell + gap;
    const x0 = (W - 53 * step + gap) / 2, y0 = 540; const sweep = eInOut(prog(t, 0.7, 3.2));
    D.habits.days.forEach((n, i) => {
      if (n < 0) return;
      const col = Math.floor((i + jan1) / 7), row = (i + jan1) % 7;
      if (col / 53 > sweep) return;
      const lvl = n === 0 ? 0 : 1 + Math.min(4, Math.floor((n / D.habits.dayMax) * 4.999));
      rr(g, x0 + col * step, y0 + row * step, cell, cell, 4); g.fillStyle = n === 0 ? 'rgba(28,28,34,.08)' : RAMP[lvl]; g.fill();
    });
    ['Jan', 'Apr', 'Jul', 'Oct'].forEach((m, i) => txt(g, m, x0 + i * 13.2 * step, y0 + 7 * step + 40, { size: 26, align: 'left', color: INK2, a: sweep, ls: 0 }));
    const cp = eOut(prog(t, 2.2, 4));
    txt(g, fmt(D.habits.done * cp), W / 2, 1110, { size: 210, w: 600, a: clamp(cp * 3) });
    txt(g, 'habit check-ins', W / 2, 1200, { size: 56, a: clamp(cp * 3) });
    if (D.habits.best) pill(g, `Best streak: ${D.habits.best.n} days of ${D.habits.best.name}`, W / 2, 1420, { size: 38, icon: ic(c.A, 'flame'), a: eOut(prog(t, 3.8, 4.6)) });
  } });

  // 4 · Most consistent habit
  if (D.habits.top) S.push({ pal: 'sage', dur: 6.5, draw(g, t) {
    txt(g, 'YOUR MOST CONSISTENT HABIT', W / 2, 380, { size: 32, w: 600, ls: 6, color: INK2, a: eOut(prog(t, 0.2, 0.9)) });
    const p = eInOut(prog(t, 0.6, 2.8)) * D.habits.top.rate; const cx = W / 2, cy = 880, R = 300;
    g.save(); g.lineCap = 'round'; g.lineWidth = 50;
    g.strokeStyle = 'rgba(28,28,34,.08)'; g.beginPath(); g.arc(cx, cy, R, 0, Math.PI * 2); g.stroke();
    const sg = g.createLinearGradient(cx - R, cy - R, cx + R, cy + R); sg.addColorStop(0, '#7482CC'); sg.addColorStop(1, '#6FB7A0');
    g.strokeStyle = sg; g.beginPath(); g.arc(cx, cy, R, -Math.PI / 2, -Math.PI / 2 + p * Math.PI * 2); if (p > 0.001) g.stroke(); g.restore();
    txt(g, `${Math.round(p * 100)}%`, cx, cy + 60, { size: 180, w: 600 });
    rise(g, D.habits.top.name, W / 2, 1370, t, 2.4, { size: 92 });
    txt(g, `About ${(D.habits.top.rate * 7).toFixed(1)} days a week, all year`, W / 2, 1480, { size: 46, color: INK2, a: eOut(prog(t, 3, 3.8)) });
  } });

  // 5 · Mood
  if (D.journal.count) S.push({ pal: 'lilac', dur: 7, draw(g, t, c) {
    rise(g, 'How it felt', W / 2, 300, t, 0.2, { size: 80 });
    const dx = 28, x0 = (W - 31 * dx) / 2 + dx / 2 + 20, y0 = 440, dy = 34;
    for (let m = 0; m < 12; m++) {
      const rp = prog(t, 0.6 + m * 0.12, 1.1 + m * 0.12); if (!rp) continue;
      txt(g, MONTHS[m][0], x0 - 46, y0 + m * dy + 9, { size: 24, color: INK2, a: rp, ls: 0 });
      const dim = new Date(D.year, m + 1, 0).getDate();
      for (let d = 1; d <= dim; d++) {
        const key = `${D.year}-${String(m + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
        const mood = D.journal.moodByDay.get(key); const s = eBack(clamp(rp * 1.4 - d / 60));
        g.beginPath(); g.arc(x0 + (d - 1) * dx, y0 + m * dy, 11 * s, 0, Math.PI * 2);
        g.fillStyle = mood ? MOOD_COLORS[mood] : 'rgba(28,28,34,.07)'; g.fill();
      }
    }
    if (D.journal.topMood) {
      const sp = prog(t, 2.6, 3.4); const im = c.A.sticker[D.journal.topMood];
      if (im && sp) { const s = 280 * eBack(sp); g.drawImage(im, W / 2 - s / 2, 1170 - s / 2 + Math.sin(c.T * 2) * 10, s, s); }
      rise(g, `Mostly ${D.journal.topMoodName}`, W / 2, 1450, t, 3.1, { size: 84 });
      txt(g, `${D.journal.topMoodDays} days, across ${fmt(D.journal.count)} journal entries`, W / 2, 1540, { size: 44, color: INK2, a: eOut(prog(t, 3.6, 4.3)) });
    }
  } });

  // 5b · Your people
  if (D.people?.top.length) S.push({ pal: 'apricot', dur: 7, draw(g, t, c) {
    rise(g, 'Your people', W / 2, 330, t, 0.2, { size: 84, w: 600 });
    rise(g, `${fmt(D.people.count)} ${D.people.count === 1 ? 'person' : 'people'} came up ${fmt(D.people.mentions)} times`, W / 2, 420, t, 0.6, { size: 40, w: 500, color: INK2 });
    D.people.top.slice(0, 4).forEach((p, i) => {
      const a = eOut(prog(t, 1 + i * 0.45, 1.8 + i * 0.45)); const y = 610 + i * 270, x = 150;
      g.save(); g.globalAlpha *= a; g.translate((1 - a) * 60, 0);
      g.shadowColor = 'rgba(122,110,92,.18)'; g.shadowBlur = 40; g.shadowOffsetY = 14;
      rr(g, x - 40, y - 20, W - 2 * x + 80, 220, 48); g.fillStyle = 'rgba(255,255,255,.82)'; g.fill(); g.shadowColor = 'transparent';
      g.beginPath(); g.arc(x + 90, y + 90, 80, 0, Math.PI * 2); g.fillStyle = holoFill(g, x + 10, y + 10, 160, 160, i + c.T * 0.3); g.fill();
      g.restore();
      const initials = p.name.split(/\s+/).map((w) => w[0]).join('').slice(0, 2).toUpperCase();
      txt(g, initials, x + 90 + (1 - a) * 60, y + 112, { size: 64, w: 600, a });
      txt(g, i === 0 ? `#1 · ${p.name}` : p.name, x + 210 + (1 - a) * 60, y + 82, { size: 58, w: 600, align: 'left', a });
      txt(g, `${p.n} ${p.n === 1 ? 'mention' : 'mentions'}${p.circle ? ' · ' + p.circle : ''}`, x + 212 + (1 - a) * 60, y + 145, { size: 36, align: 'left', color: INK2, a, ls: 0 });
    });
  } });

  // 6 · Map
  if (D.travel.places) S.push({ pal: 'navy', dur: 8, draw(g, t, c) {
    txt(g, 'WHERE YOU WENT', W / 2, 330, { size: 32, w: 600, ls: 6, color: 'rgba(255,255,255,.7)', a: eOut(prog(t, 0.2, 0.9)) });
    const s = 1000 / 720, ox = 40, oy = 560;
    g.save(); g.translate(ox, oy); g.scale(s, s);
    g.globalAlpha = eOut(prog(t, 0.2, 1.2));
    g.fillStyle = 'rgba(255,255,255,.12)'; g.fill(c.A.land, 'evenodd');
    g.lineWidth = 0.8; g.strokeStyle = 'rgba(255,255,255,.2)'; g.stroke(c.A.land);
    g.restore();
    const pt = (lat, lng) => { const [x, y] = proj(lng, lat); return [ox + x * s, oy + y * s]; };
    // flight lines between cities, in the order first visited
    const R = D.travel.route; const lp = prog(t, 1.4, 4.2) * Math.max(1, R.length - 1);
    g.save(); g.lineWidth = 4; g.lineCap = 'round'; g.strokeStyle = 'rgba(214,206,255,.85)'; g.shadowColor = 'rgba(160,170,255,.8)'; g.shadowBlur = 16;
    for (let i = 0; i < R.length - 1; i++) {
      const f = clamp(lp - i); if (!f) break;
      const [ax, ay] = pt(R[i].lat, R[i].lng), [bx, by] = pt(R[i + 1].lat, R[i + 1].lng);
      const mx = (ax + bx) / 2, my = (ay + by) / 2 - Math.hypot(bx - ax, by - ay) * 0.35;
      g.beginPath(); g.moveTo(ax, ay);
      for (let k = 1; k <= 30 * f; k++) { const u = k / 30; g.lineTo((1 - u) * (1 - u) * ax + 2 * (1 - u) * u * mx + u * u * bx, (1 - u) * (1 - u) * ay + 2 * (1 - u) * u * my + u * u * by); }
      g.stroke();
    }
    g.restore();
    D.travel.pins.forEach((p, i) => {
      const a = prog(t, 0.9 + (i % 12) * 0.06, 1.4 + (i % 12) * 0.06); if (!a) return;
      const [x, y] = pt(p.lat, p.lng); const pulse = 1 + 0.35 * Math.sin(c.T * 3 + i);
      const rg = g.createRadialGradient(x, y, 0, x, y, 26 * pulse); rg.addColorStop(0, 'rgba(255,255,255,.95)'); rg.addColorStop(0.3, 'rgba(190,180,255,.7)'); rg.addColorStop(1, 'rgba(142,155,219,0)');
      g.save(); g.globalAlpha = a; g.fillStyle = rg; g.beginPath(); g.arc(x, y, 26 * pulse, 0, Math.PI * 2); g.fill(); g.restore();
    });
    const cp = eOut(prog(t, 2.8, 4.6)); const cols = [[D.travel.places, D.travel.places === 1 ? 'place' : 'places'], [D.travel.cities, D.travel.cities === 1 ? 'city' : 'cities'], [D.travel.countries, D.travel.countries === 1 ? 'country' : 'countries']];
    cols.forEach(([n, l], i) => { const x = W / 2 + (i - 1) * 320; txt(g, fmt(n * cp), x, 1260, { size: 150, w: 600, color: '#fff', a: clamp(cp * 3) }); txt(g, l, x, 1330, { size: 40, color: 'rgba(255,255,255,.75)', a: clamp(cp * 3) }); });
    if (D.travel.trips.length) pill(g, `${D.travel.trips.length === 1 ? 'Trip' : 'Trips'}: ${D.travel.trips.map((n) => n.split(' · ')[0]).join(' + ')}`, W / 2, 1520, { size: 36, icon: ic(c.A, 'plane'), a: eOut(prog(t, 4.6, 5.4)) });
  } });

  // 7 · Top spots
  if (D.travel.top.length) S.push({ pal: 'rose', dur: 7.5, draw(g, t, c) {
    rise(g, 'Your top spots', W / 2, 330, t, 0.2, { size: 82 });
    D.travel.top.forEach((p, i) => {
      const a = eOut(prog(t, 0.8 + i * 0.35, 1.6 + i * 0.35)); if (!a) return;
      const y = 520 + i * 250, dx = (1 - a) * 320;
      g.save(); g.globalAlpha = a; g.translate(dx, 0);
      if (i === 0) { g.shadowColor = 'rgba(122,110,92,.2)'; g.shadowBlur = 40; rr(g, 60, y - 20, W - 120, 210, 36); g.fillStyle = 'rgba(255,255,255,.82)'; g.fill(); g.shadowColor = 'transparent'; }
      else { rr(g, 60, y - 20, W - 120, 210, 36); g.fillStyle = 'rgba(255,255,255,.4)'; g.fill(); }
      txt(g, String(i + 1), 150, y + 125, { size: 120, w: 600, color: i === 0 ? '#B25A80' : INK2 });
      const nm = wrap(g, p.name, 520, 50, 600)[0];
      txt(g, nm, 250, y + 80, { size: 50, w: 600, align: 'left' });
      const im = ic(c.A, PLACE_ICON[p.category] || 'map-pin', INK2); if (im) g.drawImage(im, 250, y + 112, 38, 38);
      txt(g, [p.city, CAT_LABEL[p.category]].filter(Boolean).join(' · '), 300, y + 143, { size: 34, align: 'left', color: INK2, ls: 0 });
      g.beginPath(); g.arc(930, y + 85, 70, 0, Math.PI * 2); g.fillStyle = i === 0 ? holoFill(g, 860, y, 140, 140, c.T) : '#fff'; g.fill();
      txt(g, p.score.toFixed(1), 930, y + 102, { size: 48, w: 600 });
      g.restore();
    });
  } });

  // 8 · Money
  if (D.money.spent) S.push({ pal: 'sky', dur: 7, draw(g, t, c) {
    txt(g, 'YOU SPENT', W / 2, 360, { size: 32, w: 600, ls: 6, color: INK2, a: eOut(prog(t, 0.2, 0.9)) });
    const cp = eOut(prog(t, 0.4, 2.2));
    txt(g, money(D.money.spent * cp), W / 2, 560, { size: 160, w: 600 });
    const rows = D.money.byCat.slice(0, 6); const max = rows[0]?.v || 1;
    rows.forEach((r, i) => {
      const y = 720 + i * 150; const p = eOut(prog(t, 1.4 + i * 0.15, 2.6 + i * 0.15)); if (!p) return;
      const im = ic(c.A, CAT_ICON[r.c] || 'package', INK2); g.save(); g.globalAlpha = p; if (im) g.drawImage(im, 100, y - 34, 40, 40); g.restore();
      txt(g, r.c, 156, y, { size: 38, align: 'left', a: p, ls: 0 });
      const bw = Math.max(24, (r.v / max) * 880) * p;
      rr(g, 100, y + 24, bw, 46, 23); const bg = g.createLinearGradient(100, 0, 980, 0); bg.addColorStop(0, '#7482CC'); bg.addColorStop(1, '#A8CBEE'); g.fillStyle = bg; g.fill();
      txt(g, money(r.v), 980, y, { size: 36, align: 'right', color: INK2, a: p, ls: 0 });
    });
    if (D.money.fun) rise(g, `Most of the fun went to ${D.money.fun.c}`, W / 2, 1700, t, 3.8, { size: 52 });
  } });

  // 9 · Steps
  if (D.steps.total) S.push({ pal: 'sun', dur: 6.5, draw(g, t, c) {
    const fp = ic(c.A, 'footprints', 'rgba(28,28,34,.5)');
    for (let i = 0; i < 16; i++) {
      const a = prog(t, 0.2 + i * 0.16, 0.5 + i * 0.16) * (1 - prog(t, 3.2 + i * 0.1, 4.5 + i * 0.1) * 0.6); if (!a || !fp) continue;
      const x = 70 + i * 60, y = 1800 - (i % 2) * 56 - Math.sin(i / 3) * 60;
      g.save(); g.globalAlpha = a * 0.55; g.translate(x, y); g.rotate(1.35); g.drawImage(fp, -40, -40, 80, 80); g.restore();
    }
    const cp = eOut(prog(t, 0.3, 2.4));
    txt(g, fmt(D.steps.total * cp), W / 2, 900, { size: 170, w: 600 });
    txt(g, 'steps walked', W / 2, 990, { size: 58 });
    rise(g, `About ${fmt(D.steps.km)} km on foot`, W / 2, 1230, t, 2.6, { size: 64 });
    if (D.steps.marathons >= 1) txt(g, `That’s ${D.steps.marathons >= 10 ? Math.round(D.steps.marathons) : D.steps.marathons.toFixed(1)} marathons`, W / 2, 1320, { size: 46, color: INK2, a: eOut(prog(t, 3.2, 4)) });
    if (D.steps.bestDay) pill(g, `Biggest day: ${fmt(D.steps.bestDay.steps)} steps`, W / 2, 1480, { size: 36, icon: ic(c.A, 'footprints', INK2), a: eOut(prog(t, 3.8, 4.6)) });
  } });

  // 10 · Workouts
  if (D.workouts.count) S.push({ pal: 'peri', dur: 7, draw(g, t, c) {
    const cp = eOut(prog(t, 0.2, 1.8));
    txt(g, fmt(D.workouts.count * cp), W / 2, 470, { size: 190, w: 600 });
    txt(g, 'workouts logged', W / 2, 560, { size: 56 });
    txt(g, `${fmt(D.workouts.hours)} hours moving`, W / 2, 640, { size: 42, color: INK2, a: eOut(prog(t, 1, 1.8)) });
    const mx = Math.max(1, ...D.workouts.byMonth); const top = D.workouts.byMonth.indexOf(mx);
    D.workouts.byMonth.forEach((n, m) => {
      const p = eBack(prog(t, 1.2 + m * 0.08, 2.1 + m * 0.08)); const h = Math.max(10, (n / mx) * 520) * p;
      const x = 110 + m * 74, base = 1330;
      rr(g, x, base - h, 54, h, 16); g.fillStyle = m === top ? '#5A66B8' : 'rgba(255,255,255,.85)'; g.fill();
      txt(g, MONTHS[m][0], x + 27, base + 46, { size: 28, color: INK2, a: clamp(p), ls: 0 });
      if (m === top && p > 0.9) txt(g, String(n), x + 27, base - h - 18, { size: 34, w: 600, ls: 0 });
    });
    const parts = [D.workouts.runKm && `${D.workouts.runKm.toFixed(0)} km run`, D.workouts.longestKm && `longest run ${D.workouts.longestKm.toFixed(1)} km`].filter(Boolean).join(' · ');
    if (parts) rise(g, parts, W / 2, 1500, t, 3.4, { size: 46, w: 500 });
    if (D.workouts.topKind) txt(g, `${MONTHS[top]} was your strongest month`, W / 2, 1580, { size: 40, color: INK2, a: eOut(prog(t, 4, 4.8)) });
  } });

  // 11 · Thoughts
  if (D.thoughts.count) S.push({ pal: 'navy', dur: 6.5, draw(g, t, c) {
    const cx = W / 2, cy = 760; const r = rnd(11); const n = Math.min(60, D.thoughts.count);
    const hub = 90 + 18 * Math.sin(c.T * 2) + 40 * eOut(prog(t, 0.5, 3));
    const hg = g.createRadialGradient(cx, cy, 0, cx, cy, hub * 2.4); hg.addColorStop(0, 'rgba(255,255,255,.95)'); hg.addColorStop(0.25, 'rgba(190,180,255,.75)'); hg.addColorStop(1, 'rgba(142,155,219,0)');
    g.fillStyle = hg; g.beginPath(); g.arc(cx, cy, hub * 2.4, 0, Math.PI * 2); g.fill();
    for (let i = 0; i < n; i++) {
      const ang = r() * Math.PI * 2, dist = 520 + r() * 360, t0 = 0.3 + r() * 2.6; const p = eInOut(prog(t, t0, t0 + 1.1));
      if (p <= 0 || p >= 1) continue;
      const sx = cx + Math.cos(ang) * dist, sy = cy + Math.sin(ang) * dist; const x = lerp(sx, cx, p), y = lerp(sy, cy, p) - Math.sin(p * Math.PI) * 80;
      g.save(); g.strokeStyle = 'rgba(214,206,255,.5)'; g.lineWidth = 2; g.beginPath(); g.moveTo(lerp(sx, cx, Math.max(0, p - 0.2)), lerp(sy, cy, Math.max(0, p - 0.2))); g.lineTo(x, y); g.stroke();
      g.fillStyle = '#fff'; g.shadowColor = '#B9B0FF'; g.shadowBlur = 20; g.beginPath(); g.arc(x, y, 7, 0, Math.PI * 2); g.fill(); g.restore();
    }
    const cp = eOut(prog(t, 1, 3));
    txt(g, fmt(D.thoughts.count * cp), W / 2, 1290, { size: 170, w: 600, color: '#fff' });
    txt(g, 'thoughts captured', W / 2, 1375, { size: 56, color: '#fff' });
    if (D.thoughts.topType) txt(g, `Mostly ${D.thoughts.topType}`, W / 2, 1470, { size: 44, color: 'rgba(255,255,255,.78)', a: eOut(prog(t, 2.8, 3.5)) });
    if (D.todos.done) rise(g, `and ${fmt(D.todos.done)} ${D.todos.done === 1 ? 'to-do' : 'to-dos'} crossed off`, W / 2, 1560, t, 3.4, { size: 46, w: 500, color: 'rgba(255,255,255,.9)' });
  } });

  // 12 · Era
  S.push({ pal: 'holo', dur: 7, draw(g, t, c) {
    txt(g, `YOUR ${year} ERA`, W / 2, 720, { size: 36, w: 600, ls: 8, color: INK2, a: eOut(prog(t, 0.3, 1)) });
    for (let i = 0; i < 3; i++) { // bursts
      const p = prog(t, 1 + i * 0.25, 3 + i * 0.25); if (!p || p >= 1) continue;
      g.save(); g.globalAlpha = (1 - p) * 0.7; g.strokeStyle = '#fff'; g.lineWidth = 6; g.beginPath(); g.arc(W / 2, 900, 120 + p * 640, 0, Math.PI * 2); g.stroke(); g.restore();
    }
    const lines = wrap(g, D.era.title, 960, 140, 600);
    lines.forEach((ln, li) => {
      const p = eBack(prog(t, 1 + li * 0.2, 1.8 + li * 0.2));
      g.save(); g.globalAlpha = clamp(p); g.translate(W / 2, 950 + li * 150); g.scale(0.6 + 0.4 * p, 0.6 + 0.4 * p);
      txt(g, ln, 0, 0, { size: 140, w: 600, glow: 'rgba(255,255,255,.9)', glowBlur: 30 });
      g.restore();
    });
    rise(g, D.era.why, W / 2, 1160 + (lines.length - 1) * 150, t, 2.6, { size: 50, w: 500, color: INK2 });
  } });

  // 13 · Summary card
  S.push({ pal: 'ivory', dur: 10, end: true, draw(g, t, c) {
    const a = eOut(prog(t, 0.1, 0.9)); const x = 80, y = 200, w = W - 160, h = 1440;
    g.save(); g.globalAlpha = a; g.translate(0, (1 - a) * 80);
    g.shadowColor = 'rgba(122,110,92,.22)'; g.shadowBlur = 60; g.shadowOffsetY = 24; rr(g, x, y, w, h, 56); g.fillStyle = 'rgba(255,255,255,.86)'; g.fill(); g.shadowColor = 'transparent';
    g.save(); rr(g, x, y, w, 330, 56); g.clip(); g.fillStyle = holoFill(g, x, y, w, 330, c.T * 0.5); g.fillRect(x, y, w, 330); g.restore();
    txt(g, 'MEL OS WRAPPED', x + 70, y + 90, { size: 28, w: 600, ls: 6, align: 'left', color: INK2 });
    txt(g, `${D.name}’s ${year}`, x + 70, y + 190, { size: 88, w: 600, align: 'left' });
    pill(g, D.era.title, x + 70, y + 262, { size: 28, w: 600, icon: ic(c.A, 'sparkles'), left: true });
    const stats = [
      ['flame', fmt(D.habits.done), 'habit check-ins'], ['notebook-pen', fmt(D.journal.count), 'journal entries'],
      ['map-pin', fmt(D.travel.places), 'places'], ['footprints', short(D.steps.total), 'steps'],
      ['dumbbell', fmt(D.workouts.count), 'workouts'], ['brain', fmt(D.thoughts.count), 'thoughts'],
    ];
    stats.forEach(([icn, n, l], i) => {
      const p = eOut(prog(t, 0.6 + i * 0.12, 1.3 + i * 0.12)); const cx = x + 70 + (i % 2) * (w / 2), cy = y + 420 + Math.floor(i / 2) * 225;
      g.save(); g.globalAlpha *= p; rr(g, cx, cy, 84, 84, 26); g.fillStyle = holoFill(g, cx, cy, 84, 84, i); g.fill();
      const im = ic(c.A, icn === 'footprints' ? 'footprints' : icn, icn === 'footprints' ? INK2 : INK); if (im) g.drawImage(im, cx + 20, cy + 20, 44, 44); g.restore();
      txt(g, n, cx + 110, cy + 54, { size: 64, w: 600, align: 'left', a: p });
      txt(g, l, cx + 112, cy + 100, { size: 30, align: 'left', color: INK2, a: p, ls: 0 });
    });
    const by = y + 1110; const p2 = eOut(prog(t, 1.6, 2.4));
    g.save(); g.globalAlpha *= p2; g.strokeStyle = 'rgba(28,28,34,.08)'; g.lineWidth = 2; g.beginPath(); g.moveTo(x + 70, by - 40); g.lineTo(x + w - 70, by - 40); g.stroke(); g.restore();
    if (D.travel.top[0]) { txt(g, 'Top spot', x + 70, by + 20, { size: 30, align: 'left', color: INK2, a: p2, ls: 0 }); txt(g, wrap(g, D.travel.top[0].name, 420, 46, 600)[0], x + 70, by + 80, { size: 46, w: 600, align: 'left', a: p2 }); txt(g, `${D.travel.top[0].score.toFixed(1)} · ${D.travel.top[0].city || ''}`, x + 70, by + 130, { size: 32, align: 'left', color: INK2, a: p2, ls: 0 }); }
    if (D.journal.topMood) {
      const im = c.A.sticker[D.journal.topMood]; if (im) g.drawImage(im, x + w - 70 - 130, by - 10, 130, 130);
      txt(g, 'Mostly', x + w - 230, by + 20, { size: 30, align: 'right', color: INK2, a: p2, ls: 0 }); txt(g, D.journal.topMoodName, x + w - 230, by + 80, { size: 46, w: 600, align: 'right', a: p2 });
      if (D.money.spent) txt(g, `${money(D.money.spent)} spent`, x + w - 230, by + 130, { size: 32, align: 'right', color: INK2, a: p2, ls: 0 });
    }
    g.restore();
    txt(g, 'Made with Mel OS', W / 2, 1760, { size: 30, color: INK2, a: eOut(prog(t, 2.4, 3.2)), ls: 1 });
  } });
  let at = 0; for (const s of S) { s.start = at; at += s.dur; }
  return S;
}

/* ---------------- soundtrack (Web Audio, made on the fly) ---------------- */
function soundtrack() {
  const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return null;
  const ac = new AC();
  const master = ac.createGain(); master.gain.value = 0.0001;
  const speakers = ac.createGain(); speakers.gain.value = 1;
  const rec = ac.createMediaStreamDestination ? ac.createMediaStreamDestination() : null;
  master.connect(speakers); speakers.connect(ac.destination); if (rec) master.connect(rec);
  const delay = ac.createDelay(); delay.delayTime.value = 0.36; const fb = ac.createGain(); fb.gain.value = 0.32; const wet = ac.createGain(); wet.gain.value = 0.35;
  delay.connect(fb); fb.connect(delay); delay.connect(wet); wet.connect(master);
  const noise = ac.createBuffer(1, ac.sampleRate * 0.5, ac.sampleRate); const nd = noise.getChannelData(0); for (let i = 0; i < nd.length; i++) nd[i] = Math.random() * 2 - 1;
  const hz = (m) => 440 * Math.pow(2, (m - 69) / 12);
  const CH = [[53, 57, 60, 64], [52, 55, 59, 62], [50, 53, 57, 60], [48, 52, 55, 59]]; // Fmaj7 Em7 Dm7 Cmaj7
  const beat = 60 / 100;
  const env = (gn, t, a, peak, d) => { gn.gain.setValueAtTime(0.0001, t); gn.gain.exponentialRampToValueAtTime(peak, t + a); gn.gain.exponentialRampToValueAtTime(0.0001, t + a + d); };
  function pad(ch, t) {
    const lp = ac.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 1100; const gn = ac.createGain(); lp.connect(gn); gn.connect(master);
    gn.gain.setValueAtTime(0.0001, t); gn.gain.exponentialRampToValueAtTime(0.05, t + 0.5); gn.gain.setValueAtTime(0.05, t + beat * 3.4); gn.gain.exponentialRampToValueAtTime(0.0001, t + beat * 4.4);
    for (const m of ch) for (const det of [-8, 8]) { const o = ac.createOscillator(); o.type = 'sawtooth'; o.frequency.value = hz(m); o.detune.value = det; o.connect(lp); o.start(t); o.stop(t + beat * 4.5); }
  }
  function pluck(m, t, v = 0.09) { const o = ac.createOscillator(); o.type = 'triangle'; o.frequency.value = hz(m); const gn = ac.createGain(); env(gn, t, 0.005, v, 0.38); o.connect(gn); gn.connect(master); gn.connect(delay); o.start(t); o.stop(t + 0.5); }
  function bass(m, t) { const o = ac.createOscillator(); o.type = 'sine'; o.frequency.value = hz(m); const gn = ac.createGain(); env(gn, t, 0.01, 0.22, 0.5); o.connect(gn); gn.connect(master); o.start(t); o.stop(t + 0.6); }
  function kick(t) { const o = ac.createOscillator(); o.frequency.setValueAtTime(140, t); o.frequency.exponentialRampToValueAtTime(42, t + 0.14); const gn = ac.createGain(); env(gn, t, 0.003, 0.5, 0.28); o.connect(gn); gn.connect(master); o.start(t); o.stop(t + 0.35); }
  function hiss(t, f, v, d, type = 'highpass') { const s = ac.createBufferSource(); s.buffer = noise; const fl = ac.createBiquadFilter(); fl.type = type; fl.frequency.value = f; const gn = ac.createGain(); env(gn, t, 0.002, v, d); s.connect(fl); fl.connect(gn); gn.connect(master); s.start(t); s.stop(t + d + 0.05); }
  let step = 0, next = 0, timer = null;
  const ARP = [0, 1, 2, 3, 2, 1, 2, 3];
  function schedule(i, t) {
    const bar = Math.floor(i / 8), ch = CH[bar % 4], e = i % 8;
    if (e === 0) { pad(ch, t); }
    if (e === 0 || e === 3 || e === 6) bass(ch[0] - 12, t);
    pluck(ch[ARP[e]] + 12 + (bar % 8 >= 4 && e % 2 ? 12 : 0), t, bar < 1 ? 0.05 : 0.085);
    if (bar >= 2 && (e === 0 || e === 4)) kick(t);
    if (bar >= 4 && e % 2 === 1) hiss(t, 7000, 0.04, 0.05);
    if (bar >= 6 && (e === 2 || e === 6)) hiss(t, 1800, 0.1, 0.16, 'bandpass');
  }
  return {
    ac, rec,
    start() { if (timer) return; ac.resume?.(); next = ac.currentTime + 0.08; master.gain.cancelScheduledValues(ac.currentTime); master.gain.setValueAtTime(0.0001, ac.currentTime); master.gain.exponentialRampToValueAtTime(0.55, ac.currentTime + 1.2);
      timer = setInterval(() => { while (next < ac.currentTime + 0.15) { schedule(step++, next); next += beat / 2; } }, 25); },
    restart() { step = 0; this.stopNow(); this.start(); },
    stopNow() { clearInterval(timer); timer = null; master.gain.cancelScheduledValues(ac.currentTime); master.gain.setValueAtTime(0.0001, ac.currentTime); },
    fadeOut(sec = 2) { master.gain.cancelScheduledValues(ac.currentTime); master.gain.setValueAtTime(Math.max(0.0001, master.gain.value), ac.currentTime); master.gain.exponentialRampToValueAtTime(0.0001, ac.currentTime + sec); setTimeout(() => { clearInterval(timer); timer = null; }, sec * 1000); },
    pause() { return ac.suspend(); }, resume() { return ac.resume(); },
    mute(m) { speakers.gain.value = m ? 0 : 1; },
    close() { clearInterval(timer); ac.close().catch(() => {}); },
  };
}

/* ---------------- player ---------------- */
let open = null;
export async function openWrapped(D, { record = false } = {}) {
  if (open) return;
  const ov = document.createElement('div'); ov.className = 'wp'; ov.setAttribute('role', 'dialog'); ov.setAttribute('aria-label', `${D.year} Wrapped`);
  ov.innerHTML = `<div class="wp-stage"><canvas width="${W}" height="${H}" aria-hidden="true"></canvas>
    <div class="wp-bars"></div>
    <div class="wp-top">
      <button type="button" class="wp-btn" data-wp="pause" aria-label="Pause">${lucide('pause', 18)}</button>
      <button type="button" class="wp-btn" data-wp="mute" aria-label="Mute">${lucide('volume-2', 18)}</button>
      <button type="button" class="wp-btn" data-wp="close" aria-label="Close">${lucide('x', 18)}</button>
    </div>
    <div class="wp-rec" hidden><i></i><span>Recording</span></div>
    <div class="wp-end" hidden>
      <button type="button" class="btn" data-wp="replay">${lucide('rotate-ccw', 15)} Replay</button>
      <button type="button" class="btn btn-primary" data-wp="save">${lucide('download', 15)} Save video</button>
    </div>
    <div class="wp-loading">Getting your year ready…</div>
  </div>`;
  document.body.appendChild(ov); document.body.classList.add('wp-open');
  const stage = ov.querySelector('.wp-stage'), cv = ov.querySelector('canvas'), g = cv.getContext('2d');
  const bars = ov.querySelector('.wp-bars'), endBox = ov.querySelector('.wp-end'), recBox = ov.querySelector('.wp-rec');
  const lastFocus = document.activeElement;
  open = { ov };

  try { await document.fonts?.load(`600 100px Inter`); await document.fonts?.load(`500 50px Inter`); } catch {}
  const A = await loadAssets(D);
  const S = scenes(D); const total = S[S.length - 1].start + S[S.length - 1].dur;
  bars.innerHTML = S.map(() => '<span><i></i></span>').join('');
  const fills = [...bars.querySelectorAll('i')];
  ov.querySelector('.wp-loading').remove();

  const music = soundtrack();
  let el = 0, playing = true, last = performance.now(), raf = 0, muted = false, recorder = null, chunks = [], ended = false;
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;

  const sceneAt = (x) => { let i = S.length - 1; while (i > 0 && S[i].start > x) i--; return i; };
  function frame(now) {
    const dt = Math.min(0.1, (now - last) / 1000); last = now;
    if (playing) el = Math.min(total, el + dt);
    const i = sceneAt(el); const s = S[i]; const t = el - s.start; const T = reduced ? 0 : el;
    const c = { A, T };
    drawBg(g, PAL[s.pal], T);
    const fadeIn = clamp(t / 0.45);
    if (i > 0 && fadeIn < 1) { // cross-fade from the previous scene
      const p = S[i - 1];
      g.save(); g.globalAlpha = 1 - fadeIn; drawBg(g, PAL[p.pal], T); p.draw(g, p.dur, { ...c }); g.restore();
      g.save(); g.globalAlpha = fadeIn; drawBg(g, PAL[s.pal], T); g.restore();
    }
    g.save(); g.globalAlpha = fadeIn; s.draw(g, t, c); g.restore();
    drawGrain(g, A, PAL[s.pal].dark);
    fills.forEach((f, k) => { f.style.width = `${k < i ? 100 : k > i ? 0 : Math.min(100, (t / s.dur) * 100)}%`; });
    stage.classList.toggle('wp-dark', !!PAL[s.pal].dark);
    if (el >= total && !ended) finish();
    raf = requestAnimationFrame(frame);
  }
  function finish() {
    ended = true; playing = false; music?.fadeOut(2.5);
    if (recorder) { setTimeout(() => recorder.state !== 'inactive' && recorder.stop(), 600); }
    else endBox.hidden = false;
  }
  function setPlaying(p) {
    playing = p; if (p) { music?.resume(); } else music?.pause();
    ov.querySelector('[data-wp="pause"]').innerHTML = lucide(p ? 'pause' : 'play', 18);
    ov.querySelector('[data-wp="pause"]').setAttribute('aria-label', p ? 'Pause' : 'Play');
  }
  function seek(i) {
    if (recorder) return;
    i = clamp(i, 0, S.length - 1); el = S[i].start + 0.001; ended = false; endBox.hidden = true;
    if (!playing) setPlaying(true);
  }
  function replay() { el = 0; ended = false; endBox.hidden = true; setPlaying(true); music?.restart(); }
  function close() {
    cancelAnimationFrame(raf); music?.close(); if (recorder && recorder.state !== 'inactive') { recorder.onstop = null; recorder.stop(); }
    document.removeEventListener('keydown', onKey); document.removeEventListener('visibilitychange', onVis); ov.remove(); document.body.classList.remove('wp-open'); open = null; lastFocus?.focus?.();
  }
  function startRecording() {
    const types = ['video/mp4;codecs=avc1.42E01E,mp4a.40.2', 'video/mp4', 'video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm'];
    const type = window.MediaRecorder && types.find((x) => MediaRecorder.isTypeSupported(x));
    if (!type || !cv.captureStream) { toast('This browser can’t save video. Try Safari or Chrome on a laptop.'); return; }
    const stream = cv.captureStream(30);
    music?.rec?.stream.getAudioTracks().forEach((tr) => stream.addTrack(tr));
    chunks = []; recorder = new MediaRecorder(stream, { mimeType: type, videoBitsPerSecond: 4_500_000 });
    recorder.ondataavailable = (e) => e.data.size && chunks.push(e.data);
    recorder.onstop = () => {
      const blob = new Blob(chunks, { type: type.split(';')[0] }); const ext = type.startsWith('video/mp4') ? 'mp4' : 'webm';
      const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `melos-wrapped-${D.year}.${ext}`; document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 4000);
      recorder = null; recBox.hidden = true; stage.classList.remove('wp-recording'); endBox.hidden = false;
      toast(`Saved melos-wrapped-${D.year}.${ext}`);
    };
    stage.classList.add('wp-recording'); recBox.hidden = false; endBox.hidden = true;
    el = 0; ended = false; setPlaying(true); music?.restart(); recorder.start(500);
  }

  // controls: tap right = next, tap left = back, hold = pause
  let downAt = 0, held = false, holdTimer = 0;
  stage.addEventListener('pointerdown', (e) => {
    if (e.target.closest('button')) return;
    downAt = performance.now(); held = false;
    holdTimer = setTimeout(() => { if (playing && !recorder) { held = true; setPlaying(false); } }, 220);
  });
  stage.addEventListener('pointerup', (e) => {
    if (e.target.closest('button') || !downAt) return; clearTimeout(holdTimer); downAt = 0;
    if (held) { setPlaying(true); return; }
    if (recorder) return;
    const r = stage.getBoundingClientRect(); const i = sceneAt(el);
    if (e.clientX - r.left < r.width * 0.3) seek(el - S[i].start < 1 ? i - 1 : i); else if (i === S.length - 1) finish(); else seek(i + 1);
  });
  stage.addEventListener('pointercancel', () => { clearTimeout(holdTimer); if (held) setPlaying(true); downAt = 0; });
  ov.addEventListener('click', (e) => {
    const b = e.target.closest('[data-wp]'); if (!b) { if (e.target === ov) close(); return; }
    const a = b.dataset.wp;
    if (a === 'close') close();
    if (a === 'pause' && !recorder) setPlaying(!playing);
    if (a === 'mute') { muted = !muted; music?.mute(muted); b.innerHTML = lucide(muted ? 'volume-x' : 'volume-2', 18); b.setAttribute('aria-label', muted ? 'Unmute' : 'Mute'); }
    if (a === 'replay') replay();
    if (a === 'save') startRecording();
  });
  function onKey(e) {
    if (e.key === 'Escape') close();
    else if (recorder) return;
    else if (e.key === ' ') { e.preventDefault(); setPlaying(!playing); }
    else if (e.key === 'ArrowRight') seek(sceneAt(el) + 1);
    else if (e.key === 'ArrowLeft') seek(sceneAt(el) - 1);
  }
  document.addEventListener('keydown', onKey);
  // A hidden tab stops drawing, so pause everything (and the recording) until it's back: music and picture stay in step.
  function onVis() {
    if (document.hidden) { if (playing) { hiddenPause = true; setPlaying(false); if (recorder?.state === 'recording') recorder.pause(); } }
    else if (hiddenPause) { hiddenPause = false; if (recorder?.state === 'paused') recorder.resume(); last = performance.now(); setPlaying(true); }
  }
  let hiddenPause = false;
  document.addEventListener('visibilitychange', onVis);
  ov.querySelector('[data-wp="close"]').focus();

  music?.start();
  if (record) startRecording();
  raf = requestAnimationFrame((n) => { last = n; frame(n); });
  return { close, scenes: S.length, total };
}
export const wrappedOpen = () => !!open;
