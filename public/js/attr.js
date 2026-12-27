// 속성 창: 오브젝트 / 카메라 / 씬 탭. 좌표는 시네마4D처럼 위치·크기·회전 세 묶음을 나란히 둔다
import { _t } from './i18n.js';
import { app, on, emit, commit, touch, setParam, snap, selected, selection, panelCam, select, setSceneT, offsetAll, scaleAll } from './state.js';
import { P, POSES, poseAt, val, keyAt, setKey, delKey, pickColor, recolorAll, subject, mates, syncColors, byId, clamp, aimHeight, ripple, stretch, snapshot, clipOut, isBack, isPerson, actionOf } from './model.js';
import { h, ib, sel, row, chk, num, tcNum, menu, toast, store, $ } from './ui.js';
import { icon } from './icons.js';
import * as PS from './presets.js';
import * as S3 from './scene3d.js';
import * as VP from './viewport.js';
import { voiceSec } from './dialogue.js';

const A = $('#attr'), T = $('#stabs'); let tab = store.get('attrTab', 'object'), live = [], shown = null, sig = '';
const TABS = [['object', 'box', _t('오브젝트')], ['camera', 'camera', _t('카메라')], ['scene', 'scene', _t('씬')]];
export function setAttrTab(t) { tab = t; store.set('attrTab', t); build(); }

// ── 키 표시(다이아몬드): 빈 윤곽 = 트랙 없음, 붉은 윤곽 = 트랙 있음, 붉게 채움 = 지금 시간에 키 있음 ──
const near = (e, ks, dir) => { const t = app.sceneT, all = ks.flatMap((k) => (e.tracks[k] || []).map((q) => q.t)).sort((a, b) => a - b); return dir > 0 ? all.find((x) => x > t + 0.004) : all.filter((x) => x < t - 0.004).pop(); };
function dropTrack(e, ks) { for (const k of ks) if (e.tracks[k]) { e.p[k] = val(e, k, app.sceneT); delete e.tracks[k]; } commit(true); }
function toggleKey(e, ks) { const t = snap(app.sceneT), has = ks.every((k) => keyAt(e, k, t)); for (const k of ks) { const q = keyAt(e, k, t); if (has) delKey(e, k, q); else if (!q) setKey(e, k, t, val(e, k, app.sceneT)); } commit(true); }
function dot(e, ks, name) {
  const b = h('button', { type: 'button', className: 'kd', tip: _t`${name} 키 추가·삭제|Ctrl+Shift+클릭: 트랙 삭제`, onclick: (v) => ((v.ctrlKey || v.metaKey) && v.shiftKey ? dropTrack(e, ks) : toggleKey(e, ks)) });
  b.oncontextmenu = (v) => { v.preventDefault(); const go = (d) => { const n = near(e, ks, d); if (n != null) setSceneT(n); }; menu({ x: v.clientX, y: v.clientY }, [{ t: ks.every((k) => keyAt(e, k, app.sceneT)) ? _t('키 삭제') : _t('키 추가'), ic: 'keyadd', fn: () => toggleKey(e, ks) }, { t: _t('이전 키로'), ic: 'pkey', off: near(e, ks, -1) == null, fn: () => go(-1) }, { t: _t('다음 키로'), ic: 'nkey', off: near(e, ks, 1) == null, fn: () => go(1) }, '-', { t: _t('커브로 보기'), ic: 'curve', fn: () => emit('showcurve', { id: e.id, ks }) }, { t: _t('애니메이션 삭제'), ic: 'trash', off: !ks.some((k) => e.tracks[k]), fn: () => dropTrack(e, ks) }, { t: _t('기본값으로'), ic: 'reset', fn: () => { for (const k of ks) setParam(e, k, P[k].d); commit(true); } }]); };
  const up = () => { const k = ks.filter((q) => keyAt(e, q, app.sceneT)).length; b.className = 'kd' + (k === ks.length ? ' k' : k ? ' h' : ks.some((q) => e.tracks[q]) ? ' t' : ''); }; live.push(up); up(); return b;
}
function whole(e, k, v) { const d = P[k], now = val(e, k, app.sceneT); v = clamp(v, d.min ?? -1e9, d.max ?? 1e9); if (k.startsWith('scl') && now > 0) scaleAll(e, k, v / now); else offsetAll(e, k, v - now); }
const setter = (e, k) => (v, done) => { if (app.moveAll && /^(pos|rot|scl)\./.test(k)) whole(e, k, v); else setParam(e, k, v); if (k.startsWith('scl') && e.type === 'capsule') S3.sync(); done ? commit() : touch(); };
function field(e, k, { bar, label, unit, max } = {}) { const d = P[k], b = num({ get: () => val(e, k, app.sceneT), set: setter(e, k), step: d.s, min: d.min, max: d.max, bar: false, unit, label, tip: d.l }); if (bar) { const c = num({ get: () => val(e, k, app.sceneT), set: setter(e, k), step: d.s, min: d.min, max, bar: true, unit, tip: d.l }); live.push(c.show); return c; } live.push(b.show); return b; }
const line = (e, k, max, unit) => h('div', { className: 'row key' }, dot(e, [k], P[k].l), h('span', { className: 'lb' }, P[k].l), field(e, k, { bar: !!max, max, unit }));
const plain = (l, get, set, o = {}) => { const b = (o.tc ? tcNum : num)({ get, set: (v, d) => { set(v); d ? commit(true) : touch(); }, tip: l, ...o }); return row(l, b); };
// 묶음은 처음에 접혀 있다. 제목을 누르면 열리고, 연 상태는 기억한다. fixed = 항상 열려 있고 닫을 수 없음
const folds = store.get('secs', {}), OPEN = { [_t('컬러')]: ['scene'], [_t('화면')]: ['scene'] };
const fixed = (_, t, ...kids) => h('section', { className: 'sec' }, h('h4', {}, t), ...kids);
function sec(_, t, ...kids) {
  const key = tab + '/' + t, isOpen = () => folds[key] ?? !!OPEN[t]?.includes(tab), ic = h('span', { className: 'ic' }), b = h('button', { type: 'button', className: 'sech' }, ic, t), body = h('div', { className: 'secb' }, ...kids);
  const show = () => { const o = isOpen(); ic.replaceChildren(icon(o ? 'down' : 'right', 16)); b.setAttribute('aria-expanded', String(o)); body.hidden = !o; }; b.onclick = () => { folds[key] = !isOpen(); store.set('secs', folds); show(); }; show(); return h('section', { className: 'sec' }, h('h4', {}, b), body);
}
const AX = { pos: [_t('위치'), 'm', ['x', 'y', 'z']], scl: [_t('크기'), 'm', ['x', 'y', 'z']], rot: [_t('회전'), '°', ['h', 'p', 'b']] };
function coords(e, groups) {
  return h('div', { className: 'coord c' + groups.length }, groups.map((g) => { const [n, u, ax] = AX[g], unit = g === 'scl' && e.type === 'person' ? '×' : u; return h('div', {}, h('div', { className: 'ch' }, dot(e, ax.map((a) => `${g}.${a}`), _t`${n} 전체`), h('b', {}, n), h('small', {}, unit)), ax.map((a, i) => h('div', { className: 'cf a' + i }, dot(e, [`${g}.${a}`], P[`${g}.${a}`].l), field(e, `${g}.${a}`, { label: a.toUpperCase() })))); }));
}
function poseRow(e) {
  const N = { stand: _t('서기'), sit: _t('의자에 앉기'), floor: _t('바닥에 앉기'), crouch: _t('웅크리기'), lie: _t('눕기') }, box = h('span', { className: 'grow' }); let cur = null;
  const up = () => { const p = poseAt(e, app.sceneT); if (p !== cur) { cur = p; box.replaceChildren(sel(N, p, (v) => { setParam(e, 'pose', POSES.indexOf(v)); if (!e.tracks.pose) { e.pose = v; delete e.p.pose; } commit(true); })); } }; live.push(up); up();
  return h('div', { className: 'row key' }, dot(e, ['pose'], _t('자세')), h('span', { className: 'lb' }, _t('자세')), box);
}
function objectTab() {
  const e = selected(), os = selection().filter((x) => x.kind === 'object'); if (!e || e.kind !== 'object') { A.append(h('p', { className: 'note' }, _t('뷰포트나 오브젝트 목록에서 오브젝트를 선택하세요.'))); return; }
  const kin = [...new Set(os.flatMap((o) => mates(app.project, o)))]; // 같은 대상은 색도 함께 바뀐다
  const col = h('input', { type: 'color', value: e.color, tip: _t('컬러 직접 지정') }); col.oninput = () => { kin.forEach((o) => { o.color = col.value; o.colorLock = true; }); S3.sync(); touch(); }; col.onchange = () => commit(true);
  A.append(h('header', { className: 'ah' }, h('i', { className: 'dot', style: `background:${e.color}` }), h('h3', {}, os.length > 1 ? _t`${e.name} 외 ${os.length - 1}개` : e.name), ib('fit', _t('이 오브젝트에 맞춰 보기|S'), () => emit('frame', e.id)), ib('trash', _t('삭제|Delete'), () => emit('remove'))));
  if (os.length > 1) A.append(h('p', { className: 'note' }, _t('컬러는 선택한 모두에, 수치는 마지막에 고른 오브젝트에 적용됩니다. 위치 기즈모는 함께 움직입니다.')));
  A.append(sec('null', _t('좌표'), coords(e, ['pos', 'scl', 'rot'])));
  if (e.type === 'person') A.append(sec('person', _t('인물'), poseRow(e), plain(_t('키'), () => e.height, (v) => { e.height = clamp(v || 1.75, 0.2, 10); }, { step: 0.01, min: 0.2, max: 10, unit: 'm' }), line(e, 'head.h', 0, '°'), line(e, 'head.p', 0, '°'), chk(_t('이동 방향을 자동으로 바라보기'), e.autoOrient, (v) => { e.autoOrient = v; commit(true); })));
  if (e.type === 'model' && e.model) modelTab(e);
  if (isPerson(e)) A.append(sec('sound', _t('목소리'), ...voiceSec(e)));
  A.append(sec('drop', _t('컬러'), h('div', { className: 'btns' }, col, tb(_t('다른 색으로'), _t('이 오브젝트만 다른 색으로 자동 배정합니다'), () => { for (const r of new Set(kin.map((o) => subject(app.project, o)))) { const L = mates(app.project, r), c = pickColor(app.project, L.find((o) => !isBack(app.project, o)) || r, undefined, undefined, r.color); L.forEach((o) => { o.colorLock = false; o.color = c; }); } commit(true); }), tb(_t('색 고정'), _t('전체 재배정에서 제외합니다. 다시 누르면 풀립니다'), () => { const v = !e.colorLock; kin.forEach((o) => (o.colorLock = v)); commit(true); }, e.colorLock ? 'on' : '')), ...(os.length === 1 ? [sameRow(e)] : [])));
}
function sameRow(e) { // 자세나 모델을 바꾸려고 교체한 오브젝트를 한 대상으로 묶는다
  const pr = app.project, r = subject(pr, { ...e, same: null }), auto = pr.objects.find((o) => o.id === r.id && o.id !== e.id), L = pr.objects.filter((o) => o !== e && isPerson(o) === isPerson(e) && o.same !== e.id);
  const s = sel([['', auto ? _t`자동: ${auto.name}` : _t('없음')], ...(auto || e.same === '-' ? [['-', _t('다른 대상으로 구분')]] : []), ...L.map((o) => [o.id, o.name])], e.same && (e.same === '-' || byId(pr, e.same)) ? e.same : '', (v) => { if (v) e.same = v; else delete e.same; if (subject(pr, e) !== e) { e.colorLock = false; syncColors(pr); } else if (pr.objects.some((o) => o !== e && o.color === e.color && subject(pr, o) !== e)) { e.colorLock = false; e.color = pickColor(pr, e); } commit(true); }, _t('같은 대상'));
  return h('div', { tip: _t('자세나 모델을 바꾸려고 교체한 오브젝트라면 원래 오브젝트를 고르세요. 색이 같아지고 프롬프트에도 하나로 나옵니다') }, row(_t('같은 대상'), s));
}
function modelTab(e) {
  const m = e.model, F = app.project.fps, act = actionOf(e), scale = (k) => { for (const a of ['scl.x', 'scl.y', 'scl.z']) { e.p[a] *= k; for (const q of e.tracks[a] || []) { q.v *= k; q.ly *= k; q.ry *= k; } } };
  A.append(sec('box', _t('3D 모델'), plain(_t('높이'), () => val(e, 'scl.y', app.sceneT), (v) => { const h0 = val(e, 'scl.y', app.sceneT); if (v > 0 && h0 > 0) scale(clamp(v, 0.001, 5000) / h0); }, { step: 0.01, min: 0.001, unit: 'm' }), h('p', { className: 'note' }, _t`비율을 유지한 채 크기를 바꿉니다. ${m.src} · 삼각형 ${(m.tris || 0).toLocaleString()}개`), ...(m.char ? [chk(_t('이동 방향을 자동으로 바라보기'), e.autoOrient, (v) => { e.autoOrient = v; commit(true); })] : [])));
  if (m.clips.length) A.append(sec('play', _t('모델 동작'), row(_t('동작'), sel([['-1', _t('없음 (기본 자세)')], ...m.clips.map((c, i) => [String(i), c.name])], String(m.clip), (v) => { m.clip = +v; commit(true); })), ...(act ? [plain(_t('시작 (씬 시간)'), () => Math.round((m.start || 0) * F), (v) => { m.start = Math.max(0, Math.round(v || 0)) / F; }, { tc: true }), plain(_t('재생 속도'), () => m.speed, (v) => { m.speed = clamp(v || 1, 0.05, 10); }, { step: 0.05, min: 0.05, max: 10, unit: '×' }), chk(_t('반복'), m.loop, (v) => { m.loop = v; commit(true); }), chk(_t('제자리에서 재생'), m.still, (v) => { m.still = v; commit(true); }), h('p', { className: 'note' }, _t`동작 길이 ${act.dur.toFixed(1)}초. 제자리 재생을 켜면 앞으로 나아가는 움직임을 빼므로, 이동은 위치 키로 만듭니다.`)] : [])));
}
// 컷 숫자칸: 마지막으로 기록한 상태에서부터 매번 다시 계산해 오차가 쌓이지 않게 한다
const lastDoc = () => JSON.parse(app.doc.hist[app.doc.hi]), noKeys = () => { if (app.keySel.size) { app.keySel.clear(); emit('keysel'); } };
function cutLen(clip, d) { const st = app.trimMode === 'stretch'; if (!st && !app.objKeys) { ripple(app.project, clip, () => { clip.dur = d; }); return; } noKeys(); stretch(app.project, clip, d, snapshot(lastDoc()), { cam: st ? 'scale' : 'keep', obj: app.objKeys }); }
function cutSpeed(clip, v) { if (!app.objKeys) { ripple(app.project, clip, () => { clip.speed = v; }); return; } const o = lastDoc(), c = o.clips.find((q) => q.id === clip.id), F = app.project.fps; noKeys(); stretch(app.project, clip, Math.max(1, Math.round((clipOut(c) - c.srcIn) / v * F)) / F, snapshot(o), { obj: true, speed: v }); } // 같은 내용을 빠르게·느리게: 길이가 따라 바뀐다
const tb = (t, tipText, fn, cls = '') => h('button', { type: 'button', className: cls, tip: tipText, onclick: fn }, t);
const rigOn = (e, r) => e.aimSpring === !!r.aim && e.movSpring === !!r.mov && Math.abs(val(e, 'hh.amount', app.sceneT) - r.hh) < 0.01 && (!r.aim || Math.abs(e.p['aim.freq'] - r.aim[1]) < 0.001);
function cameraTab() {
  const e = panelCam(); shown = e?.id; if (!e) { A.append(h('p', { className: 'note' }, _t('카메라가 없습니다.'))); return; } const pr = app.project, clip = pr.clips.find((c) => c.cam === e.id), F = pr.fps, pin = app.camPin === e.id && app.sels.has(e.id), re = () => commit(true);
  A.append(h('header', { className: 'ah' }, icon('camera', 16), h('h3', {}, _t`카메라 [${e.name}]`), ib('pin', pin ? _t('이 카메라에 고정됨. 누르면 재생 위치의 카메라를 따라갑니다') : _t('재생 위치의 카메라를 따라가는 중. 누르면 이 카메라에 고정'), () => (pin ? select(null) : select(e.id, 'set', { pin: true })), { on: pin }), ib('curve', _t('커브로 보기'), () => emit('showcurve', { id: e.id }))), h('p', { className: 'note' }, pin ? _t('목록에서 고른 카메라입니다. 재생해도 바뀌지 않습니다.') : _t('재생 위치의 컷에 맞춰 자동으로 바뀝니다.')));
  A.append(sec('null', _t('좌표'), coords(e, ['pos', 'rot']), h('div', { className: 'tgrid' }, tb(_t('지금 뷰를 카메라에 적용'), _t('마지막으로 움직인 뷰(퍼스펙티브, 컷별 카메라, 잠금을 푼 출력 뷰)의 시점을 이 카메라에 넣습니다'), () => VP.applyView(e)), tb(_t('카메라 시점으로 뷰 이동'), _t('마지막으로 움직인 뷰를 이 카메라가 보는 위치로 옮깁니다'), () => VP.toCamera(e)))));
  A.append(sec('target', _t('렌즈'), line(e, 'focal', 200, 'mm'), h('div', { className: 'btns lens' }, [18, 24, 35, 50, 85, 135].map((f) => h('button', { tip: _t`${f}mm 렌즈`, onclick: () => { setParam(e, 'focal', f); commit(); } }, String(f))))));
  A.append(fixed('tripod', _t('카메라 성격'), h('div', { className: 'tgrid' }, Object.entries(PS.RIGS).map(([k, r]) => { const [n, d] = r.label.split(' ('); return tb(n, d ? d.replace(')', '') : _t`${n} 느낌의 관성과 흔들림`, () => { PS.applyRig(e, k); toast(_t`${n}(으)로 바꿨습니다.`); }, rigOn(e, r) ? 'on' : ''); }))));
  if (clip) A.append(sec('film', _t('컷'), plain(_t('길이'), () => Math.round(clip.dur * F), (v) => { cutLen(clip, Math.max(1, Math.round(v || 1)) / F); }, { tc: true, min: 1 }), plain(_t('씬 시작'), () => Math.round(clip.srcIn * F), (v) => { clip.srcIn = Math.max(0, Math.round(v || 0)) / F; }, { tc: true }), plain(_t('재생 속도'), () => clip.speed, (v) => cutSpeed(clip, clamp(v || 1, 0.05, 10)), { step: 0.05, min: 0.05, max: 10, unit: '×' })));
  A.append(sec('push', _t('카메라 무브 수정'), h('div', { className: 'tgrid' }, Object.entries(PS.MOVES).map(([k, n]) => tb(n, _t`${n}: 이 컷 전체에 실제 촬영처럼 속도가 변하는 움직임을 만듭니다`, () => { PS.applyMove(e, k); toast(_t`${n} 움직임을 만들었습니다. 커브에서 고칠 수 있습니다.`); })))));
  const o = byId(pr, e.target); A.append(sec('eye', _t('추적'), row(_t('바라볼 대상'), sel([['', _t('없음 (회전 키 사용)')], ...pr.objects.map((q) => [q.id, q.name])], e.target, (v) => { e.target = v || null; if (!v) e.follow = false; re(); })), ...(o ? [plain(_t('조준 높이'), () => aimHeight(o, e), (v) => { e.aimHeight = v; }, { step: 0.01, unit: 'm' }), line(e, 'frame.x'), line(e, 'frame.y'), chk(_t('대상과 함께 이동'), e.follow, (v) => { e.follow = v; re(); })] : [])));
  A.append(sec('gauge', _t('시선 관성'), chk(_t('딜레이·스프링 사용'), e.aimSpring, (v) => { e.aimSpring = v; re(); }), ...(e.aimSpring ? [line(e, 'aim.delay', 1, _t('초')), line(e, 'aim.freq', 5), line(e, 'aim.damp', 1.5), line(e, 'aim.dead', 0, '°'), line(e, 'aim.max'), h('p', { className: 'note' }, _t('감쇠가 1보다 작을수록 대상을 많이 지나쳤다가 돌아오고, 1 이상이면 지나치지 않습니다.'))] : [])));
  A.append(sec('move', _t('이동 관성'), chk(_t('딜레이·스프링 사용'), e.movSpring, (v) => { e.movSpring = v; re(); }), ...(e.movSpring ? [e.follow && line(e, 'mov.delay', 1, _t('초')), line(e, 'mov.freq', 5), line(e, 'mov.damp', 1.5)].filter(Boolean) : [])));
  A.append(sec('wave', _t('핸드헬드'), line(e, 'hh.amount', 200, '%'), line(e, 'hh.speed', 3, '×'), line(e, 'hh.tremor', 200, '%'), line(e, 'hh.breath', 200, '%'), line(e, 'hh.step', 200, '%'), line(e, 'hh.roll', 200, '%'), h('div', { className: 'btns' }, tb(_t('흔들림 패턴 바꾸기'), _t('세기는 그대로 두고 흔들리는 모양만 바꿉니다'), () => { e.seed = Math.floor(Math.random() * 9999); commit(); toast(_t('흔들림 패턴을 바꿨습니다.')); }))));
}
// 무채색 범위: 검정~흰색 막대에서 양 끝 손잡이로 범위를, 가운데를 끌어 위치를 정한다
function monoBar(pr) {
  const bg = () => pr.objects.filter((o) => isBack(pr, o) && !o.colorLock), H = [_t('가장 어두운 회색'), _t('가장 밝은 회색')].map((n) => h('b', { role: 'slider', tabIndex: 0, 'aria-label': n, 'aria-valuemin': 0, 'aria-valuemax': 255 })), mid = h('i'), marks = h('div', { className: 'marks' }), txt = h('span', { className: 'nums' }), bar = h('div', { className: 'mono', tip: _t('양 끝을 끌면 범위, 가운데를 끌면 위치가 바뀝니다. 배경은 이 안의 회색으로만 칠합니다') }, mid, ...H);
  const show = () => { const [a, b] = pr.mono, X = (v) => v / 255 * 100 + '%'; H.forEach((e, i) => { e.style.left = X(pr.mono[i]); e.style.background = `rgb(${pr.mono[i]},${pr.mono[i]},${pr.mono[i]})`; e.setAttribute('aria-valuenow', pr.mono[i]); }); mid.style.left = X(a); mid.style.width = (b - a) / 255 * 100 + '%'; txt.textContent = _t`밝기 ${Math.round(a / 2.55)}~${Math.round(b / 2.55)}%`; marks.replaceChildren(...[...new Set(bg().map((o) => parseInt(o.color.slice(1, 3), 16)))].map((v) => h('i', { style: `left:${X(v)}` }))); };
  const put = (a, b, done) => { pr.mono = [a, b]; recolorAll(pr, { only: bg() }); show(); S3.sync(); done ? commit(true) : touch(); }, GAP = 4;
  const part = (k, v, [a, b]) => (k === 0 ? [clamp(v, 0, b - GAP), b] : k === 1 ? [a, clamp(v, a + GAP, 255)] : [clamp(v, 0, 255 - (b - a)), clamp(v, 0, 255 - (b - a)) + b - a]);
  bar.onpointerdown = (e) => { if (e.button) return; e.preventDefault(); bar.setPointerCapture(e.pointerId); const r = bar.getBoundingClientRect(), V = (q) => Math.round((q.clientX - r.left) / r.width * 255), v0 = V(e), s = [...pr.mono], near = Math.abs(v0 - s[0]) < Math.abs(v0 - s[1]) ? 0 : 1, k = v0 > s[0] + 5 && v0 < s[1] - 5 ? 2 : near, off = v0 - s[k === 2 ? 0 : k]; let mv = false; const out = Math.abs(off) > 8 && k < 2;
    bar.onpointermove = (q) => { mv = true; put(...part(k, V(q) - (out ? 0 : off), s)); }; bar.onpointerup = bar.onpointercancel = () => { bar.onpointermove = bar.onpointerup = bar.onpointercancel = null; if (mv) commit(true); else if (out) put(...part(k, v0, s), true); }; };
  H.forEach((e, i) => { e.onkeydown = (q) => { const d = { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1 }[q.key]; if (!d) return; q.preventDefault(); q.stopPropagation(); put(...part(i, pr.mono[i] + d * (q.shiftKey ? 10 : 1), pr.mono)); }; e.onblur = () => commit(); });
  show(); return h('div', { className: 'monobox' }, h('div', { className: 'monot' }, h('span', {}, _t('배경 무채색 범위')), txt), bar, marks);
}
export function recolor() { const r = recolorAll(app.project, { shuffle: true }); commit(true); toast(r.changed ? _t`오브젝트 ${r.changed}개의 컬러를 다시 배정했습니다.${r.locked ? _t` 고정된 ${r.locked}개는 제외했습니다.` : ''}` : r.locked ? _t('모든 오브젝트의 컬러가 고정되어 있습니다.') : _t('오브젝트가 없습니다.'), r.locked ? { t: _t('고정한 것도 바꾸기'), fn: () => { app.project.objects.forEach((o) => (o.colorLock = false)); recolor(); } } : null); }
function sceneTab() {
  const pr = app.project, cc = (l, k) => { const c = h('input', { type: 'color', value: pr[k] }); c.oninput = () => { pr[k] = c.value; S3.sync(); touch(); }; c.onchange = () => commit(true); return row(l, c); };
  A.append(sec('palette', _t('컬러'), row(_t('배정 방식'), sel({ mono: _t('인물은 원색, 배경은 무채색'), unique: _t('전부 뚜렷하게 구분'), role: _t('인물은 원색, 배경은 차분하게') }, pr.colorMode, (v) => { pr.colorMode = v; recolor(); })), ...(pr.colorMode === 'mono' ? [monoBar(pr)] : []), h('div', { className: 'btns' }, tb(_t('컬러 전체 재배정'), _t('모든 오브젝트의 컬러를 새로 배정합니다. 누를 때마다 다른 조합이 나옵니다'), recolor, 'full'))));
  A.append(sec('scene', _t('화면'), cc(_t('하늘'), 'sky'), cc(_t('바닥'), 'floor'), chk(_t('바닥 격자 (카메라 이동이 잘 읽힘)'), pr.grid, (v) => { pr.grid = v; commit(true); }), chk(_t('그림자'), pr.shadows, (v) => { pr.shadows = v; commit(true); })));
}
export function build() {
  const keep = tab === sig ? A.scrollTop : 0; sig = tab; live = []; shown = null; T.replaceChildren(...TABS.map(([k, ic, n]) => h('button', { type: 'button', className: k === tab ? 'on' : '', onclick: () => setAttrTab(k) }, icon(ic, 16), n))); A.replaceChildren(); ({ object: objectTab, camera: cameraTab, scene: sceneTab })[tab](); A.scrollTop = keep;
}
export function refresh() { if (tab === 'object' && selected()?.kind !== 'object') { tab = 'camera'; build(); return; } // 고른 오브젝트가 없으면 재생 위치의 카메라를 보여 준다
  if (tab === 'camera' && panelCam()?.id !== shown) build(); else live.forEach((f) => f()); }
let wait = 0; const lazy = () => { if (!wait) wait = setTimeout(() => { wait = 0; refresh(); }, app.playing ? 140 : 0); }; // 재생 중에는 초당 7번만 갱신
on('time', () => (app.playing ? lazy() : refresh())); on('change', refresh); on('struct', build);
let lastSel = null; on('select', () => { const e = selected(); if (app.sel !== lastSel && e) { if (e.kind === 'object') tab = 'object'; else tab = 'camera'; } lastSel = app.sel; build(); });
void clamp;
