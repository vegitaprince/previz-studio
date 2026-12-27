// 3D 파일 불러오기 창: 먼저 무게를 재고, 무거우면 물어보고, 정해진 시간을 넘기면 스스로 그만둔다
import { _t, te, LANG } from './i18n.js';
import { app } from './state.js';
import { h, dialog, closeDialog, ask, $ } from './ui.js';
import * as MD from './models.js';

export const LIMIT = { sec: 20, warn: 300e3, scene: 1e6, max: 5e6, warnBytes: 120e6, maxBytes: 500e6 }; // 삼각형 수와 파일 크기 기준
export const EXT = ['fbx', 'glb', 'gltf', 'obj'];
const man = (n) => (LANG === 'en' ? (n >= 1e6 ? `${(n / 1e6).toFixed(1)}M` : n >= 1000 ? `${Math.round(n / 1000)}K` : String(n)) : n >= 1e4 ? _t`${Math.round(n / 1e4).toLocaleString()}만` : Math.round(n / 1000) >= 1 ? _t`${Math.round(n / 1000)}천` : String(n)), mb = (b) => (b >= 1e6 ? `${Math.round(b / 1e6)}MB` : `${Math.max(1, Math.round(b / 1e3))}KB`);
const stop = (m, cancel = false) => Object.assign(new Error(m), { cancel });
export const sceneTris = () => app.project.objects.reduce((s, o) => s + (o.model?.tris || 0), 0);
export function heavy({ tris, bytes }, now = 0) { // 경고할 이유. 없으면 빈 배열
  const r = []; if (tris > LIMIT.warn) r.push(_t`폴리곤이 약 ${man(tris)} 개입니다. 프리비즈에는 ${man(LIMIT.warn)} 개 이하를 권합니다.`); if (bytes > LIMIT.warnBytes) r.push(_t`파일이 ${mb(bytes)}로 큽니다.`); if (now && tris + now > LIMIT.scene) r.push(_t`이미 불러온 모델까지 합치면 약 ${man(tris + now)} 개가 됩니다.`); return r;
}
const warn = (name, why, text) => ask(_t('무거운 모델입니다'), [h('b', {}, name), ...why.map((t) => h('span', { className: 'why' }, t)), h('span', { className: 'why' }, text)], _t('그래도 불러오기'));

// 파일 하나 → { file, meta, name }. 취소하거나 시간이 넘으면 오류를 던진다
export async function readModel(file, limit = LIMIT.sec) {
  const ext = file.name.split('.').pop().toLowerCase(), base = file.name.replace(/\.[^.]+$/, ''); if (!EXT.includes(ext)) throw stop(ext === 'c4d' || ext === 'blend' || ext === 'max' || ext === 'ma' || ext === 'mb' ? _t`.${ext} 파일은 바로 읽을 수 없습니다. FBX나 GLB로 내보내세요.` : _t`FBX, GLB, OBJ 파일만 불러올 수 있습니다.`);
  if (file.size > LIMIT.maxBytes) throw stop(_t`파일이 ${mb(file.size)}입니다. 앱이 멈출 수 있어 ${mb(LIMIT.maxBytes)}까지만 불러옵니다.`);
  const W = new Worker('/js/import.worker.js', { type: 'module' }), t0 = performance.now(), abort = new AbortController(); let off = null, tick = 0, used = 0; // used: 지금까지 쓴 시간. 묻는 창을 띄운 동안은 세지 않는다
  const step = h('span', {}, _t('파일을 확인하는 중')), time = h('span', { className: 'nums' }), bar = h('i');
  const show = () => { const D = dialog(_t('모델 불러오는 중'), h('p', {}, h('b', {}, file.name), ` (${mb(file.size)})`), h('div', { className: 'pbar' }, bar), h('p', { className: 'note pline' }, step, time), h('div', { className: 'btns end' }, h('button', { onclick: closeDialog }, _t('취소')))); D.onclose = () => D.open || off?.(stop(_t('불러오기를 취소했습니다.'), true)); };
  const run = (msg, want) => new Promise((ok, no) => { // 답이 올 때까지, 취소하거나, 시간이 넘을 때까지
    const s = performance.now() - used * 1000, end = (f, v) => { clearInterval(tick); used = (performance.now() - s) / 1000; off = null; f(v); }, left = () => { const e = (performance.now() - s) / 1000; bar.style.width = Math.min(100, e / limit * 100) + '%'; time.textContent = _t`${Math.floor(e)}초 / 최대 ${limit}초`; if (e >= limit) end(no, stop(_t`${limit}초가 넘어 불러오기를 그만두었습니다. 폴리곤을 줄이거나 필요한 부분만 내보내 다시 시도하세요.`)); };
    off = (e) => end(no, e); tick = setInterval(left, 200); left();
    W.onmessage = ({ data }) => { if (data.step) step.textContent = te(data.step); else if (data.error) end(no, stop(te(data.error))); else if (data[want]) end(ok, data[want]); }; W.onerror = (e) => { e.preventDefault(); end(no, stop(e.message ? _t('파일을 읽다가 문제가 생겼습니다. ') + e.message : _t('불러오기 기능을 시작하지 못했습니다. 앱 서버를 껐다가 다시 켜 주세요.'))); }; msg();
  });
  try {
    show(); const info = await run(() => W.postMessage({ file }), 'info'), now = sceneTris(), why = heavy(info, now);
    if (info.tris > LIMIT.max) throw stop(_t`폴리곤이 약 ${man(info.tris)} 개입니다. 앱이 멈출 수 있어 ${man(LIMIT.max)} 개까지만 불러옵니다. 폴리곤을 줄여 다시 내보내세요.`);
    if (why.length) { if (!(await warn(file.name, why, _t`재생과 영상 출력이 느려질 수 있습니다. 불러오기가 ${limit}초를 넘으면 자동으로 그만둡니다.`))) throw stop(_t('불러오기를 취소했습니다.'), true); show(); }
    const buf = await run(() => W.postMessage({ go: true }), 'done'), real = MD.unpack(buf);
    if (real.tris > LIMIT.max) throw stop(_t`폴리곤이 약 ${man(real.tris)} 개라 불러오지 않았습니다. 폴리곤을 줄여 다시 내보내세요.`); const w2 = why.length ? [] : heavy({ tris: real.tris, bytes: 0 }, now);
    if (w2.length) { if (!(await warn(file.name, w2, _t('재생과 영상 출력이 느려질 수 있습니다.')))) throw stop(_t('불러오기를 취소했습니다.'), true); show(); }
    step.textContent = _t('저장하는 중'); const r = await run(() => fetch('/api/model', { method: 'PUT', body: buf, signal: abort.signal }).then((q) => q.json()).then((j) => W.onmessage({ data: j.file ? { saved: j.file } : { error: j.error || _t('저장하지 못했습니다.') } })).catch((e) => W.onmessage?.({ data: { error: _t('저장하지 못했습니다. ') + e.message } })), 'saved');
    if (!MD.get(r)) MD.put(r, buf); return { file: r, meta: MD.get(r), name: base, src: file.name, seconds: (performance.now() - t0) / 1000 };
  } finally { clearInterval(tick); abort.abort(); W.terminate(); const D = $('#dlg'); D.onclose = null; if (D.open) D.close(); }
}
// 오브젝트에 넣을 값
export function modelProps({ file, meta, name, src }) {
  const vague = /mixamo|^take\b|^armature$|^anim|^scene$|^\d*$|^unreal/i, clips = meta.clips.map((c, i) => { const n = c.name.split('|').pop().trim(); return { name: vague.test(n) ? (meta.clips.length > 1 ? _t`동작 ${i + 1}` : name) : te(n), dur: c.dur, far: c.far || 0 }; });
  return { file, src, tris: meta.tris, char: meta.char, clips, clip: clips.length ? 0 : -1, start: 0, speed: 1, loop: true, still: clips.some((c) => c.far > 0.3) };
}
