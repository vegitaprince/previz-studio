// AI 없이 바로 쓰는 배경·인물 자동 배치와 카메라 무브
import { _t } from './i18n.js';
import { app, commit, select } from './state.js';
import { addObject, setKey, val, byId, clipOut, D2R, recolorAll, newCamera, addCut, nextCamName, uid } from './model.js';
import { rawPose, targetPoint } from './rig.js';

const O = (type, name, pos, size, h = 0) => ({ type, name, pos, size, h });
const rnd = (a, b) => a + Math.random() * (b - a);
const line = (n, f) => Array.from({ length: n }, (_, i) => f(i));
export const SETS = {
  street: { label: _t('거리'), make: () => [O('plane', _t('도로'), [0, 0, 0], [7, 0.02, 60]), ...line(8, (i) => { const s = i % 2 ? 1 : -1, w = rnd(6, 9), h = rnd(6, 16); return O('box', _t('건물'), [s * (6.5 + w / 2), 0, -20 + Math.floor(i / 2) * 12], [w, h, rnd(8, 11)]); }), O('car', _t('자동차'), [2.2, 0, -8]), O('tree', _t('가로수'), [-4.7, 0, 5]), O('tree', _t('가로수'), [4.7, 0, 9]), O('cylinder', _t('가로등'), [-4.4, 0, -6], [0.18, 5, 0.18])] },
  room: { label: _t('실내 방'), make: () => [O('wall', _t('뒷벽'), [0, 0, -3], [7, 2.7, 0.15]), O('wall', _t('왼쪽 벽'), [-3.5, 0, 0], [6, 2.7, 0.15], 90), O('wall', _t('오른쪽 벽'), [3.5, 0, 0], [6, 2.7, 0.15], 90), O('table', _t('테이블'), [0, 0, -0.6]), O('chair', _t('의자'), [-1.05, 0, -0.6], null, 90), O('chair', _t('의자'), [1.05, 0, -0.6], null, -90), O('box', _t('소파'), [-2.6, 0, 1.4], [0.9, 0.75, 2]), O('box', _t('책장'), [2.4, 0, -2.75], [1.4, 2.1, 0.35])] },
  corridor: { label: _t('골목·복도'), make: () => [O('wall', _t('왼쪽 벽'), [-1.7, 0, 0], [26, 4, 0.2], 90), O('wall', _t('오른쪽 벽'), [1.7, 0, 0], [26, 4, 0.2], 90), O('wall', _t('끝 벽'), [0, 0, -13], [3.6, 4, 0.2]), O('box', _t('상자 더미'), [-1.15, 0, -4], [0.8, 0.9, 0.9]), O('cylinder', _t('드럼통'), [1.2, 0, 1], [0.6, 0.9, 0.6]), O('box', _t('실외기'), [1.35, 2.2, -6], [0.5, 0.7, 0.9])] },
  forest: { label: _t('숲'), make: () => [...line(13, () => { const a = rnd(0, 6.283), r = rnd(5, 16), s = rnd(0.8, 1.6); return O('tree', _t('나무'), [Math.sin(a) * r, 0, Math.cos(a) * r], [2.6 * s, 4.8 * s, 2.6 * s]); }), O('sphere', _t('바위'), [-2.6, -0.3, -2], [1.7, 1.2, 1.4]), O('sphere', _t('바위'), [3, -0.2, 1.8], [1, 0.8, 1.1]), O('cylinder', _t('쓰러진 통나무'), [1.4, 0, -3.6], [0.5, 0.5, 0.5])] },
  arena: { label: _t('격투장'), make: () => [O('cylinder', _t('링'), [0, 0, 0], [11, 0.03, 11]), ...line(8, (i) => { const a = i / 8 * 6.283; return O('cylinder', _t('기둥'), [Math.sin(a) * 7.4, 0, Math.cos(a) * 7.4], [0.7, 4.5, 0.7]); }), O('stairs', _t('계단'), [0, 0, -9.6], [3, 1.4, 2.4])] },
  empty: { label: _t('배경 없음'), make: () => [] },
};
export function buildSet(key, people, clear) {
  const pr = app.project; if (clear) { pr.objects = []; pr.cameras.forEach((c) => (c.target = null)); }
  for (let i = 0; i < people; i++) { // 인물은 서로 마주 보게 배치
    const o = addObject(pr, 'person', { name: _t`인물 ${String.fromCharCode(65 + i % 26)}` }), a = i / Math.max(people, 1) * 360 - 90, r = people < 2 ? 0 : people === 2 ? 0.95 : 0.6 + people * 0.28, z = key === 'room' ? 1.2 : 0;
    o.p['pos.x'] = +(Math.sin(a * D2R) * r).toFixed(2); o.p['pos.z'] = +(Math.cos(a * D2R) * r + z).toFixed(2); o.p['pos.y'] = key === 'arena' ? 0.03 : 0; o.p['rot.h'] = people < 2 ? 0 : a + 180; }
  for (const s of SETS[key].make()) { const o = addObject(pr, s.type, { name: s.name }); ['x', 'y', 'z'].forEach((a, i) => { o.p['pos.' + a] = +s.pos[i].toFixed(2); if (s.size) o.p['scl.' + a] = +s.size[i].toFixed(2); }); o.p['rot.h'] = s.h; }
  if (clear) recolorAll(pr); commit(true);
}

// 카메라 무브: 이미 움직이는 상태로 컷에 들어와, 중반에 속도가 붙고, 끝에서도 멈추지 않는다.
// 진행률 키(시간, 거리)를 여러 개 찍고 핸들은 real 모드가 이어 준다. 레일·크레인처럼 아주 조금 휘는 궤적을 더한다
export const MOVES = { push: _t('푸시인'), pull: _t('풀아웃'), left: _t('트럭 왼쪽'), right: _t('트럭 오른쪽'), crane: _t('크레인 업'), orbit: _t('오빗 90°'), zoom: _t('줌인'), dollyzoom: _t('돌리 줌') };
const FEEL = { push: [[0, 0], [0.34, 0.27], [0.72, 0.75], [1, 1]], pull: [[0, 0], [0.3, 0.25], [0.68, 0.72], [1, 1]], side: [[0, 0], [0.36, 0.32], [0.74, 0.76], [1, 1]], crane: [[0, 0], [0.38, 0.27], [0.76, 0.78], [1, 1]], orbit: [[0, 0], [0.27, 0.22], [0.5, 0.48], [0.75, 0.77], [1, 1]], zoom: [[0, 0], [0.4, 0.33], [1, 1]] };
export function applyMove(cam, kind) {
  const pr = app.project, clip = pr.clips.find((c) => c.cam === cam.id); if (!clip) return; const a = clip.srcIn, b = clipOut(clip), r = rawPose(pr, cam, a), q = r.quat, f = val(cam, 'focal', a), P0 = ['x', 'y', 'z'].map((k) => val(cam, 'pos.' + k, a));
  const tp = targetPoint(pr, cam, a), V = (x, y, z) => r.pos.clone().set(x, y, z), dir = V(0, 0, -1).applyQuaternion(q), side = V(1, 0, 0).applyQuaternion(q), dist = tp ? tp.distanceTo(r.pos) : 5, piv = tp || r.pos.clone().addScaledVector(dir, 5);
  for (const k of ['pos.x', 'pos.y', 'pos.z', 'rot.h', 'rot.p', 'focal']) { cam.p[k] = val(cam, k, a); delete cam.tracks[k]; }
  const run = (feel, fn) => { for (const [u, g] of feel) { const o = fn(g, Math.sin(g * Math.PI)), t = a + (b - a) * u; if (o.pos) ['x', 'y', 'z'].forEach((k, i) => setKey(cam, 'pos.' + k, t, P0[i] + o.pos[k], 'real')); for (const k of ['rot.h', 'rot.p', 'focal']) if (o[k] != null) setKey(cam, k, t, o[k], 'real'); } };
  const go = (d, len, bow, y = 0) => (g, s) => ({ pos: d.clone().multiplyScalar(len * g).addScaledVector(side, bow * s).add(V(0, y * s, 0)) });
  if (kind === 'push') run(FEEL.push, go(dir, dist * 0.45, dist * 0.012, dist * -0.008)); else if (kind === 'pull') run(FEEL.pull, go(dir, -dist * 0.7, -dist * 0.012, dist * 0.01));
  else if (kind === 'left' || kind === 'right') { const w = V(dir.x, 0, dir.z).normalize(), m = kind === 'left' ? -1 : 1; run(FEEL.side, (g, s) => ({ pos: side.clone().multiplyScalar(m * dist * 0.5 * g).addScaledVector(w, dist * 0.018 * s) })); }
  else if (kind === 'crane') { const w = V(dir.x, 0, dir.z).normalize(); run(FEEL.crane, (g, s) => ({ pos: V(0, dist * 0.6 * g, 0).addScaledVector(w, -dist * 0.06 * s), ...(cam.target ? {} : { 'rot.p': r.p - 28 * g }) })); } // 크레인 팔은 원호를 그린다
  else if (kind === 'zoom') run(FEEL.zoom, (g) => ({ focal: f * 2 ** g }));
  else if (kind === 'dollyzoom') run(FEEL.push, (g) => ({ pos: dir.clone().multiplyScalar(dist * 0.5 * g), focal: f * (1 - 0.5 * g) })); // 이동과 렌즈가 같은 박자라야 인물 크기가 유지된다
  else if (kind === 'orbit') { const v = r.pos.clone().sub(piv), y = V(0, 1, 0); run(FEEL.orbit, (g) => ({ pos: v.clone().applyAxisAngle(y, g * Math.PI / 2).sub(v), ...(cam.target ? {} : { 'rot.h': r.h + g * 90 }) })); }
  commit(true); select(cam.id);
}
export const RIGS = {
  tripod: { label: _t('고정 삼각대'), aim: null, mov: null, hh: 0 }, steadicam: { label: _t('스테디캠'), aim: [0.08, 1.1, 0.85], mov: [0.2, 0.6, 0.9], hh: 18 },
  shoulder: { label: _t('숄더 핸드헬드'), aim: [0.12, 1.6, 0.5], mov: [0.1, 1.3, 0.75], hh: 70 }, heavy: { label: _t('무거운 카메라 (지나쳤다 복귀)'), aim: [0.2, 0.75, 0.25], mov: [0.25, 0.6, 0.55], hh: 30 },
  chase: { label: _t('추격 카메라'), aim: [0.1, 2, 0.35], mov: [0.12, 1.4, 0.5], hh: 150 },
};
export function applyRig(cam, key) {
  const r = RIGS[key], S = (k, v) => { cam.p[k] = v; delete cam.tracks[k]; }; cam.aimSpring = !!r.aim; cam.movSpring = !!r.mov;
  if (r.aim) ['delay', 'freq', 'damp'].forEach((k, i) => S('aim.' + k, r.aim[i])); if (r.mov) ['delay', 'freq', 'damp'].forEach((k, i) => S('mov.' + k, r.mov[i])); S('hh.amount', r.hh); commit(true);
}
export function demo(pr) { // 첫 실행 예제: 달리다 멈추는 인물을 스프링 카메라가 지나쳤다가 되돌아온다
  const a = addObject(pr, 'person', { name: _t('주인공'), autoOrient: true }), b = addObject(pr, 'person', { name: _t('상대') });
  [[0, -7], [1.6, 1.2], [6, 1.6]].forEach(([t, x]) => setKey(a, 'pos.x', t, x)); [[0, 0], [1.6, 0]].forEach(([t, z]) => setKey(a, 'pos.z', t, z)); b.p['pos.x'] = 3.2; b.p['rot.h'] = -90;
  [['box', _t('건물 A'), [-7, 0, -8], [7, 7, 5]], ['box', _t('건물 B'), [2, 0, -9], [8, 10, 5]], ['box', _t('건물 C'), [11, 0, -8], [6, 6, 5]], ['car', _t('자동차'), [6.5, 0, -3.6], null], ['tree', _t('나무'), [-3.2, 0, -4], null], ['cylinder', _t('가로등'), [0.4, 0, -3.4], [0.18, 5, 0.18]]].forEach(([t, n, p, s]) => { const o = addObject(pr, t, { name: n }); ['x', 'y', 'z'].forEach((k, i) => { o.p['pos.' + k] = p[i]; if (s) o.p['scl.' + k] = s[i]; }); if (t === 'car') o.p['rot.h'] = 90; });
  const mk = (o, p) => { const c = newCamera(nextCamName(pr)); Object.assign(c, o); Object.assign(c.p, p); pr.cameras.push(c); return c; };
  const c1 = mk({ target: a.id, aimSpring: true }, { 'pos.x': 0, 'pos.y': 1.5, 'pos.z': 6.5, focal: 32, 'hh.amount': 60, 'aim.freq': 0.9, 'aim.damp': 0.28, 'aim.delay': 0.12 }), c2 = mk({ target: b.id }, { 'pos.x': 0.3, 'pos.y': 1.7, 'pos.z': 0.9, focal: 50, 'hh.amount': 25, 'frame.x': 0.25 });
  setKey(c2, 'pos.x', 3.5, 0.3); setKey(c2, 'pos.x', 6, 1.0); addCut(pr, c1, { dur: 3.5, srcIn: 0 }); addCut(pr, c2, { dur: 2.5, srcIn: 3.5 });
  [[a, 'urgent', 0.5, _t('잠깐만, 기다려!')], [b, 'calm', 0.4, _t('왜 이렇게 늦었어?')]].forEach(([o, mood, at, text], i) => (pr.clips[i].lines = [{ id: uid('l'), who: o.id, text, at, mood, rate: null }])); return pr; // 대사 기능도 바로 보이게 컷마다 한 마디씩
}
void byId;
