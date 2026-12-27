// 카메라 물리: 타깃 추적 + 딜레이 + 스프링(관성) + 핸드헬드.
// 씬 시간 0부터 96Hz로 시뮬레이션해 캐시한다. 그래서 스크럽·편집·렌더 어디서 봐도 같은 결과가 나온다.
import * as THREE from 'three';
import { val, byId, heading, aimHeight, sceneEnd, clamp, D2R, R2D } from './model.js';

export const HZ = 96;
const cache = new Map(); // camId -> {rev, n, pos, quat}
const _e = new THREE.Euler(0, 0, 0, 'YXZ'), _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _v = new THREE.Vector3();

// ── 노이즈 ──
const hash = (i, s) => { let h = Math.imul(i ^ (s * 374761393), 668265263); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 2147483648 - 1; };
function noise(x, s) { const i = Math.floor(x), f = x - i, u = f * f * f * (f * (f * 6 - 15) + 10); const a = hash(i, s) * f, b = hash(i + 1, s) * (f - 1); return (a + (b - a) * u) * 2; }
function drift(t, s) { // 1/f에 가까운 몸의 흔들림 (0.3~2.4Hz)
  let a = 1, f = 0.32, r = 0; for (let o = 0; o < 4; o++) { r += a * noise(t * f + s * 7.31, s + o * 17); a *= 0.52; f *= 1.93; } return r;
}
export function handheld(t, seed, k) { // k: 파라미터 묶음 → 로컬 회전(°), 로컬 이동(m)
  const s = seed * 11 + 1, T = t * k.speed, a = k.amount / 100;
  if (a <= 0) return null;
  const burst = 0.55 + 0.9 * Math.abs(noise(T * 0.45, s + 90)); // 잔진동은 일정하지 않고 몰려온다
  const trem = (c) => (noise(T * 7.3, s + c) + 0.6 * noise(T * 10.7, s + c + 1)) * burst * k.tremor / 100;
  const br = Math.sin(2 * Math.PI * (0.27 * T + 0.35 * noise(T * 0.11, s + 70))) * k.breath / 100;
  const st = k.step / 100 * k.walk, ph = k.phase * 2 * Math.PI;
  const impact = Math.sin(ph) + 0.28 * Math.sin(2 * ph + 0.7); // 발이 닿는 순간이 날카로운 파형
  const sway = Math.sin(ph / 2 + 0.4), g = a * k.gain;
  const x = drift(T, s + 1), y = drift(T, s + 2), roll = k.roll / 100;
  return {
    yaw: g * (0.95 * x + 0.075 * trem(20) + 0.30 * st * sway),
    pitch: g * (0.72 * y + 0.070 * trem(30) + 0.10 * br + 0.34 * st * impact),
    roll: g * roll * (0.42 * drift(T, s + 3) - 0.16 * x + 0.03 * trem(40) + 0.42 * st * sway),
    px: a * (0.020 * drift(T, s + 4) + 0.008 * x + 0.020 * st * sway),
    py: a * (0.013 * drift(T, s + 5) + 0.006 * br + 0.026 * st * impact),
    pz: a * 0.014 * drift(T, s + 6),
  };
}

// 오브젝트 안의 한 점(바닥 중앙 기준)이 씬에서 어디인지. 기울거나 쓰러진 것도 맞게 나온다
export const worldPoint = (o, x, y, z, t) => new THREE.Vector3(x, y, z).applyEuler(new THREE.Euler(val(o, 'rot.p', t) * D2R, heading(o, t) * D2R, val(o, 'rot.b', t) * D2R, 'YXZ')).add(new THREE.Vector3(val(o, 'pos.x', t), val(o, 'pos.y', t), val(o, 'pos.z', t)));
export function targetPoint(pr, cam, t, out = new THREE.Vector3()) {
  const o = byId(pr, cam.target); if (!o) return null;
  const h = aimHeight(o, cam, t);
  _e.set(val(o, 'rot.p', t) * D2R, heading(o, t) * D2R, val(o, 'rot.b', t) * D2R);
  out.set(0, h, 0).applyEuler(_e);
  out.x += val(o, 'pos.x', t); out.y += val(o, 'pos.y', t); out.z += val(o, 'pos.z', t);
  return out;
}
export const vfov = (pr, focal) => 2 * Math.atan(36 * pr.height / pr.width / 2 / focal) * R2D;

const _t0 = new THREE.Vector3(), _t1 = new THREE.Vector3(), _a = new THREE.Vector3();
function basePos(pr, cam, t, delay, out) { // 키프레임 위치 + (옵션) 타깃과 함께 이동
  out.set(val(cam, 'pos.x', t), val(cam, 'pos.y', t), val(cam, 'pos.z', t));
  const o = cam.follow && byId(pr, cam.target);
  if (o) for (const a of ['x', 'y', 'z']) out[a] += val(o, 'pos.' + a, Math.max(0, t - delay)) - val(o, 'pos.' + a, 0);
  return out;
}
function aimAngles(pr, cam, t, delay, pos) { // → [heading, pitch] °
  const tp = cam.target && targetPoint(pr, cam, Math.max(0, t - delay), _a);
  if (!tp) return [val(cam, 'rot.h', t), val(cam, 'rot.p', t)];
  _v.copy(tp).sub(pos);
  const focal = val(cam, 'focal', t), th = 18 / focal, tv = th * pr.height / pr.width;
  return [Math.atan2(-_v.x, -_v.z) * R2D + Math.atan(val(cam, 'frame.x', t) * th) * R2D,
    Math.atan2(_v.y, Math.hypot(_v.x, _v.z)) * R2D - Math.atan(val(cam, 'frame.y', t) * tv) * R2D];
}

// 스프링·핸드헬드를 뺀 포즈 (편집 중 표시와 내비게이션 기준)
export function rawPose(pr, cam, t) {
  const pos = basePos(pr, cam, t, 0, new THREE.Vector3());
  const [h, p] = aimAngles(pr, cam, t, 0, pos);
  return { pos, h, p, b: val(cam, 'rot.b', t), quat: new THREE.Quaternion().setFromEuler(new THREE.Euler(p * D2R, h * D2R, val(cam, 'rot.b', t) * D2R, 'YXZ')) };
}

export function bake(pr, cam, rev) {
  const c = cache.get(cam.id);
  if (c && c.rev === rev) return c;
  const n = Math.ceil((sceneEnd(pr) + 0.5) * HZ) + 1, dt = 1 / HZ, SUB = 2, h = dt / SUB;
  const P3 = new Float32Array(n * 3), Q4 = new Float32Array(n * 4), aim = new Float32Array(n * 2);
  const x = new THREE.Vector3(), v = new THREE.Vector3(), des = new THREE.Vector3(), prev = new THREE.Vector3();
  let ah = 0, ap = 0, vh = 0, vp = 0, walk = 0, phase = 0, angv = 0, pH = 0, pP = 0;
  for (let i = 0; i < n; i++) {
    const t = i * dt, V = (k) => val(cam, k, t);
    basePos(pr, cam, t, cam.movSpring ? V('mov.delay') : 0, des);
    if (i === 0 || !cam.movSpring) { if (i === 0) v.set(0, 0, 0); x.copy(des); } else {
      const w = 2 * Math.PI * V('mov.freq'), z = V('mov.damp');
      for (let s = 0; s < SUB; s++) for (const a of ['x', 'y', 'z']) { v[a] += (w * w * (des[a] - x[a]) - 2 * z * w * v[a]) * h; x[a] += v[a] * h; }
    }
    let [dh, dp] = aimAngles(pr, cam, t, cam.aimSpring ? V('aim.delay') : 0, x);
    if (i > 0 && cam.target) dh = ah + ((((dh - ah) % 360) + 540) % 360 - 180); // 가장 짧은 방향으로 회전
    if (i === 0 || !cam.aimSpring) { ah = dh; ap = dp; } else {
      const w = 2 * Math.PI * V('aim.freq'), z = V('aim.damp'), dead = V('aim.dead'), mx = V('aim.max');
      const err = (d, c) => { const e = d - c; return Math.sign(e) * Math.max(0, Math.abs(e) - dead); };
      for (let s = 0; s < SUB; s++) {
        vh = clamp(vh + (w * w * err(dh, ah) - 2 * z * w * vh) * h, -mx, mx); ah += vh * h;
        vp = clamp(vp + (w * w * err(dp, ap) - 2 * z * w * vp) * h, -mx, mx); ap += vp * h;
      }
      ap = clamp(ap, -89.5, 89.5);
    }
    if (i > 0) {
      const spd = Math.hypot(x.x - prev.x, x.z - prev.z) / dt;
      walk += (clamp(spd / 1.4, 0, 1.8) - walk) * dt * 5;
      phase += dt * clamp(1.45 + 0.3 * spd, 1.45, 3) * V('hh.speed');
      angv += (Math.min(120, Math.hypot(ah - pH, ap - pP) / dt) - angv) * dt * 6;
    }
    prev.copy(x); pH = ah; pP = ap;
    _e.set(ap * D2R, ah * D2R, V('rot.b') * D2R); _q.setFromEuler(_e);
    const hh = handheld(t, cam.seed, { amount: V('hh.amount'), speed: V('hh.speed'), tremor: V('hh.tremor'), breath: V('hh.breath'), step: V('hh.step'), roll: V('hh.roll'), walk, phase, gain: 1 + angv * 0.012 });
    let ox = 0, oy = 0, oz = 0;
    if (hh) {
      _v.set(hh.px, hh.py, hh.pz).applyQuaternion(_q); ox = _v.x; oy = _v.y; oz = _v.z;
      _e.set(hh.pitch * D2R, hh.yaw * D2R, hh.roll * D2R); _q.multiply(_q2.setFromEuler(_e));
    }
    P3[i * 3] = x.x + ox; P3[i * 3 + 1] = x.y + oy; P3[i * 3 + 2] = x.z + oz;
    Q4[i * 4] = _q.x; Q4[i * 4 + 1] = _q.y; Q4[i * 4 + 2] = _q.z; Q4[i * 4 + 3] = _q.w;
    aim[i * 2] = ah; aim[i * 2 + 1] = ap;
  }
  const r = { rev, n, pos: P3, quat: Q4, aim }; cache.set(cam.id, r); return r;
}
const hasRig = (cam) => cam.aimSpring || cam.movSpring || cam.p['hh.amount'] > 0 || cam.tracks['hh.amount'];
export function evalCamera(pr, cam, t, rev, bypass = false) {
  const focal = val(cam, 'focal', t);
  if (bypass || !hasRig(cam)) { const r = rawPose(pr, cam, t); return { pos: r.pos, quat: r.quat, focal }; }
  const b = bake(pr, cam, rev), f = clamp(t * HZ, 0, b.n - 1.001), i = Math.floor(f), u = f - i;
  return {
    pos: new THREE.Vector3().fromArray(b.pos, i * 3).lerp(_t0.fromArray(b.pos, i * 3 + 3), u),
    quat: new THREE.Quaternion().fromArray(b.quat, i * 4).slerp(_q2.fromArray(b.quat, i * 4 + 4), u), focal,
  };
}
