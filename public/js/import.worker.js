// 외부 3D 파일(FBX·GLB·glTF·OBJ) 분석. 화면과 분리된 작업 공간에서 돌기 때문에 무거운 파일도 앱을 멈추지 않고, 언제든 통째로 끊을 수 있다.
// 1단계 inspect: 폴리곤 수만 빠르게 센다 → 2단계 parse: 지오메트리·뼈·동작만 뽑아 하나의 버퍼로 묶는다 (재질과 텍스처는 버린다)
import * as THREE from '/w/build/three.module.js';
import { FBXLoader } from '/w/jsm/loaders/FBXLoader.js';
import { GLTFLoader } from '/w/jsm/loaders/GLTFLoader.js';
import { OBJLoader } from '/w/jsm/loaders/OBJLoader.js';
import { MeshoptDecoder } from '/w/jsm/libs/meshopt_decoder.module.js';

self.window ??= self; // 로더가 텍스처를 읽으려 할 때 아무것도 하지 않는 가짜 이미지를 준다
self.document ??= { createElementNS: () => ({ addEventListener() {}, removeEventListener() {}, style: {} }) };
const fail = (m) => { throw Object.assign(new Error(m), { known: true }); };
let file = null, buf = null, ext = '';

// ── 1단계: 풀지 않고 헤더만 읽어 삼각형 수를 센다 ──
function inspectFBX(b) {
  const u = new Uint8Array(b), dv = new DataView(b), head = String.fromCharCode(...u.subarray(0, 18)); let corners = 0, points = 0, skins = 0;
  if (head !== 'Kaydara FBX Binary') { // 텍스트 FBX
    const s = new TextDecoder().decode(u); if (!/FBXHeaderExtension|; FBX/.test(s.slice(0, 4000))) fail('FBX 파일이 아닙니다.');
    for (const m of s.matchAll(/PolygonVertexIndex:\s*\*(\d+)/g)) corners += +m[1]; return { tris: Math.round(corners ? corners / 2 : b.byteLength / 90), exact: false };
  }
  const v64 = dv.getUint32(23, true) >= 7500, H = v64 ? 25 : 13, N = (p) => (v64 ? Number(dv.getBigUint64(p, true)) : dv.getUint32(p, true));
  const walk = (p, end, depth) => {
    while (p + H <= end) {
      const next = N(p), len = N(p + (v64 ? 16 : 8)), nl = u[p + H - 1]; if (!next || next <= p || next > b.byteLength) return;
      const name = String.fromCharCode(...u.subarray(p + H, p + H + nl)), props = p + H + nl;
      if (depth === 2 && (name === 'PolygonVertexIndex' || name === 'Vertices') && len > 5) { const n = dv.getUint32(props + 1, true); if (name === 'Vertices') points += n / 3; else corners += n; }
      if (depth === 1 && name === 'Deformer') skins++;
      if ((depth === 0 && name === 'Objects') || (depth === 1 && name === 'Geometry')) walk(props + len, next, depth + 1); p = next;
    }
  }; walk(27, b.byteLength, 0); return { tris: Math.round(corners / 2), points, skins, exact: false };
}
const glbParts = (b) => { const dv = new DataView(b); let p = 12, json = null, bin = null; while (p + 8 <= b.byteLength) { const n = dv.getUint32(p, true), t = dv.getUint32(p + 4, true); if (t === 0x4e4f534a) json = new TextDecoder().decode(new Uint8Array(b, p + 8, n)); else if (t === 0x004e4942) bin = new Uint8Array(b, p + 8, n); p += 8 + n; } return { json: JSON.parse(json), bin }; };
const isGLB = (b) => b.byteLength > 12 && new DataView(b).getUint32(0, true) === 0x46546c67;
function inspectGLTF(b) {
  const j = isGLB(b) ? glbParts(b).json : JSON.parse(new TextDecoder().decode(b)), used = [...(j.extensionsRequired || [])];
  if (used.includes('KHR_draco_mesh_compression')) fail('Draco로 압축된 파일은 읽을 수 없습니다. 압축을 끄고 다시 내보내세요.');
  if ([...(j.buffers || [])].some((x) => x.uri && !x.uri.startsWith('data:'))) fail('데이터가 .bin 파일로 나뉘어 있습니다. GLB 한 파일로 내보내세요.');
  const per = (j.meshes || []).map((m) => m.primitives.reduce((s, q) => { const a = j.accessors[q.indices ?? q.attributes.POSITION]; return s + ((q.mode ?? 4) >= 4 && a ? a.count / 3 : 0); }, 0));
  return { tris: Math.round((j.nodes || []).reduce((s, n) => s + (n.mesh != null ? per[n.mesh] : 0), 0)), skins: j.skins?.length || 0, exact: true };
}
function inspectOBJ(b) { // 줄 첫 글자가 f 인 면마다 꼭짓점 수 - 2
  const u = new Uint8Array(b); let tris = 0, line = true;
  for (let i = 0; i < u.length; i++) { const c = u[i]; if (line && c === 102 && (u[i + 1] === 32 || u[i + 1] === 9)) { let n = 0, gap = true; for (i++; i < u.length && u[i] !== 10; i++) { const s = u[i] === 32 || u[i] === 9 || u[i] === 13; if (!s && gap) n++; gap = s; } tris += Math.max(0, n - 2); line = true; } else line = c === 10; }
  return { tris, exact: true };
}

// ── 2단계 ──
async function load() {
  if (ext === 'fbx') { const g = new FBXLoader().parse(buf, ''); return { root: g, clips: g.animations || [], unit: (g.userData.unitScaleFactor || 1) / 100 }; }
  if (ext === 'obj') return { root: new OBJLoader().parse(new TextDecoder().decode(buf)), clips: [], unit: 1 };
  const glb = isGLB(buf), { json: j, bin } = glb ? glbParts(buf) : { json: JSON.parse(new TextDecoder().decode(buf)) }; // 재질과 텍스처를 빼고 읽는다
  for (const k of ['materials', 'textures', 'images', 'samplers']) delete j[k]; for (const m of j.meshes || []) for (const q of m.primitives) { delete q.material; delete q.extensions?.KHR_materials_variants; }
  const keep = (x) => !/materials|texture/i.test(x); for (const k of ['extensionsRequired', 'extensionsUsed']) if (j[k]) { j[k] = j[k].filter(keep); if (!j[k].length) delete j[k]; }
  let data = JSON.stringify(j); if (glb) { let s = new TextEncoder().encode(data); const pad = (4 - s.length % 4) % 4, n = s.length + pad, bn = bin ? bin.length : 0, out = new Uint8Array(20 + n + (bin ? 8 + bn : 0)), dv = new DataView(out.buffer); dv.setUint32(0, 0x46546c67, true); dv.setUint32(4, 2, true); dv.setUint32(8, out.length, true); dv.setUint32(12, n, true); dv.setUint32(16, 0x4e4f534a, true); out.fill(32, 20, 20 + n); out.set(s, 20); if (bin) { dv.setUint32(20 + n, bn, true); dv.setUint32(24 + n, 0x004e4942, true); out.set(bin, 28 + n); } data = out.buffer; s = null; }
  const l = new GLTFLoader(); l.setMeshoptDecoder(MeshoptDecoder); const g = await l.parseAsync(data, ''); return { root: g.scene || g.scenes[0], clips: g.animations || [], unit: 1 };
}
const floats = (a, n) => { if (!a.isInterleavedBufferAttribute && a.array instanceof Float32Array && a.itemSize === n) return a.array; const r = new Float32Array(a.count * n); for (let i = 0; i < a.count; i++) for (let k = 0; k < n; k++) r[i * n + k] = a.getComponent(i, k); return r; };
const constant = (tr) => { const n = tr.v.length / tr.t.length; for (let i = n; i < tr.v.length; i++) if (Math.abs(tr.v[i] - tr.v[i % n]) > 1e-5 * Math.max(1, Math.abs(tr.v[i % n]))) return false; return true; };
function boxOf(root, meshes) { // 지금 자세의 크기. 정점이 많으면 건너뛰며 잰다
  root.updateMatrixWorld(true); const b = new THREE.Box3(), p = new THREE.Vector3(); for (const m of meshes) if (m.isSkinnedMesh) m.skeleton.update();
  for (const m of meshes) { const n = m.geometry.attributes.position.count, st = Math.max(1, Math.floor(n / 6000)); for (let i = 0; i < n; i += st) { m.getVertexPosition(i, p); b.expandByPoint(p.applyMatrix4(m.matrixWorld)); } } return b;
}
function extract({ root, clips, unit }, say) {
  root.updateMatrixWorld(true); const all = [], meshes = []; root.traverse((o) => { all.push(o); if (o.isMesh && o.geometry?.attributes.position?.count) meshes.push(o); });
  if (!meshes.length) fail(all.some((o) => o.isBone) ? '뼈와 동작만 있고 모델이 없는 파일입니다. Mixamo라면 With Skin으로 받으세요.' : '이 파일에는 3D 모델이 없습니다.');
  const idx = new Map(all.map((o, i) => [o, i])), P = new THREE.Vector3(), Q = new THREE.Vector3(), rigged = meshes.some((m) => m.isSkinnedMesh), char = rigged;
  // 동작: 실제로 움직이는 것만 남긴다
  const used = new Set(), mark = (o) => { while (o && idx.has(o) && !used.has(o)) { used.add(o); o = o.parent; } }; meshes.forEach((m) => { mark(m); if (m.isSkinnedMesh) m.skeleton.bones.forEach(mark); });
  const names = new Map(); for (const o of all) if (o.name && !names.has(o.name)) names.set(o.name, o); const byUuid = new Map(all.map((o) => [o.uuid, o]));
  const acts = [], raws = []; for (const c of clips) {
    const T = []; let t0 = Infinity, t1 = 0; for (const tr of c.tracks) {
      let q; try { q = THREE.PropertyBinding.parseTrackName(tr.name); } catch { continue; } const o = names.get(q.nodeName) || byUuid.get(q.nodeName) || (q.objectName === 'bones' && names.get(q.objectIndex)); const n = { position: 3, scale: 3, quaternion: 4 }[q.propertyName]; if (!o || !n || !used.has(o)) continue;
      const t = Float32Array.from(tr.times); let v = Float32Array.from(tr.values); if (v.length === t.length * n * 3) { const w = new Float32Array(t.length * n); for (let i = 0; i < t.length; i++) for (let k = 0; k < n; k++) w[i * n + k] = v[(i * 3 + 1) * n + k]; v = w; } if (v.length !== t.length * n || !t.length) continue;
      T.push({ o, k: q.propertyName, t, v, step: tr.getInterpolation?.() === THREE.InterpolateDiscrete }); t0 = Math.min(t0, t[0]); t1 = Math.max(t1, t.at(-1));
    }
    raws.push({ name: c.name, T, live: T.filter((q) => !constant(q)), t0, t1 });
  }
  // 물체마다 동작이 따로 나뉜 파일(블렌더 등)은 서로 다른 것을 움직이므로 하나로 합친다
  const seen = new Set(), key = (q) => idx.get(q.o) + q.k, all1 = raws.filter((a) => a.live.length && a.t1 - a.t0 >= 0.05), solo = !rigged && all1.every((a) => new Set(a.live.map((q) => q.o)).size === 1), by = new Map();
  if (solo) for (const a of all1) { const o = a.live[0].o, [n, m] = a.name.split('|'), own = !!m && m.startsWith(n); if (!by.has(o) || (own && !by.get(o).own)) by.set(o, Object.assign(a, { own })); } // 블렌더는 모든 물체에 모든 동작을 겹쳐 적는다. 자기 이름의 동작을 고른다
  const moving = solo && by.size > 1 ? [...by.values()] : all1; let apart = moving.length > 1;
  for (const a of moving) { const own = new Set(a.live.map(key)); for (const k of own) { if (seen.has(k)) apart = false; seen.add(k); } }
  const list0 = apart ? [{ name: '전체 동작', T: [...moving.flatMap((a) => a.live), ...[...new Map(moving.flatMap((a) => a.T.filter((q) => !seen.has(key(q)))).map((q) => [key(q), q])).values()]], live: moving.flatMap((a) => a.live), t0: Math.min(...moving.map((a) => a.t0)), t1: Math.max(...moving.map((a) => a.t1)) }] : moving;
  for (const { name, T, live, t0, t1 } of list0) {
    for (const q of T) for (let i = 0; i < q.t.length; i++) q.t[i] -= t0;
    for (const q of T) if (!live.includes(q)) { q.t = q.t.slice(0, 1); q.v = q.v.slice(0, q.k === 'quaternion' ? 4 : 3); q.t[0] = 0; } acts.push({ name, dur: t1 - t0, T });
  }
  const tris = meshes.reduce((s, m) => s + (m.geometry.index ? m.geometry.index.count : m.geometry.attributes.position.count) / 3, 0), arrays = [], put = (a) => { arrays.push(a); return arrays.length - 1; };
  const mixer = new THREE.AnimationMixer(root), nodeName = (o) => 'n' + idx.get(o), clipOf = (a) => new THREE.AnimationClip(a.name, a.dur, a.T.map((q) => new (q.k === 'quaternion' ? THREE.QuaternionKeyframeTrack : THREE.VectorKeyframeTrack)(`${nodeName(q.o)}.${q.k}`, q.t, q.v)));
  all.forEach((o) => { o.name = nodeName(o); });
  const rest = boxOf(root, meshes); let box = rest;
  const seek = (() => { let act = null; return (c, t) => { act?.stop(); act = mixer.clipAction(c); act.reset().play(); act.time = t; mixer.update(0); root.updateMatrixWorld(true); }; })();
  if (acts.length) { // 첫 동작의 첫 프레임을 기준으로 바닥에 세운다. 캐릭터의 키는 기본 자세에서 잰다
    say('동작을 읽는 중');
    for (const a of acts) { a.clip = clipOf(a); if (!rigged) continue; const bones = new Set(meshes.flatMap((m) => (m.isSkinnedMesh ? m.skeleton.bones : []))), over = new Set(); bones.forEach((b) => { for (let o = b; o; o = o.parent) over.add(o); }); const hip = all.find((o) => over.has(o) && a.T.some((q) => q.o === o && q.k === 'position' && q.t.length > 1)); if (!hip) continue; let far = 0; for (let i = 0; i <= 24; i++) { seek(a.clip, a.dur * Math.min(i / 24, 0.999)); hip.getWorldPosition(P); if (!i) Q.copy(P); far = Math.max(far, Math.hypot(P.x - Q.x, P.z - Q.z)); } a.hip = idx.get(hip); a.hip0 = [Q.x, Q.z]; a.far = far; }
    seek(acts[0].clip, 0); box = boxOf(root, meshes); if (rigged) { const h = rest.max.y - rest.min.y, now = box.max.y - box.min.y; box.max.y = box.min.y + Math.max(h, now); } mixer.stopAllAction(); root.updateMatrixWorld(true);
  }
  const S = box.getSize(new THREE.Vector3()), raw = [S.x, S.y, S.z].map((v) => Math.max(v, 1e-6)); if (!raw.every(Number.isFinite)) fail('모델의 좌표가 올바르지 않습니다.');
  // 단위: 파일에 적힌 값을 쓰고, 말이 안 되는 크기면 10배 단위로 맞춘다
  let guess = false; const ref = () => (char ? raw[1] : Math.max(...raw)) * unit, fit = (lo, hi, a, b) => { if (ref() >= lo && ref() <= hi) return; guess = true; const f = [0.01, 0.1, 0.001, 10, 100, 1000, 1e-4].find((x) => ref() * x >= a && ref() * x <= b); unit *= f || (char ? 1.75 : 1) / ref(); };
  if (char) fit(0.3, 6, 0.8, 3.5); else if (ext === 'obj') fit(0.05, 12, 0.3, 12); else fit(0.02, 200, 0.1, 50);
  const meta = { v: 1, box: [...box.min.toArray(), ...box.max.toArray()], size: raw.map((v) => v * unit), char, guess, tris: Math.round(tris), meshes: [], geos: [], nodes: [], clips: [] };
  if (!acts.length) { // 움직이지 않는 모델: 전부 한 덩어리로 합친다
    say('형태를 합치는 중'); const N = meshes.reduce((s, m) => s + m.geometry.attributes.position.count, 0), pos = new Float32Array(N * 3), nor = new Float32Array(N * 3), ind = new Uint32Array(Math.round(tris) * 3); let v = 0, k = 0; const nm = new THREE.Matrix3();
    for (const m of meshes) {
      const g = m.geometry, n = g.attributes.position.count; if (!g.attributes.normal) g.computeVertexNormals(); const pa = g.attributes.position, na = g.attributes.normal, M = m.matrixWorld, flip = M.determinant() < 0; nm.getNormalMatrix(M); if (m.isSkinnedMesh) m.skeleton.update();
      for (let i = 0; i < n; i++) { P.fromBufferAttribute(pa, i); Q.fromBufferAttribute(na, i); if (m.isSkinnedMesh) { Q.multiplyScalar(0.01).add(P); m.applyBoneTransform(i, P); m.applyBoneTransform(i, Q); Q.sub(P); } P.applyMatrix4(M).toArray(pos, (v + i) * 3); Q.applyMatrix3(nm).normalize().toArray(nor, (v + i) * 3); }
      const c = g.index ? g.index.count : n; for (let i = 0; i + 2 < c; i += 3) { const a = [0, 1, 2].map((x) => v + (g.index ? g.index.getX(i + x) : i + x)); ind[k++] = a[0]; ind[k++] = a[flip ? 2 : 1]; ind[k++] = a[flip ? 1 : 2]; } v += n;
    } meta.geos.push({ p: put(pos), n: put(nor), i: put(ind.subarray(0, k)) }); meta.meshes.push({ g: 0 });
  } else {
    say('뼈대를 정리하는 중'); const list = all.filter((o) => used.has(o)), at = new Map(list.map((o, i) => [o, i])), gi = new Map();
    meta.nodes = list.map((o) => ({ p: at.get(o.parent) ?? -1, t: o.position.toArray(), r: o.quaternion.toArray(), s: o.scale.toArray() }));
    for (const m of meshes) {
      const g = m.geometry; if (!gi.has(g)) { if (!g.attributes.normal) g.computeVertexNormals(); const e = { p: put(floats(g.attributes.position, 3)), n: put(floats(g.attributes.normal, 3)) }; if (g.index) e.i = put(Uint32Array.from(g.index.array)); if (m.isSkinnedMesh) { const a = g.attributes.skinIndex, w = g.attributes.skinWeight, si = new Uint16Array(a.count * 4); for (let i = 0; i < a.count; i++) for (let k = 0; k < 4; k++) si[i * 4 + k] = a.getComponent(i, k); e.si = put(si); e.sw = put(floats(w, 4)); } gi.set(g, meta.geos.push(e) - 1); }
      const e = { g: gi.get(g), n: at.get(m) }; if (m.isSkinnedMesh) { e.b = m.skeleton.bones.map((b) => at.get(b) ?? 0); e.inv = put(Float32Array.from(m.skeleton.boneInverses.flatMap((x) => x.elements))); e.bind = m.bindMatrix.elements.slice(); } meta.meshes.push(e);
    }
    meta.clips = acts.map((a) => ({ name: a.name, dur: a.dur, hip: a.hip == null ? null : at.get(all[a.hip]), hip0: a.hip0, far: (a.far || 0) * unit, T: a.T.map((q) => ({ n: at.get(q.o), k: q.k, t: put(q.t), v: put(q.v), step: q.step || undefined })) }));
  }
  // 하나의 버퍼로 묶는다: [길이][JSON][배열들]
  say('저장할 형태로 묶는 중'); let o = 0; meta.arrays = arrays.map((a) => { const r = [a.constructor.name[0] === 'F' ? 'f' : a.BYTES_PER_ELEMENT === 2 ? 'h' : 'u', o, a.length]; o += Math.ceil(a.byteLength / 4) * 4; return r; });
  let js = new TextEncoder().encode(JSON.stringify(meta)); const jl = Math.ceil(js.length / 4) * 4, out = new Uint8Array(8 + jl + o); new DataView(out.buffer).setUint32(0, 0x314d5650, true); new DataView(out.buffer).setUint32(4, jl, true); out.fill(32, 8, 8 + jl); out.set(js, 8); js = null;
  arrays.forEach((a, i) => out.set(new Uint8Array(a.buffer, a.byteOffset, a.byteLength), 8 + jl + meta.arrays[i][1])); return out.buffer;
}
onmessage = async ({ data }) => {
  try {
    if (data.file) { file = data.file; ext = file.name.split('.').pop().toLowerCase(); if (ext === 'gltf') ext = 'glb'; buf = await file.arrayBuffer(); postMessage({ info: { ...{ fbx: inspectFBX, glb: inspectGLTF, obj: inspectOBJ }[ext](buf), bytes: file.size } }); }
    else if (data.go) { const say = (step) => postMessage({ step }); say('파일을 푸는 중'); const r = await load(); buf = null; const out = extract(r, say); postMessage({ done: out }, [out]); }
  } catch (e) { postMessage({ error: e.known ? e.message : /Allocation|memory|Array buffer|Invalid typed array/i.test(e.message) ? '메모리가 부족해 읽지 못했습니다. 폴리곤을 줄여 다시 내보내세요.' : `파일을 읽지 못했습니다. (${String(e.message).slice(0, 160)})` }); }
};
