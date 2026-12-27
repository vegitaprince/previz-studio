// AI 결과(JSON) ↔ 프로젝트 변환. Claude, GPT, Gemini, Claude Code 대화창이 모두 같은 형식을 쓴다.
import { _t, te } from './i18n.js';
import { app, commit, setT, emit, selection } from './state.js';
import { MOODS } from './lines.js';
import { markBase } from './hand.js';
import { isPerson, POSES, poseAt, flowSlope, FLOW, TYPES, PSR, val, newProject, newCamera, addObject, addCut, ripple, byId, setKey, uniqueName, nextCamName, recolorAll, syncColors, inheritColors, mates, subject, P, clamp, folderOf, layout, uid } from './model.js';

const AX = { pos: ['pos.x', 'pos.y', 'pos.z'], rot: ['rot.h', 'rot.p', 'rot.b'], size: ['scl.x', 'scl.y', 'scl.z'], head: ['head.h', 'head.p'], frame: ['frame.x', 'frame.y'], focal: ['focal'], handheld: ['hh.amount'] };
const n = (v) => (Number.isFinite(+v) ? +v : null);
const r3 = (v) => +(+v).toFixed(3);
function setBase(e, ch, v) { [].concat(v).forEach((x, i) => { const k = AX[ch][i]; if (k && n(x) != null) { e.p[k] = clamp(n(x), P[k].min ?? -1e9, P[k].max ?? 1e9); delete e.tracks[k]; } }); }
function setAnim(e, anim, chans) {
  if (!Array.isArray(anim) || !anim.length) return;
  for (const ch of chans) {
    const ks = anim.filter((a) => a[ch] != null && n(a.t) != null); if (!ks.length) continue;
    AX[ch].forEach((k, i) => {
      const vs = ks.map((a) => ({ t: Math.max(0, n(a.t)), v: n([].concat(a[ch])[i]), m: ['linear', 'step', 'auto', 'real'].includes(a.ease) ? a.ease : e.kind === 'camera' || n(a.flow) != null ? 'real' : 'auto', f: a.flow == null || n(a.flow) == null ? null : clamp(n(a.flow), 0, 3) })).filter((q) => q.v != null); if (!vs.length) return;
      delete e.tracks[k]; e.p[k] = vs[0].v; if (vs.length > 1 && vs.some((q) => Math.abs(q.v - vs[0].v) > 1e-5)) for (const q of vs) setKey(e, k, q.t, clamp(q.v, P[k].min ?? -1e9, P[k].max ?? 1e9), q.m, q.m === 'real' ? q.f : null);
    });
  }
}
function setPoses(o, anim) {
  const ks = (Array.isArray(anim) ? anim : []).filter((a) => a && POSES.includes(a.pose) && n(a.t) != null).map((a) => ({ t: Math.max(0, n(a.t)), v: POSES.indexOf(a.pose) })).sort((a, b) => a.t - b.t); if (!ks.length) return;
  const base = POSES.indexOf(poseAt(o, 0)); if (ks[0].t > 0.02 && ks[0].v !== base) ks.unshift({ t: 0, v: base }); delete o.tracks.pose; delete o.p.pose; o.pose = POSES[ks[0].v];
  let last = null; const use = ks.filter((k) => { const go = k.v !== last; last = k.v; return go; }); if (use.length > 1) for (const k of use) setKey(o, 'pose', k.t, k.v);
}
const find = (list, ref) => ref && (list.find((o) => o.id === ref) || list.find((o) => o.name === ref));
function rigGroup(e, src, map) { if (src && typeof src === 'object') for (const k in map) if (n(src[k]) != null) setBaseRaw(e, map[k], n(src[k])); }
function setBaseRaw(e, k, v) { e.p[k] = clamp(v, P[k].min ?? -1e9, P[k].max ?? 1e9); delete e.tracks[k]; }

// restage: 배경·오브젝트 구성은 그대로 두고 카메라와 컷, 움직임만 새로 만든다
// only: 여기 적힌 id 만 고칠 수 있다 (선택한 것만 고치기)
function guard(d, { restage, only }) {
  const pr = app.project, r = { ...d };
  if (restage) {
    if (!d.cuts?.length) throw new Error(_t('응답에 컷이 없습니다.')); r.remove = [];
    r.objects = (d.objects || []).filter((s) => s && (find(pr.objects, s.id) || find(pr.objects, s.name))).map((s) => { const o = find(pr.objects, s.id) || find(pr.objects, s.name), k = { id: o.id, anim: s.anim?.map?.(({ size, ...a }) => (void size, a)) }; if (isPerson(o)) for (const q of ['pos', 'rot', 'head', 'pose', 'autoOrient', 'action']) if (s[q] != null) k[q] = s[q]; return k; });
    r.cuts = d.cuts.map((s) => ({ ...s, id: undefined })); r.order = undefined;
  }
  if (only) { const hit = (list, s) => { const o = s && (find(list, s.id) || find(list, s.name)); return o && only.includes(o.id); }; r.objects = (d.objects || []).filter((s) => hit(pr.objects, s)); r.cuts = (d.cuts || []).filter((s) => hit(pr.cameras, s)); r.remove = []; r.order = undefined; if (!r.objects.length && !r.cuts.length) throw new Error(_t('응답에 선택한 대상의 수정 내용이 없습니다.')); }
  return r;
}
export function applyOps(d, { replace = false, restage = false, only = null } = {}) {
  if (!d || typeof d !== 'object' || Array.isArray(d)) throw new Error(_t('JSON 형식이 올바르지 않습니다.'));
  if (replace && !d.objects?.length && !d.cuts?.length) throw new Error(_t('응답에 오브젝트나 컷이 없습니다.'));
  d = guard(d, { restage, only });
  const old = app.project, pr = replace ? { ...newProject(), name: old.name, fps: old.fps, ratio: old.ratio, quality: old.quality, width: old.width, height: old.height, colorMode: old.colorMode, mono: old.mono, sky: old.sky, floor: old.floor, grid: old.grid, shadows: old.shadows, filters: old.filters } : JSON.parse(JSON.stringify(old));
  const talk = restage && !d.cuts.some((c) => Array.isArray(c.lines)) ? layout(pr).flatMap((q) => (q.clip.lines || []).map((l) => ({ ...l, s: q.start + l.at }))) : []; // 다시 연출해도 대사는 같은 시간에 남긴다
  if (restage) { pr.cameras = []; pr.clips = []; }
  for (const ref of d.remove || []) {
    const o = find(pr.objects, ref), c = find(pr.cameras, ref);
    if (o) { pr.objects = pr.objects.filter((x) => x !== o); pr.cameras.forEach((k) => { if (k.target === o.id) k.target = null; }); }
    if (c) { pr.cameras = pr.cameras.filter((x) => x !== c); pr.clips = pr.clips.filter((k) => k.cam !== c.id); }
  }
  const fresh = [], painted = [], made = [];
  for (const s of d.objects || []) {
    if (!s || typeof s !== 'object') continue;
    let o = find(pr.objects, s.id) || find(pr.objects, s.name);
    if (!o) { o = addObject(pr, TYPES[s.type] && s.type !== 'model' ? s.type : 'box', { name: String(s.name || TYPES[s.type]?.label || _t('오브젝트')) }); if (!/^#[0-9a-f]{6}$/i.test(s.color || '')) fresh.push(o); } else if (s.name && s.name !== o.name) o.name = uniqueName(pr, String(s.name));
    if (/^#[0-9a-f]{6}$/i.test(s.color || '')) { o.color = s.color.toLowerCase(); painted.push(o); }
    if ('same' in s) made.push([o, s.same]);
    const chans = ['pos', 'rot', 'head', ...(o.type === 'person' ? [] : ['size'])]; for (const ch of chans) if (s[ch] != null) setBase(o, ch, s[ch]);
    if (o.type === 'person') { if (n(s.height)) o.height = clamp(n(s.height), 0.3, 6); if (POSES.includes(s.pose)) { o.pose = s.pose; delete o.p.pose; delete o.tracks.pose; } setPoses(o, s.anim); if (s.autoOrient != null) o.autoOrient = !!s.autoOrient; }
    if (o.model) { if (s.autoOrient != null) o.autoOrient = !!s.autoOrient; const a = s.action, m = o.model; if (a && typeof a === 'object') { const i = m.clips.findIndex((c) => c.name === a.name); if (i >= 0) m.clip = i; else if (a.name === null) m.clip = -1; if (n(a.start) != null) m.start = Math.max(0, n(a.start)); if (n(a.speed) > 0) m.speed = clamp(n(a.speed), 0.05, 10); if (a.loop != null) m.loop = !!a.loop; if (a.inPlace != null) m.still = !!a.inPlace; } }
    setAnim(o, s.anim, chans);
  }
  for (const s of d.cuts || []) {
    if (!s || typeof s !== 'object') continue;
    let c = find(pr.cameras, s.id) || find(pr.cameras, s.name), clip = c && pr.clips.find((k) => k.cam === c.id);
    if (!c) { c = newCamera(s.name ? uniqueName(pr, String(s.name)) : nextCamName(pr)); clip = null; }
    const had = !!clip && !replace && !restage; if (!clip) clip = addCut(pr, c, { dur: 3, srcIn: n(s.srcIn) });
    const time = () => { if (n(s.dur) > 0) clip.dur = Math.max(1 / pr.fps, Math.round(n(s.dur) * pr.fps) / pr.fps); if (n(s.srcIn) != null) clip.srcIn = Math.max(0, n(s.srcIn)); if (n(s.speed) > 0) clip.speed = clamp(n(s.speed), 0.05, 10); }; had && !d.cuts.some((q) => q && q !== s && (n(q.srcIn) != null || q.anim)) ? ripple(pr, clip, time) : time();
    for (const ch of ['pos', 'rot', 'focal', 'frame']) if (s[ch] != null) setBase(c, ch, s[ch]);
    if ('target' in s) c.target = find(pr.objects, s.target)?.id || null;
    if (n(s.aimHeight) != null && s.aimHeight !== null) c.aimHeight = n(s.aimHeight); if (s.follow != null) c.follow = !!s.follow;
    if ('aimSpring' in s) { c.aimSpring = !!s.aimSpring; rigGroup(c, s.aimSpring, { delay: 'aim.delay', freq: 'aim.freq', damp: 'aim.damp', dead: 'aim.dead' }); }
    if ('moveSpring' in s) { c.movSpring = !!s.moveSpring; rigGroup(c, s.moveSpring, { delay: 'mov.delay', freq: 'mov.freq', damp: 'mov.damp' }); }
    if ('handheld' in s) { if (!s.handheld) setBaseRaw(c, 'hh.amount', 0); else if (n(s.handheld) != null) setBaseRaw(c, 'hh.amount', n(s.handheld)); else rigGroup(c, s.handheld, Object.fromEntries(['amount', 'speed', 'tremor', 'breath', 'step', 'roll'].map((k) => [k, 'hh.' + k]))); }
    if (Array.isArray(s.lines)) clip.lines = s.lines.filter((l) => l && String(l.text || '').trim()).map((l) => ({ id: uid('l'), who: find(pr.objects, l.who)?.id || null, text: String(l.text).trim().slice(0, 600), at: Math.max(0, n(l.at) ?? 0), mood: MOODS[l.mood] ? l.mood : 'auto', rate: l.rate != null && n(l.rate) > 0 ? clamp(n(l.rate), 0.4, 2.5) : null }));
    setAnim(c, s.anim, ['pos', 'rot', 'focal', 'frame', 'handheld']);
  }
  const from = new Map(); for (const [o, ref] of made) { if (ref === null) { o.same = '-'; continue; } const q = find(pr.objects, ref); if (q && q !== o) o.same = q.id; else if (!q) from.set(o, find(old.objects, ref)); }
  for (const o of painted) mates(pr, o).forEach((x) => { x.color = o.color; });
  const plain = fresh.length ? inheritColors(old, pr, fresh, from) : []; if (plain.length) recolorAll(pr, { only: plain }); syncColors(pr); // 움직임과 카메라 대상이 정해진 뒤에 칠해야 배경과 주요 오브젝트가 갈린다
  if (Array.isArray(d.order)) { const ix = (k) => { const i = d.order.findIndex((q) => find(pr.cameras, q)?.id === k.cam); return i < 0 ? 1e6 : i; }; pr.clips = pr.clips.map((k, i) => [k, i]).sort((a, b) => ix(a[0]) - ix(b[0]) || a[1] - b[1]).map((q) => q[0]); }
  for (const { s, ...l } of talk) { const q = layout(pr).find((k) => s < k.end - 1e-6); if (q) (q.clip.lines ||= []).push({ ...l, at: s - q.start }); }
  if (!pr.clips.length) addCut(pr, newCamera(nextCamName(pr)), { srcIn: 0 });
  markBase(old, pr, app.doc.base); app.project = pr; app.playing = false; app.keySel.clear(); app.doc.project = pr; for (const id of [...app.sels]) if (!byId(pr, id)) app.sels.delete(id); if (!app.sels.has(app.sel)) app.sel = [...app.sels].at(-1) || null; if (!app.sels.has(app.camPin)) app.camPin = null; if (!pr.clips.some((c) => c.id === app.clipId)) app.clipId = pr.clips[0].id;
  commit(true); setT(replace || restage ? 0 : app.tab === 'cuts' ? app.editT : app.sceneT); emit('select'); return d.summary || '';
}

function animOf(e, chans) {
  const ts = new Set(); for (const ch of chans) for (const k of AX[ch]) (e.tracks[k] || []).forEach((q) => ts.add(r3(q.t))); if (!ts.size) return undefined;
  return [...ts].sort((a, b) => a - b).map((t) => { const o = { t }; for (const ch of chans) if (AX[ch].some((k) => e.tracks[k]?.some((q) => Math.abs(q.t - t) < 0.002))) { const v = AX[ch].map((k) => r3(val(e, k, t))); o[ch] = v.length > 1 ? v : v[0]; }
    let best = null; for (const k of chans.flatMap((ch) => AX[ch])) { const tr = e.tracks[k], i = tr ? tr.findIndex((q) => Math.abs(q.t - t) < 0.002) : -1; if (i < 0) continue; const s = Math.abs(flowSlope(tr, i)); if (!best || s > best.s) best = { tr, i, s, q: tr[i] }; } // 그 시각에 가장 크게 움직이는 축이 기준
    const { tr, i, q } = best, def = !i ? FLOW.a : i === tr.length - 1 ? FLOW.b : 1; let m = q.m, f = q.f ?? null; if (m === 'free') { m = 'real'; const s = flowSlope(tr, i), h = i < tr.length - 1 ? q.ry / (q.rx || 1) : q.ly / (q.lx || -1); f = Math.abs(s) < 1e-6 ? null : clamp(h / s, 0, 3); }
    if (m === 'real' && f != null && Math.abs(f - def) > 0.04) o.flow = r3(f); if (m !== (e.kind === 'camera' ? 'real' : 'auto') && o.flow == null) o.ease = m; return o; });
}
function personAnim(o) { // 자세 키를 같은 시각의 키에 합친다
  const L = animOf(o, ['pos', 'rot', 'head']) || []; for (const k of o.tracks.pose || []) { const t = r3(k.t), q = L.find((a) => Math.abs(a.t - t) < 0.002); if (q) q.pose = POSES[k.v]; else L.push({ t, pose: POSES[k.v] }); } return L.length ? L.sort((a, b) => a.t - b.t) : undefined;
}
export function exportOps(pr = app.project) {
  const g = (e, ch) => AX[ch].map((k) => r3(e.p[k]));
  return {
    fps: pr.fps, objects: pr.objects.map((o) => ({ id: o.id, name: o.name, type: o.type, group: folderOf(pr, o), color: o.color, ...(subject(pr, o) !== o ? { same: subject(pr, o).name } : {}), pos: g(o, 'pos'), rot: g(o, 'rot'), ...(o.type === 'person' ? { height: o.height, pose: poseAt(o, 0), autoOrient: o.autoOrient } : { size: g(o, 'size') }), ...(o.model ? { character: !!o.model.char, autoOrient: !!o.autoOrient, actions: o.model.clips.map((c) => ({ name: c.name, dur: r3(c.dur) })), action: { name: o.model.clips[o.model.clip]?.name ?? null, start: o.model.start, speed: o.model.speed, loop: o.model.loop, inPlace: o.model.still } } : {}), anim: o.type === 'person' ? personAnim(o) : animOf(o, ['pos', 'rot', 'size']) })),
    cuts: pr.clips.map((k) => { const c = byId(pr, k.cam); return { id: c.id, name: c.name, dur: r3(k.dur), srcIn: r3(k.srcIn), speed: k.speed, pos: g(c, 'pos'), rot: g(c, 'rot'), focal: c.p.focal, target: byId(pr, c.target)?.name || null, follow: c.follow, frame: g(c, 'frame'), aimSpring: c.aimSpring && { delay: c.p['aim.delay'], freq: c.p['aim.freq'], damp: c.p['aim.damp'] }, moveSpring: c.movSpring && { delay: c.p['mov.delay'], freq: c.p['mov.freq'], damp: c.p['mov.damp'] }, handheld: { amount: c.p['hh.amount'] }, ...(k.lines?.length ? { lines: k.lines.map((l) => ({ who: byId(pr, l.who)?.name || null, text: l.text, at: r3(l.at), mood: l.mood || 'auto', ...(l.rate ? { rate: l.rate } : {}) })) } : {}), anim: animOf(c, ['pos', 'rot', 'focal', 'frame', 'handheld']) }; }),
  };
}
export function parseJSON(text) {
  const s = String(text); for (let i = s.indexOf('{'); i >= 0; i = s.indexOf('{', i + 1)) { // 앞뒤에 말이 붙어도 첫 번째 완전한 객체를 찾는다
    let d = 0, q = false; for (let j = i; j < s.length; j++) { const c = s[j]; if (q) { if (c === '\\') j++; else if (c === '"') q = false; } else if (c === '"') q = true; else if (c === '{') d++; else if (c === '}' && --d === 0) { try { return JSON.parse(s.slice(i, j + 1)); } catch { break; } } }
  } throw new Error(_t('AI 응답에서 JSON을 찾지 못했습니다.'));
}
let spec = null;
export async function callAI({ provider, model, prompt, signal }) {
  const r = await fetch('/api/ai', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ provider, model, prompt }), signal }), j = await r.json();
  if (!r.ok) throw new Error(te(j.error) || _t('AI 호출 실패')); return j.text;
}
export const isBlank = (pr) => !pr.objects.length && pr.clips.length < 2 && !pr.clips.some((c) => c.lines?.length) && !pr.cameras.some((c) => Object.values(c.tracks).some((k) => k?.length));
// GPT는 요청에 나온 인물 일부를 가만히 두는 일이 있어 보내기 전에 스스로 확인하게 한다
const FULL = '\n## Before you answer, check\n- Count the people and moving things the request describes. EVERY one of them must exist and have an "anim" that performs its action for as long as the request implies, including people who are already in the scene but still. When someone chases, runs or walks, nobody involved may stand still.\n- Positions must stay consistent across cuts: a chaser stays behind the person being chased, along the same path and direction.\n- Always include "summary".\n';
// 요청을 보내고, 받은 결과를 적용하는 함수를 돌려준다 (그 사이 다른 탭으로 옮겨도 원래 탭에 적용하기 위해)
export async function askAI({ provider, model, scope, text, signal }) {
  spec ||= await (await fetch('AI_SPEC.md')).text(); const pr = app.project, picks = selection(); if (scope === 'edit' && isBlank(pr)) scope = 'new'; // 빈 씬이면 새로 만든다
  if (scope === 'sel' && !picks.length) throw new Error(_t('먼저 컷, 카메라, 오브젝트를 선택하세요.'));
  const how = {
    new: 'Create a completely NEW scene (objects, animation and cuts).', edit: 'EDIT the current scene. Return only what changes. Leave everything the user did not mention untouched. Two exceptions, ONLY when the user explicitly asks for them: (a) to throw the scene away and start over, add "replace": true at the top level and return the complete new scene; (b) to keep the set and objects but redo the whole direction (all cuts, cameras and movement), add "restage": true, keep every object with its id and return ALL cuts as new ones.',
    restage: 'RESTAGE the current scene. KEEP every object: do not add, remove, resize, recolor or rename objects, and do not move the static background. Design ALL cuts and cameras again from scratch ("cuts" replaces every existing cut), and give people and moving objects new positions and "anim" where the request needs it. Refer to objects by their given ids.',
    sel: `EDIT ONLY these ${picks.length} selected item(s), and apply the request to EVERY one of them: ${picks.map((e) => `"${e.name}" (id ${e.id}, ${e.kind === 'camera' ? 'cut' : 'object'})`).join(', ')}. Return an entry for each of them and nothing else.`,
  }[scope];
  const prompt = `${spec}\n\n## Task\n${how}\nOutput: ${pr.width}x${pr.height} (${pr.ratio}), ${pr.fps}fps. Do not use tools. Reply with the JSON object only.\n${scope === 'new' ? '' : `\n## Current scene\n${JSON.stringify(exportOps(pr))}\n`}\n## User request\n${text}\n${provider === 'codex' ? FULL : ''}`, only = scope === 'sel' ? picks.map((e) => e.id) : null;
  const ops = parseJSON(await callAI({ provider, model, prompt, signal })); if (scope === 'edit') { if (ops.replace === true) scope = 'new'; else if (ops.restage === true) scope = 'restage'; } const apply = () => applyOps(ops, { replace: scope === 'new', restage: scope === 'restage', only }) || _t('적용했습니다.'); apply.scope = scope; return apply;
}
void PSR;