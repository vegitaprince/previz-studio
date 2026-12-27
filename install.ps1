# Moo-Previz installer for Windows 10/11 (x64). No administrator rights needed.
#   irm https://raw.githubusercontent.com/vegitaprince/previz-studio/main/install.ps1 | iex
# What it does:
#   1. Downloads the app from this repository's latest release and checks its SHA-256.
#   2. Downloads Node.js from nodejs.org and checks its SHA-256 and digital signature.
#   3. Puts both in %USERPROFILE%\Moo-Previz (your projects live in its "data" folder and are never touched).
#   4. Installs ffmpeg with winget if it is missing (needed only for video export).
#   5. Creates a desktop shortcut and starts the app, which adds itself to the Start menu.
# Running it again repairs or updates the app. Kept in plain ASCII so every PowerShell version reads it correctly.
function Install-MooPreviz {
  $ErrorActionPreference = 'Stop'; $ProgressPreference = 'SilentlyContinue'
  [Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12
  $feed = if ($env:PREVIZ_FEED) { $env:PREVIZ_FEED } else { 'https://github.com/vegitaprince/previz-studio/releases/latest/download/' }
  $root = if ($env:PREVIZ_DIR) { $env:PREVIZ_DIR } else { $was = Join-Path $env:USERPROFILE 'PrevizStudio'; if (Test-Path (Join-Path $was 'state.json')) { $was } else { Join-Path $env:USERPROFILE 'Moo-Previz' } } # installs made before the rename stay where they are
  if (-not [Environment]::Is64BitOperatingSystem -or [Environment]::OSVersion.Version.Build -lt 17763) { throw 'Moo-Previz needs 64-bit Windows 10 (1809) or later.' }
  $stateFile = Join-Path $root 'state.json'
  if ((Test-Path $root) -and -not (Test-Path $stateFile) -and @(Get-ChildItem $root -Force).Count) { throw "The folder $root already exists and is not a Moo-Previz install. Nothing was changed. Move it, or set PREVIZ_DIR to another folder and run again." }
  $tmp = Join-Path ([IO.Path]::GetTempPath()) ('previz-' + [guid]::NewGuid().ToString('N')); New-Item -ItemType Directory $tmp | Out-Null
  function Get-Checked($url, $file, $sha) { Invoke-WebRequest $url -OutFile $file -UseBasicParsing; if ((Get-FileHash $file -Algorithm SHA256).Hash -ne $sha) { throw "Checksum mismatch: $url" } }
  try {
    Write-Host '[1/5] App'
    $latest = Join-Path $tmp 'latest.json'; Invoke-WebRequest ($feed + 'latest.json') -OutFile $latest -UseBasicParsing
    $j = [IO.File]::ReadAllText($latest) | ConvertFrom-Json; if ($j.version -notmatch '^\d+\.\d+\.\d+$' -or $j.file -notmatch '^[\w.-]+\.zip$') { throw 'The release information is not valid.' }
    $zip = Join-Path $tmp 'app.zip'; Get-Checked ($feed + $j.file) $zip $j.sha256
    Add-Type -AssemblyName System.IO.Compression.FileSystem; $new = Join-Path $tmp 'app'; [IO.Compression.ZipFile]::ExtractToDirectory($zip, $new)
    $versions = Join-Path $root 'versions'; New-Item -ItemType Directory -Force $versions, (Join-Path $root 'runtime') | Out-Null
    $dest = Join-Path $versions $j.version; if (-not (Test-Path (Join-Path $dest 'server.js'))) { if (Test-Path $dest) { Remove-Item $dest -Recurse -Force }; Copy-Item $new $dest -Recurse }

    Write-Host "[2/5] Node.js $($j.node.version)"
    $node = Join-Path $root 'runtime\node.exe'
    if (-not (Test-Path $node) -or (Get-FileHash $node -Algorithm SHA256).Hash -ne $j.node.sha256) {
      $name = "node-v$($j.node.version)-win-x64"; $nz = Join-Path $tmp 'node.zip'; Invoke-WebRequest "https://nodejs.org/dist/v$($j.node.version)/$name.zip" -OutFile $nz -UseBasicParsing
      $a = [IO.Compression.ZipFile]::OpenRead($nz); try { foreach ($f in 'node.exe', 'LICENSE') { [IO.Compression.ZipFileExtensions]::ExtractToFile($a.GetEntry("$name/$f"), (Join-Path $tmp $f), $true) } } finally { $a.Dispose() }
      $exe = Join-Path $tmp 'node.exe'; if ((Get-FileHash $exe -Algorithm SHA256).Hash -ne $j.node.sha256) { throw 'Checksum mismatch: node.exe' }
      $sig = Get-AuthenticodeSignature $exe; if ($sig.Status -ne 'Valid' -or $sig.SignerCertificate.Subject -notmatch 'OpenJS Foundation') { throw 'node.exe is not signed by the OpenJS Foundation.' }
      if (Test-Path $node) { Move-Item $node ($node + '.' + [guid]::NewGuid().ToString('N') + '.old') } # a running app keeps the old file
      Copy-Item $exe $node; Copy-Item (Join-Path $tmp 'LICENSE') (Join-Path $root 'runtime\LICENSE') -Force
    }
    Get-ChildItem (Join-Path $root 'runtime') -Filter '*.old' | ForEach-Object { try { Remove-Item $_.FullName -Force -ErrorAction Stop } catch { } }

    Write-Host '[3/5] Settings'
    Copy-Item (Join-Path $dest 'packaging\launch.mjs') (Join-Path $root 'launch.mjs') -Force; Copy-Item (Join-Path $dest 'packaging\icon.ico') (Join-Path $root 'icon.ico') -Force
    $old = $null; if (Test-Path $stateFile) { try { $old = ([IO.File]::ReadAllText($stateFile) | ConvertFrom-Json).current } catch { } }
    $s = @{ current = $j.version; tries = 0 }; if ($old -and $old -ne $j.version) { $s.previous = $old }; [IO.File]::WriteAllText($stateFile, ($s | ConvertTo-Json -Compress))

    Write-Host '[4/5] ffmpeg'
    function Find-Ffmpeg { $w = Join-Path $env:LOCALAPPDATA 'Microsoft\WinGet'; (Get-Command ffmpeg.exe -ErrorAction SilentlyContinue) -or (Test-Path (Join-Path $w 'Links\ffmpeg.exe')) -or @(Get-ChildItem (Join-Path $w 'Packages\*FFmpeg*\*\bin\ffmpeg.exe') -ErrorAction SilentlyContinue).Count }
    $ff = Find-Ffmpeg
    if (-not $ff -and -not $env:PREVIZ_NO_FFMPEG) { if (Get-Command winget -ErrorAction SilentlyContinue) { try { & winget install --id Gyan.FFmpeg -e --source winget --accept-source-agreements --accept-package-agreements --disable-interactivity | Out-Host } catch { Write-Host $_ }; $ff = Find-Ffmpeg } }

    Write-Host '[5/5] Shortcut'
    $title = 'Moo-Previz'
    $desk = if ($env:PREVIZ_DESKTOP) { $env:PREVIZ_DESKTOP } else { [Environment]::GetFolderPath('Desktop') }; $lnk = Join-Path $desk "$title.lnk"
    $c = (New-Object -ComObject WScript.Shell).CreateShortcut($lnk); $c.TargetPath = Join-Path $env:SystemRoot 'System32\conhost.exe'; $c.Arguments = "--headless `"$node`" `"$(Join-Path $root 'launch.mjs')`""; $c.WorkingDirectory = $root; $c.IconLocation = Join-Path $root 'icon.ico'; $c.Save()

    $up = $false
    if (-not $env:PREVIZ_NO_RUN) {
      Start-Process explorer.exe "`"$lnk`""; $data = [IO.Path]::GetFullPath((Join-Path $root 'data'))
      for ($i = 0; $i -lt 30 -and -not $up; $i++) { Start-Sleep -Milliseconds 700; foreach ($p in 5180..5189) { try { $h = [Text.Encoding]::UTF8.GetString((Invoke-WebRequest "http://127.0.0.1:$p/api/hello" -TimeoutSec 1 -UseBasicParsing).RawContentStream.ToArray()) | ConvertFrom-Json; if ($h.app -eq 'previz-studio' -and $h.data -eq $data) { $up = $true; break } } catch { if ($p -eq 5180 -or $i -gt 3) { break } } } }
    }
    Write-Host ''; Write-Host "Moo-Previz $($j.version) is installed."
    Write-Host "  Folder   : $root"; Write-Host "  Projects : $(Join-Path $root 'data\projects')"; Write-Host "  Shortcut : $lnk"
    Write-Host "  Running  : $(if ($env:PREVIZ_NO_RUN) { 'not started' } elseif ($up) { 'yes' } else { 'not confirmed. Double-click the desktop shortcut.' })"
    Write-Host "  ffmpeg   : $(if ($ff) { 'found' } else { 'missing. Run: winget install Gyan.FFmpeg' })"
    Write-Host '  AI       : choose Claude, GPT or Gemini in the app. If it is not connected, a button there installs it and opens the sign-in page.'
  } finally { Remove-Item $tmp -Recurse -Force -ErrorAction SilentlyContinue }
}
Install-MooPreviz
