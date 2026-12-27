// 화면 언어. 코드의 한글 문구가 그대로 번역표의 열쇠다. 이름, 대사, 프롬프트처럼 사용자가 쓴 글은 거치지 않는다
export const LANGS = { ko: '한국어', en: 'English', ja: '日本語' };
let v = 'ko'; try { v = JSON.parse(localStorage.getItem('previz.lang')) || 'ko'; } catch { /* 시험 환경 */ }
export const LANG = LANGS[v] ? v : 'ko';
const D = LANG === 'ko' ? {} : (await import(`./lang/${LANG}.js`)).default;
const plain = (k) => k.replace(/##\w+$/, ''); // '계단##step': 한글은 같지만 뜻이 다른 말을 구분하는 꼬리표
const fill = (s, a) => { let i = 0; return s.replace(/\{\}/g, () => String(a[i++])); };
// _t('글') 또는 _t`값이 ${든} 글`
export function _t(s, ...a) { const k = Array.isArray(s) ? s.join('{}') : s, t = Object.hasOwn(D, k) ? D[k] : plain(k); return a.length ? fill(t, a) : t; }
// 서버와 불러오기 작업자가 보낸 한글 오류: 통째로, 틀에 맞춰, 앞부분만 순서로 찾는다
export function te(m) {
  const s = String(m ?? ''); if (LANG === 'ko' || !/[가-힣]/.test(s)) return s; if (Object.hasOwn(D, s)) return D[s];
  for (const k in D) if (k.includes('{}') && /[가-힣]{2}/.test(k)) { const q = new RegExp('^' + k.split('{}').map((x) => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('(.*?)') + '$', 's').exec(s); if (q) return fill(D[k], q.slice(1).map(te)); }
  const k = Object.keys(D).filter((x) => /[.:] $/.test(x) && s.startsWith(x)).sort((a, b) => b.length - a.length)[0]; return k ? D[k] + te(s.slice(k.length)) : s;
}
if (typeof document !== 'undefined') {
  document.documentElement.lang = LANG; document.title = _t('프리비즈 스튜디오');
  for (const e of document.querySelectorAll('body > [aria-label], #side [aria-label]')) e.setAttribute('aria-label', _t(e.getAttribute('aria-label')));
}
