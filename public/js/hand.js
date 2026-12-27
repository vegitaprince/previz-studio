// 손으로 고친 카메라 찾기: AI가 마지막으로 잡은 카메라(cam.base)와 지금 카메라를 화면에 보이는 결과로 비교한다
// 컷 길이·순서·재생 속도만 바꾼 것은 카메라 수정으로 치지 않는다
import { P, val, clipOut, fixTrack } from './model.js';
import { rawPose } from './rig.js';

const FLAGS = ['target', 'aimHeight', 'follow', 'aimSpring', 'movSpring'], copy = (o) => JSON.parse(JSON.stringify(o)), clipOf = (pr, id) => pr.clips.find((k) => k.cam === id);
export function packCam(pr, cam) { const c = clipOf(pr, cam.id); if (!c) return null; const b = { p: copy(cam.p), tracks: copy(cam.tracks), at: c.srcIn, span: clipOut(c) - c.srcIn }; for (const k of FLAGS) b[k] = cam[k] ?? null; return b; }

// 컷을 밀거나 늘이면 카메라 키의 시각도 따라 바뀐다. 가능한 대응을 모두 만들어 가장 잘 맞는 것과 비교한다
function versions(clip, cam, b) {
  const a = clip.srcIn, span = clipOut(clip) - a, d = a - b.at, r = span / (b.span || 1), L = [[0, 1], [d, 1], [d + span - b.span, 1], [a - b.at * r, r]], ends = (tr) => { const t = Object.values(tr).flatMap((q) => q.map((k) => k.t)); return t.length ? [Math.min(...t), Math.max(...t)] : null; };
  const p = ends(b.tracks), q = ends(cam.tracks); if (Math.abs(r - 1) > 1e-3 && p && q && p[1] - p[0] > 0.01 && q[1] - q[0] > 0.01) { const z = (q[1] - q[0]) / (p[1] - p[0]); L.push([q[0] - p[0] * z, z]); }
  const seen = new Set(); return L.filter(([m, z]) => { const k = m.toFixed(4) + z.toFixed(4); return !seen.has(k) && seen.add(k); }).map(([m, z]) => {
    const tracks = copy(b.tracks); if (m || z !== 1) for (const k in tracks) { for (const x of tracks[k]) { x.t = x.t * z + m; x.lx *= z; x.rx *= z; } fixTrack(tracks[k]); } return { ...cam, base: undefined, p: b.p, tracks, ...Object.fromEntries(FLAGS.map((k) => [k, b[k]])) };
  });
}
const N = 16;
function gap(pr, clip, a, b) { // 1 이하면 같은 카메라. 위치 2cm, 방향 0.3°, 렌즈 0.4mm
  const s = clip.srcIn, e = clipOut(clip) - 1e-3; let m = 0;
  for (let i = 0; i <= N; i++) { const t = s + (e - s) * i / N, x = rawPose(pr, a, t), y = rawPose(pr, b, t); m = Math.max(m, x.pos.distanceTo(y.pos) / 0.02, x.quat.angleTo(y.quat) * 57.3 / 0.3, Math.abs(val(a, 'focal', t) - val(b, 'focal', t)) / 0.4, Math.abs(val(a, 'hh.amount', t) - val(b, 'hh.amount', t)) / 1); }
  const on = (c, k) => !!(c[k] && (k !== 'aimSpring' || c.target)), same = (re) => Object.keys(P).filter((k) => re.test(k)).every((k) => Math.abs(val(a, k, s) - val(b, k, s)) < 0.02);
  if ((a.target || null) !== (b.target || null) || on(a, 'aimSpring') !== on(b, 'aimSpring') || on(a, 'movSpring') !== on(b, 'movSpring') || (on(a, 'aimSpring') && !same(/^aim\./)) || (on(a, 'movSpring') && !same(/^mov\./)) || (val(a, 'hh.amount', s) > 1 && !same(/^hh\.(?!amount)/))) m = Math.max(m, 2); return m;
}
const closest = (pr, clip, cam, b) => versions(clip, cam, b).map((c) => [gap(pr, clip, cam, c), c]).reduce((x, y) => (y[0] < x[0] - 1e-6 ? y : x));
export const baseOf = (cam, more) => cam.base || more?.[cam.id] || null;
// 손으로 고친 카메라 → Map(카메라 id → { was: AI가 잡은 카메라 } 또는 { made: true } 직접 만든 컷). more: 예전 프로젝트의 기록에서 찾은 기준
export function handCams(pr, more) {
  const M = new Map(), any = pr.clips.some((k) => { const c = pr.cameras.find((x) => x.id === k.cam); return c && baseOf(c, more); }); if (!any) return M;
  for (const k of pr.clips) { const cam = pr.cameras.find((x) => x.id === k.cam); if (!cam) continue; const b = baseOf(cam, more); if (!b) { M.set(cam.id, { made: true }); continue; } const [g, was] = closest(pr, k, cam, b); if (g > 1) M.set(cam.id, { was }); }
  return M;
}
// AI 결과를 적용한 뒤: AI가 바꾼 카메라만 기준을 새로 잡고, 손대지 않은 카메라의 표시는 그대로 둔다
export function markBase(old, pr, more) {
  const any = old.cameras.some((c) => clipOf(old, c.id) && baseOf(c, more));
  for (const cam of pr.cameras) {
    const clip = clipOf(pr, cam.id), o = old.cameras.find((c) => c.id === cam.id), ob = o && packCam(old, o); if (!clip) continue;
    if (!ob || closest(pr, clip, cam, ob)[0] > 1) cam.base = packCam(pr, cam); else { const b = baseOf(o, more) || (any ? null : packCam(pr, cam)); if (b) cam.base = b; else delete cam.base; }
  }
}
