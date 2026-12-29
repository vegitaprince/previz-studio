// 화면 언어. 코드의 한글 문구가 그대로 번역표의 열쇠다. 이름, 대사, 프롬프트처럼 사용자가 쓴 글은 거치지 않는다
export const LANGS = { ko: '한국어', en: 'English', ja: '日本語' };
let v = 'ko'; try { v = JSON.parse(localStorage.getItem('previz.lang')) || 'ko'; } catch { /* 시험 환경 */ }
export const LANG = LANGS[v] ? v : 'ko';
const D = LANG === 'ko' ? {} : (await import(`./lang/${LANG}.js`)).default;
// 맥에서는 단축키와 윈도우에만 있는 것의 이름을 바꿔 보여 준다. 번역표는 그대로 둔다
export const MAC = typeof document !== 'undefined' && /Mac/.test(navigator.userAgent);
export const macText = (s) => s.replace(/\bCtrl\b/g, 'Cmd').replace(/\bAlt\b/g, 'Option').replace(/PowerShell/g, { ko: '터미널', en: 'Terminal', ja: 'ターミナル' }[LANG]).replace(/press (?=Win\+H)/g, 'use ').replace(/Win\+H ?\([^)]*\)/g, { ko: '맥의 받아쓰기', en: 'Mac dictation', ja: 'Macの音声入力' }[LANG]).replace(/윈도우 (?=저장 창|파일 창)|Windows (?=save dialog|file dialog)|Windowsの(?=保存画面|ファイル画面)/g, '').replace(/윈도우 설정 > 시간 및 언어 > 음성/, '시스템 설정 > 손쉬운 사용 > 말하기').replace(/Windows Settings > Time & language > Speech/, 'System Settings > Accessibility > Spoken Content').replace(/Windowsの設定 > 時刻と言語 > 音声認識/, 'システム設定 > アクセシビリティ > 読み上げ');
export const key = (s) => (MAC ? macText(s) : s);
const plain = (k) => k.replace(/##\w+$/, ''); // '계단##step': 한글은 같지만 뜻이 다른 말을 구분하는 꼬리표
const fill = (s, a) => { let i = 0; return s.replace(/\{\}/g, () => String(a[i++])); };
// _t('글') 또는 _t`값이 ${든} 글`
export function _t(s, ...a) { const k = Array.isArray(s) ? s.join('{}') : s, t = Object.hasOwn(D, k) ? D[k] : plain(k); const u = key(t); return a.length ? fill(u, a) : u; }
// 서버와 불러오기 작업자가 보낸 한글 오류: 통째로, 틀에 맞춰, 앞부분만 순서로 찾는다
export function te(m) {
  const s = String(m ?? ''); if (LANG === 'ko' || !/[가-힣]/.test(s)) return s; if (Object.hasOwn(D, s)) return D[s];
  for (const k in D) if (k.includes('{}') && /[가-힣]{2}/.test(k)) { const q = new RegExp('^' + k.split('{}').map((x) => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('(.*?)') + '$', 's').exec(s); if (q) return fill(D[k], q.slice(1).map(te)); }
  const k = Object.keys(D).filter((x) => /[.:] $/.test(x) && s.startsWith(x)).sort((a, b) => b.length - a.length)[0]; return k ? D[k] + te(s.slice(k.length)) : s;
}
if (typeof document !== 'undefined') {
  document.documentElement.lang = LANG; document.title = 'Moo-Previz';
  for (const e of document.querySelectorAll('body > [aria-label], #side [aria-label]')) e.setAttribute('aria-label', _t(e.getAttribute('aria-label')));
}
