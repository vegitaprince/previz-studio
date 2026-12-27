// 설치된 앱의 시작점. 받아 둔 새 버전이 있으면 그것으로 바꿔 켜고, 새 버전이 두 번 연속 켜지지 않으면 이전 버전으로 돌아간다
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HOME = path.dirname(fileURLToPath(import.meta.url)), F = path.join(HOME, 'state.json');
const read = () => { try { return JSON.parse(fs.readFileSync(F, 'utf8').replace(/^\ufeff/, '')); } catch { return {}; } };
const write = (s) => { fs.writeFileSync(F + '.tmp', JSON.stringify(s)); fs.renameSync(F + '.tmp', F); };
const entry = (v) => path.join(HOME, 'versions', String(v), 'server.js'), has = (v) => /^\d+\.\d+\.\d+$/.test(v || '') && fs.existsSync(entry(v));
const log = (e) => { try { fs.writeFileSync(path.join(HOME, 'error.txt'), String(e?.stack || e)); } catch { /* 쓸 수 없는 폴더 */ } };
const back = (s) => { s.bad = [...new Set([...(s.bad || []), s.current])]; s.current = s.previous; delete s.previous; s.tries = 0; };

const s = read(), n = (v) => v.split('.').map(Number);
if (has(s.next) && !(s.bad || []).includes(s.next)) { s.previous = has(s.current) ? s.current : undefined; s.current = s.next; s.tries = 0; } delete s.next;
if ((s.tries || 0) >= 2 && has(s.previous)) back(s);
if (!has(s.current)) { let L = []; try { L = fs.readdirSync(path.join(HOME, 'versions')).filter((v) => has(v) && !(s.bad || []).includes(v)); } catch { /* 폴더 없음 */ } s.current = L.sort((a, b) => n(a)[0] - n(b)[0] || n(a)[1] - n(b)[1] || n(a)[2] - n(b)[2]).pop(); }
if (!s.current) { log('앱 파일을 찾을 수 없습니다. 설치 명령을 다시 실행하세요.'); process.exit(1); }
s.tries = (s.tries || 0) + 1; write(s); process.env.PREVIZ_HOME = HOME;
try { await import(pathToFileURL(entry(s.current)).href); } catch (e) { log(e); if (!has(s.previous)) process.exit(1); back(s); s.tries = 1; write(s); await import(pathToFileURL(entry(s.current)).href); }
