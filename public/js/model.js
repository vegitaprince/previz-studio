// 프로젝트 데이터 모델: 오브젝트, 카메라, 베지어 키, 컷, 컬러 배정
import { _t } from './i18n.js';
export const uid = (p) => p + Math.random().toString(36).slice(2, 8);
export const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
export const D2R = Math.PI / 180, R2D = 180 / Math.PI;

// 타입별 기본 크기(m). 모든 오브젝트의 원점은 바닥 중앙.
export const TYPES = {
  person: { label: _t('인물'), dims: [1, 1, 1], role: 'person' },
  box: { label: _t('박스'), dims: [1, 1, 1] },
  sphere: { label: _t('스피어'), dims: [1, 1, 1] },
  cylinder: { label: _t('실린더'), dims: [1, 1, 1] },
  capsule: { label: _t('캡슐'), dims: [0.5, 1.5, 0.5] },
  cone: { label: _t('콘'), dims: [1, 1, 1] },
  wall: { label: _t('벽'), dims: [4, 2.6, 0.15] },
  plane: { label: _t('판'), dims: [4, 0.03, 4] },
  stairs: { label: _t('계단'), dims: [1.5, 1.5, 2.5] },
  table: { label: _t('테이블'), dims: [1.4, 0.75, 0.8] },
  chair: { label: _t('의자'), dims: [0.5, 0.9, 0.5] },
  car: { label: _t('자동차'), dims: [1.8, 1.5, 4.4] },
  tree: { label: _t('나무'), dims: [2.4, 4.5, 2.4] },
  model: { label: _t('3D 모델'), dims: [1, 1, 1] }, // 불러온 파일. o.model = { file, clips, clip, start, speed, loop, still … }
};

// 숫자 파라미터 정의. 전부 키프레임 가능.
export const P = {
  'pos.x': { l: _t('위치 X'), s: 0.01, d: 0 }, 'pos.y': { l: _t('위치 Y'), s: 0.01, d: 0 }, 'pos.z': { l: _t('위치 Z'), s: 0.01, d: 0 },
  'rot.h': { l: _t('회전 H'), s: 0.5, d: 0 }, 'rot.p': { l: _t('회전 P'), s: 0.5, d: 0 }, 'rot.b': { l: _t('회전 B'), s: 0.5, d: 0 },
  'scl.x': { l: _t('크기 X'), s: 0.01, d: 1, min: 0.001 }, 'scl.y': { l: _t('크기 Y'), s: 0.01, d: 1, min: 0.001 }, 'scl.z': { l: _t('크기 Z'), s: 0.01, d: 1, min: 0.001 },
  'head.h': { l: _t('고개 좌우'), s: 0.5, d: 0, min: -100, max: 100 }, 'head.p': { l: _t('고개 상하'), s: 0.5, d: 0, min: -70, max: 70 },
  'pose': { l: _t('자세'), s: 1, d: 0, min: 0, max: 4 },
  'focal': { l: _t('초점거리 mm'), s: 0.25, d: 35, min: 8, max: 400 },
  'hh.amount': { l: _t('떨림 정도 %'), s: 0.5, d: 0, min: 0, max: 400 },
  'hh.speed': { l: _t('속도 배율'), s: 0.01, d: 1, min: 0.1, max: 4 },
  'hh.tremor': { l: _t('손떨림(잔진동) %'), s: 1, d: 100, min: 0, max: 400 },
  'hh.breath': { l: _t('호흡 %'), s: 1, d: 100, min: 0, max: 400 },
  'hh.step': { l: _t('걸음 충격 %'), s: 1, d: 100, min: 0, max: 400 },
  'hh.roll': { l: _t('기울어짐 %'), s: 1, d: 100, min: 0, max: 400 },
  'aim.delay': { l: _t('시선 딜레이 초'), s: 0.01, d: 0.12, min: 0, max: 3 },
  'aim.freq': { l: _t('시선 스프링 세기'), s: 0.01, d: 1.4, min: 0.1, max: 8 },
  'aim.damp': { l: _t('시선 감쇠'), s: 0.01, d: 0.45, min: 0.02, max: 2 },
  'aim.dead': { l: _t('무반응 구역 °'), s: 0.1, d: 0, min: 0, max: 30 },
  'aim.max': { l: _t('최대 회전속도 °/s'), s: 1, d: 400, min: 5, max: 2000 },
  'frame.x': { l: _t('화면 배치 X'), s: 0.01, d: 0, min: -0.95, max: 0.95 },
  'frame.y': { l: _t('화면 배치 Y'), s: 0.01, d: 0, min: -0.95, max: 0.95 },
  'mov.delay': { l: _t('이동 딜레이 초'), s: 0.01, d: 0.15, min: 0, max: 3 },
  'mov.freq': { l: _t('이동 스프링 세기'), s: 0.01, d: 1.2, min: 0.1, max: 8 },
  'mov.damp': { l: _t('이동 감쇠'), s: 0.01, d: 0.7, min: 0.02, max: 2 },
};
export const PSR = ['pos.x', 'pos.y', 'pos.z', 'rot.h', 'rot.p', 'rot.b'];
const pick = (keys) => Object.fromEntries(keys.map((k) => [k, P[k].d]));

export function newObject(type, over = {}) {
  const T = TYPES[type] || TYPES.box;
  const p = { ...pick([...PSR, 'scl.x', 'scl.y', 'scl.z']), 'scl.x': T.dims[0], 'scl.y': T.dims[1], 'scl.z': T.dims[2] };
  const o = { id: uid('o'), kind: 'object', type, name: T.label, color: '#888888', colorLock: false, visible: true, p, tracks: {} };
  if (type === 'person') { Object.assign(p, pick(['head.h', 'head.p'])); o.height = 1.75; o.pose = 'stand'; o.autoOrient = false; }
  return Object.assign(o, over);
}
export function newCamera(name) {
  const p = pick([...PSR, ...Object.keys(P).filter((k) => /^(focal|hh|aim|frame|mov)/.test(k))]);
  p['pos.y'] = 1.6; p['pos.z'] = 6;
  return { id: uid('c'), kind: 'camera', name, p, tracks: {}, target: null, aimHeight: null, follow: false, aimSpring: false, movSpring: false, seed: Math.floor(Math.random() * 9999) };
}
export const newFilters = () => ({ on: false, blur: 0, down: 0, jpeg: 0, grain: 0, chroma: 0, poster: 0, fade: 0, desat: 0, mosaic: 0, gap: 0 });
export const REF = { mosaic: 24, gap: 3, blur: 72 }; // 프리비즈 참조용. 새 프로젝트의 기본 설정이고, 켜는 것은 사용자가 정한다
export const MONO = [119, 218]; // 밝기 47~85%. 배경 무채색을 고를 밝기 범위 (0 검정 ~ 255 흰색)
export function newProject() {
  return {
    version: 2, name: _t('새 프로젝트'), fps: 24, ratio: '16:9', quality: 1080, width: 1920, height: 1080, colorMode: 'mono', mono: [...MONO],
    sky: '#b9c2cc', floor: '#8b8f94', grid: true, shadows: true,
    objects: [], cameras: [], clips: [], filters: { ...newFilters(), ...REF },
  };
}

// ── 베지어 키 ───────────────────────────────────────────
// key {t,v,m:'real'|'auto'|'free'|'linear'|'step',f?,br,lx,ly,rx,ry}  핸들은 키 기준 상대 좌표
// real: 사람이 미는 카메라처럼 핸들을 자동으로 잡는다. 컷 시작과 끝에서 이미 움직이고 있고, 중간 키에서 멈추지 않는다.
//   f = 키를 지나는 속도 배율 (0 멈춤, 1 흐름대로, 2 빠르게). 없으면 처음 0.7, 끝 0.6, 중간 1
export const newKey = (t, v, m = 'auto') => ({ t, v, m, br: false, lx: 0, ly: 0, rx: 0, ry: 0 });

export const FLOW = { a: 0.7, b: 0.6 };
export function flowSlope(tr, i) { // 앞뒤 키를 지나는 포물선의 기울기
  const n = tr.length, k = tr[i], D = (p, q) => (q.v - p.v) / Math.max(1e-6, q.t - p.t), lim = (s, d, m) => (s * d <= 0 ? 0 : Math.sign(d) * Math.min(Math.abs(s), Math.abs(d) * m)); if (n < 2) return 0;
  const mid = (j) => { const a = tr[j - 1], q = tr[j], b = tr[j + 1], d0 = D(a, q), d1 = D(q, b), dl = q.t - a.t, dr = b.t - q.t, m = Math.min(Math.abs(d0), Math.abs(d1)), s = (d0 * dr + d1 * dl) / (dl + dr); return m < 1e-6 ? 0 : clamp(s, -m * (d0 * d1 > 0 ? 3 : 0.6), m * (d0 * d1 > 0 ? 3 : 0.6)); };
  if (i > 0 && i < n - 1) return mid(i); const o = i ? tr[i - 1] : tr[1], d = i ? D(o, k) : D(k, o); return n === 2 ? d : lim(2 * d - mid(i ? i - 1 : 1), d, 2.2);
}
export function fixTrack(tr) {
  tr.sort((a, b) => a.t - b.t);
  for (let i = 0; i < tr.length; i++) {
    const k = tr[i], a = tr[i - 1], b = tr[i + 1];
    const dl = a ? k.t - a.t : b ? b.t - k.t : 1, dr = b ? b.t - k.t : dl;
    if (k.m === 'auto') {
      let s = 0;
      if (a && b) {
        const d0 = (k.v - a.v) / (dl || 1e-6), d1 = (b.v - k.v) / (dr || 1e-6);
        if (d0 * d1 > 0) { // 극값에서는 평평하게, 그 외에는 오버슛이 없도록 제한
          s = (b.v - a.v) / (b.t - a.t);
          const lim = 3 * Math.min(Math.abs(d0), Math.abs(d1));
          s = clamp(s, -lim, lim);
        }
      }
      k.lx = -dl / 3; k.ly = -s * dl / 3; k.rx = dr / 3; k.ry = s * dr / 3; k.br = false;
    } else if (k.m === 'real') {
      const s = flowSlope(tr, i) * (k.f ?? (!a ? FLOW.a : !b ? FLOW.b : 1));
      k.lx = -dl / 3; k.ly = -s * dl / 3; k.rx = dr / 3; k.ry = s * dr / 3; k.br = false;
    } else if (k.m === 'linear') {
      k.lx = -dl / 3; k.ly = a ? (a.v - k.v) / 3 : 0; k.rx = dr / 3; k.ry = b ? (b.v - k.v) / 3 : 0;
    }
  }
  return tr;
}
export function segment(a, b) { // 시간축이 되돌아가지 않게 핸들을 구간 안으로 제한
  const dt = b.t - a.t;
  const r = a.rx > dt ? dt / a.rx : 1, l = -b.lx > dt ? dt / -b.lx : 1;
  return [a.t, a.v, a.t + Math.max(0, a.rx * r), a.v + a.ry * r, b.t + Math.min(0, b.lx * l), b.v + b.ly * l, b.t, b.v];
}
export function evalTrack(tr, t) {
  const n = tr.length;
  if (t <= tr[0].t) return tr[0].v;
  if (t >= tr[n - 1].t) return tr[n - 1].v;
  let lo = 0, hi = n - 1;
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (tr[m].t <= t) lo = m; else hi = m; }
  const a = tr[lo], b = tr[hi];
  if (a.m === 'step') return a.v;
  const [x0, y0, x1, y1, x2, y2, x3, y3] = segment(a, b);
  let u = (t - x0) / (x3 - x0), l = 0, h = 1;
  for (let i = 0; i < 24; i++) {
    const w = 1 - u, x = w * w * w * x0 + 3 * w * w * u * x1 + 3 * w * u * u * x2 + u * u * u * x3 - t;
    if (Math.abs(x) < 1e-7) break;
    if (x > 0) h = u; else l = u;
    const d = 3 * w * w * (x1 - x0) + 6 * w * u * (x2 - x1) + 3 * u * u * (x3 - x2);
    const nu = u - x / d;
    u = d > 1e-9 && nu > l && nu < h ? nu : (l + h) / 2;
  }
  const w = 1 - u;
  return w * w * w * y0 + 3 * w * w * u * y1 + 3 * w * u * u * y2 + u * u * u * y3;
}
export const POSES = ['stand', 'sit', 'crouch', 'lie', 'floor'];
export const val = (e, path, t) => { const tr = e.tracks[path]; return tr && tr.length ? evalTrack(tr, t) : (e.p[path] ?? (path === 'pose' ? Math.max(0, POSES.indexOf(e.pose)) : P[path]?.d ?? 0)); };
export const poseAt = (o, t) => POSES[clamp(Math.round(val(o, 'pose', t)), 0, 4)];
// 자세 키가 있는 시각부터 0.5초 동안 다음 자세로 넘어간다 → [앞 자세, 뒤 자세, 진행 0..1]
export function poseMix(o, t) {
  const tr = o.tracks.pose, b = poseAt(o, t); if (!tr || tr.length < 2) return [b, b, 1]; let i = tr.length - 1; while (i > 0 && tr[i].t > t + 1e-6) i--; if (!i) return [b, b, 1];
  const a = POSES[clamp(Math.round(tr[i - 1].v), 0, 4)], u = clamp((t - tr[i].t) / Math.min(0.5, tr[i + 1] ? tr[i + 1].t - tr[i].t : 0.5), 0, 1); return a === b ? [b, b, 1] : [a, b, u * u * (3 - 2 * u)];
}
export const isPerson = (o) => o.type === 'person' || !!o.model?.char, tall = (o) => (o.type === 'person' ? o.height : val(o, 'scl.y', 0)); // 뼈가 있는 모델은 인물로 다룬다
export const actionOf = (o) => (o.model?.clips?.[o.model.clip] ? { ...o.model.clips[o.model.clip], start: o.model.start || 0, speed: o.model.speed || 1, loop: o.model.loop } : null);
export const EPS = 1 / 2000;
export const keyAt = (e, path, t) => e.tracks[path]?.find((k) => Math.abs(k.t - t) < 0.004);
// 카메라 키는 현실적인 흐름(real)이 기본. 이미 한 가지 방식으로 통일된 커브에는 같은 방식으로 더한다
export function setKey(e, path, t, v, m, f) {
  const tr = (e.tracks[path] ||= []), same = tr[0] && tr[0].m !== 'free' && tr.every((q) => q.m === tr[0].m) ? tr[0].m : null;
  let k = keyAt(e, path, t);
  if (path === 'pose') { v = Math.round(v); m = 'step'; }
  if (k) k.v = v; else tr.push((k = newKey(t, v, m || same || (e.kind === 'camera' ? 'real' : 'auto'))));
  if (f != null) k.f = f; fixTrack(tr);
}
export function delKey(e, path, key) {
  const tr = e.tracks[path]; if (!tr) return;
  const i = tr.indexOf(key); if (i < 0) return;
  tr.splice(i, 1);
  if (!tr.length) { e.p[path] = key.v; delete e.tracks[path]; } else fixTrack(tr);
}
export const entities = (pr) => [...pr.objects, ...pr.cameras];
export const byId = (pr, id) => (id ? pr.objects.find((o) => o.id === id) || pr.cameras.find((o) => o.id === id) : null);

// ── 컷 ─────────────────────────────────────────────────
export function layout(pr) { let s = 0; return pr.clips.map((c, i) => { const r = { clip: c, start: s, end: s + c.dur, i }; s += c.dur; return r; }); }
export const totalDur = (pr) => pr.clips.reduce((a, c) => a + c.dur, 0);
export function clipAt(pr, t) {
  const L = layout(pr); if (!L.length) return null;
  return L.find((x) => t < x.end - 1e-6) || L[L.length - 1];
}
// SMPTE 타임코드(논드롭). 짧은 표기는 분:초:프레임, full 은 시:분:초:프레임
export function tc(frames, F, full = false) {
  const n = Math.abs(Math.round(frames)), p = (v, w = 2) => String(v).padStart(w, '0'), s = Math.floor(n / F), H = Math.floor(s / 3600);
  return (Math.round(frames) < 0 ? '-' : '') + (full || H ? p(H) + ':' : '') + `${p(Math.floor(s / 60) % 60)}:${p(s % 60)}:${p(n % F, String(F - 1).length)}`;
}
// 입력: 3:14 · 1:03:14 · 314(오른쪽부터 두 자리씩) · +10(지금 값에서 10프레임 뒤)
export function tcParse(str, F, cur = 0) {
  const s = str.trim(), m = s.match(/^([+-]?)([\d:;., ]+)$/); if (!m || !/\d/.test(m[2])) return NaN; const b = m[2].replace(/ /g, ''), w = Math.max(2, String(F - 1).length);
  const q = /[:;.,]/.test(b) ? b.split(/[:;.,]/).reverse() : [b.slice(-w), ...(b.slice(0, -w).match(/\d{1,2}(?=(\d{2})*$)/g) || []).reverse()]; if (q.length > 4) return NaN;
  const v = q.reduce((a, x, i) => a + (+x || 0) * [1, F, F * 60, F * 3600][i], 0); return m[1] ? cur + (m[1] === '-' ? -v : v) : v;
}
export const tcStep = (r, F) => [1, 2, 3, 4, 5, 6, 8, 10, 12, 15, 20, 24, 25, 30, 40, 50, 60].filter((x) => x < F && F % x === 0).concat([1, 2, 5, 10, 15, 30, 60, 120, 300, 600, 1800, 3600].map((x) => x * F)).find((x) => x >= r) || 7200 * F; // 눈금이 항상 정각 초에 맞는다
export const clipOut = (c) => c.srcIn + c.dur * c.speed;
// 컷 끝이 바뀌면 이어지는 뒤 컷의 씬 시작과 카메라 키를 같은 만큼 민다. 앞 시간으로 돌아가 다시 보여 주는 컷부터는 그대로 둔다
export function ripple(pr, clip, change) {
  const out = clipOut(clip), i = pr.clips.indexOf(clip), next = []; let end = out;
  for (const c of i < 0 ? [] : pr.clips.slice(i + 1)) { if (c.srcIn < end - 0.5 / pr.fps) break; next.push(c); end = clipOut(c); }
  change(); const m = clipOut(clip) - out; if (Math.abs(m) < 1e-9) return 0;
  for (const c of next) { c.srcIn += m; const cam = byId(pr, c.cam); for (const k in cam?.tracks || {}) for (const q of cam.tracks[k]) q.t += m; }
  return m;
}
// 길이에 맞춰 키의 간격까지 바꾼다
function splitAt(tr, t) { // 곡선 모양은 그대로 두고 t 에 키를 넣는다
  const i = tr.findIndex((k) => k.t > t + 1e-4); if (i <= 0) return; const a = tr[i - 1], b = tr[i]; if (t - a.t < 1e-4 || a.m === 'step') return; if (Math.abs(a.v - b.v) < 1e-6 && Math.abs(a.ry) < 1e-6 && Math.abs(b.ly) < 1e-6) return;
  const s = segment(a, b), Q = [0, 1, 2, 3].map((j) => [s[j * 2], s[j * 2 + 1]]), mix = (p, q, u) => [p[0] + (q[0] - p[0]) * u, p[1] + (q[1] - p[1]) * u]; let l = 0, r = 1, c;
  for (let j = 0; j < 40; j++) { const u = (l + r) / 2, p = [0, 1, 2].map((n) => mix(Q[n], Q[n + 1], u)), q = [mix(p[0], p[1], u), mix(p[1], p[2], u)], z = mix(q[0], q[1], u); c = [p[0], q[0], z, q[1], p[2]]; if (z[0] < t) l = u; else r = u; }
  a.rx = c[0][0] - a.t; a.ry = c[0][1] - a.v; b.lx = c[4][0] - b.t; b.ly = c[4][1] - b.v; a.m = b.m = 'free'; tr.splice(i, 0, { t, v: c[2][1], m: 'free', br: false, lx: c[1][0] - t, ly: c[1][1] - c[2][1], rx: c[3][0] - t, ry: c[3][1] - c[2][1] });
}
export const snapshot = (pr) => JSON.stringify({ clips: pr.clips, tracks: entities(pr).map((e) => [e.id, e.tracks, e.model?.start]) });
export const sharedBy = (pr, clip) => { const e = 0.5 / pr.fps, a = clip.srcIn, b = clipOut(clip); return pr.clips.filter((c) => c !== clip && c.srcIn < b - e && clipOut(c) > a + e); };
// snap: 끌기 시작할 때의 상태. 매번 여기서부터 다시 계산한다
// cam: 이 컷의 카메라 키를 'scale' 길이에 맞춰 늘이고 줄임 | 'keep' 그대로 | 'left' 왼쪽 끝을 자를 때처럼 앞부분이 잘리게 당김
// obj: 인물·오브젝트 키도 길이에 맞춘다. 다른 컷은 시작·속도·카메라 키를 같이 옮겨서 보이는 그림이 그대로 남는다.  speed: 재생 속도도 바꾼다
export function stretch(pr, clip, dur, snap = snapshot(pr), { cam = 'scale', obj = false, speed = null } = {}) {
  const S = JSON.parse(snap); for (const c of S.clips) { const q = pr.clips.find((x) => x.id === c.id); if (q) Object.assign(q, c); } for (const [id, tr, st] of S.tracks) { const e = byId(pr, id); if (!e) continue; e.tracks = tr; if (st != null) e.model.start = st; }
  const a = clip.srcIn, b = clipOut(clip), sp = speed ?? clip.speed, k = dur / clip.dur, d = a + dur * sp - b, r = (b - a + d) / (b - a), e = 1e-4, h = 0.5 / pr.fps, shared = sharedBy(pr, clip).length; if (Math.abs(k - 1) < 1e-9 && Math.abs(sp - clip.speed) < 1e-9) return { k: 1, shared };
  const keys = (c, fn, z = 1) => { const w = byId(pr, c.cam); for (const p in w?.tracks || {}) { for (const q of w.tracks[p]) { q.t = fn(q.t); q.lx *= z; q.rx *= z; } fixTrack(w.tracks[p]); } };
  if (cam === 'scale') keys(clip, (t) => a + (t - a) * r, r); else if (cam === 'left') keys(clip, (t) => t + d);
  for (const l of clip.lines || []) l.at *= k; const set = () => { clip.dur = dur; clip.speed = sp; };
  if (!obj) { ripple(pr, clip, set); return { k, shared }; }
  const warp = (t) => (t <= a ? t : t >= b ? t + d : a + (t - a) * r), edge = (t) => (Math.abs(t - a) < h ? t : Math.abs(t - b) < h ? t + d : warp(t)); set();
  for (const o of pr.objects) { if (o.model?.start) o.model.start = warp(o.model.start); for (const p in o.tracks) { const tr = o.tracks[p]; splitAt(tr, a); splitAt(tr, b); for (const q of tr) { if (q.t > a + e && q.t <= b + e) q.lx *= r; if (q.t >= a - e && q.t < b - e) q.rx *= r; q.t = warp(q.t); } fixTrack(tr); } }
  for (const c of pr.clips) { if (c === clip) continue; const i = c.srcIn, o = clipOut(c), i2 = edge(i), z = (edge(o) - i2) / (o - i); if (Math.abs(i2 - i) < 1e-9 && Math.abs(z - 1) < 1e-9) continue; keys(c, (t) => i2 + (t - i) * z, z); c.srcIn = i2; if (Math.abs(z - 1) > 1e-9) c.speed = +(c.speed * z).toFixed(6); }
  return { k, shared };
}
export function sceneEnd(pr) {
  let e = 1;
  for (const c of pr.clips) e = Math.max(e, clipOut(c));
  for (const o of entities(pr)) for (const k in o.tracks) { const tr = o.tracks[k]; if (tr.length) e = Math.max(e, tr[tr.length - 1].t); }
  return e;
}

// ── 오브젝트 위치/방향 ─────────────────────────────────
export function heading(o, t) {
  if (!o.autoOrient || !(o.tracks['pos.x'] || o.tracks['pos.z'])) return val(o, 'rot.h', t);
  const dirAt = (s) => {
    const d = 0.06, dx = val(o, 'pos.x', s + d) - val(o, 'pos.x', s - d), dz = val(o, 'pos.z', s + d) - val(o, 'pos.z', s - d);
    return Math.hypot(dx, dz) > 0.006 ? Math.atan2(dx, dz) * R2D : null;
  };
  for (let s = t; s > -0.1; s -= 0.12) { const h = dirAt(s); if (h !== null) return h; }
  for (let s = t; s < t + 30; s += 0.12) { const h = dirAt(s); if (h !== null) return h; }
  return val(o, 'rot.h', t);
}
export function aimHeight(o, cam, t = 0) {
  if (cam?.aimHeight != null) return cam.aimHeight;
  if (o.type !== 'person') return val(o, 'scl.y', 0) * (o.model?.char ? 0.85 : 0.5);
  const k = o.height * val(o, 'scl.y', 0), H = { stand: 0.85, sit: 0.66, crouch: 0.55, lie: 0.1, floor: 0.5 }, [a, b, u] = poseMix(o, t);
  return k * (H[a] + (H[b] - H[a]) * u);
}

// ── 컬러 ───────────────────────────────────────────────
export const PRIMARY = ['#e5121f', '#1540ff', '#ffd800', '#00a63a', '#ff14c4', '#00d2ff', '#ff7600', '#7b1fe0', '#ffffff', '#6d3500', '#a4ff00', '#005c55', '#ffa3c7', '#161616', '#8a0030', '#9fb0ff'];
const labCache = new Map();
export function lab(hex) {
  if (labCache.has(hex)) return labCache.get(hex);
  const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  const f = (v) => (v > 0.008856 ? Math.cbrt(v) : 7.787 * v + 16 / 116);
  const x = f((0.4124 * c[0] + 0.3576 * c[1] + 0.1805 * c[2]) / 0.95047), y = f(0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]), z = f((0.0193 * c[0] + 0.1192 * c[1] + 0.9505 * c[2]) / 1.08883);
  const r = [116 * y - 16, 500 * (x - y), 200 * (y - z)];
  labCache.set(hex, r); return r;
}
export const deltaE = (a, b) => { const p = lab(a), q = lab(b); return Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]); };
const hsv = (h, s, v) => '#' + [5, 3, 1].map((n) => { const k = (n + h * 6) % 6; return Math.round(255 * (v - v * s * Math.max(0, Math.min(k, 4 - k, 1)))).toString(16).padStart(2, '0'); }).join('');
const VIVID = [], MUTED = [];
for (let h = 0; h < 36; h++) { for (const [s, v] of [[1, 1], [1, 0.6], [0.55, 1], [0.6, 0.65], [1, 0.33]]) VIVID.push(hsv(h / 36, s, v)); for (const [s, v] of [[0.32, 0.85], [0.35, 0.58], [0.35, 0.36], [0.18, 0.72]]) MUTED.push(hsv(h / 36, s, v)); }
const gray = (v) => '#' + v.toString(16).padStart(2, '0').repeat(3), chroma = (c) => { const q = lab(c); return Math.hypot(q[1], q[2]); };
// ── 같은 대상: 자세나 모델을 바꾸려고 교체한 오브젝트도 한 인물·한 물건으로 보고 같은 색을 쓴다 ──
// o.same: 대상의 id(직접 지정) | '-'(다른 대상) | 없음(자동). 자동은 '주인공'과 '주인공 (앉음)'처럼 괄호만 다르고 동시에 나오지 않을 때만 묶는다
const stem = (n) => (/[(（[]\s*(\d+|[A-Za-z])\s*[)）\]]$/.test(n) ? n : n.replace(/\s*[(（[][^()（）[\]]*[)）\]]$/, '').trim() || n);
const above = (o, t) => o.visible !== false && val(o, 'pos.y', t) + (o.type === 'person' ? o.height * val(o, 'scl.y', t) : val(o, 'scl.y', t)) > 0.05; // 바닥 밑에 넣어 둔 것은 안 나오는 것
function together(pr, a, b) {
  const R = pr.clips.length ? pr.clips.map((c) => [c.srcIn, clipOut(c)]) : [[0, sceneEnd(pr)]]; let n = 0, k = 0;
  for (const [s, e] of R) for (let t = s + 0.02; t < e; t += Math.max(0.05, (e - s) / 40)) { n++; if (above(a, t) && above(b, t)) k++; } return k > n * 0.08; // 교체하는 순간 잠깐 겹치는 것은 괜찮다
}
export function subject(pr, o, seen = []) { // 이 오브젝트가 나타내는 대상의 대표 오브젝트
  if (o.same === '-' || seen.includes(o)) return o; const q = o.same && pr.objects.find((x) => x.id === o.same); if (q && q !== o) return subject(pr, q, [...seen, o]);
  const s = stem(o.name), L = pr.objects.filter((x) => (x === o || (x.same !== '-' && !pr.objects.some((y) => y.id === x.same))) && stem(x.name) === s && isPerson(x) === isPerson(o)); if (L.length < 2) return o;
  const r = L.find((x) => x.name === s) || L[0]; return r === o || together(pr, r, o) ? o : r;
}
export const mates = (pr, o) => { const r = subject(pr, o); return pr.objects.filter((x) => x === o || subject(pr, x) === r); };
export const subjectName = (pr, o) => { const r = subject(pr, o); return mates(pr, r).length > 1 ? stem(r.name) : o.name; };
// o.own: 짝에 맞추느라 바꾸기 전의 색. 잠깐 숨기거나 이름을 바꿔 묶였다가 다시 다른 대상이 되면 돌려준다
export function syncColors(pr) {
  const done = new Set(), alone = []; for (const o of pr.objects) { if (done.has(o)) continue; const L = mates(pr, o); L.forEach((x) => done.add(x)); if (L.length < 2) { if (o.own) alone.push(o); continue; } const c = (L.find((x) => x.colorLock) || subject(pr, o)).color; L.forEach((x) => { if (x.color !== c) { x.own ??= x.color; x.color = c; } }); }
  for (const o of alone) { const used = (c) => pr.objects.some((x) => x !== o && x.color === c); if (!o.colorLock && used(o.color)) o.color = used(o.own) ? pickColor(pr, o) : o.own; delete o.own; } return pr;
}
// 지웠다가 다시 만든 것도 이름이 같으면 전에 쓰던 색을 물려받는다 → 색을 새로 정해야 하는 것만 돌려준다
export function inheritColors(old, pr, fresh, same = new Map()) {
  const gone = old.objects.filter((q) => !pr.objects.some((x) => x.id === q.id)); if (old.colorMode !== pr.colorMode) return fresh;
  return [(q, o) => same.get(o) === q || q.name === o.name, (q, o) => stem(q.name) === stem(o.name)].reduce((L, fit) => L.filter((o) => { const i = gone.findIndex((q) => fit(q, o) && isPerson(q) === isPerson(o) && isBack(old, q) === isBack(pr, o) && !pr.objects.some((x) => !fresh.includes(x) && x.color === q.color)); if (i < 0) return true; o.color = gone[i].color; gone.splice(i, 1); return false; }), fresh);
}
export function pickColor(pr, obj, usedList, prim = PRIMARY, avoid = null) {
  const used = usedList || ((m) => pr.objects.filter((o) => o !== obj && !m.includes(o)).map((o) => o.color))(mates(pr, obj));
  const near = (c) => used.reduce((m, u) => Math.min(m, deltaE(c, u)), 999);
  if (pr.colorMode === 'mono') { // 인물과 움직이는 주요 오브젝트는 원색, 배경은 무채색
    if (isBack(pr, obj)) { // 정한 밝기 범위 안에서 이미 쓴 회색과 가장 먼 것을 고른다
      const [lo, hi] = pr.mono || MONO, gs = used.filter((c) => chroma(c) < 6).map((c) => parseInt(c.slice(1, 3), 16)).filter((v) => v >= lo && v <= hi); if (!gs.length && !avoid) return gray(Math.round((lo + hi) / 2));
      let g = lo, m = -1; for (let v = lo; v <= hi; v++) { if (gray(v) === avoid) continue; const d = gs.reduce((q, u) => Math.min(q, Math.abs(u - v)), 99) + (avoid ? Math.random() * 1.5 : 0); if (d > m) { m = d; g = v; } } return gray(g);
    }
    prim = prim.filter((c) => chroma(c) > 45);
  }
  const muted = pr.colorMode === 'role' && obj.type !== 'person';
  if (!muted) for (const c of prim) if (c !== avoid && near(c) > 38) return c;
  let best = null, bd = -1;
  for (const c of muted ? MUTED : VIVID) { if (c === avoid) continue; const d = Math.min(near(c), deltaE(c, pr.floor) * 1.5, deltaE(c, pr.sky) * 1.5); if (d > bd) { bd = d; best = c; } }
  return best;
}
export const isBack = (pr, o) => !isPerson(o) && !['person', 'main'].includes(folderOf(pr, o));
// 전체 재배정: 누를 때마다 다른 조합을 만들고, 모든 오브젝트가 지금과 다른 색을 받게 한다
export function recolorAll(pr, { shuffle = false, only = null } = {}) {
  const free = pr.objects.filter((o) => !o.colorLock && (!only || only.includes(o))), fixed = pr.objects.filter((o) => !free.includes(o)).map((o) => o.color);
  const team = new Map(), lead = []; for (const o of free) { const r = subject(pr, o); if (team.has(r)) team.get(r).push(o); else team.set(r, [o]); }
  for (const [r, L] of team) { const f = pr.objects.filter((q) => !free.includes(q) && subject(pr, q) === r), k = f.find((q) => q.colorLock) || f[0]; if (k) L.forEach((o) => { o.color = k.color; }); else lead.push([L.find((o) => !isBack(pr, o)) || L[0], L]); } // 색이 정해진 짝이 있으면 그 색을 따른다
  const crew = new Map(lead), all = [...crew.keys()], order = [...all.filter((o) => o.type === 'person'), ...all.filter((o) => o.type !== 'person')], old = new Map(order.map((o) => [o, o.color]));
  const mix = (a) => { a = [...a]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  const once = (prim) => { const used = [...fixed], out = []; for (const o of order) { const c = pickColor(pr, o, used, prim, shuffle ? old.get(o) : null); used.push(c); out.push(c); } return out; };
  let best = once(PRIMARY);
  if (shuffle) best = once([...mix(PRIMARY.slice(0, 4)), ...mix(PRIMARY.slice(4, 8)), ...mix(PRIMARY.slice(8))]);
  order.forEach((o, i) => { crew.get(o).forEach((x) => { x.color = best[i]; }); }); return { changed: free.length, locked: pr.objects.length - free.length };
}
export function uniqueName(pr, base) {
  const names = new Set(entities(pr).map((e) => e.name));
  if (!names.has(base)) return base;
  const stem = base.replace(/ \d+$/, ''); let i = 2; while (names.has(`${stem} ${i}`)) i++;
  return `${stem} ${i}`;
}
export function addObject(pr, type, over = {}) {
  if (!TYPES[type]) type = 'box';
  const o = newObject(type, over);
  o.name = uniqueName(pr, over.name || TYPES[type].label);
  if (!over.color) o.color = pickColor(pr, o);
  pr.objects.push(o); return o;
}
export const nextCamName = (pr) => { let i = 1; const n = new Set(pr.cameras.map((c) => c.name)); while (n.has(_t`컷 ${i}`)) i++; return _t`컷 ${i}`; };
export function addCut(pr, cam, { dur = 3, srcIn = null, at = pr.clips.length, speed = 1 } = {}) {
  if (!pr.cameras.includes(cam)) pr.cameras.push(cam);
  if (srcIn == null) srcIn = at > 0 ? clipOut(pr.clips[at - 1]) : 0;
  const c = { id: uid('k'), cam: cam.id, dur, srcIn, speed };
  pr.clips.splice(at, 0, c); return c;
}

// ── 화면 비율 (Seedance 지원 비율) ─────────────────────
export const RATIOS = ['21:9', '16:9', '4:3', '1:1', '3:4', '9:16', '9:21'];
export const QUALITY = [480, 720, 1080, 2160];
export function setRatio(pr, ratio = pr.ratio, q = pr.quality) { // 짧은 변 = 화질
  const [a, b] = ratio.split(':').map(Number), e = (v) => Math.round(v / 2) * 2; pr.ratio = ratio; pr.quality = q;
  [pr.width, pr.height] = a >= b ? [e(q * a / b), q] : [q, e(q * b / a)];
}
export function migrate(pr) { // 예전 프로젝트: 해상도 → 가장 가까운 비율, AI가 걸어 둔 컬러 고정 해제
  if ((pr.version || 1) >= 2) return pr; const a = Math.log(pr.width / pr.height);
  const r = RATIOS.reduce((m, x) => { const [p, q] = x.split(':').map(Number), d = Math.abs(Math.log(p / q) - a); return d < m[0] ? [d, x] : m; }, [9, '16:9'])[1], s = Math.min(pr.width, pr.height);
  setRatio(pr, r, QUALITY.reduce((m, x) => (Math.abs(x - s) < Math.abs(m - s) ? x : m), 1080)); pr.objects.forEach((o) => { o.colorLock = false; }); pr.version = 2; return pr;
}

// ── 자동 폴더 (시네마4D의 Null처럼 묶어서 표시) ─────────
export const FOLDERS = { person: _t('인물'), main: _t('주요 오브젝트 (애니메이션)'), bgmove: _t('배경 (애니메이션)'), bg: _t('배경'), camera: _t('카메라') };
const SCENERY = new Set(['tree', 'wall', 'plane', 'stairs', 'table', 'chair']);
export function folderOf(pr, e) {
  if (e.kind === 'camera') return 'camera'; if (e.folder && FOLDERS[e.folder]) return e.folder; if (e.type === 'person') return 'person';
  const moving = Object.values(e.tracks).some((t) => t.length > 1), aimed = pr.cameras.some((c) => c.target === e.id); if (!moving) return aimed ? 'main' : 'bg';
  const travels = e.tracks['pos.x'] || e.tracks['pos.y'] || e.tracks['pos.z'], big = Math.max(e.p['scl.x'], e.p['scl.y'], e.p['scl.z']) > 8;
  return aimed || (travels && !big && !SCENERY.has(e.type)) ? 'main' : 'bgmove';
}