// 데이/나이트. 캔버스(타임라인)도 CSS 변수와 같은 색을 쓴다
import { app, emit } from './state.js';
import { LANG } from './i18n.js';
export const C = {};
const names = ['paper', 'sheet', 'raise', 'well', 'ink', 'ink2', 'ink3', 'line', 'hair', 'red', 'sel', 'acc', 'accb', 'pick', 'vp', 'ax', 'ay', 'az', 'key'];
export function readTheme() { const s = getComputedStyle(document.documentElement); for (const n of names) C[n] = s.getPropertyValue('--' + n).trim(); const f = LANG === 'ja' ? '"Noto Sans JP","Yu Gothic UI","Meiryo","Malgun Gothic",sans-serif' : '"Noto Sans KR","Malgun Gothic",sans-serif'; C.num = '11px "Segoe UI",' + f; C.txt = '11.5px ' + f; C.txtb = '600 12px ' + f; }
export const theme = () => document.documentElement.dataset.theme;
export function setTheme(t) { const r = document.documentElement; r.classList.add('swap'); r.dataset.theme = t; void r.offsetWidth; setTimeout(() => r.classList.remove('swap'), 60); try { localStorage.setItem('previz.theme', t); } catch { /* 저장 불가 */ } readTheme(); app.dirty = true; emit('theme'); }
export const tint = (hex, a) => hex + Math.round(a * 255).toString(16).padStart(2, '0'); // 반투명 색 (캔버스용)
let t0 = null; try { t0 = localStorage.getItem('previz.theme'); } catch { /* 없음 */ } document.documentElement.dataset.theme = t0 || 'night'; readTheme();
