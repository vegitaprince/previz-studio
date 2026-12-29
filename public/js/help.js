// 도움말 모드: 켜 두면 버튼이나 설정에 마우스를 올렸을 때 짧은 풍선 글 대신 자세한 설명을 보여 준다
import { _t, LANG, key } from './i18n.js';
import topics from './help/topics.js';
const plain = (t) => t.split('|')[0].trim(), esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), form = (t) => new RegExp('^' + plain(t).split('{}').map(esc).join('(.*)') + '$', 's');
let on = false, texts = null; const exact = new Map(), forms = [], heads = [], named = [], own = []; // 풍선 글 그대로, 빈칸이 있는 풍선 글, 풍선 글의 첫머리, 요소에 적힌 이름, 요소 자체
for (const [id, list] of Object.entries(topics)) for (const q of list) {
  const at = q[0] === '@' ? -1 : q.indexOf('>');
  if (q[0] === '@') own.push([q.slice(1), id]); else if (q[0] === '^') heads.push([_t(q.slice(1)), id]); else if (at > 0) named.push([q.slice(0, at), _t(q.slice(at + 1)), id]); else if (q.includes('{}')) forms.push([form(_t(q)), id]); else exact.set(plain(_t(q)), id);
}
const DRAG = plain(_t('좌우로 드래그, 클릭하면 입력|Shift ×10  Alt ×0.1')), TIME = form(_t('{} ({}분:초:프레임). 314를 입력하면 3초 14프레임'));
const word = (e) => (e.matches('.row') ? e.querySelector('.lb') || e : e).textContent.trim();
function byTip(t) { t = plain(t); if (t.endsWith(DRAG)) t = t.slice(0, -DRAG.length).replace(/ · $/, ''); t = TIME.exec(t)?.[1] ?? t; return exact.get(t) || forms.find(([r]) => r.test(t))?.[1] || heads.find(([s]) => t.startsWith(s))?.[1]; }
function topicAt(e) {
  for (const [s, id] of own) if (e.matches(s)) return id;
  for (const [s, t, id] of named) if (e.matches(s) && (word(e) === t || word(e) === t.split(' (')[0] || (e.dataset.tip && plain(e.dataset.tip) === t))) return id;
  const id = e.dataset.tip && byTip(e.dataset.tip); if (id) return id;
  if (e.matches('.num')) { const t = exact.get(e.querySelector('span')?.textContent.trim()); if (t) return t; }
  if (e.matches('.row')) { const t = exact.get(word(e)); if (t) return t; const c = e.querySelectorAll('.ctl [data-tip]'); if (c.length === 1) return topicAt(c[0]); }
  return null;
}
export const helping = () => on;
export async function setHelp(v) { if (v && !texts) texts = (await import(`./help/${LANG}.js`)).default; on = v; document.documentElement.classList.toggle('helping', on); }
// 마우스 아래에서 바깥쪽으로 올라가며 설명이 있는 가장 가까운 것을 찾는다
export function helpFor(t) { for (let e = t; on && e?.dataset && e !== document.body; e = e.parentElement) { const id = topicAt(e); if (id && texts[id]) return { el: e, id, title: key(texts[id][0]), body: key(texts[id][1]) }; if (e.dataset.tip && !e.closest('.row')) return null; } return null; }
