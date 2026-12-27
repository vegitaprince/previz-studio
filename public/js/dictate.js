// 음성 입력: 브라우저의 음성 인식으로 말한 내용을 입력칸의 커서 자리에 적는다
import { _t, LANG } from './i18n.js';
const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
const WHY = { 'not-allowed': _t('마이크가 막혀 있습니다. 단독 실행 앱이나 크롬에서 열고 마이크를 허용하세요. 이 창에서는 입력칸을 누르고 Win+H(윈도우 음성 입력)를 쓸 수 있습니다.'), 'audio-capture': _t('마이크를 찾지 못했습니다. 연결을 확인하세요.') }, NOPE = _t('이 창에서는 음성 인식을 쓸 수 없습니다. 단독 실행 앱에서 쓰거나, 입력칸을 누르고 Win+H(윈도우 음성 입력)를 쓰세요.');

export function dictation(ta, show) { // show(듣는 중인가, 오류 글)
  let rec = null, mic = null, turn = 0, a = '', b = '', said = '', quick = 0;
  const mark = () => { const i = ta.selectionStart ?? ta.value.length, j = ta.selectionEnd ?? i; a = ta.value.slice(0, i); b = ta.value.slice(j); said = ''; if (a && !/\s$/.test(a)) a += ' '; };
  const put = (mid) => { const s = (said + mid).replace(/\s+/g, ' ').trimStart(); if (!s) return; ta.value = a + s + b; const at = (a + s).length; ta.setSelectionRange(at, at); ta.scrollTop = b ? ta.scrollTop : ta.scrollHeight; ta.dispatchEvent(new CustomEvent('dictated')); };
  const halt = (err = '') => { const r = rec; rec = null; turn++; show(false, err); return r; };
  const shut = () => { mic?.getTracks().forEach((k) => k.stop()); mic = null; };
  function open() {
    const r = new SR(), t0 = Date.now(); rec = r; r.lang = { ko: 'ko-KR', en: 'en-US', ja: 'ja-JP' }[LANG]; r.continuous = true; r.interimResults = true; let bad = '';
    r.onresult = (e) => { if (r.dead) return; let mid = ''; for (let i = e.resultIndex; i < e.results.length; i++) { const x = e.results[i]; if (x.isFinal) said += x[0].transcript.trim() + ' '; else mid += x[0].transcript; } quick = 0; put(mid); };
    r.onerror = (e) => { if (e.error !== 'no-speech' && e.error !== 'aborted') bad = WHY[e.error] || NOPE; };
    r.onend = () => { if (rec !== r) { if (!rec) shut(); return; } if (bad) { halt(bad); shut(); return; } quick = Date.now() - t0 < 700 ? quick + 1 : 0; if (quick > 2) { halt(NOPE); shut(); } else open(); }; // 말이 없어 저절로 끊기면 이어서 듣는다
    try { r.start(mic.getAudioTracks()[0]); } catch { try { r.start(); } catch { halt(NOPE); shut(); } }
  }
  ta.addEventListener('input', () => { if (rec) mark(); });
  return {
    on: () => !!rec,
    async start() {
      if (rec) return; if (!SR || !navigator.mediaDevices) { show(false, NOPE); return; } const me = ++turn; ta.focus(); rec = { stop() {}, abort() {} };
      try { const m = await navigator.mediaDevices.getUserMedia({ audio: true }); if (me !== turn) { m.getTracks().forEach((k) => k.stop()); return; } shut(); mic = m; } catch (e) { if (me === turn) halt(WHY[/NotFound|NotReadable/.test(e.name) ? 'audio-capture' : 'not-allowed']); return; }
      mark(); quick = 0; open(); if (rec) show(true);
    },
    stop() { halt()?.stop(); }, // 마지막 말까지 받아 적는다
    cancel() { const r = rec && halt(); if (r) { r.dead = true; r.abort(); } },
  };
}
