// 뷰포트: 화면 분할, 시네마4D 내비게이션, 기즈모, 선택
import { _t, key as osKey } from './i18n.js';
import * as THREE from 'three';
import { TransformControls } from 'three/addons/controls/TransformControls.js';
import { app, on, emit, activeClip, activeCam, selected, selection, select, setVec, commit, touch, setSceneT, setEditT, panelCam, wholeMove, offsetAll, scaleAll } from './state.js';
import { val, clamp, D2R, R2D, uid, uniqueName, pickColor, heading, byId, layout, clipOut, tc } from './model.js';
import { evalCamera, rawPose, vfov, targetPoint } from './rig.js';
import * as S from './scene3d.js';
import { Post } from './post.js';
import { C } from './theme.js';
import { splitter, h, ib, tip, toast } from './ui.js';
import { icon } from './icons.js';
import * as CB from './camerabar.js';

export const VIEWS = { persp: _t('퍼스펙티브'), camera: _t('카메라 (출력)'), top: _t('탑'), right: _t('라이트'), front: _t('프론트') };
const box = document.getElementById('view');
// 카메라로 보는 뷰는 둘: 'camera' = 재생 위치의 출력 화면(처음엔 잠김), 'cut:<카메라 id>' = 고른 컷의 카메라.
// 뷰를 움직이면 p.free 에 임시 시점이 생기고, 적용을 눌러야 카메라가 바뀐다
export const isShot = (v) => v === 'camera' || v.startsWith('cut:'), camOf = (p) => (p.view === 'camera' ? activeCam() : byId(app.project, p.view.slice(4)));
let camLock = true, lastPane = null; const locked = (p) => p.view === 'camera' && camLock, freeOf = (p) => (p.free && !app.playing && !app.rendering && p.free.cam === camOf(p)?.id ? p.free : null);
export const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.shadowMap.enabled = true; renderer.setClearColor(C.well || '#222222'); renderer.autoClear = false; box.prepend(renderer.domElement);
export const post = new Post(renderer);
export const quality = { level: 0, steps: [Math.min(devicePixelRatio, 2), 1, 0.75, 0.5] };

const proxy = new THREE.Object3D(); proxy.rotation.order = 'YXZ'; S.scene.add(proxy);
export const nav = { key: null };
// 뷰 오른쪽 위 조작 버튼: 누른 채 끌면 바로 움직이고, 한 번 누르면 켜져서 뷰를 그냥 끌어도 그 동작을 한다
let navTool = null; const NAV = {
  orbit: ['spin', _t('화면 회전'), _t('커서 아래 지점을 중심으로 돕니다'), 'l', _t('왼쪽 드래그'), '3'],
  pan: ['hand', _t('화면 이동 (패닝)'), _t('보는 방향은 그대로 두고 상하좌우로 옮깁니다'), 'm', _t('가운데 드래그'), '1'],
  dolly: ['zoom', _t('줌'), _t('커서 아래 지점으로 다가가거나 물러납니다'), 'r', _t('오른쪽 드래그'), '2'],
};
export const navOn = () => navTool;
export function setNav(k) { if (navTool === k) return; navTool = k; panes.forEach((p) => { for (const n in NAV) { p.navB[n].classList.toggle('on', n === k); p.navB[n].setAttribute('aria-pressed', String(n === k)); } p.el.classList.toggle('nav', !!k); }); }
const MOUSE = { l: 'M11 1.500V12H1.500V11A9.500 9.500 0 0111 1.500z', r: 'M11 1.500V12h9.500V11A9.500 9.500 0 0011 1.500z', m: 'M9 5a2 2 0 014 0v3a2 2 0 01-4 0z' };
const mouse = (b) => { const e = h('span', { className: 'mouse', 'aria-hidden': 'true' }); e.innerHTML = `<svg viewBox="0 0 22 30" width="22" height="30" fill="none" stroke="currentColor" stroke-width="1.3"><path class="hit" d="${MOUSE[b]}"/><rect x="1.500" y="1.500" width="19" height="27" rx="9.500"/><path d="M1.500 12h19${b === 'm' ? '' : 'M11 1.500V12'}"/></svg>`; return e; };
const lockMsg = () => _t('카메라 뷰가 잠겨 있습니다. 왼쪽 위 자물쇠를 풀면 움직일 수 있습니다');
function navBar(p) {
  p.navB = {}; p.navEl = h('div', { className: 'vnav', role: 'group', 'aria-label': _t('화면 조작') });
  for (const kind in NAV) {
    const [ic, name, what, btn, how, key] = NAV[kind]; let g = null, moved = false;
    const stuck = () => isShot(p.view) && (locked(p) || !camOf(p)), b = p.navB[kind] = ib(ic, name, () => { if (moved) { moved = false; return; } if (stuck()) toast(lockMsg()); else setNav(navTool === kind ? null : kind); }, { size: 17 });
    b.setAttribute('aria-label', name); b.setAttribute('aria-pressed', 'false');
    b.tipBody = () => [h('b', {}, name), h('p', {}, what), h('div', { className: 'how' }, h('kbd', {}, osKey('Alt')), '+', mouse(btn), h('span', {}, how)), kind === 'dolly' ? h('p', {}, _t('마우스 휠로도 됩니다')) : null, h('p', {}, h('kbd', {}, key), ' ', _t('키를 누르고 드래그해도 됩니다')), h('p', {}, _t('이 버튼을 누른 채 끌거나, 한 번 눌러 켠 뒤 화면을 드래그해도 됩니다')), locked(p) ? h('p', { className: 'warn' }, lockMsg()) : isShot(p.view) ? h('p', {}, _t('움직인 뒤 ‘카메라에 적용’을 눌러야 카메라가 바뀝니다')) : null].filter(Boolean);
    b.onpointerdown = (e) => { moved = false; if (e.button || stuck()) return; hoverPane = p; g = { x: e.clientX, y: e.clientY, piv: null }; b.setPointerCapture(e.pointerId); };
    b.onpointermove = (e) => {
      if (!g) return; const dx = e.clientX - g.x, dy = e.clientY - g.y; if (!moved) { if (Math.hypot(dx, dy) < 4) return; moved = true; saveView(p); const r = p.el.getBoundingClientRect(), f = isShot(p.view) ? fit(p) : { x: 0, y: 0, w: r.width, h: r.height }; g.piv = pivotFor(p, { clientX: r.left + f.x + f.w / 2, clientY: r.top + f.y + f.h / 2 }, kind); } // 버튼은 구석에 있으므로 화면 가운데를 중심점으로 쓴다
      g.x = e.clientX; g.y = e.clientY; if (dx || dy) { move(p, kind, dx, dy, g.piv); if (p.free) p.free.all = e.shiftKey; }
    };
    b.onpointerup = b.onpointercancel = () => { g = null; }; p.navEl.append(b);
  }
  p.navFit = ib('fit', _t('전체 보기|H'), () => frameView(p), { size: 17 }); p.navEl.append(p.navFit); p.el.append(p.navEl);
}
export const panes = ['persp', 'camera', 'top', 'front'].map((view, i) => {
  const el = document.createElement('div'); el.className = 'pane'; box.append(el);
  const surf = document.createElement('div'); surf.className = 'surf'; el.append(surf);
  const p = { i, view, el, surf, rect: { x: 0, y: 0, w: 1, h: 1 }, ed: { pos: new THREE.Vector3(7, 5, 10), h: 35, p: -20, depth: 13 }, or: { c: new THREE.Vector3(0, 1, 0), z: 14 }, undo: [],
    persp: new THREE.PerspectiveCamera(45, 1, 0.05, 900), ortho: new THREE.OrthographicCamera(-1, 1, 1, -1, -500, 900) };
  const hud = document.createElement('div'); hud.className = 'hud';
  p.dd = h('select', { 'aria-label': _t('뷰 종류') }); p.info = h('span'); p.lock = ib('lock', '', () => setLock(!camLock)); navBar(p); hud.append(p.dd, p.lock, p.info); p.free = null; viewList(p); new ResizeObserver(() => el.style.setProperty('--hud', hud.offsetWidth + 'px')).observe(hud); /* 카메라 뷰 도구줄이 이만큼 자리를 비운다 */ p.dd.value = view; p.dd.onchange = () => { chooseView(p, p.dd.value); p.dd.blur(); }; el.append(hud);
  p.bar = h('div', { className: 'fbar', hidden: true }, h('button', { type: 'button', className: 'pri', tip: _t('지금 보이는 시점을 이 카메라의 위치와 회전으로 넣습니다'), onclick: () => applyView(camOf(p), p) }, icon('check', 15), p.applyT = h('span', {}, _t('카메라에 적용'))), h('button', { type: 'button', tip: _t('움직인 시점을 버리고 카메라 시점으로 돌아갑니다'), onclick: () => { p.free = null; app.dirty = true; } }, icon('undo', 15), _t('취소'))); el.append(p.bar);
  p.frame = document.createElement('div'); p.frame.className = 'guide'; el.append(p.frame);
  p.gizmo = new TransformControls(p.persp, surf); p.gizmo.setSize(0.85);
  p.gw = new THREE.Group(); p.gw.add(p.gizmo.getHelper()); S.scene.add(p.gw);
  p.gizmo.addEventListener('dragging-changed', (e) => gizmoDrag(p, e.value));
  p.gizmo.addEventListener('objectChange', gizmoMove); p.gizmo.addEventListener('change', () => (app.dirty = true));
  bindNav(p); return p;
});
function viewList(p) { // 뷰 고르기 목록: 기본 뷰와 컷별 카메라
  const pr = app.project, cams = [...new Set(pr.clips.map((c) => c.cam))].map((id) => byId(pr, id)).filter(Boolean), sig = JSON.stringify(cams.map((c) => [c.id, c.name])); if (p.listSig !== sig) { p.listSig = sig; p.dd.replaceChildren(...Object.entries(VIEWS).map(([k, n]) => h('option', { value: k }, n)), h('optgroup', { label: _t('컷별 카메라') }, cams.map((c) => h('option', { value: 'cut:' + c.id }, c.name)))); }
  if (p.view.startsWith('cut:') && !cams.some((c) => 'cut:' + c.id === p.view)) { p.view = 'persp'; p.free = null; } p.dd.value = p.view; showLock(p);
}
function showLock(p) { p.lock.hidden = p.view !== 'camera'; p.lock.replaceChildren(icon(camLock ? 'lock' : 'unlock', 17)); p.lock.classList.toggle('on', !camLock); tip(p.lock, camLock ? _t('잠겨 있어 카메라를 움직일 수 없습니다. 누르면 잠금 해제') : _t('잠금이 풀려 있습니다. 누르면 다시 잠급니다')); p.lock.setAttribute('aria-label', camLock ? _t('카메라 뷰 잠금 해제') : _t('카메라 뷰 잠그기')); p.el.classList.toggle('locked', locked(p)); p.navB.orbit.hidden = p.view !== 'persp' && !isShot(p.view); p.navFit.hidden = isShot(p.view); }
export function setLock(v) { camLock = v; panes.forEach((p) => { if (v && p.view === 'camera') p.free = null; if (!v && p.view === 'camera') lastPane = p; showLock(p); }); if (!v) toast(_t('카메라 뷰를 드래그해서 움직인 뒤 ‘카메라에 적용’을 누르세요.')); app.dirty = true; }
function chooseView(p, v) { // 컷 카메라를 고르면 재생 위치를 그 컷으로 옮기고 속성 창에 그 카메라를 띄운다
  setView(p, v); lastPane = p; if (!v.startsWith('cut:')) return; const id = v.slice(4), q = layout(app.project).find((k) => k.clip.cam === id); if (q && activeCam()?.id !== id) { app.playing = false; setEditT(q.start); } select(id, 'set', { pin: true });
}
// 카메라 뷰 도구줄(필터·출력)은 하나만 만들어 카메라 뷰가 있는 칸으로 옮긴다
let barPane = null; const barSize = new ResizeObserver(() => (app.dirty = true)); barSize.observe(CB.top); barSize.observe(CB.bottom);
function placeBars() { const p = panes.find((q) => q.on && q.view === 'camera') || null; if (p === barPane) return; barPane = p; if (p) p.el.append(CB.top, CB.bottom); else { CB.top.remove(); CB.bottom.remove(); } }
export function showOutput() { if (!panes.some((p) => p.on && p.view === 'camera')) { const p = panes.find((q) => q.on && q.i > 0); if (p) setView(p, 'camera'); else { setView(panes[1], 'camera'); setLayout('dual'); } } CB.bottom.classList.remove('flash'); void CB.bottom.offsetWidth; CB.bottom.classList.add('flash'); }
const sx = document.createElement('div'), sy = document.createElement('div'); sx.id = 's-vx'; sy.id = 's-vy'; box.append(sx, sy);
splitter(sx, { v: '--vx', def: 50, min: 15, max: 85, axis: 'x', unit: '', base: () => box.clientWidth }); splitter(sy, { v: '--vy', def: 50, min: 15, max: 85, axis: 'y', unit: '', base: () => box.clientHeight });
const share = (n) => (parseFloat(getComputedStyle(document.documentElement).getPropertyValue(n)) || 50) / 100;
new MutationObserver(() => { const k = share('--vx') + '|' + share('--vy'); if (k !== shareSig) { shareSig = k; resize(); } }).observe(document.documentElement, { attributes: true, attributeFilter: ['style'] }); let shareSig = '';
export let layoutMode = 'dual', maxPane = -1;
export function setLayout(m, max = -1) { layoutMode = m; maxPane = max; resize(); emit('layout'); }
export function toggleMax(p) { if (maxPane >= 0) setLayout(layoutMode); else if (layoutMode === 'single') setLayout('quad'); else setLayout(layoutMode, p.i); }
export function setView(p, v) { if (v === 'camera') panes.forEach((q) => { if (q !== p && q.view === 'camera') { q.view = p.view === 'camera' ? 'persp' : p.view; q.dd.value = q.view; q.free = null; showLock(q); } }); p.view = v; p.dd.value = v; p.free = null; showLock(p); placeBars(); app.dirty = true; }
export let hoverPane = panes[0];

export function resize() {
  const W = box.clientWidth, H = box.clientHeight; if (!W || !H) return;
  renderer.setPixelRatio(quality.steps[quality.level]); renderer.setSize(W, H);
  const show = maxPane >= 0 ? [maxPane] : { single: [0], dual: [0, 1], quad: [0, 1, 2, 3] }[layoutMode];
  const cols = show.length > 1 ? 2 : 1, rows = show.length > 2 ? 2 : 1, cx = cols > 1 ? Math.round(W * share('--vx')) : W, cy = rows > 1 ? Math.round(H * share('--vy')) : H;
  sx.style.display = cols > 1 ? '' : 'none'; sy.style.display = rows > 1 ? '' : 'none'; sx.style.left = cx - 3 + 'px'; sy.style.top = cy - 3 + 'px';
  panes.forEach((p) => {
    const k = show.indexOf(p.i); p.on = k >= 0; p.el.style.display = p.on ? '' : 'none'; if (!p.on) return;
    const c = k % cols, r = Math.floor(k / cols); p.rect = { x: c ? cx : 0, y: r ? cy : 0, w: c ? W - cx : cx, h: r ? H - cy : cy };
    Object.assign(p.el.style, { left: p.rect.x + 'px', top: p.rect.y + 'px', width: p.rect.w + 'px', height: p.rect.h + 'px' });
  });
  placeBars(); app.dirty = true;
}new ResizeObserver(resize).observe(box);

// 카메라 뷰의 출력 화면 비율 영역
function fit(p) {
  const a = app.project.width / app.project.height, m = 8, t = p === barPane ? CB.top.offsetTop + CB.top.offsetHeight + m : 36, b = p === barPane ? CB.bottom.offsetHeight + m : m, H = Math.max(40, p.rect.h - t - b); let w = Math.max(40, p.rect.w - m * 2), h = w / a;
  if (h > H) { h = H; w = h * a; }
  return { x: Math.round((p.rect.w - w) / 2), y: Math.round(t + (H - h) / 2), w: Math.round(w), h: Math.round(h) };
}const orthoRot = { top: [-90, 0], front: [0, 0], right: [0, 90] };
function setupCam(p) {
  if (isShot(p.view)) return viewCam(p, camOf(p));
  const { w, h } = p.rect;
  if (p.view === 'persp') { const c = p.persp; c.fov = 45; c.aspect = w / h; c.position.copy(p.ed.pos); c.rotation.set(p.ed.p * D2R, p.ed.h * D2R, 0, 'YXZ'); c.updateProjectionMatrix(); c.updateMatrixWorld(); return c; }
  const c = p.ortho, z = p.or.z / 2; c.top = z; c.bottom = -z; c.right = z * w / h; c.left = -c.right; const [rx, ry] = orthoRot[p.view];
  c.rotation.set(rx * D2R, ry * D2R, 0, 'YXZ'); c.position.copy(p.or.c); c.updateProjectionMatrix(); c.updateMatrixWorld(); return c;
}
const outCam = new THREE.PerspectiveCamera(), vpBg = new THREE.Color();
export function shotCamera(cam, t, bypass = false) {
  const e = evalCamera(app.project, cam, t, app.rev, bypass);
  outCam.fov = vfov(app.project, e.focal); outCam.aspect = app.project.width / app.project.height; outCam.near = 0.05; outCam.far = 900;
  outCam.position.copy(e.pos); outCam.quaternion.copy(e.quat); outCam.updateProjectionMatrix(); outCam.updateMatrixWorld(); return outCam;
}
function viewCam(p, cam) { // 카메라 뷰에 보일 시점: 움직인 뒤에는 임시 시점, 아니면 실제 카메라
  const f = freeOf(p); if (!f) return shotCamera(cam, app.sceneT, app.bypassRig || !app.showRig);
  const c = p.persp; c.fov = vfov(app.project, val(cam, 'focal', app.sceneT)); c.aspect = app.project.width / app.project.height; c.position.copy(f.pos); c.rotation.set(f.p * D2R, f.h * D2R, f.b * D2R, 'YXZ'); c.updateProjectionMatrix(); c.updateMatrixWorld(); return c;
}
export function hideHelpers(hide) { S.gridMode(hide); S.camRoot.visible = !hide; S.pathRoot.visible = !hide && S.pathKeys.length > 0; if (hide) panes.forEach((p) => (p.gw.visible = false)); }

const cutFrame = (f) => { const a = activeClip(); return a ? Math.max(0, Math.round((app.sceneT - a.clip.srcIn) / a.clip.speed * app.project.fps)) : f; };
export function render(frame) {
  const pr = app.project, sel = selected();
  S.update(app.sceneT, sel); syncProxy(sel);
  renderer.setRenderTarget(null); renderer.setScissorTest(false); renderer.setClearColor(C.well || '#222222'); renderer.clear();
  const H = box.clientHeight;
  for (const p of panes) {
    if (!p.on) continue;
    const ny = p === barPane ? CB.top.offsetTop + CB.top.offsetHeight + 7 : p.rect.w < 250 ? 36 : 6, nt = ny + 'px'; if (p.navEl.style.top !== nt) p.navEl.style.top = nt; // 도구줄 아래. 좁은 뷰에서는 뷰 이름 아래
    const isCam = isShot(p.view), r = p.rect, cam = isCam ? camOf(p) : null; if (!isCam || !cam || !freeOf(p)) p.bar.hidden = true;
    p.frame.style.display = isCam ? '' : 'none'; p.el.classList.toggle('cam', isCam);
    if (isCam) {
      hideHelpers(true); p.gizmo.enabled = false;
      if (!cam) { p.info.textContent = _t('카메라 없음'); p.frame.style.display = 'none'; continue; }
      const f = fit(p); Object.assign(p.frame.style, { left: f.x + 'px', top: f.y + 'px', width: f.w + 'px', height: f.h + 'px' });
      const vp = { x: r.x + f.x, y: H - r.y - f.y - f.h, w: f.w, h: f.h }, c = viewCam(p, cam); if (freeOf(p)) { p.bar.hidden = false; const T = wholeMove() || p.free.all ? _t('키 전체에 적용') : _t('카메라에 적용'); if (p.applyT.textContent !== T) p.applyT.textContent = T; p.bar.style.left = f.x + 'px'; p.bar.style.width = f.w + 'px'; p.bar.style.top = Math.max(f.y + 8, f.w < 440 ? ny + 34 : 0) + 'px'; }
      renderer.autoClear = true;
      if (pr.filters.on && p.view === 'camera') post.render(S.scene, c, pr.width, pr.height, pr.filters, cutFrame(frame), vp);
      else { renderer.setViewport(vp.x, vp.y, vp.w, vp.h); renderer.setScissor(vp.x, vp.y, vp.w, vp.h); renderer.setScissorTest(true); renderer.render(S.scene, c); }
      p.info.textContent = `${val(cam, 'focal', app.sceneT).toFixed(0)}mm  ${cam.name}`;
    } else {
      const c = setupCam(p), sky = S.scene.background; hideHelpers(false); S.scene.background = vpBg.set(C.vp || '#5b5b5b');
      panes.forEach((q) => (q.gw.visible = q === p && !app.playing));
      p.gizmo.camera = c; p.gizmo.enabled = !app.playing;
      const y = H - r.y - r.h; renderer.autoClear = true;
      renderer.setViewport(r.x, y, r.w, r.h); renderer.setScissor(r.x, y, r.w, r.h); renderer.setScissorTest(true); renderer.render(S.scene, c); S.scene.background = sky; p.info.textContent = '';
    }
    renderer.autoClear = false;
  }
}

// ── 기즈모 ──
let dragSnap = null, dragging = false, lastH = 0, grab = null;
// Shift 를 누르고 있거나 ‘키 전체 이동’이 켜져 있으면 키를 더하지 않고 전체를 옮긴다. 끄는 도중에 바꿔도 처음 상태에서 다시 계산한다
function hold(v) { v = v && (dragging || app.hover === 'view'); if (v === app.moveHeld) return; app.moveHeld = v; emit('movemode'); if (dragging && grab?.all != null) gizmoMove(); }
const onField = (e) => /^(INPUT|TEXTAREA|SELECT)$/.test(e.target?.tagName || ''); addEventListener('pointermove', (e) => hold(e.shiftKey), true); addEventListener('pointerdown', (e) => hold(e.shiftKey), true); addEventListener('keydown', (e) => { if (e.key === 'Shift' && !onField(e)) hold(true); }); addEventListener('keyup', (e) => { if (e.key === 'Shift') hold(false); }); addEventListener('blur', () => hold(false));
const turnOf = () => { const r = new THREE.Euler().setFromQuaternion(proxy.quaternion, 'YXZ'); return { h: r.y * R2D, p: r.x * R2D, b: r.z * R2D }; }, sizeOf = () => proxy.scale.toArray().map((v) => Math.max(0.01, Math.abs(v)));
function syncProxy(sel) {
  const m = { move: 'translate', rotate: 'rotate', scale: 'scale' }[app.tool];
  for (const p of panes) { const okay = sel && m && !(sel.kind === 'camera' && m === 'scale'); if (okay) { if (p.gizmo.object !== proxy) p.gizmo.attach(proxy); p.gizmo.setMode(m); p.gizmo.setSpace(app.tool === 'move' ? 'world' : 'local'); } else if (p.gizmo.object) p.gizmo.detach(); }
  if (!sel || dragging) return;
  const t = app.sceneT;
  if (sel.kind === 'camera') { const r = rawPose(app.project, sel, t); proxy.position.copy(r.pos); proxy.quaternion.copy(r.quat); proxy.scale.setScalar(1); } else {
    proxy.position.set(val(sel, 'pos.x', t), val(sel, 'pos.y', t), val(sel, 'pos.z', t));
    proxy.rotation.set(val(sel, 'rot.p', t) * D2R, heading(sel, t) * D2R, val(sel, 'rot.b', t) * D2R, 'YXZ'); proxy.scale.set(val(sel, 'scl.x', t), val(sel, 'scl.y', t), val(sel, 'scl.z', t));
  }
  proxy.updateMatrixWorld();
}
let ctrlAtDown = false; const lastPos = new THREE.Vector3();
function gizmoDrag(p, on) {
  const e = selected(); dragging = on; if (!e) return;
  if (on) { dragSnap = JSON.stringify(e); lastH = val(e, 'rot.h', app.sceneT); app.bypassRig = true; const es = app.tool === 'move' && e.kind === 'object' ? selection().filter((s) => s.kind === 'object') : [e]; lastPos.copy(proxy.position); grab = { es, all: null, base: JSON.stringify(es.map((q) => [q.p, q.tracks])), pos: proxy.position.clone(), rot: turnOf(), scl: sizeOf(), h: lastH }; Object.assign(grab, { r: grab.rot, s: grab.scl }); return; }
  app.bypassRig = false; grab = null;
  if (ctrlAtDown && e.kind === 'object' && selection().length < 2) { // Ctrl+드래그 = 복사 (C4D)
    const list = app.project.objects, orig = JSON.parse(dragSnap), copy = JSON.parse(JSON.stringify(e));
    list[list.indexOf(e)] = orig; copy.id = uid('o'); copy.name = uniqueName(app.project, orig.name); copy.colorLock = false; delete copy.same; copy.color = pickColor(app.project, copy); list.push(copy); select(copy.id);
  }
  commit(true);
}
const unwrap = (h, ref) => h + Math.round((ref - h) / 360) * 360;
function gizmoMove() {
  const e = selected(); if (!e || !dragging || !grab) return; const t = app.sceneT, all = wholeMove(), G = grab;
  if (G.all !== all) { if (G.all != null) { JSON.parse(G.base).forEach(([p, tr], i) => Object.assign(G.es[i], { p, tracks: tr })); lastPos.copy(G.pos); G.r = G.rot; G.s = G.scl; lastH = G.h; if (app.keySel.size) { app.keySel.clear(); emit('keysel'); } } G.all = all; }
  if (all) {
    if (app.tool === 'move') { const d = proxy.position.clone().sub(lastPos); lastPos.copy(proxy.position); for (const q of G.es) for (const a of ['x', 'y', 'z']) if (d[a]) offsetAll(q, 'pos.' + a, d[a]); }
    else if (app.tool === 'rotate') { const n = turnOf(); for (const a of ['h', 'p', 'b']) { n[a] = unwrap(n[a], G.r[a]); if (n[a] !== G.r[a]) offsetAll(e, 'rot.' + a, n[a] - G.r[a]); } G.r = n; }
    else if (e.kind === 'object') { const n = sizeOf(); ['x', 'y', 'z'].forEach((a, i) => { if (n[i] !== G.s[i]) scaleAll(e, 'scl.' + a, n[i] / G.s[i]); }); G.s = n; }
  } else if (app.tool === 'move') { const d = proxy.position.clone().sub(lastPos); lastPos.copy(proxy.position); for (const q of e.kind === 'object' ? selection().filter((s) => s.kind === 'object') : [e]) setVec(q, 'pos.', { x: val(q, 'pos.x', t) + d.x, y: val(q, 'pos.y', t) + d.y, z: val(q, 'pos.z', t) + d.z }); }
  else if (app.tool === 'rotate') { const r = new THREE.Euler().setFromQuaternion(proxy.quaternion, 'YXZ'); lastH = unwrap(r.y * R2D, lastH); setVec(e, 'rot.', { h: lastH, p: r.x * R2D, b: r.z * R2D }); }
  else if (e.kind === 'object') setVec(e, 'scl.', { x: Math.max(0.01, Math.abs(proxy.scale.x)), y: Math.max(0.01, Math.abs(proxy.scale.y)), z: Math.max(0.01, Math.abs(proxy.scale.z)) });
  if (e.type === 'capsule') S.sync(); touch();
}

// ── 시네마4D 내비게이션 ──
// Alt+좌: 회전 / Alt+중: 이동 / Alt+우: 줌,  1·2·3 누르고 드래그: 이동·줌·회전,  휠: 줌,  중클릭: 뷰 최대화
const ray = new THREE.Raycaster();
function rayAt(p, e) {
  const b = p.el.getBoundingClientRect(), f = isShot(p.view) ? fit(p) : { x: 0, y: 0, w: b.width, h: b.height }, x = e.clientX - b.left - f.x, y = e.clientY - b.top - f.y, { w, h } = f, c = setupCam(p);
  ray.setFromCamera(new THREE.Vector2(x / w * 2 - 1, 1 - y / h * 2), c); ray.camera = c; return ray;
}
function pivotAt(p, e) { // 커서 아래 지점을 회전·줌의 중심으로 사용 (C4D 커서 모드)
  const r = rayAt(p, e); S.objRoot.updateMatrixWorld(true);
  const hit = r.intersectObjects(S.objRoot.children.filter((o) => o.visible), true)[0]; if (hit) return hit.point.clone();
  const g = r.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), new THREE.Vector3());
  if (g && g.distanceTo(r.ray.origin) < 60) return g;
  return r.ray.at(p.ed.depth, new THREE.Vector3());
}
// 카메라 뷰의 중심점: 바라보는 대상이 있으면 그 대상, 없으면 커서 아래 (먼 배경 때문에 크게 튀지 않게 8m 까지)
function shotPivot(p, e, kind) {
  const cam = camOf(p), pos = freeOf(p)?.pos || rawPose(app.project, cam, app.sceneT).pos, tp = targetPoint(app.project, cam, app.sceneT); if (tp && kind === 'orbit') return tp.clone();
  const q = pivotAt(p, e), max = tp ? tp.distanceTo(pos) : 8, d = q.clone().sub(pos); return d.length() > max ? d.setLength(max).add(pos) : q;
}
function pivotFor(p, e, kind) { const piv = isShot(p.view) ? shotPivot(p, e, kind) : pivotAt(p, e); if (piv && p.view === 'persp') p.ed.depth = clamp(piv.distanceTo(p.ed.pos), 0.5, 200); return piv; }
const qOf = (h, p) => new THREE.Quaternion().setFromEuler(new THREE.Euler(p * D2R, h * D2R, 0, 'YXZ'));
function startFree(p) { const cam = camOf(p); if (app.playing) app.playing = false; if (!freeOf(p)) { const r = rawPose(app.project, cam, app.sceneT); p.free = { cam: cam.id, pos: r.pos, h: r.h, p: r.p, b: r.b }; if (panelCam()?.id !== cam.id || !app.sels.has(cam.id)) select(cam.id, 'set', { pin: true }); } return p.free; }
function move(p, kind, dx, dy, piv) {
  const shot = isShot(p.view), E = shot ? startFree(p) : p.ed; lastPane = p;
  if (p.view !== 'persp' && !shot) { // 직교 뷰
    if (kind === 'dolly') { const k = Math.exp(-(dx - dy) * 0.006); if (piv) p.or.c.sub(piv).multiplyScalar(k).add(piv); p.or.z = clamp(p.or.z * k, 0.2, 500); }
    else { const s = p.or.z / p.rect.h, c = setupCam(p); p.or.c.addScaledVector(new THREE.Vector3(1, 0, 0).applyQuaternion(c.quaternion), -dx * s).addScaledVector(new THREE.Vector3(0, 1, 0).applyQuaternion(c.quaternion), dy * s); }
    app.dirty = true; return;
  }
  const o = { pos: E.pos.clone(), h: E.h, p: E.p, fov: shot ? vfov(app.project, val(camOf(p), 'focal', app.sceneT)) : 45, H: shot ? fit(p).h : p.rect.h }, n = { ...o, pos: o.pos.clone() }, q = qOf(o.h, o.p), fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(q);
  const depth = piv ? Math.max(0.3, piv.clone().sub(o.pos).dot(fwd)) : p.ed.depth;
  if (kind === 'look') { const k = o.fov / o.H; n.h = o.h + dx * k; n.p = clamp(o.p + dy * k, -89.9, 89.9); } // 제자리에서 고개 돌리기: 화면이 커서를 따라온다
  else if (kind === 'orbit') {
    n.h = o.h - dx * 0.3; n.p = clamp(o.p - dy * 0.3, -89.9, 89.9);
    const local = piv.clone().sub(o.pos).applyQuaternion(q.clone().invert()); n.pos.copy(piv).sub(local.applyQuaternion(qOf(n.h, n.p)));
  } else if (kind === 'pan') {
    const s = 2 * depth * Math.tan(o.fov * D2R / 2) / o.H; n.pos.addScaledVector(new THREE.Vector3(1, 0, 0).applyQuaternion(q), -dx * s).addScaledVector(new THREE.Vector3(0, 1, 0).applyQuaternion(q), dy * s);
  } else { const k = Math.exp(-(dx - dy) * 0.005), v = piv.clone().sub(o.pos); if (v.length() * k > 0.15) n.pos.addScaledVector(v, 1 - k); }
  E.pos.copy(n.pos); E.h = n.h; E.p = n.p; app.dirty = true;
}
const saveView = (p) => { p.undo.push(JSON.stringify([p.ed.pos.toArray(), p.ed.h, p.ed.p, p.or.c.toArray(), p.or.z, p.free && { ...p.free, pos: p.free.pos.toArray() }])); if (p.undo.length > 50) p.undo.shift(); };
export function undoView(p) { const s = p.undo.pop(); if (!s) return; const [a, h, pp, c, z, f] = JSON.parse(s); p.free = f && isShot(p.view) && !locked(p) ? { ...f, pos: new THREE.Vector3(...f.pos) } : null; p.ed.pos.fromArray(a); p.ed.h = h; p.ed.p = pp; p.or.c.fromArray(c); p.or.z = z; app.dirty = true; }

function bindNav(p) {
  const el = p.surf; let g = null;
  el.addEventListener('contextmenu', (e) => e.preventDefault());
  el.addEventListener('pointerenter', () => { hoverPane = p; });
  el.addEventListener('pointerdown', (e) => {
    document.activeElement?.blur?.(); hoverPane = p; ctrlAtDown = e.ctrlKey || e.metaKey;
    let kind = null;
    if (e.altKey) kind = ['orbit', 'pan', 'dolly'][e.button]; else if (nav.key && e.button === 0) kind = { 1: 'pan', 2: 'dolly', 3: 'orbit' }[nav.key]; else if (navTool && e.button === 0) kind = navTool; else if (e.button === 1) kind = 'pan';
    if (!kind && !(e.button === 0)) return;
    if (isShot(p.view) && !locked(p) && camOf(p)) kind ||= byId(app.project, camOf(p).target) ? 'orbit' : 'look'; // 카메라 뷰에서는 그냥 끌어도 움직인다
    else if (isShot(p.view)) { if (e.button === 1 && !e.altKey) { e.preventDefault(); e.stopImmediatePropagation(); toggleMax(p); } else if (navTool && !e.button) toast(lockMsg()); return; } // 잠긴 출력 뷰: 중클릭 최대화만
    if (kind) {
      e.preventDefault(); e.stopImmediatePropagation(); p.gizmo.enabled = false;
      if (kind === 'orbit' && p.view !== 'persp' && !isShot(p.view)) kind = 'pan';
      saveView(p); const piv = pivotFor(p, e, kind);
      g = { kind, piv, x: e.clientX, y: e.clientY, d: 0, btn: e.button, alt: e.altKey };
    } else if (p.gizmo.axis && p.gizmo.object && p.gizmo.enabled) return; // 기즈모가 처리
    else g = { kind: 'pick', x: e.clientX, y: e.clientY, d: 0 };
    el.setPointerCapture(e.pointerId);
  }, true);
  el.addEventListener('pointermove', (e) => {
    if (!g) return; const dx = e.clientX - g.x, dy = e.clientY - g.y; g.d += Math.abs(dx) + Math.abs(dy); g.x = e.clientX; g.y = e.clientY;
    if (g.kind !== 'pick') { e.stopImmediatePropagation(); if (dx || dy) { move(p, g.kind, dx, dy, g.piv); if (p.free) p.free.all = e.shiftKey; } }
  }, true);
  const end = (e) => {
    if (!g) return; const k = g; g = null;
    if (k.kind === 'pick') { if (k.d < 5) pickObj(p, e); } else if (k.btn === 1 && !k.alt && k.d < 4) toggleMax(p);
  };
  el.addEventListener('pointerup', end, true); el.addEventListener('pointercancel', end, true);
  el.addEventListener('wheel', (e) => {
    e.preventDefault(); if (isShot(p.view) && (locked(p) || !camOf(p))) return;
    const piv = isShot(p.view) ? shotPivot(p, e, 'dolly') : pivotAt(p, e); move(p, 'dolly', -clamp(e.deltaY, -240, 240) * 0.25, 0, piv);
  }, { passive: false });
}
function pickObj(p, e) {
  const r = rayAt(p, e);
  { // 경로 위의 키 점 클릭 → 그 시간으로 이동
    const c = setupCam(p), b = p.el.getBoundingClientRect();
    for (const k of S.pathKeys) { const q = k.p.clone().project(c), x = (q.x + 1) / 2 * b.width, y = (1 - q.y) / 2 * b.height; if (q.z < 1 && Math.hypot(x - e.clientX + b.left, y - e.clientY + b.top) < 9) { setSceneT(k.t); return; } }
  }
  const list = [...S.objRoot.children.filter((o) => o.visible), ...S.camRoot.children.map((g) => g.children[0])];
  const hit = r.intersectObjects(list, true)[0]; let o = hit?.object; while (o && !o.userData.id) o = o.parent; const id = o?.userData.id || null; if (id && (e.ctrlKey || e.metaKey || e.shiftKey)) select(id, 'toggle', { pin: true }); else select(id, 'set', { pin: true });
}
export function frameView(p, id) { // H: 전체 보기, S/O: 선택 보기
  if (isShot(p.view)) p = panes.find((q) => q.on && !isShot(q.view)); if (!p) return;
  const b = S.bounds(id) || new THREE.Box3(new THREE.Vector3(-4, 0, -4), new THREE.Vector3(4, 2, 4)), c = b.getCenter(new THREE.Vector3()), r = Math.max(0.6, b.getSize(new THREE.Vector3()).length() / 2);
  saveView(p); p.or.c.copy(c); p.or.z = r * 2.2; p.ed.depth = r / Math.tan(22.5 * D2R) * 1.1; p.ed.pos.copy(c).add(new THREE.Vector3(0, 0, p.ed.depth).applyQuaternion(qOf(p.ed.h, p.ed.p))); app.dirty = true;
}
export function viewFromCamera(c) { // 퍼스펙티브 뷰를 카메라 시점으로 옮긴다
  const p = panes.find((q) => q.on && q.view === 'persp') || panes[0], r = rawPose(app.project, c, app.sceneT); if (p.view !== 'persp') setView(p, 'persp'); saveView(p); p.ed.pos.copy(r.pos); p.ed.h = r.h; p.ed.p = r.p; app.dirty = true;
}
// ‘지금 뷰’: 마지막으로 다룬 뷰. 그 뷰가 이 카메라를 보고 있으면 그 시점을, 아니면 퍼스펙티브를 쓴다
function source(cam) { const q = lastPane?.on ? lastPane : null; if (q && isShot(q.view) && !locked(q) && camOf(q)?.id === cam.id) return q; if (q?.view === 'persp') return q; return panes.find((p) => p.on && isShot(p.view) && freeOf(p)?.cam === cam.id) || panes.find((p) => p.on && p.view === 'persp'); }
const viewName = (p) => p.dd.selectedOptions[0]?.textContent || '';
export function applyView(e, p = source(e)) {
  if (!e) return; if (!p) { toast(_t('퍼스펙티브 뷰나 잠금을 푼 카메라 뷰에서 시점을 먼저 잡으세요.')); return; } const shot = isShot(p.view), v = shot ? freeOf(p) : { ...p.ed, b: 0 }, t = app.sceneT, pr = app.project, all = !!(wholeMove() || v?.all), put = (k, o) => { if (all) for (const a in o) offsetAll(e, k + a, o[a] - val(e, k + a, t)); else setVec(e, k, o); };
  if (!v) { toast(_t('뷰와 카메라의 시점이 같습니다. 뷰를 움직인 뒤 누르세요.')); return; }
  const keyed = app.autokey || Object.keys(e.tracks).some((k) => /^(pos|rot)\./.test(k) && e.tracks[k].length), clip = pr.clips.find((c) => c.cam === e.id);
  if (keyed && !all && clip && (t < clip.srcIn - 1e-3 || t > clipOut(clip) + 1e-3)) { toast(_t`재생 위치가 ‘${e.name}’ 밖에 있습니다. 컷 안으로 옮긴 뒤 적용하세요.`); return; }
  const world = v.pos.clone(), rot = { h: v.h, p: v.p, b: v.b }, turn = () => put('rot.', { ...rot, h: rot.h + Math.round((val(e, 'rot.h', t) - rot.h) / 360) * 360 });
  const raw = rawPose(pr, e, t), at = world.clone().sub(raw.pos); put('pos.', { x: val(e, 'pos.x', t) + at.x, y: val(e, 'pos.y', t) + at.y, z: val(e, 'pos.z', t) + at.z }); // 대상과 함께 움직이는 카메라도 보이는 위치에 맞춘다
  const now = rawPose(pr, e, t), o = byId(pr, e.target), off = Math.abs(((now.h - rot.h) % 360 + 540) % 360 - 180) > 3 || Math.abs(now.p - rot.p) > 3; if (!o) turn(); if (shot) p.free = null; const from = viewName(p); commit(true);
  if (o && off) toast(_t`위치를 적용했습니다. ‘${o.name}’을(를) 바라보는 카메라라 방향은 그대로입니다.`, { t: _t('추적 끄고 방향도 적용'), fn: () => { e.target = null; e.follow = false; put('pos.', { x: world.x, y: world.y, z: world.z }); turn(); commit(true); } });
  else toast(_t`‘${from}’ 시점을 ‘${e.name}’ 카메라에 적용했습니다.${all ? _t(' 키 전체를 함께 옮겼습니다.') : keyed ? _t` ${tc(t * pr.fps, pr.fps)}에 키를 기록했습니다.` : ''}`);
}
export const pending = () => panes.filter((p) => p.on && isShot(p.view) && freeOf(p)).map((p) => ({ cam: camOf(p), apply: () => applyView(camOf(p), p) })); // 움직였지만 아직 적용하지 않은 카메라 뷰
export function toCamera(e) { const p = source(e); if (p && isShot(p.view)) { p.free = null; app.dirty = true; } else viewFromCamera(e); }
export const editorPose = () => { const p = panes.find((q) => q.view === 'persp') || panes[0]; return { pos: p.ed.pos, h: p.ed.h, p: p.ed.p }; };
on('struct', () => { S.sync(); panes.forEach(viewList); placeBars(); });

on('docleave', (d) => { d.ui.view = panes.map((p) => [p.ed.pos.toArray(), p.ed.h, p.ed.p, p.ed.depth, p.or.c.toArray(), p.or.z]); });
on('doc', (d) => { S.sync(); panes.forEach((p) => { p.undo.length = 0; p.free = null; viewList(p); }); if (d.ui.view) d.ui.view.forEach((v, i) => { const p = panes[i]; if (!p) return; p.ed.pos.fromArray(v[0]); p.ed.h = v[1]; p.ed.p = v[2]; p.ed.depth = v[3]; p.or.c.fromArray(v[4]); p.or.z = v[5]; }); else panes.forEach((p) => !isShot(p.view) && frameView(p)); });