// 카메라(출력) 뷰의 위·아래 도구줄. 위: 화질 손상 필터, 아래: 화면 비율과 출력
import { _t, te, LANG, MAC } from './i18n.js';
import { app, on, emit, commit, touch, selClips } from './state.js';
import { RATIOS, QUALITY, REF, setRatio, clamp } from './model.js';
import { h, ib, sel, num, store, toast, choice, $ } from './ui.js';
import { icon } from './icons.js';
import { exportVideo } from './output.js';

const FN = { blur: [_t('블러'), _t('초점이 풀린 듯 뭉개기')], jpeg: ['JPEG', _t('JPEG 압축 노이즈')], down: [_t('저해상'), _t('해상도 저하')], grain: [_t('그레인'), _t('필름 입자')], chroma: [_t('색수차'), _t('가장자리 색 번짐')], poster: [_t('계조'), _t('색 단계 뭉개기')], fade: [_t('대비'), _t('대비 낮추기')], desat: [_t('채도'), _t('채도 낮추기')], mosaic: [_t('모자이크'), _t('네모 칸으로 뭉개기')], gap: [_t('블러 간격'), _t('모자이크 1장 뒤에 블러를 몇 장 둘지 정합니다. 0이면 모든 프레임에 모자이크와 블러를 함께 겁니다'), 8] };
const PRE = { ref: [_t('프리비즈 참조용 (모자이크 1 + 블러 3)'), REF], light: [_t('약하게'), { blur: 12, jpeg: 35, down: 8, grain: 6 }], web: [_t('저화질 웹 영상'), { blur: 18, jpeg: 72, down: 28, grain: 8, desat: 10 }], heavy: [_t('심하게'), { blur: 42, jpeg: 90, down: 45, grain: 22, chroma: 15, poster: 20 }], clear: [_t('초기화'), {}] };
const presetOf = (f) => Object.keys(PRE).find((n) => n !== 'clear' && Object.keys(FN).every((k) => (PRE[n][1][k] || 0) === f[k])), usePre = (f, n) => { for (const k in FN) f[k] = PRE[n][1][k] || 0; }; // 지금 값과 같은 프리셋
function turnOn(f) { if (Object.keys(FN).every((k) => k === 'gap' || !f[k])) usePre(f, 'ref'); f.on = true; commit(true); } // 강도가 모두 0이면 참조용으로 켠다
export const top = h('div', { className: 'cbar ctop' }), bottom = h('div', { className: 'cbar cbot' });
let open = store.get('filterOpen', false), job = null; const out = store.get('out', { range: 'all', crf: 14, stills: false, voice: false }); out.stills = false; if (MAC) out.voice = false; /* 맥 베타는 음성 출력을 아직 못 한다 */ // 스틸은 거의 안 쓰므로 켜 둔 것을 기억하지 않는다

const saveOut = () => store.set('out', out);
let base = ''; fetch('/api/outdir').then((r) => r.json()).then((j) => { base = j.dir; buildBottom(); }).catch(() => {}); // 기본 출력 폴더
// 저장 폴더와 파일 이름: 프로젝트 탭마다 기억하고, 새 탭은 마지막에 쓴 폴더를 이어받는다
const dest = () => { const o = app.doc?.ui?.out || {}; return { dir: o.dir ?? store.get('outDir', '') ?? '', name: o.name || app.project.name }; };
const setDest = (o) => { app.doc.ui = { ...app.doc.ui, out: { ...dest(), ...app.doc.ui?.out, ...o } }; if (o.dir != null) store.set('outDir', o.dir); emit('saved'); buildBottom(); };
const post = async (u, b) => { const r = await fetch(u, { method: 'POST', body: JSON.stringify(b) }), j = await r.json(); if (!r.ok) throw new Error(te(j.error) || _t('서버 오류')); return j; };
async function choose() { const d = dest(); toast(_t('윈도우 저장 창에서 폴더와 파일 이름을 정하세요.')); try { const r = await post('/api/pick', { kind: 'video', lang: LANG, name: d.name, dir: d.dir || base }); if (r.dir) { setDest(r); toast(_t`이제 ‘${r.name}.mp4’로 저장합니다.`); } else toast(_t('저장 위치를 바꾸지 않았습니다.')); } catch (e) { toast(e.message); } }
const short = (p) => (p.length > 46 ? p.slice(0, 3) + '…' + p.slice(-40) : p);
function destLine() {
  const d = dest(), path = d.dir || base, nm = h('input', { type: 'text', value: d.name, spellcheck: false, 'aria-label': _t('파일 이름'), tip: out.range === 'all' ? _t('파일 이름. 같은 이름이 있으면 덮어쓰지 않고 _2를 붙입니다') : _t('파일 이름 앞부분. 뒤에 컷 번호와 컷 이름이 붙습니다') });
  nm.onchange = () => setDest({ name: nm.value.trim().replace(/\.mp4$/i, '') }); nm.onkeydown = (e) => { e.stopPropagation(); if (e.key === 'Enter') nm.blur(); if (e.key === 'Escape') { nm.value = d.name; nm.blur(); } };
  return h('div', { className: 'cline dest' }, h('button', { type: 'button', className: 'path', tip: _t`${path || _t('기본 폴더')}|누르면 폴더와 파일 이름 지정`, onclick: choose }, icon('folder', 16), h('span', {}, short(path || _t('저장 폴더 지정')))), nm, h('small', {}, out.range === 'all' ? '.mp4' : _t('_컷.mp4')), ib('open', _t('저장 폴더 열기'), () => post('/api/openfolder', { dir: d.dir }).catch((e) => toast(e.message))));
}

export function buildTop() {
  const f = app.project.filters, set = (k, v, done) => { f[k] = Math.round(clamp(v, 0, FN[k][2] || 100)); if (!done && f[k] > 0 && !f.on) { f.on = true; buildTop(); } done ? commit() : touch(); };
  const presets = sel([['', _t('프리셋')], ...Object.entries(PRE).map(([k, [n]]) => [k, n])], presetOf(f) || '', (n) => { usePre(f, n); f.on = n !== 'clear'; commit(true); }, _t('필터 프리셋')); presets.options[0].hidden = true;
  top.replaceChildren(h('div', { className: 'cline' },
    ib('filter', f.on ? _t('화질 손상 필터 끄기') : _t('화질 손상 필터 켜기 (미리보기와 출력에 함께 적용)'), () => { if (!f.on) { turnOn(f); return; } f.on = false; commit(true); }, { on: f.on }), h('b', {}, _t('화질 손상')),
    presets, h('span', { className: 'grow' }),
    ib('wave', _t('카메라 뷰에 스프링·핸드헬드 움직임 표시'), () => { app.showRig = !app.showRig; app.dirty = true; buildTop(); }, { on: app.showRig, label: _t('흔들림'), cls: 'opt' }),
    ib(open ? 'down' : 'right', open ? _t('필터 강도 접기') : _t('필터 강도 펼치기'), () => { open = !open; store.set('filterOpen', open); buildTop(); })),
  open ? h('div', { className: 'fgrid' + (f.on ? '' : ' off') }, Object.entries(FN).map(([k, [n, t, mx]]) => num({ label: n, tip: t, get: () => f[k], set: (v, d) => set(k, v, d), min: 0, max: mx || 100, step: 1, bar: true, digits: 0 }))) : '');
}
const shape = (r) => { const [a, b] = r.split(':').map(Number), k = 15 / Math.max(a, b); return h('i', { className: 'ratio', style: `width:${Math.max(5, a * k)}px;height:${Math.max(5, b * k)}px` }); };
export function buildBottom() {
  const pr = app.project; if (job) return;
  bottom.replaceChildren(h('div', { className: 'cline' },
    h('span', { className: 'seg', role: 'group', 'aria-label': _t('화면 비율') }, RATIOS.map((r) => h('button', { className: 'rb' + (pr.ratio === r ? ' on' : ''), tip: _t`화면 비율 ${r}`, onclick: () => { setRatio(pr, r); commit(true); } }, shape(r), h('span', {}, r)))),
    sel(QUALITY.map((q) => [q, q === 2160 ? '4K' : q + 'p']), pr.quality, (q) => { setRatio(pr, pr.ratio, +q); commit(true); }, _t`화질 (짧은 변 기준). 지금 ${pr.width}×${pr.height}`), h('span', { className: 'grow' }),
    h('span', { className: 'outs' }, sel([['all', _t('전체 영상')], ['cut', _t('현재 컷')], ['sel', _t('선택한 컷')], ['each', _t('컷마다 파일')]], out.range, (v) => { out.range = v; saveOut(); buildBottom(); }, _t('출력 범위')),
    sel([[8, _t('품질 최고')], [14, _t('품질 높음')], [20, _t('품질 보통')], [28, _t('용량 작게')]], out.crf, (v) => { out.crf = +v; saveOut(); }, _t('영상 압축 품질')),
    ib('stills', _t('컷마다 시작·끝 프레임 PNG도 저장'), () => { out.stills = !out.stills; saveOut(); buildBottom(); }, { on: out.stills, label: _t('스틸'), cls: 'opt' }),
    MAC ? '' : ib(out.voice ? 'sound' : 'mute', out.voice ? _t('대사 음성을 넣어 출력합니다. 누르면 소리 없이 출력') : _t('소리 없이 출력합니다. 누르면 대사 음성을 넣어 출력'), () => { out.voice = !out.voice; saveOut(); buildBottom(); }, { on: out.voice, label: _t('음성 포함') }),
    ib('render', _t('mp4로 출력'), run, { cls: 'pri', label: _t('출력') }))), destLine());
}
export async function run() {
  if (job) { job.abort(); return; } if (out.range === 'sel' && !selClips().length) { toast(_t('먼저 컷 편집에서 출력할 컷을 선택하세요.')); return; }
  const f = app.project.filters; if (!f.on) { // 참조용이면 켜는 쪽이 낫다. 고른 상태는 카메라 뷰에도 그대로 보인다
    const n = Object.keys(FN).every((k) => k === 'gap' || !f[k]) ? 'ref' : presetOf(f), a = await choice(_t('화질 손상이 꺼져 있습니다'), _t`켜면 영상 AI가 프리비즈의 단순한 모형을 그대로 베끼는 일이 줄어듭니다. 설정: ${n ? PRE[n][0] : _t('직접 조정한 값')}`, [['off', _t('끄고 출력')], ['on', _t('켜고 출력 (추천)')]]); if (!a || job) return; if (a === 'on') turnOn(f);
  }
  const to = dest(); job = new AbortController(); const bar = h('i'), msg = h('span', {}, _t('준비 중')), ids = selClips().map((c) => c.id); let last = null;
  bottom.replaceChildren(h('div', { className: 'cline' }, h('div', { className: 'prog' }, bar), msg, ib('stop', _t('출력 중단'), () => job?.abort())));
  try { last = await exportVideo({ range: out.range, ids, filters: true, stills: out.stills, voice: out.voice, crf: out.crf, name: to.name, dir: to.dir, signal: job.signal, onProgress: (p, a, b, s) => { bar.style.width = p * 100 + '%'; msg.textContent = _t`${a}/${b} 프레임 · 약 ${Math.ceil(s / p * (1 - p))}초 남음`; } }); app.lastRender = last; const w = last.files.find((f) => f.warn)?.warn; if (w) toast(te(w)); else if (out.voice && !app.project.clips.some((c) => c.lines?.length)) toast(_t('대사가 없어 소리 없는 영상으로 저장했습니다.')); } catch (e) { toast(e.name === 'AbortError' ? _t('출력을 중단했습니다.') : _t('출력 실패: ') + e.message); }
  job = null; buildBottom(); if (last) bottom.append(h('div', { className: 'cline files' }, icon('check', 16), _t`출력 완료 (${last.seconds.toFixed(1)}초)`, ...last.files.slice(0, 4).map((f) => h('a', { href: '/out?path=' + encodeURIComponent(f.path), tip: f.path, target: '_blank' }, f.file)), last.files.length <= 4 ? '' : _t`외 ${last.files.length - 4}개`, h('span', { className: 'grow' }), ib('close', _t('알림 닫기'), buildBottom)));
}
const build = () => { buildTop(); buildBottom(); }; on('struct', build); on('select', () => { if (out.range === 'sel') buildBottom(); });
export { build }; void $;
