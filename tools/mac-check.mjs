// 맥에서 설치부터 영상 출력까지 확인한다 (깃허브의 맥에서 .github/workflows/mac.yml 이 실행한다)
//   node tools/mac-check.mjs <결과 폴더> [배포된 주소]   주소가 없으면 dist/release 에 만든 파일로 시험한다
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import http from 'node:http';
import { spawn, spawnSync, execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

if (process.platform !== 'darwin') throw new Error('맥에서만 실행합니다.');
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..'), OUT = path.resolve(process.argv[2] || 'mac-check'), LIVE = process.argv[3] || '', H = path.join(os.homedir(), 'Moo-Previz'), nap = (n) => new Promise((r) => setTimeout(r, n)); fs.mkdirSync(OUT, { recursive: true });
let bad = 0; const ok = (name, v, more = '') => { if (!v) bad++; console.log(`${v ? '통과' : '실패'}  ${name}${more ? '  ' + more : ''}`); return v; }, info = (name, more) => console.log(`참고  ${name}  ${more}`);
const J = async (u, o) => { const r = await fetch(u, o); return r.json(); }, post = (port, p, b, s) => J(`http://127.0.0.1:${port}/api/${p}`, { method: 'POST', body: JSON.stringify(b || {}), signal: s });
const until = async (f, ms = 30e3) => { const t = Date.now(); while (Date.now() - t < ms) { try { const v = await f(); if (v) return v; } catch { /* 아직 */ } await nap(300); } return null; };
const screen = (n) => { const r = spawnSync('/usr/sbin/screencapture', ['-x', path.join(OUT, n + '.png')], { timeout: 15e3 }); if (r.status) info('화면 찍기', String(r.stderr)); };

// 배포 파일을 나눠 주는 임시 서버. 자동 업데이트 시험용으로 더 높은 버전도 하나 만든다
const rel = path.join(ROOT, 'dist', 'release'), next = path.join(ROOT, 'dist', 'next'); let feed = LIVE;
if (!LIVE) {
  const pj = path.join(ROOT, 'package.json'), was = fs.readFileSync(pj, 'utf8'); execFileSync(process.execPath, [path.join(ROOT, 'tools/release.mjs'), 'build-mac'], { stdio: 'inherit' });
  try { fs.writeFileSync(pj, was.replace(/"version": "[^"]+"/, '"version": "99.0.0"')); execFileSync(process.execPath, [path.join(ROOT, 'tools/release.mjs'), 'build-mac'], { env: { ...process.env, PREVIZ_REL_OUT: next }, stdio: 'inherit' }); } finally { fs.writeFileSync(pj, was); }
  http.createServer((q, s) => { const f = path.join(ROOT, 'dist', path.normalize(q.url)); fs.readFile(f, (e, d) => (e ? s.writeHead(404).end() : s.writeHead(200).end(d))); }).listen(5290, '127.0.0.1'); feed = 'http://127.0.0.1:5290/release/';
}
// 1) 설치와 첫 실행. 시험용 인텔 맥에는 그래픽 장치가 없어 크롬이 3D 를 끈다. 거기서만 소프트웨어 그래픽을 허용한다
if (os.arch() === 'x64') execFileSync('/bin/launchctl', ['setenv', 'PREVIZ_BROWSER_ARGS', '["--enable-unsafe-swiftshader","--ignore-gpu-blocklist"]']);
const install = () => new Promise((r) => { const c = spawn('/bin/bash', [path.join(ROOT, 'install-mac.sh')], { env: { ...process.env, PREVIZ_FEED: feed } }); let t = ''; c.stdout.on('data', (d) => (t += d)); c.stderr.on('data', (d) => (t += d)); c.on('close', (code) => r({ code, t })); });
const A = await install(); console.log(A.t); ok('설치', A.code === 0); ok('아이콘으로 앱 켜기', /Running {2}: yes/.test(A.t)); ok('ffmpeg', /ffmpeg {3}: found/.test(A.t));
const seen = () => { try { return JSON.parse(fs.readFileSync(path.join(H, 'state.json'), 'utf8')).tries === 0; } catch { return false; } }, port = 5180;
ok('앱 창이 열려 서버에 연결', await until(seen, 120e3)); await nap(4000); screen('1-window');
const st = await J(`http://127.0.0.1:${port}/api/status?gpt=1`); ok('서버가 ffmpeg 를 찾음', st.ffmpeg);
// 2) 다시 설치해도 작업은 그대로
const mark = path.join(H, 'data', 'projects', '한글 작업.json'); fs.writeFileSync(mark, '{"objects":[]}'); const B = await install(); ok('다시 설치', B.code === 0 && fs.existsSync(mark), 'Node 와 작업 유지'); fs.rmSync(mark);
// 3) 파일 창: 화면에 뜨는지 보고 닫는다. 누르는 것은 자동으로 할 수 없다
const wins = () => spawnSync('/usr/bin/osascript', ['-l', 'JavaScript', '-e', `ObjC.import('CoreGraphics'); ObjC.deepUnwrap(ObjC.castRefToObject($.CGWindowListCopyWindowInfo(1, 0))).map((w) => w.kCGWindowOwnerPID + ' ' + w.kCGWindowOwnerName + ' ' + w.kCGWindowLayer + ' ' + w.kCGWindowBounds.Width).join('\\n')`], { encoding: 'utf8' }).stdout;
for (const kind of ['open', 'save']) { const t = Date.now(), p = post(port, 'pick', { kind, name: '새 프로젝트', lang: 'ko' }).catch((e) => ({ error: e.message })), up = await until(() => /^\d+ osascript \d+ [2-9]\d\d/m.test(wins()), 25e3); await nap(800); screen(`2-dialog-${kind}`); spawnSync('/usr/bin/pkill', ['-x', 'osascript']); await p; ok(`파일 창 ${kind} 이 화면에 보임`, up, ((Date.now() - t) / 1000).toFixed(1) + '초' + (up ? '' : ' ' + wins().replace(/\n/g, ' / '))); }
// 4) AI 도구 설치. 로그인은 사람이 해야 해서 하지 않는다
for (const w of ['claude', 'codex', 'agy']) { const t = Date.now(), r = await post(port, 'link', { who: w, step: 'install' }).catch((e) => ({ error: e.message })); ok(`${w} 설치`, !r.error, r.error || ((Date.now() - t) / 1000).toFixed(0) + '초'); }
const s2 = await J(`http://127.0.0.1:${port}/api/status?gpt=1`); for (const w of ['claude', 'codex', 'agy']) ok(`${w} 를 앱이 찾음`, s2[w].found && !s2[w].login, s2[w].bin?.replace(os.homedir(), '~'));
// 5) 화면 안쪽: 크롬을 원격으로 열어 표시, 3D, 영상 출력을 본다
const D = fs.mkdtempSync(path.join(os.tmpdir(), 'pv-data-')), srv = spawn(path.join(H, 'runtime/node'), [path.join(H, 'versions', JSON.parse(fs.readFileSync(path.join(H, 'state.json'), 'utf8')).current, 'server.js')], { env: { ...process.env, PORT: '5250', PREVIZ_DATA: D, PATH: process.env.PATH + ':' + path.join(H, 'bin') }, stdio: 'inherit' });
const CH = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', chrome = spawn(CH, ['--remote-debugging-port=9333', `--user-data-dir=${path.join(D, 'chrome')}`, '--no-first-run', '--no-default-browser-check', '--window-size=1600,1000', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--use-mock-keychain', 'about:blank'], { stdio: 'ignore' });
try {
  const t = await until(async () => (await J('http://127.0.0.1:9333/json')).find((x) => x.type === 'page')), ws = new WebSocket(t.webSocketDebuggerUrl); await new Promise((r) => (ws.onopen = r)); let id = 0; const wait = new Map(), logs = [];
  ws.onmessage = (e) => { const m = JSON.parse(e.data); if (m.id) { wait.get(m.id)?.(m); wait.delete(m.id); } else if (m.method === 'Runtime.exceptionThrown') logs.push(m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text); else if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') logs.push(m.params.args.map((a) => a.value || a.description).join(' ')); };
  const send = (method, params = {}) => new Promise((r) => { wait.set(++id, r); ws.send(JSON.stringify({ id, method, params })); }), ev = async (expression) => { const m = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true, userGesture: true }), r = m.result; if (!r || r.exceptionDetails) throw new Error(r?.exceptionDetails?.exception?.description || JSON.stringify(m)); return r.result.value; };
  const shot = async (n) => { const r = await send('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(path.join(OUT, n + '.png'), Buffer.from(r.result.data, 'base64')); };
  await send('Runtime.enable'); await send('Page.enable'); await send('Emulation.setDeviceMetricsOverride', { width: 1600, height: 1000, deviceScaleFactor: 1, mobile: false }); await send('Page.navigate', { url: 'http://localhost:5250/' });
  ok('화면 그리기', await until(() => ev(`document.querySelectorAll('#view canvas').length > 0 && document.querySelector('#top').children.length > 5`))); await nap(4000); await shot('3-screen');
  info('그래픽', await ev(`(()=>{const g=document.createElement('canvas').getContext('webgl2'),x=g?.getExtension('WEBGL_debug_renderer_info');return g?g.getParameter(x?x.UNMASKED_RENDERER_WEBGL:g.RENDERER):'webgl2 없음'})()`));
  const tips = await ev(`[...document.querySelectorAll('[data-tip]')].map(e=>e.dataset.tip).join('\\n')`); ok('단축키를 맥 이름으로 표시', /Cmd\+S/.test(tips) && !/\bCtrl\b|\bAlt\b/.test(tips)); ok('음성 포함 버튼 숨김', !(await ev(`document.body.innerText.includes('음성 포함')`)));
  await ev(`(async()=>{window.S=await import('/js/state.js');window.n0=S.app.project.objects.length;return 1})()`); const press = async (k, code, mod) => { for (const type of ['keyDown', 'keyUp']) await send('Input.dispatchKeyEvent', { type, key: k, code, modifiers: mod, windowsVirtualKeyCode: k.toUpperCase().charCodeAt(0) }); await nap(300); };
  await ev(`S.select(S.app.project.objects.find(o=>o.type==='person').id)`); await press('d', 'KeyD', 4 | 8); const n1 = await ev('S.app.project.objects.length-n0'); await press('z', 'KeyZ', 4); ok('Cmd 단축키 (복제, 실행 취소)', n1 === 1 && (await ev('S.app.project.objects.length-n0')) === 0);
  const t0 = Date.now(), v = await ev(`(async()=>{const O=await import('/js/output.js');const r=await O.exportVideo({range:'all',ids:[],filters:true,stills:false,voice:false,crf:20,name:'맥 시험',dir:'',signal:new AbortController().signal,onProgress(){}});return r.files[0]})()`), f = path.join(D, 'renders', v.file); fs.copyFileSync(f, path.join(OUT, 'export.mp4'));
  const ffm = fs.existsSync(path.join(H, 'bin/ffmpeg')) ? path.join(H, 'bin/ffmpeg') : 'ffmpeg', inf = spawnSync(ffm, ['-hide_banner', '-i', f, '-f', 'null', '-'], { encoding: 'utf8' }).stderr; ok('영상 출력', /h264/.test(inf) && /1920x1080/.test(inf), (/Duration: [\d:.]+/.exec(inf) || [''])[0] + `, ${((Date.now() - t0) / 1000).toFixed(0)}초 걸림`);
  ok('화면 오류 없음', !logs.length, logs.slice(0, 4).join(' / '));
} catch (e) { ok('화면 시험', false, e.message); } finally { chrome.kill(); srv.kill(); }
// 6) 자동 업데이트: 더 높은 버전을 받아 두고 다시 켠다
spawnSync('/usr/bin/pkill', ['-f', path.join(H, 'window')]); spawnSync('/usr/bin/pkill', ['-f', path.join(H, 'launch.mjs')]); spawnSync('/usr/bin/pkill', ['-f', './launch.mjs']); await nap(2500);
if (!LIVE) {
  const c = spawn(path.join(H, 'runtime/node'), [path.join(H, 'launch.mjs')], { env: { ...process.env, PREVIZ_UPDATE_URL: 'http://127.0.0.1:5290/next/' }, stdio: 'ignore' }), u = await until(async () => { const x = await J('http://127.0.0.1:5180/api/update'); return x.state === 'ready' && x; }, 40e3); ok('새 버전 받아 두기', u?.version === '99.0.0');
  await post(5180, 'update/restart').catch(() => {}); ok('새 버전으로 다시 켜기', await until(async () => (await J('http://127.0.0.1:5180/api/hello')).version === '99.0.0', 30e3)); c.kill(); spawnSync('/usr/bin/pkill', ['-f', path.join(H, 'window')]); spawnSync('/usr/bin/pkill', ['-f', path.join(H, 'launch.mjs')]);
}
console.log(bad ? `\n실패 ${bad}개` : '\n모두 통과'); process.exit(bad ? 1 : 0);
