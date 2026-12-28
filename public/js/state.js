// 앱 상태: 프로젝트 탭(문서), 시간, 선택, 실행 취소
import { _t } from './i18n.js';
import { newProject, newFilters, byId, clipAt, layout, totalDur, clipOut, sceneEnd, clamp, setKey, P, PSR, newCamera, addCut, uid, migrate, syncColors, MONO } from './model.js';
import { handCams } from './hand.js';

export const app = {
  project: newProject(), sel: null, sels: new Set(), camPin: null, tool: 'move', tab: 'cuts', trimMode: 'trim', trimHeld: null, lineSel: null, objKeys: false, moveAll: true, moveHeld: false, // objKeys: 컷 길이에 오브젝트 키도 맞춤, moveAll: 끌면 키 전체 이동(기본), 끄면 지금 프레임에 키 생성 (moveHeld = Shift 로 잠깐)
  editT: 0, sceneT: 0, playing: false, loop: true, autokey: false,
  rev: 1, dirty: true, bypassRig: false, showRig: true, hover: 'view',
  keySel: new Set(), docs: [], doc: null,
};
const subs = {};
export const on = (ev, fn) => ((subs[ev] ||= []).push(fn));
export const emit = (ev, a) => { (subs[ev] || []).forEach((f) => f(a)); app.dirty = true; };

export const snap = (t) => Math.round(t * app.project.fps) / app.project.fps;
export const mode = () => (app.tab === 'cuts' ? 'edit' : 'scene');
export const activeClip = () => {
  const pr = app.project;
  if (mode() === 'edit') return clipAt(pr, app.editT);
  const c = pr.clips.findIndex((x) => x.id === app.clipId);
  if (c < 0) return clipAt(pr, app.editT);
  let s = 0; for (let i = 0; i < c; i++) s += pr.clips[i].dur;
  return { clip: pr.clips[c], start: s, end: s + pr.clips[c].dur, i: c };
};
export function activeCam() { const a = activeClip(); return (a && byId(app.project, a.clip.cam)) || app.project.cameras[0] || null; }
let handAt = null; export const handNow = () => { const d = app.doc; if (!handAt || handAt.rev !== app.rev || handAt.pr !== app.project || handAt.base !== d?.base) handAt = { rev: app.rev, pr: app.project, base: d?.base, map: handCams(app.project, d?.base) }; return handAt.map; }; // 손으로 고친 카메라
export const selected = () => byId(app.project, app.sel);
export const selection = () => [...app.sels].map((id) => byId(app.project, id)).filter(Boolean);
export const selClips = () => app.project.clips.filter((c) => app.sels.has(c.cam));
// 카메라 속성 창에 띄울 카메라: 목록에서 고른 것이 있으면 그것, 없으면 재생 위치의 카메라
export const panelCam = () => (app.camPin && app.sels.has(app.camPin) && byId(app.project, app.camPin)) || activeCam();

export function setEditT(t, quiet) {
  app.editT = clamp(t, 0, Math.max(0, totalDur(app.project)));
  const a = clipAt(app.project, app.editT);
  if (a) { app.clipId = a.clip.id; app.sceneT = a.clip.srcIn + (app.editT - a.start) * a.clip.speed; }
  emit('time', quiet);
}
export function setSceneT(t, quiet) {
  app.sceneT = Math.max(0, t);
  const a = activeClip();
  if (a) { const e = a.start + (t - a.clip.srcIn) / a.clip.speed; if (e >= a.start && e < a.end) app.editT = e; }
  emit('time', quiet);
}
export const setT = (t, q) => (mode() === 'edit' ? setEditT(t, q) : setSceneT(t, q));
export const curT = () => (mode() === 'edit' ? app.editT : app.sceneT);
export function range() { // 재생 범위
  if (mode() === 'edit') return [0, totalDur(app.project)];
  const a = activeClip(); return a ? [a.clip.srcIn, clipOut(a.clip)] : [0, sceneEnd(app.project)];
}
// 선택. how: 'set'(하나만) | 'toggle'(Ctrl) | 'many'(ids 배열).  pin: 카메라 속성 창에 고정
export function select(id, how = 'set', { pin = false } = {}) {
  const before = [...app.sels].join() + app.sel;
  if (how === 'many') { app.sels = new Set(id); app.sel = id.at(-1) || null; } else if (how === 'toggle' && id) { if (app.sels.has(id)) { app.sels.delete(id); app.sel = [...app.sels].at(-1) || null; } else { app.sels.add(id); app.sel = id; } } else { app.sels = new Set(id ? [id] : []); app.sel = id || null; }
  if (pin && byId(app.project, app.sel)?.kind === 'camera') app.camPin = app.sel; else if (!app.sels.has(app.camPin)) app.camPin = null;
  if (before !== [...app.sels].join() + app.sel) app.keySel.clear(); emit('select');
}
function cleanSel() { for (const id of [...app.sels]) if (!byId(app.project, id)) app.sels.delete(id); if (!app.sels.has(app.sel)) app.sel = [...app.sels].at(-1) || null; if (!app.sels.has(app.camPin)) app.camPin = null; }
export function touch() { app.rev++; emit('change'); }

// ── 실행 취소 (탭마다 따로, 100단계 또는 24MB까지) ──
export function commit(struct = false) {
  const tint = () => app.project.objects.map((o) => o.color).join(), was = tint(); syncColors(app.project); if (tint() !== was) struct = true; // 손으로 고쳐 같은 인물이 된 것도 바로 한 색으로
  const d = app.doc, s = JSON.stringify(app.project);
  if (s !== d.hist[d.hi]) {
    d.hist.length = d.hi + 1; d.hist.push(s); let size = 0, keep = 0; for (let i = d.hist.length - 1; i >= 0 && keep < 100; i--) { size += d.hist[i].length * 2; if (size > 24e6 && keep > 1) break; keep++; }
    d.hist.splice(0, d.hist.length - keep); d.hi = d.hist.length - 1; d.dirty = s !== d.saved; emit('saved');
  }
  app.rev++; emit(struct ? 'struct' : 'change');
}
function restore() { const d = app.doc; app.project = d.project = JSON.parse(d.hist[d.hi]); d.dirty = d.hist[d.hi] !== d.saved; app.keySel.clear(); cleanSel(); app.rev++; setT(curT()); emit('struct'); emit('saved'); }
export function undo() { const d = app.doc; if (d.hi > 0) { d.hi--; restore(); } }
export function redo() { const d = app.doc; if (d.hi < d.hist.length - 1) { d.hi++; restore(); } }

function normalize(p) {
  const n = { ...newProject(), version: 1, ...p }; n.filters = { ...newFilters(), ...p.filters }; migrate(n); syncColors(n); if (!n.objects.length && n.mono?.join() === '196,232') n.mono = [...MONO]; // 빈 씬은 새 기본 밝기로
  if (!n.cameras.length || !n.clips.length) { const c = n.cameras[0] || newCamera(_t('컷 1')); addCut(n, c, { srcIn: 0 }); } return n;
}
// 현재 탭의 내용을 통째로 바꾼다 (실행 취소 가능)
export function replaceProject(p) { app.project = app.doc.project = normalize(p); app.playing = false; app.keySel.clear(); cleanSel(); if (!app.project.clips.some((c) => c.id === app.clipId)) app.clipId = app.project.clips[0].id; commit(true); setT(curT()); }

// ── 프로젝트 탭 ──
export function openDoc(p, over = {}) {
  const project = normalize(p), s = JSON.stringify(project);
  const d = { id: uid('d'), project, hist: [s], hi: 0, path: null, saved: s, dirty: false, ai: { prompt: null, hist: [], cur: null }, ui: {}, ...over }; if (d.dirty) d.saved = null;
  app.docs.push(d); return d;
}
export function showDoc(d) {
  if (app.doc && app.doc !== d) { app.doc.ui = { ...app.doc.ui, sels: [...app.sels], sel: app.sel, camPin: app.camPin, editT: app.editT, clipId: app.clipId }; emit('docleave', app.doc); }
  app.doc = d; app.project = d.project; app.playing = false; app.keySel.clear(); const u = d.ui || {};
  app.sels = new Set(u.sels || []); app.sel = u.sel || null; app.camPin = u.camPin || null; cleanSel(); app.clipId = u.clipId || app.project.clips[0]?.id; app.rev++;
  setEditT(u.editT || 0); emit('doc', d); emit('struct'); emit('select'); emit('saved');
}
export function closeDoc(d) { const i = app.docs.indexOf(d); app.docs.splice(i, 1); if (app.doc === d) { if (!app.docs.length) openDoc({}); app.doc = null; showDoc(app.docs[Math.min(i, app.docs.length - 1)]); } else emit('saved'); }

// ── 파라미터 쓰기: 키가 있거나 자동 키가 켜져 있으면 현재 시간에 키 ──
export function setParam(e, path, v) {
  const d = P[path]; if (d) v = clamp(v, d.min ?? -1e9, d.max ?? 1e9);
  if (e.tracks[path]?.length || app.autokey) setKey(e, path, snap(app.sceneT), v); else e.p[path] = v;
}
export function setVec(e, prefix, v) { // {x,y,z} 또는 {h,p,b}. 한 축에 키가 있으면 전부 키
  const keyed = app.autokey || Object.keys(v).some((a) => e.tracks[prefix + a]?.length);
  for (const a in v) { const k = prefix + a; if (keyed) setKey(e, k, snap(app.sceneT), v[a]); else e.p[k] = v[a]; }
}
// 키를 더하지 않고 속성의 키 전체를 같은 만큼 옮기거나 같은 비율로 키운다. 움직임의 모양은 그대로다
export const wholeMove = () => app.moveAll || app.moveHeld;
export function offsetAll(e, path, d) { const tr = e.tracks[path]; if (tr?.length) for (const k of tr) k.v += d; else e.p[path] = (e.p[path] ?? P[path]?.d ?? 0) + d; }
export function scaleAll(e, path, r) { const tr = e.tracks[path]; if (tr?.length) for (const k of tr) { k.v *= r; k.ly *= r; k.ry *= r; } else e.p[path] = (e.p[path] ?? 1) * r; }
export function recordKey(e, val) {
  const paths = [...PSR, ...(e.kind === 'camera' ? ['focal'] : []), ...Object.keys(e.tracks).filter((k) => !PSR.includes(k) && k !== 'focal')];
  const t = snap(app.sceneT); for (const k of paths) setKey(e, k, t, val(e, k, app.sceneT));
}
void layout;
