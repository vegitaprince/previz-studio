// 불러온 3D 모델: 파일 하나를 한 번만 읽어 여러 오브젝트가 함께 쓴다. 시간 t 의 자세는 항상 같은 결과가 나온다
import { _t } from './i18n.js';
import * as THREE from 'three';

const data = new Map(), wait = new Map(), bad = new Set(), subs = []; // file → 풀린 데이터 / 읽는 중 / 실패
export const onLoaded = (f) => subs.push(f);
export function unpack(buf) {
  const dv = new DataView(buf); if (dv.getUint32(0, true) !== 0x314d5650) throw new Error(_t('모델 데이터가 손상되었습니다.'));
  const jl = dv.getUint32(4, true), m = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 8, jl))), K = { f: Float32Array, h: Uint16Array, u: Uint32Array }, A = m.arrays.map(([k, o, n]) => new K[k](buf, 8 + jl + o, n)), at = (i, n) => new THREE.BufferAttribute(A[i], n);
  m.geo = m.geos.map((g) => { const b = new THREE.BufferGeometry(); b.setAttribute('position', at(g.p, 3)); b.setAttribute('normal', at(g.n, 3)); if (g.i != null) b.setIndex(at(g.i, 1)); if (g.si != null) { b.setAttribute('skinIndex', at(g.si, 4)); b.setAttribute('skinWeight', at(g.sw, 4)); } return b; });
  m.acts = m.clips.map((c) => new THREE.AnimationClip(c.name, c.dur, c.T.map((q) => { const t = new (q.k === 'quaternion' ? THREE.QuaternionKeyframeTrack : THREE.VectorKeyframeTrack)(`n${q.n}.${q.k}`, A[q.t], A[q.v]); if (q.step) t.setInterpolation(THREE.InterpolateDiscrete); return t; })));
  m.inv = m.meshes.map((e) => (e.inv == null ? null : Array.from({ length: A[e.inv].length / 16 }, (_, i) => new THREE.Matrix4().fromArray(A[e.inv], i * 16)))); return m;
}
export const put = (file, buf) => { const m = unpack(buf); data.set(file, m); bad.delete(file); return m; };
export const get = (file) => data.get(file) || null;
export const failed = (file) => bad.has(file);
export function load(file) { // 프로젝트를 열 때: 저장해 둔 모델을 읽는다
  if (data.has(file) || bad.has(file)) return Promise.resolve(); if (wait.has(file)) return wait.get(file);
  const p = fetch('/models/' + encodeURIComponent(file)).then((r) => { if (!r.ok) throw new Error(_t('없음')); return r.arrayBuffer(); }).then((b) => { put(file, b); }).catch(() => { bad.add(file); }).finally(() => { wait.delete(file); subs.forEach((f) => f(file, bad.has(file))); }); wait.set(file, p); return p;
}
export const ready = () => Promise.all(wait.values()); // 영상 출력 전에 다 읽을 때까지 기다린다

const hidden = new THREE.MeshBasicMaterial({ visible: false }), cell = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0), V = new THREE.Vector3();
// 1×1×1 셀(바닥 중앙 원점)에 맞춘 인스턴스. scale = 실제 크기(m)
export function build(m, mat) {
  const root = new THREE.Group(), norm = new THREE.Group(), slide = new THREE.Group(), [x0, y0, z0, x1, y1, z1] = m.box, s = [x1 - x0, y1 - y0, z1 - z0].map((v) => Math.max(v, 1e-6));
  norm.scale.set(1 / s[0], 1 / s[1], 1 / s[2]); norm.position.set(-(x0 + x1) / 2 / s[0], -y0 / s[1], -(z0 + z1) / 2 / s[2]); norm.add(slide); root.add(norm);
  const bones = new Set(m.meshes.flatMap((e) => e.b || [])), make = new Map(m.meshes.map((e) => [e.n, e])), N = m.nodes.map((q, i) => { const e = make.get(i), o = e ? (e.b ? new THREE.SkinnedMesh(m.geo[e.g], mat) : new THREE.Mesh(m.geo[e.g], mat)) : bones.has(i) ? new THREE.Bone() : new THREE.Object3D(); o.name = 'n' + i; o.position.fromArray(q.t); o.quaternion.fromArray(q.r); o.scale.fromArray(q.s); return o; });
  N.forEach((o, i) => (m.nodes[i].p < 0 ? slide : N[m.nodes[i].p]).add(o)); if (!m.nodes.length) for (const e of m.meshes) slide.add(new THREE.Mesh(m.geo[e.g], mat));
  slide.traverse((o) => { if (o.isMesh) o.castShadow = o.receiveShadow = true; });
  m.meshes.forEach((e, i) => { if (!e.b) return; const o = N[e.n]; o.bind(new THREE.Skeleton(e.b.map((b) => N[b]), m.inv[i]), new THREE.Matrix4().fromArray(e.bind)); o.frustumCulled = false; o.boundingBox = new THREE.Box3(); o.boundingSphere = new THREE.Sphere(); o.raycast = () => {}; }); // 뼈 모델은 클릭 판정이 무거워 상자로 대신한다
  if (m.meshes.some((e) => e.b)) root.add(new THREE.Mesh(cell, hidden));
  const mixer = m.acts.length ? new THREE.AnimationMixer(slide) : null; let cur = -1, act = null;
  const tick = (o, t) => {
    if (!mixer) return; const a = o.model, i = m.acts[a.clip] ? a.clip : -1; if (i !== cur) { mixer.stopAllAction(); cur = i; act = i < 0 ? null : mixer.clipAction(m.acts[i]).reset(); if (act) { act.setLoop(THREE.LoopOnce, 1); act.clampWhenFinished = true; act.play(); } } if (!act) { slide.position.set(0, 0, 0); return; }
    act.time = actTime(a, m.clips[i].dur, t); act.paused = false; act.enabled = true; mixer.update(0); const c = m.clips[i];
    if (a.still && c.hip != null) { const h = N[c.hip]; V.copy(h.position); for (let p = h.parent; p !== slide; p = p.parent) { p.updateMatrix(); V.applyMatrix4(p.matrix); } slide.position.set(c.hip0[0] - V.x, 0, c.hip0[1] - V.z); } else slide.position.set(0, 0, 0);
  }; return { root, tick };
}
export function actTime(a, dur, t) { const x = Math.max(0, (t - (a.start || 0)) * (a.speed || 1)); return a.loop && dur > 0 ? x % dur : Math.min(x, dur); }
