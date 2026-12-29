// AI 연출 창 (항상 보임): 요청, 완료 알림, 히스토리, 프롬프트 출력
import { _t, te, LANG, MAC } from './i18n.js';
import { app, on, emit, selection, replaceProject, undo, showDoc } from './state.js';
import { markBase } from './hand.js';
import { h, ib, sel, store, tip, dialog, closeDialog, toast, ask, splitter, $ } from './ui.js';
import { icon } from './icons.js';
import * as AI from './ai.js';
import { dictation } from './dictate.js';
import { sceneFacts, diffFacts, rewritePrompt, cutSheet, previzGuide, withGuide, readNames, refDiff, retag, renamed, askNames, readReply, stagingText, rewriteTextOnly, briefFacts, handFacts, handSheet } from './prompt.js';
import { pending } from './viewport.js';
import { factText, langOf } from './facts-lang.js';

const root = $('#director'), form = { ...store.get('ai', { who: 'claude', model: '' }), scope: 'edit' }; let stat = null, job = null, sound = store.get('sound', true);
const scopeIcon = { new: 'new', restage: 'film', edit: 'edit', sel: 'target', chat: 'reuse' }; // 요청은 기본으로 씬 전체에, 토글을 켜면 선택한 요소에만 적용한다
const MAX = 30, MAXBYTES = 6e6; // 탭마다 기록 30개 또는 압축 후 6MB까지. 넘으면 오래된 것부터 지운다

// ── 상태 압축 (씬 20KB → 약 3KB) ──
const pipe = async (data, s) => new Uint8Array(await new Response(new Blob([data]).stream().pipeThrough(s)).arrayBuffer());
export const zip = async (o) => { const b = await pipe(new TextEncoder().encode(typeof o === 'string' ? o : JSON.stringify(o)), new CompressionStream('gzip')); let s = ''; for (let i = 0; i < b.length; i += 8192) s += String.fromCharCode(...b.subarray(i, i + 8192)); return btoa(s); };
export const unzip = async (s) => JSON.parse(new TextDecoder().decode(await pipe(Uint8Array.from(atob(s), (c) => c.charCodeAt(0)), new DecompressionStream('gzip'))));
export const bytes = (ai) => { const seen = new Set(); let n = 0; for (const e of ai.hist) for (const s of [e.before, e.after]) if (s && !seen.has(s)) { seen.add(s); n += s.length; } return n; };
export function trim(ai, max = MAX, cap = MAXBYTES) { while (ai.hist.length > max || (ai.hist.length > 1 && bytes(ai) > cap)) ai.hist.shift(); }
export async function record(doc, { text, scope, who, summary, secs, before }) {
  const [b, a] = await Promise.all([zip(before), zip(JSON.stringify(doc.project))]), e = { id: 'h' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5), time: Date.now(), text, scope, who, summary, secs, before: doc.ai.hist.at(-1)?.after === b ? doc.ai.hist.at(-1).after : b, after: a };
  doc.ai.hist.push(e); doc.ai.cur = e.id; trim(doc.ai);
  if (scope !== 'chat' && scope !== 'sel' && (!doc.ai.prompt || scope === 'new')) doc.ai.prompt = { text, time: e.time, base: sceneFacts(doc.project) }; // 처음 입력한 프롬프트와 그때의 씬
  emit('saved'); if (doc === app.doc) buildHist();
}
// 이 기능이 생기기 전에 만든 기록에는 카메라 기준이 없다. 기록을 차례로 따라가며 AI가 마지막으로 잡은 카메라를 찾는다
async function rebase(doc, end = doc.ai.hist.findIndex((e) => e.id === doc.ai.cur) + 1) {
  const L = doc.ai.hist.slice(0, end); if (!L.length || doc.project.cameras.some((c) => c.base)) return; let more = {};
  try { for (const e of L) { const a = await unzip(e.after), b = await unzip(e.before); markBase(b, a, more); more = Object.fromEntries(a.cameras.filter((c) => c.base).map((c) => [c.id, c.base])); } } catch { return; }
  doc.base = more; if (doc === app.doc) app.dirty = true;
}
async function restore(e, which) { const p = await unzip(e[which]); p.name = app.project.name; app.doc.ai.cur = which === 'after' ? e.id : null; app.doc.base = null; replaceProject(p); rebase(app.doc, app.doc.ai.hist.indexOf(e) + (which === 'after' ? 1 : 0)); buildHist(); toast(which === 'after' ? _t('이 시점으로 돌아갔습니다. Ctrl+Z로 취소할 수 있습니다.') : _t('이 요청을 하기 전 상태로 돌아갔습니다. Ctrl+Z로 취소할 수 있습니다.')); }

// ── 화면 ──
const ta = h('textarea', { id: 'ask', 'aria-label': _t('연출 요청'), placeholder: _t('예) 비 오는 골목에서 주인공이 도망치고 두 명이 쫓아온다. 총 3컷, 컷1 4초 / 컷2 3초 / 컷3 5초. 영상 프롬프트를 그대로 붙여 넣어도 됩니다.') }), go = h('button', { className: 'pri go' }), state = h('div', { className: 'state', role: 'status' }), scopes = h('div', { className: 'scopes' }), mic = ib('mic', '', () => talk()), whoBox = h('div', { className: 'who' }), hist = h('div', { id: 'hist' }), foot = h('div', { className: 'pfoot' }), sp = h('div', { id: 's-ask' }), histHead = h('div', { className: 'phead' }), conn = h('p', { className: 'note', hidden: true });
root.append(h('div', { className: 'phead' }, icon('ai', 18), h('h2', {}, _t('AI 연출')), h('span', { className: 'grow' }), h('span', { id: 'snd' })), h('div', { id: 'compose' }, whoBox, conn, scopes, ta, h('div', { className: 'gorow' }, go, mic), state), sp, histHead, hist, foot);
splitter(sp, { v: '--ah', def: 430, min: 300, max: () => root.clientHeight - 210, axis: 'y' });
ta.oninput = () => { if (app.doc) app.doc.ai.draft = ta.value; }; ta.onkeydown = (e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); run(); } };
const saveForm = () => store.set('ai', { who: form.who, model: form.model });
// 마이크: 듣는 동안 말한 내용이 입력칸에 바로 적힌다
ta.addEventListener('dictated', () => { if (app.doc) app.doc.ai.draft = ta.value; });
const ear = dictation(ta, (on, err) => { mic.classList.toggle('rec', on); mic.setAttribute('aria-pressed', String(on)); tip(mic, on ? _t('음성 입력 끝내기|Ctrl+D') : _t('음성으로 입력. 말한 내용은 브라우저의 온라인 음성 인식 서비스가 글자로 바꿉니다|Ctrl+D')); mic.setAttribute('aria-label', on ? _t('음성 입력 끝내기') : _t('음성 입력')); if (job) return; state.className = 'state' + (err ? ' err' : on ? ' busy' : ''); state.replaceChildren(...(on ? [h('i', { className: 'pencil' }), _t('듣는 중입니다. 한국어로 말하세요')] : err ? [err] : [])); });
tip(mic, _t('음성으로 입력. 말한 내용은 브라우저의 온라인 음성 인식 서비스가 글자로 바꿉니다|Ctrl+D')); mic.setAttribute('aria-label', _t('음성 입력')); mic.classList.add('mic');
export function talk() { if (ear.on()) ear.stop(); else ear.start(); }
function soundBtn() { $('#snd').replaceChildren(ib(sound ? 'sound' : 'mute', sound ? _t('완료 알림음 끄기') : _t('완료 알림음 켜기'), () => { sound = !sound; store.set('sound', sound); soundBtn(); if (sound) chime(); })); }
function buildScopes() {
  const n = selection(), c = h('input', { type: 'checkbox', className: 'sw', role: 'switch', checked: form.scope === 'sel' }); c.onchange = () => { form.scope = c.checked ? 'sel' : 'edit'; buildScopes(); }; scopes.replaceChildren(tip(h('label', { className: 'chk' }, h('span', { className: 'grow' }, _t('선택한 요소만 수정')), c), _t('켜면 선택한 컷·카메라·오브젝트만 바꾸고 나머지는 그대로 둡니다. 끄면 씬 전체를 대상으로 요청대로 바꿉니다')));
  if (form.scope === 'sel') scopes.append(h('p', { className: 'note' }, n.length ? _t`선택: ${n.slice(0, 4).map((e) => e.name).join(', ')}${n.length > 4 ? _t` 외 ${n.length - 4}개` : ''}` : _t('컷이나 오브젝트를 먼저 선택하세요. Ctrl, Shift 또는 빈 곳에서 드래그하면 여러 개를 고를 수 있습니다.')));
}
function models() { if (form.who === 'gpt') return stat?.codex?.login ? stat.codex.models : []; const m = stat?.agy.models || [], ge = m.filter((x) => /^gemini/.test(x[0])), cl = m.filter((x) => /claude/.test(x[0])); return form.who === 'gemini' ? ge : stat?.claude.login ? [['claude-opus-5-6', 'Opus 5.6'], ['claude-sonnet-5-6', 'Sonnet 5.6'], ['claude-haiku-5-5', 'Haiku 5.5']] : cl; }
function buildWho() {
  const L = models(), ks = L.map((x) => x[0]), g = form.who === 'gemini', gpt = form.who === 'gpt'; if (stat && !ks.includes(form.model)) form.model = (gpt ? null : g ? ks.find((k) => /hydrogen-medium/.test(k)) : stat.claude.login ? null : ks.find((k) => /opus.*medium/.test(k))) || ks[0] || '';
  whoBox.replaceChildren(sel([['claude', !stat || stat.claude.login ? 'Claude' : 'Claude (Antigravity)'], ['gpt', 'GPT'], ['gemini', 'Gemini']], form.who, (v) => { login?.abort(); login = null; linkErr = null; form.who = v; saveForm(); if (v === 'gpt' && !asked) { stat = null; connect(); } buildWho(); }, _t('연출을 맡을 AI')), stat ? (L.length ? sel(L, form.model, (v) => { form.model = v; saveForm(); }, _t('모델')) : '') : h('span', { className: 'note' }, _t('연결 확인 중')));
  if (!job && state.classList.contains('err')) { state.className = 'state'; state.replaceChildren(); }
  const G = stat ? guide() : null; conn.hidden = !G; if (G) conn.replaceChildren(...G);
}
// AI 연결: 도구가 없으면 설치하고, 이어서 브라우저 로그인 창을 연다. 로그인을 마치면 요청이 끝나고 바로 쓸 수 있다
const TOOL = { claude: { name: 'Claude', tool: 'Claude Code', maker: 'Anthropic', pkg: 'Anthropic.ClaudeCode', sh: 'https://claude.ai/install.sh | bash', args: 'auth login' }, agy: { name: 'Google', tool: 'Antigravity CLI', maker: 'Google', pkg: 'Google.AntigravityCLI', sh: 'https://antigravity.google/cli/install.sh | bash', args: 'login' }, codex: { name: 'ChatGPT', tool: 'Codex CLI', maker: 'OpenAI', pkg: 'OpenAI.Codex', sh: 'https://chatgpt.com/codex/install.sh | sh', args: 'login' } };
let login = null, linkErr = null; const target = () => ({ gpt: 'codex', gemini: 'agy' })[form.who] || 'claude';
const cmdOf = (k) => (stat?.[k]?.bin ? `${MAC ? '' : '& '}"${stat[k].bin}" ${TOOL[k].args}` : MAC ? `curl -fsSL ${TOOL[k].sh}` : `winget install --id ${TOOL[k].pkg} -e`);
const cmdBox = (k) => h('span', { className: 'cmd' }, h('code', {}, cmdOf(k)), h('button', { type: 'button', onclick: async () => { try { await navigator.clipboard.writeText(cmdOf(k)); toast(_t('명령을 복사했습니다.')); } catch { toast(_t('복사하지 못했습니다. 명령을 직접 선택해 복사하세요.')); } } }, _t('명령 복사')));
const recheck = () => h('button', { type: 'button', onclick: async (e) => { e.currentTarget.disabled = true; linkErr = null; await connect(); } }, _t('다시 확인')), btns = (...k) => h('div', { className: 'btns' }, ...k);
function guide() { // 연결이 되어 있으면 null
  const k = target(), T = TOOL[k], s = stat[k] || {}, start = (t) => h('button', { type: 'button', className: 'pri', onclick: () => link(k) }, t), via = form.who === 'claude' && models().length > 0;
  if (login) return login.step === 'install' ? [_t`${T.tool} 설치 중입니다. 몇 분 걸릴 수 있습니다.`, btns(h('button', { type: 'button', onclick: () => login?.abort() }, _t('취소')))] : [_t('열린 브라우저에서 로그인을 마치면 자동으로 연결됩니다. 브라우저가 열리지 않으면 PowerShell에 아래 명령을 붙여 넣으세요.'), cmdBox(k), btns(h('button', { type: 'button', onclick: () => login?.abort() }, _t('취소')))];
  if (s.login && models().length) return null; if (via && !s.found) return null;
  if (linkErr?.k === k) return [linkErr.m, h('br'), _t('다시 시도하거나, PowerShell에 아래 명령을 붙여 넣은 뒤 다시 확인을 누르세요.'), cmdBox(k), btns(start(_t('다시 시도')), recheck())];
  if (via) return [_t('지금은 Antigravity를 거쳐 Claude를 씁니다. Claude Code로 직접 연결할 수도 있습니다.'), btns(start(_t`${T.name}로 로그인`))];
  if (!s.found) return [_t`${T.tool}가 필요합니다. 버튼을 누르면 ${T.maker}의 공식 프로그램을 설치하고 로그인 창을 엽니다.`, btns(start(_t('설치하고 로그인')), recheck())];
  if (s.login) return [_t('로그인은 되어 있지만 모델 목록을 받지 못했습니다. 잠시 뒤 다시 확인하세요.'), btns(recheck())];
  return [_t`${T.name} 계정으로 로그인하면 쓸 수 있습니다. 로그인은 브라우저에서 합니다.`, btns(start(_t`${T.name}로 로그인`), recheck())];
}
async function link(k) {
  const ac = (login = new AbortController()), post = async (step) => { login.step = step; buildWho(); const r = await fetch('/api/link', { method: 'POST', signal: ac.signal, body: JSON.stringify({ who: k, step }) }), j = await r.json(); if (!r.ok) throw new Error(te(j.error)); }; linkErr = null;
  try { if (!stat[k]?.found) { await post('install'); const s = await (await fetch('/api/status' + (k === 'codex' ? '?gpt=1' : ''), { signal: ac.signal })).json(); if (login !== ac) return; stat = s; } if (!stat[k].login) await post('login'); } catch (e) { if (e.name !== 'AbortError') linkErr = { k, m: e.message }; }
  if (login !== ac) return; login = null; if (linkErr || ac.signal.aborted) { await connect(); return; } stat = null; buildWho(); await connect(); if (stat?.[k]?.login) toast(_t`${TOOL[k].name}에 연결했습니다.`);
}
const provider = () => (form.who === 'gpt' ? 'codex' : form.who === 'gemini' || !stat?.claude.login ? 'agy' : 'claude'), whoName = () => form.who === 'gpt' ? models().find((x) => x[0] === form.model)?.[1] || 'GPT' : `${form.who === 'gemini' ? 'Gemini' : 'Claude'} ${(models().find((x) => x[0] === form.model)?.[1] || '').replace(/^(Gemini|Claude) /, '')}`.trim();
function setGo() { go.replaceChildren(icon(job ? 'stop' : 'send', 17), job ? (job.kind === 'prompt' ? _t('프롬프트 작성 중단') : _t('연출 중단')) : _t('연출 시키기')); go.classList.toggle('busy', !!job); tip(go, job ? _t('진행 중인 작업을 멈춥니다') : _t('요청 보내기|Ctrl+Enter')); }
function begin(kind) { const t0 = Date.now(), j = (job = { kind, ac: new AbortController(), t0 }); state.className = 'state busy'; const tick = () => { state.replaceChildren(h('i', { className: 'pencil' }), _t`${kind === 'prompt' ? _t('프롬프트를 고쳐 쓰는 중') : _t`${whoName()} 연출 중`} · ${Math.round((Date.now() - t0) / 1000)}초`); }; tick(); j.iv = setInterval(tick, 1000); setGo(); return j; }
function finish(j) { clearInterval(j.iv); job = null; state.className = 'state'; state.replaceChildren(); setGo(); }
const fail = (e) => { state.className = 'state ' + (e.name === 'AbortError' ? '' : 'err'); state.replaceChildren(e.name === 'AbortError' ? _t('중단했습니다.') : e.message); };

export async function run() {
  if (job) { job.ac.abort(); return; } ear.cancel(); const text = ta.value.trim(); if (!text) { ta.focus(); return; } if (!stat) await connect(); if (stat && !models().length) { state.className = 'state err'; state.replaceChildren(_t('고른 AI가 아직 연결되지 않았습니다. 위 안내대로 연결하세요.')); conn.querySelector('.pri')?.focus(); return; }
  const doc = app.doc, scope = form.scope;
  const j = begin('stage'), who = whoName(); let e = null;
  try {
    const apply = await AI.askAI({ provider: provider(), model: form.model, scope, text, signal: j.ac.signal }), secs = Math.round((Date.now() - j.t0) / 1000);
    const act = async () => { const before = JSON.stringify(app.project), summary = apply(); await record(doc, { text, scope: apply.scope, who, summary, secs, before }); emit('staged'); return summary; };
    if (app.doc === doc) announce({ title: _t('연출 완료'), text: await act(), secs }); else if (app.docs.includes(doc)) { doc.pending = async () => announce({ title: _t('연출 완료'), text: await act(), secs }); announce({ title: _t`‘${doc.project.name}’ 연출 완료`, text: _t('다른 탭에서 요청한 연출이 끝났습니다. 그 탭을 열면 적용됩니다.'), secs, go: doc }); emit('saved'); }
  } catch (x) { e = x; } finish(j); if (e) fail(e);
}

// ── 완료 알림: 화면 가운데 카드 + 알림음 + 브라우저 탭 제목 ──
let ctx = null, flash = 0; const title0 = document.title;
function chime() { if (!sound) return; try { ctx ||= new AudioContext(); ctx.resume(); [[659, 0], [988, 0.14]].forEach(([f, d]) => { const o = ctx.createOscillator(), g = ctx.createGain(), t = ctx.currentTime + d; o.type = 'triangle'; o.frequency.value = f; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.16, t + 0.015); g.gain.exponentialRampToValueAtTime(0.001, t + 0.55); o.connect(g).connect(ctx.destination); o.start(t); o.stop(t + 0.6); }); } catch { /* 소리 없음 */ } }
const stopFlash = () => { clearInterval(flash); document.title = title0; };
export function announce({ title, text, secs, go: doc }) {
  const D = $('#done'), hide = () => { D.hidden = true; clearTimeout(D._t); }; chime();
  D.replaceChildren(h('div', { className: 'stamp' }, icon('check', 30)), h('div', { className: 'body' }, h('h2', {}, title), h('p', {}, text), h('small', {}, secs != null ? _t`${secs}초 걸림` : '')), h('div', { className: 'btns' }, doc ? h('button', { className: 'pri', onclick: () => { hide(); showDoc(doc); } }, icon('right', 16), _t('그 탭 열기')) : [h('button', { className: 'pri', onclick: () => { hide(); emit('playall'); } }, icon('play', 16), _t('처음부터 재생')), h('button', { onclick: () => { hide(); undo(); app.doc.ai.cur = null; buildHist(); } }, icon('undo', 16), _t('되돌리기'))], h('button', { onclick: hide }, _t('확인'))));
  D.hidden = false; D.classList.remove('in'); void D.offsetWidth; D.classList.add('in'); clearTimeout(D._t); D._t = setTimeout(hide, 20000); state.className = 'state ok'; setTimeout(() => { if (!job) { state.className = 'state ok'; state.replaceChildren(icon('check', 16), `${title}${secs != null ? _t` · ${secs}초` : ''}`); } });
  if (document.hidden || !document.hasFocus()) { stopFlash(); let k = 0; flash = setInterval(() => { document.title = k++ % 2 ? title0 : `✔ ${title}`; }, 900); addEventListener('focus', stopFlash, { once: true }); }
}

// ── 히스토리 ──
const when = (t) => { const d = new Date(t), n = new Date(); return d.toDateString() === n.toDateString() ? d.toLocaleTimeString(LANG, { hour: '2-digit', minute: '2-digit' }) : d.toLocaleDateString(LANG, { month: 'numeric', day: 'numeric' }); };
export function buildHist() {
  const ai = app.doc.ai, n = ai.hist.length; histHead.replaceChildren(icon('clock', 17), h('h2', {}, _t('히스토리')), tip(h('small', { className: 'nums' }, `${n}/${MAX}`), _t`요청 ${MAX}개까지 보관하고, 넘으면 오래된 것부터 지웁니다. 지금 ${Math.max(1, Math.round(bytes(ai) / 1024))}KB`), h('span', { className: 'grow' }), !n ? '' : ib('trash', _t('히스토리 모두 지우기 (씬은 그대로)'), async () => { if (await ask(_t('히스토리 지우기'), _t`이 프로젝트의 연출 기록 ${n}개를 지웁니다. 지금 씬은 그대로 남지만, 지운 시점으로는 돌아갈 수 없습니다.`, _t('지우기'))) { ai.hist = []; ai.cur = null; emit('saved'); buildHist(); } }));
  hist.replaceChildren(...(n ? ai.hist.slice().reverse().map((e) => h('article', { className: 'hi' + (ai.cur === e.id ? ' cur' : '') }, h('div', { className: 'ht' }, icon(scopeIcon[e.scope] || 'edit', 15), h('time', {}, when(e.time)), h('small', {}, `${e.who}${e.secs != null ? _t` · ${e.secs}초` : ''}`), h('span', { className: 'grow' }), ib('back', _t('이 연출을 적용한 시점으로 돌아가기'), () => restore(e, 'after'), { size: 16 }), ib('undo', _t('이 요청을 하기 전으로 돌아가기'), () => restore(e, 'before'), { size: 16 }), ib('reuse', _t('요청 글을 입력칸에 다시 넣기'), () => { ta.value = e.text; ai.draft = e.text; ta.focus(); }, { size: 16 }), ib('close', _t('이 기록만 지우기'), () => { ai.hist = ai.hist.filter((x) => x !== e); emit('saved'); buildHist(); }, { size: 14 })), h('p', { className: 'hq', title: e.text }, e.text), e.summary && h('p', { className: 'hs' }, e.summary))) : [h('p', { className: 'note' }, _t('연출을 시키면 요청과 그때의 씬이 여기에 쌓입니다. 어느 시점으로든 돌아갈 수 있습니다.'))])); buildFoot();
}

// ── 프롬프트 출력 ──
function buildFoot() {
  const p = app.doc.ai.prompt; foot.replaceChildren(icon('prompt', 17), h('div', { className: 'pt' }, h('b', {}, _t('원본 프롬프트')), h('small', {}, p ? p.text.replace(/\s+/g, ' ').slice(0, 60) : _t('아직 없음'))), ib('edit', _t('원본 프롬프트 보기·바꾸기'), editOriginal), ib('output', _t('프리비즈 영상을 첨부할 때와 글로만 쓸 때 중에서 골라 프롬프트 출력'), openPrompt, { cls: 'pri', label: _t('프롬프트 출력') }));
}
const hash = (s) => { let a = 5381; for (let i = 0; i < s.length; i++) a = (a * 33 ^ s.charCodeAt(i)) >>> 0; return a.toString(36); };
const count = (t) => { const s = h('p', { className: 'note nums cnt' }), up = () => { s.textContent = _t`${[...t.value].length.toLocaleString()}자 (공백 제외 ${[...t.value.replace(/\s/g, '')].length.toLocaleString()}자)`; }; t.addEventListener('input', up); up(); return [s, up]; }; // 글자 수
function editOriginal() {
  const p = app.doc.ai.prompt, t = h('textarea', { className: 'big', value: p?.text || ta.value });
  dialog(_t('원본 프롬프트'), h('p', { className: 'note' }, _t('처음 입력한 프롬프트입니다. 여기에 직접 붙여 넣어도 됩니다.')), t, count(t)[0], h('div', { className: 'btns end' }, h('button', { onclick: closeDialog }, _t('취소')), h('button', { className: 'pri', onclick: () => { const v = t.value.trim(); if (!v) { t.focus(); return; } app.doc.ai.prompt = { text: v, time: Date.now(), base: p ? p.base : sceneFacts(app.project) }; emit('saved'); buildFoot(); closeDialog(); } }, _t('저장'))));
}
const PMODE = [['video', 'film', _t('프리비즈 영상 첨부'), _t('영상 생성 사이트에 프리비즈 영상을 함께 올릴 때 씁니다. 영상 참고 안내와 컬러 대응이 들어갑니다')], ['text', 'prompt', _t('영상 없이 글로만'), _t('프리비즈 영상을 올리지 않을 때 씁니다. 카메라와 인물 위치, 움직임을 모두 글로 풀어 씁니다')]];
export function openPrompt() {
  const doc = app.doc, ai = doc.ai, p = ai.prompt, now = sceneFacts(app.project), diff = p ? diffFacts(p.base, now) : [], lang = p ? langOf(p.text) : LANG, text = store.get('pmode', 'video') === 'text', brief = !text && store.get('pbrief', true), key = text ? 'outText' : brief ? 'outBrief' : 'out', sig = text ? 'textSig' : brief ? 'guideBrief' : 'guide'; // 방식마다 고쳐 쓴 글을 따로 둔다
  let tag = store.get('vtag', '@video1'); const src = hash(lang + (p?.text || '')), mk = () => (text ? null : previzGuide(doc.project, tag, lang, brief, ai.cast.names)); // 이름 풀이는 두 방식(일반·간략히)이 함께 쓴다
  if (!text && !ai.cast) ai.cast = { src, names: Object.assign({}, ...[['out', 'guide'], ['outBrief', 'guideBrief']].sort((a) => (a[0] === key ? 1 : -1)).map(([k, s]) => (ai[k] && ai[s] ? readNames(ai[k], ai[s]) : {}))) }; // 예전에 AI가 쓴 글에서 이름을 이어받는다
  let g = mk(), note = ''; const names = [now, p?.base].filter(Boolean).flatMap((f) => [...f.objects, ...f.cuts].flatMap((x) => [x.name, x.as])), say = (s, l = lang) => factText(s, l, names), head = (ko, en, ja) => ({ ko, en, ja })[lang], st = text ? stagingText(app.project) : '', mark = () => (text ? st : g.text);
  const hand = handFacts(app.project, doc.base), camSig = key + 'Cam', camNow = [2, hash(JSON.stringify([now.cuts.map((c) => [c.id, c.d]), hand.map((q) => q.text)])), src, hash(JSON.stringify(now.objects.filter((o) => o.type === 'person' || o.d.length > 1).map((o) => [o.name, o.as, o.d])))].join('.'); // 컷 · 원본 글 · 인물과 움직이는 것
  const handText = () => (hand.length && p ? `\n\n${head('[직접 정한 카메라]', '[Camera set by hand]', '[手動で決めたカメラ]')}\n${head('아래 컷의 카메라는 위 글과 다르면 이 설명을 따른다.', 'For these cuts, follow this camera description wherever it differs from the text above.', '次のカットのカメラは、上の文章と異なる場合はこの説明に従う。')}\n${say(handSheet(hand, brief))}` : '');
  const plain = () => (text ? (p ? `${p.text}\n\n${head('[카메라와 배치]', '[Camera and staging]', '[カメラと配置]')}\n${say(st)}` : say(st)) : `${withGuide(p ? p.text : head('[컷 구성]', '[Cuts]', '[カット構成]') + '\n' + say(cutSheet(brief ? briefFacts(now) : now)), g)}${handText()}`), old = _t('씬이 바뀌었습니다. 고쳐 쓰기를 다시 누르세요.');
  if (ai[key] && ai[sig] !== mark()) { if (text) note = old; else { if (ai[sig] && ai[key].includes(ai[sig])) ai[key] = ai[key].replace(ai[sig], () => g.text); else ai[key] = withGuide(ai[key], g); ai[sig] = g.text; } }
  if (ai[key]) { const a = ai[camSig]?.split('.'), b = camNow.split('.'); if (!a) note = _t('예전 버전에서 쓴 글이라 지금 씬과 맞는지 알 수 없습니다. 고쳐 쓰기를 다시 누르세요.'); else if (a.length < 4 ? a[0] !== b[1] : a[1] !== b[1] || a[3] !== b[3]) note = old; else if (a.length === 4 && a[2] !== b[2]) note = _t('원본 프롬프트가 바뀌었습니다. 고쳐 쓰기를 다시 누르세요.'); }
  if (!ai[key] && hand.length && p) note = _t('직접 수정한 카메라를 맨 아래에 적었습니다. 고쳐 쓰기를 누르면 본문에 녹여 씁니다.');
  if (brief && p && !ai[key] && !note) note = _t('고쳐 쓰기를 누르면 원본의 카메라 설명을 짧게 줄입니다.');
  const out = h('textarea', { className: 'big', value: ai[key] || plain(), 'aria-label': _t('출력할 프롬프트') }), msg = h('span', { className: 'note' }, note), btn = h('button', { className: 'pri' }, icon('ai', 16), _t('고쳐 쓰기')); out.oninput = () => { if (!ai[key]) ai[camSig] = camNow; ai[key] = out.value; if (!text) { const n = readNames(out.value, g.text, g.keys, g.bgs), was = JSON.stringify(ai.cast.names), shown = readNames(g.text, g.text, g.keys, g.bgs); for (const k in n) if (n[k] !== shown[k]) ai.cast.names[k] = brief && k[0] === 'k' ? renamed(ai.cast.names[k], n[k]) : n[k]; if (JSON.stringify(ai.cast.names) !== was) g = mk(); } ai[sig] = mark(); check(); }; // 대응표의 이름을 직접 고치면 다른 방식에도 옮긴다
  const [cnt, recount] = count(out), warn = h('p', { className: 'note warn', role: 'status' }), check = () => { const r = p && ai[key] ? refDiff(p.text, out.value, tag, text) : { lost: [], extra: [] }, L = []; if (r.lost.length) L.push(_t`원본에 있던 참조 번호가 빠졌습니다: ${r.lost.join(', ')}`); if (r.extra.length) L.push(_t`원본에 없던 참조 번호가 들어 있습니다: ${r.extra.join(', ')}`); for (const [, v] of g?.twin || []) L.push(_t`색과 모양이 같아 글로 구별되지 않습니다: ${v.join(', ')}. 한쪽 색을 바꾸세요.`); warn.textContent = L.join(' '); warn.hidden = !L.length; };
  const tg = h('input', { type: 'text', value: tag, spellcheck: false, className: 'vtag', 'aria-label': _t('프리비즈 영상 태그'), tip: _t('영상 생성 사이트에서 프리비즈 영상을 부르는 이름입니다. 예: @video1, @Video1, [Video 1]') }); tg.onchange = () => { const v = tg.value.trim() || '@video1', was = tag; tag = tg.value = v; store.set('vtag', v); g = mk(); out.value = retag(out.value, was, v); recount(); for (const k of ['out', 'guide', 'outBrief', 'guideBrief']) if (ai[k]) ai[k] = retag(ai[k], was, v); check(); emit('saved'); }; check();
  const sw = h('input', { type: 'checkbox', className: 'sw', role: 'switch', checked: brief }); sw.onchange = () => { if (job?.kind === 'prompt') { sw.checked = brief; msg.textContent = _t('작성이 끝난 뒤에 바꾸세요.'); return; } store.set('pbrief', sw.checked); openPrompt(); };
  const modes = h('div', { className: 'seg', role: 'radiogroup', 'aria-label': _t('출력 방식') }, PMODE.map(([k, ic, n, t]) => h('button', { type: 'button', role: 'radio', 'aria-checked': String((k === 'text') === text), className: (k === 'text') === text ? 'on' : '', tip: t, onclick: () => { if ((k === 'text') === text) return; if (job?.kind === 'prompt') { msg.textContent = _t('작성이 끝난 뒤에 바꾸세요.'); return; } store.set('pmode', k); openPrompt(); } }, icon(ic, 16), n)));
  const copy = async (s) => { try { await navigator.clipboard.writeText(s); toast(_t('복사했습니다.')); } catch { out.focus(); out.select(); document.execCommand('copy'); toast(_t('복사했습니다.')); } };
  btn.onclick = async () => {
    if (job) { if (job.kind === 'prompt') job.ac.abort(); else msg.textContent = _t('연출이 끝난 뒤에 다시 누르세요.'); return; } if (!stat) await connect(); const j = begin('prompt'), iv = setInterval(() => (msg.textContent = _t`${whoName()} 작성 중 · ${Math.round((Date.now() - j.t0) / 1000)}초`), 500); btn.lastChild.textContent = _t('중단'); let e = null;
    const tag0 = tag, known = text || ai.cast.src === src ? ai.cast?.names : {}, need = text ? [] : askNames(g, known);
    try { const t = (await AI.callAI({ provider: provider(), model: form.model, prompt: text ? rewriteTextOnly(p?.text || '', now, diff, st, lang, hand) : rewritePrompt(p?.text || '', p?.base, now, diff, g.text, tag, lang, brief, hand, need), signal: j.ac.signal })).trim().replace(/^```\w*\n([\s\S]*?)\n?```$/, '$1'); let v = t; if (!text) { const r = readReply(t, need, p?.text || '', tag0); if (!r.body) throw new Error(_t('AI가 본문을 쓰지 않았습니다. 다시 눌러 주세요.')); ai.cast = { src, names: { ...known, ...r.names } }; g = mk(); v = withGuide(retag(r.body, tag0, tag), g); } ai[key] = out.value = v; check(); ai[sig] = mark(); ai[camSig] = camNow; recount(); emit('saved'); } catch (x) { e = x; }
    clearInterval(iv); finish(j); btn.lastChild.textContent = _t('고쳐 쓰기'); msg.textContent = e ? (e.name === 'AbortError' ? _t('중단했습니다.') : e.message) : _t`완료 · ${Math.round((Date.now() - j.t0) / 1000)}초`; if (!e) { if ($('#dlg').open && out.isConnected) chime(); else announce({ title: _t('프롬프트 완성'), text: _t('프롬프트 출력 창에서 확인하고 복사하세요.') }); }
  };
  const about = text ? _t('카메라와 배치를 글로 풀었습니다. 고쳐 쓰기를 누르면 자연스러운 문장으로 정리합니다.') : p ? _t('맨 앞의 두 단락이 프리비즈 참고 안내와 컬러 대응입니다.') : _t('원본 프롬프트가 없어 컷 정보로 채웠습니다.');
  const wait = pending(), D = dialog(_t('프롬프트 출력'), wait.length ? h('div', { className: 'btns' }, h('span', { className: 'note' }, _t`‘${wait.map((q) => q.cam.name).join(', ')}’ 뷰에서 움직인 시점이 아직 카메라에 적용되지 않아 프롬프트에 빠져 있습니다.`), h('button', { onclick: () => { if (job?.kind === 'prompt') { msg.textContent = _t('작성이 끝난 뒤에 바꾸세요.'); return; } wait.forEach((q) => q.apply()); openPrompt(); } }, icon('check', 16), _t('적용'))) : '', h('div', { className: 'btns vrow' }, modes, text ? null : h('label', { className: 'btns vtagl' }, _t('영상 태그'), tg), text ? null : tip(h('label', { className: 'chk' }, sw, _t('카메라 간략히')), _t('프리비즈 영상에 이미 보이는 렌즈, 높이, 거리, 속도는 빼고 샷 크기와 주된 움직임만 짧게 적습니다. 인물의 동작과 연기는 줄이지 않습니다')), h('span', { className: 'note' }, about)), out, cnt, warn, hand.length ? h('details', { open: !ai[key] || note === old }, h('summary', {}, _t`카메라를 직접 수정한 컷 ${hand.length}개. 고쳐 쓰기를 누르면 반영됩니다`), h('ul', { className: 'diff' }, hand.map((q) => h('li', {}, say(q.text, LANG))))) : '', diff.length ? h('details', {}, h('summary', {}, _t`처음 연출한 뒤 바뀐 내용 ${diff.length}개. 고쳐 쓰기를 누르면 반영됩니다`), h('ul', { className: 'diff' }, diff.map((d) => h('li', {}, say(d, LANG))))) : '', h('div', { className: 'btns' }, btn, h('button', { onclick: () => copy(out.value) }, icon('copy', 16), _t('프롬프트 복사')), text ? h('button', { onclick: () => copy(say(st)) }, icon('film', 16), _t('카메라와 배치만 복사')) : null, h('button', { onclick: () => { const a = h('a', { href: URL.createObjectURL(new Blob([out.value], { type: 'text/plain' })), download: _t`${app.project.name}_프롬프트${text ? _t('_글로만') : ''}.txt` }); a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); } }, icon('save', 16), _t('txt로 저장')), msg)); D.classList.add('wide');
}

let asked = false, turn = 0; // asked: Codex까지 확인했는지. GPT를 고르기 전에는 Codex를 실행하지 않는다
async function connect() { const n = ++turn, gpt = form.who === 'gpt'; try { const s = await (await fetch('/api/status' + (gpt ? '?gpt=1' : ''))).json(); if (n !== turn) return; stat = s; asked = gpt; } catch { if (n !== turn) return; conn.hidden = false; conn.textContent = _t('서버에 연결할 수 없습니다. 앱을 다시 실행하세요.'); return; } buildWho(); }
export function init() { soundBtn(); buildScopes(); buildWho(); setGo(); buildHist(); connect(); go.onclick = run; }
export const isBusy = () => !!job;
on('select', () => { if (form.scope === 'sel') buildScopes(); }); on('struct', () => { if (form.scope === 'sel') buildScopes(); });
on('doc', (d) => { ear.cancel(); ta.value = d.ai.draft || ''; buildHist(); if (!d.base) rebase(d); if (d.pending) { const f = d.pending; d.pending = null; setTimeout(f); } });
