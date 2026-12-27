// 대사 음성: 윈도우 음성으로 만든 소리를 미리 받아 두고, 앞뒤 침묵을 뺀 진짜 말소리를 띠의 왼쪽 끝에 맞춰 튼다.
// 띠 길이도 이 소리에서 잰 값이고, 출력 영상에도 같은 소리가 들어간다. 소리를 받을 수 없으면 브라우저 음성으로 읽는다
import { _t } from './i18n.js';
import { app } from './state.js';
import { store, toast } from './ui.js';
import { linePlan, listen, units, rests } from './lines.js';

const S = window.speechSynthesis || null, LEAD = 0.05, AHEAD = 0.15; let voices = [], on = store.get('voice', true), cal = store.get('cps', {}), last = 0, plan = [], cur = null, warned = false;
const load = () => { voices = S ? S.getVoices() : []; }; load(); S?.addEventListener?.('voiceschanged', load); addEventListener('pagehide', () => S?.cancel());
export const list = () => { if (!voices.length) load(); return voices; };
export const voiceOn = () => on;
export function setVoice(v) { on = v; store.set('voice', v); if (!v) stop(); else if (app.playing) begin(app.editT); }
const lang = (s) => (/[가-힣]/.test(s) ? 'ko' : /[ぁ-んァ-ヶ]/.test(s) ? 'ja' : /[一-龥]/.test(s) ? 'zh' : /[a-z]/i.test(s) ? 'en' : 'ko');
// 인물에게 정한 음성 → 대사 언어의 내장 음성 → 한국어 음성. 인터넷 음성은 직접 고른 경우에만 쓴다
export function voiceFor(o, text) { const V = list(), loc = V.filter((v) => v.localService), l = lang(text), by = (k) => loc.find((v) => v.lang.toLowerCase().startsWith(k)); return (o?.voice?.name && V.find((v) => v.name === o.voice.name)) || by(l) || by('ko') || loc[0] || null; }
export const cps = () => cal[voiceFor(null, '가')?.name] || 5.8; // 이 음성이 보통 속도로 1초에 읽는 음절 수. 실제로 읽은 시간을 재서 맞춰 간다
const WIN = /Windows/.test(navigator.userAgent), tail = (v) => (WIN && v.localService ? 0.85 : 0.1); // 이 음성은 말이 끝난 뒤 0.85초쯤 조용히 더 끈다
// 윈도우 음성은 속도를 21단계로만 받고 1.5를 줘도 1.1배만 빨라진다. 원하는 배속이 실제로 나오는 값으로 바꿔 준다
const engine = (v, s) => { if (!WIN || !v.localService) return { rate: s, real: s, n: 0 }; const n = Math.max(-9, Math.min(9, Math.round(10 * Math.log(s) / Math.log(3)))); return { rate: 10 ** ((n + Math.sign(n) * 0.2) / 10), real: 3 ** (n / 10), n }; };

// ── 실제 소리: 같은 음성·속도·높이·크기·글이면 한 번만 만든다 ──
const bank = new Map(), base = new Map(), want = new Map(); let flying = new Set(), busy = null, timer = 0, fails = 0, onEar = null, ac = null, live = null, turn = 0;
function spec(who, text, rate, d) { const v = WIN && text.trim() ? voiceFor(who, text) : null; if (!v?.localService) return null; const s = { text, voice: v.name, rate: engine(v, rate).n, pitch: Math.trunc((d?.pitch ?? 1) * 10 - 10 + 1e-6), vol: Math.round((d?.vol ?? 1) * 100) }; s.key = [s.voice, s.rate, s.pitch, s.vol, text].join('|'); return s; }
function ask(s) { if (fails > 2 || want.has(s.key) || flying.has(s.key)) return; want.set(s.key, s); if (!busy) { clearTimeout(timer); timer = setTimeout(flush, 120); } }
function flush() {
  clearTimeout(timer); const L = [...want.values()].slice(-40); want.clear(); if (!L.length || busy) return; flying = new Set(L.map((s) => s.key));
  busy = fetch('/api/say', { method: 'POST', body: JSON.stringify({ lines: L }) }).then(async (r) => { const j = await r.json(); if (!r.ok) throw new Error(j.error); return j.lines; }).then((R) => {
    fails = 0; R.forEach((r, i) => { const s = L[i], b = atob(r.pcm), u = new Uint8Array(b.length); for (let k = 0; k < b.length; k++) u[k] = b.charCodeAt(k); bank.set(s.key, { dur: r.dur, sr: r.sr, pcm: new Int16Array(u.buffer) }); base.set(s.voice + '|' + s.text, { n: s.rate, dur: r.dur });
      const n = units(s.text), c = n / Math.max(0.1, r.dur * 3 ** (s.rate / 10) - rests(s.text)); if (n >= 5 && c > 2 && c < 12) { cal[s.voice] = +((cal[s.voice] || c) * 0.6 + c * 0.4).toFixed(2); store.set('cps', cal); } });
    for (const k of bank.keys()) { if (bank.size <= 800) break; bank.delete(k); }
  }).catch((e) => { fails++; console.warn(e.message); }).finally(() => { busy = null; flying = new Set(); app.dirty = true; onEar?.(); if (want.size) timer = setTimeout(flush, 120); });
}
// 말소리 길이(초). 같은 글의 다른 속도를 잰 적이 있으면 그 값에서 바로 계산한다 (윈도우 음성은 한 단계에 3^(1/10)배)
listen((who, text, rate, d) => { const s = spec(who, text, rate, d); if (!s) return null; const hit = bank.get(s.key); if (hit) return hit.dur; if (d) ask(s); const b = base.get(s.voice + '|' + text); return b ? b.dur * 3 ** ((b.n - s.rate) / 10) : null; });
export const onHeard = (f) => { onEar = f; };
export async function ready(pr) { for (let i = 0; i < 10; i++) { linePlan(pr, cps()); if (!busy) flush(); if (!busy) return; await busy; } } // 출력 전에 모든 대사를 실제 소리로 재 둔다
const sound = (q) => { const s = spec(q.who, q.line.text, q.rate, q); return s && bank.get(s.key); };
function audio() { ac ||= new AudioContext(); if (ac.state !== 'running') ac.resume(); return ac; }
// wait 초 뒤에 말소리가 들리게 튼다. from: 말소리의 몇 초째부터
function speak(q, from = 0, wait = 0) {
  const b = sound(q), me = turn; if (!b) { setTimeout(() => { if (me === turn) say(q, from); }, Math.max(0, wait - LEAD) * 1000); return; } if (from >= b.dur) return;
  const A = audio(), t0 = performance.now(), go = () => { if (me !== turn) return; const late = (performance.now() - t0) / 1000, w = wait - late - Math.min(0.2, A.outputLatency || A.baseLatency || 0), at = A.currentTime + Math.max(0, w), skip = from + Math.max(0, late - wait); if (skip >= b.dur) return;
    const buf = A.createBuffer(1, b.pcm.length, b.sr), f = buf.getChannelData(0); for (let i = 0; i < f.length; i++) f[i] = b.pcm[i] / 32768; const src = A.createBufferSource(); src.buffer = buf; src.connect(A.destination); live?.stop(at); live = src; src.onended = () => { if (live === src) live = null; }; src.start(at, skip); };
  if (A.state === 'running') go(); else A.resume().then(go); // 소리 장치가 켜지는 데 걸린 시간만큼은 건너뛴다
}
function say(q, from = 0) { // 브라우저 음성으로 읽기 (소리를 미리 받지 못했을 때)
  if (!S) return; const v = voiceFor(q.who, q.line.text); if (!v) { if (!warned) { warned = true; toast(_t('이 컴퓨터에 쓸 수 있는 음성이 없습니다. 윈도우 설정 > 시간 및 언어 > 음성에서 추가할 수 있습니다.')); } return; }
  let s = q.line.text; if (from > 0.25) { const w = s.split(/(?<=\s)/), n = Math.floor(w.length * from / q.dur); s = w.slice(n).join(''); if (!s.trim()) return; } // 중간부터 재생하면 그만큼 건너뛴 단어부터
  S.cancel(); const u = new SpeechSynthesisUtterance(s); u.voice = v; u.lang = v.lang; const E = engine(v, q.rate); u.rate = E.rate; u.pitch = q.pitch; u.volume = q.vol; const me = (cur = { u }); let t0 = 0;
  u.onstart = () => { t0 = performance.now(); }; u.onend = () => { if (cur !== me) return; cur = null; const sec = (performance.now() - t0) / 1000, n = units(s); if (!t0 || s !== q.line.text || n < 5) return; const c = n / Math.max(0.3, (sec - tail(v) / E.real) * E.real - rests(s)); if (c > 2 && c < 12) { cal[v.name] = +((cal[v.name] || c) * 0.6 + c * 0.4).toFixed(2); store.set('cps', cal); app.dirty = true; } };
  S.speak(u);
}
export function stop() { turn++; if (live) { try { live.stop(); } catch { /* 이미 끝남 */ } live = null; } if (cur) { cur = null; S?.cancel(); } }
export function begin(t) { stop(); plan = linePlan(app.project, cps()); last = t + 1e-4; if (!on) return; if (plan.length) audio(); const q = plan.findLast((x) => x.start <= last); if (q && q.start + q.dur > t + 0.05) speak(q, Math.max(0, t - q.start)); }
export function tick(t) { const e = t + AHEAD; if (e <= last) return; if (on) for (const q of plan) if (q.start > last && q.start <= e) speak(q, 0, q.start - t); last = e; } // 조금 앞서 예약해 화면이 버벅여도 소리는 제때 난다
// 출력용: a~b초 구간에서 들리는 대사. 재생할 때처럼 다음 대사가 시작하면 앞 대사는 끊긴다
export function voiceTrack(pr, a, b) {
  const P = linePlan(pr, cps()); return P.flatMap((q, i) => {
    const v = voiceFor(q.who, q.line.text), use = v?.localService ? v : voiceFor(null, q.line.text), end = Math.min(b, P[i + 1]?.start ?? b), from = Math.max(a, q.start); if (!q.line.text.trim() || end <= from || q.start + q.dur * 1.6 + 1 < a) return []; if (!use) throw new Error(_t('이 컴퓨터에 쓸 수 있는 음성이 없습니다.'));
    return [{ text: q.line.text, voice: use.name, rate: engine(use, q.rate).n, pitch: Math.trunc(q.pitch * 10 - 10 + 1e-6), vol: q.vol * 100, at: from - a, skip: from - q.start, len: end - from }];
  });
}
export const preview = (q) => { app.playing = false; stop(); audio(); setTimeout(async () => { const me = turn, s = spec(q.who, q.line.text, q.rate, q); for (let i = 0; i < 3 && s && !bank.has(s.key); i++) { ask(s); if (!busy) flush(); if (!busy) break; await busy; } if (me === turn) speak(q); }, 60); };
export const debug = () => ({ cur, cal, plan, live, waiting: !!busy || want.size > 0, heard: bank.size, fails });
