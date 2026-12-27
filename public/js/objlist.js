// 오브젝트 목록: 인물·주요·배경·카메라를 Null 폴더로 자동 정리. 다른 폴더로 끌면 그 폴더에 고정된다
import { _t } from './i18n.js';
import { app, on, emit, commit, select, setEditT, setSceneT, mode } from './state.js';
import { TYPES, FOLDERS, folderOf, uniqueName, layout } from './model.js';
import { h, ib, menu, store, toast, $ } from './ui.js';
import { icon } from './icons.js';

const L = $('#objs'), shut = new Set(store.get('folders', ['bg'])); let anchor = null, order = [];
export function buildList() {
  const pr = app.project, G = Object.fromEntries(Object.keys(FOLDERS).map((k) => [k, []])); for (const e of [...pr.objects, ...pr.cameras]) G[folderOf(pr, e)].push(e); order = []; const keep = L.scrollTop;
  const kids = []; for (const k in FOLDERS) {
    const es = G[k]; if (!es.length) continue; const closed = shut.has(k), vis = es.some((e) => e.visible !== false), all = es.every((e) => app.sels.has(e.id));
    const hd = h('div', { className: 'fold' + (all ? ' sel' : ''), onclick: (v) => { if (v.target.closest('button')) return; anchor = null; select(es.map((e) => e.id), 'many', { pin: k === 'camera' }); }, ondblclick: () => toggle(k) }, ib(closed ? 'right' : 'down', closed ? _t('펼치기') : _t('접기'), () => toggle(k), { size: 14 }), icon('null', 15), h('b', {}, FOLDERS[k]), h('small', { className: 'nums' }, String(es.length)), k !== 'camera' && ib(vis ? 'eye' : 'eyeoff', vis ? _t('폴더 전체 숨기기') : _t('폴더 전체 보이기'), () => { es.forEach((e) => (e.visible = !vis)); commit(true); }, { size: 15 }), k === 'camera' && h('i', { className: 'noeye' }));
    if (k !== 'camera') { hd.ondragover = (v) => { if (dragId) { v.preventDefault(); hd.classList.add('over'); } }; hd.ondragleave = () => hd.classList.remove('over'); hd.ondrop = (v) => { v.preventDefault(); const ids = app.sels.has(dragId) ? app.sels : new Set([dragId]); pr.objects.forEach((o) => { if (ids.has(o.id)) o.folder = k; }); commit(true); }; }
    kids.push(hd); if (!closed) for (const e of es) { order.push(e.id); kids.push(item(e, k)); }
  } L.replaceChildren(...(kids.length ? kids : [h('p', { className: 'note' }, _t('오브젝트가 없습니다.'))])); L.scrollTop = keep;
}
let dragId = null;
function toggle(k) { shut.has(k) ? shut.delete(k) : shut.add(k); store.set('folders', [...shut]); buildList(); }
function item(e, k) {
  const cam = e.kind === 'camera', nm = h('b', {}, e.name), act = cam && app.project.clips.some((c) => c.cam === e.id && c.id === app.clipId), keyed = Object.values(e.tracks).some((t) => t.length > 1);
  const r = h('div', { className: 'obj' + (app.sels.has(e.id) ? ' sel' : '') + (act ? ' act' : ''), draggable: !cam, onclick: (v) => {
    if (v.shiftKey && anchor && order.includes(anchor)) { const a = order.indexOf(anchor), b = order.indexOf(e.id); select(order.slice(Math.min(a, b), Math.max(a, b) + 1), 'many', { pin: true }); return; }
    anchor = e.id; if (v.ctrlKey || v.metaKey) { select(e.id, 'toggle', { pin: true }); return; } if (cam && app.sels.size === 1 && app.sels.has(e.id)) { select(null); return; } select(e.id, 'set', { pin: true });
    if (cam) { const q = layout(app.project).find((x) => x.clip.cam === e.id); if (q && q.clip.id !== app.clipId) { app.clipId = q.clip.id; mode() === 'edit' ? setEditT(q.start) : setSceneT(q.clip.srcIn); } }
  }, ondblclick: () => rename(e, nm), oncontextmenu: (v) => { v.preventDefault(); if (!app.sels.has(e.id)) select(e.id, 'set', { pin: true }); menu({ x: v.clientX, y: v.clientY }, [{ t: _t('이름 바꾸기'), ic: 'edit', fn: () => { const i = [...L.querySelectorAll('.obj')].find((q) => q._id === e.id); if (i) rename(e, i.querySelector('b')); } }, { t: _t('화면에 맞춰 보기'), ic: 'fit', k: 'S', fn: () => emit('frame', e.id) }, { t: _t('삭제'), ic: 'trash', k: 'Delete', fn: () => emit('remove') }, ...(cam ? [] : ['-', _t('폴더 옮기기'), ...Object.entries(FOLDERS).filter(([q]) => q !== 'camera').map(([q, n]) => ({ t: n, ic: q === k ? 'check' : 'null', fn: () => { app.project.objects.forEach((o) => { if (app.sels.has(o.id)) o.folder = q; }); commit(true); } })), { t: _t('자동 분류로 되돌리기'), ic: 'reset', off: !e.folder, fn: () => { app.project.objects.forEach((o) => { if (app.sels.has(o.id)) delete o.folder; }); commit(true); } }])]); } },
  h('i', { className: 'twig' }), cam ? icon('camera', 15) : h('i', { className: 'dot', style: `background:${e.color}` }), nm, keyed && h('span', { className: 'kmark', tip: _t('애니메이션 있음') }), app.camPin === e.id && icon('pin', 13), h('small', {}, cam ? '' : TYPES[e.type].label), !cam && ib(e.visible ? 'eye' : 'eyeoff', e.visible ? _t('숨기기') : _t('보이기'), (v) => { v.stopPropagation(); const on = !e.visible; (app.sels.has(e.id) ? app.project.objects.filter((o) => app.sels.has(o.id)) : [e]).forEach((o) => (o.visible = on)); commit(true); }, { size: 15 }));
  r._id = e.id; r.ondragstart = (v) => { dragId = e.id; v.dataTransfer.effectAllowed = 'move'; v.dataTransfer.setData('text/plain', e.name); }; r.ondragend = () => { dragId = null; }; return r;
}
function rename(e, nm) { const i = h('input', { value: e.name, 'aria-label': _t('이름') }); nm.replaceWith(i); i.focus(); i.select(); let done = false; i.onclick = i.ondblclick = (v) => v.stopPropagation(); i.onkeydown = (v) => { if (v.key === 'Enter') i.blur(); if (v.key === 'Escape') { done = true; buildList(); } }; i.onblur = () => { if (done) return; done = true; const v = i.value.trim(); if (v && v !== e.name) { e.name = '\u0000'; e.name = uniqueName(app.project, v); } commit(true); }; }
let last = null; on('time', () => { if (app.clipId !== last) { last = app.clipId; if (!app.playing) buildList(); else L.querySelectorAll('.obj').forEach((r) => r.classList.toggle('act', app.project.clips.some((c) => c.id === last && c.cam === r._id))); } });
on('struct', buildList); on('select', buildList); void toast;
