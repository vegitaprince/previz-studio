// 대사: 말투와 상황에서 속도·높이·크기를 정하고, 타임라인 위의 시작과 예상 길이를 계산한다 (화면 없이 시험할 수 있게 분리)
import { _t } from './i18n.js';
import { layout, byId, val, poseAt, isPerson, clamp, totalDur } from './model.js';

export const MOODS = { // r 속도, p 높이, v 크기
  auto: { n: _t('자동'), r: 1, p: 1, v: 1 }, calm: { n: _t('차분하게'), r: 0.9, p: 0.97, v: 0.9 }, whisper: { n: _t('속삭이듯'), r: 0.85, p: 0.95, v: 0.4 }, sad: { n: _t('슬프게'), r: 0.8, p: 0.9, v: 0.75 }, hesitant: { n: _t('머뭇거리며'), r: 0.75, p: 1, v: 0.8 }, tired: { n: _t('지쳐서'), r: 0.78, p: 0.88, v: 0.75 },
  happy: { n: _t('밝게'), r: 1.1, p: 1.15, v: 1 }, urgent: { n: _t('다급하게'), r: 1.35, p: 1.08, v: 1 }, scared: { n: _t('겁에 질려'), r: 1.22, p: 1.2, v: 0.85 }, angry: { n: _t('화내며'), r: 1.15, p: 0.92, v: 1 }, shout: { n: _t('외치며'), r: 1.05, p: 1.15, v: 1 },
};
const PITCH = [1, 0.75, 1.25, 0.6, 1.4, 0.88, 1.12]; // 기본 음성이 하나뿐이어도 인물마다 높이를 달리해 구분한다
export const pitchOf = (pr, o) => o?.voice?.pitch ?? (o ? PITCH[Math.max(0, pr.objects.filter(isPerson).indexOf(o)) % PITCH.length] : 1);
export const units = (s) => (s.match(/[가-힣ぁ-んァ-ヶ一-龥]/g) || []).length + (s.match(/[a-z]+/gi) || []).reduce((a, w) => a + Math.max(1, w.length / 2.6), 0) + (s.match(/\d/g) || []).length * 1.3; // 말하는 음절 수
export const rests = (s) => (s.trim().slice(0, -1).match(/[,，、]/g) || []).length * 0.65 + (s.trim().replace(/[.!?…。]+$/, '').match(/[.!?…。]+/g) || []).length; // 쉼표와 문장 사이 쉼(초). 윈도우 한국어 음성으로 잰 값
export const speakTime = (s, rate, cps = 5.8) => 0.05 + (units(s) / cps + rests(s)) / rate;

// 실제 소리를 재는 함수(speech.js). 잰 값이 없으면 null 을 주고, 그때만 음절 수로 어림한다
let ear = null; export const listen = (f) => { ear = f; };
export const lineTime = (who, text, rate, cps, d) => ear?.(who, text, rate, d) ?? speakTime(text, rate, cps); // 말소리가 나기 시작해서 끝날 때까지(초)

// 띠 길이를 dur 초로 맞추는 말 속도. 너무 느리거나 빠르면 한계에서 멈춘다
export function fitRate(pr, l, dur, cps = 5.8) {
  const o = byId(pr, l.who), own = o?.voice?.rate || 1; if (ear?.(o, l.text, 1) != null) { let b = null; for (let n = -8; n <= 8; n++) { const real = 3 ** (n / 10), t = lineTime(o, l.text, real, cps); if (!b || Math.abs(t - dur) < Math.abs(b.dur - dur)) b = { rate: real / own, real, dur: t }; } return b; } // 윈도우 음성은 속도가 단계로만 바뀌므로 실제로 낼 수 있는 길이 중 가장 가까운 것
  const real = clamp((speakTime(l.text, 1, cps) - 0.05) / Math.max(0.05, dur - 0.05), 0.4, 2.5); return { rate: real / own, real, dur: speakTime(l.text, real, cps) };
}
// 자동 속도: 말투 × 상황(달리는 중, 누워 있음, 문장 부호) → 그래도 컷보다 길면 조금 더 빠르게
export function delivery(pr, q, l, cps, limit) {
  const o = byId(pr, l.who), m = MOODS[l.mood] || MOODS.auto, why = []; let p = m.p, v = m.v; const own = o?.voice?.rate || 1;
  if (l.rate) return { rate: clamp(l.rate * own, 0.4, 2.5), pitch: clamp(pitchOf(pr, o) * p, 0.1, 2), vol: v, why: [_t('직접 정한 속도')], who: o };
  let r = m.r * own; if (l.mood && l.mood !== 'auto') why.push(m.n); else if (/…|\.\.\./.test(l.text)) { r *= 0.85; why.push(_t('말줄임표')); } else if (/!/.test(l.text)) { r *= 1.1; p *= 1.05; why.push(_t('느낌표')); }
  if (o) { const t = q.clip.srcIn + l.at * q.clip.speed, d = 0.15, go = Math.hypot(...['pos.x', 'pos.z'].map((k) => val(o, k, t + d) - val(o, k, t - d))) / (2 * d) * q.clip.speed; if (go > 2.5) { r *= 1.15; why.push(_t('달리는 중')); } else if (isPerson(o) && o.type === 'person' && ['lie', 'floor'].includes(poseAt(o, t))) { r *= 0.92; why.push(_t('바닥에 있음')); } }
  const T = (x) => lineTime(o, l.text, x, cps), room = Math.max(0.2, q.end - q.start - l.at), hard = Math.max(0.2, limit - q.start - l.at);
  if (T(r) > room) { r *= Math.min(1.3, T(r) / room); why.push(_t('컷 길이에 맞춤')); } if (T(r) > hard) { r *= T(r) / hard; if (!why.includes(_t('컷 길이에 맞춤'))) why.push(_t('다음 대사에 맞춤')); for (let i = 0; i < 3 && r < 2 && T(r) > hard + 0.02; i++) r *= 1.06; }
  return { rate: clamp(r, 0.5, 2), pitch: clamp(pitchOf(pr, o) * p, 0.1, 2), vol: v, why, who: o };
}
export function linePlan(pr, cps = 5.8) { // 편집 시간 순서로 정리한 모든 대사
  const L = layout(pr).flatMap((q) => (q.clip.lines || []).map((line) => ({ q, line, start: q.start + line.at }))).sort((a, b) => a.start - b.start), end = totalDur(pr);
  return L.map((x, i) => { const limit = Math.min(end, L[i + 1]?.start ?? end), d = delivery(pr, x.q, x.line, cps, limit), dur = lineTime(d.who, x.line.text, d.rate, cps, d); return { ...x, ...d, dur, over: x.start + dur > limit + 0.12 }; });
}
