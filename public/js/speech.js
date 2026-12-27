// 대사 음성: 브라우저(운영체제)에 들어 있는 음성으로 재생 시간에 맞춰 읽는다
import { _t } from './i18n.js';
import { app } from './state.js';
import { store, toast } from './ui.js';
import { linePlan, units, rests } from './lines.js';

const S = window.speechSynthesis || null, LEAD = 0.05; let voices = [], on = store.get('voice', true), cal = store.get('cps', {}), last = 0, plan = [], cur = null, warned = false;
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
function say(q, from = 0) {
  if (!S) return; const v = voiceFor(q.who, q.line.text); if (!v) { if (!warned) { warned = true; toast(_t('이 컴퓨터에 쓸 수 있는 음성이 없습니다. 윈도우 설정 > 시간 및 언어 > 음성에서 추가할 수 있습니다.')); } return; }
  let s = q.line.text; if (from > 0.25) { const w = s.split(/(?<=\s)/), n = Math.floor(w.length * from / q.dur); s = w.slice(n).join(''); if (!s.trim()) return; } // 중간부터 재생하면 그만큼 건너뛴 단어부터
  S.cancel(); const u = new SpeechSynthesisUtterance(s); u.voice = v; u.lang = v.lang; const E = engine(v, q.rate); u.rate = E.rate; u.pitch = q.pitch; u.volume = q.vol; const me = (cur = { u }); let t0 = 0;
  u.onstart = () => { t0 = performance.now(); }; u.onend = () => { if (cur !== me) return; cur = null; const sec = (performance.now() - t0) / 1000, n = units(s); if (!t0 || s !== q.line.text || n < 5) return; const c = n / Math.max(0.3, (sec - tail(v) / E.real) * E.real - rests(s)); if (c > 2 && c < 12) { cal[v.name] = +((cal[v.name] || c) * 0.6 + c * 0.4).toFixed(2); store.set('cps', cal); app.dirty = true; } };
  S.speak(u);
}
export function stop() { if (cur) { cur = null; S?.cancel(); } }
export function begin(t) { stop(); plan = linePlan(app.project, cps()); last = t + LEAD; if (!on) return; const q = plan.findLast((x) => x.start <= t + LEAD && x.start + x.dur > t + 0.3); if (q) say(q, Math.max(0, t - q.start)); }
export function tick(t) { const e = t + LEAD; if (on && e > last) { const q = plan.findLast((x) => x.start > last && x.start <= e); if (q) say(q); } last = e; }
// 출력용: a~b초 구간에서 들리는 대사. 재생할 때처럼 다음 대사가 시작하면 앞 대사는 끊긴다
export function voiceTrack(pr, a, b) {
  const P = linePlan(pr, cps()); return P.flatMap((q, i) => {
    const v = voiceFor(q.who, q.line.text), use = v?.localService ? v : voiceFor(null, q.line.text), end = Math.min(b, P[i + 1]?.start ?? b), from = Math.max(a, q.start); if (!q.line.text.trim() || end <= from || q.start + q.dur * 1.6 + 1 < a) return []; if (!use) throw new Error(_t('이 컴퓨터에 쓸 수 있는 음성이 없습니다.'));
    return [{ text: q.line.text, voice: use.name, rate: engine(use, q.rate).n, pitch: Math.trunc(q.pitch * 10 - 10 + 1e-6), vol: q.vol * 100, at: from - a, skip: from - q.start, len: end - from }];
  });
}
export const preview = (q) => { app.playing = false; setTimeout(() => say(q), 60); };
export const debug = () => ({ cur, cal, plan });
