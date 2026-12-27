// 최종 렌더: 편집된 타임라인을 프레임 단위로 그려 ffmpeg로 보낸다 (실시간이 아니므로 프레임 누락 없음)
import { _t, te } from './i18n.js';
import * as THREE from 'three';
import { app } from './state.js';
import { layout, clipAt, totalDur, byId } from './model.js';
import * as S from './scene3d.js';
import { ready } from './models.js';
import { voiceTrack, ready as heard } from './speech.js';
import { renderer, post, shotCamera, hideHelpers, resize } from './viewport.js';

const J = async (r) => { const j = await r.json(); if (!r.ok) throw new Error(te(j.error)); return j; };
async function shot(pr, clip, start, t, frame, W, H, f) {
  const cam = byId(pr, clip.cam), s = clip.srcIn + (t - start) * clip.speed;
  S.update(s, null); hideHelpers(true); const c = shotCamera(cam, s), rt = post.render(S.scene, c, W, H, f, frame);
  const buf = new Uint8Array(W * H * 4); await renderer.readRenderTargetPixelsAsync(rt, 0, 0, W, H, buf); return buf;
}
async function png(buf, W, H, name, dir) {
  const c = new OffscreenCanvas(W, H), x = c.getContext('2d'), im = x.createImageData(W, H); for (let y = 0; y < H; y++) im.data.set(buf.subarray((H - 1 - y) * W * 4, (H - y) * W * 4), y * W * 4); x.putImageData(im, 0, 0);
  await J(await fetch('/api/still?name=' + encodeURIComponent(name) + '&dir=' + encodeURIComponent(dir), { method: 'POST', body: await c.convertToBlob({ type: 'image/png' }) }));
}
// range: 'all' | 'cut' | 'sel'(ids) | 'each'
export async function exportVideo({ range, ids = [], filters, stills, crf, name, dir = '', scale = 1, voice = false, onProgress, signal }) {
  const pr = JSON.parse(JSON.stringify(app.project)), even = (v) => Math.max(2, Math.round(v * scale / 2) * 2), W = even(pr.width), H = even(pr.height), f = { ...pr.filters, on: filters && pr.filters.on }, L = layout(pr); if (!L.length) throw new Error(_t('렌더할 컷이 없습니다.'));
  const cur = L.find((q) => q.clip.id === app.clipId) || L[0], base = name || pr.name, nm = (q) => `${base}_${String(q.i + 1).padStart(2, '0')}_${byId(pr, q.clip.cam).name}`;
  const jobs = range === 'all' ? [{ a: 0, b: totalDur(pr), name: base, qs: L }] : (range === 'cut' ? [cur] : range === 'sel' ? L.filter((q) => ids.includes(q.clip.id)) : L).map((q) => ({ a: q.start, b: q.end, name: nm(q), qs: [q] }));
  const talk = voice && pr.clips.some((c) => c.lines?.length); // 대사가 하나도 없으면 소리 트랙을 만들지 않는다
  const tot = jobs.reduce((n, j) => n + Math.round((j.b - j.a) * pr.fps), 0), files = []; let n = 0; const wasPr = app.project; app.rendering = true; const t0 = performance.now();
  try {
    app.project = pr; app.rev++; S.sync(); await ready(); S.sync(); if (talk) await heard(pr);
    for (const j of jobs) {
      const { id } = await J(await fetch('/api/render/start', { method: 'POST', body: JSON.stringify({ name: j.name, dir, w: W, h: H, fps: pr.fps, crf, ...(talk ? { voice: voiceTrack(pr, j.a, j.b), dur: Math.round((j.b - j.a) * pr.fps) / pr.fps } : {}) }) })); let sent = Promise.resolve(), fail = null;
      try {
        const N = Math.round((j.b - j.a) * pr.fps);
        for (let i = 0; i < N; i++) {
          if (signal?.aborted) throw new DOMException(_t('취소'), 'AbortError'); if (fail) throw fail;
          const t = j.a + i / pr.fps, q = range === 'all' ? clipAt(pr, t + 1e-5) : j.qs[0], buf = await shot(pr, q.clip, q.start, t, Math.round((t - q.start) * pr.fps), W, H, f); await sent;
          sent = fetch('/api/render/frame?id=' + id, { method: 'POST', body: buf }).then(J).catch((e) => { fail = e; }); n++; onProgress?.(n / tot, n, tot, (performance.now() - t0) / 1000);
          if (i % 4 === 0) await new Promise((r) => setTimeout(r));
        }
        await sent; if (fail) throw fail; files.push(await J(await fetch('/api/render/end?id=' + id, { method: 'POST' })));
      } catch (e) { await fetch(`/api/render/end?id=${id}&cancel=1`, { method: 'POST' }).catch(() => {}); throw e; }
      if (stills) for (const q of j.qs) { const last = Math.max(0, Math.round(q.clip.dur * pr.fps) - 1); await png(await shot(pr, q.clip, q.start, q.start, 0, W, H, f), W, H, nm(q) + _t('_시작'), dir); await png(await shot(pr, q.clip, q.start, q.start + last / pr.fps, last, W, H, f), W, H, nm(q) + _t('_끝'), dir); }
    } return { files, seconds: (performance.now() - t0) / 1000, frames: tot };
  } finally { app.project = wasPr; app.rev++; app.rendering = false; S.sync(); resize(); app.dirty = true; }
}
void THREE;
