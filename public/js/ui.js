// 공통 UI 부품: 요소 생성, 아이콘 버튼, 설명 풍선, 드래그 숫자칸, 메뉴, 대화상자, 창 크기 조절
import { helpFor, helping } from './help.js';
import { _t } from './i18n.js';
import { icon } from './icons.js';
import { app } from './state.js';
import { clamp, tc, tcParse } from './model.js';

export const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
export const h = (tag, a = {}, ...kids) => { const e = document.createElement(tag); for (const k in a) { if (a[k] === undefined) continue; if (k.startsWith('on')) e[k] = a[k]; else if (k === 'tip') tip(e, a[k]); else if (k in e && k !== 'list') e[k] = a[k]; else e.setAttribute(k, a[k]); } e.append(...kids.flat().filter((x) => x != null && x !== false)); return e; };
export const fmt = (v) => String(+(+v).toFixed(3));
export const store = { get: (k, d) => { try { const v = localStorage.getItem('previz.' + k); return v == null ? d : JSON.parse(v); } catch { return d; } }, set: (k, v) => { try { localStorage.setItem('previz.' + k, JSON.stringify(v)); } catch { /* 저장 불가 */ } } };

// ── 설명 풍선: "설명|단축키" ──
export function tip(e, text) { e.dataset.tip = text; if (!e.textContent.trim()) e.setAttribute('aria-label', text.split('|')[0]); return e; }
const tipEl = h('div', { id: 'tip', role: 'tooltip', hidden: true }); document.body.append(tipEl); let tipT = 0, tipFor = null, tipLast = 0;
export function hideTip() { clearTimeout(tipT); if (!tipEl.hidden) tipLast = performance.now(); tipEl.hidden = true; tipFor = null; }
const KEY = /^([A-Z?]|F\d+|Delete|(Ctrl|Shift|Alt|Cmd|Option)(\+\w+)+)$/; // 도움말에서는 단축키만 덧붙인다. 나머지 요령은 설명 글에 있다
function showTip(e, y) {
  const [a, b] = (e.dataset.tip || '').split('|'), H = helpFor(e), rich = e.tipBody?.(); tipEl.className = (rich || H ? 'rich' : '') + (H ? ' more' : ''); ($('#dlg').open ? $('#dlg') : document.body).append(tipEl);
  tipEl.replaceChildren(...(H ? [...(rich || [h('b', {}, H.title, KEY.test(b) ? h('kbd', {}, b) : null)]), h('p', {}, H.body)] : rich || [a, ...(b ? [h('kbd', {}, b)] : [])])); tipEl.hidden = false; const r = e.getBoundingClientRect(), t = tipEl.getBoundingClientRect();
  tipEl.style.left = clamp(r.left + r.width / 2 - t.width / 2, 6, innerWidth - t.width - 6) + 'px'; const tall = H && y != null && r.height > 200, lo = tall ? y + 11 : r.bottom, hi = tall ? y - 11 : r.top; tipEl.style.top = Math.max(6, lo + t.height + 10 > innerHeight ? hi - t.height - 7 : lo + 7) + 'px';
}
const tipAt = (t) => helpFor(t)?.el || t.closest?.('[data-tip]');
document.addEventListener('pointerover', (v) => { const e = tipAt(v.target); if (e === tipFor) return; hideTip(); if (!e || v.buttons) return; tipFor = e; tipT = setTimeout(() => e.isConnected && showTip(e, v.clientY), performance.now() - tipLast < 300 ? 40 : 380); });
document.addEventListener('focusin', (v) => { const e = v.target.matches?.(':focus-visible') && tipAt(v.target); if (e && (e === v.target || helping())) { tipFor = e; showTip(e); } }); document.addEventListener('focusout', hideTip); document.addEventListener('pointerdown', hideTip, true);

export const ib = (ic, t, fn, a = {}) => h('button', { type: 'button', className: 'ib' + (a.on ? ' on' : '') + (a.cls ? ' ' + a.cls : ''), tip: t, onclick: fn, ...(a.d || {}) }, icon(ic, a.size), a.label ? h('span', {}, a.label) : null);
export const sel = (opts, v, fn, t) => { const s = h('select', t ? { tip: t } : {}, (Array.isArray(opts) ? opts : Object.entries(opts)).map(([k, n]) => h('option', { value: k }, n))); s.value = v ?? ''; s.onchange = () => { fn(s.value); s.blur(); }; return s; };
export const row = (l, ...c) => h('div', { className: 'row' }, h('span', { className: 'lb' }, l), h('div', { className: 'ctl' }, ...c));
export const chk = (l, v, fn) => { const c = h('input', { type: 'checkbox', checked: !!v }); c.onchange = () => fn(c.checked); return h('label', { className: 'chk' }, c, l); };

// ── 드래그 숫자칸: 좌우로 끌면 값이 변하고, 클릭하면 직접 입력. min/max가 다 있으면 채워진 막대로도 보인다 ──
export function num({ get, set, step = 0.01, min = -Infinity, max = Infinity, bar = false, unit = '', digits = 3, tip: t, label, nullable, fmt: view, parse, cls = '' }) {
  const S = (v) => (view ? view(+v) : String(+(+v).toFixed(digits)));
  const inp = h('input', { type: 'text', inputMode: 'decimal', spellcheck: false, 'aria-label': (label || t || _t('숫자')).split('|')[0] }), fill = bar ? h('i') : null, box = h('div', { className: 'num' + (bar ? ' bar' : '') + (cls ? ' ' + cls : ''), tip: (t ? t + ' · ' : '') + _t('좌우로 드래그, 클릭하면 입력|Shift ×10  Alt ×0.1') }, fill, label ? h('span', {}, label) : null, inp, unit ? h('small', {}, unit) : null);
  const show = () => { const v = get(); if (document.activeElement !== inp) inp.value = v == null ? '' : S(v); if (fill) fill.style.width = clamp((v - min) / (max - min), 0, 1) * 100 + '%'; };
  const put = (v, done) => { set(clamp(v, min, max), done); show(); }; inp.readOnly = true; inp.tabIndex = 0;
  const edit = () => { if (!inp.readOnly) return; inp.readOnly = false; box.classList.add('edit'); inp.focus(); inp.select(); };
  box.onpointerdown = (e) => {
    if (e.button || !inp.readOnly) return; e.preventDefault(); box.setPointerCapture(e.pointerId); const x0 = e.clientX, v0 = +(get() ?? 0), w = box.getBoundingClientRect().width; let mv = false;
    box.onpointermove = (m) => { const d = m.clientX - x0; if (!mv && Math.abs(d) < 3) return; mv = true; document.body.classList.add('dragx'); const k = m.shiftKey ? 10 : m.altKey ? 0.1 : 1, q = bar ? d / w * (max - min) * (m.altKey ? 0.1 : 1) : d * step * k; put(Math.round((v0 + q) / (step * (m.altKey ? 0.1 : 1))) * step * (m.altKey ? 0.1 : 1), false); };
    box.onpointerup = box.onpointercancel = () => { box.onpointermove = box.onpointerup = box.onpointercancel = null; document.body.classList.remove('dragx'); if (mv) put(+get(), true); else edit(); };
  };
  inp.onfocus = () => { if (inp.readOnly && inp.matches(':focus-visible')) edit(); };
  inp.onblur = () => { if (inp.readOnly) return; inp.readOnly = true; box.classList.remove('edit'); let v = NaN; const s = inp.value.trim(); if (box._esc) { box._esc = false; show(); return; } if (s === '' && nullable) { set(null, true); show(); return; } if (parse) v = parse(s, +get()); else if (/^[-+*/(). \d]+$/.test(s)) { try { v = Function(`return (${s})`)(); } catch { /* 잘못된 식 */ } } if (Number.isFinite(v) && S(get()) !== s) put(v, true); else show(); };
  inp.onkeydown = (e) => { if (e.key === 'Enter') inp.blur(); else if (e.key === 'Escape') { box._esc = true; inp.blur(); } else if (/^Arrow(Up|Down)$/.test(e.key) && !inp.readOnly) { e.preventDefault(); put(+get() + (e.key === 'ArrowUp' ? 1 : -1) * step * (e.shiftKey ? 10 : 1), true); inp.value = S(get()); } };
  box.show = show; show(); return box;
}

// 타임코드 칸: 값은 프레임 단위
export const tcNum = ({ tip: t, full, ...o }) => num({ step: 1, min: 0, digits: 0, cls: full ? 'tc full' : 'tc', fmt: (v) => tc(v, app.project.fps, full), parse: (s, c) => tcParse(s, app.project.fps, c), tip: _t`${t} (${full ? _t('시:') : ''}분:초:프레임). 314를 입력하면 3초 14프레임`, ...o });

// ── 메뉴 ──
const M = h('div', { id: 'menu', hidden: true }); document.body.append(M);
export function popup(at, content, cls = '') { // at: 요소 또는 {x,y}
  hideTip(); M.className = cls; M.replaceChildren(...[].concat(content)); M.hidden = false; const r = at.getBoundingClientRect?.() || { left: at.x, bottom: at.y, top: at.y }, b = M.getBoundingClientRect();
  M.style.left = clamp(r.left, 6, innerWidth - b.width - 6) + 'px'; M.style.top = (r.bottom + 5 + b.height > innerHeight ? Math.max(6, r.top - b.height - 5) : r.bottom + 5) + 'px';
  setTimeout(() => { const off = (e) => { if (e.type === 'keydown' ? e.key === 'Escape' : !M.contains(e.target)) { M.hidden = true; removeEventListener('pointerdown', off, true); removeEventListener('keydown', off, true); } }; addEventListener('pointerdown', off, true); addEventListener('keydown', off, true); }); return M;
}
export const closeMenu = () => { M.hidden = true; };
export const menu = (at, items) => popup(at, items.filter(Boolean).map((i) => (i === '-' ? h('hr') : typeof i === 'string' ? h('p', {}, i) : h('button', { type: 'button', disabled: !!i.off, onclick: () => { closeMenu(); i.fn(); } }, i.ic ? icon(i.ic, 16) : null, h('span', {}, i.t), i.k ? h('kbd', {}, i.k) : null))), 'list');

// ── 대화상자, 알림 ──
export function dialog(title, ...kids) { const D = $('#dlg'); D.className = ''; D.replaceChildren(h('header', {}, h('h3', {}, title), ib('close', _t('닫기'), () => D.close())), ...kids.flat()); D.oncancel = D.onclose = null; if (!D.open) D.showModal(); return D; }
export const closeDialog = () => $('#dlg').close();
export const ask = (title, text, yes, no = _t('취소')) => new Promise((r) => { let v = false; const D = dialog(title, h('p', {}, text), h('div', { className: 'btns end' }, no && h('button', { onclick: () => D.close() }, no), h('button', { className: 'pri', onclick: () => { v = true; D.close(); } }, yes))); D.onclose = () => D.open || r(v); }); // 앞 창의 닫힘 신호가 늦게 와도 새 창은 그대로 둔다
// 둘 중 하나 고르기. 마지막 것이 추천이고, 창을 닫으면 null
export const choice = (title, text, opts) => new Promise((r) => { let v = null; const D = dialog(title, h('p', {}, text), h('div', { className: 'btns end' }, opts.map(([k, l], i) => h('button', { className: i === opts.length - 1 ? 'pri' : '', onclick: () => { v = k; D.close(); } }, l)))); D.onclose = () => D.open || r(v); D.querySelector('.btns .pri').focus(); });
let toastT; export const toast = (m, act) => { const t = $('#toast'); t.replaceChildren(h('span', {}, m), ...(act ? [h('button', { onclick: () => { t.classList.remove('on'); act.fn(); } }, act.t)] : [])); t.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('on'), act ? 7000 : 3200); };

// ── 창 크기 조절 막대. 더블클릭하면 기본 크기 ──
export function splitter(el, { v, def, min, max, axis, sign = 1, unit = 'px', base }) { // CSS 변수 v 를 바꾼다
  const root = document.documentElement.style, put = (n) => { root.setProperty(v, n + unit); store.set('size' + v, n); app.dirty = true; }, cur = () => parseFloat(getComputedStyle(document.documentElement).getPropertyValue(v)) || def;
  const lim = (n) => clamp(n, min, typeof max === 'function' ? Math.max(min, max()) : max); root.setProperty(v, lim(store.get('size' + v, def)) + unit); el.classList.add('split', axis); el.setAttribute('role', 'separator'); tip(el, _t('드래그해서 창 크기 조절 · 더블클릭하면 기본 크기'));
  el.addEventListener('pointerdown', (e) => { if (e.button) return; e.preventDefault(); e.stopPropagation(); el.setPointerCapture(e.pointerId); const p0 = axis === 'x' ? e.clientX : e.clientY, n0 = cur(), k = base ? 100 / base() : 1; el.classList.add('on'); el.onpointermove = (m) => put(lim(n0 + ((axis === 'x' ? m.clientX : m.clientY) - p0) * sign * k)); el.onpointerup = el.onpointercancel = () => { el.onpointermove = null; el.classList.remove('on'); }; });
  el.addEventListener('dblclick', () => put(def)); addEventListener('resize', () => { const c = cur(), n = lim(c); if (n !== c) root.setProperty(v, n + unit); });
}
