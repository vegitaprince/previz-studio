// 배포 도구.  node tools/release.mjs build            dist/release 에 배포 파일을 만든다
//            node tools/release.mjs publish 노트.md   시험과 점검을 거쳐 깃허브에 소스와 새 버전을 올린다 (package.json 의 version 을 먼저 올릴 것)
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..'), REPO = 'vegitaprince/previz-studio', OUT = process.env.PREVIZ_REL_OUT || path.join(ROOT, 'dist', 'release'), [cmd, notesFile] = process.argv.slice(2), at = (p) => path.join(ROOT, p);
const tree = (d, ok = () => true) => fs.readdirSync(at(d), { withFileTypes: true }).flatMap((f) => { const p = `${d}/${f.name}`; return f.isDirectory() ? tree(p, ok) : ok(p) ? [p] : []; }), sha = (b) => crypto.createHash('sha256').update(b).digest('hex');
const SRC = ['.gitignore', 'INSTALL.md', 'LICENSE', 'README.md', 'THIRD-PARTY.md', 'install.ps1', 'package-lock.json', 'package.json', 'server.js', 'start.bat', ...tree('packaging'), ...tree('public'), ...tree('tools')], version = JSON.parse(fs.readFileSync(at('package.json'))).version;
const APP = ['LICENSE', 'THIRD-PARTY.md', 'package.json', 'server.js', ...tree('packaging'), ...tree('public'), 'node_modules/three/LICENSE', ...['module', 'core'].map((n) => `node_modules/three/build/three.${n}.js`), ...tree('node_modules/three/examples/jsm', (p) => /\.(js|wasm)$/.test(p))];
if (!/^\d+\.\d+\.\d+$/.test(version)) throw new Error('package.json 의 version 은 1.2.3 형식이어야 합니다.');

function check() { // 공개되면 안 되는 내용이 있으면 멈춘다
  const user = os.userInfo().username, bad = [[new RegExp(`[\\\\/]Users[\\\\/]+(?!<)[\\w.-]+`, 'i'), '사용자 폴더 경로'], [new RegExp(user.replace(/[^\w]/g, '.'), 'i'), '윈도우 사용자 이름'], [/[\w.+-]+@(?!users\.noreply)[\w-]+\.(com|net|kr|org)\b/i, '메일 주소'], [/\b(gh[pousr]_\w{20,}|sk-[\w-]{20,}|AKIA\w{16})\b/, '비밀 키']], hit = [];
  for (const f of SRC) if (!/\.ico$/.test(f)) { const t = fs.readFileSync(at(f), 'utf8'); for (const [r, n] of bad) if (r.test(t)) hit.push(`${f}: ${n}`); } if (hit.length) throw new Error('공개하면 안 되는 내용이 있습니다.\n' + hit.join('\n'));
}
function build(notes = '') {
  const node = process.execPath, sig = execFileSync('powershell.exe', ['-NoProfile', '-Command', `$s=Get-AuthenticodeSignature -LiteralPath $env:PV_NODE; "$($s.Status) $($s.SignerCertificate.Subject)"`], { env: { ...process.env, PV_NODE: node, PSModulePath: '' }, encoding: 'utf8' }); if (!/^Valid .*OpenJS Foundation/.test(sig)) throw new Error('공식 Node 로 실행하세요: ' + sig);
  fs.rmSync(OUT, { recursive: true, force: true }); const dir = path.join(OUT, 'app'), file = `previz-studio-${version}.zip`; for (const f of APP) { fs.mkdirSync(path.dirname(path.join(dir, f)), { recursive: true }); fs.copyFileSync(at(f), path.join(dir, f)); }
  execFileSync(path.join(process.env.SystemRoot, 'System32', 'tar.exe'), ['-a', '-cf', path.join(OUT, file), '-C', dir, ...fs.readdirSync(dir)]); fs.rmSync(dir, { recursive: true }); const b = fs.readFileSync(path.join(OUT, file));
  fs.writeFileSync(path.join(OUT, 'latest.json'), JSON.stringify({ version, file, size: b.length, sha256: sha(b), minNode: 24, node: { version: process.versions.node, sha256: sha(fs.readFileSync(node)) }, notes }, null, 1)); console.log(`${file}  ${(b.length / 1048576).toFixed(1)}MB, 파일 ${APP.length}개`); return file;
}
const gh = (args, input) => execFileSync('gh', args, { input, encoding: 'utf8', maxBuffer: 5e7, stdio: ['pipe', 'pipe', 'inherit'] }), api = (m, p, d) => JSON.parse(gh(['api', '-X', m, `repos/${REPO}/${p}`, ...(d ? ['--input', '-'] : [])], d && JSON.stringify(d)));
function push(message) { // git 없이 올린다. 커밋에는 깃허브의 비공개용 메일 주소만 남긴다
  const me = JSON.parse(gh(['api', 'user'])), who = { name: me.login, email: `${me.id}+${me.login}@users.noreply.github.com` }; let head = null; try { head = JSON.parse(execFileSync('gh', ['api', `repos/${REPO}/git/ref/heads/main`], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] })).object.sha; } catch { /* 빈 저장소 */ }
  if (!head) { api('PUT', 'contents/LICENSE', { message: 'License', content: fs.readFileSync(at('LICENSE')).toString('base64'), branch: 'main', author: who, committer: who }); head = api('GET', 'git/ref/heads/main').object.sha; }
  const items = SRC.map((p) => { const b = fs.readFileSync(at(p)), text = !b.includes(0); return { path: p, mode: '100644', type: 'blob', ...(text ? { content: b.toString('utf8') } : { sha: api('POST', 'git/blobs', { content: b.toString('base64'), encoding: 'base64' }).sha }) }; });
  const t = api('POST', 'git/trees', { tree: items }), c = api('POST', 'git/commits', { message, tree: t.sha, parents: [head], author: who, committer: who }); api('PATCH', 'git/refs/heads/main', { sha: c.sha }); return c.sha;
}
if (cmd === 'build') { check(); build(); }
else if (cmd === 'publish') {
  check(); if (!notesFile) throw new Error('바뀐 점을 적은 파일을 지정하세요.'); const notes = fs.readFileSync(notesFile, 'utf8').trim(); if (!/통과/.test(execFileSync(process.execPath, ['--no-warnings', at('tools/test.mjs')], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }))) throw new Error('시험을 통과하지 못했습니다.');
  const tags = JSON.parse(gh(['release', 'list', '-R', REPO, '--json', 'tagName'])).map((r) => r.tagName); if (tags.includes('v' + version)) throw new Error(`v${version} 은 이미 올렸습니다. package.json 의 version 을 올리세요.`);
  const file = build(notes), commit = push(`v${version}`); console.log(gh(['release', 'create', 'v' + version, path.join(OUT, file), path.join(OUT, 'latest.json'), '-R', REPO, '--target', commit, '--title', `프리비즈 스튜디오 ${version}`, '--notes-file', path.resolve(notesFile), '--latest']).trim());
} else console.log('사용법: node tools/release.mjs build | publish <바뀐점.md>');
