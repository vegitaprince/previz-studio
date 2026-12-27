// Claude Code 대화창에서 열려 있는 앱을 직접 조종하는 도구
//   node tools/previz.mjs get                  현재 씬 요약 출력
//   node tools/previz.mjs apply ops.json       현재 씬에 적용 (형식: public/AI_SPEC.md)
//   node tools/previz.mjs replace ops.json     새 씬으로 교체
import fs from 'node:fs';
const base = `http://localhost:${process.env.PORT || 5180}`, [cmd, file] = process.argv.slice(2);
if (cmd === 'get') console.log(JSON.stringify((await (await fetch(base + '/api/live')).json()).ops ?? {}, null, 1));
else if (cmd === 'apply' || cmd === 'replace') {
  const r = await (await fetch(base + '/api/apply', { method: 'POST', body: JSON.stringify({ ops: JSON.parse(fs.readFileSync(file, 'utf8')), replace: cmd === 'replace' }) })).json();
  console.log(r.clients ? `열린 앱 ${r.clients}개에 적용했습니다.` : '열려 있는 앱이 없습니다. 브라우저에서 앱을 먼저 여세요.');
} else console.log('사용법: node tools/previz.mjs get | apply <json> | replace <json>');
