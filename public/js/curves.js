// F커브 에디터 + 도프시트 (캔버스)
import { _t } from './i18n.js';
import { app, on, emit, commit, touch, selected, activeCam, setSceneT, snap, select, activeClip, selClips } from './state.js';
import { P, PSR, byId, val, evalTrack, fixTrack, newKey, delKey, setKey, segment, clamp, entities, clipOut, sceneEnd, tc, tcStep } from './model.js';
import { C, tint } from './theme.js';
import { mergeKeys } from './cuts.js';
import { icon } from './icons.js';

const cv = document.getElementById('keys'), ctx = cv.getContext('2d'), list = document.getElementById('tracks');
const colOf = (k) => { const a = k.split('.')[1]; return /^(pos|rot|scl)/.test(k) ? { x: C.ax, y: C.ay, z: C.az, h: C.ax, p: C.ay, b: C.az }[a] : k === 'focal' ? C.key : C.ink2; };
const V = { t0: -0.2, pps: 120, v0: 0, ppv: 40 }; let shown = new Set(['pos.x', 'pos.y', 'pos.z']), W = 0, H = 0, lastEnt = null;
const RUL = 24, ROW = 22; const GRP = { pos: _t('위치'), scl: _t('크기'), rot: _t('회전'), head: _t('고개'), pose: _t('자세'), focal: _t('렌즈'), frame: _t('화면 배치'), hh: _t('핸드헬드'), aim: _t('시선 관성'), mov: _t('이동 관성') }, gOf = (k) => k.split('.')[0]; const closed = new Set(); // 접은 줄
const AXES = { pos: ['pos.x', 'pos.y', 'pos.z'], scl: ['scl.x', 'scl.y', 'scl.z'], rot: ['rot.h', 'rot.p', 'rot.b'] }; // 키가 없는 축도 줄은 보여 준다
export const entity = () => selected() || activeCam();
const X = (t) => (t - V.t0) * V.pps, T = (x) => x / V.pps + V.t0, Y = (v) => H / 2 - (v - V.v0) * V.ppv, U = (y) => V.v0 - (y - H / 2) / V.ppv;
const ks = app.keySel; // key 객체의 집합

export function buildTracks() {
  const e = entity(); list.innerHTML = ''; list.classList.toggle('dope', app.tab === 'dope'); if (app.tab === 'dope') { dopeList(); return; } list.scrollTop = 0; if (!e) return;
  if (lastEnt !== e.id) { lastEnt = e.id; if (![...shown].some((k) => e.tracks[k])) { const f = Object.keys(e.tracks)[0]; if (f) shown = new Set(Object.keys(e.tracks).filter((k) => k.split('.')[0] === f.split('.')[0])); } }
  const hd = document.createElement('div'); hd.className = 'thead'; hd.textContent = e.name; list.append(hd);
  const keys = [...new Set([...PSR, ...(e.kind === 'camera' ? ['focal'] : []), ...Object.keys(e.tracks)])];
  for (const k of keys) {
    const b = document.createElement('button'); b.className = 'trk' + (shown.has(k) ? ' on' : '') + (e.tracks[k] ? '' : ' empty');
    b.innerHTML = `<i style="background:${colOf(k)}"></i>${P[k]?.l || k}<em>${e.tracks[k]?.length || ''}</em>`; b.title = _t('클릭: 이 커브만 보기 · Ctrl+클릭: 추가 · 더블클릭: 같은 그룹 전체');
    b.onclick = (ev) => { if (ev.ctrlKey || ev.metaKey || ev.shiftKey) { shown.has(k) ? shown.delete(k) : shown.add(k); } else shown = new Set([k]); buildTracks(); app.dirty = true; };
    b.ondblclick = () => { shown = new Set(keys.filter((q) => q.split('.')[0] === k.split('.')[0])); buildTracks(); frameKeys(false); }; list.append(b);
  }
}
const vis = () => { const e = entity(); return e ? [...shown].filter((k) => e.tracks[k]).map((k) => ({ e, k, tr: e.tracks[k] })) : []; };
function rows() { // 도프시트 행: 이름줄(전체) → 속성줄(위치·회전·크기…) → 축
  const e = entity(), r = [];
  for (const o of entities(app.project)) {
    const trs = Object.keys(o.tracks); if (!trs.length && o !== e) continue; const open = trs.length > 0 && !closed.has(o.id);
    r.push({ e: o, label: o.name, ks: trs.flatMap((k) => o.tracks[k]), head: true, sel: app.sels.has(o.id) || o === e, open }); if (!open) continue;
    for (const g of Object.keys(GRP)) { const gs = trs.filter((k) => gOf(k) === g); if (!gs.length) continue; const id = o.id + g, op = !closed.has(id), all = AXES[g] || gs; r.push({ e: o, label: GRP[g], ks: gs.flatMap((k) => o.tracks[k]), group: g, id, open: op }); if (op) for (const k of all) r.push({ e: o, label: P[k]?.l || k, ks: o.tracks[k] || [], k }); }
  } return r;
}
function dopeList() {
  const box = document.createElement('div'); box.className = 'dl'; rows().forEach((r) => {
    const b = document.createElement('div'); b.className = 'dr' + (r.head ? ' head' : r.group ? ' grp' : '') + (r.sel ? ' sel' : '') + (r.ks.length ? '' : ' none0'); const tw = document.createElement('button'); tw.type = 'button'; tw.className = 'ib'; if (r.head ? r.ks.length : r.group) { tw.append(icon(r.open ? 'down' : 'right', 13)); tw.setAttribute('aria-label', _t('펼치기·접기')); tw.onclick = (ev) => { ev.stopPropagation(); const id = r.head ? r.e.id : r.id; closed.has(id) ? closed.delete(id) : closed.add(id); buildTracks(); app.dirty = true; }; } else tw.className = 'ib none';
    const nm = document.createElement('span'); nm.textContent = r.label; const n = document.createElement('em'); n.textContent = new Set(r.ks.map((k) => k.t.toFixed(3))).size || ''; const c = document.createElement('i'); if (r.k && !r.group) c.style.background = colOf(r.k); else c.className = 'none'; b.append(tw, c, nm, n);
    b.onclick = (ev) => { if (r.head && r.e !== entity()) { select(r.e.id, 'set', { pin: true }); return; } if (!ev.shiftKey && !ev.ctrlKey && !ev.metaKey) ks.clear(); r.ks.forEach((k) => ks.add(k)); emit('keysel'); app.dirty = true; }; box.append(b);
  }); list.append(box); scrollY = clamp(scrollY, 0, maxScroll()); box.style.transform = `translateY(${-scrollY}px)`;
}
const maxScroll = () => Math.max(0, rows().length * ROW - (H - RUL) + 12);
const setScroll = (v) => { scrollY = clamp(v, 0, maxScroll()); const b = list.firstChild; if (app.tab === 'dope' && b) b.style.transform = `translateY(${-scrollY}px)`; };
list.addEventListener('wheel', (e) => { if (app.tab === 'dope') { e.preventDefault(); setScroll(scrollY + e.deltaY * 0.4); app.dirty = true; } }, { passive: false });
const span = (r) => { if (r.ks.length < 2) return null; let a = 1e9, b = -1e9; for (const k of r.ks) { a = Math.min(a, k.t); b = Math.max(b, k.t); } return b - a > 1e-3 ? [a, b] : null; };
let scrollY = 0;
export function frameKeys(selOnly) {
  if (!W) return; let ts = [], vs = [];
  if (app.tab === 'dope') ts = selOnly && ks.size ? [...ks].map((k) => k.t) : rows().flatMap((r) => r.ks.map((k) => k.t));
  else for (const { tr } of vis()) { const s = selOnly && ks.size ? tr.filter((k) => ks.has(k)) : tr; for (const k of s) { ts.push(k.t); vs.push(k.v); } if (!(selOnly && ks.size) && tr.length > 1) for (let i = 0; i <= 40; i++) vs.push(evalTrack(tr, tr[0].t + (tr.at(-1).t - tr[0].t) * i / 40)); }
  if (!ts.length) { const a = activeClip(); ts = a ? [a.clip.srcIn, clipOut(a.clip)] : [0, sceneEnd(app.project)]; }
  const a = Math.min(...ts), b = Math.max(...ts), d = Math.max(0.4, b - a); V.pps = (W - 90) / d; V.t0 = a - 45 / V.pps;
  if (vs.length) { const lo = Math.min(...vs), hi = Math.max(...vs), r = Math.max(0.2, hi - lo); V.v0 = (lo + hi) / 2; V.ppv = (H - RUL - 60) / r; } app.dirty = true;
}
const nice = (r) => { const p = 10 ** Math.floor(Math.log10(r)); return [1, 2, 5, 10].map((m) => m * p).find((x) => x >= r) || p * 10; };
export function draw() {
  const r = cv.getBoundingClientRect(); if (!r.width) return; const d = devicePixelRatio;
  if (cv.width !== Math.round(r.width * d) || cv.height !== Math.round(r.height * d)) { cv.width = Math.round(r.width * d); cv.height = Math.round(r.height * d); }
  const first = !W; W = r.width; H = r.height; if (first) frameKeys(false);
  ctx.setTransform(d, 0, 0, d, 0, 0); ctx.fillStyle = C.sheet; ctx.fillRect(0, 0, W, H); ctx.font = C.num; ctx.lineWidth = 1;
  const a = activeClip(); if (a) { ctx.fillStyle = C.raise; ctx.fillRect(X(a.clip.srcIn), RUL, a.clip.dur * a.clip.speed * V.pps, H); }
  const fps = app.project.fps, fr = tcStep(84 / V.pps * fps, fps);
  if (app.tab === 'curve') {
    const st = nice(38 / V.ppv); ctx.textAlign = 'left';
    for (let v = Math.ceil(U(H) / st) * st; v < U(RUL); v += st) { ctx.strokeStyle = Math.abs(v) < st / 2 ? C.ink3 : C.hair; ctx.beginPath(); ctx.moveTo(0, Y(v)); ctx.lineTo(W, Y(v)); ctx.stroke(); ctx.fillStyle = C.ink2; ctx.fillText(+v.toFixed(3), 4, Y(v) - 3); }
  }
  for (let f = Math.ceil(T(0) * fps / fr) * fr; f / fps < T(W); f += fr) { ctx.strokeStyle = C.hair; ctx.beginPath(); ctx.moveTo(X(f / fps), RUL); ctx.lineTo(X(f / fps), H); ctx.stroke(); }
  if (app.tab === 'curve') drawCurves(); else drawDope();
  ctx.fillStyle = C.raise; ctx.fillRect(0, 0, W, RUL); ctx.fillStyle = C.line; ctx.fillRect(0, RUL - 1, W, 1); ctx.textAlign = 'left'; ctx.fillStyle = C.ink2;
  for (let f = Math.ceil(T(0) * fps / fr) * fr; f / fps < T(W); f += fr) { ctx.fillText(tc(f, fps), X(f / fps) + 8, 15); ctx.fillRect(X(f / fps), 5, 1, RUL - 5); }
  const px = X(app.sceneT); ctx.strokeStyle = C.acc; ctx.beginPath(); ctx.moveTo(px, 0); ctx.lineTo(px, H); ctx.stroke(); ctx.fillStyle = C.acc; ctx.fillRect(px - 4, 0, 8, 7);
  if (drag?.kind === 'box') { ctx.strokeStyle = C.acc; ctx.fillStyle = tint(C.acc, 0.2); const q = [drag.x0, drag.y0, drag.x - drag.x0, drag.y - drag.y0]; ctx.fillRect(...q); ctx.strokeRect(...q); }
}
const diamond = (x, y, s, c, on) => { ctx.beginPath(); ctx.moveTo(x, y - s); ctx.lineTo(x + s, y); ctx.lineTo(x, y + s); ctx.lineTo(x - s, y); ctx.closePath(); ctx.fillStyle = on ? C.pick : c; ctx.fill(); ctx.strokeStyle = C.well; ctx.lineWidth = 1; ctx.stroke(); ctx.lineWidth = 1; };
function drawCurves() {
  const vs = vis(); if (!vs.length) { ctx.fillStyle = C.ink2; ctx.textAlign = 'center'; ctx.font = C.txt; ctx.fillText(_t('키가 없습니다. F9로 현재 상태를 키로 기록하거나, 속성 창의 다이아몬드를 누르세요.'), W / 2, H / 2); return; }
  ctx.save(); ctx.beginPath(); ctx.rect(0, RUL, W, H); ctx.clip();
  for (const { k, tr } of vs) {
    const c = colOf(k); ctx.strokeStyle = c; ctx.lineWidth = 1.8; ctx.beginPath(); ctx.moveTo(0, Y(tr[0].v)); ctx.lineTo(X(tr[0].t), Y(tr[0].v));
    for (let i = 0; i < tr.length - 1; i++) { if (tr[i].m === 'step') { ctx.lineTo(X(tr[i + 1].t), Y(tr[i].v)); ctx.lineTo(X(tr[i + 1].t), Y(tr[i + 1].v)); } else { const s = segment(tr[i], tr[i + 1]); ctx.bezierCurveTo(X(s[2]), Y(s[3]), X(s[4]), Y(s[5]), X(s[6]), Y(s[7])); } }
    ctx.lineTo(W, Y(tr.at(-1).v)); ctx.stroke(); ctx.lineWidth = 1;
    for (const q of tr) if (ks.has(q)) for (const [hx, hy, has] of [[q.lx, q.ly, tr.indexOf(q) > 0], [q.rx, q.ry, q !== tr.at(-1) && q.m !== 'step']]) if (has) { ctx.strokeStyle = C.ink; ctx.beginPath(); ctx.moveTo(X(q.t), Y(q.v)); ctx.lineTo(X(q.t + hx), Y(q.v + hy)); ctx.stroke(); ctx.beginPath(); ctx.arc(X(q.t + hx), Y(q.v + hy), 4, 0, 7); ctx.fillStyle = C.raise; ctx.fill(); ctx.stroke(); }
    for (const q of tr) diamond(X(q.t), Y(q.v), 5, c, ks.has(q));
  } ctx.restore();
}
function drawDope() {
  rows().forEach((r, i) => {
    const y = RUL + i * ROW - scrollY, m = y + ROW / 2; if (y > H || y < RUL - ROW) return; if (r.head || r.group) { ctx.fillStyle = r.head ? C.well : C.raise; ctx.globalAlpha = r.head ? 1 : 0.6; ctx.fillRect(0, y, W, ROW - 1); ctx.globalAlpha = 1; } ctx.fillStyle = C.hair; ctx.fillRect(0, y + ROW - 1, W, 1);
    const s = (r.head || r.group) && span(r); if (s) { const a = X(s[0]), b = X(s[1]), on = r.ks.every((k) => ks.has(k)), c = on ? C.pick : r.head ? C.ink : C.ink2; ctx.fillStyle = c; ctx.fillRect(a, m - (r.head ? 2 : 1.5), b - a, r.head ? 4 : 3); for (const [x, d] of [[a - 10, 1], [b + 10, -1]]) { ctx.fillRect(x - 1, m - 6, 2, 12); ctx.fillRect(d > 0 ? x : x - 4, m - 6, 4, 1.5); ctx.fillRect(d > 0 ? x : x - 4, m + 4.5, 4, 1.5); } }
    const seen = new Map(); for (const k of r.ks) { const t = k.t.toFixed(3); seen.set(t, (seen.get(t) || ks.has(k))); } for (const [t, on] of seen) diamond(X(+t), m, r.head ? 5.5 : r.group ? 5 : 4, r.k ? colOf(r.k) : C.ink2, on);
  });
}
// ── 조작 ──
let drag = null;
const trackOf = (key) => { for (const e of entities(app.project)) for (const k in e.tracks) if (e.tracks[k].includes(key)) return { e, k, tr: e.tracks[k] }; };
function hitKey(x, y) {
  if (app.tab === 'dope') { const r = rows()[Math.floor((y - RUL + scrollY) / ROW)]; if (!r) return null; const f = r.ks.filter((k) => Math.abs(X(k.t) - x) < 6); if (!f.length) { const s = (r.head || r.group) && span(r); if (s) { const a = X(s[0]), b = X(s[1]); if (x >= a - 16 && x < a) return { row: r, end: 'l', span: s }; if (x > b && x <= b + 16) return { row: r, end: 'r', span: s }; if (x > a && x < b) return { row: r, bar: true }; } return { row: r }; } const t = f[0].t; return { keys: f.filter((k) => Math.abs(k.t - t) < 0.004), row: r }; }
  let b = null, bd = 9; for (const { tr } of vis()) for (const k of tr) { const d = Math.hypot(X(k.t) - x, Y(k.v) - y); if (d < bd) { bd = d; b = k; } } return b && { keys: [b] };
}
function hitHandle(x, y) { if (app.tab !== 'curve') return null; for (const { tr } of vis()) for (const k of tr) if (ks.has(k)) for (const s of ['l', 'r']) if (Math.hypot(X(k.t + k[s + 'x']) - x, Y(k.v + k[s + 'y']) - y) < 7 && !(s === 'l' ? tr[0] === k : tr.at(-1) === k)) return { k, s, tr }; return null; }
export const nav = { key: null };
cv.addEventListener('contextmenu', (e) => e.preventDefault());
cv.addEventListener('pointerdown', (e) => {
  document.activeElement?.blur?.(); const r = cv.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top; cv.setPointerCapture(e.pointerId); e.preventDefault();
  if ((e.altKey && e.button === 2) || nav.key === '2') { drag = { kind: 'zoom', x, y, t: T(x), v: U(y), x0: x, y0: y }; return; }
  if (e.button === 1 || e.altKey || nav.key === '1') { drag = { kind: 'pan', x, y }; return; }
  if (e.button !== 0) return;
  if (y < RUL) { app.playing = false; drag = { kind: 'scrub' }; setSceneT(snap(T(x))); return; }
  const h = hitHandle(x, y); if (h) { drag = { kind: 'handle', ...h }; return; }
  if ((e.ctrlKey || e.metaKey) && app.tab === 'curve') { // Ctrl+클릭: 커브 위에 키 추가
    let best = null; for (const q of vis()) { const d = Math.abs(Y(evalTrack(q.tr, T(x))) - y); if (!best || d < best.d) best = { ...q, d }; }
    if (best && best.d < 14) { const t = snap(T(x)); setKey(best.e, best.k, t, evalTrack(best.tr, t)); ks.clear(); ks.add(best.tr.find((k) => Math.abs(k.t - t) < 0.004)); commit(); emit('keysel'); } return;
  }
  const q = hitKey(x, y);
  if ((e.ctrlKey || e.metaKey) && app.tab === 'dope' && q?.row?.k && !q.keys) { const t = Math.max(0, snap(T(x))), { e: o, k } = q.row; setKey(o, k, t, val(o, k, t)); ks.clear(); ks.add(o.tracks[k].find((z) => Math.abs(z.t - t) < 0.004)); commit(true); emit('keysel'); return; } // Ctrl+클릭: 그 축에 키 추가
  if (q?.end || q?.bar) { // 얇은 선: 가운데를 끌면 전체 이동, 양 끝 괄호를 끌면 길이 조절
    if (e.shiftKey && q.bar) q.row.ks.forEach((k) => ks.add(k)); else if (!q.row.ks.every((k) => ks.has(k))) { ks.clear(); q.row.ks.forEach((k) => ks.add(k)); }
    if (q.bar) drag = { kind: 'keys', x, y, t: T(x), v: 0, base: [...ks].map((k) => ({ k, t: k.t, v: k.v })), moved: false }; else { const base = q.row.ks.map((k) => ({ k, t: k.t, lx: k.lx, rx: k.rx })), ts = [...new Set(base.map((b) => +b.t.toFixed(4)))].sort((a, b) => a - b); let gap = 1e9; for (let i = 1; i < ts.length; i++) gap = Math.min(gap, ts[i] - ts[i - 1]); drag = { kind: 'stretch', end: q.end, x, base, a: q.span[0], b: q.span[1], min: Math.min(1, 1 / app.project.fps / gap), moved: false }; } emit('keysel'); return;
  }
  if (q?.keys) { if (e.shiftKey) q.keys.forEach((k) => (ks.has(k) ? ks.delete(k) : ks.add(k))); else if (!q.keys.every((k) => ks.has(k))) { ks.clear(); q.keys.forEach((k) => ks.add(k)); }
    drag = { kind: 'keys', x, y, t: T(x), v: U(y), base: [...ks].map((k) => ({ k, t: k.t, v: k.v })), moved: false }; } else {
    if (!e.shiftKey) ks.clear(); drag = { kind: 'box', x0: x, y0: y, x, y };
  } emit('keysel');
});
cv.addEventListener('pointermove', (e) => {
  const r = cv.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top; if (!drag) { if (app.tab === 'dope') { const q = y > RUL && hitKey(x, y); cv.style.cursor = q?.end ? 'ew-resize' : q?.bar || q?.keys ? 'move' : 'default'; } else cv.style.cursor = ''; return; }
  if (drag.kind === 'pan') { V.t0 -= (x - drag.x) / V.pps; if (app.tab === 'dope') setScroll(scrollY - (y - drag.y)); else V.v0 += (y - drag.y) / V.ppv; drag.x = x; drag.y = y; }
  else if (drag.kind === 'zoom') { V.pps = clamp(V.pps * Math.exp((x - drag.x) * 0.008), 4, 6000); V.t0 = drag.t - drag.x0 / V.pps; if (app.tab === 'curve') { V.ppv = clamp(V.ppv * Math.exp(-(y - drag.y) * 0.008), 0.01, 1e5); V.v0 = drag.v + (drag.y0 - H / 2) / V.ppv; } drag.x = x; drag.y = y; }
  else if (drag.kind === 'scrub') setSceneT(snap(T(x)));
  else if (drag.kind === 'box') { drag.x = x; drag.y = y; }
  else if (drag.kind === 'handle') {
    const { k, s, tr } = drag; if (k.m !== 'free') { k.m = 'free'; } const o = s === 'l' ? 'r' : 'l';
    let dx = T(x) - k.t, dy = U(y) - k.v; dx = s === 'l' ? Math.min(-0.001, dx) : Math.max(0.001, dx); k[s + 'x'] = dx; k[s + 'y'] = dy;
    if (e.shiftKey) k.br = true; if (!k.br) { const L = k[o + 'x']; k[o + 'y'] = dy / dx * L; } fixTrack(tr); touch(); emit('keysel');
  } else if (drag.kind === 'stretch') {
    const d = drag; if (!d.moved && Math.abs(x - d.x) < 3) return; d.moved = true; const L = d.b - d.a, dt = (x - d.x) / V.pps, an = d.end === 'r' ? d.a : d.b, nl = d.end === 'r' ? snap(d.b + dt) - d.a : d.b - Math.max(0, snap(d.a + dt)), k = Math.max(d.min, nl / L);
    for (const b of d.base) Object.assign(b.k, { t: an + (b.t - an) * k, lx: b.lx * k, rx: b.rx * k }); new Set(d.base.map((b) => trackOf(b.k)?.tr).filter(Boolean)).forEach(fixTrack); touch(); emit('keysel');
  } else if (drag.kind === 'keys') {
    let dt = snap(T(x)) - snap(drag.t), dv = app.tab === 'curve' ? U(y) - drag.v : 0; if (!drag.moved && Math.hypot(x - drag.x, y - drag.y) < 4) return; drag.moved = true;
    if (e.shiftKey) { if (Math.abs(x - drag.x) > Math.abs(y - drag.y)) dv = 0; else dt = 0; }
    dt = Math.max(dt, -Math.max(0, Math.min(...drag.base.map((b) => b.t)))); const trs = new Set();
    for (const b of drag.base) { b.k.t = b.t + dt; const q = trackOf(b.k); if (!q) continue; const d = P[q.k]; b.k.v = clamp(b.v + dv, d?.min ?? -1e9, d?.max ?? 1e9); trs.add(q.tr); }
    trs.forEach(fixTrack); touch(); emit('keysel');
  } app.dirty = true;
});
cv.addEventListener('pointerup', () => {
  if (!drag) return; const d = drag; drag = null; app.dirty = true;
  if (d.kind === 'box') {
    const [a, b, c, f] = [Math.min(d.x0, d.x), Math.max(d.x0, d.x), Math.min(d.y0, d.y), Math.max(d.y0, d.y)];
    if (app.tab === 'curve') { for (const { tr } of vis()) for (const k of tr) if (X(k.t) >= a && X(k.t) <= b && Y(k.v) >= c && Y(k.v) <= f) ks.add(k); } else rows().forEach((r, i) => { const y = RUL + (i + 0.5) * ROW - scrollY; if (y >= c && y <= f) r.ks.forEach((k) => X(k.t) >= a && X(k.t) <= b && ks.add(k)); });
    emit('keysel');
  } else if (d.kind === 'handle') commit(); else if ((d.kind === 'keys' || d.kind === 'stretch') && d.moved) {
    const all = d.kind === 'stretch' ? d.base.map((b) => b.k) : [...ks]; if (d.kind === 'stretch') all.forEach((k) => (k.t = snap(k.t)));
    mergeKeys(new Set(all.map((k) => trackOf(k)).filter(Boolean).map((q) => q.tr)), new Set(all)); commit(true);
  }
});
cv.addEventListener('wheel', (e) => {
  e.preventDefault(); const r = cv.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top, k = Math.exp(-e.deltaY * 0.0015), t = T(x), v = U(y);
  if (e.shiftKey && app.tab === 'dope') setScroll(scrollY + (e.deltaY || e.deltaX) * 0.4); else { if (!e.ctrlKey) { V.pps = clamp(V.pps * k, 4, 6000); V.t0 = t - x / V.pps; } if (app.tab === 'curve' && !e.shiftKey) { V.ppv = clamp(V.ppv * k, 0.01, 1e5); V.v0 = v + (y - H / 2) / V.ppv; } } app.dirty = true;
}, { passive: false });

// ── 키 명령 ──
// 컷 편집에서 키를 고르지 않았으면 선택한 컷(없으면 지금 컷)의 카메라 전체에 적용한다
export const cutCams = () => (selClips().length ? selClips() : [activeClip()?.clip].filter(Boolean)).map((c) => byId(app.project, c.cam)).filter(Boolean);
const targetKeys = () => (ks.size ? [...ks] : app.tab === 'cuts' ? cutCams().flatMap((c) => Object.values(c.tracks).flat()) : []);
export const interpNow = () => { const m = new Set(targetKeys().map((k) => k.m)); if (m.size === 1 && !m.has('free')) return [...m][0]; if (ks.size || app.tab !== 'cuts') return null;
  const ts = cutCams().flatMap((c) => Object.values(c.tracks)).filter((t) => t.length > 1), at = (k, s) => (k.m === 'free' && Math.abs(k[s]) < 1e-9 ? 'e' : k.m === 'linear' ? 'l' : 'x'), q = new Set(ts.map((t) => at(t[0], 'ry') + at(t.at(-1), 'ly') + (t.slice(1, -1).every((k) => k.m === 'linear') ? '' : 'x'))); return q.size === 1 ? { el: 'easein', le: 'easeout' }[[...q][0]] || null : null; };
function cutInterp(m) {
  for (const c of cutCams()) for (const tr of Object.values(c.tracks)) {
    for (const k of tr) { Object.assign(k, { m: ['auto', 'step', 'real'].includes(m) ? m : 'linear', br: false }); delete k.f; } fixTrack(tr); if (tr.length < 2) continue; const a = tr[0], b = tr.at(-1);
    if (m === 'easein') Object.assign(a, { m: 'free', br: true, rx: (tr[1].t - a.t) * 0.6, ry: 0 }); if (m === 'easeout') Object.assign(b, { m: 'free', br: true, lx: -(b.t - tr.at(-2).t) * 0.6, ly: 0 });
  } commit(true); emit('keysel');
}
export function deleteKeys() { if (!ks.size) return false; for (const k of [...ks]) { const q = trackOf(k); if (q) delKey(q.e, q.k, k); } ks.clear(); commit(true); emit('keysel'); return true; }
export function selectAllKeys() { ks.clear(); if (app.tab === 'curve') vis().forEach(({ tr }) => tr.forEach((k) => ks.add(k))); else rows().forEach((r) => r.ks.forEach((k) => ks.add(k))); emit('keysel'); }
export function setInterp(m) {
  const trs = new Set(); if (!ks.size) { if (app.tab === 'cuts') { cutInterp(m); return; } selectAllKeys(); }
  for (const k of ks) {
    const q = trackOf(k); if (!q) continue; trs.add(q.tr); delete k.f; const i = q.tr.indexOf(k), l = i ? k.t - q.tr[i - 1].t : 0.3, r = i < q.tr.length - 1 ? q.tr[i + 1].t - k.t : 0.3;
    if (m === 'flat') Object.assign(k, { m: 'free', br: false, lx: -l * 0.42, rx: r * 0.42, ly: 0, ry: 0 });
    else if (m === 'break') { if (k.m !== 'free') k.m = 'free'; k.br = !k.br; } else if (m === 'easeout') Object.assign(k, { m: 'free', br: true, lx: -l * 0.6, ly: 0 }); else if (m === 'easein') Object.assign(k, { m: 'free', br: true, rx: r * 0.6, ry: 0 }); else k.m = m;
  } trs.forEach(fixTrack); commit(); emit('keysel');
}
export function editKey(field, v) { for (const k of ks) { const q = trackOf(k); if (!q) continue; if (field === 't') k.t = Math.max(0, v); else k.v = clamp(v, P[q.k]?.min ?? -1e9, P[q.k]?.max ?? 1e9); fixTrack(q.tr); } commit(); emit('keysel'); }
export function jumpKey(dir) { const e = entity(); if (!e) return; const ts = Object.values(e.tracks).flat().map((k) => k.t).sort((a, b) => a - b), t = app.sceneT; const n = dir > 0 ? ts.find((x) => x > t + 0.004) : ts.filter((x) => x < t - 0.004).pop(); if (n != null) setSceneT(n); }
export function showTracks(k) { shown = new Set(k); buildTracks(); }
export const debug = { X, Y, rows, ROW, RUL, get scrollY() { return scrollY; } };
on('struct', buildTracks); on('select', () => { buildTracks(); if (app.tab !== 'cuts') frameKeys(false); if (app.tab === 'dope') showRow(); });
export function showRow() { const i = rows().findIndex((r) => r.head && r.e === entity()); if (i >= 0) setScroll(i * ROW); app.dirty = true; } // 지금 대상의 줄로 이동
