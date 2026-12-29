// 프리비즈 로컬 서버: 정적 파일, AI CLI 중계, ffmpeg 렌더, 프로젝트 저장. 127.0.0.1에서만 접속 가능.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';
import { spawn, execFile } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import sea from 'node:sea';

// 단독 실행 파일이면 화면 파일은 exe 안에, 작업 데이터는 data-path.txt 에 적힌 폴더 또는 exe 옆 data 폴더에 있다
// 설치본(PREVIZ_HOME)은 앱 파일이 versions/<버전> 에, 작업 데이터가 data 에 있어 업데이트해도 작업은 건드리지 않는다
const SEA = sea.isSea(), ROOT = SEA ? path.dirname(process.execPath) : path.dirname(fileURLToPath(import.meta.url)), HOME = SEA ? '' : process.env.PREVIZ_HOME || '', BASE = HOME || ROOT, APP = SEA || !!HOME; let PORT = +(process.env.PORT || 5180);
// 맥에서 아이콘으로 켜면 PATH 가 비어 있다시피 하다. AI 도구와 ffmpeg 가 흔히 있는 자리를 더한다
const MAC = process.platform === 'darwin'; if (MAC) process.env.PATH = [...new Set([...(process.env.PATH || '').split(':'), path.join(os.homedir(), '.local', 'bin'), '/opt/homebrew/bin', '/usr/local/bin', path.dirname(process.execPath)])].filter(Boolean).join(':');
const linked = () => { try { const d = fs.readFileSync(path.join(BASE, 'data-path.txt'), 'utf8').replace(/^\ufeff/, '').trim(); return d && fs.statSync(d).isDirectory() ? d : null; } catch { return null; } };
const readApp = (file, cb) => { if (!SEA) return fs.readFile(file, cb); const k = path.relative(ROOT, file).split(path.sep).join('/'); let b; try { b = Buffer.from(sea.getRawAsset(k)); } catch (e) { return cb(e); } cb(null, b); };
const DATA = process.env.PREVIZ_DATA || (APP ? linked() || path.join(BASE, 'data') : ROOT), DIR = { projects: path.join(DATA, 'projects'), renders: path.join(DATA, 'renders'), models: path.join(DATA, 'models'), session: path.join(DATA, 'projects', '_session'), closed: path.join(DATA, 'projects', '_session', 'closed') }; Object.values(DIR).forEach((d) => fs.mkdirSync(d, { recursive: true }));
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.md': 'text/plain; charset=utf-8', '.json': 'application/json', '.svg': 'image/svg+xml', '.mp4': 'video/mp4', '.png': 'image/png' };
const safe = (s) => String(s || '').replace(/[<>:"/\\|?*\x00-\x1f]/g, '_').replace(/^[.\s]+|[.\s]+$/g, '').slice(0, 80) || 'untitled';

// ── CLI 찾기 ──
const onPath = (n) => (process.env.PATH || '').split(path.delimiter).map((d) => path.join(d, n)).find((f) => { try { return fs.statSync(f).isFile(); } catch { return false; } });
const given = (k) => (fs.existsSync(process.env[k]) ? process.env[k] : undefined); // 시험용으로 위치를 직접 지정할 때
function findPkg(id, exe) { // winget 으로 방금 설치한 것은 켜져 있는 앱의 PATH 에 아직 없다
  const W = path.join(process.env.LOCALAPPDATA || '', 'Microsoft', 'WinGet'), ls = (d) => { try { return fs.readdirSync(d).map((x) => path.join(d, x)); } catch { return []; } }, link = path.join(W, 'Links', exe); if (fs.existsSync(link)) return link;
  return ls(path.join(W, 'Packages')).filter((d) => path.basename(d).startsWith(id + '_')).flatMap(ls).filter((f) => /\.exe$/i.test(f)).map((f) => [fs.statSync(f).size, f]).sort((a, b) => b[0] - a[0])[0]?.[1];
}
function findAgy() { if (process.env.AGY_BIN) return given('AGY_BIN'); const d = path.join(process.env.LOCALAPPDATA || '', 'agy', 'bin', 'agy.exe'); return onPath('agy.exe') || onPath('agy') || (fs.existsSync(d) ? d : findPkg(TOOLS.agy.pkg, 'agy.exe')); }
const TOOLS = { claude: { pkg: 'Anthropic.ClaudeCode', login: ['auth', 'login', '--claudeai'], find: findClaude }, agy: { pkg: 'Google.AntigravityCLI', login: ['login'], find: findAgy }, codex: { pkg: 'OpenAI.Codex', login: ['login'], find: findCodex } };
function findClaude() {
  if (process.env.CLAUDE_BIN) return given('CLAUDE_BIN');
  const direct = onPath('claude.exe') || onPath('claude'); if (direct) return direct;
  const L = process.env.LOCALAPPDATA || '', A = process.env.APPDATA || '', ls = (d) => { try { return fs.readdirSync(d).map((x) => path.join(d, x)); } catch { return []; } };
  const bases = [path.join(os.homedir(), '.local', 'bin'), path.join(A, 'Claude', 'claude-code'), ...ls(path.join(L, 'Claude-Data')).map((d) => path.join(d, 'claude-code')), ...ls(path.join(L, 'Packages')).filter((d) => /Claude_/.test(d)).map((d) => path.join(d, 'LocalCache', 'Roaming', 'Claude', 'claude-code'))];
  const hit = []; const walk = (d, n) => { for (const f of ls(d)) { if (/claude(\.exe)?$/i.test(f)) { try { const s = fs.statSync(f); if (s.isFile()) hit.push([s.mtimeMs, f]); } catch { /* 접근 불가 */ } } else if (n) walk(f, n - 1); } };
  bases.forEach((b) => walk(b, 2)); return hit.sort((a, b) => b[0] - a[0])[0]?.[1] || findPkg(TOOLS.claude.pkg, 'claude.exe');
}
function findCodex() { // GPT: ChatGPT 계정으로 로그인하는 Codex. 데스크톱 앱에 든 것도 쓴다
  if (process.env.CODEX_BIN) return given('CODEX_BIN'); const direct = onPath('codex.exe') || (process.platform !== 'win32' && onPath('codex')); if (direct) return direct;
  const L = process.env.LOCALAPPDATA || '', shim = onPath('codex.cmd'), ls = (d) => { try { return fs.readdirSync(d).map((x) => path.join(d, x)); } catch { return []; } }, hit = [];
  const walk = (d, n) => { for (const f of ls(d)) { let s; try { s = fs.statSync(f); } catch { continue; } if (s.isDirectory()) { if (n) walk(f, n - 1); } else if (path.basename(f).toLowerCase() === 'codex.exe') hit.push([s.mtimeMs, f]); } };
  if (shim) walk(path.join(path.dirname(shim), 'node_modules', '@openai'), 7); if (!hit.length) walk(path.join(L, 'OpenAI', 'Codex', 'bin'), 1); return hit.sort((a, b) => b[0] - a[0])[0]?.[1] || findPkg(TOOLS.codex.pkg, 'codex.exe');
}
function findFfmpeg() { // 방금 winget 으로 설치했으면 켜져 있는 앱의 PATH 에는 아직 없어서 설치 폴더도 본다
  const W = path.join(process.env.LOCALAPPDATA || '', 'Microsoft', 'WinGet'), ls = (d) => { try { return fs.readdirSync(d).map((x) => path.join(d, x)); } catch { return []; } };
  return [path.join(BASE, 'bin', 'ffmpeg.exe'), path.join(BASE, 'bin', 'ffmpeg'), onPath('ffmpeg.exe'), onPath('ffmpeg'), path.join(W, 'Links', 'ffmpeg.exe'), ...ls(path.join(W, 'Packages')).filter((d) => /FFmpeg/i.test(d)).flatMap(ls).map((d) => path.join(d, 'bin', 'ffmpeg.exe'))].find((f) => f && fs.existsSync(f));
}
const BIN = { claude: findClaude(), codex: findCodex(), agy: findAgy(), ffmpeg: findFfmpeg() };
const cleanEnv = () => Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^(CLAUDE|ANTHROPIC_BASE_URL|CODEX_(?!HOME$)|OPENAI_(API_KEY|BASE_URL)$)/i.test(k)));
const run = (bin, args, ms = 15000) => new Promise((r) => execFile(bin, args, { env: cleanEnv(), timeout: ms, windowsHide: true }, (e, out, err) => r({ ok: !e, out: String(out) + String(err) })));
async function codexInfo() {
  BIN.codex = findCodex(); const s = { found: !!BIN.codex, login: false, models: [], bin: BIN.codex }; if (!BIN.codex) return s; // 앱을 켠 뒤 설치했거나 업데이트로 위치가 바뀌었을 수 있어 매번 다시 찾는다
  const pickM = (t) => JSON.parse(t).models.filter((m) => m.visibility === 'list' && /^[\w.-]+$/.test(m.slug)).map((m) => [m.slug, String(m.display_name || m.slug).replace(/^(GPT-[\d.]+)-/i, '$1 ')]);
  const [a, m] = await Promise.all([run(BIN.codex, ['login', 'status']), new Promise((r) => execFile(BIN.codex, ['debug', 'models'], { env: cleanEnv(), timeout: 15000, windowsHide: true, maxBuffer: 2e7 }, (e, out) => r(out)))]);
  s.login = /logged in/i.test(a.out) && !/not logged in/i.test(a.out); if (!s.login) return s;
  for (const get of [() => m, () => fs.readFileSync(path.join(process.env.CODEX_HOME || path.join(os.homedir(), '.codex'), 'models_cache.json'), 'utf8')]) if (!s.models.length) try { s.models = pickM(get()); } catch { /* 다음 방법 */ }
  if (!s.models.length) s.models = [['', '기본 모델']]; return s;
}
// ── AI 도구 설치와 로그인: 사용자가 앱에서 버튼을 눌렀을 때만 한다. 비밀번호는 앱을 거치지 않고 브라우저의 각 회사 페이지에서만 입력한다 ──
let linking = null; // 한 번에 하나만
function hold(bin, args, res, ms) { linking?.kill(); return new Promise((ok, no) => { const c = (linking = spawn(bin, args, { env: cleanEnv(), windowsHide: true, detached: MAC, stdio: ['ignore', 'pipe', 'pipe'] })); if (MAC) c.kill = () => { try { return process.kill(-c.pid); } catch { return false; } }; let t = ''; const add = (d) => (t = (t + d).slice(-3000)), stop = setTimeout(() => c.kill(), ms), end = () => { clearTimeout(stop); if (linking === c) linking = null; }; c.stdout.on('data', add); c.stderr.on('data', add); c.on('error', (e) => { end(); no(e); }); res.on('close', () => { if (!res.writableEnded) c.kill(); }); c.on('close', (n) => { end(); ok({ code: n, out: t }); }); }); }
const MACGET = { claude: ['https://claude.ai/install.sh', 'bash'], codex: ['https://chatgpt.com/codex/install.sh', 'sh'], agy: ['https://antigravity.google/cli/install.sh', 'bash'] }; // 맥: 각 회사의 공식 설치 스크립트
async function installAI(who, res) {
  const T = TOOLS[who]; if ((BIN[who] = T.find())) return {}; let r;
  if (MAC) { const [u, sh] = MACGET[who]; r = await hold('/bin/bash', ['-c', `set -o pipefail; export CODEX_NON_INTERACTIVE=1; curl -fsSL ${u} | ${sh}`], res, 15 * 60e3); }
  else try { r = await hold(process.env.WINGET_BIN || 'winget.exe', ['install', '--id', T.pkg, '-e', '--source', 'winget', '--silent', '--accept-source-agreements', '--accept-package-agreements', '--disable-interactivity'], res, 15 * 60e3); } catch { throw new Error('윈도우 설치 도구(winget)를 찾지 못했습니다. Microsoft Store에서 앱 설치 관리자를 설치하세요.'); }
  if (!(BIN[who] = T.find())) throw new Error('설치하지 못했습니다. ' + (r.out.split(/[\r\n]+/).map((l) => l.trim()).filter((l) => /\p{L}{2}/u.test(l)).pop() || '').slice(0, 200)); return {};
}
async function loginAI(who, res) {
  if (!(BIN[who] = TOOLS[who].find())) throw new Error('AI 도구를 찾지 못했습니다. 다시 확인을 눌러 주세요.'); const r = await hold(BIN[who], TOOLS[who].login, res, 10 * 60e3);
  if (r.code !== 0) throw new Error('로그인을 마치지 못했습니다. ' + (/error[^\n]*/i.exec(r.out)?.[0] || '').slice(0, 200)); return {};
}
async function linkAI({ who, step }, res) { if (!Object.hasOwn(TOOLS, who)) throw new Error('알 수 없는 AI'); return step === 'install' ? installAI(who, res) : loginAI(who, res); }
async function agyInfo() { const s = { found: true, login: true, models: [], bin: BIN.agy }; s.models = (await run(BIN.agy, ['models'], 25000)).out.split('\n').map((l) => l.trim().split(/\t|\s{2,}/)).filter((a) => a.length > 1 && /^[a-z0-9.-]+$/.test(a[0])); if (!s.models.length) { const r = await run(BIN.agy, ['login', '--status']); s.login = r.ok && /signed in/i.test(r.out) && !/not signed in/i.test(r.out); } return s; }
async function status(gpt) { // Codex는 GPT를 골랐을 때만 실행한다
  BIN.ffmpeg ||= findFfmpeg(); for (const k of ['claude', 'agy']) if (!BIN[k] || !fs.existsSync(BIN[k])) BIN[k] = TOOLS[k].find(); const s = { ffmpeg: !!BIN.ffmpeg, claude: { found: !!BIN.claude, login: false, bin: BIN.claude }, agy: { found: false, login: false, models: [] }, codex: { found: false, login: false, models: [] }, rendersDir: DIR.renders };
  await Promise.all([gpt && codexInfo().then((c) => (s.codex = c)), BIN.claude && run(BIN.claude, ['auth', 'status']).then((r) => (s.claude.login = /"loggedIn":\s*true/.test(r.out))), BIN.agy && agyInfo().then((a) => (s.agy = a))]);
  return s;
}
const CODEX_OFF = [...['shell_tool', 'unified_exec', 'apps', 'plugins', 'hooks', 'browser_use', 'computer_use', 'image_generation', 'multi_agent', 'goals', 'skill_search', 'tool_suggest'].map((f) => `features.${f}=false`), 'skills.include_instructions=false', 'project_doc_max_bytes=0', 'web_search="disabled"', 'model_reasoning_effort="medium"'];
let asking = 0;
function askCLI({ provider, model, prompt }, res) {
  if (model && !/^[\w.-]+$/.test(model)) throw new Error('잘못된 모델 이름');
  const cwd = fs.mkdtempSync(path.join(os.tmpdir(), 'previz-ai-')); let bin, args;
  if (provider === 'claude') { bin = BIN.claude; args = ['-p', '--tools', '', '--strict-mcp-config', '--no-session-persistence', '--output-format', 'json', ...(model ? ['--model', model] : [])]; }
  else if (provider === 'agy') { bin = BIN.agy; args = ['--sandbox', '--output-format', 'json', ...(model ? ['--model', model] : [])]; }
  else if (provider === 'codex') { // 글만 주고받는다: 파일·명령 도구와 개인 설정은 끄고 기록도 남기지 않는다
    bin = BIN.codex; args = ['exec', '--skip-git-repo-check', '--ephemeral', '--ignore-user-config', '--ignore-rules', '-s', 'read-only', '--color', 'never', ...CODEX_OFF.flatMap((f) => ['-c', f]), ...(model ? ['-m', model] : []), '-o', path.join(cwd, 'answer.txt'), '-'];
  } else throw new Error('알 수 없는 AI');
  if (!bin) throw new Error(`${provider} CLI를 찾지 못했습니다.`);
  return new Promise((ok, no) => {
    const c = spawn(bin, args, { cwd, env: cleanEnv(), windowsHide: true }); asking++; c.once('close', () => asking--); let out = '', err = ''; const kill = setTimeout(() => c.kill(), 15 * 60e3);
    res.on('close', () => { if (!res.writableEnded) c.kill(); });
    c.stdout.setEncoding('utf8').on('data', (d) => (out += d)); c.stderr.setEncoding('utf8').on('data', (d) => (err += d)); c.on('error', no); c.stdin.on('error', () => {});
    c.on('close', (code) => {
      let ans = ''; if (provider === 'codex') try { ans = fs.readFileSync(path.join(cwd, 'answer.txt'), 'utf8'); } catch { /* 답이 없음 */ }
      clearTimeout(kill); fs.rm(cwd, { recursive: true, force: true }, () => {});
      if (provider === 'codex') { if (code === 0 && ans.trim()) return ok(ans); const why = err.split('\n').filter((l) => /^\s*(ERROR|error)\b/.test(l)).pop() || ''; return no(new Error('GPT가 답하지 못했습니다. ' + (/login|auth|401/i.test(why) ? 'ChatGPT 로그인을 다시 확인하세요.' : why.replace(/^\s*error:?\s*/i, '').slice(0, 400)))); }
      try { const j = JSON.parse(out.slice(out.indexOf('{'), out.lastIndexOf('}') + 1)); const text = provider === 'claude' ? j.result : j.response; if ((provider === 'claude' ? j.is_error : j.status !== 'SUCCESS') || !text) return no(new Error(j.error || text || 'AI가 빈 응답을 보냈습니다.')); ok(text); } catch { no(new Error((err || out || 'AI 실행 실패').slice(0, 600))); }
    }); c.stdin.end(prompt);
  });
}

// ── 대사 음성: 브라우저가 쓰는 것과 같은 윈도우 음성으로 WAV 를 만든다 ──
const SAY = `$ErrorActionPreference = 'Stop'; [Console]::OutputEncoding = [Text.Encoding]::UTF8
$all = @(); foreach ($id in 'HKEY_LOCAL_MACHINE\\SOFTWARE\\Microsoft\\Speech_OneCore\\Voices', 'HKEY_LOCAL_MACHINE\\SOFTWARE\\Microsoft\\Speech\\Voices') { try { $c = New-Object -ComObject SAPI.SpObjectTokenCategory; $c.SetId($id, $false); foreach ($t in $c.EnumerateTokens()) { $all += $t } } catch { } }
$v = New-Object -ComObject SAPI.SpVoice; $i = 0
foreach ($l in (Get-Content -Raw -Encoding UTF8 -LiteralPath (Join-Path $env:PV_SAY 'lines.json') | ConvertFrom-Json)) {
  $t = $all | Where-Object { $_.GetDescription() -eq $l.voice } | Select-Object -First 1; if (-not $t) { throw ('no voice: ' + $l.voice) }; $v.Voice = $t
  $f = New-Object -ComObject SAPI.SpFileStream; $f.Format.Type = 22; $f.Open((Join-Path $env:PV_SAY ([string]$i + '.wav')), 3, $false); $v.AudioOutputStream = $f; $v.Rate = [int]$l.rate; $v.Volume = [int]$l.vol
  [void]$v.Speak($l.xml, 8); [void]$v.WaitUntilDone(-1); $f.Close(); $i++
}`;
// 소리 파일에서 진짜 말소리가 나는 구간. 앞뒤 침묵(앞 0.1초, 뒤 0.8초쯤)을 뺀다
function span(file) {
  const b = fs.readFileSync(file), sr = b.readUInt32LE(24), k = b.indexOf('data') + 8, n = (b.length - k) >> 1, w = Math.round(sr / 200), r = []; for (let j = 0; j + w <= n; j += w) { let s = 0; for (let x = j; x < j + w; x++) s += b.readInt16LE(k + x * 2) ** 2; r.push(Math.sqrt(s / w)); }
  const lim = r.reduce((a, v) => Math.max(a, v), 0) * 0.02, i = r.findIndex((v) => v > lim), e = r.findLastIndex((v) => v > lim) + 1; return i < 0 ? { on: 0, dur: 0, sr, pcm: Buffer.alloc(0) } : { on: i * w / sr, dur: (e - i) * w / sr, sr, pcm: b.subarray(k + i * w * 2, k + Math.min(n, (e + 8) * w) * 2) };
}
async function sayOut(req) { const { lines } = JSON.parse(await body(req, 1e6)), { dir, L } = await sayAll(lines); try { return { lines: L.map((l, i) => { const { dur, sr, pcm } = span(path.join(dir, i + '.wav')); return { dur, sr, pcm: pcm.toString('base64') }; }) }; } finally { fs.rmSync(dir, { recursive: true, force: true }); } }
async function sayAll(lines) {
  if (process.platform !== 'win32') throw new Error('음성 포함 출력은 윈도우에서만 됩니다.'); if (!Array.isArray(lines) || lines.length > 500) throw new Error('대사 형식 오류');
  const N = (v, a, b) => Math.min(b, Math.max(a, +v || 0)), dir = fs.mkdtempSync(path.join(os.tmpdir(), 'previz-say-')), esc = (s) => String(s).slice(0, 600).replace(/[\x00-\x08\x0b-\x1f]/g, ' ').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const L = lines.map((l) => ({ at: N(l.at, 0, 36e3), skip: N(l.skip, 0, 36e3), len: N(l.len, 0, 36e3), voice: String(l.voice), rate: Math.round(N(l.rate, -10, 10)), vol: Math.round(N(l.vol, 0, 100)), xml: `<pitch absmiddle="${Math.round(N(l.pitch, -10, 10))}">${esc(l.text)}</pitch>` }));
  try {
    if (L.length) { fs.writeFileSync(path.join(dir, 'lines.json'), '\ufeff' + JSON.stringify(L)); await new Promise((ok, no) => execFile('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', Buffer.from(SAY, 'utf16le').toString('base64')], { env: { ...process.env, PV_SAY: dir }, timeout: 120e3, windowsHide: true, encoding: 'utf8' }, (e, o, er) => (e ? no(new Error('대사 음성을 만들지 못했습니다. ' + (/no voice: ([^\r\n<_]*)/.exec(er)?.[1] ? '윈도우에서 찾을 수 없는 음성: ' + /no voice: ([^\r\n<_]*)/.exec(er)[1] : String(er || e.message).slice(0, 200)))) : ok()))); }
    return { dir, L };
  } catch (e) { fs.rmSync(dir, { recursive: true, force: true }); throw e; }
}
async function addVoice(full, { dir, L }, dur) { // 영상은 다시 압축하지 않고 소리 트랙만 붙인다
  const tmp = full.replace(/\.mp4$/, '.voice.tmp.mp4'), use = L.map((l, i) => ({ ...l, i })).filter((l) => l.len > 0.02).map((l) => ({ ...l, skip: l.skip + span(path.join(dir, l.i + '.wav')).on })), fx = [`[1:a]atrim=0:${dur}[b]`, ...use.map((l, k) => `[${k + 2}:a]atrim=start=${l.skip}:end=${l.skip + l.len},asetpts=PTS-STARTPTS,aresample=48000,aformat=channel_layouts=stereo,adelay=${Math.round(l.at * 1000)}:all=1[a${k}]`), `[b]${use.map((l, k) => `[a${k}]`).join('')}amix=inputs=${use.length + 1}:duration=first:normalize=0,alimiter=limit=0.95[o]`];
  const r = await run(BIN.ffmpeg, ['-y', '-hide_banner', '-loglevel', 'error', '-i', full, '-f', 'lavfi', '-i', 'anullsrc=r=48000:cl=stereo', ...use.flatMap((l) => ['-i', path.join(dir, l.i + '.wav')]), '-filter_complex', fx.join(';'), '-map', '0:v', '-map', '[o]', '-c:v', 'copy', '-c:a', 'aac', '-b:a', '192k', '-t', String(dur), '-movflags', '+faststart', tmp], 10 * 60e3);
  if (!r.ok) { fs.rmSync(tmp, { force: true }); throw new Error(r.out.slice(0, 300)); } fs.renameSync(tmp, full);
}

// ── ffmpeg 렌더 ──
const jobs = new Map(); let seq = 0;
async function startRender({ name, dir, w, h, fps, crf, voice, dur }) {
  if (!(BIN.ffmpeg ||= findFfmpeg())) throw new Error(MAC ? 'ffmpeg를 찾지 못했습니다. 설치 명령을 다시 실행한 뒤 출력하세요.' : 'ffmpeg를 찾지 못했습니다. 터미널에서 winget install Gyan.FFmpeg 를 실행한 뒤 다시 출력하세요.');
  [w, h, fps, crf] = [w, h, fps, crf].map(Number); if (!(w > 0 && w <= 8192 && h > 0 && h <= 8192 && w % 2 === 0 && h % 2 === 0 && fps > 0 && fps <= 240)) throw new Error('해상도나 fps 값이 올바르지 않습니다.');
  const to = outDir(dir), say = voice ? await sayAll(voice) : null; // 음성에 문제가 있으면 그림을 그리기 전에 알린다
  const file = free(to, name, '.mp4'), full = path.join(to, file), p = spawn(BIN.ffmpeg, ['-y', '-hide_banner', '-loglevel', 'error', '-f', 'rawvideo', '-pix_fmt', 'rgba', '-s', `${w}x${h}`, '-r', String(fps), '-i', '-', '-vf', 'vflip,scale=out_color_matrix=bt709:out_range=tv,format=yuv420p', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', String(crf >= 0 && crf <= 51 ? crf : 14), '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-movflags', '+faststart', full], { windowsHide: true });
  const j = { p, file, full, err: '', size: w * h * 4, say, dur: +dur }; p.stderr.on('data', (d) => (j.err += d)); p.stdin.on('error', () => {}); j.done = new Promise((r) => { p.on('close', r); p.on('error', (e) => { j.err += e; r(-1); }); }); const id = String(++seq); jobs.set(id, j); return { id, file };
}
const body = (req, max = 200e6) => new Promise((ok, no) => { const a = []; let n = 0; req.on('data', (d) => { n += d.length; if (n > max) { no(new Error('요청이 너무 큽니다.')); req.destroy(); } else a.push(d); }); req.on('end', () => ok(Buffer.concat(a))); req.on('error', no); });

// ── 앱 ↔ Claude Code 대화창 연결 ──
let live = null; const sse = new Set(); const AUTO = path.join(DIR.projects, '_autosave.json');
try { live = JSON.parse(fs.readFileSync(AUTO, 'utf8')); } catch { /* 첫 실행 */ }

// ── 열려 있는 탭 자동 저장: 탭마다 파일 하나. 닫은 탭은 closed 폴더에 최근 20개만 남긴다 ──
const readJ = (f, d) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return d; } }, INDEX = path.join(DIR.session, 'index.json'), okId = (s) => /^d[a-z0-9]{1,12}$/.test(s);
const writeAtomic = (f, s) => { const t = f + '.tmp'; fs.writeFileSync(t, s); fs.renameSync(t, f); };
function getSession() { const ix = readJ(INDEX, null); if (!ix) return { docs: [], live: live?.project || null }; return { active: ix.active, docs: ix.order.map((id) => readJ(path.join(DIR.session, id + '.json'), null)).filter(Boolean) }; }
function putSession({ order, active, doc, ops }) {
  if (!Array.isArray(order) || !order.every(okId) || (doc && !okId(doc.id))) throw new Error('세션 형식 오류'); const old = readJ(INDEX, { order: [] }).order.filter(okId);
  if (doc) { writeAtomic(path.join(DIR.session, doc.id + '.json'), JSON.stringify(doc)); live = { project: doc.project, ops }; } writeAtomic(INDEX, JSON.stringify({ order, active }));
  for (const id of old) if (!order.includes(id)) try { fs.renameSync(path.join(DIR.session, id + '.json'), path.join(DIR.closed, `${Date.now()}_${id}.json`)); } catch { /* 이미 없음 */ }
  fs.readdirSync(DIR.closed).sort().slice(0, -20).forEach((n) => fs.rmSync(path.join(DIR.closed, n), { force: true })); return {};
}
// ── 저장 위치 지정: 윈도우 파일 창에서 사용자가 고른 경로에만 읽고 쓴다 ──
const RECENT = path.join(DIR.session, 'recent.json'); let recent = readJ(RECENT, []);
const remember = (p) => { recent = [p, ...recent.filter((x) => x !== p)].slice(0, 12); writeAtomic(RECENT, JSON.stringify(recent)); }; const allowed = new Set(recent);
// 영상 출력 폴더: 저장 창에서 고른 폴더만 허용하고 다음 실행 때도 기억한다
const OUTS = path.join(DIR.session, 'outdirs.json'); let outs = readJ(OUTS, []); const made = new Set();
const outDir = (d) => { if (!d || d === DIR.renders) return DIR.renders; if (!outs.includes(d)) throw new Error('저장 위치를 다시 지정하세요.'); if (!fs.existsSync(d)) throw new Error('저장 폴더를 찾을 수 없습니다: ' + d); return d; };
const free = (dir, name, ext) => { const n = safe(name); let f = n + ext, i = 2; while (fs.existsSync(path.join(dir, f))) f = `${n}_${i++}${ext}`; return f; }; // 같은 이름이 있으면 _2, _3 을 붙여 덮어쓰지 않는다
const PICK = `[Console]::OutputEncoding=[Text.Encoding]::UTF8; Add-Type -AssemblyName System.Windows.Forms; [Windows.Forms.Application]::EnableVisualStyles()
$d = if ($env:PV_KIND -eq 'save') { New-Object Windows.Forms.SaveFileDialog } else { New-Object Windows.Forms.OpenFileDialog }
$d.Title = $env:PV_TITLE; $d.Filter = $env:PV_FILTER; $d.DefaultExt = $env:PV_EXT; if ($env:PV_EXT -eq 'mp4') { $d.OverwritePrompt = $false }; $d.InitialDirectory = $env:PV_DIR; $d.FileName = $env:PV_NAME; $d.RestoreDirectory = $true
$o = New-Object Windows.Forms.Form -Property @{ TopMost = $true; ShowInTaskbar = $false; Opacity = 0; StartPosition = 'CenterScreen'; Width = 1; Height = 1 }; $o.Show(); $o.Activate()
if ($d.ShowDialog($o) -eq 'OK') { [Console]::Write($d.FileName) }; $o.Close()`;
// 맥의 파일 창. 취소하면 빈 글을 돌려준다
const MACPICK = `on run a
set {k, t, n, d} to a
tell current application to activate
try
if k is "open" then
set f to choose file with prompt t of type {"json", "public.json"} default location (POSIX file d)
else
set f to choose file name with prompt t default name n default location (POSIX file d)
end if
return POSIX path of f
on error number -128
return ""
end try
end run`;
async function macPick(kind, title, name, dir, ext) {
  let p = (await new Promise((ok, no) => execFile('/usr/bin/osascript', ['-e', MACPICK, kind, title, name, dir], { encoding: 'utf8' }, (e, o, er) => (e ? no(new Error('파일 창을 열지 못했습니다. ' + String(er).slice(0, 200))) : ok(o.replace(/\n$/, '')))))).normalize('NFC');
  if (p && kind !== 'open' && !p.toLowerCase().endsWith(ext)) p = ext === '.mp4' ? p + ext : path.join(path.dirname(p), free(path.dirname(p), path.basename(p), ext)); return p; // 맥 창은 확장자를 붙여 주지 않는다. 붙인 이름이 이미 있으면 덮어쓰지 않는다
}
const DLG = { ko: ['MP4 영상', '프리비즈 프로젝트', '영상 저장 위치와 파일 이름', '프로젝트 저장 위치 선택', '프로젝트 열기', '새 프로젝트'], en: ['MP4 video', 'Previz project', 'Video save location and file name', 'Choose where to save the project', 'Open project', 'New project'], ja: ['MP4動画', 'プリビズプロジェクト', '動画の保存先とファイル名', 'プロジェクトの保存先を選択', 'プロジェクトを開く', '新しいプロジェクト'] };
let picking = false;
async function pick({ kind, name, dir, lang }) {
  const W = Object.hasOwn(DLG, lang) ? DLG[lang] : DLG.ko, video = kind === 'video', put = (out) => { if (video) { const d = path.dirname(out); outs = [d, ...outs.filter((x) => x !== d)].slice(0, 30); writeAtomic(OUTS, JSON.stringify(outs)); return { dir: d, name: path.basename(out).replace(/\.mp4$/i, '') }; } allowed.add(out); return { path: out }; };
  if (video && process.env.PREVIZ_FAKE_OUT) return put(process.env.PREVIZ_FAKE_OUT); if (process.env.PREVIZ_FAKE_PICK) { const p = process.env.PREVIZ_FAKE_PICK; allowed.add(p); return { path: p }; } // 자동 시험용
  if (process.platform !== 'win32' && !MAC) throw new Error('파일 창은 윈도우에서만 지원합니다.'); if (picking) throw new Error('파일 창이 이미 열려 있습니다.'); picking = true;
  try {
    const at = dir && fs.existsSync(dir) ? dir : video ? DIR.renders : DIR.projects; if (MAC) { const p = await macPick(kind === 'open' ? 'open' : 'save', video ? W[2] : kind === 'save' ? W[3] : W[4], safe(name || W[5]) + (video ? '.mp4' : '.json'), at, video ? '.mp4' : '.json'); return p ? put(p) : { path: null }; }
    const out = await new Promise((ok, no) => execFile('powershell.exe', ['-NoProfile', '-STA', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', Buffer.from(PICK, 'utf16le').toString('base64')], { env: { ...process.env, PV_KIND: kind === 'open' ? 'open' : 'save', PV_EXT: video ? 'mp4' : 'json', PV_FILTER: video ? `${W[0]} (*.mp4)|*.mp4` : `${W[1]} (*.json)|*.json`, PV_TITLE: video ? W[2] : kind === 'save' ? W[3] : W[4], PV_NAME: kind === 'open' ? '' : safe(name || W[5]) + (video ? '.mp4' : '.json'), PV_DIR: at }, windowsHide: true, encoding: 'utf8' }, (e, o, er) => (e ? no(new Error('파일 창을 열지 못했습니다. ' + String(er).slice(0, 200))) : ok(o.trim()))));
    return out ? put(out) : { path: null };
  } finally { picking = false; }
}
const mine = (p) => { if (!allowed.has(p)) throw new Error('파일 창에서 고른 위치가 아닙니다. 다시 선택하세요.'); return p; };

// ── 자동 업데이트: 새 버전을 versions 폴더에 받아 두면 다음 실행 때 launch.mjs 가 바꿔 켠다 ──
const VERSION = (() => { try { return JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8')).version; } catch { return ''; } })(), FEED = process.env.PREVIZ_UPDATE_URL || `https://github.com/vegitaprince/previz-studio/releases/${MAC ? 'download/mac-beta' : 'latest/download'}/`;
const STATE = path.join(BASE, 'state.json'), VERS = path.join(BASE, 'versions'), okVer = (v) => /^\d+\.\d+\.\d+$/.test(v || ''), newer = (a, b) => { const [x, y] = [a, b].map((v) => v.split('.').map(Number)); for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] > y[i]; return false; };
const setState = (fn) => { const s = readJ(STATE, {}); fn(s); writeAtomic(STATE, JSON.stringify(s)); }; let upd = { state: 'none' }, checking = false;
const tell = () => { for (const r of sse) r.write(`event: update\ndata: ${JSON.stringify(upd)}\n\n`); };
async function checkUpdate() {
  if (!HOME || checking || upd.state === 'ready') return; checking = true; const tmp = path.join(VERS, '.tmp');
  try {
    const r = await fetch(FEED + 'latest.json', { signal: AbortSignal.timeout(20e3) }); if (!r.ok) return; const j = await r.json(), s = readJ(STATE, {}); if (!okVer(j.version) || !newer(j.version, VERSION) || s.bad?.includes(j.version)) return;
    if (+process.versions.node.split('.')[0] < (+j.minNode || 0)) { upd = { state: 'reinstall', version: j.version }; return tell(); }
    const dir = path.join(VERS, j.version), ok = (d) => fs.existsSync(path.join(d, 'server.js')) && readJ(path.join(d, 'package.json'), {}).version === j.version;
    if (!ok(dir)) {
      if (!/^[\w.-]+\.zip$/.test(j.file) || !/^[0-9a-f]{64}$/.test(j.sha256) || !(j.size > 0 && j.size < 100e6)) return;
      const z = await fetch(FEED + j.file, { signal: AbortSignal.timeout(10 * 60e3) }); if (!z.ok) return; const b = Buffer.from(await z.arrayBuffer()); if (b.length !== j.size || crypto.createHash('sha256').update(b).digest('hex') !== j.sha256) throw new Error('받은 업데이트 파일이 손상되었습니다.');
      fs.rmSync(tmp, { recursive: true, force: true }); fs.mkdirSync(path.join(tmp, 'x'), { recursive: true }); fs.writeFileSync(path.join(tmp, 'a.zip'), b);
      const t = await run(MAC ? '/usr/bin/tar' : path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'tar.exe'), ['-xf', path.join(tmp, 'a.zip'), '-C', path.join(tmp, 'x')], 120e3); if (!t.ok || !ok(path.join(tmp, 'x'))) throw new Error('업데이트 압축을 풀지 못했습니다. ' + t.out.slice(0, 200));
      fs.rmSync(dir, { recursive: true, force: true }); fs.renameSync(path.join(tmp, 'x'), dir);
    }
    setState((q) => (q.next = j.version)); upd = { state: 'ready', version: j.version, notes: String(j.notes || '').slice(0, 1500) }; tell();
  } catch (e) { console.error('업데이트 확인 실패:', e.message); } finally { checking = false; fs.rmSync(tmp, { recursive: true, force: true }); }
}
// 시작 메뉴 등록: 설치 뒤 처음 켤 때 한 번만. 사용자가 지우면 다시 만들지 않는다 (다시 설치하면 새로 만든다)
const MENU = `$ErrorActionPreference = 'Stop'; $h = $env:PV_HOME
$n = 'Moo-Previz.lnk'; $w = New-Object -ComObject WScript.Shell; $js = Join-Path $h 'launch.mjs'
$d = if ($env:PREVIZ_MENU) { $env:PREVIZ_MENU } else { [Environment]::GetFolderPath('Programs') }; $k = if ($env:PREVIZ_DESKTOP) { $env:PREVIZ_DESKTOP } else { [Environment]::GetFolderPath('Desktop') }
foreach ($o in '프리비즈 스튜디오.lnk', 'Previz Studio.lnk') { $p = Join-Path $k $o; if ((Test-Path -LiteralPath $p) -and $w.CreateShortcut($p).Arguments.Contains($js)) { if (Test-Path -LiteralPath (Join-Path $k $n)) { Remove-Item -LiteralPath $p } else { Rename-Item -LiteralPath $p $n } } } # 예전 이름의 바탕화면 바로가기
$c = $w.CreateShortcut((Join-Path $d $n)); $c.TargetPath = Join-Path $env:SystemRoot 'System32\\conhost.exe'
$c.Arguments = '--headless "' + (Join-Path $h 'runtime\\node.exe') + '" "' + (Join-Path $h 'launch.mjs') + '"'; $c.WorkingDirectory = $h; $c.IconLocation = Join-Path $h 'icon.ico'; $c.Save()`;
function addMenu() {
  if (process.platform !== 'win32' || readJ(STATE, {}).menu || !fs.existsSync(path.join(HOME, 'runtime', 'node.exe'))) return;
  execFile('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', Buffer.from(MENU, 'utf16le').toString('base64')], { env: { ...process.env, PV_HOME: HOME, PSModulePath: '' }, timeout: 60e3, windowsHide: true }, (e, o, er) => { if (e) console.error('시작 메뉴 등록 실패:', String(er || e.message).slice(0, 300)); else try { setState((s) => (s.menu = 1)); } catch { /* 다음에 다시 */ } });
}
function started() { // 창이 붙었으면 이 버전은 정상이다. 시작 파일을 맞추고 오래된 버전을 치운다
  if (!HOME) return; try {
    setState((s) => { if (s.current === VERSION) s.tries = 0; }); const a = path.join(ROOT, 'packaging', 'launch.mjs'), b = path.join(HOME, 'launch.mjs'), t = fs.readFileSync(a, 'utf8'); if (t !== fs.readFileSync(b, 'utf8')) writeAtomic(b, t);
    const s = readJ(STATE, {}), keep = [VERSION, s.current, s.previous, s.next, '.tmp']; for (const v of fs.readdirSync(VERS)) if (!keep.includes(v)) fs.rmSync(path.join(VERS, v), { recursive: true, force: true }); addMenu();
  } catch (e) { console.error(e.message); }
}
function restart() {
  if (!HOME || !okVer(readJ(STATE, {}).next)) throw new Error('적용할 업데이트가 없습니다.'); if (jobs.size || asking) throw new Error('AI 작업이나 출력이 끝난 뒤에 업데이트하세요.');
  setTimeout(() => { spawn(process.execPath, [path.join(HOME, 'launch.mjs')], { detached: true, stdio: 'ignore', windowsHide: true, env: { ...process.env, PREVIZ_TAKE: String(PORT) } }).unref(); process.exit(0); }, 200); return {};
}

const api = {
  'GET hello': () => ({ app: 'previz-studio', data: DATA, version: VERSION }),
  'GET update': () => upd,
  'POST update/restart': restart,
  'GET session': getSession,
  'PUT session': async (q, req) => putSession(JSON.parse(await body(req))),
  'GET recent': () => recent.filter((p) => fs.existsSync(p)).map((p) => ({ path: p, name: path.basename(p, '.json'), dir: path.dirname(p), time: fs.statSync(p).mtimeMs })),
  'POST pick': async (q, req) => pick(JSON.parse(await body(req))),
  'PUT file': async (q, req) => { const p = mine(q.get('path')), s = JSON.stringify(JSON.parse(await body(req)), null, 1); writeAtomic(p, s); remember(p); return { path: p }; },
  'GET file': (q) => { const p = mine(q.get('path')), j = JSON.parse(fs.readFileSync(p, 'utf8')); if (!j || !Array.isArray(j.objects)) throw new Error('프리비즈 프로젝트 파일이 아닙니다.'); remember(p); return j; },
  'GET status': (q) => status(q.get('gpt') === '1'),
  'POST link': async (q, req, res) => linkAI(JSON.parse(await body(req)), res),
  'POST ai': async (q, req, res) => ({ text: await askCLI(JSON.parse(await body(req)), res) }),
  'GET projects': () => fs.readdirSync(DIR.projects).filter((f) => f.endsWith('.json') && !f.startsWith('_')).map((f) => ({ name: f.slice(0, -5), time: fs.statSync(path.join(DIR.projects, f)).mtimeMs })).sort((a, b) => b.time - a.time),
  'GET project': (q) => JSON.parse(fs.readFileSync(path.join(DIR.projects, safe(q.get('name')) + '.json'), 'utf8')),
  'PUT project': async (q, req) => { const n = safe(q.get('name')); fs.writeFileSync(path.join(DIR.projects, n + '.json'), JSON.stringify(JSON.parse(await body(req)), null, 1)); return { name: n }; },
  'PUT model': async (q, req) => { const b = await body(req, 900e6); if (b.length < 16 || b.readUInt32LE(0) !== 0x314d5650) throw new Error('모델 데이터가 아닙니다.'); const f = crypto.createHash('sha1').update(b).digest('hex').slice(0, 16) + '.pvm', p = path.join(DIR.models, f); if (!fs.existsSync(p)) writeAtomic(p, b); return { file: f }; }, // 불러온 3D 모델. 내용이 같으면 한 번만 저장한다
  'GET live': () => live || {},
  'PUT live': async (q, req) => { live = JSON.parse(await body(req)); fs.writeFileSync(AUTO, JSON.stringify(live)); return {}; },
  'POST apply': async (q, req) => { const d = JSON.parse(await body(req)); for (const r of sse) r.write(`data: ${JSON.stringify(d)}\n\n`); return { clients: sse.size }; },
  'POST render/start': async (q, req) => startRender(JSON.parse(await body(req))),
  'POST render/frame': async (q, req) => { const j = jobs.get(q.get('id')); if (!j) throw new Error('렌더 작업이 없습니다.'); const b = await body(req); if (b.length !== j.size) throw new Error('프레임 크기가 맞지 않습니다.'); if (j.p.exitCode !== null) throw new Error('ffmpeg 오류: ' + j.err.slice(0, 400)); if (!j.p.stdin.write(b)) await Promise.race([new Promise((r) => j.p.stdin.once('drain', r)), j.done]); return {}; },
  'POST render/end': async (q) => { const id = q.get('id'), j = jobs.get(id); if (!j) throw new Error('렌더 작업이 없습니다.'); jobs.delete(id); const clean = () => j.say && fs.rmSync(j.say.dir, { recursive: true, force: true }); if (q.get('cancel')) { clean(); j.p.kill(); await j.done; fs.rmSync(j.full, { force: true }); return {}; } j.p.stdin.end(); const c = await j.done; if (c !== 0) { clean(); throw new Error('ffmpeg 오류: ' + j.err.slice(0, 400)); } let warn; if (j.say) { try { await addVoice(j.full, j.say, j.dur); } catch (e) { warn = '음성을 합치지 못해 소리 없는 영상으로 저장했습니다. ' + e.message; } clean(); } made.add(j.full); return { warn, file: j.file, path: j.full, bytes: fs.statSync(j.full).size }; },
  'POST still': async (q, req) => { const d = outDir(q.get('dir')), b = await body(req), f = free(d, q.get('name'), '.png'); fs.writeFileSync(path.join(d, f), b); return { file: f }; },
  'GET outdir': () => ({ dir: DIR.renders }),
  'POST say': (q, req) => sayOut(req),
  'POST openfolder': async (q, req) => { const b = await body(req), d = outDir(b.length ? JSON.parse(b).dir : ''); if ((MAC || process.platform === 'win32') && !process.env.PREVIZ_FAKE_OUT) spawn(MAC ? '/usr/bin/open' : 'explorer.exe', [d], { detached: true }); return { dir: d }; },
};
const server = http.createServer(async (req, res) => {
  const send = (c, d, t = 'application/json') => { if (res.headersSent || res.destroyed) return; res.writeHead(c, { 'Content-Type': t, 'Cache-Control': 'no-store' }); res.end(d); };
  try {
    const hosts = [`127.0.0.1:${PORT}`, `localhost:${PORT}`]; // 다른 웹사이트가 이 서버를 호출하지 못하게 막는다
    if (!hosts.includes(req.headers.host) || (req.headers.origin && !hosts.includes(req.headers.origin.replace('http://', '')))) return send(403, '{"error":"forbidden"}');
    const u = new URL(req.url, 'http://x'), p = decodeURIComponent(u.pathname);
    if (p === '/api/events') { res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store' }); res.write(':ok\n\n'); for (const r of sse) r.write('event: takeover\ndata: {}\n\n'); sse.add(res); if (!seen) started(); seen = true; clearTimeout(idle); req.on('close', () => { sse.delete(res); if (APP && !sse.size) idle = setTimeout(quit, 8000); }); return; }
    if (p === '/out') { const f = u.searchParams.get('path'); if (!made.has(f)) return send(403, ''); return fs.readFile(f, (e, d) => (e ? send(404, 'not found', 'text/plain') : send(200, d, 'video/mp4'))); } // 이번 실행에서 출력한 영상만 연다
    if (p.startsWith('/api/')) { const f = api[`${req.method} ${p.slice(5)}`]; if (!f) return send(404, '{"error":"not found"}'); return send(200, JSON.stringify(await f(u.searchParams, req, res))); }
    const map = [['/three/addons/', path.join(ROOT, 'node_modules/three/examples/jsm')], ['/three/', path.join(ROOT, 'node_modules/three/build')], ['/w/jsm/', path.join(ROOT, 'node_modules/three/examples/jsm')], ['/w/build/', path.join(ROOT, 'node_modules/three/build')], ['/renders/', DIR.renders], ['/models/', DIR.models], ['/', path.join(ROOT, 'public')]];
    const [pre, base] = map.find(([a]) => p.startsWith(a)), file = path.join(base, p === '/' ? 'index.html' : p.slice(pre.length));
    if (!file.startsWith(base + path.sep)) return send(403, ''); (base.startsWith(DATA + path.sep) && !base.startsWith(path.join(ROOT, 'public')) && !base.startsWith(path.join(ROOT, 'node_modules')) ? fs.readFile : readApp)(file, (e, d) => (e ? send(404, 'not found', 'text/plain') : send(200, p.startsWith('/w/jsm/') ? String(d).replace(/from\s+(['"])three\1/g, "from '/w/build/three.module.js'") : d, MIME[path.extname(file)] || 'application/octet-stream')));
  } catch (e) { send(500, JSON.stringify({ error: e.message })); }
});
// ── 실행 ──
let seen = false, idle = 0; const quit = () => { if (jobs.size) idle = setTimeout(quit, 5000); else if (!sse.size) process.exit(0); };
const hello = (port) => new Promise((ok) => { const r = http.get({ host: '127.0.0.1', port, path: '/api/hello', headers: { host: `127.0.0.1:${port}` }, timeout: 1500 }, (s) => { let t = ''; s.on('data', (d) => (t += d)).on('end', () => { try { ok(JSON.parse(t)); } catch { ok(null); } }); }); r.on('error', () => ok(null)); r.on('timeout', () => { r.destroy(); ok(null); }); });
const listen = (port) => new Promise((ok, no) => { server.once('error', no); server.listen(port, '127.0.0.1', () => { server.off('error', no); ok(); }); });
function macWindow(url, args) { // 크롬이나 엣지가 있으면 주소창 없는 전용 창, 없으면 기본 브라우저
  const app = ['/Applications', path.join(os.homedir(), 'Applications')].flatMap((d) => ['Google Chrome', 'Microsoft Edge'].map((n) => path.join(d, n + '.app'))).sort((a, b) => a.includes('Edge') - b.includes('Edge')).find((f) => fs.existsSync(f));
  spawn('/usr/bin/open', app ? ['-na', app, '--args', ...args] : [url], { detached: true, stdio: 'ignore' }).unref();
}
function openWindow() { // 주소창 없는 전용 창. 크롬이 있으면 크롬, 없으면 윈도우에 들어 있는 엣지
  const E = process.env, B = [E.ProgramFiles, E['ProgramFiles(x86)'], E.LOCALAPPDATA].filter(Boolean), bin = process.env.PREVIZ_BROWSER || [...B.map((d) => path.join(d, 'Google/Chrome/Application/chrome.exe')), ...B.map((d) => path.join(d, 'Microsoft/Edge/Application/msedge.exe'))].find((f) => fs.existsSync(f)), url = `http://localhost:${PORT}/`;
  const args = [`--app=${url}`, `--user-data-dir=${path.join(BASE, 'window')}`, '--no-first-run', '--no-default-browser-check', '--window-size=1680,980', ...(E.PREVIZ_BROWSER_ARGS ? JSON.parse(E.PREVIZ_BROWSER_ARGS) : [])]; if (MAC && !process.env.PREVIZ_BROWSER) return macWindow(url, args);
  if (!bin) return spawn('explorer.exe', [url], { detached: true, stdio: 'ignore' }).unref();
  spawn(bin, args, { detached: true, stdio: 'ignore' }).unref();
}
async function main() {
  if (!APP) { await listen(PORT); console.log(`Moo-Previz: http://localhost:${PORT}`); return; }
  const take = +process.env.PREVIZ_TAKE; delete process.env.PREVIZ_TAKE; if (HOME) { setTimeout(checkUpdate, 4000); setInterval(checkUpdate, 6 * 3600e3); }
  if (take) { PORT = take; for (let i = 0; i < 40; i++) try { await listen(PORT); setTimeout(() => seen || process.exit(1), MAC ? 300e3 : 90e3); return; } catch { await new Promise((r) => setTimeout(r, 250)); } PORT = +(process.env.PORT || 5180); } // 업데이트 뒤 다시 켜기: 열려 있던 창이 같은 주소로 돌아온다
  for (let i = 0; i < 10; i++, PORT++) { // 같은 작업 폴더로 이미 켜져 있으면 그 서버에 창만 연다. 다른 프로그램이 쓰는 번호면 다음 번호로
    try { await listen(PORT); openWindow(); setTimeout(() => seen || process.exit(1), MAC ? 300e3 : 90e3); return; } catch (e) { if (e.code !== 'EADDRINUSE') throw e; const j = await hello(PORT); if (j?.app === 'previz-studio' && path.resolve(j.data) === path.resolve(DATA)) { openWindow(); setState((s) => (s.tries = 0)); setTimeout(() => process.exit(0), 500); return; } }
  }
  throw new Error('빈 포트를 찾지 못했습니다.');
}
main().catch((e) => { if (APP) try { fs.writeFileSync(path.join(BASE, 'error.txt'), String(e.stack || e)); } catch { /* 쓸 수 없는 폴더 */ } console.error(e.message); process.exit(1); });
