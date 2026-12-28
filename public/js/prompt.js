// 프롬프트 출력: 처음 입력한 프롬프트 + 그때의 씬 ↔ 지금 씬을 비교해 바뀐 사실만 다시 써 넣는다
import { val, byId, clipOut, layout, heading, targetPos, folderOf, lab, poseAt, isPerson, tall, actionOf, subject, subjectName } from './facts.js';
import { rawPose, vfov, worldPoint } from './rig.js';
import { handCams } from './hand.js';
const MOOD = { calm: '차분하게', whisper: '속삭이듯', sad: '슬프게', hesitant: '머뭇거리며', tired: '지쳐서', happy: '밝게', urgent: '다급하게', scared: '겁에 질려', angry: '화내며', shout: '외치며' }; // 사실 문장은 화면 언어와 상관없이 한글로 적어 비교한다

const r1 = (v) => (Math.round(v * 10) / 10).toFixed(1).replace(/\.0$/, ''), sec = (v) => (Math.round(v * 10) / 10) + '초', side = (d) => (d > 0 ? '오른쪽' : '왼쪽');
const lens = (f) => (f < 31 ? '광각' : f < 45 ? '표준' : f < 75 ? '준망원' : '망원');
const eul = (n) => { const c = n.charCodeAt(n.length - 1) - 0xac00; return c >= 0 && c < 11172 ? (c % 28 ? '을' : '를') : /[013678]$/.test(n) ? '을' : /\d$/.test(n) ? '를' : '을(를)'; };
// 같은 대상을 나타내는 오브젝트들은 글에서 한 이름으로 부른다
const oneName = (text, objects) => objects.filter((o) => o.as && o.as !== o.name).sort((a, b) => b.name.length - a.name.length).reduce((t, o) => t.split(o.name + eul(o.name)).join(o.as + eul(o.as)).split(o.name).join(o.as), text);
const twins = (now) => { const L = now.objects.filter((o) => o.as); return L.length ? `- These previz objects are stand-ins of one and the same subject, swapped only for another pose or state. Write them as ONE continuous subject and never mention a swap, a second person or an object being added or removed: ${L.map((o) => `"${o.name}" = ${o.as}`).join(', ')}.\n` : ''; };
// 카메라 속도의 흐름과 중간에 꺾이는 지점
function flowText(P, a, b, dur, fwd, right) {
  const N = 48, pts = Array.from({ length: N + 1 }, (_, i) => P(a + (b - a) * i / N)), D = (p, q) => Math.hypot(...q.map((v, i) => v - p[i])), st = pts.slice(1).map((p, i) => D(pts[i], p)), L = st.reduce((x, y) => x + y, 0), out = []; if (L < 0.3) return out;
  const sp = (i, j) => st.slice(i, j).reduce((x, y) => x + y, 0) / (j - i) * N / L, s = sp(0, 6), m = Math.max(...Array.from({ length: 7 }, (_, i) => sp(i * 6, i * 6 + 12))), e = sp(42, 48);
  const S = s < 0.12 ? '멈춘 상태에서 출발' : s < 0.85 ? '느리게 움직이며 시작' : s > 1.3 ? '빠르게 시작' : '', E = e < 0.12 ? '끝에서 완전히 멈춤' : e < 0.85 ? '끝에서 느려지지만 멈추지 않음' : e > 1.3 ? '점점 빨라지며 끝남' : '';
  out.push(m > 1.12 || S || E ? '속도 ' + [S, m > 1.12 && s < m && e < m ? '중반에 가장 빠름' : '', E].filter(Boolean).join(', ') : '일정한 속도');
  const chord = D(pts[0], pts[N]); if (L > chord * 1.18 + 0.2) { let k = 0, far = -1; const u = pts[N].map((v, i) => (v - pts[0][i]) / (chord || 1)); pts.forEach((p, i) => { const r = p.map((v, j) => v - pts[0][j]), t = r.reduce((x, v, j) => x + v * u[j], 0), o = Math.hypot(...r.map((v, j) => v - t * u[j])); if (o > far) { far = o; k = i; } });
    const leg = (p, q) => { const d = q.map((v, i) => v - p[i]), F = d[0] * fwd[0] + d[2] * fwd[1], R = d[0] * right[0] + d[2] * right[1]; return [Math.abs(F) > 0.2 && (F > 0 ? '앞으로 ' : '뒤로 ') + r1(Math.abs(F)) + 'm', Math.abs(R) > 0.2 && side(R) + '으로 ' + r1(Math.abs(R)) + 'm', Math.abs(d[1]) > 0.2 && (d[1] > 0 ? '위로 ' : '아래로 ') + r1(Math.abs(d[1])) + 'm'].filter(Boolean).join(' '); };
    const A = leg(pts[0], pts[k]), B = leg(pts[k], pts[N]); if (A && B) out.push(`휘는 궤적: ${sec(Math.round(dur * k / N * 10) / 10)}까지 ${A}, 이후 ${B}`); }
  return out;
}
// 컷 하나를 카메라 용어로 설명
export function describeCut(pr, q) {
  const c = byId(pr, q.clip.cam), a = q.clip.srcIn, b = clipOut(q.clip), P = (t) => ['x', 'y', 'z'].map((k) => val(c, 'pos.' + k, t)), o = byId(pr, c.target), f0 = val(c, 'focal', a), f1 = val(c, 'focal', b - 1e-3), out = [];
  const p0 = P(a), p1 = P(b - 1e-3), d = p1.map((v, i) => v - p0[i]), len = Math.hypot(...d), tp0 = o && targetPos(pr, c, a), tp1 = o && targetPos(pr, c, b - 1e-3), dist = (p, t) => Math.hypot(...p.map((v, i) => v - t[i]));
  const h = o ? Math.atan2(-(tp0[0] - p0[0]), -(tp0[2] - p0[2])) : val(c, 'rot.h', a) * Math.PI / 180, fwd = [-Math.sin(h), -Math.cos(h)], right = [Math.cos(h), -Math.sin(h)], F = d[0] * fwd[0] + d[2] * fwd[1], R = d[0] * right[0] + d[2] * right[1];
  out.push(`길이 ${sec(q.clip.dur)}`); out.push(`${Math.round(f0)}mm ${lens(f0)}`); out.push(`카메라 높이 ${r1(p0[1])}m`);
  if (o) { const D = dist(p0, tp0), pitch = Math.atan2(tp0[1] - p0[1], Math.hypot(tp0[0] - p0[0], tp0[2] - p0[2])) * 57.3; out.push(`${o.name}${eul(o.name)} ${r1(D)}m 거리에서 바라봄${pitch > 12 ? ' (로우앵글)' : pitch < -12 ? ' (하이앵글)' : ''}`); if (isPerson(o)) { const rel = ((Math.atan2(p0[0] - tp0[0], p0[2] - tp0[2]) * 57.3 - heading(o, a)) % 360 + 540) % 360 - 180, m = Math.abs(rel); out.push(`인물의 ${m < 30 ? '정면' : m < 70 ? '앞쪽 ' + side(-rel) + ' 사선' : m < 110 ? side(-rel) + ' 옆모습' : m < 150 ? '뒤쪽 ' + side(-rel) + ' 사선' : '뒷모습'}`); } const D1 = dist(p1, tp1); if (Math.abs(D1 - D) > 0.4) out.push(`거리 ${r1(D)}m → ${r1(D1)}m`); } else { const p = val(c, 'rot.p', a), dh = val(c, 'rot.h', b) - val(c, 'rot.h', a), dp = val(c, 'rot.p', b) - p; if (Math.abs(p) > 8) out.push(p > 0 ? '로우앵글' : '하이앵글'); if (Math.abs(dh) > 4) out.push(`${side(-dh)}으로 ${Math.round(Math.abs(dh))}° 팬`); if (Math.abs(dp) > 4) out.push(`${dp > 0 ? '위로' : '아래로'} ${Math.round(Math.abs(dp))}° 틸트`); }
  const mv = []; if (Math.abs(F) > 0.25) mv.push(`${F > 0 ? '앞으로 다가감(푸시인)' : '뒤로 물러남(풀백)'} ${r1(Math.abs(F))}m`); if (Math.abs(R) > 0.25) mv.push(`${side(R)}으로 이동(트럭) ${r1(Math.abs(R))}m`); if (Math.abs(d[1]) > 0.2) mv.push(`${d[1] > 0 ? '상승' : '하강'} ${r1(Math.abs(d[1]))}m`);
  if (c.follow && o) mv.push(`${o.name}과(와) 함께 이동`); out.push(mv.length ? '카메라 ' + mv.join(', ') + `, 평균 ${r1(len / Math.max(0.04, q.clip.dur))}m/s` : '카메라 위치 고정'); if (mv.length) out.push(...flowText(P, a, b, q.clip.dur, fwd, right)); if (Math.abs(f1 - f0) > 1.5) out.push(`${Math.round(f0)}mm → ${Math.round(f1)}mm ${f1 > f0 ? '줌인' : '줌아웃'}`);
  const hh = val(c, 'hh.amount', a); if (hh > 5) out.push(`핸드헬드 ${hh < 40 ? '약하게' : hh < 110 ? '뚜렷하게' : '격하게'}`); if (c.aimSpring && o && val(c, 'aim.damp', a) < 0.6) out.push('시선이 대상을 늦게 따라가 살짝 지나쳤다가 돌아옴'); if (q.clip.speed !== 1) out.push(`재생 속도 ${q.clip.speed}배`); return out;
}
const POSE = { stand: '서 있음', sit: '의자에 앉은 자세', floor: '바닥에 다리를 뻗고 앉아 있음', crouch: '웅크림', lie: '누워 있음' };
function describeObj(pr, o) {
  const ts = ['pos.x', 'pos.y', 'pos.z'].flatMap((k) => (o.tracks[k] || []).map((q) => q.t)), at = (t) => ['x', 'y', 'z'].map((k) => val(o, 'pos.' + k, t)), a = Math.min(0, ...ts), b = Math.max(0, ...ts), p0 = at(ts.length ? Math.min(...ts) : 0), p1 = at(b), len = Math.hypot(...p1.map((v, i) => v - p0[i])), s = [`위치 (${p0.map(r1).join(', ')})`];
  if (len > 0.15) s.push(`${sec(Math.min(...ts))}~${sec(b)} 동안 (${p1.map(r1).join(', ')})로 ${r1(len)}m 이동`); if (o.type === 'person') s.push(POSE[poseAt(o, 0)], ...(o.tracks.pose || []).slice(1).map((k) => `${sec(k.t)}부터 ${POSE[poseAt(o, k.t)]}`), `몸 방향 ${Math.round(heading(o, Math.max(0, a)))}°`); else if (isPerson(o)) s.push(`몸 방향 ${Math.round(heading(o, Math.max(0, a)))}°`); if (o.model) s.push(`크기 ${['x', 'y', 'z'].map((k) => r1(val(o, 'scl.' + k, 0))).join('×')}m`); const ac = actionOf(o); if (ac) s.push(`${sec(ac.start)}부터 동작 '${ac.name}' 재생${ac.speed !== 1 ? ` ${r1(ac.speed)}배속` : ''}${ac.loop ? ', 반복' : ''}`); return s;
}
const spoken = (pr, q) => [...(q.clip.lines || [])].sort((a, b) => a.at - b.at).map((l) => `대사: ${byId(pr, l.who)?.name || '내레이션'} “${l.text}” (${sec(l.at)}부터${l.mood && l.mood !== 'auto' ? ', ' + MOOD[l.mood] : ''})`);
export function sceneFacts(pr) { return { total: layout(pr).reduce((s, q) => s + q.clip.dur, 0), cuts: layout(pr).map((q) => ({ id: q.clip.cam, name: byId(pr, q.clip.cam).name, start: q.start, end: q.end, d: [...describeCut(pr, q), ...spoken(pr, q)] })), objects: pr.objects.map((o) => ({ id: o.id, name: o.name, type: o.type, d: describeObj(pr, o), ...(subject(pr, o) !== o || subjectName(pr, o) !== o.name ? { as: subjectName(pr, o) } : {}) })) }; }
// 카메라 간략화: 프리비즈 영상에 이미 보이는 렌즈·높이·거리·속도·궤적을 빼고 앵글과 주된 움직임만 남긴다
function briefCam(d) {
  return d.flatMap((s) => {
    if (/^\d+mm (광각|표준|준망원|망원)$|^카메라 높이 |^거리 [\d.]+m →|^속도 |^일정한 속도$|^휘는 궤적: |^시선이 대상을 늦게/.test(s)) return [];
    if (/m 거리에서 바라봄/.test(s)) return s.match(/ \((로우앵글|하이앵글)\)$/)?.[1] ?? [];
    if (/ (줌인|줌아웃)$/.test(s)) return s.split(' ').at(-1); if (/° (팬|틸트)$/.test(s)) return s.replace(/ \d+°/, '');
    if (!/^카메라 .*, 평균 [\d.]+m\/s$/.test(s)) return [s];
    const L = s.slice(4).replace(/, 평균 [\d.]+m\/s$/, '').split(', ').map((m) => [m.replace(/ [\d.]+m$/, ''), +(m.match(/ ([\d.]+)m$/)?.[1] ?? Infinity)]), top = Math.max(0, ...L.map((m) => m[1]).filter(Number.isFinite));
    return '카메라 ' + L.filter((m) => m[1] >= top * 0.3).map((m) => m[0]).join(', '); // 주된 움직임에 비해 작은 것은 뺀다
  });
}
export const briefFacts = (f) => f && { ...f, cuts: f.cuts.map((c) => ({ ...c, d: briefCam(c.d) })) };
// 두 씬의 차이를 사람이 읽는 문장으로. 예전에 저장한 기준은 지금 표기로 맞춘 뒤 비교한다
const norm = (d) => d.map((s) => s.replace(/(\d+\.\d+)초/g, (m, v) => sec(+v)).replace(/^(\d+)mm (광각|표준|준망원|망원)$/, (m, f) => `${f}mm ${lens(+f)}`));
export function diffFacts(a, b) {
  a = { ...a, cuts: a.cuts.map((c) => ({ ...c, d: norm(c.d) })), objects: a.objects.map((o) => ({ ...o, d: norm(o.d) })) };
  const L = [], num = (i) => `컷 ${i + 1}`, rk = (x, y, id) => x.cuts.filter((c) => y.cuts.some((q) => q.id === c.id)).findIndex((c) => c.id === id); // rk: 남은 컷끼리의 순서
  if (sec(a.total) !== sec(b.total)) L.push(`전체 길이: ${sec(a.total)} → ${sec(b.total)}`); if (a.cuts.length !== b.cuts.length) L.push(`컷 수: ${a.cuts.length}개 → ${b.cuts.length}개`);
  a.cuts.forEach((c, i) => { if (!b.cuts.some((q) => q.id === c.id)) L.push(`처음의 ${num(i)}(${c.name}) 삭제`); });
  b.cuts.forEach((c, i) => { const k = a.cuts.findIndex((q) => q.id === c.id); if (k < 0) { L.push(`${num(i)}(${c.name}) 추가: ${c.d.join(' / ')}`); return; } if (k !== i) L.push(`${rk(a, b, c.id) === rk(b, a, c.id) ? '번호만 바뀜' : '순서 변경'}: 처음의 ${num(k)} → 지금 ${num(i)}`); const o = a.cuts[k].d.filter((x) => !c.d.includes(x)), n = c.d.filter((x) => !a.cuts[k].d.includes(x)); if (o.length || n.length) L.push(`${num(i)}(${c.name}): ${o.join(' / ') || '없음'} → ${n.join(' / ') || '없음'}`); });
  a.objects.forEach((o) => { if (!b.objects.some((q) => q.id === o.id)) L.push(`${o.name} 삭제`); });
  b.objects.forEach((o) => { const p = a.objects.find((q) => q.id === o.id); if (!p) L.push(`${o.name} 추가: ${o.d.join(', ')}`); else { if (p.name !== o.name) L.push(`이름 변경: ${p.name} → ${o.name}`); if (p.d.join() !== o.d.join()) L.push(`${o.name}: ${p.d.join(', ')} → ${o.d.join(', ')}`); } }); return L;
}
// ── 프리비즈 안내문: 참조 영상에서 무엇을 따를지 + 어떤 컬러가 누구인지 ──
// 공식 가이드의 3D 클레이 모델 참조 방식: 따를 요소를 명시하고, 모형 하나하나를 최종 대상에 대응시킨다
const NAMES = [['#e5121f', '빨간색', 'red', '赤'], ['#8a0030', '와인색', 'dark crimson', 'ワインレッド'], ['#1540ff', '파란색', 'blue', '青'], ['#0a1a6b', '남색', 'navy', '紺色'], ['#9fb0ff', '연한 파란색', 'pale blue', '薄い青'], ['#00d2ff', '하늘색', 'cyan', '水色'], ['#ffd800', '노란색', 'yellow', '黄色'], ['#8c8c00', '올리브색', 'olive', 'オリーブ色'], ['#00a63a', '초록색', 'green', '緑'], ['#0c4a1a', '짙은 초록색', 'dark green', '濃い緑'], ['#a4ff00', '연두색', 'lime', '黄緑'], ['#005c55', '짙은 청록색', 'dark teal', '濃い青緑'], ['#4fd8b8', '민트색', 'mint', 'ミント色'], ['#ff14c4', '진분홍색', 'hot pink', '濃いピンク'], ['#ffa3c7', '연분홍색', 'light pink', '薄いピンク'], ['#ff7600', '주황색', 'orange', 'オレンジ色'], ['#ffb98a', '살구색', 'peach', 'アプリコット色'], ['#7b1fe0', '보라색', 'purple', '紫'], ['#c79bff', '연보라색', 'lavender', '薄紫'], ['#6d3500', '갈색', 'brown', '茶色'], ['#c9ad7c', '베이지색', 'beige', 'ベージュ']];
const LX = { ko: 0, en: 1, ja: 2 };
export function colorName(hex, lang = 'ko') {
  const G = (...n) => n[LX[lang]],  [L, a, b] = lab(hex); if (Math.hypot(a, b) < 9) return L > 94 ? G('흰색', 'white', '白') : L > 70 ? G('밝은 회색', 'light grey', '明るいグレー') : L > 40 ? G('회색', 'grey', 'グレー') : L > 14 ? G('짙은 회색', 'dark grey', '濃いグレー') : G('검은색', 'black', '黒');
  return NAMES.reduce((m, n) => { const q = lab(n[0]), d = Math.hypot((L - q[0]) * 0.7, a - q[1], b - q[2]); return d < m[0] ? [d, n[1 + LX[lang]]] : m; }, [1e9])[1];
}
const SHAPE = { person: ['인물 모형', 'human figure', '人物モデル'], box: ['박스', 'box', 'ボックス'], sphere: ['구', 'sphere', '球'], cylinder: ['원기둥', 'cylinder', '円柱'], capsule: ['캡슐', 'capsule', 'カプセル'], cone: ['원뿔', 'cone', '円錐'], wall: ['벽', 'wall slab', '壁'], plane: ['판', 'flat slab', '板'], stairs: ['계단', 'stairs', '階段'], table: ['테이블', 'table', 'テーブル'], chair: ['의자', 'chair', '椅子'], car: ['자동차 모형', 'car model', '自動車モデル'], tree: ['나무 모형', 'tree model', '木のモデル'], model: ['3D 모델', '3D model', '3Dモデル'], char: ['캐릭터 모델', 'character model', 'キャラクターモデル'] }, kind = (o) => (o.model?.char ? 'char' : o.type);
// 인물의 발(0)에서 머리끝(1)까지의 한 점. 자세와 기울기를 반영한다
function bodyPoint(o, f, t, dx = 0) {
  const u = tall(o) / 1.75, p = poseAt(o, t); return p === 'lie' ? worldPoint(o, dx * u, 0.2 * u, (0.87 - 1.75 * f) * u, t) : p === 'floor' ? worldPoint(o, dx * u, (f < 0.4 ? 0.09 : 0.09 + (f - 0.4) / 0.6) * u, (f < 0.4 ? 0.95 * (1 - f / 0.4) : 0) * u, t) : p === 'sit' ? worldPoint(o, dx * u, f * 1.48 * u, f < 0.3 ? 0.44 * u : 0, t) : worldPoint(o, dx * u, f * (p === 'crouch' ? 1.13 : 1.75) * u, 0, t);
}
const BOX = [[0, 0.5, 0], [-1, 0, -1], [1, 0, -1], [-1, 0, 1], [1, 0, 1], [-1, 1, -1], [1, 1, -1], [-1, 1, 1], [1, 1, 1], [0, 0.9, 0], [0, 0.1, 0]];
function project(pr, cam, t) { // 씬의 점 → 화면 좌표 [-1..1]. 카메라 뒤나 바닥 밑이면 null
  const p = rawPose(pr, cam, t), inv = p.quat.clone().invert(), v = Math.tan(vfov(pr, val(cam, 'focal', t)) * Math.PI / 360), hz = v * pr.width / pr.height;
  return (w) => { if (w.y < -0.06) return null; const q = w.sub(p.pos).applyQuaternion(inv); return q.z > -0.1 ? null : { x: q.x / -q.z / hz, y: q.y / -q.z / v, z: -q.z }; };
}
const inside = (q) => q && Math.abs(q.x) < 1 && Math.abs(q.y) < 1;
function onScreen(pr, cam, o, t) { // 화면 안에 있으면 [-1..1] 가로 위치
  const to = project(pr, cam, t), pts = isPerson(o) ? Array.from({ length: 27 }, (_, i) => bodyPoint(o, Math.floor(i / 3) / 8, t, (i % 3 - 1) * 0.18)) : BOX.map(([a, b, c]) => worldPoint(o, a * val(o, 'scl.x', t) / 2, b * val(o, 'scl.y', t), c * val(o, 'scl.z', t) / 2, t)), L = pts.map(to).filter(inside);
  return L.length ? L.reduce((s, q) => s + q.x, 0) / L.length : null;
}
export function castMap(pr) { // 화면에 나오는 것만: 인물·주요 오브젝트는 하나씩, 배경은 이름별로 묶는다
  const L = layout(pr), seen = (o) => { for (const [i, q] of L.entries()) for (const u of [0.02, 0.25, 0.5, 0.75, 0.98]) { const x = onScreen(pr, byId(pr, q.clip.cam), o, q.clip.srcIn + q.clip.dur * q.clip.speed * u); if (x != null) return { cut: i + 1, x, first: u < 0.1, at: i + u }; } return null; };
  const vis = pr.objects.filter((o) => o.visible !== false).map((o) => ({ o, s: seen(o) })).filter((q) => q.s), key = vis.filter(({ o }) => ['person', 'main'].includes(folderOf(pr, o))), bg = new Map(); for (const q of vis) if (!key.includes(q)) { const n = q.o.name.replace(/\s*\d+$/, ''), k = n + '|' + q.o.type; (bg.get(k) || bg.set(k, []).get(k)).push(q.o); }
  const one = new Map(); for (const q of key) { const r = subject(pr, q.o), L = one.get(r); if (L) L.push(q); else one.set(r, [q]); } // 교체된 오브젝트는 한 줄로 합치고, 먼저 나오는 쪽을 기준으로 적는다
  return { key: [...one.values()].map((L) => { const { o, s } = L.reduce((a, b) => (b.s.at < a.s.at ? b : a)); return { id: o.id, name: subjectName(pr, o), type: kind(o), act: L.some((q) => actionOf(q.o)), color: o.color, ...s }; }), bg: [...bg.values()].map((v) => ({ name: v[0].name.replace(/\s*\d+$/, ''), type: kind(v[0]), colors: v.map((o) => o.color) })) };
}
// 영상을 첨부하지 않을 때: 카메라에서 본 배치와 동선을 컷마다 글로 푼다
const lean = (o, t) => { const p = val(o, 'rot.p', t), b = val(o, 'rot.b', t); return Math.abs(p) > 68 ? (p > 0 ? '바닥에 엎드러져 있음' : '바닥에 뒤로 누워 있음') : Math.abs(b) > 68 ? '바닥에 옆으로 쓰러져 있음' : Math.abs(p) > 14 ? `몸을 ${p > 0 ? '앞으로 숙임' : '뒤로 젖힘'}(약 ${Math.round(Math.abs(p) / 5) * 5}°)` : ''; };
const RAW = /_|\d{2}|^(전체 )?동작|^(Full motion|Motion \d)|^(全体の)?動き/; // 뜻을 알 수 없는 동작 이름
function stage(pr, q, o) {
  const cam = byId(pr, q.clip.cam), a = q.clip.srcIn, b = clipOut(q.clip) - 1e-3, dur = q.clip.dur, X = [0.02, 0.25, 0.5, 0.75, 0.98].map((u) => [u, onScreen(pr, cam, o, a + (b - a) * u)]), vis = X.filter((x) => x[1] != null); if (!vis.length) return null;
  const at = (t) => ['x', 'y', 'z'].map((k) => val(o, 'pos.' + k, t)), H = (x) => (x < -0.66 ? '왼쪽 끝' : x < -0.25 ? '왼쪽' : x > 0.66 ? '오른쪽 끝' : x > 0.25 ? '오른쪽' : '가운데'), person = isPerson(o), act = actionOf(o), big = person ? tall(o) : Math.max(...['x', 'y', 'z'].map((k) => val(o, 'scl.' + k, a)));
  const view = (t) => { const r = rawPose(pr, cam, t), F = r.pos.clone().set(0, 0, -1).applyQuaternion(r.quat), G = r.pos.clone().set(1, 0, 0).applyQuaternion(r.quat), m = person ? bodyPoint(o, 0.5, t) : worldPoint(o, 0, val(o, 'scl.y', t) / 2, 0, t); return { F, G, z: m.sub(r.pos).dot(F), v: Math.tan(vfov(pr, val(cam, 'focal', t)) * Math.PI / 360) }; };
  const size = (t) => { // 몸의 어디부터 어디까지 화면에 들어오는지로 샷 크기를 정한다
    const w = view(t), to = project(pr, cam, t), S = Array.from({ length: 21 }, (_, i) => i / 20).filter((f) => { const p = to(bodyPoint(o, f, t)); return p && Math.abs(p.y) < 1 && Math.abs(p.x) < 1.15; }); if (!S.length) return '몸 일부만 걸쳐 보임'; const lo = S[0], hi = S.at(-1);
    if (hi >= 0.85) return lo <= 0.12 ? (big / (2 * w.v * Math.max(0.1, w.z)) < 0.45 ? '멀리 작게 보이는 전신' : '전신') : lo <= 0.3 ? '무릎 위' : lo <= 0.55 ? '허리 위' : lo <= 0.8 ? '가슴 위' : '얼굴 클로즈업';
    return lo > 0.06 ? '몸통만 보임' : hi <= 0.4 ? '발과 다리만 보임' : hi <= 0.62 ? '하반신만 보임' : '머리가 화면 밖으로 나간 몸 전체';
  };
  const face = (t) => { const w = view(t), h = heading(o, t) * Math.PI / 180, f = [Math.sin(h), Math.cos(h)], n = Math.hypot(w.F.x, w.F.z) || 1, c = -(f[0] * w.F.x + f[1] * w.F.z) / n, s = f[0] * w.G.x + f[1] * w.G.z; const d = s > 0 ? '오른쪽' : '왼쪽'; return c > 0.82 ? '카메라를 향함' : c > 0.3 ? `${d} 앞쪽으로 비스듬히 향함` : c > -0.3 ? `화면 ${d}을 향한 옆모습` : c > -0.82 ? `${d} 안쪽으로 비스듬히 등을 보임` : '등을 보임'; };
  const [u0, x0] = vis[0], [u1, x1] = vis.at(-1), t0 = a + (b - a) * u0, t1 = a + (b - a) * u1, w0 = view(t0), w1 = view(t1), out = []; if (!person && big / (2 * Math.min(w0.v * Math.max(0.1, w0.z), w1.v * Math.max(0.1, w1.z))) < 0.08) return null; // 너무 작아 안 보이는 소품은 뺀다
  const near = (z) => (z < 2.5 ? '가까운 앞쪽' : z < 7 ? '중간 거리' : '먼 뒤쪽'), S1 = (t) => sec(Math.max(0, (t - a) / q.clip.speed)); out.push(`${u0 < 0.1 ? '' : '컷 중간부터 '}화면 ${H(x0)}, ${near(w0.z)}(카메라에서 약 ${r1(Math.max(0.1, w0.z))}m)`);
  if (person) { const ps = poseAt(o, t0); out.push(size(t0)); if (ps !== 'lie' && Math.abs(val(o, 'rot.p', t0)) < 68) out.push(face(t0)); if (ps !== 'stand') out.push(POSE[ps]); const l = lean(o, t0); if (l) out.push(l); }
  const N = 32, T = (i) => a + (b - a) * i / N, pt = Array.from({ length: N + 1 }, (_, i) => at(T(i))), st = pt.slice(1).map((p, i) => (person ? Math.hypot(p[0] - pt[i][0], p[2] - pt[i][2]) : Math.hypot(...p.map((v, j) => v - pt[i][j])))), L = st.reduce((x, y) => x + y, 0), sum = (i, j) => st.slice(i, j).reduce((x, y) => x + y, 0), dy = pt[N][1] - pt[0][1];
  if (L > 0.2) {
    let on = st.findIndex((v) => v > L / N * 0.08), off = N; while (off > 1 && st[off - 1] <= L / N * 0.08) off--; const V = L / Math.max(0.04, dur * (off - on) / N), d = pt[N].map((v, j) => v - pt[0][j]), n = Math.hypot(w0.F.x, w0.F.z) || 1, f = (d[0] * w0.F.x + d[2] * w0.F.z) / n, g = d[0] * w0.G.x + d[2] * w0.G.z;
    const go = [Math.abs(f) > 0.25 && Math.abs(f) > Math.abs(g) * 0.35 && (f < 0 ? '카메라 쪽으로' : '카메라에서 멀어지는 쪽으로'), Math.abs(g) > 0.25 && Math.abs(g) > Math.abs(f) * 0.35 && `화면 ${g > 0 ? '오른쪽' : '왼쪽'}으로`, !person && Math.abs(dy) > 0.25 && (dy > 0 ? '위로' : '아래로')].filter(Boolean).join(' ');
    const hd = heading(o, T((on + off) / 2)) * Math.PI / 180, dl = Math.hypot(d[0], d[2]) || 1, back = person && dl > 0.15 && (d[0] * Math.sin(hd) + d[2] * Math.cos(hd)) / dl < -0.5; // 몸이 향한 쪽과 반대로 움직이면 걷는 것이 아니라 밀리거나 물러나는 것
    const how = !person ? '움직임' : back ? '뒤로 밀리거나 물러남' : poseAt(o, t0) !== 'stand' || Math.abs(val(o, 'rot.p', t0)) > 68 ? '이동' : V < 0.7 ? '천천히 걸음' : V < 1.9 ? '걸음' : V < 3 ? '빠르게 걸음' : V < 5.5 ? '달림' : '전력으로 달림', when = on > 1 || off < N - 1 ? `${sec(dur * on / N)}~${sec(dur * off / N)} 동안 ` : '';
    out.push(`${when}${go || '제자리 근처에서'} ${how}(약 ${r1(L)}m)`); if (off < N - 1) out.push('그 뒤 멈춤'); else if (sum(N - 4, N) < L / N * 4 * 0.35) out.push('끝에서 속도가 줄어 멈춤');
  } else if (person) out.push(act ? '제자리에서 동작함' : '제자리에 있음'); if (act && act.start < b && (act.loop || act.start + act.dur / act.speed > a)) if (!RAW.test(act.name) || act.start > a + 0.05) out.push(`${RAW.test(act.name) ? '동작이' : `동작 '${act.name}'`}${act.start > a + 0.05 ? ` ${S1(act.start)}에 시작` : ''}`);
  if (person) {
    for (const k of (o.tracks.pose || []).slice(1)) if (k.t > a + 0.02 && k.t < b && !(poseAt(o, k.t) === 'stand' && Math.abs(val(o, 'rot.p', k.t)) > 35)) out.push(`${S1(k.t)}에 ${{ stand: '일어섬', sit: '앉음', floor: '바닥에 주저앉음', crouch: '웅크림', lie: '드러누움' }[poseAt(o, k.t)]}`);
    const R = pt.map((_, i) => val(o, 'rot.p', T(i))), dr = R[N] - R[0]; if (Math.abs(dr) > 18) { const i = R.findIndex((v) => Math.abs(v - R[0]) > Math.abs(dr) * 0.06), j = R.findIndex((v) => Math.abs(R[N] - v) < Math.abs(dr) * 0.06); out.push(`${S1(T(i))}~${S1(T(j))} 동안 ${Math.abs(R[N]) > 68 ? (R[N] > 0 ? '앞으로 쓰러져 엎드러짐' : '뒤로 쓰러져 누움') : dr > 0 ? '몸을 더 앞으로 숙임' : '숙인 몸을 일으킴'}`); }
    if (Math.abs(dy) > 0.25 && Math.abs(dr) <= 18 && Math.min(pt[0][1], pt[N][1]) > -big) out.push(`몸이 ${r1(Math.abs(dy))}m ${dy > 0 ? '올라감' : '내려감'}`);
  }
  if (u1 < 0.9) out.push('컷 중간에 화면 밖으로 나감'); else if (H(x0) !== H(x1) || Math.abs(w1.z - w0.z) > Math.max(0.8, w0.z * 0.3) || (person && size(t0) !== size(t1))) out.push(`컷 끝에는 화면 ${H(x1)}, 카메라에서 약 ${r1(Math.max(0.1, w1.z))}m${person ? ', ' + size(t1) : ''}`);
  return out.join(', ');
}
export function stagingText(pr) {
  return layout(pr).map((q, i) => {
    const vis = pr.objects.filter((o) => o.visible !== false), key = vis.filter((o) => ['person', 'main'].includes(folderOf(pr, o))), bg = new Map(), cam = byId(pr, q.clip.cam), m = q.clip.srcIn + q.clip.dur * q.clip.speed / 2;
    for (const o of vis) if (!key.includes(o)) { const x = onScreen(pr, cam, o, m); if (x == null) continue; const n = o.name.replace(/\s*\d+$/, ''), w = x < -0.25 ? '왼쪽' : x > 0.25 ? '오른쪽' : '가운데'; (bg.get(n) || bg.set(n, new Set()).get(n)).add(w); }
    const L = [`컷 ${i + 1} (${sec(q.start)}~${sec(q.end)})`, `카메라: ${describeCut(pr, q).slice(1).join(', ')}`]; const by = new Map(); for (const o of key) { const s = stage(pr, q, o), r = subject(pr, o); if (s) by.set(r, [...(by.get(r) || []), s]); }
    for (const [r, S] of by) { S.sort((x, y) => x.startsWith('컷 중간부터') - y.startsWith('컷 중간부터')); L.push(`${subjectName(pr, r)}: ${S.map((s, i) => (i < S.length - 1 ? s.replace(', 컷 중간에 화면 밖으로 나감', '') : s)).join(', 이어서 ')}`); } if (bg.size) L.push('배경: ' + [...bg].slice(0, 10).map(([n, s]) => `${n}(${[...s].join('·')})`).join(', ')); L.push(...spoken(pr, q)); return oneName(L.join('\n'), pr.objects.map((o) => ({ name: o.name, as: subjectName(pr, o) })));
  }).join('\n\n');
}
// ── 손으로 고친 카메라: AI가 잡은 구도에서 무엇이 달라졌는지 컷마다 적는다 ──
const wrap = (d) => ((d % 360) + 540) % 360 - 180;
function shift(a, b) { // 두 포즈의 차이. 처음 카메라가 보던 방향이 기준
  const h = a.h * Math.PI / 180, d = b.pos.clone().sub(a.pos), F = -d.x * Math.sin(h) - d.z * Math.cos(h), R = d.x * Math.cos(h) - d.z * Math.sin(h), dh = wrap(b.h - a.h), dp = b.p - a.p, db = wrap(b.b - a.b), mv = [], out = [];
  if (Math.abs(F) > 0.05) mv.push((F > 0 ? '앞으로 ' : '뒤로 ') + r1(Math.max(0.1, Math.abs(F))) + 'm'); if (Math.abs(R) > 0.05) mv.push(side(R) + '으로 ' + r1(Math.max(0.1, Math.abs(R))) + 'm'); if (Math.abs(d.y) > 0.05) mv.push((d.y > 0 ? '위로 ' : '아래로 ') + r1(Math.max(0.1, Math.abs(d.y))) + 'm'); if (mv.length) out.push(`카메라를 ${mv.join(' ')} 옮김`);
  if (Math.abs(dh) > 1) out.push(`시선을 ${side(-dh)}으로 ${Math.round(Math.abs(dh))}° 돌림`); if (Math.abs(dp) > 1) out.push(`시선을 ${dp > 0 ? '위로' : '아래로'} ${Math.round(Math.abs(dp))}° 돌림`); if (Math.abs(db) > 1) out.push(`카메라를 ${side(-db)}으로 ${Math.round(Math.abs(db))}° 기울임`); return { v: [F, R, d.y, dh / 20, dp / 20, db / 20], s: out.join(', ') };
}
const spot = (s) => { if (!s) return '화면 밖'; const L = s.split(', '), size = L.find((x) => /전신$|^(무릎|허리|가슴) 위$|^얼굴 클로즈업$|만 보임$|^몸 일부만|^머리가 화면 밖/.test(x)); return [L[0], size || L[1]?.replace(/\(.*/, '')].filter(Boolean).join(', '); };
export function handFacts(pr, more) {
  const H = handCams(pr, more), names = pr.objects.map((o) => ({ name: o.name, as: subjectName(pr, o) })); if (!H.size) return [];
  return layout(pr).flatMap((q, i) => {
    const h = H.get(q.clip.cam); if (!h) return []; const cam = byId(pr, q.clip.cam), now = describeCut(pr, q).slice(1), key = pr.objects.filter((o) => o.visible !== false && ['person', 'main'].includes(folderOf(pr, o))), see = (p) => new Map(key.map((o) => [o, spot(stage(p, q, o))])), B = see(pr), inView = [...B].filter(([, s]) => s !== '화면 밖').slice(0, 6).map(([o, s]) => `${o.name}: ${s}`), row = (d) => ({ i, id: cam.id, name: cam.name, made: !!h.made, now, view: inView.map((s) => oneName(s, names)), text: oneName(`컷 ${i + 1}(${cam.name}): ${d.join(' / ')}`, names) });
    if (h.made) return [row(['직접 만든 컷', ...now, ...inView])];
    const old = { ...pr, cameras: pr.cameras.map((c) => (c === cam ? h.was : c)) }, a = q.clip.srcIn, b = clipOut(q.clip) - 1e-3, s = shift(rawPose(old, h.was, a), rawPose(pr, cam, a)), e = shift(rawPose(old, h.was, b), rawPose(pr, cam, b)), all = s.v.every((v, k) => Math.abs(v - e.v[k]) < 0.15), d = [], was = describeCut(old, q).slice(1), A = see(old), x = was.filter((v) => !now.includes(v)), y = now.filter((v) => !was.includes(v));
    if (all) { if (s.s) d.push('컷 전체에서 ' + s.s); } else { if (s.s) d.push('시작 구도에서 ' + s.s); if (e.s) d.push('끝 구도에서 ' + e.s); } if (x.length || y.length) d.push(`${x.join(', ') || '없음'} → ${y.join(', ') || '없음'}`);
    // 처음과 끝은 그대로 두고 중간만 고친 경우: 가장 많이 달라진 순간의 구도를 따로 적는다
    const dev = (v) => Math.max(...v.map(Math.abs)), pk = Array.from({ length: 15 }, (_, k) => a + (b - a) * (k + 1) / 16).map((t) => ({ t, s: shift(rawPose(old, h.was, t), rawPose(pr, cam, t)) })).reduce((m, k) => (dev(k.s.v) > dev(m.s.v) ? k : m)), R = row(d);
    if (dev(pk.s.v) > Math.max(dev(s.v), dev(e.v)) + 0.1 && pk.s.s) {
      const at = sec(Math.round((pk.t - a) / q.clip.speed * 10) / 10), cut = { ...q, clip: { ...q.clip, srcIn: pk.t, dur: Math.max(0.04, (b - pk.t) / q.clip.speed) } }; d.push(`${at} 무렵 구도에서 ${pk.s.s}`);
      for (const o of key) { const x = spot(stage(old, cut, o)), y = spot(stage(pr, cut, o)); if (x !== y) d.push(`${at} 무렵 ${o.name}: ${x} → ${y}`); if (y !== '화면 밖' && !y.startsWith('컷 중간') && R.view.length < 9) R.view.push(oneName(`${at} 무렵 ${o.name}: ${y}`, names)); }
    }
    for (const o of key) if (A.get(o) !== B.get(o)) d.push(`${o.name}: ${A.get(o)} → ${B.get(o)}`); return [{ ...row(d.length ? d.slice(0, 12) : ['구도를 조금 다듬음']), view: R.view }];
  });
}
// 고쳐 쓰기 전에도 바로 쓸 수 있게 원본 뒤에 붙이는 설명
const level = (d) => { const v = parseFloat(d.find((s) => s.startsWith('카메라 높이 '))?.slice(7)); return v < 0.7 ? ['바닥 가까이 낮은 카메라'] : v > 2.5 ? ['높은 위치의 카메라'] : []; };
export const handSheet = (hand, brief) => hand.map((h) => `컷 ${h.i + 1}: ${[...(brief ? [...level(h.now), ...briefCam(h.now)] : h.now), ...h.view.map((v) => v.replace(', ', ' '))].join(', ')}`).join('\n');
export const damaged = (f) => f.on && (f.mosaic > 0 || f.jpeg > 25 || f.down > 15 || f.blur > 15 || f.grain > 30);
// 이름 풀이 "HERO (@image1, grey coat)"를 이름 · 참조 번호 · 외형으로 나눈다. 간략히에서는 외형을 뺀다: 본문의 인물 설명에 이미 있다
const TAGS = /@\p{L}+[ _]?\d+|\[(?:image|img|이미지|画像|video|영상|動画)[ _]?\d+\]/giu;
function parts(v) { const tags = [...new Set(v.match(TAGS) || [])], s = v.replace(TAGS, '\u0001'), i = s.search(/[(（,、\u0001]/), name = (i < 0 ? s : s.slice(0, i)).trim(); return { name, tags, rest: i < 0 ? '' : s.slice(i).replace(/[()（）\u0001]/g, ' ').replace(/\s+/g, ' ').replace(/^[\s,、]+|[\s,、]+$/g, '').replace(/\s+,/g, ',') }; }
const joined = (p, rest) => { const x = [p.tags.join(' '), rest].filter(Boolean).join(', '); return p.name + (x ? ` (${x})` : ''); };
export const shortName = (v) => { const p = parts(v); return p.name ? joined(p, '') : v; };
export const renamed = (full, short) => { const p = parts(short); return p.name && full ? joined(p, p.rest || parts(full).rest) : short; }; // 간략히에서 고친 이름을 외형 설명은 살린 채 옮긴다
export function previzGuide(pr, tag = '@video1', lang = 'ko', brief = false, names = {}) { // 원본 프롬프트의 언어로 쓴다. names: 프롬프트에서 부르는 이름('k:'=인물·주요, 'b:'=배경)
  const { key, bg } = castMap(pr), ko = lang === 'ko', ja = lang === 'ja', i = LX[lang], C = (c) => colorName(c, lang), of = ja ? 'の' : ' ', base = key.map((k) => `${C(k.color)}${of}${SHAPE[k.type]?.[i] || SHAPE.box[i]}`);
  const sideOf = (k) => (k.x < -0.25 ? 0 : k.x > 0.25 ? 2 : 1), mate = (k) => (!['person', 'char'].includes(k.type) ? [] : key).filter((q) => ['person', 'char'].includes(q.type) && q.cut === k.cut && q.first === k.first && sideOf(q) === sideOf(k)).sort((p, q) => p.x - q.x); // 같은 자리에 여럿이면 왼쪽부터 순서를 적는다
  const nth = (k) => { const m = mate(k), n = m.indexOf(k) + 1; return m.length < 2 ? '' : ko ? `, 그중 왼쪽에서 ${['첫', '두', '세', '네'][n - 1] || n} 번째` : ja ? `、そのうち左から${n}番目` : `, number ${n} from the left there`; };
  const at = (k) => at0(k) + nth(k), at0 = (k) => (ko ? `컷 ${k.cut}${k.first ? ' 시작 때' : '에서'} 화면 ${k.x < -0.25 ? '왼쪽' : k.x > 0.25 ? '오른쪽' : '가운데'}` : ja ? `カット${k.cut}${k.first ? 'の開始時に' : 'で'}画面${k.x < -0.25 ? '左' : k.x > 0.25 ? '右' : '中央'}` : `${k.x < -0.25 ? 'left' : k.x > 0.25 ? 'right' : 'centre'} of frame ${k.first ? 'as' : 'in'} shot ${k.cut}${k.first ? ' opens' : ''}`);
  const cols = (g) => { const u = [...new Set(g.colors.map(C))]; return u.slice(0, 4).join(', ') + (u.length > 4 ? (ko ? ' 등' : ja ? 'など' : ' and others') : ''); }, S = (g) => SHAPE[g.type]?.[i] || SHAPE.box[i];
  const same = [...bg.reduce((m, g) => { const k = `${cols(g)}${of}${S(g)}`; (m.get(k) || m.set(k, []).get(k)).push(g.name); return m; }, new Map())]; // 배경이 무채색이면 색 이름이 겹치므로 같은 표현끼리 묶는다
  const kn = (k) => { const v = names['k:' + k.name]; return v ? (brief ? shortName(v) : v) : k.name; }, bn = (v) => v.map((n) => names['b:' + n] || n), hurt = damaged(pr.filters), out = [], short = () => brief && out.push(ko ? `아래 글의 카메라 설명은 요약이며, 실제 카메라 움직임은 ${tag}을 따른다.` : ja ? `下の文章のカメラ説明は要約で、実際のカメラの動きは${tag}に従う。` : `Camera notes in the text below are only a summary; the actual camera work is in ${tag}.`);
  if (ko) {
    out.push('[참조 영상 역할]', `${tag}은 3D 프리비즈(단순한 화이트모델) 영상이며, 이 영상 전체의 카메라와 배치 기준이다. 카메라 위치와 이동 경로, 속도 변화, 렌즈 화각과 샷 크기, 컷 순서와 전환 시점, 인물과 오브젝트의 위치·동선·방향·앞뒤 가림 관계를 ${tag} 그대로 따른다. 컷을 더하거나 빼지 않고, 카메라 움직임을 새로 만들지 않는다.`, `${tag}의 단색, 단순한 도형, 매끈한 재질, 격자 바닥, 빈 하늘은 자리 표시일 뿐이므로 결과 영상에 나타나지 않는다. 생김새, 의상, 재질, 배경, 조명은 아래 설명과 참조 이미지를 따르고, 인물은 모형의 뻣뻣한 자세가 아니라 실제 사람처럼 움직인다.`); if (key.some((k) => k.act)) out.push(`${key.filter((k) => k.act).map((k) => k.name).join(', ')}의 몸동작(자세, 팔다리 움직임, 타이밍)은 ${tag}의 캐릭터 모델을 그대로 따른다.`);
    if (hurt) out.push(`${tag}의 네모난 픽셀 블록, 흐림, 노이즈는 압축 손상이며 장면의 일부가 아니다. 손상되기 전의 원본을 되살리듯 선명하게 만든다.`);
    short(); out.push('', '[컬러 대응]', ...key.map((k, n) => `${tag}의 ${base[n]} = ${kn(k)} (${at(k)})`)); if (bg.length) out.push('배경: ' + same.map(([k, v]) => `${k} = ${bn(v).join(', ')}`).join(' / '));
  } else if (ja) {
    out.push('[参照動画の役割]', `${tag}は3Dプリビズ(単純なホワイトモデル)動画で、この動画全体のカメラと配置の基準である。カメラの位置と移動経路、速度の変化、レンズの画角とショットサイズ、カットの順番と切り替えのタイミング、人物とオブジェクトの位置・動線・向き・前後の重なりは${tag}にそのまま従う。カットを足したり減らしたりせず、カメラの動きを新しく作らない。`, `${tag}の単色、単純な図形、なめらかな質感、グリッドの床、何もない空は仮の表示なので、完成した動画には出さない。外見、衣装、質感、背景、照明は下の説明と参照画像に従い、人物は模型の硬い姿勢ではなく実際の人間のように動く。`); if (key.some((k) => k.act)) out.push(`${key.filter((k) => k.act).map((k) => k.name).join('、')}の体の動き(姿勢、手足の動き、タイミング)は${tag}のキャラクターモデルにそのまま従う。`);
    if (hurt) out.push(`${tag}の四角いピクセルブロック、ぼけ、ノイズは圧縮による劣化で、場面の一部ではない。劣化する前の元映像を復元するように鮮明に作る。`);
    short(); out.push('', '[カラー対応]', ...key.map((k, n) => `${tag}の${base[n]} = ${kn(k)} (${at(k)})`)); if (bg.length) out.push('背景: ' + same.map(([k, v]) => `${k} = ${bn(v).join('、')}`).join(' / '));
  } else {
    out.push('[Reference video role]', `${tag} is a 3D previz (simple clay-model) video and the only reference for camera and blocking. Follow ${tag} exactly for camera position, path and speed changes, lens and shot size, shot order and cut timing, and for the position, path, facing and occlusion of every person and object. Do not add or remove shots and do not invent camera moves.`, `The flat colours, primitive shapes, smooth materials, grid floor and empty sky in ${tag} are placeholders and must not appear in the result. Take appearance, wardrobe, materials, setting and lighting from the description and reference images below. People move like real people, not like stiff mannequins.`); if (key.some((k) => k.act)) out.push(`For ${key.filter((k) => k.act).map((k) => k.name).join(', ')}, follow the body motion of the character model in ${tag} exactly: poses, limb movement and timing.`);
    if (hurt) out.push(`The pixel blocks, blur and noise in ${tag} are compression damage, not part of the scene. Restore a clean, sharp picture as if recovering the undamaged original.`);
    short(); out.push('', '[Colour mapping]', ...key.map((k, n) => `The ${base[n]} in ${tag} = ${kn(k)} (${at(k)})`)); if (bg.length) out.push('Background: ' + same.map(([k, v]) => `${k} = ${bn(v).join(', ')}`).join(' / '));
  }
  const twin = [...base.reduce((m, b, n) => m.set(b, [...(m.get(b) || []), key[n].name]), new Map())].filter(([, v]) => v.length > 1);
  return { text: out.join('\n'), marks: base, keys: key.map((k) => k.name), bgs: same.map(([, v]) => v), twin }; // twin: 색과 모양이 같아 글로 구별되지 않는 것
}
// 안내문과 컬러 대응은 앱이 씬에서 직접 쓴다. AI가 쓴 것이나 예전 것은 찾아서 통째로 바꾼다
const ROLE = /^\[(참조 영상 역할|Reference video role|参照動画の役割)\]\s*$/i, CMAP = /^\[(컬러 대응|Colou?r mapping|カラー対応)\]\s*$/i, HEAD = /^\[[^\]]*\]\s*$/, BG = /^(배경|Background|背景)\s*[:：]\s*/;
function guideSpans(L) { // 안내문이 차지하는 줄 범위. 컬러 대응은 빈 줄이나 다음 제목에서 끝난다
  const S = []; for (let i = 0; i < L.length; i++) {
    let a = i, m = i; if (ROLE.test(L[i])) { m = L.findIndex((x, j) => j > i && HEAD.test(x)); if (m < 0 || !CMAP.test(L[m])) continue; } else if (!CMAP.test(L[i])) continue;
    let b = m + 1; while (b < L.length && L[b].trim() && !HEAD.test(L[b])) b++; while (a > 0 && (!L[a - 1].trim() || /^#*\s*PREVIZ GUIDE\s*$/i.test(L[a - 1]))) a--; while (b < L.length && !L[b].trim()) b++; S.push([a, b, m]); i = b - 1;
  } return S;
}
export function withGuide(text, g) {
  const L = text.replace(/\r\n/g, '\n').split('\n'), S = guideSpans(L); if (!S.length) return `${g.text}\n\n${text.replace(/^\s+/, '')}`;
  const pre = L.slice(0, S[0][0]).join('\n'), rest = L.slice(S[0][1]).filter((_, i) => !S.slice(1).some(([a, b]) => i + S[0][1] >= a && i + S[0][1] < b)).join('\n'); return `${pre ? pre + '\n\n' : ''}${g.text}${rest ? '\n\n' + rest : ''}`;
}
// 글에 적힌 대응표에서 이름을 읽는다. guide는 같은 줄 순서의 기준 안내문, keys·bgs는 그 줄의 씬 이름(없으면 기준 안내문의 이름)
export function readNames(text, guide, keys, bgs) {
  const rows = (t) => { const L = (t || '').replace(/\r\n/g, '\n').split('\n'), s = guideSpans(L)[0]; return s ? L.slice(s[2] + 1, s[1]).filter((x) => x.trim()) : []; }, cut = (r) => { const i = r.indexOf(' = '); return i < 0 ? [r, ''] : [r.slice(0, i), r.slice(i + 3)]; }, nm = (r) => r.match(/^(.*\S) \([^()]*\)\s*$/)?.[1], A = rows(text), B = rows(guide), a = A.filter((r) => !BG.test(r)).map(cut), b = B.filter((r) => !BG.test(r)).map(cut), out = {};
  if (a.length === b.length && a.every((r, i) => r[0] === b[i][0])) a.forEach((r, i) => { const v = nm(r[1]), k = keys ? keys[i] : nm(b[i][1]); if (v && k) out['k:' + k] = v; });
  const part = (R) => { const r = R.find((x) => BG.test(x)); return r ? r.replace(BG, '').split(' / ').map(cut) : []; }, P = part(A), Q = part(B), sp = (s) => s.split(/, |、/);
  if (P.length === Q.length && P.every((r, i) => r[0] === Q[i][0])) P.forEach((r, i) => { const v = sp(r[1]), k = bgs ? bgs[i] : sp(Q[i][1]); if (k && v.length === k.length) k.forEach((n, j) => { if (v[j].trim()) out['b:' + n] = v[j].trim(); }); }); return out;
}
// 참조 번호(@image1, [Image 1] 등): 원본에 있던 것이 빠지거나 없던 것이 생겼는지 본다
const refs = (t, skip) => { const n = (s) => s.toLowerCase().replace(/[\s_]/g, ''), m = new Map(); for (const [x] of t.matchAll(/@\p{L}+[ _]?\d+|\[(?:image|img|이미지|画像|video|영상|動画|audio|음성|音声)[ _]?\d+\]/giu)) if (!skip(n(x))) m.set(n(x), m.get(n(x)) || x); return m; };
export function refDiff(original, text, tag, noVideo) { const v = (tag || '').toLowerCase().replace(/[\s_]/g, ''), skip = (x) => x === v || (noVideo && /^[@[](video|영상|動画)/.test(x)), a = refs(original, skip), b = refs(text, skip); return { lost: [...a].filter(([k]) => !b.has(k)).map((x) => x[1]), extra: [...b].filter(([k]) => !a.has(k)).map((x) => x[1]) }; }
export const retag = (s, was, now) => s.replace(new RegExp(was.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + (/\d$/.test(was) ? '(?!\\d)' : ''), 'g'), () => now); // @video1을 바꿀 때 @video10은 두는 것까지
// AI에게는 대응표를 맡기지 않고, 프롬프트에서 부르는 이름만 따로 받는다
export const askNames = (g, names = {}) => [...g.keys.map((n) => ['k:' + n, n]), ...[...new Set(g.bgs.flat())].map((n) => ['b:' + n, n])].filter(([k]) => !names[k]).map(([k, n], i) => ({ id: (k[0] === 'k' ? 'P' : 'B') + (i + 1), key: k, name: n }));
export function readReply(t, ask, original, tag) {
  const i = t.search(/^\s*=+\s*PROMPT\s*=+\s*$/m), top = i < 0 ? t : t.slice(0, i), names = {}, row = /^\s*[-*]?\s*([PB]\d+)\s*\|([^|\n]*)\|(.*)$/gm;
  for (const [, id, was, to] of top.matchAll(row)) { const q = ask.find((x) => x.name === was.trim() && x.id[0] === id[0]) , v = q?.key[0] === 'b' ? to.replace(/\s*[,、/=]\s*/g, ' ').trim() : to.replace(/\s+=\s+/g, ' ').trim(); if (q && v && v.length <= 200 && !refDiff(original, v, tag).extra.length) names[q.key] = v; } // 씬 이름이 함께 맞아야 받아들인다
  const body = (i < 0 ? t.replace(row, '').replace(/^\s*=+\s*NAMES\s*=+\s*$/m, '') : t.slice(i).replace(/^\s*=+\s*PROMPT\s*=+\s*\n?/, '')).trim(), L = body.split('\n'), S = guideSpans(L); return { names, body: L.filter((_, j) => !S.some(([a, b]) => j >= a && j < b)).join('\n').trim() };
}
export const cutSheet = (f) => f.cuts.map((c, i) => `컷 ${i + 1} (${sec(c.start)}~${sec(c.end)}): ${oneName(c.d.join(', '), f.objects)}`).join('\n');
// 프리비즈 모형은 연기하지 않는다. 원본의 연기와 동작은 바뀐 것이 아니므로 그대로 남긴다
const KEEP = `- PERFORMANCE IS PROTECTED. The previz figures are stiff stand-ins: they show only position, path, height and heading. They never show gestures, hands, posture, footwork, facial expression, emotion, prop handling, contact between bodies, physics, damage, dialogue or sound. Something missing from the previz is therefore NOT a change. Carry over every such action and detail from the original, in its own shot, in the same order, with the same cause and effect, and as specific as it was written. Do not summarise, soften or merge them.
- Remove or alter an action only when CHANGES makes it impossible: its shot was deleted, or the person now moves elsewhere or at another pace. If a shot became too short for all of its actions, let them overlap first, then keep the ones that lead into the next shot. If it became longer, let the existing actions breathe and add no new ones.
- Dialogue is the one exception: entries that start with "대사:" are lines the user wrote or edited in the previz. When CHANGES lists one, use exactly that speaker, wording, moment and way of speaking, and remove a line that CHANGES removes. Dialogue that CHANGES does not mention stays as it was.
- Sections outside the shot list (cast, set, rules of movement and physics, counts, audio, things to avoid) stay word for word except where CHANGES contradicts a sentence. Update shot numbers and time codes wherever they are mentioned in any section.
- Shots that CHANGES does not mention keep their original wording; only their time codes may shift.
- If the original gives lenses as field of view in degrees, keep that unit and use the FOV values given below.`;
const LN = { ko: 'Korean', en: 'English', ja: 'Japanese' }, deg = (t) => t.replace(/(\d+)mm/g, (m, f) => `${m} (FOV ${Math.round(2 * Math.atan(18 / f) * 180 / Math.PI)}°)`); // 화각은 가로 기준
// 영상 없이 글로만 쓰는 버전
const HAND = (hand, brief) => (!hand.length ? '' : `- CAMERAS SET BY HAND win over the original. The user personally re-framed the shots listed under that heading, so whatever the original says about the camera of those shots is outdated: replace it with the new camera, even when CHANGES does not mention it. Every listed shot must visibly reflect what the user changed. ${brief ? 'In these shots the short camera phrase may be up to 20 words and must name the change as the viewer sees it: higher or lower, closer or wider, from which side, turned or tilted which way, which move, wide or long lens. Still no numbers.' : 'Say where the camera now stands, which way it points, how large the subjects are in frame and how it moves.'} Actions and acting in those shots stay as they were. Never write that a person changed the camera.\n`);
const handList = (hand) => (!hand.length ? '' : `
## CAMERAS SET BY HAND (camera before → camera the user chose)
${deg(hand.map((h) => `- ${h.text}\n  camera now: ${h.now.join(', ')}`).join('\n'))}
`);
export function rewriteTextOnly(original, now, diff, staging, lang = 'ko', hand = []) {
  return `You write prompts for AI video generation. A 3D previz fixed the camera and blocking, but NO reference video will be attached. The text alone must carry everything the previz decided. ${original ? 'The user then changed the previz by hand. Apply those CHANGES to ORIGINAL PROMPT and leave the rest of it as it is.' : `There is no original prompt. Write a complete prompt in ${LN[lang]} from STAGING. Do not invent plot, dialogue or a visual style that the facts do not support.`}

Rules:
- Keep the original language, format, section order, headings, image reference tags such as @image1, tone, character, costume, lighting, sound, dialogue and style text. Remove references to a previz or motion reference video if there are any.
${original ? KEEP : ''}
- For everything listed in CHANGES the new value wins: cut count, order, time codes, lens, camera height, angle, distance, movement, subject positions, paths and facing. Take the exact picture from STAGING. Where nothing changed and the original already says it, the original wording wins over STAGING, because the previz is a simplification. Where the original is silent, add the missing camera or position fact from STAGING in a few words.
- After your edit EVERY cut must tell the reader, in flowing sentences: time code and shot size with lens; where the camera stands (height, angle, which side of the subject, distance); where each person is in frame, how near, which way they face; what they do from the start to the end of the cut; how the camera moves, in which direction, how far, and how its speed develops; where everybody ends up. Say what stands left, right, in front and behind, so the space can be rebuilt without seeing it.
${HAND(hand)}${twins(now)}- Keep positions and screen direction continuous from cut to cut, and say so when a person continues a movement.
- Use natural words and a few useful numbers (seconds, metres, mm). Never output raw coordinates or ids, never mention a previz, 프리비즈, 3D model, stand-in colour, or that anything was changed, and never use a video tag such as @video1.
- Do not use tools. Reply with the finished prompt text only, without quotes, comments or a code fence.

## ORIGINAL PROMPT
${original || '(none)'}

## CHANGES SINCE THE ORIGINAL (previous → now)
${diff.length ? deg(diff.map((d) => '- ' + d).join('\n')) : '- none'}
${handList(hand)}
## STAGING (as seen by the camera, total ${sec(now.total)})
${deg(staging)}
`;
}
const BRIEF = (tag) => `- CAMERA IS BRIEF. This rule wins over every other rule about keeping wording. ${tag} already shows the camera, so repeating it only makes the prompt longer. In EVERY shot, also in shots that CHANGES does not mention, reduce the camera description to one short phrase of at most 10 words: shot size or angle plus the main move, for example "low side-on tracking shot, handheld". Delete lens and field-of-view values, camera height, camera distance, degrees, path, speed and easing. Keep time codes and cuts.
- In general sections about camera, edit or screen space, delete only what ${tag} already shows: operator distance, framing, lens, camera side, camera moves. Keep what it cannot show: film look, handheld texture, how the frame reacts to impacts, motion blur, transitions. Where subjects are in frame, which way they face and where they move is blocking, not camera: keep it.
- Shorten nothing but camera wording. Actions, acting, physics, appearance, sound and things to avoid stay complete.`;
export function rewritePrompt(original, before, now, diff, guide, tag, lang = 'ko', brief = false, hand = [], ask = []) {
  if (brief) { now = briefFacts(now); diff = before ? diffFacts(briefFacts(before), now) : diff; }
  return `You revise prompts for AI video generation. ${original ? 'The user wrote ORIGINAL PROMPT, a 3D previz was built from it, and the user then changed the previz by hand. Rewrite the original prompt so that it matches the previz as it is NOW.' : `There is no original prompt. Write a complete prompt in ${LN[lang]} that matches the previz: one passage per cut with time codes, subject action, camera and setting. Do not invent plot, dialogue or a visual style that the facts do not support.`} The previz video itself is attached to the generation as ${tag}.

Rules:
- Keep the original language, format, section order, headings, reference tags such as @이미지1, tone, character, costume, lighting, sound, dialogue and style text. Change only what CHANGES contradicts or adds: cut count, order, durations and time codes, ${brief ? '' : 'lens, camera height, distance, angle, movement and speed, '}subject positions, paths and facing.
${original ? (brief ? KEEP.replace(/\n- If the original gives lenses.*$/, '') : KEEP) : ''}
${brief ? BRIEF(tag) + '\n' : ''}${HAND(hand, brief)}${twins(now)}- Recompute every time code and total duration from CURRENT CUTS. If cuts were added or removed, add or remove their passages in the same style as the others.
- The app puts PREVIZ GUIDE in front of your text by itself. Do NOT write it, repeat it or refer to its headings; start directly with the prompt.
- Reference tags such as @image1 are tied to the order of the attached files. Copy every tag of the original exactly, with the same number for the same thing. Never renumber, correct, add or drop one, even if the original looks inconsistent.
- The prompt describes the finished film, not the previz: real people, places and materials, never "red figure" or "grey box". Use the same subject names as the mapping so the model can connect them.
- The written camera, timing and blocking must agree with ${tag}. ${brief ? 'Spell out' : "Name each cut's camera move and how its speed develops in a few words, and spell out"} what each person does over time, because the figures in the previz do not act.
- Turn coordinates into natural staging words a video model understands (left, right, foreground, metres away, walks toward camera). Never output raw coordinates or ids. Do not mention that anything was changed.
${brief ? '' : "- If the original has no camera or timing detail, add it briefly in the original's style.\n"}- Do not use tools. ${ask.length ? `Reply in exactly two parts, without quotes, comments or a code fence. Part 1: the line ===NAMES===, then every line of NAMES TO FILL copied exactly, with the last field filled in: what the prompt itself calls that person or object, in the prompt's language. For P lines add its reference tag and 3-8 words of appearance if the original gives them, such as: HERO (@image1, tall man in a grey coat). For B lines write only a short name without commas. Part 2: the line ===PROMPT===, then the finished prompt text.` : 'Reply with the finished prompt text only, without quotes, comments or a code fence.'}
${ask.length ? `
## NAMES TO FILL (id | name in the previz | name in the prompt)\n${ask.map((q) => `${q.id} | ${q.name} | `).join('\n')}\n` : ''}
## PREVIZ GUIDE (added by the app, for your information)
${guide}

## ORIGINAL PROMPT
${original || '(none)'}

## CHANGES SINCE THE ORIGINAL (previous → now)
${diff.length ? deg(diff.map((d) => '- ' + d).join('\n')) : '- none'}
${handList(hand)}
## CURRENT CUTS
${deg(cutSheet(now))}

## CURRENT SUBJECTS AND OBJECTS
${now.objects.filter((o) => o.type === 'person' || o.d.length > 1).map((o) => `- ${o.name}: ${o.d.join(', ')}`).join('\n') || '- none'}
`;
}
