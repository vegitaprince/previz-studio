// 컷 편집: 카메라 하나 = 클립 하나. 순서를 바꾸고 잘라도 카메라 키는 그대로 살아 있다.
// 컷 아래쪽 줄에서 카메라 키를 직접 끌어 타이밍(좌우)과 완급(상하)을 고친다.
import { _t } from './i18n.js';
import { app, on, emit, commit, touch, setEditT, snap, select, activeClip, selClips, handNow } from './state.js';
import { layout, totalDur, byId, uid, clamp, clipOut, ripple, stretch, snapshot, nextCamName, addCut, newCamera, fixTrack, val, tc, tcStep } from './model.js';
import { editorPose } from './viewport.js';
import { C, tint } from './theme.js';
import { linePlan, fitRate } from './lines.js';
import { cps } from './speech.js';

const cv = document.getElementById('cuts'), ctx = cv.getContext('2d'); let W = 0, H = 0, fitted = false, V = { t0: -0.3, pps: 60 }, drag = null, hover = null, anchor = null;
const RUL = 24, TOP = 34, LANE = 26; export const nav = { key: null };
const X = (t) => (t - V.t0) * V.pps, T = (x) => x / V.pps + V.t0, minD = () => 1 / app.project.fps, talk = () => app.project.clips.some((c) => c.lines?.length), clipH = () => clamp(H - TOP - 14 - (talk() ? 26 : 0), 60, 170), LY = () => TOP + clipH() + 7;
// 컷 옆을 끌 때의 방식. Ctrl·Alt 를 누르고 있으면 버튼보다 먼저다
export const TRIM = [['trim', _t('길이만'), _t('키는 그대로 두고 컷 길이만 바꿉니다. 뒤 컷은 밀립니다'), ''], ['roll', _t('경계 이동'), _t('전체 길이는 그대로 두고 옆 컷과의 경계만 옮깁니다. 한쪽이 길어진 만큼 옆 컷이 짧아집니다'), _t('Ctrl + 드래그')], ['stretch', _t('속도까지'), _t('길이에 맞춰 카메라 키와 커브도 같이 늘이거나 줄입니다. 짧게 하면 빨라지고 길게 하면 느려집니다'), _t('Alt + 드래그')]];
const trimNow = (e) => (e.ctrlKey || e.metaKey ? 'roll' : e.altKey ? 'stretch' : app.trimMode);
export function frameCuts() { const d = Math.max(1, totalDur(app.project)); if (W) { V.pps = (W - 70) / d; V.t0 = -30 / V.pps; fitted = true; } app.dirty = true; }
// 선택한 컷이 있으면 그 컷의 키만 건드릴 수 있다
const locked = (cam) => { const n = selClips(); return n.length > 0 && !n.some((c) => c.cam === cam); };
const keyTimes = (cam) => { const m = new Map(); for (const k in cam?.tracks || {}) for (const q of cam.tracks[k]) { const t = +q.t.toFixed(3); (m.get(t) || m.set(t, []).get(t)).push(q); } return m; };

// 카메라 속도(이동+회전)를 컷 안에 그래프로 보여 준다
const spd = new Map(), HM = 16, handAt = (x, w) => (w > 44 ? x + w - 7 - HM / 2 : w > 10 ? x + w - 8 : null); // 직접 고친 컷 표시의 자리. 이름이 길면 이름 끝을 덮고, 좁으면 점만 찍는다
function handMark(x, w, on) {
  const c = handAt(x, w); if (c == null) return; const y = TOP + 11, l = c === x + w - 8 ? c - 6 : c - HM / 2 - 3; ctx.save(); ctx.fillStyle = on ? C.accb : C.line; ctx.fillRect(l, TOP, x + w - l, 22); ctx.strokeStyle = ctx.fillStyle = on ? '#ffffff' : C.ink2; ctx.lineWidth = 1.3; ctx.lineJoin = 'round'; if (c === x + w - 8) { ctx.beginPath(); ctx.arc(c, y, 2.2, 0, 7); ctx.fill(); } else { ctx.translate(c, y); ctx.beginPath(); ctx.moveTo(-5, 5); ctx.lineTo(-4.2, 1.8); ctx.lineTo(2.2, -4.6); ctx.lineTo(4.6, -2.2); ctx.lineTo(-1.8, 4.2); ctx.closePath(); ctx.moveTo(0.4, -2.8); ctx.lineTo(2.8, -0.4); ctx.stroke(); } ctx.restore();
}
function speedOf(cam, c) {
  const id = cam.id + c.srcIn + '|' + c.dur + '|' + c.speed, s = spd.get(id); if (s && s.rev === app.rev) return s.v; if (spd.size > 200) spd.clear(); const n = 72, a = c.srcIn, b = clipOut(c), at = (t) => ['pos.x', 'pos.y', 'pos.z', 'rot.h', 'rot.p', 'focal'].map((k, i) => (cam.tracks[k] ? val(cam, k, t) * [1, 1, 1, 0.07, 0.07, 0.05][i] : 0)), v = []; let p = at(a);
  for (let i = 1; i <= n; i++) { const q = at(a + (b - a) * i / n); v.push(Math.hypot(...q.map((x, j) => x - p[j])) * n / (b - a)); p = q; } const m = Math.max(...v); const r = m > 0.01 ? v.map((x) => x / m) : null; spd.set(id, { rev: app.rev, v: r }); return r;
}
export function draw() {
  const r = cv.getBoundingClientRect(); if (!r.width) return; const d = devicePixelRatio, pr = app.project;
  if (cv.width !== Math.round(r.width * d) || cv.height !== Math.round(r.height * d)) { cv.width = Math.round(r.width * d); cv.height = Math.round(r.height * d); }
  const refit = !W || (fitted && W !== r.width); W = r.width; H = r.height; if (refit) frameCuts(); ctx.setTransform(d, 0, 0, d, 0, 0); ctx.fillStyle = C.sheet; ctx.fillRect(0, 0, W, H);
  const fr = tcStep(84 / V.pps * pr.fps, pr.fps); ctx.fillStyle = C.raise; ctx.fillRect(0, 0, W, RUL); ctx.fillStyle = C.line; ctx.fillRect(0, RUL - 1, W, 1); ctx.textAlign = 'left'; ctx.font = C.num;
  for (let f = Math.max(0, Math.ceil(T(0) * pr.fps / fr) * fr); f / pr.fps < T(W); f += fr) { const x = X(f / pr.fps); ctx.fillStyle = C.ink2; ctx.fillText(tc(f, pr.fps), x + 8, 15); ctx.fillRect(x, 5, 1, RUL - 5); ctx.fillStyle = C.hair; ctx.fillRect(x, RUL, 1, H); }
  const h = clipH(); let L = layout(pr), moving = drag?.kind === 'move' && drag.on ? drag.set : null; if (moving) L = L.filter((x) => !moving.includes(x.clip));
  const one = (c, x, w, ghost) => {
    if (x > W || x + w < 0) return; const cam = byId(pr, c.cam), on = app.sels.has(c.cam), now = c.id === app.clipId, lock = locked(c.cam); ctx.globalAlpha = ghost ? 0.8 : 1; const rr = (i) => { ctx.beginPath(); ctx.roundRect(x + 0.5 + i, TOP + i, Math.max(2, w - 2 - i * 2), h - i * 2, 3); };
    ctx.save(); rr(0); ctx.fillStyle = on ? C.sel : C.raise; ctx.fill(); ctx.clip();
    ctx.fillStyle = on ? C.accb : C.line; ctx.fillRect(x, TOP, w, 22); ctx.fillStyle = on ? '#ffffff' : C.ink; ctx.textAlign = 'left'; ctx.font = C.txtb; ctx.fillText(cam?.name || '?', x + 10, TOP + 16); if (handNow().has(c.cam)) handMark(x, w, on); ctx.fillStyle = C.line; ctx.fillRect(x, TOP + 22, w, 1);
    ctx.font = C.num; ctx.fillStyle = C.ink2; const F = (t) => tc(t * pr.fps, pr.fps); if (h > 74) ctx.fillText([F(c.dur), c.speed !== 1 && `×${c.speed}`, w > 210 && `${F(c.srcIn)} – ${F(clipOut(c))}`].filter(Boolean).join('   '), x + 10, TOP + 37);
    const tgt = cam?.target && byId(pr, cam.target); if (tgt && h > 96) { ctx.fillStyle = tgt.color; ctx.beginPath(); ctx.arc(x + 14, TOP + 50, 4, 0, 7); ctx.fill(); ctx.strokeStyle = C.ink; ctx.lineWidth = 1; ctx.stroke(); ctx.fillStyle = C.ink2; ctx.font = C.txt; ctx.fillText(tgt.name, x + 23, TOP + 54); }
    const y0 = TOP + h - LANE, sh = Math.max(12, h - LANE - (h > 96 ? 60 : h > 74 ? 42 : 24)), v = cam && speedOf(cam, c); if (v) { ctx.beginPath(); ctx.moveTo(x, y0); v.forEach((q, i) => ctx.lineTo(x + w * (i + 0.5) / v.length, y0 - 2 - q * sh)); ctx.lineTo(x + w, y0); ctx.fillStyle = tint(C.acc, lock ? 0.12 : 0.3); ctx.fill(); ctx.strokeStyle = lock ? C.ink3 : C.acc; ctx.lineWidth = 1.5; ctx.stroke(); }
    ctx.fillStyle = C.well; ctx.fillRect(x, y0, w, LANE); ctx.fillStyle = C.line; ctx.fillRect(x, y0, w, 1); const y = y0 + LANE / 2; ctx.globalAlpha *= lock ? 0.35 : 1;
    const ks = keyTimes(cam), ts = [...ks.keys()].sort((a, b) => a - b); if (ts.length > 1) { ctx.fillStyle = C.ink3; ctx.fillRect(x + (ts[0] - c.srcIn) / c.speed * V.pps, y - 0.75, (ts.at(-1) - ts[0]) / c.speed * V.pps, 1.5); }
    for (const [t, qs] of ks) { const q = x + (t - c.srcIn) / c.speed * V.pps, s = qs.some((k) => app.keySel.has(k)); ctx.beginPath(); ctx.moveTo(q, y - 6.5); ctx.lineTo(q + 6.5, y); ctx.lineTo(q, y + 6.5); ctx.lineTo(q - 6.5, y); ctx.closePath(); ctx.fillStyle = s ? C.pick : C.ink2; ctx.fill(); ctx.strokeStyle = C.well; ctx.lineWidth = 1; ctx.stroke(); }
    ctx.restore(); rr(0); ctx.strokeStyle = on ? C.pick : C.ink3; ctx.lineWidth = on ? 2 : 1; ctx.stroke(); if (now) { ctx.fillStyle = C.acc; ctx.fillRect(x + 1, TOP - 5, Math.max(4, w - 3), 3); } ctx.lineWidth = 1; ctx.globalAlpha = 1;
  };
  for (const q of L) one(q.clip, X(q.start), q.clip.dur * V.pps);
  if (moving) { let x = drag.x - drag.off; for (const c of moving) { one(c, x, c.dur * V.pps, true); x += c.dur * V.pps; } const ix = X(insertAt(drag).t); ctx.fillStyle = C.pick; ctx.fillRect(ix - 1.5, TOP - 7, 3, h + 14); }
  if (!pr.clips.length) { ctx.fillStyle = C.ink2; ctx.font = C.txt; ctx.fillText(_t('컷이 없습니다. 컷 추가 버튼을 누르면 현재 뷰로 카메라가 만들어집니다.'), W / 2, H / 2); }
  if (talk()) for (const q of linePlan(pr, cps())) { // 대사 띠: 왼쪽 끝 = 말소리가 나기 시작하는 때, 길이 = 말소리가 나는 동안. 글이 다 안 보여도 늘리지 않는다
    const x = X(q.start), w = Math.max(6, q.dur * V.pps), y = LY(), on = app.lineSel === q.line.id; if (x > W || x + w < 0) continue; ctx.save(); ctx.beginPath(); ctx.roundRect(x, y, w, 21, 3); ctx.fillStyle = on ? C.sel : C.raise; ctx.fill(); ctx.strokeStyle = q.over ? C.red || '#ff5b45' : on ? C.pick : C.ink3; ctx.lineWidth = on || q.over ? 2 : 1; ctx.stroke(); ctx.clip();
    ctx.fillStyle = q.who?.color || C.ink3; ctx.fillRect(x, y, 5, 21); ctx.fillStyle = C.ink; ctx.font = C.txt; ctx.textAlign = 'left'; ctx.fillText(q.line.text, x + 10, y + 15); ctx.restore();
  }
  const px = X(app.editT); ctx.fillStyle = C.acc; ctx.fillRect(px - 0.75, 0, 1.5, H); ctx.beginPath(); ctx.moveTo(px - 6, 0); ctx.lineTo(px + 6, 0); ctx.lineTo(px + 6, 7); ctx.lineTo(px, 13); ctx.lineTo(px - 6, 7); ctx.fill();
  if (drag?.x1 != null) { const a = [drag.x0, drag.y0, drag.x1 - drag.x0, drag.y1 - drag.y0]; ctx.fillStyle = tint(C.acc, 0.2); ctx.fillRect(...a); ctx.strokeStyle = C.acc; ctx.strokeRect(...a); }
  if (drag?.note) { ctx.font = C.txt; const w = ctx.measureText(drag.note).width + 16, x = clamp(drag.px + 12, 4, W - w - 4), y = Math.max(RUL + 2, drag.py - 34); ctx.fillStyle = C.ink; ctx.beginPath(); ctx.roundRect(x, y, w, 24, 5); ctx.fill(); ctx.fillStyle = C.paper; ctx.textAlign = 'left'; ctx.fillText(drag.note, x + 8, y + 16); }
}
function insertAt(d) { const L = layout(app.project).filter((q) => !d.set.includes(q.clip)), mid = T(d.x - d.off) + d.set.reduce((a, c) => a + c.dur, 0) / 2; let s = 0; for (let i = 0; i < L.length; i++) { if (mid < s + L[i].clip.dur / 2) return { i, t: s }; s += L[i].clip.dur; } return { i: L.length, t: s }; }
const hitLine = (x, y) => (talk() && y >= LY() - 2 && y <= LY() + 23 ? linePlan(app.project, cps()).reverse().find((q) => x >= X(q.start) - 2 && x <= X(q.start) + Math.max(6, q.dur * V.pps) + 2) : null);
const lineEdge = (q, x) => { const a = X(q.start), w = Math.max(6, q.dur * V.pps), g = Math.min(7, w / 4); return x > a + w - g ? 'r' : x < a + g ? 'l' : null; }; // 띠의 양 끝: 말 속도 조절
function hit(x, y) {
  if (y < TOP - 4 || y > TOP + clipH() + 3) return null; for (const q of layout(app.project)) { const a = X(q.start), b = X(q.end); if (x < a - 1 || x > b) continue; const lane = y > TOP + clipH() - LANE, cam = byId(app.project, q.clip.cam);
    if (lane && !locked(q.clip.cam)) { let best = null; for (const [t, ks] of keyTimes(cam)) { const d = Math.abs(a + (t - q.clip.srcIn) / q.clip.speed * V.pps - x); if (d < 8 && (!best || d < best.d)) best = { d, t, ks }; } if (best) return { ...q, lane, keys: best.ks, kt: best.t }; }
    const e = Math.min(8, (b - a) / 3); if (!lane || locked(q.clip.cam)) { if (x < a + e) return { ...q, lane, edge: 'l' }; if (x > b - e) return { ...q, lane, edge: 'r' }; } return { ...q, lane }; } return null;
}
// ── 키 완급: 0 = 등속으로 통과, 0.5 = 키에서 부드럽게 멈춤(자동), 1 = 아주 천천히 들어오고 나감 ──
const ends = (tr, k) => { const i = tr.indexOf(k); return [tr[i - 1], tr[i + 1]]; };
function chord(tr, k) { const [a, b] = ends(tr, k), p = a || k, n = b || k; return n.t > p.t ? (n.v - p.v) / (n.t - p.t) : 0; }
function easeOf(tr, k) { const s = chord(tr, k), [a, b] = ends(tr, k), dl = b ? b.t - k.t : k.t - (a?.t ?? k.t - 1), h = b ? [k.rx, k.ry] : [-k.lx, -k.ly], m = h[0] ? h[1] / h[0] : 0; return Math.abs(s) < 1e-6 || Math.abs(m / s) < 0.03 ? clamp(0.5 + (h[0] / (dl || 1) - 1 / 3) / 0.7, 0.5, 1) : clamp(0.5 * (1 - m / s), 0, 0.5); }
function setEase(tr, k, E) { const s = chord(tr, k) * clamp(1 - 2 * E, 0, 1), L = 1 / 3 + Math.max(0, E - 0.5) * 0.7, [a, b] = ends(tr, k), dl = a ? k.t - a.t : 0.3, dr = b ? b.t - k.t : 0.3; Object.assign(k, { m: 'free', br: false, lx: -dl * L, ly: -s * dl * L, rx: dr * L, ry: s * dr * L }); }
const owner = (k) => { for (const c of app.project.cameras) for (const p in c.tracks) if (c.tracks[p].includes(k)) return { c, p, tr: c.tracks[p] }; };

cv.addEventListener('contextmenu', (e) => { e.preventDefault(); if (e.altKey || nav.key) return; const ln = hitLine(...pt(e)); if (ln) { app.lineSel = ln.line.id; app.dirty = true; emit('linemenu', { at: { x: e.clientX, y: e.clientY }, q: ln }); return; } const q = hit(...pt(e)); if (!q) return; if (q.keys) { if (!q.keys.every((k) => app.keySel.has(k))) { app.keySel.clear(); q.keys.forEach((k) => app.keySel.add(k)); emit('keysel'); } } else { if (app.keySel.size) { app.keySel.clear(); emit('keysel'); } if (!app.sels.has(q.clip.cam)) select(q.clip.cam); } app.dirty = true; emit('cutmenu', { x: e.clientX, y: e.clientY }); });
const pt = (e) => { const r = cv.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
cv.addEventListener('pointerdown', (e) => {
  document.activeElement?.blur?.(); const [x, y] = pt(e); cv.setPointerCapture(e.pointerId); e.preventDefault();
  if ((e.altKey && e.button === 2) || nav.key === '2') { drag = { kind: 'zoom', x, zx: x, t: T(x) }; return; }
  if (e.button === 1 || nav.key === '1') { drag = { kind: 'pan', x }; return; } if (e.button) return; const add = e.ctrlKey || e.metaKey;
  if (y < TOP - 6) { app.playing = false; drag = { kind: 'scrub' }; setEditT(snap(T(x))); return; } const ln = hitLine(x, y); if (ln) { app.playing = false; app.lineSel = ln.line.id; const le = lineEdge(ln, x); drag = le ? { kind: 'lrate', x, q: ln, edge: le, a: ln.start, b: ln.start + ln.dur } : { kind: 'line', x, q: ln, s: ln.start }; setEditT(Math.min(ln.start, totalDur(app.project) - minD())); return; } if (app.lineSel) app.lineSel = null; const q = hit(x, y);
  if (!q) { drag = { kind: 'box', x0: x, y0: y, add: add || e.shiftKey, base: add || e.shiftKey ? [...app.sels] : [] }; return; } const c = q.clip, L = layout(app.project);
  if (q.keys) { // 키 선택·이동. 다른 컷의 키는 잠겨 있다
    app.playing = false; if (!app.sels.has(c.cam)) select(c.cam); if (!(add || e.shiftKey) && !q.keys.every((k) => app.keySel.has(k))) app.keySel.clear(); if ((add || e.shiftKey) && q.keys.every((k) => app.keySel.has(k))) q.keys.forEach((k) => app.keySel.delete(k)); else q.keys.forEach((k) => app.keySel.add(k));
    const base = [...app.keySel].map((k) => ({ k, o: owner(k) })).filter((b) => b.o && !locked(b.o.c.id)).map((b) => ({ ...b, t: b.k.t, E: easeOf(b.o.tr, b.k), save: { ...b.k } })); drag = { kind: 'keys', x, y, clip: c, base, px: x, py: y, axis: null }; app.clipId = c.id; const t = q.start + (q.kt - c.srcIn) / c.speed; if (t >= q.start - 1e-6 && t <= q.end) setEditT(Math.min(t, q.end - minD())); emit('keysel'); return;
  }
  const tm = q.edge ? trimNow(e) : null; if (tm === 'roll') { const a = q.edge === 'l' ? q.i - 1 : q.i, A = app.project.clips[a], B = app.project.clips[a + 1]; if (A && B) { drag = { kind: 'roll', x, A, B, da: A.dur, db: B.dur, sb: B.srcIn, add, cam: c.cam, i: q.i, snap: app.objKeys ? snapshot(app.project) : null }; if (drag.snap) { app.keySel.clear(); emit('keysel'); } app.trimHeld = 'roll'; emit('trimmode'); return; } }
  app.playing = false; if (add) { select(c.cam, 'toggle'); anchor = q.i; return; }
  if (e.shiftKey) { const a = anchor ?? activeClip()?.i ?? q.i, [m, n] = [Math.min(a, q.i), Math.max(a, q.i)]; select([...L.slice(m, n + 1).filter((k) => k !== L[q.i]).map((k) => k.clip.cam), c.cam], 'many'); return; }
  const multi = app.sels.has(c.cam) && selClips().length > 1; anchor = q.i; app.clipId = c.id; if (app.editT < q.start || app.editT >= q.end - 1e-6) setEditT(q.start); if (!multi) select(c.cam); if (app.keySel.size) { app.keySel.clear(); emit('keysel'); }
  if (q.lane) { drag = { kind: 'kbox', x0: x, y0: y }; return; } const base = { x, clip: c, dur: c.dur, src: c.srcIn, i: q.i, multi };
  if (q.edge) { drag = { kind: 'trim', edge: q.edge, ...base, tm, obj: app.objKeys, snap: tm === 'stretch' || app.objKeys ? snapshot(app.project) : null }; app.trimHeld = tm === 'stretch' ? tm : 'trim'; emit('trimmode'); if (drag.snap) { app.keySel.clear(); emit('keysel'); } } else if (e.altKey) drag = { kind: 'slip', ...base }; else { const set = multi ? L.filter((k) => app.sels.has(k.clip.cam)).map((k) => k.clip) : [c]; let before = 0; for (const s of set) { if (s === c) break; before += s.dur; } drag = { kind: 'move', ...base, set, off: x - X(q.start) + before * V.pps, on: false }; }
});
cv.addEventListener('pointermove', (e) => {
  const [x, y] = pt(e); const hl = drag ? null : hitLine(x, y); if (hl) { cv.title = ''; cv.style.cursor = lineEdge(hl, x) ? 'ew-resize' : 'grab'; return; } if (!drag) { const q = hit(x, y), hd = q && y < TOP + 22 && handNow().get(q.clip.cam); cv.title = !hd ? '' : hd.made ? _t('직접 만든 컷입니다. 프롬프트를 출력할 때 이 카메라가 반영됩니다') : _t('카메라를 직접 수정한 컷입니다. 프롬프트를 출력할 때 수정한 카메라가 반영됩니다'); cv.style.cursor = q?.keys ? 'move' : q?.edge ? 'ew-resize' : q && !q.lane ? 'grab' : 'default'; return; }
  const d = drag, dt = snap((x - d.x) / V.pps), c = d.clip;
  if (d.kind === 'pan' || d.kind === 'zoom') fitted = false; if (d.kind === 'pan') { V.t0 -= (x - d.x) / V.pps; d.x = x; } else if (d.kind === 'zoom') { V.pps = clamp(V.pps * Math.exp((x - d.x) * 0.008), 3, 3000); V.t0 = d.t - d.zx / V.pps; d.x = x; }
  else if (d.kind === 'scrub') setEditT(snap(T(x)));
  else if (d.kind === 'box') { if (d.x1 == null && Math.hypot(x - d.x0, y - d.y0) < 4) return; d.x1 = x; d.y1 = y; const [a, b] = [Math.min(d.x0, x), Math.max(d.x0, x)], [m, n] = [Math.min(d.y0, y), Math.max(d.y0, y)], got = n < TOP || m > TOP + clipH() ? [] : layout(app.project).filter((q) => X(q.end) > a && X(q.start) < b).map((q) => q.clip.cam); select([...new Set([...d.base, ...got])], 'many'); }
  else if (d.kind === 'kbox') { if (d.x1 == null && Math.abs(x - d.x0) < 4) return; d.x1 = x; d.y1 = y; app.keySel.clear(); const [a, b] = [Math.min(d.x0, x), Math.max(d.x0, x)]; for (const q of layout(app.project)) if (!locked(q.clip.cam)) for (const [t, ks] of keyTimes(byId(app.project, q.clip.cam))) { const k = X(q.start + (t - q.clip.srcIn) / q.clip.speed); if (k >= a && k <= b && t >= q.clip.srcIn - 1e-3 && t <= clipOut(q.clip) + 1e-3) ks.forEach((z) => app.keySel.add(z)); } }
  else if (d.kind === 'keys') {
    d.px = x; d.py = y; if (!d.axis) { if (Math.hypot(x - d.x, y - d.y) < 4) return; d.axis = Math.abs(x - d.x) >= Math.abs(y - d.y) ? 't' : 'e'; } const trs = new Set(d.base.map((b) => b.o.tr));
    if (d.axis === 't') { const m = Math.max(snap((x - d.x) / V.pps * c.speed), -Math.max(0, Math.min(...d.base.map((b) => b.t)))); for (const b of d.base) b.k.t = b.t + m; const f = Math.round(m * app.project.fps); const FP = app.project.fps, n = Math.abs(f), sc = Math.floor(n / FP); d.note = _t`${f > 0 ? '+' : f < 0 ? '-' : ''}${sc ? _t`${sc}초 ` : ''}${n % FP}프레임`; trs.forEach(fixTrack); }
    else { const m = (d.y - y) / 90; let E = 0; for (const b of d.base) { E = clamp(b.E + m, 0, 1); setEase(b.o.tr, b.k, E); } E = d.base.length ? clamp(d.base[0].E + m, 0, 1) : 0; d.note = _t`완급 ${Math.round(E * 100)}%  ${E < 0.15 ? _t('등속으로 통과') : E < 0.4 ? _t('조금 부드럽게') : E < 0.65 ? _t('부드럽게 멈춤') : _t('아주 천천히 출발·도착')}`; } touch(); emit('keysel');
  }
  else if (d.kind === 'trim' && d.snap) { if (!d.ch && Math.abs(x - d.x) < 2) return; d.ch = true; const r = stretch(app.project, c, Math.max(minD(), d.dur + (d.edge === 'r' ? dt : -dt)), d.snap, { obj: d.obj, cam: d.tm === 'stretch' ? 'scale' : d.edge === 'l' ? 'left' : 'keep' }); d.px = x; d.py = y; d.note = _t`${tc(c.dur * app.project.fps, app.project.fps)}  속도 ×${+(1 / r.k).toFixed(2)}  ${d.tm !== 'stretch' ? _t('오브젝트만') : d.obj ? _t('카메라와 오브젝트') : _t('카메라만')}`; touch(); const L = layout(app.project)[d.i]; setEditT(d.edge === 'r' ? L.end - minD() : L.start); }
  else if (d.kind === 'trim') { d.ch = true; if (d.edge === 'r') ripple(app.project, c, () => { c.dur = Math.max(minD(), d.dur + dt); }); else { const m = clamp(dt, -d.src / c.speed, d.dur - minD()); c.dur = d.dur - m; c.srcIn = d.src + m * c.speed; } d.px = x; d.py = y; d.note = tc(c.dur * app.project.fps, app.project.fps); touch(); const L = layout(app.project)[d.i]; setEditT(d.edge === 'r' ? L.end - minD() : L.start); }
  else if (d.kind === 'lrate') { if (!d.ch && Math.abs(x - d.x) < 3) return; d.ch = true; const l = d.q.line, c0 = d.q.q.start, m = snap((d.edge === 'r' ? d.b : d.a) + (x - d.x) / V.pps), f = fitRate(app.project, l, d.edge === 'r' ? m - d.a : d.b - Math.max(c0, m), cps()); l.rate = f.rate; if (d.edge === 'l') l.at = Math.max(0, d.b - f.dur - c0); d.px = x; d.py = y; d.note = _t`${f.dur.toFixed(1)}초  말 속도 ×${f.real.toFixed(2)}${f.real >= 2.4 ? _t(' (가장 빠름)') : f.real <= 0.42 ? _t(' (가장 느림)') : ''}`; touch(); }
  else if (d.kind === 'line') { if (!d.ch && Math.abs(x - d.x) < 4) return; d.ch = true; const s = clamp(snap(d.s + (x - d.x) / V.pps), 0, totalDur(app.project) - minD()), to = layout(app.project).find((k) => s < k.end - 1e-6) || layout(app.project).at(-1), l = d.q.line, from = app.project.clips.find((k) => k.lines?.includes(l)); if (from !== to.clip) { from.lines = from.lines.filter((k) => k !== l); (to.clip.lines ||= []).push(l); } l.at = s - to.start; touch(); setEditT(s); }
  else if (d.kind === 'slip') { c.srcIn = Math.max(0, d.src - dt * c.speed); touch(); setEditT(app.editT); }
  else if (d.kind === 'roll') { if (d.snap && !d.ch && Math.abs(x - d.x) < 3) return; const m = clamp(dt, d.snap ? minD() - d.da : Math.max(minD() - d.da, -d.sb / d.B.speed), d.db - minD()); if (d.snap) { stretch(app.project, d.A, d.da + m, d.snap, { cam: 'keep', obj: true }); stretch(app.project, d.B, d.db - m, undefined, { cam: 'left', obj: true }); } else { d.A.dur = d.da + m; d.B.dur = d.db - m; d.B.srcIn = d.sb + m * d.B.speed; } if (Math.abs(x - d.x) > 2) d.ch = true; d.px = x; d.py = y; const F = app.project.fps; d.note = `${tc(d.A.dur * F, F)} | ${tc(d.B.dur * F, F)}`; touch(); setEditT(app.editT); }
  else if (d.kind === 'move') { if (Math.abs(x - d.x) > 5) d.on = true; if (d.on) { d.x = x; cv.style.cursor = 'grabbing'; } } app.dirty = true;
});
export function mergeKeys(trs, keep) { for (const tr of trs) { for (let i = tr.length - 1; i > 0; i--) if (Math.abs(tr[i].t - tr[i - 1].t) < 0.004) tr.splice(keep.has(tr[i]) ? i - 1 : i, 1); fixTrack(tr); } } // 같은 프레임에 겹치면 옮긴 키를 남긴다
const up = (e) => {
  const d = drag; drag = null; if (!d) return; cv.style.cursor = ''; if (app.trimHeld) { app.trimHeld = null; emit('trimmode', e); } const cancel = e.type === 'pointercancel';
  if (d.kind === 'move' && d.on && !cancel) { const at = insertAt(d), cl = app.project.clips.filter((c) => !d.set.includes(c)); cl.splice(at.i, 0, ...d.set); app.project.clips = cl; commit(true); setEditT(layout(app.project)[at.i].start); } else if (d.kind === 'move' && d.multi) select(d.clip.cam);
  else if (d.kind === 'keys' && d.axis) { mergeKeys(new Set(d.base.map((b) => b.o.tr)), app.keySel); commit(true); } else if (d.kind === 'box' && d.x1 == null && !d.add) select(null); else if (d.kind === 'kbox') emit('keysel'); else if (d.kind === 'roll' && !d.ch && d.add) { select(d.cam, 'toggle'); anchor = d.i; } else if (['trim', 'slip', 'roll', 'line', 'lrate'].includes(d.kind)) commit(true); app.dirty = true;
};
cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
cv.addEventListener('dblclick', (e) => { const ln = hitLine(...pt(e)); if (ln) { emit('editline', ln.line.id); return; } const q = hit(...pt(e)); if (q) emit('opencurve', q.clip.cam); });
cv.addEventListener('wheel', (e) => { e.preventDefault(); const x = pt(e)[0], t = T(x); fitted = false; if (e.shiftKey) V.t0 += (e.deltaY || e.deltaX) * 0.5 / V.pps; else { V.pps = clamp(V.pps * Math.exp(-e.deltaY * 0.0015), 3, 3000); V.t0 = t - x / V.pps; } app.dirty = true; }, { passive: false });

export function newCut() { // 현재 편집 뷰 시점으로 카메라와 컷을 만든다
  const pr = app.project, a = activeClip(), at = a ? a.i + 1 : 0, c = newCamera(nextCamName(pr)), v = editorPose();
  Object.assign(c.p, { 'pos.x': v.pos.x, 'pos.y': v.pos.y, 'pos.z': v.pos.z, 'rot.h': v.h, 'rot.p': v.p, focal: 35 });
  const k = addCut(pr, c, { at }); app.clipId = k.id; commit(true); setEditT(layout(pr)[at].start); select(c.id); frameCuts();
}
export function splitCut() { // 컷당 카메라 하나를 유지하기 위해 뒤쪽 조각에는 카메라 복제본을 준다
  const a = activeClip(), pr = app.project; if (!a) return; const off = snap(app.editT) - a.start; if (off < minD() / 2 || off > a.clip.dur - minD() / 2) return;
  const cam = byId(pr, a.clip.cam), cp = JSON.parse(JSON.stringify(cam)); cp.id = uid('c'); cp.name = nextCamName(pr); pr.cameras.splice(pr.cameras.indexOf(cam) + 1, 0, cp);
  const LN = a.clip.lines || [], k = { ...a.clip, id: uid('k'), cam: cp.id, dur: a.clip.dur - off, srcIn: a.clip.srcIn + off * a.clip.speed, lines: LN.filter((l) => l.at >= off - 1e-6).map((l) => ({ ...l, at: l.at - off })) }; if (LN.length) a.clip.lines = LN.filter((l) => l.at < off - 1e-6); a.clip.dur = off; pr.clips.splice(a.i + 1, 0, k); app.clipId = k.id; commit(true); setEditT(a.start + off); select(cp.id);
}
export function dupCut() { // 여러 개를 골랐으면 마지막 컷 뒤에 묶음으로 복제
  const pr = app.project, picks = selClips().length ? selClips() : [activeClip()?.clip].filter(Boolean); if (!picks.length) return; let at = pr.clips.indexOf(picks.at(-1)) + 1; const ids = [], first = at;
  for (const c of picks) { const cam = byId(pr, c.cam), cp = JSON.parse(JSON.stringify(cam)); cp.id = uid('c'); cp.name = nextCamName(pr); pr.cameras.push(cp); pr.clips.splice(at++, 0, { ...c, id: uid('k'), cam: cp.id, lines: (c.lines || []).map((l) => ({ ...l, id: uid('l') })) }); ids.push(cp.id); }
  app.clipId = pr.clips[first].id; commit(true); setEditT(layout(pr)[first].start); select(ids, 'many');
}
export function deleteCut(camId) {
  const pr = app.project, ids = camId ? [camId] : selClips().length ? selClips().map((c) => c.cam) : [activeClip()?.clip.cam].filter(Boolean); if (!ids.length) return; pr.clips = pr.clips.filter((c) => !ids.includes(c.cam)); pr.cameras = pr.cameras.filter((c) => !ids.includes(c.id));
  app.clipId = null; ids.forEach((id) => app.sels.delete(id)); if (!app.sels.has(app.sel)) app.sel = [...app.sels].at(-1) || null; if (!app.sels.has(app.camPin)) app.camPin = null; commit(true); setEditT(Math.min(app.editT, totalDur(pr))); emit('select');
}
export const dragging = () => !!drag;
on('struct', () => { app.dirty = true; }); on('doc', () => requestAnimationFrame(frameCuts)); void hover;
export const debug = { X, get lane() { return TOP + clipH() - LANE / 2; }, get mid() { return TOP + 40; }, easeOf };
