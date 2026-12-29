// 앱 조립: 상단 아이콘줄, 프로젝트 탭, 타임라인 도구줄, 단축키, 재생 루프
import { _t, te, LANG, LANGS, key } from './i18n.js';
import { app, on, emit, replaceProject, commit, undo, redo, select, selected, selection, activeCam, activeClip, setT, setSceneT, setEditT, curT, range, mode, snap, recordKey, wholeMove, openDoc, showDoc, closeDoc } from './state.js';
import { TYPES, val, addObject, uid, uniqueName, pickColor, recolorAll, totalDur, newProject, newCamera, addCut, clamp, entities, deltaE, layout, byId, tc } from './model.js';
import * as VP from './viewport.js';
import { setTheme, theme } from './theme.js';
import { $, $$, h, ib, num, tcNum, sel, row, menu, popup, closeMenu, dialog, closeDialog, ask, toast, splitter, store, tip } from './ui.js';
import { icon } from './icons.js';
import { helping, setHelp } from './help.js';
import * as CU from './cuts.js';
import * as KE from './curves.js';
import * as PS from './presets.js';
import * as AI from './ai.js';
import * as DR from './director.js';
import * as AT from './attr.js';
import * as CB from './camerabar.js';
import { buildList } from './objlist.js';
import { exportVideo } from './output.js';
import * as RIG from './rig.js';
import * as S3 from './scene3d.js';
import * as PR from './prompt.js';
import * as MD from './models.js';
import * as IM from './importer.js';
import * as SV from './speech.js';
import * as SD from './dialogue.js';

// ── 창 크기 ──
splitter($('#s-left'), { v: '--lw', def: innerWidth < 1400 ? 268 : 312, min: 248, max: () => innerWidth * 0.4, axis: 'x' }); splitter($('#s-right'), { v: '--rw', def: innerWidth < 1400 ? 280 : 328, min: 270, max: () => innerWidth * 0.4, axis: 'x', sign: -1 });
splitter($('#s-bottom'), { v: '--bh', def: 262, min: 130, max: () => innerHeight - 330, axis: 'y', sign: -1 }); splitter($('#s-objs'), { v: '--oh', def: 270, min: 80, max: () => $('#side').clientHeight - 180, axis: 'y' }); splitter($('#s-tracks'), { v: '--tw', def: 190, min: 110, max: 480, axis: 'x' });

// ── 상단: 아이콘 ──
let version = '', lastPrim = store.get('prim', 'person');
function palette(at) { const cell = (k) => h('button', { type: 'button', onclick: () => { closeMenu(); add(k); } }, icon(k, 26), h('span', {}, TYPES[k].label)), G = [[_t('인물'), ['person']], [_t('기본 도형'), ['box', 'sphere', 'cylinder', 'capsule', 'cone', 'plane']], [_t('세트'), ['wall', 'stairs', 'table', 'chair', 'car', 'tree']]]; popup(at, G.map(([n, ks]) => h('section', {}, h('p', {}, n), h('div', {}, ks.map(cell)))), 'prims'); }
function primButton() { // 시네마4D처럼: 클릭 = 마지막에 쓴 도형 추가, 길게 누르기·모서리 삼각형 = 전체 팔레트
  const b = h('button', { type: 'button', id: 'prim', className: 'ib', tip: _t`${TYPES[lastPrim].label} 추가. 길게 누르거나 모서리를 누르면 모든 도형|클릭 · 길게` }, icon(lastPrim, 20), h('i', { className: 'corner' })); let t = 0, held = false;
  b.onpointerdown = (e) => { held = false; if (e.button) return; const r = b.getBoundingClientRect(); if (e.clientX > r.right - 11 && e.clientY > r.bottom - 13) { held = true; palette(b); return; } t = setTimeout(() => { held = true; palette(b); }, 260); }; b.onpointerleave = () => clearTimeout(t); b.onclick = () => { clearTimeout(t); if (!held) add(lastPrim); held = false; }; b.oncontextmenu = (e) => { e.preventDefault(); clearTimeout(t); palette(b); }; return b;
}
const wholeB = () => { // 이름이 곧 지금 방식이다: 키 전체 이동(기본) ↔ 키프레임 생성. Shift 를 누르는 동안에는 키 전체 이동
  const w = wholeMove(), t = w ? _t('키 전체 이동: 카메라나 오브젝트를 끌면 키를 만들지 않고 모든 키를 함께 옮깁니다. 누르면 키프레임 생성으로 바뀝니다') : _t('키프레임 생성: 키가 있는 카메라나 오브젝트를 끌면 지금 프레임에 키를 만듭니다. Shift를 누르고 끌면 키 전체를 옮깁니다. 누르면 키 전체 이동으로 바뀝니다|Shift + 드래그');
  const b = ib(w ? 'keysall' : 'keyadd', t, () => { app.moveAll = !app.moveAll; emit('movemode'); }, { label: w ? _t('키 전체 이동') : _t('키프레임 생성'), cls: 'lab', on: w }); b.id = 'whole'; return b;
};
on('movemode', () => { const b = $('#whole'); if (!b) return; const f = document.activeElement === b, n = wholeB(); b.replaceWith(n); if (f) n.focus(); });
const helpB = () => { const b = ib('ask', _t('도움말: 켜면 버튼에 마우스를 올렸을 때 자세한 설명이 나옵니다|?'), toggleHelp, { on: helping() }); b.id = 'helpb'; b.setAttribute('aria-pressed', helping()); return b; };
async function toggleHelp() { try { await setHelp(!helping()); } catch { toast(_t('도움말을 불러오지 못했습니다.')); return; } $('#helpb').replaceWith(helpB()); toast(helping() ? _t('도움말을 켰습니다. 버튼이나 설정에 마우스를 올려 보세요.') : _t('도움말을 껐습니다.')); }
function buildTop() {
  const sp = () => h('span', { className: 'sep' }), T = (t, ic, n, k) => ib(ic, `${n}|${k}`, () => setTool(t), { on: app.tool === t }), Ly = (l, ic, n, k = '') => ib(ic, n + (k && '|' + k), () => VP.setLayout(l), { on: VP.layoutMode === l });
  $('#top').replaceChildren(ib('new', _t('새 프로젝트 탭|Ctrl+Alt+N'), newDoc), ib('open', _t('프로젝트 열기|Ctrl+O'), (e) => open(e.currentTarget)), ib('save', _t('저장|Ctrl+S'), () => save()), ib('saveas', _t('저장 위치를 정해 다른 이름으로 저장|Ctrl+Shift+S'), () => save(true)), ib('reset', _t('씬 초기화: 오브젝트, 카메라, 대사를 모두 지우고 빈 씬으로 시작'), resetScene), sp(), ib('undo', _t('실행 취소|Ctrl+Z'), undo), ib('redo', _t('다시 실행|Ctrl+Y'), redo), sp(),
    h('span', { className: 'seg' }, T('select', 'select', _t('선택'), 'V'), T('move', 'move', _t('이동'), 'E'), T('scale', 'scale', _t('크기'), 'T'), T('rotate', 'rotate', _t('회전'), 'R')), wholeB(), sp(), primButton(), ib('set', _t('인물과 배경 자동 배치'), setDialog, { label: _t('자동 배치') }), ib('import', _t('3D 모델 불러오기 (FBX · GLB · OBJ). 파일을 화면에 끌어다 놓아도 됩니다'), pickModel, { label: _t('모델 불러오기') }), h('span', { className: 'grow' }),
    h('span', { className: 'seg' }, Ly('single', 'single', _t('한 화면')), Ly('dual', 'dual', _t('두 화면')), Ly('quad', 'quad', _t('네 화면'), 'F5')), sp(), ib(theme() === 'day' ? 'moon' : 'sun', theme() === 'day' ? _t('나이트 모드로 바꾸기') : _t('데이 모드로 바꾸기'), () => setTheme(theme() === 'day' ? 'night' : 'day')), sel(LANGS, LANG, setLang, _t('언어')), helpB(), ib('help', _t('단축키'), help), ib('render', _t('출력 메뉴 보기 (카메라 뷰 아래)'), VP.showOutput, { cls: 'pri' })); if (fresh.state !== 'none') $('#top .grow').after(ib('import', _t`새 버전 ${fresh.version}`, update, { label: _t('업데이트'), cls: 'pri' }));
}
let fresh = { state: 'none' }; const setFresh = (d) => { fresh = d; if (ready) buildTop(); };
async function update() { // 받아 둔 새 버전으로 바꿔 켠다. 열린 탭은 저장한 뒤 그대로 돌아온다
  if (fresh.state === 'reinstall') { await ask(_t`새 버전 ${fresh.version}`, _t('이번 버전은 설치 명령을 다시 실행해야 받을 수 있습니다. 작업한 프로젝트는 그대로 남습니다.'), _t('확인'), null); return; }
  if (!(await ask(_t`새 버전 ${fresh.version}`, h('span', { className: 'notes' }, (fresh.notes ? fresh.notes + '\n\n' : '') + _t('이미 받아 두었습니다. 지금 다시 시작하거나, 그대로 두면 다음에 앱을 켤 때 적용됩니다.')), _t('지금 다시 시작'), _t('나중에')))) return;
  if (DR.isBusy() || app.rendering || importing) { toast(_t('AI 작업이나 출력이 끝난 뒤에 업데이트하세요.')); return; } play(false); await flush(); ready = false;
  try { await J(await fetch('/api/update/restart', { method: 'POST' })); } catch (e) { ready = true; toast(te(e.message)); return; } toast(_t('업데이트하는 중입니다.'));
  for (let i = 0; i < 80; i++) { await new Promise((r) => setTimeout(r, 400)); try { const j = await (await fetch('/api/hello')).json(); if (j.version) { if (i > 1) { location.reload(); return; } } } catch { /* 다시 켜지는 중 */ } } await ask(_t('업데이트'), _t('앱이 다시 켜지지 않았습니다. 창을 닫고 바탕화면 아이콘으로 다시 켜세요.'), _t('확인'), null);
}
async function setLang(v) { // 화면을 처음부터 다시 그린다. 열린 탭은 저장한 뒤 그대로 돌아온다
  if (DR.isBusy() || app.rendering || importing) { toast(_t('AI 작업이나 출력이 끝난 뒤에 언어를 바꾸세요.')); buildTop(); return; } play(false); await flush(); store.set('lang', v); location.reload();
}
// ── 프로젝트 탭 ──
function buildTabs() {
  $('#tabs').replaceChildren(...app.docs.map((d) => { const nm = h('span', {}, d.project.name), t = h('div', { className: 'ptab' + (d === app.doc ? ' on' : ''), role: 'tab', tabIndex: 0, 'aria-selected': String(d === app.doc), tip: _t`${d.path || _t('아직 파일로 저장하지 않음')}${d.dirty ? _t(' · 저장 안 된 변경 있음') : ''}|더블클릭: 이름 변경`, onclick: () => d !== app.doc && showDoc(d), onkeydown: (e) => { if (e.target === t && e.key === 'Enter') showDoc(d); }, onauxclick: (e) => { if (e.button === 1) shut(d); },
    ondblclick: () => { const i = h('input', { value: d.project.name, 'aria-label': _t('프로젝트 이름') }); nm.replaceWith(i); i.focus(); i.select(); let x = false; i.onkeydown = (e) => { e.stopPropagation(); if (e.key === 'Enter') i.blur(); if (e.key === 'Escape') { x = true; buildTabs(); } }; i.onblur = () => { if (x) return; x = true; const v = i.value.trim(); if (v && v !== d.project.name) { app.project.name = v; commit(); } buildTabs(); }; } }, icon('file', 15), nm, h('i', { className: d.dirty ? 'dirty' : '' }), ib('close', _t('탭 닫기'), (e) => { e.stopPropagation(); shut(d); }, { size: 13 })); return t; }), ib('plus', _t('새 프로젝트 탭'), newDoc, { size: 16 }));
}
const blank = (name = _t('새 프로젝트')) => { const p = newProject(), c = newCamera(_t('컷 1')); p.name = name; addCut(p, c, { srcIn: 0 }); return p; };
function newDoc() { const n = new Set(app.docs.map((d) => d.project.name)); let k = _t('새 프로젝트'), i = 2; while (n.has(k)) k = _t`새 프로젝트 ${i++}`; showDoc(openDoc(blank(k))); }
function resetScene() { // 화면 비율, fps, 컬러 설정과 히스토리는 남긴다
  const o = app.project; if (AI.isBlank(o)) { toast(_t('이미 빈 씬입니다.')); return; } const p = blank(o.name); for (const k of ['fps', 'ratio', 'quality', 'width', 'height', 'colorMode', 'mono', 'sky', 'floor', 'grid', 'shadows', 'filters']) p[k] = JSON.parse(JSON.stringify(o[k])); play(false); select(null); replaceProject(p); setT(0); toast(_t('씬을 비웠습니다.'), { t: _t('되돌리기'), fn: undo });
}
async function shut(d) { if (d.dirty || (!d.path && d.project.objects.length)) { if (!(await ask(_t('탭 닫기'), _t`‘${d.project.name}’에 파일로 저장하지 않은 내용이 있습니다. 저장하지 않고 닫을까요?`, _t('저장하지 않고 닫기')))) return; } closeDoc(d); buildTabs(); }
const J = async (r) => { const j = await r.json(); if (!r.ok) throw new Error(te(j.error) || _t('서버 오류')); return j; }, post = (u, b) => fetch(u, { method: 'POST', body: JSON.stringify(b) }).then(J);
const fileOf = (d) => ({ ...d.project, ai: { prompt: d.ai.prompt, hist: d.ai.hist, cur: d.ai.cur } }); // 히스토리와 원본 프롬프트도 파일에 함께 담는다
async function save(as = false) {
  const d = app.doc; try {
    let p = d.path; if (as || !p) { const dir = p?.replace(/[\\/][^\\/]*$/, ''); toast(_t('윈도우 저장 창에서 위치를 고르세요.')); p = (await post('/api/pick', { kind: 'save', lang: LANG, name: d.project.name, dir })).path; if (!p) { toast(_t('저장을 취소했습니다.')); return; } d.project.name = p.split(/[\\/]/).pop().replace(/\.json$/i, ''); }
    const put = (q) => fetch('/api/file?path=' + encodeURIComponent(q), { method: 'PUT', body: JSON.stringify(fileOf(d)) }).then(J); await put(p); d.path = p; d.saved = JSON.stringify(d.project); d.hist[d.hi] = d.saved; d.dirty = false; emit('saved'); buildTabs(); toast(_t`${p} 에 저장했습니다.`);
  } catch (e) { toast(_t('저장하지 못했습니다. ') + e.message); }
}
async function openPath(p) { try { const was = app.docs.find((d) => d.path === p); if (was) { showDoc(was); return; } const { ai, ...pr } = await J(await fetch('/api/file?path=' + encodeURIComponent(p))); const d = openDoc(pr, { path: p }); if (ai) d.ai = { prompt: null, hist: [], cur: null, ...ai }; const only = app.docs[0]; showDoc(d); if (app.docs.length === 2 && !only.dirty && !only.path && !only.project.objects.length) { closeDoc(only); buildTabs(); } } catch (e) { toast(_t('열지 못했습니다. ') + e.message); } }
async function open(at) { const R = await fetch('/api/recent').then(J).catch(() => []); const pick = async () => { try { toast(_t('윈도우 파일 창에서 고르세요.')); const { path } = await post('/api/pick', { kind: 'open', lang: LANG, dir: app.doc.path?.replace(/[\\/][^\\/]*$/, '') }); if (path) openPath(path); } catch (e) { toast(e.message); } }; if (!R.length) { pick(); return; } menu(at || $('#top').children[1], [{ t: _t('파일에서 열기'), ic: 'open', k: '…', fn: pick }, '-', _t('최근 파일'), ...R.map((r) => ({ t: `${r.name}  —  ${r.dir}`, ic: 'file', fn: () => openPath(r.path) }))]); }

// ── 하단 도구줄 ──
const LT = [['cuts', 'cuts', _t('컷 편집')], ['curve', 'curve', _t('커브')], ['dope', 'dope', _t('도프시트')]], INT = [['real', _t('현실적'), _t('실제 촬영처럼 움직이며 들어와 중반에 빨라지고 끝에서도 멈추지 않습니다'), 'ireal'], ['linear', _t('리니어'), _t('일정한 속도로 움직입니다'), 'ilinear'], ['auto', _t('이즈'), _t('멈춘 상태에서 부드럽게 출발하고 부드럽게 멈춥니다'), 'iauto'], ['easein', _t('천천히 출발'), _t('처음만 느리게 시작합니다'), 'iin'], ['easeout', _t('천천히 도착'), _t('끝에서만 느려집니다'), 'iout'], ['step', _t('계단##step'), _t('다음 키까지 멈춰 있다가 바로 바뀝니다'), 'istep']], INT2 = [['flat', _t('수평'), _t('키에서 완만하게 멈춥니다'), 'iflat'], ['break', _t('핸들 분리'), _t('좌우 핸들을 따로 움직입니다'), 'ibreak']];
const ctxBox = h('span', { id: 'ctx' }), playB = h('button', { type: 'button', className: 'ib play', id: 'play' }), tot = h('span', { id: 'tot', className: 'nums' }), meas = h('span', { id: 'meas', className: 'nums' }); let fr, fps;
function buildBar() {
  fr = tcNum({ full: true, get: () => Math.round(curT() * app.project.fps), set: (v) => { play(false); setT((v || 0) / app.project.fps); }, tip: _t('현재 시간') }); fps = num({ get: () => app.project.fps, set: (v, d) => { app.project.fps = clamp(Math.round(v || 24), 1, 120); if (d) { commit(true); setT(snap(curT())); } }, step: 1, min: 1, max: 120, digits: 0, unit: 'fps', tip: _t('초당 프레임 수') });
  const loopB = ib('loop', _t('반복 재생'), () => { app.loop = !app.loop; loopB.classList.toggle('on', app.loop); }, { on: app.loop }), autoB = ib('autokey', _t('자동 키: 값을 바꾸면 키가 기록됩니다|Ctrl+F9'), () => { app.autokey = !app.autokey; autoB.classList.toggle('rec', app.autokey); if (app.autokey && app.moveAll) { app.moveAll = false; emit('movemode'); } }); autoB.id = 'auto';
  $('#bar').replaceChildren(h('nav', { className: 'ftabs', id: 'btabs' }, LT.map(([k, ic, n]) => h('button', { type: 'button', 'data-b': k, onclick: () => setTab(k) }, icon(ic, 16), n))), ctxBox, h('span', { className: 'grow' }), h('span', { id: 'trans' }, ib('start', _t('처음으로|Shift+F'), CMD.start), ib('pkey', _t('이전 키|Ctrl+F'), () => KE.jumpKey(-1)), ib('prev', _t('이전 프레임|F'), () => step(-1)), playB, ib('next', _t('다음 프레임|G'), () => step(1)), ib('nkey', _t('다음 키|Ctrl+G'), () => KE.jumpKey(1)), loopB, fr, tot, ib('keyadd', _t('선택한 대상의 지금 상태를 키로 기록|F9'), CMD.rec), autoB, fps, tip(meas, _t('재생 중 실제로 표시된 속도'))));
  playB.onclick = () => play(); setPlay();
}
const setPlay = () => { playB.replaceChildren(icon(app.playing ? 'pause' : 'play', 18)); tip(playB, (app.playing ? _t('정지') : _t('재생')) + _t('|F8 · 스페이스')); };
const trimSeg = () => { const g = h('span', { className: 'seg trims', role: 'group', 'aria-label': _t('컷 길이 조절 방식') }, CU.TRIM.map(([k, n, t, key]) => h('button', { type: 'button', 'data-k': k, tip: _t`컷 옆을 끌면 ${t}${key && '|' + key}`, onclick: () => { app.trimMode = k; store.set('trim', k); showTrim(); } }, n))); showTrim(g); return g; };
function showTrim(g = $('#ctx .trims')) { const now = app.trimHeld || app.trimMode; g?.querySelectorAll('button').forEach((b) => { b.classList.toggle('on', b.dataset.k === now); b.setAttribute('aria-pressed', String(b.dataset.k === now)); }); }
app.trimMode = store.get('trim', 'trim'); on('trimmode', () => showTrim());
const heldTrim = (e) => { const v = app.tab !== 'cuts' || $('#dlg').open ? null : e.ctrlKey || e.metaKey ? 'roll' : e.altKey ? 'stretch' : null; if (v !== app.trimHeld && !CU.dragging()) { app.trimHeld = v; showTrim(); } }; addEventListener('keydown', heldTrim); addEventListener('keyup', heldTrim); addEventListener('blur', () => { app.trimHeld = null; showTrim(); });
const objB = () => { const b = ib('objkeys', _t('오브젝트 키도 함께: 켜 두면 컷의 길이나 속도를 바꿀 때 인물과 오브젝트의 키도 같은 비율로 늘고 줄어듭니다. 다른 컷의 화면은 그대로입니다. 꺼 두면 카메라 키만 조절합니다'), () => { app.objKeys = !app.objKeys; buildCtx(); }, { label: _t('오브젝트 키도'), cls: 'lab', on: app.objKeys }); b.id = 'objkeys'; b.setAttribute('aria-pressed', String(app.objKeys)); return b; };
function buildCtx() {
  const k = [...app.keySel], out = []; if (app.tab === 'cuts') { const n = selection().filter((e) => e.kind === 'camera').length; out.push(trimSeg(), objB(), h('span', { className: 'sep' }), ib('addcut', _t('지금 뷰 시점으로 카메라와 컷 추가'), CU.newCut), ib('cut', _t('재생 위치에서 컷 자르기|K'), CU.splitCut), ib('dup', _t('선택한 컷 복제'), CU.dupCut), ib('trash', _t('선택한 컷 삭제|Delete'), () => CU.deleteCut()), ib('fit', _t('모든 컷 보기|H'), CU.frameCuts), h('span', { className: 'sep' }), ib('speech', _t('재생 위치에 대사 추가'), () => SD.editLine(), { label: _t('대사'), cls: 'lab' }), ib(SV.voiceOn() ? 'sound' : 'mute', SV.voiceOn() ? _t('대사 소리 끄기') : _t('대사 소리 켜기'), () => { SV.setVoice(!SV.voiceOn()); buildCtx(); }, { on: SV.voiceOn() })); void n; }
  const cur = KE.interpNow(), cams = app.tab === 'cuts' && !k.length ? KE.cutCams() : [], who = k.length ? _t`키 ${k.length}개` : cams.length ? (cams.length > 1 ? _t`컷 ${cams.length}개` : cams[0].name) : _t('전체 키');
  out.push(h('span', { className: 'sep' }), h('span', { className: 'seg', role: 'group', 'aria-label': _t`${who} 보간` }, [...INT, ...(app.tab === 'cuts' ? [] : INT2)].map(([m, n, t, ic]) => ib(ic, _t`${n}: ${t}|${who}에 적용`, () => KE.setInterp(m), { on: m === cur })))); if (app.tab !== 'cuts') out.push(ib('fit', _t('모든 키 보기|H'), () => KE.frameKeys(false)));
  if (k.length) { const F = app.project.fps; if (k.every((q) => Math.abs(q.t - k[0].t) < 0.004)) out.push(tcNum({ get: () => Math.round((([...app.keySel][0] || k[0]).t) * F), set: (v, d) => d && KE.editKey('t', v / F), tip: _t('키 시간') })); if (k.length === 1) out.push(num({ get: () => k[0].v, set: (v, d) => d && KE.editKey('v', v), tip: _t('키 값') })); }
  ctxBox.replaceChildren(...out);
}
let ctxQ = 0; const lazyCtx = () => { if (!ctxQ) ctxQ = setTimeout(() => { ctxQ = 0; buildCtx(); }, 60); };
function setTab(t) { const s = app.sceneT; app.tab = t; $$('#btabs button').forEach((b) => b.classList.toggle('on', b.dataset.b === t)); $('#cutpane').classList.toggle('on', t === 'cuts'); $('#keypane').classList.toggle('on', t !== 'cuts'); if (t === 'cuts') setEditT(app.editT); else setSceneT(s); buildCtx(); KE.buildTracks(); if (t !== 'cuts') requestAnimationFrame(() => { KE.frameKeys(false); if (t === 'dope') requestAnimationFrame(KE.showRow); }); app.dirty = true; }
function setTool(t) { VP.setNav(null); app.tool = t; buildTop(); app.dirty = true; }
function refreshTime() { fr?.show(); tot.textContent = mode() === 'edit' ? `/ ${tc(totalDur(app.project) * app.project.fps, app.project.fps, true)}` : _t('씬'); }
let clock = null; // 재생 기준 시계
function play(v = !app.playing) { const [a, b] = range(); if (v) { let t = curT(); if (t < a || t >= b - 1.5 / app.project.fps) t = a; clock = { t0: performance.now(), s: t, last: -1 }; fpsN = 0; fpsT = performance.now(); drops = 0; setT(t); } app.playing = v; v ? SV.begin(app.editT) : SV.stop(); setPlay(); app.dirty = true; if (!v) { refreshTime(); AT.refresh(); buildList(); meas.textContent = ''; } }
const step = (n) => { play(false); setT(snap(curT()) + n / app.project.fps); };

// ── 명령 ──
function add(type) { lastPrim = type; store.set('prim', type); buildTop(); place(addObject(app.project, type)); }
const picker = h('input', { type: 'file', accept: IM.EXT.map((e) => '.' + e).join(), multiple: true, hidden: true }); document.body.append(picker); picker.onchange = () => { const L = [...picker.files]; picker.value = ''; importFiles(L); };
function pickModel() { picker.click(); }
let importing = false;
async function importFiles(L) { // 여러 개면 하나씩 차례로
  if (importing || app.rendering || !L.length) return; importing = true; const doc = app.doc; try {
    for (const f of L) { let r; try { r = await IM.readModel(f); } catch (e) { if (e.cancel) { toast(e.message); break; } await ask(_t('불러오지 못했습니다'), `${f.name}: ${e.message}`, _t('확인'), null); continue; }
      if (app.doc !== doc) showDoc(doc); const s = r.meta.size, o = addObject(app.project, 'model', { name: r.name, model: IM.modelProps(r) }); ['x', 'y', 'z'].forEach((a, i) => { o.p['scl.' + a] = +s[i].toFixed(4) || 0.001; }); if (r.meta.char) { o.folder = 'person'; o.autoOrient = false; } S3.sync(); place(o); const m = o.model; toast(_t`${o.name}을(를) 불러왔습니다. 높이 ${s[1].toFixed(2)}m${m.clips.length ? _t`, 동작 ${m.clips.length}개` : ''}.${r.meta.guess ? _t(' 단위를 알 수 없어 크기를 짐작했으니 오른쪽에서 높이를 확인하세요.') : ''}`); }
  } finally { importing = false; }
}
const hasFile = (e) => [...(e.dataTransfer?.types || [])].includes('Files'); addEventListener('dragover', (e) => { if (hasFile(e)) { e.preventDefault(); $('#view').classList.add('drop'); } }); addEventListener('dragleave', (e) => { if (!e.relatedTarget) $('#view').classList.remove('drop'); }); addEventListener('drop', (e) => { $('#view').classList.remove('drop'); if (!hasFile(e)) return; e.preventDefault(); importFiles([...e.dataTransfer.files]); });
MD.onLoaded((f, bad) => { if (bad) toast(_t('불러온 모델 파일을 찾을 수 없어 상자로 표시합니다. 같은 파일을 다시 불러오세요.')); });
function place(o) {
  const p = VP.editorPose(), d = VP.panes.find((q) => q.view === 'persp')?.ed.depth || 8; const c = new (S3.scene.position.constructor)(0, 0, -d).applyEuler(new (S3.scene.rotation.constructor)(p.p * Math.PI / 180, p.h * Math.PI / 180, 0, 'YXZ')).add(p.pos);
  let x = Math.round(c.x * 2) / 2, z = Math.round(c.z * 2) / 2; while (app.project.objects.some((q) => q !== o && Math.hypot(val(q, 'pos.x', app.sceneT) - x, val(q, 'pos.z', app.sceneT) - z) < 0.5)) x += 1; o.p['pos.x'] = x; o.p['pos.z'] = z; commit(true); select(o.id);
}
function duplicate() { const es = selection(); if (!es.length) return; if (es.some((e) => e.kind === 'camera')) { CU.dupCut(); return; } const ids = es.map((e) => { const c = JSON.parse(JSON.stringify(e)); c.id = uid('o'); c.name = uniqueName(app.project, e.name); c.colorLock = false; delete c.same; c.color = pickColor(app.project, c); c.p['pos.x'] += 0.8; c.tracks['pos.x']?.forEach((q) => (q.v += 0.8)); app.project.objects.push(c); return c.id; }); commit(true); select(ids, 'many'); }
function remove() { const es = selection(); if (!es.length) return; const cams = es.filter((e) => e.kind === 'camera').length, ids = new Set(es.filter((e) => e.kind === 'object').map((e) => e.id)), pr = app.project; if (cams) CU.deleteCut(); if (!ids.size) return; pr.objects = pr.objects.filter((o) => !ids.has(o.id)); pr.cameras.forEach((c) => { if (ids.has(c.target)) { c.target = null; c.follow = false; } }); commit(true); select(null); }
function setDialog() { let k = 'street', n = 2, clear = true; const C = h('input', { type: 'checkbox', checked: true, onchange: (e) => (clear = e.target.checked) }); dialog(_t('인물과 배경 자동 배치'), row(_t('배경'), sel(Object.entries(PS.SETS).map(([a, b]) => [a, b.label]), k, (v) => (k = v))), row(_t('인물 수'), num({ get: () => n, set: (v) => (n = Math.round(v)), step: 1, min: 0, max: 30, digits: 0, bar: true, unit: _t('명') })), h('label', { className: 'chk' }, C, _t('기존 오브젝트를 지우고 새로 배치')), h('p', { className: 'note' }, _t('글로 설명해서 만들려면 왼쪽 AI 연출 창을 사용하세요.')), h('div', { className: 'btns end' }, h('button', { onclick: closeDialog }, _t('취소')), h('button', { className: 'pri', onclick: () => { PS.buildSet(k, n, clear); closeDialog(); VP.frameView(VP.panes[0]); } }, _t('배치하기')))); }
function help() {
  const T = (n, r) => h('section', {}, h('h4', {}, n), h('table', {}, r.map(([a, b]) => h('tr', {}, h('td', {}, a), h('td', {}, b)))));
  dialog(_t('단축키'), h('div', { className: 'help' }, T(_t('뷰 (시네마4D 기준)'), [[_t('Alt + 왼쪽 드래그'), _t('회전 (커서 아래 지점 중심)')], [_t('Alt + 가운데 드래그'), _t('이동')], [_t('Alt + 오른쪽 드래그 / 휠'), _t('줌')], [_t('1 / 2 / 3 누르고 드래그'), _t('이동 / 줌 / 회전')], [_t('뷰 오른쪽 위 버튼'), _t('누른 채 끌기 · 눌러서 켜 두기 (Esc로 끄기)')], [_t('가운데 클릭'), _t('뷰 최대화 전환')], ['F1 F2 F3 F4 / F5', _t('퍼스·탑·라이트·프론트 / 네 화면')], [_t('H · S 또는 O'), _t('전체 보기 · 선택 보기')], [key('Ctrl+Shift+Z'), _t('뷰 되돌리기')]]), T(_t('편집'), [['V / E / T / R', _t('선택 / 이동 / 크기 / 회전')], [_t('Ctrl·Shift + 클릭'), _t('여러 개 선택')], [_t('Ctrl + 기즈모 드래그'), _t('복사')], [_t('Shift + 기즈모 드래그'), _t('키프레임 생성일 때 키 전체를 함께 이동')], [key('Ctrl+Shift+D · Delete'), _t('복제 · 삭제')], [key('Ctrl+D'), _t('음성 입력 켜기 · 끄기')], ['?', _t('자세한 도움말 켜기 · 끄기')], [_t('FBX·GLB·OBJ 끌어다 놓기'), _t('3D 모델 불러오기')], [key('F9 · Ctrl+F9'), _t('키 기록 · 자동 키')], [_t('F8 또는 스페이스'), _t('재생')], ['F / G', _t('이전 / 다음 프레임 (Ctrl: 키, Shift: 처음/끝)')], [_t('숫자칸 드래그'), _t('값 조절 (Shift ×10, Alt ×0.1)')]]), T(_t('컷 편집'), [[_t('Ctrl · Shift + 클릭'), _t('컷 여러 개 선택')], [_t('빈 곳에서 드래그'), _t('범위로 선택')], [_t('키 좌우 드래그'), _t('키 타이밍 이동')], [_t('키 상하 드래그'), _t('속도 완급 조절')], [_t('키 줄에서 드래그'), _t('키 여러 개 선택')], [_t('컷 드래그'), _t('순서 변경')], [_t('컷 옆 드래그'), _t('길이만 조절 (버튼으로 방식 고정)')], [_t('Ctrl + 컷 옆 드래그'), _t('옆 컷과의 경계만 이동')], [_t('Alt + 컷 옆 드래그'), _t('카메라 키와 커브 속도까지 조절')], [_t('오브젝트 키도 버튼'), _t('컷 길이·속도에 오브젝트 키도 맞춤')], [_t('Alt + 컷 가운데 드래그'), _t('내용만 밀기 (슬립)')], [_t('대사 띠 드래그 · 더블클릭'), _t('대사 옮기기 · 고치기')], [_t('대사 띠 양 끝 드래그'), _t('말 속도 조절')], [_t('오른쪽 클릭'), _t('보간 고르기, 자르기, 복제')], [_t('K · 더블클릭'), _t('자르기 · 카메라 커브 열기')]]), T(_t('커브 · 도프시트'), [[_t('얇은 선 드래그'), _t('속성 전체 이동')], [_t('선 양 끝 괄호 드래그'), _t('애니메이션 길이 조절')], [_t('Ctrl + 클릭'), _t('커브나 축 줄 위에 키 추가')], [_t('핸들 드래그 · Shift'), _t('기울기 조절 · 한쪽만')], ['Tab', _t('커브 ↔ 도프시트')]])), version ? h('p', { className: 'note' }, _t`버전 ${version}`) : '').classList.add('wide');
}
const CMD = { start: () => { play(false); setT(range()[0]); }, rec: () => { const e = selected() || activeCam(); if (!e) return; recordKey(e, val); commit(true); toast(_t`${e.name}: ${tc(app.sceneT * app.project.fps, app.project.fps)}에 키를 기록했습니다.`); } };

const typing = (e) => { const t = e.target; return (/^(TEXTAREA|SELECT)$/.test(t.tagName) || (t.tagName === 'INPUT' && !t.readOnly && !['checkbox', 'range', 'color'].includes(t.type))); };
addEventListener('keydown', (e) => {
  if ($('#dlg').open) return; const c = e.ctrlKey || e.metaKey, k = e.code; if (c && k === 'KeyD' && !e.shiftKey && !e.altKey) { e.preventDefault(); if (!e.repeat) DR.talk(); return; } if (typing(e) && !(c && k === 'KeyS')) return; const keys = app.hover === 'keys' && app.tab !== 'cuts', cuts = app.hover === 'cuts' && app.tab === 'cuts'; let hit = true;
  if (/^Digit[123]$/.test(k) && !c) { VP.nav.key = CU.nav.key = KE.nav.key = k[5]; } else if (c && e.altKey && k === 'KeyN') newDoc(); else if (c && k === 'KeyO') open(); else if (c && e.shiftKey && k === 'KeyZ') VP.undoView(VP.hoverPane); else if (c && k === 'KeyZ') undo(); else if (c && k === 'KeyY') redo(); else if (c && k === 'KeyS') save(e.shiftKey); else if (c && k === 'KeyD') duplicate(); else if (c && k === 'KeyA' && keys) KE.selectAllKeys(); else if (c && k === 'KeyA' && cuts) select(app.project.clips.map((q) => q.cam), 'many'); else if (c && k === 'KeyF') KE.jumpKey(-1); else if (c && k === 'KeyG') KE.jumpKey(1); else if (c && k === 'F9') $('#auto').click(); else if (c) hit = false;
  else if (e.key === '?' || (k === 'Slash' && e.shiftKey)) { if (!e.repeat) toggleHelp(); } else if (k === 'F8' || (k === 'Space' && !e.target.closest?.('button:focus-visible'))) play(); else if (k === 'F9') CMD.rec(); else if (k === 'KeyV') setTool('select'); else if (k === 'KeyE') setTool('move'); else if (k === 'KeyT') setTool('scale'); else if (k === 'KeyR') setTool('rotate'); else if (k === 'Escape' && VP.navOn()) VP.setNav(null); else if (k === 'KeyK') { if (app.tab === 'cuts') CU.splitCut(); }
  else if (k === 'KeyF') e.shiftKey ? CMD.start() : step(-1); else if (k === 'KeyG') { if (e.shiftKey) { play(false); setT(range()[1] - 1 / app.project.fps); } else step(1); }
  else if (k === 'KeyH') { if (app.hover === 'view') VP.frameView(VP.hoverPane); else app.tab === 'cuts' ? CU.frameCuts() : KE.frameKeys(false); } else if (k === 'KeyS' || k === 'KeyO') { if (keys) KE.frameKeys(true); else if (app.sel) VP.frameView(VP.hoverPane, app.sel); }
  else if (k === 'Tab' && app.tab !== 'cuts' && keys) setTab(app.tab === 'curve' ? 'dope' : 'curve'); else if (/^F[1-4]$/.test(k)) { let p = VP.hoverPane; if (p.view === 'camera') p = VP.panes.find((q) => q.on && q.view !== 'camera') || p; VP.setView(p, { F1: 'persp', F2: 'top', F3: 'right', F4: 'front' }[k]); } else if (k === 'F5') VP.setLayout(VP.layoutMode === 'quad' ? 'dual' : 'quad');
  else if (k === 'Delete' || k === 'Backspace') { if (keys || (cuts && app.keySel.size)) KE.deleteKeys(); else if (cuts && app.lineSel) SD.removeLine(app.lineSel); else if (cuts) CU.deleteCut(); else remove(); } else hit = false; if (hit) e.preventDefault();
});
const clr = () => { VP.nav.key = CU.nav.key = KE.nav.key = null; }; addEventListener('keyup', (e) => { if (/^Digit/.test(e.code)) clr(); if (e.key === 'Alt') e.preventDefault(); }); addEventListener('blur', clr);
$('#view').onpointerenter = () => (app.hover = 'view'); $('#cutpane').onpointerenter = () => (app.hover = 'cuts'); $('#keypane').onpointerenter = () => (app.hover = 'keys'); $('#side').onpointerenter = () => (app.hover = 'side');
document.addEventListener('click', (e) => { const b = e.target.closest?.('button'); if (b && !b.closest('dialog') && e.detail) b.blur(); });

let queued = false; on('change', () => lazyCtx()); on('struct', () => { if (queued) return; queued = true; queueMicrotask(() => { queued = false; buildCtx(); buildTabs(); fps?.show(); refreshTime(); }); });
on('select', lazyCtx); on('keysel', lazyCtx); on('time', () => { if (!app.playing) refreshTime(); }); on('layout', buildTop); on('theme', buildTop); on('doc', () => { buildTabs(); play(false); });
on('cutmenu', (at) => { const k = app.keySel.size, now = KE.interpNow(); menu(at, [k ? _t`키 ${k}개 보간` : _t('카메라 전체 보간'), ...INT.map(([m, n, , ic]) => ({ t: n, ic, k: m === now ? _t('사용 중') : null, fn: () => KE.setInterp(m) })), '-', ...(k ? [{ t: _t('키 삭제'), ic: 'trash', k: 'Delete', fn: () => KE.deleteKeys() }] : [{ t: _t('재생 위치에서 자르기'), ic: 'cut', k: 'K', fn: CU.splitCut }, { t: _t('복제'), ic: 'dup', fn: CU.dupCut }, { t: _t('삭제'), ic: 'trash', k: 'Delete', fn: () => CU.deleteCut() }]), { t: _t('커브로 열기'), ic: 'curve', fn: () => setTab('curve') }]); });
on('select', () => { app.lineSel = null; }); on('editline', (id) => SD.editLine(id)); on('linemenu', ({ at, q }) => menu(at, [{ t: _t('대사 고치기'), ic: 'edit', k: _t('더블클릭'), fn: () => SD.editLine(q.line.id) }, { t: _t('들어보기'), ic: 'sound', fn: () => SV.preview(q) }, q.line.rate && { t: _t('속도를 자동으로 되돌리기'), ic: 'reset', fn: () => { q.line.rate = null; commit(true); } }, { t: _t('삭제'), ic: 'trash', k: 'Delete', fn: () => SD.removeLine(q.line.id) }]));
on('opencurve', (id) => { select(id); setTab('curve'); }); on('showcurve', ({ id, ks }) => { if (app.sel !== id) select(id, 'set', { pin: true }); setTab('curve'); if (ks) KE.showTracks(ks); requestAnimationFrame(() => KE.frameKeys(false)); }); on('frame', (id) => VP.frameView(VP.hoverPane, id)); on('remove', remove); on('staged', () => { CU.frameCuts(); KE.frameKeys(false); }); on('playall', () => { setTab('cuts'); play(false); setT(0); play(true); });
// 열려 있는 탭 자동 저장
let sv = 0, wasDirty = null; const pack = (d) => ({ id: d.id, project: d.project, path: d.path, dirty: d.dirty, ai: d.ai, ui: { ...d.ui, editT: d === app.doc ? app.editT : d.ui.editT } });
const flush = () => { clearTimeout(sv); sv = 0; if (!ready) return; return fetch('/api/session', { method: 'PUT', body: JSON.stringify({ order: app.docs.map((d) => d.id), active: app.doc.id, doc: pack(app.doc), ops: AI.exportOps() }) }).catch(() => {}); }; let ready = false;
on('saved', () => { if (app.doc && app.doc.dirty !== wasDirty) { wasDirty = app.doc.dirty; buildTabs(); } clearTimeout(sv); sv = setTimeout(flush, 500); }); on('docleave', (d) => { if (ready && sv) fetch('/api/session', { method: 'PUT', body: JSON.stringify({ order: app.docs.map((x) => x.id), active: app.doc.id, doc: pack(d) }) }).catch(() => {}); });

// ── 메인 루프: 프로젝트 fps에 맞춰 표시. 느린 PC에서는 화면 해상도를 낮춰 속도를 지킨다 ──
let fpsN = 0, fpsT = 0, drops = 0;
function loop() {
  requestAnimationFrame(loop); if (app.rendering) { SV.stop(); return; } const F = app.project.fps;
  if (app.playing) {
    const now = performance.now(), [a, b] = range(), len = Math.max(1 / F, b - a), sp = mode() === 'edit' ? 1 : activeClip()?.clip.speed || 1; let again = false, t = clock.s + (now - clock.t0) / 1000 * sp;
    if (t >= b) { if (!app.loop) { play(false); setT(b - 1 / F); return; } t = a + ((t - a) % len); clock = { t0: now, s: t, last: -1 }; again = true; }
    const f = Math.floor(t * F + 1e-4); if (f !== clock.last) { if (clock.last >= 0 && f > clock.last + 1) drops += f - clock.last - 1; clock.last = f; setT(f / F, true); app.dirty = true; fpsN++; if (again) SV.begin(app.editT); else SV.tick(t); }
    if (now - fpsT >= 1000) { const m = fpsN * 1000 / (now - fpsT); meas.textContent = m.toFixed(1); app.measured = m; app.drops = drops; const bad = drops > F * 0.08; meas.className = 'nums' + (bad ? ' bad' : ''); if (bad && VP.quality.level < 3) { VP.quality.level++; VP.resize(); } fpsN = 0; fpsT = now; drops = 0; }
  } else if (playB.dataset.p === '1') { setPlay(); SV.stop(); } playB.dataset.p = app.playing ? '1' : '';
  if (!app.dirty) return; app.dirty = false; const T0 = performance.now(); VP.render(Math.round(app.sceneT * F)); app.tab === 'cuts' ? CU.draw() : KE.draw(); app.cost = performance.now() - T0; if (app.playing) fr.show();
}
(async () => {
  let s = null; try { s = await J(await fetch('/api/session')); } catch { /* 서버 없음 */ }
  for (const d of s?.docs || []) openDoc(d.project, { id: d.id, path: d.path, dirty: d.dirty, ai: { prompt: null, hist: [], cur: null, ...d.ai }, ui: d.ui || {} }); if (!app.docs.length && s?.live) openDoc(s.live, { dirty: true }); if (!app.docs.length) { const p = newProject(); p.name = _t('예제'); PS.demo(p); recolorAll(p); openDoc(p); }
  VP.setLayout(store.get('layout', 'dual')); buildBar(); showDoc(app.docs.find((d) => d.id === s?.active) || app.docs[0]); buildTop(); setTab('cuts'); CB.build(); DR.init(); document.fonts?.ready.then(() => (app.dirty = true)); ready = true; flush(); loop(); on('layout', () => store.set('layout', VP.layoutMode));
  const es = new EventSource('/api/events'); es.addEventListener('update', (e) => setFresh(JSON.parse(e.data))); fetch('/api/update').then((r) => r.json()).then((d) => d.state && d.state !== 'none' && setFresh(d)).catch(() => {}); fetch('/api/hello').then((r) => r.json()).then((d) => (version = d.version || '')).catch(() => {}); es.addEventListener('takeover', async () => { es.close(); await flush(); ready = false; play(false); await ask(_t('다른 창에서 앱을 열었습니다'), _t('작업이 서로 덮어쓰이지 않도록 이 창은 저장을 멈췄습니다. 이 창에서 이어서 하려면 아래를 누르세요.'), _t('이 창에서 계속'), null); location.reload(); }); es.onmessage = async (e) => { try { const d = JSON.parse(e.data), before = JSON.stringify(app.project), t = AI.applyOps(d.ops, { replace: d.replace }) || _t('대화창에서 보낸 연출을 적용했습니다.'); await DR.record(app.doc, { text: d.text || _t('대화창에서 보낸 연출'), scope: 'chat', who: _t('대화창'), summary: t, before }); emit('staged'); DR.announce({ title: _t('연출 완료'), text: t }); } catch (x) { toast(_t('적용 실패: ') + x.message); } };
})();
window.previz = { app, VP, CU, KE, PS, AI, DR, AT, CB, PR, RIG, exportVideo, play, setT, setTab, select, commit, undo, redo, deltaE, entities, val, uid, layout, byId, openDoc, showDoc, closeDoc, save, openPath, flush, MD, IM, importFiles, SV, SD };
