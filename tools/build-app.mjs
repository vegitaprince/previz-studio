// 단독 실행 앱 만들기: node tools/build-app.mjs  → dist/Moo-Previz/Moo-Previz.exe
// Node 의 단일 실행 파일 기능으로 서버와 화면 파일을 exe 하나에 담고, 영상 출력용 ffmpeg 를 옆에 둔다. 내려받는 것은 없다
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..'), NAME = 'Moo-Previz', OUT = path.join(process.env.PREVIZ_OUT || path.join(ROOT, 'dist'), NAME), exe = path.join(OUT, NAME + '.exe');
if (process.platform !== 'win32') throw new Error('윈도우에서만 만들 수 있습니다.');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'previz-build-'));
try {
  // 1) 담을 파일 목록
  const assets = {}, add = (d) => { for (const f of fs.readdirSync(path.join(ROOT, d), { withFileTypes: true })) { const p = `${d}/${f.name}`; if (f.isDirectory()) add(p); else if (/\.(js|css|html|md|wasm|json)$/.test(f.name)) assets[p] = path.join(ROOT, p); } };
  add('public'); add('node_modules/three/examples/jsm'); for (const f of fs.readdirSync(path.join(ROOT, 'node_modules/three/build'))) if (/^three\.(module|core)\.js$/.test(f)) assets[`node_modules/three/build/${f}`] = path.join(ROOT, 'node_modules/three/build', f);
  // 2) 아이콘을 넣은 바탕 실행 파일
  const base = path.join(tmp, 'base.exe'); fs.copyFileSync(process.execPath, base);
  const ps = `$ErrorActionPreference='Stop'; Add-Type -AssemblyName System.Drawing
Add-Type -Namespace W -Name R -MemberDefinition '[DllImport("kernel32",SetLastError=true,CharSet=CharSet.Unicode)] public static extern IntPtr BeginUpdateResource(string f,bool d); [DllImport("kernel32",SetLastError=true)] public static extern bool UpdateResource(IntPtr h,IntPtr t,IntPtr n,ushort l,byte[] b,uint c); [DllImport("kernel32",SetLastError=true)] public static extern bool EndUpdateResource(IntPtr h,bool d);'
function Draw([int]$n) { $b = New-Object Drawing.Bitmap $n,$n; $g = [Drawing.Graphics]::FromImage($b); $g.SmoothingMode='AntiAlias'; $g.ScaleTransform($n/16,$n/16)
  $p = New-Object Drawing.Drawing2D.GraphicsPath; $p.AddArc(1,1,5,5,180,90); $p.AddArc(10,1,5,5,270,90); $p.AddArc(10,10,5,5,0,90); $p.AddArc(1,10,5,5,90,90); $p.CloseFigure()
  $g.FillPath((New-Object Drawing.SolidBrush ([Drawing.Color]::FromArgb(48,48,48))),$p); $w = New-Object Drawing.SolidBrush ([Drawing.Color]::FromArgb(236,236,236)); $g.FillEllipse($w,4,3,4,4); $g.FillRectangle($w,4,8,4,5); $g.FillRectangle((New-Object Drawing.SolidBrush ([Drawing.Color]::FromArgb(76,130,234))),10,8,3,5)
  $m = New-Object IO.MemoryStream; $b.Save($m,[Drawing.Imaging.ImageFormat]::Png); ,$m.ToArray() }
$h = [W.R]::BeginUpdateResource($env:PV_EXE,$false); if ($h -eq [IntPtr]::Zero) { throw 'icon: open' }
$S = 16,32,48,256; $dir = New-Object IO.MemoryStream; $w = New-Object IO.BinaryWriter $dir; $w.Write([uint16]0); $w.Write([uint16]1); $w.Write([uint16]$S.Count); $i = 1
foreach ($n in $S) { $d = Draw $n; if (-not [W.R]::UpdateResource($h,[IntPtr]3,[IntPtr]$i,1033,$d,$d.Length)) { throw 'icon: image' }; $w.Write([byte]($n % 256)); $w.Write([byte]($n % 256)); $w.Write([uint16]0); $w.Write([uint16]1); $w.Write([uint16]32); $w.Write([uint32]$d.Length); $w.Write([uint16]$i); $i++ }
$g = $dir.ToArray(); if (-not [W.R]::UpdateResource($h,[IntPtr]14,[IntPtr]1,1033,$g,$g.Length)) { throw 'icon: group' }; if (-not [W.R]::EndUpdateResource($h,$false)) { throw 'icon: save' }`;
  execFileSync('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', Buffer.from(ps, 'utf16le').toString('base64')], { env: { ...process.env, PV_EXE: base }, stdio: ['ignore', 'inherit', 'inherit'] });
  // 3) 하나로 묶기
  const built = path.join(tmp, 'app.exe'), cfg = path.join(tmp, 'sea.json'); fs.writeFileSync(cfg, JSON.stringify({ main: path.join(ROOT, 'server.js'), mainFormat: 'module', executable: base, output: built, disableExperimentalSEAWarning: true, useSnapshot: false, useCodeCache: false, assets }));
  execFileSync(process.execPath, ['--build-sea', cfg], { stdio: 'inherit' });
  // 4) 검은 콘솔 창이 뜨지 않게 창 프로그램으로 표시한다 (PE 헤더의 Subsystem: 3 → 2)
  const b = fs.readFileSync(built), pe = b.readUInt32LE(0x3c); if (b.toString('latin1', pe, pe + 4) !== 'PE\0\0' || b.readUInt16LE(pe + 0x5c) !== 3) throw new Error('실행 파일 형식이 예상과 다릅니다.'); b.writeUInt16LE(2, pe + 0x5c);
  fs.mkdirSync(path.join(OUT, 'bin'), { recursive: true }); fs.writeFileSync(exe, b);
  // 5) ffmpeg 와 그 라이선스
  const ff = (process.env.PATH || '').split(path.delimiter).map((d) => path.join(d, 'ffmpeg.exe')).find((f) => fs.existsSync(f)); if (ff) { const real = fs.realpathSync(ff), to = path.join(OUT, 'bin', 'ffmpeg.exe'); if (!fs.existsSync(to) || fs.statSync(to).size !== fs.statSync(real).size) fs.copyFileSync(real, to); const lic = path.join(path.dirname(real), '..', 'LICENSE'); if (fs.existsSync(lic)) fs.copyFileSync(lic, path.join(OUT, 'bin', 'ffmpeg-LICENSE.txt')); } else console.warn('ffmpeg 를 찾지 못했습니다. 영상 출력을 쓰려면 bin 폴더에 ffmpeg.exe 를 넣으세요.');
  // 6) 작업 폴더: 이 PC 에서는 지금 쓰는 폴더를 그대로 쓴다. 다른 PC 로 옮기면 exe 옆 data 폴더를 새로 만든다
  const link = path.join(OUT, 'data-path.txt'); if (!fs.existsSync(link)) fs.writeFileSync(link, process.env.PREVIZ_DATA || ROOT);
  console.log(`${exe}  ${(b.length / 1048576).toFixed(0)}MB, 파일 ${Object.keys(assets).length}개 포함`);
} finally { fs.rmSync(tmp, { recursive: true, force: true }); }
