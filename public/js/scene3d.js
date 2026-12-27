// 프로젝트 → three.js 씬. 모든 지오메트리는 1×1×1 셀(원점: 바닥 중앙)로 정규화해 scale = 실제 크기(m)
import * as THREE from 'three';
import { val, heading, D2R, evalTrack, poseMix } from './model.js';
import { evalCamera, rawPose, vfov } from './rig.js';
import { app, activeCam } from './state.js';
import * as MD from './models.js';

export const scene = new THREE.Scene();
export const objRoot = new THREE.Group(), camRoot = new THREE.Group(), pathRoot = new THREE.Group();
scene.add(objRoot, camRoot, pathRoot);
const hemi = new THREE.HemisphereLight(0xffffff, 0x9a9a9a, 2.1), sun = new THREE.DirectionalLight(0xffffff, 1.7);
sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.03;
const sc = sun.shadow.camera; sc.left = sc.bottom = -24; sc.right = sc.top = 24; sc.near = 1; sc.far = 120;
scene.add(hemi, sun, sun.target);
const floor = new THREE.Mesh(new THREE.PlaneGeometry(600, 600).rotateX(-Math.PI / 2), new THREE.MeshLambertMaterial());
// 카메라 출력용 격자: 선에 실제 굵기가 있어(1m마다 가늘게, 5m마다 굵게) 화질 손상을 걸어도 남는다. 바닥 재질 안에서 그려 해상도와 상관없이 같은 모양이다. gS 는 그 거리에서 화면 높이가 몇 m인지로, 멀수록 선을 굵게 한다
const GU = { gOn: { value: 0 }, gCol: { value: new THREE.Color() } };
floor.material.onBeforeCompile = (s) => {
  Object.assign(s.uniforms, GU); s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 gP;varying float gS;').replace('#include <begin_vertex>', '#include <begin_vertex>\ngP=(modelMatrix*vec4(position,1.)).xz;gS=-2.*(modelViewMatrix*vec4(position,1.)).z/projectionMatrix[1][1];');
  s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
varying vec2 gP;varying float gS;uniform float gOn;uniform vec3 gCol;
float gLine(float cell,float w){vec2 u=gP/cell,d=max(fwidth(u),vec2(1e-5)),x=abs(fract(u-.5)-.5);float k=w/cell;vec2 a=clamp((k*.5+d*.5-x)/d,0.,1.)*min(vec2(1.),k/d);a=mix(a,vec2(k),clamp(d*2.-1.,0.,1.));return 1.-(1.-a.x)*(1.-a.y);}`).replace('#include <color_fragment>', '#include <color_fragment>\nif(gOn>.5)diffuseColor.rgb=mix(diffuseColor.rgb,gCol,max(gLine(1.,clamp(gS*.006,.08,.14))*.75,gLine(5.,clamp(gS*.014,.24,.6))));');
};
export function gridMode(bold) { grid.visible = app.project.grid && !bold; GU.gOn.value = app.project.grid && bold ? 1 : 0; } // bold: 카메라가 찍는 화면
floor.receiveShadow = true; floor.position.y = -0.002; scene.add(floor);
export const grid = new THREE.GridHelper(200, 200, 0x3c4046, 0x62666c); grid.material.transparent = true; grid.material.opacity = 0.45; scene.add(grid);

const up = (g) => g.translate(0, 0.5, 0);
const G = {
  box: up(new THREE.BoxGeometry(1, 1, 1)), sphere: up(new THREE.SphereGeometry(0.5, 32, 20)),
  cylinder: up(new THREE.CylinderGeometry(0.5, 0.5, 1, 36)), cone: up(new THREE.ConeGeometry(0.5, 1, 36)),
};
const eyeMat = new THREE.MeshBasicMaterial({ color: 0x0a0a0a });
const capsules = new Map();
const cap = (r, l) => { const k = r.toFixed(3) + '|' + l.toFixed(3); if (!capsules.has(k)) capsules.set(k, new THREE.CapsuleGeometry(r, Math.max(0.001, l - 2 * r), 8, 20)); return capsules.get(k); };

function buildPerson(pose, mat, headMat) { // 실제 크기 1.75m 기준
  const g = new THREE.Group(), m = (geo, mt, x, y, z) => { const a = new THREE.Mesh(geo, mt); a.position.set(x, y, z); a.castShadow = a.receiveShadow = true; g.add(a); return a; };
  const body = new THREE.Group(); let headY = 1.6, headZ = 0;
  if (pose === 'sit') {
    m(cap(0.2, 0.78), mat, 0, 0.8, 0);
    for (const s of [-1, 1]) { m(cap(0.085, 0.55), mat, s * 0.11, 0.5, 0.22).rotation.x = Math.PI / 2; m(cap(0.075, 0.5), mat, s * 0.11, 0.25, 0.44); }
    headY = 1.33;
  } else if (pose === 'floor') { // 바닥에 앉아 다리를 앞으로 뻗음
    m(cap(0.2, 0.8), mat, 0, 0.41, 0); for (const s of [-1, 1]) m(cap(0.085, 0.95), mat, s * 0.11, 0.09, 0.47).rotation.x = Math.PI / 2; headY = 0.94;
  } else if (pose === 'crouch') {
    m(cap(0.23, 0.82), mat, 0, 0.46, 0.05).rotation.x = 0.32; headY = 0.98; headZ = 0.2;
  } else m(cap(0.2, 1.44), mat, 0, 0.72, 0);
  const head = new THREE.Group(); head.position.set(0, headY, headZ); head.name = 'head';
  const h = (geo, mt, x, y, z) => { const a = new THREE.Mesh(geo, mt); a.position.set(x, y, z); a.castShadow = true; head.add(a); return a; };
  h(new THREE.SphereGeometry(0.15, 28, 20), headMat, 0, 0, 0);
  for (const s of [-1, 1]) h(new THREE.SphereGeometry(0.027, 12, 10), eyeMat, s * 0.056, 0.035, 0.133);
  h(new THREE.ConeGeometry(0.032, 0.1, 14).rotateX(Math.PI / 2), mat, 0, -0.015, 0.182);
  g.add(head);
  if (pose === 'lie') { const w = new THREE.Group(); g.rotation.x = -Math.PI / 2; g.position.set(0, 0.2, 0.87); w.add(g); body.add(w); } else body.add(g);
  return body;
}
function buildParts(type, mat) {
  const g = new THREE.Group();
  const a = (geo, x, y, z, w, h, d, rx = 0, rz = 0) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.scale.set(w, h, d); m.rotation.set(rx, 0, rz); m.castShadow = m.receiveShadow = true; g.add(m); return m; };
  const B = G.box, C = G.cylinder;
  if (type === 'stairs') for (let i = 0; i < 8; i++) a(B, 0, 0, -0.5 + (i + 0.5) / 8, 1, (i + 1) / 8, 1 / 8);
  else if (type === 'table') { a(B, 0, 0.92, 0, 1, 0.08, 1); for (const x of [-0.44, 0.44]) for (const z of [-0.42, 0.42]) a(B, x, 0, z, 0.06, 0.92, 0.1); }
  else if (type === 'chair') { a(B, 0, 0.46, 0, 1, 0.08, 1); a(B, 0, 0.5, -0.45, 1, 0.5, 0.1); for (const x of [-0.43, 0.43]) for (const z of [-0.43, 0.43]) a(B, x, 0, z, 0.1, 0.46, 0.1); }
  else if (type === 'car') {
    a(B, 0, 0.18, 0, 1, 0.42, 1); a(B, 0, 0.6, -0.06, 0.86, 0.4, 0.5);
    for (const x of [-0.42, 0.42]) for (const z of [-0.31, 0.31]) { const m = a(C, x, 0.21, z, 0.42, 0.14, 0.15, 0, 0); m.rotation.z = Math.PI / 2; m.position.x += 0.07; }
  } else if (type === 'tree') { a(C, 0, 0, 0, 0.13, 0.5, 0.13); a(G.sphere, 0, 0.32, 0, 1, 0.68, 1); }
  else a(G[type] || B, 0, 0, 0, 1, 1, 1);
  return g;
}

const TALL = { stand: 1.75, sit: 1.48, crouch: 1.13, lie: 0.4, floor: 1.09 };
function setPose(o, t, n) {
  const [a, b, u] = poseMix(o, t), hgt = TALL[a] + (TALL[b] - TALL[a]) * u, pose = u < 0.5 ? a : b;
  if (n.pose !== pose) { n.pose = pose; n.holder.clear(); const g = (n.poses[pose] ||= buildPerson(pose, n.mat, n.headMat)); n.holder.add(g); n.head = g.getObjectByName('head'); }
  n.holder.scale.y = a === b ? 1 : Math.min(1.8, Math.max(0.4, hgt / TALL[pose]));
}
const nodes = new Map(); // id → {group, sig, mats}
const lighten = (hex) => new THREE.Color(hex).lerp(new THREE.Color('#ffffff'), 0.45);
const capKey = (o) => (o.type === 'capsule' ? [o.p['scl.x'], o.p['scl.y']].join() : '');
export function sync() { // 구조가 바뀌었을 때
  const pr = app.project, live = new Set();
  for (const o of pr.objects) {
    live.add(o.id);
    const M = o.type === 'model' ? MD.get(o.model?.file) : null; if (o.type === 'model' && !M && o.model) MD.load(o.model.file); const sig = [o.type, capKey(o), o.model?.file, !!M].join('|'); let n = nodes.get(o.id);
    if (!n || n.sig !== sig) {
      if (n) objRoot.remove(n.group);
      const mat = n?.mat || new THREE.MeshLambertMaterial(), headMat = n?.headMat || new THREE.MeshLambertMaterial();
      let content, mdl = null; mat.side = o.type === 'model' ? THREE.DoubleSide : THREE.FrontSide;
      if (M) { mdl = MD.build(M, mat); content = mdl.root; } else if (o.type === 'person') content = new THREE.Group();
      else if (o.type === 'capsule') { // 비율이 변해도 양 끝이 둥글게 유지되도록 크기별로 생성
        const w = o.p['scl.x'], h = o.p['scl.y']; content = new THREE.Group();
        const m = new THREE.Mesh(cap(w / 2, Math.max(w, h)), mat); m.position.y = 0.5; m.scale.set(1 / w, 1 / Math.max(w, h), 1 / w); m.castShadow = m.receiveShadow = true; content.add(m);
      } else content = buildParts(o.type, mat);
      const group = new THREE.Group(); group.add(content); group.rotation.order = 'YXZ'; group.userData.id = o.id;
      objRoot.add(group); n = { group, sig, mat, headMat, holder: content, poses: {}, head: null, mdl }; nodes.set(o.id, n); if (o.type === 'person') setPose(o, app.sceneT || 0, n);
    }
    n.mat.color.set(o.color); n.headMat.color.copy(lighten(o.color));
  }
  for (const [id, n] of nodes) if (!live.has(id)) { objRoot.remove(n.group); nodes.delete(id); }
  scene.background = new THREE.Color(pr.sky); floor.material.color.set(pr.floor); { const c = floor.material.color, l = c.r * 0.3 + c.g * 0.59 + c.b * 0.11; GU.gCol.value.copy(c); if (l < 0.03) GU.gCol.value.lerp(new THREE.Color('#ffffff'), 0.14); else GU.gCol.value.multiplyScalar(0.45); } sun.castShadow = pr.shadows;
  syncCams();
}
MD.onLoaded(() => { sync(); app.dirty = true; }); // 모델을 다 읽으면 임시 상자를 바꿔 끼운다
export const nodeOf = (id) => nodes.get(id)?.group || camNodes.get(id)?.group;

export function applyObject(o, t, group = nodes.get(o.id)?.group) {
  if (!group) return;
  group.visible = o.visible;
  group.position.set(val(o, 'pos.x', t), val(o, 'pos.y', t), val(o, 'pos.z', t));
  group.rotation.set(val(o, 'rot.p', t) * D2R, heading(o, t) * D2R, val(o, 'rot.b', t) * D2R);
  const k = o.type === 'person' ? o.height / 1.75 : 1;
  group.scale.set(val(o, 'scl.x', t) * k, val(o, 'scl.y', t) * k, val(o, 'scl.z', t) * k);
  if (o.type === 'person') setPose(o, t, nodes.get(o.id));
  nodes.get(o.id).mdl?.tick(o, t);
  const head = nodes.get(o.id).head;
  if (head) head.rotation.set(-val(o, 'head.p', t) * D2R, val(o, 'head.h', t) * D2R, 0, 'YXZ');
}

// ── 카메라 아이콘과 이동 경로 (편집 뷰에서만 보임) ──
const camNodes = new Map();
const bodyGeo = new THREE.BoxGeometry(0.22, 0.24, 0.4).translate(0, 0, 0.22);
function syncCams() {
  const live = new Set();
  for (const c of app.project.cameras) {
    live.add(c.id); if (camNodes.has(c.id)) continue;
    const group = new THREE.Group(); group.userData.id = c.id;
    const body = new THREE.Mesh(bodyGeo, new THREE.MeshBasicMaterial({ color: 0x3a3f46 }));
    const lines = new THREE.LineSegments(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ color: 0xffffff }));
    lines.geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(16 * 3 + 6), 3));
    lines.frustumCulled = false; group.add(body, lines); camRoot.add(group); camNodes.set(c.id, { group, body, lines });
  }
  for (const [id, n] of camNodes) if (!live.has(id)) { camRoot.remove(n.group); camNodes.delete(id); }
}
const pathLine = new THREE.Line(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ color: 0xff9a2e, depthTest: false }));
const pathDots = new THREE.Points(new THREE.BufferGeometry(), new THREE.PointsMaterial({ color: 0xffffff, size: 9, sizeAttenuation: false, depthTest: false }));
pathLine.frustumCulled = pathDots.frustumCulled = false; pathLine.renderOrder = pathDots.renderOrder = 5; pathRoot.add(pathLine, pathDots);
export let pathKeys = [];
let pathSig = '';
function updatePath(e) {
  const sig = e ? e.id + app.rev : ''; if (sig === pathSig) return; pathSig = sig;
  const trs = e ? ['pos.x', 'pos.y', 'pos.z'].map((k) => e.tracks[k]).filter(Boolean) : [];
  pathRoot.visible = trs.length > 0; pathKeys = []; if (!trs.length) return;
  const ts = [...new Set(trs.flat().map((k) => +k.t.toFixed(4)))].sort((a, b) => a - b), a = ts[0], b = ts[ts.length - 1], pts = [];
  const at = (t) => new THREE.Vector3(val(e, 'pos.x', t), val(e, 'pos.y', t), val(e, 'pos.z', t));
  const n = Math.min(600, Math.max(2, Math.ceil((b - a) * 24))); for (let i = 0; i <= n; i++) pts.push(at(a + (b - a) * i / n));
  pathKeys = ts.map((t) => ({ t, p: at(t) }));
  pathLine.geometry.dispose(); pathDots.geometry.dispose();
  pathLine.geometry = new THREE.BufferGeometry().setFromPoints(pts); pathDots.geometry = new THREE.BufferGeometry().setFromPoints(pathKeys.map((k) => k.p));
}

export function update(t, sel) {
  const pr = app.project, act = activeCam();
  for (const o of pr.objects) applyObject(o, t);
  for (const c of pr.cameras) {
    const n = camNodes.get(c.id); if (!n) continue;
    const on = c === act, pose = on && app.showRig ? evalCamera(pr, c, t, app.rev, app.bypassRig) : { ...rawPose(pr, c, t), focal: val(c, 'focal', t) };
    n.group.position.copy(pose.pos); n.group.quaternion.copy(pose.quat);
    const D = on || c === sel ? 1.6 : 0.6, y = Math.tan(vfov(pr, pose.focal) * D2R / 2) * D, x = y * pr.width / pr.height;
    const q = [[-x, -y], [x, -y], [x, y], [-x, y]], v = [];
    for (let i = 0; i < 4; i++) { const p = q[i], r = q[(i + 1) % 4]; v.push(0, 0, 0, p[0], p[1], -D, p[0], p[1], -D, r[0], r[1], -D); }
    v.push(0, y * 1.3, -D, 0, y, -D);
    n.lines.geometry.attributes.position.array.set(v); n.lines.geometry.attributes.position.needsUpdate = true;
    const col = c === sel || app.sels.has(c.id) ? 0xff9a2e : on ? 0x5b9bff : 0x2b2e33; n.lines.material.color.set(col); n.body.material.color.set(col);
  }
  updatePath(sel);
  // 그림자 영역은 현재 카메라가 보는 곳을 따라간다
  if (act) { const f = rawPose(pr, act, t), d = new THREE.Vector3(0, 0, -9).applyQuaternion(f.quat); sun.target.position.set(Math.round(f.pos.x + d.x), 0, Math.round(f.pos.z + d.z)); }
  sun.position.copy(sun.target.position).add(new THREE.Vector3(16, 34, 22));
}
export function bounds(id) {
  const b = new THREE.Box3(); for (const o of app.project.objects) applyObject(o, app.sceneT); objRoot.updateMatrixWorld(true); camRoot.updateMatrixWorld(true);
  if (id) { const n = nodeOf(id); if (n) b.setFromObject(camNodes.has(id) ? camNodes.get(id).body : n); } else for (const o of app.project.objects) if (o.visible && Math.max(o.p['scl.x'], o.p['scl.z']) < 60) b.expandByObject(nodes.get(o.id).group);
  return b.isEmpty() ? null : b;
}
